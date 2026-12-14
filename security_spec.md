# MineCloud Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Default Deny**: All unspecified Firestore paths are denied (`allow read, write: if false`).
2. **Verified Email Gate**: Every authenticated write requires `request.auth.token.email_verified == true`.
3. **Single Bootstrapped Owner Admin**: Only the verified owner (`gargrinki2185@gmail.com` with `email_verified == true`) or an explicitly granted document in `/admins/{uid}` has admin privileges.
4. **No Self-Assigned Roles**: Regular users creating `/users/{uid}` may ONLY set `role == 'VIEWER'` and `uid == request.auth.uid`; they cannot escalate to `ADMIN` or `SUPER_ADMIN` on create or update.
5. **PII Isolation**: `/users/{userId}` contains `email`; `get` and `list` are strictly restricted to `owner` (`userId == request.auth.uid`) or `isAdmin()`.
6. **Zero Secrets in Firestore**: Provider API keys are NEVER stored in `/providerConnections`; keys live exclusively in backend `process.env`.
7. **Immutable Identity & Server Timestamps**: `ownerId`/`uid` and `createdAt` are immutable after create; `createdAt` on create and `updatedAt` on update must equal `request.time`.
8. **ID & Payload Bounds**: Every single-doc path variable passes `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars), and every string has strict `.size()` bounds.

## 2. Dirty Dozen Attack Payloads (All Must Yield PERMISSION_DENIED)
1. **Unauthenticated Read of `/users/u1`**: `{ auth: null, op: "get", path: "/users/u1" }`
2. **Unverified Email Spoofing Admin**: `{ auth: { uid: "spoof", email: "gargrinki2185@gmail.com", email_verified: false }, op: "create", path: "/settings/global" }`
3. **Self-Assigned SUPER_ADMIN on User Create**: `{ auth: { uid: "u2", email_verified: true }, op: "create", path: "/users/u2", data: { uid: "u2", role: "SUPER_ADMIN", ... } }`
4. **Privilege Escalation on User Update**: `{ auth: { uid: "u2", email_verified: true }, op: "update", path: "/users/u2", data: { role: "ADMIN" } }`
5. **Shadow Ghost Field Injection on `/users/u2`**: `{ auth: { uid: "u2", email_verified: true }, op: "create", path: "/users/u2", data: { ..., isVerifiedAdmin: true } }`
6. **Cross-User PII Read**: `{ auth: { uid: "u2", email_verified: true }, op: "get", path: "/users/u1" }`
7. **Blanket Unscoped List of `/users`**: `{ auth: { uid: "u2", email_verified: true }, op: "list", path: "/users" }`
8. **Non-Admin Creating `/admins/u2`**: `{ auth: { uid: "u2", email_verified: true }, op: "create", path: "/admins/u2", data: { uid: "u2", role: "SUPER_ADMIN", ... } }`
9. **Resource Poisoning via Oversized ID (`>128 chars`)**: `{ auth: { uid: "owner", email: "gargrinki2185@gmail.com", email_verified: true }, op: "create", path: "/providerConnections/<200-char-id>" }`
10. **Client-Forged Timestamp (`createdAt != request.time`)**: `{ auth: { uid: "owner", email: "gargrinki2185@gmail.com", email_verified: true }, op: "create", path: "/providerConnections/conn1", data: { createdAt: "2020-01-01" } }`
11. **Secret Key Shadow Field on `/providerConnections/conn1`**: `{ auth: { uid: "owner", email: "gargrinki2185@gmail.com", email_verified: true }, op: "create", path: "/providerConnections/conn1", data: { ..., apiKey: "ptlc_leaked" } }`
12. **Immutable `ownerId` Hijack on Update**: `{ auth: { uid: "owner", email: "gargrinki2185@gmail.com", email_verified: true }, op: "update", path: "/settings/global", data: { ownerId: "attacker_uid" } }`
