const request = require('supertest');
const { prisma, resetTestDatabase } = require('../setup');

describe('Integration: Login Rate Limiting', () => {
  const originalMax = process.env.LOGIN_RATE_LIMIT_MAX;

  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    if (originalMax === undefined) {
      delete process.env.LOGIN_RATE_LIMIT_MAX;
    } else {
      process.env.LOGIN_RATE_LIMIT_MAX = originalMax;
    }
    await resetTestDatabase();
    await prisma.$disconnect();
  });

  test('POST /api/auth/login enforces rate limit and returns HTTP 429', async () => {
    jest.resetModules();
    process.env.LOGIN_RATE_LIMIT_MAX = '5';
    const isolatedApp = require('../../src/app');

    for (let i = 0; i < 5; i += 1) {
      const res = await request(isolatedApp).post('/api/auth/login').send({
        email: 'ratelimit@test.freshmart.local',
        password: 'WrongPassword123!',
      });
      expect(res.status).toBe(401);
    }

    const blockedRes = await request(isolatedApp).post('/api/auth/login').send({
      email: 'ratelimit@test.freshmart.local',
      password: 'WrongPassword123!',
    });

    expect(blockedRes.status).toBe(429);
    expect(blockedRes.body.success).toBe(false);
    expect(blockedRes.body.message).toMatch(/Too many login attempts/i);
  });
});
