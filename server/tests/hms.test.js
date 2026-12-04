import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { app, request, connect, disconnect, createStaff, createPatient, createPatientUser, createMedicine, api, futureDate, parallel, User, PASSWORD } from './helpers.js';

let staff;
const as = (role) => api(staff[role].token);

before(async () => {
  await connect();
  staff = await createStaff();
});
after(disconnect);

describe('health & security basics', () => {
  test('health endpoint reports DB status', async () => {
    const res = await request(app).get('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.db, 'connected');
  });

  test('protected routes reject anonymous requests', async () => {
    const res = await request(app).get('/api/patients');
    assert.equal(res.status, 401);
  });

  test('NoSQL operator injection in login is neutralised', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: { $gt: '' }, password: { $gt: '' } });
    assert.equal(res.status, 400);
  });

  test('unknown routes return JSON 404', async () => {
    const res = await request(app).get('/api/nope');
    assert.equal(res.status, 404);
    assert.equal(res.body.success, false);
  });
});

describe('authentication', () => {
  test('login returns access token, permissions and sets httpOnly refresh cookie', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'admin@test.local', password: PASSWORD });
    assert.equal(res.status, 200);
    assert.ok(res.body.accessToken);
    assert.ok(res.body.user.permissions.includes('*'));
    assert.equal(res.body.user.passwordHash, undefined);
    const cookie = res.headers['set-cookie'].join(';');
    assert.match(cookie, /refreshToken=/);
    assert.match(cookie, /HttpOnly/i);
  });

  test('wrong password gives generic 401, and 5 failures lock the account', async () => {
    const u = new User({ name: 'Lock Me', email: 'lockme@test.local', role: 'nurse' });
    await u.setPassword(PASSWORD);
    await u.save();
    for (let i = 0; i < 5; i++) {
      const r = await request(app).post('/api/auth/login').send({ email: 'lockme@test.local', password: 'Wrong@1234' });
      assert.equal(r.status, 401);
    }
    const locked = await request(app).post('/api/auth/login').send({ email: 'lockme@test.local', password: PASSWORD });
    assert.equal(locked.status, 423);
  });

  test('refresh rotates tokens and reuse of an old token revokes the session', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({ email: 'nurse@test.local', password: PASSWORD }).expect(200);
    const oldCookie = (await agent.post('/api/auth/login').send({ email: 'nurse@test.local', password: PASSWORD })).headers['set-cookie'][0].split(';')[0];

    const first = await request(app).post('/api/auth/refresh').set('Cookie', oldCookie);
    assert.equal(first.status, 200);
    assert.ok(first.body.accessToken);

    const replay = await request(app).post('/api/auth/refresh').set('Cookie', oldCookie);
    assert.equal(replay.status, 401);

    // the rotated token must now be dead too (all sessions revoked)
    const rotated = first.headers['set-cookie'][0].split(';')[0];
    const after = await request(app).post('/api/auth/refresh').set('Cookie', rotated);
    assert.equal(after.status, 401);
  });

  test('weak passwords are rejected when changing password', async () => {
    const res = await as('accountant').post('/api/auth/change-password', { currentPassword: PASSWORD, newPassword: 'weak' });
    assert.equal(res.status, 400);
  });
});

describe('RBAC', () => {
  test('receptionist cannot dispense prescriptions or manage users', async () => {
    assert.equal((await as('receptionist').get('/api/users')).status, 403);
    assert.equal((await as('receptionist').post('/api/clinical/prescriptions/507f1f77bcf86cd799439011/dispense', {})).status, 403);
  });

  test('lab technician cannot read billing; pharmacist cannot create patients', async () => {
    assert.equal((await as('lab_technician').get('/api/billing/invoices')).status, 403);
    assert.equal((await as('pharmacist').post('/api/patients', {})).status, 403);
  });

  test('only admin can read the audit log', async () => {
    assert.equal((await as('doctor').get('/api/audit')).status, 403);
    assert.equal((await as('admin').get('/api/audit')).status, 200);
  });

  test('admin can create staff accounts; duplicates are rejected', async () => {
    const body = { name: 'New Nurse', email: 'new.nurse@test.local', password: 'Strong@1234', role: 'nurse' };
    assert.equal((await as('admin').post('/api/users', body)).status, 201);
    assert.equal((await as('admin').post('/api/users', body)).status, 409);
  });
});

describe('patients', () => {
  test('register, validate, search, update, and block duplicates', async () => {
    const body = { firstName: 'Ravi', lastName: 'Kumar', dob: '1985-03-12', gender: 'male', phone: '+919811100011', allergies: ['Penicillin'] };
    const created = await as('receptionist').post('/api/patients', body);
    assert.equal(created.status, 201);
    assert.match(created.body.data.mrn, /^MRN-\d{6}$/);

    const dup = await as('receptionist').post('/api/patients', body);
    assert.equal(dup.status, 409);

    const bad = await as('receptionist').post('/api/patients', { ...body, phone: 'abc', dob: '2999-01-01' });
    assert.equal(bad.status, 400);

    const found = await as('doctor').get('/api/patients?q=ravi');
    assert.equal(found.body.data.total, 1);

    const upd = await as('nurse').patch(`/api/patients/${created.body.data._id}`, { bloodGroup: 'O+' });
    assert.equal(upd.body.data.bloodGroup, 'O+');
  });

  test('invalid ids give 400, unknown ids give 404', async () => {
    assert.equal((await as('doctor').get('/api/patients/not-an-id')).status, 400);
    assert.equal((await as('doctor').get('/api/patients/507f1f77bcf86cd799439011')).status, 404);
  });
});

describe('appointments', () => {
  test('slot generation, booking, double-booking guard, status flow and consultation billing', async () => {
    const patient = await createPatient();
    const patient2 = await createPatient();
    const doctorId = String(staff.doctor.user._id);
    const date = futureDate(2);

    const slots = await as('receptionist').get(`/api/appointments/slots?doctor=${doctorId}&date=${date}`);
    assert.equal(slots.status, 200);
    assert.equal(slots.body.data.slots.length, 6); // 09:00-12:00 @30min
    const slot = slots.body.data.slots[0];
    assert.ok(slot.available);

    const booked = await as('receptionist').post('/api/appointments', { patient: String(patient._id), doctor: doctorId, start: slot.start, reason: 'Fever' });
    assert.equal(booked.status, 201);

    // same slot, different patient => conflict
    const clash = await as('receptionist').post('/api/appointments', { patient: String(patient2._id), doctor: doctorId, start: slot.start });
    assert.equal(clash.status, 409);

    // off-grid time rejected
    const off = new Date(new Date(slot.start).getTime() + 7 * 60000).toISOString();
    assert.equal((await as('receptionist').post('/api/appointments', { patient: String(patient2._id), doctor: doctorId, start: off })).status, 400);

    // slot is now flagged unavailable
    const again = await as('receptionist').get(`/api/appointments/slots?doctor=${doctorId}&date=${date}`);
    assert.equal(again.body.data.slots[0].available, false);

    const id = booked.body.data._id;
    // receptionist cannot start consultation; invalid jump rejected
    assert.equal((await as('receptionist').patch(`/api/appointments/${id}/status`, { status: 'in_progress' })).status, 403);
    assert.equal((await as('receptionist').patch(`/api/appointments/${id}/status`, { status: 'completed' })).status, 403);
    assert.equal((await as('receptionist').patch(`/api/appointments/${id}/status`, { status: 'checked_in' })).status, 200);
    assert.equal((await as('doctor').patch(`/api/appointments/${id}/status`, { status: 'completed' })).status, 409); // must be in_progress first
    assert.equal((await as('doctor').patch(`/api/appointments/${id}/status`, { status: 'in_progress' })).status, 200);
    assert.equal((await as('doctor').patch(`/api/appointments/${id}/status`, { status: 'completed' })).status, 200);

    // consultation fee landed on an invoice
    const inv = await as('accountant').get(`/api/billing/invoices?patient=${patient._id}`);
    assert.equal(inv.body.data.total, 1);
    assert.equal(inv.body.data.items[0].total, 500);
    assert.equal(inv.body.data.items[0].items[0].category, 'consultation');
  });

  test('cancelling frees the slot for re-booking', async () => {
    const patient = await createPatient();
    const doctorId = String(staff.doctor.user._id);
    const date = futureDate(3);
    const slots = (await as('receptionist').get(`/api/appointments/slots?doctor=${doctorId}&date=${date}`)).body.data.slots;
    const b = await as('receptionist').post('/api/appointments', { patient: String(patient._id), doctor: doctorId, start: slots[1].start });
    assert.equal(b.status, 201);
    assert.equal((await as('receptionist').patch(`/api/appointments/${b.body.data._id}/status`, { status: 'cancelled', cancelReason: 'Patient request' })).status, 200);
    const other = await createPatient();
    const rebook = await as('receptionist').post('/api/appointments', { patient: String(other._id), doctor: doctorId, start: slots[1].start });
    assert.equal(rebook.status, 201);
  });

  test('past appointments are rejected', async () => {
    const patient = await createPatient();
    const res = await as('receptionist').post('/api/appointments', { patient: String(patient._id), doctor: String(staff.doctor.user._id), start: new Date(Date.now() - 86400000).toISOString() });
    assert.equal(res.status, 400);
  });
});

describe('patient portal scoping', () => {
  test('patient sees only own data and cannot access staff modules', async () => {
    const mine = await createPatient();
    const other = await createPatient();
    const portal = await createPatientUser(mine);
    const doctorId = String(staff.doctor.user._id);
    const slots = (await as('receptionist').get(`/api/appointments/slots?doctor=${doctorId}&date=${futureDate(4)}`)).body.data.slots;

    // books for self even if they try to pass someone else's id
    const booked = await api(portal.token).post('/api/appointments', { patient: String(other._id), doctor: doctorId, start: slots[2].start });
    assert.equal(booked.status, 201);
    assert.equal(String(booked.body.data.patient), String(mine._id));

    const list = await api(portal.token).get('/api/appointments');
    assert.equal(list.body.data.total, 1);

    assert.equal((await api(portal.token).get('/api/patients')).status, 403);
    assert.equal((await api(portal.token).get('/api/pharmacy/medicines')).status, 403);
    assert.equal((await api(portal.token).get('/api/users')).status, 403);

    const dash = await api(portal.token).get('/api/dashboard');
    assert.equal(dash.body.data.portal, true);
  });
});

describe('prescriptions & pharmacy', () => {
  test('allergy alert blocks unless overridden; dispense uses FEFO, deducts stock and bills', async () => {
    const patient = await createPatient({ allergies: ['penicillin'] });
    const soon = new Date(Date.now() + 60 * 86400000);
    const later = new Date(Date.now() + 400 * 86400000);
    const amox = await createMedicine({ code: 'AMX1', name: 'Amoxicillin 500', genericName: 'Amoxicillin', classes: ['Penicillin'], unitPrice: 12, batches: [{ batchNumber: 'B-LATE', expiryDate: later, quantity: 50 }, { batchNumber: 'B-SOON', expiryDate: soon, quantity: 10 }] });
    const para = await createMedicine({ code: 'PCM1', name: 'Paracetamol 500', genericName: 'Paracetamol', unitPrice: 2, batches: [{ batchNumber: 'P1', expiryDate: later, quantity: 100 }] });

    const rxBody = (meds, extra = {}) => ({ patient: String(patient._id), items: meds.map((m) => ({ medicine: String(m._id), dosage: '1 tab', frequency: 'BD', durationDays: 5, quantity: 15 })), ...extra });

    const blocked = await as('doctor').post('/api/clinical/prescriptions', rxBody([amox]));
    assert.equal(blocked.status, 409);
    assert.match(blocked.body.message, /Allergy/);

    const ok = await as('doctor').post('/api/clinical/prescriptions', rxBody([amox, para], { allergyOverride: true }));
    assert.equal(ok.status, 201);
    assert.equal(ok.body.data.allergyOverride, true);

    // role gate
    assert.equal((await as('nurse').post(`/api/clinical/prescriptions/${ok.body.data._id}/dispense`, {})).status, 403);

    const disp = await as('pharmacist').post(`/api/clinical/prescriptions/${ok.body.data._id}/dispense`, {});
    assert.equal(disp.status, 200);

    // 15 × amoxicillin: all 10 from the earliest-expiring batch, 5 from the later one
    const meds = await as('pharmacist').get('/api/pharmacy/medicines?q=amox');
    const batches = meds.body.data.items[0].batches;
    assert.equal(batches.find((b) => b.batchNumber === 'B-SOON').quantity, 0);
    assert.equal(batches.find((b) => b.batchNumber === 'B-LATE').quantity, 45);

    // cannot dispense twice
    assert.equal((await as('pharmacist').post(`/api/clinical/prescriptions/${ok.body.data._id}/dispense`, {})).status, 409);

    // billed: 15×12 + 15×2 = 210
    const inv = await as('accountant').get(`/api/billing/invoices?patient=${patient._id}`);
    assert.equal(inv.body.data.items[0].total, 210);
  });

  test('insufficient or expired stock fails atomically and leaves the prescription pending', async () => {
    const patient = await createPatient();
    const later = new Date(Date.now() + 400 * 86400000);
    const expired = new Date(Date.now() - 86400000);
    const a = await createMedicine({ code: 'OK1', name: 'Medicine Plenty', unitPrice: 5, batches: [{ batchNumber: 'X', expiryDate: later, quantity: 100 }] });
    const b = await createMedicine({ code: 'EXP1', name: 'Medicine Expired', unitPrice: 5, batches: [{ batchNumber: 'Y', expiryDate: expired, quantity: 100 }] });

    const rx = await as('doctor').post('/api/clinical/prescriptions', {
      patient: String(patient._id),
      items: [a, b].map((m) => ({ medicine: String(m._id), dosage: '1', frequency: 'OD', durationDays: 3, quantity: 10 })),
    });
    assert.equal(rx.status, 201);

    const res = await as('pharmacist').post(`/api/clinical/prescriptions/${rx.body.data._id}/dispense`, {});
    assert.equal(res.status, 409);
    assert.match(res.body.message, /Insufficient stock/);

    const check = await as('pharmacist').get(`/api/clinical/prescriptions/${rx.body.data._id}`);
    assert.equal(check.body.data.status, 'pending');
    const meds = await as('pharmacist').get('/api/pharmacy/medicines?q=plenty');
    assert.equal(meds.body.data.items[0].batches[0].quantity, 100); // rolled back
  });

  test('stock receipt validates expiry and merges existing batches', async () => {
    const m = await createMedicine({ code: 'STK1', name: 'Stock Test', unitPrice: 1 });
    const future = new Date(Date.now() + 200 * 86400000).toISOString();
    assert.equal((await as('pharmacist').post(`/api/pharmacy/medicines/${m._id}/stock`, { batchNumber: 'N1', expiryDate: new Date(Date.now() - 1000).toISOString(), quantity: 5 })).status, 400);
    assert.equal((await as('pharmacist').post(`/api/pharmacy/medicines/${m._id}/stock`, { batchNumber: 'N1', expiryDate: future, quantity: 5 })).status, 201);
    const again = await as('pharmacist').post(`/api/pharmacy/medicines/${m._id}/stock`, { batchNumber: 'N1', expiryDate: future, quantity: 7 });
    assert.equal(again.body.data.batches.length, 1);
    assert.equal(again.body.data.batches[0].quantity, 12);
  });
});

describe('laboratory', () => {
  test('order → collect → results with flags → completion bills the patient', async () => {
    const patient = await createPatient();
    const hb = (await as('admin').post('/api/lab/tests', { code: 'HB', name: 'Haemoglobin', unit: 'g/dL', refMin: 12, refMax: 16, price: 150 })).body.data;
    const note = (await as('admin').post('/api/lab/tests', { code: 'UCS', name: 'Urine culture', refText: 'No growth', price: 300 })).body.data;

    const order = await as('doctor').post('/api/lab/orders', { patient: String(patient._id), tests: [hb._id, note._id], priority: 'urgent' });
    assert.equal(order.status, 201);
    const id = order.body.data._id;

    // cannot enter results before sample is collected
    assert.equal((await as('lab_technician').put(`/api/lab/orders/${id}/results`, { results: [{ test: hb._id, result: '10' }] })).status, 409);

    assert.equal((await as('nurse').post(`/api/lab/orders/${id}/collect`, {})).status, 200);
    assert.equal((await as('nurse').post(`/api/lab/orders/${id}/collect`, {})).status, 409);

    const partial = await as('lab_technician').put(`/api/lab/orders/${id}/results`, { results: [{ test: hb._id, result: '10.2' }] });
    assert.equal(partial.body.data.status, 'sample_collected');
    assert.equal(partial.body.data.tests.find((t) => t.code === 'HB').flag, 'low');

    const done = await as('lab_technician').put(`/api/lab/orders/${id}/results`, { results: [{ test: note._id, result: 'No growth' }, { test: hb._id, result: '17' }] });
    assert.equal(done.body.data.status, 'completed');
    assert.equal(done.body.data.tests.find((t) => t.code === 'HB').flag, 'high');

    const inv = await as('accountant').get(`/api/billing/invoices?patient=${patient._id}`);
    assert.equal(inv.body.data.items[0].total, 450);
  });
});

describe('wards & admissions', () => {
  test('concurrent admits to one bed: exactly one wins; transfer + discharge bills bed days', async () => {
    const ward = (await as('admin').post('/api/wards', { name: 'Ward A', type: 'general', floor: 1 })).body.data;
    const bed1 = (await as('admin').post(`/api/wards/${ward._id}/beds`, { number: '101', dailyRate: 1000 })).body.data;
    const bed2 = (await as('admin').post(`/api/wards/${ward._id}/beds`, { number: '102', dailyRate: 2000 })).body.data;

    const p1 = await createPatient();
    const p2 = await createPatient();
    const doctorId = String(staff.doctor.user._id);

    const [r1, r2] = await parallel([
      () => as('nurse').post('/api/wards/admissions', { patient: String(p1._id), doctor: doctorId, bed: bed1._id, reason: 'Pneumonia' }),
      () => as('nurse').post('/api/wards/admissions', { patient: String(p2._id), doctor: doctorId, bed: bed1._id, reason: 'Fracture' }),
    ]);
    assert.deepEqual([r1.status, r2.status].sort(), [201, 409]);

    const winner = r1.status === 201 ? r1 : r2;
    const winnerPatient = r1.status === 201 ? p1 : p2;
    const admId = winner.body.data._id;

    // same patient cannot be admitted twice
    assert.equal((await as('nurse').post('/api/wards/admissions', { patient: String(winnerPatient._id), doctor: doctorId, bed: bed2._id, reason: 'x again' })).status, 409);

    assert.equal((await as('nurse').post(`/api/wards/admissions/${admId}/transfer`, { bed: bed2._id })).status, 200);
    const wards = (await as('nurse').get('/api/wards')).body.data;
    const a = wards.find((w) => w.name === 'Ward A');
    assert.equal(a.beds.find((b) => b.number === '101').status, 'available');
    assert.equal(a.beds.find((b) => b.number === '102').status, 'occupied');

    // nurses cannot discharge, doctors can
    assert.equal((await as('nurse').post(`/api/wards/admissions/${admId}/discharge`, { dischargeSummary: 'Recovered' })).status, 403);
    const out = await as('doctor').post(`/api/wards/admissions/${admId}/discharge`, { dischargeSummary: 'Recovered well, follow up in 1 week' });
    assert.equal(out.status, 200);

    // two segments, each min 1 day: 1×1000 + 1×2000
    const inv = await as('accountant').get(`/api/billing/invoices?patient=${winnerPatient._id}`);
    assert.equal(inv.body.data.items[0].total, 3000);
    assert.equal((await as('nurse').post(`/api/wards/admissions/${admId}/discharge`, { dischargeSummary: 'again' })).status, 403);
    assert.equal((await as('doctor').post(`/api/wards/admissions/${admId}/discharge`, { dischargeSummary: 'again' })).status, 409);
  });
});

describe('billing', () => {
  test('payments, overpayment guard, status transitions, discount rules and void rules', async () => {
    const patient = await createPatient();
    const created = await as('receptionist').post('/api/billing/invoices', { patient: String(patient._id), taxPercent: 10, items: [{ description: 'Dressing', category: 'procedure', quantity: 2, unitPrice: 250 }] });
    assert.equal(created.status, 201);
    const inv = created.body.data;
    assert.equal(inv.subtotal, 500);
    assert.equal(inv.taxAmount, 50);
    assert.equal(inv.total, 550);
    assert.equal(inv.status, 'unpaid');

    // overpayment and missing reference rejected
    assert.equal((await as('receptionist').post(`/api/billing/invoices/${inv._id}/payments`, { amount: 600, method: 'cash' })).status, 400);
    assert.equal((await as('receptionist').post(`/api/billing/invoices/${inv._id}/payments`, { amount: 100, method: 'card' })).status, 400);

    const part = await as('receptionist').post(`/api/billing/invoices/${inv._id}/payments`, { amount: 200, method: 'cash' });
    assert.equal(part.body.data.status, 'partial');
    assert.equal(part.body.data.balance, 350);

    // receptionist cannot give a >20% discount; accountant can
    assert.equal((await as('receptionist').patch(`/api/billing/invoices/${inv._id}/adjustments`, { discount: 400 })).status, 403);
    const disc = await as('accountant').patch(`/api/billing/invoices/${inv._id}/adjustments`, { discount: 50 });
    assert.equal(disc.status, 200);
    assert.equal(disc.body.data.total, 495); // (500-50)*1.1

    // invoices with payments cannot be voided
    assert.equal((await as('accountant').post(`/api/billing/invoices/${inv._id}/void`, { reason: 'mistake' })).status, 409);

    const full = await as('accountant').post(`/api/billing/invoices/${inv._id}/payments`, { amount: 295, method: 'upi', reference: 'UPI123' });
    assert.equal(full.body.data.status, 'paid');
    assert.equal(full.body.data.balance, 0);
    assert.equal((await as('accountant').post(`/api/billing/invoices/${inv._id}/payments`, { amount: 1, method: 'cash' })).status, 409);

    // void flow on a fresh invoice
    const fresh = (await as('accountant').post('/api/billing/invoices', { patient: String(patient._id), items: [{ description: 'Oops', quantity: 1, unitPrice: 10 }] })).body.data;
    assert.equal((await as('receptionist').post(`/api/billing/invoices/${fresh._id}/void`, { reason: 'duplicate' })).status, 403);
    assert.equal((await as('accountant').post(`/api/billing/invoices/${fresh._id}/void`, { reason: 'duplicate' })).status, 200);
  });

  test('concurrent payments cannot overpay an invoice', async () => {
    const patient = await createPatient();
    const inv = (await as('accountant').post('/api/billing/invoices', { patient: String(patient._id), items: [{ description: 'Procedure', quantity: 1, unitPrice: 100 }] })).body.data;
    const results = await parallel([1, 2, 3].map(() => () => as('accountant').post(`/api/billing/invoices/${inv._id}/payments`, { amount: 100, method: 'cash' })));
    assert.equal(results.filter((r) => r.status === 201).length, 1);
    const final = (await as('accountant').get(`/api/billing/invoices/${inv._id}`)).body.data;
    assert.equal(final.paid, 100);
  });
});

describe('dashboard & audit', () => {
  test('dashboard returns role-appropriate widgets', async () => {
    const admin = (await as('admin').get('/api/dashboard')).body.data;
    assert.ok('revenueSeries' in admin && 'beds' in admin && 'lowStock' in admin);
    assert.equal(admin.revenueSeries.length, 30);
    const pharm = (await as('pharmacist').get('/api/dashboard')).body.data;
    assert.ok('pendingPrescriptions' in pharm);
    assert.ok(!('revenueSeries' in pharm));
  });

  test('mutating requests are written to the audit log without request bodies', async () => {
    await new Promise((r) => setTimeout(r, 300)); // audit writes happen after response finishes
    const logs = (await as('admin').get('/api/audit?limit=100')).body.data;
    assert.ok(logs.total > 5);
    const entry = logs.items.find((l) => l.path === '/api/patients' && l.method === 'POST');
    assert.ok(entry);
    assert.equal(entry.method, 'POST');
    assert.equal(entry.body, undefined);
    assert.ok(logs.items.some((l) => l.path === 'LOGIN'));
  });
});
