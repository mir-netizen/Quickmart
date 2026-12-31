-- Phase 1: data integrity + transactional checkout support.
-- Requires MySQL >= 8.0.16 (CHECK constraints are enforced from that version).

-- ── Indexes ──────────────────────────────────────────────────────────────────
-- New composite first, so the orders.shopId foreign key always has a usable index.
CREATE INDEX `orders_shopId_status_createdAt_idx` ON `orders`(`shopId`, `status`, `createdAt`);
DROP INDEX `orders_shopId_status_idx` ON `orders`;

-- Indexes duplicating UNIQUE constraints (a UNIQUE already creates an index).
DROP INDEX `categories_slug_idx` ON `categories`;
DROP INDEX `products_slug_idx` ON `products`;
DROP INDEX `shops_slug_idx` ON `shops`;
DROP INDEX `users_email_idx` ON `users`;
DROP INDEX `users_phone_idx` ON `users`;
DROP INDEX `orders_orderNumber_idx` ON `orders`;

-- Idempotency keys are unique PER CUSTOMER (one customer's key can never collide with another's).
DROP INDEX `orders_idempotencyKey_key` ON `orders`;
CREATE UNIQUE INDEX `orders_customerId_idempotencyKey_key` ON `orders`(`customerId`, `idempotencyKey`);

-- One review per customer per order.
CREATE UNIQUE INDEX `reviews_customerId_orderId_key` ON `reviews`(`customerId`, `orderId`);

-- ── Columns / tables ─────────────────────────────────────────────────────────
ALTER TABLE `coupons` ADD COLUMN `usageLimit` INTEGER NULL,
    ADD COLUMN `usedCount` INTEGER NOT NULL DEFAULT 0;

-- ShopListing.lowStockThreshold is the single source of truth.
ALTER TABLE `inventory` DROP COLUMN `lowStockThreshold`;

ALTER TABLE `orders` ADD COLUMN `couponCode` VARCHAR(50) NULL;

-- Replaced by orders(customerId, idempotencyKey).
DROP TABLE `idempotency_keys`;

CREATE TABLE `coupon_redemptions` (
    `id` VARCHAR(36) NOT NULL,
    `couponId` VARCHAR(36) NOT NULL,
    `userId` VARCHAR(36) NOT NULL,
    `orderId` VARCHAR(36) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `coupon_redemptions_orderId_key`(`orderId`),
    UNIQUE INDEX `coupon_redemptions_couponId_userId_key`(`couponId`, `userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `counters` (
    `name` VARCHAR(30) NOT NULL,
    `value` INTEGER NOT NULL,

    PRIMARY KEY (`name`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `coupon_redemptions` ADD CONSTRAINT `coupon_redemptions_couponId_fkey` FOREIGN KEY (`couponId`) REFERENCES `coupons`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `coupon_redemptions` ADD CONSTRAINT `coupon_redemptions_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `coupon_redemptions` ADD CONSTRAINT `coupon_redemptions_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `orders`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- Order numbers continue after the highest existing ORD-<n>.
INSERT INTO `counters` (`name`, `value`)
SELECT 'order', COALESCE(MAX(CAST(SUBSTRING(`orderNumber`, 5) AS UNSIGNED)), 1000)
FROM `orders` WHERE `orderNumber` REGEXP '^ORD-[0-9]+$';

-- ── CHECK constraints: the database itself refuses impossible states ─────────
-- Stock: the invariant that makes overselling impossible.
ALTER TABLE `inventory`
  ADD CONSTRAINT `chk_inventory_non_negative` CHECK (`physicalStock` >= 0 AND `reservedStock` >= 0),
  ADD CONSTRAINT `chk_inventory_reserved_le_physical` CHECK (`reservedStock` <= `physicalStock`);

ALTER TABLE `users` ADD CONSTRAINT `chk_users_status` CHECK (`status` IN ('active', 'suspended'));

ALTER TABLE `shops`
  ADD CONSTRAINT `chk_shops_approval` CHECK (`approvalStatus` IN ('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED')),
  ADD CONSTRAINT `chk_shops_operational` CHECK (`operationalStatus` IN ('OPEN', 'CLOSED', 'TEMPORARILY_UNAVAILABLE')),
  ADD CONSTRAINT `chk_shops_radius` CHECK (`deliveryRadiusKm` > 0),
  ADD CONSTRAINT `chk_shops_rating` CHECK (`rating` >= 0 AND `rating` <= 5 AND `reviewCount` >= 0);

ALTER TABLE `products` ADD CONSTRAINT `chk_products_mrp` CHECK (`mrpPaise` > 0);

ALTER TABLE `shop_listings`
  ADD CONSTRAINT `chk_listings_price` CHECK (`pricePaise` > 0),
  ADD CONSTRAINT `chk_listings_status` CHECK (`status` IN ('active', 'disabled', 'out_of_stock')),
  ADD CONSTRAINT `chk_listings_threshold` CHECK (`lowStockThreshold` >= 0);

ALTER TABLE `cart_items` ADD CONSTRAINT `chk_cart_items_quantity` CHECK (`quantity` > 0);

ALTER TABLE `orders`
  ADD CONSTRAINT `chk_orders_status` CHECK (`status` IN ('PLACED', 'ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED', 'REJECTED')),
  ADD CONSTRAINT `chk_orders_payment_status` CHECK (`paymentStatus` IN ('PENDING', 'PAYMENT_SUBMITTED', 'PAID', 'FAILED', 'CANCELLED', 'REFUNDED')),
  ADD CONSTRAINT `chk_orders_payment_method` CHECK (`paymentMethod` IN ('upi', 'card', 'cod')),
  ADD CONSTRAINT `chk_orders_money` CHECK (`subtotalPaise` >= 0 AND `discountPaise` >= 0 AND `deliveryFeePaise` >= 0 AND `platformFeePaise` >= 0 AND `taxPaise` >= 0 AND `totalPaise` >= 0),
  ADD CONSTRAINT `chk_orders_discount_le_subtotal` CHECK (`discountPaise` <= `subtotalPaise`),
  ADD CONSTRAINT `chk_orders_total` CHECK (`totalPaise` = `subtotalPaise` + `deliveryFeePaise` + `taxPaise` - `discountPaise`);

ALTER TABLE `order_items`
  ADD CONSTRAINT `chk_order_items_quantity` CHECK (`quantity` > 0),
  ADD CONSTRAINT `chk_order_items_money` CHECK (`unitPricePaise` >= 0 AND `mrpPaise` >= 0 AND `lineTotalPaise` >= 0);

ALTER TABLE `payments`
  ADD CONSTRAINT `chk_payments_amount` CHECK (`amountPaise` >= 0),
  ADD CONSTRAINT `chk_payments_status` CHECK (`status` IN ('PENDING', 'PAYMENT_SUBMITTED', 'PAID', 'FAILED', 'CANCELLED', 'REFUNDED'));

ALTER TABLE `refunds`
  ADD CONSTRAINT `chk_refunds_amount` CHECK (`amountPaise` > 0),
  ADD CONSTRAINT `chk_refunds_status` CHECK (`status` IN ('REQUESTED', 'APPROVED', 'REJECTED', 'PROCESSED'));

ALTER TABLE `reviews` ADD CONSTRAINT `chk_reviews_rating` CHECK (`rating` BETWEEN 1 AND 5);

ALTER TABLE `coupons`
  ADD CONSTRAINT `chk_coupons_amounts` CHECK (`amountPaise` > 0 AND `minSubtotalPaise` >= 0),
  ADD CONSTRAINT `chk_coupons_usage` CHECK (`usedCount` >= 0 AND (`usageLimit` IS NULL OR `usedCount` <= `usageLimit`));
