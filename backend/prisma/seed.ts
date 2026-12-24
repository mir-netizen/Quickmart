/**
 * QuickMart Database Seed Script
 *
 * Mirrors the frontend mock data in src/data/mock/seed.ts precisely.
 * All IDs match so the demo frontend routes work when switched to the backend.
 *
 * Run with: npx tsx prisma/seed.ts
 */
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

const DEMO_PASSWORD = 'demo123';

// ─── Unsplash image URLs (same as frontend) ─────────────────────────────────
const img = {
  veg: 'https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=800&q=80',
  dairy: 'https://images.unsplash.com/photo-1628088062854-d1870b4553da?auto=format&fit=crop&w=800&q=80',
  bakery: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=800&q=80',
  snacks: 'https://images.unsplash.com/photo-1621939514649-280e2ee25f60?auto=format&fit=crop&w=800&q=80',
  drinks: 'https://images.unsplash.com/photo-1548839140-29a749e1cf4d?auto=format&fit=crop&w=800&q=80',
  care: 'https://images.unsplash.com/photo-1556228720-195a672e8a03?auto=format&fit=crop&w=800&q=80',
  home: 'https://images.unsplash.com/photo-1583947215259-38e31be8751f?auto=format&fit=crop&w=800&q=80',
  staples: 'https://images.unsplash.com/photo-1586201375761-83865001e31c?auto=format&fit=crop&w=800&q=80',
  frozen: 'https://images.unsplash.com/photo-1607623814075-e51df1bdc82f?auto=format&fit=crop&w=800&q=80',
  eggs: 'https://images.unsplash.com/photo-1582722872445-44dc5f7e3c8f?auto=format&fit=crop&w=800&q=80',
  fruit: 'https://images.unsplash.com/photo-1610832958506-aa56368176cf?auto=format&fit=crop&w=800&q=80',
  milk: 'https://images.unsplash.com/photo-1563636619-e9143da7973b?auto=format&fit=crop&w=800&q=80',
  bread: 'https://images.unsplash.com/photo-1549931319-a545dcf3bc73?auto=format&fit=crop&w=800&q=80',
  shop: 'https://images.unsplash.com/photo-1604719312566-8912e9227c6a?auto=format&fit=crop&w=1200&q=80',
  shop2: 'https://images.unsplash.com/photo-1578916171728-46686eac8d58?auto=format&fit=crop&w=1200&q=80',
  shop3: 'https://images.unsplash.com/photo-1534723452862-4c874018d66d?auto=format&fit=crop&w=1200&q=80',
};

// ─── Helper: rupees to paise ─────────────────────────────────────────────────
function rtp(rupees: number): number {
  return Math.round(rupees * 100);
}

async function main() {
  // This script DELETES every table first. Never let it run against a production database.
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed: NODE_ENV=production (this script wipes all data).');
  }
  console.log('🌱 Seeding OneClick development database…');

  // Clear all data (order matters for FK constraints)
  await prisma.$transaction([
    prisma.inventoryAdjustment.deleteMany(),
    prisma.cartItem.deleteMany(),
    prisma.cart.deleteMany(),
    prisma.notification.deleteMany(),
    prisma.auditLog.deleteMany(),
    prisma.couponRedemption.deleteMany(),
    prisma.paymentEvent.deleteMany(),
    prisma.subscriptionInvoice.deleteMany(),
    prisma.shopSubscription.deleteMany(),
    prisma.review.deleteMany(),
    prisma.refund.deleteMany(),
    prisma.payment.deleteMany(),
    prisma.orderStatusHistory.deleteMany(),
    prisma.orderItem.deleteMany(),
    prisma.order.deleteMany(),
    prisma.inventory.deleteMany(),
    prisma.shopListing.deleteMany(),
    prisma.product.deleteMany(),
    prisma.category.deleteMany(),
    prisma.shopDocument.deleteMany(),
    prisma.shopPaymentSetting.deleteMany(),
    prisma.shop.deleteMany(),
    prisma.merchantProfile.deleteMany(),
    prisma.customerProfile.deleteMany(),
    prisma.address.deleteMany(),
    prisma.session.deleteMany(),
    prisma.userRole.deleteMany(),
    prisma.coupon.deleteMany(),
    prisma.user.deleteMany(),
  ]);

  const hash = await argon2.hash(DEMO_PASSWORD, { type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 1 });

  // ─── 1. USERS ──────────────────────────────────────────────────────────────
  const usersData = [
    { id: 'user-customer-1', name: 'Rahul Sharma', email: 'rahul@demo.com', phone: '9876500001', role: 'CUSTOMER', status: 'active', created: '2025-11-12T09:00:00.000Z', initials: 'RS' },
    { id: 'user-customer-2', name: 'Ananya Iyer', email: 'ananya@demo.com', phone: '9876500002', role: 'CUSTOMER', status: 'active', created: '2026-01-04T11:20:00.000Z', initials: 'AI' },
    { id: 'user-customer-3', name: 'Vikram Patel', email: 'vikram@demo.com', phone: '9876500003', role: 'CUSTOMER', status: 'suspended', created: '2025-08-22T08:10:00.000Z', initials: 'VP' },
    { id: 'user-merchant-1', name: 'Priya Nair', email: 'merchant@freshmart.demo', phone: '9887700101', role: 'MERCHANT', status: 'active', created: '2025-06-01T10:00:00.000Z', initials: 'PN' },
    { id: 'user-merchant-2', name: 'Arjun Mehta', email: 'arjun@dailyneeds.demo', phone: '9887700102', role: 'MERCHANT', status: 'active', created: '2025-07-14T10:00:00.000Z', initials: 'AM' },
    { id: 'user-merchant-3', name: 'Sana Khan', email: 'sana@greenbasket.demo', phone: '9887700103', role: 'MERCHANT', status: 'active', created: '2025-09-02T10:00:00.000Z', initials: 'SK' },
    { id: 'user-merchant-4', name: 'Dev Reddy', email: 'dev@spicehub.demo', phone: '9887700104', role: 'MERCHANT', status: 'active', created: '2025-10-11T10:00:00.000Z', initials: 'DR' },
    { id: 'user-merchant-5', name: 'Meera Joshi', email: 'meera@organicroots.demo', phone: '9887700105', role: 'MERCHANT', status: 'active', created: '2025-10-20T10:00:00.000Z', initials: 'MJ' },
    { id: 'user-merchant-6', name: 'Karan Shah', email: 'karan@citysuper.demo', phone: '9887700106', role: 'MERCHANT', status: 'active', created: '2025-11-01T10:00:00.000Z', initials: 'KS' },
    { id: 'user-merchant-7', name: 'Lakshmi Rao', email: 'lakshmi@kirana.demo', phone: '9887700107', role: 'MERCHANT', status: 'active', created: '2025-11-18T10:00:00.000Z', initials: 'LR' },
    { id: 'user-merchant-8', name: 'Imran Ali', email: 'imran@bakerslane.demo', phone: '9887700108', role: 'MERCHANT', status: 'active', created: '2025-12-02T10:00:00.000Z', initials: 'IA' },
    { id: 'user-merchant-9', name: 'Neha Gupta', email: 'neha@sunrisegrocers.demo', phone: '9887700109', role: 'MERCHANT', status: 'active', created: '2026-03-01T10:00:00.000Z', initials: 'NG' },
    { id: 'user-merchant-10', name: 'Rohit Das', email: 'rohit@metrofresh.demo', phone: '9887700110', role: 'MERCHANT', status: 'active', created: '2026-03-12T10:00:00.000Z', initials: 'RD' },
    { id: 'user-merchant-11', name: 'Tara Singh', email: 'tara@valleygrocer.demo', phone: '9887700111', role: 'MERCHANT', status: 'active', created: '2026-03-24T10:00:00.000Z', initials: 'TS' },
    { id: 'user-admin-1', name: 'Katty Kay', email: 'admin@quickmart.demo', phone: '9800000001', role: 'ADMIN', status: 'active', created: '2025-01-01T08:00:00.000Z', initials: 'KK' },
  ];

  for (const u of usersData) {
    await prisma.user.create({
      data: {
        id: u.id, name: u.name, email: u.email, phone: `+91${u.phone}`, phoneVerified: true,
        passwordHash: hash, status: u.status, avatarInitials: u.initials,
        createdAt: new Date(u.created),
        roles: { create: { role: u.role } },
      },
    });
  }

  // Customer profiles
  for (const u of usersData.filter(u => u.role === 'CUSTOMER')) {
    await prisma.customerProfile.create({ data: { userId: u.id } });
  }

  // Merchant profiles
  const merchantIds = usersData.filter(u => u.role === 'MERCHANT');
  for (const u of merchantIds) {
    await prisma.merchantProfile.create({ data: { id: u.id.replace('user-', 'mp-'), userId: u.id, verificationStatus: 'verified' } });
  }

  console.log(`  ✅ ${usersData.length} users created`);

  // ─── 2. ADDRESSES ──────────────────────────────────────────────────────────
  const addressesData = [
    { id: 'addr-1', userId: 'user-customer-1', label: 'Home', line1: '123 Example Street, Koramangala', city: 'Bangalore', pincode: '560034', isDefault: true },
    { id: 'addr-2', userId: 'user-customer-1', label: 'Office', line1: '8th Floor, Indiqube, Outer Ring Road', city: 'Bangalore', pincode: '560103', isDefault: false },
    { id: 'addr-3', userId: 'user-customer-2', label: 'Home', line1: '44 Lavelle Road', city: 'Bangalore', pincode: '560001', isDefault: true },
  ];

  for (const a of addressesData) {
    await prisma.address.create({ data: a });
  }
  console.log(`  ✅ ${addressesData.length} addresses created`);

  // ─── 3. CATEGORIES ─────────────────────────────────────────────────────────
  const categoriesData = [
    { id: 'cat-fruits', name: 'Fruits & Vegetables', slug: 'fruits-vegetables', description: 'Fresh produce delivered same day', icon: 'Apple', image: img.fruit },
    { id: 'cat-dairy', name: 'Dairy', slug: 'dairy', description: 'Milk, curd, butter and cheese', icon: 'Milk', image: img.dairy },
    { id: 'cat-bakery', name: 'Bakery', slug: 'bakery', description: 'Breads, buns and bakery treats', icon: 'Croissant', image: img.bakery },
    { id: 'cat-snacks', name: 'Snacks', slug: 'snacks', description: 'Chips, namkeen and biscuits', icon: 'Cookie', image: img.snacks },
    { id: 'cat-beverages', name: 'Beverages', slug: 'beverages', description: 'Juices, soft drinks and water', icon: 'CupSoda', image: img.drinks },
    { id: 'cat-care', name: 'Personal Care', slug: 'personal-care', description: 'Hygiene and everyday care', icon: 'Sparkles', image: img.care },
    { id: 'cat-household', name: 'Household', slug: 'household', description: 'Cleaning and home essentials', icon: 'Home', image: img.home },
    { id: 'cat-staples', name: 'Staples', slug: 'staples', description: 'Rice, dal, oil and spices', icon: 'Wheat', image: img.staples },
    { id: 'cat-eggs', name: 'Eggs & Frozen', slug: 'eggs-frozen', description: 'Eggs, frozen veggies and more', icon: 'Snowflake', image: img.eggs },
  ];

  for (const c of categoriesData) {
    await prisma.category.create({ data: { ...c, active: true, sortOrder: categoriesData.indexOf(c) } });
  }
  console.log(`  ✅ ${categoriesData.length} categories created`);

  // ─── 4. SHOPS ──────────────────────────────────────────────────────────────
  type ShopSeed = {
    id: string; name: string; slug: string; merchantProfileId: string;
    description: string; phone: string; address: string; distanceKm: number;
    etaMin: number; etaMax: number; rating: number; reviewCount: number;
    image: string; status: 'active' | 'pending'; submittedAt: string;
  };

  const shopsData: ShopSeed[] = [
    { id: 'shop-01', name: 'Fresh Mart', slug: 'fresh-mart', merchantProfileId: 'mp-merchant-1', description: 'Everyday groceries, dairy and fresh produce from your neighbourhood store.', phone: '08040001001', address: '12 5th Block, Koramangala', distanceKm: 1.2, etaMin: 20, etaMax: 30, rating: 4.6, reviewCount: 842, image: img.shop, status: 'active', submittedAt: '2025-06-01T10:00:00.000Z' },
    { id: 'shop-02', name: 'Daily Needs', slug: 'daily-needs', merchantProfileId: 'mp-merchant-2', description: 'Kirana essentials, snacks and household staples.', phone: '08040001002', address: '88 Intermediate Ring Road', distanceKm: 2.1, etaMin: 25, etaMax: 35, rating: 4.4, reviewCount: 511, image: img.shop2, status: 'active', submittedAt: '2025-07-14T10:00:00.000Z' },
    { id: 'shop-03', name: 'Green Basket', slug: 'green-basket', merchantProfileId: 'mp-merchant-3', description: 'Fruits, vegetables and organic picks.', phone: '08040001003', address: '3rd Cross, Indiranagar', distanceKm: 3.4, etaMin: 30, etaMax: 40, rating: 4.7, reviewCount: 390, image: img.veg, status: 'active', submittedAt: '2025-09-02T10:00:00.000Z' },
    { id: 'shop-04', name: 'Spice Hub', slug: 'spice-hub', merchantProfileId: 'mp-merchant-4', description: 'Masalas, oils, grains and pantry staples.', phone: '08040001004', address: 'Jayanagar 4th Block', distanceKm: 4.0, etaMin: 30, etaMax: 45, rating: 4.3, reviewCount: 210, image: img.staples, status: 'active', submittedAt: '2025-10-11T10:00:00.000Z' },
    { id: 'shop-05', name: 'Organic Roots', slug: 'organic-roots', merchantProfileId: 'mp-merchant-5', description: 'Certified organic groceries and wellness items.', phone: '08040001005', address: 'HSR Layout Sector 4', distanceKm: 2.8, etaMin: 25, etaMax: 35, rating: 4.8, reviewCount: 276, image: img.fruit, status: 'active', submittedAt: '2025-10-20T10:00:00.000Z' },
    { id: 'shop-06', name: 'City Superstore', slug: 'city-superstore', merchantProfileId: 'mp-merchant-6', description: 'A larger neighbourhood supermarket with wide assortment.', phone: '08040001006', address: 'BTM 2nd Stage', distanceKm: 3.1, etaMin: 28, etaMax: 40, rating: 4.2, reviewCount: 1204, image: img.shop3, status: 'active', submittedAt: '2025-11-01T10:00:00.000Z' },
    { id: 'shop-07', name: 'Neighbourhood Kirana', slug: 'neighbourhood-kirana', merchantProfileId: 'mp-merchant-7', description: 'Trusted local kirana with fast delivery.', phone: '08040001007', address: 'Ejipura Main Road', distanceKm: 0.8, etaMin: 15, etaMax: 25, rating: 4.5, reviewCount: 188, image: img.shop2, status: 'active', submittedAt: '2025-11-18T10:00:00.000Z' },
    { id: 'shop-08', name: "Baker's Lane", slug: 'bakers-lane', merchantProfileId: 'mp-merchant-8', description: 'Fresh bread, cakes and bakery groceries.', phone: '08040001008', address: 'Residency Road', distanceKm: 4.6, etaMin: 35, etaMax: 50, rating: 4.6, reviewCount: 333, image: img.bakery, status: 'active', submittedAt: '2025-12-02T10:00:00.000Z' },
    { id: 'shop-09', name: 'Sunrise Grocers', slug: 'sunrise-grocers', merchantProfileId: 'mp-merchant-9', description: 'New neighbourhood grocery applying to join QuickMart.', phone: '08040001009', address: 'Whitefield Main', distanceKm: 8.2, etaMin: 40, etaMax: 55, rating: 0, reviewCount: 0, image: img.shop, status: 'pending', submittedAt: '2026-03-20T09:30:00.000Z' },
    { id: 'shop-10', name: 'Metro Fresh', slug: 'metro-fresh', merchantProfileId: 'mp-merchant-10', description: 'Fresh produce store awaiting operations review.', phone: '08040001010', address: 'Marathahalli Bridge', distanceKm: 7.1, etaMin: 40, etaMax: 55, rating: 0, reviewCount: 0, image: img.veg, status: 'pending', submittedAt: '2026-03-22T14:10:00.000Z' },
    { id: 'shop-11', name: 'Valley Grocer', slug: 'valley-grocer', merchantProfileId: 'mp-merchant-11', description: 'Family-run grocery applying to serve Whitefield apartments.', phone: '08040001011', address: 'Hope Farm Junction', distanceKm: 9.4, etaMin: 45, etaMax: 60, rating: 0, reviewCount: 0, image: img.shop3, status: 'pending', submittedAt: '2026-03-24T11:00:00.000Z' },
  ];

  for (const s of shopsData) {
    const isActive = s.status === 'active';
    await prisma.shop.create({
      data: {
        id: s.id, merchantId: s.merchantProfileId, name: s.name, slug: s.slug,
        description: s.description, phone: s.phone, address: s.address,
        city: 'Bangalore', pincode: '560034',
        deliveryRadiusKm: 4, openTime: '07:00', closeTime: '22:00',
        image: s.image, banner: s.image,
        approvalStatus: isActive ? 'APPROVED' : 'PENDING',
        operationalStatus: isActive ? 'OPEN' : 'CLOSED',
        rating: s.rating, reviewCount: s.reviewCount,
        distanceKm: s.distanceKm, etaMin: s.etaMin, etaMax: s.etaMax,
        submittedAt: new Date(s.submittedAt),
        approvedAt: isActive ? new Date(s.submittedAt) : undefined,
        // Approved demo shops accept UPI (demo IDs, not real accounts).
        ...(isActive ? { paymentSettings: { create: { upiId: `${s.slug.replace(/[^a-z0-9]/g, '')}@okdemo`, displayName: s.name, active: true } } } : {}),
        documents: {
          createMany: {
            data: [
              // Demo rows have no uploaded file. Approved demo shops count as already verified.
              { id: `${s.id}-pan`, documentType: 'PAN', name: 'PAN card', reviewStatus: isActive ? 'verified' : 'submitted' },
              { id: `${s.id}-fssai`, documentType: 'FSSAI', name: 'FSSAI food licence', reviewStatus: isActive ? 'verified' : 'submitted' },
            ],
          },
        },
      },
    });
  }
  console.log(`  ✅ ${shopsData.length} shops created`);

  // ─── 5. CATALOG PRODUCTS (70 items) ────────────────────────────────────────
  const catalogData: Array<{ id: string; name: string; brand: string; catId: string; desc: string; unit: string; mrp: number; image: string }> = [
    { id: 'prod-001', name: 'Amul Taaza Milk', brand: 'Amul', catId: 'cat-dairy', desc: 'Toned milk, pasteurised and homogenised.', unit: '1 L', mrp: 70, image: img.milk },
    { id: 'prod-002', name: 'Amul Butter', brand: 'Amul', catId: 'cat-dairy', desc: 'Salted table butter.', unit: '100 g', mrp: 58, image: img.dairy },
    { id: 'prod-003', name: 'Nandini Curd', brand: 'Nandini', catId: 'cat-dairy', desc: 'Fresh set curd.', unit: '400 g', mrp: 32, image: img.dairy },
    { id: 'prod-004', name: 'Britannia Cheese Slices', brand: 'Britannia', catId: 'cat-dairy', desc: 'Processed cheese slices.', unit: '200 g', mrp: 145, image: img.dairy },
    { id: 'prod-005', name: 'Whole Wheat Bread', brand: 'Harvest Gold', catId: 'cat-bakery', desc: 'Soft whole wheat sandwich bread.', unit: '400 g', mrp: 45, image: img.bread },
    { id: 'prod-006', name: 'Burger Buns', brand: 'English Oven', catId: 'cat-bakery', desc: 'Pack of 4 burger buns.', unit: '4 pcs', mrp: 50, image: img.bakery },
    { id: 'prod-007', name: 'Croissant', brand: "Baker's Lane", catId: 'cat-bakery', desc: 'Butter croissant, bake fresh.', unit: '2 pcs', mrp: 80, image: img.bakery },
    { id: 'prod-008', name: 'Brown Eggs', brand: 'Country Eggs', catId: 'cat-eggs', desc: 'Farm fresh brown eggs.', unit: '6 pcs', mrp: 78, image: img.eggs },
    { id: 'prod-009', name: 'White Eggs', brand: 'NutriEgg', catId: 'cat-eggs', desc: 'Standard white eggs.', unit: '12 pcs', mrp: 96, image: img.eggs },
    { id: 'prod-010', name: 'Frozen Green Peas', brand: 'Safal', catId: 'cat-eggs', desc: 'IQF green peas.', unit: '500 g', mrp: 85, image: img.frozen },
    { id: 'prod-011', name: 'Banana Robusta', brand: 'Fresh', catId: 'cat-fruits', desc: 'Ripe robusta bananas.', unit: '6 pcs', mrp: 50, image: img.fruit },
    { id: 'prod-012', name: 'Apple Shimla', brand: 'Fresh', catId: 'cat-fruits', desc: 'Crisp Shimla apples.', unit: '1 kg', mrp: 180, image: img.fruit },
    { id: 'prod-013', name: 'Tomato', brand: 'Fresh', catId: 'cat-fruits', desc: 'Local tomatoes.', unit: '1 kg', mrp: 40, image: img.veg },
    { id: 'prod-014', name: 'Onion', brand: 'Fresh', catId: 'cat-fruits', desc: 'Nashik onions.', unit: '1 kg', mrp: 42, image: img.veg },
    { id: 'prod-015', name: 'Potato', brand: 'Fresh', catId: 'cat-fruits', desc: 'Table potatoes.', unit: '1 kg', mrp: 36, image: img.veg },
    { id: 'prod-016', name: 'Spinach', brand: 'Fresh', catId: 'cat-fruits', desc: 'Cleaned palak bunch.', unit: '1 bunch', mrp: 25, image: img.veg },
    { id: 'prod-017', name: 'Lays Classic Salted', brand: 'Lays', catId: 'cat-snacks', desc: 'Potato chips.', unit: '52 g', mrp: 20, image: img.snacks },
    { id: 'prod-018', name: 'Kurkure Masala Munch', brand: 'Kurkure', catId: 'cat-snacks', desc: 'Crunchy corn snack.', unit: '90 g', mrp: 20, image: img.snacks },
    { id: 'prod-019', name: 'Parle-G Gold', brand: 'Parle', catId: 'cat-snacks', desc: 'Glucose biscuits.', unit: '1 kg', mrp: 110, image: img.snacks },
    { id: 'prod-020', name: 'Dark Fantasy Choco Fills', brand: 'Sunfeast', catId: 'cat-snacks', desc: 'Chocolate filled cookies.', unit: '300 g', mrp: 145, image: img.snacks },
    { id: 'prod-021', name: 'Coca-Cola', brand: 'Coca-Cola', catId: 'cat-beverages', desc: 'Chilled soft drink.', unit: '750 ml', mrp: 40, image: img.drinks },
    { id: 'prod-022', name: 'Real Mixed Fruit Juice', brand: 'Real', catId: 'cat-beverages', desc: 'Mixed fruit nectar.', unit: '1 L', mrp: 120, image: img.drinks },
    { id: 'prod-023', name: 'Bisleri Packaged Water', brand: 'Bisleri', catId: 'cat-beverages', desc: 'Packaged drinking water.', unit: '1 L', mrp: 20, image: img.drinks },
    { id: 'prod-024', name: 'Tata Tea Gold', brand: 'Tata Tea', catId: 'cat-beverages', desc: 'Premium leaf tea.', unit: '500 g', mrp: 310, image: img.drinks },
    { id: 'prod-025', name: 'Nescafe Classic', brand: 'Nescafe', catId: 'cat-beverages', desc: 'Instant coffee.', unit: '50 g', mrp: 190, image: img.drinks },
    { id: 'prod-026', name: 'Colgate Strong Teeth', brand: 'Colgate', catId: 'cat-care', desc: 'Toothpaste.', unit: '200 g', mrp: 118, image: img.care },
    { id: 'prod-027', name: 'Dove Soap', brand: 'Dove', catId: 'cat-care', desc: 'Moisturising bathing bar.', unit: '125 g', mrp: 72, image: img.care },
    { id: 'prod-028', name: 'Himalaya Face Wash', brand: 'Himalaya', catId: 'cat-care', desc: 'Neem purifying face wash.', unit: '150 ml', mrp: 165, image: img.care },
    { id: 'prod-029', name: 'Surf Excel Easy Wash', brand: 'Surf Excel', catId: 'cat-household', desc: 'Detergent powder.', unit: '1 kg', mrp: 145, image: img.home },
    { id: 'prod-030', name: 'Vim Dishwash Bar', brand: 'Vim', catId: 'cat-household', desc: 'Dishwashing bar.', unit: '300 g', mrp: 28, image: img.home },
    { id: 'prod-031', name: 'Harpic Power Plus', brand: 'Harpic', catId: 'cat-household', desc: 'Toilet cleaner.', unit: '500 ml', mrp: 99, image: img.home },
    { id: 'prod-032', name: 'Tata Salt', brand: 'Tata', catId: 'cat-staples', desc: 'Iodised salt.', unit: '1 kg', mrp: 28, image: img.staples },
    { id: 'prod-033', name: 'Aashirvaad Atta', brand: 'Aashirvaad', catId: 'cat-staples', desc: 'Whole wheat flour.', unit: '5 kg', mrp: 275, image: img.staples },
    { id: 'prod-034', name: 'India Gate Basmati', brand: 'India Gate', catId: 'cat-staples', desc: 'Aged basmati rice.', unit: '5 kg', mrp: 620, image: img.staples },
    { id: 'prod-035', name: 'Toor Dal', brand: 'Organic Tattva', catId: 'cat-staples', desc: 'Split pigeon peas.', unit: '1 kg', mrp: 180, image: img.staples },
    { id: 'prod-036', name: 'Fortune Sunflower Oil', brand: 'Fortune', catId: 'cat-staples', desc: 'Refined sunflower oil.', unit: '1 L', mrp: 145, image: img.staples },
    { id: 'prod-037', name: 'Maggi 2-Minute Noodles', brand: 'Maggi', catId: 'cat-snacks', desc: 'Masala instant noodles.', unit: '70 g', mrp: 14, image: img.snacks },
    { id: 'prod-038', name: 'Kissan Mixed Fruit Jam', brand: 'Kissan', catId: 'cat-bakery', desc: 'Mixed fruit jam.', unit: '500 g', mrp: 155, image: img.bakery },
    { id: 'prod-039', name: 'Amul Cheese Cube', brand: 'Amul', catId: 'cat-dairy', desc: 'Processed cheese cubes.', unit: '200 g', mrp: 135, image: img.dairy },
    { id: 'prod-040', name: 'Mother Dairy Paneer', brand: 'Mother Dairy', catId: 'cat-dairy', desc: 'Fresh malai paneer.', unit: '200 g', mrp: 95, image: img.dairy },
    { id: 'prod-041', name: 'Orange', brand: 'Fresh', catId: 'cat-fruits', desc: 'Nagpur oranges.', unit: '1 kg', mrp: 90, image: img.fruit },
    { id: 'prod-042', name: 'Cucumber', brand: 'Fresh', catId: 'cat-fruits', desc: 'Salad cucumbers.', unit: '500 g', mrp: 28, image: img.veg },
    { id: 'prod-043', name: 'Capsicum', brand: 'Fresh', catId: 'cat-fruits', desc: 'Green capsicum.', unit: '500 g', mrp: 48, image: img.veg },
    { id: 'prod-044', name: 'Thums Up', brand: 'Thums Up', catId: 'cat-beverages', desc: 'Strong cola.', unit: '750 ml', mrp: 40, image: img.drinks },
    { id: 'prod-045', name: 'Sprite', brand: 'Sprite', catId: 'cat-beverages', desc: 'Lemon lime soda.', unit: '750 ml', mrp: 40, image: img.drinks },
    { id: 'prod-046', name: 'Dettol Handwash', brand: 'Dettol', catId: 'cat-care', desc: 'Skincare handwash refill.', unit: '750 ml', mrp: 99, image: img.care },
    { id: 'prod-047', name: 'Lizol Floor Cleaner', brand: 'Lizol', catId: 'cat-household', desc: 'Citrus floor cleaner.', unit: '975 ml', mrp: 199, image: img.home },
    { id: 'prod-048', name: 'Good Day Cashew', brand: 'Britannia', catId: 'cat-snacks', desc: 'Cashew cookies.', unit: '200 g', mrp: 45, image: img.snacks },
    { id: 'prod-049', name: 'Frozen Sweet Corn', brand: 'Safal', catId: 'cat-eggs', desc: 'Sweet corn kernels.', unit: '500 g', mrp: 90, image: img.frozen },
    { id: 'prod-050', name: 'Multigrain Bread', brand: 'English Oven', catId: 'cat-bakery', desc: 'High fibre loaf.', unit: '400 g', mrp: 55, image: img.bread },
    { id: 'prod-051', name: 'Alphonso Mango (frozen pulp)', brand: 'Safal', catId: 'cat-eggs', desc: 'Alphonso mango pulp.', unit: '1 kg', mrp: 220, image: img.frozen },
    { id: 'prod-052', name: 'Coriander', brand: 'Fresh', catId: 'cat-fruits', desc: 'Fresh coriander bunch.', unit: '1 bunch', mrp: 15, image: img.veg },
    { id: 'prod-053', name: 'Green Chilli', brand: 'Fresh', catId: 'cat-fruits', desc: 'Hot green chillies.', unit: '100 g', mrp: 18, image: img.veg },
    { id: 'prod-054', name: 'Ginger', brand: 'Fresh', catId: 'cat-fruits', desc: 'Fresh ginger.', unit: '200 g', mrp: 30, image: img.veg },
    { id: 'prod-055', name: 'Garlic', brand: 'Fresh', catId: 'cat-fruits', desc: 'Fresh garlic.', unit: '200 g', mrp: 32, image: img.veg },
    { id: 'prod-056', name: 'Amul Gold Milk', brand: 'Amul', catId: 'cat-dairy', desc: 'Full cream milk.', unit: '1 L', mrp: 78, image: img.milk },
    { id: 'prod-057', name: 'Yogurt Smoothie', brand: 'Epigamia', catId: 'cat-dairy', desc: 'Mango yogurt smoothie.', unit: '200 ml', mrp: 50, image: img.dairy },
    { id: 'prod-058', name: 'Sourdough Loaf', brand: "Baker's Lane", catId: 'cat-bakery', desc: 'Artisan sourdough.', unit: '500 g', mrp: 160, image: img.bread },
    { id: 'prod-059', name: 'Papad', brand: 'Lijjat', catId: 'cat-snacks', desc: 'Urad papad.', unit: '200 g', mrp: 72, image: img.snacks },
    { id: 'prod-060', name: 'Red Label Tea', brand: 'Brooke Bond', catId: 'cat-beverages', desc: 'Strong leaf tea.', unit: '500 g', mrp: 240, image: img.drinks },
    { id: 'prod-061', name: 'Pears Soap', brand: 'Pears', catId: 'cat-care', desc: 'Transparent glycerin soap.', unit: '125 g', mrp: 68, image: img.care },
    { id: 'prod-062', name: 'Colin Glass Cleaner', brand: 'Colin', catId: 'cat-household', desc: 'Glass and household cleaner.', unit: '500 ml', mrp: 99, image: img.home },
    { id: 'prod-063', name: 'Moong Dal', brand: 'Tata Sampann', catId: 'cat-staples', desc: 'Split green gram.', unit: '1 kg', mrp: 165, image: img.staples },
    { id: 'prod-064', name: 'Chana Dal', brand: 'Tata Sampann', catId: 'cat-staples', desc: 'Split chickpeas.', unit: '1 kg', mrp: 140, image: img.staples },
    { id: 'prod-065', name: 'Sugar', brand: 'Madhur', catId: 'cat-staples', desc: 'Refined sugar.', unit: '1 kg', mrp: 48, image: img.staples },
    { id: 'prod-066', name: 'Besan', brand: 'Fortune', catId: 'cat-staples', desc: 'Gram flour.', unit: '1 kg', mrp: 110, image: img.staples },
    { id: 'prod-067', name: 'Peanut Butter', brand: 'Pintola', catId: 'cat-bakery', desc: 'Crunchy peanut butter.', unit: '350 g', mrp: 249, image: img.bakery },
    { id: 'prod-068', name: 'Oats', brand: 'Quaker', catId: 'cat-staples', desc: 'Rolled oats.', unit: '1 kg', mrp: 210, image: img.staples },
    { id: 'prod-069', name: 'Cornflakes', brand: "Kellogg's", catId: 'cat-snacks', desc: 'Breakfast cereal.', unit: '475 g', mrp: 199, image: img.snacks },
    { id: 'prod-070', name: 'Ice Cream Vanilla', brand: 'Amul', catId: 'cat-eggs', desc: 'Vanilla tub.', unit: '1 L', mrp: 220, image: img.frozen },
  ];

  for (const p of catalogData) {
    const slug = `${p.name}-${p.brand}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    await prisma.product.create({
      data: { id: p.id, name: p.name, slug, brand: p.brand, categoryId: p.catId, description: p.desc, unit: p.unit, mrpPaise: rtp(p.mrp), image: p.image, active: true },
    });
  }
  console.log(`  ✅ ${catalogData.length} catalog products created`);

  // ─── 6. SHOP LISTINGS & INVENTORY ──────────────────────────────────────────
  // Mirror the frontend's shopAssortment logic exactly
  const allProductIds = catalogData.map(p => p.id);
  const shopAssortment: Record<string, string[]> = {
    'shop-01': allProductIds.slice(0, 40),
    'shop-02': allProductIds.filter((_, i) => i % 2 === 0),
    'shop-03': catalogData.filter(p => ['cat-fruits', 'cat-dairy', 'cat-eggs'].includes(p.catId)).map(p => p.id),
    'shop-04': catalogData.filter(p => ['cat-staples', 'cat-snacks', 'cat-household'].includes(p.catId)).map(p => p.id),
    'shop-05': catalogData.filter(p => ['cat-fruits', 'cat-dairy', 'cat-staples', 'cat-care'].includes(p.catId)).map(p => p.id),
    'shop-06': allProductIds,
    'shop-07': allProductIds.slice(0, 28),
    'shop-08': catalogData.filter(p => ['cat-bakery', 'cat-dairy', 'cat-beverages', 'cat-snacks'].includes(p.catId)).map(p => p.id),
    'shop-09': allProductIds.slice(0, 12),
    'shop-10': catalogData.filter(p => p.catId === 'cat-fruits').map(p => p.id),
    'shop-11': allProductIds.slice(0, 10),
  };

  let listingCount = 0;
  for (const [shopId, productIds] of Object.entries(shopAssortment)) {
    for (let index = 0; index < productIds.length; index++) {
      const productId = productIds[index];
      const product = catalogData.find(p => p.id === productId)!;
      const discount = index % 5 === 0 ? 0 : 3 + (index % 8);
      const price = Math.max(8, product.mrp - discount);
      let stock = 8 + ((index * 3) % 24);
      if (['prod-005', 'prod-008'].includes(productId) && shopId === 'shop-01') {
        stock = productId === 'prod-005' ? 3 : 2;
      }
      const reserved = stock > 6 ? 2 : 0;
      const listingId = `listing-${shopId}-${productId}`;

      await prisma.shopListing.create({
        data: {
          id: listingId, shopId, productId, pricePaise: rtp(price),
          status: stock === 0 ? 'out_of_stock' : 'active', lowStockThreshold: 5,
        },
      });
      await prisma.inventory.create({
        data: { listingId, physicalStock: stock, reservedStock: reserved },
      });
      listingCount++;
    }
  }
  console.log(`  ✅ ${listingCount} shop listings with inventory created`);

  // ─── 7. COUPONS ────────────────────────────────────────────────────────────
  await prisma.coupon.createMany({
    data: [
      { code: 'FIRST10', label: '₹10 off on first order', amountPaise: rtp(10), minSubtotalPaise: rtp(100), active: true },
      { code: 'SAVE50', label: '₹50 off above ₹499', amountPaise: rtp(50), minSubtotalPaise: rtp(499), active: true },
    ],
  });
  console.log('  ✅ 2 coupons created');

  // ─── 8. ORDERS ─────────────────────────────────────────────────────────────
  const statusMap: Record<string, string> = {
    placed: 'PLACED', accepted: 'ACCEPTED', preparing: 'PREPARING',
    ready: 'READY_FOR_PICKUP', out_for_delivery: 'OUT_FOR_DELIVERY',
    delivered: 'DELIVERED', payment_confirmed: 'ACCEPTED',
  };
  const payStatusMap: Record<string, string> = {
    paid: 'PAID', pending: 'PENDING',
  };

  const ordersData = [
    {
      id: 'ORD-1001', num: 'ORD-1001', custId: 'user-customer-1', shopId: 'shop-01',
      items: [['prod-001', 2], ['prod-005', 1], ['prod-008', 1]] as [string, number][],
      addrId: 'addr-1', subtotal: 240, deliveryFee: 20, discount: 10, platformFee: 24, total: 250,
      payMethod: 'upi', payStatus: 'paid', status: 'delivered',
      created: '2026-09-26T09:30:00.000Z',
      events: [
        { status: 'placed', at: '2026-09-26T09:30:00.000Z' },
        { status: 'accepted', at: '2026-09-26T09:35:00.000Z' },
        { status: 'preparing', at: '2026-09-26T09:40:00.000Z' },
        { status: 'ready', at: '2026-09-26T10:00:00.000Z' },
        { status: 'out_for_delivery', at: '2026-09-26T10:05:00.000Z' },
        { status: 'delivered', at: '2026-09-26T10:25:00.000Z' },
      ],
    },
    {
      id: 'ORD-1002', num: 'ORD-1002', custId: 'user-customer-2', shopId: 'shop-01',
      items: [['prod-001', 1], ['prod-003', 2]] as [string, number][],
      addrId: 'addr-3', subtotal: 126, deliveryFee: 20, discount: 0, platformFee: 13, total: 146,
      payMethod: 'cod', payStatus: 'pending', status: 'placed',
      created: '2026-09-28T10:00:00.000Z',
      events: [{ status: 'placed', at: '2026-09-28T10:00:00.000Z' }],
    },
    {
      id: 'ORD-1003', num: 'ORD-1003', custId: 'user-customer-1', shopId: 'shop-02',
      items: [['prod-017', 3], ['prod-021', 2]] as [string, number][],
      addrId: 'addr-1', subtotal: 140, deliveryFee: 20, discount: 0, platformFee: 14, total: 160,
      payMethod: 'card', payStatus: 'paid', status: 'preparing',
      created: '2026-09-28T08:40:00.000Z',
      events: [
        { status: 'placed', at: '2026-09-28T08:40:00.000Z' },
        { status: 'accepted', at: '2026-09-28T08:42:00.000Z' },
        { status: 'preparing', at: '2026-09-28T08:50:00.000Z' },
      ],
    },
    {
      id: 'ORD-1004', num: 'ORD-1004', custId: 'user-customer-2', shopId: 'shop-03',
      items: [['prod-011', 1], ['prod-013', 2]] as [string, number][],
      addrId: 'addr-3', subtotal: 125, deliveryFee: 20, discount: 0, platformFee: 13, total: 145,
      payMethod: 'upi', payStatus: 'paid', status: 'out_for_delivery',
      created: '2026-09-28T09:10:00.000Z',
      events: [
        { status: 'placed', at: '2026-09-28T09:10:00.000Z' },
        { status: 'accepted', at: '2026-09-28T09:12:00.000Z' },
        { status: 'preparing', at: '2026-09-28T09:15:00.000Z' },
        { status: 'ready', at: '2026-09-28T09:28:00.000Z' },
        { status: 'out_for_delivery', at: '2026-09-28T09:32:00.000Z' },
      ],
    },
    {
      id: 'ORD-1005', num: 'ORD-1005', custId: 'user-customer-1', shopId: 'shop-01',
      items: [['prod-033', 1], ['prod-032', 1]] as [string, number][],
      addrId: 'addr-2', subtotal: 295, deliveryFee: 20, discount: 0, platformFee: 30, total: 315,
      payMethod: 'upi', payStatus: 'paid', status: 'accepted',
      created: '2026-09-28T09:50:00.000Z',
      events: [
        { status: 'placed', at: '2026-09-28T09:50:00.000Z' },
        { status: 'accepted', at: '2026-09-28T09:52:00.000Z' },
      ],
    },
  ];

  for (const o of ordersData) {
    const address = addressesData.find(a => a.id === o.addrId)!;

    // Build order items
    const orderItems = o.items.map(([productId, qty]) => {
      const product = catalogData.find(p => p.id === productId)!;
      const listingId = `listing-${o.shopId}-${productId}`;
      // Lookup actual listing price from shopAssortment logic
      const shopProducts = shopAssortment[o.shopId] || [];
      const idx = shopProducts.indexOf(productId);
      const disc = idx % 5 === 0 ? 0 : 3 + (idx % 8);
      const price = Math.max(8, product.mrp - disc);

      return {
        listingId, productId, productName: product.name, brand: product.brand,
        unit: product.unit, unitPricePaise: rtp(price), mrpPaise: rtp(product.mrp),
        quantity: qty, discountPaise: 0, lineTotalPaise: rtp(price) * qty,
      };
    });

    const bkStatus = statusMap[o.status] || o.status.toUpperCase();
    const bkPayStatus = payStatusMap[o.payStatus] || o.payStatus.toUpperCase();

    await prisma.order.create({
      data: {
        id: o.id, orderNumber: o.num, customerId: o.custId, shopId: o.shopId,
        status: bkStatus, paymentStatus: bkPayStatus, paymentMethod: o.payMethod,
        subtotalPaise: rtp(o.subtotal), discountPaise: rtp(o.discount),
        deliveryFeePaise: rtp(o.deliveryFee), platformFeePaise: rtp(o.platformFee),
        taxPaise: 0, totalPaise: rtp(o.total),
        deliveryAddress: { label: address.label, line1: address.line1, city: address.city, pincode: address.pincode },
        createdAt: new Date(o.created),
        items: { createMany: { data: orderItems } },
        statusHistory: {
          createMany: {
            data: o.events.map((ev, i) => ({
              previousStatus: i === 0 ? null : statusMap[o.events[i - 1].status] || o.events[i - 1].status.toUpperCase(),
              newStatus: statusMap[ev.status] || ev.status.toUpperCase(),
              createdAt: new Date(ev.at),
            })),
          },
        },
      },
    });

    // Create corresponding payment
    await prisma.payment.create({
      data: {
        id: `pay-${o.id}`, orderId: o.id, method: o.payMethod,
        status: bkPayStatus, amountPaise: rtp(o.total),
        createdAt: new Date(o.created),
      },
    });
  }
  console.log(`  ✅ ${ordersData.length} orders with payments created`);

  // ─── 9. REFUND ─────────────────────────────────────────────────────────────
  await prisma.refund.create({
    data: {
      id: 'ref-01', paymentId: 'pay-ORD-1001', orderId: 'ORD-1001',
      amountPaise: rtp(40), reason: 'Missing bread item reported after delivery',
      status: 'REQUESTED', requestedBy: 'user-customer-1',
      createdAt: new Date('2026-09-26T12:10:00.000Z'),
    },
  });
  console.log('  ✅ 1 refund created');

  // ─── 10. REVIEWS ───────────────────────────────────────────────────────────
  await prisma.review.createMany({
    data: [
      { id: 'rev-01', shopId: 'shop-01', productId: 'prod-001', customerId: 'user-customer-1', rating: 5, comment: 'Always fresh and on time.', moderationStatus: 'approved', createdAt: new Date('2026-09-26T11:00:00.000Z') },
      { id: 'rev-02', shopId: 'shop-02', customerId: 'user-customer-2', rating: 4, comment: 'Good assortment.', moderationStatus: 'approved', createdAt: new Date('2026-09-20T11:00:00.000Z') },
    ],
  });
  console.log('  ✅ 2 reviews created');

  // Order numbers continue after the seeded ORD-10xx orders (never reuse a number).
  await prisma.$executeRaw`
    INSERT INTO counters (name, value) VALUES ('order', 1100)
    ON DUPLICATE KEY UPDATE value = GREATEST(value, 1100)`;

  console.log('\n🎉 Seed complete!\n');
  console.log('Demo accounts:');
  console.log('  Customer:  rahul@demo.com / demo123');
  console.log('  Merchant:  merchant@freshmart.demo / demo123');
  console.log('  Admin:     admin@quickmart.demo / demo123');
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
