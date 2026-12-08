const bcrypt = require('bcrypt');
const request = require('supertest');
const app = require('../../src/app');
const { signAccessToken } = require('../../src/utils/jwt');
const {
  prisma,
  TEST_STAFF_PASSWORD,
  resetTestDatabase,
  createTestUsers,
} = require('../setup');

describe('Integration: Protected Lead Management & Role-Based Access', () => {
  let admin;
  let staff1;
  let staff2;
  let inactiveStaff;
  let adminToken;
  let staff1Token;
  let staff2Token;

  beforeEach(async () => {
    await resetTestDatabase();
    ({ admin, staff: staff1, inactiveStaff } = await createTestUsers());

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

  test('Unauthenticated requests to /api/leads return HTTP 401', async () => {
    const res = await request(app).get('/api/leads');
    expect(res.status).toBe(401);
  });

  test('Staff creates leads across sources, auto-assigns to self, and logs initial NEW stage history', async () => {
    const res = await request(app)
      .post('/api/leads')
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({
        fullName: 'Meera Nair',
        phone: '9822334455',
        source: 'WHATSAPP',
        message: 'WhatsApp enquiry for office snacks.',
      });

    expect(res.status).toBe(201);
    expect(res.body.isDuplicate).toBe(false);
    expect(res.body.data.lead.assignedToId).toBe(staff1.id);
    expect(res.body.data.lead.primarySource).toBe('WHATSAPP');
    expect(res.body.data.lead.currentStage).toBe('NEW');
    expect(res.body.data.lead.enquiries).toHaveLength(1);

    const history = await prisma.leadStageHistory.findMany({
      where: { leadId: res.body.data.lead.id },
    });
    expect(history).toHaveLength(1);
    expect(history[0].fromStage).toBeNull();
    expect(history[0].toStage).toBe('NEW');
    expect(history[0].changedById).toBe(staff1.id);

    // Sales Staff cannot assign new lead to another user
    const blockedAssignOnCreate = await request(app)
      .post('/api/leads')
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({
        fullName: 'Blocked Assign',
        phone: '9822334499',
        source: 'PHONE',
        message: 'Test',
        assignedToId: staff2.id,
      });
    expect(blockedAssignOnCreate.status).toBe(403);
  });

  test('Sales Staff cannot take ownership or read details of another staff or unassigned lead via duplicate capture', async () => {
    // Public unassigned lead
    await request(app).post('/api/public/enquiries').send({
      fullName: 'Public Shopper',
      phone: '9811100001',
      message: 'Public message',
    });

    // Staff 1 logs a WhatsApp follow-up for that same phone
    const dupRes = await request(app)
      .post('/api/leads')
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({
        fullName: 'Public Shopper',
        phone: '9811100001',
        source: 'WHATSAPP',
        message: 'Called and messaged store WhatsApp',
      });

    expect(dupRes.status).toBe(200);
    expect(dupRes.body.isDuplicate).toBe(true);
    expect(dupRes.body.data.leadAccessible).toBe(false);
    expect(dupRes.body.data.lead).toBeUndefined();

    // Verify ownership remained null (unassigned) and enquiry was still logged
    const leadInDb = await prisma.lead.findUnique({
      where: { normalizedPhone: '919811100001' },
      include: { enquiries: true },
    });
    expect(leadInDb.assignedToId).toBeNull();
    expect(leadInDb.enquiries).toHaveLength(2);

    // Unauthorized Sales Staff also cannot inject a missing email onto an unassigned/other staff's lead
    const injectRes = await request(app)
      .post('/api/leads')
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({
        fullName: 'Overwrite Name',
        phone: '9811100001',
        email: 'hijack@example.com',
        source: 'PHONE',
        message: 'Attempting to attach email without permission',
      });
    expect(injectRes.status).toBe(200);
    expect(injectRes.body.data.leadAccessible).toBe(false);

    const unchangedLead = await prisma.lead.findUnique({
      where: { normalizedPhone: '919811100001' },
    });
    expect(unchangedLead.email).toBeNull();
    expect(unchangedLead.normalizedEmail).toBeNull();
    expect(unchangedLead.fullName).toBe('Public Shopper');
  });

  test('Admin sees all leads while Sales Staff sees only assigned leads, and unauthorized individual access returns 403', async () => {
    const s1Lead = await request(app)
      .post('/api/leads')
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({
        fullName: 'Staff1 Customer',
        phone: '9800000001',
        source: 'PHONE',
        message: 'Staff 1 lead',
      });

    const s2Lead = await request(app)
      .post('/api/leads')
      .set('Authorization', `Bearer ${staff2Token}`)
      .send({
        fullName: 'Staff2 Customer',
        phone: '9800000002',
        source: 'STORE_VISIT',
        message: 'Staff 2 lead',
      });

    await request(app).post('/api/public/enquiries').send({
      fullName: 'Unassigned Public',
      phone: '9800000003',
      message: 'Public lead',
    });

    const adminList = await request(app)
      .get('/api/leads')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminList.status).toBe(200);
    expect(adminList.body.data.leads).toHaveLength(3);

    const staff1List = await request(app)
      .get('/api/leads')
      .set('Authorization', `Bearer ${staff1Token}`);
    expect(staff1List.status).toBe(200);
    expect(staff1List.body.data.leads).toHaveLength(1);
    expect(staff1List.body.data.leads[0].id).toBe(s1Lead.body.data.lead.id);

    // Staff 1 cannot view or update Staff 2's lead
    const forbiddenGet = await request(app)
      .get(`/api/leads/${s2Lead.body.data.lead.id}`)
      .set('Authorization', `Bearer ${staff1Token}`);
    expect(forbiddenGet.status).toBe(403);

    const forbiddenPatch = await request(app)
      .patch(`/api/leads/${s2Lead.body.data.lead.id}`)
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({ fullName: 'Tamper Attempt' });
    expect(forbiddenPatch.status).toBe(403);

    // Staff 1 CAN view and update their own assigned lead
    const ownGet = await request(app)
      .get(`/api/leads/${s1Lead.body.data.lead.id}`)
      .set('Authorization', `Bearer ${staff1Token}`);
    expect(ownGet.status).toBe(200);

    const ownPatch = await request(app)
      .patch(`/api/leads/${s1Lead.body.data.lead.id}`)
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({ fullName: 'Staff1 Customer Updated' });
    expect(ownPatch.status).toBe(200);
    expect(ownPatch.body.data.lead.fullName).toBe('Staff1 Customer Updated');
  });

  test('Admin lead assignment validates active Sales Staff and rejects Sales Staff assignment attempts', async () => {
    const pubRes = await request(app).post('/api/public/enquiries').send({
      fullName: 'Assign Target',
      phone: '9855500001',
      message: 'Needs assignment',
    });
    expect(pubRes.status).toBe(201);

    const lead = await prisma.lead.findUnique({
      where: { normalizedPhone: '919855500001' },
    });

    // Sales Staff cannot assign
    const staffAssign = await request(app)
      .patch(`/api/leads/${lead.id}/assign`)
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({ assignedToId: staff1.id });
    expect(staffAssign.status).toBe(403);

    // Admin cannot assign to inactive staff
    const inactiveAssign = await request(app)
      .patch(`/api/leads/${lead.id}/assign`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ assignedToId: inactiveStaff.id });
    expect(inactiveAssign.status).toBe(400);

    // Admin cannot assign to nonexistent user
    const missingUserAssign = await request(app)
      .patch(`/api/leads/${lead.id}/assign`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ assignedToId: 999999 });
    expect(missingUserAssign.status).toBe(404);

    // Admin cannot assign to an ADMIN account (must be active Sales Staff)
    const adminAssignee = await request(app)
      .patch(`/api/leads/${lead.id}/assign`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ assignedToId: admin.id });
    expect(adminAssignee.status).toBe(400);

    // Valid Admin assignment to active Sales Staff
    const validAssign = await request(app)
      .patch(`/api/leads/${lead.id}/assign`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ assignedToId: staff2.id });
    expect(validAssign.status).toBe(200);
    expect(validAssign.body.data.lead.assignedToId).toBe(staff2.id);
  });

  test('Supports search, filters, and pagination on GET /api/leads', async () => {
    await request(app)
      .post('/api/leads')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Alpha Grocer',
        phone: '9866600001',
        source: 'WHATSAPP',
        message: 'WhatsApp 1',
        assignedToId: staff1.id,
      });

    await request(app)
      .post('/api/leads')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Beta Catering',
        phone: '9866600002',
        source: 'PHONE',
        message: 'Phone 1',
        assignedToId: staff2.id,
      });

    await request(app)
      .post('/api/leads')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Gamma Cafe',
        phone: '9866600003',
        source: 'WHATSAPP',
        message: 'WhatsApp 2',
        assignedToId: staff1.id,
      });

    const sourceFilter = await request(app)
      .get('/api/leads?source=WHATSAPP&stage=NEW')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(sourceFilter.status).toBe(200);
    expect(sourceFilter.body.data.leads).toHaveLength(2);

    const searchRes = await request(app)
      .get('/api/leads?search=Catering')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.leads).toHaveLength(1);
    expect(searchRes.body.data.leads[0].fullName).toBe('Beta Catering');

    const paginated = await request(app)
      .get('/api/leads?page=1&limit=2')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(paginated.status).toBe(200);
    expect(paginated.body.data.leads).toHaveLength(2);
    expect(paginated.body.data.pagination).toEqual({
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
    });
  });

  test('Cross-lead conflict on staff POST /api/leads returns 409 without merging or exposing PII', async () => {
    await request(app)
      .post('/api/leads')
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({
        fullName: 'Staff1 Secret Customer',
        phone: '9877700001',
        source: 'PHONE',
        message: 'First',
      });

    await request(app)
      .post('/api/leads')
      .set('Authorization', `Bearer ${staff2Token}`)
      .send({
        fullName: 'Staff2 Secret Customer',
        email: 'secret2@example.com',
        source: 'WEBSITE',
        message: 'Second',
      });

    const conflict = await request(app)
      .post('/api/leads')
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({
        fullName: 'Conflict Attempt',
        phone: '9877700001',
        email: 'secret2@example.com',
        source: 'WHATSAPP',
        message: 'Third',
      });

    expect(conflict.status).toBe(409);
    expect(conflict.body.code).toBe('LEAD_CONTACT_CONFLICT');
    expect(JSON.stringify(conflict.body)).not.toContain('Staff2 Secret Customer');
    expect(JSON.stringify(conflict.body)).not.toContain('secret2@example.com');
  });

  test('PATCH /api/leads/:id enforces contact validity, conflict checks, and mass-assignment protection', async () => {
    const lead1Res = await request(app)
      .post('/api/leads')
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({
        fullName: 'Update Target',
        phone: '9888800001',
        source: 'PHONE',
        message: 'Initial phone only',
      });
    const lead1Id = lead1Res.body.data.lead.id;

    await request(app)
      .post('/api/leads')
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({
        fullName: 'Existing Email Lead',
        email: 'taken@example.com',
        source: 'WEBSITE',
        message: 'Email taken',
      });

    // Cannot clear the only contact identifier
    const clearContactRes = await request(app)
      .patch(`/api/leads/${lead1Id}`)
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({ phone: null });
    expect(clearContactRes.status).toBe(400);

    // Cannot change email to another lead's email
    const emailConflictRes = await request(app)
      .patch(`/api/leads/${lead1Id}`)
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({ email: 'taken@example.com' });
    expect(emailConflictRes.status).toBe(409);

    // Mass-assignment fields (currentStage, assignedToId) are ignored on PATCH /api/leads/:id
    const safeUpdateRes = await request(app)
      .patch(`/api/leads/${lead1Id}`)
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({
        email: 'updated@example.com',
        currentStage: 'WON',
        assignedToId: staff2.id,
      });
    expect(safeUpdateRes.status).toBe(200);
    expect(safeUpdateRes.body.data.lead.normalizedEmail).toBe('updated@example.com');
    expect(safeUpdateRes.body.data.lead.currentStage).toBe('NEW');
    expect(safeUpdateRes.body.data.lead.assignedToId).toBe(staff1.id);
  });

  test('Preserves and exposes inactive assignee metadata while blocking new inactive assignments', async () => {
    // 1. Admin creates a lead assigned to active staff2
    const createRes = await request(app)
      .post('/api/leads')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Inactive Assignee Customer',
        phone: '9877700011',
        source: 'PHONE',
        message: 'Testing inactive staff display regression',
        assignedToId: staff2.id,
      });
    expect(createRes.status).toBe(201);
    const leadId = createRes.body.data.lead.id;

    // 2. Admin deactivates staff2 without changing existing lead assignments
    const deactivateRes = await request(app)
      .patch(`/api/users/${staff2.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });
    expect(deactivateRes.status).toBe(200);
    expect(deactivateRes.body.data.user.isActive).toBe(false);

    // 3. Lead list & detail responses still return staff2 assignment and isActive=false
    const listRes = await request(app)
      .get(`/api/leads?assignedToId=${staff2.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.leads).toHaveLength(1);
    expect(listRes.body.data.leads[0].assignedToId).toBe(staff2.id);
    expect(listRes.body.data.leads[0].assignedTo.name).toBe(staff2.name);
    expect(listRes.body.data.leads[0].assignedTo.isActive).toBe(false);

    const detailRes = await request(app)
      .get(`/api/leads/${leadId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.lead.assignedTo.id).toBe(staff2.id);
    expect(detailRes.body.data.lead.assignedTo.name).toBe(staff2.name);
    expect(detailRes.body.data.lead.assignedTo.isActive).toBe(false);

    // 4. Admin cannot assign another lead to inactive staff2
    const newLeadRes = await request(app)
      .post('/api/leads')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Blocked Inactive Assign',
        phone: '9877700012',
        source: 'STORE_VISIT',
        message: 'Attempt assign to inactive user',
      });
    const newLeadId = newLeadRes.body.data.lead.id;

    const blockedAssign = await request(app)
      .patch(`/api/leads/${newLeadId}/assign`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ assignedToId: staff2.id });
    expect(blockedAssign.status).toBe(400);

    // 5. Admin can reassign from inactive staff2 to active staff1 or explicitly unassign
    const reassignActive = await request(app)
      .patch(`/api/leads/${leadId}/assign`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ assignedToId: staff1.id });
    expect(reassignActive.status).toBe(200);
    expect(reassignActive.body.data.lead.assignedTo.id).toBe(staff1.id);
    expect(reassignActive.body.data.lead.assignedTo.isActive).toBe(true);

    const unassignRes = await request(app)
      .patch(`/api/leads/${leadId}/assign`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ assignedToId: null });
    expect(unassignRes.status).toBe(200);
    expect(unassignRes.body.data.lead.assignedToId).toBeNull();
    expect(unassignRes.body.data.lead.assignedTo).toBeNull();
  });

  test('POST /api/leads/:id/enquiries appends follow-up enquiries for permitted leads and preserves history', async () => {
    // 1. Assigned lead created by staff1
    const leadRes = await request(app)
      .post('/api/leads')
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({
        fullName: 'Follow Up Customer',
        phone: '9877799901',
        source: 'PHONE',
        message: 'Initial phone enquiry for weekly fruits',
      });
    expect(leadRes.status).toBe(201);
    const leadId = leadRes.body.data.lead.id;

    // Unassigned public lead (staff1 should NOT be able to add enquiry to it)
    await request(app).post('/api/public/enquiries').send({
      fullName: 'Unassigned Shopper',
      phone: '9877799902',
      message: 'Public message',
    });
    const unassignedLead = await prisma.lead.findUnique({
      where: { normalizedPhone: '919877799902' },
    });

    // 2. Assigned staff1 records a new follow-up enquiry
    const addRes = await request(app)
      .post(`/api/leads/${leadId}/enquiries`)
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({
        source: 'WHATSAPP',
        message: 'Customer confirmed Tuesday 9 AM delivery window.',
      });
    expect(addRes.status).toBe(201);
    expect(addRes.body.data.enquiry.message).toBe(
      'Customer confirmed Tuesday 9 AM delivery window.'
    );
    expect(addRes.body.data.lead._count.enquiries).toBe(2);
    expect(addRes.body.data.lead.enquiries).toHaveLength(2);
    expect(addRes.body.data.lead.enquiries[0].message).toBe(
      'Initial phone enquiry for weekly fruits'
    );
    expect(addRes.body.data.lead.enquiries[1].message).toBe(
      'Customer confirmed Tuesday 9 AM delivery window.'
    );

    // 3. Validation rejects empty/short message
    const invalidRes = await request(app)
      .post(`/api/leads/${leadId}/enquiries`)
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({ source: 'PHONE', message: 'Hi' });
    expect(invalidRes.status).toBe(400);

    // 4. Unauthorized Sales Staff (staff2) receives 403 on staff1's lead AND on unassigned lead
    const forbiddenOther = await request(app)
      .post(`/api/leads/${leadId}/enquiries`)
      .set('Authorization', `Bearer ${staff2Token}`)
      .send({ source: 'PHONE', message: 'Unauthorized note' });
    expect(forbiddenOther.status).toBe(403);

    const forbiddenUnassigned = await request(app)
      .post(`/api/leads/${unassignedLead.id}/enquiries`)
      .set('Authorization', `Bearer ${staff1Token}`)
      .send({ source: 'PHONE', message: 'Unauthorized note on unassigned' });
    expect(forbiddenUnassigned.status).toBe(403);

    // 5. Admin can append enquiry to unassigned lead while preserving prior entries
    const adminAddRes = await request(app)
      .post(`/api/leads/${unassignedLead.id}/enquiries`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ source: 'STORE_VISIT', message: 'Admin logged store desk visit.' });
    expect(adminAddRes.status).toBe(201);
    expect(adminAddRes.body.data.lead.enquiries).toHaveLength(2);
  });
});
