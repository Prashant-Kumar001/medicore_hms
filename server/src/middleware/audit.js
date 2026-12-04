import { AuditLog } from '../models/AuditLog.js';
import { logger } from '../utils/logger.js';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Records every authenticated mutating request (who / what / when / outcome).
 * Request bodies are deliberately NOT stored, to keep PHI and secrets out of logs.
 */
export function auditTrail(req, res, next) {
  if (!MUTATING.has(req.method)) return next();
  res.on('finish', () => {
    if (!req.user) return;
    const path = (req.baseUrl + req.path).replace(/\/[0-9a-f]{24}/gi, '/:id');
    AuditLog.create({
      user: req.user._id,
      userName: req.user.name,
      role: req.user.role,
      method: req.method,
      path,
      resourceId: req.params?.id,
      status: res.statusCode,
      ip: req.ip,
    }).catch((e) => logger.warn('audit write failed', e.message));
  });
  next();
}

export async function auditEvent({ user, userName, role, action, ip, status = 200 }) {
  try {
    await AuditLog.create({ user, userName, role, method: 'EVENT', path: action, status, ip });
  } catch (e) {
    logger.warn('audit write failed', e.message);
  }
}
