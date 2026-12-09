import bcrypt from 'bcryptjs';
import { config } from '../config';
import { emailField, passwordField } from '../schemas';
import { prisma } from './prisma';

/**
 * Idempotent startup bootstrap for a freshly-migrated database.
 *  - Ensures the three roles exist (registration needs the CUSTOMER role).
 *  - Creates one admin from ADMIN_EMAIL / ADMIN_PASSWORD when no admin exists yet.
 * Safe to run on every boot; it never overwrites existing data.
 */
export async function bootstrap() {
  const roles = [
    { name: 'ADMIN', description: 'Full access to all orders, accounts and settings' },
    { name: 'CREATOR', description: 'Processes in-progress orders and records completed bank accounts' },
    { name: 'CUSTOMER', description: 'Customer portal access' },
  ];
  for (const r of roles) {
    await prisma.role.upsert({ where: { name: r.name }, create: r, update: {} });
  }

  const email = emailField.safeParse(process.env.ADMIN_EMAIL);
  const password = passwordField.safeParse(process.env.ADMIN_PASSWORD);
  const adminCount = await prisma.user.count({ where: { roles: { some: { role: { name: 'ADMIN' } } } } });

  if (adminCount > 0) return; // an admin already exists – leave everything alone

  if (!email.success || !password.success) {
    const message = 'Set a valid ADMIN_EMAIL and ADMIN_PASSWORD to create the first administrator.';
    if (config.isProd) throw new Error(message);
    console.warn(message);
    return;
  }

  const existing = await prisma.user.findUnique({ where: { email: email.data } });
  if (existing) throw new Error('ADMIN_EMAIL belongs to an existing account. Use a different email for the first administrator.');
  const adminRole = await prisma.role.findUniqueOrThrow({ where: { name: 'ADMIN' } });
  await prisma.user.create({
    data: {
      email: email.data,
      fullName: process.env.ADMIN_NAME?.trim() || 'Administrator',
      passwordHash: await bcrypt.hash(password.data, 12),
      emailVerifiedAt: new Date(),
      roles: { create: { roleId: adminRole.id } },
    },
  });
  console.log(`✅ Created administrator.`);
}
