import { Prisma, type DocumentType, type OrderStatus } from '@prisma/client';
import type { z } from 'zod';
import { prisma, type Db } from '../lib/prisma';
import { AppError, badRequest, conflict, forbidden, notFound } from '../lib/errors';
import { audit } from '../lib/audit';
import { encrypt } from '../lib/crypto';
import { STATUS_LABEL, TRANSITIONS, summarizeDocuments, toDateOnly } from '../lib/domain';
import type { PreparedFile } from '../lib/files';
import { sendMail } from '../lib/mailer';
import type { bankAccountSchema, scheduleSchema } from '../schemas';

type Actor = { actorId: number | null; ip: string | null };
export type BankAccountInput = z.infer<typeof bankAccountSchema>;
export type ScheduleInput = z.infer<typeof scheduleSchema>;

async function nextOrderNumber(db: Db) {
  const last = await db.order.findFirst({ orderBy: { id: 'desc' }, select: { orderNumber: true } });
  const n = last ? parseInt(last.orderNumber.replace(/\D/g, ''), 10) : NaN;
  return `ORD-${(Number.isFinite(n) ? n : 1000) + 1}`;
}

export interface CreateOrderInput {
  customerId: number;
  fullName: string;
  bankEmail: string;
  bankEmailVerifiedAt: Date | null;
  recoveryPhone: string;
  secret?: string;
  additionalInfo?: string;
  profileId?: number;
  files: Partial<Record<DocumentType, PreparedFile>>;
  source: 'customer' | 'admin';
}

export async function createOrder(input: CreateOrderInput, actor: Actor) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await prisma.$transaction(async (tx) => {
        const orderNumber = await nextOrderNumber(tx);
        const order = await tx.order.create({
          data: {
            orderNumber,
            customerId: input.customerId,
            fullName: input.fullName,
            bankEmail: input.bankEmail,
            bankEmailVerifiedAt: input.bankEmailVerifiedAt,
            recoveryPhone: input.recoveryPhone,
            secretEnc: input.secret ? encrypt(input.secret) : null,
            additionalInfo: input.additionalInfo?.trim() || null,
            profileId: input.profileId,
            history: { create: { toStatus: 'NEW', changedById: actor.actorId, reason: `Submitted via ${input.source} portal` } },
            documents: {
              create: Object.entries(input.files).map(([type, f]) => ({ type: type as DocumentType, ...f! })),
            },
          },
          select: { id: true, orderNumber: true, status: true, createdAt: true },
        });
        await audit(
          { ...actor, action: 'order.created', entityType: 'Order', entityId: order.id, metadata: { orderNumber, source: input.source } },
          tx,
        );
        return order;
      });
    } catch (err) {
      const isNumberClash =
        err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002' && String(err.meta?.target).includes('orderNumber');
      if (!isNumberClash || attempt === 2) throw err;
    }
  }
  throw new AppError(500, 'Could not allocate an order number');
}

/** Replace (or add) driver's license images on an order. */
export async function replaceDocuments(orderId: number, files: Partial<Record<DocumentType, PreparedFile>>, db: Db) {
  for (const [type, f] of Object.entries(files)) {
    if (!f) continue;
    await db.document.upsert({
      where: { orderId_type: { orderId, type: type as DocumentType } },
      create: { orderId, type: type as DocumentType, ...f },
      update: { ...f, status: 'UPLOADED', rejectionReason: null, reviewedById: null, reviewedAt: null },
    });
  }
}

export async function upsertBankAccount(
  db: Db,
  order: { id: number; customerId: number },
  data: Omit<BankAccountInput, 'accountNumber'> & { accountNumber?: string },
  actor: Actor,
) {
  const existing = await db.bankAccount.findUnique({ where: { orderId: order.id }, select: { id: true } });
  const numberFields = data.accountNumber
    ? { accountNumberEnc: encrypt(data.accountNumber), accountLast4: data.accountNumber.slice(-4) }
    : null;
  const common = {
    bankName: data.bankName,
    accountHolderName: data.accountHolderName,
    accountType: data.accountType,
    currency: data.currency,
    bankAddress: data.bankAddress,
    routingNumber: data.routingNumber,
    verificationReference: data.verificationReference || null,
    verifiedById: actor.actorId!,
    verifiedAt: new Date(),
  };
  if (existing) {
    const updated = await db.bankAccount.update({ where: { id: existing.id }, data: { ...common, ...(numberFields ?? {}) } });
    await audit(
      { ...actor, action: 'bank_account.updated', entityType: 'BankAccount', entityId: updated.id, metadata: { orderId: order.id, numberChanged: !!numberFields } },
      db,
    );
    return updated;
  }
  if (!numberFields) throw badRequest('Account number is required');
  const created = await db.bankAccount.create({
    data: { ...common, ...numberFields, orderId: order.id, ownerId: order.customerId },
  });
  await audit(
    { ...actor, action: 'bank_account.created', entityType: 'BankAccount', entityId: created.id, metadata: { orderId: order.id, last4: created.accountLast4 } },
    db,
  );
  return created;
}

export async function upsertSchedule(db: Db, bankAccountId: number, s: ScheduleInput, actor: Actor) {
  const data = {
    frequency: s.frequency,
    firstPaymentDate: toDateOnly(s.firstPaymentDate),
    amount: s.amount ?? null,
    currency: s.currency,
    isActive: s.isActive,
  };
  const schedule = await db.paymentSchedule.upsert({
    where: { bankAccountId },
    create: { ...data, bankAccountId, createdById: actor.actorId! },
    update: data,
  });
  await audit(
    { ...actor, action: 'schedule.updated', entityType: 'BankAccount', entityId: bankAccountId, metadata: { frequency: s.frequency, firstPaymentDate: s.firstPaymentDate } },
    db,
  );
  return schedule;
}

export interface StatusChangeInput {
  status: OrderStatus;
  reason?: string;
  completion?: { bankAccount?: BankAccountInput; schedule?: ScheduleInput };
}

export async function changeStatus(orderId: number, input: StatusChangeInput, actor: Actor & { isAdmin: boolean }) {
  const result = await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { documents: { select: { type: true, status: true } }, bankAccount: { select: { id: true } }, customer: { select: { email: true } } },
    });
    if (!order) throw notFound('Order');
    const from = order.status;
    const to = input.status;
    if (from === to) return { order, changed: false };

    if (!TRANSITIONS[from].includes(to)) {
      throw conflict(`An order cannot move from ${STATUS_LABEL[from]} to ${STATUS_LABEL[to]}`);
    }
    if ((to === 'ON_HOLD' || to === 'REJECTED') && !input.reason?.trim()) {
      throw badRequest(`A reason is required to mark an order as ${STATUS_LABEL[to]}`);
    }

    if (to === 'COMPLETED') {
      if (!actor.isAdmin) throw forbidden('Only administrators can complete orders');
      if (summarizeDocuments(order.documents) !== 'VERIFIED')
        throw badRequest("Both sides of the driver's license must be verified before completing");
      if (!order.bankEmailVerifiedAt) throw badRequest('The bank registration email has not been verified by the customer');

      let bankAccountId = order.bankAccount?.id;
      if (input.completion?.bankAccount) {
        bankAccountId = (await upsertBankAccount(tx, order, input.completion.bankAccount, actor)).id;
      }
      if (!bankAccountId) throw badRequest('Enter the verified bank account details to complete this order');
      if (input.completion?.schedule) await upsertSchedule(tx, bankAccountId, input.completion.schedule, actor);
    }

    const updated = await tx.order.update({
      where: { id: orderId },
      data: {
        status: to,
        statusChangedAt: new Date(),
        holdReason: to === 'ON_HOLD' || to === 'REJECTED' ? input.reason!.trim() : null,
        history: { create: { fromStatus: from, toStatus: to, reason: input.reason?.trim() || null, changedById: actor.actorId } },
      },
    });
    await audit(
      { ...actor, action: 'order.status_changed', entityType: 'Order', entityId: orderId, metadata: { from, to, reason: input.reason ?? null } },
      tx,
    );
    return { order: { ...updated, customer: order.customer }, changed: true };
  });

  if (result.changed) {
    const o = result.order;
    const reasonLine = o.holdReason ? `\nReason: ${o.holdReason}` : '';
    void sendMail({
      to: o.customer.email,
      subject: `Order ${o.orderNumber} is now ${STATUS_LABEL[o.status]}`,
      text: `Your bank account order ${o.orderNumber} has moved to "${STATUS_LABEL[o.status]}".${reasonLine}\n\nSign in to AccountFlow to see the details.`,
    });
  }
  return result.order;
}
