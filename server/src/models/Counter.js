import mongoose from 'mongoose';

const counterSchema = new mongoose.Schema({ _id: String, seq: { type: Number, default: 0 } });
export const Counter = mongoose.model('Counter', counterSchema);

/** Atomic, gap-tolerant sequence: nextNumber('INV', 'INV') -> "INV-000001" */
export async function nextNumber(key, prefix, pad = 6) {
  const doc = await Counter.findOneAndUpdate({ _id: key }, { $inc: { seq: 1 } }, { new: true, upsert: true });
  return `${prefix}-${String(doc.seq).padStart(pad, '0')}`;
}
