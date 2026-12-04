import { Router } from 'express';
import { z } from 'zod';
import { Invoice } from '../models/Billing.js';
import { Patient } from '../models/Patient.js';
import { nextNumber } from '../models/Counter.js';
import { authorize, patientScope, assertPatientAccess } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler, assertObjectId, parsePagination, paged, round2 } from '../utils/helpers.js';
import { commitVersioned, withRetry, INVOICE_PATHS } from '../services/versioned.js';

const router = Router();

const CATEGORIES = ['consultation', 'pharmacy', 'laboratory', 'bed', 'procedure', 'other'];
const STATUSES = ['unpaid', 'partial', 'paid', 'void'];

router.get(
  '/invoices',
  authorize('billing:read'),
  validate({ query: z.object({ status: z.enum(STATUSES).optional(), patient: z.string().optional(), page: z.coerce.number().optional(), limit: z.coerce.number().optional() }) }),
  asyncHandler(async (req, res) => {
    const pg = parsePagination(req.query);
    const filter = {};
    const scope = patientScope(req);
    if (scope) filter.patient = scope;
    else if (req.query.patient) filter.patient = assertObjectId(req.query.patient, 'patient');
    if (req.query.status) filter.status = req.query.status;
    const [items, total] = await Promise.all([
      Invoice.find(filter).populate('patient', 'firstName lastName mrn').sort('-createdAt').skip(pg.skip).limit(pg.limit),
      Invoice.countDocuments(filter),
    ]);
    res.json({ success: true, data: paged(items, total, pg) });
  })
);

router.get(
  '/invoices/:id',
  authorize('billing:read'),
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id);
    const inv = await Invoice.findById(req.params.id).populate('patient', 'firstName lastName mrn phone address insurance').populate('payments.receivedBy', 'name');
    if (!inv) throw ApiError.notFound('Invoice not found');
    assertPatientAccess(req, inv.patient);
    res.json({ success: true, data: inv });
  })
);

// Manual invoice (e.g. procedures not generated automatically)
router.post(
  '/invoices',
  authorize('billing:write'),
  validate({
    body: z.object({
      patient: z.string(),
      taxPercent: z.number().min(0).max(100).optional(),
      items: z.array(z.object({ description: z.string().trim().min(1).max(200), category: z.enum(CATEGORIES).optional(), quantity: z.number().min(0.01).max(10000), unitPrice: z.number().min(0).max(10000000) })).min(1).max(50),
    }),
  }),
  asyncHandler(async (req, res) => {
    assertObjectId(req.body.patient, 'patient');
    if (!(await Patient.exists({ _id: req.body.patient, isActive: true }))) throw ApiError.badRequest('Patient not found');
    const inv = new Invoice({
      number: await nextNumber('invoice', 'INV'),
      patient: req.body.patient,
      taxPercent: req.body.taxPercent ?? 0,
      createdBy: req.user._id,
      items: req.body.items.map((i) => ({ ...i, amount: round2(i.quantity * i.unitPrice) })),
    });
    inv.recalc();
    await inv.save();
    res.status(201).json({ success: true, data: inv });
  })
);

router.post(
  '/invoices/:id/items',
  authorize('billing:write'),
  validate({ body: z.object({ description: z.string().trim().min(1).max(200), category: z.enum(CATEGORIES).optional(), quantity: z.number().min(0.01).max(10000), unitPrice: z.number().min(0).max(10000000) }) }),
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id);
    const inv = await Invoice.findById(req.params.id);
    if (!inv) throw ApiError.notFound('Invoice not found');
    if (!['unpaid', 'partial'].includes(inv.status)) throw ApiError.conflict(`Cannot add items to a ${inv.status} invoice`);
    inv.items.push({ ...req.body, amount: round2(req.body.quantity * req.body.unitPrice) });
    inv.recalc();
    await commitVersioned(Invoice, inv, INVOICE_PATHS);
    res.json({ success: true, data: inv });
  })
);

router.patch(
  '/invoices/:id/adjustments',
  authorize('billing:write'),
  validate({ body: z.object({ discount: z.number().min(0).optional(), taxPercent: z.number().min(0).max(100).optional() }) }),
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id);
    const inv = await Invoice.findById(req.params.id);
    if (!inv) throw ApiError.notFound('Invoice not found');
    if (!['unpaid', 'partial'].includes(inv.status)) throw ApiError.conflict(`Cannot adjust a ${inv.status} invoice`);
    if (req.body.discount !== undefined) {
      if (req.body.discount > inv.subtotal) throw ApiError.badRequest('Discount cannot exceed the invoice subtotal');
      // Large discounts need a senior role
      if (req.body.discount > inv.subtotal * 0.2 && !['admin', 'accountant'].includes(req.user.role)) {
        throw ApiError.forbidden('Discounts above 20% require accountant or admin approval');
      }
      inv.discount = req.body.discount;
    }
    if (req.body.taxPercent !== undefined) inv.taxPercent = req.body.taxPercent;
    inv.recalc();
    if (inv.total < inv.paid) throw ApiError.conflict('Adjustment would reduce the total below the amount already paid');
    await commitVersioned(Invoice, inv, INVOICE_PATHS);
    res.json({ success: true, data: inv });
  })
);

router.post(
  '/invoices/:id/payments',
  authorize('billing:write'),
  validate({ body: z.object({ amount: z.number().min(0.01), method: z.enum(['cash', 'card', 'upi', 'insurance', 'bank_transfer']), reference: z.string().trim().max(80).optional() }) }),
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id);
    if (['card', 'upi', 'bank_transfer'].includes(req.body.method) && !req.body.reference) throw ApiError.badRequest('A transaction reference is required for this payment method');
    const amount = round2(req.body.amount);
    // Re-read + re-validate on every attempt: if a concurrent payment wins the race, the loser
    // sees the new balance/status and is rejected instead of overpaying.
    const inv = await withRetry(async () => {
      const doc = await Invoice.findById(req.params.id);
      if (!doc) throw ApiError.notFound('Invoice not found');
      if (!['unpaid', 'partial'].includes(doc.status)) throw ApiError.conflict(`Invoice is ${doc.status}`);
      if (amount > doc.balance) throw ApiError.badRequest(`Payment exceeds outstanding balance (${doc.balance.toFixed(2)})`);
      doc.payments.push({ ...req.body, amount, receivedBy: req.user._id });
      doc.recalc();
      return commitVersioned(Invoice, doc, INVOICE_PATHS);
    });
    res.status(201).json({ success: true, data: inv });
  })
);

router.post(
  '/invoices/:id/void',
  authorize('billing:void'),
  validate({ body: z.object({ reason: z.string().trim().min(3).max(300) }) }),
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id);
    const inv = await Invoice.findById(req.params.id);
    if (!inv) throw ApiError.notFound('Invoice not found');
    if (inv.status === 'void') throw ApiError.conflict('Invoice is already void');
    if (inv.payments.length) throw ApiError.conflict('Invoices with payments cannot be voided; issue a refund process first');
    inv.status = 'void';
    inv.voidReason = req.body.reason;
    await commitVersioned(Invoice, inv, INVOICE_PATHS);
    res.json({ success: true, data: inv });
  })
);

export default router;
