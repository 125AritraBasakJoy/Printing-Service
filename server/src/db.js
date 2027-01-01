import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { generateId } from './utils/crypto.js';

/**
 * Initialize SQLite database and schema.
 * Supports ':memory:' for isolated unit/integration tests.
 */
export function createDatabase(dbPath) {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      google_sub TEXT UNIQUE NOT NULL,
      email TEXT NOT NULL,
      name TEXT NOT NULL,
      avatar_url TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bundles (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      access_key TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      upload_type TEXT NOT NULL CHECK(upload_type IN ('single', 'bundle')),
      allow_download INTEGER NOT NULL DEFAULT 1,
      auto_delete_after_print INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'printed', 'wiped')),
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      bundle_id TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      storage_path TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (bundle_id) REFERENCES bundles(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_bundles_user_id ON bundles(user_id);
    CREATE INDEX IF NOT EXISTS idx_bundles_access_key ON bundles(access_key);
    CREATE INDEX IF NOT EXISTS idx_documents_bundle_id ON documents(bundle_id);
  `);

  return db;
}

function mapDocumentRow(row) {
  return {
    id: row.id,
    bundleId: row.bundle_id,
    originalName: row.original_name,
    mimeType: row.mime_type,
    fileSize: row.file_size,
    storagePath: row.storage_path,
    createdAt: row.created_at,
  };
}

function mapBundleRow(row, documents = []) {
  return {
    id: row.id,
    userId: row.user_id,
    accessKey: row.access_key,
    title: row.title,
    uploadType: row.upload_type,
    allowDownload: Boolean(row.allow_download),
    autoDeleteAfterPrint: Boolean(row.auto_delete_after_print),
    status: row.status,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    documents,
  };
}

export function upsertUser(db, { googleSub, email, name, avatarUrl = '' }) {
  const existing = db.prepare('SELECT * FROM users WHERE google_sub = ?').get(googleSub);
  if (existing) {
    db.prepare('UPDATE users SET email = ?, name = ?, avatar_url = ? WHERE id = ?').run(
      email,
      name,
      avatarUrl,
      existing.id
    );
    return getUserById(db, existing.id);
  }

  const id = generateId('usr');
  const createdAt = new Date().toISOString();
  db.prepare(
    'INSERT INTO users (id, google_sub, email, name, avatar_url, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(id, googleSub, email, name, avatarUrl, createdAt);

  return getUserById(db, id);
}

export function getUserById(db, id) {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!row) return null;
  return {
    id: row.id,
    googleSub: row.google_sub,
    email: row.email,
    name: row.name,
    avatarUrl: row.avatar_url,
    createdAt: row.created_at,
  };
}

export function createBundleWithDocuments(db, bundleData, documentsData) {
  const insertBundle = db.prepare(`
    INSERT INTO bundles (
      id, user_id, access_key, title, upload_type,
      allow_download, auto_delete_after_print, status, expires_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
  `);

  const insertDoc = db.prepare(`
    INSERT INTO documents (
      id, bundle_id, original_name, mime_type, file_size, storage_path, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const runTx = db.transaction(() => {
    insertBundle.run(
      bundleData.id,
      bundleData.userId,
      bundleData.accessKey,
      bundleData.title,
      bundleData.uploadType,
      bundleData.allowDownload ? 1 : 0,
      bundleData.autoDeleteAfterPrint ? 1 : 0,
      bundleData.expiresAt,
      bundleData.createdAt
    );

    for (const doc of documentsData) {
      insertDoc.run(
        doc.id,
        bundleData.id,
        doc.originalName,
        doc.mimeType,
        doc.fileSize,
        doc.storagePath,
        doc.createdAt
      );
    }
  });

  runTx();
  return getBundleByIdForUser(db, bundleData.id, bundleData.userId);
}

export function getBundlesByUser(db, userId) {
  const rows = db
    .prepare('SELECT * FROM bundles WHERE user_id = ? ORDER BY created_at DESC')
    .all(userId);

  const docStmt = db.prepare('SELECT * FROM documents WHERE bundle_id = ? ORDER BY created_at ASC');
  return rows.map((row) => {
    const docs = docStmt.all(row.id).map(mapDocumentRow);
    return mapBundleRow(row, docs);
  });
}

export function getBundleByIdForUser(db, bundleId, userId) {
  const row = db
    .prepare('SELECT * FROM bundles WHERE id = ? AND user_id = ?')
    .get(bundleId, userId);
  if (!row) return null;
  const docs = db
    .prepare('SELECT * FROM documents WHERE bundle_id = ? ORDER BY created_at ASC')
    .all(row.id)
    .map(mapDocumentRow);
  return mapBundleRow(row, docs);
}

export function getBundleByKey(db, accessKey) {
  const normalized = accessKey.trim().toUpperCase();
  const row = db.prepare('SELECT * FROM bundles WHERE access_key = ?').get(normalized);
  if (!row) return null;
  const docs = db
    .prepare('SELECT * FROM documents WHERE bundle_id = ? ORDER BY created_at ASC')
    .all(row.id)
    .map(mapDocumentRow);
  return mapBundleRow(row, docs);
}

export function updateBundleSettings(db, bundleId, userId, updates) {
  const existing = getBundleByIdForUser(db, bundleId, userId);
  if (!existing) return null;

  const allowDownload =
    updates.allowDownload !== undefined ? updates.allowDownload : existing.allowDownload;
  const autoDeleteAfterPrint =
    updates.autoDeleteAfterPrint !== undefined
      ? updates.autoDeleteAfterPrint
      : existing.autoDeleteAfterPrint;

  db.prepare(
    'UPDATE bundles SET allow_download = ?, auto_delete_after_print = ? WHERE id = ? AND user_id = ?'
  ).run(allowDownload ? 1 : 0, autoDeleteAfterPrint ? 1 : 0, bundleId, userId);

  return getBundleByIdForUser(db, bundleId, userId);
}

export function markBundlePrinted(db, bundleId, shouldWipe) {
  const newStatus = shouldWipe ? 'wiped' : 'printed';
  db.prepare('UPDATE bundles SET status = ? WHERE id = ?').run(newStatus, bundleId);
  const row = db.prepare('SELECT * FROM bundles WHERE id = ?').get(bundleId);
  if (!row) return null;
  const docs = db
    .prepare('SELECT * FROM documents WHERE bundle_id = ? ORDER BY created_at ASC')
    .all(row.id)
    .map(mapDocumentRow);
  return mapBundleRow(row, docs);
}

export function deleteBundle(db, bundleId) {
  const docs = db
    .prepare('SELECT * FROM documents WHERE bundle_id = ?')
    .all(bundleId)
    .map(mapDocumentRow);
  db.prepare('DELETE FROM bundles WHERE id = ?').run(bundleId);
  return docs;
}

export function getExpiredBundles(db, nowIso) {
  const rows = db.prepare('SELECT * FROM bundles WHERE expires_at < ?').all(nowIso);
  const docStmt = db.prepare('SELECT * FROM documents WHERE bundle_id = ?');
  return rows.map((row) => mapBundleRow(row, docStmt.all(row.id).map(mapDocumentRow)));
}
