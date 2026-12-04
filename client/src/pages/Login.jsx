import { useState } from 'react';
import { Activity, Lock, Mail } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { errorMessage } from '../lib/api';
import { Button } from '../components/ui';

const DEMO = [
  ['Admin', 'admin@medicore.local'],
  ['Doctor', 'doctor@medicore.local'],
  ['Nurse', 'nurse@medicore.local'],
  ['Reception', 'reception@medicore.local'],
  ['Pharmacist', 'pharmacist@medicore.local'],
  ['Lab', 'lab@medicore.local'],
  ['Accounts', 'accounts@medicore.local'],
  ['Patient', 'patient@medicore.local'],
];

export default function Login() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(email.trim(), password);
    } catch (err) {
      setError(errorMessage(err, 'Unable to sign in'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-ink-900 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-brand-600/30 blur-3xl" />
        <div className="absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-brand-400/20 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-500"><Activity className="h-6 w-6" /></div>
          <span className="text-xl font-extrabold tracking-tight">MediCore HMS</span>
        </div>
        <div className="relative max-w-md">
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight">One system for every ward, desk and bedside.</h1>
          <p className="mt-4 text-ink-300">Registration, scheduling, clinical records, pharmacy, laboratory, inpatient care and billing — connected, role-aware and audited.</p>
        </div>
        <p className="relative text-xs text-ink-400">Access is monitored. All actions are recorded in the audit trail.</p>
      </div>

      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <h2 className="text-2xl font-extrabold tracking-tight">Sign in</h2>
          <p className="mt-1 text-sm text-ink-500">Use your hospital account to continue.</p>
          <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
            <label className="block">
              <span className="label">Email</span>
              <div className="relative"><Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-400" />
                <input className="input pl-9" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus /></div>
            </label>
            <label className="block">
              <span className="label">Password</span>
              <div className="relative"><Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-400" />
                <input className="input pl-9" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
            </label>
            {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
            <Button type="submit" loading={busy} className="w-full" disabled={!email || !password}>Sign in</Button>
          </form>

          <div className="mt-8 rounded-xl border border-dashed border-ink-200 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">Demo accounts <span className="font-normal normal-case">(after running the seed script)</span></p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {DEMO.map(([label, mail]) => (
                <button key={mail} type="button" onClick={() => { setEmail(mail); setPassword('Medicore@123'); }} className="rounded-full bg-ink-100 px-2.5 py-1 text-xs font-medium text-ink-700 hover:bg-brand-100 hover:text-brand-800">{label}</button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
