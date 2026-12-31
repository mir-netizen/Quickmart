import { Prisma } from '@prisma/client';
import { prisma } from '../config/database.js';
import { paiseToRupees } from './constants/index.js';

/** India has no daylight saving: IST is always UTC+05:30. Business days are counted in IST. */
const IST_OFFSET_MS = 330 * 60_000;
const DAY_MS = 86_400_000;

/** Start of an IST calendar day, `daysAgo` days before today, as a UTC instant. */
export function istDayStart(daysAgo = 0): Date {
  const istNow = new Date(Date.now() + IST_OFFSET_MS);
  istNow.setUTCHours(0, 0, 0, 0);
  return new Date(istNow.getTime() - IST_OFFSET_MS - daysAgo * DAY_MS);
}

const LIVE = Prisma.sql`"status" NOT IN ('CANCELLED', 'REJECTED')`;

/**
 * Orders and gross sales per IST day for the last `days` days (today included), zero-filled.
 * Cancelled and rejected orders are excluded. `status: 'DELIVERED'` restricts to completed sales.
 */
export async function dailySeries(days: number, opts: { shopId?: string; deliveredOnly?: boolean } = {}) {
  const start = istDayStart(days - 1);
  const rows = await prisma.$queryRaw<{ d: string; orders: bigint; revenue: unknown; fees: unknown }[]>`
    SELECT to_char("createdAt" + INTERVAL '330 minutes', 'YYYY-MM-DD') AS d, COUNT(*) AS orders,
           COALESCE(SUM("totalPaise"), 0) AS revenue, COALESCE(SUM("platformFeePaise"), 0) AS fees
      FROM "orders"
     WHERE "createdAt" >= ${start}
       AND ${opts.deliveredOnly ? Prisma.sql`"status" = 'DELIVERED'` : LIVE}
       ${opts.shopId ? Prisma.sql`AND "shopId" = ${opts.shopId}` : Prisma.empty}
     GROUP BY 1`;
  const byDay = new Map(rows.map((r) => [r.d, r]));

  return Array.from({ length: days }, (_, i) => {
    const dayStart = istDayStart(days - 1 - i);
    const key = new Date(dayStart.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
    const r = byDay.get(key);
    const revenue = r ? Number(r.revenue) : 0;
    const fees = r ? Number(r.fees) : 0;
    return {
      date: key,
      day: new Date(`${key}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'UTC' }),
      orders: r ? Number(r.orders) : 0,
      revenue: paiseToRupees(revenue),
      fees: paiseToRupees(fees),
      net: paiseToRupees(revenue - fees),
    };
  });
}

/** Count + gross sales of live (not cancelled/rejected) orders since an instant. */
export async function liveTotalsSince(since: Date, shopId?: string) {
  const agg = await prisma.order.aggregate({
    where: { createdAt: { gte: since }, status: { notIn: ['CANCELLED', 'REJECTED'] }, ...(shopId ? { shopId } : {}) },
    _count: { _all: true }, _sum: { totalPaise: true },
  });
  return { orders: agg._count._all, revenue: paiseToRupees(agg._sum.totalPaise ?? 0) };
}
