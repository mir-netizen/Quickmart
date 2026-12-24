// Business constants matching the frontend
// Platform fee and delivery fee are configuration (PLATFORM_FEE_BPS / DELIVERY_FEE_PAISE), see src/shared/pricing.ts
export const LOW_STOCK_THRESHOLD = 5;

// Rupee <-> Paise conversion
export const PAISE_PER_RUPEE = 100;
export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * PAISE_PER_RUPEE);
}
export function paiseToRupees(paise: number): number {
  return paise / PAISE_PER_RUPEE;
}

// Order status flow
export const ORDER_STATUSES = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'READY_FOR_PICKUP',
  'PICKED_UP',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
  'REJECTED',
] as const;

export type OrderStatusType = (typeof ORDER_STATUSES)[number];

// Valid order transitions: map from current status to allowed next statuses
export const ORDER_TRANSITIONS: Record<string, string[]> = {
  PLACED: ['ACCEPTED', 'REJECTED', 'CANCELLED'],
  ACCEPTED: ['PREPARING', 'CANCELLED'],
  PREPARING: ['READY_FOR_PICKUP'],
  READY_FOR_PICKUP: ['PICKED_UP', 'OUT_FOR_DELIVERY'], // can skip pickup for self-delivery
  PICKED_UP: ['DELIVERED'], // customer collected it at the shop: the order is complete
  OUT_FOR_DELIVERY: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
  REJECTED: [],
};

// Payment statuses
export const PAYMENT_STATUSES = [
  'PENDING',
  'PAYMENT_SUBMITTED',
  'PAID',
  'FAILED',
  'CANCELLED',
  'REFUNDED',
] as const;

export type PaymentStatusType = (typeof PAYMENT_STATUSES)[number];

// Shop approval statuses
export const SHOP_APPROVAL_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'] as const;
export type ShopApprovalStatusType = (typeof SHOP_APPROVAL_STATUSES)[number];

// Shop operational statuses
export const SHOP_OPERATIONAL_STATUSES = ['OPEN', 'CLOSED', 'TEMPORARILY_UNAVAILABLE'] as const;
export type ShopOperationalStatusType = (typeof SHOP_OPERATIONAL_STATUSES)[number];

// User roles
export const USER_ROLES = ['CUSTOMER', 'MERCHANT', 'ADMIN'] as const;
export type UserRoleType = (typeof USER_ROLES)[number];

// Account statuses
export const ACCOUNT_STATUSES = ['active', 'suspended'] as const;

// Listing statuses
export const LISTING_STATUSES = ['active', 'disabled', 'out_of_stock'] as const;

// Inventory adjustment types
export const INVENTORY_ADJUSTMENT_TYPES = [
  'STOCK_RECEIVED',
  'MANUAL_CORRECTION',
  'DAMAGE',
  'EXPIRED',
  'RETURN',
  'ORDER_RESERVATION',
  'ORDER_RELEASE',
  'ORDER_FULFILLMENT',
] as const;

// Subscription statuses
export const SUBSCRIPTION_STATUSES = ['ACTIVE', 'PAYMENT_DUE', 'OVERDUE', 'SUSPENDED', 'CANCELLED'] as const;

// Pagination defaults
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

// Frontend-compatible status mappings (frontend uses lowercase)
export function toFrontendOrderStatus(status: string): string {
  const map: Record<string, string> = {
    PLACED: 'placed',
    ACCEPTED: 'accepted',
    PREPARING: 'preparing',
    READY_FOR_PICKUP: 'ready',
    PICKED_UP: 'picked_up',
    OUT_FOR_DELIVERY: 'out_for_delivery',
    DELIVERED: 'delivered',
    CANCELLED: 'cancelled',
    REJECTED: 'rejected',
  };
  return map[status] || status.toLowerCase();
}

export function toFrontendPaymentStatus(status: string): string {
  const map: Record<string, string> = {
    PENDING: 'pending',
    PAYMENT_SUBMITTED: 'submitted', // customer reported paying; the shop hasn't confirmed yet
    PAID: 'paid',
    FAILED: 'failed',
    CANCELLED: 'cancelled',
    REFUNDED: 'refunded',
  };
  return map[status] || status.toLowerCase();
}

export function toFrontendShopStatus(approvalStatus: string, operationalStatus: string): string {
  const map: Record<string, string> = {
    DRAFT: 'draft',
    PENDING: 'pending',
    REJECTED: 'rejected',
    SUSPENDED: 'suspended',
  };
  if (map[approvalStatus]) return map[approvalStatus];
  // For APPROVED shops, check operational status
  // Approved shops are 'active' whether currently open or closed; openness is conveyed separately via `isOpen`.
  void operationalStatus;
  return 'active';
}
