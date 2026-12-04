import { useState } from 'react';
import { KeyRound, Plus, Search, UserCheck, UserX } from 'lucide-react';
import api from '../lib/api';
import { useAuth } from '../lib/auth';
import { fmtDateTime, title } from '../lib/format';
import { Badge, Button, Card, ErrorBox, Input, Modal, PageHeader, PageLoader, Pagination, Select, Table, act, useDebounce, useFetch } from '../components/ui';
import { PatientPicker } from '../components/pickers';

const ROLES = ['admin', 'doctor', 'nurse', 'receptionist', 'pharmacist', 'lab_technician', 'accountant', 'patient'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const PW_HINT = 'Min 8 chars with upper, lower and a digit';

function UserModal({ open, onClose, onDone, user }) {
  const editing = Boolean(user);
  const blank = { name: '', email: '', password: '', role: 'nurse', phone: '', department: '', specialization: '', consultationFee: '', days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00', slotMinutes: 20 };
  const [f, setF] = useState(() => (user ? { ...blank, ...user, password: '', consultationFee: user.consultationFee ?? '', days: user.schedule?.days || blank.days, start: user.schedule?.start || '09:00', end: user.schedule?.end || '17:00', slotMinutes: user.schedule?.slotMinutes || 20 } : blank));
  const [linked, setLinked] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  const doctor = f.role === 'doctor';

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const body = { name: f.name, role: f.role };
    ['phone', 'department', 'specialization'].forEach((k) => f[k] && (body[k] = f[k]));
    if (doctor) {
      if (f.consultationFee !== '') body.consultationFee = Number(f.consultationFee);
      body.schedule = { days: f.days, start: f.start, end: f.end, slotMinutes: Number(f.slotMinutes) };
    }
    if (f.role === 'patient' && linked) body.patient = linked._id;
    const res = editing
      ? await act(() => api.patch(`/users/${user._id}`, body), 'User updated')
      : await act(() => api.post('/users', { ...body, email: f.email, password: f.password }), 'User created');
    setBusy(false);
    if (res) { onDone(); onClose(); }
  };

  return (
    <Modal open={open} onClose={onClose} title={editing ? `Edit ${user.name}` : 'Add staff / user'} size="lg">
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Input label="Full name *" value={f.name} onChange={set('name')} required />
        <Input label="Email *" type="email" value={f.email} onChange={set('email')} required disabled={editing} />
        {!editing && <Input label="Initial password *" type="password" autoComplete="new-password" value={f.password} onChange={set('password')} hint={PW_HINT} required />}
        <Select label="Role *" value={f.role} onChange={set('role')} options={ROLES.map((r) => ({ value: r, label: title(r) }))} />
        <Input label="Phone" value={f.phone} onChange={set('phone')} />
        <Input label="Department" value={f.department} onChange={set('department')} />
        {doctor && (
          <>
            <Input label="Specialization" value={f.specialization} onChange={set('specialization')} />
            <Input label="Consultation fee (₹)" type="number" min="0" value={f.consultationFee} onChange={set('consultationFee')} />
            <div className="sm:col-span-2">
              <span className="label">Working days</span>
              <div className="flex flex-wrap gap-1.5">{DAYS.map((d, i) => (
                <button type="button" key={d} onClick={() => setF((p) => ({ ...p, days: p.days.includes(i) ? p.days.filter((x) => x !== i) : [...p.days, i].sort() }))}
                  className={`rounded-lg border px-3 py-1.5 text-sm font-medium ${f.days.includes(i) ? 'border-brand-600 bg-brand-600 text-white' : 'border-ink-200 bg-white text-ink-600'}`}>{d}</button>))}</div>
            </div>
            <div className="grid grid-cols-3 gap-3 sm:col-span-2"><Input label="Start" type="time" value={f.start} onChange={set('start')} /><Input label="End" type="time" value={f.end} onChange={set('end')} /><Input label="Slot (min)" type="number" min="5" max="120" value={f.slotMinutes} onChange={set('slotMinutes')} /></div>
          </>
        )}
        {f.role === 'patient' && !editing && <div className="sm:col-span-2"><PatientPicker label="Link to patient record *" value={linked} onChange={setLinked} /></div>}
        <div className="flex justify-end gap-2 sm:col-span-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy} disabled={doctor && f.days.length === 0 || (f.role === 'patient' && !editing && !linked)}>{editing ? 'Save changes' : 'Create user'}</Button></div>
      </form>
    </Modal>
  );
}

function ResetModal({ user, onClose }) {
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={Boolean(user)} onClose={onClose} title={`Reset password — ${user?.name}`} size="sm"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={pw.length < 8} onClick={async () => { setBusy(true); const r = await act(() => api.post(`/users/${user._id}/reset-password`, { newPassword: pw }), 'Password reset — user was signed out everywhere'); setBusy(false); if (r) { setPw(''); onClose(); } }}>Reset</Button></>}>
      <Input label="New password" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} hint={PW_HINT} />
    </Modal>
  );
}

export default function Users() {
  const { user: me } = useAuth();
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [page, setPage] = useState(1);
  const [edit, setEdit] = useState(undefined); // undefined=closed, null=new, obj=edit
  const [reset, setReset] = useState(null);
  const dq = useDebounce(q);
  const { data, loading, error, reload } = useFetch('/users', { q: dq || undefined, role: role || undefined, page, limit: 15 });

  const toggle = async (u) => { await act(() => api.patch(`/users/${u._id}`, { isActive: !u.isActive }), u.isActive ? 'User deactivated' : 'User reactivated'); reload(); };

  return (
    <>
      <PageHeader title="Staff & Access" subtitle="Accounts, roles and doctor schedules"><Button onClick={() => setEdit(null)}><Plus className="h-4 w-4" />Add user</Button></PageHeader>
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-ink-100 p-4">
          <div className="relative w-72"><Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-400" /><input className="input pl-9" placeholder="Search name or email…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Search users" /></div>
          <Select placeholder="All roles" value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }} options={ROLES.map((r) => ({ value: r, label: title(r) }))} className="w-48" />
        </div>
        {loading && !data ? <PageLoader /> : error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : (
          <>
            <Table rows={data.items} empty="No users found"
              columns={[
                { header: 'User', render: (u) => <div><p className="font-semibold text-ink-900">{u.name}</p><p className="text-xs text-ink-500">{u.email}</p></div> },
                { header: 'Role', render: (u) => <Badge tone={u.role === 'admin' ? 'violet' : u.role === 'doctor' ? 'teal' : 'gray'}>{title(u.role)}</Badge> },
                { header: 'Department', render: (u) => u.specialization || u.department || '—' },
                { header: 'Last login', render: (u) => (u.lastLoginAt ? fmtDateTime(u.lastLoginAt) : 'Never') },
                { header: 'Status', render: (u) => (u.isActive ? <Badge tone="green">Active</Badge> : <Badge>Disabled</Badge>) },
                { header: '', render: (u) => (
                  <div className="flex gap-1.5">
                    <Button size="sm" variant="secondary" onClick={() => setEdit(u)}>Edit</Button>
                    <Button size="sm" variant="ghost" onClick={() => setReset(u)} aria-label="Reset password"><KeyRound className="h-3.5 w-3.5" /></Button>
                    {u._id !== me._id && <Button size="sm" variant="ghost" onClick={() => toggle(u)} aria-label={u.isActive ? 'Deactivate' : 'Reactivate'}>{u.isActive ? <UserX className="h-3.5 w-3.5" /> : <UserCheck className="h-3.5 w-3.5" />}</Button>}
                  </div>) },
              ]} />
            <Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} />
          </>)}
      </Card>
      {edit !== undefined && <UserModal open user={edit || undefined} onClose={() => setEdit(undefined)} onDone={reload} />}
      <ResetModal user={reset} onClose={() => setReset(null)} />
    </>
  );
}
