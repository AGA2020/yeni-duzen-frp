// v4.39 — Görüş hattı: duvar/bina/tam siper düşman konisini keser, yarım siper gizlilik zarına +2 verir.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { hazardSourcesAt, sightBetween, sightBlockOf, tacticalHazardsAlong, visionConeOutline } from '../docs/items.js';
import { applyTacticalMapPatch } from '../bridge/server/battle.mjs';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

// Nöbetçi (90,30) batıya bakıyor, koni 20 birim: x 70–90 arası. Engel x 78–82, y 22–38.
const GUARD = { id: 'guard', label: 'Nöbetçi', side: 'enemy', x: 90, y: 30, facing: 180, cone: 20 };
const WALL = { id: 'wall', label: 'Beton Duvar', kind: 'wall', x: 80, y: 30, w: 4, h: 16 };
const VAN = { id: 'van', label: 'Paslı Minibüs', kind: 'vehicle', cover: 'half', x: 80, y: 30, w: 4, h: 16 };

const mapWith = (...props) => ({ title: 'Avlu', props, zones: [], tokens: [GUARD] });

describe('v4.39 görüş hattı kuralları', () => {
  test('nesnelerin görüşe etkisi: tam, yarım, yok; sight alanı elle ayar', () => {
    assert.equal(sightBlockOf({ kind: 'building' }), 'full');
    assert.equal(sightBlockOf({ kind: 'wall' }), 'full');
    assert.equal(sightBlockOf({ kind: 'cover', cover: 'full' }), 'full');
    assert.equal(sightBlockOf({ kind: 'cover', cover: 'half' }), 'half');
    assert.equal(sightBlockOf({ kind: 'vehicle' }), 'half');
    assert.equal(sightBlockOf({ kind: 'obstacle' }), 'half');
    assert.equal(sightBlockOf({ kind: 'road' }), null);
    assert.equal(sightBlockOf({ kind: 'exit' }), null);
    assert.equal(sightBlockOf({ kind: 'wall', sight: 'none' }), null, 'cam bölme');
    assert.equal(sightBlockOf({ kind: 'obstacle', sight: 'full' }), 'full', 'yüksek çit');
  });

  test('aradaki duvar görüşü keser, minibüs yarım siper verir, yanından geçen çizgi açık', () => {
    assert.deepEqual(sightBetween(mapWith(WALL), GUARD, { x: 72, y: 30 }), { block: 'full', label: 'Beton Duvar' });
    assert.deepEqual(sightBetween(mapWith(VAN), GUARD, { x: 72, y: 30 }), { block: 'half', label: 'Paslı Minibüs' });
    assert.equal(sightBetween(mapWith(WALL), GUARD, { x: 80, y: 12 }), null, 'duvarın yanından açık');
    assert.deepEqual(sightBetween(mapWith(VAN, WALL), GUARD, { x: 72, y: 30 }).block, 'full', 'tam siper yarımdan önce gelir');
  });

  test('uçlardan birini içine alan nesne sayılmaz (kulübedeki nöbetçi dışarıyı görür)', () => {
    const booth = { id: 'booth', label: 'Kulübe', kind: 'building', x: 90, y: 30, w: 6, h: 6 };
    assert.equal(sightBetween(mapWith(booth), GUARD, { x: 75, y: 30 }), null);
  });

  test('duvar arkasındaki oyuncu görülmez; minibüs arkasındaki görülür ama siper adıyla', () => {
    assert.deepEqual(hazardSourcesAt(mapWith(WALL), { x: 72, y: 30 }), []);
    const [h] = hazardSourcesAt(mapWith(VAN), { x: 72, y: 30 });
    assert.equal(h.id, 'guard');
    assert.equal(h.cover, 'Paslı Minibüs');
    const open = hazardSourcesAt(mapWith(), { x: 72, y: 30 });
    assert.equal(open.length, 1);
    assert.equal(open[0].cover, undefined);
    assert.deepEqual(tacticalHazardsAlong(mapWith(WALL), { x: 60, y: 30 }, { x: 74, y: 30 }).watchers, [], 'önizleme de aynı kuralı kullanır');
  });

  test('koni çizimi duvarda kesilir; engel yoksa düz yay kalır', () => {
    assert.equal(visionConeOutline(mapWith(), 90, 30, 180, 20), null);
    assert.equal(visionConeOutline(mapWith(VAN), 90, 30, 180, 20), null, 'yarım siper çizimi kesmez');
    const pts = visionConeOutline(mapWith(WALL), 90, 30, 180, 20);
    assert.equal(pts.length, 25);
    const mid = pts[12];
    assert.ok(Math.abs(mid.x - 82) < 0.01 && Math.abs(mid.y - 30) < 0.01, `orta ışın duvarın yüzünde durur (${mid.x},${mid.y})`);
  });

  test('kroki yaması sight alanını tutar, geçersizini atar', () => {
    const state = baseState({ tacticalMap: mapWith() });
    applyTacticalMapPatch(state, { props: [{ id: 'glass', label: 'Cam Bölme', kind: 'wall', sight: 'none', x: 50, y: 30, w: 4, h: 10 }, { id: 'x', kind: 'wall', sight: 'bogus', x: 20, y: 30, w: 4, h: 4 }] });
    assert.equal(state.tacticalMap.props.find((p) => p.id === 'glass').sight, 'none');
    assert.equal(state.tacticalMap.props.find((p) => p.id === 'x').sight, undefined);
  });
});

describe('v4.39 köprüde görüş hattı (gizlilik sahnesi)', () => {
  const scene = (prop) => baseState({
    phase: 'playing',
    turnNumber: 3,
    players: { p1: makePlayer('p1', 'Bora', { archetypeId: 'veteran', stats: { str: 12, agi: 12, end: 12, int: 12, cha: 10, ctrl: 12 }, hp: 12, maxHp: 12, willpower: 10 }) },
    tacticalMap: { ...mapWith(prop), stealth: true, tokens: [{ id: 'p1', label: 'Bora', side: 'player', x: 60, y: 30 }, GUARD] }
  });

  test('duvarın gölgesinde yürüyen oyuncuya zar atılmaz', async () => {
    const b = await startBridge({ state: scene(WALL), env: { YD_TEST_DICE: '1' } });
    try {
      const walk = await b.post('/api/explore-move', { playerId: 'p1', x: 74, y: 30 });
      assert.equal(walk.status, 200);
      assert.deepEqual(walk.json.move.checks, []);
      assert.equal(walk.json.move.spotted, false);
      assert.equal(walk.json.move.x, 74);
    } finally {
      await b.stop();
    }
  });

  test('minibüs arkasında zar +2 alır ve masadaki satır siperi söyler', async () => {
    // zar 9: ÇEV +1, yarım siper +2 → 12 ≥ 12 (tehdit yok, varsayılan) → fark edilmedi; siper olmasa 10 < 12 olurdu
    const b = await startBridge({ state: scene(VAN), env: { YD_TEST_DICE: '9' } });
    try {
      const walk = await b.post('/api/explore-move', { playerId: 'p1', x: 74, y: 30 });
      const [c] = walk.json.move.checks;
      assert.equal(c.cover, 'Paslı Minibüs');
      assert.equal(c.coverBonus, 2);
      assert.equal(c.total, 12);
      assert.equal(c.success, true);
      assert.equal(walk.json.move.spotted, false);
      const st = await b.state();
      const line = st.feed.find((e) => e.speaker === '🤫 GİZLİLİK');
      assert.match(line.text, /Paslı Minibüs arkasında, yarım siper \+2/);
    } finally {
      await b.stop();
    }
  });
});
