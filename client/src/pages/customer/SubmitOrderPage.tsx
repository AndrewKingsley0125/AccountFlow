import { Fragment, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { toast } from 'sonner';
import { ArrowLeft, ArrowRight, BadgeCheck, Camera, Check, Eye, EyeOff, Lightbulb, LockKeyhole, Mail, ShieldCheck } from 'lucide-react';
import { api, errorMessage, fieldErrors } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { isEmail } from '@/lib/format';
import { Button, Field, PageHeader } from '@/components/ui';
import { CodeInput } from '@/components/CodeInput';
import { FileDrop } from '@/components/FileDrop';
import { PhoneInput, isPhoneValid, phoneDisplay, phoneToE164, type PhoneValue } from '@/components/PhoneInput';
import type { CountryCode } from 'libphonenumber-js';
import type { VerificationIssued } from '@/types';

const STEPS = ['Applicant & Email', 'Documents', 'Review'];

interface Draft {
  fullName: string;
  country: string;
  phone: string;
  bankEmail: string;
  additionalInfo: string;
}

function Stepper({ step }: { step: number }) {
  return (
    <ol className="flex items-start">
      {STEPS.map((label, i) => (
        <Fragment key={label}>
          <li className="flex w-20 shrink-0 flex-col items-center text-center sm:w-28">
            <span
              className={clsx(
                'flex h-8 w-8 items-center justify-center rounded-full text-[13px] font-semibold transition',
                i < step && 'bg-emerald-500 text-white',
                i === step && 'bg-brand-600 text-white ring-4 ring-brand-100',
                i > step && 'bg-slate-100 text-slate-500 ring-1 ring-slate-200',
              )}
            >
              {i < step ? <Check className="h-4 w-4" strokeWidth={3} /> : i + 1}
            </span>
            <span className={clsx('mt-2 text-[12px] leading-tight sm:text-[13px]', i === step ? 'font-semibold text-slate-900' : 'text-slate-500')}>{label}</span>
          </li>
          {i < STEPS.length - 1 && <li aria-hidden className={clsx('mt-4 h-0.5 flex-1 rounded', i < step ? 'bg-emerald-500' : 'bg-slate-200')} />}
        </Fragment>
      ))}
    </ol>
  );
}

export default function SubmitOrderPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const draftKey = `accountflow.draft.${user?.id}`;
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Draft>(() => {
    try {
      const saved = localStorage.getItem(draftKey);
      if (saved) return JSON.parse(saved) as Draft;
    } catch {
      /* ignore corrupt draft */
    }
    const local = user?.phone?.startsWith('+1') ? user.phone.slice(2) : '';
    return { fullName: user?.fullName ?? '', country: 'US', phone: local, bankEmail: '', additionalInfo: '' };
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Email verification state (token kept in memory only)
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const [devCode, setDevCode] = useState<string>();
  const [code, setCode] = useState('');
  const [token, setToken] = useState<{ email: string; value: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [confirming, setConfirming] = useState(false);

  // Kept in memory only – never written to the saved draft.
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [front, setFront] = useState<File | null>(null);
  const [back, setBack] = useState<File | null>(null);
  const [agree, setAgree] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    localStorage.setItem(draftKey, JSON.stringify(draft));
  }, [draft, draftKey]);

  const phoneValue: PhoneValue = { country: (draft.country || 'US') as CountryCode, national: draft.phone };
  const fullPhone = phoneToE164(phoneValue);
  const emailVerified = !!token && token.email === draft.bankEmail.trim().toLowerCase();

  function validate(s: number) {
    const e: Record<string, string> = {};
    if (s === 0) {
      if (draft.fullName.trim().length < 2) e.fullName = 'Enter the name the bank account will be opened under';
      if (!isPhoneValid(phoneValue)) e.phone = 'Enter a valid phone number for the selected country';
      if (!isEmail(draft.bankEmail)) e.bankEmail = 'Enter a valid email address';
      else if (!emailVerified) e.bankEmail = 'Verify this email address to continue';
      if (!password.trim()) e.password = 'Password is required';
    }
    if (s === 1) {
      if (!front) e.front = 'Upload the front of your license';
      if (!back) e.back = 'Upload the back of your license';
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  const next = () => validate(step) && setStep((s) => Math.min(2, s + 1));

  async function sendCode() {
    const email = draft.bankEmail.trim().toLowerCase();
    if (!isEmail(email)) return setErrors({ bankEmail: 'Enter a valid email address' });
    setSending(true);
    setErrors({});
    try {
      const { data } = await api.post<VerificationIssued>('/customer/bank-email/request', { email });
      setCodeSentTo(email);
      setDevCode(data.devCode);
      setCode('');
      toast.success(`Code sent to ${email}`);
    } catch (err) {
      setErrors({ bankEmail: errorMessage(err) });
    } finally {
      setSending(false);
    }
  }

  async function confirmCode() {
    if (!codeSentTo) return;
    setConfirming(true);
    try {
      const { data } = await api.post<{ verificationToken: string; email: string }>('/customer/bank-email/confirm', { email: codeSentTo, code });
      setToken({ email: data.email, value: data.verificationToken });
      setErrors({});
      toast.success('Email verified');
    } catch (err) {
      setErrors({ code: errorMessage(err) });
    } finally {
      setConfirming(false);
    }
  }

  async function submit() {
    if (!agree) return setErrors({ agree: 'Please confirm before submitting' });
    if (!token || !front || !back) return;
    const fd = new FormData();
    fd.set('fullName', draft.fullName.trim());
    fd.set('recoveryPhone', fullPhone);
    fd.set('bankEmail', token.email);
    fd.set('emailVerificationToken', token.value);
    fd.set('password', password);
    if (draft.additionalInfo.trim()) fd.set('additionalInfo', draft.additionalInfo.trim());
    fd.set('dlFront', front);
    fd.set('dlBack', back);
    setSubmitting(true);
    try {
      const { data } = await api.post<{ order: { orderNumber: string } }>('/customer/orders', fd);
      localStorage.removeItem(draftKey);
      void qc.invalidateQueries({ queryKey: ['my-orders'] });
      void qc.invalidateQueries({ queryKey: ['customer-overview'] });
      toast.success(`Order ${data.order.orderNumber} submitted`);
      navigate('/portal/orders');
    } catch (err) {
      const fe = fieldErrors(err);
      setErrors(fe);
      toast.error(errorMessage(err));
      if (fe.fullName || fe.recoveryPhone || fe.password || fe.bankEmail) setStep(0);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Submit Bank Account Order" subtitle="Provide the required information to order a bank account." />
      <div className="mb-8 px-2">
        <Stepper step={step} />
      </div>

      <div className="card p-6 sm:p-8">
        {step === 0 && (
          <div className="space-y-5">
            <h2 className="text-[17px] font-semibold text-slate-900">Applicant Information</h2>
            <Field label="Account Name" required error={errors.fullName} hint="The name the bank account will be opened under (a person or business name) — not your AccountFlow login name">
              <input className={clsx('input h-10', errors.fullName && 'input-error')} value={draft.fullName} onChange={(e) => setDraft({ ...draft, fullName: e.target.value })} placeholder="e.g. Jane Doe or Northwind Trading LLC" />
            </Field>
            <Field label="Phone Number" required error={errors.phone} hint="Used as the recovery phone for this bank account">
              <PhoneInput value={phoneValue} error={!!errors.phone} onChange={(v) => setDraft({ ...draft, country: v.country, phone: v.national })} />
            </Field>

            <div className="border-t border-slate-100 pt-5">
              <h3 className="mb-3 text-[15px] font-semibold text-slate-900">Email &amp; Security</h3>
            </div>
            <div className="flex gap-3 rounded-xl border border-brand-100 bg-brand-50/60 p-4 text-[13px] text-brand-900">
              <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                We verify that you own this email by sending a one-time code. <strong>AccountFlow will never ask for your email password</strong> – don’t share it with anyone.
              </p>
            </div>
            <Field label="Bank registration email" required error={errors.bankEmail} hint="The email the bank will use for your account">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    className={clsx('input h-10 pl-9', errors.bankEmail && 'input-error')}
                    type="email"
                    value={draft.bankEmail}
                    onChange={(e) => {
                      setDraft({ ...draft, bankEmail: e.target.value });
                      setCodeSentTo(null);
                    }}
                    placeholder="you@example.com"
                  />
                </div>
                {emailVerified ? (
                  <span className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-emerald-50 px-3 text-[13px] font-medium text-emerald-700">
                    <BadgeCheck className="h-4 w-4" /> Verified
                  </span>
                ) : (
                  <Button variant="secondary" size="lg" className="h-10" loading={sending} onClick={sendCode}>
                    {codeSentTo ? 'Resend code' : 'Send code'}
                  </Button>
                )}
              </div>
            </Field>
            {codeSentTo && !emailVerified && (
              <div className="rounded-xl border border-slate-200 p-4">
                <p className="mb-3 text-[13px] text-slate-600">
                  Enter the 6-digit code sent to <strong>{codeSentTo}</strong>
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <CodeInput value={code} onChange={setCode} error={!!errors.code} />
                  <Button loading={confirming} disabled={code.length !== 6} onClick={confirmCode}>
                    Verify
                  </Button>
                </div>
                {errors.code && <p className="mt-2 text-[12.5px] text-rose-600">{errors.code}</p>}
                {devCode && (
                  <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800">
                    Development mode: code is <strong className="font-mono">{devCode}</strong>
                  </p>
                )}
              </div>
            )}
            <Field label="Password" required error={errors.password}>
              <div className="relative">
                <input
                  className={clsx('input h-10 pr-10', errors.password && 'input-error')}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="off"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button type="button" onClick={() => setShowPassword((s) => !s)} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700" aria-label={showPassword ? 'Hide' : 'Show'}>
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </Field>

            <div className="border-t border-slate-100 pt-5">
              <Field label="Additional information" hint="Optional – anything you'd like the reviewer to know">
                <textarea
                  className="input min-h-[80px]"
                  maxLength={2000}
                  value={draft.additionalInfo}
                  onChange={(e) => setDraft({ ...draft, additionalInfo: e.target.value })}
                  placeholder="e.g. preferred account type, timing, or any special instructions"
                />
              </Field>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-5">
            <h2 className="text-[17px] font-semibold text-slate-900">Driver’s License</h2>
            <div className="grid gap-5 sm:grid-cols-2">
              <FileDrop label="Front of license" file={front} onFile={setFront} error={errors.front} />
              <FileDrop label="Back of license" file={back} onFile={setBack} error={errors.back} />
            </div>
            <div className="rounded-xl bg-slate-50 p-4">
              <p className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-slate-800">
                <Lightbulb className="h-4 w-4 text-amber-500" /> Tips for a quick approval
              </p>
              <ul className="grid gap-1.5 text-[12.5px] text-slate-600 sm:grid-cols-2">
                <li className="flex gap-2"><Camera className="h-3.5 w-3.5 shrink-0 translate-y-0.5" /> Place the card on a dark, flat surface</li>
                <li className="flex gap-2"><Camera className="h-3.5 w-3.5 shrink-0 translate-y-0.5" /> All four corners visible, no glare</li>
                <li className="flex gap-2"><Camera className="h-3.5 w-3.5 shrink-0 translate-y-0.5" /> Text must be sharp and readable</li>
                <li className="flex gap-2"><Camera className="h-3.5 w-3.5 shrink-0 translate-y-0.5" /> License must not be expired</li>
              </ul>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <h2 className="text-[17px] font-semibold text-slate-900">Review &amp; Submit</h2>
            <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {[
                ['Account name', draft.fullName, 0],
                ['Recovery phone', phoneDisplay(phoneValue), 0],
                ['Bank registration email', <span className="inline-flex items-center gap-1.5">{token?.email}<BadgeCheck className="h-4 w-4 text-emerald-600" /></span>, 0],
                ['Password', '•'.repeat(Math.min(password.length, 10)), 0],
                ...(draft.additionalInfo.trim() ? [['Additional information', draft.additionalInfo.trim(), 0] as const] : []),
                ["Driver's license", `${front?.name} · ${back?.name}`, 1],
              ].map(([label, value, s]) => (
                <div key={String(label)} className="flex items-center justify-between gap-4 px-4 py-3">
                  <dt className="text-[13px] text-slate-500">{label}</dt>
                  <dd className="flex items-center gap-3 text-right text-[13.5px] font-medium text-slate-800">
                    <span className="max-w-[260px] truncate">{value}</span>
                    <button className="text-[12.5px] font-medium text-brand-600 hover:underline" onClick={() => setStep(s as number)}>
                      Edit
                    </button>
                  </dd>
                </div>
              ))}
            </dl>
            <label className="flex items-start gap-3 text-[13px] text-slate-600">
              <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-600" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
              <span>I confirm the information above is accurate and that I am the person named on this driver's license. I authorize AccountFlow to process this application with the bank.</span>
            </label>
            {errors.agree && <p className="text-[12.5px] text-rose-600">{errors.agree}</p>}
            <p className="flex items-center gap-2 text-[12px] text-slate-500">
              <ShieldCheck className="h-4 w-4 text-emerald-600" /> Your documents are stored privately and only visible to you and authorized reviewers.
            </p>
          </div>
        )}

        <div className="mt-8 flex items-center justify-between border-t border-slate-100 pt-5">
          {step > 0 ? (
            <Button variant="ghost" icon={<ArrowLeft className="h-4 w-4" />} onClick={() => setStep((s) => s - 1)}>
              Back
            </Button>
          ) : (
            <span className="text-[12px] text-slate-400">Draft saved automatically</span>
          )}
          {step < 2 ? (
            <Button onClick={next}>
              Next <ArrowRight className="h-4 w-4" />
            </Button>
          ) : (
            <Button loading={submitting} onClick={submit}>
              Submit order
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
