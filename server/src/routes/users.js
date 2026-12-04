import { Router } from 'express';
import { z } from 'zod';
import { User } from '../models/User.js';
import { Patient } from '../models/Patient.js';
import { ROLES } from '../config/permissions.js';
import { authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler, assertObjectId, parsePagination, paged, escapeRegex } from '../utils/helpers.js';
import { passwordSchema } from './auth.js';

const router = Router();

const timeStr = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm');
const scheduleSchema = z
  .object({
    days: z.array(z.number().int().min(0).max(6)).min(1),
    start: timeStr,
    end: timeStr,
    slotMinutes: z.number().int().min(5).max(120),
  })
  .refine((s) => s.start < s.end, { message: 'Schedule end must be after start' });

const createSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().email(),
  password: passwordSchema,
  role: z.enum(ROLES),
  phone: z.string().trim().max(30).optional(),
  department: z.string().trim().max(80).optional(),
  specialization: z.string().trim().max(80).optional(),
  consultationFee: z.number().min(0).optional(),
  schedule: scheduleSchema.optional(),
  patient: z.string().optional(),
});

const updateSchema = createSchema.omit({ password: true, email: true }).partial().extend({ isActive: z.boolean().optional() });

// Doctor directory for booking screens (any authorised clinical/front-desk/patient user)
router.get(
  '/doctors',
  authorize('doctors:read'),
  asyncHandler(async (_req, res) => {
    const doctors = await User.find({ role: 'doctor', isActive: true })
      .select('name specialization department consultationFee schedule')
      .sort('name');
    res.json({ success: true, data: doctors });
  })
);

// Admin-only user management below
router.use(authorize('users:manage'));

router.get(
  '/',
  validate({
    query: z.object({
      page: z.coerce.number().optional(),
      limit: z.coerce.number().optional(),
      role: z.enum(ROLES).optional(),
      q: z.string().max(80).optional(),
    }),
  }),
  asyncHandler(async (req, res) => {
    const pg = parsePagination(req.query);
    const filter = {};
    if (req.query.role) filter.role = req.query.role;
    if (req.query.q) {
      const rx = new RegExp(escapeRegex(req.query.q), 'i');
      filter.$or = [{ name: rx }, { email: rx }];
    }
    const [items, total] = await Promise.all([
      User.find(filter).sort('-createdAt').skip(pg.skip).limit(pg.limit),
      User.countDocuments(filter),
    ]);
    res.json({ success: true, data: paged(items, total, pg) });
  })
);

router.post(
  '/',
  validate({ body: createSchema }),
  asyncHandler(async (req, res) => {
    const { password, ...rest } = req.body;
    if (rest.role === 'patient') {
      if (!rest.patient) throw ApiError.badRequest('Patient accounts must be linked to a patient record');
      assertObjectId(rest.patient, 'patient');
      if (!(await Patient.exists({ _id: rest.patient }))) throw ApiError.badRequest('Linked patient not found');
    } else {
      delete rest.patient;
    }
    if (rest.role === 'doctor' && !rest.schedule) rest.schedule = { days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00', slotMinutes: 20 };
    const user = new User(rest);
    await user.setPassword(password);
    await user.save();
    res.status(201).json({ success: true, data: user });
  })
);

router.patch(
  '/:id',
  validate({ body: updateSchema }),
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id);
    if (String(req.user._id) === req.params.id && (req.body.isActive === false || (req.body.role && req.body.role !== 'admin'))) {
      throw ApiError.badRequest('You cannot deactivate or demote your own account');
    }
    const user = await User.findById(req.params.id);
    if (!user) throw ApiError.notFound('User not found');
    Object.assign(user, req.body);
    await user.save();
    res.json({ success: true, data: user });
  })
);

router.post(
  '/:id/reset-password',
  validate({ body: z.object({ newPassword: passwordSchema }) }),
  asyncHandler(async (req, res) => {
    assertObjectId(req.params.id);
    const user = await User.findById(req.params.id).select('+passwordHash +refreshTokens');
    if (!user) throw ApiError.notFound('User not found');
    await user.setPassword(req.body.newPassword);
    user.refreshTokens = [];
    user.lockUntil = undefined;
    await user.save();
    res.json({ success: true, message: 'Password reset' });
  })
);

export default router;
