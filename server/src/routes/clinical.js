import { Router } from 'express';
import { z } from 'zod';
import { Encounter, Prescription } from '../models/Clinical.js';
import { Patient } from '../models/Patient.js';
import { Appointment } from '../models/Appointment.js';
import { Medicine } from '../models/Pharmacy.js';
import { nextNumber } from '../models/Counter.js';
import { authorize, patientScope, assertPatientAccess } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler, assertObjectId, parsePagination, paged, round2 } from '../utils/helpers.js';
import { addCharges } from '../services/billing.js';
import { commitVersioned, withRetry } from '../services/versioned.js';

const router = Router();

/* ------------------------------ Encounters ------------------------------ */
const num = (min, max) => z.number().min(min).max(max).optional();
const encounterBody = z.object({
  patient: z.string(),
  appointment: z.string().optional(),
  vitals: z
    .object({
      systolic: num(30, 300),
      diastolic: num(20, 200),
      heartRate: num(20, 300),
      temperatureC: num(25, 45),
      spo2: num(40, 100),
      weightKg: num(0.2, 500),
      heightCm: num(20, 280),
    })
    .refine((v) => !v.systolic || !v.diastolic || v.systolic > v.diastolic, { message: 'Systolic must be greater than diastolic' })
    .optional(),
  chiefComplaint: z.string().trim().min(2).max(1000),
  examination: z.string().trim().max(4000).optional(),
  diagnosis: z.string().trim().max(1000).optional(),
  plan: z.string().trim().max(4000).optional(),
  followUpDate: z.coerce.date().optional(),
});

router.post(
  '/encounters',
  authorize('encounters:write'),
  validate({ body: encounterBody }),
  asyncHandler(async (req, res) => {
    assertObjectId(req.body.patient, 'patient');
    if (!(await Patient.exists({ _id: req.body.patient, isActive: true }))) throw ApiError.badRequest('Patient not found');
    if (req.body.appointment) {
      assertObjectId(req.body.appointment, 'appointment');
      const appt = await Appointment.findById(req.body.appointment);
      if (!appt || String(appt.patient) !== req.body.patient) throw ApiError.badRequest('Appointment does not belong to this patient');
    }
    // Nurses may record vitals/complaint but not diagnosis or plan
    if (req.user.role === 'nurse') {
      delete req.body.diagnosis;
      delete req.body.plan;
    }
    const encounter = await Encounter.create({ ...req.body, doctor: req.user._id });
    res.status(201).json({ success: true, data: encounter });
  })
);

router.get(
  '/encounters',
  authorize('encounters:read'),
  validate({ query: z.object({ patient: z.string(), page: z.coerce.number().optional(), limit: z.coerce.number().optional() }) }),
  asyncHandler(async (req, res) => {
    assertObjectId(req.query.patient, 'patient');
    const pg = parsePagination(req.query);
    const filter = { patient: req.query.patient };
    const [items, total] = await Promise.all([
      Encounter.find(filter).populate('doctor', 'name specialization').sort('-createdAt').skip(pg.skip).limit(pg.limit),
      Encounter.countDocuments(filter),
    ]);
    res.json({ success: true, data: paged(items, total, pg) });
  })
);

router.patch(
  '/encounters/:id',
  authorize('encounters:write'),
  validate({ body: encounterBody.omit({ patient: true, appointment: true }).partial() }),
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id);
    const enc = await Encounter.findById(req.params.id);
    if (!enc) throw ApiError.notFound('Encounter not found');
    if (req.user.role !== 'admin' && String(enc.doctor) !== String(req.user._id)) throw ApiError.forbidden('Only the authoring clinician can amend this note');
    if (Date.now() - enc.createdAt.getTime() > 24 * 3600 * 1000 && req.user.role !== 'admin') {
      throw ApiError.conflict('Clinical notes are locked 24 hours after creation');
    }
    Object.assign(enc, req.body);
    await enc.save();
    res.json({ success: true, data: enc });
  })
);

/* ----------------------------- Prescriptions ----------------------------- */
const rxBody = z.object({
  patient: z.string(),
  encounter: z.string().optional(),
  notes: z.string().trim().max(1000).optional(),
  allergyOverride: z.boolean().optional(),
  items: z
    .array(
      z.object({
        medicine: z.string(),
        dosage: z.string().trim().min(1).max(60),
        frequency: z.string().trim().min(1).max(60),
        durationDays: z.number().int().min(1).max(365),
        quantity: z.number().int().min(1).max(1000),
        instructions: z.string().trim().max(300).optional(),
      })
    )
    .min(1)
    .max(20),
});

router.post(
  '/prescriptions',
  authorize('prescriptions:write'),
  validate({ body: rxBody }),
  asyncHandler(async (req, res) => {
    const { patient: patientId, items, allergyOverride } = req.body;
    assertObjectId(patientId, 'patient');
    const patient = await Patient.findOne({ _id: patientId, isActive: true });
    if (!patient) throw ApiError.badRequest('Patient not found');

    const ids = items.map((i) => assertObjectId(i.medicine, 'medicine'));
    if (new Set(ids).size !== ids.length) throw ApiError.badRequest('The same medicine appears more than once');
    const meds = await Medicine.find({ _id: { $in: ids }, isActive: true });
    if (meds.length !== ids.length) throw ApiError.badRequest('One or more medicines were not found');
    const byId = new Map(meds.map((m) => [String(m._id), m]));

    // Allergy safety check against the patient's recorded allergies
    const allergies = patient.allergies.map((a) => a.toLowerCase());
    const conflicts = [];
    for (const m of meds) {
      const hay = `${m.name} ${m.genericName || ''} ${m.category || ''} ${(m.classes || []).join(' ')}`.toLowerCase();
      const hit = allergies.find((a) => hay.includes(a));
      if (hit) conflicts.push({ medicine: m.name, allergy: hit });
    }
    if (conflicts.length && !allergyOverride) {
      throw ApiError.conflict('Allergy alert: patient has a recorded allergy that matches a prescribed medicine', conflicts);
    }

    const rx = await Prescription.create({
      number: await nextNumber('prescription', 'RX'),
      patient: patientId,
      doctor: req.user._id,
      encounter: req.body.encounter,
      notes: req.body.notes,
      allergyOverride: Boolean(conflicts.length && allergyOverride),
      items: items.map((i) => ({ ...i, name: byId.get(i.medicine).name })),
    });
    res.status(201).json({ success: true, data: rx });
  })
);

router.get(
  '/prescriptions',
  authorize('prescriptions:read'),
  validate({
    query: z.object({
      patient: z.string().optional(),
      status: z.enum(['pending', 'dispensed', 'cancelled']).optional(),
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
      Prescription.find(filter).populate('patient', 'firstName lastName mrn allergies').populate('doctor', 'name').sort('-createdAt').skip(pg.skip).limit(pg.limit),
      Prescription.countDocuments(filter),
    ]);
    res.json({ success: true, data: paged(items, total, pg) });
  })
);

router.get(
  '/prescriptions/:id',
  authorize('prescriptions:read'),
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id);
    const rx = await Prescription.findById(req.params.id).populate('patient', 'firstName lastName mrn allergies').populate('doctor', 'name');
    if (!rx) throw ApiError.notFound('Prescription not found');
    assertPatientAccess(req, rx.patient);
    res.json({ success: true, data: rx });
  })
);

router.post(
  '/prescriptions/:id/cancel',
  authorize('prescriptions:write'),
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id);
    const rx = await Prescription.findById(req.params.id);
    if (!rx) throw ApiError.notFound('Prescription not found');
    if (rx.status !== 'pending') throw ApiError.conflict(`Cannot cancel a ${rx.status} prescription`);
    if (req.user.role !== 'admin' && String(rx.doctor) !== String(req.user._id)) throw ApiError.forbidden();
    rx.status = 'cancelled';
    await rx.save();
    res.json({ success: true, data: rx });
  })
);

/**
 * Dispense: First-Expiry-First-Out across non-expired batches, all-or-nothing.
 * Stock changes use optimistic concurrency; if a later item fails, earlier deductions are rolled back.
 */
router.post(
  '/prescriptions/:id/dispense',
  authorize('prescriptions:dispense'),
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id);
    // Atomically claim the prescription so two pharmacists cannot dispense it twice
    const rx = await Prescription.findOneAndUpdate({ _id: req.params.id, status: 'pending' }, { status: 'dispensed', dispensedBy: req.user._id, dispensedAt: new Date() }, { new: true });
    if (!rx) {
      const exists = await Prescription.findById(req.params.id);
      if (!exists) throw ApiError.notFound('Prescription not found');
      throw ApiError.conflict(`Prescription is already ${exists.status}`);
    }

    const applied = []; // { medId, batchId, qty } – used to roll back if a later step fails
    const releaseClaim = async () => {
      await Prescription.updateOne({ _id: rx._id }, { status: 'pending', $unset: { dispensedBy: 1, dispensedAt: 1 } });
    };
    const rollback = async () => {
      for (const a of applied) {
        await withRetry(async () => {
          const med = await Medicine.findById(a.medId);
          const batch = med?.batches.id(a.batchId);
          if (!batch) return;
          batch.quantity += a.qty;
          await commitVersioned(Medicine, med, ['batches']);
        }).catch(() => {});
      }
    };

    try {
      const charges = [];
      for (const item of rx.items) {
        let unitPrice = 0;
        await withRetry(async () => {
          // Fresh read on every attempt so a concurrent dispense is taken into account
          const medicine = await Medicine.findById(item.medicine);
          if (!medicine) throw ApiError.conflict(`${item.name} no longer exists in the formulary`);
          const now = new Date();
          const usable = medicine.batches.filter((b) => b.quantity > 0 && b.expiryDate > now).sort((a, b) => a.expiryDate - b.expiryDate);
          const available = usable.reduce((sum, b) => sum + b.quantity, 0);
          if (available < item.quantity) throw ApiError.conflict(`Insufficient stock for ${item.name}: need ${item.quantity}, have ${available} (non-expired)`);

          const plan = [];
          let remaining = item.quantity;
          for (const b of usable) {
            if (remaining <= 0) break;
            const take = Math.min(b.quantity, remaining);
            b.quantity -= take;
            remaining -= take;
            plan.push({ medId: medicine._id, batchId: b._id, qty: take });
          }
          await commitVersioned(Medicine, medicine, ['batches']);
          applied.push(...plan);
          unitPrice = medicine.unitPrice;
        });
        charges.push({ description: `${item.name} ×${item.quantity}`, category: 'pharmacy', quantity: item.quantity, unitPrice, refModel: 'Prescription', refId: rx._id });
      }
      await addCharges(rx.patient, charges, req.user._id);
    } catch (err) {
      await rollback();
      await releaseClaim().catch(() => {});
      throw err;
    }
    res.json({ success: true, data: rx, message: 'Prescription dispensed and billed' });
  })
);

export default router;
