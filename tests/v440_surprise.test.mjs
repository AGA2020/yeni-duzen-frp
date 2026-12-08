// v4.40 — Keşiften çatışmaya geçiş: gizlilik sahnesinde pusu ya da ilk hamle düşmanda (combatPatch.surprise).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { applySurpriseOrder, resolveSurprise, stealthOutcome } from '../bridge/server/battle.mjs';
import { checkReply } from '../bridge/reply-check.mjs';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

const GUARD = { id: 'guard', label: 'Nöbetçi', side: 'enemy', x: 90, y: 30, facing: 180, cone: 20 };
const VAN = { id: 'van', label: 'Paslı Minibüs', kind: 'vehicle', cover: 'half', x: 80, y: 30, w: 4, h: 16 };
const ENEMIES = [{ id: 'guard', name: 'Nöbetçi', ctrl: 12 }, { id: 'dog', name: 'Bekçi Köpeği', ctrl: 12 }];

function scene({ stealth = true, props = [] } = {}) {
  const stats = { str: 12, agi: 12, end: 12, int: 12, cha: 10, ctrl: 12 };
  return baseState({
    phase: 'playing',
    turnNumber: 7,
    players: {
      p1: makePlayer('p1', 'Bora', { archetypeId: 'veteran', stats, hp: 12, maxHp: 12, willpower: 10 }),
      p2: makePlayer('p2', 'Deniz', { archetypeId: 'veteran', stats, hp: 12, maxHp: 12, willpower: 10 })
    },
    tacticalMap: {
      title: 'Avlu',
      stealth,
      props,
      zones: [],
      tokens: [{ id: 'p1', label: 'Bora', side: 'player', x: 60, y: 30 }, { id: 'p2', label: 'Deniz', side: 'player', x: 60, y: 55 }, GUARD]
    }
  });
}

const startCombat = (extra = {}) => ({ phase: 'playing', turnNumber: 8, feedEntries: [{ type: 'narration', text: 'Çatışma!' }], combatPatch: { active: true, enemies: ENEMIES, ...extra } });

describe('v4.40 sürpriz kuralları', () => {
  test('gizlilik sahnesinde: kimse fark edilmediyse pusu, fark edilen varsa ilk hamle düşmanda; GM yazdıysa o', () => {
    assert.deepEqual(resolveSurprise({}, { stealth: true, spotted: [] }), { side: 'players', auto: true, reason: 'kimse fark edilmeden saldırdınız' });
    assert.deepEqual(resolveSurprise({}, { stealth: true, spotted: ['Deniz'] }), { side: 'enemies', auto: true, reason: 'Deniz fark edildi' });
    assert.equal(resolveSurprise({}, { stealth: false, spotted: [] }), null, 'gizlilik sahnesi değilse sürpriz yok');
    assert.equal(resolveSurprise({ surprise: 'none' }, { stealth: true, spotted: [] }), null);
    assert.deepEqual(resolveSurprise({ surprise: 'enemies' }, { stealth: false, spotted: [] }), { side: 'enemies', auto: false }, 'düşman pususu her sahnede yazılabilir');
    assert.equal(resolveSurprise({ surprise: 'bogus' }, { stealth: false, spotted: [] }), null);
  });

  test('sıra: sürprizi yapan taraf önce, kendi zar sırasını korur; pusuda düşmanlar gafil', () => {
    const order = [
      { id: 'e1', side: 'enemy', total: 20 },
      { id: 'p1', side: 'ally', total: 15 },
      { id: 'e2', side: 'enemy', total: 10 },
      { id: 'p2', side: 'ally', total: 5 }
    ];
    const ambush = applySurpriseOrder(order, 'players');
    assert.deepEqual(ambush.map((a) => a.id), ['p1', 'p2', 'e1', 'e2']);
    assert.deepEqual(ambush.map((a) => Boolean(a.surprised)), [false, false, true, true]);
    const caught = applySurpriseOrder(order, 'enemies');
    assert.deepEqual(caught.map((a) => a.id), ['e1', 'e2', 'p1', 'p2']);
    assert.ok(caught.every((a) => !a.surprised), 'ilk hamle düşmanda: ekip yine hareket eder');
    assert.equal(order[0].surprised, undefined, 'asıl sıra değişmez');
  });

  test('fark edilenler turun keşif kayıtlarından okunur', () => {
    const state = scene();
    state.exploreMoves = [{ playerId: 'p1', name: 'Bora', spotted: true }, { playerId: 'p2', name: 'Deniz' }, { playerId: 'p1', name: 'Bora', spotted: true }];
    assert.deepEqual(stealthOutcome(state), { stealth: true, spotted: ['Bora'] });
  });

  test('reply-check: geçersiz değer ve süren çatışmada surprise uyarılır', () => {
    const fresh = scene();
    assert.ok(checkReply({ combatPatch: { active: true, enemies: ENEMIES, surprise: 'ambush' } }, fresh, null).warnings.some((w) => w.includes('"ambush" geçersiz')));
    assert.ok(!checkReply({ combatPatch: { active: true, enemies: ENEMIES, surprise: 'players' } }, fresh, null).warnings.some((w) => w.includes('surprise')));
    const fighting = scene();
    fighting.combat = { active: true, round: 2, enemies: [], order: [] };
    assert.ok(checkReply({ combatPatch: { surprise: 'players' } }, fighting, null).warnings.some((w) => w.includes('yalnız çatışmayı açan cevapta')));
  });
});

describe('v4.40 köprüde keşiften çatışmaya', () => {
  test('pusu: gizlilikte kimse fark edilmedi → düşmanlar 💤, ekip önce; GM 1. raundu çözünce sıra normale döner', async () => {
    const b = await startBridge({ state: scene(), dice: [3, 4, 18, 17] });
    try {
      const st = await b.gmReply(startCombat());
      assert.equal(st.combat.surprise.side, 'players');
      assert.equal(st.combat.surprise.reason, 'kimse fark edilmeden saldırdınız');
      assert.deepEqual(st.combat.order.map((a) => a.side), ['ally', 'ally', 'enemy', 'enemy'], 'düşmanlar zarı yüksek atsa da sona');
      assert.ok(st.combat.order.filter((a) => a.side === 'enemy').every((a) => a.surprised));
      assert.ok(st.feed.some((e) => e.speaker === '🗡️ PUSU' && /gafil avlandı \(kimse fark edilmeden saldırdınız\)/.test(e.text)));
      assert.ok(st.feed.some((e) => /İNİSİYATİF/.test(e.speaker) && /💤/.test(e.text)));

      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p1', playerName: 'Bora', text: 'Nöbetçiyi arkadan yakalıyorum.' }] });
      const pkt = b.latestInbox();
      assert.equal(pkt.combat.surprise.side, 'players', 'GM 1. raundu çözerken sürprizi görür');
      assert.ok(pkt.gmNotes.some((n) => /sürprizi "players" saydı/.test(n.text)));

      const after = await b.gmReply({ phase: 'playing', feedEntries: [{ type: 'narration', text: 'Nöbetçi yere serildi.' }] });
      assert.equal(after.combat.surprise, undefined, '2. raunt sürprizsiz');
      assert.ok(after.combat.order.every((a) => !a.surprised));
      assert.equal(after.combat.round, 2);
    } finally {
      await b.stop();
    }
  });

  test('ilk hamle düşmanda: o tur biri fark edildiyse düşmanlar önce gelir', async () => {
    // zar 1: Deniz nöbetçinin görüşünde fark edilir; inisiyatif zarları da 1 (eşitlik bozma rastgele değil, sabit)
    const b = await startBridge({ state: scene(), env: { YD_TEST_DICE: '1' } });
    try {
      const walk = await b.post('/api/explore-move', { playerId: 'p1', x: 75, y: 30 });
      assert.equal(walk.json.move.spotted, true);
      const st = await b.gmReply(startCombat());
      assert.equal(st.combat.surprise.side, 'enemies');
      assert.equal(st.combat.surprise.reason, 'Bora fark edildi');
      assert.deepEqual(st.combat.order.map((a) => a.side), ['enemy', 'enemy', 'ally', 'ally']);
      assert.ok(st.combat.order.every((a) => !a.surprised));
      assert.ok(st.feed.some((e) => e.speaker === '⚠️ İLK HAMLE DÜŞMANDA' && /Bora fark edildi/.test(e.text)));
    } finally {
      await b.stop();
    }
  });

  test('GM\'in yazdığı geçerli: gizlilikte surprise "none" sürprizsiz, gizlilik dışı "enemies" uygulanır', async () => {
    const b = await startBridge({ state: scene(), dice: [10] });
    try {
      const st = await b.gmReply(startCombat({ surprise: 'none' }));
      assert.equal(st.combat.surprise, undefined);
      assert.ok(!st.feed.some((e) => e.speaker === '🗡️ PUSU'));
    } finally {
      await b.stop();
    }
    const b2 = await startBridge({ state: scene({ stealth: false }), dice: [18, 17, 3, 4] });
    try {
      const plain = await b2.gmReply(startCombat());
      assert.equal(plain.combat.surprise, undefined, 'gizlilik sahnesi değilse köprü sürpriz seçmez');
    } finally {
      await b2.stop();
    }
  });

  test('sürpriz raunttan sonra açılış zarlarının sırası geri gelir', async () => {
    const b = await startBridge({ state: scene(), dice: [3, 4, 18, 17] });
    try {
      const st = await b.gmReply(startCombat());
      assert.deepEqual(st.combat.order.map((a) => a.id), ['p2', 'p1', 'guard', 'dog']);
      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p1', text: 'Mevzimi koruyorum.' }] });
      const after = await b.gmReply({ phase: 'playing', feedEntries: [{ type: 'narration', text: 'Devam.' }] });
      assert.deepEqual(after.combat.order.map((a) => a.id), ['guard', 'dog', 'p2', 'p1'], 'zar sırası');
      assert.equal(after.combat.surprise, undefined);
    } finally {
      await b.stop();
    }
  });

  test('keşif kaydında yarım siperin adı GM\'e gider (checks[].cover)', async () => {
    const b = await startBridge({ state: scene({ props: [VAN] }), env: { YD_TEST_DICE: '15' } });
    try {
      await b.post('/api/explore-move', { playerId: 'p1', x: 74, y: 30 });
      const st = await b.state();
      assert.equal(st.exploreMoves[0].checks[0].cover, 'Paslı Minibüs');
    } finally {
      await b.stop();
    }
  });
});
