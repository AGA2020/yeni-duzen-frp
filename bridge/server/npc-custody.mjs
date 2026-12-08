import { npcIsHeld } from '../../docs/items.js';

const statusFields = new Set(['custody', 'status', 'currentNotes', 'cooperation', 'trust', 'trustDelta', 'trustReason']);
const clip = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';

export function npcEscapePending(state, npcId) {
  return Boolean(state?.pendingNpcEscapes && Object.hasOwn(state.pendingNpcEscapes, npcId));
}

export function npcEscapesForGm(state) {
  return Object.values(state.pendingNpcEscapes || {}).map((entry) => entry.witness ? {
    ...entry,
    reportHint: `${entry.intercepted ? 'Nöbetçi müdahale etti, tutsak kaçtı.' : 'Nöbetçi kaçışı fark etti.'} Haberi ekibe ulaştırabiliyorsa oyuncuların sormasını beklemeden npcCustodyPatch.report ile repliğini ilet. Henüz ekibe ulaşamıyorsa haber beklesin.`
  } : entry);
}

export function preserveKnownCustody(patch, locked) {
  if (!locked.has(patch.id) || !Object.keys(patch).some((key) => statusFields.has(key))) return patch;
  return Object.fromEntries(Object.entries(patch).filter(([key]) => !statusFields.has(key)));
}

function isPublicEvidence(entry, id) {
  return entry?.id === id && ['narration', 'npc'].includes(entry.type || 'narration') && Boolean(clip(entry.text, 1));
}

/** Keep the escape note private and build a separate public patch only after a witnessed disclosure. */
export function planNpcCustody(state, reply) {
  const pending = new Map(Object.entries(state?.pendingNpcEscapes || {}));
  const locked = new Set(pending.keys());
  const reveals = [];
  const reports = [];
  const stopped = [];
  if (!Object.hasOwn(reply, 'npcCustodyPatch')) return { locked, reveals, reports, stopped };
  const patch = reply.npcCustodyPatch;
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return { error: 'npcCustodyPatch bir nesne olmalı. Geçerli diziler escape, intercept, notice, report ve reveal.' };
  }
  for (const [key, entries] of Object.entries(patch)) {
    if (!['escape', 'intercept', 'notice', 'report', 'reveal'].includes(key) || !Array.isArray(entries)) {
      return { error: `npcCustodyPatch.${key} geçersiz. escape, intercept, notice, report ve reveal dizi olmalı.` };
    }
  }

  const npcs = Array.isArray(state?.codex?.npcs) ? state.codex.npcs : [];
  const rememberEscape = (entry, npc, witness = '') => {
    const npcId = npc.id;
    const previous = pending.get(npcId);
    const note = clip(entry.note, 240) || previous?.note;
    pending.set(npcId, {
      ...previous,
      npcId,
      name: clip(npc.name, 80) || npcId,
      escapedTurn: previous?.escapedTurn ?? (state.turnNumber || 0),
      ...(witness ? { witness, noticedTurn: state.turnNumber || 0, intercepted: true } : {}),
      ...(note ? { note } : {})
    });
    locked.add(npcId);
  };
  for (const entry of patch.escape || []) {
    const npcId = entry?.npcId;
    const npc = npcs.find((record) => record?.id === npcId);
    if (!npcId || !npc || (!npcIsHeld(npc) && !pending.has(npcId))) {
      return { error: `npcCustodyPatch.escape: "${npcId || '?'}" tutsak NPC kaydı olmalı.` };
    }
    rememberEscape(entry, npc);
  }

  for (const entry of patch.intercept || []) {
    const npcId = entry?.npcId;
    const npc = npcs.find((record) => record?.id === npcId);
    const witness = clip(entry?.witness, 80);
    if (!npcId || !npcIsHeld(npc) || locked.has(npcId) || !witness) {
      return { error: `npcCustodyPatch.intercept: "${npcId || '?'}" için tutsak NPC, witness adı ve henüz çözümlenmemiş bir girişim gerekli.` };
    }
    if (entry.outcome === 'escaped') {
      rememberEscape(entry, npc, witness);
    } else if (entry.outcome === 'stopped') {
      stopped.push({ npcId, name: clip(npc.name, 80) || npcId, witness });
      locked.add(npcId);
    } else {
      return { error: `npcCustodyPatch.intercept: "${npcId}" için GM outcome olarak stopped veya escaped yazmalı.` };
    }
  }

  for (const entry of patch.notice || []) {
    const npcId = entry?.npcId;
    const escaped = pending.get(npcId);
    const witness = clip(entry?.witness, 80);
    if (!escaped || !witness) {
      return { error: `npcCustodyPatch.notice: "${npcId || '?'}" için bekleyen kaçış ve haberi fark eden nöbetçinin witness adı gerekli.` };
    }
    pending.set(npcId, { ...escaped, witness, noticedTurn: escaped.noticedTurn ?? (state.turnNumber || 0) });
  }

  const publish = (entry) => {
    reveals.push({ npcId: entry.npcId, status: clip(entry.status, 160) || 'Kaçtı', currentNotes: clip(entry.currentNotes, 160) });
    pending.delete(entry.npcId);
  };
  const incomingFeed = Array.isArray(reply.feedEntries) ? reply.feedEntries : [];
  const previousFeed = Array.isArray(state?.feed) ? state.feed : [];
  for (const entry of patch.reveal || []) {
    const npcId = entry?.npcId;
    const escaped = pending.get(npcId);
    if (!escaped || !npcs.some((npc) => npc?.id === npcId)) {
      return { error: `npcCustodyPatch.reveal: "${npcId || '?'}" için bekleyen gizli kaçış yok.` };
    }
    const evidenceId = clip(entry.evidenceId, 200);
    const witnessed = evidenceId && (incomingFeed.some((item) => isPublicEvidence(item, evidenceId))
      || previousFeed.some((item) => item?.turn >= escaped.escapedTurn && isPublicEvidence(item, evidenceId)));
    if (!witnessed) {
      return { error: `npcCustodyPatch.reveal: "${npcId}" için oyuncuların kaçışı fark ettiği açık akış kaydının evidenceId değerini yaz.` };
    }
    publish(entry);
  }
  for (const entry of patch.report || []) {
    const npcId = entry?.npcId;
    const escaped = pending.get(npcId);
    if (!escaped?.witness || !npcs.some((npc) => npc?.id === npcId)) {
      return { error: `npcCustodyPatch.report: "${npcId || '?'}" için nöbetçinin gözlemini önce npcCustodyPatch.notice veya intercept ile kaydet.` };
    }
    const message = clip(entry.text, 1200);
    if (!message) return { error: `npcCustodyPatch.report: "${npcId}" için ekibe ulaşan nöbetçi repliğini text alanına yaz.` };
    reports.push({ type: 'npc', speaker: escaped.witness, text: message });
    publish(entry);
  }
  return { pending: Object.fromEntries(pending), locked, reveals, reports, stopped };
}
