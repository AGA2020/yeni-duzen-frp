export const mapLevel = (point) => point?.level === 1 ? 1 : 0;

export function sameMapLevel(tm, a, b) {
  return !tm?.roof || mapLevel(a) === mapLevel(b);
}

export function mapPropsAtLevel(tm, level = 0) {
  const props = Array.isArray(tm?.props) ? tm.props : [];
  return tm?.roof ? props.filter((prop) => mapLevel(prop) === level) : props;
}

export function insideRoof(roof, point) {
  return Boolean(roof && point &&
    Math.abs(point.x - roof.x) <= roof.w / 2 && Math.abs(point.y - roof.y) <= roof.h / 2);
}

export function normalizeMapRoof(value) {
  if (!value || typeof value !== 'object') return null;
  const { x, y, w, h } = value;
  const { ground, landing } = value.stairs || {};
  if (![x, y, w, h, ground?.x, ground?.y, landing?.x, landing?.y].every(Number.isFinite)) return null;
  if (w < 8 || h < 8 || x - w / 2 < 4 || x + w / 2 > 96 || y - h / 2 < 5 || y + h / 2 > 61) return null;
  const roof = { x, y, w, h };
  if (!insideRoof(roof, landing) || ground.x < 4 || ground.x > 96 || ground.y < 5 || ground.y > 61) return null;
  const costM = Math.min(8, Math.max(1, Number(value.stairs.costM) || 3));
  return { ...roof, stairs: { ground: { x: ground.x, y: ground.y, level: 0 }, landing: { x: landing.x, y: landing.y, level: 1 }, costM } };
}

export function levelPoint(tm, point, level = mapLevel(point)) {
  return tm?.roof ? { x: point.x, y: point.y, level } : { x: point.x, y: point.y };
}
