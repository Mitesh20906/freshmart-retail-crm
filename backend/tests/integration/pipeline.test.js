const bcrypt = require('bcrypt');
const request = require('supertest');
const app = require('../../src/app');
const leadService = require('../../src/services/lead.service');
const { signAccessToken } = require('../../src/utils/jwt');
const {
  prisma,
  TEST_STAFF_PASSWORD,
  resetTestDatabase,
  createTestUsers,
} = require('../setup');

describe('Integration: Sales Pipeline & Stage History', () => {
  let admin;
  let staff1;
  let staff2;
  let adminToken;
  let staff1Token;
  let staff2Token;

  beforeEach(async () => {
    await resetTestDatabase();
    ({ admin, staff: staff1 } = await createTestUsers());

    const staff2Hash = await bcrypt.hash(TEST_STAFF_PASSWORD, 10);
    staff2 = await prisma.user.create({
      data: {
        name: 'Second Sales Staff',
        email: 'staff2@test.freshmart.local',
        passwordHash: staff2Hash,
        role: 'SALES_STAFF',
        isActive: true,
      },
    });

    adminToken = signAccessToken(admin);
    staff1Token = signAccessToken(staff1);
    staff2Token = signAccessToken(staff2);
  });

  afterAll(async () => {
    await resetTestDatabase();
    await prisma.$disconnect();
  });

  async function createAssignedLeadForStaff1() {
    const res = await request(app)
      .post('/api/leads')
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({
        fullName: 'Pipeline Customer',
        phone: '9890011223',
        source: 'WHATSAPP',
        message: 'Enquiring about bulk grocery delivery.',
      });
    return res.body.data.lead;
  }

  test('Requires valid JWT authentication on stage update and history endpoints', async () => {
    const lead = await createAssignedLeadForStaff1();

    const noAuthStage = await request(app)
      .patch(`/api/leads/${lead.id}/stage`)
      .send({ stage: 'CONTACTED' });
    expect(noAuthStage.status).toBe(401);

    const badAuthStage = await request(app)
      .patch(`/api/leads/${lead.id}/stage`)
      .set('Authorization', 'Bearer invalid.token.here')
      .send({ stage: 'CONTACTED' });
    expect(badAuthStage.status).toBe(401);

    const noAuthHistory = await request(app).get(`/api/leads/${lead.id}/history`);
    expect(noAuthHistory.status).toBe(401);
  });

  test('Assigned Sales Staff and Admin can progress through valid stages with accurate chronological history', async () => {
    const lead = await createAssignedLeadForStaff1();

    // Staff 1 moves NEW -> CONTACTED with a note
    const step1 = await request(app)
      .patch(`/api/leads/${lead.id}/stage`)
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({ stage: 'CONTACTED', note: '  Called customer to confirm delivery area.  ' });
    expect(step1.status).toBe(200);
    expect(step1.body.data.lead.currentStage).toBe('CONTACTED');
    expect(step1.body.data.historyEntry.fromStage).toBe('NEW');
    expect(step1.body.data.historyEntry.toStage).toBe('CONTACTED');
    expect(step1.body.data.historyEntry.changedById).toBe(staff1.id);
    expect(step1.body.data.historyEntry.note).toBe('Called customer to confirm delivery area.');

    // Staff 1 moves CONTACTED -> INTERESTED -> NEGOTIATION -> LOST -> CONTACTED (reopened)
    const step2 = await request(app)
      .patch(`/api/leads/${lead.id}/stage`)
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({ stage: 'INTERESTED' });
    expect(step2.status).toBe(200);

    const step3 = await request(app)
      .patch(`/api/leads/${lead.id}/stage`)
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({ stage: 'NEGOTIATION', note: 'Quoted bulk discount.' });
    expect(step3.status).toBe(200);

    const step4 = await request(app)
      .patch(`/api/leads/${lead.id}/stage`)
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({ stage: 'LOST', note: 'Customer postponed order.' });
    expect(step4.status).toBe(200);

    // Admin updates LOST -> WON
    const step5 = await request(app)
      .patch(`/api/leads/${lead.id}/stage`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ stage: 'WON', note: 'Admin finalized corporate order.' });
    expect(step5.status).toBe(200);
    expect(step5.body.data.lead.currentStage).toBe('WON');
    expect(step5.body.data.lead.fullName).toBe('Pipeline Customer');
    expect(step5.body.data.lead.normalizedPhone).toBe('919890011223');

    // Retrieve chronological history
    const historyRes = await request(app)
      .get(`/api/leads/${lead.id}/history`)
      .set('Authorization', `Bearer ${staff1Token}`);

    expect(historyRes.status).toBe(200);
    expect(historyRes.body.data.currentStage).toBe('WON');
    const history = historyRes.body.data.history;
    expect(history).toHaveLength(6);

    expect(history.map((h) => [h.fromStage, h.toStage, h.changedById])).toEqual([
      [null, 'NEW', staff1.id],
      ['NEW', 'CONTACTED', staff1.id],
      ['CONTACTED', 'INTERESTED', staff1.id],
      ['INTERESTED', 'NEGOTIATION', staff1.id],
      ['NEGOTIATION', 'LOST', staff1.id],
      ['LOST', 'WON', admin.id],
    ]);
  });

  test('Rejects invalid stage, same-stage transition, invalid note, and nonexistent lead', async () => {
    const lead = await createAssignedLeadForStaff1();

    const invalidStage = await request(app)
      .patch(`/api/leads/${lead.id}/stage`)
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({ stage: 'CLOSED_INVALID' });
    expect(invalidStage.status).toBe(400);

    const sameStage = await request(app)
      .patch(`/api/leads/${lead.id}/stage`)
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({ stage: 'NEW', note: 'No-op update' });
    expect(sameStage.status).toBe(400);

    const invalidNoteType = await request(app)
      .patch(`/api/leads/${lead.id}/stage`)
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({ stage: 'CONTACTED', note: 12345 });
    expect(invalidNoteType.status).toBe(400);

    const tooLongNote = await request(app)
      .patch(`/api/leads/${lead.id}/stage`)
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({ stage: 'CONTACTED', note: 'a'.repeat(501) });
    expect(tooLongNote.status).toBe(400);

    const missingLeadStage = await request(app)
      .patch('/api/leads/999999/stage')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ stage: 'CONTACTED' });
    expect(missingLeadStage.status).toBe(404);

    const missingLeadHistory = await request(app)
      .get('/api/leads/999999/history')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(missingLeadHistory.status).toBe(404);

    // Ensure no extra history rows were created by rejected transitions
    const historyCount = await prisma.leadStageHistory.count({ where: { leadId: lead.id } });
    expect(historyCount).toBe(1);
  });

  test('Rejects unauthorized Sales Staff stage updates and history reads with HTTP 403', async () => {
    const staff1Lead = await createAssignedLeadForStaff1();

    // Public unassigned lead
    await request(app).post('/api/public/enquiries').send({
      fullName: 'Unassigned Public Lead',
      phone: '9890099887',
      message: 'Public enquiry',
    });
    const unassigned = await prisma.lead.findUnique({
      where: { normalizedPhone: '919890099887' },
    });

    // Staff 2 cannot update or view Staff 1's lead stage/history
    const unauthUpdate = await request(app)
      .patch(`/api/leads/${staff1Lead.id}/stage`)
      .set('Authorization', `Bearer ${staff2Token}`)
      .send({ stage: 'CONTACTED' });
    expect(unauthUpdate.status).toBe(403);

    const unauthHistory = await request(app)
      .get(`/api/leads/${staff1Lead.id}/history`)
      .set('Authorization', `Bearer ${staff2Token}`);
    expect(unauthHistory.status).toBe(403);

    // Staff 1 cannot update or view unassigned lead stage/history
    const unassignedUpdate = await request(app)
      .patch(`/api/leads/${unassigned.id}/stage`)
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({ stage: 'CONTACTED' });
    expect(unassignedUpdate.status).toBe(403);

    const unassignedHistory = await request(app)
      .get(`/api/leads/${unassigned.id}/history`)
      .set('Authorization', `Bearer ${staff1Token}`);
    expect(unassignedHistory.status).toBe(403);
  });

  test('Transaction rolls back completely if stage history insertion fails', async () => {
    const lead = await createAssignedLeadForStaff1();

    const originalTx = prisma.$transaction.bind(prisma);
    const spy = jest.spyOn(prisma, '$transaction').mockImplementation(async (cb) => {
      return originalTx(async (tx) => {
        const proxyTx = new Proxy(tx, {
          get(target, prop) {
            if (prop === 'leadStageHistory') {
              return {
                create: async () => {
                  throw new Error('Simulated stage history insert failure');
                },
              };
            }
            return target[prop];
          },
        });
        return cb(proxyTx);
      });
    });

    try {
      await expect(
        leadService.updateLeadStage(lead.id, { stage: 'CONTACTED', note: 'Will roll back' }, staff1)
      ).rejects.toThrow('Simulated stage history insert failure');
    } finally {
      spy.mockRestore();
    }

    const reloaded = await prisma.lead.findUnique({
      where: { id: lead.id },
      include: { stageHistory: true },
    });
    expect(reloaded.currentStage).toBe('NEW');
    expect(reloaded.stageHistory).toHaveLength(1);
    expect(reloaded.stageHistory[0].toStage).toBe('NEW');
  });

  test('Concurrent stage updates serialize cleanly and preserve an unbroken history chain', async () => {
    const lead = await createAssignedLeadForStaff1();

    // Case 1: Two concurrent updates to the SAME target stage -> 1 succeeds (200), 1 rejects (400)
    const sameTargetResults = await Promise.all([
      request(app)
        .patch(`/api/leads/${lead.id}/stage`)
        .set('Authorization', `Bearer ${staff1Token}`)
        .send({ stage: 'CONTACTED', note: 'Attempt A' }),
      request(app)
        .patch(`/api/leads/${lead.id}/stage`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ stage: 'CONTACTED', note: 'Attempt B' }),
    ]);

    const statuses = sameTargetResults.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 400]);

    // Case 2: Two concurrent updates to DIFFERENT target stages -> unbroken sequential chain
    const diffTargetResults = await Promise.all([
      request(app)
        .patch(`/api/leads/${lead.id}/stage`)
        .set('Authorization', `Bearer ${staff1Token}`)
        .send({ stage: 'INTERESTED', note: 'Parallel 1' }),
      request(app)
        .patch(`/api/leads/${lead.id}/stage`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ stage: 'NEGOTIATION', note: 'Parallel 2' }),
    ]);

    expect(diffTargetResults.map((r) => r.status)).toEqual([200, 200]);

    const historyRes = await request(app)
      .get(`/api/leads/${lead.id}/history`)
      .set('Authorization', `Bearer ${adminToken}`);
    const history = historyRes.body.data.history;

    expect(history).toHaveLength(4);
    for (let i = 1; i < history.length; i += 1) {
      expect(history[i].fromStage).toBe(history[i - 1].toStage);
    }
    expect(historyRes.body.data.currentStage).toBe(history[history.length - 1].toStage);
  });

  test('Concurrent lead reassignment and stage update cannot bypass authorization', async () => {
    const lead = await createAssignedLeadForStaff1();

    const [assignRes, stageRes] = await Promise.all([
      request(app)
        .patch(`/api/leads/${lead.id}/assign`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ assignedToId: staff2.id }),
      request(app)
        .patch(`/api/leads/${lead.id}/stage`)
        .set('Authorization', `Bearer ${staff1Token}`)
        .send({ stage: 'CONTACTED', note: 'Racing stage update' }),
    ]);

    expect(assignRes.status).toBe(200);
    expect([200, 403]).toContain(stageRes.status);

    // After reassignment completes, staff1 MUST always be rejected with 403
    const afterReassign = await request(app)
      .patch(`/api/leads/${lead.id}/stage`)
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({ stage: 'INTERESTED' });
    expect(afterReassign.status).toBe(403);
  });

  test('Prevents direct tampering or deletion of stage history records', async () => {
    const lead = await createAssignedLeadForStaff1();

    const postHist = await request(app)
      .post(`/api/leads/${lead.id}/history`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ fromStage: 'NEW', toStage: 'WON' });
    expect(postHist.status).toBe(404);

    const patchHist = await request(app)
      .patch(`/api/leads/${lead.id}/history`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ note: 'Tampered' });
    expect(patchHist.status).toBe(404);

    const deleteHist = await request(app)
      .delete(`/api/leads/${lead.id}/history`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(deleteHist.status).toBe(404);
  });
});
