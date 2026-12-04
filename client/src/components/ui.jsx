import { useCallback, useEffect, useRef, useState } from 'react';
import { X, Loader2, ChevronLeft, ChevronRight, Inbox } from 'lucide-react';
import toast from 'react-hot-toast';
import api, { errorMessage } from '../lib/api';
import { title } from '../lib/format';

/* ------------------------------- hooks -------------------------------- */
export function useDebounce(value, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** GET helper with loading/error state and manual reload. `url` null => skip. */
export function useFetch(url, params) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(Boolean(url));
  const [error, setError] = useState(null);
  const key = url ? url + JSON.stringify(params || {}) : null;

  const load = useCallback(async () => {
    if (!url) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.get(url, { params });
      setData(res.data.data);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => { load(); }, [load]);
  // A URL that has just become active (e.g. a tab was opened) has no data yet and its effect has not
  // run, so `loading` state is still stale-false for that first render. Treat "wanted but nothing
  // yet" as loading so callers never read `data.*` while it is null.
  const pending = Boolean(url) && data === null && !error;
  return { data, loading: loading || pending, error, reload: load, setData };
}

/** Run a mutation with toast feedback. Returns the response data or null on failure. */
export async function act(promiseFn, success) {
  try {
    const res = await promiseFn();
    if (success) toast.success(success);
    return res.data;
  } catch (e) {
    toast.error(errorMessage(e));
    return null;
  }
}

/* ------------------------------ primitives ----------------------------- */
export const Spinner = ({ className = '' }) => <Loader2 className={`h-5 w-5 animate-spin text-brand-600 ${className}`} />;

export const PageLoader = () => (
  <div className="flex h-64 items-center justify-center"><Spinner className="h-7 w-7" /></div>
);

export const ErrorBox = ({ message, onRetry }) => (
  <div className="card flex items-center justify-between gap-4 border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
    <span>{message}</span>
    {onRetry && <button className="btn-secondary btn-sm" onClick={onRetry}>Retry</button>}
  </div>
);

export const Empty = ({ text = 'Nothing to show yet', children }) => (
  <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center text-ink-400">
    <Inbox className="h-8 w-8" />
    <p className="text-sm">{text}</p>
    {children}
  </div>
);

export function PageHeader({ title: t, subtitle, children }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink-900">{t}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-ink-500">{subtitle}</p>}
      </div>
      <div className="no-print flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

const TONES = {
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-600/15',
  amber: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  red: 'bg-rose-50 text-rose-700 ring-rose-600/15',
  blue: 'bg-sky-50 text-sky-700 ring-sky-600/15',
  gray: 'bg-ink-100 text-ink-600 ring-ink-500/10',
  teal: 'bg-brand-50 text-brand-700 ring-brand-600/15',
  violet: 'bg-violet-50 text-violet-700 ring-violet-600/15',
};
export const Badge = ({ tone = 'gray', children }) => (
  <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${TONES[tone]}`}>{children}</span>
);

const STATUS_TONE = {
  scheduled: 'blue', checked_in: 'teal', in_progress: 'amber', completed: 'green', cancelled: 'gray', no_show: 'red',
  pending: 'amber', dispensed: 'green', ordered: 'blue', sample_collected: 'amber',
  unpaid: 'red', partial: 'amber', paid: 'green', void: 'gray', admitted: 'amber', discharged: 'green',
  available: 'green', occupied: 'red', maintenance: 'gray', normal: 'green', low: 'amber', high: 'red',
  urgent: 'amber', stat: 'red', routine: 'gray',
};
export const StatusBadge = ({ status }) => <Badge tone={STATUS_TONE[status] || 'gray'}>{title(status)}</Badge>;

export const Card = ({ className = '', children }) => <div className={`card ${className}`}>{children}</div>;

export function Stat({ label, value, icon: Icon, tone = 'teal', hint }) {
  const bg = { teal: 'bg-brand-50 text-brand-700', amber: 'bg-amber-50 text-amber-700', rose: 'bg-rose-50 text-rose-700', sky: 'bg-sky-50 text-sky-700', violet: 'bg-violet-50 text-violet-700' }[tone];
  return (
    <Card className="flex items-center gap-4 p-4">
      {Icon && <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${bg}`}><Icon className="h-5 w-5" /></div>}
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">{label}</p>
        <p className="truncate text-2xl font-extrabold text-ink-900">{value}</p>
        {hint && <p className="text-xs text-ink-400">{hint}</p>}
      </div>
    </Card>
  );
}

/* -------------------------------- forms ------------------------------- */
export function Field({ label, error, children, className = '', hint }) {
  return (
    <label className={`block ${className}`}>
      {label && <span className="label">{label}</span>}
      {children}
      {hint && <span className="mt-1 block text-xs text-ink-400">{hint}</span>}
      {error && <span className="mt-1 block text-xs text-rose-600">{error}</span>}
    </label>
  );
}

export const Input = ({ label, error, hint, className, ...props }) => (
  <Field label={label} error={error} hint={hint} className={className}><input className="input" {...props} /></Field>
);

export const Select = ({ label, error, options = [], placeholder, className, ...props }) => (
  <Field label={label} error={error} className={className}>
    <select className="input" {...props}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => (typeof o === 'string' ? <option key={o} value={o}>{title(o)}</option> : <option key={o.value} value={o.value}>{o.label}</option>))}
    </select>
  </Field>
);

export const Textarea = ({ label, error, className, ...props }) => (
  <Field label={label} error={error} className={className}><textarea rows={3} className="input" {...props} /></Field>
);

// Literal class names so Tailwind's scanner keeps them (dynamic `btn-${variant}` would be purged)
const BUTTON_VARIANTS = { primary: 'btn-primary', secondary: 'btn-secondary', danger: 'btn-danger', ghost: 'btn-ghost' };

export function Button({ loading, children, variant = 'primary', size, className = '', ...props }) {
  return (
    <button className={`${BUTTON_VARIANTS[variant]} ${size === 'sm' ? 'btn-sm' : ''} ${className}`} disabled={loading || props.disabled} {...props}>
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

/* -------------------------------- overlays ---------------------------- */
export function Modal({ open, onClose, title: t, children, size = 'md', footer }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [open, onClose]);
  if (!open) return null;
  const width = { sm: 'max-w-md', md: 'max-w-2xl', lg: 'max-w-4xl' }[size];
  return (
    <div className="no-print fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink-900/50 p-4 backdrop-blur-sm sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={t} className={`card my-8 w-full ${width} animate-[fadeIn_.15s_ease-out]`}>
        <div className="flex items-center justify-between border-b border-ink-100 px-5 py-3.5">
          <h2 className="text-base font-bold text-ink-900">{t}</h2>
          <button className="rounded-lg p-1 text-ink-400 hover:bg-ink-100 hover:text-ink-700" onClick={onClose} aria-label="Close"><X className="h-5 w-5" /></button>
        </div>
        <div className="p-5">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-ink-100 bg-ink-50/60 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmModal({ open, onClose, onConfirm, title: t, message, confirmLabel = 'Confirm', danger, loading }) {
  return (
    <Modal open={open} onClose={onClose} title={t} size="sm"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant={danger ? 'danger' : 'primary'} loading={loading} onClick={onConfirm}>{confirmLabel}</Button></>}>
      <p className="text-sm text-ink-600">{message}</p>
    </Modal>
  );
}

/* --------------------------------- table ------------------------------ */
export function Table({ columns, rows, empty, onRowClick, rowKey = '_id' }) {
  if (!rows?.length) return <Empty text={empty} />;
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full divide-y divide-ink-100">
        <thead className="bg-ink-50/70">
          <tr>{columns.map((c) => <th key={c.key || c.header} className={`th ${c.className || ''}`}>{c.header}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-ink-100">
          {rows.map((r, i) => (
            <tr key={r[rowKey] ?? i} className={onRowClick ? 'cursor-pointer transition hover:bg-brand-50/40' : ''} onClick={onRowClick ? () => onRowClick(r) : undefined}>
              {columns.map((c) => <td key={c.key || c.header} className={`td ${c.tdClassName || ''}`}>{c.render ? c.render(r) : r[c.key]}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pagination({ page, pages, total, onPage }) {
  if (!pages || pages <= 1) return total !== undefined ? <p className="px-4 py-3 text-xs text-ink-400">{total} record{total === 1 ? '' : 's'}</p> : null;
  return (
    <div className="flex items-center justify-between border-t border-ink-100 px-4 py-3 text-sm">
      <span className="text-xs text-ink-500">{total} records · page {page} of {pages}</span>
      <div className="flex gap-1">
        <button className="btn-secondary btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></button>
        <button className="btn-secondary btn-sm" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4" /></button>
      </div>
    </div>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="no-print mb-4 flex gap-1 overflow-x-auto border-b border-ink-200">
      {tabs.map((t) => (
        <button key={t.value} onClick={() => onChange(t.value)}
          className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition ${value === t.value ? 'border-brand-600 text-brand-700' : 'border-transparent text-ink-500 hover:text-ink-800'}`}>
          {t.label}{t.count !== undefined && <span className="ml-1.5 rounded-full bg-ink-100 px-1.5 text-xs text-ink-600">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export const KV = ({ label, children }) => (
  <div><dt className="text-xs font-semibold uppercase tracking-wide text-ink-400">{label}</dt><dd className="mt-0.5 text-sm text-ink-800">{children || '—'}</dd></div>
);
