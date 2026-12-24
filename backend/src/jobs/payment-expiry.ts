import { prisma } from '../config/database.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { orderService } from '../modules/orders/order.service.js';

/**
 * Cancel UPI orders whose customer never reported a payment within UPI_PAYMENT_WINDOW_MINUTES, so the reserved
 * stock goes back on sale. The window restarts when a shop rejects a reported payment (payment.updatedAt changes).
 * Each cancellation is a guarded compare-and-set, so running on several instances at once is safe.
 */
export async function expireUnpaidUpiOrders(): Promise<number> {
  const cutoff = new Date(Date.now() - env.UPI_PAYMENT_WINDOW_MINUTES * 60_000);
  const stale = await prisma.payment.findMany({
    where: { method: 'upi', status: 'PENDING', updatedAt: { lt: cutoff }, order: { status: { in: ['PLACED', 'ACCEPTED'] } } },
    select: { orderId: true },
    take: 100,
  });
  let expired = 0;
  for (const { orderId } of stale) {
    try {
      await orderService.expireUnpaidUpi(orderId);
      expired++;
    } catch {
      // Paid, cancelled or changed in the meantime: nothing to do.
    }
  }
  if (expired) logger.info({ expired }, 'expired unpaid UPI orders');
  return expired;
}

export function schedulePaymentExpiry(): NodeJS.Timeout {
  const timer = setInterval(() => {
    expireUnpaidUpiOrders().catch((err) => logger.warn({ err }, 'payment expiry failed'));
  }, 60_000);
  timer.unref();
  return timer;
}
