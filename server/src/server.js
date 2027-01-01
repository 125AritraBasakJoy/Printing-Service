import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { createRepository } from './repository.js';
import { createFileStorage } from './storage.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { createAuthRoutes } from './routes/authRoutes.js';
import { createBundleRoutes } from './routes/bundleRoutes.js';
import { createStoreRoutes } from './routes/storeRoutes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

/**
 * Purge expired bundles and their physical files.
 */
export async function purgeExpiredBundles(repo, storage) {
  const expired = await repo.getExpiredBundles(new Date().toISOString());
  for (const bundle of expired) {
    const docs = await repo.deleteBundle(bundle.id);
    if (storage) {
      await storage.deleteFiles(docs);
    }
  }
  return expired.length;
}

/**
 * Create and configure the Express monolith application.
 */
export function createApp(options = {}) {
  const dbPath =
    options.dbPath ||
    process.env.DB_PATH ||
    path.resolve(__dirname, './data/print-bridge.db');
  const databaseUrl =
    options.databaseUrl !== undefined
      ? options.databaseUrl
      : process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
  const storageDir =
    options.storageDir ||
    process.env.STORAGE_DIR ||
    path.resolve(__dirname, './uploads');
  const blobToken =
    options.blobToken !== undefined
      ? options.blobToken
      : process.env.BLOB_READ_WRITE_TOKEN || '';
  const sessionSecret =
    options.sessionSecret ||
    process.env.SESSION_SECRET ||
    'dev-session-secret-change-in-prod';
  const googleClientId =
    options.googleClientId !== undefined
      ? options.googleClientId
      : process.env.GOOGLE_CLIENT_ID || '';
  const corsOrigin = options.corsOrigin || process.env.CORS_ORIGIN || true;
  const maxFileSizeMb =
    options.maxFileSizeMb || parseInt(process.env.MAX_FILE_SIZE_MB || '50', 10);
  const distDir = options.distDir || path.resolve(__dirname, '../../dist');

  const repo = createRepository({
    dbPath,
    databaseUrl,
    sqlClient: options.sqlClient || null,
  });
  const storage = createFileStorage({
    storageDir,
    blobToken,
    blobApi: options.blobApi,
  });

  const app = express();
  app.set('trust proxy', 1);

  app.use(
    cors({
      origin: corsOrigin,
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  app.get('/api/health', (req, res) => {
    res.json({
      status: 'online',
      service: 'BD Print Bridge Monolith',
      version: '2.0.0',
      storage: storage.useBlob ? 'vercel-blob' : 'local-disk',
      database: repo.mode,
      timestamp: new Date().toISOString(),
    });
  });

  const requireAuth = createAuthMiddleware({ repo, sessionSecret });

  app.use(
    '/api/auth',
    createAuthRoutes({
      repo,
      sessionSecret,
      googleClientId,
      requireAuth,
      verifyGoogleToken: options.verifyGoogleToken,
    })
  );

  app.use(
    '/api/bundles',
    createBundleRoutes({
      repo,
      storage,
      maxFileSizeMb,
      requireAuth,
    })
  );

  app.use('/api/store', createStoreRoutes({ repo, storage }));

  if (fs.existsSync(path.join(distDir, 'index.html'))) {
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      return res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use((err, req, res, _next) => {
    const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : 500);
    res.status(status).json({
      success: false,
      error: err.message || 'Internal Server Error',
    });
  });

  app.locals.repo = repo;
  app.locals.storage = storage;
  app.locals.db = repo.sqliteDb || null;
  return app;
}

/* v8 ignore start */
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const PORT = process.env.PORT || 5000;
  const app = createApp();
  const cleanupTimer = setInterval(() => {
    purgeExpiredBundles(app.locals.repo, app.locals.storage);
  }, 15 * 60 * 1000);
  cleanupTimer.unref();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BD Print Bridge Monolith listening on http://0.0.0.0:${PORT}`);
  });
}
/* v8 ignore stop */
