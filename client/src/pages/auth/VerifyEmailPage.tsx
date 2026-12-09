import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { MailCheck } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Button } from '@/components/ui';
import { CodeInput } from '@/components/CodeInput';
import type { User, VerificationIssued } from '@/types';
import { AuthLayout } from './AuthLayout';

export default function VerifyEmailPage() {
  const { user, setUser, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState<string | undefined>((location.state as { devCode?: string } | null)?.devCode);
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState('');

  if (user?.emailVerifiedAt) return <Navigate to="/portal" replace />;

  async function confirm() {
    if (code.length !== 6) return setError('Enter the 6-digit code');
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post<{ user: User }>('/auth/verify-email/confirm', { code });
      setUser(data.user);
      toast.success('Email verified');
      navigate('/portal', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setResending(true);
    try {
      const { data } = await api.post<VerificationIssued>('/auth/verify-email/request');
      setDevCode(data.devCode);
      toast.success('A new code is on its way');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setResending(false);
    }
  }

  return (
    <AuthLayout title="Verify your email" subtitle={`We sent a 6-digit code to ${user?.email ?? 'your email'}.`}>
      <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
        <MailCheck className="h-6 w-6" />
      </div>
      <CodeInput value={code} onChange={setCode} error={!!error} />
      {error && <p className="mt-2 text-[13px] text-rose-600">{error}</p>}
      {devCode && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800">
          Development mode: your code is <strong className="font-mono">{devCode}</strong>
        </p>
      )}
      <Button size="lg" className="mt-6 w-full" loading={busy} onClick={confirm}>
        Verify email
      </Button>
      <div className="mt-5 flex items-center justify-between text-sm">
        <button className="font-medium text-brand-600 hover:text-brand-700 disabled:opacity-50" onClick={resend} disabled={resending}>
          Resend code
        </button>
        <button
          className="text-slate-500 hover:text-slate-800"
          onClick={() => {
            logout();
            navigate('/login');
          }}
        >
          Sign out
        </button>
      </div>
    </AuthLayout>
  );
}
