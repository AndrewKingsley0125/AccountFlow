import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import rateLimit from 'express-rate-limit';
import { config } from '../../config';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { badRequest, conflict, forbidden, idParam, notFound, parse } from '../../lib/errors';
import { audit, actorOf } from '../../lib/audit';
import { decrypt, randomReference } from '../../lib/crypto';
import { isValidWalletAddress, looksLikeSecret, nextPaymentDate, toDateOnly } from '../../lib/domain';
import { requireRole } from '../../middleware/auth';
import { customerInfoSchema, paginationSchema, scheduleSchema, staffSchema, transactionSchema, walletSchema, walletVerifySchema } from '../../schemas';
import { upsertSchedule } from '../../services/orders.service';
import { deleteBankAccounts, deleteWallets } from '../../services/deletion.service';
import {
  bankAccountSafeSelect,
  toPublicUser,
  transactionSelect,
  userPublicSelect,
  walletSelect,
  withNextPayment,
} from '../../services/serializers';

export const managementRouter = Router();
const adminOnly = requireRole('ADMIN');
const addressLimiter = rateLimit({ windowMs: 60_000, limit: 90, standardHeaders: 'draft-7', legacyHeaders: false });
const addressSearch = z.object({ query: z.string().trim().min(3).max(255), kind: z.enum(['order', 'bank']) });
const geoapifyResults = z.object({ results: z.array(z.object({ formatted: z.string().trim().min(1).max(255) })) });
const arcgisResults = z.object({ suggestions: z.array(z.object({
  text: z.string().trim().min(1).max(255),
  isCollection: z.boolean().optional(),
})) });

managementRouter.post('/addresses/search', addressLimiter, async (req, res) => {
  const { query, kind } = parse(addressSearch, req.body);
  if (kind === 'order' && !req.user!.roles.includes('ADMIN')) throw forbidden();

  const words = query.split(/[\s,]+/).filter(Boolean);
  res.setHeader('Cache-Control', 'no-store');
  if (!words.length) return res.json({ addresses: [], provider: null, unavailable: false });
  const saved = kind === 'order'
    ? (await prisma.order.findMany({
      where: { address: { not: null }, AND: words.map((word) => ({ address: { contains: word } })) },
      select: { address: true }, distinct: ['address'], take: 6,
    })).flatMap(({ address }) => address ? [address] : [])
    : (await prisma.bankAccount.findMany({
      where: { bankAddress: { not: null }, AND: words.map((word) => ({ bankAddress: { contains: word } })) },
      select: { bankAddress: true }, distinct: ['bankAddress'], take: 6,
    })).flatMap(({ bankAddress }) => bankAddress ? [bankAddress] : []);

  const apiKey = config.GEOAPIFY_API_KEY;
  const provider = apiKey ? 'geoapify' : 'arcgis';
  let external: string[] = [];
  let unavailable = false;
  if (saved.length < 6) {
    const url = apiKey
      ? new URL('https://api.geoapify.com/v1/geocode/autocomplete')
      : new URL('https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/suggest');
    url.search = new URLSearchParams(apiKey
      ? { text: query, format: 'json', lang: 'en', limit: '6', apiKey }
      : { text: query, f: 'json', maxSuggestions: '6' }).toString();
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(4000) });
      if (!response.ok) throw new Error('Address provider returned an error');
      const payload: unknown = await response.json();
      if (apiKey) {
        const parsed = geoapifyResults.parse(payload);
        external = parsed.results.map(({ formatted }) => formatted);
      } else {
        const parsed = arcgisResults.parse(payload);
        external = parsed.suggestions.filter((item) => !item.isCollection).map(({ text }) => text);
      }
    } catch {
      unavailable = true;
    }
  }

  const newAddresses = [...new Set(external)].filter((address) => !saved.includes(address)).slice(0, 6 - saved.length);
  res.json({ addresses: [...saved, ...newAddresses], provider: newAddresses.length ? provider : null, unavailable });
});

// ── Dashboard stats ──────────────────────────────────────────────
managementRouter.get('/stats', adminOnly, async (_req, res) => {
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 13));
  const staleBefore = new Date(Date.now() - 3 * 86_400_000);

  const [byStatus, completedThisMonth, recentOrders, completedOrders, recentActivity, attention, customers, paymentsSum] =
    await Promise.all([
      prisma.order.groupBy({ by: ['status'], _count: { _all: true } }),
      prisma.order.count({ where: { status: 'COMPLETED', statusChangedAt: { gte: monthStart } } }),
      prisma.order.findMany({ where: { createdAt: { gte: since } }, select: { createdAt: true } }),
      prisma.order.findMany({ where: { status: 'COMPLETED' }, select: { createdAt: true, statusChangedAt: true }, take: 500, orderBy: { statusChangedAt: 'desc' } }),
      prisma.orderStatusHistory.findMany({
        orderBy: { createdAt: 'desc' },
        take: 8,
        select: { id: true, fromStatus: true, toStatus: true, createdAt: true, reason: true, changedBy: { select: { fullName: true } }, order: { select: { id: true, orderNumber: true, fullName: true } } },
      }),
      prisma.order.findMany({
        where: {
          OR: [
            { status: 'ON_HOLD' },
            { status: { in: ['NEW'] }, statusChangedAt: { lt: staleBefore } },
            { status: { in: ['NEW', 'IN_PROGRESS'] }, documents: { some: { status: 'REJECTED' } } },
          ],
        },
        orderBy: { statusChangedAt: 'asc' },
        take: 6,
        select: { id: true, orderNumber: true, fullName: true, status: true, holdReason: true, statusChangedAt: true },
      }),
      prisma.user.count({ where: { roles: { some: { role: { name: 'CUSTOMER' } } } } }),
      prisma.transaction.aggregate({ where: { type: 'PAYMENT', status: 'COMPLETED' }, _sum: { amount: true } }),
    ]);

  const counts = Object.fromEntries(byStatus.map((s) => [s.status, s._count._all]));
  const total = byStatus.reduce((a, s) => a + s._count._all, 0);
  const avgHours = completedOrders.length
    ? completedOrders.reduce((a, o) => a + (o.statusChangedAt.getTime() - o.createdAt.getTime()), 0) / completedOrders.length / 3_600_000
    : 0;

  const daily: { date: string; count: number }[] = [];
  for (let i = 0; i < 14; i++) {
    const d = new Date(since.getTime() + i * 86_400_000).toISOString().slice(0, 10);
    daily.push({ date: d, count: 0 });
  }
  for (const o of recentOrders) {
    const key = o.createdAt.toISOString().slice(0, 10);
    const bucket = daily.find((d) => d.date === key);
    if (bucket) bucket.count++;
  }

  res.json({
    total,
    counts,
    completedThisMonth,
    avgProcessingHours: Math.round(avgHours * 10) / 10,
    customers,
    paymentsCompleted: paymentsSum._sum.amount ?? 0,
    daily,
    recentActivity,
    attention,
  });
});

// ── Customers & staff ────────────────────────────────────────────
const customerOnly = {
  roles: { some: { role: { name: 'CUSTOMER' } }, none: { role: { name: { in: ['ADMIN', 'CREATOR'] } } } },
} satisfies Prisma.UserWhereInput;

const customerSelect = { ...userPublicSelect, telegramId: true } satisfies Prisma.UserSelect;
const customerCounts = { orders: true, bankAccounts: true, wallets: true } satisfies Prisma.UserCountOutputTypeSelect;

managementRouter.get('/customer-directory', adminOnly, async (_req, res) => {
  const customers = await prisma.user.findMany({
    where: customerOnly,
    orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
    select: { id: true, fullName: true, email: true },
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ customers });
});

managementRouter.get('/customers', adminOnly, async (req, res) => {
  const { search } = parse(z.object({ search: z.string().trim().max(100).optional() }), req.query);
  const users = await prisma.user.findMany({
    where: {
      ...customerOnly,
      ...(search ? { OR: [
        { fullName: { contains: search } },
        { email: { contains: search } },
        { phone: { contains: search } },
        { telegramId: { contains: search } },
      ] } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: 500,
    select: {
      ...customerSelect,
      _count: { select: customerCounts },
      orders: { orderBy: { createdAt: 'desc' }, take: 1, select: { id: true, orderNumber: true, status: true } },
    },
  });
  res.json({
    customers: users.map(({ _count, orders, telegramId, ...u }) => ({ ...toPublicUser(u), telegramId, counts: _count, latestOrder: orders[0] ?? null })),
  });
});

managementRouter.post('/customers', adminOnly, async (req, res) => {
  const body = parse(customerInfoSchema, req.body);
  const passwordHash = await bcrypt.hash(randomBytes(32).toString('base64url'), 12);
  const customer = await prisma.$transaction(async (tx) => {
    const { telegramId, ...user } = await tx.user.create({
      data: { ...body, passwordHash, roles: { create: { role: { connect: { name: 'CUSTOMER' } } } } },
      select: customerSelect,
    });
    await audit({ ...actorOf(req), action: 'customer.created', entityType: 'User', entityId: user.id }, tx);
    return { ...toPublicUser(user), telegramId };
  });
  res.status(201).json({ customer });
});

managementRouter.patch('/customers/:id', adminOnly, async (req, res) => {
  const id = idParam(req.params.id, 'Customer');
  const body = parse(customerInfoSchema.partial(), req.body);
  const customer = await prisma.$transaction(async (tx) => {
    const where = { id, ...customerOnly };
    const existing = await tx.user.findUnique({ where, select: { email: true } });
    if (!existing) throw notFound('Customer');

    const { telegramId, ...user } = await tx.user.update({
      where: { ...where, email: existing.email },
      data: { ...body, ...(body.email && body.email !== existing.email ? { emailVerifiedAt: null } : {}) },
      select: customerSelect,
    });
    await audit({ ...actorOf(req), action: 'customer.updated', entityType: 'User', entityId: id }, tx);
    return { ...toPublicUser(user), telegramId };
  });
  res.json({ customer });
});

managementRouter.delete('/customers/:id', adminOnly, async (req, res) => {
  const id = idParam(req.params.id, 'Customer');
  await prisma.$transaction(async (tx) => {
    const where = { id, ...customerOnly };
    const customer = await tx.user.findUnique({ where, select: { _count: { select: customerCounts } } });
    if (!customer) throw notFound('Customer');
    const includeLinked = req.query.includeLinked === 'true';
    if (!includeLinked && Object.values(customer._count).some((count) => count > 0)) {
      throw conflict('Confirm deletion of the customer and their linked records.');
    }
    let metadata;
    if (includeLinked) {
      const accounts = await deleteBankAccounts(tx, { OR: [{ ownerId: id }, { order: { customerId: id } }] });
      const wallets = await deleteWallets(tx, { ownerId: id });
      const orders = await tx.order.deleteMany({ where: { customerId: id } });
      metadata = { ...accounts, ...wallets, orders: orders.count };
    }
    await tx.user.delete({ where });
    await audit({ ...actorOf(req), action: 'customer.deleted', entityType: 'User', entityId: id, metadata }, tx);
  });
  res.sendStatus(204);
});

const staffWhere = { roles: { some: { role: { name: { in: ['ADMIN', 'CREATOR'] } } } } } satisfies Prisma.UserWhereInput;

managementRouter.get('/staff', adminOnly, async (_req, res) => {
  const users = await prisma.user.findMany({
    where: staffWhere,
    orderBy: { fullName: 'asc' },
    select: userPublicSelect,
  });
  res.json({ staff: users.map(toPublicUser) });
});

managementRouter.get('/staff/assignees', async (_req, res) => {
  const assignees = await prisma.user.findMany({
    where: staffWhere,
    orderBy: { fullName: 'asc' },
    select: { id: true, fullName: true, isActive: true },
  });
  res.json({ assignees });
});

managementRouter.post('/staff', adminOnly, async (req, res) => {
  const body = parse(staffSchema, req.body);
  if (await prisma.user.findUnique({ where: { email: body.email } })) throw conflict('An account with this email already exists');
  const role = await prisma.role.findUniqueOrThrow({ where: { name: body.role } });
  const user = await prisma.user.create({
    data: {
      email: body.email,
      fullName: body.fullName,
      passwordHash: await bcrypt.hash(body.password, 12),
      emailVerifiedAt: new Date(),
      roles: { create: { roleId: role.id } },
    },
    select: userPublicSelect,
  });
  await audit({ ...actorOf(req), action: 'user.staff_created', entityType: 'User', entityId: user.id, metadata: { role: body.role } });
  res.status(201).json({ user: toPublicUser(user) });
});

managementRouter.patch('/users/:id/status', adminOnly, async (req, res) => {
  const id = idParam(req.params.id, 'User');
  const { isActive } = parse(z.object({ isActive: z.boolean() }), req.body);
  if (id === req.user!.id) throw badRequest('You cannot change your own status');
  const user = await prisma.user.update({ where: { id }, data: { isActive }, select: userPublicSelect });
  await audit({ ...actorOf(req), action: isActive ? 'user.activated' : 'user.deactivated', entityType: 'User', entityId: id });
  res.json({ user: toPublicUser(user) });
});

// ── Bank accounts ────────────────────────────────────────────────
managementRouter.get('/bank-accounts', adminOnly, async (req, res) => {
  const { search, ownerId } = parse(z.object({
    search: z.string().trim().max(100).optional(),
    ownerId: z.coerce.number().int().positive().optional(),
  }), req.query);
  const accounts = await prisma.bankAccount.findMany({
    where: {
      ownerId,
      ...(search && { OR: [
        { order: { fullName: { contains: search } } },
        { owner: { fullName: { contains: search } } },
        { owner: { email: { contains: search } } },
        { bankName: { contains: search } },
        { accountHolderName: { contains: search } },
        { accountLast4: { contains: search } },
      ] }),
    },
    orderBy: { createdAt: 'desc' },
    select: {
      ...bankAccountSafeSelect,
      owner: { select: { id: true, fullName: true, email: true } },
      order: { select: { id: true, orderNumber: true, fullName: true } },
      _count: { select: { wallets: true, transactions: true } },
    },
  });
  res.json({ accounts: accounts.map(withNextPayment) });
});

managementRouter.delete('/bank-accounts/:id', adminOnly, async (req, res) => {
  const id = idParam(req.params.id, 'Bank account');
  await prisma.$transaction(async (tx) => {
    const account = await tx.bankAccount.findUnique({ where: { id }, select: { orderId: true } });
    if (!account) throw notFound('Bank account');
    const related = await deleteBankAccounts(tx, { id });
    if (!related.bankAccounts) throw notFound('Bank account');
    await audit({ ...actorOf(req), action: 'bank_account.deleted', entityType: 'BankAccount', entityId: id, metadata: { ...account, transactionsDeleted: related.transactionsDeleted } }, tx);
  });
  res.sendStatus(204);
});

/** Reveal the full account number – admin only, always audited. */
managementRouter.post('/bank-accounts/:id/reveal', adminOnly, async (req, res) => {
  const id = idParam(req.params.id, 'Bank account');
  const acc = await prisma.bankAccount.findUnique({ where: { id }, select: { accountNumberEnc: true } });
  if (!acc) throw notFound('Bank account');
  await audit({ ...actorOf(req), action: 'bank_account.revealed', entityType: 'BankAccount', entityId: id });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ accountNumber: decrypt(acc.accountNumberEnc) });
});

managementRouter.put('/bank-accounts/:id/schedule', adminOnly, async (req, res) => {
  const id = idParam(req.params.id, 'Bank account');
  const body = parse(scheduleSchema, req.body);
  if (!(await prisma.bankAccount.count({ where: { id } }))) throw notFound('Bank account');
  const schedule = await prisma.$transaction((tx) => upsertSchedule(tx, id, body, actorOf(req)));
  res.json({ schedule });
});

// ── Payment schedules ────────────────────────────────────────────
managementRouter.get('/payment-schedules', adminOnly, async (_req, res) => {
  const schedules = await prisma.paymentSchedule.findMany({
    orderBy: { firstPaymentDate: 'asc' },
    include: {
      bankAccount: {
        select: {
          id: true,
          bankName: true,
          accountHolderName: true,
          accountLast4: true,
          owner: { select: { id: true, fullName: true, email: true } },
          order: { select: { id: true, orderNumber: true } },
        },
      },
    },
  });
  res.json({
    schedules: schedules.map((s) => ({ ...s, nextPaymentDate: s.isActive ? nextPaymentDate(s.firstPaymentDate, s.frequency) : null })),
  });
});

managementRouter.delete('/payment-schedules/:id', adminOnly, async (req, res) => {
  const id = idParam(req.params.id, 'Schedule');
  await prisma.$transaction(async (tx) => {
    const schedule = await tx.paymentSchedule.delete({ where: { id }, select: { bankAccountId: true } });
    await audit({ ...actorOf(req), action: 'schedule.deleted', entityType: 'BankAccount', entityId: schedule.bankAccountId, metadata: { scheduleId: id } }, tx);
  });
  res.sendStatus(204);
});

/** Create the next scheduled payment as a PENDING transaction. */
managementRouter.post('/payment-schedules/:id/generate', adminOnly, async (req, res) => {
  const id = idParam(req.params.id, 'Schedule');
  const s = await prisma.paymentSchedule.findUnique({ where: { id } });
  if (!s) throw notFound('Schedule');
  if (!s.isActive) throw badRequest('Schedule is inactive');
  if (!s.amount) throw badRequest('Set a payment amount on the schedule first');
  const date = nextPaymentDate(s.firstPaymentDate, s.frequency);
  const dup = await prisma.transaction.findFirst({ where: { bankAccountId: s.bankAccountId, type: 'PAYMENT', scheduledFor: date, status: { not: 'CANCELLED' } } });
  if (dup) throw conflict(`A payment for ${date.toISOString().slice(0, 10)} already exists (${dup.reference})`);
  const txn = await prisma.transaction.create({
    data: {
      reference: randomReference('PAY'),
      bankAccountId: s.bankAccountId,
      type: 'PAYMENT',
      amount: s.amount,
      currency: s.currency,
      description: 'Scheduled payment',
      scheduledFor: date,
      createdById: req.user!.id,
    },
    select: transactionSelect,
  });
  await audit({ ...actorOf(req), action: 'transaction.created', entityType: 'BankAccount', entityId: s.bankAccountId, metadata: { reference: txn.reference, amount: String(txn.amount) } });
  res.status(201).json({ transaction: txn });
});

// ── Wallets ──────────────────────────────────────────────────────
managementRouter.get('/wallets', adminOnly, async (req, res) => {
  const { search } = parse(z.object({ search: z.string().trim().max(120).optional() }), req.query);
  const wallets = await prisma.wallet.findMany({
    where: search ? { OR: [{ address: { contains: search } }, { label: { contains: search } }, { owner: { fullName: { contains: search } } }] } : undefined,
    orderBy: { createdAt: 'desc' },
    select: {
      ...walletSelect,
      owner: { select: { id: true, fullName: true, email: true } },
      bankAccount: { select: { id: true, bankName: true, accountLast4: true } },
      _count: { select: { transactions: true } },
    },
  });
  res.json({ wallets });
});

managementRouter.post('/wallets', adminOnly, async (req, res) => {
  const body = parse(walletSchema, req.body);
  if (looksLikeSecret(body.address))
    throw badRequest('This looks like a private key or seed phrase. Never share those – enter the public wallet address only.');
  const address = body.network === 'BITCOIN' || body.network === 'SOLANA' ? body.address : body.address.toLowerCase();
  if (!isValidWalletAddress(body.network, body.address)) throw badRequest(`Invalid ${body.network} address`);

  const owner = await prisma.user.findFirst({ where: { id: body.ownerId, roles: { some: { role: { name: 'CUSTOMER' } } } } });
  if (!owner) throw notFound('Customer');
  if (body.bankAccountId) {
    const acc = await prisma.bankAccount.findUnique({ where: { id: body.bankAccountId }, select: { ownerId: true } });
    if (!acc || acc.ownerId !== owner.id) throw badRequest('Bank account does not belong to this customer');
  }
  const wallet = await prisma.wallet.create({
    data: { ownerId: owner.id, bankAccountId: body.bankAccountId ?? null, label: body.label, network: body.network, address },
    select: walletSelect,
  });
  await audit({
    ...actorOf(req),
    action: 'wallet.created',
    entityType: body.bankAccountId ? 'BankAccount' : 'Wallet',
    entityId: body.bankAccountId ?? wallet.id,
    metadata: { walletId: wallet.id, network: wallet.network, address: wallet.address },
  });
  res.status(201).json({ wallet });
});

managementRouter.patch('/wallets/:id', adminOnly, async (req, res) => {
  const id = idParam(req.params.id, 'Wallet');
  const body = parse(
    z.object({ label: z.string().trim().min(1).max(80).optional(), bankAccountId: z.number().int().positive().nullable().optional() }),
    req.body,
  );
  const wallet = await prisma.wallet.findUnique({ where: { id } });
  if (!wallet) throw notFound('Wallet');
  if (body.bankAccountId) {
    const acc = await prisma.bankAccount.findUnique({ where: { id: body.bankAccountId }, select: { ownerId: true } });
    if (!acc || acc.ownerId !== wallet.ownerId) throw badRequest('Bank account does not belong to the wallet owner');
  }
  const updated = await prisma.wallet.update({ where: { id }, data: body, select: walletSelect });
  await audit({ ...actorOf(req), action: 'wallet.updated', entityType: 'Wallet', entityId: id, metadata: body });
  res.json({ wallet: updated });
});

managementRouter.patch('/wallets/:id/verify', adminOnly, async (req, res) => {
  const id = idParam(req.params.id, 'Wallet');
  const body = parse(walletVerifySchema, req.body);
  if (body.isVerified && !body.verificationNote) throw badRequest('Describe how ownership was verified (e.g. signed message)');
  const wallet = await prisma.wallet.update({
    where: { id },
    data: {
      isVerified: body.isVerified,
      verificationNote: body.verificationNote ?? null,
      verifiedById: body.isVerified ? req.user!.id : null,
      verifiedAt: body.isVerified ? new Date() : null,
    },
    select: walletSelect,
  });
  await audit({
    ...actorOf(req),
    action: body.isVerified ? 'wallet.verified' : 'wallet.unverified',
    entityType: wallet.bankAccountId ? 'BankAccount' : 'Wallet',
    entityId: wallet.bankAccountId ?? id,
    metadata: { walletId: id, note: body.verificationNote ?? null },
  });
  res.json({ wallet });
});

managementRouter.delete('/wallets/:id', adminOnly, async (req, res) => {
  const id = idParam(req.params.id, 'Wallet');
  await prisma.$transaction(async (tx) => {
    const related = await deleteWallets(tx, { id });
    if (!related.wallets) throw notFound('Wallet');
    await audit({ ...actorOf(req), action: 'wallet.deleted', entityType: 'Wallet', entityId: id, metadata: { transactionsUnlinked: related.transactionsUnlinked } }, tx);
  });
  res.sendStatus(204);
});

// ── Transactions ─────────────────────────────────────────────────
const txnQuery = paginationSchema.extend({
  search: z.string().trim().max(100).optional(),
  type: z.enum(['PAYMENT', 'TRANSFER', 'ADJUSTMENT']).optional(),
  status: z.enum(['PENDING', 'AUTHORIZED', 'COMPLETED', 'FAILED', 'CANCELLED']).optional(),
  bankAccountId: z.coerce.number().int().positive().optional(),
});

managementRouter.get('/transactions', adminOnly, async (req, res) => {
  const q = parse(txnQuery, req.query);
  const where: Prisma.TransactionWhereInput = {
    ...(q.type ? { type: q.type } : {}),
    ...(q.status ? { status: q.status } : {}),
    ...(q.bankAccountId ? { bankAccountId: q.bankAccountId } : {}),
    ...(q.search
      ? { OR: [{ reference: { contains: q.search } }, { description: { contains: q.search } }, { bankAccount: { owner: { fullName: { contains: q.search } } } }] }
      : {}),
  };
  const [items, total, sums] = await Promise.all([
    prisma.transaction.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize, select: transactionSelect }),
    prisma.transaction.count({ where }),
    prisma.transaction.groupBy({ by: ['status'], where, _sum: { amount: true }, _count: { _all: true } }),
  ]);
  res.json({ items, total, page: q.page, pageSize: q.pageSize, summary: sums.map((s) => ({ status: s.status, count: s._count._all, amount: s._sum.amount ?? 0 })) });
});

managementRouter.post('/transactions', adminOnly, async (req, res) => {
  const body = parse(transactionSchema, req.body);
  const account = await prisma.bankAccount.findUnique({ where: { id: body.bankAccountId }, include: { order: { select: { status: true } } } });
  if (!account) throw notFound('Bank account');
  if (account.order.status !== 'COMPLETED') throw conflict('Transactions can only be recorded for completed accounts');
  if (body.type === 'TRANSFER') {
    if (!body.walletId) throw badRequest('Choose a destination wallet for the transfer');
    const wallet = await prisma.wallet.findUnique({ where: { id: body.walletId } });
    if (!wallet || wallet.ownerId !== account.ownerId) throw badRequest('Wallet does not belong to the account owner');
    if (!wallet.isVerified) throw forbidden('Transfers are only allowed to verified wallets');
  }
  const txn = await prisma.transaction.create({
    data: {
      reference: randomReference(body.type === 'TRANSFER' ? 'TRF' : body.type === 'PAYMENT' ? 'PAY' : 'ADJ'),
      bankAccountId: account.id,
      walletId: body.type === 'TRANSFER' ? body.walletId : null,
      type: body.type,
      amount: body.amount,
      currency: body.currency,
      description: body.description,
      scheduledFor: body.scheduledFor ? toDateOnly(body.scheduledFor) : null,
      createdById: req.user!.id,
    },
    select: transactionSelect,
  });
  await audit({ ...actorOf(req), action: 'transaction.created', entityType: 'BankAccount', entityId: account.id, metadata: { reference: txn.reference, type: txn.type, amount: String(txn.amount) } });
  res.status(201).json({ transaction: txn });
});

const TXN_ACTIONS = {
  authorize: { from: ['PENDING'], to: 'AUTHORIZED' },
  complete: { from: ['AUTHORIZED'], to: 'COMPLETED' },
  fail: { from: ['PENDING', 'AUTHORIZED'], to: 'FAILED' },
  cancel: { from: ['PENDING', 'AUTHORIZED'], to: 'CANCELLED' },
} as const;

managementRouter.delete('/transactions/:id', adminOnly, async (req, res) => {
  const id = idParam(req.params.id, 'Transaction');
  await prisma.$transaction(async (tx) => {
    const { bankAccountId, amount, ...details } = await tx.transaction.delete({
      where: { id },
      select: { bankAccountId: true, reference: true, type: true, status: true, amount: true, currency: true },
    });
    await audit({ ...actorOf(req), action: 'transaction.deleted', entityType: 'BankAccount', entityId: bankAccountId, metadata: { ...details, amount: amount.toString() } }, tx);
  });
  res.sendStatus(204);
});

managementRouter.post('/transactions/:id/:action', adminOnly, async (req, res) => {
  const id = idParam(req.params.id, 'Transaction');
  const action = String(req.params.action) as keyof typeof TXN_ACTIONS;
  if (!Object.hasOwn(TXN_ACTIONS, action)) throw notFound('Action');
  const rule = TXN_ACTIONS[action];
  const txn = await prisma.transaction.findUnique({ where: { id } });
  if (!txn) throw notFound('Transaction');
  if (!(rule.from as readonly string[]).includes(txn.status)) throw conflict(`Cannot ${action} a ${txn.status.toLowerCase()} transaction`);

  const updated = await prisma.transaction.update({
    where: { id },
    data: {
      status: rule.to,
      ...(action === 'authorize' ? { authorizedById: req.user!.id, authorizedAt: new Date() } : {}),
      ...(action === 'complete' || action === 'fail' ? { processedAt: new Date() } : {}),
    },
    select: transactionSelect,
  });
  await audit({ ...actorOf(req), action: `transaction.${action}`, entityType: 'BankAccount', entityId: txn.bankAccountId, metadata: { reference: txn.reference } });
  res.json({ transaction: updated });
});

// ── Audit logs ───────────────────────────────────────────────────
managementRouter.get('/audit-logs', adminOnly, async (req, res) => {
  const q = parse(
    paginationSchema.extend({ search: z.string().trim().max(100).optional(), entityType: z.string().trim().max(40).optional() }),
    req.query,
  );
  const where: Prisma.AuditLogWhereInput = {
    ...(q.entityType ? { entityType: q.entityType } : {}),
    ...(q.search ? { OR: [{ action: { contains: q.search } }, { actor: { fullName: { contains: q.search } } }, { entityId: q.search }] } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      select: { id: true, action: true, entityType: true, entityId: true, metadata: true, ipAddress: true, createdAt: true, actor: { select: { id: true, fullName: true, email: true } } },
    }),
    prisma.auditLog.count({ where }),
  ]);
  res.json({ items, total, page: q.page, pageSize: q.pageSize });
});
