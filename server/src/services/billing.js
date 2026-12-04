import { Invoice } from '../models/Billing.js';
import { nextNumber } from '../models/Counter.js';
import { round2 } from '../utils/helpers.js';
import { commitVersioned, withRetry, INVOICE_PATHS } from './versioned.js';

/**
 * Append charges to the patient's open (unpaid/partial) invoice, creating one if needed.
 * Used by consultation, pharmacy, lab and ward workflows so billing stays in sync with care.
 * items: [{ description, category, quantity, unitPrice, refModel?, refId? }]
 */
export async function addCharges(patientId, items, userId) {
  const lines = items.map((i) => ({
    ...i,
    quantity: i.quantity ?? 1,
    amount: round2((i.quantity ?? 1) * i.unitPrice),
  }));

  return withRetry(async () => {
    const invoice = await Invoice.findOne({ patient: patientId, status: { $in: ['unpaid', 'partial'] } }).sort({ createdAt: -1 });
    if (!invoice) {
      const fresh = new Invoice({ patient: patientId, number: await nextNumber('invoice', 'INV'), createdBy: userId, items: lines });
      fresh.recalc();
      return fresh.save();
    }
    invoice.items.push(...lines);
    invoice.recalc();
    return commitVersioned(Invoice, invoice, INVOICE_PATHS);
  });
}
