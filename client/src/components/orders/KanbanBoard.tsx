import { useMemo, useRef, useState, useEffect } from 'react';
import clsx from 'clsx';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { ArrowDownWideNarrow, ArrowUpNarrowWide, ChevronsLeftRight, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { COLUMNS, TONE, canMove, columnOf, type ColumnId } from '@/lib/status';
import { ActionButton, Skeleton } from '@/components/ui';
import type { OrderCard } from '@/types';
import { OrderCardView } from './OrderCard';

type CardActions = { onEdit: (order: OrderCard) => void; onDelete: (order: OrderCard) => void };

function DraggableCard({ order, selected, onOpen, actions }: { order: OrderCard; selected: boolean; onOpen: (id: number) => void; actions?: CardActions }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({ id: order.id, data: { order }, disabled: order.status === 'COMPLETED' });
  return (
    <div ref={setNodeRef} className="relative">
      <div
        ref={setActivatorNodeRef}
        {...listeners}
        {...attributes}
        onClick={() => onOpen(order.id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            onOpen(order.id);
            return;
          }
          listeners?.onKeyDown?.(e);
        }}
        role="button"
        aria-label={`Order ${order.orderNumber}, ${order.fullName}`}
        className={clsx('touch-manipulation rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-brand-500', order.status === 'COMPLETED' ? 'cursor-pointer' : 'cursor-grab')}
      >
        <OrderCardView order={order} selected={selected} dragging={isDragging} hasActions={!!actions} />
      </div>
      {actions && (
        <div className="absolute right-2.5 top-2.5 flex gap-1">
          <ActionButton label={`Edit ${order.orderNumber}`} tone="blue" className="!h-7 !w-7" aria-haspopup="dialog" onClick={() => actions.onEdit(order)}><Pencil aria-hidden="true" className="h-3.5 w-3.5" /></ActionButton>
          <ActionButton label={`Delete ${order.orderNumber}`} tone="red" className="!h-7 !w-7" aria-haspopup="dialog" onClick={() => actions.onDelete(order)}><Trash2 aria-hidden="true" className="h-3.5 w-3.5" /></ActionButton>
        </div>
      )}
    </div>
  );
}

function ColumnMenu({ sort, setSort, onCollapse }: { sort: 'new' | 'old'; setSort: (s: 'new' | 'old') => void; onCollapse: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  const item = 'flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] text-slate-700 hover:bg-slate-50';
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} className="rounded-md p-1 text-slate-500 hover:bg-black/5 hover:text-slate-800" aria-label="Column options">
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-20 mt-1 w-44 animate-fade-in overflow-hidden rounded-lg bg-white py-1 shadow-lift ring-1 ring-slate-200">
          <button className={clsx(item, sort === 'new' && 'font-semibold text-brand-700')} onClick={() => (setSort('new'), setOpen(false))}>
            <ArrowDownWideNarrow className="h-4 w-4" /> Newest first
          </button>
          <button className={clsx(item, sort === 'old' && 'font-semibold text-brand-700')} onClick={() => (setSort('old'), setOpen(false))}>
            <ArrowUpNarrowWide className="h-4 w-4" /> Oldest first
          </button>
          <button className={item} onClick={() => (onCollapse(), setOpen(false))}>
            <ChevronsLeftRight className="h-4 w-4" /> Collapse column
          </button>
        </div>
      )}
    </div>
  );
}

function Column({
  col,
  orders,
  activeOrder,
  selectedId,
  onOpen,
  loading,
  actions,
}: {
  col: (typeof COLUMNS)[number];
  orders: OrderCard[];
  activeOrder: OrderCard | null;
  selectedId: number | null;
  onOpen: (id: number) => void;
  loading?: boolean;
  actions?: CardActions;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: col.id });
  const [sort, setSort] = useState<'new' | 'old'>('new');
  const [collapsed, setCollapsed] = useState(false);
  const tone = TONE[col.tone];
  const sorted = useMemo(
    () => [...orders].sort((a, b) => (sort === 'new' ? 1 : -1) * (+new Date(b.createdAt) - +new Date(a.createdAt))),
    [orders, sort],
  );
  const { hasRole } = useAuth();
  const isSource = activeOrder && columnOf(activeOrder.status) === col.id;
  const valid = activeOrder && !isSource && (hasRole('ADMIN') || col.id === 'COMPLETED') && canMove(activeOrder.status, col.id);
  const invalid = activeOrder && !isSource && !valid;

  if (collapsed) {
    return (
      <button
        ref={setNodeRef}
        onClick={() => setCollapsed(false)}
        className={clsx('flex w-12 shrink-0 flex-col items-center gap-3 rounded-xl py-4', tone.header, valid && 'ring-2 ring-brand-400')}
        title={`Expand ${col.title}`}
      >
        <span className={clsx('rounded-full px-2 py-0.5 text-[11px] font-semibold', tone.count)}>{orders.length}</span>
        <span className="text-[13px] font-semibold text-slate-700 [writing-mode:vertical-rl]">{col.title}</span>
      </button>
    );
  }

  return (
    <section
      ref={setNodeRef}
      className={clsx(
        'flex w-[82vw] shrink-0 snap-start flex-col rounded-xl bg-slate-100/60 transition sm:w-[290px] xl:w-auto xl:min-w-[236px] xl:flex-1',
        valid && 'bg-brand-50/70 ring-2 ring-brand-300',
        valid && isOver && 'bg-brand-100/70 ring-brand-500',
        invalid && 'opacity-50',
      )}
      aria-label={col.title}
    >
      <header className={clsx('flex items-center justify-between rounded-t-xl px-3.5 py-3', tone.header)}>
        <h2 className="flex items-center gap-2 text-[14px] font-semibold text-slate-800">
          {col.title}
          <span className={clsx('rounded-full px-2 py-0.5 text-[11px] font-semibold', tone.count)}>{orders.length}</span>
        </h2>
        <ColumnMenu sort={sort} setSort={setSort} onCollapse={() => setCollapsed(true)} />
      </header>
      <div className="scrollbar-thin flex max-h-[calc(100vh-290px)] min-h-[160px] flex-1 flex-col gap-3 overflow-y-auto p-2.5">
        {loading ? (
          Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-40 rounded-xl" />)
        ) : sorted.length === 0 ? (
          <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-slate-300 p-6 text-center text-[12.5px] text-slate-400">
            {valid ? 'Drop here' : 'No orders'}
          </div>
        ) : (
          sorted.map((o) => <DraggableCard key={o.id} order={o} selected={selectedId === o.id} onOpen={onOpen} actions={actions} />)
        )}
      </div>
    </section>
  );
}

export function KanbanBoard({
  orders,
  loading,
  selectedId,
  onOpen,
  onMove,
  actions,
}: {
  orders: OrderCard[];
  loading?: boolean;
  selectedId: number | null;
  onOpen: (id: number) => void;
  onMove: (order: OrderCard, column: ColumnId) => void;
  actions?: CardActions;
}) {
  const { hasRole } = useAuth();
  const columns = hasRole('ADMIN') ? COLUMNS : COLUMNS.filter((column) => column.id === 'IN_PROGRESS' || column.id === 'COMPLETED');
  const [active, setActive] = useState<OrderCard | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 6 } }),
    useSensor(KeyboardSensor),
  );
  const grouped = useMemo(() => {
    const g: Record<ColumnId, OrderCard[]> = { NEW: [], IN_PROGRESS: [], COMPLETED: [], HOLD: [] };
    for (const o of orders) g[columnOf(o.status)].push(o);
    return g;
  }, [orders]);

  const onStart = (e: DragStartEvent) => setActive((e.active.data.current as { order: OrderCard }).order);
  const onEnd = (e: DragEndEvent) => {
    const order = (e.active.data.current as { order: OrderCard } | undefined)?.order;
    setActive(null);
    const target = e.over?.id as ColumnId | undefined;
    if (!order || !target || columnOf(order.status) === target) return;
    onMove(order, target);
  };

  return (
    <DndContext sensors={sensors} onDragStart={onStart} onDragEnd={onEnd} onDragCancel={() => setActive(null)}>
      <div className="scrollbar-thin -mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-3 sm:-mx-0 sm:px-0">
        {columns.map((col) => (
          <Column key={col.id} col={col} orders={grouped[col.id]} activeOrder={active} selectedId={selectedId} onOpen={onOpen} loading={loading} actions={actions} />
        ))}
      </div>
      <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)' }}>
        {active ? (
          <div className="w-[270px]">
            <OrderCardView order={active} overlay />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
