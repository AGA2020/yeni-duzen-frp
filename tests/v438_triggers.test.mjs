// v4.38 — Tetikleyiciler, etkileşim ve gizlilik zarı: GM'in kurduğu bölge/etkileşim olaylarını köprü
// keşifte anında işletir; tetikleyiciler tarayıcıya gitmez; gizlilik sahnesinde fark edilen oyuncu durur.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { distanceToTacticalTarget, exploreBlockReason, pathPoints, tacticalHazardsAlong } from '../docs/items.js';
import { browserState } from '../bridge/server/http.mjs';
import { applyTriggersPatch, normalizeTrigger, resetTurnTriggers } from '../bridge/server/triggers.mjs';
import { checkReply } from '../bridge/reply-check.mjs';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

const LOCKER = { id: 'locker', label: 'Paslı Dolap', kind: 'obstacle', x: 60, y: 20, w: 6, h: 4 };
const SCAN = { id: 'drone_scan', label: 'Dron Tarama Işığı', kind: 'danger', x: 52, y: 49, r: 8, dc: 15 };
const GUARD = { id: 'guard', label: 'Devriye', side: 'enemy', x: 90, y: 30, facing: 180, cone: 20, inspect: { threat: 'high' } };

function walker(id, name, extra = {}) {
  return makePlayer(id, name, {
    archetypeId: 'veteran',
    stats: { str: 12, agi: 12, end: 12, int: 14, cha: 10, ctrl: 12 },
    hp: 12,
    maxHp: 12,
    willpower: 10,
    ...extra
  });
}

function scene(extraMap = {}, extra = {}) {
  return baseState({
    phase: 'playing',
    turnNumber: 5,
    players: { p1: walker('p1', 'Bora'), p2: walker('p2', 'Deniz') },
    tacticalMap: {
      title: 'Depo',
      props: [LOCKER],
      zones: [SCAN],
      tokens: [{ id: 'p1', label: 'Bora', side: 'player', x: 10, y: 20 }, { id: 'p2', label: 'Deniz', side: 'player', x: 10, y: 50 }, GUARD],
      ...extraMap
    },
    ...extra
  });
}

const TRAP = { id: 'tel', kind: 'zone', x: 40, y: 20, r: 4, reveal: 'Ayağının altında bir tel gerildi.', roll: { stat: 'agi', dc: 13 }, successText: 'Son anda geri çekildin.', failText: 'Tel koptu, siren!', halt: 'fail', haltReason: 'alarm çaldı', note: 'GİZLİ: 2 tur sonra devriye gelir.' };
const OPEN = { id: 'kasa', kind: 'interact', target: 'locker', verb: 'Kilidi Kurcala', roll: { stat: 'int', dc: 14 }, successText: 'Kilit açıldı.', failText: 'Kilit direndi.', note: 'GİZLİ: içinde iki şarjör.' };

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

describe('v4.38 tetikleyici kuralları', () => {
  test('yol örnekleri varışı içerir, yoldaki tehlike alanı yakalanır; erişim mesafesi kutu kenarına ölçülür', () => {
    const pts = pathPoints({ x: 0, y: 0 }, { x: 9, y: 0 });
    assert.equal(pts.length, 3);
    assert.deepEqual(pts.at(-1), { x: 9, y: 0 });
    const tm = scene().tacticalMap;
    assert.deepEqual(tacticalHazardsAlong(tm, { x: 30, y: 49 }, { x: 75, y: 49 }).zones, ['Dron Tarama Işığı'], 'içinden geçmek de sayılır');
    assert.equal(distanceToTacticalTarget(tm, 'locker', { x: 60, y: 25 }), 3, 'dolabın alt kenarına 3 birim');
    assert.equal(distanceToTacticalTarget(tm, 'locker', { x: 60, y: 20 }), 0);
    assert.equal(distanceToTacticalTarget(tm, 'yok', { x: 0, y: 0 }), null);
  });

  test('normalizeTrigger geçersizi eler, alanları sınırlar; patch kurar/kaldırır, etkileşim aynası yalnız hedef+fiil taşır', () => {
    assert.equal(normalizeTrigger({ id: 'x', kind: 'zone', x: 10 }), null, 'bölge r olmadan geçersiz');
    assert.equal(normalizeTrigger({ id: 'x', kind: 'interact' }), null, 'etkileşim hedefsiz geçersiz');
    assert.equal(normalizeTrigger({ id: 'x', kind: 'zone', x: 1, y: 1, r: 3, roll: { stat: 'luck', dc: 10 } }).roll, undefined);
    const state = scene();
    const problems = applyTriggersPatch(state, { add: [TRAP, OPEN, { id: 'hayalet', kind: 'interact', target: 'nope', verb: 'Aç' }] });
    assert.equal(state.gmTriggers.length, 3);
    assert.ok(problems.some((p) => p.includes('"nope" krokide yok')));
    assert.deepEqual(state.tacticalMap.interactables, [{ target: 'locker', verb: 'Kilidi Kurcala' }, { target: 'nope', verb: 'Aç' }]);
    applyTriggersPatch(state, { remove: ['hayalet'] });
    assert.deepEqual(state.tacticalMap.interactables, [{ target: 'locker', verb: 'Kilidi Kurcala' }]);
  });

  test('tetikleyiciler tarayıcıya giden durumda yok; kroki aynasında gizli not/sonuç yok', () => {
    const state = scene();
    applyTriggersPatch(state, { add: [TRAP, OPEN] });
    state.gmTriggerEvents = [{ id: 'tel', note: 'GİZLİ' }];
    const out = browserState(state);
    assert.equal(out.gmTriggers, undefined);
    assert.equal(out.gmTriggerEvents, undefined);
    assert.doesNotMatch(JSON.stringify(out), /GİZLİ|Tel koptu|Kilit açıldı/);
  });

  test('keşif durdurması herkese sebebini söyler; GM cevabı sonrası temizlenir, harcanan tek seferlik tetikleyici kalkar', () => {
    const state = scene();
    applyTriggersPatch(state, { add: [TRAP, { ...OPEN, id: 'tekrar', once: false }] });
    state.exploreHalt = { turn: 5, by: 'Bora', reason: 'alarm çaldı' };
    assert.match(exploreBlockReason(state, 'p2').reason, /Keşif durdu: alarm çaldı/);
    state.gmTriggers[0].fired = true;
    state.gmTriggers[1].firedBy = ['p1'];
    resetTurnTriggers(state);
    assert.equal(state.exploreHalt, null);
    assert.deepEqual(state.gmTriggers.map((t) => t.id), ['tekrar']);
    assert.deepEqual(state.gmTriggers[0].firedBy, [], 'tekrar ateşlenebilir tetikleyici yeni turda açılır');
  });

  test('reply-check geçersiz tetikleyiciyi ve krokide olmayan etkileşim hedefini uyarır', () => {
    const state = scene();
    const { warnings } = checkReply({ triggersPatch: { add: [{ id: 'a', kind: 'zone' }, { id: 'b', kind: 'interact', target: 'yok', verb: 'Aç' }, OPEN] } }, state, null);
    assert.ok(warnings.some((w) => w.includes('"a" geçersiz')));
    assert.ok(warnings.some((w) => w.includes('"yok" krokide yok')));
    assert.ok(!warnings.some((w) => w.includes('"kasa"')));
  });
});

describe('v4.38 köprüde tetikleyiciler ve gizlilik (YD_TEST_DICE ile)', () => {
  test('bölge tetikleyicisi yolda ateşlenir: metin + pasif zar masaya, başarısızlıkta keşif durur; GM paketine gizli not gider', async () => {
    // zar: tel tuzağı ÇEV 2 + 1 = 3 < 13 → başarısız
    const b = await startBridge({ state: scene(), env: { YD_TEST_DICE: '2' } });
    try {
      await b.post('/api/turn', { eventType: 'gm_test_fixture' });
      await b.gmReply({ phase: 'playing', turnNumber: 5, feedEntries: [{ type: 'narration', text: 'Depoya girdiniz.' }], triggersPatch: { add: [TRAP, OPEN] } });
      const before = await b.state();
      assert.equal(before.gmTriggers, undefined, 'tetikleyiciler tarayıcı durumunda yok');
      assert.deepEqual(before.tacticalMap.interactables, [{ target: 'locker', verb: 'Kilidi Kurcala' }]);

      const walk = await b.post('/api/explore-move', { playerId: 'p1', x: 50, y: 20 });
      assert.equal(walk.status, 200);
      assert.equal(walk.json.move.events.length, 1);
      assert.equal(walk.json.move.events[0].roll.success, false);
      assert.equal(walk.json.move.events[0].halted, true);
      const st = await b.state();
      const line = st.feed.find((e) => e.speaker === '⚡ SAHNE OLAYI');
      assert.match(line.text, /tel gerildi/);
      assert.match(line.text, /❌ BAŞARISIZ/);
      assert.match(line.text, /Tel koptu, siren!/);
      assert.doesNotMatch(JSON.stringify(st), /GİZLİ/, 'GM notu oyunculara sızmaz');
      assert.equal(st.exploreHalt.reason, 'alarm çaldı');

      await wait(300);
      const blocked = await b.post('/api/explore-move', { playerId: 'p2', x: 20, y: 50 });
      assert.equal(blocked.status, 409, 'keşif herkes için durdu');
      assert.match(blocked.json.error, /alarm çaldı/);

      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p1', playerName: 'Bora', text: 'Saklanıyorum.' }] });
      const pkt = b.latestInbox();
      assert.equal(pkt.triggerEvents[0].id, 'tel');
      assert.equal(pkt.triggerEvents[0].note, 'GİZLİ: 2 tur sonra devriye gelir.');
      assert.equal(pkt.exploreHalt.reason, 'alarm çaldı');
      assert.ok(pkt.triggerChanges.upsert.some((t) => t.id === 'kasa'));

      const after = await b.gmReply({ phase: 'playing', feedEntries: [{ type: 'narration', text: 'Siren susmuyor.' }] });
      assert.equal(after.exploreHalt, null, 'GM cevabıyla keşif yeniden açılır');
      const disk = b.diskState();
      assert.deepEqual(disk.gmTriggers.map((t) => t.id), ['kasa'], 'harcanan tel tuzağı kalktı');
      assert.deepEqual(disk.gmTriggerEvents, []);
    } finally {
      await b.stop();
    }
  });

  test('etkileşim: uzaktan reddedilir, yanından zar + sonuç masaya düşer, tek seferlik düğme kaybolur', async () => {
    // zar: ZEK 13 + 2 = 15 ≥ 14 → başarılı
    const b = await startBridge({ state: scene(), env: { YD_TEST_DICE: '13' } });
    try {
      await b.post('/api/turn', { eventType: 'gm_test_fixture' });
      await b.gmReply({ phase: 'playing', turnNumber: 5, feedEntries: [{ type: 'narration', text: 'Depo.' }], triggersPatch: { add: [OPEN] } });
      const far = await b.post('/api/interact', { playerId: 'p1', target: 'locker' });
      assert.equal(far.status, 409);
      assert.match(far.json.error, /Önce yanına yürü/);
      await b.post('/api/explore-move', { playerId: 'p1', x: 55, y: 20 });
      await wait(450);
      const ok = await b.post('/api/interact', { playerId: 'p1', target: 'locker' });
      assert.equal(ok.status, 200);
      assert.equal(ok.json.events[0].roll.success, true);
      const st = await b.state();
      const line = st.feed.find((e) => e.speaker === '✋ KİLİDİ KURCALA');
      assert.match(line.text, /✅ BAŞARILI/);
      assert.match(line.text, /Kilit açıldı\./);
      assert.equal(st.tacticalMap.interactables, undefined, 'tek seferlik etkileşim harcandı');
      await wait(450);
      const again = await b.post('/api/interact', { playerId: 'p1', target: 'locker' });
      assert.match(again.json.error, /etkileşilecek bir şey yok/);
    } finally {
      await b.stop();
    }
  });

  test('gizlilik sahnesi: tarama ışığına giren oyuncuya ÇEV zarı; başarısızsa girdiği yerde durur ve keşif durur', async () => {
    // zar: ÇEV 4 + 1 = 5 < 15 → fark edildi
    const b = await startBridge({ state: scene({ stealth: true }), env: { YD_TEST_DICE: '4' } });
    try {
      const walk = await b.post('/api/explore-move', { playerId: 'p2', x: 80, y: 50 });
      assert.equal(walk.status, 200);
      assert.equal(walk.json.move.spotted, true);
      assert.equal(walk.json.move.checks[0].dc, 15, 'alanın kendi zorluğu');
      assert.ok(walk.json.move.x < 52, `ışığın kenarında durdu (${walk.json.move.x})`);
      const st = await b.state();
      assert.equal(st.tacticalMap.tokens.find((t) => t.id === 'p2').x, walk.json.move.x);
      assert.ok(st.feed.some((e) => e.speaker === '🤫 GİZLİLİK' && /FARK EDİLDİ/.test(e.text)));
      assert.match(st.exploreHalt.reason, /Deniz fark edildi \(Dron Tarama Işığı\)/);
      assert.equal(st.exploreMoves[0].spotted, true);
    } finally {
      await b.stop();
    }
  });

  test('gizlilik kapalıyken (kontrol noktası) görüş alanına girmek zar attırmaz', async () => {
    const b = await startBridge({ state: scene(), env: { YD_TEST_DICE: '1' } });
    try {
      const walk = await b.post('/api/explore-move', { playerId: 'p2', x: 80, y: 50 });
      assert.equal(walk.json.move.spotted, false);
      assert.deepEqual(walk.json.move.checks, []);
      assert.equal((await b.state()).exploreHalt ?? null, null);
    } finally {
      await b.stop();
    }
  });
});
