// v4.41 — Devriye rotaları: köprü her yeni oyuncu turunda nöbetçiyi sıradaki durağa yürütür; gizlilik
// sahnesinde yeni konisine düşen oyuncuya zar atılır, fark eden nöbetçi gördüğü yere yürür (alert).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { gmPlacedTokenIds, normalizePatrol, stealthOutcome } from '../bridge/server/battle.mjs';
import { checkReply } from '../bridge/reply-check.mjs';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

const ROUTE = [{ x: 70, y: 20 }, { x: 70, y: 50, facing: 90 }];
const guardTok = (extra = {}) => ({ id: 'guard', label: 'Nöbetçi', side: 'enemy', x: 90, y: 30, facing: 180, cone: 20, ...extra });

function scene({ stealth = false, p1 = { x: 10, y: 10 }, guard = {} } = {}) {
  const stats = { str: 12, agi: 12, end: 12, int: 12, cha: 10, ctrl: 12 };
  return baseState({
    phase: 'playing',
    turnNumber: 4,
    players: {
      p1: makePlayer('p1', 'Bora', { archetypeId: 'veteran', stats, hp: 12, maxHp: 12, willpower: 10 }),
      p2: makePlayer('p2', 'Deniz', { archetypeId: 'veteran', stats, hp: 12, maxHp: 12, willpower: 10 })
    },
    tacticalMap: {
      title: 'Avlu',
      stealth,
      props: [],
      zones: [],
      tokens: [{ id: 'p1', label: 'Bora', side: 'player', ...p1 }, { id: 'p2', label: 'Deniz', side: 'player', x: 10, y: 58 }, guardTok(guard)]
    }
  });
}

const turn = (extra = {}) => ({ phase: 'playing', feedEntries: [{ type: 'narration', text: 'Gece ilerliyor.' }], ...extra });
const guardOf = (st) => st.tacticalMap.tokens.find((t) => t.id === 'guard');

describe('v4.41 devriye kuralları', () => {
  test('duraklar: nesne ya da [x, y], geçersizler atlanır, en fazla 8, yön 0–359', () => {
    assert.deepEqual(normalizePatrol([{ x: 70, y: 20 }, [30, 40], { x: 'a' }, null, { x: 50, y: 50, facing: -90 }]), [
      { x: 70, y: 20 }, { x: 30, y: 40 }, { x: 50, y: 50, facing: 270 }
    ]);
    assert.equal(normalizePatrol(Array.from({ length: 12 }, (_, i) => ({ x: 10 + i, y: 20 }))).length, 8);
    assert.deepEqual(normalizePatrol(null), []);
  });

  test('GM\'in bu cevapta konumladığı jetonlar bu tur yürümez', () => {
    const ids = gmPlacedTokenIds({ tokens: [{ id: 'a', x: 5 }, { id: 'b', label: 'x' }, { id: 'c', patrol: [] }], tokenMoves: { d: [1, 2] } });
    assert.deepEqual([...ids].sort(), ['a', 'c', 'd']);
  });

  test('devriyede fark edilenler sürprizde sayılır', () => {
    const state = scene({ stealth: true });
    state.patrolEvents = [{ id: 'guard', spotted: ['Bora'] }];
    assert.deepEqual(stealthOutcome(state).spotted, ['Bora']);
  });

  test('reply-check: oyuncuya rota ve geçersiz duraklar uyarılır', () => {
    const state = scene();
    const w = checkReply({ tacticalMapPatch: { tokens: [{ id: 'p1', patrol: ROUTE }, { id: 'guard', patrol: [{ x: 'yok' }] }, { id: 'dog', side: 'enemy', patrol: ROUTE }] } }, state, null).warnings;
    assert.ok(w.some((x) => x.includes('"p1" oyuncu')));
    assert.ok(w.some((x) => x.includes('"guard" patrol duraklarında geçerli x/y yok')));
    assert.ok(!w.some((x) => x.includes('"dog"')));
  });
});

describe('v4.41 köprüde devriye', () => {
  test('her yeni oyuncu turunda sıradaki durak; rota verildiği tur ve ara cevaplarda yürümez; sona gelince başa döner', async () => {
    const b = await startBridge({ state: scene() });
    try {
      let st = await b.gmReply(turn({ tacticalMapPatch: { tokens: [{ id: 'guard', patrol: ROUTE }] } }));
      assert.deepEqual([guardOf(st).x, guardOf(st).y], [90, 30], 'rota verildiği tur yerinde');
      assert.equal(guardOf(st).patrolNext, 0);

      st = await b.gmReply(turn());
      assert.deepEqual([guardOf(st).x, guardOf(st).y, guardOf(st).facing], [70, 20, 207], 'gittiği yöne bakar');
      assert.deepEqual(st.patrolEvents.map((e) => [e.id, e.kind]), [['guard', 'patrol']]);

      st = await b.gmReply({ phase: 'awaiting_roll', pendingRolls: [{ playerId: 'p1', stat: 'agi', dc: 12, reason: 'Tırmanış' }], feedEntries: [{ type: 'narration', text: 'Zar!' }] });
      assert.deepEqual([guardOf(st).x, guardOf(st).y], [70, 20], 'zar bekleyen ara cevapta yürümez');

      assert.equal((await b.roll(st.pendingRolls[0].id, 'p1')).status, 200);
      st = await b.gmReply(turn());
      assert.deepEqual([guardOf(st).x, guardOf(st).y, guardOf(st).facing], [70, 50, 90], 'durağın kendi yönü');

      st = await b.gmReply(turn());
      assert.deepEqual([guardOf(st).x, guardOf(st).y, guardOf(st).facing], [70, 20, 270], 'başa döndü');

      const pkt = (await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p1', playerName: 'Bora', text: 'Bekliyorum.' }] }), b.latestInbox());
      assert.equal(pkt.patrolEvents[0].id, 'guard', 'GM pakette görür');
    } finally {
      await b.stop();
    }
  });

  test('GM jetonu elle taşırsa o tur yürümez; çatışmada devriye durur; patrol: null rotayı kaldırır', async () => {
    const b = await startBridge({ state: scene({ guard: { patrol: ROUTE, patrolNext: 0 } }), dice: [10] });
    try {
      let st = await b.gmReply(turn({ tacticalMapPatch: { tokenMoves: { guard: { x: 80, y: 40 } } } }));
      assert.deepEqual([guardOf(st).x, guardOf(st).y], [80, 40]);
      st = await b.gmReply(turn({ combatPatch: { active: true, enemies: [{ id: 'guard', name: 'Nöbetçi', ctrl: 12 }] } }));
      assert.deepEqual([guardOf(st).x, guardOf(st).y], [80, 40], 'çatışmada köprü yürütmez');
      st = await b.gmReply(turn({ combatPatch: { active: false }, tacticalMapPatch: { tokens: [{ id: 'guard', patrol: null }] } }));
      assert.equal(guardOf(st).patrol, undefined);
      st = await b.gmReply(turn());
      assert.deepEqual([guardOf(st).x, guardOf(st).y], [80, 40]);
    } finally {
      await b.stop();
    }
  });

  test('gizlilikte devriye oyuncuyu konisine alır: zar, fark edilince keşif durur; nöbetçi gördüğü yere yürür; alert: false rotaya döndürür', async () => {
    // Bora (55,13): nöbetçi (70,20)'ye varınca 207° yönle ona bakar. Zar 1 → fark edildi.
    const b = await startBridge({ state: scene({ stealth: true, p1: { x: 55, y: 13 }, guard: { patrol: ROUTE, patrolNext: 0 } }), env: { YD_TEST_DICE: '1' } });
    try {
      let st = await b.gmReply(turn());
      const g = guardOf(st);
      assert.deepEqual([g.x, g.y], [70, 20]);
      assert.deepEqual(g.alert, { x: 55, y: 13, by: 'Bora' });
      assert.match(st.feed.find((e) => e.speaker === '🤫 GİZLİLİK').text, /Bora devriye geçerken Nöbetçi görüşünde kaldı: .*FARK EDİLDİ!/);
      assert.match(st.exploreHalt.reason, /Bora fark edildi \(Nöbetçi\)/);
      assert.deepEqual(st.patrolEvents[0].spotted, ['Bora']);
      assert.equal(st.patrolEvents[0].checks[0].playerId, 'p1');
      assert.ok(!st.feed.some((e) => /Deniz/.test(e.text || '')), 'görüşte olmayan oyuncuya zar atılmaz');

      st = await b.gmReply(turn());
      const inv = guardOf(st);
      assert.equal(st.patrolEvents[0].kind, 'investigate');
      const left = Math.hypot(inv.x - 55, inv.y - 13);
      assert.ok(left > 4 && left < 6.5, `gördüğü yerin birkaç adım önünde durdu (${left.toFixed(1)})`);
      assert.equal(inv.facing, 205, 'oraya bakıyor');
      assert.equal(inv.patrolNext, 1, 'rota yerinde bekliyor');

      st = await b.gmReply(turn({ tacticalMapPatch: { tokens: [{ id: 'guard', alert: false }] } }));
      assert.equal(guardOf(st).alert, undefined);
      assert.deepEqual([guardOf(st).x, guardOf(st).y], [70, 50], 'aynı tur rotada kaldığı duraktan devam');
      st = await b.gmReply(turn());
      assert.deepEqual([guardOf(st).x, guardOf(st).y], [70, 20]);
    } finally {
      await b.stop();
    }
  });
});
