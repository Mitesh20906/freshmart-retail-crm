export const PIPELINE_STAGES = [
  'NEW',
  'CONTACTED',
  'INTERESTED',
  'NEGOTIATION',
  'WON',
  'LOST',
];

export const LEAD_SOURCES = ['WEBSITE', 'PHONE', 'WHATSAPP', 'STORE_VISIT'];

const ROLE_LABELS = {
  ADMIN: 'Admin',
  SALES_STAFF: 'Sales Staff',
};

const SOURCE_LABELS = {
  WEBSITE: 'Website',
  PHONE: 'Phone',
  WHATSAPP: 'WhatsApp',
  STORE_VISIT: 'Store Visit',
};

const STAGE_LABELS = {
  NEW: 'New',
  CONTACTED: 'Contacted',
  INTERESTED: 'Interested',
  NEGOTIATION: 'Negotiation',
  WON: 'Won',
  LOST: 'Lost',
};

export function formatRole(role) {
  return ROLE_LABELS[role] || role || 'Staff';
}

export function formatSource(source) {
  return SOURCE_LABELS[source] || source || 'Unknown';
}

export function formatStage(stage) {
  return STAGE_LABELS[stage] || stage || 'Unknown';
}

export function formatAssigneeLabel(assignedTo) {
  if (!assignedTo) return 'Unassigned';
  if (assignedTo.deletedAt) return `${assignedTo.name} (Removed)`;
  return assignedTo.isActive === false ? `${assignedTo.name} (Inactive)` : assignedTo.name;
}

export function formatActorLabel(actor, fallback = 'Public Customer Enquiry') {
  if (!actor) return fallback;
  const roleLabel = formatRole(actor.role);
  const name = actor.name || 'Staff';
  const suffix =
    roleLabel && !name.toLowerCase().includes(roleLabel.toLowerCase())
      ? ` (${roleLabel})`
      : '';
  const statusTag = actor.deletedAt
    ? ' (Removed)'
    : actor.isActive === false
      ? ' (Inactive)'
      : '';
  return `${name}${suffix}${statusTag}`;
}
