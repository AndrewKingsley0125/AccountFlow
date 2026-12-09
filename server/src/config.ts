import 'dotenv/config';
import { z } from 'zod';

const blankToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const optional = <T extends z.ZodTypeAny>(schema: T) => z.preprocess(blankToUndefined, schema.optional());

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('8h'),
  ENCRYPTION_KEY: z.string().regex(/^[0-9a-fA-F]{64}$/, 'ENCRYPTION_KEY must be 64 hex characters (32 bytes)'),
  GEOAPIFY_API_KEY: optional(z.string()),
  MAX_UPLOAD_MB: z.coerce.number().positive().max(15).default(5),
  EMAIL_DEV_MODE: z.enum(['true', 'false']).default('true'),
  MAIL_FROM: z.string().default('AccountFlow <no-reply@accountflow.local>'),
  SMTP_HOST: optional(z.string()),
  SMTP_PORT: optional(z.coerce.number().int().positive()),
  SMTP_SECURE: optional(z.enum(['true', 'false'])),
  SMTP_USER: optional(z.string()),
  SMTP_PASS: optional(z.string()),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('❌ Invalid environment configuration:');
  for (const [key, errors] of Object.entries(parsed.error.flatten().fieldErrors)) {
    console.error(`   ${key}: ${(errors ?? []).join(', ')}`);
  }
  console.error('   Copy server/.env.example to server/.env and fill in the values.');
  process.exit(1);
}

const env = parsed.data;

export const customerPortalEnabled = false;

if (env.NODE_ENV === 'production' && env.EMAIL_DEV_MODE === 'true') {
  console.warn('⚠️  EMAIL_DEV_MODE is enabled in production – verification codes will be exposed. Disable it.');
}

export const config = {
  ...env,
  isProd: env.NODE_ENV === 'production',
  emailDevMode: env.EMAIL_DEV_MODE === 'true',
  maxUploadBytes: Math.round(env.MAX_UPLOAD_MB * 1024 * 1024),
  clientOrigins: env.CLIENT_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean),
};
