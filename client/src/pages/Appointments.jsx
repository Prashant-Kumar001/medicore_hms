import { useState } from 'react';
import { CalendarPlus, CheckCircle2, LogIn, PlayCircle, UserX, XCircle } from 'lucide-react';
import api from '../lib/api';
import { useAuth } from '../lib/auth';
import { fmtTime, fullName, todayISO, fmtDate } from '../lib/format';
import { Button, Card, ConfirmModal, ErrorBox, Field, Input, Modal, PageHeader, PageLoader, Pagination, Select, StatusBadge, Table, act, useFetch } from '../components/ui';
import { PatientPicker, SlotPicker } from '../components/pickers';

function BookModal({ open, onClose, onDone, selfBooking, reschedule }) {
  const [patient, setPatient] = useState(null);
  const [doctor, setDoctor] = useState(reschedule?.doctor?._id || '');
  const [date, setDate] = useState(todayISO());
  const [start, setStart] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    const res = reschedule
      ? await act(() => api.patch(`/appointments/${reschedule._id}/reschedule`, { start }), 'Appointment rescheduled')
      : await act(() => api.post('/appointments', { ...(selfBooking ? {} : { patient: patient._id }), doctor, start, reason: reason || undefined }), 'Appointment booked');
    setBusy(false);
    if (res) { onDone(); onClose(); setStart(''); setReason(''); setPatient(null); }
  };

  const ready = start && doctor && (selfBooking || reschedule || patient);
  return (
    <Modal open={open} onClose={onClose} title={reschedule ? 'Reschedule appointment' : 'Book appointment'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={busy} disabled={!ready}>{reschedule ? 'Reschedule' : 'Confirm booking'}</Button></>}>
      <div className="space-y-4">
        {!selfBooking && !reschedule && <PatientPicker value={patient} onChange={setPatient} />}
        <SlotPicker doctorId={doctor} date={date} start={start} onDoctor={setDoctor} onDate={setDate} onStart={setStart} lockDoctor={Boolean(reschedule)} />
        {!reschedule && <Input label="Reason for visit" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="e.g. Fever for 3 days" />}
      </div>
    </Modal>
  );
}

export default function Appointments() {
  const { can, role } = useAuth();
  const [date, setDate] = useState(role === 'patient' ? '' : todayISO());
  const [status, setStatus] = useState('');
  const [doctor, setDoctor] = useState('');
  const [page, setPage] = useState(1);
  const [book, setBook] = useState(false);
  const [resched, setResched] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const doctors = useFetch(role === 'patient' || role === 'doctor' ? null : '/users/doctors');
  const { data, loading, error, reload } = useFetch('/appointments', { date: date || undefined, status: status || undefined, doctor: doctor || undefined, page, limit: 15 });

  const setState = async (id, newStatus, extra) => {
    setBusyId(id);
    await act(() => api.patch(`/appointments/${id}/status`, { status: newStatus, ...extra }), 'Appointment updated');
    setBusyId(null);
    setCancelTarget(null);
    reload();
  };

  const canClinical = role === 'doctor' || role === 'admin';
  const canBook = can('appointments:write', 'appointments:book');

  const actions = (a) => {
    const btn = (label, Icon, newStatus, variant = 'secondary') => (
      <Button size="sm" variant={variant} disabled={busyId === a._id} onClick={() => (newStatus === 'cancelled' ? setCancelTarget(a) : setState(a._id, newStatus))}><Icon className="h-3.5 w-3.5" />{label}</Button>
    );
    const out = [];
    if (role !== 'patient') {
      if (a.status === 'scheduled') out.push(btn('Check in', LogIn, 'checked_in'));
      if (canClinical && ['scheduled', 'checked_in'].includes(a.status)) out.push(btn('Start', PlayCircle, 'in_progress'));
      if (canClinical && a.status === 'in_progress') out.push(btn('Complete', CheckCircle2, 'completed', 'primary'));
      if (['scheduled', 'checked_in'].includes(a.status)) out.push(btn('No-show', UserX, 'no_show'));
      if (can('appointments:write') && ['scheduled', 'checked_in'].includes(a.status) && role !== 'doctor') out.push(<Button key="rs" size="sm" variant="secondary" onClick={() => setResched(a)}>Reschedule</Button>);
    }
    if (['scheduled', 'checked_in'].includes(a.status) && (role !== 'doctor')) out.push(btn('Cancel', XCircle, 'cancelled', 'ghost'));
    return <div className="flex flex-wrap gap-1.5">{out.map((o, i) => <span key={i}>{o}</span>)}</div>;
  };

  return (
    <>
      <PageHeader title="Appointments" subtitle={role === 'patient' ? 'Your upcoming and past visits' : 'Daily schedule and patient flow'}>
        {canBook && <Button onClick={() => setBook(true)}><CalendarPlus className="h-4 w-4" />Book appointment</Button>}
      </PageHeader>

      <Card>
        <div className="flex flex-wrap items-end gap-3 border-b border-ink-100 p-4">
          <Input label="Date" type="date" value={date} onChange={(e) => { setDate(e.target.value); setPage(1); }} className="w-44" />
          {role !== 'patient' && role !== 'doctor' && (
            <Select label="Doctor" placeholder="All doctors" value={doctor} onChange={(e) => { setDoctor(e.target.value); setPage(1); }} className="w-56" options={(doctors.data || []).map((d) => ({ value: d._id, label: d.name }))} />
          )}
          <Select label="Status" placeholder="All statuses" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="w-44" options={['scheduled', 'checked_in', 'in_progress', 'completed', 'cancelled', 'no_show']} />
          {date && <Button variant="ghost" onClick={() => setDate('')}>All dates</Button>}
        </div>
        {loading && !data ? <PageLoader /> : error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : (
          <>
            <Table rows={data.items} empty="No appointments found for these filters"
              columns={[
                { header: 'Time', render: (a) => <div><p className="font-semibold text-ink-900">{fmtTime(a.start)}</p><p className="text-xs text-ink-500">{fmtDate(a.start)}</p></div> },
                { header: 'Patient', render: (a) => <div><p className="font-medium">{fullName(a.patient)}</p><p className="text-xs text-ink-500">{a.patient?.mrn}</p></div> },
                { header: 'Doctor', render: (a) => <div><p>{a.doctor?.name}</p><p className="text-xs text-ink-500">{a.doctor?.specialization}</p></div> },
                { header: 'Reason', render: (a) => a.reason || '—' },
                { header: 'Status', render: (a) => <StatusBadge status={a.status} /> },
                { header: '', render: actions },
              ]} />
            <Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} />
          </>
        )}
      </Card>

      <BookModal open={book} onClose={() => setBook(false)} onDone={reload} selfBooking={role === 'patient'} />
      {resched && <BookModal open onClose={() => setResched(null)} onDone={reload} reschedule={resched} />}
      <ConfirmModal open={Boolean(cancelTarget)} danger title="Cancel appointment?" confirmLabel="Cancel appointment" loading={busyId === cancelTarget?._id}
        message={cancelTarget ? `${fullName(cancelTarget.patient)} with ${cancelTarget.doctor?.name} on ${fmtDate(cancelTarget.start)} at ${fmtTime(cancelTarget.start)}. The slot will be released.` : ''}
        onClose={() => setCancelTarget(null)} onConfirm={() => setState(cancelTarget._id, 'cancelled', { cancelReason: 'Cancelled by staff/patient' })} />
    </>
  );
}
