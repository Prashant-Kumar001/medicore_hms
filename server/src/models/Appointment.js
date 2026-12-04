import mongoose from 'mongoose';

export const ACTIVE_APPT_STATUSES = ['scheduled', 'checked_in', 'in_progress', 'completed'];

const appointmentSchema = new mongoose.Schema(
  {
    number: { type: String, unique: true },
    patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
    doctor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    start: { type: Date, required: true, index: true },
    end: { type: Date, required: true },
    reason: { type: String, trim: true, maxlength: 500 },
    status: {
      type: String,
      enum: ['scheduled', 'checked_in', 'in_progress', 'completed', 'cancelled', 'no_show'],
      default: 'scheduled',
      index: true,
    },
    cancelReason: String,
    billed: { type: Boolean, default: false },
    // Unique while the slot is occupied; cleared on cancel/no-show so the slot can be re-booked.
    slotKey: { type: String, unique: true, sparse: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

appointmentSchema.index({ doctor: 1, start: 1 });

export const Appointment = mongoose.model('Appointment', appointmentSchema);
