// v4.72: Kamp aşaması (4 Aralık incelemesi 13 + 21 "kampta toparlanma").
import test from 'node:test';
import assert from 'node:assert/strict';
import { CAMP_ACTIVITIES, applyCampActivities, campTag, freezeDangerTicks, openCamp, parseCampTag, stripCampTag, trainBonusFor } from '../docs/camp.js';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

const state = () => ({
  players: {
    a: { id: 'a', name: 'Ada', stress: 3, willpower: 6 },
    b: { id: 'b', name: 'Bora', stress: 1, willpower: 10 },
    c: { id: 'c', name: 'Cem', stress: 0, willpower: 4 },
    d: { id: 'd', name: 'Dila', alive: false, stress: 5 }
  },
  codex: { npcs: [{ id: 'maya', name: 'Maya' }] }
});

test('kamp etiketi: yazılır, ayrıştırılır, hedefler çözülür', () => {
  assert.deepEqual(Object.keys(CAMP_ACTIVITIES), ['dinlen', 'sohbet', 'tamir', 'antrenman', 'ikili']);
  assert.equal(campTag('sohbet', 'Maya'), '[Kamp: Sohbet → Maya]');
  assert.equal(campTag('dinlen', 'yok sayılır'), '[Kamp: Dinlen]');
  assert.equal(campTag('uçmak'), '');
  assert.equal(stripCampTag('Ateşin başına oturuyorum. [Kamp: Dinlen]'), 'Ateşin başına oturuyorum.');

  const s = state();
  assert.equal(parseCampTag('Hiç etiket yok', s), null);
  assert.equal(parseCampTag('[Kamp: Uçmak]', s), null);
  assert.deepEqual(parseCampTag('x [Kamp: sohbet -> maya]', s), { kind: 'sohbet', label: 'Sohbet', targetId: 'maya', targetName: 'Maya' });
  assert.deepEqual(parseCampTag('[Kamp: Sohbet → Yabancı]', s), { kind: 'sohbet', label: 'Sohbet', targetName: 'Yabancı' }, 'kodekste olmayan NPC adıyla kalır');
  assert.deepEqual(parseCampTag('[Kamp: Antrenman → ÇEVİKLİK]', s), { kind: 'antrenman', label: 'Antrenman', targetId: 'agi', targetName: 'ÇEVİKLİK' });
  assert.deepEqual(parseCampTag('[Kamp: İkili sahne → Bora]', s, 'a'), { kind: 'ikili', label: 'İkili sahne', targetId: 'b', targetName: 'Bora' });
  assert.equal(parseCampTag('[Kamp: İkili sahne → Ada]', s, 'a').targetId, undefined, 'kendini seçemez');
  assert.equal(parseCampTag('[Kamp: İkili sahne → Dila]', s, 'a').targetId, undefined, 'ölü seçilmez');
});

test('kamp etkinlikleri: dinlenme, karşılıklı / tek taraflı ikili sahne, antrenman', () => {
  const s = state();
  const { activities, summary } = applyCampActivities(s, [
    { playerId: 'a', text: '[Kamp: İkili sahne → Bora]' },
    { playerId: 'b', text: '[Kamp: İkili sahne → Ada]' },
    { playerId: 'c', text: 'Uyuyorum. [Kamp: Dinlen]' },
    { playerId: 'd', text: '[Kamp: Dinlen]' },
    { playerId: 'yok', text: '[Kamp: Dinlen]' }
  ]);
  assert.equal(activities.length, 3, 'ölü ve bilinmeyen sayılmaz');
  assert.deepEqual([s.players.a.stress, s.players.a.willpower], [2, 7]);
  assert.deepEqual([s.players.b.stress, s.players.b.willpower], [0, 10], 'irade tavanı aşılmaz');
  assert.deepEqual([s.players.c.stress, s.players.c.willpower], [0, 5]);
  assert.equal(s.players.d.stress, 5);
  assert.match(summary, /Ada: 🤝 İkili sahne → Bora \(\+1 irade, −1 stres \(karşılıklı\)\)/);
  assert.match(summary, /Cem: 😴 Dinlen \(−2 stres, \+1 irade\)/);

  const t = state();
  const r = applyCampActivities(t, [
    { playerId: 'a', text: '[Kamp: İkili sahne → Bora]' },
    { playerId: 'b', text: '[Kamp: Antrenman → GÜÇ]' },
    { playerId: 'c', text: '[Kamp: Sohbet → Maya]' }
  ]);
  assert.deepEqual([t.players.a.stress, t.players.a.willpower], [3, 6], 'tek taraflı ikili mekanik vermez');
  assert.equal(r.activities[0].effect, 'tek taraflı: kısa bir an');
  assert.equal(t.players.b.trainStat, 'str');
  assert.match(r.activities[2].effect, /güven \+1/);
  assert.deepEqual(applyCampActivities({}, null), { activities: [], summary: '' });
});

test('antrenman bonusu ve kampta donan tehlike sayaçları; kamp açılışı', () => {
  const p = { trainStat: 'agi' };
  assert.equal(trainBonusFor({ stat: 'agi' }, p), 1);
  assert.equal(trainBonusFor({ stat: 'str' }, p), 0);
  assert.equal(trainBonusFor({ stat: 'agi', contested: true }, p), 0);
  assert.equal(trainBonusFor({ stat: 'agi', kind: 'breaking' }, p), 0);
  assert.equal(trainBonusFor({ stat: 'agi' }, {}), 0);
  assert.equal(trainBonusFor(null, p), 0);

  const clocks = [{ id: 'alarm', label: 'Alarm', kind: 'danger', filled: 2, segments: 6 }, { id: 'kacis', label: 'Kaçış', kind: 'progress', filled: 1, segments: 4 }];
  const fz = freezeDangerTicks(clocks, { tick: { alarm: 1, kacis: 1 }, set: { alarm: 1 }, add: [{ id: 'x' }] });
  assert.deepEqual(fz.patch, { tick: { kacis: 1 }, set: { alarm: 1 }, add: [{ id: 'x' }] }, 'ilerleme düşer; geri alma ve ilerleme sayacı kalır');
  assert.deepEqual(fz.frozen, ['Alarm']);
  assert.deepEqual(freezeDangerTicks(clocks, { set: { alarm: 4 } }).frozen, ['Alarm']);
  assert.deepEqual(freezeDangerTicks(clocks, null), { patch: null, frozen: [] });

  assert.equal(openCamp(null), null);
  assert.equal(openCamp({ label: ' ' }), null);
  assert.deepEqual(openCamp({ label: ' Metro   deposu ' }, 9), { id: 'camp_9', label: 'Metro deposu', openedTurn: 9, rounds: 0 });
});

test('köprü: kamp kurulur, sayaç donar, etkinlikler uygulanır, antrenman zara eklenir, sahne değişince kamp toplanır', async () => {
  const b = await startBridge({ state: baseState({
    phase: 'playing', turnNumber: 1, scene: { title: 'Depo', summary: 'Sessiz.' },
    clocks: [{ id: 'alarm', label: 'Alarm', kind: 'danger', filled: 1, segments: 6 }],
    players: { p_ali: makePlayer('p_ali', 'Ali', { stress: 4, willpower: 5 }), p_ayse: makePlayer('p_ayse', 'Ayşe', { stress: 2, willpower: 8 }) }
  }) });
  const turn = (ali, ayse) => b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: ali }, { playerId: 'p_ayse', playerName: 'Ayşe', text: ayse }] });
  const notes = () => b.latestInbox().gmNotes.map((n) => `${n.level}:${n.text}`).join('\n');
  try {
    await turn('Kapıyı kapatıyoruz.', 'Ateş yakıyorum.');
    let s = await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Depo güvenli.' }], campPatch: { open: { label: 'Metro deposu' } } });
    assert.deepEqual([s.camp.label, s.camp.rounds], ['Metro deposu', 0]);
    assert.ok(s.feed.some((e) => e.speaker === '⛺ KAMP' && /Metro deposu: kamp kuruldu/.test(e.text)));

    await turn('Uyuyorum. [Kamp: Dinlen]', 'Bıçakla çalışıyorum. [Kamp: Antrenman → ÇEVİKLİK]');
    s = await b.state();
    assert.deepEqual([s.players.p_ali.stress, s.players.p_ali.willpower], [2, 6]);
    assert.equal(s.camp.rounds, 1);
    assert.ok(s.feed.some((e) => e.speaker === '⛺ KAMP' && /Ali: 😴 Dinlen.*Ayşe: 🎯 Antrenman → ÇEVİKLİK/.test(e.text)));
    let pkt = b.latestInbox();
    assert.deepEqual(pkt.camp && [pkt.camp.label, pkt.camp.rounds], ['Metro deposu', 1]);
    assert.equal(pkt.actions.find((a) => a.playerId === 'p_ayse').campActivity.targetId, 'agi');

    // GM tehlike sayacını ilerletmeye çalışır → donar, uyarı
    s = await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Uzakta köpekler.' }], clockPatch: { tick: { alarm: 2 } } });
    assert.equal(s.clocks.find((c) => c.id === 'alarm').filled, 1, 'kampta tehlike ilerlemez');
    await turn('[Kamp: İkili sahne → Ayşe]', '[Kamp: İkili sahne → Ali]');
    assert.match(notes(), /uyarı:Kamptayken tehlike sayacı ilerlemez: Alarm ilerlemedi/);
    s = await b.state();
    assert.deepEqual([s.players.p_ali.willpower, s.players.p_ayse.stress], [7, 1], 'karşılıklı ikili sahne');

    // Antrenman: ÇEVİKLİK zarına +1, tek sefer
    await turn('[Kamp: Dinlen]', 'Çatıya tırmanıyorum. [Kamp: Tamir]');
    pkt = b.latestInbox();
    assert.match(pkt.camp.hint, /departurePatch/, '3 turdan sonra toparla ipucu');
    await b.gmReply({ phase: 'awaiting_roll', feedEntries: [{ type: 'narration', text: 'Çatı kaygan.' }], pendingRolls: [{ id: 'r1', playerId: 'p_ayse', stat: 'agi', statLabel: 'ÇEVİKLİK', dc: 12, reason: 'Tırmanış' }] });
    const r = await b.roll('r1', 'p_ayse');
    assert.equal(r.status, 200);
    assert.equal(r.json.roll.trainBonus, 1);
    assert.equal(r.json.state.players.p_ayse.trainStat, undefined, 'bonus harcandı');
    assert.ok(r.json.state.feed.some((e) => / \+1 antrenman/.test(e.text)));

    // Sahne değişir → kamp toplanır, sayaç yeniden işler
    s = await b.gmReply({ scenePatch: { title: 'Tüneller', summary: 'Karanlık.', coverAvailable: 'half' }, feedEntries: [{ type: 'narration', text: 'Yola çıktınız.' }], clockPatch: { tick: { alarm: 1 } } });
    assert.equal(s.camp, undefined);
    assert.equal(s.clocks.find((c) => c.id === 'alarm').filled, 2, 'kamptan çıkarken sayaç işler');
    assert.ok(s.feed.some((e) => e.speaker === '⛺ KAMP' && /Kamp toplandı \(Metro deposu\)/.test(e.text)));

    // label'sız açılış uyarı üretir
    await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Mola?' }], campPatch: { open: {} } });
    await turn('Devam.', 'Devam.');
    assert.match(notes(), /uyarı:campPatch\.open için label gerekli/);
  } catch (err) {
    err.message += `\n--- bridge output ---\n${b.output}`;
    throw err;
  } finally {
    await b.stop();
  }
});
