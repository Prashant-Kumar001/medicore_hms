import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

const labTestSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    category: { type: String, trim: true },
    sampleType: { type: String, trim: true, default: 'Blood' },
    unit: { type: String, trim: true },
    refMin: Number,
    refMax: Number,
    refText: { type: String, trim: true }, // for non-numeric references
    price: { type: Number, required: true, min: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);
export const LabTest = mongoose.model('LabTest', labTestSchema);

const orderTestSchema = new mongoose.Schema({
  test: { type: ObjectId, ref: 'LabTest', required: true },
  code: String,
  name: String,
  unit: String,
  refMin: Number,
  refMax: Number,
  refText: String,
  price: Number,
  result: String,
  flag: { type: String, enum: ['normal', 'low', 'high', null], default: null },
  remarks: String,
});

const labOrderSchema = new mongoose.Schema(
  {
    number: { type: String, unique: true },
    patient: { type: ObjectId, ref: 'Patient', required: true, index: true },
    orderedBy: { type: ObjectId, ref: 'User', required: true },
    encounter: { type: ObjectId, ref: 'Encounter' },
    priority: { type: String, enum: ['routine', 'urgent', 'stat'], default: 'routine' },
    clinicalNotes: { type: String, trim: true, maxlength: 500 },
    tests: { type: [orderTestSchema], validate: (v) => v.length > 0 },
    status: { type: String, enum: ['ordered', 'sample_collected', 'completed', 'cancelled'], default: 'ordered', index: true },
    collectedBy: { type: ObjectId, ref: 'User' },
    collectedAt: Date,
    completedBy: { type: ObjectId, ref: 'User' },
    completedAt: Date,
  },
  { timestamps: true }
);
export const LabOrder = mongoose.model('LabOrder', labOrderSchema);
