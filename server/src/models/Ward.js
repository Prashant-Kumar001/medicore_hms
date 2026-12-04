import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

const wardSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    type: { type: String, enum: ['general', 'private', 'icu', 'emergency', 'maternity', 'pediatric'], default: 'general' },
    floor: { type: Number, default: 0 },
  },
  { timestamps: true }
);
export const Ward = mongoose.model('Ward', wardSchema);

const bedSchema = new mongoose.Schema(
  {
    ward: { type: ObjectId, ref: 'Ward', required: true, index: true },
    number: { type: String, required: true, trim: true },
    dailyRate: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ['available', 'occupied', 'maintenance'], default: 'available', index: true },
    currentAdmission: { type: ObjectId, ref: 'Admission' },
  },
  { timestamps: true }
);
bedSchema.index({ ward: 1, number: 1 }, { unique: true });
export const Bed = mongoose.model('Bed', bedSchema);

const admissionSchema = new mongoose.Schema(
  {
    number: { type: String, unique: true },
    patient: { type: ObjectId, ref: 'Patient', required: true, index: true },
    doctor: { type: ObjectId, ref: 'User', required: true },
    bed: { type: ObjectId, ref: 'Bed', required: true },
    admittedAt: { type: Date, default: Date.now },
    dischargedAt: Date,
    reason: { type: String, required: true, trim: true, maxlength: 1000 },
    diagnosis: { type: String, trim: true },
    dischargeSummary: { type: String, trim: true, maxlength: 4000 },
    status: { type: String, enum: ['admitted', 'discharged'], default: 'admitted', index: true },
    // Segments of bed occupancy so that transfers are billed at each bed's own rate
    bedHistory: [
      {
        bed: { type: ObjectId, ref: 'Bed' },
        dailyRate: Number,
        from: Date,
        to: Date,
        _id: false,
      },
    ],
    // Guards one active admission per patient (unique while admitted)
    activeKey: { type: String, unique: true, sparse: true },
  },
  { timestamps: true }
);
export const Admission = mongoose.model('Admission', admissionSchema);
