import mongoose from 'mongoose';
import { env } from '../config/env.js';

const auditSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    userName: String,
    role: String,
    method: String,
    path: String,
    resourceId: String,
    status: Number,
    ip: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
auditSchema.index({ createdAt: -1 });
// Automatic retention (TTL). Set AUDIT_RETENTION_DAYS=0 to keep logs forever.
if (env.auditRetentionDays > 0) {
  auditSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * env.auditRetentionDays });
}

export const AuditLog = mongoose.model('AuditLog', auditSchema);
