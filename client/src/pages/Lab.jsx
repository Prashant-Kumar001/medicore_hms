import { useState } from 'react';
import { Plus, TestTube2 } from 'lucide-react';
import api from '../lib/api';
import { useAuth } from '../lib/auth';
import { fmtDateTime, fullName, money } from '../lib/format';
import { Button, Card, Empty, ErrorBox, Input, Modal, PageHeader, PageLoader, Pagination, Select, StatusBadge, Tabs, act, useFetch } from '../components/ui';

function ResultsModal({ order, onClose, onDone }) {
  const [vals, setVals] = useState({});
  const [remarks, setRemarks] = useState({});
  const [busy, setBusy] = useState(false);
  if (!order) return null;
  const pending = order.tests.filter((t) => !t.result);
  const submit = async () => {
    const results = Object.entries(vals).filter(([, v]) => v !== '').map(([test, result]) => ({ test, result, ...(remarks[test] ? { remarks: remarks[test] } : {}) }));
    if (!results.length) return;
    setBusy(true);
    const res = await act(() => api.put(`/lab/orders/${order._id}/results`, { results }), 'Results saved');
    setBusy(false);
    if (res) { setVals({}); setRemarks({}); onDone(); onClose(); }
  };
  return (
    <Modal open onClose={onClose} title={`Enter results — ${order.number}`} size="lg"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!Object.values(vals).some(Boolean)} onClick={submit}>Save results</Button></>}>
      <p className="mb-4 text-sm text-ink-500">{fullName(order.patient)} · {order.patient?.mrn}. The order completes — and the patient is billed — once every test has a result.</p>
      <div className="space-y-3">
        {pending.map((t) => (
          <div key={t._id} className="grid items-end gap-3 rounded-xl border border-ink-100 p-3 sm:grid-cols-6">
            <div className="sm:col-span-2"><p className="font-semibold">{t.name}</p><p className="text-xs text-ink-500">Ref: {t.refText || (t.refMin !== undefined || t.refMax !== undefined ? `${t.refMin ?? '–'} – ${t.refMax ?? '–'} ${t.unit || ''}` : '—')}</p></div>
            <Input className="sm:col-span-2" label={`Result${t.unit ? ` (${t.unit})` : ''}`} value={vals[t.test] || ''} onChange={(e) => setVals((v) => ({ ...v, [t.test]: e.target.value }))} />
            <Input className="sm:col-span-2" label="Remarks" value={remarks[t.test] || ''} onChange={(e) => setRemarks((v) => ({ ...v, [t.test]: e.target.value }))} />
          </div>))}
        {order.tests.filter((t) => t.result).length > 0 && <p className="text-xs text-ink-500">Already recorded: {order.tests.filter((t) => t.result).map((t) => `${t.name} = ${t.result}`).join(', ')}</p>}
      </div>
    </Modal>
  );
}

function CatalogModal({ open, onClose, onDone }) {
  const blank = { code: '', name: '', category: '', sampleType: 'Blood', unit: '', refMin: '', refMax: '', refText: '', price: '' };
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const body = { code: f.code, name: f.name, price: Number(f.price), sampleType: f.sampleType };
    ['category', 'unit', 'refText'].forEach((k) => f[k] && (body[k] = f[k]));
    ['refMin', 'refMax'].forEach((k) => f[k] !== '' && (body[k] = Number(f[k])));
    const res = await act(() => api.post('/lab/tests', body), 'Test added to catalogue');
    setBusy(false);
    if (res) { setF(blank); onDone(); onClose(); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Add lab test">
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Input label="Code *" value={f.code} onChange={set('code')} required /><Input label="Name *" value={f.name} onChange={set('name')} required />
        <Input label="Category" value={f.category} onChange={set('category')} /><Input label="Sample type" value={f.sampleType} onChange={set('sampleType')} />
        <Input label="Unit" value={f.unit} onChange={set('unit')} /><Input label="Price (₹) *" type="number" min="0" step="0.01" value={f.price} onChange={set('price')} required />
        <Input label="Reference min" type="number" step="any" value={f.refMin} onChange={set('refMin')} /><Input label="Reference max" type="number" step="any" value={f.refMax} onChange={set('refMax')} />
        <Input className="sm:col-span-2" label="Reference text (non-numeric)" value={f.refText} onChange={set('refText')} />
        <div className="flex justify-end gap-2 sm:col-span-2"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>Add test</Button></div>
      </form>
    </Modal>
  );
}

export default function Lab() {
  const { can, role } = useAuth();
  const [tab, setTab] = useState('orders');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [entering, setEntering] = useState(null);
  const [addTest, setAddTest] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const orders = useFetch(tab === 'orders' ? '/lab/orders' : null, { status: status || undefined, page, limit: 10 });
  const catalog = useFetch(tab === 'catalog' ? '/lab/tests' : null);

  const collect = async (o) => {
    setBusyId(o._id);
    await act(() => api.post(`/lab/orders/${o._id}/collect`), 'Sample collected');
    setBusyId(null);
    orders.reload();
  };
  const cancel = async (o) => {
    setBusyId(o._id);
    await act(() => api.post(`/lab/orders/${o._id}/cancel`), 'Order cancelled');
    setBusyId(null);
    orders.reload();
  };

  return (
    <>
      <PageHeader title="Laboratory" subtitle={role === 'patient' ? 'Your test reports' : 'Orders, sample collection and results'}>
        {tab === 'catalog' && can('lab:write') && <Button onClick={() => setAddTest(true)}><Plus className="h-4 w-4" />Add test</Button>}
      </PageHeader>
      {role !== 'patient' && <Tabs value={tab} onChange={setTab} tabs={[{ value: 'orders', label: 'Orders' }, { value: 'catalog', label: 'Test catalogue' }]} />}

      {tab === 'orders' ? (
        <>
          <div className="mb-4 w-52"><Select placeholder="All statuses" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} options={['ordered', 'sample_collected', 'completed', 'cancelled']} /></div>
          {orders.loading && !orders.data ? <PageLoader /> : orders.error ? <ErrorBox message={orders.error} onRetry={orders.reload} /> : orders.data.items.length === 0 ? <Card><Empty text="No lab orders" /></Card> : (
            <div className="space-y-3">
              {orders.data.items.map((o) => (
                <Card key={o._id} className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p><span className="font-mono text-sm font-bold text-brand-700">{o.number}</span> <span className="ml-1 font-semibold">{fullName(o.patient)}</span> <span className="text-xs text-ink-500">{o.patient?.mrn}</span></p>
                      <p className="text-xs text-ink-500">{fmtDateTime(o.createdAt)}{o.orderedBy ? ` · ordered by ${o.orderedBy.name}` : ''}</p>
                      {o.clinicalNotes && <p className="mt-1 text-xs italic text-ink-500">{o.clinicalNotes}</p>}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={o.priority} /><StatusBadge status={o.status} />
                      {o.status === 'ordered' && can('lab:collect') && <Button size="sm" variant="secondary" loading={busyId === o._id} onClick={() => collect(o)}><TestTube2 className="h-3.5 w-3.5" />Collect sample</Button>}
                      {o.status === 'sample_collected' && can('lab:write') && <Button size="sm" onClick={() => setEntering(o)}>Enter results</Button>}
                      {o.status === 'ordered' && can('lab:write', 'lab:order') && role !== 'patient' && <Button size="sm" variant="ghost" onClick={() => cancel(o)}>Cancel</Button>}
                    </div>
                  </div>
                  <div className="mt-3 overflow-x-auto"><table className="min-w-full text-sm"><tbody className="divide-y divide-ink-100">
                    {o.tests.map((t) => (
                      <tr key={t._id}><td className="py-1.5 pr-4 font-medium">{t.name}</td>
                        <td className="py-1.5 pr-4">{t.result ? <b>{t.result} <span className="font-normal text-ink-400">{t.unit}</span></b> : <span className="text-xs text-ink-400">Pending</span>}</td>
                        <td className="py-1.5 pr-4 text-xs text-ink-500">{t.refText || (t.refMin !== undefined || t.refMax !== undefined ? `${t.refMin ?? '–'} – ${t.refMax ?? '–'}` : '')}</td>
                        <td className="py-1.5">{t.flag && <StatusBadge status={t.flag} />}</td></tr>))}
                  </tbody></table></div>
                </Card>))}
              <Card><Pagination page={orders.data.page} pages={orders.data.pages} total={orders.data.total} onPage={setPage} /></Card>
            </div>)}
        </>
      ) : (
        <Card>{catalog.loading ? <PageLoader /> : catalog.error ? <ErrorBox message={catalog.error} onRetry={catalog.reload} /> : (
          <div className="overflow-x-auto"><table className="min-w-full divide-y divide-ink-100"><thead className="bg-ink-50/70"><tr>{['Code', 'Test', 'Category', 'Sample', 'Reference', 'Price'].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-ink-100">{catalog.data.map((t) => <tr key={t._id}><td className="td font-mono text-xs font-semibold">{t.code}</td><td className="td font-medium text-ink-900">{t.name}</td><td className="td">{t.category}</td><td className="td">{t.sampleType}</td><td className="td">{t.refText || (t.refMin !== undefined || t.refMax !== undefined ? `${t.refMin ?? '–'} – ${t.refMax ?? '–'} ${t.unit || ''}` : '—')}</td><td className="td">{money(t.price)}</td></tr>)}</tbody></table></div>)}</Card>
      )}

      <ResultsModal order={entering} onClose={() => setEntering(null)} onDone={orders.reload} />
      <CatalogModal open={addTest} onClose={() => setAddTest(false)} onDone={catalog.reload} />
    </>
  );
}
