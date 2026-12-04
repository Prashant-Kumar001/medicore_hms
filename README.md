# MediCore HMS

A role-based Hospital Management System on the MERN stack (MongoDB · Express · React · Node).
Registration, scheduling, clinical records, e-prescribing, pharmacy stock, laboratory, inpatient wards and billing are connected: finishing a consultation, dispensing a prescription, completing a lab order or discharging a patient posts charges to the patient's invoice automatically.

## Quick start

**Local development** (needs Node 18+ and a MongoDB on `localhost:27017`)

```bash
cd server && cp .env.example .env && npm install
npm run seed            # demo users + formulary, lab catalogue, wards (add -- --reset to wipe first)
npm run dev             # API on :5000

cd ../client && npm install && npm run dev    # UI on :5173 (proxies /api to :5000)
```

**Docker**

```bash
cp .env.example .env     # set JWT_ACCESS_SECRET / JWT_REFRESH_SECRET (see file for generator command)
docker compose up --build        # UI on http://localhost:8080
# demo data (optional): set ALLOW_PROD_SEED=true in .env, then
docker compose exec api node src/seed/seed.js
```

Demo logins (after seeding), password `Medicore@123`: `admin@`, `doctor@`, `nurse@`, `reception@`, `pharmacist@`, `lab@`, `accounts@`, `patient@` + `medicore.local`.
**Change or delete these accounts before any real use.**

## Deploy: Render (API) + Vercel (UI) + MongoDB Atlas (database)

Files involved: `render.yaml` (repo root), `client/vercel.json`, and `server/src/seed/create-admin.js`.

1. **Push to GitHub.** Both platforms deploy from a Git repo. The repo root must contain `server/`, `client/` and `render.yaml`.
2. **Database (MongoDB Atlas, free M0).** Create a cluster and a database user. Under *Network Access* allow `0.0.0.0/0` (Render's free tier has no fixed IP). Copy the `mongodb+srv://…` connection string and add the database name, e.g. `…mongodb.net/medicore_hms?retryWrites=true&w=majority`.
3. **API on Render.** *New → Blueprint* → pick the repo; Render reads `render.yaml`. Enter `MONGO_URI` (step 2) and leave `CLIENT_ORIGIN` as a placeholder for now. Deploy, then note the URL (e.g. `https://medicore-api.onrender.com`) and check `/api/health` returns `{"status":"ok","db":"connected"}`.
4. **UI on Vercel.** Edit `client/vercel.json` and replace `YOUR-RENDER-SERVICE.onrender.com` with your Render host. *Add New Project* → import the repo → set **Root Directory = `client`** → Deploy.
5. **Link them.** In Render set `CLIENT_ORIGIN` to your Vercel URL (no trailing slash) and redeploy.
6. **First admin** (run on your own computer, once):
   ```bash
   cd server && npm install
   MONGO_URI='<atlas string>' ADMIN_EMAIL='you@hospital.org' ADMIN_PASSWORD='<strong password>' npm run create-admin
   ```
   Sign in, then add staff under *Staff & Access*. Do **not** run `npm run seed` against a public deployment: it creates demo accounts with a published password.

Why the Vercel rewrite: the browser only ever talks to the Vercel domain, which forwards `/api/*` to Render, so the httpOnly refresh cookie stays first-party and works in browsers that block third-party cookies.

Notes: the free Render instance sleeps when idle, so the first request after a pause can take up to a minute (the UI waits up to 65 s). `TRUST_PROXY=2` tells the API there are two proxies in front (Vercel and Render); if per-user login rate-limiting looks shared across users, adjust that number.

## Tests

```bash
cd server && npm test     # 27 integration tests (auth, RBAC, every workflow, concurrency)
```
Uses `mongodb-memory-server` by default. Set `TEST_MONGO_URI` to run against an existing server.

## Modules and who can use them

| Module | Admin | Doctor | Nurse | Reception | Pharmacist | Lab | Accounts | Patient |
|---|---|---|---|---|---|---|---|---|
| Patients (register/edit) | ✔ | edit | edit | ✔ | view | view | view | – |
| Appointments | ✔ | own, start/complete | view | book/check-in/cancel | – | – | – | own: book/cancel |
| Clinical notes & prescribing | ✔ | ✔ | notes (no diagnosis/plan) | – | – | – | – | – |
| Pharmacy stock & dispensing | ✔ | read | read | – | ✔ | – | – | – |
| Laboratory | ✔ | order | collect | – | – | results | – | own reports |
| Wards, beds, admissions | ✔ | admit/discharge | admit/transfer | admit/transfer | – | – | – | – |
| Billing | ✔ | – | – | create/pay | – | – | ✔ incl. void, reports | own invoices |
| Users, audit log | ✔ | – | – | – | – | – | – | – |

The full matrix lives in `server/src/config/permissions.js` and is the single source of truth for both API enforcement and UI visibility.

## Business rules worth knowing

- **Scheduling:** slots generated from each doctor's schedule; double-booking blocked by overlap check *and* a unique slot key; cancelling releases the slot; status flow is enforced (`scheduled → checked_in → in_progress → completed`).
- **Prescribing safety:** allergies are matched against medicine name, generic name, category and **drug-class tags** (`classes`, e.g. `penicillin`). Tag medicines when adding them to the formulary; otherwise only name matches fire. A doctor must explicitly override an alert, and the override is recorded.
- **Dispensing:** first-expiry-first-out across non-expired batches, all-or-nothing; the prescription is claimed atomically so it cannot be dispensed twice.
- **Billing:** one open invoice per patient collects charges; payments cannot exceed the balance; discounts over 20% need accountant/admin; invoices with payments cannot be voided; money is rounded to 2 dp.
- **Wards:** bed claimed atomically, one active admission per patient, transfers bill each bed at its own rate, minimum one day per segment.

## Security

JWT access tokens (15 min, memory only in the browser) + rotating httpOnly refresh cookie with reuse detection · bcrypt (cost 12) · account lockout after 5 failures · password-change revokes all sessions · helmet, CORS allow-list, rate limits, request-size cap · NoSQL-operator stripping + zod validation on every input · patient-portal users hard-scoped to their own record · mutating requests audit-logged (no bodies) · production refuses to boot with default JWT secrets.

## Known limitations (read before production use)

- **Not a certified clinical system.** No HIPAA/GDPR/ABDM compliance work, no MFA, no email/SMS password reset, no encryption of PHI at rest beyond what your database provides.
- **No multi-document transactions** (works on standalone MongoDB). Cross-collection workflows (e.g. dispense → deduct stock → bill) use optimistic locking with compensating rollback; a crash mid-way could leave partial state. Run a replica set and move these into transactions for stronger guarantees.
- Allergy checking is only as good as the allergy text and class tags that are entered; it does not replace a drug-interaction database.
- No payment-gateway, insurance claim, PACS/imaging, or HL7/FHIR integration. Payments are recorded, not processed.
- Hospital timezone is a single fixed offset (`HOSPITAL_TZ_OFFSET_MINUTES`, default IST); it does not follow daylight-saving rules.
