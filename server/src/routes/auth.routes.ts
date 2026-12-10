import { Router } from 'express';
import { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { customerPortalEnabled } from '../config';
import { prisma } from '../lib/prisma';
import { badRequest, conflict, notFound, parse, unauthorized } from '../lib/errors';
import { audit, actorOf } from '../lib/audit';
import { authenticate, loadAuthUser, requireRole, signAccessToken } from '../middleware/auth';
import { changeEmailSchema, changePasswordSchema, codeField, loginSchema, registerSchema, updateMeSchema } from '../schemas';
import { confirmCode, issueCode } from '../services/verification.service';
import { toPublicUser, userPublicSelect } from '../services/serializers';
import { z } from 'zod';

export const authRouter = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: { message: 'Too many attempts. Please try again in a few minutes.' } },
});

// A precomputed hash so failed lookups take about as long as real password checks.
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser-password', 12);

async function publicUser(id: number) {
  return toPublicUser(await prisma.user.findUniqueOrThrow({ where: { id }, select: userPublicSelect }));
}

authRouter.post('/register', authLimiter, async (req, res) => {
  if (!customerPortalEnabled) throw notFound('Route');
  const body = parse(registerSchema, req.body);
  const exists = await prisma.user.findUnique({ where: { email: body.email }, select: { id: true } });
  if (exists) throw conflict('An account with this email already exists');

  const customerRole = await prisma.role.findUniqueOrThrow({ where: { name: 'CUSTOMER' } });
  const user = await prisma.user.create({
    data: {
      email: body.email,
      fullName: body.fullName,
      phone: body.phone,
      passwordHash: await bcrypt.hash(body.password, 12),
      roles: { create: { roleId: customerRole.id } },
    },
  });
  await audit({ actorId: user.id, ip: req.ip ?? null, action: 'auth.registered', entityType: 'User', entityId: user.id });
  const verification = await issueCode(user.id, user.email, 'ACCOUNT_EMAIL');

  res.status(201).json({ token: signAccessToken(user.id), user: await publicUser(user.id), verification });
});

authRouter.post('/login', authLimiter, async (req, res) => {
  const body = parse(loginSchema, req.body);
  const user = await prisma.user.findUnique({ where: { email: body.email } });
  const ok = await bcrypt.compare(body.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) {
    await audit({ actorId: user?.id ?? null, ip: req.ip ?? null, action: 'auth.login_failed', entityType: 'User', entityId: user?.id ?? null, metadata: { email: body.email } });
    throw unauthorized('Incorrect email or password');
  }
  if (!user.isActive) throw unauthorized('This account has been disabled. Contact support.');

  if (!(await loadAuthUser(user.id))) throw unauthorized('This account has been disabled. Contact support.');
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await audit({ actorId: user.id, ip: req.ip ?? null, action: 'auth.login', entityType: 'User', entityId: user.id });
  res.json({ token: signAccessToken(user.id), user: await publicUser(user.id) });
});

authRouter.get('/me', authenticate, async (req, res) => {
  res.json({ user: await publicUser(req.user!.id) });
});

authRouter.patch('/me', authenticate, async (req, res) => {
  const body = parse(updateMeSchema, req.body);
  await prisma.user.update({ where: { id: req.user!.id }, data: body });
  await audit({ ...actorOf(req), action: 'user.profile_updated', entityType: 'User', entityId: req.user!.id });
  res.json({ user: await publicUser(req.user!.id) });
});

authRouter.post('/change-email', authenticate, requireRole('ADMIN'), authLimiter, async (req, res) => {
  const { newEmail, currentPassword } = parse(changeEmailSchema, req.body);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
    throw badRequest('Current password is incorrect', { fields: { currentPassword: ['Current password is incorrect'] } });
  }
  if (newEmail === user.email.toLowerCase()) {
    throw badRequest('New email must be different', { fields: { newEmail: ['New email must be different'] } });
  }

  try {
    const updated = await prisma.$transaction(async (tx) => {
      const updatedUser = await tx.user.update({
        where: { id: user.id, email: user.email, passwordHash: user.passwordHash, isActive: true },
        data: { email: newEmail, emailVerifiedAt: null },
        select: userPublicSelect,
      });
      await audit({ ...actorOf(req), action: 'user.email_changed', entityType: 'User', entityId: user.id }, tx);
      return updatedUser;
    });
    res.json({ user: toPublicUser(updated) });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === 'P2002') throw conflict('An account with this email already exists');
      if (err.code === 'P2025') throw conflict('Your sign-in details changed. Please try again.');
    }
    throw err;
  }
});

authRouter.post('/change-password', authenticate, authLimiter, async (req, res) => {
  const body = parse(changePasswordSchema, req.body);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
  if (!(await bcrypt.compare(body.currentPassword, user.passwordHash))) throw badRequest('Current password is incorrect');
  if (body.currentPassword === body.newPassword) throw badRequest('New password must be different');
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(body.newPassword, 12) } });
  await audit({ ...actorOf(req), action: 'user.password_changed', entityType: 'User', entityId: user.id });
  res.json({ ok: true });
});

authRouter.post('/verify-email/request', authenticate, authLimiter, async (req, res) => {
  const user = (await loadAuthUser(req.user!.id))!;
  if (user.emailVerified) return res.json({ alreadyVerified: true });
  res.json(await issueCode(user.id, user.email, 'ACCOUNT_EMAIL'));
});

authRouter.post('/verify-email/confirm', authenticate, authLimiter, async (req, res) => {
  const { code } = parse(z.object({ code: codeField }), req.body);
  await confirmCode(req.user!.id, req.user!.email, 'ACCOUNT_EMAIL', code);
  await prisma.user.update({ where: { id: req.user!.id }, data: { emailVerifiedAt: new Date() } });
  await audit({ ...actorOf(req), action: 'user.email_verified', entityType: 'User', entityId: req.user!.id });
  res.json({ user: await publicUser(req.user!.id) });
});
