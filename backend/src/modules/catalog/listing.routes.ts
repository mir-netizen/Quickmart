import { Router } from 'express';
import { listingController } from './listing.controller.js';
import { authenticate, authorize, optionalAuth } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { addListingSchema, updateListingSchema } from './listing.validation.js';

const router = Router();

// Mounted at /api/v1/listings. Reads are public but viewer-aware (optionalAuth), writes need ownership.
// One page of products on sale (customers). There is deliberately no "all listings" endpoint.
router.get('/browse', optionalAuth, (req, res, next) => listingController.browse(req, res, next));
router.get('/product/:productId', optionalAuth, (req, res, next) => listingController.getByProductId(req, res, next));
router.get('/shop/:shopId', optionalAuth, (req, res, next) => listingController.shopListings(req, res, next));
router.get('/:id', optionalAuth, (req, res, next) => listingController.getListing(req, res, next));
router.post('/shop/:shopId', authenticate, authorize('MERCHANT', 'ADMIN'), validate(addListingSchema), (req, res, next) => listingController.addToShop(req, res, next));
router.patch('/:id', authenticate, authorize('MERCHANT', 'ADMIN'), validate(updateListingSchema), (req, res, next) => listingController.updateListing(req, res, next));

export { router as listingRoutes };
