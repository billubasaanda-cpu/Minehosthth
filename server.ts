import 'dotenv/config';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import { registerMineHostRoutes } from './server/routes/minehostApi';

const PORT = Number(process.env['PORT'] || 3000);

async function startServer() {
  const app = express();

  // CRITICAL: Reverse proxies (AI Studio, Render, Railway, Cloud Run) terminate TLS and forward X-Forwarded-Proto: https.
  // Without trust proxy, Express silently drops Secure SameSite=None cookies.
  app.set('trust proxy', 1);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  // Mount MineHost GitHub OAuth & GitHub Actions API routes before Vite/static middleware
  registerMineHostRoutes(app);

  const isProd = process.env['NODE_ENV'] === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[MineHost GitHub] Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[MineHost GitHub] Fatal startup error:', err);
  process.exit(1);
});
