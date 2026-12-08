import { mapKitPiece } from './map-kit.js';
import { uprightTacticalMark } from './tactical-view.js';

const elevatedAssets = {
  supply_crate: { name: 'crate', size: 6 },
  concrete_block: { name: 'barrier', size: 10 },
  wall_panel: { name: 'wall', size: 10 }
};

// Parçalar merkezlerine yerleşir. Döndürme, köprünün kullandığı ayak iziyle aynı eksendedir.
const panels = {
  floor_concrete: `
    <rect x="-5" y="-5" width="10" height="10" fill="#29373b" />
    <path d="M-4.9 4.9V-4.9H4.9" fill="none" stroke="#526266" stroke-width=".18" />`,
  floor_metal: `
    <rect x="-5" y="-5" width="10" height="10" fill="#374447" stroke="#546267" stroke-width=".14" />
    <path d="M-3.6-4.1v8.2m2.4-8.2v8.2m2.4-8.2v8.2m2.4-8.2v8.2" stroke="#202c31" stroke-width=".2" opacity=".7" />
    <path d="M-4.2 4h1m6.4 0h1M-4.2-4h1m6.4 0h1" stroke="#87928d" stroke-width=".23" />`,
  wall_panel: `
    <rect x="-5" y="-1.55" width="10" height="4" rx=".25" fill="#111b22" opacity=".75" />
    <rect x="-5" y="-2" width="10" height="4" rx=".19" fill="#667678" stroke="#98a7a4" stroke-width=".18" />
    <path d="M-4.8.82h9.6v.93h-9.6z" fill="#3d4e54" />
    <path d="M-4.5-1.36h9m-5-.06v2.12" stroke="#b3bbad" opacity=".73" stroke-width=".16" />`,
  wall_corner: `
    <rect x="-2" y="-1.55" width="4" height="4" rx=".25" fill="#111b22" opacity=".75" />
    <rect x="-2" y="-2" width="4" height="4" rx=".19" fill="#657679" stroke="#a2aeaa" stroke-width=".18" />
    <rect x="-1.15" y="-1.15" width="2.3" height="2.3" rx=".18" fill="#4a5d61" stroke="#859491" stroke-width=".15" />`,
  supply_crate: `
    <rect x="-3" y="-2.06" width="6" height="5" rx=".3" fill="#131b1c" opacity=".7" />
    <rect x="-3" y="-2.5" width="6" height="5" rx=".35" fill="#877851" stroke="#bba579" stroke-width=".2" />
    <rect x="-2.53" y="-2.03" width="5.06" height="4.06" fill="#6d644c" stroke="#a59873" stroke-width=".15" />
    <path d="M-2.45-1.93L2.45 1.93m0-3.86L-2.45 1.93M0-2.28V2.28" stroke="#b09d73" stroke-width=".19" />`,
  concrete_block: `
    <rect x="-5" y="-1.64" width="10" height="4" rx=".35" fill="#141e21" opacity=".65" />
    <rect x="-5" y="-2" width="10" height="4" rx=".25" fill="#8e9390" stroke="#b7bcb2" stroke-width=".18" />
    <path d="M-4.4-1.34h8.8v1.67h-8.8z" fill="#adb2a5" />
    <path d="M-4.35 1.34h1.15m.55 0h1.15m.55 0H.2m.55 0H1.9m.55 0H3.6" stroke="#ded296" stroke-width=".29" />`,
  rail_straight: `
    <rect x="-5" y="-3" width="10" height="6" fill="#4d4640" />
    <path d="M-4-2.5v5m2-5v5m2-5v5m2-5v5m2-5v5" stroke="#8c7d6c" stroke-width=".33" />
    <path d="M-5-1.27H5m-10 2.54H5" stroke="#262b2a" stroke-width=".58" />
    <path d="M-5-1.27H5m-10 2.54H5" stroke="#c9bca5" stroke-width=".24" />`,
  rail_curve: `
    <path d="M-5 0A5 5 0 0 1 0 5" fill="none" stroke="#4d4640" stroke-width="6" />
    <path d="M-4.35-2.5v5m1.6-4.65-.5 4.68m2.84-4.1-1.4 4.38m3.71-2.9-3.52 3.31m4.72-1.38-4.44 1.77M-2.5 4.38h5" stroke="#8c7d6c" stroke-width=".29" />
    <path d="M-5-1.27A6.27 6.27 0 0 1 1.27 5M-5 1.27A3.73 3.73 0 0 1-1.27 5" fill="none" stroke="#262b2a" stroke-width=".58" />
    <path d="M-5-1.27A6.27 6.27 0 0 1 1.27 5M-5 1.27A3.73 3.73 0 0 1-1.27 5" fill="none" stroke="#c9bca5" stroke-width=".24" />`
};

export function buildMapKitPiece(prop, elevated = false) {
  const piece = mapKitPiece(prop?.kitPiece);
  const workshopAsset = piece && !['rail_straight', 'rail_curve'].includes(prop.kitPiece);
  const fallback = piece && workshopAsset && piece.kind !== 'door' ?
    `<rect x="${-piece.w / 2}" y="${-piece.h / 2}" width="${piece.w}" height="${piece.h}"
       fill="${piece.kind === 'floor' || piece.kind === 'road' ? '#414b4d' : '#5a615a'}" stroke="#859088" stroke-width=".13" />` : '';
  const shape = piece && (panels[prop.kitPiece] || fallback);
  if (!shape) return ''; // Kapı, gerçek açık/kapalı hâliyle ortak kapı çizicisinde çizilir.
  const x = Number(prop.x).toFixed(1);
  const y = Number(prop.y).toFixed(1);
  const rotation = [0, 90, 180, 270].includes(prop.rotation) ? prop.rotation : 0;
  if (elevated && prop.kitPiece === 'floor_concrete') {
    return `<rect x="${Number(x) - 5}" y="${Number(y) - 5}" width="10" height="10"
      fill="#919289" fill-opacity=".22" stroke="#a2a095" stroke-opacity=".34" stroke-width=".12" pointer-events="none" />`;
  }
  const asset = elevated && elevatedAssets[prop.kitPiece];
  if (asset) {
    const unit = asset.size * .019 / 1.76;
    const viewport = `<svg x="${Number(x) - 64 * unit}" y="${Number(y) - 106 * unit}"
        width="${128 * unit}" height="${152 * unit}" viewBox="${128 * rotation / 90} 0 128 152"
        overflow="hidden">
      <image href="assets/workshop/${asset.name}.webp" width="512" height="152" />
    </svg>`;
    return `<g class="tac-kit-piece" data-kit-piece="${prop.kitPiece}" data-live-model pointer-events="none">
      <ellipse cx="${x}" cy="${y}" rx="${(Number(prop.w) || piece.w) * .43}" ry="${(Number(prop.h) || piece.h) * .40}"
        fill="#11181b" opacity=".35" transform="translate(.5 .65)" />
      ${uprightTacticalMark(viewport, x, y, 'elevated')}
    </g>`;
  }
  return `<g class="tac-kit-piece" data-kit-piece="${prop.kitPiece}"${workshopAsset ? ' data-live-model' : ''}
    transform="translate(${x} ${y}) rotate(${rotation})" pointer-events="none">${shape}</g>`;
}

export function buildMapKitGround(prefix, elevated = false) {
  const glow = `${prefix}_kit_glow`;
  const grain = `${prefix}_kit_grain`;
  return `<defs>
    <radialGradient id="${glow}" cx="48%" cy="44%" r="75%">
      <stop stop-color="${elevated ? '#646862' : '#273439'}" /><stop offset="1" stop-color="${elevated ? '#38413d' : '#18242d'}" />
    </radialGradient>
    <pattern id="${grain}" width="6.9" height="5.8" patternUnits="userSpaceOnUse">
      <path d="M.6 .8h.32m2.2 2.8h.37m3.3-1.9h.26m-1.5 3.7h.24" stroke="#a9bab5" opacity=".19" stroke-width=".13" stroke-linecap="round" />
    </pattern>
    ${elevated ? `<pattern id="${prefix}_yard" width="20" height="20" patternUnits="userSpaceOnUse">
      <image href="assets/workshop/yard.webp" width="20" height="20" />
    </pattern>` : ''}
  </defs>
  <rect width="100" height="66" fill="url(#${glow})" />
  ${elevated ? `<rect width="100" height="66" fill="url(#${prefix}_yard)" opacity=".40" />` : ''}
  <rect width="100" height="66" fill="url(#${grain})" />`;
}
