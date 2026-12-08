import { cleanMoveIntent, resolveCommittedMove } from './items.js';
import { insideRoof, levelPoint, mapLevel, mapPropsAtLevel } from './map-height.js';

// Çatının dışı yer düzlemi değildir. Aynı yol çözücüsüne kenarları kapalı alan olarak ver.
export function levelBlockingProps(tm, level) {
  const props = mapPropsAtLevel(tm, level);
  if (!tm?.roof || level !== 1) return props;
  const { x, y, w, h } = tm.roof;
  const left = x - w / 2;
  const right = x + w / 2;
  const top = y - h / 2;
  const bottom = y + h / 2;
  const boundary = (id, bx, by, bw, bh) => ({ id, x: bx, y: by, w: bw, h: bh, label: 'Çatı kenarı', kind: 'wall' });
  return [...props,
    boundary('roof_edge_west', left / 2, 33, left, 66),
    boundary('roof_edge_east', (right + 100) / 2, 33, 100 - right, 66),
    boundary('roof_edge_north', x, top / 2, w, top),
    boundary('roof_edge_south', x, (bottom + 66) / 2, w, 66 - bottom)
  ];
}

function segment(tm, from, target, budgetM) {
  const level = mapLevel(from);
  const result = resolveCommittedMove({ from, to: target, budgetM, props: levelBlockingProps(tm, level) });
  if (!result || (level === 1 && !insideRoof(tm.roof, result))) return null;
  const path = result.path?.map((point) => levelPoint(tm, point, level));
  return { ...result, level, ...(path ? { path } : {}) };
}

function segmentPath(from, result) {
  return result.path || [from, { x: result.x, y: result.y, level: result.level }];
}

export function resolveTacticalMove({ tm, from, to, budgetM }) {
  if (!tm?.roof) {
    if (mapLevel(to) !== 0) return null;
    return resolveCommittedMove({ from, to, budgetM, props: tm?.props });
  }
  if (!from) return null;
  const target = cleanMoveIntent(to);
  if (!target) return null;
  const fromLevel = mapLevel(from);
  const toLevel = target.level ?? fromLevel;
  if (toLevel === 1 && !insideRoof(tm.roof, target)) return null;
  if (fromLevel === toLevel) return segment(tm, from, target, budgetM);
  const { ground, landing, costM } = tm.roof.stairs;
  const enter = fromLevel === 0 ? ground : landing;
  const exit = toLevel === 1 ? landing : ground;
  const before = segment(tm, from, enter, budgetM);
  if (!before || Math.hypot(before.x - enter.x, before.y - enter.y) > .1) return null;
  const remaining = budgetM - before.distanceM - costM;
  if (remaining < 0) return null;
  const after = segment(tm, exit, target, remaining);
  if (!after) return null;
  return {
    ...after, budgetM,
    distanceM: Math.round((before.distanceM + costM + after.distanceM) * 10) / 10,
    path: [...segmentPath(levelPoint(tm, from), before), ...segmentPath(exit, after)],
    stairs: true
  };
}
