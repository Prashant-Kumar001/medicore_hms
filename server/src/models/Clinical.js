import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

// ---------- Encounter (consultation / EMR entry) ----------
const encounterSchema = new mongoose.Schema(
  {
    patient: { type: ObjectId, ref: 'Patient', required: true, index: true },
    doctor: { type: ObjectId, ref: 'User', required: true },
    appointment: { type: ObjectId, ref: 'Appointment' },
    vitals: {
      systolic: { type: Number, min: 30, max: 300 },
      diastolic: { type: Number, min: 20, max: 200 },
      heartRate: { type: Number, min: 20, max: 300 },
      temperatureC: { type: Number, min: 25, max: 45 },
      spo2: { type: Number, min: 40, max: 100 },
      weightKg: { type: Number, min: 0.2, max: 500 },
      heightCm: { type: Number, min: 20, max: 280 },
    },
    chiefComplaint: { type: String, required: true, trim: true, maxlength: 1000 },
    examination: { type: String, trim: true, maxlength: 4000 },
    diagnosis: { type: String, trim: true, maxlength: 1000 },
    plan: { type: String, trim: true, maxlength: 4000 },
    followUpDate: Date,
  },
  { timestamps: true }
);
encounterSchema.index({ patient: 1, createdAt: -1 });
export const Encounter = mongoose.model('Encounter', encounterSchema);

// ---------- Prescription ----------
const rxItemSchema = new mongoose.Schema(
  {
    medicine: { type: ObjectId, ref: 'Medicine', required: true },
    name: { type: String, required: true }, // snapshot
    dosage: { type: String, required: true, trim: true },
    frequency: { type: String, required: true, trim: true },
    durationDays: { type: Number, min: 1, max: 365, required: true },
    quantity: { type: Number, min: 1, required: true },
    instructions: { type: String, trim: true, maxlength: 300 },
  },
  { _id: true }
);

const prescriptionSchema = new mongoose.Schema(
  {
    number: { type: String, unique: true },
    patient: { type: ObjectId, ref: 'Patient', required: true, index: true },
    doctor: { type: ObjectId, ref: 'User', required: true },
    encounter: { type: ObjectId, ref: 'Encounter' },
    items: { type: [rxItemSchema], validate: (v) => v.length > 0 },
    notes: { type: String, trim: true, maxlength: 1000 },
    status: { type: String, enum: ['pending', 'dispensed', 'cancelled'], default: 'pending', index: true },
    allergyOverride: { type: Boolean, default: false },
    dispensedBy: { type: ObjectId, ref: 'User' },
    dispensedAt: Date,
  },
  { timestamps: true }
);
export const Prescription = mongoose.model('Prescription', prescriptionSchema);
