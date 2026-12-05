// v4.47 — Kapılar: kapalı kapı görüşü ve geçişi keser; oyuncu yanındaysa açar/kapatır, kilidi anahtarla açar
// ya da kurcalar (başarısızsa ses); nöbetçi yolundaki kapıyı açıp açık bırakır; kilit sırları tarayıcıya gitmez.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { closedDoorsAlong, doorVerb, resolveCommittedMove, sightBetween } from '../docs/items.js';
import { normalizeDoor } from '../bridge/server/battle.mjs';
import { applyDoor } from '../bridge/server/doors.mjs';
import { advancePatrols } from '../bridge/server/patrol.mjs';
import { applyInteract, applyTriggersPatch } from '../bridge/server/triggers.mjs';
import { browserState } from '../bridge/server/http.mjs';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

const DOOR = { id: 'door', label: 'Arka Kapı', kind: 'door', x: 50, y: 30, w: 2, h: 8 };
const GUARD = { id: 'guard', label: 'Nöbetçi', side: 'enemy', x: 60, y: 30, facing: 180, cone: 14 };

function scene({ door = {}, p1 = { x: 47, y: 30 }, tokens = [], map = {}, inventory = [] } = {}) {
  const stats = { str: 12, agi: 12, end: 12, int: 12, cha: 10, ctrl: 12 };
  return baseState({
    phase: 'playing',
    turnNumber: 7,
    players: { p1: makePlayer('p1', 'Bora', { archetypeId: 'veteran', stats, hp: 12, maxHp: 12, willpower: 10, inventory }) },
    tacticalMap: { title: 'Depo', props: [{ ...DOOR, ...door }], zones: [], tokens: [{ id: 'p1', label: 'Bora', side: 'player', ...p1 }, ...tokens.map((t) => ({ ...t }))], ...map }
  });
}
const doorOf = (st) => st.tacticalMap.props.find((p) => p.id === 'door');

describe('v4.47 kapı kuralları', () => {
  test('kapalı kapı görüşü ve geçişi keser; açık kapı kesmez', () => {
    const tm = { props: [DOOR] };
    assert.equal(sightBetween(tm, { x: 40, y: 30 }, { x: 60, y: 30 })?.block, 'full');
    // v4.49: tek başına kapının etrafından dolaşılır; duvardaki kapı yolu keser
    const walls = [{ id: 'wn', label: 'Duvar', kind: 'wall', x: 50, y: 13, w: 2, h: 26 }, { id: 'ws', label: 'Duvar', kind: 'wall', x: 50, y: 50, w: 2, h: 32 }];
    const stop = resolveCommittedMove({ from: { x: 40, y: 30 }, to: { x: 60, y: 30 }, budgetM: 50, props: [DOOR, ...walls] });
    assert.ok(stop.x < 49, `kapının önünde durdu (${stop.x})`);
    assert.equal(stop.blockedBy, 'Arka Kapı');
    const open = { ...DOOR, open: true };
    assert.equal(sightBetween({ props: [open] }, { x: 40, y: 30 }, { x: 60, y: 30 }), null);
    assert.equal(resolveCommittedMove({ from: { x: 40, y: 30 }, to: { x: 60, y: 30 }, budgetM: 50, props: [open, ...walls] }).x, 60);
    assert.deepEqual(closedDoorsAlong([DOOR], { x: 40, y: 10 }, { x: 60, y: 10 }), [], 'yanından geçen yol takılmaz');
  });

  test('fiil: Aç / Kapat / Kilidi Kurcala', () => {
    assert.equal(doorVerb(DOOR), 'Aç');
    assert.equal(doorVerb({ ...DOOR, open: true }), 'Kapat');
    assert.equal(doorVerb({ ...DOOR, locked: true }), 'Kilidi Kurcala');
  });

  test('GM yaması yazmadığı alanı korur: oyuncunun açtığı kapı kapanmaz', () => {
    const prev = { ...DOOR, open: true, locked: undefined, key: 'Depo Anahtarı', lockDc: 16 };
    assert.deepEqual(normalizeDoor({ id: 'door', label: 'Arka Kapı' }, prev), { open: true, locked: undefined, creaky: undefined, lockStat: undefined, key: 'Depo Anahtarı', lockDc: 16 });
    const closed = normalizeDoor({ open: false, locked: true, lockDc: 99, lockStat: 'int' }, prev);
    assert.deepEqual([closed.open, closed.locked, closed.lockDc, closed.lockStat], [undefined, true, 30, 'int']);
  });

  test('aç / kapat: yakında olmalı; kapı aralığında biri varken kapanmaz; masaya ve pakete düşer', () => {
    const far = scene({ p1: { x: 30, y: 30 } });
    assert.match(applyDoor(far, 'p1', 'door').error, /Önce kapıya yürü/);
    const s = scene({ tokens: [{ ...GUARD, x: 70 }] });
    assert.equal(applyDoor(s, 'p1', 'door').action, 'open');
    assert.equal(doorOf(s).open, true);
    assert.equal(s.feed.at(-1).speaker, '🚪 KAPI');
    s.tacticalMap.tokens.find((t) => t.id === 'guard').x = 50;
    assert.match(applyDoor(s, 'p1', 'door').error, /aralığında Nöbetçi var/);
    s.tacticalMap.tokens.find((t) => t.id === 'guard').x = 70;
    assert.equal(applyDoor(s, 'p1', 'door').action, 'close');
    assert.equal(doorOf(s).open, undefined);
    assert.deepEqual(s.doorEvents.map((e) => e.action), ['open', 'close']);
    s.combat = { active: true };
    assert.match(applyDoor(s, 'p1', 'door').error, /çatışma/i);
  });

  test('kilitli kapı: anahtarı taşıyan zarsız açar', () => {
    const s = scene({ door: { locked: true, key: 'depo anahtarı' }, inventory: [{ id: 'k1', name: 'Depo Anahtarı', type: 'tool' }] });
    const r = applyDoor(s, 'p1', 'door');
    assert.equal(r.action, 'unlock');
    assert.equal(r.roll, undefined);
    assert.deepEqual([doorOf(s).open, doorOf(s).locked], [true, undefined]);
    assert.equal(s.feed.at(-1).speaker, '🔑 KAPI');
  });

  test('kapıdaki GM tetikleyicisi kapı işinden sonra ateşlenir', () => {
    const s = scene();
    applyTriggersPatch(s, { add: [{ id: 'smell', kind: 'interact', target: 'door', verb: 'Bak', reveal: 'İçeriden yanık kokusu geliyor.' }] });
    const r = applyInteract(s, 'p1', 'door');
    assert.equal(r.ok, true);
    assert.equal(r.door.action, 'open');
    assert.equal(r.events.length, 1);
    assert.ok(s.feed.some((e) => /yanık kokusu/.test(e.text)));
  });

  test('nöbetçi yolundaki kapalı (kilitli de) kapıyı açar, açık bırakır; olay kaydına düşer', () => {
    const s = scene({ door: { locked: true }, p1: { x: 10, y: 10 }, tokens: [{ ...GUARD, patrol: [{ x: 35, y: 30 }] }] });
    const ev = advancePatrols(s)[0];
    assert.deepEqual(ev.doors, ['Arka Kapı']);
    assert.equal(ev.to.x, 35, 'kapıdan geçti');
    assert.deepEqual([doorOf(s).open, doorOf(s).locked], [true, undefined]);
  });

  test('tarayıcı kilidin zorluğunu ve anahtarı görmez, kilitli olduğunu görür', () => {
    const s = scene({ door: { locked: true, lockDc: 18, key: 'Depo Anahtarı', lockStat: 'int' } });
    const d = browserState(s).tacticalMap.props.find((p) => p.id === 'door');
    assert.equal(d.locked, true);
    assert.deepEqual([d.lockDc, d.key, d.lockStat], [undefined, undefined, undefined]);
    assert.equal(doorOf(s).lockDc, 18, 'köprüde kalır');
  });
});

describe('v4.47 köprüde kapılar', () => {
  test('kilit kurcalama başarısız: ses nöbetçiyi çeker, aynı tur ikinci deneme yok, kapı kilitli kalır', async () => {
    const b = await startBridge({ state: scene({ door: { locked: true }, tokens: [{ ...GUARD, x: 62 }] }), env: { YD_TEST_DICE: '1' } });
    try {
      const res = await b.post('/api/interact', { playerId: 'p1', target: 'door' });
      assert.equal(res.status, 200);
      assert.equal(res.json.door.action, 'pick_failed');
      const disk = b.diskState();
      assert.equal(doorOf(disk).locked, true);
      assert.equal(disk.tacticalMap.tokens.find((t) => t.id === 'guard').alert?.noise, true);
      assert.equal(disk.noiseEvents[0].kind, 'door');
      assert.equal(res.json.state.doorPicks, undefined, 'deneme sayacı tarayıcıya gitmez');
      await new Promise((r) => setTimeout(r, 450));
      const again = await b.post('/api/interact', { playerId: 'p1', target: 'door' });
      assert.match(again.json.error, /zaten denedin/);
      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p1', playerName: 'Bora', text: 'Kilidi kurcalıyorum.' }] });
      assert.equal(b.latestInbox().doorEvents[0].action, 'pick_failed', 'GM pakette görür');
    } finally {
      await b.stop();
    }
  });

  test('kilit açılır, kapı açılınca arkasındaki nöbetçi görebilir: gizlilik zarı atılır', async () => {
    // zar 20: kurcalama başarılı; zar 1: kapının ardındaki nöbetçiye karşı gizlilik başarısız
    const b = await startBridge({ state: scene({ door: { locked: true }, tokens: [GUARD], map: { stealth: true } }), env: { YD_TEST_DICE: '20,1' } });
    try {
      const res = await b.post('/api/interact', { playerId: 'p1', target: 'door' });
      assert.equal(res.json.door.action, 'pick');
      assert.equal(res.json.door.checks[0].success, false);
      const disk = b.diskState();
      assert.equal(doorOf(disk).open, true);
      assert.ok(disk.exploreHalt, 'fark edildi, keşif durdu');
      assert.ok(disk.feed.some((e) => e.speaker === '🤫 GİZLİLİK'));
    } finally {
      await b.stop();
    }
  });
});
