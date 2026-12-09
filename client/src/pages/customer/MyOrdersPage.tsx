import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { toast } from 'sonner';
import { AlertTriangle, CalendarDays, Check, FilePlus2, Upload, XCircle } from 'lucide-react';
import { api, errorMessage, unwrap } from '@/lib/api';
import { formatDateTime, formatDate } from '@/lib/format';
import { CUSTOMER_STEPS, STATUS_META } from '@/lib/status';
import { Button, EmptyState, ErrorState, Modal, PageHeader, Skeleton, StatusBadge } from '@/components/ui';
import { FileDrop } from '@/components/FileDrop';
import type { OrderCard } from '@/types';

function Timeline({ order }: { order: OrderCard }) {
  const history = order.history ?? [];
  const halted = order.status === 'ON_HOLD' || order.status === 'REJECTED';
  const reachedIdx = Math.max(0, ...history.map((h) => CUSTOMER_STEPS.findIndex((s) => s.status === h.toStatus)).filter((i) => i >= 0));
  const currentIdx = halted ? -1 : CUSTOMER_STEPS.findIndex((s) => s.status === order.status);

  return (
    <ol className="relative">
      {CUSTOMER_STEPS.map((s, i) => {
        const entry = [...history].reverse().find((h) => h.toStatus === s.status);
        const done = order.status === 'COMPLETED' ? true : halted ? i <= reachedIdx : i < currentIdx;
        const current = i === currentIdx && order.status !== 'COMPLETED';
        const last = i === CUSTOMER_STEPS.length - 1;
        return (
          <li key={s.status} className="relative flex gap-4 pb-6 last:pb-0">
            {!last && <span className={clsx('absolute left-[11px] top-7 h-[calc(100%-22px)] w-0.5', done ? 'bg-emerald-400' : 'bg-slate-200')} />}
            <span
              className={clsx(
                'relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full',
                done && 'bg-emerald-500 text-white',
                current && 'bg-brand-600 text-white ring-4 ring-brand-100',
                !done && !current && 'border-2 border-slate-200 bg-white',
              )}
            >
              {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : current ? <span className="h-2 w-2 rounded-full bg-white" /> : null}
            </span>
            <div className="-mt-0.5">
              <p className={clsx('text-[14px] font-semibold', current ? 'text-brand-700' : done ? 'text-slate-900' : 'text-slate-500')}>{s.label}</p>
              <p className="text-[12.5px] text-slate-500">{entry && (done || current) ? formatDateTime(entry.createdAt) : current ? s.hint : done ? '' : ''}</p>
              {current && entry && <p className="text-[12.5px] text-slate-500">{s.hint}</p>}
            </div>
          </li>
        );
      })}
      {halted && (
        <li className="mt-4 flex gap-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-[13px] text-rose-800">
          {order.status === 'REJECTED' ? <XCircle className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
          <div>
            <p className="font-semibold">{STATUS_META[order.status].label}</p>
            <p>{order.holdReason}</p>
          </div>
        </li>
      )}
    </ol>
  );
}

function ResubmitModal({ order, onClose }: { order: OrderCard | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [front, setFront] = useState<File | null>(null);
  const [back, setBack] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!order || (!front && !back)) return;
    const fd = new FormData();
    if (front) fd.set('dlFront', front);
    if (back) fd.set('dlBack', back);
    setBusy(true);
    try {
      await api.put(`/customer/orders/${order.id}/documents`, fd);
      toast.success('Documents re-submitted – your order is back under review');
      void qc.invalidateQueries({ queryKey: ['my-orders'] });
      void qc.invalidateQueries({ queryKey: ['customer-overview'] });
      setFront(null);
      setBack(null);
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
      size="lg"
      title={`Re-upload documents · ${order?.orderNumber ?? ''}`}
      description={order?.holdReason ? `Reviewer note: ${order.holdReason}` : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={busy} disabled={!front && !back} onClick={submit}>Re-submit</Button>
        </>
      }
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <FileDrop label="Front of license" file={front} onFile={setFront} />
        <FileDrop label="Back of license" file={back} onFile={setBack} />
      </div>
    </Modal>
  );
}

export default function MyOrdersPage() {
  const { data = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['my-orders'],
    queryFn: () => unwrap(api.get<{ orders: OrderCard[] }>('/customer/orders')).then((d) => d.orders),
    refetchInterval: 60_000,
  });
  const [resubmitting, setResubmitting] = useState<OrderCard | null>(null);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="My Orders"
        subtitle="Track the status of your bank account orders."
        actions={
          <Link to="/portal/submit">
            <Button variant="secondary" icon={<FilePlus2 className="h-4 w-4" />}>New order</Button>
          </Link>
        }
      />
      {isError ? (
        <ErrorState message="Could not load your orders." onRetry={() => refetch()} />
      ) : isLoading ? (
        <Skeleton className="h-72 rounded-xl" />
      ) : data.length === 0 ? (
        <div className="card">
          <EmptyState
            title="No orders yet"
            description="Submit your first bank account order to get started."
            action={<Link to="/portal/submit"><Button>Submit order</Button></Link>}
          />
        </div>
      ) : (
        <div className="space-y-5">
          {data.map((o) => (
            <div key={o.id} className="card p-6">
              <div className="mb-1 flex items-start justify-between gap-3">
                <h2 className="text-[18px] font-semibold text-slate-900">{o.orderNumber}</h2>
                <StatusBadge status={o.status} />
              </div>
              <p className="mb-6 flex items-center gap-2 text-[13px] text-slate-600">
                <CalendarDays className="h-4 w-4 text-slate-400" /> Submitted: {formatDate(o.createdAt)}
              </p>
              <Timeline order={o} />
              {(o.status === 'ON_HOLD' || o.documentStatus === 'REJECTED') && o.status !== 'REJECTED' && o.status !== 'COMPLETED' && (
                <div className="mt-5 border-t border-slate-100 pt-4">
                  <Button icon={<Upload className="h-4 w-4" />} onClick={() => setResubmitting(o)}>
                    Upload new documents
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <ResubmitModal order={resubmitting} onClose={() => setResubmitting(null)} />
    </div>
  );
}
