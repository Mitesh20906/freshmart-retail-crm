require('dotenv').config();

const bcrypt = require('bcrypt');
const prisma = require('../src/config/prisma');

const BCRYPT_ROUNDS = 10;

async function main() {
  const adminEmail = (process.env.SEED_ADMIN_EMAIL || 'admin@freshmart.local').trim().toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  const staffPassword = process.env.SEED_STAFF_PASSWORD;

  if (!adminPassword || !staffPassword) {
    throw new Error(
      'Missing SEED_ADMIN_PASSWORD or SEED_STAFF_PASSWORD in backend/.env. Set private seed passwords before running seed.'
    );
  }

  const adminPasswordHash = await bcrypt.hash(adminPassword, BCRYPT_ROUNDS);
  const staffPasswordHash = await bcrypt.hash(staffPassword, BCRYPT_ROUNDS);

  // 1. Seed 1 Admin and 2 Sales Staff (idempotent upsert by unique email)
  const admin = await prisma.user.upsert({
    where: { email: adminEmail },
    update: { name: 'Store Manager (Admin)', role: 'ADMIN', isActive: true },
    create: {
      name: 'Store Manager (Admin)',
      email: adminEmail,
      passwordHash: adminPasswordHash,
      role: 'ADMIN',
      isActive: true,
    },
  });

  const ananya = await prisma.user.upsert({
    where: { email: 'ananya.sales@freshmart.local' },
    update: { name: 'Ananya Rao', role: 'SALES_STAFF', isActive: true },
    create: {
      name: 'Ananya Rao',
      email: 'ananya.sales@freshmart.local',
      passwordHash: staffPasswordHash,
      role: 'SALES_STAFF',
      isActive: true,
    },
  });

  const rohit = await prisma.user.upsert({
    where: { email: 'rohit.sales@freshmart.local' },
    update: { name: 'Rohit Mehta', role: 'SALES_STAFF', isActive: true },
    create: {
      name: 'Rohit Mehta',
      email: 'rohit.sales@freshmart.local',
      passwordHash: staffPasswordHash,
      role: 'SALES_STAFF',
      isActive: true,
    },
  });

  // 2. Seed 5 fictional customer leads with sample enquiries and stage history
  const seedLeads = [
    {
      fullName: 'Priya Sharma',
      phone: '+91 98765-43210',
      normalizedPhone: '919876543210',
      email: 'Priya.Sharma@example.com',
      normalizedEmail: 'priya.sharma@example.com',
      primarySource: 'WEBSITE',
      currentStage: 'INTERESTED',
      assignedToId: ananya.id,
      createdById: null,
      enquiries: [
        {
          source: 'WEBSITE',
          message: 'Looking for weekly home delivery of organic vegetables and dairy.',
          submittedById: null,
        },
        {
          source: 'WHATSAPP',
          message: 'Messaged on WhatsApp asking about weekend delivery time slots.',
          submittedById: ananya.id,
        },
      ],
      history: [
        {
          fromStage: null,
          toStage: 'NEW',
          changedById: null,
          note: 'Initial enquiry received from public website.',
        },
        {
          fromStage: 'NEW',
          toStage: 'CONTACTED',
          changedById: ananya.id,
          note: 'Called customer to confirm neighborhood delivery availability.',
        },
        {
          fromStage: 'CONTACTED',
          toStage: 'INTERESTED',
          changedById: ananya.id,
          note: 'Customer asked for weekly subscription pricing.',
        },
      ],
    },
    {
      fullName: 'Ramesh Patel',
      phone: '98112 23344',
      normalizedPhone: '919811223344',
      email: null,
      normalizedEmail: null,
      primarySource: 'PHONE',
      currentStage: 'CONTACTED',
      assignedToId: rohit.id,
      createdById: rohit.id,
      enquiries: [
        {
          source: 'PHONE',
          message: 'Called store regarding bulk rice and cooking oil pricing for a family event.',
          submittedById: rohit.id,
        },
      ],
      history: [
        {
          fromStage: null,
          toStage: 'NEW',
          changedById: rohit.id,
          note: 'Lead logged from incoming phone enquiry.',
        },
        {
          fromStage: 'NEW',
          toStage: 'CONTACTED',
          changedById: rohit.id,
          note: 'Shared bulk grocery price sheet over phone.',
        },
      ],
    },
    {
      fullName: 'Meera Nair',
      phone: '+91 98223 34455',
      normalizedPhone: '919822334455',
      email: 'meera.nair@example.com',
      normalizedEmail: 'meera.nair@example.com',
      primarySource: 'WHATSAPP',
      currentStage: 'NEGOTIATION',
      assignedToId: ananya.id,
      createdById: admin.id,
      enquiries: [
        {
          source: 'WHATSAPP',
          message: 'Enquired on WhatsApp for monthly office pantry snack and beverage supply.',
          submittedById: admin.id,
        },
        {
          source: 'PHONE',
          message: 'Discussed monthly invoice terms and requested a 5% corporate discount.',
          submittedById: ananya.id,
        },
      ],
      history: [
        {
          fromStage: null,
          toStage: 'NEW',
          changedById: admin.id,
          note: 'Lead recorded from store WhatsApp desk.',
        },
        {
          fromStage: 'NEW',
          toStage: 'CONTACTED',
          changedById: ananya.id,
          note: 'Sent office pantry catalog.',
        },
        {
          fromStage: 'CONTACTED',
          toStage: 'INTERESTED',
          changedById: ananya.id,
          note: 'Office admin shortlisted FreshMart weekly supply.',
        },
        {
          fromStage: 'INTERESTED',
          toStage: 'NEGOTIATION',
          changedById: ananya.id,
          note: 'Reviewing corporate discount options with store manager.',
        },
      ],
    },
    {
      fullName: 'Arjun Verma',
      phone: null,
      normalizedPhone: null,
      email: 'arjun.verma@example.com',
      normalizedEmail: 'arjun.verma@example.com',
      primarySource: 'WEBSITE',
      currentStage: 'NEW',
      assignedToId: null,
      createdById: null,
      enquiries: [
        {
          source: 'WEBSITE',
          message: 'Submitted web form asking if gluten-free bakery items are available.',
          submittedById: null,
        },
      ],
      history: [
        {
          fromStage: null,
          toStage: 'NEW',
          changedById: null,
          note: 'Unassigned public website enquiry awaiting Admin assignment.',
        },
      ],
    },
    {
      fullName: 'Kavita Joshi',
      phone: '9833445566',
      normalizedPhone: '919833445566',
      email: 'kavita.joshi@example.com',
      normalizedEmail: 'kavita.joshi@example.com',
      primarySource: 'STORE_VISIT',
      currentStage: 'WON',
      assignedToId: rohit.id,
      createdById: rohit.id,
      enquiries: [
        {
          source: 'STORE_VISIT',
          message: 'Visited store helpdesk to enroll in Platinum Loyalty and festive fruit hampers.',
          submittedById: rohit.id,
        },
      ],
      history: [
        {
          fromStage: null,
          toStage: 'NEW',
          changedById: rohit.id,
          note: 'Walk-in enquiry logged at store desk.',
        },
        {
          fromStage: 'NEW',
          toStage: 'CONTACTED',
          changedById: rohit.id,
          note: 'Explained Platinum Loyalty benefits and hamper tiers.',
        },
        {
          fromStage: 'CONTACTED',
          toStage: 'INTERESTED',
          changedById: rohit.id,
          note: 'Selected 10 festive fruit hampers.',
        },
        {
          fromStage: 'INTERESTED',
          toStage: 'NEGOTIATION',
          changedById: rohit.id,
          note: 'Confirmed custom packaging and delivery date.',
        },
        {
          fromStage: 'NEGOTIATION',
          toStage: 'WON',
          changedById: rohit.id,
          note: 'Order confirmed and loyalty membership activated.',
        },
      ],
    },
  ];

  for (const item of seedLeads) {
    const existingLead = await prisma.lead.findFirst({
      where: {
        OR: [
          ...(item.normalizedPhone ? [{ normalizedPhone: item.normalizedPhone }] : []),
          ...(item.normalizedEmail ? [{ normalizedEmail: item.normalizedEmail }] : []),
        ],
      },
    });

    if (!existingLead) {
      await prisma.$transaction(async (tx) => {
        const createdLead = await tx.lead.create({
          data: {
            fullName: item.fullName,
            phone: item.phone,
            normalizedPhone: item.normalizedPhone,
            email: item.email,
            normalizedEmail: item.normalizedEmail,
            primarySource: item.primarySource,
            currentStage: item.currentStage,
            assignedToId: item.assignedToId,
            createdById: item.createdById,
          },
        });

        await tx.enquiry.createMany({
          data: item.enquiries.map((e) => ({
            leadId: createdLead.id,
            source: e.source,
            message: e.message,
            submittedById: e.submittedById,
          })),
        });

        await tx.leadStageHistory.createMany({
          data: item.history.map((h) => ({
            leadId: createdLead.id,
            fromStage: h.fromStage,
            toStage: h.toStage,
            changedById: h.changedById,
            note: h.note,
          })),
        });
      });
    } else {
      const enquiryCount = await prisma.enquiry.count({ where: { leadId: existingLead.id } });
      if (enquiryCount === 0) {
        await prisma.enquiry.createMany({
          data: item.enquiries.map((e) => ({
            leadId: existingLead.id,
            source: e.source,
            message: e.message,
            submittedById: e.submittedById,
          })),
        });
      }

      const historyCount = await prisma.leadStageHistory.count({
        where: { leadId: existingLead.id },
      });
      if (historyCount === 0) {
        await prisma.leadStageHistory.createMany({
          data: item.history.map((h) => ({
            leadId: existingLead.id,
            fromStage: h.fromStage,
            toStage: h.toStage,
            changedById: h.changedById,
            note: h.note,
          })),
        });
      }
    }
  }

  const [userCount, leadCount, enquiryCount, historyCount] = await Promise.all([
    prisma.user.count(),
    prisma.lead.count(),
    prisma.enquiry.count(),
    prisma.leadStageHistory.count(),
  ]);

  console.log('Seed completed successfully:', {
    users: userCount,
    leads: leadCount,
    enquiries: enquiryCount,
    leadStageHistory: historyCount,
  });
}

main()
  .catch((error) => {
    console.error('Seed failed:', error.message);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
