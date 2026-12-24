const { PrismaClient } = require('@prisma/client');
const p = new PrismaClient();
p.order.findMany({
  select: { id: true, orderNumber: true, shopId: true, customerId: true, status: true, totalPaise: true, createdAt: true },
  orderBy: { createdAt: 'desc' },
  take: 10
})
.then(r => console.log('ORDERS IN DB:', JSON.stringify(r, null, 2)))
.catch(console.error)
.finally(() => p.$disconnect());
