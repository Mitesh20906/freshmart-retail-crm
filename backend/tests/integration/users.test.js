const bcrypt = require('bcrypt');
const request = require('supertest');
const app = require('../../src/app');
const userService = require('../../src/services/user.service');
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

  test('Admin soft-deletes Sales Staff, unassigns leads, preserves history, and blocks login/reuse/updates', async () => {
    // 1. Sales Staff cannot remove users
    const staffDeleteForbidden = await request(app)
      .delete(`/api/users/${staff.id}`)
      .set('Authorization', `Bearer ${staffToken}`);
    expect(staffDeleteForbidden.status).toBe(403);

    // 2. Admin cannot remove own account
    const selfDeleteBlocked = await request(app)
      .delete(`/api/users/${admin.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(selfDeleteBlocked.status).toBe(400);

    // 3. Create a lead assigned to staff, then have staff add a follow-up enquiry and move stage
    const leadRes = await request(app)
      .post('/api/leads')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        fullName: 'Preserved Customer',
        phone: '9866611122',
        source: 'PHONE',
        message: 'Initial call from staff',
      });
    expect(leadRes.status).toBe(201);
    const leadId = leadRes.body.data.lead.id;

    await request(app)
      .post(`/api/leads/${leadId}/enquiries`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ source: 'WHATSAPP', message: 'Follow-up note before removal' });

    await request(app)
      .patch(`/api/leads/${leadId}/stage`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ stage: 'CONTACTED', note: 'Reached customer by WhatsApp' });

    // 4. Remove staff safely via DELETE /api/users/:id
    const removeRes = await request(app)
      .delete(`/api/users/${staff.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(removeRes.status).toBe(200);
    expect(removeRes.body.data.unassignedLeadCount).toBe(1);
    expect(removeRes.body.data.user.isActive).toBe(false);
    expect(removeRes.body.data.user.deletedAt).toBeTruthy();
    expect(removeRes.body.data.user.deletedById).toBe(admin.id);

    // 5. DB row still exists (Soft Delete), excluded from GET /api/users
    const dbRemoved = await prisma.user.findUnique({ where: { id: staff.id } });
    expect(dbRemoved).not.toBeNull();
    expect(dbRemoved.deletedAt).not.toBeNull();

    const listRes = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listRes.body.data.users.some((u) => u.id === staff.id)).toBe(false);

    // 6. Removed staff cannot log in, existing token rejected, updates blocked, email reserved
    const removedLogin = await request(app).post('/api/auth/login').send({
      email: staff.email,
      password: 'TestStaff!Pass2026',
    });
    expect(removedLogin.status).toBe(403);

    const staleMe = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(staleMe.status).toBe(403);

    const patchRemoved = await request(app)
      .patch(`/api/users/${staff.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: true });
    expect(patchRemoved.status).toBe(409);

    const reuseEmail = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Duplicate Removed Email',
        email: staff.email,
        password: 'AnotherValid!Pass2026',
        role: 'SALES_STAFF',
      });
    expect(reuseEmail.status).toBe(409);

    // 7. Lead is now Unassigned, cannot be assigned to removed staff, and historical actors stay intact
    const leadDetail = await request(app)
      .get(`/api/leads/${leadId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(leadDetail.status).toBe(200);
    expect(leadDetail.body.data.lead.assignedToId).toBeNull();
    expect(leadDetail.body.data.lead.createdBy.name).toBe(staff.name);
    expect(leadDetail.body.data.lead.enquiries).toHaveLength(2);
    expect(leadDetail.body.data.lead.enquiries[1].submittedBy.name).toBe(staff.name);

    const histDetail = await request(app)
      .get(`/api/leads/${leadId}/history`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(histDetail.body.data.history).toHaveLength(2);
    expect(histDetail.body.data.history[1].changedBy.name).toBe(staff.name);

    const assignRemoved = await request(app)
      .patch(`/api/leads/${leadId}/assign`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ assignedToId: staff.id });
    expect(assignRemoved.status).toBe(400);
  });

  test('Protects the last active Admin and serializes concurrent removal vs lead assignment', async () => {
    // 1. Create a second Admin
    const admin2Res = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Backup Admin',
        email: 'backup.admin@test.freshmart.local',
        password: 'BackupAdmin!Pass2026',
        role: 'ADMIN',
      });
    expect(admin2Res.status).toBe(201);
    const admin2 = admin2Res.body.data.user;
    const admin2Token = signAccessToken(admin2);

    // Concurrent mutual removal attempt: one succeeds, one fails (either 400 last-Admin or 403 revoked session)
    const [r1, r2] = await Promise.all([
      request(app).delete(`/api/users/${admin2.id}`).set('Authorization', `Bearer ${adminToken}`),
      request(app).delete(`/api/users/${admin.id}`).set('Authorization', `Bearer ${admin2Token}`),
    ]);
    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses[0]).toBe(200);
    expect([400, 403]).toContain(statuses[1]);

    const activeAdmins = await prisma.user.count({
      where: { role: 'ADMIN', isActive: true, deletedAt: null },
    });
    expect(activeAdmins).toBe(1);

    // Deterministic service-level check: sole surviving active Admin cannot be removed, deactivated, or demoted
    const survivingAdmin = r1.status === 200 ? admin : admin2;
    await expect(userService.removeUser(survivingAdmin.id, staff.id)).rejects.toMatchObject({
      statusCode: 400,
    });
    await expect(
      userService.updateUser(survivingAdmin.id, { isActive: false }, staff.id)
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      userService.updateUser(survivingAdmin.id, { role: 'SALES_STAFF' }, staff.id)
    ).rejects.toMatchObject({ statusCode: 400 });

    // Ensure the surviving Admin holds token to test concurrent staff removal vs assignment
    const survivingToken = r1.status === 200 ? adminToken : admin2Token;

    const leadRes = await request(app)
      .post('/api/leads')
      .set('Authorization', `Bearer ${survivingToken}`)
      .send({
        fullName: 'Race Safety Customer',
        phone: '9866622233',
        source: 'WEBSITE',
        message: 'Concurrent removal vs assign race test',
      });
    const raceLeadId = leadRes.body.data.lead.id;

    // Concurrent staff removal + lead assignment must never leave a removed staff assigned
    await Promise.all([
      request(app)
        .delete(`/api/users/${staff.id}`)
        .set('Authorization', `Bearer ${survivingToken}`),
      request(app)
        .patch(`/api/leads/${raceLeadId}/assign`)
        .set('Authorization', `Bearer ${survivingToken}`)
        .send({ assignedToId: staff.id }),
    ]);

    const finalLead = await prisma.lead.findUnique({ where: { id: raceLeadId } });
    expect(finalLead.assignedToId).toBeNull();
  });
});
