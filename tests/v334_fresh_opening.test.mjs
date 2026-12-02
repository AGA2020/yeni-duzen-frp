import test from 'node:test';
import assert from 'node:assert/strict';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

test('start_campaign paketinde freshOpeningHook: true geldiğinde GM paketine açılış yönergesi eklenir', async () => {
  const p = makePlayer('p_host', 'Bora');
  const b = await startBridge({
    state: baseState({ phase: 'lobby', turnNumber: 0, players: { p_host: p } })
  });
  try {
    const res = await b.post('/api/turn', {
      eventType: 'start_campaign',
      freshOpeningHook: true,
      actions: [{ playerId: 'p_host', playerName: 'HOST', text: 'Operasyonu başlat.' }]
    });
    assert.equal(res.status, 200);
    const pkt = b.latestInbox();
    assert.equal(pkt.eventType, 'start_campaign');
    assert.equal(pkt.freshOpeningHook, true);
    assert.match(pkt.openingDirective || '', /TEKRARSIZ YENİ AÇILIŞ/);
  } finally {
    await b.stop();
  }
});

test('freshOpeningHook kapalıyken GM paketinde gereksiz açılış yönergesi bulunmaz', async () => {
  const p = makePlayer('p_host', 'Bora');
  const b = await startBridge({
    state: baseState({ phase: 'lobby', turnNumber: 0, players: { p_host: p } })
  });
  try {
    const res = await b.post('/api/turn', {
      eventType: 'start_campaign',
      freshOpeningHook: false,
      actions: [{ playerId: 'p_host', playerName: 'HOST', text: 'Operasyonu başlat.' }]
    });
    assert.equal(res.status, 200);
    const pkt = b.latestInbox();
    assert.equal(pkt.eventType, 'start_campaign');
    assert.equal(pkt.freshOpeningHook, undefined);
    assert.equal(pkt.openingDirective, undefined);
  } finally {
    await b.stop();
  }
});
