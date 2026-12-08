// Devriye rotaları (v4.41): GM bir jetona durak listesi verir (`tokens[].patrol`), köprü her yeni oyuncu
// turunda onu bir sonraki durağa yürütür ve yüzünü gittiği yöne çevirir. Gizlilik sahnesinde devriyenin
// yeni konisine düşen oyuncu için pasif Çeviklik zarı atılır. Birini fark eden ya da ses duyan düşman
// rotasını bırakır ve o yere doğru yürür (`alert`).
// v4.45 arama ve vazgeçme: vardığı yerde SEARCH_TURNS tur etrafa bakınır (koni sağa sola döner); kimseyi
// görmezse şüpheyi bırakır. Rotası varsa rotasına, yoksa ilk durduğu yere (`post`) yürüyüp eski yönüne döner.
import { EXPLORE_MAX_M, SEARCH_TURNS, TACTICAL_M_PER_UNIT, hazardSourcesAt, playerTacticalPos, segmentWalkable } from '../../docs/items.js';
import { levelPoint, mapLevel, sameMapLevel } from '../../docs/map-height.js';
import { levelBlockingProps, resolveTacticalMove } from '../../docs/level-movement.js';
import { TRACKER_HOUND } from '../../docs/enemy-profiles.js';
import { openDoorsOnPath } from './doors.mjs';
import { stealthCheck } from './triggers.mjs';

/** Şüphelenen düşmanın bir turda yürüdüğü en fazla mesafe (m) ve gördüğü yerden ne kadar önce durduğu (birim). */
export const INVESTIGATE_STEP_M = 8;
const INVESTIGATE_STOP_SHORT = 5;
const TRACKER_RANGE_M = 8;

const r1 = (v) => Math.round(v * 10) / 10;
const headingOf = (from, to) => ((Math.round((Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI) % 360) + 360) % 360;

export { SEARCH_TURNS };
const SEARCH_LOOK_DEG = [90, -90]; // önce sağına, sonra soluna bakar

// v4.46: nöbetçi yolundaki kapalı kapıları açıp geçer (açılanlar olay kaydına `doors` olarak düşer)
function guardMove(tm, t, from, to, budgetM) {
  const level = mapLevel(t);
  const opened = openDoorsOnPath({ ...tm, props: levelBlockingProps(tm, level) }, from, to, budgetM);
  if (opened.length) t._doors = [...(t._doors || []), ...opened];
  return resolveTacticalMove({ tm, from: levelPoint(tm, from, level), to: levelPoint(tm, to, level), budgetM }) ?? from;
}

const turnTo = (deg) => ((Math.round(deg) % 360) + 360) % 360;

function patrolStep(tm, t, from) {
  const route = Array.isArray(t.patrol) ? t.patrol : [];
  if (!route.length) return null;
  const i = (Number(t.patrolNext) || 0) % route.length;
  const stop = route[i];
  t.patrolNext = (i + 1) % route.length;
  const res = guardMove(tm, t, from, stop, EXPLORE_MAX_M);
  const to = res ? { x: res.x, y: res.y } : { x: stop.x, y: stop.y };
  const moved = Math.hypot(to.x - from.x, to.y - from.y) > 0.5;
  const facing = Number.isFinite(Number(stop.facing)) ? Number(stop.facing) : (moved ? headingOf(from, to) : Number(t.facing));
  return { kind: 'patrol', to, facing };
}

// Rotası olmayan düşman aramayı bırakınca ilk durduğu yere yürür; varınca eski yönüne döner ve `post` silinir
function postStep(tm, t, from) {
  const post = t.post;
  if (!post || !Number.isFinite(Number(post.x)) || !Number.isFinite(Number(post.y))) {
    delete t.post;
    return null;
  }
  const home = { x: Number(post.x), y: Number(post.y) };
  const res = guardMove(tm, t, from, home, EXPLORE_MAX_M);
  const to = res ? { x: res.x, y: res.y } : home;
  const moved = Math.hypot(to.x - from.x, to.y - from.y) > 0.5;
  const atHome = Math.hypot(to.x - home.x, to.y - home.y) <= 0.5 || !moved;
  let facing = moved ? headingOf(from, to) : Number(t.facing);
  if (atHome) {
    if (Number.isFinite(Number(post.facing))) facing = Number(post.facing);
    delete t.post;
  }
  return { kind: 'return', to, facing };
}

/** Aramayı bırakan ya da sakinleşen düşmanın dönüş adımı: rotası varsa rota, yoksa ilk yeri. */
function backStep(tm, t, from) {
  return Array.isArray(t.patrol) && t.patrol.length ? patrolStep(tm, t, from) : postStep(tm, t, from);
}

function closestOnTrail(token, from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const lengthSquared = dx * dx + dy * dy;
  if (!lengthSquared) return to;
  const along = ((token.x - from.x) * dx + (token.y - from.y) * dy) / lengthSquared;
  const portion = Math.max(0, Math.min(1, along));
  return { x: from.x + dx * portion, y: from.y + dy * portion };
}

function reacquireTrail(tm, token, moves) {
  if (token.profile !== TRACKER_HOUND || token.side !== 'enemy' || !Array.isArray(moves) || (token.alert && !token.alert.trail)) return;
  const maxDistance = TRACKER_RANGE_M / TACTICAL_M_PER_UNIT;
  let bestDistance = maxDistance;
  let trail = null;
  for (const move of moves) {
    if (!move?.to || !(move.distanceM > 0)) continue;
    const points = Array.isArray(move.trail) ? move.trail : [move.from || move.to, ...(Array.isArray(move.via) ? move.via : []), move.to];
    for (let i = 1; i < points.length; i++) {
      if (!sameMapLevel(tm, token, points[i - 1]) || !sameMapLevel(tm, token, points[i])) continue;
      const point = closestOnTrail(token, points[i - 1], points[i]);
      const distance = Math.hypot(token.x - point.x, token.y - point.y);
      if (distance <= bestDistance && segmentWalkable(levelBlockingProps(tm, mapLevel(token)), token, point)) {
        bestDistance = distance;
        trail = move.to;
      }
    }
  }
  if (trail) token.alert = { x: trail.x, y: trail.y, trail: true };
}

function nextStep(tm, t) {
  const from = { x: Number(t.x), y: Number(t.y) };
  const hasRoute = Array.isArray(t.patrol) && t.patrol.length > 0;
  if (t.alert) {
    const a = t.alert;
    if (!hasRoute && !t.post) t.post = { x: r1(from.x), y: r1(from.y), ...(Number.isFinite(Number(t.facing)) ? { facing: Number(t.facing) } : {}) };
    const target = { x: Number(a.x), y: Number(a.y) };
    const dist = Math.hypot(target.x - from.x, target.y - from.y);
    const toward = dist > 0.5 ? headingOf(from, target) : Number(t.facing);
    if (dist > INVESTIGATE_STOP_SHORT + 0.5) {
      const k = (dist - INVESTIGATE_STOP_SHORT) / dist;
      const aim = { x: from.x + (target.x - from.x) * k, y: from.y + (target.y - from.y) * k };
      const res = guardMove(tm, t, from, aim, INVESTIGATE_STEP_M);
      const to = res ? { x: res.x, y: res.y } : from;
      // Yol kapalıysa (duvar) olduğu yerden aramaya başlar
      if (Math.hypot(to.x - from.x, to.y - from.y) > 0.5) return { kind: a.trail ? 'track' : 'investigate', to, facing: toward };
    }
    const searched = (Number(a.searched) || 0) + 1;
    if (searched > SEARCH_TURNS) {
      delete t.alert;
      const back = backStep(tm, t, from);
      return { kind: 'giveup', to: back?.to || from, facing: back?.facing ?? Number(t.facing) };
    }
    const base = Number.isFinite(Number(a.lookBase)) ? Number(a.lookBase) : toward;
    a.lookBase = Number.isFinite(base) ? turnTo(base) : 0;
    a.searched = searched;
    return { kind: 'search', to: from, facing: turnTo(a.lookBase + SEARCH_LOOK_DEG[(searched - 1) % SEARCH_LOOK_DEG.length]) };
  }
  if (!hasRoute && t.post) return postStep(tm, t, from);
  return patrolStep(tm, t, from);
}

/**
 * Yeni oyuncu turunun başında devriyeleri yürütür (çatışma yokken, `phase: 'playing'`).
 * `skip`: GM'in bu cevapta elle konumladığı jetonlar. Sonuç: `state.patrolEvents` (pakette GM'e gider).
 */
export function advancePatrols(state, skip = new Set(), trails = []) {
  const tm = state.tacticalMap;
  if (!tm || !Array.isArray(tm.tokens) || state.combat?.active || state.phase !== 'playing') return [];
  const events = [];
  for (const t of tm.tokens) {
    if (!t || t.side === 'player' || state.players?.[t.id] || t.alive === false || skip.has(t.id)) continue;
    reacquireTrail(tm, t, trails);
    if (!t.alert && !t.post && !(Array.isArray(t.patrol) && t.patrol.length)) continue;
    const step = nextStep(tm, t);
    if (!step) continue;
    const from = { x: r1(Number(t.x)), y: r1(Number(t.y)) };
    t.x = step.to.x;
    t.y = step.to.y;
    if (Number.isFinite(step.facing)) t.facing = step.facing;
    const doors = t._doors;
    delete t._doors;
    events.push({ id: t.id, label: t.label || t.id, kind: step.kind, from, to: { x: t.x, y: t.y }, ...(Number.isFinite(t.facing) ? { facing: t.facing } : {}), ...(doors ? { doors } : {}) });
  }
  // Yürüyen, dönen ya da etrafa bakınan (konisi dönen) her düşman için gizlilik zarı
  if (events.length && tm.stealth) checkPlayersAgainst(state, new Set(events.map((e) => e.id)), events);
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
