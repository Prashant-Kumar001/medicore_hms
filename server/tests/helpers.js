process.env.NODE_ENV = 'test';
// External Mongo-compatible servers (e.g. FerretDB) may not implement TTL indexes
if (process.env.TEST_MONGO_URI) process.env.AUDIT_RETENTION_DAYS = '0';

import mongoose from 'mongoose';
import request from 'supertest';

const { createApp } = await import('../src/app.js');
const { User } = await import('../src/models/User.js');
const { Patient } = await import('../src/models/Patient.js');
const { Medicine } = await import('../src/models/Pharmacy.js');
const { ROLES } = await import('../src/config/permissions.js');
const { localDateString } = await import('../src/utils/helpers.js');

export const app = createApp();
export const PASSWORD = 'Test@12345';

let memory;

export async function connect() {
  let uri = process.env.TEST_MONGO_URI;
  if (!uri) {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    memory = await MongoMemoryServer.create();
    uri = memory.getUri();
  }
  const dbName = `medicore_test_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  await mongoose.connect(uri, { dbName });
  // make sure unique/sparse indexes exist before any test relies on them
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
}

export async function disconnect() {
  await mongoose.connection.dropDatabase().catch(() => {});
  await mongoose.disconnect();
  if (memory) await memory.stop();
}

/** Create one user per role and log each in. Returns { role: { user, token } } */
export async function createStaff() {
  const out = {};
  for (const role of ROLES.filter((r) => r !== 'patient')) {
    const user = new User({
      name: `Test ${role}`,
      email: `${role}@test.local`,
      role,
      ...(role === 'doctor' ? { specialization: 'General', consultationFee: 500, schedule: { days: [0, 1, 2, 3, 4, 5, 6], start: '09:00', end: '12:00', slotMinutes: 30 } } : {}),
    });
    await user.setPassword(PASSWORD);
    await user.save();
    const res = await request(app).post('/api/auth/login').send({ email: user.email, password: PASSWORD });
    if (res.status !== 200) throw new Error(`login failed for ${role}: ${res.status} ${JSON.stringify(res.body)}`);
    out[role] = { user, token: res.body.accessToken };
  }
  return out;
}

export async function createPatient(overrides = {}) {
  const n = Math.floor(Math.random() * 1e9);
  return Patient.create({ mrn: `MRN-T${n}`, firstName: 'Asha', lastName: 'Verma', dob: new Date('1990-05-01'), gender: 'female', phone: `+9199${String(n).padStart(8, '0').slice(0, 8)}`, ...overrides });
}

export async function createPatientUser(patient) {
  const user = new User({ name: 'Portal Patient', email: `portal${Date.now()}${Math.floor(Math.random() * 1000)}@test.local`, role: 'patient', patient: patient._id });
  await user.setPassword(PASSWORD);
  await user.save();
  const res = await request(app).post('/api/auth/login').send({ email: user.email, password: PASSWORD });
  return { user, token: res.body.accessToken };
}

export async function createMedicine({ code, name, genericName, classes = [], unitPrice = 10, batches = [] }) {
  return Medicine.create({ code, name, genericName, classes, unitPrice, reorderLevel: 5, batches });
}

export const api = (token) => ({
  get: (url) => request(app).get(url).set('Authorization', `Bearer ${token}`),
  post: (url, body) => request(app).post(url).set('Authorization', `Bearer ${token}`).send(body),
  patch: (url, body) => request(app).patch(url).set('Authorization', `Bearer ${token}`).send(body),
  put: (url, body) => request(app).put(url).set('Authorization', `Bearer ${token}`).send(body),
  delete: (url) => request(app).delete(url).set('Authorization', `Bearer ${token}`),
});

/** Next date (YYYY-MM-DD, hospital-local) at least `minDaysAhead` days away */
export function futureDate(minDaysAhead = 2) {
  return localDateString(new Date(Date.now() + minDaysAhead * 86400000));
}

export { request, mongoose, User };

/**
 * Run async tasks truly concurrently on a real MongoDB. Emulators such as FerretDB-on-SQLite do not
 * guarantee atomic conditional updates, so when TEST_MONGO_URI points at one we run them one after
 * another (the business-rule outcome asserted by the tests is the same).
 */
export async function parallel(tasks) {
  if (!process.env.TEST_MONGO_URI) return Promise.all(tasks.map((t) => t()));
  const out = [];
  for (const t of tasks) out.push(await t());
  return out;
}
