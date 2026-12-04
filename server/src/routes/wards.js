import { Router } from 'express';
import { z } from 'zod';
import { Ward, Bed, Admission } from '../models/Ward.js';
import { Patient } from '../models/Patient.js';
import { User } from '../models/User.js';
import { nextNumber } from '../models/Counter.js';
import { authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler, assertObjectId, parsePagination, paged, round2 } from '../utils/helpers.js';
import { addCharges } from '../services/billing.js';

const router = Router();
const DAY = 86400000;

/* ------------------------------ Wards & beds ------------------------------ */
router.get(
  '/',
  authorize('wards:read'),
  asyncHandler(async (_req, res) => {
    const [wards, beds] = await Promise.all([
      Ward.find().sort('name').lean(),
      Bed.find().populate({ path: 'currentAdmission', select: 'number admittedAt patient', populate: { path: 'patient', select: 'firstName lastName mrn' } }).sort('number').lean(),
    ]);
    const byWard = new Map();
    for (const b of beds) {
      const k = String(b.ward);
      if (!byWard.has(k)) byWard.set(k, []);
      byWard.get(k).push(b);
    }
    const data = wards.map((w) => {
      const wb = byWard.get(String(w._id)) || [];
      return { ...w, beds: wb, stats: { total: wb.length, available: wb.filter((b) => b.status === 'available').length, occupied: wb.filter((b) => b.status === 'occupied').length, maintenance: wb.filter((b) => b.status === 'maintenance').length } };
    });
    res.json({ success: true, data });
  })
);

router.post(
  '/',
  authorize('wards:manage'),
  validate({ body: z.object({ name: z.string().trim().min(2).max(80), type: z.enum(['general', 'private', 'icu', 'emergency', 'maternity', 'pediatric']).optional(), floor: z.number().int().min(-5).max(100).optional() }) }),
  asyncHandler(async (req, res) => {
    res.status(201).json({ success: true, data: await Ward.create(req.body) });
  })
);

router.post(
  '/:id/beds',
  authorize('wards:manage'),
  validate({ body: z.object({ number: z.string().trim().min(1).max(20), dailyRate: z.number().min(0) }) }),
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id);
    if (!(await Ward.exists({ _id: req.params.id }))) throw ApiError.notFound('Ward not found');
    res.status(201).json({ success: true, data: await Bed.create({ ...req.body, ward: req.params.id }) });
  })
);

router.patch(
  '/beds/:bedId/status',
  authorize('wards:write'),
  validate({ body: z.object({ status: z.enum(['available', 'maintenance']) }) }),
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.bedId, 'bed');
    // Only an unoccupied bed can be flipped (occupied beds change via admit/discharge)
    const bed = await Bed.findOneAndUpdate({ _id: req.params.bedId, status: { $ne: 'occupied' } }, { status: req.body.status }, { new: true });
    if (!bed) throw ApiError.conflict('Bed not found or currently occupied');
    res.json({ success: true, data: bed });
  })
);

/* -------------------------------- Admissions ------------------------------- */
router.get(
  '/admissions',
  authorize('admissions:read'),
  validate({ query: z.object({ status: z.enum(['admitted', 'discharged']).optional(), page: z.coerce.number().optional(), limit: z.coerce.number().optional() }) }),
  asyncHandler(async (req, res) => {
    const pg = parsePagination(req.query);
    const filter = req.query.status ? { status: req.query.status } : {};
    const [items, total] = await Promise.all([
      Admission.find(filter)
        .populate('patient', 'firstName lastName mrn')
        .populate('doctor', 'name')
        .populate({ path: 'bed', populate: { path: 'ward', select: 'name type' } })
        .sort('-admittedAt')
        .skip(pg.skip)
        .limit(pg.limit),
      Admission.countDocuments(filter),
    ]);
    res.json({ success: true, data: paged(items, total, pg) });
  })
);

router.post(
  '/admissions',
  authorize('admissions:write'),
  validate({ body: z.object({ patient: z.string(), doctor: z.string(), bed: z.string(), reason: z.string().trim().min(2).max(1000), diagnosis: z.string().trim().max(500).optional() }) }),
  asyncHandler(async (req, res) => {
    const { patient, doctor, bed: bedId, reason, diagnosis } = req.body;
    [patient, doctor, bedId].forEach((i) => assertObjectId(i));
    if (!(await Patient.exists({ _id: patient, isActive: true }))) throw ApiError.badRequest('Patient not found');
    if (!(await User.exists({ _id: doctor, role: 'doctor', isActive: true }))) throw ApiError.badRequest('Doctor not found');

    // Atomically claim the bed – exactly one concurrent request can win
    const bed = await Bed.findOneAndUpdate({ _id: bedId, status: 'available' }, { status: 'occupied' }, { new: true });
    if (!bed) throw ApiError.conflict('Bed is not available');

    try {
      const now = new Date();
      const admission = await Admission.create({
        number: await nextNumber('admission', 'ADM'),
        patient,
        doctor,
        bed: bed._id,
        reason,
        diagnosis,
        admittedAt: now,
        activeKey: String(patient), // unique index => a patient can only have one active admission
        bedHistory: [{ bed: bed._id, dailyRate: bed.dailyRate, from: now }],
      });
      bed.currentAdmission = admission._id;
      await bed.save();
      res.status(201).json({ success: true, data: admission });
    } catch (e) {
      await Bed.updateOne({ _id: bed._id }, { status: 'available', $unset: { currentAdmission: 1 } }); // release bed
      if (e.code === 11000) throw ApiError.conflict('Patient is already admitted');
      throw e;
    }
  })
);

router.post(
  '/admissions/:id/transfer',
  authorize('admissions:write'),
  validate({ body: z.object({ bed: z.string() }) }),
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id);
    assertObjectId(req.body.bed, 'bed');
    const adm = await Admission.findOne({ _id: req.params.id, status: 'admitted' });
    if (!adm) throw ApiError.conflict('Active admission not found');
    if (String(adm.bed) === req.body.bed) throw ApiError.badRequest('Patient is already in that bed');

    const newBed = await Bed.findOneAndUpdate({ _id: req.body.bed, status: 'available' }, { status: 'occupied', currentAdmission: adm._id }, { new: true });
    if (!newBed) throw ApiError.conflict('Target bed is not available');

    const now = new Date();
    await Bed.updateOne({ _id: adm.bed }, { status: 'available', $unset: { currentAdmission: 1 } });
    const open = adm.bedHistory[adm.bedHistory.length - 1];
    if (open) open.to = now;
    adm.bedHistory.push({ bed: newBed._id, dailyRate: newBed.dailyRate, from: now });
    adm.bed = newBed._id;
    await adm.save();
    res.json({ success: true, data: adm });
  })
);

router.post(
  '/admissions/:id/discharge',
  authorize('admissions:write'),
  validate({ body: z.object({ dischargeSummary: z.string().trim().min(2).max(4000), diagnosis: z.string().trim().max(500).optional() }) }),
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id);
    if (req.user.role === 'nurse') throw ApiError.forbidden('Discharge must be authorised by a doctor');
    const now = new Date();
    const adm = await Admission.findOneAndUpdate(
      { _id: req.params.id, status: 'admitted' },
      { status: 'discharged', dischargedAt: now, dischargeSummary: req.body.dischargeSummary, ...(req.body.diagnosis ? { diagnosis: req.body.diagnosis } : {}), $unset: { activeKey: 1 } },
      { new: true }
    );
    if (!adm) throw ApiError.conflict('Active admission not found');

    const open = adm.bedHistory[adm.bedHistory.length - 1];
    if (open) open.to = now;
    await adm.save();
    await Bed.updateOne({ _id: adm.bed }, { status: 'available', $unset: { currentAdmission: 1 } });

    // Bill each bed segment per started 24h, minimum one day overall
    const charges = adm.bedHistory.map((seg) => {
      const days = Math.max(1, Math.ceil((seg.to - seg.from) / DAY));
      return { description: `Bed charges (${days} day${days > 1 ? 's' : ''})`, category: 'bed', quantity: days, unitPrice: seg.dailyRate, refModel: 'Admission', refId: adm._id };
    });
    const invoice = await addCharges(adm.patient, charges, req.user._id);
    res.json({ success: true, data: adm, invoice: invoice.number });
  })
);

export default router;
