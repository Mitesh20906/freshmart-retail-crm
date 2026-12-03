const bcrypt = require('bcrypt');
const prisma = require('../config/prisma');
const AppError = require('../utils/AppError');
const { USER_SAFE_SELECT } = require('./auth.service');

const BCRYPT_ROUNDS = 10;

async function listUsers(filters = {}) {
  const where = {};

  if (filters.role !== undefined) {
    where.role = filters.role;
  }

  if (filters.isActive !== undefined) {
    where.isActive = filters.isActive;
  }

  return prisma.user.findMany({
    where,
    select: USER_SAFE_SELECT,
    orderBy: { id: 'asc' },
  });
}

async function createUser({ name, email, password, role }) {
  const normalizedEmail = email.trim().toLowerCase();

  const existing = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true },
  });

  if (existing) {
    throw new AppError('A staff account with this email already exists.', 409);
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  try {
    return await prisma.user.create({
      data: {
        name: name.trim(),
        email: normalizedEmail,
        passwordHash,
        role,
        isActive: true,
      },
      select: USER_SAFE_SELECT,
    });
  } catch (err) {
    if (err && err.code === 'P2002') {
      throw new AppError('A staff account with this email already exists.', 409);
    }
    throw err;
  }
}

async function updateUser(targetUserId, updates, actingAdminId) {
  const existing = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: { id: true, role: true, isActive: true },
  });

  if (!existing) {
    throw new AppError('Staff account not found.', 404);
  }

  if (targetUserId === actingAdminId) {
    if (updates.isActive === false) {
      throw new AppError('Administrators cannot deactivate their own account.', 400);
    }
    if (updates.role && updates.role !== 'ADMIN') {
      throw new AppError('Administrators cannot demote their own account.', 400);
    }
  }

  const data = {};
  if (updates.name !== undefined) data.name = updates.name.trim();
  if (updates.role !== undefined) data.role = updates.role;
  if (updates.isActive !== undefined) data.isActive = updates.isActive;

  return prisma.user.update({
    where: { id: targetUserId },
    data,
    select: USER_SAFE_SELECT,
  });
}

module.exports = {
  listUsers,
  createUser,
  updateUser,
};
