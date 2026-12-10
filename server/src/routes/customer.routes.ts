import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import type { DocumentType } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { badRequest, conflict, forbidden, idParam, notFound, parse } from '../lib/errors';
import { audit, actorOf } from '../lib/audit';
import { prepareUpload, type PreparedFile } from '../lib/files';
import { decrypt } from '../lib/crypto';
import { summarizeDocuments } from '../lib/domain';
import { authenticate, requireRole } from '../middleware/auth';
import { licenseUpload, type LicenseFiles } from '../middleware/upload';
import { codeField, customerOrderSchema, emailField, paginationSchema } from '../schemas';
import { confirmCode, issueCode, signBankEmailToken, verifyBankEmailToken } from '../services/verification.service';
import { createOrder, replaceDocuments } from '../services/orders.service';
import { paymentStatusGroups, presentPayment } from '../services/payments.service';
import {
  bankAccountSafeSelect,
  documentMetaSelect,
  orderCardSelect,
  toOrderCard,
  transactionSelect,
  walletSelect,
  withNextPayment,
} from '../services/serializers';

export const customerRouter = Router();
customerRouter.use(authenticate, requireRole('CUSTOMER'));

const codeLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false });

function requireVerifiedAccount(req: Express.Request) {
  if (!req.user!.emailVerified) throw forbidden('Please verify your account email before submitting an order');
}

function collectFiles(files: LicenseFiles) {
  const out: Partial<Record<DocumentType, PreparedFile>> = {};
  const front = files?.dlFront?.[0];
  const back = files?.dlBack?.[0];
  if (front) out.DL_FRONT = prepareUpload(front, "Driver's license (front)");
  if (back) out.DL_BACK = prepareUpload(back, "Driver's license (back)");
  return out;
}

// ── Bank registration email verification ─────────────────────────
customerRouter.post('/bank-email/request', codeLimiter, async (req, res) => {
  const { email } = parse(z.object({ email: emailField }), req.body);
  res.json(await issueCode(req.user!.id, email, 'BANK_EMAIL'));
});

customerRouter.post('/bank-email/confirm', codeLimiter, async (req, res) => {
  const { email, code } = parse(z.object({ email: emailField, code: codeField }), req.body);
  await confirmCode(req.user!.id, email, 'BANK_EMAIL', code);
  await audit({ ...actorOf(req), action: 'bank_email.verified', entityType: 'User', entityId: req.user!.id, metadata: { email } });
  res.json({ verificationToken: signBankEmailToken(req.user!.id, email), email });
});

// ── Orders ───────────────────────────────────────────────────────
customerRouter.get('/orders', async (req, res) => {
  const orders = await prisma.order.findMany({
    where: { customerId: req.user!.id },
    orderBy: { createdAt: 'desc' },
    select: { ...orderCardSelect, history: { orderBy: { createdAt: 'asc' }, select: { toStatus: true, reason: true, createdAt: true } } },
  });
  res.json({ orders: orders.map(toOrderCard) });
});

customerRouter.get('/orders/:id', async (req, res) => {
  const order = await prisma.order.findFirst({
    where: { id: idParam(req.params.id, 'Order'), customerId: req.user!.id },
    select: {
      ...orderCardSelect,
      additionalInfo: true,
      documents: { select: documentMetaSelect },
      history: { orderBy: { createdAt: 'asc' }, select: { toStatus: true, reason: true, createdAt: true } },
    },
  });
  if (!order) throw notFound('Order');
  res.json({ order: toOrderCard(order) });
});

customerRouter.post('/orders', licenseUpload, async (req, res) => {
  requireVerifiedAccount(req);
  const body = parse(customerOrderSchema, req.body);
  verifyBankEmailToken(body.emailVerificationToken, req.user!.id, body.bankEmail);

  const files = collectFiles(req.files as LicenseFiles);
  if (!files.DL_FRONT || !files.DL_BACK) throw badRequest("Upload both the front and back of your driver's license");

  const open = await prisma.order.count({
    where: { customerId: req.user!.id, status: { in: ['NEW', 'UNDER_REVIEW', 'IN_PROGRESS', 'ON_HOLD'] } },
  });
  if (open >= 3) throw conflict('You already have 3 open orders. Please wait for them to be processed.');

  const order = await createOrder(
    {
      customerId: req.user!.id,
      fullName: body.fullName,
      bankEmail: body.bankEmail,
      bankEmailVerifiedAt: new Date(),
      recoveryPhone: body.recoveryPhone,
      secret: body.password,
      additionalInfo: body.additionalInfo,
      files,
      source: 'customer',
    },
    actorOf(req),
  );
  res.status(201).json({ order });
});

/** Re-upload documents (e.g. after a hold for an invalid document). */
customerRouter.put('/orders/:id/documents', licenseUpload, async (req, res) => {
  const order = await prisma.order.findFirst({
    where: { id: idParam(req.params.id, 'Order'), customerId: req.user!.id },
    include: { documents: { select: { type: true, status: true } } },
  });
  if (!order) throw notFound('Order');
  if (!['NEW', 'ON_HOLD'].includes(order.status))
    throw conflict('Documents can no longer be changed for this order');

  const files = collectFiles(req.files as LicenseFiles);
  if (!files.DL_FRONT && !files.DL_BACK) throw badRequest('Choose at least one image to upload');

  await prisma.$transaction(async (tx) => {
    await replaceDocuments(order.id, files, tx);
    if (order.status === 'ON_HOLD') {
      await tx.order.update({
        where: { id: order.id },
        data: {
          status: 'NEW',
          holdReason: null,
          statusChangedAt: new Date(),
          history: { create: { fromStatus: 'ON_HOLD', toStatus: 'NEW', reason: 'Customer re-submitted documents', changedById: req.user!.id } },
        },
      });
    }
    await audit(
      { ...actorOf(req), action: 'document.resubmitted', entityType: 'Order', entityId: order.id, metadata: { types: Object.keys(files) } },
      tx,
    );
  });
  res.json({ ok: true });
});

// ── Dashboard / account overview ─────────────────────────────────
customerRouter.get('/overview', async (req, res) => {
  const ownerId = req.user!.id;
  const [accounts, orders, recentTransactions, wallets] = await Promise.all([
    prisma.bankAccount.findMany({
      where: { ownerId },
      orderBy: { createdAt: 'desc' },
      select: { ...bankAccountSafeSelect, order: { select: { orderNumber: true, statusChangedAt: true } } },
    }),
    prisma.order.findMany({
      where: { customerId: ownerId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, orderNumber: true, status: true, holdReason: true, createdAt: true, statusChangedAt: true, documents: { select: { type: true, status: true } } },
    }),
    prisma.transaction.findMany({
      where: { bankAccount: { ownerId } },
      orderBy: [{ createdAt: 'desc' }],
      take: 5,
      select: transactionSelect,
    }),
    prisma.wallet.findMany({ where: { ownerId, isVerified: true }, select: walletSelect, orderBy: { createdAt: 'asc' } }),
  ]);
  const upcoming = await prisma.transaction.findFirst({
    where: { bankAccount: { ownerId }, type: 'PAYMENT', status: { in: paymentStatusGroups.PENDING } },
    orderBy: { scheduledFor: 'asc' },
    select: transactionSelect,
  });
  const paid = await prisma.transaction.aggregate({
    where: { bankAccount: { ownerId }, type: 'PAYMENT', status: 'COMPLETED' },
    _sum: { amount: true },
    _count: true,
  });
  res.json({
    accounts: accounts.map(withNextPayment),
    orders: orders.map(({ documents, ...o }) => ({ ...o, documentStatus: summarizeDocuments(documents) })),
    wallets,
    recentTransactions: recentTransactions.map(presentPayment),
    upcomingPayment: upcoming ? presentPayment(upcoming) : null,
    totals: { paidAmount: paid._sum.amount ?? 0, paidCount: paid._count },
  });
});

/** Customer reveals their own full account number (audited, never cached). */
customerRouter.post('/bank-accounts/:id/reveal', codeLimiter, async (req, res) => {
  const acc = await prisma.bankAccount.findFirst({
    where: { id: idParam(req.params.id, 'Bank account'), ownerId: req.user!.id },
    select: { id: true, accountNumberEnc: true },
  });
  if (!acc) throw notFound('Bank account');
  await audit({ ...actorOf(req), action: 'bank_account.revealed', entityType: 'BankAccount', entityId: acc.id, metadata: { by: 'owner' } });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ accountNumber: decrypt(acc.accountNumberEnc) });
});

customerRouter.get('/transactions', async (req, res) => {
  const { page, pageSize } = parse(paginationSchema, req.query);
  const q = parse(z.object({ type: z.enum(['PAYMENT', 'TRANSFER', 'ADJUSTMENT']).optional() }), req.query);
  const where = { bankAccount: { ownerId: req.user!.id }, ...(q.type ? { type: q.type } : {}) };
  const [items, total] = await Promise.all([
    prisma.transaction.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize, select: transactionSelect }),
    prisma.transaction.count({ where }),
  ]);
  res.json({ items: items.map(presentPayment), total, page, pageSize });
});
