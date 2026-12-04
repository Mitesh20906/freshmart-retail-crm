const request = require('supertest');
const app = require('../../src/app');
const { prisma, resetTestDatabase } = require('../setup');

describe('Integration: Public Enquiries, Deduplication & Concurrency', () => {
  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await resetTestDatabase();
    await prisma.$disconnect();
  });

  test('Creates a new unassigned lead, enquiry, and initial NEW stage history with privacy-safe response', async () => {
    const res = await request(app).post('/api/public/enquiries').send({
      fullName: 'Priya Sharma',
      phone: '+91 98765-43210',
      email: 'Priya.Sharma@Example.com',
      message: 'Interested in weekly organic vegetable box delivery.',
      // Client attempts to spoof source/stage/assignee — must be ignored
      source: 'WHATSAPP',
      currentStage: 'WON',
      assignedToId: 1,
    });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      success: true,
      message: 'Thank you! Your enquiry has been received. Our team will contact you soon.',
    });
    // Must not reveal leadId, duplicate status, or internal details
    expect(JSON.stringify(res.body)).not.toContain('leadId');
    expect(JSON.stringify(res.body)).not.toContain('isDuplicate');

    const leads = await prisma.lead.findMany({
      include: { enquiries: true, stageHistory: true },
    });
    expect(leads).toHaveLength(1);
    expect(leads[0].normalizedPhone).toBe('919876543210');
    expect(leads[0].normalizedEmail).toBe('priya.sharma@example.com');
    expect(leads[0].primarySource).toBe('WEBSITE');
    expect(leads[0].currentStage).toBe('NEW');
    expect(leads[0].assignedToId).toBeNull();
    expect(leads[0].enquiries).toHaveLength(1);
    expect(leads[0].enquiries[0].source).toBe('WEBSITE');
    expect(leads[0].stageHistory).toHaveLength(1);
    expect(leads[0].stageHistory[0].fromStage).toBeNull();
    expect(leads[0].stageHistory[0].toStage).toBe('NEW');
  });

  test('Rejects missing or invalid contact identifiers with HTTP 400', async () => {
    const missingContact = await request(app).post('/api/public/enquiries').send({
      fullName: 'No Contact',
      message: 'Hello store',
    });
    expect(missingContact.status).toBe(400);

    const badPhone = await request(app).post('/api/public/enquiries').send({
      fullName: 'Bad Phone',
      phone: '123',
      message: 'Hello store',
    });
    expect(badPhone.status).toBe(400);

    const badEmail = await request(app).post('/api/public/enquiries').send({
      fullName: 'Bad Email',
      email: 'bad-email',
      message: 'Hello store',
    });
    expect(badEmail.status).toBe(400);
  });

  test('Deduplicates repeat phone, repeat email, and both matching the same lead without revealing existence', async () => {
    // 1. Initial enquiry with formatted phone & email
    const r1 = await request(app).post('/api/public/enquiries').send({
      fullName: 'Ramesh Patel',
      phone: '9811223344',
      email: 'ramesh@example.com',
      message: 'Enquiry 1: Rice bulk order.',
    });
    expect(r1.status).toBe(201);

    // 2. Duplicate by normalized phone only (different formatting, new name/message)
    const r2 = await request(app).post('/api/public/enquiries').send({
      fullName: 'Ramesh P.',
      phone: '098112-23344',
      message: 'Enquiry 2: Cooking oil price check.',
    });
    expect(r2.status).toBe(201);
    expect(r2.body.message).toBe(r1.body.message);

    // 3. Duplicate by normalized email only (uppercase)
    const r3 = await request(app).post('/api/public/enquiries').send({
      fullName: 'Ramesh Patel',
      email: 'RAMESH@EXAMPLE.COM',
      message: 'Enquiry 3: Delivery date follow-up.',
    });
    expect(r3.status).toBe(201);

    // 4. Both identifiers matching the same lead
    const r4 = await request(app).post('/api/public/enquiries').send({
      fullName: 'Ramesh Patel',
      phone: '+91 98112 23344',
      email: 'ramesh@example.com',
      message: 'Enquiry 4: Confirming order.',
    });
    expect(r4.status).toBe(201);

    const leads = await prisma.lead.findMany({ include: { enquiries: true } });
    expect(leads).toHaveLength(1);
    // Original name preserved (no silent overwrite)
    expect(leads[0].fullName).toBe('Ramesh Patel');
    expect(leads[0].enquiries).toHaveLength(4);
  });

  test('Cross-lead conflict (phone matches Lead A, email matches Lead B) rejects with 409 without merging or exposing PII', async () => {
    await request(app).post('/api/public/enquiries').send({
      fullName: 'Lead Alpha',
      phone: '9876500001',
      message: 'Alpha enquiry',
    });

    await request(app).post('/api/public/enquiries').send({
      fullName: 'Lead Beta',
      email: 'beta@example.com',
      message: 'Beta enquiry',
    });

    const conflictRes = await request(app).post('/api/public/enquiries').send({
      fullName: 'Conflicting Submission',
      phone: '9876500001',
      email: 'beta@example.com',
      message: 'Should not merge',
    });

    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.success).toBe(false);
    expect(conflictRes.body.code).toBe('LEAD_CONTACT_CONFLICT');
    // Zero customer PII exposed
    expect(JSON.stringify(conflictRes.body)).not.toContain('Lead Alpha');
    expect(JSON.stringify(conflictRes.body)).not.toContain('Lead Beta');
    expect(JSON.stringify(conflictRes.body)).not.toContain('9876500001');
    expect(JSON.stringify(conflictRes.body)).not.toContain('beta@example.com');

    // Both leads untouched with 1 enquiry each
    const leads = await prisma.lead.findMany({
      include: { enquiries: true },
      orderBy: { id: 'asc' },
    });
    expect(leads).toHaveLength(2);
    expect(leads[0].enquiries).toHaveLength(1);
    expect(leads[1].enquiries).toHaveLength(1);
  });

  test('Concurrent duplicate submissions create exactly 1 lead and preserve all enquiries', async () => {
    const payloads = Array.from({ length: 5 }, (_, idx) => ({
      fullName: 'Concurrent Shopper',
      phone: '+91 98999-11223',
      email: 'concurrent@example.com',
      message: `Concurrent message #${idx + 1}`,
    }));

    const responses = await Promise.all(
      payloads.map((body) => request(app).post('/api/public/enquiries').send(body))
    );

    for (const res of responses) {
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
    }

    const leads = await prisma.lead.findMany({
      include: { enquiries: true, stageHistory: true },
    });
    expect(leads).toHaveLength(1);
    expect(leads[0].enquiries).toHaveLength(5);
    expect(leads[0].stageHistory).toHaveLength(1);
  });

  test('Public duplicate submission cannot modify or inject missing contact identifiers on an existing lead', async () => {
    await request(app).post('/api/public/enquiries').send({
      fullName: 'Original Phone Only',
      phone: '9844400001',
      message: 'Initial enquiry without email',
    });

    const dupRes = await request(app).post('/api/public/enquiries').send({
      fullName: 'Attacker Overwrite Name',
      phone: '9844400001',
      email: 'injected@evil.example.com',
      message: 'Attempting to inject email onto existing lead',
    });
    expect(dupRes.status).toBe(201);

    const lead = await prisma.lead.findUnique({
      where: { normalizedPhone: '919844400001' },
      include: { enquiries: true },
    });
    expect(lead.fullName).toBe('Original Phone Only');
    expect(lead.email).toBeNull();
    expect(lead.normalizedEmail).toBeNull();
    expect(lead.enquiries).toHaveLength(2);
  });
});
