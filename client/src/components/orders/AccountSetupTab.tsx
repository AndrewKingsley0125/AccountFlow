import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { BadgeCheck, CalendarClock, Eye, EyeOff, Landmark, Link2, Link2Off, Pencil, Plus, Wallet as WalletIcon } from 'lucide-react';
import { api, errorMessage, fieldErrors } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { qk } from '@/lib/queries';
import { FREQUENCY_LABEL, NETWORK_LABEL, formatDate, formatDay, maskAddress, money } from '@/lib/format';
import { TXN_TONE } from '@/lib/status';
import { Badge, Button, EmptyState, Field, IconButton, InfoItem, Modal, SectionTitle } from '@/components/ui';
import { WalletAddress } from '@/components/WalletAddress';
import type { OrderDetail, Wallet, WalletNetwork } from '@/types';
import { BankAccountFields, ScheduleFields, emptyBankAccount, scheduleToPayload, validateBankAccount, validateSchedule, type BankAccountValues, type ScheduleValues } from './forms';

function useRefresh(orderId: number) {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ['admin-order', orderId] });
    void qc.invalidateQueries({ queryKey: ['admin-orders'] });
    void qc.invalidateQueries({ queryKey: ['schedules'] });
    void qc.invalidateQueries({ queryKey: qk.reviewCounts });
  };
}

function BankAccountSection({ order, isAdmin }: { order: OrderDetail; isAdmin: boolean }) {
  const acc = order.bankAccount;
  const refresh = useRefresh(order.id);
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState<BankAccountValues>(emptyBankAccount(order.fullName));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [revealed, setRevealed] = useState<string | null>(null);

  useEffect(() => {
    if (!revealed) return;
    const t = setTimeout(() => setRevealed(null), 30_000);
    return () => clearTimeout(t);
  }, [revealed]);

  function startEdit() {
    setValues(
      acc
        ? { bankName: acc.bankName, accountHolderName: acc.accountHolderName, accountType: acc.accountType, currency: acc.currency, bankAddress: acc.bankAddress ?? '', accountNumber: '', routingNumber: acc.routingNumber, verificationReference: acc.verificationReference ?? '' }
        : emptyBankAccount(order.fullName),
    );
    setErrors({});
    setEditing(true);
  }

  async function save() {
    const e = validateBankAccount(values, !acc);
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      await api.put(`/admin/orders/${order.id}/bank-account`, { ...values, verificationReference: values.verificationReference || undefined });
      toast.success('Bank account saved');
      setEditing(false);
      refresh();
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function reveal() {
    try {
      const { data } = await api.post<{ accountNumber: string }>(`/admin/bank-accounts/${acc!.id}/reveal`);
      setRevealed(data.accountNumber);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  const canEnter = order.status === 'IN_PROGRESS' || order.status === 'COMPLETED';

  return (
    <section>
      <SectionTitle
        icon={<Landmark className="h-4 w-4" />}
        action={
          isAdmin && canEnter && !editing ? (
            <IconButton label={acc ? 'Edit bank account' : 'Add bank account details'} tone="blue" onClick={startEdit}>
              {acc ? <Pencil aria-hidden="true" className="h-4 w-4" /> : <Plus aria-hidden="true" className="h-4 w-4" />}
            </IconButton>
          ) : undefined
        }
      >
        Bank Account
      </SectionTitle>
      {editing ? (
        <div className="rounded-xl border border-slate-200 p-4">
          <BankAccountFields value={values} onChange={setValues} errors={errors} accountNumberOptional={!!acc} />
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button size="sm" loading={busy} onClick={save}>
              Save account
            </Button>
          </div>
        </div>
      ) : acc ? (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border border-slate-200 p-4">
          <InfoItem label="Bank name">{acc.bankName}</InfoItem>
          <InfoItem label="Account type">{acc.accountType === 'CHECKING' ? 'Checking' : 'Savings'}</InfoItem>
          <InfoItem label="Account number">
            <span className="flex items-center gap-1 font-mono">
              {revealed ?? `****${acc.accountLast4}`}
              {isAdmin && (
                <IconButton label={revealed ? 'Hide account number' : 'Reveal account number (audited)'} className="!h-6 !w-6" onClick={() => (revealed ? setRevealed(null) : reveal())}>
                  {revealed ? <EyeOff aria-hidden="true" className="h-3.5 w-3.5" /> : <Eye aria-hidden="true" className="h-3.5 w-3.5" />}
                </IconButton>
              )}
            </span>
          </InfoItem>
          <InfoItem label="Routing number">
            <span className="font-mono">{acc.routingNumber}</span>
          </InfoItem>
          <InfoItem label="Beneficiary account currency">{acc.currency}</InfoItem>
          <InfoItem label="Holder">{acc.accountHolderName}</InfoItem>
          <InfoItem label="Bank address" className="col-span-2">
            {acc.bankAddress ?? <span className="font-normal text-amber-700">Not recorded – edit to add</span>}
          </InfoItem>
          <InfoItem label="Verified">
            {formatDate(acc.verifiedAt)}
            {acc.verifiedBy && <span className="block text-[12px] font-normal text-slate-500">by {acc.verifiedBy.fullName}</span>}
          </InfoItem>
          {acc.verificationReference && <InfoItem label="Reference">{acc.verificationReference}</InfoItem>}
        </dl>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-300 p-4 text-[13px] text-slate-500">
          {canEnter ? 'No bank account recorded yet. Enter the details verified through the bank’s authorized process.' : 'Bank account details can be entered once the order is In Progress.'}
        </div>
      )}
    </section>
  );
}

function ScheduleSection({ order, isAdmin }: { order: OrderDetail; isAdmin: boolean }) {
  const acc = order.bankAccount;
  const refresh = useRefresh(order.id);
  const s = acc?.schedule;
  const [values, setValues] = useState<ScheduleValues>({ frequency: 'BIWEEKLY', firstPaymentDate: '', amount: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  function startEdit() {
    setValues(s ? { frequency: s.frequency, firstPaymentDate: s.firstPaymentDate.slice(0, 10), amount: s.amount ?? '' } : { frequency: 'BIWEEKLY', firstPaymentDate: '', amount: '' });
    setErrors({});
    setEditing(true);
  }

  async function save() {
    const e = validateSchedule(values);
    setErrors(e);
    if (Object.keys(e).length || !acc) return;
    setBusy(true);
    try {
      await api.put(`/admin/bank-accounts/${acc.id}/schedule`, scheduleToPayload(values));
      toast.success('Payment schedule saved');
      setEditing(false);
      refresh();
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <SectionTitle
        icon={<CalendarClock className="h-4 w-4" />}
        action={
          isAdmin && acc && !editing ? (
            <IconButton label={s ? 'Edit payment schedule' : 'Configure payment schedule'} tone="blue" onClick={startEdit}>
              {s ? <Pencil aria-hidden="true" className="h-4 w-4" /> : <CalendarClock aria-hidden="true" className="h-4 w-4" />}
            </IconButton>
          ) : undefined
        }
      >
        Payment Schedule
      </SectionTitle>
      {editing ? (
        <div className="rounded-xl border border-slate-200 p-4">
          <ScheduleFields value={values} onChange={setValues} errors={errors} />
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button size="sm" loading={busy} onClick={save}>
              Save schedule
            </Button>
          </div>
        </div>
      ) : s ? (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border border-slate-200 p-4">
          <InfoItem label="Frequency">{FREQUENCY_LABEL[s.frequency]}</InfoItem>
          <InfoItem label="Amount">{s.amount ? money(s.amount, s.currency) : '—'}</InfoItem>
          <InfoItem label="First payment">{formatDay(s.firstPaymentDate)}</InfoItem>
          <InfoItem label="Next payment">{formatDay(acc?.nextPaymentDate)}</InfoItem>
        </dl>
      ) : (
        <p className="rounded-xl border border-dashed border-slate-300 p-4 text-[13px] text-slate-500">{acc ? 'No schedule configured.' : 'Available after the bank account is recorded.'}</p>
      )}
    </section>
  );
}

function WalletRow({ wallet, order, isAdmin }: { wallet: Wallet; order: OrderDetail; isAdmin: boolean }) {
  const refresh = useRefresh(order.id);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [note, setNote] = useState('Ownership confirmed via signed message');
  const [busy, setBusy] = useState(false);
  const linked = wallet.bankAccountId === order.bankAccount?.id;

  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      refresh();
      setVerifyOpen(false);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="space-y-2 px-4 py-3">
      <div>
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <p className="min-w-0 break-words text-[13.5px] font-medium text-slate-800">{wallet.label}</p>
          <span className="text-[12px] text-slate-500">{NETWORK_LABEL[wallet.network]}</span>
        </div>
        <WalletAddress address={wallet.address} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {wallet.isVerified ? (
            <Badge tone="green">
              <BadgeCheck className="h-3 w-3" /> Verified
            </Badge>
          ) : (
            <Badge tone="amber">Unverified</Badge>
          )}
          {linked && <Badge tone="blue">Linked</Badge>}
        </div>
        {isAdmin && (!wallet.isVerified || order.bankAccount) && (
          <div className="ml-auto flex flex-wrap justify-end gap-1.5">
            {!wallet.isVerified && (
              <IconButton label="Verify wallet" tone="green" aria-haspopup="dialog" onClick={() => setVerifyOpen(true)}>
                <BadgeCheck aria-hidden="true" className="h-4 w-4" />
              </IconButton>
            )}
            {order.bankAccount && (
              <IconButton
                label={linked ? 'Unlink wallet' : 'Link wallet'}
                tone={linked ? 'amber' : 'blue'}
                loading={busy}
                onClick={() => run(() => api.patch(`/admin/wallets/${wallet.id}`, { bankAccountId: linked ? null : order.bankAccount!.id }), linked ? 'Wallet unlinked' : 'Wallet linked')}
              >
                {linked ? <Link2Off aria-hidden="true" className="h-4 w-4" /> : <Link2 aria-hidden="true" className="h-4 w-4" />}
              </IconButton>
            )}
          </div>
        )}
      </div>
      <Modal
        open={verifyOpen}
        onClose={() => setVerifyOpen(false)}
        size="sm"
        title="Verify wallet ownership"
        description="Only mark a wallet verified after confirming the customer controls it (e.g. a signed message). Never ask for private keys or seed phrases."
        footer={
          <>
            <Button variant="secondary" onClick={() => setVerifyOpen(false)}>
              Cancel
            </Button>
            <Button loading={busy} onClick={() => run(() => api.patch(`/admin/wallets/${wallet.id}/verify`, { isVerified: true, verificationNote: note }), 'Wallet verified')}>
              Mark verified
            </Button>
          </>
        }
      >
        <Field label="How was ownership verified?" required>
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </Modal>
    </li>
  );
}

function WalletsSection({ order, isAdmin }: { order: OrderDetail; isAdmin: boolean }) {
  const refresh = useRefresh(order.id);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<{ label: string; network: WalletNetwork; address: string }>({ label: 'Primary wallet', network: 'ETHEREUM', address: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function add() {
    setError('');
    if (form.address.trim().length < 10) return setError('Enter the public wallet address');
    setBusy(true);
    try {
      await api.post('/admin/wallets', { ownerId: order.customerId, bankAccountId: order.bankAccount?.id ?? null, label: form.label, network: form.network, address: form.address.trim() });
      toast.success('Wallet added – verify ownership before transfers');
      setAdding(false);
      setForm({ label: 'Primary wallet', network: 'ETHEREUM', address: '' });
      refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <SectionTitle
        icon={<WalletIcon className="h-4 w-4" />}
        action={
          isAdmin && !adding ? (
            <IconButton label="Add wallet" tone="blue" onClick={() => setAdding(true)}>
              <Plus aria-hidden="true" className="h-4 w-4" />
            </IconButton>
          ) : undefined
        }
      >
        Wallets
      </SectionTitle>
      {adding && (
        <div className="mb-3 space-y-3 rounded-xl border border-slate-200 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Label">
              <input className="input" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />
            </Field>
            <Field label="Network">
              <select className="input" value={form.network} onChange={(e) => setForm({ ...form, network: e.target.value as WalletNetwork })}>
                {(Object.keys(NETWORK_LABEL) as WalletNetwork[]).map((n) => (
                  <option key={n} value={n}>
                    {NETWORK_LABEL[n]}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Public address" error={error} hint="Public address only. Private keys and seed phrases are rejected.">
            <input className="input font-mono" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="0x…" autoComplete="off" />
          </Field>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button size="sm" loading={busy} onClick={add}>
              Add wallet
            </Button>
          </div>
        </div>
      )}
      {order.wallets.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 p-4 text-[13px] text-slate-500">No wallets on file for this customer.</p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {order.wallets.map((w) => (
            <WalletRow key={w.id} wallet={w} order={order} isAdmin={isAdmin} />
          ))}
        </ul>
      )}
    </section>
  );
}

function TransactionsSection({ order }: { order: OrderDetail }) {
  if (!order.bankAccount) return null;
  return (
    <section>
      <SectionTitle>Recent transactions</SectionTitle>
      {order.transactions.length === 0 ? (
        <EmptyState title="No transactions yet" className="py-6" />
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {order.transactions.slice(0, 6).map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13px]">
              <div className="min-w-0">
                <p className="font-medium text-slate-800">
                  {t.type === 'TRANSFER' ? `Transfer to ${t.wallet ? maskAddress(t.wallet.address) : 'wallet'}` : t.description ?? t.type}
                </p>
                <p className="text-[12px] text-slate-500">
                  {t.reference} · {formatDay(t.scheduledFor ?? t.createdAt)}
                </p>
              </div>
              <div className="text-right">
                <p className="font-semibold text-slate-900">{money(t.amount, t.currency)}</p>
                <Badge tone={TXN_TONE[t.status]}>{t.status.toLowerCase()}</Badge>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function AccountSetupTab({ order }: { order: OrderDetail }) {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('ADMIN');
  return (
    <div className="space-y-7">
      {!isAdmin && <p className="rounded-lg bg-slate-50 px-3 py-2 text-[12.5px] text-slate-500">Read-only: account setup changes require an administrator.</p>}
      <BankAccountSection order={order} isAdmin={isAdmin} />
      <ScheduleSection order={order} isAdmin={isAdmin} />
      {isAdmin && order.customerId !== null && <WalletsSection order={order} isAdmin={isAdmin} />}
      <TransactionsSection order={order} />
    </div>
  );
}
