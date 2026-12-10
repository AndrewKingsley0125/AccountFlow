import { useState, type ComponentProps, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { KeyRound, Mail, UserRound } from 'lucide-react';
import { api, errorMessage, fieldErrors } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { qk } from '@/lib/queries';
import { isPhoneValid, PhoneInput, phoneFromE164, phoneToE164, type PhoneValue } from '@/components/PhoneInput';
import { Button, Field, SectionTitle } from '@/components/ui';
import type { User } from '@/types';

function CredentialInput(props: ComponentProps<'input'> & { value: string }) {
  const [editing, setEditing] = useState(false);

  // Keep empty fields read-only until interaction so saved credentials stay out on page load.
  return (
    <input
      {...props}
      className="input"
      autoComplete="off"
      readOnly={!editing && props.value === ''}
      onPointerDown={() => setEditing(true)}
      onFocus={() => setEditing(true)}
      onBlur={() => setEditing(false)}
    />
  );
}

export function AccountSettings() {
  const { user, setUser, hasRole } = useAuth();
  const isAdmin = hasRole('ADMIN');
  const qc = useQueryClient();
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [editedPhone, setEditedPhone] = useState<PhoneValue>();
  const [email, setEmail] = useState({ newEmail: '', currentPassword: '' });
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<'profile' | 'email' | 'pw' | null>(null);

  async function saveProfile() {
    const hasNumber = !!editedPhone?.national.trim();
    if (editedPhone && hasNumber && !isPhoneValid(editedPhone)) {
      setErrors({ phone: 'Enter a valid phone number for the selected country' });
      return;
    }
    setBusy('profile');
    setErrors({});
    try {
      const { data } = await api.patch<{ user: User }>('/auth/me', {
        fullName: fullName.trim(),
        phone: editedPhone ? (hasNumber ? phoneToE164(editedPhone) : null) : undefined,
      });
      setUser(data.user);
      setEditedPhone((draft) => (draft === editedPhone ? undefined : draft));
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
      <div className="card flex flex-col p-6">
        <SectionTitle icon={<UserRound className="h-4 w-4" />}>Personal details</SectionTitle>
        <div className="flex flex-1 flex-col gap-4">
          <Field label="Full name" error={errors.fullName}>
            <input className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </Field>
          <Field label="Sign-in email" hint={isAdmin ? undefined : 'Contact support to change your sign-in email'}>
            <input className="input" value={user?.email ?? ''} disabled />
          </Field>
          <Field label="Phone" error={errors.phone}>
            <PhoneInput value={editedPhone ?? phoneFromE164(user?.phone)} onChange={setEditedPhone} error={!!errors.phone} />
          </Field>
          <div className="mt-auto flex justify-end">
            <Button loading={busy === 'profile'} disabled={busy !== null} onClick={saveProfile}>Save changes</Button>
          </div>
        </div>
      </div>
      {isAdmin && (
        <div className="card flex flex-col p-6">
          <SectionTitle icon={<Mail className="h-4 w-4" />}>Change sign-in email</SectionTitle>
          <form className="flex flex-1 flex-col gap-4" autoComplete="off" onSubmit={changeEmail}>
            <Field label="New email" required error={errors.newEmail}>
              <CredentialInput type="email" aria-label="New email" required value={email.newEmail} onChange={(e) => setEmail({ ...email, newEmail: e.target.value })} />
            </Field>
            <Field label="Current password" required error={errors.currentPassword}>
              <CredentialInput type="password" aria-label="Current password for email change" required value={email.currentPassword} onChange={(e) => setEmail({ ...email, currentPassword: e.target.value })} />
            </Field>
            <div className="mt-auto flex justify-end">
              <Button type="submit" loading={busy === 'email'} disabled={busy !== null || !email.currentPassword || !email.newEmail.trim()}>Update email</Button>
            </div>
          </form>
        </div>
      )}
      <div className="card flex flex-col p-6">
        <SectionTitle icon={<KeyRound className="h-4 w-4" />}>Change password</SectionTitle>
        <div className="flex flex-1 flex-col gap-4">
          <Field label="Current password">
            <CredentialInput type="password" aria-label="Current password for password change" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />
          </Field>
          <Field label="New password" error={errors.newPassword} hint="At least 8 characters with a letter and a number">
            <input type="password" className="input" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} />
          </Field>
          <Field label="Confirm new password" error={errors.confirm}>
            <input type="password" className="input" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} />
          </Field>
          <div className="mt-auto flex justify-end">
            <Button loading={busy === 'pw'} disabled={busy !== null || !pw.currentPassword || !pw.newPassword} onClick={changePassword}>Update password</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
