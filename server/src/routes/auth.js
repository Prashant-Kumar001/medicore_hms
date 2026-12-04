import { Router } from 'express';
import { z } from 'zod';
import { User } from '../models/User.js';
import { permissionsFor } from '../config/permissions.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { loginLimiter } from '../middleware/security.js';
import { auditEvent } from '../middleware/audit.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/helpers.js';
import { env } from '../config/env.js';
import { signAccessToken, signRefreshToken, verifyRefreshToken, hashToken, refreshCookieOptions } from '../services/tokens.js';

const router = Router();

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128)
  .regex(/[a-z]/, 'Password needs a lowercase letter')
  .regex(/[A-Z]/, 'Password needs an uppercase letter')
  .regex(/\d/, 'Password needs a digit');

const MAX_FAILED = 5;
const LOCK_MINUTES = 15;
const MAX_SESSIONS = 5;

function publicUser(user) {
  const json = user.toJSON();
  return { ...json, permissions: permissionsFor(user.role) };
}

async function startSession(user, res) {
  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user);
  const expiresAt = new Date(Date.now() + env.refreshTtlDays * 86400000);
  const fresh = (user.refreshTokens || []).filter((t) => t.expiresAt > new Date()).slice(-(MAX_SESSIONS - 1));
  fresh.push({ hash: hashToken(refreshToken), expiresAt });
  user.refreshTokens = fresh;
  await user.save();
  res.cookie('refreshToken', refreshToken, refreshCookieOptions);
  return accessToken;
}

router.post(
  '/login',
  loginLimiter,
  validate({ body: z.object({ email: z.string().email(), password: z.string().min(1).max(128) }) }),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    const user = await User.findOne({ email: email.toLowerCase() }).select('+passwordHash +failedLogins +lockUntil +refreshTokens');
    const generic = ApiError.unauthorized('Invalid email or password');

    if (!user || !user.isActive) throw generic;
    if (user.lockUntil && user.lockUntil > new Date()) {
      const mins = Math.ceil((user.lockUntil - Date.now()) / 60000);
      throw new ApiError(423, `Account locked due to repeated failed logins. Try again in ${mins} minute(s).`);
    }

    const ok = await user.verifyPassword(password);
    if (!ok) {
      user.failedLogins = (user.failedLogins || 0) + 1;
      if (user.failedLogins >= MAX_FAILED) {
        user.lockUntil = new Date(Date.now() + LOCK_MINUTES * 60000);
        user.failedLogins = 0;
      }
      await user.save();
      await auditEvent({ user: user._id, userName: user.name, role: user.role, action: 'LOGIN_FAILED', ip: req.ip, status: 401 });
      throw generic;
    }

    user.failedLogins = 0;
    user.lockUntil = undefined;
    user.lastLoginAt = new Date();
    const accessToken = await startSession(user, res);
    await auditEvent({ user: user._id, userName: user.name, role: user.role, action: 'LOGIN', ip: req.ip });
    res.json({ success: true, accessToken, user: publicUser(user) });
  })
);

router.post(
  '/refresh',
  asyncHandler(async (req, res) => {
    const token = req.cookies?.refreshToken;
    if (!token) throw ApiError.unauthorized('No refresh token');
    let payload;
    try {
      payload = verifyRefreshToken(token);
    } catch {
      res.clearCookie('refreshToken', { path: refreshCookieOptions.path });
      throw ApiError.unauthorized('Invalid refresh token');
    }
    const user = await User.findById(payload.sub).select('+refreshTokens');
    if (!user || !user.isActive) throw ApiError.unauthorized();

    const hash = hashToken(token);
    const idx = user.refreshTokens.findIndex((t) => t.hash === hash);
    if (idx === -1) {
      // Valid signature but unknown token => reuse of a rotated token. Kill all sessions.
      user.refreshTokens = [];
      await user.save();
      res.clearCookie('refreshToken', { path: refreshCookieOptions.path });
      throw ApiError.unauthorized('Session revoked, please sign in again');
    }
    user.refreshTokens.splice(idx, 1); // rotate
    const accessToken = await startSession(user, res);
    res.json({ success: true, accessToken, user: publicUser(user) });
  })
);

router.post(
  '/logout',
  asyncHandler(async (req, res) => {
    const token = req.cookies?.refreshToken;
    if (token) {
      try {
        const payload = verifyRefreshToken(token);
        await User.updateOne({ _id: payload.sub }, { $pull: { refreshTokens: { hash: hashToken(token) } } });
      } catch {
        /* ignore invalid tokens on logout */
      }
    }
    res.clearCookie('refreshToken', { path: refreshCookieOptions.path });
    res.json({ success: true });
  })
);

router.get('/me', authenticate, (req, res) => res.json({ success: true, user: publicUser(req.user) }));

router.post(
  '/change-password',
  authenticate,
  validate({
    body: z.object({ currentPassword: z.string().min(1), newPassword: passwordSchema }),
  }),
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id).select('+passwordHash +refreshTokens');
    if (!(await user.verifyPassword(req.body.currentPassword))) throw ApiError.badRequest('Current password is incorrect');
    if (req.body.currentPassword === req.body.newPassword) throw ApiError.badRequest('New password must differ from the current one');
    await user.setPassword(req.body.newPassword);
    user.refreshTokens = []; // sign out everywhere else
    await user.save();
    res.clearCookie('refreshToken', { path: refreshCookieOptions.path });
    res.json({ success: true, message: 'Password updated. Please sign in again.' });
  })
);

export default router;
