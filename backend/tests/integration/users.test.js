const bcrypt = require('bcrypt');
const request = require('supertest');
const app = require('../../src/app');
const { signAccessToken } = require('../../src/utils/jwt');
const {
  prisma,
  resetTestDatabase,
  createTestUsers,
} = require('../setup');

describe('Integration: Admin Staff Management & RBAC', () => {
  let admin;
  let staff;
  let adminToken;
  let staffToken;

  beforeEach(async () => {
    await resetTestDatabase();
    ({ admin, staff } = await createTestUsers());
    adminToken = signAccessToken(admin);
    staffToken = signAccessToken(staff);
  });

  afterAll(async () => {
    await resetTestDatabase();
    await prisma.$disconnect();
  });

  test('Unauthenticated requests to /api/users return HTTP 401', async () => {
    const res = await request(app).get('/api/users');
    expect(res.status).toBe(401);
  });

  test('Sales Staff cannot list, create, or update staff accounts (HTTP 403)', async () => {
    const listRes = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(listRes.status).toBe(403);

    const createRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        name: 'Blocked User',
        email: 'blocked@test.freshmart.local',
        password: 'Password123!',
        role: 'SALES_STAFF',
      });
    expect(createRes.status).toBe(403);

    const updateRes = await request(app)
      .patch(`/api/users/${staff.id}`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ role: 'ADMIN' });
    expect(updateRes.status).toBe(403);
  });

  test('Admin lists staff accounts with filters and without passwordHash', async () => {
    const allRes = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(allRes.status).toBe(200);
    expect(allRes.body.data.users).toHaveLength(3);
    expect(JSON.stringify(allRes.body)).not.toContain('passwordHash');

    const activeStaffRes = await request(app)
      .get('/api/users?role=SALES_STAFF&isActive=true')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(activeStaffRes.status).toBe(200);
    expect(activeStaffRes.body.data.users).toHaveLength(1);
    expect(activeStaffRes.body.data.users[0].email).toBe(staff.email);
  });

  test('Admin creates a new staff user with bcrypt-hashed password and rejects duplicate email', async () => {
    const createRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Priya Staff',
        email: '  Priya.New@Test.FreshMart.Local ',
        password: 'NewStaff!Pass2026',
        role: 'SALES_STAFF',
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.user.email).toBe('priya.new@test.freshmart.local');
    expect(createRes.body.data.user.passwordHash).toBeUndefined();

    // Verify password was stored hashed with bcrypt in DB
    const dbUser = await prisma.user.findUnique({
      where: { id: createRes.body.data.user.id },
    });
    expect(dbUser.passwordHash.startsWith('$2b$')).toBe(true);
    expect(await bcrypt.compare('NewStaff!Pass2026', dbUser.passwordHash)).toBe(true);

    // Duplicate email rejected with 409
    const dupRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Duplicate Email',
        email: 'PRIYA.NEW@test.freshmart.local',
        password: 'AnotherPassword123!',
        role: 'SALES_STAFF',
      });

    expect(dupRes.status).toBe(409);
  });

  test('Admin updates staff user and cannot deactivate or demote self', async () => {
    const updateRes = await request(app)
      .patch(`/api/users/${staff.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Updated Staff Name', isActive: false });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.user.name).toBe('Updated Staff Name');
    expect(updateRes.body.data.user.isActive).toBe(false);
    expect(updateRes.body.data.user.passwordHash).toBeUndefined();

    const selfDeactivate = await request(app)
      .patch(`/api/users/${admin.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });
    expect(selfDeactivate.status).toBe(400);

    const selfDemote = await request(app)
      .patch(`/api/users/${admin.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'SALES_STAFF' });
    expect(selfDemote.status).toBe(400);

    const notFound = await request(app)
      .patch('/api/users/999999')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Ghost' });
    expect(notFound.status).toBe(404);
  });
});
