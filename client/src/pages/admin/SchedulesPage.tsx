import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowDownToLine, CheckCheck, Pencil, Trash2 } from 'lucide-react';
import { api, errorMessage, fieldErrors, unwrap } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { FREQUENCY_LABEL, NETWORK_LABEL, formatDay, money } from '@/lib/format';
import { qk, useRecordReview } from '@/lib/queries';
import { Badge, Button, EmptyState, ErrorState, IconButton, Modal, PageHeader, Skeleton, Table, Td, Th } from '@/components/ui';
import { DeleteRecordDialog } from '@/components/DeleteRecordDialog';
import { WalletAddress } from '@/components/WalletAddress';
import { ScheduleFields, scheduleToPayload, validateSchedule, type ScheduleValues } from '@/components/orders/forms';
import type { Schedule, Wallet } from '@/types';

interface Row extends Schedule {
  updatedAt: string;
  nextPaymentDate: string | null;
  dueToday: boolean;
  unread: boolean;
  withdrawalReference: string | null;
  canWithdraw: boolean;
  bankAccount: {
    id: number;
    bankName: string;
    accountLast4: string;
    owner: { id: number; fullName: string; email: string } | null;
    accountHolderName: string;
    order: { id: number; orderNumber: string };
    wallets: Pick<Wallet, 'id' | 'network' | 'address'>[];
  };
}

export default function SchedulesPage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('ADMIN');
  const qc = useQueryClient();
  const review = useRecordReview();
  const { data = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['schedules'],
    queryFn: () => unwrap(api.get<{ schedules: Row[] }>('/admin/payment-schedules')).then((d) => d.schedules),
    refetchInterval: 30_000,
  });
  const [editing, setEditing] = useState<Row | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [values, setValues] = useState<ScheduleValues>({ frequency: 'BIWEEKLY', firstPaymentDate: '', amount: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [withdrawing, setWithdrawing] = useState<number | null>(null);

  function edit(s: Row) {
    setEditing(s);
    setValues({ frequency: s.frequency, firstPaymentDate: s.firstPaymentDate.slice(0, 10), amount: s.amount ?? '' });
    setErrors({});
  }

  async function save() {
    if (!editing) return;
    const e = validateSchedule(values);
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      await api.put(`/admin/bank-accounts/${editing.bankAccount.id}/schedule`, scheduleToPayload(values));
      toast.success('Schedule updated');
      setEditing(null);
      void qc.invalidateQueries({ queryKey: ['schedules'] });
      void qc.invalidateQueries({ queryKey: qk.reviewCounts });
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function withdraw(schedule: Row) {
    if (!schedule.nextPaymentDate || withdrawing !== null) return;
    setWithdrawing(schedule.id);
    try {
      const { data } = await api.post<{ transaction: { reference: string } }>(`/admin/payment-schedules/${schedule.id}/withdraw`, {
        date: schedule.nextPaymentDate, version: schedule.updatedAt,
      });
      toast.success(`${data.transaction.reference} added to Payments as pending`);
      void qc.invalidateQueries({ queryKey: ['transactions'] });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      void qc.invalidateQueries({ queryKey: ['schedules'] });
      void qc.invalidateQueries({ queryKey: qk.reviewCounts });
      setWithdrawing(null);
    }
  }

  function markReviewed(schedule: Row) {
    if (!schedule.nextPaymentDate) return;
    review.mutate({ kind: 'PAYMENT_SCHEDULE', id: schedule.id, version: schedule.nextPaymentDate }, {
      onError: (error) => toast.error(errorMessage(error)),
    });
  }

  return (
    <div>
      <PageHeader title="Payment Schedules" subtitle="First payment date and payment frequency for each completed account" />
      {isError ? (
        <ErrorState message="Could not load schedules." onRetry={() => refetch()} />
      ) : (
        <div className="card overflow-hidden">
          <Table
            head={
              <tr>
                <Th>Customer</Th>
                <Th>Account</Th>
                <Th>Wallet address</Th>
                <Th>Frequency</Th>
                <Th>Amount</Th>
                <Th>First payment</Th>
                <Th>Next payment</Th>
                <Th>Status</Th>
                <Th>Actions</Th>
              </tr>
            }
            empty={!isLoading && data.length === 0 ? <EmptyState title="No payment schedules" description="Configure schedules when completing orders." /> : undefined}
          >
            {isLoading
              ? Array.from({ length: 6 }).map((_, i) => <tr key={i}><Td colSpan={9}><Skeleton className="h-8" /></Td></tr>)
              : data.map((s) => (
                  <tr key={s.id}>
                    <Td>
                      <p className="font-medium text-slate-800">{s.bankAccount.owner?.fullName ?? s.bankAccount.accountHolderName}</p>
                      {isAdmin ? (
                        <Link to={`/admin/orders?order=${s.bankAccount.order.id}`} className="text-[12px] text-brand-700 hover:underline">{s.bankAccount.order.orderNumber}</Link>
                      ) : (
                        <p className="text-[12px] text-slate-500">{s.bankAccount.order.orderNumber}</p>
                      )}
                    </Td>
                    <Td className="whitespace-nowrap">{s.bankAccount.bankName} · ****{s.bankAccount.accountLast4}</Td>
                    <Td className="min-w-[220px]">
                      {s.bankAccount.wallets.length ? (
                        <ul className="max-w-[360px] space-y-2">
                          {s.bankAccount.wallets.map((wallet) => (
                            <li key={wallet.id}>
                              <p className="text-xs text-slate-500">{NETWORK_LABEL[wallet.network]}</p>
                              <WalletAddress address={wallet.address} />
                            </li>
                          ))}
                        </ul>
                      ) : <span className="text-xs text-slate-500">No wallet linked</span>}
                    </Td>
                    <Td className="whitespace-nowrap">{FREQUENCY_LABEL[s.frequency]}</Td>
                    <Td className="whitespace-nowrap font-medium">
                      {s.amount && Number(s.amount) > 0 ? money(s.amount, s.currency) : s.dueToday ? 'Amount needed' : '—'}
                    </Td>
                    <Td className="whitespace-nowrap">{formatDay(s.firstPaymentDate)}</Td>
                    <Td className="whitespace-nowrap font-medium text-slate-900">
                      {formatDay(s.nextPaymentDate)}
                      {s.dueToday && <p className="text-xs text-brand-700">Due today</p>}
                    </Td>
                    <Td>
                      {s.isActive ? <Badge tone="green">Active</Badge> : <Badge>Paused</Badge>}
                      {s.withdrawalReference && <p className="mt-1 text-xs text-slate-500">{s.withdrawalReference}</p>}
                    </Td>
                    <Td>
                      <div className="flex items-center justify-end gap-1 whitespace-nowrap">
                        {s.unread && (
                          <IconButton label="Mark schedule reviewed" disabled={review.isPending} onClick={() => markReviewed(s)}>
                            <CheckCheck className="h-4 w-4" />
                          </IconButton>
                        )}
                        {isAdmin ? (
                          <>
                            <IconButton label="Edit schedule" onClick={() => edit(s)}><Pencil className="h-4 w-4" /></IconButton>
                            <IconButton label="Delete payment schedule" className="hover:text-rose-600" onClick={() => setDeleting(s)}><Trash2 className="h-4 w-4" /></IconButton>
                          </>
                        ) : s.canWithdraw ? (
                          <Button size="sm" variant="secondary" icon={<ArrowDownToLine className="h-3.5 w-3.5" />} loading={withdrawing === s.id} disabled={withdrawing !== null} onClick={() => withdraw(s)}>
                            Withdraw
                          </Button>
                        ) : null}
                      </div>
                    </Td>
                  </tr>
                ))}
          </Table>
        </div>
      )}
      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        size="lg"
        title="Edit payment schedule"
        description={editing ? `${editing.bankAccount.owner?.fullName ?? editing.bankAccount.accountHolderName} · ${editing.bankAccount.bankName} ****${editing.bankAccount.accountLast4}` : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
            <Button loading={busy} onClick={save}>Save schedule</Button>
          </>
        }
      >
        <ScheduleFields value={values} onChange={setValues} errors={errors} />
      </Modal>
      {deleting && (
        <DeleteRecordDialog
          target={{ resource: 'payment-schedules', id: deleting.id, label: `${deleting.bankAccount.bankName} · ••••${deleting.bankAccount.accountLast4}` }}
          onClose={() => setDeleting(null)}
        />
      )}
    </div>
  );
}
