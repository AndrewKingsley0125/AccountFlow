export type Role = 'ADMIN' | 'CREATOR' | 'CUSTOMER';
export type OrderStatus = 'NEW' | 'UNDER_REVIEW' | 'IN_PROGRESS' | 'COMPLETED' | 'ON_HOLD' | 'REJECTED';
export type DocumentType = 'DL_FRONT' | 'DL_BACK' | 'SSN_COPY';
export type DocumentStatus = 'UPLOADED' | 'VERIFIED' | 'REJECTED';
export type DocumentSummary = 'MISSING' | 'PARTIAL' | 'UPLOADED' | 'VERIFIED' | 'REJECTED';
export type PaymentFrequency = 'WEEKLY' | 'BIWEEKLY' | 'SEMI_MONTHLY' | 'MONTHLY';
export type WalletNetwork = 'ETHEREUM' | 'POLYGON' | 'BASE' | 'BITCOIN' | 'SOLANA';
export type TransactionType = 'PAYMENT' | 'TRANSFER' | 'ADJUSTMENT';
export type TransactionStatus = 'PENDING' | 'COMPLETED' | 'FAILED';

export interface UserRef {
  id: number;
  fullName: string;
}

export interface User {
  id: number;
  email: string;
  fullName: string;
  phone: string | null;
  isActive: boolean;
  emailVerifiedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  roles: Role[];
}

export interface OrderCard {
  id: number;
  orderNumber: string;
  customerId: number | null;
  /** The name THIS bank account is opened under (may differ per order). */
  fullName: string;
  /** The registered customer who owns the order. */
  ownerName: string | null;
  ownerEmail: string | null;
  bankEmail: string | null;
  bankEmailVerifiedAt: string | null;
  recoveryPhone: string | null;
  status: OrderStatus;
  holdReason: string | null;
  statusChangedAt: string;
  unread?: boolean;
  createdAt: string;
  updatedAt: string;
  documents: { id: number; type: DocumentType; status: DocumentStatus }[];
  bankAccount: { id: number; bankName: string; accountLast4: string } | null;
  documentStatus: DocumentSummary;
  noteCount: number;
  history?: { toStatus: OrderStatus; reason: string | null; createdAt: string }[];
}

export interface DocumentMeta {
  id: number;
  type: DocumentType;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  status: DocumentStatus;
  rejectionReason: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
  reviewedBy: UserRef | null;
}

export interface Schedule {
  id: number;
  bankAccountId: number;
  frequency: PaymentFrequency;
  firstPaymentDate: string;
  amount: string | null;
  currency: string;
  isActive: boolean;
}

export interface BankAccount {
  id: number;
  orderId: number;
  ownerId: number | null;
  bankName: string;
  accountHolderName: string;
  accountType: 'CHECKING' | 'SAVINGS';
  currency: string;
  bankAddress: string | null;
  accountLast4: string;
  routingNumber: string;
  verificationReference: string | null;
  verifiedAt: string;
  createdAt: string;
  verifiedBy: UserRef | null;
  schedule: Schedule | null;
  nextPaymentDate: string | null;
}

export interface BankAccountRow extends BankAccount {
  unread: boolean;
  reviewVersion: string;
  owner: { id: number; fullName: string; email: string } | null;
  order: { id: number; orderNumber: string; fullName: string };
  _count: { wallets: number; transactions: number };
}

export interface BankAccountNumbers {
  routingNumber: string;
  accountNumber: string | null;
}

export interface Wallet {
  id: number;
  ownerId: number;
  bankAccountId: number | null;
  label: string;
  network: WalletNetwork;
  address: string;
  isVerified: boolean;
  verificationNote: string | null;
  verifiedAt: string | null;
  createdAt: string;
  verifiedBy: UserRef | null;
}

export interface Transaction {
  id: number;
  reference: string;
  type: TransactionType;
  status: TransactionStatus;
  amount: string;
  currency: string;
  description: string | null;
  scheduledFor: string | null;
  processedAt: string | null;
  authorizedAt: string | null;
  createdAt: string;
  bankAccount: { id: number; bankName: string; accountLast4: string; owner: { id: number; fullName: string; email: string } | null; accountHolderName: string };
  wallet: { id: number; label: string; network: WalletNetwork; address: string } | null;
  createdBy: UserRef | null;
  authorizedBy: UserRef | null;
}

export interface ActivityEntry {
  id: number;
  action: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
  actor: UserRef | null;
}

export interface OrderNote {
  id: number;
  body: string;
  createdAt: string;
  author: UserRef;
}

export interface OrderDetail extends Omit<OrderCard, 'documents' | 'bankAccount' | 'history'> {
  customer: { id: number; fullName: string; email: string; phone: string | null; createdAt: string; emailVerifiedAt: string | null } | null;
  documents: DocumentMeta[];
  notes: OrderNote[];
  history: { id: number; fromStatus: OrderStatus | null; toStatus: OrderStatus; reason: string | null; createdAt: string; changedBy: UserRef | null }[];
  bankAccount: BankAccount | null;
  wallets: Wallet[];
  transactions: Transaction[];
  activity: ActivityEntry[];
  hasPassword: boolean;
  hasTwoFactor: boolean;
  hasSsn: boolean;
  address: string | null;
  additionalInfo: string | null;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface VerificationIssued {
  sent: boolean;
  expiresInSeconds: number;
  devCode?: string;
}

/** Minimal order shape needed to move an order between statuses. */
export type OrderRef = Pick<OrderCard, 'id' | 'orderNumber' | 'fullName' | 'status'>;
