import type { Prisma } from '@prisma/client';

export async function deleteBankAccounts(tx: Prisma.TransactionClient, where: Prisma.BankAccountWhereInput) {
  const transactions = await tx.transaction.deleteMany({ where: { bankAccount: { is: where } } });
  // The database removes schedules and assignments and unlinks wallets.
  const accounts = await tx.bankAccount.deleteMany({ where });
  return { bankAccounts: accounts.count, transactionsDeleted: transactions.count };
}

export async function deleteWallets(tx: Prisma.TransactionClient, where: Prisma.WalletWhereInput) {
  const transactions = await tx.transaction.updateMany({ where: { wallet: { is: where } }, data: { walletId: null } });
  const wallets = await tx.wallet.deleteMany({ where });
  return { wallets: wallets.count, transactionsUnlinked: transactions.count };
}
