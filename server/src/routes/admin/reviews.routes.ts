import { Router } from 'express';
import { z } from 'zod';
import { parse, idParam } from '../../lib/errors';
import { isAdmin } from '../../middleware/auth';
import { reviewRecord, unreadCounts, viewPageRecords } from '../../services/record-reviews.service';

export const reviewsRouter = Router();

const reviewSchema = z.object({
  kind: z.enum(['ORDER', 'BANK_ACCOUNT', 'PAYMENT_SCHEDULE', 'PAYMENT']),
  version: z.string().datetime(),
});

reviewsRouter.get('/counts', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(await unreadCounts(req.user!.id, isAdmin(req)));
});

reviewsRouter.post('/viewed', async (req, res) => {
  const { kind, records } = parse(z.object({
    kind: z.enum(['BANK_ACCOUNT', 'PAYMENT_SCHEDULE', 'PAYMENT']),
    records: z.array(z.object({ id: z.number().int().positive(), version: z.string().datetime() })).min(1).max(100),
  }), req.body);
  await viewPageRecords(req.user!.id, isAdmin(req), kind, records.map(({ id, version }) => ({ id, version: new Date(version) })));
  res.sendStatus(204);
});

reviewsRouter.post('/:id', async (req, res) => {
  const id = idParam(req.params.id, 'Record');
  const { kind, version } = parse(reviewSchema, req.body);
  await reviewRecord(req.user!.id, isAdmin(req), kind, id, new Date(version));
  res.sendStatus(204);
});
