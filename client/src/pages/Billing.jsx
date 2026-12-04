import { useState } from 'react';
import { Plus, Printer, Trash2 } from 'lucide-react';
import api from '../lib/api';
import { useAuth } from '../lib/auth';
import { fmtDate, fmtDateTime, fullName, money, title } from '../lib/format';
import { Button, Card, ErrorBox, Input, KV, Modal, PageHeader, PageLoader, Pagination, Select, StatusBadge, Table, Textarea, act, useFetch } from '../components/ui';
import { PatientPicker } from '../components/pickers';

const CATEGORIES = ['consultation', 'pharmacy', 'laboratory', 'bed', 'procedure', 'other'];
const METHODS = ['cash', 'card', 'upi', 'insurance', 'bank_transfer'];

function NewInvoiceModal({ open, onClose, onDone }) {
  const blank = { description: '', category: 'procedure', quantity: 1, unitPrice: '' };
  const [patient, setPatient] = useState(null);
  const [items, setItems] = useState([{ ...blank }]);
  const [tax, setTax] = useState(0);
  const [busy, setBusy] = useState(false);
  const upd = (i, k, v) => setItems((a) => a.map((it, j) => (j === i ? { ...it, [k]: v } : it)));
  const sub = items.reduce((s, i) => s + (Number(i.quantity) || 0) * (Number(i.unitPrice) || 0), 0);
  const valid = patient && items.every((i) => i.description.trim() && Number(i.quantity) > 0 && i.unitPrice !== '' && Number(i.unitPrice) >= 0);

  const submit = async () => {
    setBusy(true);
    const res = await act(() => api.post('/billing/invoices', { patient: patient._id, taxPercent: Number(tax) || 0, items: items.map((i) => ({ ...i, quantity: Number(i.quantity), unitPrice: Number(i.unitPrice) })) }), 'Invoice created');
    setBusy(false);
    if (res) { setPatient(null); setItems([{ ...blank }]); setTax(0); onDone(); onClose(); }
  };
  return (
    <Modal open={open} onClose={onClose} title="New invoice" size="lg"
      footer={<><span className="mr-auto self-center text-sm text-ink-500">Subtotal {money(sub)}</span><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!valid} onClick={submit}>Create invoice</Button></>}>
      <div className="space-y-4">
        <PatientPicker value={patient} onChange={setPatient} />
        {items.map((it, i) => (
          <div key={i} className="grid items-end gap-3 sm:grid-cols-12">
            <Input className="sm:col-span-5" label={i === 0 ? 'Description' : undefined} placeholder="Description" value={it.description} onChange={(e) => upd(i, 'description', e.target.value)} />
            <Select className="sm:col-span-3" label={i === 0 ? 'Category' : undefined} value={it.category} onChange={(e) => upd(i, 'category', e.target.value)} options={CATEGORIES} />
            <Input className="sm:col-span-1" label={i === 0 ? 'Qty' : undefined} type="number" min="0.01" step="any" value={it.quantity} onChange={(e) => upd(i, 'quantity', e.target.value)} />
            <Input className="sm:col-span-2" label={i === 0 ? 'Unit price' : undefined} type="number" min="0" step="0.01" value={it.unitPrice} onChange={(e) => upd(i, 'unitPrice', e.target.value)} />
            <div className="sm:col-span-1">{items.length > 1 && <Button variant="ghost" size="sm" aria-label="Remove line" onClick={() => setItems((a) => a.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>}</div>
          </div>))}
        <div className="flex items-end justify-between"><Button variant="secondary" size="sm" onClick={() => setItems((a) => [...a, { ...blank }])}><Plus className="h-4 w-4" />Add line</Button><Input label="Tax %" type="number" min="0" max="100" value={tax} onChange={(e) => setTax(e.target.value)} className="w-28" /></div>
      </div>
    </Modal>
  );
}

function InvoiceModal({ id, onClose, onChanged }) {
  const { can, role } = useAuth();
  const { data: inv, loading, error, reload } = useFetch(id ? `/billing/invoices/${id}` : null);
  const [pay, setPay] = useState({ amount: '', method: 'cash', reference: '' });
  const [discount, setDiscount] = useState('');
  const [voidReason, setVoidReason] = useState('');
  const [mode, setMode] = useState(null); // 'pay' | 'discount' | 'void'
  const [busy, setBusy] = useState(false);

  const run = async (fn, msg) => {
    setBusy(true);
    const res = await act(fn, msg);
    setBusy(false);
    if (res) { setMode(null); reload(); onChanged(); }
  };

  const open = inv && ['unpaid', 'partial'].includes(inv.status);
  const w = can('billing:write');
  return (
    <Modal open={Boolean(id)} onClose={() => { setMode(null); onClose(); }} title={inv ? `Invoice ${inv.number}` : 'Invoice'} size="lg">
      {loading && !inv ? <PageLoader /> : error ? <ErrorBox message={error} onRetry={reload} /> : inv && (
        <div className="print-area space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div><p className="text-lg font-extrabold">MediCore Hospital</p><p className="text-xs text-ink-500">Tax invoice</p></div>
            <div className="text-right text-sm"><p className="font-mono font-bold text-brand-700">{inv.number}</p><p className="text-xs text-ink-500">{fmtDateTime(inv.createdAt)}</p><div className="mt-1"><StatusBadge status={inv.status} /></div></div>
          </div>
          <dl className="grid grid-cols-2 gap-4 rounded-xl bg-ink-50 p-4 sm:grid-cols-3"><KV label="Patient">{fullName(inv.patient)}</KV><KV label="MRN">{inv.patient?.mrn}</KV><KV label="Phone">{inv.patient?.phone}</KV></dl>

          <div className="overflow-x-auto"><table className="min-w-full text-sm"><thead><tr className="border-b border-ink-200 text-left text-xs uppercase text-ink-500"><th className="py-2">Description</th><th>Category</th><th className="text-right">Qty</th><th className="text-right">Rate</th><th className="text-right">Amount</th></tr></thead>
            <tbody className="divide-y divide-ink-100">{inv.items.map((i) => <tr key={i._id}><td className="py-2 font-medium">{i.description}</td><td className="text-ink-500">{title(i.category)}</td><td className="text-right">{i.quantity}</td><td className="text-right">{money(i.unitPrice)}</td><td className="text-right font-semibold">{money(i.amount)}</td></tr>)}</tbody></table></div>

          <div className="ml-auto w-full max-w-xs space-y-1 text-sm">
            <div className="flex justify-between"><span className="text-ink-500">Subtotal</span><span>{money(inv.subtotal)}</span></div>
            {inv.discount > 0 && <div className="flex justify-between"><span className="text-ink-500">Discount</span><span>− {money(inv.discount)}</span></div>}
            {inv.taxPercent > 0 && <div className="flex justify-between"><span className="text-ink-500">Tax ({inv.taxPercent}%)</span><span>{money(inv.taxAmount)}</span></div>}
            <div className="flex justify-between border-t border-ink-200 pt-2 text-base font-extrabold"><span>Total</span><span>{money(inv.total)}</span></div>
            <div className="flex justify-between"><span className="text-ink-500">Paid</span><span className="text-emerald-700">{money(inv.paid)}</span></div>
            <div className="flex justify-between font-bold"><span>Balance due</span><span className={inv.balance > 0 ? 'text-rose-600' : ''}>{money(inv.balance)}</span></div>
          </div>

          {inv.payments.length > 0 && (
            <div><h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-500">Payments</h4>
              <ul className="divide-y divide-ink-100 rounded-xl border border-ink-100 text-sm">{inv.payments.map((p) => <li key={p._id} className="flex flex-wrap justify-between gap-2 px-3 py-2"><span>{fmtDateTime(p.at)} · {title(p.method)}{p.reference ? ` · ${p.reference}` : ''}{p.receivedBy ? ` · ${p.receivedBy.name}` : ''}</span><b>{money(p.amount)}</b></li>)}</ul></div>)}
          {inv.status === 'void' && <p className="rounded-lg bg-ink-100 p-3 text-sm">Voided: {inv.voidReason}</p>}

          <div className="no-print">
            {mode === 'pay' && (
              <div className="grid items-end gap-3 rounded-xl border border-brand-200 bg-brand-50/50 p-4 sm:grid-cols-4">
                <Input label="Amount" type="number" min="0.01" step="0.01" max={inv.balance} value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} hint={`Max ${money(inv.balance)}`} />
                <Select label="Method" value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })} options={METHODS} />
                <Input label="Reference" value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} placeholder={pay.method === 'cash' ? 'optional' : 'required'} />
                <div className="flex gap-2"><Button variant="secondary" onClick={() => setMode(null)}>Cancel</Button>
                  <Button loading={busy} disabled={!Number(pay.amount) || (pay.method !== 'cash' && pay.method !== 'insurance' && !pay.reference)}
                    onClick={() => run(() => api.post(`/billing/invoices/${id}/payments`, { amount: Number(pay.amount), method: pay.method, ...(pay.reference ? { reference: pay.reference } : {}) }), 'Payment recorded')}>Record</Button></div>
              </div>)}
            {mode === 'discount' && (
              <div className="grid items-end gap-3 rounded-xl border border-amber-200 bg-amber-50/50 p-4 sm:grid-cols-3">
                <Input label="Discount amount (₹)" type="number" min="0" step="0.01" value={discount} onChange={(e) => setDiscount(e.target.value)} hint={['admin', 'accountant'].includes(role) ? 'Any amount up to subtotal' : 'Above 20% needs accountant approval'} />
                <div className="flex gap-2 sm:col-span-2"><Button variant="secondary" onClick={() => setMode(null)}>Cancel</Button><Button loading={busy} disabled={discount === ''} onClick={() => run(() => api.patch(`/billing/invoices/${id}/adjustments`, { discount: Number(discount) }), 'Discount applied')}>Apply</Button></div>
              </div>)}
            {mode === 'void' && (
              <div className="space-y-3 rounded-xl border border-rose-200 bg-rose-50/50 p-4">
                <Textarea label="Reason for voiding *" rows={2} value={voidReason} onChange={(e) => setVoidReason(e.target.value)} />
                <div className="flex gap-2"><Button variant="secondary" onClick={() => setMode(null)}>Cancel</Button><Button variant="danger" loading={busy} disabled={voidReason.trim().length < 3} onClick={() => run(() => api.post(`/billing/invoices/${id}/void`, { reason: voidReason }), 'Invoice voided')}>Void invoice</Button></div>
              </div>)}
            {!mode && (
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="secondary" onClick={() => window.print()}><Printer className="h-4 w-4" />Print</Button>
                {open && w && <Button variant="secondary" onClick={() => { setDiscount(inv.discount || ''); setMode('discount'); }}>Discount</Button>}
                {open && can('billing:void') && inv.payments.length === 0 && <Button variant="ghost" onClick={() => setMode('void')}>Void</Button>}
                {open && w && <Button onClick={() => { setPay({ amount: inv.balance, method: 'cash', reference: '' }); setMode('pay'); }}>Record payment</Button>}
              </div>)}
          </div>
        </div>
      )}
    </Modal>
  );
}

export default function Billing() {
  const { can, role } = useAuth();
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState(null);
  const [create, setCreate] = useState(false);
  const { data, loading, error, reload } = useFetch('/billing/invoices', { status: status || undefined, page, limit: 15 });
  const cat = useFetch(can('reports:read') ? '/dashboard/revenue-by-category' : null);

  return (
    <>
      <PageHeader title="Billing" subtitle={role === 'patient' ? 'Your invoices and payments' : 'Invoices, payments and collections'}>
        {can('billing:write') && <Button onClick={() => setCreate(true)}><Plus className="h-4 w-4" />New invoice</Button>}
      </PageHeader>

      {cat.data?.length > 0 && (
        <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {cat.data.map((c) => <Card key={c.category} className="p-3"><p className="text-xs font-semibold uppercase text-ink-500">{title(c.category)}</p><p className="text-lg font-extrabold">{money(c.total)}</p><p className="text-[11px] text-ink-400">last 30 days</p></Card>)}
        </div>)}

      <Card>
        <div className="border-b border-ink-100 p-4"><Select placeholder="All statuses" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} options={['unpaid', 'partial', 'paid', 'void']} className="w-48" /></div>
        {loading && !data ? <PageLoader /> : error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : (
          <>
            <Table rows={data.items} empty="No invoices found" onRowClick={(i) => setOpenId(i._id)}
              columns={[
                { header: 'Invoice', render: (i) => <span className="font-mono text-xs font-semibold text-brand-700">{i.number}</span> },
                { header: 'Patient', render: (i) => <div><p className="font-medium">{fullName(i.patient)}</p><p className="text-xs text-ink-500">{i.patient?.mrn}</p></div> },
                { header: 'Date', render: (i) => fmtDate(i.createdAt) },
                { header: 'Total', render: (i) => <b>{money(i.total)}</b> },
                { header: 'Balance', render: (i) => <span className={i.balance > 0 && i.status !== 'void' ? 'font-semibold text-rose-600' : 'text-ink-400'}>{money(i.balance)}</span> },
                { header: 'Status', render: (i) => <StatusBadge status={i.status} /> },
              ]} />
            <Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} />
          </>)}
      </Card>

      <InvoiceModal id={openId} onClose={() => setOpenId(null)} onChanged={reload} />
      <NewInvoiceModal open={create} onClose={() => setCreate(false)} onDone={reload} />
    </>
  );
}
