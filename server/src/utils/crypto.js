import crypto from 'crypto';

const KEY_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/**
 * Generate a prefixed unique ID.
 */
export function generateId(prefix = 'id') {
  return `${prefix}_${crypto.randomUUID()}`;
}

/**
 * Generate an unambiguous 8-character access key formatted as XXXX-XXXX.
 */
export function generateAccessKey() {
  let raw = '';
  for (let i = 0; i < 8; i++) {
    raw += KEY_CHARS.charAt(crypto.randomInt(0, KEY_CHARS.length));
  }
  return `${raw.slice(0, 4)}-${raw.slice(4)}`;
}

/**
 * Sign a JSON payload into an HMAC-SHA256 token.
 */
export function signSessionToken(payload, secret) {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(data).digest('base64url');
  return `${data}.${sig}`;
}

/**
 * Verify and decode an HMAC-SHA256 token. Returns null if invalid or expired.
 */
export function verifySessionToken(token, secret) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [data, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', secret).update(data).digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (parsed.exp && Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
