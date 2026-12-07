import test from 'node:test';
import assert from 'node:assert/strict';
import { makePlayer } from '../helpers.mjs';
import { startTwoPlayerGame } from './browser-helpers.mjs';

test('Bölge atlası: Tur 44 konumu, mobil seçim, büyük harita ve P2P pini', { timeout: 120_000 }, async t => {
  const player = (id, name) => makePlayer(id, name, { locked: true, temperament: 'stoic', willpower: 10 });
  const { b, host, client } = await startTwoPlayerGame(t, {
    hostPlayer: player('p_atlashost', 'Atlas Host'),
    clientPlayer: player('p_atlasguest', 'Atlas Oyuncu'),
    turn: 44,
    firstReply: {
      scenePatch: { title: 'Anadolu Dağ Hattı — Yayla Sığınağı (Şafak Öncesi)' },
      recapPatch: { title: 'Önceki Bölümde — Bölüm 3: Anadolu Dağ Hattı' },
      mapPatch: {
        nodes: [
          { id: 'avenue', label: '3. Bulvar', status: 'visited', x: 44, y: 54 },
          { id: 'hq_metro', label: 'İstasyon 9', status: 'visited', x: 86, y: 22 },
          { id: 'stone_tunnel', label: 'Eski Taş Tünel', status: 'current', x: 52, y: 12 }
        ],
        edges: [['avenue', 'hq_metro']]
      }
    }
  });
  await Promise.all([host.page, client.page].map(p => p.locator('[data-tab="map"]').click()));
  const viewbox = '0 0 1053 1494';
  for (const p of [host.page, client.page]) {
    await p.locator('#mapSvg [data-node="yayla_siginagi"] .map-pulse-ring').waitFor({ state: 'attached' });
    assert.equal(await p.locator('#mapSvg').getAttribute('viewBox'), viewbox);
    assert.equal(await p.locator('#mapSvg [data-node="stone_tunnel"] .map-pulse-ring').count(), 0);
  }
  const rawMap = (await b.state()).map;
  assert.deepEqual(rawMap.edges, [['avenue', 'hq_metro']]);
  assert.equal(rawMap.nodes.find(n => n.status === 'current').id, 'stone_tunnel', 'atlas transformasyonu eski kaydı yazmaz');

  await client.page.setViewportSize({ width: 390, height: 844 });
  const village = client.page.locator('#mapSvg [data-node="eski_bag_koyu"]');
  await village.focus();
  await client.page.keyboard.press('Enter');
  assert.match(await client.page.locator('#mapNodeInfo').textContent(), /Eski Bağ Köyü/);
  await host.page.locator('#btnExpandMap').click();
  assert.equal(await host.page.locator('#mapModalSvg').getAttribute('viewBox'), viewbox);
  await client.page.locator('#mapNodeInfo [data-ping-target="eski_bag_koyu"]').click();
  await host.page.locator('#mapModalSvg [data-node="eski_bag_koyu"] .map-ping-ring').waitFor({ state: 'attached' });
  const url = await host.page.locator('#mapModalSvg image').getAttribute('href');
  assert.equal((await host.page.request.get(new URL(url, b.base).href)).status(), 200);
  await host.page.locator('[data-modal-map-mode="world"]').click();
  assert.equal(await host.page.locator('#mapModalSvg').getAttribute('viewBox'), '0 0 100 56');
  assert.equal(await host.page.locator('#mapModalSvg.map-atlas-svg').count(), 0);
});
