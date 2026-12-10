import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowDownLeft, ArrowUpRight, CircleCheck, CircleX, Plus, SlidersHorizontal, Trash2 } from 'lucide-react';
import { api, errorMessage, unwrap } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDateTime, formatDay, maskAddress, money } from '@/lib/format';
import { qk, useViewPageRecords } from '@/lib/queries';
import { TXN_TONE } from '@/lib/status';
import { Badge, Button, EmptyState, ErrorState, Field, ActionButton, Modal, PageHeader, Pagination, SearchInput, Skeleton, Table, Td, Th } from '@/components/ui';
import { DeleteRecordDialog } from '@/components/DeleteRecordDialog';
import { PAYMENT_RIBBON, RibbonCell } from '@/components/ReviewRibbon';
import type { BankAccount, BankAccountNumbers, Paged, Transaction, TransactionType, Wallet } from '@/types';

const PAYMENT_STATUSES = ['PENDING', 'COMPLETED', 'FAILED'] as const;
type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
type PaymentRow = Transaction & {
  bankAccount: Transaction['bankAccount'] & BankAccountNumbers;
  unread: boolean;
  reviewVersion: string;
};

interface Summary {
  status: PaymentStatus;
  count: number;
  amount: string | number;
}

function NewTransactionModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const { data: accounts = [] } = useQuery({
    queryKey: ['bank-accounts', ''],
    queryFn: () => unwrap(api.get<{ accounts: (BankAccount & { owner: { id: number; fullName: string } | null })[] }>('/admin/bank-accounts')).then((d) => d.accounts),
    enabled: open,
  });
  const { data: wallets = [] } = useQuery({
    queryKey: ['wallets', ''],
    queryFn: () => unwrap(api.get<{ wallets: (Wallet & { owner: { id: number } })[] }>('/admin/wallets')).then((d) => d.wallets),
    enabled: open,
  });
  const [form, setForm] = useState({ bankAccountId: '', type: 'PAYMENT' as TransactionType, amount: '', walletId: '', description: '', scheduledFor: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const account = accounts.find((a) => String(a.id) === form.bankAccountId);
  const eligible = wallets.filter((w) => account && w.ownerId === account.ownerId);

  async function save() {
    setError('');
    if (!form.bankAccountId) return setError('Choose a bank account');
    const amount = Number(form.amount.replace(/,/g, ''));
    if (!(amount > 0)) return setError('Enter a positive amount');
    if (form.type === 'TRANSFER' && !form.walletId) return setError('Choose a verified destination wallet');
    setBusy(true);
    try {
      await api.post('/admin/transactions', {
        bankAccountId: Number(form.bankAccountId),
        type: form.type,
        amount,
        walletId: form.type === 'TRANSFER' ? Number(form.walletId) : null,
        description: form.description || undefined,
        scheduledFor: form.scheduledFor || null,
      });
      toast.success('Transaction recorded as pending');
      onDone();
      onClose();
      setForm({ bankAccountId: '', type: 'PAYMENT', amount: '', walletId: '', description: '', scheduledFor: '' });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New transaction"
      description="Records a pending transaction for an administrator to confirm or mark failed."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={busy} onClick={save}>Create</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Bank account" required>
          <select className="input" value={form.bankAccountId} onChange={(e) => setForm({ ...form, bankAccountId: e.target.value, walletId: '' })}>
            <option value="">Select…</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.owner?.fullName ?? a.accountHolderName} · {a.bankName} ****{a.accountLast4}</option>)}
          </select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Type">
            <select className="input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as TransactionType })}>
              <option value="PAYMENT">Payment</option>
              <option value="TRANSFER">Transfer to wallet</option>
              <option value="ADJUSTMENT">Adjustment</option>
            </select>
          </Field>
          <Field label="Amount (USD)" required>
            <input className="input" inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0.00" />
          </Field>
        </div>
        {form.type === 'TRANSFER' && (
          <Field label="Destination wallet" required hint="Only the account owner's verified wallets are eligible">
            <select className="input" value={form.walletId} onChange={(e) => setForm({ ...form, walletId: e.target.value })} disabled={!account}>
              <option value="">{account ? 'Select…' : 'Choose an account first'}</option>
              {eligible.map((w) => (
                <option key={w.id} value={w.id} disabled={!w.isVerified}>
                  {w.label} · {maskAddress(w.address)} {w.isVerified ? '' : '(unverified)'}
                </option>
              ))}
            </select>
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Scheduled for">
            <input type="date" className="input" value={form.scheduledFor} onChange={(e) => setForm({ ...form, scheduledFor: e.target.value })} />
          </Field>
          <Field label="Description">
            <input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} maxLength={255} />
          </Field>
        </div>
        {error && <p className="text-[13px] text-rose-600">{error}</p>}
      </div>
    </Modal>
  );
}

const ACTIONS = [
  { action: 'confirm', label: 'Confirm payment', tone: 'green', icon: CircleCheck },
  { action: 'fail', label: 'Mark payment failed', tone: 'red', icon: CircleX },
] as const;

export default function PaymentsPage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('ADMIN');
  const qc = useQueryClient();
  const [filters, setFilters] = useState({ search: '', type: '', status: '' });
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Transaction | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const params = { page, pageSize: 20, search: filters.search || undefined, type: filters.type || undefined, status: filters.status || undefined };
  const { data, isLoading, isError, isPlaceholderData, refetch } = useQuery({
    queryKey: ['transactions', params],
    queryFn: ({ signal }) => unwrap(api.get<Paged<PaymentRow> & { summary: Summary[] }>('/admin/transactions', {
      params: { ...params, includeBankNumbers: true }, signal,
    })),
    gcTime: 0,
    placeholderData: (p) => p,
    refetchInterval: 30_000,
  });
  const showRibbon = useViewPageRecords('PAYMENT', isError || isPlaceholderData ? undefined : data?.items);

  function refresh() {
    void qc.invalidateQueries({ queryKey: ['transactions'] });
    void qc.invalidateQueries({ queryKey: qk.reviewCounts });
  }

  async function act(t: PaymentRow, action: 'confirm' | 'fail') {
    setBusy(`${t.id}:${action}`);
    try {
      await api.post(`/admin/transactions/${t.id}/${action}`);
      toast.success(`${t.reference} ${action === 'confirm' ? 'confirmed' : 'marked failed'}`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      refresh();
      setBusy(null);
    }
  }

  const sum = (s: PaymentStatus) => data?.summary.find((x) => x.status === s);
  const set = (k: keyof typeof filters) => (v: string) => (setPage(1), setFilters((f) => ({ ...f, [k]: v })));

  return (
    <div>
      <PageHeader
        title="Payments"
        subtitle="Review payments and their status"
        actions={isAdmin && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>New transaction</Button>}
      />

      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        {PAYMENT_STATUSES.map((s) => (
          <button key={s} onClick={() => set('status')(filters.status === s ? '' : s)} className={`card p-4 text-left transition hover:border-slate-300 ${filters.status === s ? 'ring-2 ring-brand-500/30' : ''}`}>
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-medium capitalize text-slate-500">{s.toLowerCase()}</span>
              <Badge tone={TXN_TONE[s]}>{sum(s)?.count ?? 0}</Badge>
            </div>
            <p className="mt-2 text-[22px] font-bold tracking-tight text-slate-900">{money(sum(s)?.amount ?? 0)}</p>
          </button>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchInput value={filters.search} onChange={set('search')} placeholder="Reference, customer, description…" className="w-full sm:w-72" />
        <SlidersHorizontal className="ml-1 h-4 w-4 text-slate-400" />
        <select className="input h-9 w-auto" value={filters.type} onChange={(e) => set('type')(e.target.value)}>
          <option value="">All types</option>
          <option value="PAYMENT">Payments</option>
          <option value="TRANSFER">Transfers</option>
          <option value="ADJUSTMENT">Adjustments</option>
        </select>
        <select className="input h-9 w-auto" value={filters.status} onChange={(e) => set('status')(e.target.value)}>
          <option value="">All statuses</option>
          {PAYMENT_STATUSES.map((s) => <option key={s} value={s}>{s.charAt(0) + s.slice(1).toLowerCase()}</option>)}
        </select>
      </div>

      {isError ? (
        <ErrorState message="Could not load transactions." onRetry={() => refetch()} />
      ) : (
        <div className="card overflow-hidden">
          <Table
            head={
              <tr>
                <Th>Reference</Th>
                <Th>Customer</Th>
                <Th>Routing number</Th>
                <Th>Account number</Th>
                <Th>Type</Th>
                <Th>Destination</Th>
                <Th>Date</Th>
                <Th className="text-right">Amount</Th>
                <Th>Status</Th>
                {isAdmin && <Th>Actions</Th>}
              </tr>
            }
            empty={!isLoading && data?.items.length === 0 ? <EmptyState title="No transactions match" /> : undefined}
          >
            {isLoading || !data
              ? Array.from({ length: 8 }).map((_, i) => <tr key={i}><Td colSpan={isAdmin ? 10 : 9}><Skeleton className="h-8" /></Td></tr>)
              : data.items.map((t) => (
                  <tr key={t.id}>
                    <RibbonCell label={showRibbon(t) ? PAYMENT_RIBBON[t.status] : undefined} className="font-mono text-[12.5px] text-slate-700">{t.reference}</RibbonCell>
                    <Td>
                      <p className="font-medium text-slate-800">{t.bankAccount.owner?.fullName ?? t.bankAccount.accountHolderName}</p>
                      <p className="text-[12px] text-slate-500">{t.bankAccount.bankName}</p>
                    </Td>
                    <Td className="whitespace-nowrap font-mono">{t.bankAccount.routingNumber}</Td>
                    <Td className="whitespace-nowrap font-mono">{t.bankAccount.accountNumber ?? 'Unavailable'}</Td>
                    <Td>
                      <span className="inline-flex items-center gap-1.5">
                        {t.type === 'TRANSFER' ? <ArrowUpRight className="h-4 w-4 text-violet-500" /> : <ArrowDownLeft className="h-4 w-4 text-emerald-600" />}
                        {t.type.charAt(0) + t.type.slice(1).toLowerCase()}
                      </span>
                    </Td>
                    <Td className="font-mono text-[12.5px] text-slate-500">
                      {t.type === 'TRANSFER' ? (t.wallet ? maskAddress(t.wallet.address) : 'Wallet unavailable') : 'Bank account'}
                    </Td>
                    <Td className="whitespace-nowrap">
                      {t.scheduledFor ? formatDay(t.scheduledFor) : formatDateTime(t.createdAt)}
                    </Td>
                    <Td className="whitespace-nowrap text-right font-semibold tabular-nums text-slate-900">{money(t.amount, t.currency)}</Td>
                    <Td><Badge tone={TXN_TONE[t.status]}>{t.status.charAt(0) + t.status.slice(1).toLowerCase()}</Badge></Td>
                    {isAdmin && <Td>
                      <div className="flex items-center gap-1 whitespace-nowrap">
                        {t.status === 'PENDING' && ACTIONS.map(({ action, tone, label, icon: Icon }) => (
                          <ActionButton key={action} label={label} tone={tone} loading={busy === `${t.id}:${action}`} disabled={!!busy} onClick={() => act(t, action)}>
                            <Icon aria-hidden="true" className="h-4 w-4" />
                          </ActionButton>
                        ))}
                        <ActionButton label="Delete transaction" tone="red" aria-haspopup="dialog" disabled={!!busy} onClick={() => setDeleting(t)}><Trash2 aria-hidden="true" className="h-4 w-4" /></ActionButton>
                      </div>
                    </Td>}
                  </tr>
                ))}
          </Table>
          {data && <Pagination page={page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
        </div>
      )}
      <NewTransactionModal open={creating} onClose={() => setCreating(false)} onDone={refresh} />
      {deleting && (
        <DeleteRecordDialog
          target={{ resource: 'transactions', id: deleting.id, label: deleting.reference }}
          onClose={() => setDeleting(null)}
          onDeleted={() => { if (page > 1 && data?.items.length === 1) setPage(page - 1); }}
        />
      )}
    </div>
  );
}
