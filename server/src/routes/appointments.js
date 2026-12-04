import { Router } from 'express';
import { z } from 'zod';
import { Appointment, ACTIVE_APPT_STATUSES } from '../models/Appointment.js';
import { Patient } from '../models/Patient.js';
import { User } from '../models/User.js';
import { nextNumber } from '../models/Counter.js';
import { authorize, patientScope, assertPatientAccess } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler, assertObjectId, parsePagination, paged, localToUtc, localDayOfWeek, localDayRange } from '../utils/helpers.js';
import { addCharges } from '../services/billing.js';
import { env } from '../config/env.js';

const router = Router();

const TRANSITIONS = {
  scheduled: ['checked_in', 'cancelled', 'no_show', 'in_progress'],
  checked_in: ['in_progress', 'cancelled', 'no_show'],
  in_progress: ['completed'],
  completed: [],
  cancelled: [],
  no_show: [],
};
const DOCTOR_ONLY = new Set(['in_progress', 'completed']);
const MIN = 60000;
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

function findLocalDate(instant) {
  return new Date(instant.getTime() + env.tzOffsetMinutes * MIN).toISOString().slice(0, 10);
}

/** Build every slot of a doctor's working day (UTC instants) */
function daySlots(doctor, date) {
  const sch = doctor.schedule;
  if (!sch || !sch.days.includes(localDayOfWeek(date))) return [];
  const from = localToUtc(date, sch.start);
  const to = localToUtc(date, sch.end);
  const slots = [];
  for (let t = from.getTime(); t + sch.slotMinutes * MIN <= to.getTime(); t += sch.slotMinutes * MIN) {
    slots.push({ start: new Date(t), end: new Date(t + sch.slotMinutes * MIN) });
  }
  return slots;
}

async function loadDoctor(id) {
  assertObjectId(id, 'doctor');
  const doctor = await User.findOne({ _id: id, role: 'doctor', isActive: true });
  if (!doctor) throw ApiError.badRequest('Doctor not found or inactive');
  return doctor;
}

router.get(
  '/slots',
  authorize('appointments:read'),
  validate({ query: z.object({ doctor: z.string(), date: dateStr }) }),
  asyncHandler(async (req, res) => {
    const doctor = await loadDoctor(req.query.doctor);
    const slots = daySlots(doctor, req.query.date);
    if (!slots.length) return res.json({ success: true, data: { slots: [], message: 'Doctor is not available on this day' } });
    const booked = await Appointment.find({
      doctor: doctor._id,
      status: { $in: ACTIVE_APPT_STATUSES },
      start: { $gte: slots[0].start, $lt: slots[slots.length - 1].end },
    }).select('start');
    const taken = new Set(booked.map((b) => b.start.getTime()));
    const now = Date.now();
    res.json({
      success: true,
      data: {
        slots: slots.map((s) => ({ start: s.start, end: s.end, available: !taken.has(s.start.getTime()) && s.start.getTime() > now })),
      },
    });
  })
);

router.get(
  '/',
  authorize('appointments:read'),
  validate({
    query: z.object({
      page: z.coerce.number().optional(),
      limit: z.coerce.number().optional(),
      date: dateStr.optional(),
      doctor: z.string().optional(),
      patient: z.string().optional(),
      status: z.enum(['scheduled', 'checked_in', 'in_progress', 'completed', 'cancelled', 'no_show']).optional(),
    }),
  }),
  asyncHandler(async (req, res) => {
    const pg = parsePagination(req.query);
    const filter = {};
    const scope = patientScope(req);
    if (scope) filter.patient = scope;
    else if (req.query.patient) filter.patient = assertObjectId(req.query.patient, 'patient');
    if (req.user.role === 'doctor' && !req.query.doctor) filter.doctor = req.user._id;
    if (req.query.doctor) filter.doctor = assertObjectId(req.query.doctor, 'doctor');
    if (req.query.status) filter.status = req.query.status;
    if (req.query.date) {
      const start = localToUtc(req.query.date);
      filter.start = { $gte: start, $lt: new Date(start.getTime() + 24 * 60 * MIN) };
    }
    const sort = req.query.date ? 'start' : '-start';
    const [items, total] = await Promise.all([
      Appointment.find(filter).populate('patient', 'firstName lastName mrn phone').populate('doctor', 'name specialization').sort(sort).skip(pg.skip).limit(pg.limit),
      Appointment.countDocuments(filter),
    ]);
    res.json({ success: true, data: paged(items, total, pg) });
  })
);

router.post(
  '/',
  authorize('appointments:write', 'appointments:book'),
  validate({
    body: z.object({
      patient: z.string().optional(),
      doctor: z.string(),
      start: z.coerce.date(),
      reason: z.string().trim().max(500).optional(),
    }),
  }),
  asyncHandler(async (req, res) => {
    const scope = patientScope(req);
    const patientId = scope || req.body.patient;
    if (!patientId) throw ApiError.badRequest('Patient is required');
    assertObjectId(patientId, 'patient');
    if (!(await Patient.exists({ _id: patientId, isActive: true }))) throw ApiError.badRequest('Patient not found');

    const doctor = await loadDoctor(req.body.doctor);
    const start = req.body.start;
    if (start.getTime() < Date.now() - 5 * MIN) throw ApiError.badRequest('Appointment time is in the past');

    // The requested instant must be exactly one of the doctor's schedule slots
    const slot = daySlots(doctor, findLocalDate(start)).find((s) => s.start.getTime() === start.getTime());
    if (!slot) throw ApiError.badRequest('Selected time is outside the doctor\'s working hours or not on a slot boundary');

    const overlap = await Appointment.exists({
      doctor: doctor._id,
      status: { $in: ACTIVE_APPT_STATUSES },
      start: { $lt: slot.end },
      end: { $gt: slot.start },
    });
    if (overlap) throw ApiError.conflict('That slot has already been booked');

    const patientClash = await Appointment.exists({
      patient: patientId,
      status: { $in: ['scheduled', 'checked_in', 'in_progress'] },
      start: { $lt: slot.end },
      end: { $gt: slot.start },
    });
    if (patientClash) throw ApiError.conflict('Patient already has an appointment at this time');

    try {
      const appt = await Appointment.create({
        number: await nextNumber('appointment', 'APT'),
        patient: patientId,
        doctor: doctor._id,
        start: slot.start,
        end: slot.end,
        reason: req.body.reason,
        slotKey: `${doctor._id}_${slot.start.getTime()}`,
        createdBy: req.user._id,
      });
      res.status(201).json({ success: true, data: appt });
    } catch (e) {
      if (e.code === 11000) throw ApiError.conflict('That slot has just been booked by someone else');
      throw e;
    }
  })
);

router.patch(
  '/:id/status',
  authorize('appointments:write', 'appointments:book'),
  validate({ body: z.object({ status: z.enum(['checked_in', 'in_progress', 'completed', 'cancelled', 'no_show']), cancelReason: z.string().max(300).optional() }) }),
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id);
    const appt = await Appointment.findById(req.params.id).populate('doctor', 'name consultationFee');
    if (!appt) throw ApiError.notFound('Appointment not found');
    const { status, cancelReason } = req.body;

    const role = req.user.role;
    if (role === 'patient') {
      assertPatientAccess(req, appt.patient);
      if (status !== 'cancelled') throw ApiError.forbidden('Patients can only cancel their own appointments');
    }
    if (DOCTOR_ONLY.has(status) && !['doctor', 'admin'].includes(role)) throw ApiError.forbidden('Only the treating doctor can start or complete a consultation');
    if (role === 'doctor' && String(appt.doctor._id) !== String(req.user._id)) throw ApiError.forbidden('This appointment belongs to another doctor');

    if (!TRANSITIONS[appt.status].includes(status)) {
      throw ApiError.conflict(`Cannot change an appointment from "${appt.status}" to "${status}"`);
    }
    if (status === 'cancelled' && role === 'patient' && appt.start.getTime() - Date.now() < 2 * 60 * MIN) {
      throw ApiError.conflict('Appointments cannot be cancelled online within 2 hours of the start time');
    }

    appt.status = status;
    if (status === 'cancelled') appt.cancelReason = cancelReason;
    if (status === 'cancelled' || status === 'no_show') appt.slotKey = undefined; // free the slot

    if (status === 'completed' && !appt.billed && appt.doctor.consultationFee > 0) {
      await addCharges(
        appt.patient,
        [{ description: `Consultation – Dr. ${appt.doctor.name}`, category: 'consultation', quantity: 1, unitPrice: appt.doctor.consultationFee, refModel: 'Appointment', refId: appt._id }],
        req.user._id
      );
      appt.billed = true;
    }
    await appt.save();
    res.json({ success: true, data: appt });
  })
);

router.patch(
  '/:id/reschedule',
  authorize('appointments:write'),
  validate({ body: z.object({ start: z.coerce.date() }) }),
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id);
    const appt = await Appointment.findById(req.params.id);
    if (!appt) throw ApiError.notFound('Appointment not found');
    if (!['scheduled', 'checked_in'].includes(appt.status)) throw ApiError.conflict('Only upcoming appointments can be rescheduled');
    const doctor = await loadDoctor(String(appt.doctor));
    const start = req.body.start;
    if (start.getTime() < Date.now() - 5 * MIN) throw ApiError.badRequest('Appointment time is in the past');
    const slot = daySlots(doctor, findLocalDate(start)).find((s) => s.start.getTime() === start.getTime());
    if (!slot) throw ApiError.badRequest('Selected time is outside the doctor\'s working hours or not on a slot boundary');
    const overlap = await Appointment.exists({ _id: { $ne: appt._id }, doctor: doctor._id, status: { $in: ACTIVE_APPT_STATUSES }, start: { $lt: slot.end }, end: { $gt: slot.start } });
    if (overlap) throw ApiError.conflict('That slot has already been booked');
    appt.start = slot.start;
    appt.end = slot.end;
    appt.slotKey = `${doctor._id}_${slot.start.getTime()}`;
    appt.status = 'scheduled';
    try {
      await appt.save();
    } catch (e) {
      if (e.code === 11000) throw ApiError.conflict('That slot has just been booked by someone else');
      throw e;
    }
    res.json({ success: true, data: appt });
  })
);

router.get(
  '/today/summary',
  authorize('appointments:read'),
  asyncHandler(async (_req, res) => {
    const { start, end } = localDayRange();
    const rows = await Appointment.aggregate([{ $match: { start: { $gte: start, $lt: end } } }, { $group: { _id: '$status', count: { $sum: 1 } } }]);
    res.json({ success: true, data: rows });
  })
);

export default router;
