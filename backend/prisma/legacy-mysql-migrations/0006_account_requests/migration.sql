-- CreateTable
CREATE TABLE `account_requests` (
    `id` VARCHAR(36) NOT NULL,
    `userId` VARCHAR(36) NOT NULL,
    `type` VARCHAR(30) NOT NULL,
    `message` TEXT NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'OPEN',
    `resolutionNote` VARCHAR(500) NULL,
    `resolvedBy` VARCHAR(36) NULL,
    `resolvedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `account_requests_status_createdAt_idx`(`status`, `createdAt`),
    INDEX `account_requests_userId_idx`(`userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `account_requests` ADD CONSTRAINT `account_requests_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE `account_requests`
  ADD CONSTRAINT `chk_account_requests_type` CHECK (`type` IN ('CLOSE_ACCOUNT')),
  ADD CONSTRAINT `chk_account_requests_status` CHECK (`status` IN ('OPEN', 'COMPLETED', 'DECLINED', 'WITHDRAWN'));
