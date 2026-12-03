const rateLimit = require('express-rate-limit');

function createLoginLimiter(limitOverride) {
  const maxAttempts =
    Number.isInteger(limitOverride) && limitOverride > 0
      ? limitOverride
      : Number(process.env.LOGIN_RATE_LIMIT_MAX) || 15;

  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: maxAttempts,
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

const loginLimiter = createLoginLimiter();

module.exports = {
  createLoginLimiter,
  loginLimiter,
};
