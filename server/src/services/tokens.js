import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

export function signAccessToken(user) {
  return jwt.sign({ sub: String(user._id), role: user.role }, env.jwtAccessSecret, { expiresIn: env.accessTtl });
}

export function signRefreshToken(user) {
  // jti makes every refresh token unique so it can be tracked and rotated
  return jwt.sign({ sub: String(user._id), jti: crypto.randomUUID() }, env.jwtRefreshSecret, {
    expiresIn: `${env.refreshTtlDays}d`,
  });
}

export function verifyRefreshToken(token) {
  return jwt.verify(token, env.jwtRefreshSecret);
}

export const hashToken = sha256;

export const refreshCookieOptions = {
  httpOnly: true,
  secure: env.isProd,
  sameSite: env.isProd ? 'strict' : 'lax',
  path: '/api/auth',
  maxAge: env.refreshTtlDays * 24 * 60 * 60 * 1000,
};
