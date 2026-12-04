import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import mongoose from 'mongoose';
import { env } from './config/env.js';
import { sanitizeInput, apiLimiter } from './middleware/security.js';
import { auditTrail } from './middleware/audit.js';
import { notFound, errorHandler } from './middleware/error.js';
import { authenticate } from './middleware/auth.js';

import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import patientRoutes from './routes/patients.js';
import appointmentRoutes from './routes/appointments.js';
import clinicalRoutes from './routes/clinical.js';
import pharmacyRoutes from './routes/pharmacy.js';
import labRoutes from './routes/lab.js';
import wardRoutes from './routes/wards.js';
import billingRoutes from './routes/billing.js';
import dashboardRoutes from './routes/dashboard.js';
import auditRoutes from './routes/audit.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.trustProxy);

  app.use(helmet());
  app.use(cors({ origin: env.clientOrigin.split(','), credentials: true }));
  app.use(compression());
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use(sanitizeInput);
  if (!env.isTest) app.use(morgan(env.isProd ? 'combined' : 'dev'));

  app.get('/api/health', (_req, res) => {
    const up = mongoose.connection.readyState === 1;
    res.status(up ? 200 : 503).json({ status: up ? 'ok' : 'degraded', db: up ? 'connected' : 'disconnected', uptime: process.uptime() });
  });

  app.use('/api', apiLimiter);
  app.use('/api/auth', authRoutes);

  // Everything below is authenticated and audited. Auditing needs req.user, so it is
  // mounted after each router's own authenticate via this wrapper.
  const secured = (path, router) => app.use(path, authenticate, auditTrail, router);
  secured('/api/users', userRoutes);
  secured('/api/patients', patientRoutes);
  secured('/api/appointments', appointmentRoutes);
  secured('/api/clinical', clinicalRoutes);
  secured('/api/pharmacy', pharmacyRoutes);
  secured('/api/lab', labRoutes);
  secured('/api/wards', wardRoutes);
  secured('/api/billing', billingRoutes);
  secured('/api/dashboard', dashboardRoutes);
  secured('/api/audit', auditRoutes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
