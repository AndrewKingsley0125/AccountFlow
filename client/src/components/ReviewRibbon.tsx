import type { ReactNode } from 'react';
import clsx from 'clsx';
import { Td } from '@/components/ui';
import type { OrderStatus, TransactionStatus } from '@/types';

export const ORDER_RIBBON: Partial<Record<OrderStatus, string>> = {
  IN_PROGRESS: 'STARTED',
  COMPLETED: 'DONE',
  REJECTED: 'REJECTED',
};

export const PAYMENT_RIBBON: Record<TransactionStatus, string> = {
  PENDING: 'PENDING',
  COMPLETED: 'DONE',
  FAILED: 'FAILED',
};

export function ReviewRibbon({ label }: { label?: string }) {
  if (!label) return null;
  return (
    <span className="pointer-events-none absolute left-0 top-0 z-10 h-14 w-14 overflow-hidden rounded-tl-[inherit]">
      <span className="absolute -left-[24px] top-[18px] w-[90px] -rotate-45 bg-rose-700 py-[2px] text-center font-sans text-[9px] font-bold leading-none tracking-wide text-white">
        {label}
      </span>
    </span>
  );
}

export function RibbonCell({ label, className, children }: { label?: string; className?: string; children: ReactNode }) {
  return (
    <Td className={clsx(className, label && 'relative h-14 !pl-14')}>
      <ReviewRibbon label={label} />
      {children}
    </Td>
  );
}
