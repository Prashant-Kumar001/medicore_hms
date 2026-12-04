import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, FlaskConical, Pencil, Pill, Plus, Stethoscope, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api, { errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { age, compact, fmtDate, fmtDateTime, fullName, money, title } from '../lib/format';
import { Badge, Button, Card, Empty, ErrorBox, Input, KV, Modal, PageLoader, Select, StatusBadge, Tabs, Textarea, act, useFetch } from '../components/ui';
import { PatientForm } from './Patients';

/* ------------------------------ Encounter ------------------------------ */
function EncounterModal({ open, onClose, patient, onDone }) {
  const empty = { chiefComplaint: '', examination: '', diagnosis: '', plan: '', followUpDate: '', systolic: '', diastolic: '', heartRate: '', temperatureC: '', spo2: '', weightKg: '', heightCm: '' };
  const [f, setF] = useState(empty);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  const num = (v) => (v === '' ? undefined : Number(v));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const vitals = compact({ systolic: num(f.systolic), diastolic: num(f.diastolic), heartRate: num(f.heartRate), temperatureC: num(f.temperatureC), spo2: num(f.spo2), weightKg: num(f.weightKg), heightCm: num(f.heightCm) });
    const res = await act(() => api.post('/clinical/encounters', { patient: patient._id, ...compact({ chiefComplaint: f.chiefComplaint, examination: f.examination, diagnosis: f.diagnosis, plan: f.plan, followUpDate: f.followUpDate }), ...(Object.keys(vitals).length ? { vitals } : {}) }), 'Clinical note saved');
    setBusy(false);
    if (res) { setF(empty); onDone(); onClose(); }
  };

  return (
    <Modal open={open} onClose={onClose} title={`New clinical note — ${fullName(patient)}`} size="lg">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Input label="BP systolic" type="number" min="30" max="300" value={f.systolic} onChange={set('systolic')} />
          <Input label="BP diastolic" type="number" min="20" max="200" value={f.diastolic} onChange={set('diastolic')} />
          <Input label="Heart rate" type="number" min="20" max="300" value={f.heartRate} onChange={set('heartRate')} />
          <Input label="Temp (°C)" type="number" step="0.1" min="25" max="45" value={f.temperatureC} onChange={set('temperatureC')} />
          <Input label="SpO₂ (%)" type="number" min="40" max="100" value={f.spo2} onChange={set('spo2')} />
          <Input label="Weight (kg)" type="number" step="0.1" value={f.weightKg} onChange={set('weightKg')} />
          <Input label="Height (cm)" type="number" value={f.heightCm} onChange={set('heightCm')} />
        </div>
        <Textarea label="Chief complaint *" value={f.chiefComplaint} onChange={set('chiefComplaint')} required minLength={2} maxLength={1000} />
        <Textarea label="Examination" value={f.examination} onChange={set('examination')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Textarea label="Diagnosis" rows={2} value={f.diagnosis} onChange={set('diagnosis')} />
          <Textarea label="Plan" rows={2} value={f.plan} onChange={set('plan')} />
        </div>
        <Input label="Follow-up date" type="date" value={f.followUpDate} onChange={set('followUpDate')} className="max-w-xs" />
        <div className="flex justify-end gap-2 border-t border-ink-100 pt-4"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>Save note</Button></div>
      </form>
    </Modal>
  );
}

/* ----------------------------- Prescription ---------------------------- */
function PrescribeModal({ open, onClose, patient, onDone }) {
  const meds = useFetch(open ? '/pharmacy/medicines' : null, { limit: 200 });
  const blank = { medicine: '', dosage: '', frequency: '', durationDays: 5, quantity: 10 };
  const [items, setItems] = useState([{ ...blank }]);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [alert, setAlert] = useState(null);

  const upd = (i, k, v) => setItems((arr) => arr.map((it, j) => (j === i ? { ...it, [k]: v } : it)));
  const options = (meds.data?.items || []).map((m) => ({ value: m._id, label: `${m.name} (stock ${m.sellableStock})` }));

  const submit = async (override = false) => {
    setBusy(true);
    setAlert(null);
    try {
      await api.post('/clinical/prescriptions', {
        patient: patient._id, notes: notes || undefined, allergyOverride: override || undefined,
        items: items.map((i) => ({ ...i, durationDays: Number(i.durationDays), quantity: Number(i.quantity) })),
      });
      toast.success('Prescription issued');
      setItems([{ ...blank }]); setNotes(''); onDone(); onClose();
    } catch (err) {
      if (err.response?.status === 409 && Array.isArray(err.response.data.details)) setAlert(err.response.data.details);
      else toast.error(errorMessage(err, 'Failed to issue prescription'));
    } finally { setBusy(false); }
  };

  const valid = items.every((i) => i.medicine && i.dosage && i.frequency && Number(i.durationDays) >= 1 && Number(i.quantity) >= 1);
  return (
    <Modal open={open} onClose={onClose} title={`Prescribe — ${fullName(patient)}`} size="lg"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!valid} onClick={() => submit(false)}>Issue prescription</Button></>}>
      <div className="space-y-4">
        {patient.allergies?.length > 0 && (
          <div className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span>Known allergies: <b>{patient.allergies.join(', ')}</b></span></div>
        )}
        {alert && (
          <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            <p className="font-bold">Allergy alert</p>
            <ul className="mt-1 list-disc pl-5">{alert.map((a) => <li key={a.medicine}>{a.medicine} matches recorded allergy “{a.allergy}”</li>)}</ul>
            <Button variant="danger" size="sm" className="mt-3" loading={busy} onClick={() => submit(true)}>I have reviewed this — prescribe anyway</Button>
          </div>
        )}
        {items.map((it, i) => (
          <div key={i} className="rounded-xl border border-ink-100 bg-ink-50/50 p-3">
            <div className="grid gap-3 sm:grid-cols-6">
              <Select className="sm:col-span-3" label="Medicine" placeholder="Select…" options={options} value={it.medicine} onChange={(e) => upd(i, 'medicine', e.target.value)} />
              <Input className="sm:col-span-1" label="Dosage" placeholder="1 tab" value={it.dosage} onChange={(e) => upd(i, 'dosage', e.target.value)} />
              <Input className="sm:col-span-2" label="Frequency" placeholder="Twice daily" value={it.frequency} onChange={(e) => upd(i, 'frequency', e.target.value)} />
              <Input label="Days" type="number" min="1" value={it.durationDays} onChange={(e) => upd(i, 'durationDays', e.target.value)} />
              <Input label="Qty" type="number" min="1" value={it.quantity} onChange={(e) => upd(i, 'quantity', e.target.value)} />
              <Input className="sm:col-span-3" label="Instructions" placeholder="After meals" value={it.instructions || ''} onChange={(e) => upd(i, 'instructions', e.target.value)} />
              <div className="flex items-end justify-end">{items.length > 1 && <Button variant="ghost" size="sm" onClick={() => setItems((a) => a.filter((_, j) => j !== i))} aria-label="Remove medicine"><Trash2 className="h-4 w-4" /></Button>}</div>
            </div>
          </div>
        ))}
        <Button variant="secondary" size="sm" onClick={() => setItems((a) => [...a, { ...blank }])}><Plus className="h-4 w-4" />Add medicine</Button>
        <Textarea label="Notes to pharmacist" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
    </Modal>
  );
}

/* ------------------------------ Lab order ------------------------------ */
function LabOrderModal({ open, onClose, patient, onDone }) {
  const tests = useFetch(open ? '/lab/tests' : null);
  const [sel, setSel] = useState([]);
  const [priority, setPriority] = useState('routine');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const toggle = (id) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const price = (tests.data || []).filter((t) => sel.includes(t._id)).reduce((s, t) => s + t.price, 0);

  const submit = async () => {
    setBusy(true);
    const res = await act(() => api.post('/lab/orders', { patient: patient._id, tests: sel, priority, clinicalNotes: notes || undefined }), 'Lab order placed');
    setBusy(false);
    if (res) { setSel([]); setNotes(''); onDone(); onClose(); }
  };
  return (
    <Modal open={open} onClose={onClose} title={`Order tests — ${fullName(patient)}`}
      footer={<><span className="mr-auto self-center text-sm text-ink-500">{sel.length} selected · {money(price)}</span><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!sel.length} onClick={submit}>Place order</Button></>}>
      <div className="space-y-4">
        <div className="grid max-h-64 gap-2 overflow-y-auto sm:grid-cols-2">
          {(tests.data || []).map((t) => (
            <label key={t._id} className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-sm transition ${sel.includes(t._id) ? 'border-brand-500 bg-brand-50' : 'border-ink-200 hover:bg-ink-50'}`}>
              <span className="flex items-center gap-2"><input type="checkbox" checked={sel.includes(t._id)} onChange={() => toggle(t._id)} className="accent-brand-600" />{t.name}</span><span className="text-xs text-ink-500">{money(t.price)}</span>
            </label>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2"><Select label="Priority" value={priority} onChange={(e) => setPriority(e.target.value)} options={['routine', 'urgent', 'stat']} /><Input label="Clinical notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} /></div>
      </div>
    </Modal>
  );
}

/* --------------------------------- Page -------------------------------- */
export default function PatientDetail() {
  const { id } = useParams();
  const { can } = useAuth();
  const { data, loading, error, reload } = useFetch(can('encounters:read') ? `/patients/${id}/history` : null);
  const basic = useFetch(!can('encounters:read') ? `/patients/${id}` : null);
  const [tab, setTab] = useState('overview');
  const [modal, setModal] = useState(null);

  if (loading || basic.loading) return <PageLoader />;
  if (error || basic.error) return <ErrorBox message={error || basic.error} onRetry={() => { reload(); basic.reload(); }} />;
  const patient = data?.patient || basic.data;
  const h = data || { appointments: [], encounters: [], prescriptions: [], labOrders: [], invoices: [], admissions: [] };
  const refresh = () => { reload(); basic.reload(); };
  const clinical = can('encounters:read');

  const tabs = [
    { value: 'overview', label: 'Overview' },
    ...(clinical ? [
      { value: 'notes', label: 'Clinical notes', count: h.encounters.length },
      { value: 'rx', label: 'Prescriptions', count: h.prescriptions.length },
      { value: 'lab', label: 'Lab', count: h.labOrders.length },
      { value: 'visits', label: 'Visits & admissions', count: h.appointments.length + h.admissions.length },
    ] : []),
    ...(can('billing:read') && clinical ? [{ value: 'bills', label: 'Billing', count: h.invoices.length }] : []),
  ];

  return (
    <>
      <Link to="/patients" className="no-print mb-4 inline-flex items-center gap-1 text-sm font-medium text-ink-500 hover:text-ink-800"><ArrowLeft className="h-4 w-4" />All patients</Link>

      <Card className="mb-6 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-100 text-xl font-extrabold text-brand-700">{patient.firstName[0]}{patient.lastName[0]}</div>
            <div>
              <h1 className="text-xl font-extrabold tracking-tight">{fullName(patient)}</h1>
              <p className="text-sm text-ink-500"><span className="font-mono font-semibold text-brand-700">{patient.mrn}</span> · {title(patient.gender)} · {age(patient.dob)} yrs · {patient.phone}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {patient.bloodGroup !== 'unknown' && <Badge tone="red">Blood {patient.bloodGroup}</Badge>}
                {patient.allergies?.map((a) => <Badge key={a} tone="amber">⚠ {a}</Badge>)}
                {patient.chronicConditions?.map((c) => <Badge key={c} tone="violet">{c}</Badge>)}
              </div>
            </div>
          </div>
          <div className="no-print flex flex-wrap gap-2">
            {can('patients:write') && <Button variant="secondary" size="sm" onClick={() => setModal('edit')}><Pencil className="h-3.5 w-3.5" />Edit</Button>}
            {can('encounters:write') && <Button size="sm" onClick={() => setModal('note')}><Stethoscope className="h-3.5 w-3.5" />New note</Button>}
            {can('prescriptions:write') && <Button size="sm" variant="secondary" onClick={() => setModal('rx')}><Pill className="h-3.5 w-3.5" />Prescribe</Button>}
            {can('lab:order') && <Button size="sm" variant="secondary" onClick={() => setModal('lab')}><FlaskConical className="h-3.5 w-3.5" />Order tests</Button>}
          </div>
        </div>
      </Card>

      <Tabs tabs={tabs} value={tab} onChange={setTab} />

      {tab === 'overview' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="p-5"><h3 className="mb-4 text-sm font-bold">Demographics</h3>
            <dl className="grid grid-cols-2 gap-4"><KV label="Date of birth">{fmtDate(patient.dob)}</KV><KV label="Email">{patient.email}</KV>
              <KV label="Address">{[patient.address?.line1, patient.address?.city, patient.address?.state, patient.address?.postalCode].filter(Boolean).join(', ')}</KV>
              <KV label="Insurance">{patient.insurance?.provider ? `${patient.insurance.provider} · ${patient.insurance.policyNumber || ''}` : ''}</KV></dl></Card>
          <Card className="p-5"><h3 className="mb-4 text-sm font-bold">Emergency contact</h3>
            <dl className="grid grid-cols-3 gap-4"><KV label="Name">{patient.emergencyContact?.name}</KV><KV label="Relation">{patient.emergencyContact?.relation}</KV><KV label="Phone">{patient.emergencyContact?.phone}</KV></dl></Card>
          {clinical && h.encounters[0] && (
            <Card className="p-5 lg:col-span-2"><h3 className="mb-3 text-sm font-bold">Latest clinical note</h3>
              <p className="text-xs text-ink-500">{fmtDateTime(h.encounters[0].createdAt)} · {h.encounters[0].doctor?.name}</p>
              <p className="mt-2 text-sm"><b>Complaint:</b> {h.encounters[0].chiefComplaint}</p>
              {h.encounters[0].diagnosis && <p className="mt-1 text-sm"><b>Diagnosis:</b> {h.encounters[0].diagnosis}</p>}</Card>
          )}
        </div>
      )}

      {tab === 'notes' && (h.encounters.length ? (
        <div className="space-y-3">{h.encounters.map((e) => (
          <Card key={e._id} className="p-5">
            <div className="flex flex-wrap justify-between gap-2 text-xs text-ink-500"><span>{fmtDateTime(e.createdAt)}</span><span>{e.doctor?.name} · {e.doctor?.specialization}</span></div>
            {e.vitals && Object.keys(e.vitals).length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                {e.vitals.systolic && <Badge tone="teal">BP {e.vitals.systolic}/{e.vitals.diastolic ?? '—'}</Badge>}
                {e.vitals.heartRate && <Badge tone="teal">HR {e.vitals.heartRate}</Badge>}
                {e.vitals.temperatureC && <Badge tone="teal">{e.vitals.temperatureC}°C</Badge>}
                {e.vitals.spo2 && <Badge tone="teal">SpO₂ {e.vitals.spo2}%</Badge>}
                {e.vitals.weightKg && <Badge tone="teal">{e.vitals.weightKg} kg</Badge>}
              </div>
            )}
            <dl className="mt-3 grid gap-3 sm:grid-cols-2"><KV label="Chief complaint">{e.chiefComplaint}</KV><KV label="Examination">{e.examination}</KV><KV label="Diagnosis">{e.diagnosis}</KV><KV label="Plan">{e.plan}</KV></dl>
            {e.followUpDate && <p className="mt-3 text-xs text-ink-500">Follow-up: {fmtDate(e.followUpDate)}</p>}
          </Card>))}</div>
      ) : <Card><Empty text="No clinical notes recorded">{can('encounters:write') && <Button size="sm" onClick={() => setModal('note')}>Add first note</Button>}</Empty></Card>)}

      {tab === 'rx' && (h.prescriptions.length ? (
        <div className="space-y-3">{h.prescriptions.map((r) => (
          <Card key={r._id} className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-2"><div><span className="font-mono text-sm font-bold text-brand-700">{r.number}</span><span className="ml-2 text-xs text-ink-500">{fmtDateTime(r.createdAt)} · {r.doctor?.name}</span></div><StatusBadge status={r.status} /></div>
            <ul className="mt-3 divide-y divide-ink-100 text-sm">{r.items.map((i) => <li key={i._id} className="flex justify-between py-1.5"><span className="font-medium">{i.name}</span><span className="text-ink-500">{i.dosage} · {i.frequency} · {i.durationDays}d · qty {i.quantity}</span></li>)}</ul>
            {r.allergyOverride && <p className="mt-2 text-xs font-semibold text-amber-700">Issued with allergy override</p>}
          </Card>))}</div>
      ) : <Card><Empty text="No prescriptions" /></Card>)}

      {tab === 'lab' && (h.labOrders.length ? (
        <div className="space-y-3">{h.labOrders.map((o) => (
          <Card key={o._id} className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-2"><div><span className="font-mono text-sm font-bold text-brand-700">{o.number}</span><span className="ml-2 text-xs text-ink-500">{fmtDateTime(o.createdAt)}</span></div><div className="flex gap-1.5"><StatusBadge status={o.priority} /><StatusBadge status={o.status} /></div></div>
            <ul className="mt-3 divide-y divide-ink-100 text-sm">{o.tests.map((t) => (
              <li key={t._id} className="flex items-center justify-between py-1.5"><span>{t.name}</span>
                <span className="flex items-center gap-2">{t.result ? <><b>{t.result}</b> <span className="text-xs text-ink-400">{t.unit}</span>{t.flag && <StatusBadge status={t.flag} />}</> : <span className="text-xs text-ink-400">Awaiting result</span>}</span></li>))}</ul>
          </Card>))}</div>
      ) : <Card><Empty text="No lab orders" /></Card>)}

      {tab === 'visits' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card><h3 className="border-b border-ink-100 px-5 py-3 text-sm font-bold">Appointments</h3>
            {h.appointments.length ? <ul className="divide-y divide-ink-100">{h.appointments.map((a) => <li key={a._id} className="flex items-center justify-between px-5 py-3 text-sm"><span>{fmtDateTime(a.start)}<span className="block text-xs text-ink-500">{a.doctor?.name}</span></span><StatusBadge status={a.status} /></li>)}</ul> : <Empty text="No appointments" />}</Card>
          <Card><h3 className="border-b border-ink-100 px-5 py-3 text-sm font-bold">Admissions</h3>
            {h.admissions.length ? <ul className="divide-y divide-ink-100">{h.admissions.map((a) => <li key={a._id} className="px-5 py-3 text-sm"><div className="flex justify-between"><span className="font-mono font-semibold text-brand-700">{a.number}</span><StatusBadge status={a.status} /></div><p className="text-xs text-ink-500">{a.bed?.ward?.name} · Bed {a.bed?.number} · {fmtDate(a.admittedAt)}{a.dischargedAt ? ` → ${fmtDate(a.dischargedAt)}` : ''}</p><p className="mt-1">{a.reason}</p></li>)}</ul> : <Empty text="No admissions" />}</Card>
        </div>
      )}

      {tab === 'bills' && (
        <Card>{h.invoices.length ? <ul className="divide-y divide-ink-100">{h.invoices.map((i) => <li key={i._id} className="flex items-center justify-between px-5 py-3 text-sm"><span><span className="font-mono font-semibold text-brand-700">{i.number}</span><span className="ml-2 text-xs text-ink-500">{fmtDate(i.createdAt)}</span></span><span className="flex items-center gap-3"><b>{money(i.total)}</b><StatusBadge status={i.status} /></span></li>)}</ul> : <Empty text="No invoices" />}</Card>
      )}

      <Modal open={modal === 'edit'} onClose={() => setModal(null)} title="Edit patient" size="lg"><PatientForm initial={patient} onCancel={() => setModal(null)} onSaved={() => { setModal(null); refresh(); }} /></Modal>
      {clinical && <>
        <EncounterModal open={modal === 'note'} onClose={() => setModal(null)} patient={patient} onDone={refresh} />
        <PrescribeModal open={modal === 'rx'} onClose={() => setModal(null)} patient={patient} onDone={refresh} />
        <LabOrderModal open={modal === 'lab'} onClose={() => setModal(null)} patient={patient} onDone={refresh} />
      </>}
    </>
  );
}
