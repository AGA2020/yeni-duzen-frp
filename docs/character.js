// Karakter kuralları (Host yetkili)
// (docs/app.js'ten bölündü; ortak durum: state.js › app, DOM yardımcıları: dom.js)
import { computeStats } from './dom.js';
import { ARCHETYPES, GENERATIONS, MAX_FREE_POINTS, PORTRAIT_PRESETS, STATS_META, cleanCharacterGender, formatCharacterName, portraitForArchetype } from './game-data.js';
import { STAT_MAX_LOBBY, STAT_MIN_LOBBY, WILLPOWER_MAX, hasPerk, isLegacyStats, maxStressOf, statModifier } from './items.js';
import { app } from './state.js';
import { VALID_COVERS } from './host-rules.js';
import { characterPrinciples } from './principles.js';
import { isFirearmRoll } from './combat-rolls.js';

// ================= CHARACTER RULES (HOST-AUTHORITATIVE) =================

// Display copy of the bridge's stress rules (the bridge applies them to real rolls)
export function stressPenalty(stress, stat, player = null) {
  const s = Number(stress) || 0;
  if (s >= 8) return -2;
  if (s >= 5) {
    if (player && hasPerk(player, 'iron_nerves')) return 0;
    return (stat === 'ctrl' || stat === 'wil') ? 0 : -1;
  }
  return 0;
}

// Display copy of the bridge's cover rules
export const COVER_LABEL = { open: 'Açıkta', half: 'Yarım siper', full: 'Tam siper' };
export const COVER_EFFECT = {
  open: 'Siper yok.',
  half: 'Gelen hasar −1 · kaçınma ve konumu koruma +2.',
  full: 'Gelen hasar −2 · kaçınma ve konumu koruma +4 · ateşli silah atışları −2.'
};

export function coverRollMod(cover, roll, player = null) {
  if (roll.kind === 'breaking' || roll.contested) return 0;
  const c = VALID_COVERS.includes(cover) ? cover : 'open';
  if (roll.defense) return roll.defenseReaction === 'endure' ? 0 : { open: 0, half: 2, full: 4 }[c];
  if (isFirearmRoll(roll) && c === 'full') {
    if (player && hasPerk(player, 'sharpshooter')) return 0;
    return -2;
  }
  return 0;
}

export function stressTierInfo(stress, player = null) {
  const s = Number(stress) || 0;
  const maxS = player ? maxStressOf(player) : 10;
  const breakLabel = isLegacyStats(player?.stats) ? 'İRADE' : 'KONTROL';
  if (s >= maxS) return { label: 'KIRILMA', cls: 'red', tip: `Kırılma zarı bekleniyor (${breakLabel}, Zorluk 12).` };
  if (s >= 8) return { label: 'PANİK EŞİĞİ', cls: 'red', tip: 'Tüm zarlarda −2.' };
  if (s >= 5) return { label: 'GERGİN', cls: 'amber', tip: `${breakLabel} dışındaki zarlarda −1.` };
  return null;
}

export function validateAlloc(genId, alloc) {
  if (!alloc || typeof alloc !== 'object') return 'Stat dağılımı eksik.';
  let spent = 0;
  for (const s of STATS_META) {
    const v = alloc[s.key];
    if (!Number.isInteger(v)) return `Geçersiz ${s.label} değeri.`;
    spent += v;
  }
  if (spent > MAX_FREE_POINTS) return `Stat puanı sınırı aşıldı (${spent}/${MAX_FREE_POINTS}).`;
  const computed = computeStats(genId, alloc);
  if (STATS_META.some((s) => computed[s.key] < STAT_MIN_LOBBY)) return `Bir stat ${STAT_MIN_LOBBY} alt sınırının altında.`;
  if (STATS_META.some((s) => computed[s.key] > STAT_MAX_LOBBY)) return `Bir stat ${STAT_MAX_LOBBY} başlangıç sınırını aşıyor.`;
  return null;
}

export function cleanPortrait(url, fallback) {
  if (typeof url !== 'string') return fallback;
  if (PORTRAIT_PRESETS.some((p) => p.url === url)) return url;
  if (/^\/media\/[\w.-]+\.(png|jpe?g|webp)$/i.test(url)) return url; // GM-generated portrait
  return fallback;
}

/**
 * Applies the game's character rules to an incoming character object.
 * - Lobby, brand-new players and dead players (KIA replacement) may build a fresh recruit.
 *   Stats, HP and gear are derived here from generation/archetype/alloc — never trusted from input.
 * - A living character in an active campaign may only change cosmetic fields (name, bio, portrait).
 *   HP, stress, stats, inventory, status effects etc. change only through GM patches.
 * Returns { ok, player, error, recruited }.
 */
export function applyCharacterRules(playerId, incoming, state) {
  const existing = state?.players?.[playerId];
  const inLobby = !state || state.phase === 'lobby';
  const canRebuild = inLobby || !existing || existing.alive === false;
  const firstName = String(incoming?.firstName ?? '').trim().slice(0, 24);
  const lastName = String(incoming?.lastName ?? '').trim().slice(0, 24);
  const callsign = String(incoming?.callsign ?? '').trim().slice(0, 20);
  const name = String(incoming?.name ?? '').trim().slice(0, 64)
    || formatCharacterName(firstName, lastName, callsign)
    || `Direnişçi-${playerId.slice(-3).toUpperCase()}`;
  const bio = String(incoming?.bio ?? '').trim().slice(0, 600);
  const motive = String(incoming?.motive ?? '').trim().slice(0, 220);
  const principles = characterPrinciples(Array.isArray(incoming?.principles) || canRebuild ? incoming : (existing || incoming));
  const temperament = String(incoming?.temperament ?? '').trim().slice(0, 48);
  const gender = cleanCharacterGender(incoming?.gender ?? (canRebuild ? '' : existing.gender));

  if (!canRebuild) {
    return {
      ok: true,
      recruited: false,
      player: {
        ...existing,
        name,
        firstName: firstName || existing.firstName || '',
        lastName: lastName || existing.lastName || '',
        callsign: callsign || existing.callsign || '',
        bio,
        motive,
        principles,
        temperament,
        gender,
        portrait: cleanPortrait(incoming?.portrait, existing.portrait)
      }
    };
  }

  const gen = GENERATIONS.find((g) => g.id === incoming?.generationId);
  const arch = ARCHETYPES.find((a) => a.id === incoming?.archetypeId);
  if (!gen || !arch) return { ok: false, error: 'Geçersiz kuşak veya arketip.' };
  const allocError = validateAlloc(gen.id, incoming.alloc);
  if (allocError) return { ok: false, error: allocError };

  const alloc = {};
  for (const s of STATS_META) alloc[s.key] = incoming.alloc[s.key];
  const stats = computeStats(gen.id, alloc);
  const maxHp = 10 + statModifier(stats.end) + (arch.hpBonus || 0);
  const age = Math.max(16, Math.min(90, Math.round(Number(incoming.age) || gen.ageDefault)));
  const wasDead = existing?.alive === false;
  const locked = Boolean(incoming.locked);

  return {
    ok: true,
    recruited: wasDead && locked,
    player: {
      id: playerId,
      // New on every rebuild: lets the bridge tell a fresh recruit from a stale copy of the fallen character
      charId: `c_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      name,
      firstName,
      lastName,
      callsign,
      age,
      gender,
      generation: gen.label,
      generationId: gen.id,
      archetype: arch.label,
      archetypeId: arch.id,
      portrait: cleanPortrait(incoming.portrait, portraitForArchetype(arch.id)),
      stats,
      alloc,
      hp: maxHp,
      maxHp,
      stress: 0,
      willpower: WILLPOWER_MAX,
      cover: 'open',
      coverIntent: null,
      pendingUse: null,
      statusEffects: [],
      inventory: (!inLobby && wasDead && arch.hqWeapon)
        ? [structuredClone(arch.hqWeapon), ...structuredClone(arch.inventory)]
        : structuredClone(arch.inventory),
      temperament,
      bio,
      motive,
      principles,
      // A dead player's slot stays "dead" until the replacement recruit is locked in
      locked,
      ready: false,
      draftAction: '',
      alive: wasDead && !locked ? false : true,
      dyingTurns: 0,
      isHost: playerId === app.myPlayerId && app.role === 'host'
    }
  };
}
