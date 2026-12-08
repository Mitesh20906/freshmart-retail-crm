import { formatStage } from '../lib/format';

const STAGE_CLASS_MAP = {
  NEW: 'badge-new',
  CONTACTED: 'badge-contacted',
  INTERESTED: 'badge-interested',
  NEGOTIATION: 'badge-negotiation',
  WON: 'badge-won',
  LOST: 'badge-lost',
};

export default function StageBadge({ stage }) {
  const cls = STAGE_CLASS_MAP[stage] || 'badge-neutral';
  return <span className={`badge ${cls}`}>{formatStage(stage)}</span>;
}
