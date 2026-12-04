const express = require('express');
const publicController = require('../controllers/public.controller');
const { validate } = require('../middleware/validate.middleware');
const { publicEnquiryLimiter } = require('../middleware/rateLimit.middleware');
const { publicEnquirySchema } = require('../validators/lead.validator');

const router = express.Router();

router.post(
  '/enquiries',
  publicEnquiryLimiter,
  validate(publicEnquirySchema),
  publicController.submitEnquiry
);

module.exports = router;
