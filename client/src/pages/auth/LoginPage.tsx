import { useState, type FormEvent } from 'react';
import { customerPortalEnabled } from '@/lib/features';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { errorMessage } from '@/lib/api';
import { Button, Field } from '@/components/ui';
import { AuthLayout } from './AuthLayout';

const DEMO = [
  { label: 'Admin', email: 'admin@accountflow.dev', password: 'Admin@12345' },
  { label: 'Creator', email: 'reviewer@accountflow.dev', password: 'Reviewer@123' },
  ...(customerPortalEnabled ? [{ label: 'Customer', email: 'john.doe@example.com', password: 'Customer@123' }] : []),
];

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!email || !password) return setError('Enter your email and password');
    setBusy(true);
    try {
      const user = await login(email, password);
      const staff = user.roles.some((r) => r === 'ADMIN' || r === 'CREATOR');
      const from = (location.state as { from?: string } | null)?.from;
      const allowed = from && (staff ? from.startsWith('/admin') : from.startsWith('/portal'));
      navigate(allowed ? from : staff ? '/admin' : user.emailVerifiedAt ? '/portal' : '/verify-email', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout title="Welcome back" subtitle="Sign in to your AccountFlow account.">
      <form onSubmit={submit} className="space-y-4" noValidate>
        {error && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] text-rose-700">{error}</div>}
        <Field label="Email">
          <input className="input h-10" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        </Field>
        <Field label="Password">
          <div className="relative">
            <input
              className="input h-10 pr-10"
              type={show ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
            <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700" aria-label={show ? 'Hide password' : 'Show password'}>
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          Sign in
        </Button>
      </form>
      {customerPortalEnabled && <p className="mt-6 text-center text-sm text-slate-500">
        New to AccountFlow?{' '}
        <Link to="/register" className="font-medium text-brand-600 hover:text-brand-700">
          Create an account
        </Link>
      </p>}

      {import.meta.env.DEV && import.meta.env.VITE_DEMO_ACCOUNTS === 'true' && (
        <div className="mt-8 rounded-xl border border-dashed border-slate-300 p-4">
          <p className="mb-2 text-[12px] font-medium uppercase tracking-wide text-slate-500">Demo accounts (development)</p>
          <div className="flex flex-wrap gap-2">
            {DEMO.map((d) => (
              <button
                key={d.label}
                type="button"
                className="rounded-lg bg-slate-100 px-3 py-1.5 text-[12.5px] font-medium text-slate-700 hover:bg-brand-50 hover:text-brand-700"
                onClick={() => {
                  setEmail(d.email);
                  setPassword(d.password);
                  setError('');
                }}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </AuthLayout>
  );
}
