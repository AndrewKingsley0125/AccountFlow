import { memo } from 'react';
import clsx from 'clsx';
import { AlertCircle, AlertTriangle, CalendarDays, CheckCircle2, Clock, FileText, Landmark, Mail, MessageSquare, Phone, UserRound, XCircle } from 'lucide-react';
import { Avatar, StatusBadge } from '@/components/ui';
import { daysSince, formatDate, formatPhone } from '@/lib/format';
import { DOC_META } from '@/lib/status';
import type { OrderCard as Order } from '@/types';

function DocLine({ order }: { order: Order }) {
  const meta = DOC_META[order.documentStatus];
  const Icon = meta.tone === 'ok' || meta.tone === 'info' ? CheckCircle2 : meta.tone === 'bad' ? XCircle : AlertCircle;
  return (
    <div className={clsx('flex items-center gap-1.5', meta.tone === 'bad' ? 'text-rose-600' : meta.tone === 'warn' ? 'text-amber-600' : 'text-emerald-700')}>
      <FileText className="h-3.5 w-3.5 shrink-0 opacity-80" />
      <span>{meta.label}</span>
      <Icon className={clsx('h-3.5 w-3.5', meta.tone === 'ok' || meta.tone === 'info' ? 'fill-emerald-500 text-white' : '')} />
    </div>
  );
}

const AGING_LABEL: Partial<Record<Order['status'], string>> = { NEW: 'waiting', IN_PROGRESS: 'in progress' };

export const OrderCardView = memo(function OrderCardView({ order, selected, dragging, overlay }: { order: Order; selected?: boolean; dragging?: boolean; overlay?: boolean }) {
  const age = daysSince(order.statusChangedAt);
  const agingLabel = AGING_LABEL[order.status];
  const showAge = agingLabel && age >= 3;
  const isHold = order.status === 'ON_HOLD' || order.status === 'REJECTED';

  return (
    <div
      className={clsx(
        'rounded-xl border bg-white p-3.5 text-[13px] transition',
        selected ? 'border-brand-400 ring-2 ring-brand-500/20' : 'border-slate-200/90 hover:border-slate-300',
        dragging && 'opacity-40',
        overlay ? 'rotate-[2.5deg] cursor-grabbing shadow-lift' : 'shadow-card hover:shadow-md',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[14px] font-semibold text-slate-900">{order.orderNumber}</p>
          <p className="truncate text-[14px] font-semibold text-slate-800" title={order.fullName}>
            {order.fullName}
          </p>
          {order.ownerName && (
            <p className="mt-0.5 flex items-center gap-1 truncate text-[12px] text-slate-500" title={`Owner (customer): ${order.ownerName}`}>
              <UserRound className="h-3 w-3 shrink-0" />
              <span className="truncate">Owner: {order.ownerName}</span>
            </p>
          )}
        </div>
        <StatusBadge status={order.status} short />
      </div>

      <div className="mt-2.5 space-y-1.5 text-slate-600">
        {order.bankEmail && (
          <div className="flex items-center gap-1.5">
            <Mail className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span className="truncate">{order.bankEmail}</span>
          </div>
        )}
        {order.recoveryPhone && (
          <div className="flex items-center gap-1.5">
            <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span>{formatPhone(order.recoveryPhone)}</span>
          </div>
        )}

        {isHold ? (
          <div className={clsx('flex items-start gap-1.5', order.status === 'REJECTED' ? 'text-rose-600' : 'text-slate-700')}>
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span className="line-clamp-2">{order.holdReason ?? 'No reason given'}</span>
          </div>
        ) : order.status === 'COMPLETED' && order.bankAccount ? (
          <div className="flex items-center gap-1.5 text-slate-700">
            <Landmark className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span>Account: ****{order.bankAccount.accountLast4}</span>
          </div>
        ) : (
          <DocLine order={order} />
        )}

      </div>

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[12px] text-slate-500">
        <span className="flex items-center gap-1.5">
          <CalendarDays className="h-3.5 w-3.5" />
          {formatDate(order.createdAt)}
        </span>
        <span className="flex items-center gap-2">
          {showAge && (
            <span className="flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 font-medium text-amber-700" title={`${age} days ${agingLabel}`}>
              <Clock className="h-3 w-3" />
              {age}d
            </span>
          )}
          {order.noteCount > 0 && (
            <span className="flex items-center gap-0.5" title={`${order.noteCount} note(s)`}>
              <MessageSquare className="h-3.5 w-3.5" />
              {order.noteCount}
            </span>
          )}
          {order.reviewer && (
            <span title={`Assignee: ${order.reviewer.fullName}`}>
              <Avatar name={order.reviewer.fullName} size="sm" className="h-5 w-5 text-[9px]" />
            </span>
          )}
        </span>
      </div>
    </div>
  );
});
