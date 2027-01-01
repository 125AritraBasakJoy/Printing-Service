import { describe, it, expect, vi, afterEach } from 'vitest';
import request from 'supertest';
import { createRepository } from '../../server/src/repository.js';
import { createFileStorage } from '../../server/src/storage.js';
import { createApp } from '../../server/src/server.js';

describe('Vercel adapters (Neon Postgres repository & Vercel Blob storage)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('supports Postgres mode in createRepository with mocked sqlClient', async () => {
    const users = [];
    const bundles = [];
    const docs = [];

    const sqlMock = vi.fn(async (strings, ...values) => {
      const query = strings.join('?').replace(/\s+/g, ' ').trim();
      if (query.startsWith('CREATE TABLE')) return [];
      if (query.startsWith('SELECT * FROM users WHERE google_sub')) {
        return users.filter((u) => u.google_sub === values[0]);
      }
      if (query.startsWith('UPDATE users')) {
        const u = users.find((x) => x.id === values[3]);
        u.email = values[0];
        u.name = values[1];
        u.avatar_url = values[2];
        return [u];
      }
      if (query.startsWith('INSERT INTO users')) {
        const u = {
          id: values[0],
          google_sub: values[1],
          email: values[2],
          name: values[3],
          avatar_url: values[4],
          created_at: values[5],
        };
        users.push(u);
        return [u];
      }
      if (query.startsWith('SELECT * FROM users WHERE id')) {
        return users.filter((u) => u.id === values[0]);
      }
      if (query.startsWith('INSERT INTO bundles')) {
        bundles.push({
          id: values[0],
          user_id: values[1],
          access_key: values[2],
          title: values[3],
          upload_type: values[4],
          allow_download: values[5],
          auto_delete_after_print: values[6],
          status: 'active',
          expires_at: values[7],
          created_at: values[8],
        });
        return [];
      }
      if (query.startsWith('INSERT INTO documents')) {
        docs.push({
          id: values[0],
          bundle_id: values[1],
          original_name: values[2],
          mime_type: values[3],
          file_size: values[4],
          storage_path: values[5],
          created_at: values[6],
        });
        return [];
      }
      if (query.startsWith('SELECT * FROM bundles WHERE user_id')) {
        return bundles.filter((b) => b.user_id === values[0]);
      }
      if (query.startsWith('SELECT * FROM bundles WHERE id = ? AND user_id')) {
        return bundles.filter((b) => b.id === values[0] && b.user_id === values[1]);
      }
      if (query.startsWith('SELECT * FROM bundles WHERE access_key')) {
        return bundles.filter((b) => b.access_key === values[0]);
      }
      if (query.startsWith('SELECT * FROM bundles WHERE expires_at')) {
        return bundles.filter((b) => b.expires_at < values[0]);
      }
      if (query.startsWith('SELECT * FROM documents WHERE bundle_id')) {
        return docs.filter((d) => d.bundle_id === values[0]);
      }
      if (query.startsWith('UPDATE bundles SET allow_download')) {
        const b = bundles.find((x) => x.id === values[2] && x.user_id === values[3]);
        b.allow_download = values[0];
        b.auto_delete_after_print = values[1];
        return [];
      }
      if (query.startsWith('UPDATE bundles SET status')) {
        const b = bundles.find((x) => x.id === values[1]);
        if (!b) return [];
        b.status = values[0];
        return [b];
      }
      if (query.startsWith('DELETE FROM bundles')) {
        const idx = bundles.findIndex((x) => x.id === values[0]);
        if (idx >= 0) bundles.splice(idx, 1);
        return [];
      }
      return [];
    });

    const repo = createRepository({ sqlClient: sqlMock });
    expect(repo.mode).toBe('postgres');

    const u1 = await repo.upsertUser({ googleSub: 'g1', email: 'a@b.c', name: 'A' });
    const u1Updated = await repo.upsertUser({
      googleSub: 'g1',
      email: 'a2@b.c',
      name: 'A2',
      avatarUrl: 'https://pic',
    });
    expect(u1Updated.id).toBe(u1.id);
    expect(await repo.getUserById(u1.id)).not.toBeNull();
    expect(await repo.getUserById('missing')).toBeNull();

    const created = await repo.createBundleWithDocuments(
      {
        id: 'b1',
        userId: u1.id,
        accessKey: 'AAAA-BBBB',
        title: 'PG Bundle',
        uploadType: 'single',
        allowDownload: true,
        autoDeleteAfterPrint: false,
        expiresAt: new Date(Date.now() - 1000).toISOString(),
        createdAt: new Date().toISOString(),
      },
      [
        {
          id: 'd1',
          originalName: 'doc.pdf',
          mimeType: 'application/pdf',
          fileSize: 123,
          storagePath: 'https://blob.vercel.test/doc.pdf',
          createdAt: new Date().toISOString(),
        },
      ]
    );
    expect(created.title).toBe('PG Bundle');
    expect(await repo.getBundlesByUser(u1.id)).toHaveLength(1);
    expect(await repo.getBundleByIdForUser('b1', 'wrong')).toBeNull();
    expect(await repo.getBundleByKey('aaaa-bbbb')).not.toBeNull();
    expect(await repo.getBundleByKey('missing')).toBeNull();

    expect(await repo.updateBundleSettings('b1', 'wrong', {})).toBeNull();
    const same = await repo.updateBundleSettings('b1', u1.id, {});
    expect(same.allowDownload).toBe(true);
    const updated = await repo.updateBundleSettings('b1', u1.id, {
      allowDownload: false,
      autoDeleteAfterPrint: true,
    });
    expect(updated.allowDownload).toBe(false);

    expect(await repo.markBundlePrinted('missing', false)).toBeNull();
    expect((await repo.markBundlePrinted('b1', true)).status).toBe('wiped');
    expect(await repo.getExpiredBundles(new Date().toISOString())).toHaveLength(1);

    const deletedDocs = await repo.deleteBundle('b1');
    expect(deletedDocs).toHaveLength(1);
    repo.close();
  });

  it('supports Vercel Blob storage adapter and integrates with createApp', async () => {
    const put = vi.fn(async (name) => ({ url: `https://blob.vercel.test/${name}` }));
    const del = vi.fn(async () => {});

    const storage = createFileStorage({
      storageDir: '/tmp/unused',
      blobToken: 'vercel_blob_rw_test',
      blobApi: { put, del },
    });
    expect(storage.useBlob).toBe(true);

    const savedUrl = await storage.saveFile({
      originalname: 'my file.pdf',
      mimetype: 'application/pdf',
      buffer: Buffer.from('pdf-bytes'),
    });
    expect(savedUrl).toContain('https://blob.vercel.test/printdrop/');
    expect(await storage.fileExists(savedUrl)).toBe(true);

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('pdf-bytes', { status: 200 }))
      .mockResolvedValueOnce(new Response('gone', { status: 404 }));

    const resOk = { send: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn() };
    await storage.sendFile(savedUrl, resOk);
    expect(resOk.send).toHaveBeenCalled();

    const res410 = { send: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn() };
    await storage.sendFile(savedUrl, res410);
    expect(res410.status).toHaveBeenCalledWith(410);

    await storage.deleteFiles([{ storagePath: savedUrl }]);
    expect(del).toHaveBeenCalledWith([savedUrl], { token: 'vercel_blob_rw_test' });

    const app = createApp({
      dbPath: ':memory:',
      blobToken: 'vercel_blob_rw_test',
      blobApi: { put, del },
    });
    const health = await request(app).get('/api/health');
    expect(health.body.storage).toBe('vercel-blob');
    expect(health.body.database).toBe('sqlite');
    app.locals.repo.close();

    // Cover options.databaseUrl, DATABASE_URL & POSTGRES_URL env fallback & neon(databaseUrl) initialization
    const pgDirect = createApp({
      dbPath: ':memory:',
      databaseUrl: 'postgres://user:pass@localhost:5432/db0',
    });
    expect(pgDirect.locals.repo.mode).toBe('postgres');

    process.env.DATABASE_URL = 'postgres://user:pass@localhost:5432/db1';
    const pgApp1 = createApp({ dbPath: ':memory:' });
    delete process.env.DATABASE_URL;
    expect(pgApp1.locals.repo.mode).toBe('postgres');

    process.env.POSTGRES_URL = 'postgres://user:pass@localhost:5432/db';
    const pgApp = createApp({ dbPath: ':memory:' });
    delete process.env.POSTGRES_URL;
    expect(pgApp.locals.repo.mode).toBe('postgres');
    expect(pgApp.locals.db).toBeNull();
  });
});
