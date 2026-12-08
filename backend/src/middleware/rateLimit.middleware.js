const rateLimit = require('express-rate-limit');

function createLoginLimiter(limitOverride) {
  const maxAttempts =
    Number.isInteger(limitOverride) && limitOverride > 0
      ? limitOverride
      : Number(process.env.LOGIN_RATE_LIMIT_MAX) || 15;

  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: maxAttempts,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({
        success: false,
        message: 'Too many login attempts. Please try again later.',
      });
    },
  });
}

function createPublicEnquiryLimiter(limitOverride) {
  const maxRequests =
    Number.isInteger(limitOverride) && limitOverride > 0
      ? limitOverride
      : Number(process.env.PUBLIC_ENQUIRY_RATE_LIMIT_MAX) || 20;

  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: maxRequests,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({
        success: false,
        message: 'Too many enquiry submissions. Please try again later.',
      });
    },
  });
}

const loginLimiter = createLoginLimiter();
const publicEnquiryLimiter = createPublicEnquiryLimiter();

module.exports = {
  createLoginLimiter,
  createPublicEnquiryLimiter,
  loginLimiter,
  publicEnquiryLimiter,
};
