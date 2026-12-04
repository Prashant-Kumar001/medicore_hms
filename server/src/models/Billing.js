import mongoose from 'mongoose';
import { round2 } from '../utils/helpers.js';

const { ObjectId } = mongoose.Schema.Types;

const itemSchema = new mongoose.Schema({
  description: { type: String, required: true, trim: true },
  category: { type: String, enum: ['consultation', 'pharmacy', 'laboratory', 'bed', 'procedure', 'other'], default: 'other' },
  quantity: { type: Number, required: true, min: 0.01, default: 1 },
  unitPrice: { type: Number, required: true, min: 0 },
  amount: { type: Number, required: true, min: 0 },
  refModel: String,
  refId: ObjectId,
});

const paymentSchema = new mongoose.Schema(
  {
    amount: { type: Number, required: true, min: 0.01 },
    method: { type: String, enum: ['cash', 'card', 'upi', 'insurance', 'bank_transfer'], required: true },
    reference: { type: String, trim: true },
    receivedBy: { type: ObjectId, ref: 'User' },
    at: { type: Date, default: Date.now },
  },
  { _id: true }
);

const invoiceSchema = new mongoose.Schema(
  {
    number: { type: String, unique: true },
    patient: { type: ObjectId, ref: 'Patient', required: true, index: true },
    items: { type: [itemSchema], default: [] },
    discount: { type: Number, default: 0, min: 0 },
    taxPercent: { type: Number, default: 0, min: 0, max: 100 },
    subtotal: { type: Number, default: 0 },
    taxAmount: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
    paid: { type: Number, default: 0 },
    balance: { type: Number, default: 0 },
    payments: { type: [paymentSchema], default: [] },
    status: { type: String, enum: ['unpaid', 'partial', 'paid', 'void'], default: 'unpaid', index: true },
    voidReason: String,
    createdBy: { type: ObjectId, ref: 'User' },
  },
  { timestamps: true, optimisticConcurrency: true }
);

/** Recompute all derived money fields and status. Call before every save. */
invoiceSchema.methods.recalc = function () {
  this.subtotal = round2(this.items.reduce((s, i) => s + i.amount, 0));
  if (this.discount > this.subtotal) this.discount = this.subtotal;
  const taxable = this.subtotal - this.discount;
  this.taxAmount = round2((taxable * this.taxPercent) / 100);
  this.total = round2(taxable + this.taxAmount);
  this.paid = round2(this.payments.reduce((s, p) => s + p.amount, 0));
  this.balance = round2(this.total - this.paid);
  if (this.status !== 'void') {
    if (this.total > 0 && this.balance <= 0) this.status = 'paid';
    else if (this.paid > 0) this.status = 'partial';
    else this.status = 'unpaid';
  }
};

export const Invoice = mongoose.model('Invoice', invoiceSchema);
