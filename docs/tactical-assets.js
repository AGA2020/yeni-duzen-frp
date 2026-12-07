// 2.5D görsel katman. Tamamı sabit yerel atlas kesitleri; oyun koordinatı, görüş ve siper burada hesaplanmaz.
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
  return railReliefPreset(tm) || (Array.isArray(tm.props) && tm.props.some(p => validTacticalAsset(p?.visualAsset)));
}
const round = n => n.toFixed(3);
const num = (value, fallback, min, max) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min,n)) : fallback;
};
export function buildTacticalAssetSprite(prop, asset, slot = 0, prefix = "rail") {
  if (!validTacticalAsset(asset)) return '';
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
export function buildTacticalReliefGround(tm) {
  const props = Array.isArray(tm?.props) ? tm.props.filter(Boolean) : [];
  const rail = railReliefPreset(tm);
  const railProp = rail ? props.find(p=>p.id==='rail_tracks') : null;
  const creek = rail ? props.find(p=>p.id==='dry_creek_rocks') : null;
  const label = (p, title, color, dy, dx) => {
    const px = num(p.x,50,4,96), py = num(p.y,33,4,62);
    const x = num(px+dx,50,16,84), y = num(py+dy,33,5,63);
    return `<g pointer-events="none"><path d="M${round(x)} ${round(y+.8)}L${round(px)} ${round(py)}" stroke="${color}" stroke-opacity=".48" stroke-width=".22"/><rect x="${round(x-15)}" y="${round(y-2.8)}" width="30" height="4.05" rx=".8" fill="#0b1821" fill-opacity=".88" stroke="${color}" stroke-opacity=".65" stroke-width=".25"/><text x="${round(x)}" y="${round(y)}" text-anchor="middle" font-size="1.72" font-family="JetBrains Mono, monospace" font-weight="700" fill="${color}">${title}</text></g>`;
  };
  return {
    floor: `<g class="tac-relief-floor" pointer-events="none"><rect width="100" height="66" fill="#17242b"/>
      ${rail ? '<path d="M0 49 Q24 42 42 50 T73 48 T100 50 V66 H0Z" fill="#10212b" stroke="#436370" stroke-width=".35"/><path d="M1 62 Q27 50 45 58 T74 53 T100 57" fill="none" stroke="#638b98" stroke-width=".38" stroke-opacity=".55" stroke-dasharray="1.1 1.6"/>' : ''}
    </g>`,
    // Feet are still placed from the existing prop coordinates. Level labels expose the separation; they don't create a traversable route.
    labels: rail ? label(railProp,'KÖPRÜ ÜSTÜ · RAYLAR','#f2cd89',-12,-23) + label(creek,'KÖPRÜ ALTI · KURU DERE','#9cdef0',4,22) : ''
  };
}
