-- AlterTable
ALTER TABLE `payments` ADD COLUMN `submittedAt` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `refunds` ADD COLUMN `decidedAt` DATETIME(3) NULL,
    ADD COLUMN `decisionNote` VARCHAR(500) NULL,
    ADD COLUMN `processedBy` VARCHAR(36) NULL,
    ADD COLUMN `refundRef` VARCHAR(100) NULL;

-- AlterTable
ALTER TABLE `shop_documents` ADD COLUMN `contentType` VARCHAR(100) NULL,
    ADD COLUMN `originalName` VARCHAR(255) NULL,
    ADD COLUMN `reviewedBy` VARCHAR(36) NULL,
    ADD COLUMN `sizeBytes` INTEGER NULL,
    ADD COLUMN `uploadedBy` VARCHAR(36) NULL;

-- AlterTable
ALTER TABLE `shop_payment_settings` ADD COLUMN `qrContentType` VARCHAR(100) NULL;

-- AlterTable
ALTER TABLE `shops` MODIFY `approvalStatus` VARCHAR(20) NOT NULL DEFAULT 'DRAFT';

-- CreateTable
CREATE TABLE `payment_events` (
    `id` VARCHAR(36) NOT NULL,
    `paymentId` VARCHAR(36) NOT NULL,
    `orderId` VARCHAR(36) NOT NULL,
    `type` VARCHAR(40) NOT NULL,
    `actorId` VARCHAR(36) NULL,
    `actorRole` VARCHAR(20) NOT NULL,
    `reference` VARCHAR(200) NULL,
    `amountPaise` INTEGER NULL,
    `note` VARCHAR(500) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `payment_events_paymentId_createdAt_idx`(`paymentId`, `createdAt`),
    INDEX `payment_events_orderId_idx`(`orderId`),
    INDEX `payment_events_reference_idx`(`reference`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `payments_payerRef_key` ON `payments`(`payerRef`);

-- CreateIndex
CREATE UNIQUE INDEX `shop_documents_shopId_documentType_key` ON `shop_documents`(`shopId`, `documentType`);

-- AddForeignKey
ALTER TABLE `payment_events` ADD CONSTRAINT `payment_events_paymentId_fkey` FOREIGN KEY (`paymentId`) REFERENCES `payments`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;


-- ── Phase 3 rules ────────────────────────────────────────────────────────────
-- Shops start as DRAFT while the merchant sets them up, then PENDING once submitted for review.
ALTER TABLE `shops` DROP CHECK `chk_shops_approval`;
ALTER TABLE `shops` ADD CONSTRAINT `chk_shops_approval` CHECK (`approvalStatus` IN ('DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'));

ALTER TABLE `shop_documents`
  ADD CONSTRAINT `chk_shop_documents_type` CHECK (`documentType` IN ('GST', 'FSSAI', 'PAN', 'OTHER')),
  ADD CONSTRAINT `chk_shop_documents_status` CHECK (`reviewStatus` IN ('submitted', 'verified', 'rejected'));

ALTER TABLE `payment_events`
  ADD CONSTRAINT `chk_payment_events_role` CHECK (`actorRole` IN ('CUSTOMER', 'MERCHANT', 'ADMIN', 'SYSTEM'));

-- Shops that were already approved before document verification existed keep selling:
-- their existing documents are treated as verified.
UPDATE `shop_documents` d JOIN `shops` s ON s.`id` = d.`shopId`
   SET d.`reviewStatus` = 'verified', d.`reviewedAt` = CURRENT_TIMESTAMP(3)
 WHERE s.`approvalStatus` = 'APPROVED' AND d.`reviewStatus` <> 'verified';
