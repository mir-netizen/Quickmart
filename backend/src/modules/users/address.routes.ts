import { Router } from 'express';
import { z } from 'zod';
import { addressController } from './address.controller.js';
import { authenticate } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';

const optionalText = (max: number) => z.string().trim().max(max).optional().or(z.literal('').transform(() => undefined));

const addressFields = {
  label: z.enum(['Home', 'Office', 'Other']).default('Home'),
  recipientName: optionalText(120),
  phone: z.string().trim().regex(/^\d{10}$/, 'Phone must be 10 digits').optional().or(z.literal('').transform(() => undefined)),
  line1: z.string().trim().min(5, 'Enter the street address').max(300),
  line2: optionalText(300),
  landmark: optionalText(200),
  city: z.string().trim().min(2).max(100),
  state: optionalText(100),
  pincode: z.string().trim().regex(/^\d{6}$/, 'Pincode must be 6 digits'),
  isDefault: z.boolean().optional(),
};

const createSchema = z.object(addressFields);
const updateSchema = z.object(addressFields).omit({ label: true }).extend({ label: z.enum(['Home', 'Office', 'Other']) }).partial();

const router = Router();

router.get('/', authenticate, (req, res, next) => addressController.list(req, res, next));
router.post('/', authenticate, validate(createSchema), (req, res, next) => addressController.create(req, res, next));
router.patch('/:id', authenticate, validate(updateSchema), (req, res, next) => addressController.update(req, res, next));
router.delete('/:id', authenticate, (req, res, next) => addressController.remove(req, res, next));

export { router as addressRoutes };
