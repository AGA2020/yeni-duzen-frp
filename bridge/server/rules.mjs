// Kurallar: zar, stres/kırılma, siper, eşya kullanımı, sayaçlar, Host kadro birleştirme
// (bridge/gm-bridge.mjs'ten bölündü; giriş noktası ve zamanlayıcılar gm-bridge.mjs'te)
import { ROLL_TAGS, hasPerk, isLegacyStats, itemRule, maxStressOf } from '../../docs/items.js';
import { isFirearmRoll } from '../../docs/combat-rolls.js';
import { cleanCharacterGender } from '../../docs/game-data.js';
import { recordMoment } from '../writing-aid.mjs';
import { chapterThreePending, characterPrinciples } from '../../docs/principles.js';
import crypto from 'node:crypto';

// ================= DICE =================
// Every random number in the game comes from here. YD_TEST_DICE ("20,1,7") makes the next rolls
// deterministic for the test suite; once the list runs out, real crypto dice take over.
export const testDice = (process.env.YD_TEST_DICE || '')
  .split(',')
  .map((s) => Number(s.trim()))
  .filter((n) => Number.isInteger(n) && n > 0);

export function rollDie(sides) {
  if (testDice.length) return Math.min(sides, testDice.shift());
  return crypto.randomInt(1, sides + 1);
}

// ================= STRESS RULES =================
// 0–4 Sakin · 5–7 Gergin (−1, İRADE hariç) · 8–9 Panik eşiği (−2) · 10 Kırılma zarı
export const STRESS_MAX = 10;
export const BREAK_DC = 12;
export const BREAK_EFFECTS = [
  { name: 'KIRILMA: Donma', text: 'donup kaldı — bir sonraki turda yalnızca siper alabilir ya da yerinde kalabilir.' },
  { name: 'KIRILMA: Kaçış', text: 'paniğe kapıldı — ilk fırsatta çatışmadan uzaklaşmaya çalışacak.' },
  { name: 'KIRILMA: Öfke', text: 'gözü karardı — siperini bırakıp en yakın düşmana saldırmak isteyecek.' },
  { name: 'KIRILMA: Kapanma', text: 'içine kapandı — konuşmuyor, sosyal girişimlerde başarı şansı yok.' }
];

export function stressPenalty(stress, stat, player = null) {
  const s = Number(stress) || 0;
  if (s >= 8) return -2;
  if (s >= 5) {
    if (stat === 'ctrl' || stat === 'wil') return 0;
    if (hasPerk(player, 'iron_nerves')) return 0;
    return -1;
  }
  return 0;
}

export function stressTier(stress, player = null) {
  const s = Number(stress) || 0;
  const maxS = player ? maxStressOf(player) : STRESS_MAX;
  if (s >= maxS) return 'KIRILMA';
  if (s >= 8) return 'PANİK EŞİĞİ';
  if (s >= 5) return 'GERGİN';
  return 'SAKİN';
}

export function pushSystemFeed(state, speaker, text, type = 'system') {
  if (!Array.isArray(state.feed)) state.feed = [];
  state.feed.push({
    id: `sys_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    turn: state.turnNumber || 0,
    timestamp: new Date().toISOString(),
    type,
    speaker,
    text
  });
}

export function addStress(player, delta) {
  const maxS = maxStressOf(player);
  player.stress = Math.max(0, Math.min(maxS, (player.stress ?? 0) + delta));
}

// Any living, conscious player at their max stress gets exactly one pending Breaking roll.
export function queueBreakingRolls(state) {
  if (!Array.isArray(state.pendingRolls)) state.pendingRolls = [];
  let added = 0;
  for (const p of Object.values(state.players || {})) {
    const maxS = maxStressOf(p);
    if (p.alive === false || (p.hp ?? 1) <= 0 || (p.stress ?? 0) < maxS) continue;
    const already = state.pendingRolls.some((r) => r.kind === 'breaking' && r.playerId === p.id && !r.resolved);
    if (already) continue;
    const legacy = isLegacyStats(p.stats);
    const breakStat = legacy ? 'wil' : 'ctrl';
    const breakLabel = legacy ? 'İRADE' : 'KONTROL';
    state.pendingRolls.push({
      id: `break_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      kind: 'breaking',
      playerId: p.id,
      playerName: p.name,
      stat: breakStat,
      statLabel: breakLabel,
      dc: BREAK_DC,
      contested: false,
      reason: 'KIRILMA ANI — stres sınırındasın, kendini toparlayabilecek misin?',
      resolved: false,
      result: null
    });
    pushSystemFeed(state, 'STRES · KIRILMA ANI', `💥 ${p.name} stres sınırına (${maxS}/${maxS}) ulaştı! Kırılma zarı: ${breakLabel}, Zorluk ${BREAK_DC}.`);
    added++;
  }
  return added;
}

export function resolveBreakingRoll(state, player, rolled) {
  if (!player) return;
  const maxS = maxStressOf(player);
  if (rolled.success) {
    player.stress = Math.max(0, maxS - 2);
    pushSystemFeed(state, 'STRES · KIRILMA ANI', `🧠 ${player.name} dişlerini sıkıp kendini toparladı (stres ${player.stress}/${maxS}).`);
    return;
  }
  const effect = BREAK_EFFECTS.find((candidate) => candidate.name === rolled.breakEffect)
    || BREAK_EFFECTS[rollDie(BREAK_EFFECTS.length) - 1];
  if (!Array.isArray(player.statusEffects)) player.statusEffects = [];
  if (!player.statusEffects.includes(effect.name)) player.statusEffects.push(effect.name);
  player.stress = Math.max(0, maxS - 4);
  rolled.breakEffect = effect.name;
  pushSystemFeed(state, 'STRES · KIRILMA', `💥 ${player.name} ${effect.text} (${effect.name}, stres ${player.stress}/${maxS})`);
}

// ================= COVER RULES =================
// Cover is a position, not a declaration: players state an intent, the scene caps it,
// the GM can override it, and the bridge applies its real effects.
//            Gelen hasar   Savunma zarı (defense:true)   NİŞAN zarı
//  open      —             —                             —
//  half      −1            +2                            —
//  full      −2            +4                            −2
export const COVER_RANK = { open: 0, half: 1, full: 2 };
export const COVER_BY_RANK = ['open', 'half', 'full'];
export const COVER_LABEL = { open: 'Açıkta', half: 'Yarım siper', full: 'Tam siper' };
export const COVER_DAMAGE_REDUCTION = { open: 0, half: 1, full: 2 };
export const COVER_DEFENSE_BONUS = { open: 0, half: 2, full: 4 };

export function validCover(c) {
  return Object.prototype.hasOwnProperty.call(COVER_RANK, c) ? c : null;
}

// Scenes that don't say otherwise offer half cover (rubble is everywhere); full cover must be declared
export function sceneCoverMax(state) {
  const c = state.scene?.coverAvailable;
  if (c === 'none') return 'open';
  return validCover(c) || 'half';
}

export function capCover(cover, max) {
  return COVER_BY_RANK[Math.min(COVER_RANK[validCover(cover) || 'open'], COVER_RANK[max])];
}

export function coverRollMod(cover, roll, player = null) {
  if (roll.kind === 'breaking' || roll.contested) return 0;
  const c = validCover(cover) || 'open';
  if (roll.defense) return roll.defenseReaction === 'endure' ? 0 : COVER_DEFENSE_BONUS[c];
  if (isFirearmRoll(roll) && c === 'full') return hasPerk(player, 'sharpshooter') ? 0 : -2;
  return 0;
}

// ================= ITEM USE =================
// A player queues one item use per turn (player.pendingUse = { itemId, targetId }).
// It is applied when the turn is submitted, so the GM already sees the result.
export function applyItemUse(state, actor, use) {
  const fail = (reason) => ({ ok: false, reason });
  const item = (actor.inventory || []).find((i) => i.id === use?.itemId);
  const rule = itemRule(item);
  if (!item || !rule?.use) return fail('Eşya bulunamadı ya da kullanılamaz.');
  if (!(typeof item.uses === 'number' && item.uses > 0)) return fail(`${item.name} tükenmiş.`);
  if (actor.alive === false || (actor.hp ?? 1) <= 0) return fail(`${actor.name} eşya kullanacak durumda değil.`);
  const targetId = use.targetId || actor.id;
  if (targetId !== actor.id && rule.target !== 'any') return fail(`${item.name} yalnızca kendine kullanılabilir.`);
  const target = state.players?.[targetId];
  if (!target || target.alive === false) return fail('Hedef bulunamadı.');
  if ((target.hp ?? 1) <= 0 && !rule.revive) return fail(`${item.name} can çekişen birini kurtaramaz.`);

  const u = rule.use;
  const notes = [];
  if (u.heal) {
    const maxHp = target.maxHp || 12;
    const before = target.hp ?? maxHp;
    const bonusHeal = hasPerk(actor, 'field_medic') ? 2 : 0;
    const totalHeal = u.heal + bonusHeal;
    target.hp = Math.min(maxHp, before + totalHeal);
    notes.push(`+${target.hp - before} HP${bonusHeal ? ' [Saha Sıhhiyecisi]' : ''} (${target.hp}/${maxHp})`);
    if (before <= 0 && target.hp > 0) {
      target.dyingTurns = 0;
      notes.push('ayağa kalktı');
    }
  }
  if (u.stress) {
    const before = target.stress ?? 0;
    addStress(target, u.stress);
    notes.push(`stres ${before} → ${target.stress}`);
  }
  if (Array.isArray(u.removeStatus) && u.removeStatus.length) {
    const keys = u.removeStatus.map((s) => s.toLocaleLowerCase('tr'));
    const effects = target.statusEffects || [];
    const removed = effects.filter((e) => keys.some((k) => String(e).toLocaleLowerCase('tr').includes(k)));
    if (removed.length) {
      target.statusEffects = effects.filter((e) => !removed.includes(e));
      notes.push(`${removed.join(', ')} giderildi`);
    }
  }
  if (Array.isArray(u.squadAdvantage) && u.squadAdvantage.length) {
    if (!Array.isArray(state.squadEffects)) state.squadEffects = [];
    for (const tag of u.squadAdvantage) {
      state.squadEffects.push({ tag, source: item.name, by: actor.name, turn: state.turnNumber || 0 });
    }
    notes.push(`ekip bu tur avantajlı: ${u.squadAdvantage.map((t) => ROLL_TAGS[t] || t).join(', ')}`);
  }

  item.uses -= 1;
  if (item.uses <= 0) actor.inventory = actor.inventory.filter((i) => i !== item);
  const who = target.id === actor.id ? '' : ` → ${target.name}`;
  const text = `🎒 ${actor.name}: ${item.name}${who} — ${notes.join(', ') || 'kullanıldı'}${item.uses > 0 ? ` (${item.uses} kaldı)` : ' (tükendi)'}`;
  return { ok: true, itemId: item.id, itemName: item.name, targetId: target.id, targetName: target.name, text };
}

// ================= CLOCKS (BLADES-STYLE PROGRESS / DANGER) =================
export function normalizeClock(raw, prev) {
  const segments = Math.max(2, Math.min(12, Math.round(Number(raw.segments ?? prev?.segments) || 4)));
  const filledRaw = raw.filled ?? prev?.filled ?? 0;
  return {
    id: String(raw.id),
    label: String(raw.label ?? prev?.label ?? raw.id).slice(0, 60),
    kind: (raw.kind ?? prev?.kind) === 'progress' ? 'progress' : 'danger',
    segments,
    filled: Math.max(0, Math.min(segments, Math.round(Number(filledRaw) || 0))),
    desc: String(raw.desc ?? prev?.desc ?? '').slice(0, 240),
    completedTurn: prev?.completedTurn ?? null
  };
}

export function markClockIfFull(state, clock) {
  if (clock.filled >= clock.segments && clock.completedTurn == null) {
    clock.completedTurn = state.turnNumber || 0;
    recordMoment(state, {
      kind: clock.kind === 'danger' ? 'clock_danger' : 'clock_goal',
      text: clock.kind === 'danger' ? `Tehlike sayacı doldu: ${clock.label}` : `Hedef tamamlandı: ${clock.label}`
    });
    pushSystemFeed(
      state,
      'SAYAÇ',
      clock.kind === 'danger' ? `🚨 SAYAÇ DOLDU: ${clock.label}!` : `✅ HEDEF TAMAMLANDI: ${clock.label}`
    );
  }
}

export function tickClock(state, id, delta, cause = '') {
  const clock = (state.clocks || []).find((c) => c.id === id);
  if (!clock || !delta) return;
  const before = clock.filled;
  clock.filled = Math.max(0, Math.min(clock.segments, before + delta));
  if (clock.filled === before) return;
  if (clock.filled < clock.segments) clock.completedTurn = null;
  if (cause) {
    pushSystemFeed(state, 'SAYAÇ', `⏱️ ${clock.label}: ${clock.filled}/${clock.segments} — ${cause}`);
  }
  markClockIfFull(state, clock);
}

export function applyClockPatch(state, patch) {
  if (!patch || typeof patch !== 'object') return;
  if (!Array.isArray(state.clocks)) state.clocks = [];
  if (Array.isArray(patch.add)) {
    for (const raw of patch.add) {
      if (!raw?.id) continue;
      const idx = state.clocks.findIndex((c) => c.id === raw.id);
      const clock = normalizeClock(raw, idx >= 0 ? state.clocks[idx] : null);
      if (idx >= 0) state.clocks[idx] = clock;
      else state.clocks.push(clock);
      markClockIfFull(state, clock);
    }
  }
  if (patch.tick && typeof patch.tick === 'object') {
    for (const [id, delta] of Object.entries(patch.tick)) tickClock(state, id, Math.round(Number(delta) || 0));
  }
  if (patch.set && typeof patch.set === 'object') {
    for (const [id, filled] of Object.entries(patch.set)) {
      const clock = state.clocks.find((c) => c.id === id);
      if (clock) tickClock(state, id, Math.round(Number(filled) || 0) - clock.filled);
    }
  }
  if (Array.isArray(patch.remove)) {
    state.clocks = state.clocks.filter((c) => !patch.remove.includes(c.id));
  }
}

/** Dolmamış ve sonuçlanmamış tehlike sayacı. */
export const isOpenDangerClock = (c) => Boolean(c && c.kind === 'danger' && c.completedTurn == null && Number(c.filled) < Number(c.segments));

/**
 * v4.59: 4 Aralık'ta "tower_window" sayacı 5/6'dayken sahne atlanırken sessizce kaldırıldı; tehlike hiç sonuçlanmadı.
 * Cevaptan önce açık olan ve bu cevapta dolmadan kaldırılan tehlike sayaçları. Aynı cevapta doldurulup
 * kaldırılan (tick/set ile segments'e ulaşan) sayılmaz. → [{ id, label, filled, segments }]
 */
export function droppedDangerClocks(beforeClocks, patch, afterClocks) {
  const after = new Set((Array.isArray(afterClocks) ? afterClocks : []).map((c) => c?.id));
  const tick = patch?.tick && typeof patch.tick === 'object' ? patch.tick : {};
  const set = patch?.set && typeof patch.set === 'object' ? patch.set : {};
  return (Array.isArray(beforeClocks) ? beforeClocks : [])
    .filter((c) => isOpenDangerClock(c) && !after.has(c.id))
    .map((c) => {
      const filled = Object.hasOwn(set, c.id) ? Math.round(Number(set[c.id]) || 0) : Number(c.filled) + Math.round(Number(tick[c.id]) || 0);
      return { id: c.id, label: c.label || c.id, filled, segments: Number(c.segments) };
    })
    .filter((c) => c.filled < c.segments);
}

// ================= v4.55: OTURUM SONUNDA TAŞINAN HAMLELER =================
/** Oturum kapanırken yazılmış (hazır) hamleler: { playerId: metin }. Ölü ya da boş taslaklar alınmaz. */
export function carriedDraftsOf(players) {
  const out = {};
  for (const [pid, p] of Object.entries(players || {})) {
    const text = typeof p?.draftAction === 'string' ? p.draftAction.trim() : '';
    if (text && p.alive !== false) out[pid] = text.slice(0, 2000);
  }
  return out;
}

// ================= TEAM STASH (HQ / VEHICLE CHEST) =================
export function ensureStash(state) {
  if (!state.stash || typeof state.stash !== 'object') {
    state.stash = { label: 'Ekip Kasası', accessible: false, items: [] };
  }
  if (!Array.isArray(state.stash.items)) state.stash.items = [];
  if (typeof state.stash.label !== 'string' || !state.stash.label.trim()) {
    state.stash.label = 'Ekip Kasası';
  }
  state.stash.accessible = Boolean(state.stash.accessible);
  return state.stash;
}

export function addItemToStash(stash, rawItem) {
  if (!stash || !rawItem || typeof rawItem !== 'object' || !rawItem.id) return false;
  if (rawItem.type === 'intel') return false;
  if (!Array.isArray(stash.items)) stash.items = [];
  const item = { ...rawItem };
  if (typeof item.uses === 'number') {
    const existing = stash.items.find((i) => i.id === item.id && typeof i.uses === 'number');
    if (existing) {
      existing.uses += item.uses;
      return true;
    }
  }
  stash.items.push(item);
  return true;
}

export function applyStashPatch(state, patch) {
  if (!patch || typeof patch !== 'object') return;
  const hadStash = Boolean(state.stash && typeof state.stash === 'object');
  const prevAccessible = hadStash ? Boolean(state.stash.accessible) : null;
  const stash = ensureStash(state);

  if (typeof patch.label === 'string' && patch.label.trim()) {
    stash.label = patch.label.trim().slice(0, 80);
  }
  if (typeof patch.accessible === 'boolean') {
    stash.accessible = patch.accessible;
  }
  if (patch.replace === true && Array.isArray(patch.items)) {
    stash.items = [];
    for (const raw of patch.items) addItemToStash(stash, raw);
  }
  const addedNames = [];
  if (Array.isArray(patch.add)) {
    for (const raw of patch.add) {
      if (addItemToStash(stash, raw)) {
        addedNames.push(raw.name || raw.id);
      }
    }
  }
  if (Array.isArray(patch.remove) && patch.remove.length) {
    const removeSet = new Set(patch.remove.map((x) => String(x)));
    stash.items = stash.items.filter((i) => !removeSet.has(i.id));
  }

  if (addedNames.length > 0) {
    pushSystemFeed(state, 'EKİP KASASI', `🚐 ${stash.label} içine eklendi: ${addedNames.join(', ')}`);
  }
  if (prevAccessible !== null && prevAccessible !== stash.accessible) {
    pushSystemFeed(
      state,
      'EKİP KASASI',
      stash.accessible
        ? `🟢 ${stash.label} artık erişilebilir — görev öncesi teçhizat değiştirebilirsin.`
        : `🔒 ${stash.label} geride kaldı — yalnızca mevcut envanterinle devam ediyorsun.`
    );
  }
}

// ================= ROSTER OWNERSHIP =================
// Once the campaign runs, a living character's mechanics (HP, stress, ammo, cover…) change only on the
// bridge: through GM patches, rolls and item use. The host browser sends its whole roster with every
// sync/turn/roll, and that copy can be a step behind (two players roll at once, the host hasn't seen the
// first result yet). So from the host we only take what the host really owns; the rest stays ours.
// Mirrors applyCharacterRules in docs/app.js: lobby, brand-new players and KIA slots are rebuilt by the host.
// A rebuilt character carries a new charId; a stale copy of a fallen one still has the old id and must
// not bring the dead back.
export const HOST_OWNED_FIELDS = ['name', 'firstName', 'lastName', 'callsign', 'bio', 'motive', 'temperament', 'gender', 'portrait', 'ready', 'draftAction', 'coverIntent', 'moveIntent', 'assistTarget', 'pendingUse', 'isHost', 'locked', 'afk'];

export function mergeHostRoster(state, incoming, { principlePlayerId = null } = {}) {
  const current = state.players || {};
  const inLobby = !state.phase || state.phase === 'lobby';
  if (!inLobby && chapterThreePending(state)) return current;
  const merged = {};
  for (const [pid, incomingPlayer] of Object.entries(incoming)) {
    const hostCopy = incomingPlayer && Object.hasOwn(incomingPlayer, 'gender')
      ? { ...incomingPlayer, gender: cleanCharacterGender(incomingPlayer.gender) }
      : incomingPlayer;
    const ours = current[pid];
    const isRecruit = ours?.alive === false && hostCopy?.charId !== ours.charId;
    if (inLobby || !ours || isRecruit || !hostCopy || typeof hostCopy !== 'object') {
      merged[pid] = hostCopy;
      continue;
    }
    const next = { ...ours };
    for (const key of HOST_OWNED_FIELDS) {
      if (Object.prototype.hasOwnProperty.call(hostCopy, key)) next[key] = hostCopy[key];
    }
    const lockedPrinciples = state.chapterThreeOpening?.submittedIds.includes(pid) && principlePlayerId !== pid;
    if (!lockedPrinciples && Array.isArray(hostCopy.principles)) {
      next.principles = characterPrinciples(hostCopy);
      delete next.principle;
    } else if (!Array.isArray(ours.principles) && typeof hostCopy.principle === 'string') {
      next.principle = hostCopy.principle.trim().slice(0, 160);
    }
    merged[pid] = next;
  }
  return merged;
}
