// Eğik SVG görünümünde zemin, oyun koordinatlarında çizilir. Dönüşüm yalnız ekrana yansır.
import { ELEVATED_MARK_MATRIX } from './elevated-map.js';
const [a, b, c, d, e, f] = [0.922, 0.065, 0.082, 0.97, 1.15, 5.2];
const determinant = a * d - b * c;
const groundMatrix = `matrix(${a} ${b} ${c} ${d} ${e} ${f})`;
const uprightMatrix = `matrix(${d / determinant} ${-b / determinant} ${-c / determinant} ${a / determinant} 0 0)`;

export const TACTICAL_VIEW_BOX = '0 0 100 66';
export const RAIL_VIEW_BOX = '0 0 100 80';

// Görsel yüksekliği dikey ekrana kaldırırken zemin izdüşümü yerinde kalır.
export function raisedRailPoint(x, y, height) {
  return [x + c * height / determinant, y - a * height / determinant];
}

export function drawInclinedTacticalView(content, prefix) {
  const field = `${prefix}_field`;
  return `<defs><radialGradient id="${field}" cx="48%" cy="44%" r="72%">
      <stop stop-color="#343f39" /><stop offset="1" stop-color="#27322f" />
    </radialGradient></defs>
    <rect width="100%" height="100%" fill="url(#${field})" />
    <g class="tac-ground-plane" transform="${groundMatrix}">${content}</g>`;
}

export function uprightTacticalMark(content, x, y, inclined) {
  if (!inclined) return content;
  const matrix = inclined === 'elevated' ? ELEVATED_MARK_MATRIX : uprightMatrix;
  return `<g transform="translate(${x} ${y}) ${matrix} translate(${-x} ${-y})">${content}</g>`;
}

export function tacticalDrawingPlane(svg) {
  return svg?.querySelector('.tac-ground-plane') ?? svg;
}

export function tacticalPointFromEvent(svg, event, { allowOutside = false } = {}) {
  const plane = tacticalDrawingPlane(svg);
  const matrix = plane?.getScreenCTM?.();
  if (!matrix || typeof svg.createSVGPoint !== 'function') return null;

  const point = svg.createSVGPoint();
  point.x = event.clientX;
  point.y = event.clientY;
  const { x, y } = point.matrixTransform(matrix.inverse());
  if (plane !== svg && !allowOutside && (x < 0 || x > 100 || y < 0 || y > 66)) return null;
  const level = plane.getAttribute('data-view-level');
  return level === '0' || level === '1' ? { x, y, level: Number(level) } : { x, y };
}
