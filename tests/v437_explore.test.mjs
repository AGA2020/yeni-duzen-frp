// v4.37 — Keşif modu: çatışma dışında oyuncu krokide serbestçe yürür, köprü konumu hemen uygular,
// tehlike alanı/görüş konisi işaretlenir, GM paketinde exploreMoves gelir, cevaptan sonra temizlenir.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { exploreBlockReason, tacticalHazardsAt } from '../docs/items.js';
import { applyExploreMove, applyTacticalMapPatch } from '../bridge/server/battle.mjs';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

const BUS = { id: 'bus', label: 'Devrik Otobüs', kind: 'cover', cover: 'half', x: 49, y: 30.2, w: 24.5, h: 9.2 };
const SCAN = { id: 'drone_scan', label: 'Dron Tarama Işığı', kind: 'danger', x: 52, y: 49, r: 10.5 };
const SMOKE = { id: 'smoke', label: 'Duman', kind: 'smoke', x: 20, y: 20, r: 8 };
const GUARD = { id: 'pk_guard', label: 'Asayiş Devriyesi', side: 'enemy', x: 82.5, y: 44, facing: 180, cone: 20 };

function walker(id, name, extra = {}) {
  return makePlayer(id, name, {
    archetypeId: 'veteran',
    stats: { str: 12, agi: 12, end: 12, int: 10, cha: 10, ctrl: 12 },
    hp: 12,
    maxHp: 12,
    willpower: 10,
    ...extra
  });
}

function exploreState(extra = {}) {
  return baseState({
    phase: 'playing',
    turnNumber: 2,
    players: { p1: walker('p1', 'Bora'), p2: walker('p2', 'Deniz') },
    tacticalMap: {
      title: 'Kontrol Noktası',
      props: [BUS],
      zones: [SCAN, SMOKE],
      tokens: [{ id: 'p1', label: 'Bora', side: 'player', x: 20, y: 50 }, GUARD]
    },
    ...extra
  });
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

describe('v4.37 keşif kuralları (items.js)', () => {
  test('tehlike alanı ve düşman görüş konisi doğru bulunur; duman ve konu dışı nokta temiz', () => {
    const tm = exploreState().tacticalMap;
    assert.deepEqual(tacticalHazardsAt(tm, { x: 52, y: 49 }), { zones: ['Dron Tarama Işığı'], watchers: [] });
    assert.deepEqual(tacticalHazardsAt(tm, { x: 68, y: 44 }), { zones: [], watchers: ['Asayiş Devriyesi'] }, 'devriyenin önü (batı) görüş konisinde');
    assert.deepEqual(tacticalHazardsAt(tm, { x: 92, y: 44 }).watchers, [], 'arkası (doğu) görülmez');
    assert.deepEqual(tacticalHazardsAt(tm, { x: 55, y: 44 }).watchers, [], 'koni boyunun dışında');
    assert.deepEqual(tacticalHazardsAt(tm, { x: 20, y: 20 }), { zones: [], watchers: [] }, 'duman tehlike sayılmaz');
  });

  test('keşif çatışmada, krokisiz ya da GM kapatınca devre dışı; kilitli/yerdeki oyuncuya sebep söylenir', () => {
    assert.equal(exploreBlockReason(exploreState(), 'p1'), null);
    assert.equal(exploreBlockReason(exploreState({ combat: { active: true } }), 'p1').applies, false);
    assert.equal(exploreBlockReason(exploreState({ tacticalMap: null }), 'p1').applies, false);
    const locked = exploreState();
    locked.tacticalMap.explore = false;
    locked.tacticalMap.exploreNote = 'Minibüs hareket hâlinde';
    assert.deepEqual(exploreBlockReason(locked, 'p1'), { applies: false, reason: 'Şu an serbest hareket kapalı: Minibüs hareket hâlinde' });
    const ready = exploreState();
    ready.players.p1.ready = true;
    assert.equal(exploreBlockReason(ready, 'p1').applies, true);
    assert.match(exploreBlockReason(ready, 'p1').reason, /Hazır/);
    const down = exploreState();
    down.players.p1.hp = 0;
    assert.match(exploreBlockReason(down, 'p1').reason, /Yerde/);
    assert.match(exploreBlockReason(exploreState({ phase: 'gm_thinking' }), 'p1').reason, /Oyuncu Turu/);
  });

  test('tacticalMapPatch explore: false kapatır (not saklanır), explore: true açar; replace olmayan yama korur', () => {
    const state = exploreState();
    applyTacticalMapPatch(state, { explore: false, exploreNote: 'Ara sahne' });
    assert.equal(state.tacticalMap.explore, false);
    assert.equal(state.tacticalMap.exploreNote, 'Ara sahne');
    applyTacticalMapPatch(state, { tokenMoves: { pk_guard: [80, 40] } });
    assert.equal(state.tacticalMap.explore, false, 'başka yama kilidi açmaz');
    applyTacticalMapPatch(state, { explore: true });
    assert.equal(state.tacticalMap.explore, undefined);
    assert.equal(state.tacticalMap.exploreNote, undefined);
  });
});

describe('v4.37 köprüde keşif hareketi', () => {
  test('applyExploreMove menzil sınırı olmadan yürütür, aynı turdaki adımları birleştirir, yoldaki tehlikeyi kaydeder', () => {
    const state = exploreState();
    const r1 = applyExploreMove(state, 'p1', { x: 84, y: 50 });
    assert.ok(r1.ok);
    assert.equal(r1.move.x, 84, 'uzak hedefe tek seferde gider (32 m)');
    assert.deepEqual(r1.move.zones, ['Dron Tarama Işığı'], 'yolun ortası tarama ışığından geçer');
    const r2 = applyExploreMove(state, 'p1', { x: 68, y: 44 });
    assert.deepEqual(r2.move.watchers, ['Asayiş Devriyesi']);
    assert.equal(state.exploreMoves.length, 1, 'aynı oyuncunun adımları tek kayıtta');
    const e = state.exploreMoves[0];
    assert.deepEqual(e.from, { x: 20, y: 50 }, 'turun ilk konumu korunur');
    assert.deepEqual(e.to, { x: 68, y: 44 });
    assert.equal(e.steps, 2);
    assert.deepEqual(e.zones, ['Dron Tarama Işığı']);
    assert.deepEqual(e.watchers, ['Asayiş Devriyesi']);
    assert.ok(e.distanceM > 40);
    assert.ok(state.tacticalMap.tokens.some((t) => t.id === 'p2'), 'konumsuz takım arkadaşı yerinde sabitlendi');
  });

  test('siperin içine bırakılan nokta dibine iner; çatışmada ve kilitliyken reddedilir', () => {
    const state = exploreState();
    const r = applyExploreMove(state, 'p1', { x: 49, y: 31 });
    assert.equal(r.move.blockedBy, 'Devrik Otobüs');
    assert.equal(state.exploreMoves[0].endsAt, 'Devrik Otobüs');
    assert.equal(state.exploreMoves[0].coverNear, 'half');
    const combat = exploreState({ combat: { active: true } });
    assert.equal(applyExploreMove(combat, 'p1', { x: 30, y: 50 }).ok, false);
    const ready = exploreState();
    ready.players.p1.ready = true;
    const refused = applyExploreMove(ready, 'p1', { x: 30, y: 50 });
    assert.equal(refused.ok, false);
    assert.equal(ready.tacticalMap.tokens.find((t) => t.id === 'p1').x, 20, 'reddedilen hareket jetonu oynatmaz');
  });

  test('/api/explore-move konumu hemen uygular, GM paketine exploreMoves gider, cevap sonrası temizlenir', async () => {
    const b = await startBridge({ state: exploreState() });
    try {
      const moved = await b.post('/api/explore-move', { playerId: 'p1', x: 40, y: 58, label: 'Kaldırım' });
      assert.equal(moved.status, 200);
      assert.equal(moved.json.ok, true);
      const st = await b.state();
      const tok = st.tacticalMap.tokens.find((t) => t.id === 'p1');
      assert.deepEqual({ x: tok.x, y: tok.y }, { x: 40, y: 58 });
      assert.equal(st.exploreMoves[0].endsAt, 'Kaldırım');

      const tooFast = await b.post('/api/explore-move', { playerId: 'p1', x: 42, y: 58 });
      assert.equal(tooFast.status, 429, 'aynı oyuncuya 250 ms kısıtı');
      await wait(300);
      const locked = await b.post('/api/explore-move', { playerId: 'nobody', x: 42, y: 58 });
      assert.equal(locked.status, 409);

      await b.post('/api/turn', {
        eventType: 'player_turn',
        actions: [{ playerId: 'p1', playerName: 'Bora', text: 'Kaldırımdan barikatı gözlüyorum.' }]
      });
      const pkt = b.latestInbox();
      assert.equal(pkt.exploreMoves.length, 1);
      assert.deepEqual(pkt.exploreMoves[0].to, { x: 40, y: 58 });
      assert.equal(pkt.tacticalMap.tokens.find((t) => t.id === 'p1').x, 40);

      const during = await b.post('/api/explore-move', { playerId: 'p1', x: 45, y: 58 });
      assert.equal(during.status, 409, 'GM düşünürken yürünmez');

      const after = await b.gmReply({ phase: 'playing', feedEntries: [{ type: 'narration', text: 'Bora kaldırımda bekliyor.' }] });
      assert.deepEqual(after.exploreMoves, [], 'GM cevabından sonra yeni tura temiz başlanır');
      assert.equal(after.tacticalMap.tokens.find((t) => t.id === 'p1').x, 40, 'konum kalır');
    } finally {
      await b.stop();
    }
  });
});
