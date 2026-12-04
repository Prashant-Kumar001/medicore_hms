import mongoose from 'mongoose';

const batchSchema = new mongoose.Schema(
  {
    batchNumber: { type: String, required: true, trim: true },
    expiryDate: { type: Date, required: true },
    quantity: { type: Number, required: true, min: 0 },
    receivedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const medicineSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true, index: true },
    genericName: { type: String, trim: true, index: true },
    category: { type: String, trim: true },
    // Drug-class / allergen tags (e.g. 'penicillin', 'sulfonamide') matched against patient allergies
    classes: { type: [String], default: [], set: (v) => (v || []).map((x) => String(x).trim().toLowerCase()).filter(Boolean) },
    form: { type: String, enum: ['tablet', 'capsule', 'syrup', 'injection', 'ointment', 'drops', 'inhaler', 'other'], default: 'tablet' },
    unitPrice: { type: Number, required: true, min: 0 },
    reorderLevel: { type: Number, default: 20, min: 0 },
    batches: { type: [batchSchema], default: [] },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, optimisticConcurrency: true }
);

medicineSchema.methods.availableStock = function (now = new Date()) {
  return this.batches.filter((b) => b.expiryDate > now).reduce((s, b) => s + b.quantity, 0);
};

medicineSchema.virtual('totalStock').get(function () {
  return this.batches.reduce((s, b) => s + b.quantity, 0);
});
medicineSchema.virtual('sellableStock').get(function () {
  return this.availableStock();
});
medicineSchema.set('toJSON', { virtuals: true, transform: (_d, r) => { delete r.id; delete r.__v; return r; } });

export const Medicine = mongoose.model('Medicine', medicineSchema);
