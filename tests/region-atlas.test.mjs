import test from 'node:test';
import assert from 'node:assert/strict';
import { REGION_ATLAS_ANCHORS, REGION_ATLAS_VIEWBOX, regionalMapView } from '../docs/region-atlas.js';

function oldSave() {
  return {
    scene: { title: 'Anadolu Dağ Hattı — Yayla Sığınağı (Şafak Öncesi)' },
    recap: { title: 'Önceki Bölümde — Bölüm 3: Anadolu Dağ Hattı & Zırhlı Tren Baskını' },
    map: { nodes: [
      { id: 'avenue', label: '3. Bulvar', status: 'visited' },
      { id: 'hq_metro', label: 'İstasyon 9', status: 'visited' },
      { id: 'stone_tunnel', label: 'Eski Taş Tünel', status: 'current' },
      { id: 'custom', label: 'Özel konum', status: 'visited' }
    ], edges: [['avenue', 'hq_metro'], ['avenue', 'custom']] }
  };
}
test('Tur 44 bölge atlası doğru aktif konumu gösterir, kaydı ve mevcut rotaları korur', () => {
  const state = oldSave();
  const before = structuredClone(state);
  const drawn = regionalMapView(state);
  assert.equal(drawn.atlas, true);
  assert.deepEqual(state, before);
  assert.deepEqual(drawn.nodes.filter(n => n.status === 'current').map(n => n.id), ['yayla_siginagi']);
  assert.equal(drawn.nodes.find(n => n.id === 'stone_tunnel').status, 'visited');
  assert.ok(drawn.nodes.some(n => n.id === 'custom'));
  assert.deepEqual(drawn.edges.slice(0, 2), before.map.edges);
  assert.ok(drawn.edges.some(([a,b]) => a === 'stone_tunnel' && b === 'atlas_tunnel_exit'));
  assert.ok(drawn.edges.some(([a,b]) => a === 'yayla_siginagi' && b === 'kuzey_demiryolu_aktaricisi'));
  assert.equal(REGION_ATLAS_VIEWBOX, '0 0 1053 1494');
  assert.ok(REGION_ATLAS_ANCHORS.yayla_siginagi.y > 750);
});
test('henüz keşfetmemiş ekip eski haritayı görür; GM’in başka aktif konumu değişmez', () => {
  const state = oldSave();
  delete state.recap;
  assert.equal(regionalMapView(state), state.map);
  state.chapterFourStartedTurn = 44;
  state.scene.title = 'Başka yer';
  state.map.nodes[2].status = 'visited';
  state.map.nodes[3].status = 'current';
  assert.deepEqual(regionalMapView(state).nodes.filter(n => n.status === 'current').map(n => n.id), ['custom']);
});
