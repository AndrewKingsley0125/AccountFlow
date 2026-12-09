import type { Prisma } from '@prisma/client';
import { nextPaymentDate, summarizeDocuments } from '../lib/domain';

export const userPublicSelect = {
  id: true,
  email: true,
  fullName: true,
  phone: true,
  isActive: true,
  emailVerifiedAt: true,
  lastLoginAt: true,
  createdAt: true,
  roles: { select: { role: { select: { name: true } } } },
} satisfies Prisma.UserSelect;

type UserRow = Prisma.UserGetPayload<{ select: typeof userPublicSelect }>;
export const toPublicUser = ({ roles, ...u }: UserRow) => ({ ...u, roles: roles.map((r) => r.role.name) });

export const documentMetaSelect = {
  id: true,
  type: true,
  fileName: true,
  mimeType: true,
  sizeBytes: true,
  status: true,
  rejectionReason: true,
  reviewedAt: true,
  createdAt: true,
  updatedAt: true,
  reviewedBy: { select: { id: true, fullName: true } },
} satisfies Prisma.DocumentSelect;

export const orderCardSelect = {
  id: true,
  orderNumber: true,
  customerId: true,
  fullName: true,
  bankEmail: true,
  bankEmailVerifiedAt: true,
  recoveryPhone: true,
  status: true,
  holdReason: true,
  statusChangedAt: true,
  createdAt: true,
  updatedAt: true,
  customer: { select: { fullName: true, email: true } },
  reviewer: { select: { id: true, fullName: true } },
  documents: { select: { id: true, type: true, status: true } },
  bankAccount: { select: { id: true, bankName: true, accountLast4: true } },
  _count: { select: { notes: true } },
} satisfies Prisma.OrderSelect;

type OrderCardRow = Prisma.OrderGetPayload<{ select: typeof orderCardSelect }>;
export const toOrderCard = ({ _count, customer, ...o }: OrderCardRow) => ({
  ...o,
  // `fullName` is the name THIS bank account is opened under; the owner is the registered customer.
  ownerName: customer?.fullName ?? null,
  ownerEmail: customer?.email ?? null,
  documentStatus: summarizeDocuments(o.documents, o.customerId === null),
  noteCount: _count.notes,
});

/** Bank account fields safe to return – never includes the encrypted account number. */
export const bankAccountSafeSelect = {
  id: true,
  orderId: true,
  ownerId: true,
  bankName: true,
  accountHolderName: true,
  accountType: true,
  currency: true,
  bankAddress: true,
  accountLast4: true,
  routingNumber: true,
  verificationReference: true,
  verifiedAt: true,
  createdAt: true,
  verifiedBy: { select: { id: true, fullName: true } },
  schedule: true,
} satisfies Prisma.BankAccountSelect;

type BankAccountRow = Prisma.BankAccountGetPayload<{ select: typeof bankAccountSafeSelect }>;
export const withNextPayment = <T extends Pick<BankAccountRow, 'schedule'>>(a: T) => ({
  ...a,
  nextPaymentDate:
    a.schedule && a.schedule.isActive ? nextPaymentDate(a.schedule.firstPaymentDate, a.schedule.frequency) : null,
});

export const walletSelect = {
  id: true,
  ownerId: true,
  bankAccountId: true,
  label: true,
  network: true,
  address: true,
  isVerified: true,
  verificationNote: true,
  verifiedAt: true,
  createdAt: true,
  verifiedBy: { select: { id: true, fullName: true } },
} satisfies Prisma.WalletSelect;

export const transactionSelect = {
  id: true,
  reference: true,
  type: true,
  status: true,
  amount: true,
  currency: true,
  description: true,
  scheduledFor: true,
  processedAt: true,
  authorizedAt: true,
  createdAt: true,
  bankAccount: {
    select: { id: true, bankName: true, accountHolderName: true, accountLast4: true, owner: { select: { id: true, fullName: true, email: true } } },
  },
  wallet: { select: { id: true, label: true, network: true, address: true } },
  createdBy: { select: { id: true, fullName: true } },
  authorizedBy: { select: { id: true, fullName: true } },
} satisfies Prisma.TransactionSelect;
