ALTER TABLE `orders` DROP FOREIGN KEY `orders_reviewerId_fkey`;

DROP INDEX `orders_reviewerId_idx` ON `orders`;

ALTER TABLE `orders` DROP COLUMN `reviewerId`;
