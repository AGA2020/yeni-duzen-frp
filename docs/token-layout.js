// v4.60: Kroki jetonlarının yalnız ÇİZİM yerleşimi (köprüdeki gerçek konumlar değişmez).
// - Araçtaki ekip tek "🚐 N" rozetine toplanır (ben ve seçili jeton görünür kalır).
// - Üst üste binen jetonlar ortak merkezlerinin çevresine yelpaze gibi açılır.
// - BİRLİKLER sekmesinin listesi (taraflar, uzaklık, sıra).
// Saf fonksiyonlar; DOM'a dokunmaz (tests/ui-layout.test.mjs).
import { TACTICAL_M_PER_UNIT } from './items.js';

const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);

/** Oyuncunun aracın kutusu içinde olup olmadığı (kenarda yarım birim tolerans). */
export function insideVehicle(pr, x, y, pad = 0.5) {
  const w = Math.max(4, num(pr?.w, 14));
  const h = Math.max(4, num(pr?.h, 10));
  return Math.abs(x - num(pr?.x, 50)) <= w / 2 + pad && Math.abs(y - num(pr?.y, 33)) <= h / 2 + pad;
}

/**
 * Araç başına içindeki canlı ekip. `keepIds` (seçili jeton vb.) ve ben gizlenmez.
 * Rozet yalnız en az 2 kişilik ekipte ve en az 1 jeton gizlendiğinde çıkar.
 */
export function vehicleCrews(actors, props, keepIds = []) {
  const keep = new Set(keepIds.filter(Boolean));
  const vehicles = (Array.isArray(props) ? props : []).filter((p) => p && p.kind === 'vehicle' && p.id);
  const taken = new Set();
  const crews = [];
  for (const v of vehicles) {
    const members = (Array.isArray(actors) ? actors : []).filter((a) => a && a.side === 'player' && a.alive !== false
      && !taken.has(a.id) && insideVehicle(v, num(a.x, NaN), num(a.y, NaN)));
    if (members.length < 2) continue;
    const hiddenIds = members.filter((a) => !a.isMe && !keep.has(a.id)).map((a) => a.id);
    if (!hiddenIds.length) continue;
    members.forEach((a) => taken.add(a.id));
    crews.push({ vehicle: v, ids: members.map((a) => a.id), names: members.map((a) => a.label || a.id), hiddenIds });
  }
  return crews;
}

/**
 * Üst üste binen noktaları (aralarındaki uzaklık `minGap`'ten az) kümeler; her kümeyi ortak merkezin
 * çevresinde komşular birbirine değmeyecek yarıçapla dizer. Map(id → {x, y}) yalnız yeri değişenleri içerir.
 */
export function fanOutStacked(points, { minGap = 2.6, bounds = { x0: 4, x1: 96, y0: 5, y1: 61 } } = {}) {
  const pts = (Array.isArray(points) ? points : []).filter((p) => p && p.id && Number.isFinite(p.x) && Number.isFinite(p.y));
  const parent = pts.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      if (Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y) < minGap) parent[find(i)] = find(j);
    }
  }
  const groups = new Map();
  pts.forEach((p, i) => {
    const root = find(i);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(p);
  });
  const out = new Map();
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const n = group.length;
    const cx = group.reduce((s, p) => s + p.x, 0) / n;
    const cy = group.reduce((s, p) => s + p.y, 0) / n;
    const r = Math.max(...group.map((p) => num(p.r, 2.2)));
    const radius = (r + 0.25) / Math.sin(Math.PI / Math.max(2, n));
    // Kararlı sıra: kimlik sırasına göre dizilir ki her çizimde aynı yerde dursunlar
    const ordered = [...group].sort((a, b) => String(a.id).localeCompare(String(b.id)));
    ordered.forEach((p, k) => {
      const ang = -Math.PI / 2 + (2 * Math.PI * k) / n;
      out.set(p.id, {
        x: Math.max(bounds.x0, Math.min(bounds.x1, cx + Math.cos(ang) * radius)),
        y: Math.max(bounds.y0, Math.min(bounds.y1, cy + Math.sin(ang) * radius))
      });
    });
  }
  return out;
}

export const UNIT_GROUPS = Object.freeze([
  { side: 'player', label: 'Ekip', cls: 'cyan' },
  { side: 'npc', label: 'Dost / Sivil', cls: 'green' },
  { side: 'enemy', label: 'Düşman', cls: 'red' }
]);

function unitDistanceM(a, b) {
  if (!a || !b || a === b) return null;
  const dx = Number(a.x) - Number(b.x);
  const dy = Number(a.y) - Number(b.y);
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  return Math.max(1, Math.round(Math.hypot(dx, dy) * TACTICAL_M_PER_UNIT));
}

/**
 * Saf: aktörleri taraflara ayırır, her satıra benden uzaklığı ekler; düşmanlar ve dostlar yakından uzağa,
 * ekipte önce ben. Ölü/devre dışı olanlar grubun sonuna iner. Son görülen (sis) izler ayrı listelenir.
 */
export function groupUnits(actors, lastSeen = []) {
  const list = Array.isArray(actors) ? actors.filter((a) => a && a.id) : [];
  const me = list.find((a) => a.isMe) || null;
  const groups = UNIT_GROUPS.map((g) => {
    const rows = list
      .filter((a) => (g.side === 'npc' ? a.side !== 'player' && a.side !== 'enemy' : a.side === g.side))
      .map((a) => ({
        id: a.id,
        label: a.label || a.id,
        isMe: Boolean(a.isMe),
        alive: a.alive !== false,
        suspicious: Boolean(a.suspicious),
        hp: Number.isFinite(a.hp) ? a.hp : null,
        maxHp: Number.isFinite(a.maxHp) ? a.maxHp : null,
        cover: a.cover && a.cover !== 'open' ? a.cover : null,
        distM: unitDistanceM(me, a)
      }))
      .sort((x, y) => (y.isMe - x.isMe) || (y.alive - x.alive) || ((x.distM ?? 1e9) - (y.distM ?? 1e9)) || x.label.localeCompare(y.label, 'tr'));
    return { ...g, rows };
  }).filter((g) => g.rows.length > 0);
  const ghosts = (Array.isArray(lastSeen) ? lastSeen : [])
    .filter((g) => g && g.id)
    .map((g) => ({ id: g.id, label: g.label || g.id, turn: Number.isFinite(g.turn) ? g.turn : null }));
  return { groups, ghosts };
}
