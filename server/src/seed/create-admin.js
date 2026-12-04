/* Create the first administrator on a fresh/production database (no demo data).
 *   ADMIN_EMAIL=you@hospital.org ADMIN_PASSWORD='Str0ngPassw0rd' MONGO_URI='mongodb+srv://…' npm run create-admin
 * Safe to re-run: refuses if the email already exists.
 */
import { connectDB, disconnectDB } from "../config/db.js";
import { User } from "../models/User.js";
import { passwordSchema } from "../routes/auth.js";

const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD || "";
const name = process.env.ADMIN_NAME || "Administrator";

async function main() {


  if (!/^\S+@\S+\.\S+$/.test(email))
    throw new Error("Set ADMIN_EMAIL to a valid email address");
  const check = passwordSchema.safeParse(password);
  if (!check.success)
    throw new Error(
      `ADMIN_PASSWORD rejected: ${check.error.issues[0].message}`,
    );

  await connectDB();
  if (await User.exists({ email }))
    throw new Error(`A user with ${email} already exists`);
  const user = new User({ name, email, role: "admin" });
  await user.setPassword(password);
  await user.save();
  console.log(`Admin created: ${email}`);
}

main()
  .then(() => disconnectDB())
  .catch(async (e) => {
    console.error(e.message);
    await disconnectDB().catch(() => {});
    process.exit(1);
  });
