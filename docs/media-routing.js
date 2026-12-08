// Shared worker names: switching the label does not reset the same service's cooldown.
export const PRIMARY_MEDIA_AGENT = 'antigravity';

export function mediaAgentFamily(name) {
  const id = String(name || '').trim().toLowerCase();
  if (/^(?:antigravity|neon)(?:[-_]|$)/.test(id)) return PRIMARY_MEDIA_AGENT;
  if (/^codex(?:[-_]|$)/.test(id)) return 'codex';
  if (/^dot(?:[-_]|$)/.test(id)) return 'dot';
  return id;
}

export function isBackupMediaAgent(name) {
  return ['codex', 'dot'].includes(mediaAgentFamily(name));
}
