import { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import api from '../lib/api';
import { fullName, fmtTime, todayISO } from '../lib/format';
import { Field, Spinner, useDebounce, useFetch } from './ui';

/** Search-as-you-type patient selector. value = patient object | null */
export function PatientPicker({ value, onChange, label = 'Patient' }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const dq = useDebounce(q);
  const box = useRef(null);

  useEffect(() => {
    if (!dq || dq.length < 2) { setResults([]); return; }
    let live = true;
    setBusy(true);
    api.get('/patients', { params: { q: dq, limit: 8 } })
      .then((r) => live && setResults(r.data.data.items))
      .catch(() => live && setResults([]))
      .finally(() => live && setBusy(false));
    return () => { live = false; };
  }, [dq]);

  useEffect(() => {
    const close = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  if (value) {
    return (
      <Field label={label}>
        <div className="flex items-center justify-between rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm">
          <span><b>{fullName(value)}</b> <span className="text-ink-500">· {value.mrn}</span></span>
          <button type="button" onClick={() => onChange(null)} className="text-ink-400 hover:text-ink-700" aria-label="Clear patient"><X className="h-4 w-4" /></button>
        </div>
      </Field>
    );
  }
  return (
    <div ref={box} className="relative">
      <Field label={label}>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-400" />
          <input className="input pl-9" placeholder="Search by name, MRN or phone…" value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} />
          {busy && <Spinner className="absolute right-3 top-2.5 h-4 w-4" />}
        </div>
      </Field>
      {open && q.length >= 2 && (
        <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-ink-200 bg-white py-1 shadow-lg">
          {results.length === 0 && !busy && <li className="px-3 py-2 text-sm text-ink-400">No patients found</li>}
          {results.map((p) => (
            <li key={p._id}>
              <button type="button" className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-brand-50"
                onClick={() => { onChange(p); setQ(''); setOpen(false); }}>
                <span className="font-medium">{fullName(p)}</span><span className="text-xs text-ink-500">{p.mrn} · {p.phone}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Doctor select + date + slot grid. onChange({doctor, start}) */
export function SlotPicker({ doctorId, date, start, onDoctor, onDate, onStart, lockDoctor }) {
  const doctors = useFetch('/users/doctors');
  const slots = useFetch(doctorId && date ? '/appointments/slots' : null, { doctor: doctorId, date });

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Doctor">
          <select className="input" value={doctorId || ''} disabled={lockDoctor} onChange={(e) => { onDoctor(e.target.value); onStart(''); }}>
            <option value="">Select doctor…</option>
            {(doctors.data || []).map((d) => <option key={d._id} value={d._id}>{d.name} — {d.specialization || 'General'}</option>)}
          </select>
        </Field>
        <Field label="Date">
          <input type="date" className="input" min={todayISO()} value={date} onChange={(e) => { onDate(e.target.value); onStart(''); }} />
        </Field>
      </div>
      {doctorId && date && (
        <div>
          <span className="label">Available slots</span>
          {slots.loading ? <Spinner /> : slots.data?.slots?.length ? (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {slots.data.slots.map((s) => (
                <button type="button" key={s.start} disabled={!s.available} onClick={() => onStart(s.start)}
                  className={`rounded-lg border px-2 py-1.5 text-sm font-medium transition ${start === s.start ? 'border-brand-600 bg-brand-600 text-white' : s.available ? 'border-ink-200 bg-white hover:border-brand-400 hover:bg-brand-50' : 'cursor-not-allowed border-ink-100 bg-ink-50 text-ink-300 line-through'}`}>
                  {fmtTime(s.start)}
                </button>
              ))}
            </div>
          ) : <p className="text-sm text-ink-500">{slots.data?.message || 'No slots on this day.'}</p>}
        </div>
      )}
    </div>
  );
}
