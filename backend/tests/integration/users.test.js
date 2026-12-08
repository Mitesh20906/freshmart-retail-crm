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

  test('Newly created Sales Staff and Admin accounts log in cleanly and enforce status/role updates', async () => {
    // 1. Create a new Sales Staff user
    const createStaff = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Kiran Sales',
        email: '  KIRAN.SALES@test.freshmart.local ',
        password: 'KiranStaff!Pass2026',
        role: 'SALES_STAFF',
      });
    expect(createStaff.status).toBe(201);
    const staffId = createStaff.body.data.user.id;

    // 2. Create a new Admin user
    const createAdmin = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Meera Admin',
        email: 'meera.admin@test.freshmart.local',
        password: 'MeeraAdmin!Pass2026',
        role: 'ADMIN',
      });
    expect(createAdmin.status).toBe(201);

    // 3. Both newly created accounts log in using exact created credentials
    const staffLogin = await request(app).post('/api/auth/login').send({
      email: 'kiran.sales@test.freshmart.local',
      password: 'KiranStaff!Pass2026',
    });
    expect(staffLogin.status).toBe(200);
    expect(staffLogin.body.data.user.role).toBe('SALES_STAFF');
    const kiranToken = staffLogin.body.data.token;

    const adminLogin2 = await request(app).post('/api/auth/login').send({
      email: 'meera.admin@test.freshmart.local',
      password: 'MeeraAdmin!Pass2026',
    });
    expect(adminLogin2.status).toBe(200);
    expect(adminLogin2.body.data.user.role).toBe('ADMIN');

    // Verify new Admin can list staff users
    const adminListRes = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${adminLogin2.body.data.token}`);
    expect(adminListRes.status).toBe(200);

    // 4. Wrong password rejected
    const badPw = await request(app).post('/api/auth/login').send({
      email: 'kiran.sales@test.freshmart.local',
      password: 'WrongPassword!123',
    });
    expect(badPw.status).toBe(401);

    // 5. Deactivate invalidates existing token & blocks login; Reactivate restores login
    await request(app)
      .patch(`/api/users/${staffId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });

    const blockedMe = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${kiranToken}`);
    expect(blockedMe.status).toBe(403);

    const blockedLogin = await request(app).post('/api/auth/login').send({
      email: 'kiran.sales@test.freshmart.local',
      password: 'KiranStaff!Pass2026',
    });
    expect(blockedLogin.status).toBe(403);

    await request(app)
      .patch(`/api/users/${staffId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: true });

    // 6. Role change invalidates previous token and grants new role on next login
    await request(app)
      .patch(`/api/users/${staffId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'ADMIN' });

    const staleRoleToken = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${kiranToken}`);
    expect(staleRoleToken.status).toBe(401);

    const promotedLogin = await request(app).post('/api/auth/login').send({
      email: 'kiran.sales@test.freshmart.local',
      password: 'KiranStaff!Pass2026',
    });
    expect(promotedLogin.status).toBe(200);
    expect(promotedLogin.body.data.user.role).toBe('ADMIN');

    const promotedUsersAccess = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${promotedLogin.body.data.token}`);
    expect(promotedUsersAccess.status).toBe(200);
  });
});
