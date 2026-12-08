const prisma = require('../config/prisma');
const AppError = require('../utils/AppError');
const notificationService = require('./notification.service');
const {
  normalizePhone,
  normalizeEmail,
  normalizeContact,
} = require('../utils/normalize');

const USER_SUMMARY_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
  deletedAt: true,
};

const LEAD_SUMMARY_INCLUDE = {
  assignedTo: { select: USER_SUMMARY_SELECT },
  createdBy: { select: USER_SUMMARY_SELECT },
  _count: { select: { enquiries: true, stageHistory: true } },
};

const LEAD_DETAIL_INCLUDE = {
  assignedTo: { select: USER_SUMMARY_SELECT },
  createdBy: { select: USER_SUMMARY_SELECT },
  enquiries: {
    orderBy: { createdAt: 'asc' },
    include: {
      submittedBy: { select: USER_SUMMARY_SELECT },
    },
  },
  _count: { select: { enquiries: true, stageHistory: true } },
};

async function validateEligibleAssignee(tx, assignedToId) {
  if (assignedToId === undefined || assignedToId === null) {
    return null;
  }

  const rows = await tx.$queryRaw`
    SELECT id, role, is_active AS "isActive", deleted_at AS "deletedAt"
    FROM "users"
    WHERE id = ${assignedToId}
    FOR UPDATE
  `;
  const user = rows[0];

  if (!user) {
    throw new AppError('Assigned staff user was not found.', 404);
  }

  if (user.deletedAt) {
    throw new AppError('Cannot assign lead to a removed staff account.', 400);
  }

  if (!user.isActive) {
    throw new AppError('Cannot assign lead to an inactive user account.', 400);
  }

  if (user.role !== 'SALES_STAFF') {
    throw new AppError('Leads can only be assigned to active Sales Staff accounts.', 400);
  }

  return user.id;
}

function buildConflictError(isPublic) {
  if (isPublic) {
    return new AppError(
      'We could not process your enquiry with these contact details. Please contact our store team directly for assistance.',
      409,
      null,
      'LEAD_CONTACT_CONFLICT'
    );
  }

  return new AppError(
    'The provided phone number and email match two different existing records. Leads were not merged; please verify the customer details or contact an administrator.',
    409,
    null,
    'LEAD_CONTACT_CONFLICT'
  );
}

async function captureLeadOrEnquiry({
  fullName,
  phone,
  email,
  source,
  message,
  assignedToId,
  actor = null,
}) {
  const isPublic = actor === null;
  const cleanName = fullName.trim();
  const cleanMessage = message.trim();
  const contact = normalizeContact({ phone, email });

  if (!isPublic && actor.role === 'SALES_STAFF') {
    if (
      assignedToId !== undefined &&
      assignedToId !== null &&
      assignedToId !== actor.id
    ) {
      throw new AppError('Sales staff cannot assign leads to other users.', 403);
    }
  }

  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const outcome = await prisma.$transaction(async (tx) => {
        const phoneMatch = contact.normalizedPhone
          ? await tx.lead.findUnique({ where: { normalizedPhone: contact.normalizedPhone } })
          : null;

        const emailMatch = contact.normalizedEmail
          ? await tx.lead.findUnique({ where: { normalizedEmail: contact.normalizedEmail } })
          : null;

        if (phoneMatch && emailMatch && phoneMatch.id !== emailMatch.id) {
          throw buildConflictError(isPublic);
        }

        const existingLead = phoneMatch || emailMatch;

        if (existingLead) {
          // Lock the lead row inside the transaction to prevent concurrent ownership/removal/contact races
          const lockedRows = await tx.$queryRaw`
            SELECT id, full_name AS "fullName", current_stage AS "currentStage", assigned_to_id AS "assignedToId", deleted_at AS "deletedAt"
            FROM "leads"
            WHERE id = ${existingLead.id}
            FOR UPDATE
          `;
          const lockedLead = lockedRows[0];

          if (lockedLead.deletedAt) {
            if (!isPublic) {
              throw new AppError(
                'This customer was previously removed from the active dashboard. Only a new public enquiry restores a removed customer.',
                409
              );
            }

            const now = new Date();
            const enquiry = await tx.enquiry.create({
              data: {
                leadId: existingLead.id,
                source,
                message: cleanMessage,
                submittedById: null,
              },
            });

            // Preserve historical deletedById & lastRemovedAt audit information while restoring lead
            const restoredLead = await tx.lead.update({
              where: { id: existingLead.id },
              data: {
                deletedAt: null,
                restoredAt: now,
                currentStage: 'NEW',
                assignedToId: null,
                lastEnquiryAt: enquiry.createdAt,
              },
            });

            await tx.leadStageHistory.create({
              data: {
                leadId: existingLead.id,
                fromStage: lockedLead.currentStage,
                toStage: 'NEW',
                changedById: null,
                note: 'Previously removed customer returned via public enquiry (Lead restored as New and Unassigned).',
              },
            });

            await notificationService.notifyPublicEnquiryTx(tx, {
              outcomeType: 'RETURNING',
              lead: restoredLead,
              enquiry,
            });

            return {
              isDuplicate: true,
              isRestored: true,
              canViewLeadDetails: false,
              enquiryLogged: true,
            };
          }

          const enquiry = await tx.enquiry.create({
            data: {
              leadId: existingLead.id,
              source,
              message: cleanMessage,
              submittedById: actor ? actor.id : null,
            },
          });

          await tx.lead.update({
            where: { id: existingLead.id },
            data: {
              lastEnquiryAt: enquiry.createdAt,
            },
          });

          if (isPublic) {
            await notificationService.notifyPublicEnquiryTx(tx, {
              outcomeType: 'REPEAT',
              lead: lockedLead,
              enquiry,
            });
          } else if (actor.role === 'SALES_STAFF') {
            await notificationService.notifyFollowUpAddedTx(tx, {
              lead: lockedLead,
              enquiry,
              actor,
            });
          }

          const canViewLeadDetails =
            !isPublic &&
            (actor.role === 'ADMIN' || lockedLead.assignedToId === actor.id);

          if (!canViewLeadDetails) {
            return {
              isDuplicate: true,
              canViewLeadDetails: false,
              enquiryLogged: true,
            };
          }

          const lead = await tx.lead.findUnique({
            where: { id: existingLead.id },
            include: LEAD_DETAIL_INCLUDE,
          });

          return {
            isDuplicate: true,
            canViewLeadDetails: true,
            lead,
            enquiry,
          };
        }

        let resolvedAssigneeForNewLead = null;
        if (!isPublic) {
          if (actor.role === 'SALES_STAFF') {
            resolvedAssigneeForNewLead = actor.id;
          } else if (actor.role === 'ADMIN') {
            resolvedAssigneeForNewLead = await validateEligibleAssignee(tx, assignedToId);
          }
        }

        const now = new Date();
        const createdLead = await tx.lead.create({
          data: {
            fullName: cleanName,
            phone: contact.phone,
            normalizedPhone: contact.normalizedPhone,
            email: contact.email,
            normalizedEmail: contact.normalizedEmail,
            primarySource: source,
            currentStage: 'NEW',
            assignedToId: resolvedAssigneeForNewLead,
            createdById: actor ? actor.id : null,
            lastEnquiryAt: now,
          },
        });

        const enquiry = await tx.enquiry.create({
          data: {
            leadId: createdLead.id,
            source,
            message: cleanMessage,
            submittedById: actor ? actor.id : null,
          },
        });

        await tx.leadStageHistory.create({
          data: {
            leadId: createdLead.id,
            fromStage: null,
            toStage: 'NEW',
            changedById: actor ? actor.id : null,
            note: isPublic
              ? 'Initial enquiry received from public website.'
              : 'Initial lead created.',
          },
        });

        if (isPublic) {
          await notificationService.notifyPublicEnquiryTx(tx, {
            outcomeType: 'NEW',
            lead: createdLead,
            enquiry,
          });

          return {
            isDuplicate: false,
            canViewLeadDetails: false,
            enquiryLogged: true,
          };
        }

        if (resolvedAssigneeForNewLead) {
          await notificationService.notifyLeadAssignmentTx(tx, {
            lead: createdLead,
            previousAssigneeId: null,
            newAssigneeId: resolvedAssigneeForNewLead,
            actorId: actor.id,
          });
        }

        const lead = await tx.lead.findUnique({
          where: { id: createdLead.id },
          include: LEAD_DETAIL_INCLUDE,
        });

        return {
          isDuplicate: false,
          canViewLeadDetails: true,
          lead,
          enquiry,
        };
      });

      return outcome;
    } catch (err) {
      // Recover safely from concurrent insert race conditions on unique contact indexes
      if (err && err.code === 'P2002' && attempt < maxAttempts) {
        continue;
      }
      throw err;
    }
  }

  throw new AppError('Unable to complete lead capture due to concurrent conflict.', 409);
}

async function listLeads(filters, actor) {
  const { page = 1, limit = 20, stage, source, assignedToId, search } = filters;
  const where = {
    deletedAt: null,
  };

  if (actor.role === 'SALES_STAFF') {
    where.assignedToId = actor.id;
  } else if (assignedToId !== undefined) {
    where.assignedToId = assignedToId;
  }

  if (stage !== undefined) {
    where.currentStage = stage;
  }

  if (source !== undefined) {
    where.primarySource = source;
  }

  if (search) {
    where.OR = [
      { fullName: { contains: search, mode: 'insensitive' } },
      { phone: { contains: search, mode: 'insensitive' } },
      { normalizedPhone: { contains: search } },
      { email: { contains: search, mode: 'insensitive' } },
      { normalizedEmail: { contains: search } },
    ];
  }

  const skip = (page - 1) * limit;

  const [leads, total] = await Promise.all([
    prisma.lead.findMany({
      where,
      include: LEAD_SUMMARY_INCLUDE,
      orderBy: [{ lastEnquiryAt: 'desc' }, { id: 'desc' }],
      skip,
      take: limit,
    }),
    prisma.lead.count({ where }),
  ]);

  let unreadCountByLeadId = new Map();
  if (leads.length > 0) {
    const unreadGroups = await prisma.notification.groupBy({
      by: ['leadId'],
      where: {
        userId: actor.id,
        leadId: { in: leads.map((l) => l.id) },
        isRead: false,
        type: { in: notificationService.PUBLIC_ENQUIRY_NOTIFICATION_TYPES },
      },
      _count: { _all: true },
    });
    unreadCountByLeadId = new Map(unreadGroups.map((g) => [g.leadId, g._count._all]));
  }

  return {
    leads: leads.map((lead) => ({
      ...lead,
      unreadEnquiryCount: unreadCountByLeadId.get(lead.id) || 0,
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

async function getLeadById(leadId, actor) {
  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
    include: LEAD_DETAIL_INCLUDE,
  });

  if (!lead || lead.deletedAt) {
    throw new AppError('Lead not found.', 404);
  }

  if (actor.role === 'SALES_STAFF' && lead.assignedToId !== actor.id) {
    throw new AppError('Forbidden: you do not have access to this lead.', 403);
  }

  return lead;
}

async function updateLead(leadId, updates, actor) {
  return prisma.$transaction(async (tx) => {
    const lockedRows = await tx.$queryRaw`
      SELECT id, normalized_phone AS "normalizedPhone", normalized_email AS "normalizedEmail", assigned_to_id AS "assignedToId", deleted_at AS "deletedAt"
      FROM "leads"
      WHERE id = ${leadId}
      FOR UPDATE
    `;
    const existing = lockedRows[0];

    if (!existing || existing.deletedAt) {
      throw new AppError('Lead not found.', 404);
    }

    if (actor.role === 'SALES_STAFF' && existing.assignedToId !== actor.id) {
      throw new AppError('Forbidden: you do not have access to update this lead.', 403);
    }

    const data = {};

    if (updates.fullName !== undefined) {
      data.fullName = updates.fullName.trim();
    }

    let nextNormalizedPhone = existing.normalizedPhone;
    if (updates.phone !== undefined) {
      nextNormalizedPhone = normalizePhone(updates.phone);
      data.phone = updates.phone;
      data.normalizedPhone = nextNormalizedPhone;
    }

    let nextNormalizedEmail = existing.normalizedEmail;
    if (updates.email !== undefined) {
      nextNormalizedEmail = normalizeEmail(updates.email);
      data.email = updates.email;
      data.normalizedEmail = nextNormalizedEmail;
    }

    if (!nextNormalizedPhone && !nextNormalizedEmail) {
      throw new AppError(
        'At least one valid contact identifier (phone or email) must remain on the lead.',
        400
      );
    }

    if (updates.phone !== undefined && nextNormalizedPhone) {
      const phoneConflict = await tx.lead.findFirst({
        where: { normalizedPhone: nextNormalizedPhone, id: { not: leadId } },
        select: { id: true },
      });
      if (phoneConflict) {
        throw new AppError('Another lead already uses this phone number.', 409);
      }
    }

    if (updates.email !== undefined && nextNormalizedEmail) {
      const emailConflict = await tx.lead.findFirst({
        where: { normalizedEmail: nextNormalizedEmail, id: { not: leadId } },
        select: { id: true },
      });
      if (emailConflict) {
        throw new AppError('Another lead already uses this email address.', 409);
      }
    }

    return tx.lead.update({
      where: { id: leadId },
      data,
      include: LEAD_DETAIL_INCLUDE,
    });
  });
}

async function assignLead(leadId, assignedToId, actor = null) {
  return prisma.$transaction(async (tx) => {
    const lockedRows = await tx.$queryRaw`
      SELECT id, full_name AS "fullName", assigned_to_id AS "assignedToId", deleted_at AS "deletedAt"
      FROM "leads"
      WHERE id = ${leadId}
      FOR UPDATE
    `;
    const existing = lockedRows[0];

    if (!existing || existing.deletedAt) {
      throw new AppError('Lead not found.', 404);
    }

    const validAssigneeId = await validateEligibleAssignee(tx, assignedToId);

    const updatedLead = await tx.lead.update({
      where: { id: leadId },
      data: { assignedToId: validAssigneeId },
      include: LEAD_DETAIL_INCLUDE,
    });

    if (existing.assignedToId !== validAssigneeId) {
      await notificationService.notifyLeadAssignmentTx(tx, {
        lead: updatedLead,
        previousAssigneeId: existing.assignedToId,
        newAssigneeId: validAssigneeId,
        actorId: actor ? actor.id : null,
      });
    }

    return updatedLead;
  });
}

async function updateLeadStage(leadId, { stage, note = null }, actor) {
  return prisma.$transaction(async (tx) => {
    const lockedRows = await tx.$queryRaw`
      SELECT id, full_name AS "fullName", current_stage AS "currentStage", assigned_to_id AS "assignedToId", deleted_at AS "deletedAt"
      FROM "leads"
      WHERE id = ${leadId}
      FOR UPDATE
    `;
    const existing = lockedRows[0];

    if (!existing || existing.deletedAt) {
      throw new AppError('Lead not found.', 404);
    }

    if (actor.role === 'SALES_STAFF' && existing.assignedToId !== actor.id) {
      throw new AppError(
        'Forbidden: you do not have access to update this lead stage.',
        403
      );
    }

    if (existing.currentStage === stage) {
      throw new AppError(
        `Lead is already in the "${stage}" pipeline stage.`,
        400
      );
    }

    await tx.lead.update({
      where: { id: leadId },
      data: { currentStage: stage },
    });

    const historyEntry = await tx.leadStageHistory.create({
      data: {
        leadId,
        fromStage: existing.currentStage,
        toStage: stage,
        changedById: actor.id,
        note,
      },
      include: {
        changedBy: { select: USER_SUMMARY_SELECT },
      },
    });

    await notificationService.notifyStageUpdatedTx(tx, {
      lead: existing,
      historyEntry,
      actor,
    });

    const lead = await tx.lead.findUnique({
      where: { id: leadId },
      include: LEAD_DETAIL_INCLUDE,
    });

    return {
      lead,
      historyEntry,
    };
  });
}

async function getLeadHistory(leadId, actor) {
  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
    select: {
      id: true,
      currentStage: true,
      assignedToId: true,
      deletedAt: true,
    },
  });

  if (!lead || lead.deletedAt) {
    throw new AppError('Lead not found.', 404);
  }

  if (actor.role === 'SALES_STAFF' && lead.assignedToId !== actor.id) {
    throw new AppError(
      'Forbidden: you do not have access to this lead history.',
      403
    );
  }

  const history = await prisma.leadStageHistory.findMany({
    where: { leadId },
    orderBy: [{ changedAt: 'asc' }, { id: 'asc' }],
    include: {
      changedBy: { select: USER_SUMMARY_SELECT },
    },
  });

  return {
    leadId: lead.id,
    currentStage: lead.currentStage,
    history,
  };
}

async function addLeadEnquiry(leadId, { source, message }, actor) {
  return prisma.$transaction(async (tx) => {
    const lockedRows = await tx.$queryRaw`
      SELECT id, full_name AS "fullName", assigned_to_id AS "assignedToId", deleted_at AS "deletedAt"
      FROM "leads"
      WHERE id = ${leadId}
      FOR UPDATE
    `;
    const existing = lockedRows[0];

    if (!existing || existing.deletedAt) {
      throw new AppError('Lead not found.', 404);
    }

    if (actor.role === 'SALES_STAFF' && existing.assignedToId !== actor.id) {
      throw new AppError(
        'Forbidden: you do not have access to add enquiries to this lead.',
        403
      );
    }

    const enquiry = await tx.enquiry.create({
      data: {
        leadId,
        source,
        message: message.trim(),
        submittedById: actor.id,
      },
      include: {
        submittedBy: { select: USER_SUMMARY_SELECT },
      },
    });

    await tx.lead.update({
      where: { id: leadId },
      data: { lastEnquiryAt: enquiry.createdAt },
    });

    await notificationService.notifyFollowUpAddedTx(tx, {
      lead: existing,
      enquiry,
      actor,
    });

    const lead = await tx.lead.findUnique({
      where: { id: leadId },
      include: LEAD_DETAIL_INCLUDE,
    });

    return {
      lead,
      enquiry,
    };
  });
}

async function removeLead(leadId, actingAdmin) {
  return prisma.$transaction(async (tx) => {
    const lockedRows = await tx.$queryRaw`
      SELECT id, full_name AS "fullName", current_stage AS "currentStage", assigned_to_id AS "assignedToId", deleted_at AS "deletedAt"
      FROM "leads"
      WHERE id = ${leadId}
      FOR UPDATE
    `;
    const existing = lockedRows[0];

    if (!existing) {
      throw new AppError('Lead not found.', 404);
    }

    if (existing.deletedAt) {
      throw new AppError('Customer lead has already been removed.', 404);
    }

    const now = new Date();
    const removedLead = await tx.lead.update({
      where: { id: leadId },
      data: {
        deletedAt: now,
        lastRemovedAt: now,
        deletedById: actingAdmin.id,
        assignedToId: null,
      },
      include: LEAD_SUMMARY_INCLUDE,
    });

    await tx.leadStageHistory.create({
      data: {
        leadId,
        fromStage: existing.currentStage,
        toStage: existing.currentStage,
        changedById: actingAdmin.id,
        note: 'Customer removed from active dashboard.',
      },
    });

    await notificationService.notifyCustomerRemovedTx(tx, {
      lead: existing,
      previousAssigneeId: existing.assignedToId,
      actingAdmin,
    });

    return {
      lead: removedLead,
      previousAssigneeId: existing.assignedToId,
    };
  });
}

module.exports = {
  captureLeadOrEnquiry,
  listLeads,
  getLeadById,
  updateLead,
  assignLead,
  updateLeadStage,
  getLeadHistory,
  addLeadEnquiry,
  removeLead,
};
