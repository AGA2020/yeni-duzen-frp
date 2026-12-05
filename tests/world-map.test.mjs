// v4.55: Dünya haritası görselle aynı oranda; başlangıç sektörleri coğrafi yerlerinde
// (4 Aralık: "Anadolu & Karadeniz Kırsalı" Etiyopya'da görünüyordu)
import test from 'node:test';
import assert from 'node:assert/strict';
import { WORLD_MAP_FRAME, WORLD_MAP_H, WORLD_SECTOR_GEO, WORLD_SECTOR_HOMES, geoToWorld, legacyToFrame, migrateWorldMap, placeSectorLabels, placeWorldSector, worldMapView } from '../docs/world-map.js';
import { makePlayer, startTable } from './helpers.mjs';

test('çerçeve görsel oranında (1376×768)', () => {
  assert.ok(Math.abs(100 / WORLD_MAP_H - 1376 / 768) < 0.02);
});

test('eski kırpılmış çerçevedeki nokta görselde göründüğü yere taşınır', () => {
  assert.deepEqual(legacyToFrame(-5.54, 0), [0, 0]);
  assert.deepEqual(legacyToFrame(105.54, 62), [100, 56]);
});

test('başlangıç sektörleri evine, GM sektörü göründüğü yere; ikinci kez dokunulmaz', () => {
  const wm = { sectors: [{ id: 'anatolia_rural', x: 60, y: 33 }, { id: 'gm_yeni', x: 50, y: 31 }, { id: 'sector_04', x: 40, y: 20 }] };
  assert.equal(migrateWorldMap(wm), true);
  assert.deepEqual([wm.sectors[0].x, wm.sectors[0].y], WORLD_SECTOR_HOMES.anatolia_rural);
  assert.deepEqual([wm.sectors[1].x, wm.sectors[1].y], legacyToFrame(50, 31));
  assert.deepEqual([wm.sectors[2].x, wm.sectors[2].y], legacyToFrame(40, 20), 'GM taşımışsa varsayılana dönmez');
  assert.equal(wm.frame, WORLD_MAP_FRAME);
  assert.equal(migrateWorldMap(wm), false);
  assert.equal(migrateWorldMap(null), false);
});

test('İstanbul, Berlin, Karadeniz: etiketler birbirini ve noktaları örtmez', () => {
  const sectors = ['sector_04', 'citadel_prime', 'anatolia_rural', 'sahara_array'].map((id) => ({ id, x: WORLD_SECTOR_HOMES[id][0], y: WORLD_SECTOR_HOMES[id][1] }));
  const boxes = placeSectorLabels(sectors, () => ({ w: 11, h: 3.7 }));
  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const all = [...boxes.values()];
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) assert.ok(!hit(all[i], all[j]), `etiket ${i} ile ${j} çakışıyor`);
  for (const s of sectors) {
    for (const [id, b] of boxes) if (id !== s.id) assert.ok(!hit(b, { x: s.x - 2.2, y: s.y - 2.2, w: 4.4, h: 4.4 }), `${id} etiketi ${s.id} noktasını örtüyor`);
  }
  assert.equal(placeSectorLabels(undefined, () => ({ w: 1, h: 1 })).size, 0);
});

test('çizim kopyası durumu değiştirmez', () => {
  const wm = { sectors: [{ id: 'anatolia_rural', x: 60, y: 33 }] };
  const view = worldMapView(wm);
  assert.equal(wm.sectors[0].x, 60);
  assert.equal(view.sectors[0].x, WORLD_SECTOR_HOMES.anatolia_rural[0]);
  assert.equal(worldMapView(view), view);
});

test('köprü: GM paketi taşınmış haritayı görür ve durum diske öyle yazılır', async () => {
  const b = await startTable([makePlayer('p1', 'Rüzgar')], { extra: { worldMap: { sectors: [{ id: 'anatolia_rural', x: 60, y: 33 }], links: [] } } });
  try {
    await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p1', playerName: 'Rüzgar', text: 'Haritaya bakıyorum.' }] });
    const disk = b.diskState();
    assert.equal(disk.worldMap.frame, WORLD_MAP_FRAME);
    assert.deepEqual([disk.worldMap.sectors[0].x, disk.worldMap.sectors[0].y], WORLD_SECTOR_HOMES.anatolia_rural);
    const st = await b.gmReply({ turnNumber: 2, feedEntries: [{ type: 'narration', text: 'Radyo cızırdadı.' }], worldMapPatch: { sectors: [{ id: 'yeni', x: 70, y: 12 }] } });
    assert.equal(st.worldMap.frame, WORLD_MAP_FRAME);
    assert.equal(st.worldMap.sectors[0].x, 70);
  } finally {
    await b.stop();
  }
});

// v4.74: konumlar enlem/boylamdan; S-04 İstanbul, KULE Berlin (4 Aralık incelemesi 18)
test('enlem/boylam → harita: görselde ölçülen kıyı noktalarına yarım birim içinde oturur', () => {
  const px = (x, y) => [(x / 1376) * 100, (y / 768) * 56]; // görselde elle ölçülen piksel → çerçeve
  const marks = [
    [36.0, -5.6, 635, 298], // Cebelitarık
    [25.1, -80.9, 353, 343], // Florida ucu
    [-34.8, 20.0, 730, 598], // Agulhas burnu
    [-55.9, -67.3, 407, 702], // Horn burnu
    [8.1, 77.5, 950, 419], // Kanyakumari
    [71.2, 25.8, 757, 109] // Nordkapp
  ];
  for (const [lat, lon, x, y] of marks) {
    const [ex, ey] = px(x, y);
    const [gx, gy] = geoToWorld(lat, lon);
    assert.ok(Math.abs(gx - ex) < 0.5 && Math.abs(gy - ey) < 0.5, `${lat},${lon}: ${gx},${gy} ≠ ${ex.toFixed(1)},${ey.toFixed(1)}`);
  }
  assert.equal(geoToWorld('x', 10), null);
  assert.equal(geoToWorld(89, 0), null);
  assert.equal(geoToWorld(10, 200), null);
  assert.deepEqual(geoToWorld(-84, -179.9).map((v) => v >= 0.5), [true, true], 'kenara kırpılır');
  assert.deepEqual(WORLD_SECTOR_GEO.sector_04.slice(2), ['İstanbul · kuzeybatı sanayi çeperi']);
  assert.deepEqual(WORLD_SECTOR_GEO.citadel_prime.slice(2), ['Berlin']);
  assert.deepEqual(WORLD_SECTOR_HOMES.sector_04, geoToWorld(41.1, 28.6));
});

test('v4.55 kaydı: hâlâ eski evindeki başlangıç sektörü coğrafi yerine geçer ve yer adını alır; taşınmışa dokunulmaz', () => {
  const wm = { frame: 2, sectors: [{ id: 'citadel_prime', x: 51.7, y: 15.2 }, { id: 'sector_04', x: 57, y: 21 }, { id: 'gm_yeni', x: 70, y: 12 }] };
  assert.equal(migrateWorldMap(wm), true);
  assert.deepEqual([wm.sectors[0].x, wm.sectors[0].y, wm.sectors[0].place], [...WORLD_SECTOR_HOMES.citadel_prime, 'Berlin']);
  assert.equal(wm.sectors[0].lat, 52.52);
  assert.deepEqual([wm.sectors[1].x, wm.sectors[1].y, wm.sectors[1].place], [57, 21, undefined], 'GM taşımış');
  assert.deepEqual([wm.sectors[2].x, wm.sectors[2].y], [70, 12], 'çerçeve aynı: GM sektörü yerinde');
  assert.equal(wm.frame, WORLD_MAP_FRAME);
});

test('GM sektörü: lat/lon varsa x/y hesaplanır, yoksa x/y kullanılır, ikisi de yoksa konumsuz', () => {
  const a = { id: 'a', lat: '59.9', lon: 30.3, x: 1, y: 1 };
  assert.equal(placeWorldSector(a), 'geo');
  assert.deepEqual([a.x, a.y, a.lat], [...geoToWorld(59.9, 30.3), 59.9]);
  assert.equal(placeWorldSector({ id: 'b', x: 3, y: 4 }), 'xy');
  assert.equal(placeWorldSector({ id: 'c' }), null);
  assert.equal(placeWorldSector(null), null);
});

test('köprü: worldMapPatch lat/lon ile sektör ekler; konumsuz sektörde GM uyarılır', async () => {
  const b = await startTable([makePlayer('p1', 'Rüzgar')], { extra: { worldMap: { frame: 2, sectors: [{ id: 'sector_04', x: 55.6, y: 20.1 }], links: [] } } });
  try {
    await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p1', playerName: 'Rüzgar', text: 'Telsizi dinliyorum.' }] });
    assert.equal(b.diskState().worldMap.sectors[0].place, 'İstanbul · kuzeybatı sanayi çeperi', 'GM okuduğu durumda gerçek yeri görür');
    const st = await b.gmReply({ turnNumber: 2, feedEntries: [{ type: 'narration', text: 'Kuzeyden bir sinyal.' }], worldMapPatch: { sectorUpdates: [
      { id: 's11', name: 'Kuzey Limanı', lat: 59.9, lon: 30.3, place: 'St. Petersburg limanı', status: 'rumor' },
      { id: 's12', name: 'Kayıp Sinyal', status: 'rumor' }
    ] } });
    const s11 = st.worldMap.sectors.find((x) => x.id === 's11');
    assert.deepEqual([s11.x, s11.y], geoToWorld(59.9, 30.3));
    await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p1', playerName: 'Rüzgar', text: 'Sinyali izliyorum.' }] });
    assert.match(b.latestInbox().gmNotes.map((n) => n.text).join(' | '), /worldMapPatch: s12 için konum yok/);
  } finally {
    await b.stop();
  }
});

test('yedi başlangıç sektörünün etiketi iki yazı boyunda da hiçbir etiketi ve noktayı örtmez', () => {
  const short = { sector_04: 'S-04', citadel_prime: 'KULE', anatolia_rural: 'KIRSAL', sahara_array: 'S-07', siberia_deadzone: 'S-06', east_asia_mega: 'S-09', americas_rust: 'S-02' };
  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  for (const fs of [2.2, 2.6]) {
    const sectors = Object.keys(short).map((id) => ({ id, short: short[id], x: WORLD_SECTOR_HOMES[id][0], y: WORLD_SECTOR_HOMES[id][1] }));
    const boxes = placeSectorLabels(sectors, (s) => ({ w: Math.max(9.5, s.short.length * (fs * 0.65) + 2.6), h: fs + 1.5 }));
    const all = [...boxes];
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) assert.ok(!hit(all[i][1], all[j][1]), `${fs}: ${all[i][0]} ~ ${all[j][0]}`);
    for (const s of sectors) for (const [id, b] of boxes) if (id !== s.id) assert.ok(!hit(b, { x: s.x - 1.75, y: s.y - 1.75, w: 3.5, h: 3.5 }), `${fs}: ${id} etiketi ${s.id} noktasını örtüyor`);
  }
});
