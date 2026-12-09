import { LockKeyhole, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { formatDate } from '@/lib/format';
import { PageHeader } from '@/components/ui';
import { AccountSettings } from '@/components/AccountSettings';

export default function MyAccountPage() {
  const { user } = useAuth();
  return (
    <div>
      <PageHeader title="My Account" subtitle={`Member since ${formatDate(user?.createdAt)}`} />
      <AccountSettings />
      <div className="card mt-6 grid gap-4 p-6 sm:grid-cols-2">
        <div className="flex gap-3">
          <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-600" />
          <div>
            <p className="font-medium text-slate-900">Email verified</p>
            <p className="text-[13px] text-slate-500">{user?.email} was verified {formatDate(user?.emailVerifiedAt)}.</p>
          </div>
        </div>
        <div className="flex gap-3">
          <LockKeyhole className="h-5 w-5 shrink-0 text-brand-600" />
          <div>
            <p className="font-medium text-slate-900">Your security</p>
            <p className="text-[13px] text-slate-500">AccountFlow never asks for your email password, wallet private key or seed phrase.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
