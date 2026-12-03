const jwt = require('jsonwebtoken');
const AppError = require('./AppError');

const JWT_ISSUER = 'retail-crm-api';
const JWT_AUDIENCE = 'retail-crm-users';
const ALLOWED_ROLES = new Set(['ADMIN', 'SALES_STAFF']);

function getJwtConfig() {
  const secret = process.env.JWT_SECRET;
  const expiresIn = process.env.JWT_EXPIRES_IN || '1d';
  if (!secret || secret.trim().length < 32) {
    throw new Error('JWT_SECRET is not properly configured.');
  }
  return { secret, expiresIn };
}

function signAccessToken(user) {
  const { secret, expiresIn } = getJwtConfig();
  return jwt.sign(
    {
      role: user.role,
    },
    secret,
    {
      algorithm: 'HS256',
      subject: String(user.id),
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      expiresIn,
    }
  );
}

function verifyAccessToken(token) {
  const { secret } = getJwtConfig();

  let decoded;
  try {
    decoded = jwt.verify(token, secret, {
      algorithms: ['HS256'],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      throw new AppError('Authentication token has expired.', 401);
    }
    throw new AppError('Invalid authentication token.', 401);
  }

  const userId = Number(decoded.sub);
  if (!Number.isInteger(userId) || userId <= 0 || !ALLOWED_ROLES.has(decoded.role)) {
    throw new AppError('Invalid token claims.', 401);
  }

  return {
    userId,
    role: decoded.role,
    iat: decoded.iat,
    exp: decoded.exp,
  };
}

module.exports = {
  JWT_ISSUER,
  JWT_AUDIENCE,
  signAccessToken,
  verifyAccessToken,
};
