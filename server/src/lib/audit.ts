import type { Request } from 'express';
import type { Prisma } from '@prisma/client';
import { prisma, type Db } from './prisma';

export interface AuditInput {
  actorId?: number | null;
  ip?: string | null;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  metadata?: Prisma.InputJsonValue;
}

export async function audit(input: AuditInput, db: Db = prisma) {
  await db.auditLog.create({
    data: {
      actorId: input.actorId ?? null,
      ipAddress: input.ip ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId != null ? String(input.entityId) : null,
      metadata: input.metadata,
    },
  });
}

export const actorOf = (req: Request) => ({ actorId: req.user?.id ?? null, ip: req.ip ?? null });
