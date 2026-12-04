import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import toast from 'react-hot-toast';
import api, { errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { age, compact, fmtDate, fullName, title } from '../lib/format';
import { Badge, Button, Card, ErrorBox, Input, Modal, PageHeader, PageLoader, Pagination, Select, Table, useDebounce, useFetch } from '../components/ui';

export const BLOOD_GROUPS = ['unknown', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

const csv = (s) => (s || '').split(',').map((x) => x.trim()).filter(Boolean);

export function PatientForm({ initial, onSaved, onCancel }) {
  const editing = Boolean(initial?._id);
  const [f, setF] = useState(() => ({
    firstName: initial?.firstName || '', lastName: initial?.lastName || '', dob: initial?.dob ? initial.dob.slice(0, 10) : '', gender: initial?.gender || 'male',
    bloodGroup: initial?.bloodGroup || 'unknown', phone: initial?.phone || '', email: initial?.email || '',
    line1: initial?.address?.line1 || '', city: initial?.address?.city || '', state: initial?.address?.state || '', postalCode: initial?.address?.postalCode || '',
    ecName: initial?.emergencyContact?.name || '', ecRelation: initial?.emergencyContact?.relation || '', ecPhone: initial?.emergencyContact?.phone || '',
    allergies: (initial?.allergies || []).join(', '), conditions: (initial?.chronicConditions || []).join(', '),
    insProvider: initial?.insurance?.provider || '', insPolicy: initial?.insurance?.policyNumber || '',
  }));
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const body = {
      ...compact({ firstName: f.firstName, lastName: f.lastName, dob: f.dob, gender: f.gender, bloodGroup: f.bloodGroup, phone: f.phone, email: f.email }),
      address: compact({ line1: f.line1, city: f.city, state: f.state, postalCode: f.postalCode }),
      emergencyContact: compact({ name: f.ecName, relation: f.ecRelation, phone: f.ecPhone }),
      allergies: csv(f.allergies), chronicConditions: csv(f.conditions),
      insurance: compact({ provider: f.insProvider, policyNumber: f.insPolicy }),
    };
    try {
      const res = editing ? await api.patch(`/patients/${initial._id}`, body) : await api.post('/patients', body);
      toast.success(editing ? 'Patient updated' : `Registered — ${res.data.data.mrn}`);
      onSaved(res.data.data);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="First name *" value={f.firstName} onChange={set('firstName')} required maxLength={80} />
        <Input label="Last name *" value={f.lastName} onChange={set('lastName')} required maxLength={80} />
        <Input label="Date of birth *" type="date" value={f.dob} onChange={set('dob')} max={new Date().toISOString().slice(0, 10)} required />
        <Select label="Gender *" value={f.gender} onChange={set('gender')} options={['male', 'female', 'other']} />
        <Input label="Phone *" value={f.phone} onChange={set('phone')} placeholder="+91 98765 43210" required />
        <Input label="Email" type="email" value={f.email} onChange={set('email')} />
        <Select label="Blood group" value={f.bloodGroup} onChange={set('bloodGroup')} options={BLOOD_GROUPS.map((b) => ({ value: b, label: b === 'unknown' ? 'Unknown' : b }))} />
      </div>
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="label mb-2">Address</legend>
        <Input className="sm:col-span-2" placeholder="Street address" value={f.line1} onChange={set('line1')} />
        <Input placeholder="City" value={f.city} onChange={set('city')} />
        <div className="grid grid-cols-2 gap-4"><Input placeholder="State" value={f.state} onChange={set('state')} /><Input placeholder="PIN" value={f.postalCode} onChange={set('postalCode')} /></div>
      </fieldset>
      <fieldset className="grid gap-4 sm:grid-cols-3">
        <legend className="label mb-2">Emergency contact</legend>
        <Input placeholder="Name" value={f.ecName} onChange={set('ecName')} /><Input placeholder="Relation" value={f.ecRelation} onChange={set('ecRelation')} /><Input placeholder="Phone" value={f.ecPhone} onChange={set('ecPhone')} />
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Allergies" hint="Comma separated — used for prescribing safety checks" value={f.allergies} onChange={set('allergies')} placeholder="Penicillin, Sulfa" />
        <Input label="Chronic conditions" hint="Comma separated" value={f.conditions} onChange={set('conditions')} placeholder="Hypertension" />
        <Input label="Insurance provider" value={f.insProvider} onChange={set('insProvider')} />
        <Input label="Policy number" value={f.insPolicy} onChange={set('insPolicy')} />
      </div>
      <div className="flex justify-end gap-2 border-t border-ink-100 pt-4">
        <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
        <Button type="submit" loading={busy}>{editing ? 'Save changes' : 'Register patient'}</Button>
      </div>
    </form>
  );
}

export default function Patients() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const dq = useDebounce(q);
  const { data, loading, error, reload } = useFetch('/patients', { q: dq || undefined, page, limit: 15 });

  return (
    <>
      <PageHeader title="Patients" subtitle="Registration and medical record numbers">
        {can('patients:write') && <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" />Register patient</Button>}
      </PageHeader>

      <Card>
        <div className="border-b border-ink-100 p-4">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-400" />
            <input className="input pl-9" placeholder="Search name, MRN or phone…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Search patients" />
          </div>
        </div>
        {loading && !data ? <PageLoader /> : error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : (
          <>
            <Table
              rows={data.items}
              empty={dq ? 'No patients match your search' : 'No patients registered yet'}
              onRowClick={(p) => navigate(`/patients/${p._id}`)}
              columns={[
                { header: 'MRN', render: (p) => <span className="font-mono text-xs font-semibold text-brand-700">{p.mrn}</span> },
                { header: 'Patient', render: (p) => <div><p className="font-semibold text-ink-900">{fullName(p)}</p><p className="text-xs text-ink-500">{title(p.gender)} · {age(p.dob)} yrs</p></div> },
                { header: 'Phone', key: 'phone' },
                { header: 'Blood', render: (p) => (p.bloodGroup !== 'unknown' ? <Badge tone="red">{p.bloodGroup}</Badge> : '—') },
                { header: 'Alerts', render: (p) => (p.allergies?.length ? <Badge tone="amber">Allergy: {p.allergies.length}</Badge> : <span className="text-ink-300">—</span>) },
                { header: 'Registered', render: (p) => fmtDate(p.createdAt) },
              ]}
            />
            <Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} />
          </>
        )}
      </Card>

      <Modal open={open} onClose={() => setOpen(false)} title="Register new patient" size="lg">
        <PatientForm onCancel={() => setOpen(false)} onSaved={(p) => { setOpen(false); navigate(`/patients/${p._id}`); }} />
      </Modal>
    </>
  );
}
