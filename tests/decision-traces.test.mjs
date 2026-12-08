import test from 'node:test';
import assert from 'node:assert/strict';
import { activeDecisionTraces, planDecisionTraces } from '../bridge/decision-traces.mjs';
import { checkReply } from '../bridge/reply-check.mjs';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

const trace = {
  id: 'mahalle_sozu',
  title: 'Tutulmayan söz',
  cause: 'Ekip mahalleye kutuları getireceğine söz verdi ama onları depoda bıraktı.',
  scope: 'Bahçe Mahallesi, Defne',
  effect: 'Defne mahallede ekip adına kefil olmuyor.',
  repair: 'Eksik kutuları getirip verdiğiniz sözü yerine getirin.'
};
const close = { id: trace.id, outcome: 'Kutular ulaştı; Defne yeniden kefil olmayı kabul etti.' };

test('İzler yalnız gözlemlenebilir alanları kabul eder ve iki listeyi sınırlar', () => {
  const s = { turnNumber: 12 };
  assert.equal(planDecisionTraces(s, undefined).traces, null);
  assert.ok(planDecisionTraces(s, { secret: 'İÇ NOT' }).warnings.length);
  const invalid = { open: [{ ...trace, private: 'İÇ NOT' }, { ...trace, effect: '[GM NOT] yayınlama' }],
    close: { id: trace.id, outcome: close.outcome } };
  const rejected = planDecisionTraces(s, invalid);
  assert.equal(rejected.traces, null);
  assert.equal(rejected.events.length, 0);
  assert.deepEqual(checkReply({ tracePatch: invalid }, s).warnings.filter((message) => message.startsWith('tracePatch')), rejected.warnings);
  const a = planDecisionTraces(s, { open: Array.from({ length: 6 }, (_, i) => ({ ...trace, id: `iz_${i}` })) });
  assert.equal(a.traces.length, 5);
  assert.equal(a.events.length, 5);
  assert.match(a.warnings[0], /en çok 5/);
  const state = { ...s, codex: { traces: a.traces } };
  const b = planDecisionTraces(state, { close: [0, 1, 2, 3].map((i) => ({ id: `iz_${i}`, outcome: close.outcome })) });
  assert.equal(b.traces.length, 4);
  assert.deepEqual(activeDecisionTraces({ codex: { traces: b.traces } }).map(({ id }) => id), ['iz_4']);
  assert.deepEqual(b.traces.filter((card) => card.closedTurn != null).map(({ id }) => id), ['iz_1', 'iz_2', 'iz_3']);
  assert.equal(planDecisionTraces({ codex: { traces: b.traces } }, { open: [{ ...trace, id: 'iz_3' }] }).traces, null);
});

test('İz masaya görünür, sonraki turda Neon’a gider ve telafi sonrası kapanır; stres veya HP değişmez', async (t) => {
  const p = makePlayer('p_test', 'Deniz', { hp: 9, stress: 3 });
  const b = await startBridge({ state: baseState({
    turnNumber: 6, phase: 'playing', players: { [p.id]: p }, scene: { title: 'Bahçe Mahallesi' }
  }) });
  t.after(() => b.stop());
  const play = async (text) => {
    const r = await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: p.id, text }] });
    assert.equal(r.status, 200);
    return b.latestInbox();
  };
  await play('Kutuları depoda bırakıp mahalleye dönüyorum.');
  const opened = await b.gmReply({ tts: false, autoMedia: false,
    tracePatch: { open: [trace] }
  });
  assert.deepEqual(opened.codex.traces, [{ ...trace, openedTurn: opened.turnNumber }]);
  assert.equal(opened.feed.filter((e) => e.speaker === 'YENİ İZ').length, 1);
  assert.equal(opened.players[p.id].hp, 9);
  assert.equal(opened.players[p.id].stress, 3);

  let packet = await play('Depoya dönüp kutuları arıyorum.');
  assert.deepEqual(packet.writingAid.traces.map(({ id }) => id), [trace.id]);
  const updated = await b.gmReply({ tts: false, autoMedia: false,
    tracePatch: { open: [{ ...trace, repair: 'Son kutuyu Defne’ye teslim edin.' }] }
  });
  assert.equal(updated.codex.traces[0].openedTurn, opened.turnNumber);
  assert.equal(updated.feed.filter((e) => e.speaker === 'YENİ İZ').length, 1);

  await play('Son kutuyu Defne’ye teslim ediyorum.');
  const finished = await b.gmReply({ tts: false, autoMedia: false, tracePatch: { close: [close] } });
  assert.equal(finished.codex.traces[0].outcome, close.outcome);
  assert.equal(finished.codex.traces[0].closedTurn, finished.turnNumber);
  assert.ok(finished.feed.some((e) => e.speaker === 'İZ KAPANDI'));
  packet = await play('Kampa dönüyorum.');
  assert.equal(packet.writingAid?.traces, undefined);
});
