const bcrypt = require('bcrypt');
const request = require('supertest');
const app = require('../../src/app');
const leadService = require('../../src/services/lead.service');
const notificationService = require('../../src/services/notification.service');
const { signAccessToken } = require('../../src/utils/jwt');
const {
  prisma,
  TEST_STAFF_PASSWORD,
  resetTestDatabase,
  createTestUsers,
} = require('../setup');

describe('Integration: Customer Removal, Returning Customer Restoration & Notifications', () => {
  let admin;
  let admin2;
  let staff1;
  let staff2;
  let inactiveStaff;
  let adminToken;
  let admin2Token;
  let staff1Token;
  let staff2Token;

  beforeEach(async () => {
    await resetTestDatabase();
    ({ admin, staff: staff1, inactiveStaff } = await createTestUsers());

    const passHash = await bcrypt.hash(TEST_STAFF_PASSWORD, 10);
    admin2 = await prisma.user.create({
      data: {
        name: 'Second Admin',
        email: 'admin2@test.freshmart.local',
        passwordHash: passHash,
        role: 'ADMIN',
        isActive: true,
      },
    });
    staff2 = await prisma.user.create({
      data: {
        name: 'Second Sales Staff',
        email: 'staff2@test.freshmart.local',
        passwordHash: passHash,
        role: 'SALES_STAFF',
        isActive: true,
      },
    });

    adminToken = signAccessToken(admin);
    admin2Token = signAccessToken(admin2);
    staff1Token = signAccessToken(staff1);
    staff2Token = signAccessToken(staff2);
  });

  afterAll(async () => {
    await resetTestDatabase();
    await prisma.$disconnect();
  });

  describe('Customer Soft Removal & Returning Customer Restoration', () => {
    test('Only Admin can soft-remove a customer; Sales Staff receives 403', async () => {
      const created = await request(app)
        .post('/api/leads')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          fullName: 'Asha Kirana',
          phone: '9822011001',
          email: 'asha.kirana@example.com',
          source: 'STORE_VISIT',
          assignedToId: staff1.id,
          message: 'Interested in monthly dairy supply.',
        });
      expect(created.status).toBe(201);
      const leadId = created.body.data.lead.id;

      const staffDeleteRes = await request(app)
        .delete(`/api/leads/${leadId}`)
        .set('Authorization', `Bearer ${staff1Token}`);
      expect(staffDeleteRes.status).toBe(403);

      const adminDeleteRes = await request(app)
        .delete(`/api/leads/${leadId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminDeleteRes.status).toBe(200);
      expect(adminDeleteRes.body.data.lead.deletedById).toBe(admin.id);
      expect(adminDeleteRes.body.data.lead.deletedAt).toBeTruthy();
      expect(adminDeleteRes.body.data.lead.lastRemovedAt).toBeTruthy();
      expect(adminDeleteRes.body.data.lead.assignedToId).toBeNull();

      // Removed lead is excluded from active lists, detail endpoints, stage updates, and assignments
      const listRes = await request(app)
        .get('/api/leads')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.data.leads).toHaveLength(0);

      expect(
        (await request(app).get(`/api/leads/${leadId}`).set('Authorization', `Bearer ${adminToken}`))
          .status
      ).toBe(404);
      expect(
        (
          await request(app)
            .patch(`/api/leads/${leadId}/stage`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ stage: 'CONTACTED' })
        ).status
      ).toBe(404);
      expect(
        (
          await request(app)
            .patch(`/api/leads/${leadId}/assign`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ assignedToId: staff1.id })
        ).status
      ).toBe(404);

      // Historical enquiries & stage history remain preserved in DB
      const [enquiriesCount, historyEntries] = await Promise.all([
        prisma.enquiry.count({ where: { leadId } }),
        prisma.leadStageHistory.findMany({ where: { leadId }, orderBy: { id: 'asc' } }),
      ]);
      expect(enquiriesCount).toBe(1);
      expect(historyEntries.some((h) => h.note && /removed/i.test(h.note))).toBe(true);

      // Previously assigned staff receives CUSTOMER_REMOVED notification with redacted link
      const staffNotifsRes = await request(app)
        .get('/api/notifications')
        .set('Authorization', `Bearer ${staff1Token}`);
      expect(staffNotifsRes.status).toBe(200);
      const removedNotif = staffNotifsRes.body.data.notifications.find(
        (n) => n.type === 'CUSTOMER_REMOVED'
      );
      expect(removedNotif).toBeTruthy();
      expect(removedNotif.canAccessLead).toBe(false);
      expect(removedNotif.leadId).toBeNull();
    });

    test('Public enquiry matching removed customer phone OR email restores lead cleanly as New + Unassigned', async () => {
      const created = await request(app)
        .post('/api/leads')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          fullName: 'Vikram Desai',
          phone: '9822011002',
          email: 'vikram.desai@example.com',
          source: 'PHONE',
          assignedToId: staff1.id,
          message: 'Initial wholesale staples enquiry.',
        });
      const leadId = created.body.data.lead.id;

      await request(app)
        .patch(`/api/leads/${leadId}/stage`)
        .set('Authorization', `Bearer ${staff1Token}`)
        .send({ stage: 'NEGOTIATION', note: 'Discussed pricing tiers.' });

      await request(app)
        .delete(`/api/leads/${leadId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      // Returning enquiry by phone
      const returningRes = await request(app).post('/api/public/enquiries').send({
        fullName: 'Vikram D.',
        phone: '+91 98220 11002',
        email: null,
        message: 'Returning after 2 months for festival bulk order.',
      });
      expect(returningRes.status).toBe(201);
      expect(returningRes.body.success).toBe(true);
      expect(JSON.stringify(returningRes.body)).not.toContain('leadId');

      const dbLead = await prisma.lead.findUnique({ where: { id: leadId } });
      expect(dbLead.deletedAt).toBeNull();
      expect(dbLead.restoredAt).toBeTruthy();
      expect(dbLead.lastRemovedAt).toBeTruthy();
      expect(dbLead.deletedById).toBe(admin.id);
      expect(dbLead.currentStage).toBe('NEW');
      expect(dbLead.assignedToId).toBeNull();

      // Preserves old enquiries + adds new one
      const detailRes = await request(app)
        .get(`/api/leads/${leadId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.data.lead.enquiries).toHaveLength(2);

      // History logs transition from NEGOTIATION -> NEW upon restoration
      const historyRes = await request(app)
        .get(`/api/leads/${leadId}/history`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(
        historyRes.body.data.history.some(
          (h) => h.fromStage === 'NEGOTIATION' && h.toStage === 'NEW' && /restored/i.test(h.note)
        )
      ).toBe(true);

      // Admins receive RETURNING_CUSTOMER notification (previously removed staff does NOT automatically regain access)
      const adminNotifs = await request(app)
        .get('/api/notifications')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(
        adminNotifs.body.data.notifications.some(
          (n) => n.type === 'RETURNING_CUSTOMER' && n.leadId === leadId && n.canAccessLead === true
        )
      ).toBe(true);

      // Matching by email also restores if removed again
      await request(app).delete(`/api/leads/${leadId}`).set('Authorization', `Bearer ${adminToken}`);
      const emailReturnRes = await request(app).post('/api/public/enquiries').send({
        fullName: 'Vikram Email Return',
        email: 'VIKRAM.DESAI@example.com',
        message: 'Checking delivery slots via email.',
      });
      expect(emailReturnRes.status).toBe(201);
      const restoredByEmail = await prisma.lead.findUnique({ where: { id: leadId } });
      expect(restoredByEmail.deletedAt).toBeNull();
      const restoredEmailEnquiries = await prisma.enquiry.count({ where: { leadId } });
      expect(restoredEmailEnquiries).toBe(3);
    });

    test('Returning customer preserves contact-conflict 409 check and serializes concurrent removal + enquiry', async () => {
      await request(app).post('/api/public/enquiries').send({
        fullName: 'Customer Alpha',
        phone: '9822011010',
        email: 'alpha@example.com',
        message: 'First customer enquiry.',
      });
      const leadBCreateRes = await request(app).post('/api/public/enquiries').send({
        fullName: 'Customer Beta',
        phone: '9822011020',
        email: 'beta@example.com',
        message: 'Second customer enquiry.',
      });
      expect(leadBCreateRes.status).toBe(201);
      const leadB = await prisma.lead.findFirst({ where: { normalizedEmail: 'beta@example.com' } });
      expect(leadB).toBeTruthy();

      const conflictRes = await request(app).post('/api/public/enquiries').send({
        fullName: 'Mixed Contact',
        phone: '9822011010',
        email: 'beta@example.com',
        message: 'Should trigger 409 conflict.',
      });
      expect(conflictRes.status).toBe(409);

      // Concurrent delete + public enquiry on Lead B must serialize cleanly with zero orphaned state
      const [delResult, pubResult] = await Promise.all([
        request(app).delete(`/api/leads/${leadB.id}`).set('Authorization', `Bearer ${adminToken}`),
        request(app).post('/api/public/enquiries').send({
          fullName: 'Customer Beta Concurrent',
          phone: '9822011020',
          message: 'Concurrent enquiry during removal.',
        }),
      ]);
      expect(delResult.status).toBe(200);
      expect(pubResult.status).toBe(201);

      const finalLeadB = await prisma.lead.findUnique({ where: { id: leadB.id } });
      expect(finalLeadB).toBeTruthy();
      const totalEnquiriesB = await prisma.enquiry.count({ where: { leadId: leadB.id } });
      expect(totalEnquiriesB).toBe(2);
    });
  });

  describe('Role-Based Notifications, Privacy Redaction & Unread Scoping', () => {
    test('Public enquiries create scoped notifications for active Admins & assigned staff only (excluding unrelated/inactive staff)', async () => {
      // 1. New customer enquiry -> Admins notified, staff NOT notified
      const newRes = await request(app).post('/api/public/enquiries').send({
        fullName: 'Meera Nair',
        phone: '9822011050',
        message: 'Weekly organic produce enquiry.',
      });
      expect(newRes.status).toBe(201);
      const createdLead = await prisma.lead.findFirst({ where: { normalizedPhone: '919822011050' } });
      expect(createdLead).toBeTruthy();
      const leadId = createdLead.id;

      const adminUnread1 = await request(app)
        .get('/api/notifications/unread-count')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminUnread1.body.data.unreadCount).toBe(1);

      const staff1Unread1 = await request(app)
        .get('/api/notifications/unread-count')
        .set('Authorization', `Bearer ${staff1Token}`);
      expect(staff1Unread1.body.data.unreadCount).toBe(0);

      // Inactive staff receives zero notifications in DB
      const inactiveCount = await prisma.notification.count({ where: { userId: inactiveStaff.id } });
      expect(inactiveCount).toBe(0);

      // 2. Admin assigns lead to Staff 1 -> Staff 1 receives LEAD_ASSIGNED; Staff 2 does not
      await request(app)
        .patch(`/api/leads/${leadId}/assign`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ assignedToId: staff1.id });

      const staff1NotifsAfterAssign = await request(app)
        .get('/api/notifications')
        .set('Authorization', `Bearer ${staff1Token}`);
      expect(staff1NotifsAfterAssign.body.data.notifications.some((n) => n.type === 'LEAD_ASSIGNED')).toBe(true);

      const staff2UnreadAfterAssign = await request(app)
        .get('/api/notifications/unread-count')
        .set('Authorization', `Bearer ${staff2Token}`);
      expect(staff2UnreadAfterAssign.body.data.unreadCount).toBe(0);

      // 3. Repeat website enquiry on assigned lead -> Admins & assigned Staff 1 notified; Staff 2 NOT notified
      const repeatRes = await request(app).post('/api/public/enquiries').send({
        fullName: 'Meera Nair',
        phone: '9822011050',
        message: 'Adding extra bakery trays to request.',
      });
      expect(repeatRes.status).toBe(201);

      const staff1List = await request(app)
        .get('/api/notifications')
        .set('Authorization', `Bearer ${staff1Token}`);
      expect(staff1List.body.data.notifications.some((n) => n.type === 'REPEAT_CUSTOMER_ENQUIRY')).toBe(true);

      const staff2List = await request(app)
        .get('/api/notifications')
        .set('Authorization', `Bearer ${staff2Token}`);
      expect(staff2List.body.data.notifications).toHaveLength(0);

      // Check per-user unreadEnquiryCount on lead list before & after Admin opens Lead Details
      const adminLeadsBefore = await request(app)
        .get('/api/leads')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminLeadsBefore.body.data.leads[0].unreadEnquiryCount).toBe(2);
      expect(adminLeadsBefore.body.data.leads[0]._count.enquiries).toBe(2);

      // Admin opens Lead Details (auto-marks public enquiry notifications read for Admin ONLY)
      await request(app)
        .patch(`/api/notifications/lead/${leadId}/read`)
        .set('Authorization', `Bearer ${adminToken}`);

      const adminLeadsAfter = await request(app)
        .get('/api/leads')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminLeadsAfter.body.data.leads[0].unreadEnquiryCount).toBe(0);

      // Staff 1 still has unreadEnquiryCount === 1 (independent read state!)
      const staff1Leads = await request(app)
        .get('/api/leads')
        .set('Authorization', `Bearer ${staff1Token}`);
      expect(staff1Leads.body.data.leads[0].unreadEnquiryCount).toBe(1);

      // Stage remains untouched by viewing notifications
      expect(staff1Leads.body.data.leads[0].currentStage).toBe('NEW');
    });

    test('Staff follow-up & status updates notify active Admins only; reassignment notifies both new & old staff and redacts old staff links', async () => {
      const created = await request(app)
        .post('/api/leads')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          fullName: 'Karan Joshi',
          phone: '9822011060',
          source: 'WHATSAPP',
          assignedToId: staff1.id,
          message: 'Weekly fruit basket order.',
        });
      const leadId = created.body.data.lead.id;

      // Staff 1 records follow-up and updates status -> active Admins notified
      await request(app)
        .post(`/api/leads/${leadId}/enquiries`)
        .set('Authorization', `Bearer ${staff1Token}`)
        .send({ source: 'PHONE', message: 'Confirmed delivery time.' });
      await request(app)
        .patch(`/api/leads/${leadId}/stage`)
        .set('Authorization', `Bearer ${staff1Token}`)
        .send({ stage: 'INTERESTED', note: 'Ready for quote.' });

      const admin2Notifs = await request(app)
        .get('/api/notifications')
        .set('Authorization', `Bearer ${admin2Token}`);
      const types = admin2Notifs.body.data.notifications.map((n) => n.type);
      expect(types).toContain('FOLLOW_UP_ADDED');
      expect(types).toContain('SALES_STATUS_UPDATED');

      // Reassign from Staff 1 to Staff 2 -> both notified
      await request(app)
        .patch(`/api/leads/${leadId}/assign`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ assignedToId: staff2.id });

      const staff2Notifs = await request(app)
        .get('/api/notifications')
        .set('Authorization', `Bearer ${staff2Token}`);
      expect(
        staff2Notifs.body.data.notifications.some(
          (n) => n.type === 'LEAD_REASSIGNED' && n.leadId === leadId && n.canAccessLead === true
        )
      ).toBe(true);

      // Staff 1's historical notifications for that lead now redact customer name & withhold leadId!
      const staff1Notifs = await request(app)
        .get('/api/notifications')
        .set('Authorization', `Bearer ${staff1Token}`);
      expect(staff1Notifs.body.data.notifications.length).toBeGreaterThanOrEqual(2);
      for (const notif of staff1Notifs.body.data.notifications) {
        expect(notif.canAccessLead).toBe(false);
        expect(notif.leadId).toBeNull();
        expect(notif.message).not.toContain('Karan Joshi');
      }

      // Cross-user mark-read blocked with 403
      const targetNotifId = staff2Notifs.body.data.notifications[0].id;
      const crossRead = await request(app)
        .patch(`/api/notifications/${targetNotifId}/read`)
        .set('Authorization', `Bearer ${staff1Token}`);
      expect(crossRead.status).toBe(403);

      // Owner can mark single notification read and non-existent returns 404
      const ownerRead = await request(app)
        .patch(`/api/notifications/${targetNotifId}/read`)
        .set('Authorization', `Bearer ${staff2Token}`);
      expect(ownerRead.status).toBe(200);
      expect(ownerRead.body.data.notification.isRead).toBe(true);

      const missingRead = await request(app)
        .patch('/api/notifications/999999/read')
        .set('Authorization', `Bearer ${staff2Token}`);
      expect(missingRead.status).toBe(404);

      // Unassigning notifies previous assignee (Staff 2)
      await request(app)
        .patch(`/api/leads/${leadId}/assign`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ assignedToId: null });
      const staff2AfterUnassign = await request(app)
        .get('/api/notifications')
        .set('Authorization', `Bearer ${staff2Token}`);
      expect(staff2AfterUnassign.body.data.notifications.some((n) => n.type === 'LEAD_UNASSIGNED')).toBe(
        true
      );

      // Mark All as Read works cleanly per-user
      const markAll = await request(app)
        .patch('/api/notifications/read-all')
        .set('Authorization', `Bearer ${staff1Token}`);
      expect(markAll.status).toBe(200);
      expect(markAll.body.data.unreadCount).toBe(0);
    });

    test('Idempotent notification insertion prevents duplicates via (userId, eventKey) & Latest Enquiry Sorting updates on new activity', async () => {
      const lead1Res = await request(app).post('/api/public/enquiries').send({
        fullName: 'First Lead',
        phone: '9822011071',
        message: 'First enquiry.',
      });
      expect(lead1Res.status).toBe(201);
      await new Promise((r) => setTimeout(r, 20));
      const lead2Res = await request(app).post('/api/public/enquiries').send({
        fullName: 'Second Lead',
        phone: '9822011072',
        message: 'Second enquiry.',
      });
      expect(lead2Res.status).toBe(201);

      const lead1 = await prisma.lead.findFirst({ where: { normalizedPhone: '919822011071' } });
      const lead2 = await prisma.lead.findFirst({ where: { normalizedPhone: '919822011072' } });
      const lead1Id = lead1.id;
      const lead2Id = lead2.id;

      // Initially Lead 2 is on top
      const sort1 = await request(app)
        .get('/api/leads?page=1&limit=1')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(sort1.body.data.leads[0].id).toBe(lead2Id);

      const sort1Page2 = await request(app)
        .get('/api/leads?page=2&limit=1')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(sort1Page2.body.data.leads[0].id).toBe(lead1Id);

      // Lead 1 receives repeat enquiry -> moves to top immediately
      await new Promise((r) => setTimeout(r, 20));
      await request(app).post('/api/public/enquiries').send({
        fullName: 'First Lead',
        phone: '9822011071',
        message: 'Follow-up website enquiry pushes First Lead to top.',
      });

      const sort2 = await request(app)
        .get('/api/leads?page=1&limit=10')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(sort2.body.data.leads.map((l) => l.id)).toEqual([lead1Id, lead2Id]);

      // Verify deduplication key prevents duplicate notifications for same (userId, eventKey)
      const dupKey = 'dedup-test-key-1';
      await prisma.$transaction(async (tx) => {
        await notificationService.insertNotificationsTx(tx, [
          {
            userId: admin.id,
            type: 'NEW_CUSTOMER_ENQUIRY',
            title: 'Test',
            message: 'First insert',
            leadId: lead1Id,
            eventKey: dupKey,
          },
          {
            userId: admin.id,
            type: 'NEW_CUSTOMER_ENQUIRY',
            title: 'Test',
            message: 'Duplicate insert',
            leadId: lead1Id,
            eventKey: dupKey,
          },
        ]);
      });
      const countForKey = await prisma.notification.count({
        where: { userId: admin.id, eventKey: dupKey },
      });
      expect(countForKey).toBe(1);
    });
  });
});
