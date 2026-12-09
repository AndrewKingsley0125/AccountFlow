import type { ReactNode } from 'react';
import { BadgeCheck, Landmark, LockKeyhole, ShieldCheck } from 'lucide-react';

export function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="flex min-h-screen bg-white">
      <div className="relative hidden w-[44%] flex-col justify-between overflow-hidden bg-navy-800 p-12 text-white lg:flex">
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-brand-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-brand-400/10 blur-3xl" />
        <div className="relative flex items-center gap-2.5">
          <Landmark className="h-7 w-7" />
          <span className="text-xl font-bold tracking-tight">AccountFlow</span>
        </div>
        <div className="relative max-w-md">
          <h2 className="text-3xl font-bold leading-tight">Bank account orders, from application to first payment.</h2>
          <p className="mt-4 text-slate-300">Submit, track and manage bank account applications with verified documents and clear status updates at every step.</p>
          <ul className="mt-8 space-y-4 text-[14px] text-slate-200">
            <li className="flex items-center gap-3">
              <ShieldCheck className="h-5 w-5 text-brand-300" /> Documents stored privately with strict access control
            </li>
            <li className="flex items-center gap-3">
              <BadgeCheck className="h-5 w-5 text-brand-300" /> Email ownership verified with one-time codes
            </li>
            <li className="flex items-center gap-3">
              <LockKeyhole className="h-5 w-5 text-brand-300" /> We never ask for your email password
            </li>
          </ul>
        </div>
        <p className="relative text-[12px] text-slate-400">© {new Date().getFullYear()} AccountFlow</p>
      </div>
      <div className="flex flex-1 items-center justify-center px-6 py-12">
        <div className="w-full max-w-[400px]">
          <div className="mb-8 flex items-center gap-2 text-navy-800 lg:hidden">
            <Landmark className="h-6 w-6" />
            <span className="text-lg font-bold">AccountFlow</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
          <p className="mt-1.5 text-sm text-slate-500">{subtitle}</p>
          <div className="mt-8">{children}</div>
        </div>
      </div>
    </div>
  );
}
