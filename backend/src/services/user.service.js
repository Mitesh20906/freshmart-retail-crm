const bcrypt = require('bcrypt');
const prisma = require('../config/prisma');
const AppError = require('../utils/AppError');
const { USER_SAFE_SELECT } = require('./auth.service');

const BCRYPT_ROUNDS = 10;

async function listUsers(filters = {}) {
  const where = {
    deletedAt: null,
  };

  if (filters.role !== undefined) {
    where.role = filters.role;
  }

  if (filters.isActive !== undefined) {
    where.isActive = filters.isActive;
  }

  return prisma.user.findMany({
    where,
    select: {
      ...USER_SAFE_SELECT,
      _count: {
        select: {
          assignedLeads: true,
        },
      },
    },
    orderBy: { id: 'asc' },
  });
}

async function createUser({ name, email, password, role }) {
  const normalizedEmail = email.trim().toLowerCase();

  const existing = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true, deletedAt: true },
  });

  if (existing) {
    if (existing.deletedAt) {
      throw new AppError(
        'This email address belongs to a removed staff account and cannot be reused.',
        409
      );
    }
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
  return prisma.$transaction(async (tx) => {
    // Serialize concurrent Admin status/role changes to protect the last active Admin
    await tx.$queryRaw`
      SELECT id
      FROM "users"
      WHERE role = 'ADMIN' AND deleted_at IS NULL
      FOR UPDATE
    `;

    const lockedTargets = await tx.$queryRaw`
      SELECT id, role, is_active AS "isActive", deleted_at AS "deletedAt"
      FROM "users"
      WHERE id = ${targetUserId}
      FOR UPDATE
    `;
    const existing = lockedTargets[0];

    if (!existing) {
      throw new AppError('Staff account not found.', 404);
    }

    if (existing.deletedAt) {
      throw new AppError('Removed staff accounts cannot be updated or reactivated.', 409);
    }

    if (targetUserId === actingAdminId) {
      if (updates.isActive === false) {
        throw new AppError('Administrators cannot deactivate their own account.', 400);
      }
      if (updates.role && updates.role !== 'ADMIN') {
        throw new AppError('Administrators cannot demote their own account.', 400);
      }
    }

    const willDisableOrDemoteAdmin =
      existing.role === 'ADMIN' &&
      existing.isActive &&
      (updates.isActive === false || (updates.role && updates.role !== 'ADMIN'));

    if (willDisableOrDemoteAdmin) {
      const remainingActiveAdmins = await tx.user.count({
        where: {
          role: 'ADMIN',
          isActive: true,
          deletedAt: null,
          id: { not: targetUserId },
        },
      });
      if (remainingActiveAdmins < 1) {
        throw new AppError(
          'Cannot deactivate or demote the last active administrator account.',
          400
        );
      }
    }

    const data = {};
    if (updates.name !== undefined) data.name = updates.name.trim();
    if (updates.role !== undefined) data.role = updates.role;
    if (updates.isActive !== undefined) data.isActive = updates.isActive;

    return tx.user.update({
      where: { id: targetUserId },
      data,
      select: USER_SAFE_SELECT,
    });
  });
}

async function removeUser(targetUserId, actingAdminId) {
  return prisma.$transaction(async (tx) => {
    // Serialize concurrent Admin removals and deactivation/demotion checks
    await tx.$queryRaw`
      SELECT id
      FROM "users"
      WHERE role = 'ADMIN' AND deleted_at IS NULL
      FOR UPDATE
    `;

    const lockedTargets = await tx.$queryRaw`
      SELECT id, name, email, role, is_active AS "isActive", deleted_at AS "deletedAt"
      FROM "users"
      WHERE id = ${targetUserId}
      FOR UPDATE
    `;
    const existing = lockedTargets[0];

    if (!existing) {
      throw new AppError('Staff account not found.', 404);
    }

    if (existing.deletedAt) {
      throw new AppError('Staff account has already been removed.', 404);
    }

    if (targetUserId === actingAdminId) {
      throw new AppError('Administrators cannot remove their own account.', 400);
    }

    if (existing.role === 'ADMIN' && existing.isActive) {
      const remainingActiveAdmins = await tx.user.count({
        where: {
          role: 'ADMIN',
          isActive: true,
          deletedAt: null,
          id: { not: targetUserId },
        },
      });
      if (remainingActiveAdmins < 1) {
        throw new AppError('Cannot remove the last active administrator account.', 400);
      }
    }

    const unassigned = await tx.lead.updateMany({
      where: { assignedToId: targetUserId },
      data: { assignedToId: null },
    });

    const removedUser = await tx.user.update({
      where: { id: targetUserId },
      data: {
        isActive: false,
        deletedAt: new Date(),
        deletedById: actingAdminId,
      },
      select: {
        ...USER_SAFE_SELECT,
        deletedAt: true,
        deletedById: true,
      },
    });

    return {
      user: removedUser,
      unassignedLeadCount: unassigned.count,
    };
  });
}

module.exports = {
  listUsers,
  createUser,
  updateUser,
  removeUser,
};
