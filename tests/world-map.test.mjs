// v4.55: Dünya haritası görselle aynı oranda; başlangıç sektörleri coğrafi yerlerinde
// (4 Aralık: "Anadolu & Karadeniz Kırsalı" Etiyopya'da görünüyordu)
import test from 'node:test';
import assert from 'node:assert/strict';
import { WORLD_MAP_FRAME, WORLD_MAP_H, WORLD_SECTOR_HOMES, legacyToFrame, migrateWorldMap, placeSectorLabels, worldMapView } from '../docs/world-map.js';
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
