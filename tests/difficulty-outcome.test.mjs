// v4.58: Zorluk kademeleri, kademeli sonuç, kıl payı kararı ve başarısızlığın bedeli.
// 4 Aralık gecesi: 27 zar, %70 başarı, DC'lerin neredeyse hepsi 12–14, ıskalamaların çoğu bedelsiz.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DIFFICULTY_TIERS, canLatePush, difficultyTierOf, rollOutcomeTier, tierForDc } from '../docs/items.js';
import { answeredFailures, replyCarriesCost, trackFailureCost } from '../bridge/server/failure-cost.mjs';
import { balanceHint, recordRoll } from '../bridge/writing-aid.mjs';
import { makePlayer, startTable } from './helpers.mjs';

const NEUTRAL = { str: 10, agi: 10, end: 10, int: 10, cha: 10, ctrl: 10 };
const gmNotes = (b) => {
  const file = path.join(b.dir, 'logs', 'gm_notes.json');
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).map((n) => n.text) : [];
};

test('zorluk kademesi: Türkçe, İngilizce ve noktasız yazımlar; DC → kademe', () => {
  assert.equal(difficultyTierOf('Zor'), 'zor');
  assert.equal(difficultyTierOf('ÖLÜMCÜL'), 'olumcul');
  assert.equal(difficultyTierOf('olumcul'), 'olumcul');
  assert.equal(difficultyTierOf('hard'), 'zor');
  assert.equal(difficultyTierOf('easy'), 'kolay');
  assert.equal(difficultyTierOf('çok zor'), null);
  assert.equal(difficultyTierOf(undefined), null);
  assert.deepEqual([5, 11, 12, 14, 15, 17, 18, 25].map(tierForDc), ['kolay', 'kolay', 'orta', 'orta', 'zor', 'zor', 'olumcul', 'olumcul']);
  assert.equal(tierForDc(0), null);
  assert.equal(DIFFICULTY_TIERS.zor.dc, 16);
});

test('kademeli sonuç: güçlü başarı, kıl payı, ıskalama; ikna ve kırılmada yok', () => {
  const r = (natural, total, dc, success) => ({ natural, total, dc, success });
  assert.equal(rollOutcomeTier(r(20, 20, 25, true)), 'critical');
  assert.equal(rollOutcomeTier(r(1, 3, 5, false)), 'critical_fail');
  assert.equal(rollOutcomeTier(r(15, 18, 13, true)), 'strong');
  assert.equal(rollOutcomeTier(r(12, 17, 13, true)), 'success');
  assert.equal(rollOutcomeTier(r(11, 11, 13, false)), 'near_miss');
  assert.equal(rollOutcomeTier(r(12, 12, 13, false)), 'near_miss');
  assert.equal(rollOutcomeTier(r(10, 10, 13, false)), 'fail');
  assert.equal(rollOutcomeTier({ ...r(12, 12, 0, true), contested: true }), null);
  assert.equal(rollOutcomeTier({ ...r(5, 5, 12, false), kind: 'breaking' }), null);
  assert.equal(rollOutcomeTier({ outOfAmmo: true, success: false }), null);
  assert.equal(rollOutcomeTier(null), null);

  const me = makePlayer('p1', 'Ali', { willpower: 10 });
  const near = { id: 'r1', result: r(12, 12, 13, false) };
  near.result.outcome = 'near_miss';
  assert.equal(canLatePush(near, me), true);
  assert.equal(canLatePush(near, { ...me, willpower: 1 }), false, '2 irade gerekir');
  assert.equal(canLatePush({ ...near, result: { ...near.result, pushWillpower: true } }, me), false, 'zardan önce zorladıysa bir daha olmaz');
  assert.equal(canLatePush({ id: 'r2', result: r(10, 10, 13, false) }, me), false, '3 eksik kıl payı değil');
});

test('denge: DC\'ler dar banda sıkışınca iki yöne açma uyarısı; hedef %60–75', () => {
  const narrow = { turnNumber: 9 };
  for (let i = 0; i < 9; i++) recordRoll(narrow, { dc: [12, 13, 14][i % 3], success: i % 3 !== 0, tier: 'orta' });
  const h = balanceHint(narrow, 9);
  assert.equal(h.level, 'narrow');
  assert.equal(h.minDc, 12);
  assert.match(h.hint, /12–14 arasına sıkışmış.*"kolay".*"ölümcül"/s);

  const easy = { turnNumber: 9 };
  for (let i = 0; i < 10; i++) recordRoll(easy, { dc: [10, 13, 16, 18][i % 4], success: i !== 0 });
  assert.equal(balanceHint(easy, 9).level, 'easy', '%90 başarı fazla rahat (eşik %80)');

  const tough = { turnNumber: 9 };
  for (let i = 0; i < 10; i++) recordRoll(tough, { dc: [10, 13, 16, 18][i % 4], success: i < 4 });
  assert.equal(balanceHint(tough, 9).level, 'hard', '%40 başarı: nefes aldır (eşik %45)');
});

test('ıskalamanın bedeli: bedel getiren cevaplar, bedelsiz ıskalama sayımı ve not aralığı', () => {
  const fail = (id, extra = {}) => ({ id, resolved: true, result: { success: false, outcome: 'fail' }, ...extra });
  assert.equal(answeredFailures([fail('a'), { id: 'b', resolved: true, result: { success: true } }, fail('c', { contested: true }), fail('d', { kind: 'breaking' })]).length, 1);
  assert.equal(answeredFailures([{ id: 'e', resolved: true, result: { success: false, outOfAmmo: true } }]).length, 0, 'boş şarjör zaten bedel');
  assert.equal(answeredFailures(null).length, 0);

  assert.equal(replyCarriesCost({}), false);
  assert.equal(replyCarriesCost({ playerPatches: { p1: { hpDelta: -3 } } }), true);
  assert.equal(replyCarriesCost({ playerPatches: { p1: { hpDelta: 2 } } }), false, 'iyileşme bedel değil');
  assert.equal(replyCarriesCost({ playerPatches: { p1: { stressDelta: 1 } } }), true);
  assert.equal(replyCarriesCost({ playerPatches: { p1: { inventoryRemove: ['medkit'] } } }), true);
  assert.equal(replyCarriesCost({ clockPatch: { tick: { alarm: 1 } } }), true);
  assert.equal(replyCarriesCost({ clockPatch: { add: [{ id: 'x', kind: 'danger', segments: 4 }] } }), true);
  assert.equal(replyCarriesCost({ combatPatch: { enemiesAdd: [{ id: 'e2' }] } }), true);
  assert.equal(replyCarriesCost({ pendingRolls: [{ id: 'd', defense: true }] }), true);

  let memory = null;
  let note = null;
  for (let t = 1; t <= 3; t++) ({ memory, note } = trackFailureCost({ memory, answeredRolls: [fail(`r${t}`)], reply: {}, turn: t }));
  assert.equal(note, null, '3 bedelsiz ıskalama henüz uyarı değil');
  ({ memory, note } = trackFailureCost({ memory, answeredRolls: [fail('r4', { clockOnFail: 'alarm' })], reply: {}, turn: 4 }));
  assert.equal(note, null, 'zara bağlı sayaç bedel sayılır');
  ({ memory, note } = trackFailureCost({ memory, answeredRolls: [fail('r5')], reply: {}, turn: 5 }));
  assert.match(note, /Son 5 başarısız zarın 4 tanesi görünür bir bedel getirmedi/);
  ({ memory, note } = trackFailureCost({ memory, answeredRolls: [fail('r6')], reply: {}, turn: 6 }));
  assert.equal(note, null, 'aynı uyarı hemen tekrarlanmaz');
  assert.equal(memory.recent.length, 6, 'pencere 6 ıskalama');
  ({ memory, note } = trackFailureCost({ memory, answeredRolls: [fail('r7')], reply: {}, turn: 9 }));
  assert.match(note, /Son 6 başarısız zarın/);
  const same = trackFailureCost({ memory, answeredRolls: [], reply: {}, turn: 10 });
  assert.equal(same.memory, memory, 'ıskalama yoksa izleme değişmez');
});

test('köprü: tier DC\'yi doldurur, çelişkide not; kıl payı kararı (Zorla) zarı başarıya çevirir', async () => {
  const ali = makePlayer('p_ali', 'Ali', { stats: NEUTRAL, willpower: 10 });
  const b = await startTable([ali], { dice: [12, 12] });
  try {
    let st = await b.gmReply({
      turnNumber: 2,
      feedEntries: [{ type: 'narration', text: 'Kilitli kapı.' }],
      pendingRolls: [
        { id: 'r1', playerId: 'p_ali', stat: 'int', tier: 'Orta', reason: 'Kilidi kır' },
        { id: 'r2', playerId: 'p_ali', stat: 'int', tier: 'kolay', dc: 16, reason: 'Kamera' }
      ]
    });
    assert.equal(st.pendingRolls[0].dc, 13);
    assert.equal(st.pendingRolls[0].tier, 'orta');
    assert.equal(st.pendingRolls[1].dc, 16, 'GM\'in DC\'si kalır');
    assert.equal(st.pendingRolls[1].tier, 'zor');
    assert.ok(gmNotes(b).some((n) => /tier "Kolay" ama DC 16/.test(n)));

    // d20 12 + 0 = 12, DC 13 → kıl payı; oyuncu kendi attığı için karar bekler
    let r = await b.post('/api/turn', { eventType: 'roll_request', rollId: 'r1', playerId: 'p_ali', offerLatePush: true, players: st.players });
    assert.equal(r.status, 200);
    assert.equal(r.json.awaitingDecision, true);
    assert.equal(r.json.roll.outcome, 'near_miss');
    assert.equal(r.json.state.phase, 'awaiting_roll');
    assert.ok(r.json.state.pendingRolls[0].awaitingDecision);

    // başkası karar veremez; karar beklemeyen zarda karar olmaz
    assert.equal((await b.post('/api/turn', { eventType: 'roll_decision', rollId: 'r1', playerId: 'p_x', push: true, players: st.players })).status, 409);
    assert.equal((await b.post('/api/turn', { eventType: 'roll_decision', rollId: 'r2', playerId: 'p_ali', push: true, players: st.players })).status, 409);

    // ikinci zar: 12 vs 16 → 4 eksik, karar sunulmaz; ama ilk zar karar beklediği için GM'e henüz gitmez
    r = await b.post('/api/turn', { eventType: 'roll_request', rollId: 'r2', playerId: 'p_ali', offerLatePush: true, players: r.json.state.players });
    assert.equal(r.json.roll.outcome, 'fail');
    assert.equal(r.json.waitingMoreRolls, true);
    assert.equal(b.latestInbox()?.eventType === 'roll_result', false);

    r = await b.post('/api/turn', { eventType: 'roll_decision', rollId: 'r1', playerId: 'p_ali', push: true, players: r.json.state.players });
    assert.equal(r.status, 200);
    st = r.json.state;
    const res = st.pendingRolls[0].result;
    assert.equal(res.latePush, true);
    assert.equal(res.total, 14);
    assert.equal(res.success, true);
    assert.equal(res.outcome, 'success');
    assert.equal(st.players.p_ali.willpower, 8);
    assert.equal(st.players.p_ali.stress, 1);
    assert.ok(st.feed.some((e) => /Son anda kendini zorladı: 12 → 14/.test(e.text)));
    const pkt = b.latestInbox();
    assert.equal(pkt.eventType, 'roll_result');
    assert.equal(pkt.resolvedRolls.find((x) => x.id === 'r1').result.latePush, true);
    assert.equal(pkt.resolvedRolls.find((x) => x.id === 'r2').tier, 'zor');
  } finally {
    await b.stop();
  }
});

test('köprü: Bırak yumuşak ıskalamadır; host oyuncu yerine atınca karar beklenmez; bedelsiz ıskalamalara not', async () => {
  const ali = makePlayer('p_ali', 'Ali', { stats: NEUTRAL, willpower: 10 });
  const b = await startTable([ali], { dice: [12, 12, 5, 5, 5, 5] });
  try {
    let st = await b.gmReply({ turnNumber: 2, pendingRolls: [{ id: 'r1', playerId: 'p_ali', stat: 'int', dc: 13, reason: 'Kilit' }] });
    let r = await b.post('/api/turn', { eventType: 'roll_request', rollId: 'r1', playerId: 'p_ali', offerLatePush: true, players: st.players });
    assert.equal(r.json.awaitingDecision, true);
    r = await b.post('/api/turn', { eventType: 'roll_decision', rollId: 'r1', playerId: 'p_ali', push: false, players: r.json.state.players });
    assert.equal(r.status, 200);
    const res = r.json.state.pendingRolls[0].result;
    assert.equal(res.softFail, true);
    assert.equal(res.success, false);
    assert.equal(r.json.state.players.p_ali.willpower, 10, 'bırakan irade harcamaz');
    assert.ok(r.json.state.feed.some((e) => /Bıraktı: kıl payı ıskalama/.test(e.text)));
    assert.equal(b.latestInbox().eventType, 'roll_result');

    // host oyuncu yerine atar (offerLatePush yok): kıl payı da olsa hemen GM'e gider
    st = await b.gmReply({ turnNumber: 3, pendingRolls: [{ id: 'r2', playerId: 'p_ali', stat: 'int', dc: 13, reason: 'Kamera' }] });
    r = await b.roll('r2', 'p_ali', st.players);
    assert.equal(r.json.roll.outcome, 'near_miss');
    assert.equal(r.json.awaitingDecision, undefined);
    assert.equal(b.latestInbox().eventType, 'roll_result');

    // Bedelsiz geçen ıskalamalar: r1, r2 cevapları bedelsiz; iki ıskalama daha → 4 bedelsiz → not
    for (const [turn, id] of [[4, 'r3'], [5, 'r4']]) {
      st = await b.gmReply({ turnNumber: turn, pendingRolls: [{ id, playerId: 'p_ali', stat: 'int', dc: 13, reason: 'Duvar' }] });
      r = await b.roll(id, 'p_ali', st.players);
      assert.equal(r.json.roll.success, false);
    }
    st = await b.gmReply({ turnNumber: 6, feedEntries: [{ type: 'narration', text: 'Hiçbir şey olmadı.' }] });
    assert.ok(gmNotes(b).some((n) => /başarısız zarın 4 tanesi görünür bir bedel getirmedi/.test(n)), gmNotes(b).join('\n'));
    assert.equal(st.failureCost.recent.length, 4);
  } finally {
    await b.stop();
  }
});
