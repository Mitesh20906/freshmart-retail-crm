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
  return assignedTo.isActive === false ? `${assignedTo.name} (Inactive)` : assignedTo.name;
}
