-- AlterTable
ALTER TABLE `bank_accounts` ADD COLUMN `bankAddress` VARCHAR(255) NULL,
    ADD COLUMN `currency` CHAR(3) NOT NULL DEFAULT 'USD';
