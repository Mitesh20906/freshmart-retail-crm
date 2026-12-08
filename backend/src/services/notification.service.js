const crypto = require('crypto');
const prisma = require('../config/prisma');
const AppError = require('../utils/AppError');

const PUBLIC_ENQUIRY_NOTIFICATION_TYPES = [
  'NEW_CUSTOMER_ENQUIRY',
  'REPEAT_CUSTOMER_ENQUIRY',
  'RETURNING_CUSTOMER',
];

const STAGE_LABELS = {
  NEW: 'New',
  CONTACTED: 'Contacted',
  INTERESTED: 'Interested',
  NEGOTIATION: 'Negotiation',
  WON: 'Won',
  LOST: 'Lost',
};

function stageLabel(stage) {
  return STAGE_LABELS[stage] || stage;
}

async function getActiveAdminIds(tx, excludeUserId = null) {
  const admins = await tx.user.findMany({
    where: {
      role: 'ADMIN',
      isActive: true,
      deletedAt: null,
      ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
    },
    select: { id: true },
  });
  return admins.map((a) => a.id);
}

async function getEligibleNotificationUser(tx, userId) {
  if (!userId) return null;
  return tx.user.findFirst({
    where: {
      id: userId,
      isActive: true,
      deletedAt: null,
    },
    select: { id: true, role: true },
  });
}

async function insertNotificationsTx(tx, rows) {
  if (!rows || rows.length === 0) return;
  await tx.notification.createMany({
    data: rows,
    skipDuplicates: true,
  });
}

async function notifyPublicEnquiryTx(tx, { outcomeType, lead, enquiry }) {
  const adminIds = await getActiveAdminIds(tx);
  const rows = [];

  if (outcomeType === 'NEW') {
    for (const adminId of adminIds) {
      rows.push({
        userId: adminId,
        type: 'NEW_CUSTOMER_ENQUIRY',
        title: 'New Customer Enquiry',
        message: `${lead.fullName} submitted a new website enquiry.`,
        leadId: lead.id,
        enquiryId: enquiry.id,
        eventKey: `pub_new:${enquiry.id}`,
      });
    }
  } else if (outcomeType === 'RETURNING') {
    for (const adminId of adminIds) {
      rows.push({
        userId: adminId,
        type: 'RETURNING_CUSTOMER',
        title: 'Returning Customer',
        message: `Previously removed customer ${lead.fullName} submitted a new enquiry and was restored as New (Unassigned).`,
        leadId: lead.id,
        enquiryId: enquiry.id,
        eventKey: `pub_returning:${enquiry.id}`,
      });
    }
  } else if (outcomeType === 'REPEAT') {
    for (const adminId of adminIds) {
      rows.push({
        userId: adminId,
        type: 'REPEAT_CUSTOMER_ENQUIRY',
        title: 'Repeat Customer Enquiry',
        message: `${lead.fullName} submitted another website enquiry.`,
        leadId: lead.id,
        enquiryId: enquiry.id,
        eventKey: `pub_repeat:${enquiry.id}`,
      });
    }

    if (lead.assignedToId) {
      const assignedStaff = await getEligibleNotificationUser(tx, lead.assignedToId);
      if (assignedStaff && assignedStaff.role === 'SALES_STAFF') {
        rows.push({
          userId: assignedStaff.id,
          type: 'REPEAT_CUSTOMER_ENQUIRY',
          title: 'Repeat Customer Enquiry',
          message: `Your assigned customer ${lead.fullName} submitted another website enquiry.`,
          leadId: lead.id,
          enquiryId: enquiry.id,
          eventKey: `pub_repeat:${enquiry.id}`,
        });
      }
    }
  }

  await insertNotificationsTx(tx, rows);
}

async function notifyLeadAssignmentTx(tx, { lead, previousAssigneeId, newAssigneeId, actorId = null }) {
  const nonce = crypto.randomBytes(6).toString('hex');
  const rows = [];

  if (!previousAssigneeId && newAssigneeId) {
    if (newAssigneeId !== actorId) {
      const target = await getEligibleNotificationUser(tx, newAssigneeId);
      if (target) {
        rows.push({
          userId: target.id,
          type: 'LEAD_ASSIGNED',
          title: 'New Lead Assigned',
          message: `Customer ${lead.fullName} has been assigned to you.`,
          leadId: lead.id,
          eventKey: `assign:${lead.id}:${nonce}:new`,
        });
      }
    }
  } else if (previousAssigneeId && newAssigneeId && previousAssigneeId !== newAssigneeId) {
    if (newAssigneeId !== actorId) {
      const newTarget = await getEligibleNotificationUser(tx, newAssigneeId);
      if (newTarget) {
        rows.push({
          userId: newTarget.id,
          type: 'LEAD_REASSIGNED',
          title: 'Lead Assigned to You',
          message: `Customer ${lead.fullName} has been assigned to you.`,
          leadId: lead.id,
          eventKey: `reassign:${lead.id}:${nonce}:to`,
        });
      }
    }

    if (previousAssigneeId !== actorId) {
      const prevTarget = await getEligibleNotificationUser(tx, previousAssigneeId);
      if (prevTarget) {
        rows.push({
          userId: prevTarget.id,
          type: 'LEAD_REASSIGNED',
          title: 'Lead Reassigned',
          message: 'A customer lead previously assigned to you has been reassigned.',
          leadId: lead.id,
          eventKey: `reassign:${lead.id}:${nonce}:from`,
        });
      }
    }
  } else if (previousAssigneeId && !newAssigneeId) {
    if (previousAssigneeId !== actorId) {
      const prevTarget = await getEligibleNotificationUser(tx, previousAssigneeId);
      if (prevTarget) {
        rows.push({
          userId: prevTarget.id,
          type: 'LEAD_UNASSIGNED',
          title: 'Lead Unassigned',
          message: 'A customer lead previously assigned to you has been unassigned.',
          leadId: lead.id,
          eventKey: `unassign:${lead.id}:${nonce}:from`,
        });
      }
    }
  }

  await insertNotificationsTx(tx, rows);
}

async function notifyFollowUpAddedTx(tx, { lead, enquiry, actor }) {
  if (!actor || actor.role !== 'SALES_STAFF') return;
  const adminIds = await getActiveAdminIds(tx, actor.id);
  const rows = adminIds.map((adminId) => ({
    userId: adminId,
    type: 'FOLLOW_UP_ADDED',
    title: 'Follow-up Added',
    message: `${actor.name} recorded a follow-up for ${lead.fullName}.`,
    leadId: lead.id,
    enquiryId: enquiry.id,
    eventKey: `followup:${enquiry.id}`,
  }));
  await insertNotificationsTx(tx, rows);
}

async function notifyStageUpdatedTx(tx, { lead, historyEntry, actor }) {
  if (!actor || actor.role !== 'SALES_STAFF') return;
  const adminIds = await getActiveAdminIds(tx, actor.id);
  const rows = adminIds.map((adminId) => ({
    userId: adminId,
    type: 'SALES_STATUS_UPDATED',
    title: 'Sales Status Updated',
    message: `${actor.name} updated ${lead.fullName} from ${stageLabel(historyEntry.fromStage)} to ${stageLabel(historyEntry.toStage)}.`,
    leadId: lead.id,
    eventKey: `stage:${historyEntry.id}`,
  }));
  await insertNotificationsTx(tx, rows);
}

async function notifyCustomerRemovedTx(tx, { lead, previousAssigneeId, actingAdmin }) {
  if (!previousAssigneeId || previousAssigneeId === actingAdmin.id) return;
  const prevTarget = await getEligibleNotificationUser(tx, previousAssigneeId);
  if (!prevTarget) return;

  const nonce = crypto.randomBytes(6).toString('hex');
  await insertNotificationsTx(tx, [
    {
      userId: prevTarget.id,
      type: 'CUSTOMER_REMOVED',
      title: 'Customer Removed',
      message: 'A customer previously assigned to you was removed from your active list.',
      leadId: lead.id,
      eventKey: `lead_removed:${lead.id}:${nonce}`,
    },
  ]);
}

function serializeNotificationForActor(notification, actor) {
  const lead = notification.lead;
  const isRemovedLead = Boolean(lead && lead.deletedAt !== null);
  const hasPermission = Boolean(
    notification.leadId &&
      lead &&
      !isRemovedLead &&
      (actor.role === 'ADMIN' || lead.assignedToId === actor.id)
  );

  if (hasPermission) {
    return {
      id: notification.id,
      type: notification.type,
      title: notification.title,
      message: notification.message,
      leadId: notification.leadId,
      enquiryId: notification.enquiryId,
      isRead: notification.isRead,
      readAt: notification.readAt,
      createdAt: notification.createdAt,
      canAccessLead: true,
      inaccessibleReason: null,
    };
  }

  let inaccessibleReason = 'This customer record is no longer accessible.';
  let safeMessage = 'Customer details are hidden because you no longer have access.';

  if (isRemovedLead || notification.type === 'CUSTOMER_REMOVED') {
    inaccessibleReason = 'This customer has been removed from the active dashboard.';
    safeMessage =
      notification.type === 'CUSTOMER_REMOVED'
        ? 'A customer previously assigned to you was removed from your active list.'
        : 'This notification refers to a customer that has since been removed.';
  } else if (actor.role === 'SALES_STAFF') {
    inaccessibleReason = 'This customer lead is no longer assigned to you.';
    if (notification.type === 'LEAD_UNASSIGNED') {
      safeMessage = 'A customer lead previously assigned to you has been unassigned.';
    } else if (notification.type === 'LEAD_REASSIGNED') {
      safeMessage = 'A customer lead previously assigned to you has been reassigned.';
    } else {
      safeMessage = 'Customer details are hidden because this lead is no longer assigned to you.';
    }
  }

  return {
    id: notification.id,
    type: notification.type,
    title: notification.title,
    message: safeMessage,
    leadId: null,
    enquiryId: null,
    isRead: notification.isRead,
    readAt: notification.readAt,
    createdAt: notification.createdAt,
    canAccessLead: false,
    inaccessibleReason,
  };
}

async function listNotifications({ page = 1, limit = 20 }, actor) {
  const skip = (page - 1) * limit;
  const where = { userId: actor.id };

  const [rows, total, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip,
      take: limit,
      include: {
        lead: {
          select: {
            id: true,
            assignedToId: true,
            deletedAt: true,
          },
        },
      },
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { userId: actor.id, isRead: false } }),
  ]);

  return {
    notifications: rows.map((row) => serializeNotificationForActor(row, actor)),
    unreadCount,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

async function getUnreadCount(actor) {
  const unreadCount = await prisma.notification.count({
    where: {
      userId: actor.id,
      isRead: false,
    },
  });
  return { unreadCount };
}

async function markAsRead(notificationId, actor) {
  const existing = await prisma.notification.findUnique({
    where: { id: notificationId },
    include: {
      lead: {
        select: {
          id: true,
          assignedToId: true,
          deletedAt: true,
        },
      },
    },
  });

  if (!existing) {
    throw new AppError('Notification not found.', 404);
  }

  if (existing.userId !== actor.id) {
    throw new AppError('Forbidden: you cannot access another user notification.', 403);
  }

  const updated = existing.isRead
    ? existing
    : await prisma.notification.update({
        where: { id: notificationId },
        data: {
          isRead: true,
          readAt: new Date(),
        },
        include: {
          lead: {
            select: {
              id: true,
              assignedToId: true,
              deletedAt: true,
            },
          },
        },
      });

  const unreadCount = await prisma.notification.count({
    where: { userId: actor.id, isRead: false },
  });

  return {
    notification: serializeNotificationForActor(updated, actor),
    unreadCount,
  };
}

async function markAllAsRead(actor) {
  const result = await prisma.notification.updateMany({
    where: {
      userId: actor.id,
      isRead: false,
    },
    data: {
      isRead: true,
      readAt: new Date(),
    },
  });

  return {
    updatedCount: result.count,
    unreadCount: 0,
  };
}

async function markLeadEnquiriesAsRead(leadId, actor) {
  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
    select: {
      id: true,
      assignedToId: true,
      deletedAt: true,
    },
  });

  if (!lead || lead.deletedAt) {
    throw new AppError('Lead not found.', 404);
  }

  if (actor.role === 'SALES_STAFF' && lead.assignedToId !== actor.id) {
    throw new AppError('Forbidden: you do not have access to this lead.', 403);
  }

  const result = await prisma.notification.updateMany({
    where: {
      userId: actor.id,
      leadId,
      isRead: false,
      type: {
        in: PUBLIC_ENQUIRY_NOTIFICATION_TYPES,
      },
    },
    data: {
      isRead: true,
      readAt: new Date(),
    },
  });

  const unreadCount = await prisma.notification.count({
    where: { userId: actor.id, isRead: false },
  });

  return {
    updatedCount: result.count,
    unreadCount,
  };
}

module.exports = {
  PUBLIC_ENQUIRY_NOTIFICATION_TYPES,
  insertNotificationsTx,
  notifyPublicEnquiryTx,
  notifyLeadAssignmentTx,
  notifyFollowUpAddedTx,
  notifyStageUpdatedTx,
  notifyCustomerRemovedTx,
  listNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
  markLeadEnquiriesAsRead,
};
