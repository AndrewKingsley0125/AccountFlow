import { Prisma, type OrderStatus, type ReviewKind } from '@prisma/client';
import { nextPaymentDate, paymentToday } from '../lib/domain';
import { conflict, forbidden, notFound } from '../lib/errors';
import { prisma, type Db } from '../lib/prisma';
import { creatorOrderVisibility } from './orders.service';
import { paymentReviewVersion } from './payments.service';

const orderBadgeStatuses = ['IN_PROGRESS', 'COMPLETED', 'REJECTED'] as const;
const paymentVersionSelect = { id: true, status: true, createdAt: true, updatedAt: true, processedAt: true, authorizedAt: true } as const;

type ReviewRecord = { id: number; version: Date };

export function isUnreadOrder(order: { id: number; status: OrderStatus; statusChangedAt: Date }, seen: Map<number, Date>) {
  return orderBadgeStatuses.some((status) => status === order.status)
    && (seen.get(order.id)?.getTime() ?? -Infinity) < +order.statusChangedAt;
}

export async function reviewedVersions(userId: number, kind: ReviewKind, recordIds: number[]) {
  if (!recordIds.length) return new Map<number, Date>();
  const rows = await prisma.recordReview.findMany({
    where: { userId, kind, recordId: { in: recordIds } },
    select: { recordId: true, reviewedVersion: true },
  });
  return new Map(rows.map((row) => [row.recordId, row.reviewedVersion]));
}

async function saveReviews(db: Db, userId: number, kind: ReviewKind, records: ReviewRecord[]) {
  if (!records.length) return;
  const values = records.map(({ id, version }) => Prisma.sql`(${userId}, ${kind}, ${id}, ${version})`);
  // A late request for an older version must never move the review backwards.
  await db.$executeRaw`
    INSERT INTO record_reviews (userId, kind, recordId, reviewedVersion)
    VALUES ${Prisma.join(values)}
    ON DUPLICATE KEY UPDATE reviewedVersion = GREATEST(reviewedVersion, VALUES(reviewedVersion))
  `;
}

export function saveReview(db: Db, userId: number, kind: ReviewKind, id: number, version: Date) {
  return saveReviews(db, userId, kind, [{ id, version }]);
}

async function visibleVersions(userId: number, admin: boolean, kind: ReviewKind, ids: number[]): Promise<Map<number, Date | null>> {
  switch (kind) {
    case 'ORDER': {
      const orders = await prisma.order.findMany({
        where: { id: { in: ids }, AND: admin ? undefined : creatorOrderVisibility(userId) },
        select: { id: true, statusChangedAt: true },
      });
      return new Map(orders.map((order) => [order.id, order.statusChangedAt]));
    }
    case 'BANK_ACCOUNT': {
      if (!admin) throw forbidden();
      const accounts = await prisma.bankAccount.findMany({ where: { id: { in: ids } }, select: { id: true, createdAt: true } });
      return new Map(accounts.map((account) => [account.id, account.createdAt]));
    }
    case 'PAYMENT_SCHEDULE': {
      const schedules = await prisma.paymentSchedule.findMany({
        where: { id: { in: ids } },
        select: { id: true, frequency: true, firstPaymentDate: true, isActive: true },
      });
      const today = paymentToday();
      return new Map(schedules.map((schedule) => [
        schedule.id,
        schedule.isActive && +nextPaymentDate(schedule.firstPaymentDate, schedule.frequency, today) === +today ? today : null,
      ]));
    }
    case 'PAYMENT': {
      const payments = await prisma.transaction.findMany({ where: { id: { in: ids } }, select: paymentVersionSelect });
      return new Map(payments.map((payment) => [payment.id, paymentReviewVersion(payment)]));
    }
  }
}

export async function reviewRecord(userId: number, admin: boolean, kind: ReviewKind, recordId: number, version: Date) {
  const current = (await visibleVersions(userId, admin, kind, [recordId])).get(recordId);
  if (current === null) throw conflict('This schedule is no longer due today');
  if (!current) throw notFound('Record');
  if (version > current || (kind === 'PAYMENT_SCHEDULE' && +version !== +current)) throw conflict('The record has changed');
  await saveReview(prisma, userId, kind, recordId, version);
}

export async function viewPageRecords(userId: number, admin: boolean, kind: Exclude<ReviewKind, 'ORDER'>, records: ReviewRecord[]) {
  const versions = await visibleVersions(userId, admin, kind, records.map(({ id }) => id));
  const valid = records.filter(({ id, version }) => {
    const current = versions.get(id);
    return current && (kind === 'PAYMENT' ? version <= current : +version === +current);
  });
  await saveReviews(prisma, userId, kind, valid.sort((a, b) => a.id - b.id));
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
