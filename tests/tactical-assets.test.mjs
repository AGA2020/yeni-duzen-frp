import test from 'node:test';
import assert from 'node:assert/strict';
import { baseState, makePlayer, startBridge } from './helpers.mjs';
import { buildTacticalAssetSprite, railReliefPreset, tacticalReliefEnabled } from '../docs/tactical-assets.js';
const storage = new Map();
globalThis.localStorage = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)) };
const { buildTacticalMapSvgContent } = await import('../docs/tactical-svg.js');

const rail = { id: 'rail_tracks', label: 'Ray', kind: 'road', x: 55, y: 37, w: 72, h: 6 };
const creek = { id: 'dry_creek_rocks', label: 'Kuru Dere', kind: 'cover', x: 52, y: 58, w: 36, h: 9 };
const wagon = { id: 'armored_train', label: 'Vagon', kind: 'vehicle', x: 54, y: 37, w: 46, h: 6 };

test('Demiryolu krokisi oynanmış nesnelerden kurulur, olmayan tren çizilmez', () => {
  const tm = { title: 'Demiryolu', props: [rail, creek], tokens: [] };
  assert.equal(railReliefPreset(tm), true);
  const before = buildTacticalMapSvgContent(tm, 'rail_tracks');
  assert.match(before, /data-visual-asset="rail_bridge"/);
  assert.match(before, /data-visual-asset="creek_rocks"/);
  assert.match(before, /KÖPRÜ ÜSTÜ · RAYLAR/);
  assert.match(before, /KÖPRÜ ALTI · KURU DERE/);
  assert.doesNotMatch(before, /data-visual-asset="freight_wagon"/);
  const after = buildTacticalMapSvgContent({ ...tm, props: [...tm.props, wagon] }, 'armored_train');
  assert.match(after, /data-visual-asset="freight_wagon"/);
  assert.match(after, /data-tac-id="armored_train"/);
  assert.doesNotMatch(buildTacticalMapSvgContent({ ...tm, visualStyle: 'flat' }), /tac-relief-sprite/);
  assert.equal(buildTacticalAssetSprite(wagon, 'constructor'), '');
  assert.deepEqual(tm.props, [rail, creek]);
});

test('Köprü görseli aktarır, sadece görsel değişikliği nesnenin siper ve konumuna dokunmaz', async () => {
  const b = await startBridge({ state: baseState({ phase: 'playing', turnNumber: 2, players: { p_test: makePlayer('p_test','İzci') } }) });
  try {
    let s = await b.gmReply({ autoMedia: false, tacticalMapPatch: { replace: true, title:'Deneme', props: [
      { id:'cover', label:'Barikat', kind:'cover', cover:'full', x:20,y:32,w:12,h:5 }
    ] } });
    const before = s.tacticalMap.props[0];
    s = await b.gmReply({ tacticalMapPatch:{ props:[{id:'cover',visualAsset:'concrete_barrier'}] } });
    const {visualAsset, ...geometry}=s.tacticalMap.props[0];
    assert.equal(visualAsset,'concrete_barrier');
    assert.deepEqual(geometry,before);
    assert.equal(tacticalReliefEnabled(s.tacticalMap),true);
    assert.ok(!b.files('media_jobs').length, 'hazır parça varken otomatik battlemap istenmez');
    s = await b.gmReply({ autoMedia: false, tacticalMapPatch:{ visualStyle:'flat', props:[{id:'cover',visualAsset:'https://example.com/not-local.png'}] } });
    assert.equal(s.tacticalMap.props[0].visualAsset,'concrete_barrier');
    assert.equal(tacticalReliefEnabled(s.tacticalMap),false);
  } finally { await b.stop(); }
});
