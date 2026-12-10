import type { TransactionStatus } from '@prisma/client';

export const paymentStatusGroups = {
  PENDING: ['PENDING', 'AUTHORIZED'],
  COMPLETED: ['COMPLETED'],
  FAILED: ['FAILED', 'CANCELLED'],
} satisfies Record<string, TransactionStatus[]>;

export function paymentStatus(status: TransactionStatus): keyof typeof paymentStatusGroups {
  if (status === 'AUTHORIZED') return 'PENDING';
  if (status === 'CANCELLED') return 'FAILED';
  return status;
}

export function presentPayment<T extends { status: TransactionStatus }>(payment: T) {
  return { ...payment, status: paymentStatus(payment.status) };
}

export function paymentReviewVersion(payment: {
  status: TransactionStatus;
  createdAt: Date;
  updatedAt: Date;
  processedAt: Date | null;
  authorizedAt: Date | null;
}): Date {
  if (payment.status === 'PENDING') return payment.createdAt;
  if (payment.status === 'AUTHORIZED') return payment.authorizedAt ?? payment.createdAt;
  return payment.processedAt ?? payment.updatedAt;
}

export function withdrawalKey(bankAccountId: number, date: Date): string {
  return `${bankAccountId}:${date.toISOString().slice(0, 10)}`;
}
