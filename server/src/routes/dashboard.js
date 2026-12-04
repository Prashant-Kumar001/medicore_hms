import { Router } from 'express';
import { z } from 'zod';
import { Patient } from '../models/Patient.js';
import { Appointment } from '../models/Appointment.js';
import { Invoice } from '../models/Billing.js';
import { LabOrder } from '../models/Lab.js';
import { Medicine } from '../models/Pharmacy.js';
import { Bed, Admission } from '../models/Ward.js';
import { Prescription } from '../models/Clinical.js';
import { authorize, patientScope } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler, localDayRange, localDateString, round2 } from '../utils/helpers.js';

const router = Router();
const DAY = 86400000;

router.get(
  '/',
  authorize('dashboard:read', 'portal:read'),
  asyncHandler(async (req, res) => {
    const { start: today, end: tomorrow } = localDayRange();

    // Patient portal: only their own numbers
    const scope = patientScope(req);
    if (scope) {
      const [upcoming, outstanding, labs] = await Promise.all([
        Appointment.countDocuments({ patient: scope, status: { $in: ['scheduled', 'checked_in'] }, start: { $gte: new Date() } }),
        Invoice.aggregate([{ $match: { patient: scope, status: { $in: ['unpaid', 'partial'] } } }, { $group: { _id: null, due: { $sum: '$balance' } } }]),
        LabOrder.countDocuments({ patient: scope, status: 'completed' }),
      ]);
      return res.json({ success: true, data: { portal: true, upcomingAppointments: upcoming, outstandingBalance: outstanding[0]?.due ?? 0, labReports: labs } });
    }

    const monthStart = new Date(today.getTime() - 29 * DAY);
    const role = req.user.role;
    const data = { role };

    const jobs = [];
    const add = (key, p) => jobs.push(p.then((v) => (data[key] = v)));

    add('patients', Patient.countDocuments({ isActive: true }));
    add('appointmentsToday', Appointment.aggregate([{ $match: { start: { $gte: today, $lt: tomorrow }, ...(role === 'doctor' ? { doctor: req.user._id } : {}) } }, { $group: { _id: '$status', count: { $sum: 1 } } }]));

    if (['admin', 'receptionist', 'nurse', 'doctor'].includes(role)) {
      add('beds', Bed.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]));
      add('admitted', Admission.countDocuments({ status: 'admitted' }));
    }
    if (['admin', 'lab_technician', 'doctor', 'nurse'].includes(role)) {
      add('pendingLab', LabOrder.countDocuments({ status: { $in: ['ordered', 'sample_collected'] } }));
    }
    if (['admin', 'pharmacist'].includes(role)) {
      add('pendingPrescriptions', Prescription.countDocuments({ status: 'pending' }));
      add(
        'lowStock',
        Medicine.find({ isActive: true }).then((ms) => ms.filter((m) => m.availableStock() <= m.reorderLevel).length)
      );
    }
    if (['admin', 'accountant', 'receptionist'].includes(role)) {
      add('revenueToday', Invoice.aggregate([{ $unwind: '$payments' }, { $match: { 'payments.at': { $gte: today, $lt: tomorrow }, status: { $ne: 'void' } } }, { $group: { _id: null, total: { $sum: '$payments.amount' } } }]).then((r) => round2(r[0]?.total ?? 0)));
      add('outstanding', Invoice.aggregate([{ $match: { status: { $in: ['unpaid', 'partial'] } } }, { $group: { _id: null, total: { $sum: '$balance' } } }]).then((r) => round2(r[0]?.total ?? 0)));
    }
    if (['admin', 'accountant'].includes(role)) {
      // Bucketed by hospital-local day in application code (portable across Mongo-compatible servers)
      add(
        'revenueSeries',
        Invoice.find({ 'payments.at': { $gte: monthStart }, status: { $ne: 'void' } })
          .select('payments.at payments.amount')
          .lean()
          .then((invoices) => {
            const rows = invoices.flatMap((i) => i.payments).filter((p) => p.at >= monthStart);
            return fillSeries(bucketByDay(rows, 'at', (r) => r.amount), monthStart);
          })
      );
    }
    if (['admin', 'doctor', 'receptionist'].includes(role)) {
      add(
        'appointmentSeries',
        Appointment.find({ start: { $gte: new Date(today.getTime() - 6 * DAY), $lt: tomorrow }, status: { $ne: 'cancelled' }, ...(role === 'doctor' ? { doctor: req.user._id } : {}) })
          .select('start')
          .lean()
          .then((rows) => fillSeries(bucketByDay(rows, 'start', () => 1), new Date(today.getTime() - 6 * DAY), 7))
      );
    }
    await Promise.all(jobs);
    res.json({ success: true, data });
  })
);

function bucketByDay(rows, field, valueOf) {
  const map = new Map();
  for (const r of rows) {
    const key = localDateString(new Date(r[field]));
    map.set(key, (map.get(key) ?? 0) + valueOf(r));
  }
  return map;
}

function fillSeries(map, from, days = 30) {
  const out = [];
  for (let i = 0; i < days; i++) {
    const key = localDateString(new Date(from.getTime() + i * DAY));
    out.push({ date: key, value: round2(map.get(key) ?? 0) });
  }
  return out;
}

// Revenue by category for a date range (invoice line items of non-void invoices)
router.get(
  '/revenue-by-category',
  authorize('reports:read'),
  validate({ query: z.object({ from: z.coerce.date().optional(), to: z.coerce.date().optional() }) }),
  asyncHandler(async (req, res) => {
    const from = req.query.from ?? new Date(Date.now() - 30 * DAY);
    const to = req.query.to ?? new Date();
    const rows = await Invoice.aggregate([
      { $match: { status: { $ne: 'void' }, createdAt: { $gte: from, $lte: to } } },
      { $unwind: '$items' },
      { $group: { _id: '$items.category', total: { $sum: '$items.amount' }, count: { $sum: 1 } } },
      { $sort: { total: -1 } },
    ]);
    res.json({ success: true, data: rows.map((r) => ({ category: r._id, total: round2(r.total), count: r.count })) });
  })
);

export default router;
