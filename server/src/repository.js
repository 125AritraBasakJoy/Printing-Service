import { neon } from '@neondatabase/serverless';
import {
  createDatabase,
  upsertUser as sqliteUpsertUser,
  getUserById as sqliteGetUserById,
  createBundleWithDocuments as sqliteCreateBundle,
  getBundlesByUser as sqliteGetBundlesByUser,
  getBundleByIdForUser as sqliteGetBundleByIdForUser,
  getBundleByKey as sqliteGetBundleByKey,
  updateBundleSettings as sqliteUpdateBundleSettings,
  markBundlePrinted as sqliteMarkBundlePrinted,
  deleteBundle as sqliteDeleteBundle,
  getExpiredBundles as sqliteGetExpiredBundles,
} from './db.js';
import { generateId } from './utils/crypto.js';

function mapPgUser(row) {
  return {
    id: row.id,
    googleSub: row.google_sub,
    email: row.email,
    name: row.name,
    avatarUrl: row.avatar_url,
    createdAt: row.created_at,
  };
}

function mapPgDoc(row) {
  return {
    id: row.id,
    bundleId: row.bundle_id,
    originalName: row.original_name,
    mimeType: row.mime_type,
    fileSize: Number(row.file_size),
    storagePath: row.storage_path,
    createdAt: row.created_at,
  };
}

function mapPgBundle(row, docs) {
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
    documents: docs,
  };
}

/**
 * Create a unified async repository backed by:
 * - Neon Postgres when databaseUrl is provided (Vercel production)
 * - SQLite (better-sqlite3) otherwise (local monolith & tests)
 */
export function createRepository({ dbPath, databaseUrl = '', sqlClient = null }) {
  if (!databaseUrl && !sqlClient) {
    const db = createDatabase(dbPath);
    return {
      mode: 'sqlite',
      sqliteDb: db,
      async upsertUser(data) {
        return sqliteUpsertUser(db, data);
      },
      async getUserById(id) {
        return sqliteGetUserById(db, id);
      },
      async createBundleWithDocuments(bundleData, docsData) {
        return sqliteCreateBundle(db, bundleData, docsData);
      },
      async getBundlesByUser(userId) {
        return sqliteGetBundlesByUser(db, userId);
      },
      async getBundleByIdForUser(bundleId, userId) {
        return sqliteGetBundleByIdForUser(db, bundleId, userId);
      },
      async getBundleByKey(accessKey) {
        return sqliteGetBundleByKey(db, accessKey);
      },
      async updateBundleSettings(bundleId, userId, updates) {
        return sqliteUpdateBundleSettings(db, bundleId, userId, updates);
      },
      async markBundlePrinted(bundleId, shouldWipe) {
        return sqliteMarkBundlePrinted(db, bundleId, shouldWipe);
      },
      async deleteBundle(bundleId) {
        return sqliteDeleteBundle(db, bundleId);
      },
      async getExpiredBundles(nowIso) {
        return sqliteGetExpiredBundles(db, nowIso);
      },
      close() {
        db.close();
      },
    };
  }

  const sql = sqlClient || neon(databaseUrl);
  let schemaPromise = null;

  async function ensureSchema() {
    if (!schemaPromise) {
      schemaPromise = (async () => {
        await sql`
          CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            google_sub TEXT UNIQUE NOT NULL,
            email TEXT NOT NULL,
            name TEXT NOT NULL,
            avatar_url TEXT DEFAULT '',
            created_at TEXT NOT NULL
          )
        `;
        await sql`
          CREATE TABLE IF NOT EXISTS bundles (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            access_key TEXT UNIQUE NOT NULL,
            title TEXT NOT NULL,
            upload_type TEXT NOT NULL,
            allow_download BOOLEAN NOT NULL DEFAULT TRUE,
            auto_delete_after_print BOOLEAN NOT NULL DEFAULT FALSE,
            status TEXT NOT NULL DEFAULT 'active',
            expires_at TEXT NOT NULL,
            created_at TEXT NOT NULL
          )
        `;
        await sql`
          CREATE TABLE IF NOT EXISTS documents (
            id TEXT PRIMARY KEY,
            bundle_id TEXT NOT NULL REFERENCES bundles(id) ON DELETE CASCADE,
            original_name TEXT NOT NULL,
            mime_type TEXT NOT NULL,
            file_size INTEGER NOT NULL,
            storage_path TEXT NOT NULL,
            created_at TEXT NOT NULL
          )
        `;
      })();
    }
    return schemaPromise;
  }

  return {
    mode: 'postgres',

    async upsertUser({ googleSub, email, name, avatarUrl = '' }) {
      await ensureSchema();
      const existing = await sql`SELECT * FROM users WHERE google_sub = ${googleSub}`;
      if (existing.length > 0) {
        const updated = await sql`
          UPDATE users SET email = ${email}, name = ${name}, avatar_url = ${avatarUrl}
          WHERE id = ${existing[0].id}
          RETURNING *
        `;
        return mapPgUser(updated[0]);
      }
      const id = generateId('usr');
      const createdAt = new Date().toISOString();
      const inserted = await sql`
        INSERT INTO users (id, google_sub, email, name, avatar_url, created_at)
        VALUES (${id}, ${googleSub}, ${email}, ${name}, ${avatarUrl}, ${createdAt})
        RETURNING *
      `;
      return mapPgUser(inserted[0]);
    },

    async getUserById(id) {
      await ensureSchema();
      const rows = await sql`SELECT * FROM users WHERE id = ${id}`;
      return rows.length > 0 ? mapPgUser(rows[0]) : null;
    },

    async createBundleWithDocuments(bundleData, docsData) {
      await ensureSchema();
      await sql`
        INSERT INTO bundles (
          id, user_id, access_key, title, upload_type,
          allow_download, auto_delete_after_print, status, expires_at, created_at
        ) VALUES (
          ${bundleData.id}, ${bundleData.userId}, ${bundleData.accessKey}, ${bundleData.title},
          ${bundleData.uploadType}, ${bundleData.allowDownload}, ${bundleData.autoDeleteAfterPrint},
          'active', ${bundleData.expiresAt}, ${bundleData.createdAt}
        )
      `;
      for (const doc of docsData) {
        await sql`
          INSERT INTO documents (
            id, bundle_id, original_name, mime_type, file_size, storage_path, created_at
          ) VALUES (
            ${doc.id}, ${bundleData.id}, ${doc.originalName}, ${doc.mimeType},
            ${doc.fileSize}, ${doc.storagePath}, ${doc.createdAt}
          )
        `;
      }
      return this.getBundleByIdForUser(bundleData.id, bundleData.userId);
    },

    async getBundlesByUser(userId) {
      await ensureSchema();
      const rows = await sql`
        SELECT * FROM bundles WHERE user_id = ${userId} ORDER BY created_at DESC
      `;
      const result = [];
      for (const row of rows) {
        const docs = await sql`
          SELECT * FROM documents WHERE bundle_id = ${row.id} ORDER BY created_at ASC
        `;
        result.push(mapPgBundle(row, docs.map(mapPgDoc)));
      }
      return result;
    },

    async getBundleByIdForUser(bundleId, userId) {
      await ensureSchema();
      const rows = await sql`
        SELECT * FROM bundles WHERE id = ${bundleId} AND user_id = ${userId}
      `;
      if (rows.length === 0) return null;
      const docs = await sql`
        SELECT * FROM documents WHERE bundle_id = ${rows[0].id} ORDER BY created_at ASC
      `;
      return mapPgBundle(rows[0], docs.map(mapPgDoc));
    },

    async getBundleByKey(accessKey) {
      await ensureSchema();
      const normalized = accessKey.trim().toUpperCase();
      const rows = await sql`SELECT * FROM bundles WHERE access_key = ${normalized}`;
      if (rows.length === 0) return null;
      const docs = await sql`
        SELECT * FROM documents WHERE bundle_id = ${rows[0].id} ORDER BY created_at ASC
      `;
      return mapPgBundle(rows[0], docs.map(mapPgDoc));
    },

    async updateBundleSettings(bundleId, userId, updates) {
      const existing = await this.getBundleByIdForUser(bundleId, userId);
      if (!existing) return null;
      const allowDownload =
        updates.allowDownload !== undefined ? updates.allowDownload : existing.allowDownload;
      const autoDeleteAfterPrint =
        updates.autoDeleteAfterPrint !== undefined
          ? updates.autoDeleteAfterPrint
          : existing.autoDeleteAfterPrint;
      await sql`
        UPDATE bundles
        SET allow_download = ${allowDownload}, auto_delete_after_print = ${autoDeleteAfterPrint}
        WHERE id = ${bundleId} AND user_id = ${userId}
      `;
      return this.getBundleByIdForUser(bundleId, userId);
    },

    async markBundlePrinted(bundleId, shouldWipe) {
      await ensureSchema();
      const newStatus = shouldWipe ? 'wiped' : 'printed';
      const rows = await sql`
        UPDATE bundles SET status = ${newStatus} WHERE id = ${bundleId} RETURNING *
      `;
      if (rows.length === 0) return null;
      const docs = await sql`
        SELECT * FROM documents WHERE bundle_id = ${rows[0].id} ORDER BY created_at ASC
      `;
      return mapPgBundle(rows[0], docs.map(mapPgDoc));
    },

    async deleteBundle(bundleId) {
      await ensureSchema();
      const docs = await sql`SELECT * FROM documents WHERE bundle_id = ${bundleId}`;
      await sql`DELETE FROM bundles WHERE id = ${bundleId}`;
      return docs.map(mapPgDoc);
    },

    async getExpiredBundles(nowIso) {
      await ensureSchema();
      const rows = await sql`SELECT * FROM bundles WHERE expires_at < ${nowIso}`;
      const result = [];
      for (const row of rows) {
        const docs = await sql`SELECT * FROM documents WHERE bundle_id = ${row.id}`;
        result.push(mapPgBundle(row, docs.map(mapPgDoc)));
      }
      return result;
    },

    close() {},
  };
}
