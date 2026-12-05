import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { baseState, GEAR, makePlayer, startBridge, waitFor } from './helpers.mjs';

test('eşzamanlı ve gecikmiş tur tekrarları tek GM paketi ve tek eşya kullanımı üretir', async () => {
  const player = makePlayer('p_ali', 'Ali', {
    hp: 3,
    inventory: [GEAR.medkit()],
    pendingUse: { itemId: 'medkit', targetId: 'p_ali' }
  });
  const b = await startBridge({
    state: baseState({ phase: 'playing', turnNumber: 3, players: { [player.id]: player } })
  });
  try {
    const request = {
      eventType: 'player_turn',
      submission: { id: randomUUID(), turnNumber: 3, epoch: null },
      players: { [player.id]: player },
      actions: [{ playerId: player.id, text: 'Yaramı sarıyorum.' }]
    };
    const [first, retry] = await Promise.all([b.post('/api/turn', request), b.post('/api/turn', request)]);
    assert.equal(first.status, 200);
    assert.equal(retry.status, 200);
    assert.equal(first.json.queued, retry.json.queued);
    assert.deepEqual(b.files('inbox'), [first.json.queued]);
    assert.equal(retry.json.state.players[player.id].inventory[0].uses, 1);
    assert.equal(retry.json.state.feed.filter((entry) => entry.type === 'action').length, 1);

    const nextId = randomUUID();
    const competing = await b.post('/api/turn', { ...request, submission: { ...request.submission, id: nextId } });
    assert.equal(competing.status, 409);
    assert.deepEqual(b.files('inbox'), [first.json.queued]);

    await b.gmReply({ turnNumber: 4, phase: 'playing' });
    const lateRetry = await b.post('/api/turn', request);
    assert.equal(lateRetry.status, 200);
    assert.equal(lateRetry.json.queued, first.json.queued);
    assert.equal(lateRetry.json.state.turnNumber, 4);
    assert.equal(lateRetry.json.state.phase, 'playing');
    assert.deepEqual(b.files('inbox'), []);

    const snapshot = await b.post('/api/saves/create', { label: 'Yeni Tur Öncesi Yedek' });
    assert.equal(snapshot.status, 200);
    const nextRequest = {
      eventType: 'player_turn',
      submission: { id: nextId, turnNumber: 4, epoch: null },
      actions: [{ playerId: player.id, text: 'Çevreyi kontrol ediyorum.' }]
    };
    const next = await b.post('/api/turn', nextRequest);
    assert.equal(next.status, 200);
    assert.deepEqual(b.files('inbox'), [next.json.queued]);

    const loaded = await b.post('/api/saves/load', { id: snapshot.json.save.id });
    assert.equal(loaded.status, 200);
    assert.equal(loaded.json.state.turnNumber, 4);
    assert.equal(loaded.json.state.phase, 'playing');
    const staleRetry = await b.post('/api/turn', nextRequest);
    assert.equal(staleRetry.status, 409);
    assert.deepEqual(b.files('inbox'), []);
  } finally {
    await b.stop();
  }
});

test('duruma kaydedilmiş tur paketi yayın yarıda kesildiyse yeniden kuyruğa alınır', async () => {
  const id = randomUUID();
  const inboxFile = `turn_1_003_${id}.json`;
  const b = await startBridge({
    state: baseState({ phase: 'gm_thinking', turnNumber: 3, turnSubmissions: { [id]: inboxFile } })
  });
  try {
    const stagedPath = path.join(b.dir, 'inbox', '.turn-submission.pending');
    const packet = { eventType: 'player_turn', turnNumber: 3, actions: [], resolvedRolls: [] };
    fs.writeFileSync(`${stagedPath}.writing`, JSON.stringify({ id, epoch: null, inboxFile, packet }));
    fs.renameSync(`${stagedPath}.writing`, stagedPath);
    await waitFor(() => !fs.existsSync(stagedPath), { what: 'staged turn to be published' });
    assert.deepEqual(b.files('inbox'), [inboxFile]);
    assert.deepEqual(b.latestInbox(), packet);
  } finally {
    await b.stop();
  }
});
