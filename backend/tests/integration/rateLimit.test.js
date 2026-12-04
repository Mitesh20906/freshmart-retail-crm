const request = require('supertest');
const { prisma, resetTestDatabase } = require('../setup');

describe('Integration: Rate Limiting (Login & Public Enquiries)', () => {
  const originalLoginMax = process.env.LOGIN_RATE_LIMIT_MAX;
  const originalPublicMax = process.env.PUBLIC_ENQUIRY_RATE_LIMIT_MAX;

  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    if (originalLoginMax === undefined) {
      delete process.env.LOGIN_RATE_LIMIT_MAX;
    } else {
      process.env.LOGIN_RATE_LIMIT_MAX = originalLoginMax;
    }

    if (originalPublicMax === undefined) {
      delete process.env.PUBLIC_ENQUIRY_RATE_LIMIT_MAX;
    } else {
      process.env.PUBLIC_ENQUIRY_RATE_LIMIT_MAX = originalPublicMax;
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

  test('POST /api/public/enquiries enforces rate limit and returns HTTP 429', async () => {
    jest.resetModules();
    process.env.PUBLIC_ENQUIRY_RATE_LIMIT_MAX = '5';
    const isolatedApp = require('../../src/app');

    for (let i = 0; i < 5; i += 1) {
      const res = await request(isolatedApp).post('/api/public/enquiries').send({
        fullName: `Rate Shopper ${i}`,
        phone: `980001110${i}`,
        message: 'Checking public rate limit',
      });
      expect(res.status).toBe(201);
    }

    const blockedRes = await request(isolatedApp).post('/api/public/enquiries').send({
      fullName: 'Rate Shopper Blocked',
      phone: '9800011199',
      message: 'Should be rate limited',
    });

    expect(blockedRes.status).toBe(429);
    expect(blockedRes.body.success).toBe(false);
    expect(blockedRes.body.message).toMatch(/Too many enquiry submissions/i);
  });
});
