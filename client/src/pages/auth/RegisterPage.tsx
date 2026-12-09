import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuth } from '@/lib/auth';
import { errorMessage, fieldErrors } from '@/lib/api';
import { isEmail } from '@/lib/format';
import { Button, Field } from '@/components/ui';
import { AuthLayout } from './AuthLayout';

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ fullName: '', email: '', phone: '', password: '', confirm: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  function validate() {
    const e: Record<string, string> = {};
    if (form.fullName.trim().length < 2) e.fullName = 'Enter your full name';
    if (!isEmail(form.email)) e.email = 'Enter a valid email address';
    if (form.phone && form.phone.replace(/\D/g, '').length < 10) e.phone = 'Enter a valid phone number';
    if (form.password.length < 8 || !/[A-Za-z]/.test(form.password) || !/\d/.test(form.password))
      e.password = 'At least 8 characters with a letter and a number';
    if (form.confirm !== form.password) e.confirm = 'Passwords do not match';
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    if (!validate()) return;
    setBusy(true);
    try {
      const { verification } = await register({
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        password: form.password,
        phone: form.phone.trim() || undefined,
      });
      toast.success('Account created – check your email for a verification code');
      navigate('/verify-email', { replace: true, state: { devCode: verification.devCode } });
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout title="Create your account" subtitle="Order and manage your bank account in a few steps.">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Full name" required error={errors.fullName}>
          <input className={`input h-10 ${errors.fullName ? 'input-error' : ''}`} autoComplete="name" value={form.fullName} onChange={set('fullName')} placeholder="John Doe" />
        </Field>
        <Field label="Email" required error={errors.email}>
          <input className={`input h-10 ${errors.email ? 'input-error' : ''}`} type="email" autoComplete="email" value={form.email} onChange={set('email')} placeholder="you@example.com" />
        </Field>
        <Field label="Phone number" error={errors.phone} hint="Optional">
          <input className={`input h-10 ${errors.phone ? 'input-error' : ''}`} type="tel" autoComplete="tel" value={form.phone} onChange={set('phone')} placeholder="+1 (310) 555-2291" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Password" required error={errors.password}>
            <input className={`input h-10 ${errors.password ? 'input-error' : ''}`} type="password" autoComplete="new-password" value={form.password} onChange={set('password')} />
          </Field>
          <Field label="Confirm password" required error={errors.confirm}>
            <input className={`input h-10 ${errors.confirm ? 'input-error' : ''}`} type="password" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} />
          </Field>
        </div>
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          Create account
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-500">
        Already have an account?{' '}
        <Link to="/login" className="font-medium text-brand-600 hover:text-brand-700">
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
