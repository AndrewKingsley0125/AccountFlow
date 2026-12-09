import jwt from 'jsonwebtoken';
import type { VerificationPurpose } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { badRequest, tooMany } from '../lib/errors';
import { generateCode, hashCode, safeEqualHex } from '../lib/crypto';
import { sendMail } from '../lib/mailer';
import { config } from '../config';

const CODE_TTL_MS = 10 * 60_000;
const RESEND_COOLDOWN_MS = 45_000;
const MAX_ATTEMPTS = 5;

/** Issue a 6-digit code to an email address. Returns the code only in EMAIL_DEV_MODE. */
export async function issueCode(userId: number, email: string, purpose: VerificationPurpose) {
  const recent = await prisma.emailVerification.findFirst({
    where: { userId, email, purpose, createdAt: { gt: new Date(Date.now() - RESEND_COOLDOWN_MS) } },
  });
  if (recent) throw tooMany('A code was just sent. Please wait a moment before requesting another.');

  const code = generateCode();
  await prisma.emailVerification.create({
    data: { userId, email, purpose, codeHash: hashCode(code), expiresAt: new Date(Date.now() + CODE_TTL_MS) },
  });

  const what = purpose === 'ACCOUNT_EMAIL' ? 'confirm your AccountFlow sign-in email' : 'confirm your bank registration email';
  await sendMail({
    to: email,
    subject: `Your AccountFlow verification code: ${code}`,
    text: `Use this code to ${what}:\n\n${code}\n\nThe code expires in 10 minutes. AccountFlow will never ask for your email password.`,
  });

  return { sent: true, expiresInSeconds: CODE_TTL_MS / 1000, devCode: config.emailDevMode ? code : undefined };
}

export async function confirmCode(userId: number, email: string, purpose: VerificationPurpose, code: string) {
  const record = await prisma.emailVerification.findFirst({
    where: { userId, email, purpose, consumedAt: null },
    orderBy: { createdAt: 'desc' },
  });
  if (!record || record.expiresAt < new Date()) throw badRequest('Code expired or not found. Request a new code.');
  if (record.attempts >= MAX_ATTEMPTS) throw tooMany('Too many incorrect attempts. Request a new code.');

  if (!safeEqualHex(hashCode(code), record.codeHash)) {
    await prisma.emailVerification.update({ where: { id: record.id }, data: { attempts: { increment: 1 } } });
    throw badRequest('Incorrect verification code');
  }
  await prisma.emailVerification.update({ where: { id: record.id }, data: { consumedAt: new Date() } });
}

interface BankEmailToken {
  typ: 'bank_email';
  email: string;
  uid: number;
}

/** Short-lived proof that the customer verified ownership of the bank registration email. */
export const signBankEmailToken = (userId: number, email: string) =>
  jwt.sign({ typ: 'bank_email', email, uid: userId } satisfies BankEmailToken, config.JWT_SECRET, { expiresIn: '2h' });

export function verifyBankEmailToken(token: string, userId: number, email: string) {
  try {
    const p = jwt.verify(token, config.JWT_SECRET) as BankEmailToken;
    if (p.typ !== 'bank_email' || p.uid !== userId || p.email !== email) throw new Error('mismatch');
  } catch {
    throw badRequest('Bank registration email is not verified (or verification expired). Please verify it again.');
  }
}
