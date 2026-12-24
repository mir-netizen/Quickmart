export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'ACCOUNT_SUSPENDED'
  | 'PHONE_NOT_VERIFIED'
  | 'RESOURCE_NOT_FOUND'
  | 'RESOURCE_CONFLICT'
  | 'SHOP_NOT_APPROVED'
  | 'SHOP_CLOSED'
  | 'SHOP_SUSPENDED'
  | 'PRODUCT_UNAVAILABLE'
  | 'INSUFFICIENT_INVENTORY'
  | 'INVALID_ORDER_TRANSITION'
  | 'INVALID_PAYMENT_TRANSITION'
  | 'PAYMENT_VERIFICATION_REQUIRED'
  | 'CART_SHOP_MISMATCH'
  | 'CART_EMPTY'
  | 'IDEMPOTENCY_CONFLICT'
  | 'RATE_LIMITED'
  | 'INTERNAL_SERVER_ERROR';

const HTTP_STATUS_MAP: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  ACCOUNT_SUSPENDED: 403,
  PHONE_NOT_VERIFIED: 403,
  RESOURCE_NOT_FOUND: 404,
  RESOURCE_CONFLICT: 409,
  SHOP_NOT_APPROVED: 403,
  SHOP_CLOSED: 422,
  SHOP_SUSPENDED: 403,
  PRODUCT_UNAVAILABLE: 422,
  INSUFFICIENT_INVENTORY: 409,
  INVALID_ORDER_TRANSITION: 422,
  INVALID_PAYMENT_TRANSITION: 422,
  PAYMENT_VERIFICATION_REQUIRED: 402,
  CART_SHOP_MISMATCH: 409,
  CART_EMPTY: 422,
  IDEMPOTENCY_CONFLICT: 409,
  RATE_LIMITED: 429,
  INTERNAL_SERVER_ERROR: 500,
};

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly statusCode: number;
  public readonly details?: Record<string, unknown>;
  public readonly isOperational: boolean;

  constructor(code: ErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.statusCode = HTTP_STATUS_MAP[code] || 500;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

// Convenience factory functions
export function validationError(message: string, details?: Record<string, unknown>) {
  return new AppError('VALIDATION_ERROR', message, details);
}
export function unauthenticated(message = 'Authentication required') {
  return new AppError('UNAUTHENTICATED', message);
}
export function forbidden(message = 'Insufficient permissions') {
  return new AppError('FORBIDDEN', message);
}
export function notFound(resource: string, id?: string) {
  return new AppError('RESOURCE_NOT_FOUND', id ? `${resource} '${id}' not found` : `${resource} not found`);
}
export function conflict(message: string, details?: Record<string, unknown>) {
  return new AppError('RESOURCE_CONFLICT', message, details);
}
export function shopNotApproved() {
  return new AppError('SHOP_NOT_APPROVED', 'Shop is not approved for operations');
}
export function shopClosed() {
  return new AppError('SHOP_CLOSED', 'Shop is currently closed');
}
export function shopSuspended() {
  return new AppError('SHOP_SUSPENDED', 'Shop is suspended');
}
export function productUnavailable(name?: string) {
  return new AppError('PRODUCT_UNAVAILABLE', name ? `Product '${name}' is unavailable` : 'Product is unavailable');
}
export function insufficientInventory(available: number, requested: number) {
  return new AppError('INSUFFICIENT_INVENTORY', 'Insufficient inventory', { available, requested });
}
export function invalidOrderTransition(from: string, to: string) {
  return new AppError('INVALID_ORDER_TRANSITION', `Cannot transition order from '${from}' to '${to}'`);
}
export function invalidPaymentTransition(from: string, to: string) {
  return new AppError('INVALID_PAYMENT_TRANSITION', `Cannot transition payment from '${from}' to '${to}'`);
}
export function cartShopMismatch(currentShop: string, newShop: string) {
  return new AppError('CART_SHOP_MISMATCH', 'Cart contains items from another shop', { currentShop, newShop });
}
export function cartEmpty() {
  return new AppError('CART_EMPTY', 'Cart is empty');
}
export function rateLimited() {
  return new AppError('RATE_LIMITED', 'Too many requests, please try again later');
}
export function internalError(message = 'An internal error occurred') {
  return new AppError('INTERNAL_SERVER_ERROR', message);
}
