import mongoose from 'mongoose';

const patientSchema = new mongoose.Schema(
  {
    mrn: { type: String, unique: true, index: true }, // medical record number
    firstName: { type: String, required: true, trim: true, maxlength: 80 },
    lastName: { type: String, required: true, trim: true, maxlength: 80 },
    dob: { type: Date, required: true },
    gender: { type: String, enum: ['male', 'female', 'other'], required: true },
    bloodGroup: { type: String, enum: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'unknown'], default: 'unknown' },
    phone: { type: String, required: true, trim: true, index: true },
    email: { type: String, trim: true, lowercase: true },
    address: {
      line1: String,
      city: String,
      state: String,
      postalCode: String,
    },
    emergencyContact: { name: String, relation: String, phone: String },
    allergies: { type: [String], default: [] },
    chronicConditions: { type: [String], default: [] },
    insurance: { provider: String, policyNumber: String },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

patientSchema.index({ lastName: 1, firstName: 1 });
patientSchema.virtual('fullName').get(function () {
  return `${this.firstName} ${this.lastName}`;
});
patientSchema.set('toJSON', { virtuals: true, transform: (_d, r) => { delete r.id; delete r.__v; return r; } });

export const Patient = mongoose.model('Patient', patientSchema);
