// v4.55: Dünya haritası çerçevesi. Harita görseli 1376×768 (16:9); eski çerçeve 100×62 idi ve görsel
// "slice" ile iki yandan kırpılıyordu. Sektör koordinatları da görselden önce yazılmıştı: 4 Aralık'ta
// "Anadolu & Karadeniz Kırsalı" Etiyopya'da göründü. Yeni çerçeve görselle aynı oranda (100×56) ve
// görsel kırpılmadan oturur. Saf modül: köprü (GM paketi) ve tarayıcı (çizim) aynı dönüşümü kullanır.
// v4.74: konumlar enlem/boylamdan (geoToWorld). Görselin izdüşümü 9 kıyı noktasından ölçüldü: boylam
// doğrusal, enlem Miller'e yakın (sapma ≤ 5,5 px ≈ 0,4 birim). GM sektörü lat/lon ile yazar, köprü çevirir.

export const WORLD_MAP_W = 100;
export const WORLD_MAP_H = 56;
export const WORLD_MAP_FRAME = 3; // 2: v4.55 çerçevesi · 3: v4.74 coğrafi başlangıç yerleri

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

// Görsel 1376×768 piksel: x = 657.43 + 3.7529·boylam, y = 450.80 − 228.63·Miller(enlem)
const IMG_W = 1376;
const IMG_H = 768;
const miller = (latDeg) => 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * (latDeg * Math.PI) / 180));

/** Enlem/boylam → harita çerçevesi [x, y] (100×56, kenarlara kırpılır); geçersizse null. */
export function geoToWorld(lat, lon) {
  const la = Number(lat);
  const lo = Number(lon);
  if (!Number.isFinite(la) || !Number.isFinite(lo) || Math.abs(la) > 85 || Math.abs(lo) > 180) return null;
  const x = ((657.43 + 3.7529 * lo) / IMG_W) * WORLD_MAP_W;
  const y = ((450.8 - 228.63 * miller(la)) / IMG_H) * WORLD_MAP_H;
  return [round1(Math.max(0.5, Math.min(WORLD_MAP_W - 0.5, x))), round1(Math.max(0.5, Math.min(WORLD_MAP_H - 0.5, y)))];
}

/** Başlangıç sektörlerinin gerçek yeri: [enlem, boylam, yer adı]. v4.74: S-04 İstanbul, KULE Berlin. */
export const WORLD_SECTOR_GEO = {
  sector_04: [41.1, 28.6, 'İstanbul · kuzeybatı sanayi çeperi'],
  citadel_prime: [52.52, 13.4, 'Berlin'],
  anatolia_rural: [40.83, 41.16, 'Kaçkar Dağları · Doğu Karadeniz'],
  siberia_deadzone: [69.35, 88.2, 'Norilsk maden hattı'],
  east_asia_mega: [35.68, 139.77, 'Tokyo Körfezi'],
  americas_rust: [42.33, -83.05, 'Detroit · Büyük Göller'],
  sahara_array: [24.0, 9.0, 'Orta Sahra']
};

/** v4.55 çerçevesinde elle konmuş başlangıç yerleri (frame 2); yalnız hâlâ buradaysa coğrafi yere taşınır. */
const V2_HOMES = {
  sector_04: [55.6, 20.1],
  citadel_prime: [51.7, 15.2],
  anatolia_rural: [59.2, 20.4],
  siberia_deadzone: [72.7, 10.2],
  east_asia_mega: [85.4, 21.2],
  americas_rust: [24.7, 18.5],
  sahara_array: [50.1, 25.1]
};

const round1 = (n) => Math.round(n * 10) / 10;

/** Başlangıç sektörlerinin görseldeki yerleri (100×56 çerçeve), coğrafyadan. */
export const WORLD_SECTOR_HOMES = Object.fromEntries(Object.entries(WORLD_SECTOR_GEO).map(([id, [la, lo]]) => [id, geoToWorld(la, lo)]));

/** Başlangıç sektörüne gerçek yerini işler (lat, lon, place); konum değişmez. */
function tagHome(s) {
  const g = WORLD_SECTOR_GEO[s.id];
  if (!g) return;
  s.lat ??= g[0];
  s.lon ??= g[1];
  s.place ??= g[2];
}

/**
 * GM'in yazdığı sektör: lat/lon varsa x/y köprüde hesaplanır (GM x/y yazmak zorunda değil).
 * Yerinde değiştirir. → 'geo' (lat/lon'dan), 'xy' (x/y var), null (konum yok)
 */
export function placeWorldSector(s) {
  if (!s || typeof s !== 'object') return null;
  const pt = geoToWorld(s.lat, s.lon);
  if (pt) {
    [s.x, s.y] = pt;
    s.lat = Number(s.lat);
    s.lon = Number(s.lon);
    return 'geo';
  }
  return typeof s.x === 'number' && typeof s.y === 'number' ? 'xy' : null;
}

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
  const fromV2 = wm.frame === 2;
  for (const s of Array.isArray(wm.sectors) ? wm.sectors : []) {
    if (!s || typeof s.x !== 'number' || typeof s.y !== 'number') continue;
    const old = (fromV2 ? V2_HOMES : LEGACY_DEFAULTS)[s.id];
    const home = WORLD_SECTOR_HOMES[s.id];
    const atDefault = old && home && old[0] === s.x && old[1] === s.y;
    const [x, y] = atDefault ? home : fromV2 ? [s.x, s.y] : legacyToFrame(s.x, s.y);
    s.x = x;
    s.y = y;
    if (atDefault) tagHome(s);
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
    const d = gap * 0.75; // v4.74: köşegen yerler (İstanbul–Berlin–Kaçkar kümesi sıkışık)
    const candidates = [
      { x: s.x - w / 2, y: s.y + gap, w, h },
      { x: s.x - w / 2, y: s.y - gap - h, w, h },
      { x: s.x + gap, y: s.y - h / 2, w, h },
      { x: s.x - gap - w, y: s.y - h / 2, w, h },
      { x: s.x + d, y: s.y + d, w, h },
      { x: s.x - d - w, y: s.y + d, w, h },
      { x: s.x + d, y: s.y - d - h, w, h },
      { x: s.x - d - w, y: s.y - d - h, w, h }
    ];
    const obstacles = [...placed, ...dots.filter((o) => o.id !== s.id)];
    // örtülen alan (eşitlikte sıradaki ilk yer: önce alt/üst/yanlar)
    const cost = (c) => obstacles.reduce((sum, o) => sum + (boxesOverlap(o, c)
      ? (Math.min(o.x + o.w, c.x + c.w) - Math.max(o.x, c.x)) * (Math.min(o.y + o.h, c.y + c.h) - Math.max(o.y, c.y))
      : 0), 0);
    let best = candidates[0];
    let bestCost = cost(best);
    for (const c of candidates.slice(1)) {
      if (bestCost === 0) break;
      const n = cost(c);
      if (n < bestCost) { best = c; bestCost = n; }
    }
    placed.push(best);
    out.set(s.id, best);
  }
  return out;
}
