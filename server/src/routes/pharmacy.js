import { Router } from 'express';
import { z } from 'zod';
import { Medicine } from '../models/Pharmacy.js';
import { authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler, assertObjectId, parsePagination, paged, escapeRegex } from '../utils/helpers.js';

const router = Router();

const FORMS = ['tablet', 'capsule', 'syrup', 'injection', 'ointment', 'drops', 'inhaler', 'other'];
const medBody = z.object({
  code: z.string().trim().min(2).max(30),
  name: z.string().trim().min(2).max(120),
  genericName: z.string().trim().max(120).optional(),
  category: z.string().trim().max(60).optional(),
  classes: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
  form: z.enum(FORMS).optional(),
  unitPrice: z.number().min(0),
  reorderLevel: z.number().int().min(0).optional(),
});

router.get(
  '/medicines',
  authorize('pharmacy:read'),
  validate({ query: z.object({ q: z.string().max(80).optional(), page: z.coerce.number().optional(), limit: z.coerce.number().optional(), lowStock: z.enum(['true', 'false']).optional() }) }),
  asyncHandler(async (req, res) => {
    const pg = parsePagination(req.query, { defaultLimit: 25, maxLimit: 200 });
    const filter = { isActive: true };
    if (req.query.q) {
      const rx = new RegExp(escapeRegex(req.query.q.trim()), 'i');
      filter.$or = [{ name: rx }, { genericName: rx }, { code: rx }];
    }
    let items = await Medicine.find(filter).sort('name');
    if (req.query.lowStock === 'true') items = items.filter((m) => m.availableStock() <= m.reorderLevel);
    const total = items.length;
    items = items.slice(pg.skip, pg.skip + pg.limit);
    res.json({ success: true, data: paged(items, total, pg) });
  })
);

router.get(
  '/alerts',
  authorize('pharmacy:read'),
  asyncHandler(async (_req, res) => {
    const meds = await Medicine.find({ isActive: true });
    const now = new Date();
    const soon = new Date(now.getTime() + 90 * 86400000);
    const lowStock = meds.filter((m) => m.availableStock(now) <= m.reorderLevel).map((m) => ({ _id: m._id, name: m.name, stock: m.availableStock(now), reorderLevel: m.reorderLevel }));
    const expiring = [];
    for (const m of meds) {
      for (const b of m.batches) {
        if (b.quantity > 0 && b.expiryDate <= soon) expiring.push({ _id: m._id, name: m.name, batchNumber: b.batchNumber, expiryDate: b.expiryDate, quantity: b.quantity, expired: b.expiryDate <= now });
      }
    }
    expiring.sort((a, b) => a.expiryDate - b.expiryDate);
    res.json({ success: true, data: { lowStock, expiring } });
  })
);

router.post(
  '/medicines',
  authorize('pharmacy:write'),
  validate({ body: medBody }),
  asyncHandler(async (req, res) => {
    const med = await Medicine.create(req.body);
    res.status(201).json({ success: true, data: med });
  })
);

router.patch(
  '/medicines/:id',
  authorize('pharmacy:write'),
  validate({ body: medBody.partial().extend({ isActive: z.boolean().optional() }) }),
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id);
    const med = await Medicine.findById(req.params.id);
    if (!med) throw ApiError.notFound('Medicine not found');
    Object.assign(med, req.body);
    await med.save();
    res.json({ success: true, data: med });
  })
);

// Receive stock as a new batch (or top up an existing batch number)
router.post(
  '/medicines/:id/stock',
  authorize('pharmacy:write'),
  validate({ body: z.object({ batchNumber: z.string().trim().min(1).max(40), expiryDate: z.coerce.date(), quantity: z.number().int().min(1).max(1000000) }) }),
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id);
    if (req.body.expiryDate <= new Date()) throw ApiError.badRequest('Cannot receive stock that is already expired');
    const med = await Medicine.findById(req.params.id);
    if (!med) throw ApiError.notFound('Medicine not found');
    const existing = med.batches.find((b) => b.batchNumber === req.body.batchNumber);
    if (existing) {
      if (existing.expiryDate.getTime() !== req.body.expiryDate.getTime()) throw ApiError.conflict('Batch number exists with a different expiry date');
      existing.quantity += req.body.quantity;
    } else {
      med.batches.push(req.body);
    }
    await med.save();
    res.status(201).json({ success: true, data: med });
  })
);

// Write off an expired / damaged batch
router.delete(
  '/medicines/:id/batches/:batchId',
  authorize('pharmacy:write'),
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id);
    const med = await Medicine.findById(req.params.id);
    if (!med) throw ApiError.notFound('Medicine not found');
    const batch = med.batches.id(req.params.batchId);
    if (!batch) throw ApiError.notFound('Batch not found');
    batch.deleteOne();
    await med.save();
    res.json({ success: true, data: med });
  })
);

export default router;
