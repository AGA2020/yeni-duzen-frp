// Kroki görselleri; oyun koordinatları ve kuralları bu katmanda hesaplanmaz.
import { drawRailPiece, drawRailTerrain } from './rail-map.js';
import { uprightTacticalMark } from './tactical-view.js';
import { modularMapEnabled } from './map-kit.js';

const SHEET = 'assets/tactical_rail_kit.webp';
const SHEET_W = 1536;
const SHEET_H = 1024;

export const TACTICAL_ASSETS = Object.freeze({
  rail_bridge: { crop: [23,126,470,351], width: 1, depth: .69, anchor: .26, skew: -9 },
  freight_wagon: { crop: [548,163,447,266], width: 1, depth: .58, anchor: .81, skew: -9 },
  control_tower: { crop: [1117,67,334,419], width: 1.2, depth: .75, anchor: .82 },
  transformers: { crop: [48,585,421,350], width: 1.13, depth: .87, anchor: .76 },
  concrete_barrier: { crop: [560,677,417,219], width: 1, depth: .35, anchor: .68, skew: -7 },
  creek_rocks: { crop: [1046,669,457,231], width: 1, depth: .77, anchor: .71 }
});
const RAIL_DEFAULTS = Object.freeze({
  rail_tracks: 'rail_bridge', armored_train: 'freight_wagon', control_tower: 'control_tower',
  transformers: 'transformers', bridge_ledge: 'concrete_barrier', dry_creek_rocks: 'creek_rocks'
});
export function validTacticalAsset(id) {
  return typeof id === 'string' && Object.hasOwn(TACTICAL_ASSETS, id);
}
export function railReliefPreset(tm) {
  const ids = new Set((Array.isArray(tm?.props) ? tm.props : []).map(p => p?.id));
  return ids.has('rail_tracks') && ids.has('dry_creek_rocks');
}
export function tacticalAssetForProp(prop, rail = false) {
  if (validTacticalAsset(prop?.visualAsset)) return prop.visualAsset;
  if (rail && Object.hasOwn(RAIL_DEFAULTS, prop?.id)) return RAIL_DEFAULTS[prop.id];
  return null;
}
export function tacticalReliefEnabled(tm) {
  if (!tm || tm.visualStyle === 'flat') return false;
  return modularMapEnabled(tm) || railReliefPreset(tm) || (Array.isArray(tm.props) && tm.props.some(p => validTacticalAsset(p?.visualAsset)));
}
const round = n => n.toFixed(3);
const num = (value, fallback, min, max) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min,n)) : fallback;
};
export function buildTacticalAssetSprite(prop, asset, slot = 0, prefix = 'rail', inclined = false) {
  if (!validTacticalAsset(asset)) return '';
  if (inclined) return drawRailPiece(prop, asset);
  const a = TACTICAL_ASSETS[asset];
  const [sx, sy, sw, sh] = a.crop;
  const x = num(prop.x,50,0,100), y = num(prop.y,33,0,66);
  const w = num(prop.w,14,4,96)*a.width;
  const h = w*sh/sw*a.depth;
  const startX = x - w/2, startY = y - h*a.anchor;
  // Clip by the outer coordinate window, then scale the sheet within it. None of the art catches pointer events.
  const skew = a.skew ? ` transform="translate(${round(x)} ${round(y)}) skewY(${a.skew}) translate(${round(-x)} ${round(-y)})"` : '';
  const clip = `${String(prefix).replace(/[^a-zA-Z0-9_-]/g, '')}_kit_${Number.isInteger(slot) ? slot : 0}`;
  return `<g class="tac-relief-sprite" data-visual-asset="${asset}" pointer-events="none"${skew}>
    <defs><clipPath id="${clip}"><rect x="${round(startX)}" y="${round(startY)}" width="${round(w)}" height="${round(h)}" /></clipPath></defs>
    <image href="${SHEET}" x="${round(startX-sx*w/sw)}" y="${round(startY-sy*h/sh)}" width="${round(SHEET_W*w/sw)}" height="${round(SHEET_H*h/sh)}" preserveAspectRatio="none" clip-path="url(#${clip})" />
  </g>`;
}
export function buildTacticalReliefGround(tm, prefix = 'rail') {
  if (!railReliefPreset(tm)) {
    return { floor: '<rect width="100" height="66" fill="#17242b" />', labels: '' };
  }
  const props = Array.isArray(tm?.props) ? tm.props.filter(Boolean) : [];
  const rail = props.find((prop) => prop.id === 'rail_tracks');
  const creek = props.find((prop) => prop.id === 'dry_creek_rocks');
  const label = (x, y, title, color, align) => {
    const text = `<text x="${round(x)}" y="${round(y)}" text-anchor="${align}" stroke="#21302c" stroke-width=".55" paint-order="stroke" font-size="1.44" font-family="JetBrains Mono, monospace" font-weight="700" fill="${color}">${title}</text>`;
    return `<g pointer-events="none">${uprightTacticalMark(text, x, y, true)}</g>`;
  };
  const railX = num(rail.x, 50, 4, 96);
  const railY = num(rail.y, 33, 4, 62);
  const creekX = num(creek.x, 50, 4, 96);
  const creekY = num(creek.y, 54, 4, 62);
  const railLabelX = num(railX - Number(rail.w ?? 14) / 2, 10, 3, 68);
  const railLabelY = Math.max(2, railY - Number(rail.h ?? 10) / 2 - 4.7);
  const creekLabelX = num(creekX + Number(creek.w ?? 14) / 2 + 10, 75, 33, 96);
  const creekLabelY = Math.min(64, creekY + Number(creek.h ?? 10) / 2 + 3);
  return {
    floor: drawRailTerrain(creekY, prefix),
    labels: label(railLabelX, railLabelY, 'KÖPRÜ ÜSTÜ · RAYLAR', '#e0ca9a', 'start') +
      label(creekLabelX, creekLabelY, 'KÖPRÜ ALTI · KURU DERE', '#b4cbc0', 'end')
  };
}
