import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './lib/auth';
import Layout from './components/Layout';
import { PageLoader } from './components/ui';
import Login from './pages/Login';
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Patients = lazy(() => import('./pages/Patients'));
const PatientDetail = lazy(() => import('./pages/PatientDetail'));
const Appointments = lazy(() => import('./pages/Appointments'));
const Pharmacy = lazy(() => import('./pages/Pharmacy'));
const Lab = lazy(() => import('./pages/Lab'));
const Wards = lazy(() => import('./pages/Wards'));
const Billing = lazy(() => import('./pages/Billing'));
const Users = lazy(() => import('./pages/Users'));
const Audit = lazy(() => import('./pages/Audit'));
const Profile = lazy(() => import('./pages/Profile'));

function Guard({ perm, children }) {
  const { can } = useAuth();
  if (perm && !can(perm)) {
    return (
      <div className="card mx-auto mt-16 max-w-md p-8 text-center">
        <h2 className="text-lg font-bold">Access restricted</h2>
        <p className="mt-1 text-sm text-ink-500">Your role does not have permission to view this page.</p>
      </div>
    );
  }
  return children;
}

export default function App() {
  const { user, loading } = useAuth();
  if (loading) return <PageLoader />;
  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }
  return (
    <Suspense fallback={<PageLoader />}>
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="patients" element={<Guard perm="patients:read"><Patients /></Guard>} />
        <Route path="patients/:id" element={<Guard perm="patients:read"><PatientDetail /></Guard>} />
        <Route path="appointments" element={<Guard perm="appointments:read"><Appointments /></Guard>} />
        <Route path="pharmacy" element={<Guard perm="pharmacy:read"><Pharmacy /></Guard>} />
        <Route path="lab" element={<Guard perm="lab:read"><Lab /></Guard>} />
        <Route path="wards" element={<Guard perm="wards:read"><Wards /></Guard>} />
        <Route path="billing" element={<Guard perm="billing:read"><Billing /></Guard>} />
        <Route path="users" element={<Guard perm="users:manage"><Users /></Guard>} />
        <Route path="audit" element={<Guard perm="audit:read"><Audit /></Guard>} />
        <Route path="profile" element={<Profile />} />
        <Route path="login" element={<Navigate to="/" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
    </Suspense>
  );
}
