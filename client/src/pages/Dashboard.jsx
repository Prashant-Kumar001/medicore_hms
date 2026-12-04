import { Link } from 'react-router-dom';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BedDouble, CalendarClock, FlaskConical, IndianRupee, Pill, Users, Wallet, AlertTriangle, ClipboardList } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { money, title } from '../lib/format';
import { Card, ErrorBox, PageHeader, PageLoader, Stat, StatusBadge, useFetch } from '../components/ui';

const shortDate = (d) => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const total = (rows = []) => rows.reduce((s, r) => s + r.count, 0);

export default function Dashboard() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useFetch('/dashboard');
  const greeting = new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 17 ? 'Good afternoon' : 'Good evening';

  if (loading) return <PageLoader />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;

  if (data.portal) {
    return (
      <>
        <PageHeader title={`${greeting}, ${user.name.split(' ')[0]}`} subtitle="Your health summary" />
        <div className="grid gap-4 sm:grid-cols-3">
          <Link to="/appointments"><Stat label="Upcoming appointments" value={data.upcomingAppointments} icon={CalendarClock} /></Link>
          <Link to="/billing"><Stat label="Outstanding balance" value={money(data.outstandingBalance)} icon={Wallet} tone="amber" /></Link>
          <Link to="/lab"><Stat label="Lab reports ready" value={data.labReports} icon={FlaskConical} tone="violet" /></Link>
        </div>
      </>
    );
  }

  const beds = data.beds || [];
  const bedCount = (s) => beds.find((b) => b._id === s)?.count || 0;
  const bedTotal = total(beds);
  const occupancy = bedTotal ? Math.round((bedCount('occupied') / bedTotal) * 100) : 0;

  return (
    <>
      <PageHeader title={`${greeting}, ${user.name.split(' ')[0]}`} subtitle={new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {data.patients !== undefined && <Stat label="Registered patients" value={data.patients} icon={Users} />}
        <Stat label={user.role === 'doctor' ? 'My appointments today' : 'Appointments today'} value={total(data.appointmentsToday)} icon={CalendarClock} tone="sky" />
        {data.admitted !== undefined && <Stat label="Inpatients" value={data.admitted} icon={BedDouble} tone="violet" hint={bedTotal ? `${occupancy}% bed occupancy` : undefined} />}
        {data.pendingLab !== undefined && <Stat label="Pending lab orders" value={data.pendingLab} icon={FlaskConical} tone="amber" />}
        {data.pendingPrescriptions !== undefined && <Stat label="Prescriptions to dispense" value={data.pendingPrescriptions} icon={ClipboardList} tone="amber" />}
        {data.lowStock !== undefined && <Stat label="Low-stock medicines" value={data.lowStock} icon={AlertTriangle} tone="rose" />}
        {data.revenueToday !== undefined && <Stat label="Collected today" value={money(data.revenueToday)} icon={IndianRupee} />}
        {data.outstanding !== undefined && <Stat label="Outstanding dues" value={money(data.outstanding)} icon={Wallet} tone="rose" />}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        {data.revenueSeries && (
          <Card className="p-5 lg:col-span-2">
            <h3 className="text-sm font-bold text-ink-800">Collections — last 30 days</h3>
            <div className="mt-4 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.revenueSeries} margin={{ left: -10, right: 8, top: 5 }}>
                  <defs><linearGradient id="rev" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#12a499" stopOpacity={0.35} /><stop offset="100%" stopColor="#12a499" stopOpacity={0} /></linearGradient></defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#eaeff3" vertical={false} />
                  <XAxis dataKey="date" tickFormatter={shortDate} tick={{ fontSize: 11, fill: '#7f93a6' }} interval={4} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#7f93a6' }} axisLine={false} tickLine={false} tickFormatter={(v) => (v >= 1000 ? `${v / 1000}k` : v)} />
                  <Tooltip formatter={(v) => money(v)} labelFormatter={shortDate} />
                  <Area type="monotone" dataKey="value" stroke="#0b837d" strokeWidth={2.5} fill="url(#rev)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>
        )}

        {data.appointmentSeries && (
          <Card className="p-5">
            <h3 className="text-sm font-bold text-ink-800">Appointments — last 7 days</h3>
            <div className="mt-4 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.appointmentSeries} margin={{ left: -25, right: 8, top: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#eaeff3" vertical={false} />
                  <XAxis dataKey="date" tickFormatter={shortDate} tick={{ fontSize: 11, fill: '#7f93a6' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#7f93a6' }} axisLine={false} tickLine={false} />
                  <Tooltip labelFormatter={shortDate} />
                  <Bar dataKey="value" name="Appointments" fill="#2bc0b2" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        )}

        <Card className="p-5">
          <h3 className="text-sm font-bold text-ink-800">Today's appointments by status</h3>
          <div className="mt-3 space-y-2">
            {data.appointmentsToday?.length ? data.appointmentsToday.map((r) => (
              <div key={r._id} className="flex items-center justify-between"><StatusBadge status={r._id} /><span className="font-bold">{r.count}</span></div>
            )) : <p className="text-sm text-ink-400">No appointments scheduled today.</p>}
          </div>
        </Card>

        {bedTotal > 0 && (
          <Card className="p-5">
            <h3 className="text-sm font-bold text-ink-800">Bed occupancy</h3>
            <div className="mt-3 h-3 overflow-hidden rounded-full bg-ink-100"><div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: `${occupancy}%` }} /></div>
            <div className="mt-3 grid grid-cols-3 text-center text-sm">
              {['available', 'occupied', 'maintenance'].map((s) => (
                <div key={s}><p className="text-xl font-extrabold">{bedCount(s)}</p><p className="text-xs text-ink-500">{title(s)}</p></div>
              ))}
            </div>
          </Card>
        )}
      </div>
    </>
  );
}
