import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  createDatabase,
  upsertUser,
  getUserById,
  createBundleWithDocuments,
  getBundleByIdForUser,
  updateBundleSettings,
  markBundlePrinted,
  getExpiredBundles,
} from '../../server/src/db.js';
import {
  generateAccessKey,
  generateId,
  signSessionToken,
  verifySessionToken,
} from '../../server/src/utils/crypto.js';
import { isAllowedFile, safeDeleteFile } from '../../server/src/utils/files.js';

describe('crypto & files utilities', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('generates IDs and XXXX-XXXX access keys', () => {
    expect(generateId()).toMatch(/^id_/);
    expect(generateAccessKey()).toMatch(/^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);
  });

  it('signs and verifies tokens, rejecting invalid, tampered, malformed, or expired tokens', () => {
    const secret = 'test-secret';
    const valid = signSessionToken({ userId: 'u1', exp: Date.now() + 60000 }, secret);
    expect(verifySessionToken(valid, secret)?.userId).toBe('u1');

    expect(verifySessionToken(null, secret)).toBeNull();
    expect(verifySessionToken('only-one-part', secret)).toBeNull();
    expect(verifySessionToken(`${valid}tamper`, secret)).toBeNull();
    expect(verifySessionToken(valid, 'wrong-secret')).toBeNull();

    const expired = signSessionToken({ userId: 'u1', exp: Date.now() - 1000 }, secret);
    expect(verifySessionToken(expired, secret)).toBeNull();

    const badJsonToken = signSessionToken('placeholder', secret).replace(
      /^[^.]+/,
      Buffer.from('{not-json').toString('base64url')
    );
    const [badData] = badJsonToken.split('.');
    const reSignedBad = signSessionToken({ x: 1 }, secret);
    expect(verifySessionToken(`invalid.${reSignedBad.split('.')[1]}`, secret)).toBeNull();
    expect(badData.length).toBeGreaterThan(0);
  });

  it('handles malformed JSON inside a validly signed token', async () => {
    const cryptoMod = await import('crypto');
    const secret = 's';
    const data = Buffer.from('{bad-json', 'utf8').toString('base64url');
    const sig = cryptoMod.default.createHmac('sha256', secret).update(data).digest('base64url');
    expect(verifySessionToken(`${data}.${sig}`, secret)).toBeNull();
  });

  it('validates allowed file types and handles safeDeleteFile edge cases', () => {
    expect(isAllowedFile({ mimetype: 'application/pdf', originalname: 'a.pdf' })).toBe(true);
    expect(isAllowedFile({ mimetype: 'application/octet-stream', originalname: 'note.TXT' })).toBe(true);
    expect(isAllowedFile({ mimetype: 'application/zip', originalname: 'archive.zip' })).toBe(false);

    safeDeleteFile(null);
    safeDeleteFile('/tmp/definitely-does-not-exist-12345.txt');

    vi.spyOn(fs, 'existsSync').mockReturnValue(true);
    vi.spyOn(fs, 'unlinkSync').mockImplementation(() => {
      throw new Error('EPERM');
    });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    safeDeleteFile('/tmp/locked-file.txt');
    expect(errSpy).toHaveBeenCalled();
  });
});

describe('SQLite db layer', () => {
  it('creates file-backed db, upserts users, manages bundles and handles missing records', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-db-'));
    const dbFile = path.join(tmpDir, 'nested', 'test.db');
    const db = createDatabase(dbFile);

    const user1 = upsertUser(db, {
      googleSub: 'sub-1',
      email: 'a@example.com',
      name: 'Alice',
    });
    expect(user1.name).toBe('Alice');

    const user1Updated = upsertUser(db, {
      googleSub: 'sub-1',
      email: 'alice@example.com',
      name: 'Alice B',
      avatarUrl: 'https://img.test/a.png',
    });
    expect(user1Updated.id).toBe(user1.id);
    expect(user1Updated.name).toBe('Alice B');
    expect(getUserById(db, 'missing')).toBeNull();

    const bundle = createBundleWithDocuments(
      db,
      {
        id: 'bnd_1',
        userId: user1.id,
        accessKey: 'AAAA-BBBB',
        title: 'My Bundle',
        uploadType: 'bundle',
        allowDownload: true,
        autoDeleteAfterPrint: false,
        expiresAt: new Date(Date.now() - 1000).toISOString(),
        createdAt: new Date().toISOString(),
      },
      [
        {
          id: 'doc_1',
          originalName: 'doc1.pdf',
          mimeType: 'application/pdf',
          fileSize: 100,
          storagePath: '/tmp/doc1.pdf',
          createdAt: new Date().toISOString(),
        },
      ]
    );
    expect(bundle.documents).toHaveLength(1);
    expect(getBundleByIdForUser(db, 'bnd_1', 'other-user')).toBeNull();
    expect(updateBundleSettings(db, 'bnd_1', 'other-user', { allowDownload: false })).toBeNull();

    const sameSettings = updateBundleSettings(db, 'bnd_1', user1.id, {});
    expect(sameSettings.allowDownload).toBe(true);

    const toggledAutoDelete = updateBundleSettings(db, 'bnd_1', user1.id, {
      autoDeleteAfterPrint: true,
    });
    expect(toggledAutoDelete.autoDeleteAfterPrint).toBe(true);

    expect(markBundlePrinted(db, 'non-existent', false)).toBeNull();
    expect(getExpiredBundles(db, new Date().toISOString())).toHaveLength(1);

    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
});
