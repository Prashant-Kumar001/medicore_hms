import mongoose from 'mongoose';
import { ApiError } from './ApiError.js';
import { env } from '../config/env.js';

export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function assertObjectId(id, label = 'id') {
  if (!mongoose.isValidObjectId(id)) throw ApiError.badRequest(`Invalid ${label}`);
  return id;
}

export function parsePagination(query, { defaultLimit = 20, maxLimit = 100 } = {}) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, parseInt(query.limit, 10) || defaultLimit));
  return { page, limit, skip: (page - 1) * limit };
}

export function paged(items, total, { page, limit }) {
  return { items, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) };
}

// ---- hospital-local time helpers (stored dates are always UTC) ----
const MIN = 60 * 1000;

/** "YYYY-MM-DD" + "HH:mm" in hospital local time -> UTC Date */
export function localToUtc(dateStr, timeStr = '00:00') {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  return new Date(Date.UTC(y, m - 1, d, hh, mm) - env.tzOffsetMinutes * MIN);
}

/** day of week (0=Sun) for a hospital-local calendar date string */
export function localDayOfWeek(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Start/end (UTC) of the hospital-local day containing the given instant */
export function localDayRange(instant = new Date()) {
  const shifted = new Date(instant.getTime() + env.tzOffsetMinutes * MIN);
  const y = shifted.getUTCFullYear();
  const m = shifted.getUTCMonth();
  const d = shifted.getUTCDate();
  const start = new Date(Date.UTC(y, m, d) - env.tzOffsetMinutes * MIN);
  return { start, end: new Date(start.getTime() + 24 * 60 * MIN) };
}

export function localDateString(instant) {
  const s = new Date(instant.getTime() + env.tzOffsetMinutes * MIN);
  return s.toISOString().slice(0, 10);
}
