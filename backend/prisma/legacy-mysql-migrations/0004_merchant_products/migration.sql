-- AlterTable
ALTER TABLE `products` ADD COLUMN `imageKey` VARCHAR(500) NULL,
    ADD COLUMN `shopId` VARCHAR(36) NULL;

-- CreateIndex
CREATE INDEX `products_shopId_idx` ON `products`(`shopId`);

-- AddForeignKey
ALTER TABLE `products` ADD CONSTRAINT `products_shopId_fkey` FOREIGN KEY (`shopId`) REFERENCES `shops`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

