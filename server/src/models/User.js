import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { ROLES } from '../config/permissions.js';

const scheduleSchema = new mongoose.Schema(
  {
    days: { type: [Number], default: [1, 2, 3, 4, 5] }, // 0=Sun … 6=Sat
    start: { type: String, default: '09:00', match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    end: { type: String, default: '17:00', match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    slotMinutes: { type: Number, default: 20, min: 5, max: 120 },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, required: true, index: true },
    phone: { type: String, trim: true },
    department: { type: String, trim: true },
    specialization: { type: String, trim: true },
    consultationFee: { type: Number, min: 0, default: 0 },
    schedule: { type: scheduleSchema, default: undefined },
    patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient' }, // for role=patient
    isActive: { type: Boolean, default: true },
    failedLogins: { type: Number, default: 0, select: false },
    lockUntil: { type: Date, select: false },
    passwordChangedAt: { type: Date },
    lastLoginAt: { type: Date },
    refreshTokens: {
      type: [{ hash: String, expiresAt: Date, _id: false }],
      select: false,
      default: [],
    },
  },
  { timestamps: true }
);

userSchema.methods.setPassword = async function (plain) {
  this.passwordHash = await bcrypt.hash(plain, 12);
  this.passwordChangedAt = new Date();
};

userSchema.methods.verifyPassword = function (plain) {
  return bcrypt.compare(plain, this.passwordHash);
};

userSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.passwordHash;
    delete ret.refreshTokens;
    delete ret.failedLogins;
    delete ret.lockUntil;
    delete ret.__v;
    return ret;
  },
});

export const User = mongoose.model('User', userSchema);
