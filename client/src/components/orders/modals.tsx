import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { toast } from 'sonner';
import { CheckCircle2, ShieldAlert, XCircle } from 'lucide-react';
import { api, errorMessage, fieldErrors, unwrap } from '@/lib/api';
import { useOrderDetail } from '@/lib/queries';
import { STATUS_META, TRANSITIONS } from '@/lib/status';
import { isEmail } from '@/lib/format';
import { Button, Field, Modal, Skeleton } from '@/components/ui';
import { FileDrop } from '@/components/FileDrop';
import type { OrderRef, OrderStatus, User } from '@/types';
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

function Check({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className={clsx('flex items-center gap-2 text-[13px]', ok ? 'text-emerald-700' : 'text-rose-700')}>
      {ok ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
      {children}
    </li>
  );
}

// ── Complete order ──────────────────────────────────────────────
export function CompleteOrderModal({ order, onClose, onDone }: { order: OrderRef | null; onClose: () => void; onDone: () => void }) {
  const { data: detail, isLoading } = useOrderDetail(order?.id ?? null);
  const [bank, setBank] = useState<BankAccountValues>(emptyBankAccount());
  const [withSchedule, setWithSchedule] = useState(true);
  const [schedule, setSchedule] = useState<ScheduleValues>({ frequency: 'BIWEEKLY', firstPaymentDate: '', amount: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!order) return;
    setBank(emptyBankAccount(order.fullName));
    setSchedule({ frequency: 'BIWEEKLY', firstPaymentDate: '', amount: '' });
    setErrors({});
  }, [order]);

  const existing = detail?.bankAccount;
  const docsOk = detail?.documentStatus === 'VERIFIED';
  const emailOk = !!detail?.bankEmailVerifiedAt;

  async function submit() {
    if (!order) return;
    const e: Record<string, string> = { ...(existing ? {} : validateBankAccount(bank)), ...(withSchedule ? validateSchedule(schedule) : {}) };
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      await api.patch(`/admin/orders/${order.id}/status`, {
        status: 'COMPLETED',
        completion: {
          bankAccount: existing
            ? undefined
            : { ...bank, accountNumber: bank.accountNumber.trim(), routingNumber: bank.routingNumber.trim(), verificationReference: bank.verificationReference || undefined },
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
          <Button variant="success" loading={busy} disabled={isLoading || !docsOk || !emailOk} onClick={submit}>
            Complete order
          </Button>
        </>
      }
    >
      {isLoading || !detail ? (
        <div className="space-y-3">
          <Skeleton className="h-16" />
          <Skeleton className="h-40" />
        </div>
      ) : (
        <div className="space-y-6">
          <div className="rounded-xl bg-slate-50 p-4">
            <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-slate-500">Pre-completion checks</p>
            <ul className="space-y-1.5">
              <Check ok={docsOk}>Both sides of the driver's license verified</Check>
              <Check ok={emailOk}>Bank registration email verified by the customer</Check>
            </ul>
            {(!docsOk || !emailOk) && <p className="mt-2 text-[12.5px] text-slate-500">Resolve the failed checks before completing this order.</p>}
          </div>

          <section>
            <h4 className="mb-3 text-[14px] font-semibold text-slate-900">Verified bank account</h4>
            {existing ? (
              <div className="rounded-xl border border-slate-200 p-4 text-[13px] text-slate-700">
                {existing.bankName} · {existing.accountType === 'CHECKING' ? 'Checking' : 'Savings'} · {existing.currency} · ****{existing.accountLast4} · Routing {existing.routingNumber}
                {existing.bankAddress && <p className="mt-1 text-slate-500">{existing.bankAddress}</p>}
                <p className="mt-1 text-[12px] text-slate-500">Already recorded – edit it from the Account &amp; Setup tab if needed.</p>
              </div>
            ) : (
              <BankAccountFields value={bank} onChange={setBank} errors={errors} />
            )}
          </section>

          <section>
            <label className="mb-3 flex items-center gap-2 text-[14px] font-semibold text-slate-900">
              <input type="checkbox" className="h-4 w-4 rounded border-slate-300 text-brand-600" checked={withSchedule} onChange={(e) => setWithSchedule(e.target.checked)} />
              Configure payment schedule now
            </label>
            {withSchedule && <ScheduleFields value={schedule} onChange={setSchedule} errors={errors} />}
          </section>
        </div>
      )}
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
    if (reason.trim().length < 3) return setError('Give the customer a clear reason');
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
      description="The customer will be notified with the reason you provide."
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
              <p className="mt-0.5 text-[12px] text-slate-500">{s === 'ON_HOLD' ? 'Customer can fix and re-submit' : 'Application is closed'}</p>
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

// ── Create order (admin, for an existing customer) ──────────────
interface CustomerRow extends User {
  counts: { orders: number };
}

export function CreateOrderModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [search, setSearch] = useState('');
  const { data: customers = [], isFetching } = useQuery({
    queryKey: ['customers-picker', search],
    queryFn: () => unwrap(api.get<{ customers: CustomerRow[] }>('/admin/customers', { params: { search: search || undefined } })).then((d) => d.customers),
    enabled: open,
  });
  const [customerId, setCustomerId] = useState<number | null>(null);
  const [form, setForm] = useState({ fullName: '', bankEmail: '', recoveryPhone: '', password: '', additionalInfo: '' });
  const [front, setFront] = useState<File | null>(null);
  const [back, setBack] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setCustomerId(null);
      setForm({ fullName: '', bankEmail: '', recoveryPhone: '', password: '', additionalInfo: '' });
      setFront(null);
      setBack(null);
      setErrors({});
      setSearch('');
    }
  }, [open]);

  function pick(c: CustomerRow) {
    setCustomerId(c.id);
    setForm((f) => ({ ...f, fullName: c.fullName, bankEmail: c.email, recoveryPhone: c.phone ?? '' }));
  }

  async function submit() {
    const e: Record<string, string> = {};
    if (!customerId) e.customerId = 'Select a customer';
    if (form.fullName.trim().length < 2) e.fullName = 'Enter the full name';
    if (!isEmail(form.bankEmail)) e.bankEmail = 'Enter a valid email';
    if (form.recoveryPhone.replace(/\D/g, '').length < 10) e.recoveryPhone = 'Enter a valid phone number';
    setErrors(e);
    if (Object.keys(e).length) return;
    const fd = new FormData();
    fd.set('customerId', String(customerId));
    fd.set('fullName', form.fullName.trim());
    fd.set('bankEmail', form.bankEmail.trim());
    fd.set('recoveryPhone', form.recoveryPhone.trim());
    if (form.password.trim()) fd.set('password', form.password.trim());
    if (form.additionalInfo.trim()) fd.set('additionalInfo', form.additionalInfo.trim());
    if (front) fd.set('dlFront', front);
    if (back) fd.set('dlBack', back);
    setBusy(true);
    try {
      const { data } = await api.post<{ order: { orderNumber: string } }>('/admin/orders', fd);
      toast.success(`Order ${data.order.orderNumber} created`);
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
      open={open}
      onClose={onClose}
      size="lg"
      title="Create order"
      description="Create a bank account order on behalf of an existing customer."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} onClick={submit}>
            Create order
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <Field label="Customer" required error={errors.customerId}>
          <input className="input mb-2" placeholder="Search customers by name or email…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <div className="scrollbar-thin max-h-40 overflow-y-auto rounded-lg border border-slate-200">
            {customers.length === 0 ? (
              <p className="p-3 text-[13px] text-slate-500">{isFetching ? 'Searching…' : 'No customers found'}</p>
            ) : (
              customers.slice(0, 30).map((c) => (
                <button
                  key={c.id}
                  onClick={() => pick(c)}
                  className={clsx('flex w-full items-center justify-between px-3 py-2 text-left text-[13px] hover:bg-slate-50', customerId === c.id && 'bg-brand-50')}
                >
                  <span>
                    <span className="font-medium text-slate-800">{c.fullName}</span> <span className="text-slate-500">· {c.email}</span>
                  </span>
                  <span className="text-[12px] text-slate-400">{c.counts.orders} orders</span>
                </button>
              ))
            )}
          </div>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Account name" required error={errors.fullName} hint="Name the account is opened under">
            <input className="input" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="Person or business name" />
          </Field>
          <Field label="Bank registration email" required error={errors.bankEmail} hint="The customer must still verify this email">
            <input className="input" value={form.bankEmail} onChange={(e) => setForm({ ...form, bankEmail: e.target.value })} />
          </Field>
          <Field label="Recovery phone" required error={errors.recoveryPhone}>
            <input className="input" value={form.recoveryPhone} onChange={(e) => setForm({ ...form, recoveryPhone: e.target.value })} />
          </Field>
          <Field label="Password" error={errors.password} hint="Optional when creating on behalf of a customer">
            <input className="input" type="password" autoComplete="off" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </Field>
        </div>
        <Field label="Additional information" hint="Optional">
          <textarea className="input min-h-[70px]" maxLength={2000} value={form.additionalInfo} onChange={(e) => setForm({ ...form, additionalInfo: e.target.value })} placeholder="Any extra context for this order" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <FileDrop label="Driver's license – front" file={front} onFile={setFront} compact />
          <FileDrop label="Driver's license – back" file={back} onFile={setBack} compact />
        </div>
        <p className="flex items-center gap-2 text-[12.5px] text-slate-500">
          <ShieldAlert className="h-4 w-4 text-amber-500" /> Orders created here start in New. The customer must still verify the bank email before completion.
        </p>
      </div>
    </Modal>
  );
}
