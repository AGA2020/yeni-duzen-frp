// v4.68: İradenin yüzü (4 Aralık incelemesi 21). Bir karakter 10'dan 4'e indi, anlatıda hiç hissedilmedi.
// Köprü her tur sarsılanları GM'e verir, kademe inince iç ses fısıltısı ister; portrede kademe izi.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TEMPERAMENT_STRAIN, reviewWillpowerWhispers, temperamentKey, willpowerAid } from '../bridge/willpower-aid.mjs';
import { willpowerPortraitTrace } from '../docs/client-rules.js';
import { TEMPERAMENTS } from '../docs/game-data.js';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

test('her mizacın bir dışa vurumu var', () => {
  for (const t of TEMPERAMENTS) {
    assert.equal(temperamentKey(t.label), t.id, t.label);
    assert.ok(TEMPERAMENT_STRAIN[t.id], t.id);
  }
  assert.equal(temperamentKey(''), null);
});

test('paket: SARSILMIŞ her tur, TEREDDÜT yalnız indiği tur; kademe inince iç ses istenir', () => {
  const state = { players: {
    a: { id: 'a', name: 'Ada', willpower: 10 },
    b: { id: 'b', name: 'Bora', willpower: 6, temperament: 'Pragmatik / Soğukkanlı' },
    c: { id: 'c', name: 'Cem', willpower: 3, alive: false },
    d: { id: 'd', name: 'Dila', willpower: 2, afk: true }
  } };
  let aid = willpowerAid(state);
  assert.deepEqual(aid.map((e) => [e.name, e.tier, Boolean(e.whisper)]), [['Bora', 'TEREDDÜT', true]]);
  assert.match(aid[0].sign, /donar/);
  assert.match(aid[0].whisper, /whispers ile Bora için 1–2 cümlelik iç ses/);
  assert.deepEqual(state.willpowerAid.pendingWhisper, ['b']);

  assert.match(reviewWillpowerWhispers(state, { whispers: [] }), /^Bora iradesinde kademe düştü ama iç ses fısıltısı yazılmadı/);
  assert.equal(reviewWillpowerWhispers(state, {}), null, 'bir kez hatırlatılır');

  assert.deepEqual(willpowerAid(state), [], 'TEREDDÜT’te kaldı: tekrar yok');
  state.players.b.willpower = 4;
  aid = willpowerAid(state);
  assert.deepEqual(aid.map((e) => [e.tier, Boolean(e.whisper)]), [['SARSILMIŞ', true]]);
  assert.match(aid[0].ask, /bir anla göster/);
  assert.equal(reviewWillpowerWhispers(state, { whispers: [{ playerId: 'b', text: 'Sus. Say. Nefes al.' }] }), null);
  aid = willpowerAid(state);
  assert.deepEqual(aid.map((e) => [e.tier, Boolean(e.whisper)]), [['SARSILMIŞ', false]], 'SARSILMIŞ her tur, fısıltı bir kez');

  state.players.b.willpower = 0;
  assert.match(willpowerAid(state)[0].ask, /tepkisini bu cevapta oyuncuyla birlikte göster/);
  state.players.b.willpower = 8;
  assert.deepEqual(willpowerAid(state), [], 'toparlandı');
  state.players.b.willpower = 6;
  assert.equal(willpowerAid(state)[0].tier, 'TEREDDÜT', 'yeniden inince yeniden sorulur');
});

test('portre izi: kademe başına sınıf, ölü ve KARARLI izsiz', () => {
  assert.deepEqual(willpowerPortraitTrace({ willpower: 10 }), { cls: '', title: '' });
  assert.equal(willpowerPortraitTrace({}).cls, '');
  assert.equal(willpowerPortraitTrace({ willpower: 6 }).cls, 'wp-tereddut');
  assert.equal(willpowerPortraitTrace({ willpower: 3 }).cls, 'wp-sarsilmis');
  assert.match(willpowerPortraitTrace({ willpower: 3 }).title, /^İrade 3\/10 · SARSILMIŞ: /);
  assert.equal(willpowerPortraitTrace({ willpower: 0 }).cls, 'wp-cokus');
  assert.equal(willpowerPortraitTrace({ willpower: 0, alive: false }).cls, '');
  assert.equal(willpowerPortraitTrace(null).cls, '');
});

test('köprü: GM iradeyi düşürünce paket ipucu verir, fısıltı yazılmazsa hatırlatır; hafıza tarayıcıya gitmez', async () => {
  const b = await startBridge({ state: baseState({ phase: 'playing', turnNumber: 1, players: {
    p_ali: makePlayer('p_ali', 'Ali', { temperament: 'İyicil / Koruyucu', willpower: 5 }),
    p_ayse: makePlayer('p_ayse', 'Ayşe')
  } }) });
  const turn = (text) => b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text }, { playerId: 'p_ayse', playerName: 'Ayşe', text: 'Bekliyorum.' }] });
  const notes = () => b.latestInbox().gmNotes.map((x) => x.text).join('\n');
  try {
    await turn('Sivili bırakıp kaçıyorum.');
    assert.equal(b.latestInbox().writingAid.willpower[0].tier, 'TEREDDÜT');

    await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Arkanda bir çığlık kalıyor.' }], playerPatches: { p_ali: { willpowerEvent: 'shock' } } });
    await turn('Koşuyorum.');
    let wp = b.latestInbox().writingAid.willpower;
    assert.deepEqual(wp.map((e) => [e.name, e.willpower, e.tier]), [['Ali', 3, 'SARSILMIŞ']]);
    assert.match(wp[0].sign, /kendini suçlar/);
    assert.ok(wp[0].whisper);

    await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Koridor uzuyor.' }] });
    await turn('Duruyorum.');
    assert.match(notes(), /Ali iradesinde kademe düştü ama iç ses fısıltısı yazılmadı/);
    wp = b.latestInbox().writingAid.willpower;
    assert.deepEqual(wp.map((e) => [e.name, e.tier, Boolean(e.whisper)]), [['Ali', 'SARSILMIŞ', false]], 'her tur bir an');

    const s = await b.state();
    assert.equal(s.willpowerAid, undefined, 'GM hafızası tarayıcıya gitmez');
    assert.ok(b.diskState().willpowerAid.seen.p_ali === 2);
  } catch (err) {
    err.message += `\n--- bridge output ---\n${b.output}`;
    throw err;
  } finally {
    await b.stop();
  }
});
