import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  emailToMemberKey,
  type FriendMemberRecord,
  type FriendRole,
  type FriendStatus,
  type ServerActionRequestRecord,
  type ServerRequestAction,
  type ServerRequestStatus,
  type SharedServerSnapshot,
} from './accessControl';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

function timestampToMs(val: unknown): number | null {
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as Timestamp).toMillis === 'function') {
    return (val as Timestamp).toMillis();
  }
  return null;
}

export function subscribeToAuthState(callback: (user: User | null) => void): Unsubscribe {
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

export function subscribeMyMembership(
  email: string,
  onData: (member: FriendMemberRecord | null) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const memberId = emailToMemberKey(email);
  const path = `serverMembers/${memberId}`;
  return onSnapshot(
    doc(db, 'serverMembers', memberId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data();
      onData({
        id: String(d.id ?? snap.id),
        email: String(d.email ?? email),
        displayName: String(d.displayName ?? ''),
        role: (d.role as FriendRole) ?? 'PLAYER',
        status: (d.status as FriendStatus) ?? 'revoked',
        note: String(d.note ?? ''),
        addedByUid: String(d.addedByUid ?? ''),
        addedByEmail: String(d.addedByEmail ?? ''),
        createdAtMs: timestampToMs(d.createdAt),
        updatedAtMs: timestampToMs(d.updatedAt),
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export function subscribeAllFriends(
  onData: (members: FriendMemberRecord[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const path = 'serverMembers';
  const q = query(collection(db, path), limit(50));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: FriendMemberRecord[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: String(d.id ?? docSnap.id),
          email: String(d.email ?? ''),
          displayName: String(d.displayName ?? ''),
          role: (d.role as FriendRole) ?? 'PLAYER',
          status: (d.status as FriendStatus) ?? 'active',
          note: String(d.note ?? ''),
          addedByUid: String(d.addedByUid ?? ''),
          addedByEmail: String(d.addedByEmail ?? ''),
          createdAtMs: timestampToMs(d.createdAt),
          updatedAtMs: timestampToMs(d.updatedAt),
        };
      });
      list.sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function addOrUpdateFriendAccess(params: {
  id: string;
  email: string;
  displayName: string;
  role: FriendRole;
  note: string;
  adminUser: User;
}): Promise<void> {
  const path = `serverMembers/${params.id}`;
  const ref = doc(db, 'serverMembers', params.id);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        displayName: params.displayName,
        role: params.role,
        status: 'active',
        note: params.note,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: params.id,
        email: params.email,
        displayName: params.displayName,
        role: params.role,
        status: 'active',
        note: params.note,
        addedByUid: params.adminUser.uid,
        addedByEmail: params.adminUser.email ?? '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateFriendMemberFields(
  memberId: string,
  patch: { displayName?: string; role?: FriendRole; status?: FriendStatus; note?: string },
): Promise<void> {
  const path = `serverMembers/${memberId}`;
  try {
    await updateDoc(doc(db, 'serverMembers', memberId), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFriendAccess(memberId: string): Promise<void> {
  const path = `serverMembers/${memberId}`;
  try {
    await deleteDoc(doc(db, 'serverMembers', memberId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeSharedServer(
  onData: (server: SharedServerSnapshot | null) => void,
  onError?: (err: Error) => void,
  serverId = 'primary',
): Unsubscribe {
  const path = `sharedServers/${serverId}`;
  return onSnapshot(
    doc(db, 'sharedServers', serverId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data();
      onData({
        id: String(d.id ?? snap.id),
        ownerUid: String(d.ownerUid ?? ''),
        serverName: String(d.serverName ?? 'MineHost SMP'),
        mcVersion: String(d.mcVersion ?? '1.21.4'),
        status: (d.status as 'offline' | 'starting' | 'online') ?? 'offline',
        provider: String(d.provider ?? 'tailscale'),
        javaAddress: String(d.javaAddress ?? ''),
        bedrockHost: String(d.bedrockHost ?? ''),
        bedrockPort: Number(d.bedrockPort ?? 19132),
        bedrockAddress: String(d.bedrockAddress ?? ''),
        maxPlayers: Number(d.maxPlayers ?? 10),
        ramMb: Number(d.ramMb ?? 6144),
        onlineMode: Boolean(d.onlineMode),
        geyserEnabled: Boolean(d.geyserEnabled),
        tailscaleNote: String(d.tailscaleNote ?? ''),
        updatedAtMs: timestampToMs(d.updatedAt),
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function publishSharedServerState(snapshot: SharedServerSnapshot): Promise<void> {
  const path = `sharedServers/${snapshot.id}`;
  const ref = doc(db, 'sharedServers', snapshot.id);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        serverName: snapshot.serverName,
        mcVersion: snapshot.mcVersion,
        status: snapshot.status,
        provider: snapshot.provider,
        javaAddress: snapshot.javaAddress,
        bedrockHost: snapshot.bedrockHost,
        bedrockPort: snapshot.bedrockPort,
        bedrockAddress: snapshot.bedrockAddress,
        maxPlayers: snapshot.maxPlayers,
        ramMb: snapshot.ramMb,
        onlineMode: snapshot.onlineMode,
        geyserEnabled: snapshot.geyserEnabled,
        tailscaleNote: snapshot.tailscaleNote,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: snapshot.id,
        ownerUid: snapshot.ownerUid,
        serverName: snapshot.serverName,
        mcVersion: snapshot.mcVersion,
        status: snapshot.status,
        provider: snapshot.provider,
        javaAddress: snapshot.javaAddress,
        bedrockHost: snapshot.bedrockHost,
        bedrockPort: snapshot.bedrockPort,
        bedrockAddress: snapshot.bedrockAddress,
        maxPlayers: snapshot.maxPlayers,
        ramMb: snapshot.ramMb,
        onlineMode: snapshot.onlineMode,
        geyserEnabled: snapshot.geyserEnabled,
        tailscaleNote: snapshot.tailscaleNote,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function submitServerActionRequest(params: {
  requesterUid: string;
  requesterName: string;
  action: ServerRequestAction;
  message: string;
}): Promise<void> {
  const reqId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `serverRequests/${reqId}`;
  try {
    await setDoc(doc(db, 'serverRequests', reqId), {
      id: reqId,
      requesterUid: params.requesterUid,
      requesterName: params.requesterName.trim().slice(0, 64) || 'Friend',
      action: params.action,
      status: 'pending',
      message: params.message.trim().slice(0, 160),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeServerRequests(
  uid: string,
  isAdmin: boolean,
  onData: (requests: ServerActionRequestRecord[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const path = 'serverRequests';
  const q = isAdmin
    ? query(collection(db, path), limit(25))
    : query(collection(db, path), where('requesterUid', '==', uid), limit(15));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: ServerActionRequestRecord[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: String(d.id ?? docSnap.id),
          requesterUid: String(d.requesterUid ?? ''),
          requesterName: String(d.requesterName ?? 'Friend'),
          action: (d.action as ServerRequestAction) ?? 'start',
          status: (d.status as ServerRequestStatus) ?? 'pending',
          message: String(d.message ?? ''),
          createdAtMs: timestampToMs(d.createdAt),
          updatedAtMs: timestampToMs(d.updatedAt),
        };
      });
      list.sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function resolveServerActionRequest(
  requestId: string,
  status: 'completed' | 'dismissed',
): Promise<void> {
  const path = `serverRequests/${requestId}`;
  try {
    await updateDoc(doc(db, 'serverRequests', requestId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
