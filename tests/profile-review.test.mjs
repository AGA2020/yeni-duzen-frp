import test from 'node:test';
import assert from 'node:assert/strict';
import { checkReply } from '../bridge/reply-check.mjs';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

test('Tur 0’da GM anlamsız profil alanını geri gönderir, onaydan sonra açılış oynanır', async (t) => {
  const host = makePlayer('host', 'Ada', { locked: true, principles: ['Masumlar'] });
  const guest = makePlayer('guest', 'Deniz', { locked: false, principles: ['asdsadsadsa'] });
  const bridge = await startBridge({ state: baseState({ players: { host, guest } }) });
  t.after(() => bridge.stop());
  const start = (players) => bridge.post('/api/turn', { eventType: 'start_campaign', players });

  assert.equal((await start({ host, guest })).status, 400);
  assert.equal(bridge.latestInbox(), null);
  const requested = await start({ host, guest: { ...guest, locked: true } });
  assert.equal(requested.status, 200);
  assert.equal(requested.json.state.profileReview.pending, true);
  assert.equal(requested.json.state.phase, 'lobby');
  const packet = bridge.latestInbox();
  assert.equal(packet.briefMode, 'full');
  assert.match(packet.profileReviewDirective, /rosterSnapshot/);
  assert.deepEqual(packet.rosterSnapshot.find(({ id }) => id === 'guest').principles, guest.principles);
  assert.equal((await bridge.post('/api/sync-players', { players: { host } })).status, 409);
  assert.equal((await bridge.post('/api/turn', { eventType: 'player_turn' })).status, 409);

  const ids = { sessionId: packet.sessionId, requestId: packet.requestId };
  const opening = { turnNumber: 1, feedEntries: [{ type: 'narration', text: 'Minibüs yola çıktı.' }] };
  assert.match(checkReply({ ...ids, ...opening }, bridge.diskState(), packet).errors.join(), /her oyuncu/);
  await bridge.gmReply(opening);
  assert.equal((await bridge.state()).profileReview.pending, true);
  assert.equal((await bridge.state()).turnNumber, 0);

  const issues = [{ field: 'principles', reason: 'Karakterinin kimi koruyacağını yaz.' }];
  const profileReview = [{ playerId: 'host', issues: [] }, { playerId: 'guest', issues }];
  assert.match(checkReply({ ...ids, ...opening, profileReview }, bridge.diskState(), packet).errors.join(), /yalnızca/);
  assert.deepEqual(checkReply({ ...ids, profileReview }, bridge.diskState(), packet).errors, []);
  const rejected = await bridge.gmReply({ profileReview });
  assert.equal(rejected.phase, 'lobby');
  assert.equal(rejected.turnNumber, 0);
  assert.equal(rejected.pendingGmRequest, undefined);
  assert.deepEqual(rejected.profileReview.corrections, [{ playerId: 'guest', issues }]);
  assert.equal(rejected.players.host.locked, true);
  assert.equal(rejected.players.guest.locked, false);
  assert.equal((await bridge.rawGet('/api/state')).json.state.profileReview, undefined);

  const edited = { ...rejected.players.guest, locked: true, principles: ['Yaralıları korurum.'] };
  assert.equal((await start({ host: rejected.players.host, guest: edited })).status, 200);
  const followup = bridge.latestInbox();
  assert.equal(followup.briefMode, 'short');
  assert.notEqual(followup.requestId, packet.requestId);
  assert.deepEqual(followup.rosterSnapshot.find(({ id }) => id === 'guest').principles, edited.principles);
  const launched = await bridge.gmApproveProfiles(opening);
  assert.equal(launched.phase, 'playing');
  assert.equal(launched.turnNumber, 1);
  assert.equal(launched.profileReview, undefined);
  assert.deepEqual(launched.players.guest.principles, edited.principles);
  assert.equal((await start(launched.players)).status, 409);
});
