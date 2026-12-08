import { mapLevel } from './map-height.js';

// Sabit ortografik kamera. Aynı x/y konumu çatı katında ekranda daha yukarı düşer.
const [a, b, c, d, e, f] = [.88, .13, -.14, .64, 10.1, 15];
export const ELEVATED_FLOOR_HEIGHT = 9.8;
const roofLift = ELEVATED_FLOOR_HEIGHT;
const det = a * d - b * c;
export const ELEVATED_MARK_MATRIX = `matrix(${d / det} ${-b / det} ${-c / det} ${a / det} 0 0)`;
const format = (value) => Number(value).toFixed(2);

function projection(point, height = mapLevel(point) * roofLift) {
  return { x: a * point.x + c * point.y + e, y: b * point.x + d * point.y + f - height };
}

export function projectElevatedPosition(point, height) {
  return projection(point, height);
}

// Dünya vektörünün ekrandaki karşılığı ve kamera boyunca derinliği.
export function projectElevatedMeshPoint([x, y, z]) {
  return [a * x + c * y, b * x + d * y - z, -c * x + a * y + det * z];
}

const svgPoint = (point, height) => {
  const { x, y } = projection(point, height);
  return `${format(x)},${format(y)}`;
};

function plane(level = 0) {
  return `matrix(${a} ${b} ${c} ${d} ${e} ${f - level * roofLift})`;
}

function boxCorners({ x, y, w, h }) {
  return [
    { x: x - w / 2, y: y - h / 2 },
    { x: x + w / 2, y: y - h / 2 },
    { x: x + w / 2, y: y + h / 2 },
    { x: x - w / 2, y: y + h / 2 }
  ];
}

export function elevatedViewBox(roof, level) {
  if (!level) return '0 12 100 61';
  const corners = boxCorners(roof);
  const points = corners.flatMap((point) => [projection(point, 0), projection(point, roofLift)]);
  points.push(projection(roof.stairs.ground));
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const left = Math.min(...xs);
  const right = Math.max(...xs);
  const top = Math.min(...ys);
  const bottom = Math.max(...ys);
  const width = Math.max(52, right - left + 19, (bottom - top + 14) * 1.25);
  const height = width / 1.25;
  return [((left + right) - width) / 2, ((top + bottom) - height) / 2, width, height].map(format).join(' ');
}

function facadeWindows(start, end, count) {
  const at = (u, height) => svgPoint({
    x: start.x + (end.x - start.x) * u,
    y: start.y + (end.y - start.y) * u
  }, height);
  return Array.from({ length: count }, (_, index) => {
    const center = (index + .7) / (count + .4);
    const left = center - .22 / count;
    const right = center + .22 / count;
    const window = [at(left, 2.6), at(right, 2.6), at(right, 5.8), at(left, 5.8)].join(' ');
    return `<polygon points="${window}" fill="#293a3c" stroke="#798983" stroke-width=".18" />
      <path d="M${at(center, 2.6)}L${at(center, 5.8)}M${at(left, 4.3)}L${at(right, 4.3)}" fill="none" stroke="#667673" stroke-width=".14" />`;
  }).join('');
}

function buildingShell(roof, level) {
  const corners = boxCorners(roof);
  const at = (height) => corners.map((point) => svgPoint(point, height));
  const ground = at(0);
  const top = at(level ? roofLift : 1.25);
  const front = [top[2], top[3], ground[3], ground[2]].join(' ');
  const side = [top[1], top[2], ground[2], ground[1]].join(' ');
  const footprint = ground.join(' ');
  const trim = level ? at(roofLift - .65) : [];
  return `<g pointer-events="none" stroke-linejoin="round">
    <polygon points="${footprint}" transform="translate(1.25 1.45)" fill="#10191d" opacity=".50" />
    <polygon points="${front}" fill="#45575a" stroke="#172529" stroke-width=".23" />
    <polygon points="${side}" fill="#596b69" stroke="#203032" stroke-width=".23" />
    ${level ? `
      ${facadeWindows(corners[3], corners[2], 3)}${facadeWindows(corners[2], corners[1], 2)}
      <polygon points="${top.join(' ')}" fill="#566766" stroke="#96a8a2" stroke-width=".28" />
      <path d="M${trim[3]}L${trim[2]}L${trim[1]}" fill="none" stroke="#89928a" stroke-width=".22" />
    ` : `<polygon points="${footprint}" fill="#354242" stroke="#96aaa2" stroke-width=".22" stroke-dasharray=".65 .48" />`}
  </g>`;
}

function staircase(roof) {
  const { ground, landing } = roof.stairs;
  const dx = landing.x - ground.x;
  const dy = landing.y - ground.y;
  const length = Math.hypot(dx, dy);
  const foot = projection(ground);
  const angle = Math.atan2(dy, dx) / (Math.PI / 2);
  if (Math.abs(length - 10) < .01 && Math.abs(angle - Math.round(angle)) < .01) {
    const frame = ((Math.round(angle) % 4) + 4) % 4;
    return `<svg class="tac-stair-model" x="${format(foot.x - 80 / 7)}" y="${format(foot.y - 128 / 7)}"
      width="${format(160 / 7)}" height="${format(200 / 7)}" viewBox="${160 * frame} 0 160 200" overflow="hidden" pointer-events="none">
      <image href="assets/workshop/stairs.webp" width="640" height="200" />
    </svg>`;
  }
  const across = length ? { x: -dy / length * 1.5, y: dx / length * 1.5 } : { x: 1.5, y: 0 };
  const stepPoint = (t, side, height = t) => svgPoint({
    x: ground.x + dx * t + across.x * side,
    y: ground.y + dy * t + across.y * side
  }, roofLift * height);
  const count = 9;
  const steps = Array.from({ length: count }, (_, i) => {
    const left = i / count;
    const right = (i + 1) / count;
    const riser = [stepPoint(left, -1), stepPoint(left, 1), stepPoint(left, 1, right), stepPoint(left, -1, right)].join(' ');
    const tread = [stepPoint(left, -1, right), stepPoint(left, 1, right), stepPoint(right, 1), stepPoint(right, -1)].join(' ');
    return `<polygon points="${riser}" fill="#586860" stroke="#34423a" stroke-width=".16" />
      <polygon points="${tread}" fill="#8a9a8c" stroke="#495c53" stroke-width=".16" />`;
  }).join('');
  return `<g class="tac-stair-model" pointer-events="none">
    ${steps}
    <path d="M${stepPoint(0, -1)}L${stepPoint(1, -1)}M${stepPoint(0, 1)}L${stepPoint(1, 1)}"
      fill="none" stroke="#d0ba7c" stroke-width=".29" stroke-linecap="round" />
    <text x="${format(foot.x + 1.5)}" y="${format(foot.y + 3)}" text-anchor="start" font-family="monospace"
      font-size="1.45" font-weight="700" fill="#e4ca8e" stroke="#172529" stroke-width=".36" paint-order="stroke">Merdiven</text>
  </g>`;
}

export function drawPlayerOnOtherLevel(point, label, model) {
  const { x, y } = projection(point);
  return `<g class="tac-other-level-player" pointer-events="none">
    <g transform="translate(${format(x)} ${format(y)})" opacity=".62">${model}</g>
    <text x="${format(x)}" y="${format(y + 1.4)}" text-anchor="middle" font-family="monospace"
      font-size="1.35" font-weight="700" fill="#ecd5a0" stroke="#172529" stroke-width=".42" paint-order="stroke">${label}</text>
  </g>`;
}

export function drawElevatedTacticalView(roof, level, ground, content) {
  return `<g class="tac-elevated-art" pointer-events="none"><rect x="-100" y="-100" width="300" height="300" fill="#292f2e" />
    <g transform="${plane()}">${ground}</g>
    ${buildingShell(roof, level)}
    ${staircase(roof)}</g>
    <g class="tac-ground-plane" data-view-level="${level}" transform="${plane(level)}">${content}</g>`;
}

export function drawElevatedRoute(path, color = '#f2bd71') {
  if (!Array.isArray(path) || path.length < 2) return '';
  const points = path.map((point) => svgPoint(point)).join(' ');
  const target = projection(path.at(-1));
  return `<g class="tac-elevated-route" pointer-events="none">
    <polyline points="${points}" fill="none" stroke="#172125" stroke-width="1.06" stroke-linecap="round" stroke-linejoin="round" />
    <polyline points="${points}" fill="none" stroke="${color}" stroke-width=".55" stroke-dasharray="1.28 .55" stroke-linecap="round" stroke-linejoin="round" />
    <circle cx="${format(target.x)}" cy="${format(target.y)}" r="1.05" fill="${color}" stroke="#172125" stroke-width=".28" />
  </g>`;
}
