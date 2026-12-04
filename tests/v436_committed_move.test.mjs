// v4.36 — BG3 tarzı taahhütlü hareket: çatışmada hareket oku menzile kırpılır, siperin dibine itilir
// ve köprü jetonu tur gönderilirken taşır; çatışma dışında eski moveIntent davranışı sürer.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { MOVE_BASE_M, autoPlayerSpot, moveBudgetM, playerTacticalPos, resolveCommittedMove } from '../docs/items.js';
import { commitCombatMove } from '../bridge/server/battle.mjs';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

const BARRICADE = { id: 'barricade', label: 'Beton Barikat', kind: 'cover', cover: 'full', x: 74, y: 46, w: 7.2, h: 27.5 };
const VAN = { id: 'van', label: 'Direniş Minibüsü', kind: 'vehicle', cover: 'half', x: 21, y: 52.5, w: 17.5, h: 8.2 };

function fighter(id, name, agi = 16, extra = {}) {
  return makePlayer(id, name, {
    archetypeId: 'veteran',
    stats: { str: 12, agi, end: 12, int: 10, cha: 10, ctrl: 12 },
    hp: 12,
    maxHp: 12,
    willpower: 10,
    ...extra
  });
}

describe('v4.36 taahhütlü hareket kuralları (items.js)', () => {
  test('hareket bütçesi 9 m + ÇEV (−2..+3); yerdeki ya da ölü karakter hareket edemez', () => {
    assert.equal(moveBudgetM(fighter('a', 'A', 10)), MOVE_BASE_M);
    assert.equal(moveBudgetM(fighter('a', 'A', 16)), 12);
    assert.equal(moveBudgetM(fighter('a', 'A', 20)), 12, 'üst sınır +3');
    assert.equal(moveBudgetM(fighter('a', 'A', 3)), 7, 'alt sınır −2');
    assert.equal(moveBudgetM(fighter('a', 'A', 16, { hp: 0 })), 0);
    assert.equal(moveBudgetM(fighter('a', 'A', 16, { alive: false })), 0);
    assert.equal(moveBudgetM(null), 0);
  });

  test('menzil içindeki açık hedef olduğu gibi kalır', () => {
    const r = resolveCommittedMove({ from: { x: 50, y: 30 }, to: { x: 56, y: 38, label: 'Kapı' }, budgetM: 9, props: [BARRICADE] });
    assert.deepEqual({ x: r.x, y: r.y, clamped: r.clamped, label: r.label }, { x: 56, y: 38, clamped: false, label: 'Kapı' });
    assert.equal(r.distanceM, 5);
    assert.equal(r.blockedBy, undefined);
  });

  test('menzil dışındaki hedef bütçe çemberine kırpılır', () => {
    const r = resolveCommittedMove({ from: { x: 10, y: 20 }, to: { x: 60, y: 20 }, budgetM: 9, props: [] });
    assert.equal(r.clamped, true);
    assert.equal(r.x, 28);
    assert.equal(r.y, 20);
    assert.equal(r.distanceM, 9);
  });

  test('siperin içine düşen nokta en yakın kenarın dibine itilir; araç hareketi engellemez', () => {
    const r = resolveCommittedMove({ from: { x: 60, y: 46 }, to: { x: 73, y: 46 }, budgetM: 12, props: [BARRICADE] });
    assert.equal(r.blockedBy, 'Beton Barikat');
    assert.equal(r.coverNear, 'full');
    assert.equal(r.x, 69.2, 'barikatın batı yüzüne (oyuncu tarafı) iner');
    const inVan = resolveCommittedMove({ from: { x: 30, y: 52 }, to: { x: 21, y: 52.5 }, budgetM: 9, props: [VAN] });
    assert.equal(inVan.blockedBy, undefined, 'minibüse binmek serbest');
    assert.equal(inVan.x, 21);
  });

  test('bozuk giriş null döner', () => {
    assert.equal(resolveCommittedMove({ from: null, to: { x: 1, y: 1 }, budgetM: 9 }), null);
    assert.equal(resolveCommittedMove({ from: { x: 1, y: 1 }, to: { x: 'a', y: 1 }, budgetM: 9 }), null);
  });

  test('konumsuz oyuncu tarayıcıdakiyle aynı otomatik yeri alır', () => {
    const tm = { props: [VAN], tokens: [{ id: 'p1', x: 40, y: 30 }] };
    const players = [fighter('p1', 'A'), fighter('p2', 'B'), fighter('p3', 'C')];
    assert.deepEqual(playerTacticalPos(tm, 'p1', players), { x: 40, y: 30 });
    const s0 = autoPlayerSpot(tm.props, 0);
    const s1 = autoPlayerSpot(tm.props, 1);
    assert.deepEqual(playerTacticalPos(tm, 'p2', players), { x: s0.x, y: s0.y });
    assert.deepEqual(playerTacticalPos(tm, 'p3', players), { x: s1.x, y: s1.y });
    assert.equal(playerTacticalPos(tm, 'yok', players), null);
  });
});

describe('v4.36 köprüde taahhütlü hareket (battle.mjs + /api/turn)', () => {
  test('commitCombatMove çatışma yoksa hiçbir şeye dokunmaz', () => {
    const state = baseState({
      phase: 'playing',
      players: { p1: fighter('p1', 'Bora') },
      tacticalMap: { title: 'T', props: [], zones: [], tokens: [{ id: 'p1', side: 'player', x: 50, y: 30 }] }
    });
    assert.equal(commitCombatMove(state, 'p1', { x: 55, y: 30 }), null);
    assert.equal(state.tacticalMap.tokens[0].x, 50);
  });

  test('biri hareket edince konumsuz takım arkadaşları yerinde sabitlenir (kimse zıplamaz)', () => {
    const p1 = fighter('p1', 'Bora');
    const p2 = fighter('p2', 'Deniz');
    const p3 = fighter('p3', 'Ece');
    const state = baseState({
      phase: 'playing',
      combat: { active: true, round: 1, enemies: [], order: [] },
      players: { p1, p2, p3 },
      tacticalMap: { title: 'T', props: [VAN], zones: [], tokens: [] }
    });
    const before = Object.fromEntries(['p1', 'p2', 'p3'].map((id) => [id, playerTacticalPos(state.tacticalMap, id, Object.values(state.players))]));
    const move = commitCombatMove(state, 'p1', { x: before.p1.x + 8, y: before.p1.y });
    assert.ok(move?.committed);
    const tok = (id) => state.tacticalMap.tokens.find((t) => t.id === id);
    assert.equal(tok('p1').x, Math.round((before.p1.x + 8) * 10) / 10);
    assert.deepEqual({ x: tok('p2').x, y: tok('p2').y }, before.p2);
    assert.deepEqual({ x: tok('p3').x, y: tok('p3').y }, before.p3);
  });

  test('çatışmada hareket oku menzile kırpılır, siperin dibine iner, jeton tur gönderilirken taşınır ve GM paketine actions[].move gider', async () => {
    const p1 = fighter('p1', 'Bora', 16, { moveIntent: { x: 90, y: 46, label: 'Barikat' } });
    const p2 = fighter('p2', 'Deniz', 10);
    const b = await startBridge({
      state: baseState({
        phase: 'playing',
        turnNumber: 3,
        combat: { active: true, round: 1, rerollEachRound: false, enemies: [{ id: 'g1', name: 'Devriye', alive: true }], order: [] },
        players: { p1, p2 },
        tacticalMap: {
          title: 'Kontrol Noktası',
          scaleLabel: '1 kare ≈ 5m',
          props: [VAN, BARRICADE],
          zones: [],
          tokens: [{ id: 'p1', label: 'Bora', side: 'player', x: 50, y: 46 }]
        }
      })
    });
    try {
      await b.post('/api/sync-players', { players: { p1, p2 } });
      await b.post('/api/turn', {
        eventType: 'player_turn',
        actions: [
          { playerId: 'p1', playerName: 'Bora', text: 'Barikata koşuyorum.' },
          { playerId: 'p2', playerName: 'Deniz', text: 'Minibüsten ateş ediyorum.' }
        ]
      });
      const pkt = b.latestInbox();
      const act = pkt.actions.find((a) => a.playerId === 'p1');
      assert.ok(act.move?.committed, 'taahhütlü hareket pakette');
      assert.deepEqual(act.move.from, { x: 50, y: 46 });
      assert.deepEqual(act.move.to, { x: 69.2, y: 46 });
      assert.equal(act.move.budgetM, 12);
      assert.equal(act.move.clamped, true);
      assert.equal(act.move.blockedBy, 'Beton Barikat');
      assert.equal(act.move.coverNear, 'full');
      assert.deepEqual(act.moveIntent, { x: 69.2, y: 46, label: 'Barikat' });
      assert.equal(pkt.actions.find((a) => a.playerId === 'p2').move, undefined, 'hareket etmeyen oyuncuya move yok');

      const st = await b.state();
      const tok = st.tacticalMap.tokens.find((t) => t.id === 'p1');
      assert.deepEqual({ x: tok.x, y: tok.y }, { x: 69.2, y: 46 }, 'jeton GM cevabını beklemeden taşındı');
      assert.ok(st.tacticalMap.tokens.some((t) => t.id === 'p2'), 'konumsuz takım arkadaşı yerinde sabitlendi');
      assert.equal(pkt.tacticalMap.tokens.find((t) => t.id === 'p1').x, 69.2, 'GM paketindeki kroki yeni konumu gösterir');
      assert.ok(st.feed.some((e) => e.type === 'action' && e.text.includes('🏃 Hareket: ~10m → Beton Barikat dibi')));

      await b.gmReply({
        phase: 'playing',
        feedEntries: [{ type: 'narration', text: 'Bora barikatın dibine kapaklandı.' }]
      });
      const after = await b.state();
      assert.equal(after.players.p1.moveIntent, null, 'cevap sonrası ok temizlenir');
      assert.equal(after.tacticalMap.tokens.find((t) => t.id === 'p1').x, 69.2, 'GM dokunmazsa yeni konum kalır');
    } finally {
      await b.stop();
    }
  });
});
