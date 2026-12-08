const prisma = require('../config/prisma');
const AppError = require('../utils/AppError');
const { verifyAccessToken } = require('../utils/jwt');

async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || typeof authHeader !== 'string') {
      throw new AppError('Authentication token is required.', 401);
    }

    const parts = authHeader.trim().split(/\s+/);
    if (parts.length !== 2 || parts[0] !== 'Bearer' || !parts[1]) {
      throw new AppError('Invalid authorization header format.', 401);
    }

    const payload = verifyAccessToken(parts[1]);

    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        deletedAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!user) {
      throw new AppError('User account no longer exists.', 401);
    }

    if (user.deletedAt) {
      throw new AppError('Account has been removed. Please contact an administrator.', 403);
    }

    if (!user.isActive) {
      throw new AppError('Account is deactivated. Please contact an administrator.', 403);
    }

    // Prevent stale or tampered role claims from escalating privileges
    if (payload.role !== user.role) {
      throw new AppError('Token role mismatch. Please log in again.', 401);
    }

    const { deletedAt, ...safeUser } = user;
    req.user = safeUser;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = {
  authenticate,
};
