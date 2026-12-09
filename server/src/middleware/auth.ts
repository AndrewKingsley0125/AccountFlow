import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config, customerPortalEnabled } from '../config';
import { prisma } from '../lib/prisma';
import { forbidden, unauthorized } from '../lib/errors';
import { STAFF_ROLES, type RoleName } from '../lib/domain';

interface TokenPayload {
  sub: string;
  typ: 'access';
}

export function signAccessToken(userId: number) {
  return jwt.sign({ typ: 'access' }, config.JWT_SECRET, {
    subject: String(userId),
    expiresIn: config.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export async function loadAuthUser(userId: number): Promise<Express.AuthUser | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { roles: { include: { role: true } } },
  });
  if (!user || !user.isActive) return null;
  const roles = user.roles.map((r) => r.role.name as RoleName);
  if (!roles.some((role) => STAFF_ROLES.includes(role) || (customerPortalEnabled && role === 'CUSTOMER'))) return null;
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    roles,
    emailVerified: !!user.emailVerifiedAt,
  };
}

/** Verifies the bearer token and re-loads the user so deactivation / role changes apply immediately. */
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) throw unauthorized();
  let payload: TokenPayload;
  try {
    payload = jwt.verify(header.slice(7), config.JWT_SECRET) as TokenPayload;
  } catch {
    throw unauthorized('Your session has expired. Please sign in again.');
  }
  if (payload.typ !== 'access') throw unauthorized();
  const user = await loadAuthUser(Number(payload.sub));
  if (!user) throw unauthorized('Account not found or disabled');
  req.user = user;
  next();
}

export const requireRole =
  (...roles: RoleName[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) throw unauthorized();
    if (!req.user.roles.some((r) => roles.includes(r))) throw forbidden();
    next();
  };

export const isAdmin = (req: Request) => !!req.user?.roles.includes('ADMIN');
export const isStaff = (req: Request) => !!req.user?.roles.some((r) => r === 'ADMIN' || r === 'CREATOR');
