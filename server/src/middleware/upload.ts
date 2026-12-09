import multer from 'multer';
import { config } from '../config';
import { AppError } from '../lib/errors';

const ACCEPTED = new Set(['image/jpeg', 'image/png', 'image/webp']);

/** In-memory upload (files go straight to MySQL BLOBs, never to disk). Magic bytes are re-checked later. */
const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadBytes, files: 2, fields: 20 },
  fileFilter: (_req, file, cb) => {
    if (!ACCEPTED.has(file.mimetype)) return cb(new AppError(400, 'Only JPEG, PNG or WebP images are accepted'));
    cb(null, true);
  },
});

export const licenseUpload = imageUpload.fields([
  { name: 'dlFront', maxCount: 1 },
  { name: 'dlBack', maxCount: 1 },
]);

export type LicenseFiles = { dlFront?: Express.Multer.File[]; dlBack?: Express.Multer.File[] } | undefined;
