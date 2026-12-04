/* Demo data for local development.  Usage: npm run seed   (add --reset to wipe first) */
import { connectDB, disconnectDB } from "../config/db.js";
import { env } from "../config/env.js";
import { User } from "../models/User.js";
import { Patient } from "../models/Patient.js";
import { Medicine } from "../models/Pharmacy.js";
import { LabTest } from "../models/Lab.js";
import { Ward, Bed } from "../models/Ward.js";
import { Counter, nextNumber } from "../models/Counter.js";
import { Appointment } from "../models/Appointment.js";
import mongoose from "mongoose";

if (env.isProd && process.env.ALLOW_PROD_SEED !== "true") {
  console.error(
    "Refusing to seed in production (set ALLOW_PROD_SEED=true to override).",
  );
  process.exit(1);
}

const reset = process.argv.includes("--reset");
const years = (n) => new Date(Date.now() - n * 365.25 * 86400000);
const days = (n) => new Date(Date.now() + n * 86400000);

async function upsertUser(data) {
  let user = await User.findOne({ email: data.email });
  if (user) return user;
  const { password = env.seedPassword, ...rest } = data;
  user = new User(rest);
  await user.setPassword(password);
  return user.save();
}

async function main() {
  await connectDB();
  if (reset) {
    await Promise.all(
      Object.values(mongoose.models).map((m) => m.deleteMany({})),
    );
    console.log("Existing data wiped.");
  }

  const weekdays = {
    days: [1, 2, 3, 4, 5],
    start: "09:00",
    end: "17:00",
    slotMinutes: 20,
  };
  const staff = [
    { name: "System Admin", email: "admin@medicore.local", role: "admin" },
    {
      name: "Dr. Anita Sharma",
      email: "doctor@medicore.local",
      role: "doctor",
      specialization: "General Medicine",
      department: "OPD",
      consultationFee: 600,
      schedule: weekdays,
    },
    {
      name: "Dr. Rahul Mehta",
      email: "doctor2@medicore.local",
      role: "doctor",
      specialization: "Cardiology",
      department: "Cardiology",
      consultationFee: 1000,
      schedule: {
        days: [1, 3, 5],
        start: "10:00",
        end: "16:00",
        slotMinutes: 30,
      },
    },
    {
      name: "Dr. Priya Nair",
      email: "doctor3@medicore.local",
      role: "doctor",
      specialization: "Pediatrics",
      department: "Pediatrics",
      consultationFee: 700,
      schedule: {
        days: [1, 2, 3, 4, 5, 6],
        start: "09:00",
        end: "14:00",
        slotMinutes: 15,
      },
    },
    {
      name: "Nurse Kavita Rao",
      email: "nurse@medicore.local",
      role: "nurse",
      department: "Ward",
    },
    {
      name: "Reena Singh",
      email: "reception@medicore.local",
      role: "receptionist",
      department: "Front Desk",
    },
    {
      name: "Vikram Joshi",
      email: "pharmacist@medicore.local",
      role: "pharmacist",
      department: "Pharmacy",
    },
    {
      name: "Sunita Patel",
      email: "lab@medicore.local",
      role: "lab_technician",
      department: "Laboratory",
    },
    {
      name: "Arun Gupta",
      email: "accounts@medicore.local",
      role: "accountant",
      department: "Finance",
    },
  ];
  for (const s of staff) await upsertUser(s);

  // Patients
  const patientData = [
    {
      firstName: "Rohit",
      lastName: "Verma",
      dob: years(34),
      gender: "male",
      phone: "+919876500001",
      bloodGroup: "B+",
      allergies: ["Penicillin"],
      chronicConditions: ["Hypertension"],
    },
    {
      firstName: "Meera",
      lastName: "Iyer",
      dob: years(28),
      gender: "female",
      phone: "+919876500002",
      bloodGroup: "O+",
      allergies: [],
      chronicConditions: [],
    },
    {
      firstName: "Suresh",
      lastName: "Yadav",
      dob: years(61),
      gender: "male",
      phone: "+919876500003",
      bloodGroup: "A+",
      allergies: ["Sulfa"],
      chronicConditions: ["Type 2 Diabetes"],
    },
    {
      firstName: "Fatima",
      lastName: "Khan",
      dob: years(9),
      gender: "female",
      phone: "+919876500004",
      bloodGroup: "AB+",
      allergies: [],
      chronicConditions: ["Asthma"],
    },
    {
      firstName: "Anil",
      lastName: "Kapoor",
      dob: years(47),
      gender: "male",
      phone: "+919876500005",
      bloodGroup: "O-",
      allergies: [],
      chronicConditions: [],
    },
  ];
  const patients = [];
  for (const p of patientData) {
    let doc = await Patient.findOne({ phone: p.phone });
    if (!doc)
      doc = await Patient.create({ ...p, mrn: await nextNumber("mrn", "MRN") });
    patients.push(doc);
  }
  await upsertUser({
    name: "Rohit Verma",
    email: "patient@medicore.local",
    role: "patient",
    patient: patients[0]._id,
  });

  // Formulary
  const medicines = [
    [
      "PCM500",
      "Paracetamol 500mg",
      "Paracetamol",
      "Analgesic",
      "tablet",
      2.5,
      100,
    ],
    [
      "AMX500",
      "Amoxicillin 500mg",
      "Amoxicillin",
      "Antibiotic",
      "capsule",
      12,
      60,
      ["penicillin", "beta-lactam"],
    ],
    [
      "AZI500",
      "Azithromycin 500mg",
      "Azithromycin",
      "Antibiotic",
      "tablet",
      35,
      40,
    ],
    ["MET500", "Metformin 500mg", "Metformin", "Antidiabetic", "tablet", 3, 80],
    [
      "AML5",
      "Amlodipine 5mg",
      "Amlodipine",
      "Antihypertensive",
      "tablet",
      4,
      60,
    ],
    [
      "SAL100",
      "Salbutamol Inhaler",
      "Salbutamol",
      "Bronchodilator",
      "inhaler",
      140,
      10,
    ],
    [
      "ORS",
      "ORS Sachet",
      "Oral rehydration salts",
      "Electrolyte",
      "other",
      18,
      50,
    ],
    ["PAN40", "Pantoprazole 40mg", "Pantoprazole", "Antacid", "tablet", 8, 60],
  ];
  for (const [
    code,
    name,
    genericName,
    category,
    form,
    unitPrice,
    reorderLevel,
    classes = [],
  ] of medicines) {
    if (await Medicine.exists({ code })) continue;
    await Medicine.create({
      code,
      name,
      genericName,
      category,
      classes,
      form,
      unitPrice,
      reorderLevel,
      batches: [
        {
          batchNumber: `${code}-A`,
          expiryDate: days(120),
          quantity: Math.round(reorderLevel * 3),
        },
        {
          batchNumber: `${code}-B`,
          expiryDate: days(540),
          quantity: Math.round(reorderLevel * 5),
        },
      ],
    });
  }
  // One deliberately low item to demo alerts
  await Medicine.updateOne(
    { code: "SAL100" },
    { $set: { "batches.0.quantity": 3, "batches.1.quantity": 2 } },
  );

  // Lab catalogue
  const tests = [
    [
      "CBC-HB",
      "Haemoglobin",
      "Haematology",
      "Blood",
      "g/dL",
      12,
      17,
      undefined,
      150,
    ],
    [
      "CBC-WBC",
      "WBC Count",
      "Haematology",
      "Blood",
      "x10³/µL",
      4,
      11,
      undefined,
      180,
    ],
    [
      "GLU-F",
      "Fasting Blood Glucose",
      "Biochemistry",
      "Blood",
      "mg/dL",
      70,
      100,
      undefined,
      120,
    ],
    ["HBA1C", "HbA1c", "Biochemistry", "Blood", "%", 4, 5.6, undefined, 450],
    [
      "CHOL",
      "Total Cholesterol",
      "Biochemistry",
      "Blood",
      "mg/dL",
      0,
      200,
      undefined,
      300,
    ],
    [
      "CRT",
      "Serum Creatinine",
      "Biochemistry",
      "Blood",
      "mg/dL",
      0.6,
      1.3,
      undefined,
      220,
    ],
    [
      "URC",
      "Urine Culture",
      "Microbiology",
      "Urine",
      undefined,
      undefined,
      undefined,
      "No growth",
      500,
    ],
  ];
  for (const [
    code,
    name,
    category,
    sampleType,
    unit,
    refMin,
    refMax,
    refText,
    price,
  ] of tests) {
    if (await LabTest.exists({ code })) continue;
    await LabTest.create({
      code,
      name,
      category,
      sampleType,
      unit,
      refMin,
      refMax,
      refText,
      price,
    });
  }

  // Wards & beds
  const wards = [
    { name: "General Ward A", type: "general", floor: 1, beds: 8, rate: 1200 },
    { name: "Private Rooms", type: "private", floor: 2, beds: 5, rate: 3500 },
    { name: "ICU", type: "icu", floor: 3, beds: 4, rate: 9000 },
  ];
  for (const w of wards) {
    let ward = await Ward.findOne({ name: w.name });
    if (!ward) {
      ward = await Ward.create({ name: w.name, type: w.type, floor: w.floor });
      for (let i = 1; i <= w.beds; i++)
        await Bed.create({
          ward: ward._id,
          number: `${w.type[0].toUpperCase()}${String(i).padStart(2, "0")}`,
          dailyRate: w.rate,
        });
    }
  }

  // A couple of upcoming appointments for the demo doctor
  const doctor = await User.findOne({ email: "doctor@medicore.local" });
  if (!(await Appointment.exists({ doctor: doctor._id }))) {
    const base = new Date();
    base.setUTCDate(base.getUTCDate() + 1);
    for (let i = 0; i < 3; i++) {
      // 20-min slots from 09:00 local; snap to the doctor's grid in UTC
      const start = new Date(
        Date.UTC(
          base.getUTCFullYear(),
          base.getUTCMonth(),
          base.getUTCDate(),
          9,
          0,
        ) -
          env.tzOffsetMinutes * 60000 +
          i * 20 * 60000,
      );
      const dow = new Date(
        start.getTime() + env.tzOffsetMinutes * 60000,
      ).getUTCDay();
      if (!weekdays.days.includes(dow)) break;
      await Appointment.create({
        number: await nextNumber("appointment", "APT"),
        patient: patients[i]._id,
        doctor: doctor._id,
        start,
        end: new Date(start.getTime() + 20 * 60000),
        reason: ["Fever and cough", "Routine check-up", "Blood sugar review"][
          i
        ],
        slotKey: `${doctor._id}_${start.getTime()}`,
      });
    }
  }

  console.log(
    "\nSeed complete. Demo logins (password for all: %s)",
    env.seedPassword,
  );
  for (const s of [
    ...staff,
    { email: "patient@medicore.local", role: "patient" },
  ])
    console.log(`  ${s.role.padEnd(15)} ${s.email}`);
  await disconnectDB();
}

main().catch(async (e) => {
  console.error(e);
  await disconnectDB().catch(() => {});
  process.exit(1);
});
