import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createApp, purgeExpiredBundles } from '../../server/src/server.js';
import { signSessionToken } from '../../server/src/utils/crypto.js';
import { SESSION_COOKIE_NAME } from '../../server/src/middleware/auth.js';

describe('Monolith API integration tests', () => {
  let tmpDir;
  let storageDir;
  let distDir;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-api-'));
    storageDir = path.join(tmpDir, 'uploads');
    distDir = path.join(tmpDir, 'dist');
    fs.mkdirSync(distDir, { recursive: true });
    fs.writeFileSync(path.join(distDir, 'index.html'), '<html><body>SPA</body></html>');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('serves health check and SPA fallback', async () => {
    const app = createApp({ dbPath: ':memory:', storageDir, distDir });
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.status).toBe('online');

    const spa = await request(app).get('/store');
    expect(spa.status).toBe(200);
    expect(spa.text).toContain('SPA');

    const api404 = await request(app).get('/api/unknown-route');
    expect(api404.status).toBe(404);
  });

  it('handles Google auth, dev-login, /me, and logout', async () => {
    const verifyGoogleToken = vi.fn(async (cred) => {
      if (cred === 'null-payload') return null;
      if (cred === 'bad-payload') return { sub: null };
      if (cred === 'no-email') return { sub: 'g-1', email: '' };
      if (cred === 'throw-err') throw new Error('bad token');
      if (cred === 'named-token') return { sub: 'g-123', email: 'joy@example.com', name: 'Joy Named' };
      return { sub: 'g-123', email: 'joy@example.com', name: '' };
    });

    const app = createApp({
      dbPath: ':memory:',
      storageDir,
      googleClientId: 'test-client-id',
      verifyGoogleToken,
    });

    const cfg = await request(app).get('/api/auth/config');
    expect(cfg.body.googleEnabled).toBe(true);
    expect(cfg.body.devLoginEnabled).toBe(false);

    const devBlocked = await request(app).post('/api/auth/dev-login');
    expect(devBlocked.status).toBe(403);

    const missingCred = await request(app).post('/api/auth/google').send({});
    expect(missingCred.status).toBe(400);

    const noBodyCred = await request(app).post('/api/auth/google');
    expect(noBodyCred.status).toBe(400);

    const nonStringCred = await request(app).post('/api/auth/google').send({ credential: 123 });
    expect(nonStringCred.status).toBe(400);

    const badPayload = await request(app).post('/api/auth/google').send({ credential: 'bad-payload' });
    expect(badPayload.status).toBe(401);

    const nullPayload = await request(app).post('/api/auth/google').send({ credential: 'null-payload' });
    expect(nullPayload.status).toBe(401);

    const noEmail = await request(app).post('/api/auth/google').send({ credential: 'no-email' });
    expect(noEmail.status).toBe(401);

    const throwErr = await request(app).post('/api/auth/google').send({ credential: 'throw-err' });
    expect(throwErr.status).toBe(401);

    const ok = await request(app).post('/api/auth/google').send({ credential: 'valid-token' });
    expect(ok.status).toBe(200);
    expect(ok.body.user.name).toBe('joy');

    const okNamed = await request(app).post('/api/auth/google').send({ credential: 'named-token' });
    expect(okNamed.status).toBe(200);
    expect(okNamed.body.user.name).toBe('Joy Named');

    const cookie = ok.headers['set-cookie'];
    const me = await request(app).get('/api/auth/me').set('Cookie', cookie);
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('joy@example.com');

    const logout = await request(app).post('/api/auth/logout');
    expect(logout.status).toBe(200);

    const unauth = await request(app).get('/api/auth/me');
    expect(unauth.status).toBe(200);
    expect(unauth.body.user).toBeNull();

    // Protected route without auth still returns 401
    expect((await request(app).get('/api/bundles')).status).toBe(401);

    // Ghost user in signed cookie
    const ghostToken = signSessionToken(
      { userId: 'ghost_id', exp: Date.now() + 60000 },
      'dev-session-secret-change-in-prod'
    );
    const ghostMe = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `${SESSION_COOKIE_NAME}=${ghostToken}`);
    expect(ghostMe.status).toBe(200);
    expect(ghostMe.body.user).toBeNull();

    const ghostRes = await request(app)
      .get('/api/bundles')
      .set('Cookie', `${SESSION_COOKIE_NAME}=${ghostToken}`);
    expect(ghostRes.status).toBe(401);
  });

  it('rejects /api/auth/google when Google OAuth is not configured and supports dev-login', async () => {
    const app = createApp({ dbPath: ':memory:', storageDir, googleClientId: '' });
    const cfg = await request(app).get('/api/auth/config');
    expect(cfg.body.devLoginEnabled).toBe(true);

    const gRes = await request(app).post('/api/auth/google').send({ credential: 'x' });
    expect(gRes.status).toBe(503);

    const devOk = await request(app)
      .post('/api/auth/dev-login')
      .set('X-Forwarded-Proto', 'https')
      .send({ email: 'a@b.c', name: 'A' });
    expect(devOk.status).toBe(200);
    expect(devOk.headers['set-cookie'][0]).toContain('Secure');
  });

  it('enforces user isolation on /api/bundles and supports single/bundle uploads, preview, patch, delete', async () => {
    const app = createApp({ dbPath: ':memory:', storageDir, maxFileSizeMb: 1 });
    const agentA = request.agent(app);
    const agentB = request.agent(app);

    await agentA.post('/api/auth/dev-login').send({ email: 'a@test.com', name: 'User A' });
    await agentB.post('/api/auth/dev-login').send({ email: 'b@test.com', name: 'User B' });

    // Empty upload
    const empty = await agentA.post('/api/bundles').field('uploadType', 'single');
    expect(empty.status).toBe(400);

    // Unsupported file
    const badFile = await agentA
      .post('/api/bundles')
      .set('Connection', 'close')
      .attach('files', Buffer.from('zip'), 'test.zip');
    expect(badFile.status).toBe(400);

    // Single mode with 2 files rejected
    const twoInSingle = await agentA
      .post('/api/bundles')
      .field('uploadType', 'single')
      .attach('files', Buffer.from('1'), 'a.txt')
      .attach('files', Buffer.from('2'), 'b.txt');
    expect(twoInSingle.status).toBe(400);

    // Single upload success
    const singleOk = await agentA
      .post('/api/bundles')
      .field('uploadType', 'single')
      .field('allowDownload', 'false')
      .field('autoDeleteAfterPrint', 'true')
      .attach('files', Buffer.from('hello pdf'), 'doc.pdf');
    expect(singleOk.status).toBe(201);
    expect(singleOk.body.accessKey).toMatch(/^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);

    // Bundle upload success
    const bundleOk = await agentA
      .post('/api/bundles')
      .field('uploadType', 'bundle')
      .field('title', 'Tax Set')
      .attach('files', Buffer.from('f1'), 'f1.txt')
      .attach('files', Buffer.from('f2'), 'f2.png');
    expect(bundleOk.status).toBe(201);
    expect(bundleOk.body.bundle.documents).toHaveLength(2);

    // User A sees 2 bundles, User B sees 0
    const listA = await agentA.get('/api/bundles');
    const listB = await agentB.get('/api/bundles');
    expect(listA.body.bundles).toHaveLength(2);
    expect(listB.body.bundles).toHaveLength(0);

    // User B cannot view, patch, or delete User A's bundle
    const bId = bundleOk.body.bundle.id;
    const fId = bundleOk.body.bundle.documents[0].id;
    expect((await agentB.get(`/api/bundles/${bId}/files/${fId}`)).status).toBe(404);
    expect((await agentB.patch(`/api/bundles/${bId}`).send({ allowDownload: false })).status).toBe(404);
    expect((await agentB.delete(`/api/bundles/${bId}`)).status).toBe(404);

    // User A can view file, missing file 404, patch, and delete
    const fileRes = await agentA.get(`/api/bundles/${bId}/files/${fId}`);
    expect(fileRes.status).toBe(200);
    expect((await agentA.get(`/api/bundles/${bId}/files/missing`)).status).toBe(404);

    const patchRes = await agentA.patch(`/api/bundles/${bId}`).send({ allowDownload: false });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.bundle.allowDownload).toBe(false);

    const delRes = await agentA.delete(`/api/bundles/${bId}`);
    expect(delRes.status).toBe(200);
  });

  it('supports /api/store/:key lookup, inline/download streaming, printed auto-wipe, and TTL purge', async () => {
    const app = createApp({ dbPath: ':memory:', storageDir });
    const agent = request.agent(app);
    await agent.post('/api/auth/dev-login').send({ email: 'owner@test.com', name: 'Owner' });

    const up1 = await agent
      .post('/api/bundles')
      .field('uploadType', 'single')
      .field('allowDownload', 'false')
      .field('autoDeleteAfterPrint', 'true')
      .attach('files', Buffer.from('secret content'), 'nid.txt');
    const key1 = up1.body.accessKey;
    const doc1 = up1.body.bundle.documents[0].id;

    // Unknown key -> 404
    expect((await request(app).get('/api/store/XXXX-YYYY')).status).toBe(404);

    // Valid key -> returns bundle
    const storeRes = await request(app).get(`/api/store/${key1}`);
    expect(storeRes.status).toBe(200);
    expect(storeRes.body.bundle.accessKey).toBe(key1);
    expect(storeRes.body.bundle.userId).toBeUndefined();

    // Download blocked when allowDownload=false
    expect((await request(app).get(`/api/store/${key1}/files/${doc1}?download=1`)).status).toBe(403);
    // Inline view works
    expect((await request(app).get(`/api/store/${key1}/files/${doc1}`)).status).toBe(200);
    // Missing doc -> 404
    expect((await request(app).get(`/api/store/${key1}/files/nope`)).status).toBe(404);

    // Mark printed -> auto-wipes
    const printed = await request(app).post(`/api/store/${key1}/printed`);
    expect(printed.status).toBe(200);
    expect(printed.body.wiped).toBe(true);

    // Accessing wiped bundle -> 410
    expect((await request(app).get(`/api/store/${key1}`)).status).toBe(410);
    expect((await request(app).get(`/api/store/${key1}/files/${doc1}`)).status).toBe(410);
    expect((await request(app).post(`/api/store/${key1}/printed`)).status).toBe(410);
    expect((await agent.get(`/api/bundles/${up1.body.bundle.id}/files/${doc1}`)).status).toBe(410);

    // Upload with download=true and autoDelete=false, test download & missing disk file & expired purge
    const up2 = await agent
      .post('/api/bundles')
      .field('uploadType', 'single')
      .field('allowDownload', 'true')
      .field('autoDeleteAfterPrint', 'false')
      .attach('files', Buffer.from('keep me'), 'keep.txt');
    const key2 = up2.body.accessKey;
    const doc2 = up2.body.bundle.documents[0].id;

    const dl = await request(app).get(`/api/store/${key2}/files/${doc2}?download=1`);
    expect(dl.status).toBe(200);
    expect(dl.headers['content-disposition']).toContain('attachment');

    const printedKeep = await request(app).post(`/api/store/${key2}/printed`);
    expect(printedKeep.body.wiped).toBe(false);

    // Simulate missing file on disk
    const row = app.locals.db.prepare('SELECT storage_path FROM documents WHERE id = ?').get(doc2);
    fs.unlinkSync(row.storage_path);
    expect((await request(app).get(`/api/store/${key2}/files/${doc2}`)).status).toBe(410);

    // Simulate expired bundle lookup & purgeExpiredBundles
    app.locals.db
      .prepare('UPDATE bundles SET expires_at = ? WHERE id = ?')
      .run(new Date(Date.now() - 5000).toISOString(), up2.body.bundle.id);
    expect((await request(app).get(`/api/store/${key2}`)).status).toBe(404);

    // Test purgeExpiredBundles directly
    const up3 = await agent
      .post('/api/bundles')
      .field('uploadType', 'single')
      .attach('files', Buffer.from('exp'), 'exp.txt');
    app.locals.db
      .prepare('UPDATE bundles SET expires_at = ? WHERE id = ?')
      .run(new Date(Date.now() - 5000).toISOString(), up3.body.bundle.id);
    expect(await purgeExpiredBundles(app.locals.repo, app.locals.storage)).toBe(1);
    expect(await purgeExpiredBundles(app.locals.repo)).toBe(0);
  });

  it('handles LIMIT_FILE_SIZE, access key collisions, and default OAuth2Client verification', async () => {
    const { OAuth2Client } = await import('google-auth-library');
    vi.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValue({
      getPayload: () => ({
        sub: 'g-default',
        email: 'def@example.com',
        name: 'Default',
        picture: 'https://pic.test/a.png',
      }),
    });

    process.env.DB_PATH = path.join(tmpDir, 'env.db');
    process.env.STORAGE_DIR = storageDir;
    const envApp = createApp();
    delete process.env.DB_PATH;
    delete process.env.STORAGE_DIR;
    const fallbackApp = createApp();
    fallbackApp.locals.db.close();
    fs.rmSync(path.resolve('server/src/data/print-bridge.db'), { force: true });
    fs.rmSync(path.resolve('server/src/data/print-bridge.db-shm'), { force: true });
    fs.rmSync(path.resolve('server/src/data/print-bridge.db-wal'), { force: true });
    expect(envApp).toBeDefined();

    const app = createApp({
      dbPath: ':memory:',
      storageDir,
      googleClientId: 'real-client-id',
      maxFileSizeMb: 1 / 1024,
    });

    const gOk = await request(app).post('/api/auth/google').send({ credential: 'tok' });
    expect(gOk.status).toBe(200);
    expect(gOk.body.user.name).toBe('Default');
    const cookie = gOk.headers['set-cookie'];

    const tooBig = await request(app)
      .post('/api/bundles')
      .set('Cookie', cookie)
      .set('Connection', 'close')
      .attach('files', Buffer.alloc(2048, 'a'), 'big.txt');
    expect(tooBig.status).toBe(413);

    // Key collision retry test
    const cryptoMod = await import('crypto');
    let calls = 0;
    const randSpy = vi.spyOn(cryptoMod.default, 'randomInt').mockImplementation(() => {
      calls += 1;
      return calls <= 16 ? 0 : 1;
    });

    const appSmall = createApp({ dbPath: ':memory:', storageDir });
    const agent = request.agent(appSmall);
    await agent.post('/api/auth/dev-login').send({});
    const first = await agent.post('/api/bundles').attach('files', Buffer.from('1'), '1.txt');
    expect(first.body.accessKey).toBe('2222-2222');
    const second = await agent.post('/api/bundles').attach('files', Buffer.from('2'), '2.txt');
    expect(second.body.accessKey).toBe('3333-3333');
    randSpy.mockRestore();

    // Generic error handler fallback (500 + default message)
    const defaultApp = createApp({ dbPath: ':memory:', storageDir });
    const agentDef = request.agent(defaultApp);
    await agentDef.post('/api/auth/dev-login').send({});
    vi.spyOn(defaultApp.locals.repo, 'getBundlesByUser').mockRejectedValueOnce({});
    const boomRes = await agentDef.get('/api/bundles');
    expect(boomRes.status).toBe(500);
    expect(boomRes.body.error).toBe('Internal Server Error');

    // Invalid expirationHours fallback and empty PATCH body
    const upExp = await agentDef
      .post('/api/bundles')
      .field('expirationHours', '-5')
      .attach('files', Buffer.from('hi'), 'hi.txt');
    expect(upExp.status).toBe(201);
    const upExpValid = await agentDef
      .post('/api/bundles')
      .field('expirationHours', '12')
      .attach('files', Buffer.from('hi2'), 'hi2.txt');
    expect(upExpValid.status).toBe(201);
    const patchEmpty = await agentDef.patch(`/api/bundles/${upExp.body.bundle.id}`);
    expect(patchEmpty.status).toBe(200);
  });
});
