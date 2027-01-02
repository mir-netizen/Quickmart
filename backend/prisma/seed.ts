/**
 * OneClick development seed: a CLEAN SLATE.
 *
 * Creates only what an empty platform needs: product categories, two starter coupons and one development admin.
 * No merchants, shops, products, customers or orders; those are created through the app, like on a real launch.
 *
 * ⚠ Wipes every table first. Development only: refuses to run when NODE_ENV=production.
 *   For production use `npm run admin:create` instead (no demo password).
 *
 * Run with: npm run db:seed
 */
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

const DEV_ADMIN = { name: 'OneClick Admin', email: 'admin@oneclick.demo', phone: '+919800000001', password: 'demo123' };

const img = (id: string) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=800&q=80`;

const CATEGORIES = [
  { id: 'cat-fruits', name: 'Fruits & Vegetables', slug: 'fruits-vegetables', description: 'Fresh produce delivered same day', icon: 'Apple', image: img('photo-1610832958506-aa56368176cf') },
  { id: 'cat-dairy', name: 'Dairy', slug: 'dairy', description: 'Milk, curd, butter and cheese', icon: 'Milk', image: img('photo-1628088062854-d1870b4553da') },
  { id: 'cat-bakery', name: 'Bakery', slug: 'bakery', description: 'Breads, buns and bakery treats', icon: 'Croissant', image: img('photo-1509440159596-0249088772ff') },
  { id: 'cat-snacks', name: 'Snacks', slug: 'snacks', description: 'Chips, namkeen and biscuits', icon: 'Cookie', image: img('photo-1621939514649-280e2ee25f60') },
  { id: 'cat-beverages', name: 'Beverages', slug: 'beverages', description: 'Juices, soft drinks and water', icon: 'CupSoda', image: img('photo-1548839140-29a749e1cf4d') },
  { id: 'cat-care', name: 'Personal Care', slug: 'personal-care', description: 'Hygiene and everyday care', icon: 'Sparkles', image: img('photo-1556228720-195a672e8a03') },
  { id: 'cat-household', name: 'Household', slug: 'household', description: 'Cleaning and home essentials', icon: 'Home', image: img('photo-1583947215259-38e31be8751f') },
  { id: 'cat-staples', name: 'Staples', slug: 'staples', description: 'Rice, dal, oil and spices', icon: 'Wheat', image: img('photo-1586201375761-83865001e31c') },
  { id: 'cat-eggs', name: 'Meats, Fish & Eggs', slug: 'meats-fish-eggs', description: 'Chicken, mutton, fish and eggs', icon: 'Fish', image: img('photo-1582722872445-44dc5f7e3c8f') },
];

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed: NODE_ENV=production (this script wipes all data).');
  }
  console.log('🌱 Resetting OneClick development database to a clean slate…');

  // Children before parents (foreign keys).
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
    prisma.otpChallenge.deleteMany(),
    prisma.accountRequest.deleteMany(),
    prisma.userRole.deleteMany(),
    prisma.coupon.deleteMany(),
    prisma.user.deleteMany(),
  ]);

  for (const [i, c] of CATEGORIES.entries()) {
    await prisma.category.create({ data: { ...c, active: true, sortOrder: i } });
  }

  await prisma.coupon.createMany({
    data: [
      { code: 'FIRST10', label: '₹10 off on your first order', amountPaise: 1000, minSubtotalPaise: 10000, active: true },
      { code: 'SAVE50', label: '₹50 off above ₹499', amountPaise: 5000, minSubtotalPaise: 49900, active: true },
    ],
  });

  await prisma.user.create({
    data: {
      name: DEV_ADMIN.name, email: DEV_ADMIN.email, phone: DEV_ADMIN.phone, phoneVerified: true,
      passwordHash: await argon2.hash(DEV_ADMIN.password, { type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 1 }),
      status: 'active', avatarInitials: 'OA', roles: { create: { role: 'ADMIN' } },
    },
  });

  // Order numbers start at ORD-1001.
  await prisma.$executeRaw`INSERT INTO "counters" ("name", "value") VALUES ('order', 1000) ON CONFLICT ("name") DO UPDATE SET "value" = 1000`;

  console.log(`  ✅ ${CATEGORIES.length} categories, 2 coupons, 1 admin`);
  console.log(`  Admin (development only): ${DEV_ADMIN.email} / ${DEV_ADMIN.password}`);
  console.log('\n🎉 Clean slate ready. Merchants, shops and customers sign up through the app.\n');
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
