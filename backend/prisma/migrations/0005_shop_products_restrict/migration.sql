-- DropForeignKey
ALTER TABLE `products` DROP FOREIGN KEY `products_shopId_fkey`;

-- AddForeignKey
ALTER TABLE `products` ADD CONSTRAINT `products_shopId_fkey` FOREIGN KEY (`shopId`) REFERENCES `shops`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

