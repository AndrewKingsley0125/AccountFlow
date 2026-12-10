import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { KeyRound, Mail, UserRound } from 'lucide-react';
import { api, errorMessage, fieldErrors } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { qk } from '@/lib/queries';
import { Button, Field, SectionTitle } from '@/components/ui';
import type { User } from '@/types';

export function AccountSettings() {
  const { user, setUser, hasRole } = useAuth();
  const isAdmin = hasRole('ADMIN');
  const qc = useQueryClient();
  const [profile, setProfile] = useState({ fullName: user?.fullName ?? '', phone: user?.phone ?? '' });
  const [email, setEmail] = useState({ newEmail: '', currentPassword: '' });
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<'profile' | 'email' | 'pw' | null>(null);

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

  async function changeEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy('email');
    setErrors({});
    try {
      const { data } = await api.post<{ user: User }>('/auth/change-email', email);
      setUser(data.user);
      setEmail({ newEmail: '', currentPassword: '' });
      void qc.invalidateQueries({ queryKey: qk.staff });
      toast.success('Sign-in email updated');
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
    <div className={`grid gap-6 ${isAdmin ? 'xl:grid-cols-3' : 'xl:grid-cols-2'}`}>
      <div className="card p-6">
        <SectionTitle icon={<UserRound className="h-4 w-4" />}>Personal details</SectionTitle>
        <div className="space-y-4">
          <Field label="Full name" error={errors.fullName}>
            <input className="input" value={profile.fullName} onChange={(e) => setProfile({ ...profile, fullName: e.target.value })} />
          </Field>
          <Field label="Sign-in email" hint={isAdmin ? undefined : 'Contact support to change your sign-in email'}>
            <input className="input" value={user?.email ?? ''} disabled />
          </Field>
          <Field label="Phone" error={errors.phone}>
            <input className="input" value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} placeholder="+1 (310) 555-2291" />
          </Field>
          <div className="flex justify-end">
            <Button loading={busy === 'profile'} disabled={busy !== null} onClick={saveProfile}>Save changes</Button>
          </div>
        </div>
      </div>
      {isAdmin && (
        <div className="card p-6">
          <SectionTitle icon={<Mail className="h-4 w-4" />}>Change sign-in email</SectionTitle>
          <form className="space-y-4" onSubmit={changeEmail}>
            <Field label="New email" required error={errors.newEmail}>
              <input type="email" className="input" aria-label="New email" autoComplete="email" required value={email.newEmail} onChange={(e) => setEmail({ ...email, newEmail: e.target.value })} />
            </Field>
            <Field label="Current password" required error={errors.currentPassword}>
              <input type="password" className="input" aria-label="Current password for email change" autoComplete="current-password" required value={email.currentPassword} onChange={(e) => setEmail({ ...email, currentPassword: e.target.value })} />
            </Field>
            <div className="flex justify-end">
              <Button type="submit" loading={busy === 'email'} disabled={busy !== null || !email.currentPassword || !email.newEmail.trim()}>Update email</Button>
            </div>
          </form>
        </div>
      )}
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
            <Button loading={busy === 'pw'} disabled={busy !== null || !pw.currentPassword || !pw.newPassword} onClick={changePassword}>Update password</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
