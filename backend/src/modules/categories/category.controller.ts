import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../config/database.js';
import { AppError } from '../../shared/errors/index.js';
import { slugify } from '../../shared/utils/index.js';

export class CategoryController {
  async list(_req: Request, res: Response, next: NextFunction) {
    try {
      const [categories, counts] = await Promise.all([
        prisma.category.findMany({ where: { active: true }, orderBy: { sortOrder: 'asc' } }),
        prisma.product.groupBy({ by: ['categoryId'], where: { active: true }, _count: { _all: true } }),
      ]);
      res.json({
        success: true,
        data: categories.map(c => ({
          id: c.id, name: c.name, slug: c.slug, description: c.description || '',
          icon: c.icon || '', image: c.image || '',
          productCount: counts.find((x) => x.categoryId === c.id)?._count._all ?? 0,
        })),
      });
    } catch (error) { next(error); }
  }

  async getById(req: Request, res: Response, next: NextFunction) {
    try {
      const id = req.params.id as string;
      const category = await prisma.category.findFirst({
        where: { OR: [{ id }, { slug: id }], active: true },
      });
      if (!category) throw new AppError('RESOURCE_NOT_FOUND', 'Category not found');
      res.json({
        success: true,
        data: { id: category.id, name: category.name, slug: category.slug, description: category.description || '', icon: category.icon || '', image: category.image || '' },
      });
    } catch (error) { next(error); }
  }

  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const { name, description } = req.body;
      const slug = slugify(name);
      const existing = await prisma.category.findUnique({ where: { slug } });
      if (existing) throw new AppError('RESOURCE_CONFLICT', 'Category with this name already exists');
      const category = await prisma.category.create({
        data: { name, slug, description, icon: 'Tag', image: '' },
      });
      res.status(201).json({
        success: true,
        data: { id: category.id, name: category.name, slug: category.slug, description: category.description || '', icon: category.icon || '', image: category.image || '' },
      });
    } catch (error) { next(error); }
  }
}

export const categoryController = new CategoryController();
