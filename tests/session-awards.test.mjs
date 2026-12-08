import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSessionAwards, formatSessionSummaryDiscord } from '../docs/session-awards.js';
import { makePlayer, startTable } from './helpers.mjs';

test('Eski karnedeki birikimli destekler yeni oturumun Gece Ödülleri’ne taşınmaz', async (t) => {
  const dogukan = makePlayer('p_d', 'Doğukan', { stress: 2 });
  const atakan = makePlayer('p_a', 'Atakan');
  const b = await startTable([dogukan, atakan], { extra: {
    turnNumber: 44,
    sessionClosed: { turn: 44 },
    tacticalMap: { title: 'Çatışma', props: [{ id: 'ditch', kind: 'cover', x: 70, y: 25 }] },
    sessionStats: { players: { p_d: { assists: 9, rolls: 15, successes: 10, damageTaken: 4, maxStress: 6 } } }
  } });
  t.after(() => b.stop());

  const legacy = await b.state();
  assert.match(formatSessionSummaryDiscord(legacy), /KAMPANYA ÖDÜLLERİ/);
  assert.equal(buildSessionAwards(legacy).rows.find((row) => row.id === 'p_d').assists, 9);
  assert.equal((await b.post('/api/session/open', {})).status, 200);
  const opening = buildSessionAwards(await b.state());
  assert.equal(opening.totals.startTurn, 44);
  assert.equal(opening.totals.assists, 0);
  assert.equal(opening.totals.rolls, 0);
  assert.equal(opening.rows.find((row) => row.id === 'p_d').maxStress, 2);

  const submit = await b.post('/api/turn', { eventType: 'player_turn', actions: [
    { playerId: 'p_a', text: 'Doğukan’a destek oluyorum.', assistTarget: 'p_d' },
    { playerId: 'p_d', text: 'Siperde bekliyorum.' }
  ] });
  assert.equal(submit.status, 200);
  await b.gmReply({ turnNumber: 45, tts: false, playerPatches: { p_d: { stress: 4 } } });
  assert.equal((await b.post('/api/session/open', {})).status, 200);
  assert.equal((await b.post('/api/session/end', {})).status, 200);
  const closed = await b.gmReply({ turnNumber: 45, tts: false, playerPatches: { p_d: { stress: 1 } } });
  const summary = buildSessionAwards(closed);
  assert.equal(summary.totals.assists, 1);
  assert.equal(summary.totals.startTurn, 44);
  assert.equal(summary.rows.find((row) => row.id === 'p_d').assists, 0);
  assert.equal(summary.rows.find((row) => row.id === 'p_d').maxStress, 4);
  assert.equal(summary.awards.find((award) => award.id === 'team_spirit').playerName, 'Atakan');
  assert.match(formatSessionSummaryDiscord(closed), /GECE ÖDÜLLERİ/);
  assert.equal(closed.sessionStats.players.p_d.assists, 9);
});
