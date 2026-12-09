/* eslint-disable no-console */
/**
 * Removes ALL sample/business data and leaves an empty but usable database:
 *   - deletes every order, customer, document, bank account, profile, wallet,
 *     transaction, schedule, audit log and verification
 *   - keeps the three roles
 *   - ensures a single admin account exists so you can still sign in
 *
 * Run with:  npm run db:clean  (from the repo root)
 */
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const ADMIN_EMAIL = process.env.CLEAN_ADMIN_EMAIL ?? 'admin@accountflow.dev';
const ADMIN_PASSWORD = process.env.CLEAN_ADMIN_PASSWORD ?? 'Admin@12345';
const ADMIN_NAME = process.env.CLEAN_ADMIN_NAME ?? 'Administrator';

async function main() {
  console.log('🧹 Removing all sample data…');

  // Delete in FK-safe order (children first).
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

  // Roles are required for sign-up and access control – make sure they exist.
  const roles = [
    { name: 'ADMIN', description: 'Full access to all orders, accounts and settings' },
    { name: 'REVIEWER', description: 'Reviews orders and documents; cannot complete orders or move funds' },
    { name: 'CUSTOMER', description: 'Customer portal access' },
  ];
  for (const r of roles) {
    await prisma.role.upsert({ where: { name: r.name }, create: r, update: { description: r.description } });
  }
  const adminRole = await prisma.role.findUniqueOrThrow({ where: { name: 'ADMIN' } });

  // Keep one admin so the app stays usable.
  await prisma.user.create({
    data: {
      email: ADMIN_EMAIL.toLowerCase(),
      fullName: ADMIN_NAME,
      passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 12),
      emailVerifiedAt: new Date(),
      roles: { create: { roleId: adminRole.id } },
    },
  });

  const [orders, users, accounts, txns] = await Promise.all([
    prisma.order.count(),
    prisma.user.count(),
    prisma.bankAccount.count(),
    prisma.transaction.count(),
  ]);
  console.log(`✅ Done. orders=${orders}, users=${users} (1 admin), bankAccounts=${accounts}, transactions=${txns}`);
  console.log(`\n   Sign in with:  ${ADMIN_EMAIL}  /  ${ADMIN_PASSWORD}`);
  console.log('   Change this password in Settings after signing in.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
