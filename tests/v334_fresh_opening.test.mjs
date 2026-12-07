import test from 'node:test';
import assert from 'node:assert/strict';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

test('her start_campaign paketinde temel HQ çerçevesini koruyan otomatik openingSeed ve openingDirective gönderilir', async () => {
  const p = makePlayer('p_host', 'Bora', { locked: true });
  const b = await startBridge({
    state: baseState({ phase: 'lobby', turnNumber: 0, players: { p_host: p } })
  });
  try {
    const res = await b.post('/api/turn', {
      eventType: 'start_campaign',
      actions: [{ playerId: 'p_host', playerName: 'HOST', text: 'Operasyonu başlat.' }]
    });
    assert.equal(res.status, 200);
    const pkt = b.latestInbox();
    assert.equal(pkt.eventType, 'start_campaign');
    assert.match(pkt.openingSeed || '', /^[0-9a-f]{6}$/);
    assert.match(pkt.openingDirective || '', /Direniş HQ/);
    assert.match(pkt.openingDirective || '', /tekrarlama/);
  } finally {
    await b.stop();
  }
});

test('normal player_turn paketinde openingSeed veya openingDirective gönderilmez', async () => {
  const p = makePlayer('p_host', 'Bora');
  const b = await startBridge({
    state: baseState({ phase: 'playing', turnNumber: 2, players: { p_host: p } })
  });
  try {
    const res = await b.post('/api/turn', {
      eventType: 'player_turn',
      actions: [{ playerId: 'p_host', playerName: 'Bora', text: 'Etrafı gözetliyorum.' }]
    });
    assert.equal(res.status, 200);
    const pkt = b.latestInbox();
    assert.equal(pkt.eventType, 'player_turn');
    assert.equal(pkt.openingSeed, undefined);
    assert.equal(pkt.openingDirective, undefined);
  } finally {
    await b.stop();
  }
});
