// Devriye rotaları (v4.41): GM bir jetona durak listesi verir (`tokens[].patrol`), köprü her yeni oyuncu
// turunda onu bir sonraki durağa yürütür ve yüzünü gittiği yöne çevirir. Gizlilik sahnesinde devriyenin
// yeni konisine düşen oyuncu için pasif Çeviklik zarı atılır. Birini fark eden düşman rotasını bırakır ve
// gördüğü yere doğru yürür (`alert`); GM yeni rota ya da `alert: false` yazana kadar orada kalır.
import { EXPLORE_MAX_M, hazardSourcesAt, playerTacticalPos, resolveCommittedMove } from '../../docs/items.js';
import { stealthCheck } from './triggers.mjs';

/** Şüphelenen düşmanın bir turda yürüdüğü en fazla mesafe (m) ve gördüğü yerden ne kadar önce durduğu (birim). */
export const INVESTIGATE_STEP_M = 8;
const INVESTIGATE_STOP_SHORT = 5;

const r1 = (v) => Math.round(v * 10) / 10;
const headingOf = (from, to) => ((Math.round((Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI) % 360) + 360) % 360;

function nextStep(tm, t) {
  const from = { x: Number(t.x), y: Number(t.y) };
  if (t.alert) {
    const target = { x: Number(t.alert.x), y: Number(t.alert.y) };
    const dist = Math.hypot(target.x - from.x, target.y - from.y);
    const facing = dist > 0.5 ? headingOf(from, target) : Number(t.facing);
    if (dist <= INVESTIGATE_STOP_SHORT + 0.5) return { kind: 'investigate', to: from, facing };
    const k = (dist - INVESTIGATE_STOP_SHORT) / dist;
    const aim = { x: from.x + (target.x - from.x) * k, y: from.y + (target.y - from.y) * k };
    const res = resolveCommittedMove({ from, to: aim, budgetM: INVESTIGATE_STEP_M, props: tm.props });
    return { kind: 'investigate', to: res ? { x: res.x, y: res.y } : from, facing };
  }
  const route = Array.isArray(t.patrol) ? t.patrol : [];
  if (!route.length) return null;
  const i = (Number(t.patrolNext) || 0) % route.length;
  const stop = route[i];
  t.patrolNext = (i + 1) % route.length;
  const res = resolveCommittedMove({ from, to: stop, budgetM: EXPLORE_MAX_M, props: tm.props });
  const to = res ? { x: res.x, y: res.y } : { x: stop.x, y: stop.y };
  const moved = Math.hypot(to.x - from.x, to.y - from.y) > 0.5;
  const facing = Number.isFinite(Number(stop.facing)) ? Number(stop.facing) : (moved ? headingOf(from, to) : Number(t.facing));
  return { kind: 'patrol', to, facing };
}

/**
 * Yeni oyuncu turunun başında devriyeleri yürütür (çatışma yokken, `phase: 'playing'`).
 * `skip`: GM'in bu cevapta elle konumladığı jetonlar. Sonuç: `state.patrolEvents` (pakette GM'e gider).
 */
export function advancePatrols(state, skip = new Set()) {
  const tm = state.tacticalMap;
  if (!tm || !Array.isArray(tm.tokens) || state.combat?.active || state.phase !== 'playing') return [];
  const events = [];
  for (const t of tm.tokens) {
    if (!t || t.side === 'player' || state.players?.[t.id] || t.alive === false || skip.has(t.id)) continue;
    if (!t.alert && !(Array.isArray(t.patrol) && t.patrol.length)) continue;
    const step = nextStep(tm, t);
    if (!step) continue;
    const from = { x: r1(Number(t.x)), y: r1(Number(t.y)) };
    t.x = step.to.x;
    t.y = step.to.y;
    if (Number.isFinite(step.facing)) t.facing = step.facing;
    events.push({ id: t.id, label: t.label || t.id, kind: step.kind, from, to: { x: t.x, y: t.y }, ...(Number.isFinite(t.facing) ? { facing: t.facing } : {}) });
  }
  if (events.length && tm.stealth) checkPlayersAgainst(state, new Set(events.filter((e) => e.kind === 'patrol' || e.kind === 'investigate').map((e) => e.id)), events);
  state.patrolEvents = events;
  return events;
}

// Yeni konilerine düşen oyuncular için gizlilik zarı (kaynak başına tur başına bir kez, keşifle ortak sayaç)
function checkPlayersAgainst(state, movedIds, events) {
  const tm = state.tacticalMap;
  const turn = state.turnNumber || 0;
  if (!state.exploreChecks || state.exploreChecks.turn !== turn) state.exploreChecks = { turn, byPlayer: {} };
  const players = Object.values(state.players || {});
  for (const p of players) {
    if (!p || p.alive === false || p.afk) continue;
    const pos = playerTacticalPos(tm, p.id, players);
    if (!pos) continue;
    const done = new Set(state.exploreChecks.byPlayer[p.id] || []);
    for (const h of hazardSourcesAt(tm, pos)) {
      if (h.kind !== 'watcher' || !movedIds.has(h.id) || h.src.detect === false) continue;
      const key = `watcher:${h.id}`;
      if (done.has(key)) continue;
      done.add(key);
      const c = stealthCheck(state, p, h, pos, (who) => `devriye geçerken ${who} görüşünde kaldı`);
      const ev = events.find((e) => e.id === h.id);
      if (ev) (ev.checks ||= []).push({ playerId: p.id, name: p.name || p.id, ...c });
      if (!c.success && ev) ev.spotted = [...new Set([...(ev.spotted || []), p.name || p.id])];
    }
    state.exploreChecks.byPlayer[p.id] = [...done];
  }
}
