import { env } from '../config/env.js';

/** Platform commission on a subtotal, in paise. 0 until PLATFORM_FEE_BPS is configured. */
export function computePlatformFeePaise(subtotalPaise: number): number {
  return Math.round((subtotalPaise * env.PLATFORM_FEE_BPS) / 10_000);
}

/** The commission as a fraction (0.1 = 10%), for display. */
export function platformFeeRate(): number {
  return env.PLATFORM_FEE_BPS / 10_000;
}

export function deliveryFeePaise(): number {
  return env.DELIVERY_FEE_PAISE;
}
