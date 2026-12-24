import { v4 as uuidv4 } from 'uuid';

/** Generate a UUID v4 */
export function generateId(): string {
  return uuidv4();
}

/** Generate a sequential order number: ORD-1001, ORD-1002, ... */
export function generateOrderNumber(sequence: number): string {
  return `ORD-${1000 + sequence}`;
}

/** Generate avatar initials from a name */
export function avatarInitials(name: string): string {
  return name
    .split(' ')
    .map(part => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

/** Normalize email for comparison */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Normalize an Indian mobile number to E.164 (+91XXXXXXXXXX), the format Cognito also uses.
 * Accepts "98765 43210", "09876543210", "919876543210", "+91-98765-43210".
 * Returns the cleaned input unchanged when it cannot be interpreted; use isValidPhone() to validate.
 */
export function normalizePhone(phone: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `+91${digits.slice(1)}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  return phone.trim();
}

/** True for a valid E.164 Indian mobile number (starts with 6-9 after +91). */
export function isValidPhone(phone: string): boolean {
  return /^\+91[6-9]\d{9}$/.test(phone);
}

/** Mask a phone number for display/logging: +91******3210 */
export function maskPhone(phone: string): string {
  return phone.length > 6 ? `${phone.slice(0, 3)}${'*'.repeat(phone.length - 7)}${phone.slice(-4)}` : '****';
}

/** Generate a slug from a name */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

/** Parse JWT TTL string to seconds: "15m" -> 900, "7d" -> 604800 */
export function parseTtlToSeconds(ttl: string): number {
  const match = ttl.match(/^(\d+)(s|m|h|d)$/);
  if (!match) throw new Error(`Invalid TTL format: ${ttl}`);
  const value = parseInt(match[1], 10);
  const unit = match[2];
  switch (unit) {
    case 's': return value;
    case 'm': return value * 60;
    case 'h': return value * 3600;
    case 'd': return value * 86400;
    default: throw new Error(`Invalid TTL unit: ${unit}`);
  }
}

/** Pagination helper */
export function parsePagination(page?: string | number, limit?: string | number) {
  const p = Math.max(1, Number(page) || 1);
  const l = Math.min(100, Math.max(1, Number(limit) || 20));
  return { page: p, limit: l, skip: (p - 1) * l };
}

/** Build pagination meta for response */
export function paginationMeta(total: number, page: number, limit: number) {
  return {
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
    hasNext: page * limit < total,
    hasPrev: page > 1,
  };
}
