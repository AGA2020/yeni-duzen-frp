import test from 'node:test';
import assert from 'node:assert/strict';
import { CURRENT_VERSION } from '../docs/changelog.js';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

async function submitTurn(b) {
  const response = await b.post('/api/turn', { eventType: 'player_turn', actions: [] });
  assert.equal(response.status, 200);
  return b.latestInbox();
}

function replyTo(packet, fields = {}) {
  return { sessionId: packet.sessionId, requestId: packet.requestId, ...fields };
}

async function readStreamSnapshot(b) {
  const response = await fetch(`${b.base}/api/events`, {
    headers: { 'X-Host-Token': b.hostToken }, signal: AbortSignal.timeout(3500)
  });
  assert.equal(response.status, 200);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffered = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      assert.equal(done, false, 'stream closed before sending a snapshot');
      buffered += decoder.decode(value, { stream: true });
      const match = /event: state_update\ndata: (.+)\n\n/.exec(buffered);
      if (match) return JSON.parse(match[1]);
    }
  } finally {
    await reader.cancel();
  }
}

test('yedekten öncesine ait ve yinelenen GM cevapları aktif isteği değiştirmez', async () => {
  const player = makePlayer('p_ali', 'Ali', { hp: 12 });
  const b = await startBridge({
    state: baseState({ phase: 'playing', turnNumber: 3, players: { [player.id]: player } })
  });
  try {
    const snapshot = await b.post('/api/saves/create', { label: 'Tur Öncesi' });
    const oldPacket = await submitTurn(b);
    assert.equal((await b.post('/api/saves/load', { id: snapshot.json.save.id })).status, 200);
    const currentPacket = await submitTurn(b);
    assert.notEqual(currentPacket.sessionId, oldPacket.sessionId);
    assert.notEqual(currentPacket.requestId, oldPacket.requestId);

    const patch = { playerPatches: { [player.id]: { hpDelta: -3 } } };
    for (const wrongReply of [replyTo(oldPacket, patch), replyTo(currentPacket, { ...patch, sessionId: oldPacket.sessionId })]) {
      const ignored = await b.gmReply(wrongReply);
      assert.equal(ignored.players[player.id].hp, 12);
      assert.equal(ignored.phase, 'gm_thinking');
      assert.equal(b.latestInbox().requestId, currentPacket.requestId);
    }
    const matching = replyTo(currentPacket, patch);
    const applied = await b.gmReply(matching);
    assert.equal(applied.players[player.id].hp, 9);
    assert.equal(applied.turnNumber, 4);
    assert.equal((await b.gmReply(matching)).players[player.id].hp, 9);

    const nextPacket = await submitTurn(b);
    assert.equal(nextPacket.sessionId, currentPacket.sessionId);
    assert.equal((await b.gmReply(matching)).players[player.id].hp, 9);
    assert.equal(b.latestInbox().requestId, nextPacket.requestId);
    assert.equal((await b.gmReply(replyTo(nextPacket))).phase, 'playing');
    assert.equal(b.files('logs/processed').filter((file) => file.includes('_stale_')).length, 4);
  } finally {
    await b.stop();
  }
});

test('Host SSE yeniden açıldığında bağlantı aralığında işlenen turu ilk paketten alır', async () => {
  const b = await startBridge({ state: baseState({ phase: 'playing', turnNumber: 3 }) });
  try {
    const before = await readStreamSnapshot(b);
    assert.equal(before.state.turnNumber, 3);
    const packet = await submitTurn(b);
    await b.gmReply(replyTo(packet, { feedEntries: [{ text: 'Test turu tamamlandı.' }] }));
    const after = await readStreamSnapshot(b);
    assert.equal(after.state.turnNumber, 4);
    assert.equal(after.state.phase, 'playing');
    assert.equal(after.state.pendingGmRequest, undefined);
    assert.ok(after.state.feed.some((entry) => entry.text === 'Test turu tamamlandı.'));
  } finally {
    await b.stop();
  }
});

test('eski köprüden kalan bekleyen paket yükseltilir ve kimlikli yanıtla tamamlanır', async () => {
  const actions = [{ playerId: 'p_ali', text: 'Test hamlesi' }];
  const b = await startBridge({
    state: baseState({ phase: 'gm_thinking', turnNumber: 3 }),
    inboxPacket: { protocolVersion: '3.29', eventType: 'player_turn', actions }
  });
  try {
    const upgraded = b.latestInbox();
    assert.equal(upgraded.protocolVersion, CURRENT_VERSION);
    assert.deepEqual(upgraded.actions, actions);
    assert.ok(upgraded.sessionId);
    assert.ok(upgraded.requestId);

    const uncorrelated = await b.gmReply(JSON.stringify({ turnNumber: 99 }));
    assert.equal(uncorrelated.turnNumber, 3);
    const reissued = b.latestInbox();
    assert.equal(reissued.requestId, upgraded.requestId);
    assert.equal(reissued.sessionId, upgraded.sessionId);
    assert.ok(reissued.rejectedReply);

    const complete = await b.gmReply(replyTo(reissued));
    assert.equal(complete.turnNumber, 4);
    assert.equal(complete.phase, 'playing');
  } finally {
    await b.stop();
  }
});
