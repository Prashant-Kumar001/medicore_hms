import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

/** Strip NoSQL-injection operators ($…) and dotted keys from user input, in place. */
function clean(value) {
  if (Array.isArray(value)) return value.forEach(clean);
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) {
      if (key.startsWith('$') || key.includes('.')) delete value[key];
      else clean(value[key]);
    }
  }
}

export function sanitizeInput(req, _res, next) {
  clean(req.body);
  clean(req.query);
  clean(req.params);
  next();
}

const make = (windowMs, max, message) =>
  rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => env.isTest,
    message: { success: false, message },
  });

export const apiLimiter = make(15 * 60 * 1000, 600, 'Too many requests, please try again later');
export const loginLimiter = make(15 * 60 * 1000, 20, 'Too many login attempts, please try again in 15 minutes');
