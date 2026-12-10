import { Router } from 'express';
import { prisma } from '../lib/prisma';
import { idParam, notFound } from '../lib/errors';
import { authenticate, isAdmin, isStaff } from '../middleware/auth';
import { creatorOrderVisibility } from '../services/orders.service';

export const documentsRouter = Router();

/** Stream a document BLOB to its owner or to staff. Never cached, never sniffed. */
documentsRouter.get('/:id', authenticate, async (req, res) => {
  const doc = await prisma.document.findUnique({
    where: {
      id: idParam(req.params.id, 'Document'),
      ...(!isAdmin(req) && { order: isStaff(req) ? creatorOrderVisibility(req.user!.id) : { customerId: req.user!.id } }),
    },
    select: { data: true, mimeType: true, fileName: true, sizeBytes: true },
  });
  // Respond 404 (not 403) for other users' documents so IDs cannot be probed.
  if (!doc) throw notFound('Document');

  const data = Buffer.from(doc.data);
  res.setHeader('Content-Type', doc.mimeType);
  res.setHeader('Content-Length', String(data.length));
  res.setHeader('Content-Disposition', `inline; filename="${doc.fileName.replace(/"/g, '')}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'");
  res.end(data);
});
