const bcrypt = require('bcrypt');
const prisma = require('../src/config/prisma');

const TEST_ADMIN_PASSWORD = 'TestAdmin!Pass2026';
const TEST_STAFF_PASSWORD = 'TestStaff!Pass2026';

async function assertTestDatabase() {
  const rows = await prisma.$queryRaw`SELECT current_database() AS db_name`;
  const currentDb = rows[0] && rows[0].db_name;
  if (currentDb !== 'retail_crm_test') {
    throw new Error(
      `Test DB guard triggered: expected "retail_crm_test", got "${currentDb}".`
    );
  }
}

async function resetTestDatabase() {
  await assertTestDatabase();
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "notifications", "lead_stage_history", "enquiries", "leads", "users" RESTART IDENTITY CASCADE'
  );
}

async function createTestUsers() {
  await assertTestDatabase();

  const [adminHash, staffHash] = await Promise.all([
    bcrypt.hash(TEST_ADMIN_PASSWORD, 10),
    bcrypt.hash(TEST_STAFF_PASSWORD, 10),
  ]);

  const admin = await prisma.user.create({
    data: {
      name: 'Test Admin',
      email: 'admin@test.freshmart.local',
      passwordHash: adminHash,
      role: 'ADMIN',
      isActive: true,
    },
  });

  const staff = await prisma.user.create({
    data: {
      name: 'Test Sales Staff',
      email: 'staff@test.freshmart.local',
      passwordHash: staffHash,
      role: 'SALES_STAFF',
      isActive: true,
    },
  });

  const inactiveStaff = await prisma.user.create({
    data: {
      name: 'Inactive Sales Staff',
      email: 'inactive@test.freshmart.local',
      passwordHash: staffHash,
      role: 'SALES_STAFF',
      isActive: false,
    },
  });

  return { admin, staff, inactiveStaff };
}

module.exports = {
  prisma,
  TEST_ADMIN_PASSWORD,
  TEST_STAFF_PASSWORD,
  assertTestDatabase,
  resetTestDatabase,
  createTestUsers,
};
