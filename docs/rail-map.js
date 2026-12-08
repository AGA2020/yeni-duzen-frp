// Demiryolu parçaları ile zemin aynı SVG düzleminde çizilir. Yükseklik yalnız görseldir.
import { raisedRailPoint } from './tactical-view.js';

const n = (value) => Number(value).toFixed(2);

function rect({ x, y, w, h }, attributes) {
  return `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" ${attributes} />`;
}

function raised(shape, height) {
  const [x, y] = raisedRailPoint(shape.x, shape.y, height);
  return { ...shape, x, y };
}

function box(shape, height, { top, front, side, edge }, base = 0) {
  const low = raised(shape, base);
  const high = raised(shape, base + height);
  const corners = ({ x, y, w, h }) => [
    [x + w, y], [x + w, y + h], [x, y + h]
  ].map(([px, py]) => `${n(px)},${n(py)}`);
  const [right, near, left] = corners(high);
  const [lowRight, lowNear, lowLeft] = corners(low);
  return `<g stroke="${edge}" stroke-width=".19" stroke-linejoin="round">
    <polygon points="${right} ${near} ${lowNear} ${lowRight}" fill="${side}" />
    <polygon points="${left} ${near} ${lowNear} ${lowLeft}" fill="${front}" />
    ${rect(high, `fill="${top}"`)}
  </g>`;
}

const concrete = { top: '#7e8279', front: '#49504f', side: '#5b6561', edge: '#26302f' };
const steel = { top: '#626f67', front: '#303d37', side: '#48564d', edge: '#202a27' };

function inset(r, dx, dy) {
  return { x: r.x + dx, y: r.y + dy, w: r.w - 2 * dx, h: r.h - 2 * dy };
}

function bridge(r) {
  const deck = raised(r, 2.4);
  const sleeperCount = Math.max(3, Math.round(r.w / 2.3));
  const sleepers = Array.from({ length: sleeperCount - 1 }, (_, i) => {
    const x = deck.x + deck.w * (i + 1) / sleeperCount;
    return `M${n(x)} ${n(deck.y + r.h * 0.15)}v${n(r.h * 0.70)}`;
  }).join(' ');
  const rails = [.3, .7].map((offset) => `M${n(deck.x)} ${n(deck.y + r.h * offset)}h${n(r.w)}`).join(' ');
  const footings = [.17, .49, .82].map((offset) => rect({
    x: r.x + r.w * offset - 1.2, y: r.y + r.h - .35, w: 2.4, h: 1.4
  }, 'fill="#4f5956" stroke="#293331" stroke-width=".17"')).join('');
  return `${rect({ ...r, y: r.y + .65 }, 'fill="#11191d" opacity=".45"')}
    ${footings}
    ${box(r, 2.4, concrete)}
    ${rect(inset(deck, 0, r.h * .10), 'fill="#51504a"')}
    <path d="${sleepers}" stroke="#a0967e" stroke-width=".27" opacity=".72" />
    <path d="${rails}" fill="none" stroke="#282a26" stroke-width=".64" />
    <path d="${rails}" fill="none" stroke="#c8bda0" stroke-width=".25" />`;
}

function wagon(r) {
  const body = inset(r, .38, r.h * .07);
  const roof = raised(inset(body, .38, body.h * .15), 4.55);
  const ribs = Array.from({ length: 6 }, (_, i) => {
    const x = roof.x + roof.w * (i + 1) / 7;
    return `M${n(x)} ${n(roof.y)}v${n(roof.h)}`;
  }).join(' ');
  const bogies = [.16, .74].map((offset) => rect(raised({
    x: body.x + body.w * offset, y: body.y + body.h * .64, w: body.w * .10, h: body.h * .4
  }, 2.15), 'rx=".25" fill="#272e2a"')).join('');
  return `${bogies}${box(body, 2.15, steel, 2.4)}
    ${rect(roof, 'fill="#717d71" stroke="#a3aa98" stroke-width=".19"')}
    <path d="${ribs}" stroke="#414f45" stroke-width=".27" />
    <path d="M${n(roof.x + 1)} ${n(roof.y + roof.h * .5)}h${n(roof.w - 2)}" stroke="#9da891" stroke-width=".19" opacity=".7" />
    <circle cx="${n(roof.x + roof.w - .68)}" cy="${n(roof.y + roof.h / 2)}" r=".33" fill="#efc281" />`;
}

function tower(r) {
  const base = inset(r, r.w * .10, r.h * .10);
  const roof = inset(base, base.w * .1, base.h * .12);
  const litFace = raised({ ...roof, x: roof.x + roof.w * .14, y: roof.y + roof.h, w: roof.w * .72, h: .50 }, 3.75);
  const antenna = raised({ x: roof.x + roof.w * .76, y: roof.y + roof.h * .24 }, 4.6);
  return `${rect(r, 'fill="#292e2b" stroke="#626e64" stroke-width=".20"')}
    ${box(base, 3.1, concrete)}
    ${box(roof, 1.5, steel, 3.1)}
    ${rect(litFace, 'fill="#c1a777" opacity=".86"')}
    ${rect(raised(inset(roof, roof.w * .33, roof.h * .33), 4.6), 'fill="#3a4641" stroke="#889180" stroke-width=".16"')}
    <path d="M${n(antenna.x)} ${n(antenna.y)}l.2 -1.7m-.77 .58h1.53" fill="none" stroke="#b4bcae" stroke-width=".18" stroke-linecap="round" />`;
}

function transformers(r) {
  const cabinets = [0, .5].map((offset) => ({
    x: r.x + (.05 + offset) * r.w, y: r.y + r.h * .12,
    w: r.w * .40, h: r.h * .76
  }));
  return `${rect(r, 'fill="#333935" stroke="#777b65" stroke-width=".20"')}
    ${cabinets.map((cabinet) => `${box(cabinet, 1.7, steel)}
      ${rect(raised(inset(cabinet, cabinet.w * .24, cabinet.h * .22), 1.7), 'fill="#a09877" stroke="#363e32" stroke-width=".23"')}`).join('')}`;
}

function barrier(r) {
  const top = raised(inset(r, 0, r.h * .23), 1.05);
  return `${box(r, 1.05, concrete)}
    ${rect(top, 'fill="#b19a6b" opacity=".65"')}`;
}

function rocks(r) {
  const clusters = [[.12, .55, .105], [.29, .46, .14], [.46, .65, .135], [.62, .40, .14], [.80, .55, .115], [.91, .28, .065]];
  return `<g fill="#59645f" stroke="#8a9587" stroke-width=".17" stroke-linejoin="round">
    ${clusters.map(([x, y, width], i) => {
      const px = r.x + r.w * x;
      const py = r.y + r.h * y;
      const w = r.w * width;
      const h = r.h * (i % 2 ? .24 : .30);
      return `<path d="M${n(px-w)} ${n(py)}l${n(w*.58)} ${n(-h)} ${n(w*.89)} ${n(h*.18)} ${n(w*.53)} ${n(h*.82)} ${n(-w*.62)} ${n(h*.66)} ${n(-w*.88)} ${n(h*.12)}Z" />
        <path d="M${n(px-w)} ${n(py)}L${n(px+w*.12)} ${n(py-h*.32)}L${n(px+w)} ${n(py)}L${n(px+w*.38)} ${n(py+h*.66)}L${n(px-w*.50)} ${n(py+h*.78)}Z" fill="#424e49" stroke="none" />`;
    }).join('')}
  </g>`;
}

const pieces = {
  rail_bridge: bridge, freight_wagon: wagon, control_tower: tower,
  transformers, concrete_barrier: barrier, creek_rocks: rocks
};

export function drawRailPiece(prop, asset) {
  const w = Math.max(4, Number(prop.w ?? 14));
  const h = Math.max(4, Number(prop.h ?? 10));
  const shape = { x: Number(prop.x ?? 50) - w / 2, y: Number(prop.y ?? 33) - h / 2, w, h };
  return `<g class="tac-rail-piece" data-visual-asset="${asset}" pointer-events="none">
    ${pieces[asset](shape)}
  </g>`;
}

export function drawRailTerrain(creekY, prefix) {
  const grain = `${prefix}_rail_grain`;
  const cut = `M-12 ${n(creekY - 3)} C18 ${n(creekY + 5)} 30 ${n(creekY - 9)} 53 ${n(creekY - 4)} S82 ${n(creekY + 5)} 112 ${n(creekY - 3)}`;
  return `<defs>
    <pattern id="${grain}" width="7.9" height="6.7" patternUnits="userSpaceOnUse">
      <path d="M.6 .8h.36m2.4 3.2h.48m3.4-2.3h.3m-1.2 4.1h.26" stroke="#c1c8b0" opacity=".17" stroke-width=".15" stroke-linecap="round" />
    </pattern>
  </defs>
  <g pointer-events="none">
    <path d="M-12 14Q18 7 39 12T77 14Q89 13 112 10V-15H-12Z" fill="#636f64" opacity=".20" />
    <path d="M-12 23Q12 12 31 18T62 22Q89 10 112 15M-12 31Q12 21 32 27T69 27Q89 19 112 23" fill="none" stroke="#83907a" opacity=".24" stroke-width=".18" />
    <path d="${cut}" fill="none" stroke="#536863" stroke-width="12" />
    <path d="${cut}" fill="none" stroke="#394e4c" stroke-width="10.6" />
    <path d="${cut}" fill="none" stroke="#263939" stroke-width="6.1" />
    <path d="${cut}" fill="none" stroke="#7f9284" opacity=".44" stroke-width=".17" stroke-dasharray="1.4 1.1" />
    <rect x="-12" y="-15" width="124" height="105" fill="url(#${grain})" />
    <rect width="100" height="66" fill="none" stroke="#819083" stroke-opacity=".31" stroke-width=".16" stroke-dasharray=".7 .55" />
  </g>`;
}
