import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CalendarPlus, Pencil, Trash2 } from 'lucide-react';
import { api, errorMessage, fieldErrors, unwrap } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { FREQUENCY_LABEL, formatDay, money } from '@/lib/format';
import { Badge, Button, EmptyState, ErrorState, IconButton, Modal, PageHeader, Skeleton, Table, Td, Th } from '@/components/ui';
import { DeleteRecordDialog } from '@/components/DeleteRecordDialog';
import { ScheduleFields, scheduleToPayload, validateSchedule, type ScheduleValues } from '@/components/orders/forms';
import type { Schedule } from '@/types';

interface Row extends Schedule {
  nextPaymentDate: string | null;
  bankAccount: {
    id: number;
    bankName: string;
    accountLast4: string;
    owner: { id: number; fullName: string; email: string } | null;
    accountHolderName: string;
    order: { id: number; orderNumber: string };
  };
}

export default function SchedulesPage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('ADMIN');
  const qc = useQueryClient();
  const { data = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['schedules'],
    queryFn: () => unwrap(api.get<{ schedules: Row[] }>('/admin/payment-schedules')).then((d) => d.schedules),
  });
  const [editing, setEditing] = useState<Row | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [values, setValues] = useState<ScheduleValues>({ frequency: 'BIWEEKLY', firstPaymentDate: '', amount: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<number | 'save' | null>(null);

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
    setBusy('save');
    try {
      await api.put(`/admin/bank-accounts/${editing.bankAccount.id}/schedule`, scheduleToPayload(values));
      toast.success('Schedule updated');
      setEditing(null);
      void qc.invalidateQueries({ queryKey: ['schedules'] });
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function generate(s: Row) {
    setBusy(s.id);
    try {
      const { data } = await api.post<{ transaction: { reference: string } }>(`/admin/payment-schedules/${s.id}/generate`);
      toast.success(`Pending payment ${data.transaction.reference} created – authorize it on the Payments page`);
      void qc.invalidateQueries({ queryKey: ['transactions'] });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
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
                <Th>Frequency</Th>
                <Th>Amount</Th>
                <Th>First payment</Th>
                <Th>Next payment</Th>
                <Th>Status</Th>
                {isAdmin && <Th />}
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
                      <Link to={`/admin/orders?order=${s.bankAccount.order.id}`} className="text-[12px] text-brand-700 hover:underline">{s.bankAccount.order.orderNumber}</Link>
                    </Td>
                    <Td className="whitespace-nowrap">{s.bankAccount.bankName} · ****{s.bankAccount.accountLast4}</Td>
                    <Td className="whitespace-nowrap">{FREQUENCY_LABEL[s.frequency]}</Td>
                    <Td className="whitespace-nowrap font-medium">{s.amount ? money(s.amount, s.currency) : '—'}</Td>
                    <Td className="whitespace-nowrap">{formatDay(s.firstPaymentDate)}</Td>
                    <Td className="whitespace-nowrap font-medium text-slate-900">{formatDay(s.nextPaymentDate)}</Td>
                    <Td>{s.isActive ? <Badge tone="green">Active</Badge> : <Badge>Paused</Badge>}</Td>
                    {isAdmin && (
                      <Td>
                        <div className="flex justify-end gap-1">
                          <Button size="sm" variant="ghost" icon={<CalendarPlus className="h-3.5 w-3.5" />} loading={busy === s.id} disabled={!s.isActive || !s.amount} onClick={() => generate(s)} title="Create the next payment as a pending transaction">
                            Queue next
                          </Button>
                          <IconButton label="Edit schedule" onClick={() => edit(s)}><Pencil className="h-4 w-4" /></IconButton>
                          <IconButton label="Delete payment schedule" className="hover:text-rose-600" disabled={busy === s.id} onClick={() => setDeleting(s)}><Trash2 className="h-4 w-4" /></IconButton>
                        </div>
                      </Td>
                    )}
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
            <Button loading={busy === 'save'} onClick={save}>Save schedule</Button>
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
