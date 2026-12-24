import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../config/database.js';
import { AppError } from '../../shared/errors/index.js';
import { paiseToRupees, rupeesToPaise } from '../../shared/constants/index.js';
import type { Prisma } from '@prisma/client';
import { slugify } from '../../shared/utils/index.js';
import { toFrontendProduct } from '../../shared/formatters/product.js';


export class CatalogController {
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const query = typeof req.query.query === 'string' ? req.query.query.trim().slice(0, 100) : '';
      const categoryId = typeof req.query.categoryId === 'string' ? req.query.categoryId : '';
      const where: Prisma.ProductWhereInput = { active: true };
      if (categoryId) where.categoryId = categoryId;
      if (query) where.OR = [{ name: { contains: query } }, { brand: { contains: query } }];
      const products = await prisma.product.findMany({ where, orderBy: { name: 'asc' }, take: 2000 });
      res.json({ success: true, data: products.map(toFrontendProduct) });
    } catch (error) { next(error); }
  }

  async getById(req: Request, res: Response, next: NextFunction) {
    try {
      const product = await prisma.product.findUnique({ where: { id: req.params.id as string } });
      if (!product) throw new AppError('RESOURCE_NOT_FOUND', 'Product not found');
      res.json({ success: true, data: toFrontendProduct(product) });
    } catch (error) { next(error); }
  }

  /** Admin: add a product to the global catalogue. */
  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const { name, brand, categoryId, description, unit, mrp, image } = req.body;
      const category = await prisma.category.findUnique({ where: { id: categoryId } });
      if (!category) throw new AppError('VALIDATION_ERROR', 'Category does not exist');
      const product = await prisma.product.create({
        data: { name, slug: await uniqueSlug(`${name}-${brand || ''}-${unit}`), brand, categoryId, description, unit, mrpPaise: rupeesToPaise(mrp), image, active: true },
      });
      res.status(201).json({ success: true, data: toFrontendProduct(product) });
    } catch (error) { next(error); }
  }

  /** Admin: edit a catalogue product. Lowering MRP below a shop's price is refused (selling above MRP is illegal). */
  async update(req: Request, res: Response, next: NextFunction) {
    try {
      const id = req.params.id as string;
      const { name, brand, description, unit, mrp, image, active, categoryId } = req.body;
      const existing = await prisma.product.findUnique({ where: { id } });
      if (!existing) throw new AppError('RESOURCE_NOT_FOUND', 'Product not found');

      const data: Prisma.ProductUpdateInput = {};
      if (name !== undefined) data.name = name;
      if (brand !== undefined) data.brand = brand;
      if (description !== undefined) data.description = description;
      if (unit !== undefined) data.unit = unit;
      if (image !== undefined) data.image = image;
      if (active !== undefined) data.active = active;
      if (categoryId !== undefined) {
        if (!(await prisma.category.findUnique({ where: { id: categoryId } }))) throw new AppError('VALIDATION_ERROR', 'Category does not exist');
        data.category = { connect: { id: categoryId } };
      }
      if (mrp !== undefined) {
        const mrpPaise = rupeesToPaise(mrp);
        const above = await prisma.shopListing.count({ where: { productId: id, pricePaise: { gt: mrpPaise } } });
        if (above > 0) throw new AppError('VALIDATION_ERROR', `${above} shop(s) sell this product above the new MRP; ask them to lower their price first`);
        data.mrpPaise = mrpPaise;
      }
      const product = await prisma.product.update({ where: { id }, data });
      res.json({ success: true, data: toFrontendProduct(product) });
    } catch (error) { next(error); }
  }

  /** Best sellers of the last 30 days (by units ordered), one listing per product, approved shops only. */
  async popular(_req: Request, res: Response, next: NextFunction) {
    try {
      const since = new Date(Date.now() - 30 * 24 * 3600 * 1000);
      const top = await prisma.orderItem.groupBy({
        by: ['productId'],
        where: { order: { createdAt: { gte: since }, status: { notIn: ['CANCELLED', 'REJECTED'] } } },
        _sum: { quantity: true },
        orderBy: { _sum: { quantity: 'desc' } },
        take: 24,
      });
      const ranked = top.map((t) => t.productId);
      const listings = await prisma.shopListing.findMany({
        where: {
          status: 'active', shop: { approvalStatus: 'APPROVED' }, product: { active: true },
          ...(ranked.length ? { productId: { in: ranked } } : {}),
        },
        include: { product: true, inventory: true },
        orderBy: { updatedAt: 'desc' },
        take: 200,
      });
      const seen = new Set<string>();
      const picked = listings
        .sort((a, b) => (ranked.indexOf(a.productId) + 1 || 999) - (ranked.indexOf(b.productId) + 1 || 999))
        .filter((l) => (seen.has(l.productId) ? false : (seen.add(l.productId), true)))
        .slice(0, 8);
      res.json({
        success: true,
        data: picked.map((l) => ({
          listing: {
            id: l.id, shopId: l.shopId, productId: l.productId, price: paiseToRupees(l.pricePaise),
            stock: Math.max(0, (l.inventory?.physicalStock ?? 0) - (l.inventory?.reservedStock ?? 0)), reserved: 0,
            status: l.status, lowStockThreshold: l.lowStockThreshold,
          },
          product: toFrontendProduct(l.product),
          shopId: l.shopId,
        })),
      });
    } catch (error) { next(error); }
  }
}

async function uniqueSlug(base: string): Promise<string> {
  const root = slugify(base).slice(0, 180) || 'product';
  for (let i = 0; i < 20; i++) {
    const candidate = i === 0 ? root : `${root}-${i + 1}`;
    if (!(await prisma.product.findUnique({ where: { slug: candidate }, select: { id: true } }))) return candidate;
  }
  return `${root}-${Date.now().toString(36)}`;
}

export const catalogController = new CatalogController();
