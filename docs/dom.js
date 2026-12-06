// DOM yardımcıları
// (docs/app.js'ten bölündü; ortak durum: state.js › app, DOM yardımcıları: dom.js)
import { ARCHETYPES, GENERATIONS, STATS_META, cleanCharacterGender, formatCharacterName, portraitForArchetype } from './game-data.js';
import { STAT_BASE, WILLPOWER_MAX, statModifier } from './items.js';
import { app } from './state.js';
import { characterPrinciples } from './principles.js';

// ================= DOM HELPERS =================
export const $ = (id) => document.getElementById(id);

export function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add('hidden'), 2800);
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function generateRoomCode() {
  const digits = Math.floor(1000 + Math.random() * 9000);
  return `DZN-${digits}`;
}

export function computeStats(genId, alloc) {
  const gen = GENERATIONS.find((g) => g.id === genId) || GENERATIONS[1];
  const out = {};
  for (const s of STATS_META) {
    out[s.key] = STAT_BASE + (Number(alloc?.[s.key]) || 0) + (gen.bonuses[s.key] || 0);
  }
  return out;
}

export function buildCharacterObject() {
  const gen = GENERATIONS.find((g) => g.id === app.draft.generation) || GENERATIONS[1];
  const arch = ARCHETYPES.find((a) => a.id === app.draft.archetype) || ARCHETYPES[0];
  const stats = computeStats(app.draft.generation, app.draft.alloc);
  const maxHp = 10 + statModifier(stats.end) + (arch.hpBonus || 0);
  const existing = app.state?.players?.[app.myPlayerId];
  const inLobby = !app.state || app.state.phase === 'lobby';
  const freshRecruit = inLobby || app.respawning;
  const sameArch = existing && existing.archetypeId === arch.id;

  const assembledName = formatCharacterName(app.draft.firstName, app.draft.lastName, app.draft.callsign) || (app.draft.name || '').trim();
  return {
    id: app.myPlayerId,
    name: assembledName || `Direnişçi-${app.myPlayerId.slice(-3).toUpperCase()}`,
    firstName: (app.draft.firstName || '').trim().slice(0, 24),
    lastName: (app.draft.lastName || '').trim().slice(0, 24),
    callsign: (app.draft.callsign || '').trim().slice(0, 20),
    age: Number(app.draft.age) || gen.ageDefault,
    gender: cleanCharacterGender(app.draft.gender),
    generation: gen.label,
    generationId: gen.id,
    archetype: arch.label,
    archetypeId: arch.id,
    portrait: app.draft.portrait || portraitForArchetype(arch.id),
    stats,
    alloc: { ...app.draft.alloc },
    hp: freshRecruit ? maxHp : (existing ? Math.min(existing.hp, maxHp) : maxHp),
    maxHp,
    stress: app.respawning ? 0 : (existing?.stress ?? 0),
    willpower: app.respawning ? WILLPOWER_MAX : (existing?.willpower ?? WILLPOWER_MAX),
    cover: app.respawning ? 'open' : (existing?.cover || 'open'),
    statusEffects: app.respawning ? [] : (existing?.statusEffects || []),
    inventory: (!freshRecruit && sameArch && existing?.inventory?.length)
      ? existing.inventory
      : (app.respawning && !inLobby && arch.hqWeapon
        ? [structuredClone(arch.hqWeapon), ...structuredClone(arch.inventory)]
        : structuredClone(arch.inventory)),
    temperament: (app.draft.temperament || '').trim().slice(0, 48),
    bio: (app.draft.bio || '').trim(),
    motive: (app.draft.motive || '').trim().slice(0, 220),
    principles: characterPrinciples(app.draft),
    locked: Boolean(app.draft.locked),
    ready: app.respawning ? false : (existing?.ready || false),
    draftAction: app.respawning ? '' : (existing?.draftAction || ''),
    alive: app.respawning ? true : (existing?.alive ?? true),
    dyingTurns: app.respawning ? 0 : (existing?.dyingTurns ?? 0),
    isHost: app.role === 'host'
  };
}
