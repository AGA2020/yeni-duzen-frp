import test from 'node:test';
import assert from 'node:assert/strict';
import { checkReply } from '../bridge/reply-check.mjs';
import { shouldCueTurnSent } from '../docs/client-rules.js';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

const yard = {
  title: 'Avlu',
  props: [{ id: 'wall', label: 'Duvar', kind: 'cover', x: 70, y: 25, w: 8, h: 14 }]
};
const host = makePlayer('host', 'Host', { isHost: true, locked: true });
const play = { eventType: 'player_turn', actions: [{ playerId: 'host', playerName: 'Host', text: 'Avluya bakıyorum.' }] };

test('kayıtlı sahnenin krokisi varsa açılış Neon’a yeni istek göndermez', async (t) => {
  const b = await startBridge({ state: baseState({ phase: 'playing', turnNumber: 51, sessionClosed: { turn: 51 }, tacticalMap: yard, players: { host } }) });
  t.after(() => b.stop());
  const { status, json } = await b.post('/api/session/open', {});
  assert.equal(status, 200);
  assert.deepEqual(json.state.tacticalMap, yard);
  assert.equal(json.state.sessionClosed, undefined);
  assert.equal(b.latestInbox(), null);
});

test('açılış krokisi oyuncu hamlesinden önce istenir ve geldiğinde kayıtlı turu değiştirmez', async (t) => {
  const camp = { label: 'Avlu', startedTurn: 44 };
  const b = await startBridge({ state: baseState({
    phase: 'playing', turnNumber: 51, sessionClosed: { turn: 51 }, tacticalMap: null,
    players: { host }, camp, carriedDrafts: { host: 'Eski hamle' }, scene: { title: 'Avlu' }
  }) });
  t.after(() => b.stop());
  const open = await b.post('/api/session/open', {});
  assert.equal(open.status, 200);
  assert.equal(open.json.state.phase, 'gm_thinking');
  assert.ok(open.json.state.openingMapPending);
  assert.equal(shouldCueTurnSent('playing', open.json.state), false);
  const request = b.latestInbox();
  assert.equal(request.eventType, 'opening_map');
  assert.equal(request.openingMap.scene.title, 'Avlu');
  assert.deepEqual(request.actions, []);
  assert.equal((await b.post('/api/session/open', {})).status, 200);
  assert.equal((await b.post('/api/turn', play)).status, 409);
  assert.equal(b.latestInbox().requestId, request.requestId);

  const emptyMap = { sessionId: request.sessionId, requestId: request.requestId, tacticalMapPatch: { title: 'Avlu' } };
  assert.match(checkReply(emptyMap, b.diskState(), request).errors.join(' '), /açılış krokisi/i);
  let state = await b.gmReply(emptyMap);
  assert.ok(state.openingMapPending);
  assert.equal(b.latestInbox().requestId, request.requestId);

  state = await b.gmReply({
    tacticalMapPatch: yard, turnNumber: 52, scenePatch: { title: 'Başka Yer' },
    feedEntries: [{ type: 'narration', text: 'Yeni anlatı' }]
  });
  assert.equal(state.openingMapPending, undefined);
  assert.equal(state.sessionClosed, undefined);
  assert.equal(state.phase, 'playing');
  assert.equal(state.turnNumber, 51);
  assert.equal(state.scene.title, 'Avlu');
  assert.deepEqual(state.camp, camp);
  assert.deepEqual(state.carriedDrafts, { host: 'Eski hamle' });
  assert.deepEqual(state.feed, []);
  assert.equal(state.tacticalMap.props[0].id, 'wall');
  assert.equal(state.tacticalMap.backdropUrl, undefined);
  assert.equal((await b.post('/api/turn', play)).status, 200);
});

test('eski sahnenin krokisi geçerli sayılmaz ve bekleyen zar yeni krokiyle korunur', async (t) => {
  const roll = { id: 'roll', playerId: 'host', stat: 'agi', dc: 14 };
  const b = await startBridge({ state: baseState({
    phase: 'awaiting_roll', turnNumber: 18, pendingRolls: [roll], players: { host },
    scene: { title: 'Depo' }, tacticalMap: yard, tacticalMapScene: 'Avlu'
  }) });
  t.after(() => b.stop());
  const opening = await b.post('/api/session/open', {});
  assert.ok(opening.json.state.openingMapPending);
  const oldRequest = b.latestInbox();
  const save = await b.post('/api/saves/create', { label: 'Kroki bekleniyor' });
  const restored = await b.post('/api/saves/load', { id: save.json.save.id });
  assert.ok(restored.json.state.openingMapPending);
  assert.equal(b.latestInbox().eventType, 'opening_map');
  assert.notEqual(b.latestInbox().requestId, oldRequest.requestId);

  const ready = await b.gmReply({ tacticalMapPatch: {
    props: [{ id: 'door', kind: 'door', x: 50, y: 28 }]
  } });
  assert.equal(ready.phase, 'awaiting_roll');
  assert.deepEqual(ready.pendingRolls, [roll]);
  assert.equal(ready.tacticalMap.title, 'Depo');
  assert.deepEqual(ready.tacticalMap.props.map((prop) => prop.id), ['door']);
});

test('üçüncü bölümün ilkeleri tamamlansa da açılış krokisi gelene kadar oyun başlamaz', async (t) => {
  const b = await startBridge({ state: baseState({
    phase: 'playing', turnNumber: 27, chapter: 2, sessionClosed: { turn: 27 }, players: { host }, scene: { title: 'Avlu' }
  }) });
  t.after(() => b.stop());
  await b.post('/api/session/chapter-three', { action: 'begin' });
  const submitted = await b.post('/api/session/chapter-three', {
    action: 'submit', playerId: 'host', principles: ['İlkem bir', 'İlkem iki', 'İlkem üç']
  });
  assert.equal(submitted.json.state.chapterThreeOpening.startedAt, undefined);
  assert.ok(submitted.json.state.openingMapPending);
  assert.equal((await b.post('/api/turn', play)).status, 409);
  const ready = await b.gmReply({ tacticalMapPatch: yard });
  assert.ok(ready.chapterThreeOpening.startedAt);
  assert.equal(ready.sessionClosed, undefined);
  assert.equal(ready.turnNumber, 27);
  assert.equal((await b.post('/api/turn', play)).status, 200);
});

test('yeni sahnede kamp ve krokisi aynı cevapta açılır', async (t) => {
  const b = await startBridge({ state: baseState({ phase: 'playing', turnNumber: 43, tacticalMap: yard, players: { host } }) });
  t.after(() => b.stop());
  assert.equal((await b.post('/api/turn', play)).status, 200);
  const request = b.latestInbox();
  const opening = {
    sessionId: request.sessionId, requestId: request.requestId, turnNumber: 44,
    scenePatch: { title: 'Depo' }, campPatch: { open: { label: 'Depo' } }
  };
  assert.match(checkReply(opening, b.diskState(), request).errors.join(' '), /kamp krokisi/i);
  let state = await b.gmReply({ ...opening, tacticalMapPatch: { clear: true } });
  assert.equal(state.turnNumber, 43);
  assert.equal(state.camp, undefined);
  assert.equal(state.tacticalMap.title, 'Avlu');
  assert.equal(b.latestInbox().requestId, request.requestId);

  state = await b.gmReply({ ...opening, tacticalMapPatch: {
    replace: true, title: 'Depo', props: [{ id: 'door', kind: 'door', x: 50, y: 30 }]
  } });
  assert.equal(state.turnNumber, 44);
  assert.equal(state.camp.label, 'Depo');
  assert.equal(state.tacticalMap.title, 'Depo');
  assert.deepEqual(state.tacticalMap.props.map((prop) => prop.id), ['door']);
});
