import { useState } from 'react';
import api from '../lib/api';
import { setAccessToken } from '../lib/api';
import { useAuth } from '../lib/auth';
import { fmtDateTime, title } from '../lib/format';
import { Button, Card, Input, KV, PageHeader, act } from '../components/ui';

export default function Profile() {
  const { user, logout } = useAuth();
  const [f, setF] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  const mismatch = f.confirm && f.newPassword !== f.confirm;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const res = await act(() => api.post('/auth/change-password', { currentPassword: f.currentPassword, newPassword: f.newPassword }), 'Password changed — please sign in again');
    setBusy(false);
    if (res) { setAccessToken(null); await logout(); }
  };

  return (
    <>
      <PageHeader title="My account" subtitle="Profile and security" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5"><h3 className="mb-4 text-sm font-bold">Profile</h3>
          <dl className="grid grid-cols-2 gap-4"><KV label="Name">{user.name}</KV><KV label="Role">{title(user.role)}</KV><KV label="Email">{user.email}</KV><KV label="Department">{user.specialization || user.department}</KV><KV label="Last sign-in">{fmtDateTime(user.lastLoginAt)}</KV></dl></Card>
        <Card className="p-5"><h3 className="mb-4 text-sm font-bold">Change password</h3>
          <form onSubmit={submit} className="space-y-4">
            <Input label="Current password" type="password" autoComplete="current-password" value={f.currentPassword} onChange={set('currentPassword')} required />
            <Input label="New password" type="password" autoComplete="new-password" value={f.newPassword} onChange={set('newPassword')} hint="Min 8 characters with upper, lower and a digit" required />
            <Input label="Confirm new password" type="password" autoComplete="new-password" value={f.confirm} onChange={set('confirm')} error={mismatch ? 'Passwords do not match' : undefined} required />
            <Button type="submit" loading={busy} disabled={!f.currentPassword || f.newPassword.length < 8 || f.newPassword !== f.confirm}>Update password</Button>
            <p className="text-xs text-ink-500">You will be signed out on all devices after changing your password.</p>
          </form>
        </Card>
      </div>
    </>
  );
}
