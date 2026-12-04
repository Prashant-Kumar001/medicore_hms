import { useState } from 'react';
import { ArrowRightLeft, BedDouble, LogOut, Plus, Wrench } from 'lucide-react';
import api from '../lib/api';
import { useAuth } from '../lib/auth';
import { fmtDate, fmtDateTime, fullName, money } from '../lib/format';
import { Badge, Button, Card, Empty, ErrorBox, Input, Modal, PageHeader, PageLoader, Pagination, Select, StatusBadge, Tabs, Textarea, act, useFetch } from '../components/ui';
import { PatientPicker } from '../components/pickers';

const BED_STYLE = { available: 'border-emerald-200 bg-emerald-50 hover:bg-emerald-100', occupied: 'border-rose-200 bg-rose-50', maintenance: 'border-ink-200 bg-ink-100' };

function AdmitModal({ bed, wards, onClose, onDone }) {
  const doctors = useFetch(bed ? '/users/doctors' : null);
  const [patient, setPatient] = useState(null);
  const [doctor, setDoctor] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    const res = await act(() => api.post('/wards/admissions', { patient: patient._id, doctor, bed: bed._id, reason }), 'Patient admitted');
    setBusy(false);
    if (res) { setPatient(null); setDoctor(''); setReason(''); onDone(); onClose(); }
  };
  void wards;
  return (
    <Modal open={Boolean(bed)} onClose={onClose} title={`Admit to bed ${bed?.number}`}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!patient || !doctor || reason.trim().length < 2} onClick={submit}>Admit patient</Button></>}>
      <div className="space-y-4">
        <p className="text-sm text-ink-500">Daily rate {money(bed?.dailyRate)} — billed per started 24 hours at discharge.</p>
        <PatientPicker value={patient} onChange={setPatient} />
        <Select label="Attending doctor" placeholder="Select…" value={doctor} onChange={(e) => setDoctor(e.target.value)} options={(doctors.data || []).map((d) => ({ value: d._id, label: `${d.name} — ${d.specialization || 'General'}` }))} />
        <Textarea label="Reason for admission" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} />
      </div>
    </Modal>
  );
}

function TransferModal({ admission, wards, onClose, onDone }) {
  const [bed, setBed] = useState('');
  const [busy, setBusy] = useState(false);
  const free = (wards || []).flatMap((w) => w.beds.filter((b) => b.status === 'available').map((b) => ({ value: b._id, label: `${w.name} — ${b.number} (${money(b.dailyRate)}/day)` })));
  const submit = async () => {
    setBusy(true);
    const res = await act(() => api.post(`/wards/admissions/${admission._id}/transfer`, { bed }), 'Patient transferred');
    setBusy(false);
    if (res) { setBed(''); onDone(); onClose(); }
  };
  return (
    <Modal open={Boolean(admission)} onClose={onClose} title="Transfer patient" size="sm"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!bed} onClick={submit}>Transfer</Button></>}>
      <p className="mb-3 text-sm text-ink-500">{fullName(admission?.patient)} · currently {admission?.bed?.ward?.name} / {admission?.bed?.number}</p>
      <Select label="New bed" placeholder="Select available bed…" value={bed} onChange={(e) => setBed(e.target.value)} options={free} />
    </Modal>
  );
}

function DischargeModal({ admission, onClose, onDone }) {
  const [summary, setSummary] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    const res = await act(() => api.post(`/wards/admissions/${admission._id}/discharge`, { dischargeSummary: summary, ...(diagnosis ? { diagnosis } : {}) }), 'Patient discharged — bed charges added to invoice');
    setBusy(false);
    if (res) { setSummary(''); setDiagnosis(''); onDone(); onClose(); }
  };
  return (
    <Modal open={Boolean(admission)} onClose={onClose} title={`Discharge — ${fullName(admission?.patient)}`}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={summary.trim().length < 2} onClick={submit}>Confirm discharge</Button></>}>
      <div className="space-y-4"><Input label="Final diagnosis" value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} /><Textarea label="Discharge summary *" rows={5} value={summary} onChange={(e) => setSummary(e.target.value)} maxLength={4000} /></div>
    </Modal>
  );
}

function WardManageModal({ open, onClose, wards, onDone }) {
  const [ward, setWard] = useState({ name: '', type: 'general', floor: 0 });
  const [bed, setBed] = useState({ ward: '', number: '', dailyRate: '' });
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={open} onClose={onClose} title="Manage wards & beds">
      <form className="grid gap-3 sm:grid-cols-4" onSubmit={async (e) => { e.preventDefault(); setBusy(true); const r = await act(() => api.post('/wards', { name: ward.name, type: ward.type, floor: Number(ward.floor) }), 'Ward created'); setBusy(false); if (r) { setWard({ name: '', type: 'general', floor: 0 }); onDone(); } }}>
        <Input className="sm:col-span-2" label="New ward name" value={ward.name} onChange={(e) => setWard({ ...ward, name: e.target.value })} required />
        <Select label="Type" value={ward.type} onChange={(e) => setWard({ ...ward, type: e.target.value })} options={['general', 'private', 'icu', 'emergency', 'maternity', 'pediatric']} />
        <div className="flex items-end"><Button type="submit" loading={busy} className="w-full">Add ward</Button></div>
      </form>
      <hr className="my-5 border-ink-100" />
      <form className="grid gap-3 sm:grid-cols-4" onSubmit={async (e) => { e.preventDefault(); setBusy(true); const r = await act(() => api.post(`/wards/${bed.ward}/beds`, { number: bed.number, dailyRate: Number(bed.dailyRate) }), 'Bed added'); setBusy(false); if (r) { setBed({ ...bed, number: '' }); onDone(); } }}>
        <Select label="Ward" placeholder="Select…" value={bed.ward} onChange={(e) => setBed({ ...bed, ward: e.target.value })} options={wards.map((w) => ({ value: w._id, label: w.name }))} required />
        <Input label="Bed number" value={bed.number} onChange={(e) => setBed({ ...bed, number: e.target.value })} required />
        <Input label="Daily rate (₹)" type="number" min="0" value={bed.dailyRate} onChange={(e) => setBed({ ...bed, dailyRate: e.target.value })} required />
        <div className="flex items-end"><Button type="submit" loading={busy} disabled={!bed.ward} className="w-full">Add bed</Button></div>
      </form>
    </Modal>
  );
}

export default function Wards() {
  const { can, role } = useAuth();
  const [tab, setTab] = useState('beds');
  const [page, setPage] = useState(1);
  const [admitBed, setAdmitBed] = useState(null);
  const [transfer, setTransfer] = useState(null);
  const [discharge, setDischarge] = useState(null);
  const [manage, setManage] = useState(false);
  const wards = useFetch('/wards');
  const admissions = useFetch(tab === 'admissions' ? '/wards/admissions' : null, { status: 'admitted', page, limit: 15 });
  const canAdmit = can('admissions:write');
  const refresh = () => { wards.reload(); admissions.reload(); };

  const toggleMaint = async (b) => {
    await act(() => api.patch(`/wards/beds/${b._id}/status`, { status: b.status === 'maintenance' ? 'available' : 'maintenance' }), 'Bed status updated');
    wards.reload();
  };

  return (
    <>
      <PageHeader title="Wards & Beds" subtitle="Live bed board and inpatient admissions">
        {can('wards:manage') && <Button variant="secondary" onClick={() => setManage(true)}><Plus className="h-4 w-4" />Manage wards</Button>}
      </PageHeader>
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'beds', label: 'Bed board' }, ...(can('admissions:read') ? [{ value: 'admissions', label: 'Current inpatients' }] : [])]} />

      {tab === 'beds' && (wards.loading && !wards.data ? <PageLoader /> : wards.error ? <ErrorBox message={wards.error} onRetry={wards.reload} /> : wards.data.length === 0 ? <Card><Empty text="No wards configured" /></Card> : (
        <div className="space-y-6">
          {wards.data.map((w) => (
            <Card key={w._id} className="p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div><h3 className="font-bold text-ink-900">{w.name}</h3><p className="text-xs text-ink-500">Floor {w.floor} · {w.type.toUpperCase()}</p></div>
                <div className="flex gap-2 text-xs"><Badge tone="green">{w.stats.available} free</Badge><Badge tone="red">{w.stats.occupied} occupied</Badge>{w.stats.maintenance > 0 && <Badge>{w.stats.maintenance} maintenance</Badge>}</div>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
                {w.beds.map((b) => (
                  <div key={b._id} className={`rounded-xl border p-3 text-sm transition ${BED_STYLE[b.status]}`}>
                    <div className="flex items-center justify-between"><span className="flex items-center gap-1.5 font-bold"><BedDouble className="h-4 w-4" />{b.number}</span><span className="text-[10px] font-semibold uppercase text-ink-500">{b.status}</span></div>
                    {b.status === 'occupied' && b.currentAdmission ? (
                      <p className="mt-2 truncate text-xs text-ink-700">{fullName(b.currentAdmission.patient)}<span className="block text-ink-400">since {fmtDate(b.currentAdmission.admittedAt)}</span></p>
                    ) : <p className="mt-2 text-xs text-ink-500">{money(b.dailyRate)}/day</p>}
                    <div className="mt-2 flex gap-1">
                      {b.status === 'available' && canAdmit && <Button size="sm" className="flex-1" onClick={() => setAdmitBed(b)}>Admit</Button>}
                      {b.status !== 'occupied' && can('wards:write') && <button title={b.status === 'maintenance' ? 'Return to service' : 'Mark under maintenance'} className="rounded-lg p-1.5 text-ink-500 hover:bg-white" onClick={() => toggleMaint(b)}><Wrench className="h-3.5 w-3.5" /></button>}
                    </div>
                  </div>))}
                {w.beds.length === 0 && <p className="col-span-full text-sm text-ink-400">No beds in this ward yet.</p>}
              </div>
            </Card>))}
        </div>))}

      {tab === 'admissions' && (admissions.loading && !admissions.data ? <PageLoader /> : admissions.error ? <ErrorBox message={admissions.error} onRetry={admissions.reload} /> : (
        <Card>
          {admissions.data.items.length === 0 ? <Empty text="No patients currently admitted" /> : (
            <ul className="divide-y divide-ink-100">{admissions.data.items.map((a) => (
              <li key={a._id} className="flex flex-wrap items-center justify-between gap-3 p-5">
                <div><p><span className="font-mono text-sm font-bold text-brand-700">{a.number}</span> <span className="ml-1 font-semibold">{fullName(a.patient)}</span> <span className="text-xs text-ink-500">{a.patient?.mrn}</span></p>
                  <p className="text-xs text-ink-500">{a.bed?.ward?.name} · Bed {a.bed?.number} · admitted {fmtDateTime(a.admittedAt)} · {a.doctor?.name}</p><p className="mt-1 text-sm">{a.reason}</p></div>
                <div className="flex items-center gap-2"><StatusBadge status={a.status} />
                  {canAdmit && <Button size="sm" variant="secondary" onClick={() => setTransfer(a)}><ArrowRightLeft className="h-3.5 w-3.5" />Transfer</Button>}
                  {canAdmit && role !== 'nurse' && <Button size="sm" onClick={() => setDischarge(a)}><LogOut className="h-3.5 w-3.5" />Discharge</Button>}</div>
              </li>))}</ul>)}
          <Pagination page={admissions.data.page} pages={admissions.data.pages} total={admissions.data.total} onPage={setPage} />
        </Card>))}

      <AdmitModal bed={admitBed} onClose={() => setAdmitBed(null)} onDone={refresh} />
      <TransferModal admission={transfer} wards={wards.data} onClose={() => setTransfer(null)} onDone={refresh} />
      <DischargeModal admission={discharge} onClose={() => setDischarge(null)} onDone={refresh} />
      <WardManageModal open={manage} onClose={() => setManage(false)} wards={wards.data || []} onDone={wards.reload} />
    </>
  );
}
