const assert = require('assert');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');

const repoRoot = path.resolve(__dirname, '..');
const backendDir = path.join(repoRoot, 'backend');
const frontendDir = path.join(repoRoot, 'frontend');
const bcrypt = require(path.join(backendDir, 'node_modules/bcrypt'));

// Always load isolated test environment configuration (retail_crm_test)
require(path.join(backendDir, 'tests/jest.env.js'));
process.env.CORS_ORIGIN = 'http://localhost:3001';

const app = require(path.join(backendDir, 'src/app'));
const {
  prisma,
  TEST_ADMIN_PASSWORD,
  TEST_STAFF_PASSWORD,
  resetTestDatabase,
  createTestUsers,
} = require(path.join(backendDir, 'tests/setup'));

function parseCookies(setCookieHeaders) {
  const cookies = {};
  if (!Array.isArray(setCookieHeaders)) return cookies;
  for (const raw of setCookieHeaders) {
    const firstPart = raw.split(';')[0];
    const eqIndex = firstPart.indexOf('=');
    if (eqIndex > 0) {
      cookies[firstPart.slice(0, eqIndex).trim()] = firstPart.slice(eqIndex + 1).trim();
    }
  }
  return cookies;
}

function cookieHeader(jar) {
  return Object.entries(jar)
    .filter(([, val]) => val !== '')
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

async function waitForServer(url, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url, { redirect: 'manual' });
      if (res.status > 0) return;
    } catch {
      // Retry until ready
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function loginBff(frontBase, email, password) {
  const res = await fetch(`${frontBase}/api/session/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: frontBase },
    body: JSON.stringify({ email, password }),
  });
  const payload = await res.json();
  assert.strictEqual(res.status, 200, `Login failed for ${email}: ${JSON.stringify(payload)}`);
  const jar = parseCookies(res.headers.getSetCookie ? res.headers.getSetCookie() : []);
  assert.ok(jar.crm_session && jar.crm_csrf, 'Missing crm_session or crm_csrf cookie');
  return { jar, user: payload.data.user };
}

async function bffCall(frontBase, jar, urlPath, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const headers = {
    Cookie: cookieHeader(jar),
    Origin: frontBase,
    ...(options.headers || {}),
  };
  if (options.body) {
    headers['Content-Type'] = 'application/json';
  }
  if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(method)) {
    headers['x-csrf-token'] = jar.crm_csrf;
  }
  const res = await fetch(`${frontBase}${urlPath}`, {
    ...options,
    method,
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, json };
}

async function main() {
  let backendServer;
  let nextProc;

  function pass(label) {
    console.log(`PASS: ${label}`);
  }

  try {
    await resetTestDatabase();
    const { admin, staff: staff1 } = await createTestUsers();
    const passHash = await bcrypt.hash(TEST_STAFF_PASSWORD, 10);
    const staff2 = await prisma.user.create({
      data: {
        name: 'Second Sales Staff',
        email: 'staff2@test.freshmart.local',
        passwordHash: passHash,
        role: 'SALES_STAFF',
        isActive: true,
      },
    });

    backendServer = http.createServer(app);
    await new Promise((resolve) => backendServer.listen(0, '127.0.0.1', resolve));
    const backendPort = backendServer.address().port;
    const backendBase = `http://127.0.0.1:${backendPort}`;

    const nextCli = path.join(frontendDir, 'node_modules', 'next', 'dist', 'bin', 'next');
    nextProc = spawn(process.execPath, [nextCli, 'start', '-p', '3001', '-H', 'localhost'], {
      cwd: frontendDir,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        API_URL: backendBase,
        NEXT_PUBLIC_API_URL: backendBase,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    await waitForServer('http://localhost:3001/robots.txt');
    const frontBase = 'http://localhost:3001';

    // Check 1: Express & Next.js HTTP security headers and SSR/SSG public HTML
    const apiHealthRes = await fetch(`${backendBase}/api/health`);
    assert.strictEqual(apiHealthRes.status, 200);
    assert.strictEqual(apiHealthRes.headers.get('x-powered-by'), null);
    assert.strictEqual(apiHealthRes.headers.get('x-content-type-options'), 'nosniff');
    assert.strictEqual(apiHealthRes.headers.get('x-frame-options'), 'DENY');
    assert.strictEqual(
      apiHealthRes.headers.get('referrer-policy'),
      'strict-origin-when-cross-origin'
    );
    assert.strictEqual(apiHealthRes.headers.get('cross-origin-resource-policy'), 'same-site');

    const frontHomeRes = await fetch(`${frontBase}/`);
    assert.strictEqual(frontHomeRes.status, 200);
    const homeHtml = await frontHomeRes.text();
    assert.ok(homeHtml.includes('FreshMart Neighbourhood Supermarket'));

    const frontEnquiryRes = await fetch(`${frontBase}/enquiry`);
    assert.strictEqual(frontEnquiryRes.status, 200);
    assert.strictEqual(frontEnquiryRes.headers.get('x-powered-by'), null);
    assert.strictEqual(frontEnquiryRes.headers.get('x-content-type-options'), 'nosniff');
    assert.strictEqual(frontEnquiryRes.headers.get('x-frame-options'), 'DENY');
    assert.strictEqual(
      frontEnquiryRes.headers.get('referrer-policy'),
      'strict-origin-when-cross-origin'
    );
    assert.strictEqual(frontEnquiryRes.headers.get('cross-origin-opener-policy'), 'same-origin');
    assert.ok(
      (frontEnquiryRes.headers.get('content-security-policy') || '').includes(
        "frame-ancestors 'none'"
      )
    );
    pass('1. Express/Next.js HTTP security headers and SSR/SSG HTML verified');

    // Check 2: Public enquiry submission via Next BFF proxy -> creates customer + Admin notification
    const pub1 = await fetch(`${frontBase}/api/public/enquiries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Anita Sharma',
        phone: '9876501122',
        email: 'anita.sharma@example.com',
        message: 'Looking for weekly organic vegetable basket.',
      }),
    });
    const pub1Json = await pub1.json();
    assert.strictEqual(pub1.status, 201);
    assert.strictEqual(pub1Json.success, true);

    const adminSession = await loginBff(frontBase, admin.email, TEST_ADMIN_PASSWORD);
    const staff1Session = await loginBff(frontBase, staff1.email, TEST_STAFF_PASSWORD);
    const staff2Session = await loginBff(frontBase, staff2.email, TEST_STAFF_PASSWORD);

    const adminLeadsInit = await bffCall(frontBase, adminSession.jar, '/api/crm/leads');
    assert.strictEqual(adminLeadsInit.status, 200);
    assert.strictEqual(adminLeadsInit.json.data.leads.length, 1);
    const leadId = adminLeadsInit.json.data.leads[0].id;
    pass('2. Public enquiry submission through frontend proxy creates lead and Admin notification');

    // Check 3: Admin notification & unread badge isolation vs Sales Staff
    const adminNotifs1 = await bffCall(frontBase, adminSession.jar, '/api/crm/notifications');
    assert.strictEqual(adminNotifs1.status, 200);
    assert.strictEqual(adminNotifs1.json.data.unreadCount, 1);
    assert.strictEqual(adminNotifs1.json.data.notifications[0].type, 'NEW_CUSTOMER_ENQUIRY');
    assert.strictEqual(adminLeadsInit.json.data.leads[0].unreadEnquiryCount, 1);

    const staff1Notifs0 = await bffCall(
      frontBase,
      staff1Session.jar,
      '/api/crm/notifications/unread-count'
    );
    assert.strictEqual(staff1Notifs0.json.data.unreadCount, 0);
    pass('3. Admin receives NEW_CUSTOMER_ENQUIRY while Sales Staff remains isolated');

    // Check 4: Assignment, Latest Enquiry Sorting & repeat public enquiry notifications
    const assignRes = await bffCall(frontBase, adminSession.jar, `/api/crm/leads/${leadId}/assign`, {
      method: 'PATCH',
      body: { assignedToId: staff1.id },
    });
    assert.strictEqual(assignRes.status, 200);

    await new Promise((r) => setTimeout(r, 25));
    const pub2 = await fetch(`${frontBase}/api/public/enquiries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Rohan Verma',
        phone: '9876501133',
        message: 'Second distinct customer enquiry.',
      }),
    });
    assert.strictEqual(pub2.status, 201);
    const leadsAfterPub2 = await bffCall(frontBase, adminSession.jar, '/api/crm/leads');
    const lead2Id = leadsAfterPub2.json.data.leads.find((l) => l.fullName === 'Rohan Verma').id;

    await new Promise((r) => setTimeout(r, 25));
    const repeatRes = await fetch(`${frontBase}/api/public/enquiries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Anita Sharma',
        phone: '+91 98765 01122',
        message: 'Repeat enquiry adding dairy box.',
      }),
    });
    assert.strictEqual(repeatRes.status, 201);

    const adminSorted = await bffCall(frontBase, adminSession.jar, '/api/crm/leads');
    assert.deepStrictEqual(
      adminSorted.json.data.leads.map((l) => l.id),
      [leadId, lead2Id]
    );
    const staff1Notifs1 = await bffCall(frontBase, staff1Session.jar, '/api/crm/notifications');
    assert.ok(staff1Notifs1.json.data.notifications.some((n) => n.type === 'LEAD_ASSIGNED'));
    assert.ok(
      staff1Notifs1.json.data.notifications.some((n) => n.type === 'REPEAT_CUSTOMER_ENQUIRY')
    );
    const staff2Unread = await bffCall(
      frontBase,
      staff2Session.jar,
      '/api/crm/notifications/unread-count'
    );
    assert.strictEqual(staff2Unread.json.data.unreadCount, 0);
    pass('4. Latest enquiry sorting & repeat public enquiry notifications verified end-to-end');

    // Check 5: Per-user auto-read scoping isolates Admin and Sales Staff unread indicators
    const markLeadRead = await bffCall(
      frontBase,
      adminSession.jar,
      `/api/crm/notifications/lead/${leadId}/read`,
      { method: 'PATCH' }
    );
    assert.strictEqual(markLeadRead.status, 200);
    const adminLeadsAfterRead = await bffCall(frontBase, adminSession.jar, '/api/crm/leads');
    const anitaAdminRow = adminLeadsAfterRead.json.data.leads.find((l) => l.id === leadId);
    assert.strictEqual(anitaAdminRow.unreadEnquiryCount, 0);
    const staff1LeadsStillUnread = await bffCall(frontBase, staff1Session.jar, '/api/crm/leads');
    assert.strictEqual(staff1LeadsStillUnread.json.data.leads[0].unreadEnquiryCount, 1);
    pass('5. Per-user auto-read scoping isolates Admin and Sales Staff unread indicators');

    // Check 6: Staff follow-up/stage notifications to Admin & RBAC blocks
    await bffCall(frontBase, staff1Session.jar, `/api/crm/leads/${leadId}/enquiries`, {
      method: 'POST',
      body: { source: 'PHONE', message: 'Confirmed delivery time via call.' },
    });
    await bffCall(frontBase, staff1Session.jar, `/api/crm/leads/${leadId}/stage`, {
      method: 'PATCH',
      body: { stage: 'NEGOTIATION', note: 'Quoted monthly package.' },
    });
    const adminNotifsAfterStaff = await bffCall(
      frontBase,
      adminSession.jar,
      '/api/crm/notifications'
    );
    const adminTypes = adminNotifsAfterStaff.json.data.notifications.map((n) => n.type);
    assert.ok(adminTypes.includes('FOLLOW_UP_ADDED'));
    assert.ok(adminTypes.includes('SALES_STATUS_UPDATED'));

    const staffDeleteTry = await bffCall(frontBase, staff1Session.jar, `/api/crm/leads/${leadId}`, {
      method: 'DELETE',
    });
    assert.strictEqual(staffDeleteTry.status, 403);

    const crossNotifId = adminNotifsAfterStaff.json.data.notifications[0].id;
    const crossReadTry = await bffCall(
      frontBase,
      staff1Session.jar,
      `/api/crm/notifications/${crossNotifId}/read`,
      { method: 'PATCH' }
    );
    assert.strictEqual(crossReadTry.status, 403);
    pass('6. Staff workflow notifies Admin while RBAC blocks Staff delete and cross-user read');

    // Check 7: Customer soft removal, notification redaction, and Returning Customer restoration
    const delRes = await bffCall(frontBase, adminSession.jar, `/api/crm/leads/${leadId}`, {
      method: 'DELETE',
    });
    assert.strictEqual(delRes.status, 200);

    const leadsAfterDel = await bffCall(frontBase, adminSession.jar, '/api/crm/leads');
    assert.ok(!leadsAfterDel.json.data.leads.some((l) => l.id === leadId));

    const staff1NotifsRedacted = await bffCall(
      frontBase,
      staff1Session.jar,
      '/api/crm/notifications'
    );
    assert.ok(
      staff1NotifsRedacted.json.data.notifications.some((n) => n.type === 'CUSTOMER_REMOVED')
    );
    for (const row of staff1NotifsRedacted.json.data.notifications) {
      assert.strictEqual(row.canAccessLead, false);
      assert.strictEqual(row.leadId, null);
    }

    const returningRes = await fetch(`${frontBase}/api/public/enquiries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Anita Sharma',
        phone: '9876501122',
        message: 'Returning customer wants to restart weekly order.',
      }),
    });
    assert.strictEqual(returningRes.status, 201);
    const leadsAfterReturn = await bffCall(frontBase, adminSession.jar, '/api/crm/leads');
    assert.ok(leadsAfterReturn.json.data.leads.some((l) => l.id === leadId));

    const restoredDetail = await bffCall(frontBase, adminSession.jar, `/api/crm/leads/${leadId}`);
    assert.strictEqual(restoredDetail.status, 200);
    assert.strictEqual(restoredDetail.json.data.lead.currentStage, 'NEW');
    assert.strictEqual(restoredDetail.json.data.lead.assignedToId, null);
    assert.strictEqual(restoredDetail.json.data.lead.enquiries.length, 4);
    const adminNotifsReturn = await bffCall(
      frontBase,
      adminSession.jar,
      '/api/crm/notifications'
    );
    assert.ok(
      adminNotifsReturn.json.data.notifications.some((n) => n.type === 'RETURNING_CUSTOMER')
    );
    pass('7. Customer removal, notification redaction, and Returning Customer restoration verified');

    console.log('\nALL FULL-STACK E2E CHECKS PASSED (7/7)');
  } finally {
    if (nextProc && !nextProc.killed) {
      nextProc.kill('SIGTERM');
    }
    if (backendServer) {
      await new Promise((resolve) => backendServer.close(resolve));
    }
    await resetTestDatabase();
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('E2E FAILURE:', err);
  process.exit(1);
});
