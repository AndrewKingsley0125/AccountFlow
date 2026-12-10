import path from 'node:path';
import fs from 'node:fs';
import { isIP } from 'node:net';
import express, { Router } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config, customerPortalEnabled } from './config';
import { authRouter } from './routes/auth.routes';
import { customerRouter } from './routes/customer.routes';
import { documentsRouter } from './routes/documents.routes';
import { adminDocumentsRouter, adminOrdersRouter } from './routes/admin/orders.routes';
import { managementRouter } from './routes/admin/management.routes';
import { reviewsRouter } from './routes/admin/reviews.routes';
import { authenticate, requireRole } from './middleware/auth';
import { errorHandler, notFoundHandler } from './middleware/error';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (process.env.RENDER === 'true') {
    // The public Render Free service receives requests through Cloudflare.
    // Give Express only the edge-verified address, regardless of proxy chain length.
    app.set('trust proxy', 1);
    app.use((req, _res, next) => {
      const clientIp = req.get('CF-Connecting-IP');
      if (clientIp && isIP(clientIp)) req.headers['x-forwarded-for'] = clientIp;
      else delete req.headers['x-forwarded-for'];
      next();
    });
  }
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: { 'img-src': ["'self'", 'data:', 'blob:'] },
      },
    }),
  );
  app.use(cors({ origin: config.clientOrigins }));
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, time: new Date().toISOString() });
  });

  app.use('/api/auth', authRouter);
  if (customerPortalEnabled) app.use('/api/customer', customerRouter);
  app.use('/api/documents', documentsRouter);

  const admin = Router();
  admin.use(authenticate, requireRole('ADMIN', 'CREATOR'));
  admin.use('/orders', adminOrdersRouter);
  admin.use('/documents', adminDocumentsRouter);
  admin.use('/reviews', reviewsRouter);
  admin.use('/', managementRouter);
  app.use('/api/admin', admin);

  app.use('/api', notFoundHandler);

  // In production, serve the built React app from the same origin.
  const clientDist = path.resolve(__dirname, '../../../client/dist');
  if (config.isProd && fs.existsSync(clientDist)) {
    app.use(express.static(clientDist, { index: false, maxAge: '1h' }));
    app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}
