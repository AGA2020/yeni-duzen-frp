// Tetikleyiciler & gizlilik (v4.38): keşifte bir bölgeye girince, bir nesneyle etkileşince ya da
// gizlilik sahnesinde bir düşmanın görüş alanına girince köprünün GM yerine anında işlettiği kurallar.
// GM tetikleyicileri `triggersPatch` ile kurar; tetikleyiciler `state.gmTriggers` içinde durur ve
// tarayıcıya ASLA gitmez (http.mjs › BRIDGE_ONLY_FIELDS). Oyuncular yalnız etkileşilebilen nesneleri
// (`tacticalMap.interactables`: hedef + fiil) ve tetiklenince masaya düşen metni görür.
import {
  HALF_COVER_STEALTH_BONUS, INTERACT_REACH_M, STAT_KEYS, STAT_LABELS, TACTICAL_M_PER_UNIT, distanceToTacticalTarget,
  exploreBlockReason, fogHiddenIds, hazardSourcesAt, movePoints, playerTacticalPos, statModOf
} from '../../docs/items.js';
import { levelPoint, sameMapLevel } from '../../docs/map-height.js';
import { applyDoor, doorOf } from './doors.mjs';
import { makeNoise, noiseRadiusM } from './noise.mjs';
import { pushSystemFeed, rollDie, stressPenalty } from './rules.mjs';

export const DEFAULT_DETECT_DC = 12;
const THREAT_DC = { low: 10, medium: 12, high: 14, boss: 16 };

function text(v, max) {
  return typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined;
}
function num(v, min, max) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n * 10) / 10)) : undefined;
}

/** GM'in yazdığı tetikleyiciyi temizler; geçersizse null (reply-check uyarır). */
export function normalizeTrigger(raw, prev = null) {
  if (!raw || typeof raw !== 'object' || !raw.id) return null;
  const kind = ['zone', 'interact'].includes(raw.kind) ? raw.kind : (prev?.kind || (raw.target ? 'interact' : 'zone'));
  const t = {
    id: String(raw.id).slice(0, 48),
    kind,
    once: raw.once === false ? false : (raw.once === true ? true : (prev?.once ?? true)),
    fired: prev?.fired || false,
    firedBy: Array.isArray(prev?.firedBy) ? [...prev.firedBy] : []
  };
  if (kind === 'zone') {
    t.x = num(raw.x, 0, 100) ?? prev?.x;
    t.y = num(raw.y, 0, 66) ?? prev?.y;
    t.r = num(raw.r, 2, 40) ?? prev?.r;
    const level = raw.level ?? prev?.level;
    if (level === 0 || level === 1) t.level = level;
    if (t.x === undefined || t.y === undefined || t.r === undefined) return null;
  } else {
    t.target = text(raw.target, 48) || prev?.target;
    if (!t.target) return null;
    t.verb = text(raw.verb, 24) || prev?.verb || 'Etkileş';
  }
  for (const [k, max] of [['label', 48], ['reveal', 400], ['successText', 400], ['failText', 400], ['haltReason', 120], ['note', 600]]) {
    const v = text(raw[k], max) ?? prev?.[k];
    if (v !== undefined) t[k] = v;
  }
  const roll = raw.roll && typeof raw.roll === 'object' ? raw.roll : prev?.roll;
  if (roll && STAT_KEYS.includes(roll.stat) && Number.isFinite(Number(roll.dc))) {
    t.roll = { stat: roll.stat, dc: num(roll.dc, 5, 30) };
  }
  const halt = raw.halt !== undefined ? raw.halt : prev?.halt;
  if (halt === true || halt === 'always') t.halt = 'always';
  else if (halt === 'fail') t.halt = 'fail';
  // v4.43 gürültü (m): noise her ateşlenişte, failNoise yalnız zar başarısızsa; yakındaki düşmanlar sese yürür
  for (const k of ['noise', 'failNoise']) {
    const v = raw[k] !== undefined ? noiseRadiusM(raw[k]) : prev?.[k];
    if (v) t[k] = v;
  }
  return t;
}

/** Oyunculara açık ayna: hangi nesneyle hangi fiille etkileşilebilir (not/sonuç/zar yok). */
export function syncInteractables(state) {
  const tm = state.tacticalMap;
  if (!tm || typeof tm !== 'object') return;
  const seen = new Set();
  const list = [];
  for (const t of Array.isArray(state.gmTriggers) ? state.gmTriggers : []) {
    if (t.kind !== 'interact' || (t.once && t.fired) || seen.has(t.target)) continue;
    seen.add(t.target);
    list.push({ target: t.target, verb: t.verb });
  }
  if (list.length) tm.interactables = list;
  else delete tm.interactables;
}

/** `triggersPatch: { add: [...], remove: [ids], clear: true }` — sonuç: GM'e not edilecek sorunlar. */
export function applyTriggersPatch(state, patch) {
  const problems = [];
  if (!patch || typeof patch !== 'object') return problems;
  if (!Array.isArray(state.gmTriggers)) state.gmTriggers = [];
  if (patch.clear === true) state.gmTriggers = [];
  if (Array.isArray(patch.remove)) {
    const rm = new Set(patch.remove.map(String));
    state.gmTriggers = state.gmTriggers.filter((t) => !rm.has(t.id));
  }
  for (const raw of Array.isArray(patch.add) ? patch.add : []) {
    const idx = state.gmTriggers.findIndex((t) => t.id === String(raw?.id || ''));
    const clean = normalizeTrigger(raw, idx >= 0 ? state.gmTriggers[idx] : null);
    if (!clean) {
      problems.push(`triggersPatch: "${raw?.id || '?'}" geçersiz (bölge için x/y/r, etkileşim için target gerekli); eklenmedi.`);
      continue;
    }
    if (clean.kind === 'interact' && distanceToTacticalTarget(state.tacticalMap, clean.target, { x: 50, y: 33 }) === null) {
      problems.push(`triggersPatch: "${clean.id}" hedefi "${clean.target}" krokide yok (props/tokens/zones id'si olmalı); oyuncular etkileşemez.`);
    }
    if (idx >= 0) state.gmTriggers[idx] = clean;
    else state.gmTriggers.push(clean);
  }
  if (state.gmTriggers.length > 40) state.gmTriggers = state.gmTriggers.slice(-40);
  syncInteractables(state);
  return problems;
}

/** Pasif kontrol (BG3 tarzı, oyuncu zar düğmesine basmaz): 1d20 + stat + stres cezası, doğal 20/1 kesin. */
export function passiveCheck(player, stat, dc, bonus = 0) {
  const natural = rollDie(20);
  const mod = statModOf(player, stat) + stressPenalty(player?.stress, stat, player) + bonus;
  const total = natural + mod;
  const success = natural === 20 || (natural !== 1 && total >= dc);
  return { stat, statLabel: STAT_LABELS[stat] || stat, dc, natural, mod, total, success };
}

export function formatCheck(c) {
  const sign = c.mod >= 0 ? '+' : '−';
  return `🎲 ${c.statLabel} ${c.natural}${sign}${Math.abs(c.mod)} = ${c.total} / ZD ${c.dc} → ${c.success ? '✅ BAŞARILI' : '❌ BAŞARISIZ'}`;
}

function detectDcOf(h) {
  if (h.kind === 'zone') return num(h.src.dc, 5, 30) ?? DEFAULT_DETECT_DC;
  return num(h.src.detectDc, 5, 30) ?? THREAT_DC[h.src.inspect?.threat] ?? DEFAULT_DETECT_DC;
}

/**
 * Bir tehlike kaynağına karşı pasif Çeviklik (gizlilik) zarı ve masadaki satırı. Yarım siper +2.
 * Başarısızsa keşif herkes için durur; gören düşman o noktadan şüphelenir (`alert`, v4.41 devriye).
 */
export function stealthCheck(state, player, h, pt, what) {
  const name = player.name || player.id;
  // v4.43: sisli sahnede ekibin görmediği düşmanın adı masaya düşmez
  const unseen = h.kind === 'watcher' && fogHiddenIds(state).has(h.id);
  const line = typeof what === 'function' ? what(unseen ? 'görmediğin birinin' : h.label) : what;
  const bonus = h.cover ? HALF_COVER_STEALTH_BONUS : 0;
  const c = passiveCheck(player, 'agi', detectDcOf(h), bonus);
  const coverNote = h.cover ? ` (${h.cover} arkasında, yarım siper +${bonus})` : '';
  pushSystemFeed(state, '🤫 GİZLİLİK', `${name} ${line}${coverNote}: ${formatCheck(c)}${c.success ? ' — fark edilmedi.' : ' — FARK EDİLDİ!'}`);
  if (!c.success) {
    halt(state, name, `${name} fark edildi (${unseen ? 'görülmeyen biri' : h.label})`);
    if (h.kind === 'watcher' && h.src) h.src.alert = { x: Math.round(pt.x * 10) / 10, y: Math.round(pt.y * 10) / 10, by: name };
  }
  return { source: h.label, ...c, ...(h.cover ? { cover: h.cover, coverBonus: bonus } : {}) };
}

function halt(state, by, reason) {
  if (state.exploreHalt) return;
  state.exploreHalt = { turn: state.turnNumber || 0, by, reason };
}

/** Tetikleyiciyi işletir: masaya açılan metin, pasif zar, sonuç metni, durdurma; GM'e özel olay kaydı. */
export function fireTrigger(state, trig, player, via) {
  const name = player.name || player.id;
  const ev = { id: trig.id, kind: trig.kind, via, playerId: player.id, name, turn: state.turnNumber || 0 };
  if (trig.label) ev.label = trig.label;
  if (trig.note) ev.note = trig.note;
  const lines = [];
  if (trig.reveal) lines.push(trig.reveal);
  if (trig.roll) {
    const c = passiveCheck(player, trig.roll.stat, trig.roll.dc);
    ev.roll = c;
    lines.push(`${name}: ${formatCheck(c)}`);
    const after = c.success ? trig.successText : trig.failText;
    if (after) lines.push(after);
  }
  if (lines.length) {
    const speaker = trig.kind === 'interact' ? `✋ ${String(trig.verb || 'ETKİLEŞİM').toLocaleUpperCase('tr-TR')}` : '⚡ SAHNE OLAYI';
    pushSystemFeed(state, speaker, lines.join('\n'));
  }
  const noiseM = trig.noise || (ev.roll && !ev.roll.success ? trig.failNoise : null);
  if (noiseM) {
    const at = triggerPoint(state.tacticalMap, trig);
    if (at) {
      makeNoise(state, { ...at, rM: noiseM, label: `${trig.label || trig.verb || 'Bir şey'}: ses yankılandı.`, by: player.id, kind: 'trigger' });
      ev.noise = noiseM;
    }
  }
  trig.fired = true;
  if (!trig.firedBy.includes(player.id)) trig.firedBy.push(player.id);
  if (trig.halt === 'always' || (trig.halt === 'fail' && ev.roll && !ev.roll.success)) {
    halt(state, name, trig.haltReason || 'beklenmedik bir şey oldu');
    ev.halted = true;
  }
  if (!Array.isArray(state.gmTriggerEvents)) state.gmTriggerEvents = [];
  state.gmTriggerEvents.push(ev);
  if (state.gmTriggerEvents.length > 20) state.gmTriggerEvents.splice(0, state.gmTriggerEvents.length - 20);
  syncInteractables(state);
  return { verb: trig.verb || null, revealed: lines.length > 0, roll: ev.roll || null, halted: Boolean(ev.halted) };
}

// Tetikleyicinin krokideki yeri: bölgenin merkezi ya da etkileşilen nesne/jeton/alan
function triggerPoint(tm, trig) {
  if (trig.kind === 'zone') return { x: trig.x, y: trig.y };
  const all = [...(tm?.props || []), ...(tm?.tokens || []), ...(tm?.zones || [])];
  const it = all.find((o) => o && o.id === trig.target);
  return it && Number.isFinite(Number(it.x)) && Number.isFinite(Number(it.y)) ? { x: Number(it.x), y: Number(it.y) } : null;
}

function canFire(trig, playerId) {
  if (trig.once && trig.fired) return false;
  return !trig.firedBy.includes(playerId);
}

/**
 * Keşif yürüyüşünü yol boyunca işler: gizlilik sahnesinde (`tacticalMap.stealth`) yeni bir tehlike
 * alanına ya da düşman görüşüne giren oyuncu için pasif ÇEVİKLİK zarı (kaynak başına tur başına bir kez);
 * başarısızsa oyuncu o noktada durur ve keşif herkes için durur. Ardından yolda girilen bölge tetikleyicileri.
 * Sonuç: `{ stopAt, checks, events }` (stopAt null ise hedefe vardı).
 */
export function runExploreChecks(state, playerId, from, to) {
  const tm = state.tacticalMap;
  const player = state.players?.[playerId];
  const out = { stopAt: null, checks: [], events: [], walked: [] };
  if (!tm || !player) return out;
  const turn = state.turnNumber || 0;
  // v4.49: dolaşan yolda köşeleri izler (duvarın öbür yanındaki koni sayılmaz)
  const pts = movePoints(from, to);
  let reached = pts.length;
  if (tm.stealth) {
    if (!state.exploreChecks || state.exploreChecks.turn !== turn) state.exploreChecks = { turn, byPlayer: {} };
    const done = new Set(state.exploreChecks.byPlayer[playerId] || []);
    for (let i = 0; i < pts.length && out.stopAt === null; i++) {
      for (const h of hazardSourcesAt(tm, pts[i])) {
        const key = `${h.kind}:${h.id}`;
        if (done.has(key) || h.src.detect === false) continue;
        done.add(key);
        const what = h.kind === 'zone' ? `${h.label} alanına girdi` : (who) => `${who} görüş alanına girdi`;
        const c = stealthCheck(state, player, h, pts[i], what);
        out.checks.push(c);
        if (!c.success) {
          out.stopAt = levelPoint(tm, { ...pts[i], x: Math.round(pts[i].x * 10) / 10, y: Math.round(pts[i].y * 10) / 10 });
          reached = i + 1;
          break;
        }
      }
    }
    state.exploreChecks.byPlayer[playerId] = [...done];
  }
  const walked = pts.slice(0, reached);
  out.walked = walked;
  for (const trig of Array.isArray(state.gmTriggers) ? state.gmTriggers : []) {
    if (trig.kind !== 'zone' || !canFire(trig, playerId)) continue;
    if (walked.some((p) => sameMapLevel(tm, p, trig) && Math.hypot(p.x - trig.x, p.y - trig.y) <= trig.r)) {
      out.events.push(fireTrigger(state, trig, player, 'zone'));
    }
  }
  return out;
}

/** Oyuncu krokideki bir nesneyle etkileşir (en fazla 3 m yakından). */
export function applyInteract(state, playerId, targetId) {
  const block = exploreBlockReason(state, playerId);
  if (block) return { ok: false, error: block.reason };
  const target = String(targetId || '').slice(0, 48);
  const triggers = (Array.isArray(state.gmTriggers) ? state.gmTriggers : [])
    .filter((t) => t.kind === 'interact' && t.target === target && canFire(t, playerId));
  // v4.46: kapı GM tetikleyicisi olmadan da açılır/kapanır; aynı kapıya kurulu tetikleyici de ardından işler
  if (doorOf(state.tacticalMap, target)) {
    const door = applyDoor(state, playerId, target);
    if (!door.ok) return door;
    const player = state.players[playerId];
    return { ok: true, door, events: triggers.map((t) => fireTrigger(state, t, player, 'interact')) };
  }
  if (!triggers.length) return { ok: false, error: 'Burada etkileşilecek bir şey yok.' };
  const tm = state.tacticalMap;
  const pos = playerTacticalPos(tm, playerId, Object.values(state.players || {}));
  const dist = pos ? distanceToTacticalTarget(tm, target, pos) : null;
  if (dist === null) return { ok: false, error: 'Bu nesne krokide bulunamadı.' };
  const distM = dist * TACTICAL_M_PER_UNIT;
  if (distM > INTERACT_REACH_M) {
    return { ok: false, error: `Önce yanına yürü (~${Math.round(distM)} m uzaktasın, en fazla ${INTERACT_REACH_M} m).` };
  }
  const player = state.players[playerId];
  return { ok: true, events: triggers.map((t) => fireTrigger(state, t, player, 'interact')) };
}

/** GM cevabından sonra: olaylar pakette GM'e gitti; yeni tura temiz başla. */
export function resetTurnTriggers(state) {
  state.exploreHalt = null;
  state.exploreChecks = null;
  state.gmTriggerEvents = [];
  if (Array.isArray(state.gmTriggers)) {
    state.gmTriggers = state.gmTriggers.filter((t) => !(t.once && t.fired));
    for (const t of state.gmTriggers) if (!t.once) t.firedBy = [];
  }
  syncInteractables(state);
}

/** Tur paketinde GM'in kendi kurduğu, hâlâ kurulu tetikleyiciler (kısa). */
export function triggersForPacket(state) {
  return (Array.isArray(state.gmTriggers) ? state.gmTriggers : []).map((t) => {
    const { firedBy, ...rest } = t;
    return firedBy?.length ? { ...rest, firedBy } : rest;
  });
}
