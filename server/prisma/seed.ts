/* eslint-disable no-console */
import { PrismaClient, type OrderStatus, type PaymentFrequency, type Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { encrypt, sha256 } from '../src/lib/crypto';
import { paymentDateAt } from '../src/lib/domain';
import { licenseBack, licenseFront } from './sample-images';

const prisma = new PrismaClient();

// Deterministic randomness so every seed produces the same data set.
let seedState = 20261208;
const rand = () => {
  seedState = (seedState * 1664525 + 1013904223) >>> 0;
  return seedState / 2 ** 32;
};
const pick = <T>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)];
const digits = (n: number) => Array.from({ length: n }, () => Math.floor(rand() * 10)).join('');
const hex = (n: number) => Array.from({ length: n }, () => Math.floor(rand() * 16).toString(16)).join('');

const at = (month: number, day: number, hour = 10, minute = 0) => new Date(Date.UTC(2026, month - 1, day, hour, minute));
const addHours = (d: Date, h: number) => new Date(d.getTime() + h * 3_600_000);
const NOW = new Date();

/** Fictional routing number with a valid ABA checksum. */
function routingNumber() {
  const prefix = pick(['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12']);
  const body = prefix + digits(6);
  const d = body.split('').map(Number);
  const partial = 3 * (d[0] + d[3] + d[6]) + 7 * (d[1] + d[4] + d[7]) + (d[2] + d[5]);
  return body + String((10 - (partial % 10)) % 10);
}

const BANKS = ['Example Bank', 'Harborline Bank', 'Summit Ridge Credit Union', 'Lakeshore Federal', 'Pinecrest Savings Bank'];
// Fictional branch addresses for the fictional banks above.
const BANK_ADDRESS: Record<string, string> = {
  'Example Bank': '100 Example Plaza, Springfield, IL 62701',
  'Harborline Bank': '42 Harbor View Rd., Portland, ME 04101',
  'Summit Ridge Credit Union': '900 Summit Ridge Pkwy., Denver, CO 80202',
  'Lakeshore Federal': '275 Lakeshore Dr., Madison, WI 53703',
  'Pinecrest Savings Bank': '18 Pinecrest Ave., Asheville, NC 28801',
};
const AREA = ['310', '646', '718', '305', '512', '206', '404', '617', '213', '415', '332', '702', '312', '503'];
const FIRST = ['Liam', 'Noah', 'Mia', 'Ethan', 'Isabella', 'Lucas', 'Amelia', 'Mason', 'Harper', 'Logan', 'Evelyn', 'Elijah', 'Abigail', 'Aiden', 'Ella', 'Jackson', 'Scarlett', 'Carter', 'Grace', 'Wyatt', 'Chloe', 'Owen', 'Lily', 'Henry', 'Zoe', 'Caleb', 'Nora', 'Ryan', 'Hannah', 'Nathan', 'Layla', 'Isaac', 'Riley', 'Hudson', 'Aria'];
const LAST = ['Walker', 'Young', 'Allen', 'King', 'Wright', 'Scott', 'Torres', 'Nguyen', 'Hill', 'Flores', 'Green', 'Adams', 'Nelson', 'Baker', 'Hall', 'Rivera', 'Campbell', 'Mitchell', 'Roberts', 'Phillips', 'Evans', 'Turner', 'Parker', 'Collins', 'Edwards', 'Stewart', 'Morris', 'Murphy', 'Cook', 'Rogers', 'Reed', 'Bailey', 'Bell', 'Cooper', 'Ward'];

interface OrderSpec {
  n: number;
  name: string;
  status: OrderStatus;
  created: Date;
  phone?: string;
  profile?: 'Standard' | 'Premium' | 'Business';
  reason?: string;
  last4?: string;
  email?: string;
}

const SPECIFIC: OrderSpec[] = [
  { n: 1048, name: 'John Smith', status: 'NEW', created: at(12, 8, 9, 12), phone: '+13105552291' },
  { n: 1047, name: 'Emma Davis', status: 'NEW', created: at(12, 8, 8, 40), phone: '+12135558812' },
  { n: 1046, name: 'Michael Lee', status: 'NEW', created: at(12, 7, 16, 5), phone: '+14155556633' },
  { n: 1045, name: 'David Brown', status: 'NEW', created: at(12, 7, 11, 30), phone: '+16465559921' },
  { n: 1044, name: 'Sarah Wilson', status: 'NEW', created: at(12, 6, 14, 2), phone: '+13325553344' },
  { n: 1043, name: 'Daniel Carter', status: 'IN_PROGRESS', created: at(12, 6, 10, 24), phone: '+17185557766', profile: 'Standard' },
  { n: 1042, name: 'Olivia Martinez', status: 'IN_PROGRESS', created: at(12, 5, 13, 10), phone: '+13055554411', profile: 'Premium' },
  { n: 1041, name: 'John Doe', status: 'COMPLETED', created: at(11, 28, 10, 24), phone: '+13105552291', profile: 'Standard', last4: '4587', email: 'john.doe@example.com' },
  { n: 1040, name: 'Grace Bennett', status: 'NEW', created: at(12, 4, 9, 0) },
  { n: 1039, name: 'William Harris', status: 'COMPLETED', created: at(12, 4, 8, 45), phone: '+15125559988', profile: 'Standard', last4: '8812' },
  { n: 1038, name: 'Sophia Clark', status: 'COMPLETED', created: at(12, 3, 9, 30), phone: '+12065551122', profile: 'Premium', last4: '7390' },
  { n: 1037, name: 'James Miller', status: 'ON_HOLD', created: at(12, 3, 15, 50), phone: '+14045556677', reason: 'Missing information – recovery phone could not be reached' },
  { n: 1036, name: 'Ava Thompson', status: 'REJECTED', created: at(12, 2, 12, 15), phone: '+16175554455', reason: 'Invalid document – license image does not match applicant' },
];

function buildSpecs(): OrderSpec[] {
  const specs = [...SPECIFIC];
  const used = new Set(specs.map((s) => s.name));
  const overrides: Record<number, OrderStatus> = { 1035: 'IN_PROGRESS', 1034: 'IN_PROGRESS', 1033: 'NEW', 1032: 'NEW', 1031: 'ON_HOLD', 1020: 'REJECTED' };
  for (let n = 1001; n <= 1035; n++) {
    let name = '';
    do name = `${pick(FIRST)} ${pick(LAST)}`;
    while (used.has(name));
    used.add(name);
    const created = addHours(at(11, 1, 9), (n - 1001) * 21 + Math.floor(rand() * 6));
    const status = overrides[n] ?? 'COMPLETED';
    specs.push({
      n,
      name,
      status,
      created,
      profile: status === 'COMPLETED' || status === 'IN_PROGRESS' ? pick(['Standard', 'Standard', 'Premium', 'Business'] as const) : undefined,
      reason:
        status === 'ON_HOLD' ? 'Driver’s license photo is blurry – re-upload requested' : status === 'REJECTED' ? 'Invalid document – expired license' : undefined,
    });
  }
  return specs.sort((a, b) => a.n - b.n);
}

async function reset() {
  await prisma.auditLog.deleteMany();
  await prisma.transaction.deleteMany();
  await prisma.wallet.deleteMany();
  await prisma.paymentSchedule.deleteMany();
  await prisma.accountAssignment.deleteMany();
  await prisma.bankAccount.deleteMany();
  await prisma.document.deleteMany();
  await prisma.orderNote.deleteMany();
  await prisma.orderStatusHistory.deleteMany();
  await prisma.order.deleteMany();
  await prisma.emailVerification.deleteMany();
  await prisma.profile.deleteMany();
  await prisma.userRole.deleteMany();
  await prisma.user.deleteMany();
  await prisma.role.deleteMany();
}

async function main() {
  console.log('🌱 Seeding AccountFlow…');
  await reset();

  const [adminRole, reviewerRole, customerRole] = await Promise.all([
    prisma.role.create({ data: { name: 'ADMIN', description: 'Full access to all orders, accounts and settings' } }),
    prisma.role.create({ data: { name: 'REVIEWER', description: 'Reviews orders and documents; cannot complete orders or move funds' } }),
    prisma.role.create({ data: { name: 'CUSTOMER', description: 'Customer portal access' } }),
  ]);

  const [adminHash, reviewerHash, customerHash] = await Promise.all([
    bcrypt.hash('Admin@12345', 12),
    bcrypt.hash('Reviewer@123', 12),
    bcrypt.hash('Customer@123', 12),
  ]);

  const admin = await prisma.user.create({
    data: { email: 'admin@accountflow.dev', fullName: 'Alex Morgan', passwordHash: adminHash, emailVerifiedAt: at(10, 1), roles: { create: { roleId: adminRole.id } } },
  });
  const reviewers = await Promise.all(
    [
      ['reviewer@accountflow.dev', 'Rachel Kim'],
      ['marcus.reed@accountflow.dev', 'Marcus Reed'],
    ].map(([email, fullName]) =>
      prisma.user.create({ data: { email, fullName, passwordHash: reviewerHash, emailVerifiedAt: at(10, 1), roles: { create: { roleId: reviewerRole.id } } } }),
    ),
  );
  const staff = [admin, ...reviewers];

  const profiles = Object.fromEntries(
    await Promise.all(
      [
        { name: 'Standard', description: 'Default profile for personal accounts', color: 'blue' },
        { name: 'Premium', description: 'Priority processing and higher payment limits', color: 'violet' },
        { name: 'Business', description: 'Accounts used for business payouts', color: 'emerald' },
        { name: 'Starter', description: 'Limited profile for first-time customers', color: 'slate' },
      ].map(async (p) => [p.name, await prisma.profile.create({ data: p })] as const),
    ),
  );

  const specs = buildSpecs();
  let audits: Prisma.AuditLogCreateManyInput[] = [];
  let walletCount = 0;
  let txnCount = 0;

  for (const s of specs) {
    const email = s.email ?? `${s.name.toLowerCase().replace(/[^a-z]+/g, '.')}@example.com`;
    const phone = s.phone ?? `+1${pick(AREA)}555${digits(4)}`;
    const customer = await prisma.user.create({
      data: {
        email,
        fullName: s.name,
        phone,
        passwordHash: customerHash,
        emailVerifiedAt: addHours(s.created, -2),
        createdAt: addHours(s.created, -3),
        lastLoginAt: addHours(s.created, 1),
        roles: { create: { roleId: customerRole.id } },
      },
    });

    // Status path & timestamps (workflow: New → In Progress → Completed; Hold/Reject off any stage)
    const path: OrderStatus[] =
      s.status === 'NEW'
        ? ['NEW']
        : s.status === 'IN_PROGRESS'
          ? ['NEW', 'IN_PROGRESS']
          : s.status === 'COMPLETED'
            ? ['NEW', 'IN_PROGRESS', 'COMPLETED']
            : ['NEW', s.status];
    const times = path.map((_, i) => (i === 0 ? s.created : addHours(s.created, i * (4 + Math.floor(rand() * 14)) + i * 6)));
    const reviewer = s.status === 'NEW' ? null : pick(staff);

    const docStatus =
      s.status === 'IN_PROGRESS' || s.status === 'COMPLETED' ? 'VERIFIED' : 'UPLOADED';
    const front = licenseFront(s.n);
    const back = licenseBack(s.n);
    const docRejected = s.status === 'REJECTED' || (s.status === 'ON_HOLD' && s.n !== 1037);

    const order = await prisma.order.create({
      data: {
        orderNumber: `ORD-${s.n}`,
        customerId: customer.id,
        fullName: s.name,
        bankEmail: email,
        bankEmailVerifiedAt: s.created,
        recoveryPhone: phone,
        status: s.status,
        holdReason: s.reason ?? null,
        statusChangedAt: times[times.length - 1],
        reviewerId: reviewer?.id ?? null,
        profileId: s.profile ? profiles[s.profile].id : null,
        createdAt: s.created,
        documents: {
          create: [
            {
              type: 'DL_FRONT',
              fileName: 'license-front.png',
              mimeType: 'image/png',
              sizeBytes: front.length,
              sha256: sha256(front),
              data: front,
              status: docRejected ? 'REJECTED' : docStatus,
              rejectionReason: docRejected ? (s.reason ?? 'Document rejected') : null,
              reviewedById: docStatus === 'VERIFIED' || docRejected ? reviewer?.id : null,
              reviewedAt: docStatus === 'VERIFIED' || docRejected ? times[1] : null,
              createdAt: s.created,
            },
            {
              type: 'DL_BACK',
              fileName: 'license-back.png',
              mimeType: 'image/png',
              sizeBytes: back.length,
              sha256: sha256(back),
              data: back,
              status: docStatus,
              reviewedById: docStatus === 'VERIFIED' ? reviewer?.id : null,
              reviewedAt: docStatus === 'VERIFIED' ? times[1] : null,
              createdAt: s.created,
            },
          ],
        },
        history: {
          create: path.map((to, i) => ({
            fromStatus: i === 0 ? null : path[i - 1],
            toStatus: to,
            reason: i === 0 ? 'Submitted via customer portal' : to === s.status ? (s.reason ?? null) : null,
            changedById: i === 0 ? customer.id : (to === 'COMPLETED' ? admin.id : (reviewer?.id ?? admin.id)),
            createdAt: times[i],
          })),
        },
      },
    });

    audits.push({ actorId: customer.id, action: 'order.created', entityType: 'Order', entityId: String(order.id), metadata: { orderNumber: order.orderNumber, source: 'customer' }, createdAt: s.created });
    path.slice(1).forEach((to, i) =>
      audits.push({
        actorId: to === 'COMPLETED' ? admin.id : (reviewer?.id ?? admin.id),
        action: 'order.status_changed',
        entityType: 'Order',
        entityId: String(order.id),
        metadata: { from: path[i], to, reason: to === s.status ? (s.reason ?? null) : null },
        createdAt: times[i + 1],
      }),
    );
    if (docStatus === 'VERIFIED') {
      audits.push({ actorId: reviewer?.id ?? admin.id, action: 'document.verified', entityType: 'Order', entityId: String(order.id), metadata: { type: 'DL_FRONT' }, createdAt: times[1] });
      audits.push({ actorId: reviewer?.id ?? admin.id, action: 'document.verified', entityType: 'Order', entityId: String(order.id), metadata: { type: 'DL_BACK' }, createdAt: times[1] });
    }

    // Notes
    const lastTime = times[times.length - 1];
    if (s.status === 'IN_PROGRESS')
      await prisma.orderNote.create({ data: { orderId: order.id, authorId: reviewer!.id, body: 'Documents verified. Bank account opening initiated with the customer through the bank’s official onboarding flow.', createdAt: lastTime } });
    if (s.status === 'ON_HOLD')
      await prisma.orderNote.create({ data: { orderId: order.id, authorId: reviewer!.id, body: `Placed on hold: ${s.reason}. Customer notified by email.`, createdAt: lastTime } });

    if (s.status !== 'COMPLETED') continue;

    // ── Completed: bank account, profile, schedule, wallet, transactions ──
    const completedAt = times[times.length - 1];
    const accountNumber = digits(6) + (s.last4 ?? digits(4));
    const bankName = s.n === 1041 ? 'Example Bank' : pick(BANKS);
    const account = await prisma.bankAccount.create({
      data: {
        orderId: order.id,
        ownerId: customer.id,
        bankName,
        bankAddress: BANK_ADDRESS[bankName],
        currency: 'USD',
        accountHolderName: s.name,
        accountType: rand() > 0.2 ? 'CHECKING' : 'SAVINGS',
        accountNumberEnc: encrypt(accountNumber),
        accountLast4: accountNumber.slice(-4),
        routingNumber: routingNumber(),
        verificationReference: `BNK-${digits(8)}`,
        verifiedById: admin.id,
        verifiedAt: completedAt,
        createdAt: completedAt,
      },
    });
    audits.push({ actorId: admin.id, action: 'bank_account.created', entityType: 'BankAccount', entityId: String(account.id), metadata: { orderId: order.id, last4: account.accountLast4 }, createdAt: completedAt });

    const profile = profiles[s.profile ?? 'Standard'];
    await prisma.accountAssignment.create({ data: { bankAccountId: account.id, profileId: profile.id, assignedById: admin.id, assignedAt: completedAt } });
    audits.push({ actorId: admin.id, action: 'profile.assigned', entityType: 'BankAccount', entityId: String(account.id), metadata: { profile: profile.name, orderId: order.id }, createdAt: completedAt });

    const frequency: PaymentFrequency = s.n === 1041 ? 'BIWEEKLY' : pick(['BIWEEKLY', 'BIWEEKLY', 'MONTHLY', 'WEEKLY', 'SEMI_MONTHLY'] as const);
    const first =
      s.n === 1041
        ? new Date(Date.UTC(2026, 11, 15))
        : new Date(Date.UTC(completedAt.getUTCFullYear(), completedAt.getUTCMonth(), completedAt.getUTCDate() + 5 + Math.floor(rand() * 6)));
    const amount = s.n === 1041 ? 1250 : pick([850, 1250, 1500, 2400, 3200]);
    await prisma.paymentSchedule.create({
      data: { bankAccountId: account.id, frequency, firstPaymentDate: first, amount, currency: 'USD', createdById: admin.id, createdAt: completedAt },
    });
    audits.push({ actorId: admin.id, action: 'schedule.updated', entityType: 'BankAccount', entityId: String(account.id), metadata: { frequency, firstPaymentDate: first.toISOString().slice(0, 10) }, createdAt: completedAt });

    // Wallet (public address only)
    const verified = s.n === 1041 || rand() > 0.25;
    const address = s.n === 1041 ? `0x8f3d${hex(32)}a92e` : `0x${hex(40)}`;
    const wallet = await prisma.wallet.create({
      data: {
        ownerId: customer.id,
        bankAccountId: account.id,
        label: 'Primary wallet',
        network: s.n === 1041 ? 'ETHEREUM' : pick(['ETHEREUM', 'ETHEREUM', 'POLYGON', 'BASE'] as const),
        address,
        isVerified: verified,
        verificationNote: verified ? 'Ownership confirmed via signed message' : null,
        verifiedById: verified ? admin.id : null,
        verifiedAt: verified ? addHours(completedAt, 2) : null,
        createdAt: addHours(completedAt, 1),
      },
    });
    walletCount++;

    // Payments: completed for past dates, one pending for the next date
    const txns: Prisma.TransactionCreateManyInput[] = [];
    for (let k = 0; k < 60; k++) {
      const date = paymentDateAt(first, frequency, k);
      const isPast = date.getTime() < NOW.getTime();
      txns.push({
        reference: `PAY-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
        bankAccountId: account.id,
        type: 'PAYMENT',
        status: isPast ? 'COMPLETED' : 'PENDING',
        amount,
        currency: 'USD',
        description: 'Scheduled payment',
        scheduledFor: date,
        processedAt: isPast ? addHours(date, 9) : null,
        createdById: admin.id,
        authorizedById: isPast ? admin.id : null,
        authorizedAt: isPast ? addHours(date, -12) : null,
        createdAt: isPast ? addHours(date, -24) : NOW,
      });
      if (!isPast) break;
    }
    if (verified) {
      const completedPayments = txns.filter((t) => t.status === 'COMPLETED').length;
      if (completedPayments > 0) {
        const when = addHours(new Date(txns[0].scheduledFor as Date), 30);
        txns.push({
          reference: `TRF-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
          bankAccountId: account.id,
          walletId: wallet.id,
          type: 'TRANSFER',
          status: rand() > 0.3 ? 'COMPLETED' : 'AUTHORIZED',
          amount: Math.round(amount * 0.4),
          currency: 'USD',
          description: 'Authorized transfer to verified wallet',
          processedAt: when,
          createdById: admin.id,
          authorizedById: admin.id,
          authorizedAt: addHours(when, -2),
          createdAt: addHours(when, -3),
        });
      }
    }
    await prisma.transaction.createMany({ data: txns });
    txnCount += txns.length;
  }

  // A few unverified wallets awaiting review
  const pendingOwners = await prisma.user.findMany({ where: { orders: { some: { status: 'IN_PROGRESS' } } }, take: 2 });
  for (const o of pendingOwners) {
    await prisma.wallet.create({ data: { ownerId: o.id, label: 'Submitted wallet', network: 'ETHEREUM', address: `0x${hex(40)}` } });
    walletCount++;
  }

  audits.push({ actorId: admin.id, action: 'auth.login', entityType: 'User', entityId: String(admin.id), createdAt: NOW, ipAddress: '127.0.0.1' });
  audits = audits.sort((a, b) => +new Date(a.createdAt as Date) - +new Date(b.createdAt as Date));
  await prisma.auditLog.createMany({ data: audits });

  console.log(`✅ Seeded ${specs.length} orders, ${walletCount} wallets, ${txnCount} transactions, ${audits.length} audit entries.`);
  console.log('\n   Sign in with:');
  console.log('   Admin     admin@accountflow.dev      / Admin@12345');
  console.log('   Reviewer  reviewer@accountflow.dev   / Reviewer@123');
  console.log('   Customer  john.doe@example.com       / Customer@123');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
