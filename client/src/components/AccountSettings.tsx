import { useState } from 'react';
import { toast } from 'sonner';
import { KeyRound, UserRound } from 'lucide-react';
import { api, errorMessage, fieldErrors } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Button, Field, SectionTitle } from '@/components/ui';
import type { User } from '@/types';

/** Profile details + change password, shared by admin Settings and customer My Account. */
export function AccountSettings() {
  const { user, setUser } = useAuth();
  const [profile, setProfile] = useState({ fullName: user?.fullName ?? '', phone: user?.phone ?? '' });
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<'profile' | 'pw' | null>(null);

  async function saveProfile() {
    setBusy('profile');
    setErrors({});
    try {
      const { data } = await api.patch<{ user: User }>('/auth/me', { fullName: profile.fullName.trim(), phone: profile.phone.trim() || null });
      setUser(data.user);
      toast.success('Profile updated');
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function changePassword() {
    if (pw.newPassword !== pw.confirm) return setErrors({ confirm: 'Passwords do not match' });
    setBusy('pw');
    setErrors({});
    try {
      await api.post('/auth/change-password', { currentPassword: pw.currentPassword, newPassword: pw.newPassword });
      toast.success('Password changed');
      setPw({ currentPassword: '', newPassword: '', confirm: '' });
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <div className="card p-6">
        <SectionTitle icon={<UserRound className="h-4 w-4" />}>Personal details</SectionTitle>
        <div className="space-y-4">
          <Field label="Full name" error={errors.fullName}>
            <input className="input" value={profile.fullName} onChange={(e) => setProfile({ ...profile, fullName: e.target.value })} />
          </Field>
          <Field label="Email" hint="Contact support to change your sign-in email">
            <input className="input" value={user?.email ?? ''} disabled />
          </Field>
          <Field label="Phone" error={errors.phone}>
            <input className="input" value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} placeholder="+1 (310) 555-2291" />
          </Field>
          <div className="flex justify-end">
            <Button loading={busy === 'profile'} onClick={saveProfile}>Save changes</Button>
          </div>
        </div>
      </div>
      <div className="card p-6">
        <SectionTitle icon={<KeyRound className="h-4 w-4" />}>Change password</SectionTitle>
        <div className="space-y-4">
          <Field label="Current password">
            <input type="password" className="input" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />
          </Field>
          <Field label="New password" error={errors.newPassword} hint="At least 8 characters with a letter and a number">
            <input type="password" className="input" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} />
          </Field>
          <Field label="Confirm new password" error={errors.confirm}>
            <input type="password" className="input" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} />
          </Field>
          <div className="flex justify-end">
            <Button loading={busy === 'pw'} disabled={!pw.currentPassword || !pw.newPassword} onClick={changePassword}>Update password</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
