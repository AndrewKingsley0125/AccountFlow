import type { ReviewKind } from '@prisma/client';
import { nextPaymentDate, paymentToday } from '../lib/domain';
import { conflict, forbidden, notFound } from '../lib/errors';
import { prisma, type Db } from '../lib/prisma';
import { creatorOrderVisibility } from './orders.service';
import { paymentReviewVersion } from './payments.service';

const orderBadgeStatuses = ['IN_PROGRESS', 'COMPLETED', 'REJECTED'] as const;
const paymentVersionSelect = { id: true, status: true, createdAt: true, updatedAt: true, processedAt: true, authorizedAt: true } as const;

export async function reviewedVersions(userId: number, kind: ReviewKind, recordIds: number[]) {
  if (!recordIds.length) return new Map<number, Date>();
  const rows = await prisma.recordReview.findMany({
    where: { userId, kind, recordId: { in: recordIds } },
    select: { recordId: true, reviewedVersion: true },
  });
  return new Map(rows.map((row) => [row.recordId, row.reviewedVersion]));
}

export async function saveReview(db: Db, userId: number, kind: ReviewKind, recordId: number, reviewedVersion: Date) {
  const identity = { userId, kind, recordId };
  await db.recordReview.createMany({ data: { ...identity, reviewedVersion }, skipDuplicates: true });
  await db.recordReview.updateMany({
    where: { ...identity, reviewedVersion: { lt: reviewedVersion } },
    data: { reviewedVersion },
  });
}

async function visibleVersion(userId: number, admin: boolean, kind: ReviewKind, recordId: number): Promise<Date | undefined> {
  switch (kind) {
    case 'ORDER': {
      const order = await prisma.order.findUnique({
        where: { id: recordId, AND: admin ? undefined : creatorOrderVisibility(userId) },
        select: { statusChangedAt: true },
      });
      return order?.statusChangedAt;
    }
    case 'BANK_ACCOUNT': {
      if (!admin) throw forbidden();
      const account = await prisma.bankAccount.findUnique({ where: { id: recordId }, select: { createdAt: true } });
      return account?.createdAt;
    }
    case 'PAYMENT_SCHEDULE': {
      const schedule = await prisma.paymentSchedule.findUnique({ where: { id: recordId }, select: { frequency: true, firstPaymentDate: true, isActive: true } });
      if (!schedule) return undefined;
      const today = paymentToday();
      if (!schedule.isActive || +nextPaymentDate(schedule.firstPaymentDate, schedule.frequency, today) !== +today) {
        throw conflict('This schedule is no longer due today');
      }
      return today;
    }
    case 'PAYMENT': {
      const payment = await prisma.transaction.findUnique({ where: { id: recordId }, select: paymentVersionSelect });
      return payment ? paymentReviewVersion(payment) : undefined;
    }
  }
}

export async function reviewRecord(userId: number, admin: boolean, kind: ReviewKind, recordId: number, version: Date) {
  const current = await visibleVersion(userId, admin, kind, recordId);
  if (!current) throw notFound('Record');
  if (version > current || (kind === 'PAYMENT_SCHEDULE' && +version !== +current)) throw conflict('The record has changed');
  await prisma.$transaction((tx) => saveReview(tx, userId, kind, recordId, version));
}

export async function unreadCounts(userId: number, admin: boolean) {
  const today = paymentToday();
  const [orders, accounts, schedules, payments, reviews] = await Promise.all([
    prisma.order.findMany({
      where: { status: { in: [...orderBadgeStatuses] }, AND: admin ? undefined : creatorOrderVisibility(userId) },
      select: { id: true, statusChangedAt: true },
    }),
    admin ? prisma.bankAccount.findMany({ select: { id: true, createdAt: true } }) : [],
    prisma.paymentSchedule.findMany({
      where: { isActive: true, firstPaymentDate: { lte: today } },
      select: { id: true, firstPaymentDate: true, frequency: true },
    }),
    prisma.transaction.findMany({ select: paymentVersionSelect }),
    prisma.recordReview.findMany({ where: { userId }, select: { kind: true, recordId: true, reviewedVersion: true } }),
  ]);
  const seen = new Map(reviews.map((row) => [`${row.kind}:${row.recordId}`, row.reviewedVersion.getTime()]));
  const unread = (kind: ReviewKind, id: number, version: Date) => (seen.get(`${kind}:${id}`) ?? -Infinity) < +version;

  return {
    orders: orders.filter((o) => unread('ORDER', o.id, o.statusChangedAt)).length,
    bankAccounts: accounts.filter((a) => unread('BANK_ACCOUNT', a.id, a.createdAt)).length,
    schedules: schedules.filter((s) => +nextPaymentDate(s.firstPaymentDate, s.frequency, today) === +today && unread('PAYMENT_SCHEDULE', s.id, today)).length,
    payments: payments.filter((p) => unread('PAYMENT', p.id, paymentReviewVersion(p))).length,
  };
}
