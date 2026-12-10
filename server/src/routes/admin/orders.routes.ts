import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import type { DocumentType, Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { badRequest, conflict, idParam, notFound, parse } from '../../lib/errors';
import { audit, actorOf } from '../../lib/audit';
import { prepareUpload, type PreparedFile } from '../../lib/files';
import { decrypt } from '../../lib/crypto';
import { isAdmin, requireRole } from '../../middleware/auth';
import { licenseUpload, type LicenseFiles } from '../../middleware/upload';
import {
  adminCreateOrderSchema,
  adminEditOrderSchema,
  bankAccountUpdateSchema,
  documentReviewSchema,
  noteSchema,
  orderPatchSchema,
  orderStatusEnum,
  statusChangeSchema,
} from '../../schemas';
import { changeStatus, createOrder, replaceDocuments, upsertBankAccount } from '../../services/orders.service';
import { deleteBankAccounts } from '../../services/deletion.service';
import {
  bankAccountSafeSelect,
  documentMetaSelect,
  orderCardSelect,
  toOrderCard,
  transactionSelect,
  walletSelect,
  withNextPayment,
} from '../../services/serializers';

export const adminOrdersRouter = Router();

function creatorOrderVisibility(userId: number): Prisma.OrderWhereInput {
  return {
    OR: [
      { status: 'IN_PROGRESS' },
      { status: 'COMPLETED', history: { some: { toStatus: 'COMPLETED', changedById: userId } } },
    ],
  };
}

adminOrdersRouter.get('/creator-dashboard', requireRole('CREATOR'), async (req, res) => {
  const visible = creatorOrderVisibility(req.user!.id);
  const inProgressWhere = { AND: visible, status: 'IN_PROGRESS' } satisfies Prisma.OrderWhereInput;
  const completedWhere = { AND: visible, status: 'COMPLETED' } satisfies Prisma.OrderWhereInput;
  const recent = {
    orderBy: [{ statusChangedAt: 'desc' }, { id: 'desc' }],
    take: 6,
    select: { id: true, orderNumber: true, fullName: true, statusChangedAt: true },
  } satisfies Prisma.OrderFindManyArgs;
  const [inProgressTotal, inProgress, completedTotal, completed] = await prisma.$transaction([
    prisma.order.count({ where: inProgressWhere }),
    prisma.order.findMany({ ...recent, where: inProgressWhere }),
    prisma.order.count({ where: completedWhere }),
    prisma.order.findMany({ ...recent, where: completedWhere }),
  ]);

  res.json({
    inProgress: { total: inProgressTotal, orders: inProgress },
    completed: { total: completedTotal, orders: completed },
  });
});

const listQuery = z.object({
  search: z.string().trim().max(100).optional(),
  status: orderStatusEnum.optional(),
  profileId: z.coerce.number().int().positive().optional(),
  reviewerId: z.coerce.number().int().positive().optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

adminOrdersRouter.delete('/:id', requireRole('ADMIN'), async (req, res) => {
  const id = idParam(req.params.id, 'Order');
  await prisma.$transaction(async (tx) => {
    const related = await deleteBankAccounts(tx, { orderId: id });
    const order = await tx.order.delete({ where: { id }, select: { orderNumber: true } });
    await audit({ ...actorOf(req), action: 'order.deleted', entityType: 'Order', entityId: id, metadata: { ...order, ...related } }, tx);
  });
  res.sendStatus(204);
});

adminOrdersRouter.get('/', async (req, res) => {
  const q = parse(listQuery, req.query);
  const where: Prisma.OrderWhereInput = {};
  if (q.status) where.status = q.status;
  if (!isAdmin(req)) where.AND = creatorOrderVisibility(req.user!.id);
  if (q.profileId) where.profileId = q.profileId;
  if (q.reviewerId) where.reviewerId = q.reviewerId;
  if (q.from || q.to) {
    where.createdAt = {
      ...(q.from ? { gte: new Date(`${q.from}T00:00:00.000Z`) } : {}),
      ...(q.to ? { lte: new Date(`${q.to}T23:59:59.999Z`) } : {}),
    };
  }
  if (q.search) {
    const s = q.search;
    where.OR = [
      { orderNumber: { contains: s } },
      { fullName: { contains: s } },
      { bankEmail: { contains: s } },
      { recoveryPhone: { contains: s.replace(/[^\d+]/g, '') || s } },
      { customer: { email: { contains: s } } },
    ];
  }
  const orders = await prisma.order.findMany({
    where,
    orderBy: isAdmin(req) ? { createdAt: 'desc' } : { statusChangedAt: 'desc' },
    take: 1000,
    select: orderCardSelect,
  });
  res.json({ orders: orders.map(toOrderCard) });
});

adminOrdersRouter.post('/', requireRole('ADMIN'), licenseUpload, async (req, res) => {
  const { password, ...fields } = parse(adminCreateOrderSchema, req.body);
  const uploads = req.files as LicenseFiles;
  const front = uploads?.dlFront?.[0];
  const back = uploads?.dlBack?.[0];
  if (!front || !back) throw badRequest("Upload the front and back of the driver's license");

  const order = await createOrder({
    ...fields,
    secret: password,
    files: {
      DL_FRONT: prepareUpload(front, "Driver's license (front)"),
      DL_BACK: prepareUpload(back, "Driver's license (back)"),
    },
    source: 'admin',
  }, actorOf(req));
  res.status(201).json({ order });
});

adminOrdersRouter.get('/:id', async (req, res) => {
  const id = idParam(req.params.id, 'Order');
  const order = await prisma.order.findUnique({
    where: { id, AND: isAdmin(req) ? undefined : creatorOrderVisibility(req.user!.id) },
    select: {
      ...orderCardSelect,
      secretEnc: true,
      twoFactorEnc: true,
      ssnEnc: true,
      credentialsSetAt: true,
      address: true,
      additionalInfo: true,
      customer: { select: { id: true, fullName: true, email: true, phone: true, createdAt: true, emailVerifiedAt: true } },
      documents: { select: documentMetaSelect, orderBy: { type: 'asc' } },
      notes: { orderBy: { createdAt: 'desc' }, select: { id: true, body: true, createdAt: true, author: { select: { id: true, fullName: true } } } },
      history: { orderBy: { createdAt: 'asc' }, select: { id: true, fromStatus: true, toStatus: true, reason: true, createdAt: true, changedBy: { select: { id: true, fullName: true } } } },
      bankAccount: { select: bankAccountSafeSelect },
    },
  });
  if (!order) throw notFound('Order');

  const accountId = order.bankAccount?.id;
  const [wallets, transactions, activity] = await Promise.all([
    order.customerId && isAdmin(req)
      ? prisma.wallet.findMany({ where: { ownerId: order.customerId }, select: walletSelect, orderBy: { createdAt: 'asc' } })
      : Promise.resolve([]),
    accountId && isAdmin(req)
      ? prisma.transaction.findMany({ where: { bankAccountId: accountId }, orderBy: { createdAt: 'desc' }, take: 20, select: transactionSelect })
      : Promise.resolve([]),
    prisma.auditLog.findMany({
      where: {
        OR: [
          { entityType: 'Order', entityId: String(id) },
          ...(accountId && isAdmin(req) ? [{ entityType: 'BankAccount', entityId: String(accountId) }] : []),
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: { id: true, action: true, metadata: true, createdAt: true, actor: { select: { id: true, fullName: true } } },
    }),
  ]);

  const { secretEnc, twoFactorEnc, ssnEnc, credentialsSetAt, ...card } = order;
  const canReveal = isAdmin(req) || (order.status === 'IN_PROGRESS' && !!credentialsSetAt);
  res.json({
    order: {
      ...toOrderCard(card),
      customer: card.customer, // full customer object for the detail view
      hasPassword: !!secretEnc && canReveal,
      hasTwoFactor: !!twoFactorEnc && canReveal,
      hasSsn: !!ssnEnc && canReveal,
      bankAccount: order.bankAccount ? withNextPayment(order.bankAccount) : null,
      wallets,
      transactions,
      activity,
    },
  });
});

/** Staff can reveal stored credentials when they have access to the order. */
async function revealCredential(req: Request, res: Response, field: 'password' | 'twoFactor' | 'ssn') {
  const id = idParam(req.params.id, 'Order');
  const order = await prisma.order.findUnique({
    where: { id, ...(!isAdmin(req) && { status: 'IN_PROGRESS', credentialsSetAt: { not: null } }) },
    select: { secretEnc: true, twoFactorEnc: true, ssnEnc: true },
  });
  if (!order) throw notFound('Order');
  const encrypted = { password: order.secretEnc, twoFactor: order.twoFactorEnc, ssn: order.ssnEnc }[field];
  await audit({
    ...actorOf(req),
    action: { password: 'order.password_revealed', twoFactor: 'order.two_factor_revealed', ssn: 'order.ssn_revealed' }[field],
    entityType: 'Order',
    entityId: id,
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ [field]: encrypted ? decrypt(encrypted) : null });
}

adminOrdersRouter.post('/:id/reveal-password', (req, res) => revealCredential(req, res, 'password'));
adminOrdersRouter.post('/:id/reveal-2fa', (req, res) => revealCredential(req, res, 'twoFactor'));
adminOrdersRouter.post('/:id/reveal-ssn', (req, res) => revealCredential(req, res, 'ssn'));

adminOrdersRouter.patch('/:id', requireRole('ADMIN'), async (req, res) => {
  const id = idParam(req.params.id, 'Order');
  const body = parse(orderPatchSchema, req.body);
  const order = await prisma.order.findUnique({ where: { id }, select: { id: true, bankAccount: { select: { id: true } } } });
  if (!order) throw notFound('Order');

  if (body.reviewerId) {
    const reviewer = await prisma.user.findFirst({
      where: { id: body.reviewerId, isActive: true, roles: { some: { role: { name: { in: ['ADMIN', 'CREATOR'] } } } } },
    });
    if (!reviewer) throw badRequest('Assignee must be an active staff member');
  }

  await prisma.$transaction(async (tx) => {
    await tx.order.update({ where: { id }, data: body });
    if (body.reviewerId !== undefined)
      await audit({ ...actorOf(req), action: 'order.reviewer_assigned', entityType: 'Order', entityId: id, metadata: { reviewerId: body.reviewerId } }, tx);
  });
  const updated = await prisma.order.findUniqueOrThrow({ where: { id }, select: orderCardSelect });
  res.json({ order: toOrderCard(updated) });
});

adminOrdersRouter.patch('/:id/status', async (req, res) => {
  const body = parse(statusChangeSchema, req.body);
  const order = await changeStatus(idParam(req.params.id, 'Order'), body, { ...actorOf(req), isAdmin: isAdmin(req) });
  const card = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, select: orderCardSelect });
  res.json({ order: toOrderCard(card) });
});

adminOrdersRouter.patch('/:id/details', requireRole('ADMIN'), async (req, res) => {
  const id = idParam(req.params.id, 'Order');
  const body = parse(adminEditOrderSchema, req.body);
  const fields = Object.keys(body);
  if (!fields.length) throw badRequest('Enter at least one change');

  const updated = await prisma.$transaction(async (tx) => {
    if (body.bankEmail !== undefined) {
      await tx.order.updateMany({
        where: { id, OR: [{ bankEmail: { not: body.bankEmail } }, { bankEmail: null }] },
        data: { bankEmailVerifiedAt: null },
      });
    }
    const order = await tx.order.update({ where: { id }, data: body, select: orderCardSelect });
    await audit({ ...actorOf(req), action: 'order.details_updated', entityType: 'Order', entityId: id, metadata: { fields } }, tx);
    return order;
  });
  res.json({ order: toOrderCard(updated) });
});

adminOrdersRouter.post('/:id/notes', async (req, res) => {
  const id = idParam(req.params.id, 'Order');
  const { body } = parse(noteSchema, req.body);
  if (!(await prisma.order.count({ where: { id, ...(!isAdmin(req) && { status: 'IN_PROGRESS' }) } }))) throw notFound('Order');
  const note = await prisma.orderNote.create({
    data: { orderId: id, authorId: req.user!.id, body },
    select: { id: true, body: true, createdAt: true, author: { select: { id: true, fullName: true } } },
  });
  await audit({ ...actorOf(req), action: 'order.note_added', entityType: 'Order', entityId: id, metadata: { noteId: note.id } });
  res.status(201).json({ note });
});

/** Upload/replace documents on behalf of a customer. */
adminOrdersRouter.put('/:id/documents', requireRole('ADMIN'), licenseUpload, async (req, res) => {
  const id = idParam(req.params.id, 'Order');
  const order = await prisma.order.findUnique({ where: { id }, select: { status: true } });
  if (!order) throw notFound('Order');
  if (order.status === 'COMPLETED') throw conflict('Documents of completed orders cannot be replaced');
  const f = req.files as LicenseFiles;
  const files: Partial<Record<DocumentType, PreparedFile>> = {};
  if (f?.dlFront?.[0]) files.DL_FRONT = prepareUpload(f.dlFront[0], "Driver's license (front)");
  if (f?.dlBack?.[0]) files.DL_BACK = prepareUpload(f.dlBack[0], "Driver's license (back)");
  if (!Object.keys(files).length) throw badRequest('Choose at least one image');
  await prisma.$transaction(async (tx) => {
    await replaceDocuments(id, files, tx);
    await audit({ ...actorOf(req), action: 'document.uploaded', entityType: 'Order', entityId: id, metadata: { types: Object.keys(files) } }, tx);
  });
  res.json({ ok: true });
});

adminOrdersRouter.put('/:id/bank-account', requireRole('ADMIN'), async (req, res) => {
  const id = idParam(req.params.id, 'Order');
  const body = parse(bankAccountUpdateSchema, req.body);
  const order = await prisma.order.findUnique({ where: { id }, select: { id: true, customerId: true, status: true } });
  if (!order) throw notFound('Order');
  if (!['IN_PROGRESS', 'COMPLETED'].includes(order.status))
    throw conflict('Bank account details can only be entered once the order is In Progress');
  const account = await prisma.$transaction((tx) =>
    upsertBankAccount(tx, order, { ...body, accountNumber: body.accountNumber || undefined }, actorOf(req)),
  );
  const safe = await prisma.bankAccount.findUniqueOrThrow({ where: { id: account.id }, select: bankAccountSafeSelect });
  res.json({ bankAccount: withNextPayment(safe) });
});

// ── Document review ──────────────────────────────────────────────
export const adminDocumentsRouter = Router();

adminDocumentsRouter.patch('/:id', async (req, res) => {
  const id = idParam(req.params.id, 'Document');
  const body = parse(documentReviewSchema, req.body);
  const doc = await prisma.document.findUnique({ where: { id, ...(!isAdmin(req) && { order: { status: 'IN_PROGRESS' } }) }, select: { orderId: true, type: true, order: { select: { status: true } } } });
  if (!doc) throw notFound('Document');
  if (doc.order.status === 'COMPLETED') throw conflict('Documents of completed orders are locked');

  const updated = await prisma.document.update({
    where: { id },
    data: {
      status: body.status,
      rejectionReason: body.status === 'REJECTED' ? body.reason : null,
      reviewedById: req.user!.id,
      reviewedAt: new Date(),
    },
    select: documentMetaSelect,
  });
  await audit({
    ...actorOf(req),
    action: body.status === 'VERIFIED' ? 'document.verified' : 'document.rejected',
    entityType: 'Order',
    entityId: doc.orderId,
    metadata: { documentId: id, type: doc.type, reason: body.reason ?? null },
  });
  res.json({ document: updated });
});
