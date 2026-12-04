import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { hasPermission } from '../config/permissions.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/helpers.js';
import { User } from '../models/User.js';

export const authenticate = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) throw ApiError.unauthorized();

  let payload;
  try {
    payload = jwt.verify(token, env.jwtAccessSecret);
  } catch {
    throw ApiError.unauthorized('Invalid or expired token');
  }

  const user = await User.findById(payload.sub);
  if (!user || !user.isActive) throw ApiError.unauthorized('Account not found or disabled');
  // Invalidate tokens issued before a password change
  if (user.passwordChangedAt && payload.iat * 1000 < user.passwordChangedAt.getTime() - 1000) {
    throw ApiError.unauthorized('Session expired, please sign in again');
  }
  req.user = user;
  next();
});

/** Require at least one of the given permissions. */
export const authorize = (...permissions) => (req, _res, next) => {
  if (!req.user) return next(ApiError.unauthorized());
  const ok = permissions.some((p) => hasPermission(req.user.role, p));
  if (!ok) return next(ApiError.forbidden());
  next();
};

export const isPatientRole = (req) => req.user?.role === 'patient';

/** For patient-role users, returns the id of the only patient record they may see. */
export function patientScope(req) {
  if (!isPatientRole(req)) return null;
  if (!req.user.patient) throw ApiError.forbidden('Your account is not linked to a patient record');
  return req.user.patient;
}

/** Throws if a patient-role user tries to touch someone else's record. */
export function assertPatientAccess(req, patientId) {
  const scope = patientScope(req);
  if (scope && String(scope) !== String(patientId?._id || patientId)) throw ApiError.forbidden();
}
