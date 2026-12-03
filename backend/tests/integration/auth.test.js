const jwt = require('jsonwebtoken');
const request = require('supertest');
const app = require('../../src/app');
const { JWT_ISSUER, JWT_AUDIENCE, signAccessToken } = require('../../src/utils/jwt');
const {
  prisma,
  TEST_ADMIN_PASSWORD,
  TEST_STAFF_PASSWORD,
  resetTestDatabase,
  createTestUsers,
} = require('../setup');

describe('Integration: Authentication & RBAC Protection', () => {
  let admin;
  let staff;
  let inactiveStaff;

  beforeEach(async () => {
    await resetTestDatabase();
    ({ admin, staff, inactiveStaff } = await createTestUsers());
  });

  afterAll(async () => {
    await resetTestDatabase();
    await prisma.$disconnect();
  });

  test('Admin logs in successfully (email normalized) and passwordHash is never returned', async () => {
    const res = await request(app).post('/api/auth/login').send({
      email: '  ADMIN@TEST.FRESHMART.LOCAL ',
      password: TEST_ADMIN_PASSWORD,
    });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(typeof res.body.data.token).toBe('string');
    expect(res.body.data.user.email).toBe('admin@test.freshmart.local');
    expect(res.body.data.user.role).toBe('ADMIN');
    expect(res.body.data.user.passwordHash).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');
  });

  test('Sales Staff logs in successfully and receives SALES_STAFF JWT', async () => {
    const res = await request(app).post('/api/auth/login').send({
      email: staff.email,
      password: TEST_STAFF_PASSWORD,
    });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.role).toBe('SALES_STAFF');
    expect(res.body.data.user.passwordHash).toBeUndefined();
  });

  test('Wrong password and unknown email both return identical generic HTTP 401 message', async () => {
    const wrongPwRes = await request(app).post('/api/auth/login').send({
      email: admin.email,
      password: 'WrongPassword!123',
    });

    const unknownEmailRes = await request(app).post('/api/auth/login').send({
      email: 'nobody@test.freshmart.local',
      password: TEST_ADMIN_PASSWORD,
    });

    expect(wrongPwRes.status).toBe(401);
    expect(unknownEmailRes.status).toBe(401);
    expect(wrongPwRes.body.message).toBe('Invalid email or password.');
    expect(unknownEmailRes.body.message).toBe('Invalid email or password.');
  });

  test('Invalid login input returns HTTP 400 validation errors', async () => {
    const res = await request(app).post('/api/auth/login').send({
      email: 'not-an-email',
      password: '',
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(Array.isArray(res.body.errors)).toBe(true);
    expect(res.body.errors.length).toBeGreaterThanOrEqual(2);
  });

  test('Inactive account login is rejected with HTTP 403', async () => {
    const res = await request(app).post('/api/auth/login').send({
      email: inactiveStaff.email,
      password: TEST_STAFF_PASSWORD,
    });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
  });

  test('Public registration route is not available', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Stranger',
      email: 'stranger@example.com',
      password: 'Password123!',
    });

    expect(res.status).toBe(404);
  });

  test('GET /api/auth/me returns authenticated profile without passwordHash', async () => {
    const token = signAccessToken(staff);
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.user.id).toBe(staff.id);
    expect(res.body.data.user.email).toBe(staff.email);
    expect(res.body.data.user.role).toBe('SALES_STAFF');
    expect(res.body.data.user.passwordHash).toBeUndefined();
  });

  test('GET /api/auth/me rejects missing, malformed, invalid, and expired tokens with HTTP 401', async () => {
    const noHeader = await request(app).get('/api/auth/me');
    expect(noHeader.status).toBe(401);

    const badFormat = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Token abc123');
    expect(badFormat.status).toBe(401);

    const invalidToken = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer invalid.jwt.token');
    expect(invalidToken.status).toBe(401);

    const expiredToken = jwt.sign({ role: 'ADMIN' }, process.env.JWT_SECRET, {
      algorithm: 'HS256',
      subject: String(admin.id),
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      expiresIn: -5,
    });
    const expiredRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${expiredToken}`);
    expect(expiredRes.status).toBe(401);
  });

  test('Role tampering and stale privilege escalation tokens are rejected', async () => {
    // Case 1: Tampered payload signature (modified role in JWT without valid signature)
    const staffToken = signAccessToken(staff);
    const [header, , signature] = staffToken.split('.');
    const forgedPayload = Buffer.from(
      JSON.stringify({
        role: 'ADMIN',
        sub: String(staff.id),
        iss: JWT_ISSUER,
        aud: JWT_AUDIENCE,
      })
    ).toString('base64url');
    const tamperedToken = `${header}.${forgedPayload}.${signature}`;

    const tamperedRes = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${tamperedToken}`);
    expect(tamperedRes.status).toBe(401);

    // Case 2: Token minted with ADMIN claim before user was demoted in DB to SALES_STAFF
    const staleElevatedToken = jwt.sign({ role: 'ADMIN' }, process.env.JWT_SECRET, {
      algorithm: 'HS256',
      subject: String(staff.id),
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      expiresIn: '1h',
    });

    const staleRes = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${staleElevatedToken}`);
    expect(staleRes.status).toBe(401);
  });

  test('Deactivated user cannot use previously issued JWT token', async () => {
    const token = signAccessToken(staff);
    await prisma.user.update({
      where: { id: staff.id },
      data: { isActive: false },
    });

    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
  });
});
