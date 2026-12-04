import { Router } from 'express';
import { z } from 'zod';
import { LabTest, LabOrder } from '../models/Lab.js';
import { Patient } from '../models/Patient.js';
import { nextNumber } from '../models/Counter.js';
import { authorize, patientScope, assertPatientAccess } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler, assertObjectId, parsePagination, paged } from '../utils/helpers.js';
import { addCharges } from '../services/billing.js';

const router = Router();

/* --------------------------------- Catalog -------------------------------- */
const testBody = z
  .object({
    code: z.string().trim().min(2).max(20),
    name: z.string().trim().min(2).max(120),
    category: z.string().trim().max(60).optional(),
    sampleType: z.string().trim().max(40).optional(),
    unit: z.string().trim().max(30).optional(),
    refMin: z.number().optional(),
    refMax: z.number().optional(),
    refText: z.string().trim().max(200).optional(),
    price: z.number().min(0),
  })
  .refine((t) => t.refMin === undefined || t.refMax === undefined || t.refMin <= t.refMax, { message: 'refMin must not exceed refMax' });

router.get(
  '/tests',
  authorize('lab:read', 'lab:order'),
  asyncHandler(async (_req, res) => {
    res.json({ success: true, data: await LabTest.find({ isActive: true }).sort('name') });
  })
);

router.post(
  '/tests',
  authorize('lab:write'),
  validate({ body: testBody }),
  asyncHandler(async (req, res) => {
    res.status(201).json({ success: true, data: await LabTest.create(req.body) });
  })
);

router.patch(
  '/tests/:id',
  authorize('lab:write'),
  validate({ body: testBody.innerType().partial().extend({ isActive: z.boolean().optional() }) }),
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id);
    const t = await LabTest.findById(req.params.id);
    if (!t) throw ApiError.notFound('Test not found');
    Object.assign(t, req.body);
    await t.save();
    res.json({ success: true, data: t });
  })
);

/* --------------------------------- Orders --------------------------------- */
router.post(
  '/orders',
  authorize('lab:order'),
  validate({
    body: z.object({
      patient: z.string(),
      encounter: z.string().optional(),
      priority: z.enum(['routine', 'urgent', 'stat']).optional(),
      clinicalNotes: z.string().trim().max(500).optional(),
      tests: z.array(z.string()).min(1).max(30),
    }),
  }),
  asyncHandler(async (req, res) => {
    assertObjectId(req.body.patient, 'patient');
    if (!(await Patient.exists({ _id: req.body.patient, isActive: true }))) throw ApiError.badRequest('Patient not found');
    const ids = [...new Set(req.body.tests)];
    ids.forEach((i) => assertObjectId(i, 'test'));
    const tests = await LabTest.find({ _id: { $in: ids }, isActive: true });
    if (tests.length !== ids.length) throw ApiError.badRequest('One or more tests were not found');
    const order = await LabOrder.create({
      number: await nextNumber('lab', 'LAB'),
      patient: req.body.patient,
      encounter: req.body.encounter,
      orderedBy: req.user._id,
      priority: req.body.priority,
      clinicalNotes: req.body.clinicalNotes,
      tests: tests.map((t) => ({ test: t._id, code: t.code, name: t.name, unit: t.unit, refMin: t.refMin, refMax: t.refMax, refText: t.refText, price: t.price })),
    });
    res.status(201).json({ success: true, data: order });
  })
);

router.get(
  '/orders',
  authorize('lab:read'),
  validate({
    query: z.object({
      status: z.enum(['ordered', 'sample_collected', 'completed', 'cancelled']).optional(),
      patient: z.string().optional(),
      page: z.coerce.number().optional(),
      limit: z.coerce.number().optional(),
    }),
  }),
  asyncHandler(async (req, res) => {
    const pg = parsePagination(req.query);
    const filter = {};
    const scope = patientScope(req);
    if (scope) filter.patient = scope;
    else if (req.query.patient) filter.patient = assertObjectId(req.query.patient, 'patient');
    if (req.query.status) filter.status = req.query.status;
    const [items, total] = await Promise.all([
      LabOrder.find(filter).populate('patient', 'firstName lastName mrn').populate('orderedBy', 'name').sort('-createdAt').skip(pg.skip).limit(pg.limit),
      LabOrder.countDocuments(filter),
    ]);
    res.json({ success: true, data: paged(items, total, pg) });
  })
);

router.get(
  '/orders/:id',
  authorize('lab:read'),
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id);
    const order = await LabOrder.findById(req.params.id).populate('patient', 'firstName lastName mrn dob gender').populate('orderedBy', 'name');
    if (!order) throw ApiError.notFound('Lab order not found');
    assertPatientAccess(req, order.patient);
    res.json({ success: true, data: order });
  })
);

router.post(
  '/orders/:id/collect',
  authorize('lab:collect'),
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id);
    const order = await LabOrder.findOneAndUpdate(
      { _id: req.params.id, status: 'ordered' },
      { status: 'sample_collected', collectedBy: req.user._id, collectedAt: new Date() },
      { new: true }
    );
    if (!order) throw ApiError.conflict('Order not found or sample already collected');
    res.json({ success: true, data: order });
  })
);

router.post(
  '/orders/:id/cancel',
  authorize('lab:write', 'lab:order'),
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id);
    const order = await LabOrder.findOneAndUpdate({ _id: req.params.id, status: 'ordered' }, { status: 'cancelled' }, { new: true });
    if (!order) throw ApiError.conflict('Only orders awaiting sample collection can be cancelled');
    res.json({ success: true, data: order });
  })
);

// Enter results. Order completes (and is billed) once every test has a value.
router.put(
  '/orders/:id/results',
  authorize('lab:write'),
  validate({
    body: z.object({
      results: z.array(z.object({ test: z.string(), result: z.string().trim().min(1).max(200), remarks: z.string().trim().max(300).optional() })).min(1),
    }),
  }),
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id);
    const order = await LabOrder.findById(req.params.id);
    if (!order) throw ApiError.notFound('Lab order not found');
    if (order.status !== 'sample_collected') throw ApiError.conflict('Results can only be entered after the sample is collected');

    for (const r of req.body.results) {
      const line = order.tests.find((t) => String(t.test) === r.test);
      if (!line) throw ApiError.badRequest(`Test ${r.test} is not part of this order`);
      line.result = r.result;
      line.remarks = r.remarks;
      const n = Number(r.result);
      if (r.result !== '' && Number.isFinite(n) && (line.refMin !== undefined || line.refMax !== undefined)) {
        line.flag = line.refMin !== undefined && line.refMin !== null && n < line.refMin ? 'low' : line.refMax !== undefined && line.refMax !== null && n > line.refMax ? 'high' : 'normal';
      } else {
        line.flag = null;
      }
    }

    const done = order.tests.every((t) => t.result);
    if (done) {
      order.status = 'completed';
      order.completedBy = req.user._id;
      order.completedAt = new Date();
    }
    await order.save();

    if (done) {
      await addCharges(
        order.patient,
        order.tests.map((t) => ({ description: `Lab – ${t.name}`, category: 'laboratory', quantity: 1, unitPrice: t.price, refModel: 'LabOrder', refId: order._id })),
        req.user._id
      );
    }
    res.json({ success: true, data: order });
  })
);

export default router;
