import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import { Avatar, Button, EmptyState, Pagination, StatusBadge, Table, Td, Th } from '@/components/ui';
import { formatDate, formatPhone } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import { DOC_META, STATUS_META, TRANSITIONS } from '@/lib/status';
import type { OrderCard, OrderStatus, StaffAssignee } from '@/types';

type SortKey = 'orderNumber' | 'fullName' | 'status' | 'createdAt';

export function OrdersTable({
  orders,
  staff,
  onOpen,
  onBulkStatus,
  onBulkAssign,
}: {
  orders: OrderCard[];
  staff: StaffAssignee[];
  onOpen: (id: number) => void;
  onBulkStatus: (ids: number[], status: OrderStatus) => Promise<void>;
  onBulkAssign: (ids: number[], reviewerId: number) => Promise<void>;
}) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'createdAt', dir: -1 });
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const pageSize = 15;

  const sorted = useMemo(() => {
    const val = (o: OrderCard) => (sort.key === 'createdAt' ? +new Date(o.createdAt) : sort.key === 'status' ? STATUS_META[o.status].label : o[sort.key]);
    return [...orders].sort((a, b) => (val(a) > val(b) ? 1 : val(a) < val(b) ? -1 : 0) * sort.dir);
  }, [orders, sort]);
  const rows = sorted.slice((page - 1) * pageSize, page * pageSize);
  const allOnPage = rows.length > 0 && rows.every((r) => selected.has(r.id));

  const selectedOrders = orders.filter((o) => selected.has(o.id));
  // Bulk status: only statuses every selected order can move to (and not Completed/Hold, which need extra input).
  const { hasRole } = useAuth();
  const isAdmin = hasRole('ADMIN');
  const bulkTargets = (isAdmin ? ['IN_PROGRESS', 'NEW'] as OrderStatus[] : []).filter((s) => selectedOrders.length > 0 && selectedOrders.every((o) => TRANSITIONS[o.status].includes(s)));

  const head = (key: SortKey, label: string) => (
    <Th>
      <button className="inline-flex items-center gap-1 uppercase" onClick={() => setSort((s) => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : 1 }))}>
        {label}
        {sort.key === key ? sort.dir === 1 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" /> : <ChevronsUpDown className="h-3 w-3 opacity-40" />}
      </button>
    </Th>
  );

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
      setSelected(new Set());
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card overflow-hidden">
      {isAdmin && selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-3 border-b border-brand-100 bg-brand-50 px-4 py-2.5 text-[13px]">
          <span className="font-medium text-brand-800">{selected.size} selected</span>
          <select className="input h-8 w-auto py-0 text-[13px]" disabled={busy || !bulkTargets.length} value="" onChange={(e) => e.target.value && run(() => onBulkStatus([...selected], e.target.value as OrderStatus))}>
            <option value="">{bulkTargets.length ? 'Move to…' : 'No common move'}</option>
            {bulkTargets.map((s) => (
              <option key={s} value={s}>
                {STATUS_META[s].label}
              </option>
            ))}
          </select>
          <select className="input h-8 w-auto py-0 text-[13px]" disabled={busy} value="" onChange={(e) => e.target.value && run(() => onBulkAssign([...selected], Number(e.target.value)))}>
            <option value="">Assign staff…</option>
            {staff.filter((s) => s.isActive).map((s) => (
              <option key={s.id} value={s.id}>
                {s.fullName}
              </option>
            ))}
          </select>
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
            Clear
          </Button>
        </div>
      )}
      <Table
        head={
          <tr>
            {isAdmin && <Th className="w-10">
              <input
                type="checkbox"
                aria-label="Select page"
                className="h-4 w-4 rounded border-slate-300"
                checked={allOnPage}
                onChange={() => setSelected((s) => {
                  const n = new Set(s);
                  rows.forEach((r) => (allOnPage ? n.delete(r.id) : n.add(r.id)));
                  return n;
                })}
              />
            </Th>}
            {head('orderNumber', 'Order')}
            {head('fullName', 'Account name')}
            <Th>Owner</Th>
            <Th>Phone</Th>
            {head('status', 'Status')}
            <Th>Documents</Th>
            <Th>Assignee</Th>
            {head('createdAt', 'Submitted')}
          </tr>
        }
        empty={orders.length === 0 ? <EmptyState title="No orders match your filters" /> : undefined}
      >
        {rows.map((o) => {
          const doc = DOC_META[o.documentStatus];
          return (
            <tr key={o.id} className={clsx('cursor-pointer hover:bg-slate-50/80', selected.has(o.id) && 'bg-brand-50/40')} onClick={() => onOpen(o.id)}>
              {isAdmin && <Td>
                <input
                  type="checkbox"
                  aria-label={`Select ${o.orderNumber}`}
                  className="h-4 w-4 rounded border-slate-300"
                  checked={selected.has(o.id)}
                  onClick={(e) => e.stopPropagation()}
                  onChange={() => setSelected((s) => {
                    const n = new Set(s);
                    n.has(o.id) ? n.delete(o.id) : n.add(o.id);
                    return n;
                  })}
                />
              </Td>}
              <Td className="font-semibold text-slate-900">{o.orderNumber}</Td>
              <Td>
                <p className="font-medium text-slate-800">{o.fullName}</p>
                <p className="text-[12px] text-slate-500">{o.bankEmail}</p>
              </Td>
              <Td className="whitespace-nowrap text-slate-600">{o.ownerName ?? '—'}</Td>
              <Td className="whitespace-nowrap text-slate-600">{formatPhone(o.recoveryPhone)}</Td>
              <Td>
                <StatusBadge status={o.status} />
              </Td>
              <Td className={clsx('whitespace-nowrap', doc.tone === 'bad' ? 'text-rose-600' : doc.tone === 'warn' ? 'text-amber-600' : 'text-emerald-700')}>{doc.label.replace('DL: ', '')}</Td>
              <Td>
                {o.reviewer ? (
                  <span className="flex items-center gap-2 whitespace-nowrap">
                    <Avatar name={o.reviewer.fullName} size="sm" /> {o.reviewer.fullName}
                  </span>
                ) : (
                  <span className="text-slate-400">—</span>
                )}
              </Td>
              <Td className="whitespace-nowrap text-slate-600">{formatDate(o.createdAt)}</Td>
            </tr>
          );
        })}
      </Table>
      <Pagination page={page} pageSize={pageSize} total={orders.length} onPage={setPage} />
    </div>
  );
}
