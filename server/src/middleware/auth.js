import { verifySessionToken } from '../utils/crypto.js';

export const SESSION_COOKIE_NAME = 'pb_session';

/**
 * Express middleware that authenticates requests via signed httpOnly session cookie.
 */
export function createAuthMiddleware({ repo, sessionSecret }) {
  return async (req, res, next) => {
    const token = req.cookies?.[SESSION_COOKIE_NAME];
    const payload = verifySessionToken(token, sessionSecret);

    if (!payload || !payload.userId) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required. Please sign in.',
      });
    }

    const user = await repo.getUserById(payload.userId);
    if (!user) {
      return res.status(401).json({
        success: false,
        error: 'Session user not found. Please sign in again.',
      });
    }

    req.user = user;
    return next();
  };
}
