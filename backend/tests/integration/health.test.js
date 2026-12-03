const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const request = require('supertest');
const { PrismaClient } = require('@prisma/client');
const app = require('../../src/app');
const { prisma, assertTestDatabase, resetTestDatabase } = require('../setup');

describe('Integration: Health APIs & Dev/Test DB Isolation', () => {
  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await resetTestDatabase();
    await prisma.$disconnect();
  });

  test('GET /api/health returns HTTP 200', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
  });

  test('GET /api/health/db verifies PostgreSQL connectivity and returns HTTP 200', async () => {
    const res = await request(app).get('/api/health/db');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.database).toBe('connected');
  });

  test('Tests execute against retail_crm_test without altering retail_crm_dev seed data', async () => {
    await assertTestDatabase();
    const testUserCount = await prisma.user.count();
    expect(testUserCount).toBe(0);

    const devEnv = dotenv.parse(
      fs.readFileSync(path.resolve(__dirname, '../../.env'), 'utf8')
    );
    const devClient = new PrismaClient({
      datasources: { db: { url: devEnv.DATABASE_URL } },
    });

    try {
      const [{ db_name }] = await devClient.$queryRaw`SELECT current_database() AS db_name`;
      expect(db_name).toBe('retail_crm_dev');

      const [users, leads, enquiries, history] = await Promise.all([
        devClient.user.count(),
        devClient.lead.count(),
        devClient.enquiry.count(),
        devClient.leadStageHistory.count(),
      ]);

      expect({ users, leads, enquiries, history }).toEqual({
        users: 3,
        leads: 5,
        enquiries: 7,
        history: 15,
      });
    } finally {
      await devClient.$disconnect();
    }
  });
});
