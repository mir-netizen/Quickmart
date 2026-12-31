export type UserRole = "customer" | "merchant" | "admin";
export type AccountStatus = "active" | "suspended";
export type ShopStatus = "draft" | "pending" | "active" | "rejected" | "suspended";
export type ListingStatus = "active" | "disabled" | "out_of_stock";
/** "card" only appears on legacy orders; new orders are UPI or cash. */
export type PaymentMethod = "upi" | "card" | "cod";
/** submitted = the customer reported paying; the shop has not confirmed yet. */
export type PaymentStatus = "pending" | "submitted" | "paid" | "failed" | "cancelled" | "refunded";
export type OrderStatus =
  | "placed"
  | "accepted"
  | "preparing"
  | "ready"
  | "picked_up"
  | "out_for_delivery"
  | "delivered"
  | "cancelled"
  | "rejected";
export type RefundStatus = "requested" | "approved" | "rejected" | "processed";
export type AddressLabel = "Home" | "Office" | "Other";
export type InventoryReason =
  | "physical_stock_update"
  | "damage"
  | "expiry"
  | "correction"
  | "received_supply";

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  status: AccountStatus;
  createdAt: string;
  shopId?: string;
  avatarInitials: string;
}

export interface Address {
  id: string;
  userId: string;
  label: AddressLabel;
  line1: string;
  line2?: string;
  city: string;
  pincode: string;
  isDefault: boolean;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  icon: string;
  image: string;
  /** Visible products in this category (all shops). */
  productCount?: number;
}

export interface ShopHours {
  open: string;
  close: string;
}

export interface ShopDocument {
  id: string;
  name: string;
  type: string;
  status: "submitted" | "verified" | "rejected";
  /** Admin's reason when rejected. */
  notes?: string;
  hasFile?: boolean;
  uploadedAt?: string;
}

export interface Shop {
  id: string;
  name: string;
  slug: string;
  ownerId: string;
  description: string;
  phone: string;
  address: string;
  city: string;
  pincode: string;
  distanceKm: number;
  etaMin: number;
  etaMax: number;
  rating: number;
  reviewCount: number;
  image: string;
  banner: string;
  status: ShopStatus;
  hours: ShopHours;
  deliveryRadiusKm: number;
  submittedAt: string;
  documents: ShopDocument[];
  isOpen: boolean;
  /** Why the shop was rejected or suspended. */
  rejectionReason?: string;
  /** The shop has published a UPI ID or QR, so customers can pay by UPI. */
  acceptsUpi?: boolean;
  /** Whether verified documents are needed before approval (always true in production). */
  documentsRequired?: boolean;
}

export interface CatalogProduct {
  id: string;
  name: string;
  brand: string;
  categoryId: string;
  description: string;
  unit: string;
  mrp: number;
  image: string;
  active: boolean;
  /** Set when a shop created this product for itself (not part of the platform catalogue). */
  ownerShopId?: string | null;
}

export interface ShopListing {
  id: string;
  shopId: string;
  productId: string;
  price: number;
  stock: number;
  reserved: number;
  status: ListingStatus;
  lowStockThreshold: number;
}

export interface CartItem {
  listingId: string;
  productId: string;
  shopId: string;
  quantity: number;
  /** Details sent by the server so the cart never needs the whole catalogue. */
  name?: string;
  brand?: string;
  unit?: string;
  image?: string;
  price?: number;
  lineTotal?: number;
  available?: number;
  onSale?: boolean;
}

/** Amounts computed by the server; the checkout charges exactly these. */
export interface CartPricing {
  subtotal: number;
  discount: number;
  deliveryFee: number;
  total: number;
}

export interface Cart {
  shopId: string | null;
  shopName?: string | null;
  items: CartItem[];
  couponCode: string | null;
  coupon?: Coupon | null;
  /** Why the stored coupon currently doesn't apply (e.g. subtotal too low). */
  couponError?: string | null;
  pricing?: CartPricing;
}

export interface Coupon {
  code: string;
  label: string;
  amount: number;
  minSubtotal: number;
}

export interface OrderItem {
  listingId: string;
  productId: string;
  name: string;
  unit: string;
  quantity: number;
  price: number;
  mrp: number;
}

export interface OrderEvent {
  status: OrderStatus | "payment_confirmed";
  at: string;
  note: string;
}

export interface Order {
  id: string;
  /** Human-facing reference (ORD-1234). Show this, never the internal id. */
  orderNumber: string;
  couponCode?: string | null;
  /** The shop's name and picture, sent with the order. */
  shop?: { id: string; name: string; image: string };
  customerId: string;
  shopId: string;
  items: OrderItem[];
  addressId: string;
  subtotal: number;
  deliveryFee: number;
  discount: number;
  platformFee: number;
  total: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  status: OrderStatus;
  createdAt: string;
  etaMinutes: number;
  events: OrderEvent[];
}

export interface PaymentRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  orderStatus: OrderStatus;
  shopId: string;
  customerId: string;
  amount: number;
  method: PaymentMethod;
  status: PaymentStatus;
  /** Customer-reported UPI reference (UTR). */
  payerRef: string;
  submittedAt: string | null;
  verifiedAt: string | null;
  createdAt: string;
}

export interface Refund {
  id: string;
  orderId: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  shopId: string;
  shopName: string;
  amount: number;
  reason: string;
  status: RefundStatus;
  method: PaymentMethod;
  paymentReference: string;
  /** Reference of the money sent back to the customer. */
  refundRef: string;
  decisionNote: string;
  createdAt: string;
  decidedAt: string | null;
  processedAt: string | null;
}

export type PaymentEventType =
  | "SUBMITTED" | "CONFIRMED" | "REJECTED" | "EXPIRED" | "COD_COLLECTED"
  | "REFUND_REQUESTED" | "REFUND_APPROVED" | "REFUND_REJECTED" | "REFUND_PROCESSED";

/** Everything about one order's payment, as seen by a party to the order. */
export interface OrderPayment {
  orderId: string;
  orderNumber: string;
  orderStatus: OrderStatus;
  method: PaymentMethod;
  status: PaymentStatus;
  amount: number;
  reference: string;
  submittedAt: string | null;
  verifiedAt: string | null;
  rejectionReason: string;
  canSubmit: boolean;
  payBy: string | null;
  instructions: { payeeName: string; upiId: string; hasQr: boolean; qrPath: string | null; upiLink: string | null } | null;
  events: { type: PaymentEventType; actorRole: "CUSTOMER" | "MERCHANT" | "ADMIN" | "SYSTEM"; reference: string; note: string; amount: number | null; at: string }[];
  refunds: { id: string; amount: number; reason: string; status: RefundStatus; refundRef: string; decisionNote: string; createdAt: string }[];
}

export interface Receipt {
  receiptNumber: string;
  issuedAt: string;
  orderNumber: string;
  orderedAt: string;
  shop: { name: string; legalName: string; address: string; phone: string; gstNumber: string | null };
  customer: { name: string; phone: string };
  items: { name: string; unit: string; quantity: number; unitPrice: number; lineTotal: number }[];
  subtotal: number;
  discount: number;
  couponCode: string | null;
  deliveryFee: number;
  total: number;
  payment: { method: PaymentMethod; reference: string; status: PaymentStatus; confirmedAt: string | null };
  refunds: { amount: number; reference: string; processedAt: string | null }[];
}

export type DocumentType = "FSSAI" | "PAN" | "GST" | "OTHER";

/** Real dashboard figures for a merchant's shop (today = Indian calendar day). */
export type DayPoint = { date: string; day: string; orders: number; revenue: number; fees: number; net: number };
export interface MerchantDashboard {
  todayOrders: number; todayRevenue: number; pendingOrders: number; activeOrders: number;
  totalOrders: number; deliveredOrders: number; totalRevenue: number; merchantEarnings: number;
  totalProducts: number; lowStockItems: number; last7Days: DayPoint[];
}
export interface MerchantEarnings {
  totalRevenue: number; platformFees: number; refunds: number; netEarnings: number; feeRate: number;
  last7Days: DayPoint[];
  settlements: { orderId: string; orderNumber: string; createdAt: string; gross: number; fee: number; refund: number; net: number }[];
}
export interface PlatformAnalytics {
  customers: number; merchants: number; activeShops: number; pendingShops: number;
  totalOrders: number; gmv: number; averageOrderValue: number; deliveredOrders: number; deliveredRevenue: number;
  platformFees: number; feeRate: number; todayOrders: number; todayGmv: number; last7Days: DayPoint[];
  topShops: { id: string; name: string; rating: number; orders: number; revenue: number }[];
  topProducts: { productId: string; name: string; brand: string; units: number; revenue: number }[];
  lowStock: { listingId: string; productName: string; shopName: string; available: number }[];
}

/** Merchant onboarding state. */
export interface ShopSetup {
  shop: { id: string; name: string; status: ShopStatus; rejectionReason: string; submittedAt: string | null } | null;
  documents: (ShopDocument & { type: DocumentType })[];
  paymentSettings: { upiId: string; displayName: string; hasQr: boolean; active: boolean } | null;
  requiredDocuments: DocumentType[];
  optionalDocuments: DocumentType[];
  canCreateShop: boolean;
  canSubmit: boolean;
  missing: string[];
  /** False in demos: shops can be submitted/approved without verified documents. Always true in production. */
  documentsRequired: boolean;
}

export interface Review {
  id: string;
  shopId: string;
  productId?: string;
  customerId: string;
  rating: number;
  comment: string;
  createdAt: string;
}

export interface AuthSession {
  userId: string;
  role: UserRole;
}

export interface AppStore {
  users: User[];
  addresses: Address[];
  categories: Category[];
  shops: Shop[];
  catalog: CatalogProduct[];
  listings: ShopListing[];
  cart: Cart;
  selectedAddressId: string | null;
  coupons: Coupon[];
  orders: Order[];
  payments: PaymentRecord[];
  refunds: Refund[];
  reviews: Review[];
}

/** A page of results from a paged endpoint. */
export interface Page<T> { items: T[]; total: number; page: number; limit: number; hasMore: boolean }

/** A product on sale in a shop, as returned by /listings/browse. */
export interface BrowseItem { listing: ShopListing; product: CatalogProduct; shop: { id: string; name: string } }

/** A message from a user to the platform (today: a shop owner asking to close their account). */
export interface AccountRequest {
  id: string; type: "CLOSE_ACCOUNT"; message: string; status: "open" | "completed" | "declined" | "withdrawn";
  resolutionNote: string; createdAt: string; resolvedAt: string | null;
}
export interface AdminAccountRequest extends AccountRequest {
  user: { id: string; name: string; phone: string };
  shops: { id: string; name: string; status: string }[];
}
