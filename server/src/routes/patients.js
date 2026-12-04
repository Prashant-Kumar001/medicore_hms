import { Router } from 'express';
import { z } from 'zod';
import { Patient } from '../models/Patient.js';
import { Appointment } from '../models/Appointment.js';
import { Encounter, Prescription } from '../models/Clinical.js';
import { LabOrder } from '../models/Lab.js';
import { Invoice } from '../models/Billing.js';
import { Admission } from '../models/Ward.js';
import { nextNumber } from '../models/Counter.js';
import { authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler, assertObjectId, parsePagination, paged, escapeRegex } from '../utils/helpers.js';

const router = Router();

const BLOOD = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'unknown'];
const phone = z.string().trim().regex(/^[+\d][\d\s-]{6,18}$/, 'Enter a valid phone number');

const patientBody = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  dob: z.coerce.date().refine((d) => d <= new Date(), 'Date of birth cannot be in the future'),
  gender: z.enum(['male', 'female', 'other']),
  bloodGroup: z.enum(BLOOD).optional(),
  phone,
  email: z.string().email().optional().or(z.literal('')),
  address: z
    .object({ line1: z.string().max(200).optional(), city: z.string().max(80).optional(), state: z.string().max(80).optional(), postalCode: z.string().max(12).optional() })
    .optional(),
  emergencyContact: z.object({ name: z.string().max(100).optional(), relation: z.string().max(50).optional(), phone: z.string().max(20).optional() }).optional(),
  allergies: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
  chronicConditions: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
  insurance: z.object({ provider: z.string().max(100).optional(), policyNumber: z.string().max(60).optional() }).optional(),
});

router.get(
  '/',
  authorize('patients:read'),
  validate({ query: z.object({ page: z.coerce.number().optional(), limit: z.coerce.number().optional(), q: z.string().max(80).optional() }) }),
  asyncHandler(async (req, res) => {
    const pg = parsePagination(req.query);
    const filter = { isActive: true };
    if (req.query.q) {
      const rx = new RegExp(escapeRegex(req.query.q.trim()), 'i');
      filter.$or = [{ firstName: rx }, { lastName: rx }, { mrn: rx }, { phone: rx }];
    }
    const [items, total] = await Promise.all([
      Patient.find(filter).sort('-createdAt').skip(pg.skip).limit(pg.limit),
      Patient.countDocuments(filter),
    ]);
    res.json({ success: true, data: paged(items, total, pg) });
  })
);

router.post(
  '/',
  authorize('patients:write'),
  validate({ body: patientBody }),
  asyncHandler(async (req, res) => {
    // Soft duplicate guard: same phone + name + DOB
    const dup = await Patient.findOne({ phone: req.body.phone, firstName: new RegExp(`^${escapeRegex(req.body.firstName)}$`, 'i'), lastName: new RegExp(`^${escapeRegex(req.body.lastName)}$`, 'i'), dob: req.body.dob, isActive: true });
    if (dup) throw ApiError.conflict(`Patient already registered (MRN ${dup.mrn})`, { mrn: dup.mrn, id: dup._id });
    const patient = await Patient.create({ ...req.body, mrn: await nextNumber('mrn', 'MRN'), createdBy: req.user._id });
    res.status(201).json({ success: true, data: patient });
  })
);

router.get(
  '/:id',
  authorize('patients:read'),
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id);
    const patient = await Patient.findById(req.params.id);
    if (!patient || !patient.isActive) throw ApiError.notFound('Patient not found');
    res.json({ success: true, data: patient });
  })
);

router.patch(
  '/:id',
  authorize('patients:write'),
  validate({ body: patientBody.partial() }),
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id);
    const patient = await Patient.findById(req.params.id);
    if (!patient || !patient.isActive) throw ApiError.notFound('Patient not found');
    Object.assign(patient, req.body);
    await patient.save();
    res.json({ success: true, data: patient });
  })
);

// Soft delete – clinical records must never be physically removed
router.delete(
  '/:id',
  authorize('patients:delete'),
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id);
    const active = await Admission.exists({ patient: req.params.id, status: 'admitted' });
    if (active) throw ApiError.conflict('Cannot archive a patient who is currently admitted');
    const patient = await Patient.findByIdAndUpdate(req.params.id, { isActive: false }, { new: true });
    if (!patient) throw ApiError.notFound('Patient not found');
    res.json({ success: true, message: 'Patient archived' });
  })
);

// Longitudinal record
router.get(
  '/:id/history',
  authorize('encounters:read'),
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id);
    const patient = await Patient.findById(req.params.id);
    if (!patient) throw ApiError.notFound('Patient not found');
    const pid = patient._id;
    const [appointments, encounters, prescriptions, labOrders, invoices, admissions] = await Promise.all([
      Appointment.find({ patient: pid }).populate('doctor', 'name specialization').sort('-start').limit(50),
      Encounter.find({ patient: pid }).populate('doctor', 'name specialization').sort('-createdAt').limit(50),
      Prescription.find({ patient: pid }).populate('doctor', 'name').sort('-createdAt').limit(50),
      LabOrder.find({ patient: pid }).sort('-createdAt').limit(50),
      Invoice.find({ patient: pid }).sort('-createdAt').limit(50),
      Admission.find({ patient: pid }).populate({ path: 'bed', populate: { path: 'ward', select: 'name' } }).populate('doctor', 'name').sort('-admittedAt').limit(20),
    ]);
    res.json({ success: true, data: { patient, appointments, encounters, prescriptions, labOrders, invoices, admissions } });
  })
);

export default router;
