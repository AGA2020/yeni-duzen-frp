import { ELEVATED_FLOOR_HEIGHT } from './elevated-map.js';

const blend = (a, b, t) => a + (b - a) * t;
const clamp = (value) => Math.max(0, Math.min(1, value));
const n = (value) => Number(value).toFixed(2);
const MODEL_ASSETS = ['scout', 'partner', 'rival'];
const FRAME_WIDTH = 128;
const FRAME_HEIGHT = 152;
const FOOT_Y = 122;

function cycleIndex(angle, count) {
  const turns = angle / (2 * Math.PI);
  return Math.floor((turns - Math.floor(turns)) * count);
}

export function characterModelMesh({ asset = 'scout', heading = 70, action = 'idle', phase = 0, stance = 0, scale = 1 } = {}) {
  const column = ((Math.round(heading / 45) % 8) + 8) % 8;
  const row = action === 'walk' ? 1 + cycleIndex(phase, 8)
    : action === 'climb' ? 9 + cycleIndex(phase, 6)
    : stance >= .35 ? 15 : 0;
  const file = MODEL_ASSETS.includes(asset) ? asset : 'scout';
  const unit = .059 * scale;
  return `<svg x="${n(-FRAME_WIDTH * unit / 2)}" y="${n(-FOOT_Y * unit)}"
    width="${n(FRAME_WIDTH * unit)}" height="${n(FRAME_HEIGHT * unit)}"
    viewBox="${column * FRAME_WIDTH} ${row * FRAME_HEIGHT} ${FRAME_WIDTH} ${FRAME_HEIGHT}" overflow="hidden" pointer-events="none">
    <image href="assets/workshop/${file}.webp" width="${FRAME_WIDTH * 8}" height="${FRAME_HEIGHT * 16}" />
  </svg>`;
}

export function characterHeading(from, to, fallback) {
  const x = to.x - from.x;
  const y = to.y - from.y;
  return Math.hypot(x, y) > .02 ? Math.atan2(y, x) * 180 / Math.PI : fallback;
}

export function characterFaction(actor) {
  return actor.side === 'enemy' ? 'enemy' : ['player', 'ally'].includes(actor.side) ? 'team' : 'neutral';
}

export function characterStance(cover) {
  return cover === 'full' ? 1 : cover === 'half' ? .65 : 0;
}

export function drawCharacterModel(actor, { scale = 1, selected = false } = {}) {
  const faction = characterFaction(actor);
  const asset = actor.isMe ? 'scout' : faction === 'enemy' ? 'rival' : 'partner';
  const heading = Number.isFinite(actor.facing) ? actor.facing : faction === 'enemy' ? 135 : actor.isMe ? 45 : 90;
  const stance = characterStance(actor.cover);
  const color = actor.isMe ? '#f5ce7c' : faction === 'enemy' ? '#f29a7d' : faction === 'team' ? '#8bdae1' : '#c5be91';
  const mesh = characterModelMesh({ asset, heading, stance, scale });
  return `<g class="tac-character" data-model-asset="${asset}" data-model-self="${actor.isMe ? 'true' : 'false'}" data-model-heading="${heading}" data-model-stance="${stance}"
    data-model-scale="${scale}" data-model-pose="${stance ? 'crouch' : 'idle'}" style="--model-accent:${color}">
    <ellipse class="tac-character-shadow" cy=".12" rx="${n(1.39 * scale)}" ry="${n(.48 * scale)}" fill="#10191c" opacity=".68" pointer-events="none" />
    <path d="M${n(-.96 * scale)} ${n(.23 * scale)}Q0 ${n(.94 * scale)} ${n(.96 * scale)} ${n(.23 * scale)}" fill="none"
      stroke="${color}" stroke-width="${selected ? '.21' : '.13'}" opacity="${selected ? '.96' : '.77'}" pointer-events="none" />
    <g class="tac-character-mesh">${mesh}</g>
  </g>`;
}

// Merdivende kat geçişi, zemindeki yürüyüşten farklı bir duruş ve yükseklikle örneklenir.
export function sampleModelTravel(path, progress, fallbackHeading = 70) {
  const segments = path.slice(1).map((b, i) => {
    const a = path[i];
    const aHeight = (a.level || 0) * ELEVATED_FLOOR_HEIGHT;
    const bHeight = (b.level || 0) * ELEVATED_FLOOR_HEIGHT;
    return { a, b, aHeight, bHeight, length: Math.hypot(b.x - a.x, b.y - a.y, bHeight - aHeight) };
  }).filter(({ length }) => length > .001);
  if (!segments.length) return null;
  const distance = segments.reduce((sum, { length }) => sum + length, 0) * clamp(progress);
  let left = distance;
  for (const [i, segment] of segments.entries()) {
    if (left <= segment.length || i === segments.length - 1) {
      const { a, b, aHeight, bHeight } = segment;
      const t = clamp(left / segment.length);
      // Tırmanırken karakter merdivene dönük kalır, inerken merdivenden aşağı adımlar.
      return {
        x: blend(a.x, b.x, t), y: blend(a.y, b.y, t), height: blend(aHeight, bHeight, t),
        action: aHeight === bHeight ? 'walk' : 'climb',
        heading: characterHeading(a, b, fallbackHeading),
        phase: distance * 2.58
      };
    }
    left -= segment.length;
  }
  return null;
}
