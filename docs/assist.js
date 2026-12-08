// v4.65: Destek (Yardım Et) kuralları — items.js'ten ayrıldı (4 Aralık incelemesi 22).
// - Destek yalnız yakındaki arkadaşa gider (~10 m; kroki yoksa ya da jeton yoksa sınır yok).
// - "Takım" seçeneği: oyuncu kime gerekeceğini bilmeden destek verir; köprü GM zar istediğinde desteği
//   yakındaki ilk arkadaşın zarına bağlar (forRollId). Belirli kişi seçimi de sürer.
// - Bonus (v4.57): ilk destekçi +2, her ek destekçi +1 (en fazla +3); ikna çekişmesi ve kırılma zarında yok.
// Saf modül: hem köprü hem tarayıcı kullanır.
import { isFirearmRoll } from './combat-rolls.js';

export const ASSIST_TEAM = 'team';
export const ASSIST_RANGE_M = 10;
export const ASSIST_BONUS = 2;
export const ASSIST_BONUS_MAX = 3;
export const ASSIST_STRESS_COST = 1;
const ASSIST_M_PER_UNIT = 0.5; // kroki birimi (items.js › TACTICAL_M_PER_UNIT ile aynı)

const livingTeammate = (players, selfId) => Object.entries(players || {})
  .some(([pid, p]) => pid !== selfId && p && p.alive !== false);

/**
 * Destek hedefi: canlı bir takım arkadaşının kimliği ya da "team". Kendisi, ölü ya da bilinmeyen → null.
 * "team" yalnız en az bir canlı arkadaş varsa geçerli.
 */
export function cleanAssistTarget(rawId, selfId, players = null) {
  if (typeof rawId !== 'string') return null;
  const id = rawId.trim();
  if (!id || id === selfId) return null;
  if (players && typeof players === 'object') {
    if (id === ASSIST_TEAM) return livingTeammate(players, selfId) ? id : null;
    const target = players[id];
    if (!target || target.alive === false) return null;
  }
  return id;
}

/** İki oyuncu jetonu arası metre (krokide ikisi de yoksa null). */
export function assistDistanceM(state, aId, bId) {
  const tokens = Array.isArray(state?.tacticalMap?.tokens) ? state.tacticalMap.tokens : [];
  const at = (id) => tokens.find((t) => t && t.id === id && Number.isFinite(Number(t.x)) && Number.isFinite(Number(t.y)));
  const a = at(aId);
  const b = at(bId);
  if (!a || !b) return null;
  return Math.round(Math.hypot(Number(a.x) - Number(b.x), Number(a.y) - Number(b.y)) * ASSIST_M_PER_UNIT);
}

/** Destek ulaşır mı? { distM, inRange } — mesafe bilinmiyorsa ulaşır sayılır. */
export function assistReach(state, helperId, targetId) {
  const distM = assistDistanceM(state, helperId, targetId);
  return { distM, inRange: distM == null || distM <= ASSIST_RANGE_M };
}

/**
 * Bu zara işleyen destek: { bonus, sources, effects }. Destek, desteklenen oyuncunun o turki İLK zarına
 * işler (usedRollId ile tüketilir); "Takım" desteği yalnız bağlandığı zara (forRollId).
 */
export function assistBonusFor(roll, player, squadEffects = []) {
  const none = { bonus: 0, sources: [], effects: [] };
  if (!roll || roll.contested || roll.kind === 'breaking' || !player?.id) return none;
  const crossing = roll.tags?.includes('escape') && !roll.weaponId && !isFirearmRoll(roll) && roll.defenseReaction !== 'endure';
  const effects = (Array.isArray(squadEffects) ? squadEffects : []).filter((eff) => {
    if (eff?.targetPlayerId !== player.id || (eff.usedRollId && eff.usedRollId !== roll.id)) return false;
    if (eff.kind === 'suppression') return crossing && eff.forNextTurn === false;
    return eff.kind === 'assist' && (!eff.forRollId || eff.forRollId === roll.id);
  });
  if (!effects.length) return none;
  return {
    bonus: Math.min(ASSIST_BONUS_MAX, ASSIST_BONUS + (effects.length - 1)),
    sources: effects.map((eff) => eff.source || (eff.by ? `Destek (${eff.by})` : 'Destek')),
    effects
  };
}

const assistableRoll = (r) => r && !r.resolved && !r.contested && r.kind !== 'breaking';

/**
 * GM zar isteyince bağlanmamış "Takım" desteklerini zarlara bağlar (efektleri yerinde değiştirir).
 * Aday: destekçinin kendisi dışındaki, canlı, ~10 m içindeki arkadaşın bekleyen zarı. Önce henüz desteği
 * olmayan oyuncunun zarı, sonra GM'in yazdığı sıra. Döner: [{ by, targetName, rollId }] (akış notu için).
 */
export function bindTeamAssists(state) {
  const effects = Array.isArray(state?.squadEffects) ? state.squadEffects : [];
  const rolls = Array.isArray(state?.pendingRolls) ? state.pendingRolls : [];
  const bound = [];
  for (const eff of effects) {
    if (eff?.kind !== 'assist' || !eff.team || eff.targetPlayerId) continue;
    const helped = (pid) => effects.some((e) => e !== eff && e?.kind === 'assist' && e.targetPlayerId === pid);
    const candidates = rolls.filter((r) => assistableRoll(r)
      && r.playerId !== eff.byPlayerId
      && state.players?.[r.playerId] && state.players[r.playerId].alive !== false
      && assistReach(state, eff.byPlayerId, r.playerId).inRange);
    const pick = candidates.find((r) => !helped(r.playerId)) || candidates[0];
    if (!pick) continue;
    eff.targetPlayerId = pick.playerId;
    eff.forRollId = pick.id;
    bound.push({ by: eff.by || eff.byPlayerId, targetName: state.players[pick.playerId].name || pick.playerId, rollId: pick.id });
  }
  return bound;
}
