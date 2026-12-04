import { Router } from 'express';
import { z } from 'zod';
import { AuditLog } from '../models/AuditLog.js';
import { authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler, parsePagination, paged, assertObjectId } from '../utils/helpers.js';

const router = Router();

router.get(
  '/',
  authorize('audit:read'),
  validate({ query: z.object({ user: z.string().optional(), method: z.string().max(10).optional(), page: z.coerce.number().optional(), limit: z.coerce.number().optional() }) }),
  asyncHandler(async (req, res) => {
    const pg = parsePagination(req.query, { defaultLimit: 30 });
    const filter = {};
    if (req.query.user) filter.user = assertObjectId(req.query.user, 'user');
    if (req.query.method) filter.method = req.query.method.toUpperCase();
    const [items, total] = await Promise.all([AuditLog.find(filter).sort('-createdAt').skip(pg.skip).limit(pg.limit), AuditLog.countDocuments(filter)]);
    res.json({ success: true, data: paged(items, total, pg) });
  })
);

export default router;
