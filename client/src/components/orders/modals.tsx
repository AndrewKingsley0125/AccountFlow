import { useEffect, useState } from 'react';
import { isAxiosError } from 'axios';
import clsx from 'clsx';
import { toast } from 'sonner';
import { api, errorMessage, fieldErrors } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { STATUS_META, TRANSITIONS } from '@/lib/status';
import { isEmail } from '@/lib/format';
import { Button, Field, Modal } from '@/components/ui';
import { CustomerPicker } from '@/components/CustomerPicker';
import { RevealableInput } from '@/components/RevealableInput';
import { AddressAutocomplete } from '@/components/AddressAutocomplete';
import { FileDrop } from '@/components/FileDrop';
import { emptyPhone, isPhoneValid, PhoneInput, phoneToE164 } from '@/components/PhoneInput';
import type { OrderRef, OrderStatus } from '@/types';
import {
  BankAccountFields,
  ScheduleFields,
  emptyBankAccount,
  scheduleToPayload,
  validateBankAccount,
  validateSchedule,
  type BankAccountValues,
  type ScheduleValues,
} from './forms';

export function CompleteOrderModal({ order, onClose, onDone }: { order: OrderRef | null; onClose: () => void; onDone: () => void }) {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('ADMIN');
  const [bank, setBank] = useState<BankAccountValues>(emptyBankAccount());
  const [withSchedule, setWithSchedule] = useState(false);
  const [schedule, setSchedule] = useState<ScheduleValues>({ frequency: 'BIWEEKLY', firstPaymentDate: '', amount: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!order) return;
    setBank(emptyBankAccount(order.fullName));
    setWithSchedule(false);
    setSchedule({ frequency: 'BIWEEKLY', firstPaymentDate: '', amount: '' });
    setErrors({});
  }, [order]);

  async function submit() {
    if (!order) return;
    const e: Record<string, string> = { ...validateBankAccount(bank), ...(withSchedule ? validateSchedule(schedule) : {}) };
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      await api.patch(`/admin/orders/${order.id}/status`, {
        status: 'COMPLETED',
        completion: {
          bankAccount: { ...bank, accountNumber: bank.accountNumber.trim(), routingNumber: bank.routingNumber.trim(), verificationReference: bank.verificationReference || undefined },
          schedule: withSchedule ? scheduleToPayload(schedule) : undefined,
        },
      });
      toast.success(`${order.orderNumber} completed`);
      onDone();
      onClose();
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={!!order}
      onClose={onClose}
      size="lg"
      title={`Complete ${order?.orderNumber ?? ''}`}
      description="Enter the bank account details verified through the bank's authorized process."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="success" loading={busy} onClick={submit}>
            Complete order
          </Button>
        </>
      }
    >
      <div className="space-y-6">
        <BankAccountFields value={bank} onChange={setBank} errors={errors} />
        {isAdmin && (
          <section>
            <label className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
              <input type="checkbox" className="h-4 w-4 rounded border-slate-300 text-brand-600" checked={withSchedule} onChange={(e) => setWithSchedule(e.target.checked)} />
              Configure payment schedule now
            </label>
            {withSchedule && <ScheduleFields value={schedule} onChange={setSchedule} errors={errors} />}
          </section>
        )}
      </div>
    </Modal>
  );
}

// ── Hold / reject ───────────────────────────────────────────────
const QUICK_REASONS = ['Missing information', 'Invalid document', 'Blurry license image', 'Name does not match license', 'Recovery phone unreachable'];

export function HoldModal({ order, onClose, onDone }: { order: OrderRef | null; onClose: () => void; onDone: () => void }) {
  const options = order ? (['ON_HOLD', 'REJECTED'] as OrderStatus[]).filter((s) => TRANSITIONS[order.status].includes(s)) : [];
  const [status, setStatus] = useState<OrderStatus>('ON_HOLD');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!order) return;
    setStatus(options[0] ?? 'ON_HOLD');
    setReason('');
    setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order]);

  async function submit() {
    if (!order) return;
    if (reason.trim().length < 3) return setError('Enter a reason');
    setBusy(true);
    try {
      await api.patch(`/admin/orders/${order.id}/status`, { status, reason: reason.trim() });
      toast.success(`${order.orderNumber} marked as ${STATUS_META[status].label}`);
      onDone();
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={!!order}
      onClose={onClose}
      size="md"
      title={`Hold or reject ${order?.orderNumber ?? ''}`}
      description="Record the reason for this status change."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" loading={busy} onClick={submit}>
            {status === 'REJECTED' ? 'Reject order' : 'Put on hold'}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3">
          {(['ON_HOLD', 'REJECTED'] as OrderStatus[]).map((s) => (
            <button
              key={s}
              disabled={!options.includes(s)}
              onClick={() => setStatus(s)}
              className={clsx(
                'rounded-xl border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-40',
                status === s ? 'border-rose-400 bg-rose-50 ring-2 ring-rose-500/15' : 'border-slate-200 hover:border-slate-300',
              )}
            >
              <p className="font-semibold text-slate-900">{STATUS_META[s].label}</p>
              <p className="mt-0.5 text-[12px] text-slate-500">{s === 'ON_HOLD' ? 'Pause this application' : 'Application is closed'}</p>
            </button>
          ))}
        </div>
        <Field label="Reason" required error={error}>
          <textarea className="input min-h-[90px]" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={255} placeholder="Explain what is needed…" />
        </Field>
        <div className="flex flex-wrap gap-2">
          {QUICK_REASONS.map((r) => (
            <button key={r} onClick={() => setReason(r)} className="rounded-full bg-slate-100 px-2.5 py-1 text-[12px] text-slate-600 hover:bg-slate-200">
              {r}
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}

export function CreateOrderModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [fullName, setFullName] = useState('');
  const [ownerId, setOwnerId] = useState<number | null>(null);
  const [address, setAddress] = useState('');
  const [bankEmail, setBankEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState(emptyPhone);
  const [twoFactor, setTwoFactor] = useState('');
  const [front, setFront] = useState<File | null>(null);
  const [back, setBack] = useState<File | null>(null);
  const [ssn, setSsn] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;
    setFullName('');
    setOwnerId(null);
    setAddress('');
    setBankEmail('');
    setPassword('');
    setPhone(emptyPhone());
    setTwoFactor('');
    setFront(null);
    setBack(null);
    setSsn('');
    setErrors({});
  }, [open]);

  async function submit() {
    if (busy) return;
    const ssnValue = ssn.trim();
    const fields: Record<string, string> = {};
    if (fullName.trim().length < 2) fields.fullName = 'Enter the beneficiary name';
    if (!ownerId) fields.customerId = 'Select a customer as the owner';
    if (address.trim().length < 3) fields.address = 'Enter the address';
    if (!isEmail(bankEmail.trim())) fields.bankEmail = 'Enter a valid email';
    if (!password.trim()) fields.password = 'Enter a password';
    if (!isPhoneValid(phone)) fields.recoveryPhone = 'Enter a valid phone number';
    if (ssnValue && !/^(?:\d{9}|\d{3}-\d{2}-\d{4})$/.test(ssnValue)) fields.ssn = 'Enter a 9-digit SSN';
    setErrors(fields);
    if (Object.keys(fields).length || !ownerId || !front || !back) return;
    setBusy(true);
    setUploadProgress(null);
    try {
      const form = new FormData();
      form.set('fullName', fullName.trim());
      form.set('customerId', String(ownerId));
      form.set('address', address.trim());
      form.set('bankEmail', bankEmail.trim());
      form.set('password', password);
      form.set('recoveryPhone', phoneToE164(phone));
      if (twoFactor.trim()) form.set('twoFactor', twoFactor.trim());
      form.set('dlFront', front);
      form.set('dlBack', back);
      if (ssnValue) form.set('ssn', ssnValue);
      const { data } = await api.post<{ order: { orderNumber: string } }>('/admin/orders', form, {
        // Both full-size images travel in one request and can take longer on slow connections.
        timeout: 240_000,
        onUploadProgress: ({ progress }) => {
          if (progress !== undefined) setUploadProgress(Math.floor(progress * 100));
        },
      });
      toast.success('Order ' + data.order.orderNumber + ' created');
      onDone();
      onClose();
    } catch (err) {
      setErrors(fieldErrors(err));
      if (isAxiosError(err) && (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT')) {
        onDone();
        toast.error('The upload timed out before AccountFlow could confirm the order.');
      } else {
        toast.error(errorMessage(err));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={() => { if (!busy) onClose(); }} size="lg" title="Create order" footer={
      <>
        <Button variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button>
        <Button loading={busy} disabled={!front || !back} onClick={submit}>Create order</Button>
      </>
    }>
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Beneficiary name" required error={errors.fullName}>
            <input className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={120} />
          </Field>
          <Field label="Owner" required error={errors.customerId}>
            <CustomerPicker value={ownerId} onChange={setOwnerId} label="Order owner" error={!!errors.customerId} />
          </Field>
          <Field label="Email" required error={errors.bankEmail}>
            <input className="input" type="email" value={bankEmail} onChange={(e) => setBankEmail(e.target.value)} autoComplete="off" maxLength={191} />
          </Field>
          <Field label="Phone" required error={errors.recoveryPhone}>
            <PhoneInput value={phone} onChange={setPhone} error={!!errors.recoveryPhone} />
          </Field>
          <Field label="Password" required error={errors.password}>
            <RevealableInput label="Password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" spellCheck={false} maxLength={200} />
          </Field>
          <Field label="SSN" hint="Optional" error={errors.ssn}>
            <RevealableInput label="SSN" inputMode="numeric" autoComplete="off" spellCheck={false} value={ssn} onChange={(e) => setSsn(e.target.value)} maxLength={11} />
          </Field>
          <Field label="2FA Key" className="sm:col-span-2" hint="Optional" error={errors.twoFactor}>
            <input aria-label="2FA Key" className="input" type="text" value={twoFactor} onChange={(e) => setTwoFactor(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={200} />
          </Field>
          <Field label="Address" className="sm:col-span-2" required error={errors.address}>
            <AddressAutocomplete kind="order" value={address} onChange={setAddress} error={!!errors.address} placeholder="Search by street, city, or ZIP code" />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <FileDrop label="Driver’s license front" file={front} onFile={setFront} compact />
          <FileDrop label="Driver’s license back" file={back} onFile={setBack} compact />
        </div>
        {busy && (
          <p role="status" className="text-sm text-slate-600">
            {uploadProgress === 100 ? 'Saving order…' : `Uploading license images…${uploadProgress === null ? '' : ` ${uploadProgress}%`}`}
          </p>
        )}
      </div>
    </Modal>
  );
}
