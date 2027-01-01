import express from 'express';
import { OAuth2Client } from 'google-auth-library';
import { signSessionToken, verifySessionToken } from '../utils/crypto.js';
import { SESSION_COOKIE_NAME } from '../middleware/auth.js';

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function setSessionCookie(req, res, user, sessionSecret) {
  const token = signSessionToken(
    { userId: user.id, exp: Date.now() + SESSION_TTL_MS },
    sessionSecret
  );
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps,
    maxAge: SESSION_TTL_MS,
    path: '/',
  });
}

/**
 * Create authentication routes for Google OAuth2 and local dev-mode fallback.
 */
export function createAuthRoutes({
  repo,
  sessionSecret,
  googleClientId = '',
  verifyGoogleToken,
}) {
  const router = express.Router();
  const oauthClient = googleClientId ? new OAuth2Client(googleClientId) : null;

  const verifyIdToken =
    verifyGoogleToken ||
    (async (credential) => {
      const ticket = await oauthClient.verifyIdToken({
        idToken: credential,
        audience: googleClientId,
      });
      return ticket.getPayload();
    });

  router.get('/config', (req, res) => {
    res.json({
      success: true,
      googleEnabled: Boolean(googleClientId),
      googleClientId: googleClientId || null,
      devLoginEnabled: !googleClientId,
    });
  });

  router.post('/google', async (req, res) => {
    if (!googleClientId && !verifyGoogleToken) {
      return res.status(503).json({
        success: false,
        error: 'Google OAuth is not configured on this server.',
      });
    }

    const { credential } = req.body;
    if (!credential || typeof credential !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'Missing Google credential token.',
      });
    }

    try {
      const payload = await verifyIdToken(credential);
      if (!payload || !payload.sub || !payload.email) {
        return res.status(401).json({
          success: false,
          error: 'Invalid Google token payload.',
        });
      }

      const user = await repo.upsertUser({
        googleSub: payload.sub,
        email: payload.email,
        name: payload.name || payload.email.split('@')[0],
        avatarUrl: payload.picture || '',
      });

      setSessionCookie(req, res, user, sessionSecret);
      return res.json({ success: true, user });
    } catch {
      return res.status(401).json({
        success: false,
        error: 'Google authentication failed.',
      });
    }
  });

  router.post('/dev-login', async (req, res) => {
    if (googleClientId) {
      return res.status(403).json({
        success: false,
        error: 'Dev login is disabled when Google OAuth is configured.',
      });
    }

    const email = (req.body?.email || 'demo@local.dev').trim();
    const name = (req.body?.name || 'Demo Customer').trim();
    const user = await repo.upsertUser({
      googleSub: `dev:${email}`,
      email,
      name,
      avatarUrl: '',
    });

    setSessionCookie(req, res, user, sessionSecret);
    return res.json({ success: true, user });
  });

  router.get('/me', async (req, res) => {
    const token = req.cookies?.[SESSION_COOKIE_NAME];
    const payload = verifySessionToken(token, sessionSecret);
    if (!payload || !payload.userId) {
      return res.json({ success: true, user: null });
    }
    const user = await repo.getUserById(payload.userId);
    return res.json({ success: true, user: user || null });
  });

  router.post('/logout', (req, res) => {
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    res.json({ success: true });
  });

  return router;
}
