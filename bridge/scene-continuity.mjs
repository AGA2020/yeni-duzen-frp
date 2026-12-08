import { mentionsNpc } from './npc-cast.mjs';

const OPEN_LIMIT = 5;
const PACKET_LIMIT = 3;
const NOTE_LIMIT = 180;
const NPC_LIMIT = 4;
const RECENT_LIMIT = 3;
const RECENT_TEXT_LIMIT = 280;
const NOTE_ID = /^[a-z0-9_-]{1,48}$/;
const STORY_TYPES = new Set(['narration', 'npc', 'broadcast']);

const isObject = (value) => value && typeof value === 'object' && !Array.isArray(value);
const cleanText = (value) => typeof value === 'string' ? value.replace(/\s+/gu, ' ').trim() : '';
const openNotes = (state) => Array.isArray(state?.writingMemory?.sceneNotes) ? state.writingMemory.sceneNotes : [];

/** Prova ve köprü, geçerli notları aynı kurallarla işler. */
export function planContinuityPatch(state, patch, sceneTitle = state?.scene?.title) {
  if (patch === undefined) return { notes: null, warnings: [] };
  if (!isObject(patch)) return { notes: null, warnings: ['continuityPatch bir nesne olmalı.'] };

  const warnings = [];
  const notes = new Map(openNotes(state).map((note) => [note.id, note]));
  if (patch.close !== undefined && !Array.isArray(patch.close)) warnings.push('continuityPatch.close bir id dizisi olmalı.');
  if (patch.open !== undefined && !Array.isArray(patch.open)) warnings.push('continuityPatch.open bir not dizisi olmalı.');

  for (const id of Array.isArray(patch.close) ? patch.close : []) {
    if (typeof id === 'string' && NOTE_ID.test(id)) notes.delete(id);
    else warnings.push('continuityPatch.close içinde geçersiz not id’si var.');
  }

  for (const note of Array.isArray(patch.open) ? patch.open : []) {
    const text = cleanText(note?.text);
    if (typeof note?.id !== 'string' || !NOTE_ID.test(note.id) || !text || text.length > NOTE_LIMIT) {
      warnings.push(`continuityPatch.open için geçerli id ve 1–${NOTE_LIMIT} karakter metin gerekli.`);
      continue;
    }
    const npcIds = note.npcIds ?? [];
    if (!Array.isArray(npcIds) || npcIds.length > NPC_LIMIT || npcIds.some((id) => typeof id !== 'string' || !id.trim() || id.length > 60)) {
      warnings.push(`continuityPatch.open (${note.id}): npcIds en çok ${NPC_LIMIT} kodeks id’si içerebilir.`);
      continue;
    }
    const scope = note.scope ?? 'scene';
    if (scope !== 'scene' && scope !== 'campaign') {
      warnings.push(`continuityPatch.open (${note.id}): scope scene ya da campaign olmalı.`);
      continue;
    }
    if (!notes.has(note.id) && notes.size >= OPEN_LIMIT) {
      warnings.push(`continuityPatch.open (${note.id}): ${OPEN_LIMIT} açık not var, önce biten bir notu kapat.`);
      continue;
    }
    notes.delete(note.id);
    notes.set(note.id, { id: note.id, text, scene: cleanText(sceneTitle), npcIds: [...new Set(npcIds.map((id) => id.trim()))], scope });
  }

  return { notes: [...notes.values()], warnings: [...new Set(warnings)] };
}

export function sceneContinuity(state, { actions = [], cast = [] } = {}) {
  const scene = cleanText(state.scene?.title);
  const stored = openNotes(state);
  const trackedNpcIds = new Set(stored.flatMap((note) => note.npcIds));
  const activeNpcIds = new Set([...cast.map((npc) => npc.id), ...actions.map((action) => action?.campActivity?.targetId)]);
  const actionText = actions.map((action) => `${action?.text || ''} ${action?.speech || ''}`).join('\n');
  for (const npc of state.codex?.npcs || []) {
    if (trackedNpcIds.has(npc.id) && mentionsNpc(actionText, npc)) activeNpcIds.add(npc.id);
  }

  const relevant = stored.filter((note) => (scene && note.scene === scene) || note.npcIds.some((id) => activeNpcIds.has(id)));
  const campaign = stored.filter((note) => note.scope === 'campaign' && !relevant.includes(note));
  const notes = [...relevant.reverse(), ...campaign.reverse()]
    .slice(0, PACKET_LIMIT).map(({ id, text }) => ({ id, text }));
  const oldestTurn = (state.turnNumber || 0) - 1;
  const recent = (Array.isArray(state.feed) ? state.feed : [])
    .filter((entry) => STORY_TYPES.has(entry?.type) && cleanText(entry.text) && (!Number.isInteger(entry.turn) || entry.turn >= oldestTurn))
    .slice(-RECENT_LIMIT)
    .map((entry) => {
      const text = cleanText(entry.text);
      return {
        type: entry.type, turn: entry.turn,
        speaker: cleanText(entry.speaker).slice(0, 80),
        ...(entry.type !== 'narration' && entry.npcId ? { npcId: entry.npcId } : {}),
        text: text.length > RECENT_TEXT_LIMIT ? `${text.slice(0, RECENT_TEXT_LIMIT - 1).trimEnd()}…` : text
      };
    });
  return scene || recent.length || notes.length ? {
    ...(scene ? { scene } : {}), ...(notes.length ? { notes } : {}), ...(recent.length ? { recent } : {})
  } : undefined;
}
