import { useState } from 'react';
import { AlertTriangle, PackagePlus, Plus, Search, Trash2 } from 'lucide-react';
import api from '../lib/api';
import { useAuth } from '../lib/auth';
import { fmtDate, fmtDateTime, fullName, money } from '../lib/format';
import { Badge, Button, Card, ConfirmModal, Empty, ErrorBox, Input, Modal, PageHeader, PageLoader, Pagination, Select, StatusBadge, Table, Tabs, act, useDebounce, useFetch } from '../components/ui';

const FORMS = ['tablet', 'capsule', 'syrup', 'injection', 'ointment', 'drops', 'inhaler', 'other'];

function MedicineModal({ open, onClose, onDone }) {
  const blank = { code: '', name: '', genericName: '', category: '', classes: '', form: 'tablet', unitPrice: '', reorderLevel: 20 };
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const body = { code: f.code, name: f.name, form: f.form, unitPrice: Number(f.unitPrice), reorderLevel: Number(f.reorderLevel) };
    if (f.genericName) body.genericName = f.genericName;
    if (f.category) body.category = f.category;
    const classes = f.classes.split(',').map((x) => x.trim()).filter(Boolean);
    if (classes.length) body.classes = classes;
    const res = await act(() => api.post('/pharmacy/medicines', body), 'Medicine added to formulary');
    setBusy(false);
    if (res) { setF(blank); onDone(); onClose(); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Add medicine">
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Input label="Code *" value={f.code} onChange={set('code')} required />
        <Input label="Brand / name *" value={f.name} onChange={set('name')} required />
        <Input label="Generic name" value={f.genericName} onChange={set('genericName')} />
        <Input label="Category" value={f.category} onChange={set('category')} />
        <Input label="Drug classes / allergen tags" hint="Comma separated, e.g. penicillin — used for allergy alerts" value={f.classes} onChange={set('classes')} className="sm:col-span-2" />
        <Select label="Form" value={f.form} onChange={set('form')} options={FORMS} />
        <Input label="Unit price (₹) *" type="number" min="0" step="0.01" value={f.unitPrice} onChange={set('unitPrice')} required />
        <Input label="Reorder level" type="number" min="0" value={f.reorderLevel} onChange={set('reorderLevel')} />
        <div className="flex items-end justify-end gap-2 sm:col-span-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>Add medicine</Button></div>
      </form>
    </Modal>
  );
}

function StockModal({ med, onClose, onDone }) {
  const [f, setF] = useState({ batchNumber: '', expiryDate: '', quantity: '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const res = await act(() => api.post(`/pharmacy/medicines/${med._id}/stock`, { batchNumber: f.batchNumber, expiryDate: new Date(f.expiryDate).toISOString(), quantity: Number(f.quantity) }), 'Stock received');
    setBusy(false);
    if (res) { onDone(); onClose(); }
  };
  return (
    <Modal open={Boolean(med)} onClose={onClose} title={`Receive stock — ${med?.name}`} size="sm">
      <form onSubmit={submit} className="space-y-4">
        <Input label="Batch number *" value={f.batchNumber} onChange={set('batchNumber')} required />
        <Input label="Expiry date *" type="date" value={f.expiryDate} onChange={set('expiryDate')} min={new Date().toISOString().slice(0, 10)} required />
        <Input label="Quantity *" type="number" min="1" value={f.quantity} onChange={set('quantity')} required />
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>Receive</Button></div>
      </form>
    </Modal>
  );
}

function Inventory() {
  const { can } = useAuth();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [low, setLow] = useState(false);
  const [add, setAdd] = useState(false);
  const [stockFor, setStockFor] = useState(null);
  const [expanded, setExpanded] = useState(null);
  const [writeOff, setWriteOff] = useState(null);
  const dq = useDebounce(q);
  const { data, loading, error, reload } = useFetch('/pharmacy/medicines', { q: dq || undefined, page, limit: 15, lowStock: low ? 'true' : undefined });
  const alerts = useFetch('/pharmacy/alerts');
  const w = can('pharmacy:write');
  const now = Date.now();

  return (
    <>
      {alerts.data && (alerts.data.lowStock.length > 0 || alerts.data.expiring.length > 0) && (
        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          <div className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><AlertTriangle className="h-5 w-5 shrink-0" /><div><p className="font-bold">{alerts.data.lowStock.length} item(s) at or below reorder level</p><p className="text-xs">{alerts.data.lowStock.slice(0, 4).map((m) => m.name).join(', ')}{alerts.data.lowStock.length > 4 ? '…' : ''}</p></div></div>
          <div className="flex gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"><AlertTriangle className="h-5 w-5 shrink-0" /><div><p className="font-bold">{alerts.data.expiring.length} batch(es) expired or expiring within 90 days</p><p className="text-xs">{alerts.data.expiring.slice(0, 3).map((b) => `${b.name} (${b.batchNumber})`).join(', ')}</p></div></div>
        </div>
      )}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-100 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-72"><Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-400" /><input className="input pl-9" placeholder="Search medicines…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Search medicines" /></div>
            <label className="flex items-center gap-2 text-sm text-ink-600"><input type="checkbox" className="accent-brand-600" checked={low} onChange={(e) => { setLow(e.target.checked); setPage(1); }} />Low stock only</label>
          </div>
          {w && <Button onClick={() => setAdd(true)}><Plus className="h-4 w-4" />Add medicine</Button>}
        </div>
        {loading && !data ? <PageLoader /> : error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : (
          <>
            <Table rows={data.items} empty="No medicines found"
              onRowClick={(m) => setExpanded(expanded === m._id ? null : m._id)}
              columns={[
                { header: 'Code', render: (m) => <span className="font-mono text-xs font-semibold">{m.code}</span> },
                { header: 'Medicine', render: (m) => <div><p className="font-semibold text-ink-900">{m.name}</p><p className="text-xs text-ink-500">{m.genericName} · {m.form}</p></div> },
                { header: 'Price', render: (m) => money(m.unitPrice) },
                { header: 'Sellable stock', render: (m) => <span className={`font-bold ${m.sellableStock <= m.reorderLevel ? 'text-rose-600' : 'text-ink-900'}`}>{m.sellableStock}</span> },
                { header: 'Reorder at', key: 'reorderLevel' },
                { header: 'Batches', render: (m) => (
                  <div>
                    <span className="text-xs text-ink-500">{m.batches.length} batch(es) {expanded === m._id ? '▲' : '▼'}</span>
                    {expanded === m._id && (
                      <ul className="mt-2 space-y-1" onClick={(e) => e.stopPropagation()}>
                        {m.batches.map((b) => (
                          <li key={b._id} className="flex items-center gap-2 text-xs">
                            <span className="font-mono">{b.batchNumber}</span><span>qty {b.quantity}</span>
                            {new Date(b.expiryDate) <= now ? <Badge tone="red">Expired {fmtDate(b.expiryDate)}</Badge> : <span className="text-ink-500">exp {fmtDate(b.expiryDate)}</span>}
                            {w && new Date(b.expiryDate) <= now && <button className="text-rose-600 hover:text-rose-800" aria-label="Write off batch" onClick={() => setWriteOff({ med: m, batch: b })}><Trash2 className="h-3.5 w-3.5" /></button>}
                          </li>))}
                      </ul>)}
                  </div>) },
                ...(w ? [{ header: '', render: (m) => <Button size="sm" variant="secondary" onClick={(e) => { e.stopPropagation(); setStockFor(m); }}><PackagePlus className="h-3.5 w-3.5" />Receive</Button> }] : []),
              ]} />
            <Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} />
          </>
        )}
      </Card>
      <MedicineModal open={add} onClose={() => setAdd(false)} onDone={() => { reload(); alerts.reload(); }} />
      <StockModal med={stockFor} onClose={() => setStockFor(null)} onDone={() => { reload(); alerts.reload(); }} />
      <ConfirmModal open={Boolean(writeOff)} danger title="Write off batch?" confirmLabel="Write off"
        message={writeOff ? `Remove expired batch ${writeOff.batch.batchNumber} (${writeOff.batch.quantity} units) of ${writeOff.med.name} from inventory.` : ''}
        onClose={() => setWriteOff(null)}
        onConfirm={async () => { await act(() => api.delete(`/pharmacy/medicines/${writeOff.med._id}/batches/${writeOff.batch._id}`), 'Batch written off'); setWriteOff(null); reload(); alerts.reload(); }} />
    </>
  );
}

function Dispensing() {
  const { can } = useAuth();
  const [status, setStatus] = useState('pending');
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const { data, loading, error, reload } = useFetch('/clinical/prescriptions', { status, page, limit: 10 });

  const dispense = async () => {
    setBusy(true);
    await act(() => api.post(`/clinical/prescriptions/${target._id}/dispense`), 'Dispensed and billed');
    setBusy(false);
    setTarget(null);
    reload();
  };

  return (
    <>
      <Card>
        <div className="flex gap-3 border-b border-ink-100 p-4"><Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} options={['pending', 'dispensed', 'cancelled']} className="w-48" /></div>
        {loading && !data ? <PageLoader /> : error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : (
          <>
            {data.items.length === 0 ? <Empty text={`No ${status} prescriptions`} /> : (
              <ul className="divide-y divide-ink-100">
                {data.items.map((r) => {
                  const allergic = r.patient?.allergies?.length > 0;
                  return (
                    <li key={r._id} className="p-5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p><span className="font-mono text-sm font-bold text-brand-700">{r.number}</span> <span className="ml-1 font-semibold">{fullName(r.patient)}</span> <span className="text-xs text-ink-500">{r.patient?.mrn}</span></p>
                          <p className="text-xs text-ink-500">{fmtDateTime(r.createdAt)} · {r.doctor?.name}</p>
                          {allergic && <p className="mt-1 text-xs font-semibold text-amber-700">⚠ Allergies: {r.patient.allergies.join(', ')}{r.allergyOverride ? ' — doctor overrode alert' : ''}</p>}
                        </div>
                        <div className="flex items-center gap-2"><StatusBadge status={r.status} />{r.status === 'pending' && can('prescriptions:dispense') && <Button size="sm" onClick={() => setTarget(r)}>Dispense</Button>}</div>
                      </div>
                      <ul className="mt-3 grid gap-1 text-sm sm:grid-cols-2">{r.items.map((i) => <li key={i._id} className="flex justify-between rounded-lg bg-ink-50 px-3 py-1.5"><span className="font-medium">{i.name}</span><span className="text-ink-500">{i.dosage} · {i.frequency} · ×{i.quantity}</span></li>)}</ul>
                      {r.notes && <p className="mt-2 text-xs italic text-ink-500">Note: {r.notes}</p>}
                    </li>);
                })}
              </ul>)}
            <Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} />
          </>)}
      </Card>
      <ConfirmModal open={Boolean(target)} onClose={() => setTarget(null)} onConfirm={dispense} loading={busy} confirmLabel="Dispense & bill" title="Dispense prescription?"
        message={target ? `Stock will be deducted (earliest expiry first) and charges added to ${fullName(target.patient)}'s invoice. This is all-or-nothing: if any item is short, nothing is dispensed.` : ''} />
    </>
  );
}

export default function Pharmacy() {
  const { can } = useAuth();
  const [tab, setTab] = useState(can('prescriptions:dispense') ? 'dispense' : 'inventory');
  return (
    <>
      <PageHeader title="Pharmacy" subtitle="Formulary, batch-level stock and prescription dispensing" />
      <Tabs value={tab} onChange={setTab} tabs={[...(can('prescriptions:read') ? [{ value: 'dispense', label: 'Prescription queue' }] : []), { value: 'inventory', label: 'Inventory' }]} />
      {tab === 'dispense' ? <Dispensing /> : <Inventory />}
    </>
  );
}
