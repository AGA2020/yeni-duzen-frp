import { EXPLORE_MAX_M, TACTICAL_M_PER_UNIT, cleanMoveIntent, distanceToTacticalTarget, segmentWalkable, sightBlockOf } from './items.js';
import { insideRoof, levelPoint, mapLevel, sameMapLevel } from './map-height.js';
import { levelBlockingProps, resolveTacticalMove } from './level-movement.js';

export const KEYBOARD_STEP_UNITS = 3;
export const COMBAT_TILE_SIZE = 5;

export function cameraRelativeDirection({ a, b, c, d }, { x, y }) {
  const determinant = a * d - b * c;
  if (Math.abs(determinant) < 1e-8) return { x, y };
  return { x: (d * x - c * y) / determinant, y: (a * y - b * x) / determinant };
}

export function tacticalMovementScope(state) {
  return {
    turn: state?.turnNumber ?? 0,
    epoch: state?.turnSubmissionEpoch ?? null,
    map: state?.tacticalMap?.title ?? null
  };
}

export function matchesTacticalMovementScope(state, scope) {
  if (!scope || typeof scope !== 'object') return false;
  const current = tacticalMovementScope(state);
  return current.turn === scope.turn && current.epoch === scope.epoch && current.map === scope.map;
}

export function keptDirectStep(from, target, result) {
  return !result.path &&
    Math.hypot(target.x - from.x, target.y - from.y) <= KEYBOARD_STEP_UNITS + 0.2 &&
    Math.hypot(result.x - target.x, result.y - target.y) < 0.16;
}

export function combatTileAt(point) {
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
  const mid = (value) => (Math.floor(value / COMBAT_TILE_SIZE) + .5) * COMBAT_TILE_SIZE;
  const target = { x: mid(point.x), y: mid(point.y), ...(point.level === 0 || point.level === 1 ? { level: point.level } : {}) };
  return target.x >= 4 && target.x <= 96 && target.y >= 5 && target.y <= 61 ? target : null;
}

export function combatCoverNear(tm, point) {
  let cover;
  for (const prop of tm?.props || []) {
    const block = sightBlockOf(prop);
    if (!block) continue;
    const distance = distanceToTacticalTarget(tm, prop.id, point);
    if (!Number.isFinite(distance) || distance > 1.5) continue;
    if (block === 'full') return 'full';
    cover = 'half';
  }
  return cover;
}

/** Seçilebilir kareler gerçek yol ve menzil çözücüsünden geçer. */
export function reachableCombatTiles(tm, from, budgetM, occupied = [], level = mapLevel(from)) {
  if (!from || budgetM <= 0) return [];
  let origin = from;
  let reach = budgetM / TACTICAL_M_PER_UNIT;
  if (tm.roof && level !== mapLevel(from)) {
    const { ground, landing, costM } = tm.roof.stairs;
    const enter = level === 1 ? ground : landing;
    origin = level === 1 ? landing : ground;
    reach -= Math.hypot(from.x - enter.x, from.y - enter.y) + costM / TACTICAL_M_PER_UNIT;
  }
  const occupiedTiles = occupied.filter((point) => sameMapLevel(tm, point, { level })).map(combatTileAt).filter(Boolean);
  const tiles = [];
  for (let y = COMBAT_TILE_SIZE * 1.5; y <= 61; y += COMBAT_TILE_SIZE) {
    if (Math.abs(y - origin.y) > reach) continue;
    for (let x = COMBAT_TILE_SIZE * 1.5; x <= 96; x += COMBAT_TILE_SIZE) {
      if (Math.hypot(x - origin.x, y - origin.y) > reach || occupiedTiles.some((point) => point.x === x && point.y === y)) continue;
      const point = levelPoint(tm, { x, y }, level);
      const halfTile = COMBAT_TILE_SIZE / 2;
      if (level === 1 && (!insideRoof(tm.roof, { x: x - halfTile, y: y - halfTile }) ||
          !insideRoof(tm.roof, { x: x + halfTile, y: y + halfTile }))) continue;
      const result = resolveTacticalMove({ tm, from, to: point, budgetM });
      if (!result || result.distanceM < .5 || Math.hypot(result.x - x, result.y - y) > .15) continue;
      tiles.push({ ...point, cover: combatCoverNear(tm, point) });
    }
  }
  return tiles;
}

/** Klavyede kısa, düz adımlar atılır. Engel gelirse yalnız aynı yönde kısaltılır. */
export function exploreStepTarget(from, direction, tm, remainingM, maxDistance = KEYBOARD_STEP_UNITS) {
  const norm = Math.hypot(direction.x, direction.y);
  if (!from || !norm) return null;
  const budgetM = remainingM ?? EXPLORE_MAX_M;
  const distance = Math.min(KEYBOARD_STEP_UNITS, maxDistance, budgetM / TACTICAL_M_PER_UNIT);
  for (const size of [distance, distance * 2 / 3, distance / 3]) {
    const x = Math.max(4, Math.min(96, from.x + direction.x / norm * size));
    const y = Math.max(5, Math.min(61, from.y + direction.y / norm * size));
    const target = cleanMoveIntent(levelPoint(tm, { x, y }, mapLevel(from)));
    if (!segmentWalkable(levelBlockingProps(tm, mapLevel(from)), from, target)) continue;
    const result = resolveTacticalMove({ tm, from, to: target, budgetM });
    if (result?.distanceM >= .5 && keptDirectStep(from, target, result)) return target;
  }
  return null;
}
