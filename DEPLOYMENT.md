# Deploying MineHost GitHub (Full-Stack Web Application)

MineHost GitHub is a **full-stack application** combining:
- **Frontend:** React 19 + TypeScript + Tailwind CSS + Vite PWA (`dist/`)
- **Backend:** Express (`server.ts`) handling GitHub OAuth 2.0 (`/api/auth/*`, `/auth/callback`), authenticated GitHub repository/workflow APIs (`/api/github/*`), real server-side DNS/TCP network diagnostics (`/api/optimizer/network-check`), and atomic repository publishing.

## Why GitHub Pages Alone Cannot Host This App

GitHub Pages only serves static files (`HTML/CSS/JS`). It **cannot** execute the Express backend (`server.ts`), keep `GITHUB_CLIENT_SECRET` private on the server, issue `HttpOnly` OAuth session cookies, or run server-side TCP network probes.

To run the exact same app with 100% working features, deploy the Node.js server + built frontend together on any full-stack platform below.

---

## Option 1: Render (Recommended — Free Tier, Zero Docker Setup)

1. Push the complete application to your GitHub repository using the **Publish Complete Web App to GitHub** card on the Dashboard.
2. Open [Render Blueprints](https://dashboard.render.com/blueprints) and connect your GitHub repository (Render detects `render.yaml` automatically).
3. Add these environment variables in Render:
   - `NODE_ENV=production`
   - `GITHUB_CLIENT_ID=<your GitHub OAuth App Client ID>`
   - `GITHUB_CLIENT_SECRET=<your GitHub OAuth App Client Secret>`
   - `APP_URL=https://<your-service>.onrender.com` *(Render also sets `RENDER_EXTERNAL_URL` automatically)*
4. In **GitHub Developer Settings -> OAuth Apps**, update your **Authorization callback URL** to:
   ```text
   https://<your-service>.onrender.com/auth/callback
   ```
5. In **Firebase Console -> Authentication -> Settings -> Authorized domains**, add `<your-service>.onrender.com` so Google Sign-In for Friends & Access works on your deployed domain.

---

## Option 2: Railway

1. Create a new project in [Railway](https://railway.app/) from your GitHub repository.
2. Set Build Command: `npm install && npm run build` and Start Command: `npm start` (or let Railway build the included `Dockerfile`).
3. Add `NODE_ENV=production`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, and `APP_URL=https://<your-app>.up.railway.app`.
4. Update your GitHub OAuth callback URL to `https://<your-app>.up.railway.app/auth/callback` and add the domain to Firebase Authorized Domains.

---

## Option 3: Google Cloud Run (Docker)

```bash
gcloud run deploy minehost-github \
  --source . \
  --region asia-east1 \
  --allow-unauthenticated \
  --set-env-vars NODE_ENV=production,APP_URL=https://<your-cloud-run-url> \
  --set-secrets GITHUB_CLIENT_ID=GITHUB_CLIENT_ID:latest,GITHUB_CLIENT_SECRET=GITHUB_CLIENT_SECRET:latest
```

---

## Local Verification Commands

```bash
npm install
npm run lint
npm test
npm run build
NODE_ENV=production npm start
```
