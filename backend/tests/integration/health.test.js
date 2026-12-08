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

  test('GET /api/health returns HTTP 200 and security headers', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(res.headers['permissions-policy']).toBe('camera=(), microphone=(), geolocation=()');
    expect(res.headers['cross-origin-resource-policy']).toBe('same-site');
  });

  test('GET /api/health/db verifies PostgreSQL connectivity and returns HTTP 200', async () => {
    const res = await request(app).get('/api/health/db');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.database).toBe('connected');
  });

  test('Tests execute against retail_crm_test without altering retail_crm_dev records', async () => {
    await assertTestDatabase();
    const initialTestUsers = await prisma.user.count();
    expect(initialTestUsers).toBe(0);

    const devEnv = dotenv.parse(
      fs.readFileSync(path.resolve(__dirname, '../../.env'), 'utf8')
    );
    const devClient = new PrismaClient({
      datasources: { db: { url: devEnv.DATABASE_URL } },
    });

    async function readSnapshot(client) {
      const [{ db_name }] = await client.$queryRaw`SELECT current_database() AS db_name`;
      const [users, leads, enquiries, history, userIds, leadIds] = await Promise.all([
        client.user.count(),
        client.lead.count(),
        client.enquiry.count(),
        client.leadStageHistory.count(),
        client.user.findMany({ select: { id: true, isActive: true }, orderBy: { id: 'asc' } }),
        client.lead.findMany({ select: { id: true, assignedToId: true }, orderBy: { id: 'asc' } }),
      ]);
      return { db_name, users, leads, enquiries, history, userIds, leadIds };
    }

    try {
      const beforeDevSnapshot = await readSnapshot(devClient);
      expect(beforeDevSnapshot.db_name).toBe('retail_crm_dev');
      expect(beforeDevSnapshot.users).toBeGreaterThanOrEqual(3);
      expect(beforeDevSnapshot.leads).toBeGreaterThanOrEqual(5);
      expect(beforeDevSnapshot.enquiries).toBeGreaterThanOrEqual(7);
      expect(beforeDevSnapshot.history).toBeGreaterThanOrEqual(15);

      // Write and reset records exclusively inside retail_crm_test
      const testLead = await prisma.lead.create({
        data: {
          fullName: 'Isolation Guard Test',
          phone: '+919999988888',
          normalizedPhone: '919999988888',
          primarySource: 'WEBSITE',
          currentStage: 'NEW',
        },
      });
      expect(await prisma.lead.count()).toBe(1);
      expect(testLead.id).toBeGreaterThan(0);

      await resetTestDatabase();
      expect(await prisma.lead.count()).toBe(0);

      const afterDevSnapshot = await readSnapshot(devClient);
      expect(afterDevSnapshot).toEqual(beforeDevSnapshot);
    } finally {
      await devClient.$disconnect();
    }
  });
});
