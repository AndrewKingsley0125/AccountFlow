import { z } from 'zod';
import { isValidRoutingNumber, normalizePhone } from './lib/domain';

const trimmed = (min: number, max: number, label: string) =>
  z
    .string({ required_error: `${label} is required` })
    .trim()
    .min(min, `${label} must be at least ${min} characters`)
    .max(max, `${label} must be at most ${max} characters`);

export const emailField = z
  .string({ required_error: 'Email is required' })
  .trim()
  .toLowerCase()
  .max(191)
  .email('Enter a valid email address');

export const passwordField = z
  .string({ required_error: 'Password is required' })
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters')
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/\d/, 'Password must contain a number');

export const phoneField = z
  .string({ required_error: 'Phone number is required' })
  .transform((v, ctx) => {
    const n = normalizePhone(v);
    if (!n) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Enter a valid phone number' });
      return z.NEVER;
    }
    return n;
  });

const personName = (label: string) => trimmed(2, 120, label).regex(/^[\p{L}\p{M}' .-]+$/u, 'Name contains invalid characters');
export const nameField = personName('Full name');
const beneficiaryNameField = personName('Beneficiary name');

export const codeField = z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code');

export const registerSchema = z.object({
  fullName: nameField,
  email: emailField,
  password: passwordField,
  phone: phoneField.optional(),
});

export const customerInfoSchema = z.object({
  fullName: nameField,
  email: emailField,
  phone: phoneField.nullable().optional(),
  telegramId: trimmed(1, 64, 'Telegram ID').regex(/^(?:-?\d+|@?[A-Za-z0-9_]+)$/, 'Enter a Telegram ID or username').nullable().optional(),
}).strict();

export const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1, 'Password is required').max(200),
});

export const updateMeSchema = z.object({
  fullName: nameField.optional(),
  phone: phoneField.nullable().optional(),
});

export const changeEmailSchema = z.object({
  newEmail: emailField,
  currentPassword: z.string().min(1, 'Current password is required').max(200),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: passwordField,
});

export const orderFieldsSchema = z.object({
  fullName: beneficiaryNameField,
  bankEmail: emailField,
  recoveryPhone: phoneField,
  additionalInfo: z.string().trim().max(2000, 'Additional information is too long (max 2000 characters)').optional(),
});

// Generic required order field (label "Password" in the UI). An opaque string – no complexity rules.
export const orderSecretField = z
  .string({ required_error: 'Password is required' })
  .trim()
  .min(1, 'Password is required')
  .max(200, 'Password is too long');

export const customerOrderSchema = orderFieldsSchema.extend({
  emailVerificationToken: z.string().min(1, 'Verify the bank registration email first'),
  password: orderSecretField,
});

export const adminCreateOrderSchema = z.object({
  fullName: beneficiaryNameField,
  customerId: z.coerce.number().int().positive('Select an owner'),
  address: trimmed(3, 255, 'Address'),
  bankEmail: emailField,
  recoveryPhone: phoneField,
  password: z.string({ required_error: 'Password is required' }).max(200)
    .refine((value) => value.trim().length > 0, 'Password is required'),
  twoFactor: z.string().trim().max(200).optional(),
  ssn: z.string().trim()
    .refine((value) => !value || /^(?:\d{9}|\d{3}-\d{2}-\d{4})$/.test(value), 'Enter a 9-digit SSN')
    .transform((value) => value ? value.replace(/-/g, '') : undefined)
    .optional(),
}).strict();

export const adminEditOrderSchema = adminCreateOrderSchema.pick({
  fullName: true,
  bankEmail: true,
  recoveryPhone: true,
  address: true,
}).partial();

export const orderStatusEnum = z.enum(['NEW', 'UNDER_REVIEW', 'IN_PROGRESS', 'COMPLETED', 'ON_HOLD', 'REJECTED']);

export const bankAccountSchema = z.object({
  bankName: trimmed(2, 120, 'Bank name'),
  accountHolderName: trimmed(2, 120, 'Bank beneficiary name'),
  accountType: z.enum(['CHECKING', 'SAVINGS']).default('CHECKING'),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, 'Currency must be a 3-letter ISO code (e.g. USD)')
    .default('USD'),
  bankAddress: trimmed(5, 255, 'Bank address'),
  accountNumber: z
    .string({ required_error: 'Account number is required' })
    .trim()
    .regex(/^\d{6,17}$/, 'Account number must be 6–17 digits'),
  routingNumber: z
    .string({ required_error: 'Routing number is required' })
    .trim()
    .regex(/^\d{9}$/, 'Routing number must be 9 digits')
    .refine(isValidRoutingNumber, 'Routing number checksum is invalid'),
  verificationReference: z.string().trim().max(120).optional(),
});

export const bankAccountUpdateSchema = bankAccountSchema.extend({
  accountNumber: bankAccountSchema.shape.accountNumber.optional().or(z.literal('')),
});

export const scheduleSchema = z.object({
  frequency: z.enum(['WEEKLY', 'BIWEEKLY', 'SEMI_MONTHLY', 'MONTHLY']),
  firstPaymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'First payment date is required'),
  amount: z.coerce.number().positive('Amount must be positive').max(1_000_000_000).optional().nullable(),
  currency: z.string().trim().toUpperCase().length(3).default('USD'),
  isActive: z.boolean().default(true),
});

export const statusChangeSchema = z.object({
  status: orderStatusEnum,
  reason: z.string().trim().max(255).optional(),
  completion: z
    .object({
      bankAccount: bankAccountSchema.optional(),
      schedule: scheduleSchema.optional(),
    })
    .optional(),
}).strict();

export const noteSchema = z.object({ body: z.string().trim().min(1, 'Note cannot be empty').max(4000) });

export const documentReviewSchema = z
  .object({ status: z.enum(['VERIFIED', 'REJECTED']), reason: z.string().trim().max(255).optional() })
  .refine((v) => v.status !== 'REJECTED' || (v.reason && v.reason.length > 2), {
    message: 'A reason is required when rejecting a document',
    path: ['reason'],
  });

export const walletSchema = z.object({
  ownerId: z.number().int().positive('Select a customer'),
  bankAccountId: z.number().int().positive().nullable().optional(),
  label: trimmed(1, 80, 'Label'),
  network: z.enum(['ETHEREUM', 'POLYGON', 'BASE', 'BITCOIN', 'SOLANA']),
  address: z.string().trim().min(10, 'Wallet address is required').max(120),
});

export const walletVerifySchema = z.object({
  isVerified: z.boolean(),
  verificationNote: z.string().trim().max(255).optional(),
});

export const transactionSchema = z.object({
  bankAccountId: z.number().int().positive('Select a bank account'),
  walletId: z.number().int().positive().nullable().optional(),
  type: z.enum(['PAYMENT', 'TRANSFER', 'ADJUSTMENT']),
  amount: z.coerce.number().positive('Amount must be positive').max(1_000_000_000),
  currency: z.string().trim().toUpperCase().length(3).default('USD'),
  description: z.string().trim().max(255).optional(),
  scheduledFor: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
});

export const staffSchema = z.object({
  fullName: nameField,
  email: emailField,
  password: passwordField,
  role: z.enum(['ADMIN', 'CREATOR']),
});

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(25),
});
