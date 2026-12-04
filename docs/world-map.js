// v4.55: Dünya haritası çerçevesi. Harita görseli 1376×768 (16:9); eski çerçeve 100×62 idi ve görsel
// "slice" ile iki yandan kırpılıyordu. Sektör koordinatları da görselden önce yazılmıştı: 4 Aralık'ta
// "Anadolu & Karadeniz Kırsalı" Etiyopya'da göründü. Yeni çerçeve görselle aynı oranda (100×56) ve
// görsel kırpılmadan oturur. Saf modül: köprü (GM paketi) ve tarayıcı (çizim) aynı dönüşümü kullanır.

export const WORLD_MAP_W = 100;
export const WORLD_MAP_H = 56;
export const WORLD_MAP_FRAME = 2;

// Eski çerçevede görselin kapladığı alan: yükseklik 62'ye oturur, genişlik 62 × 1376/768 = 111.08,
// iki yandan (111.08 − 100) / 2 kırpılır.
const LEGACY_H = 62;
const LEGACY_IMG_W = LEGACY_H * (1376 / 768);
const LEGACY_CROP = (LEGACY_IMG_W - 100) / 2;

/** Başlangıç sektörlerinin eski (yanlış) yerleri; yalnız bunlar coğrafi yerlerine taşınır. */
const LEGACY_DEFAULTS = {
  sector_04: [56, 29],
  citadel_prime: [49, 21],
  anatolia_rural: [60, 33],
  siberia_deadzone: [72, 17],
  east_asia_mega: [83, 32],
  americas_rust: [22, 28],
  sahara_array: [51, 43]
};

/** Başlangıç sektörlerinin görseldeki yerleri (100×56 çerçeve). */
export const WORLD_SECTOR_HOMES = {
  sector_04: [55.6, 20.1], // Boğaz kıyısı, Avrasya'nın kesiştiği çeper
  citadel_prime: [51.7, 15.2], // Orta Avrupa ovası, kuzeybatıdaki merkez
  anatolia_rural: [59.2, 20.4], // Karadeniz kıyısı ve İç Anadolu dağları
  siberia_deadzone: [72.7, 10.2], // Sibirya maden hattı
  east_asia_mega: [85.4, 21.2], // Japonya'nın Pasifik kıyısı
  americas_rust: [24.7, 18.5], // Büyük Göller
  sahara_array: [50.1, 25.1] // Orta Sahra
};

const round1 = (n) => Math.round(n * 10) / 10;

/** Eski çerçevedeki bir noktanın görselde göründüğü yer, yeni çerçevede. */
export function legacyToFrame(x, y) {
  return [
    round1(((Number(x) + LEGACY_CROP) / LEGACY_IMG_W) * WORLD_MAP_W),
    round1((Number(y) / LEGACY_H) * WORLD_MAP_H)
  ];
}

/**
 * Haritayı yeni çerçeveye taşır (yerinde değiştirir). Zaten taşınmışsa dokunmaz.
 * Başlangıç sektörleri eski varsayılan yerlerindeyse coğrafi yerlerine gider; GM'in eklediği ya da
 * taşıdığı sektörler görselde göründükleri yerde kalır. → değiştiyse true
 */
export function migrateWorldMap(wm) {
  if (!wm || typeof wm !== 'object' || wm.frame === WORLD_MAP_FRAME) return false;
  for (const s of Array.isArray(wm.sectors) ? wm.sectors : []) {
    if (!s || typeof s.x !== 'number' || typeof s.y !== 'number') continue;
    const old = LEGACY_DEFAULTS[s.id];
    const home = WORLD_SECTOR_HOMES[s.id];
    const [x, y] = old && home && old[0] === s.x && old[1] === s.y ? home : legacyToFrame(s.x, s.y);
    s.x = x;
    s.y = y;
  }
  wm.frame = WORLD_MAP_FRAME;
  return true;
}

/** Çizim için taşınmış kopya (durumu değiştirmez). */
export function worldMapView(wm) {
  if (!wm || wm.frame === WORLD_MAP_FRAME) return wm;
  const copy = { ...wm, sectors: (wm.sectors || []).map((s) => ({ ...s })) };
  migrateWorldMap(copy);
  return copy;
}

const boxesOverlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * Sektör etiketlerini yerleştirir: altı, üstü, sağı, solu sırasıyla denenir; başka bir etiketi ya da
 * başka bir sektörün noktasını örtmeyen ilk yer seçilir (hiçbiri boş değilse en az çakışan).
 * İstanbul, Berlin ve Karadeniz yan yana olduğu için etiketler birbirini ve noktaları örtüyordu.
 * sizeOf(sector) → { w, h }. → Map(id → { x, y, w, h })
 */
export function placeSectorLabels(sectors, sizeOf, { dotR = 2.2, gap = 2.3 } = {}) {
  const list = (Array.isArray(sectors) ? sectors : []).filter((s) => s && typeof s.x === 'number' && typeof s.y === 'number');
  const dots = list.map((s) => ({ id: s.id, x: s.x - dotR, y: s.y - dotR, w: dotR * 2, h: dotR * 2 }));
  const placed = [];
  const out = new Map();
  for (const s of list) {
    const { w, h } = sizeOf(s);
    const candidates = [
      { x: s.x - w / 2, y: s.y + gap, w, h },
      { x: s.x - w / 2, y: s.y - gap - h, w, h },
      { x: s.x + gap, y: s.y - h / 2, w, h },
      { x: s.x - gap - w, y: s.y - h / 2, w, h }
    ];
    const obstacles = [...placed, ...dots.filter((d) => d.id !== s.id)];
    const hits = (c) => obstacles.filter((o) => boxesOverlap(o, c)).length;
    let best = candidates[0];
    let bestHits = hits(best);
    for (const c of candidates.slice(1)) {
      if (bestHits === 0) break;
      const n = hits(c);
      if (n < bestHits) { best = c; bestHits = n; }
    }
    placed.push(best);
    out.set(s.id, best);
  }
  return out;
}
