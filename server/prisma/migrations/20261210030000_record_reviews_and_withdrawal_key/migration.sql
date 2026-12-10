-- AlterTable
ALTER TABLE `transactions` ADD COLUMN `withdrawalKey` VARCHAR(32) NULL;

-- CreateTable
CREATE TABLE `record_reviews` (
    `userId` INTEGER NOT NULL,
    `kind` ENUM('ORDER', 'BANK_ACCOUNT', 'PAYMENT_SCHEDULE', 'PAYMENT') NOT NULL,
    `recordId` INTEGER NOT NULL,
    `reviewedVersion` DATETIME(3) NOT NULL,

    PRIMARY KEY (`userId`, `kind`, `recordId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `transactions_withdrawalKey_key` ON `transactions`(`withdrawalKey`);

-- AddForeignKey
ALTER TABLE `record_reviews` ADD CONSTRAINT `record_reviews_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
