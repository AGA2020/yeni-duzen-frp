import test from 'node:test';
import assert from 'node:assert/strict';
import { checkReply } from '../bridge/reply-check.mjs';
import { applyLiveEscortWalk, bindLiveEscort } from '../bridge/server/live-escort.mjs';
import { applySubtitleEvent, isPttKeyEvent, liveBandModel, liveEventForPeers } from '../docs/live-scene-rules.js';
import { baseState, makePlayer, startBridge, waitFor } from './helpers.mjs';
import { ESCORT_CARD, LIVE_CARD, LIVE_TEST_ENV, NPC_OPENING, NPC_SUMMARY, PLAYER_LINE, RESUMED_LINE, SECOND_LIVE_CARD, SECOND_NPC_OPENING, escortMap } from './live-scene-fixtures.mjs';

const player = makePlayer('p_scene', 'Deneme Oyuncusu');
const offered = { id: 'scene', npcName: 'Görevli', status: 'offered' };

test('canlı konuşma denetimleri Host’a özeldir ve bas-konuş yazı alanını kesmez', () => {
  assert.equal(liveBandModel(offered, { role: 'host' }).canStart, true);
  assert.equal(liveBandModel(offered, { role: 'host', bridgeOk: false }).canStart, false);
  assert.equal(liveBandModel(offered, { role: 'client' }).canStart, false);
  assert.equal(liveBandModel({ ...offered, status: 'live' }, { role: 'host' }).canStop, true);
  assert.equal(isPttKeyEvent({ key: 'V' }, { tagName: 'BUTTON' }), true);
  assert.equal(isPttKeyEvent({ key: 'v' }, { tagName: 'TEXTAREA' }), false);
  assert.equal(isPttKeyEvent({ key: 'v', ctrlKey: true }), false);
  const group = { ...offered, status: 'live', participantIds: [player.id] };
  assert.equal(liveBandModel(group, { role: 'host', playerId: 'p_host' }).canSpeak, false);
  assert.equal(liveBandModel(group, { role: 'host', playerId: 'p_host' }).canJoin, true);
  assert.equal(liveBandModel(group, { role: 'client', playerId: player.id }).canSpeak, true);
  assert.equal(liveBandModel(group, { role: 'client', playerId: player.id }).canLeave, true);
  const recovering = liveBandModel({ ...group, reconnecting: true }, { role: 'client', playerId: player.id });
  assert.equal(recovering.canSpeak, false);
  assert.match(recovering.hint, /yeniden kuruluyor/);
});

test('GM prova aracı ayrı kartları, NPC tekrarlarını ve tek alan kuralını denetler', () => {
  const request = { sessionId: 'session', requestId: 'request' };
  const state = baseState({ gmSessionId: request.sessionId, pendingGmRequest: request });
  const check = (reply) => checkReply({ ...request, ...reply }, state).errors;
  assert.deepEqual(check({ liveScenes: [LIVE_CARD, SECOND_LIVE_CARD] }), []);
  assert.match(check({ liveScenes: [LIVE_CARD, LIVE_CARD] }).join(' '), /aynı NPC/);
  assert.match(check({ liveScenes: [LIVE_CARD, SECOND_LIVE_CARD, LIVE_CARD] }).join(' '), /En fazla 2/);
  assert.match(check({ liveScenes: [SECOND_LIVE_CARD], liveScene: LIVE_CARD }).join(' '), /alanlarından birini/);
});

test('altyazı tamamlanan repliği tek kez gösterir, oyuncu olayı özel alanları taşımıyor', () => {
  let sub = applySubtitleEvent(null, { type: 'said', text: 'Mer' });
  sub = applySubtitleEvent(sub, { type: 'said', text: 'haba' });
  assert.equal(sub.partial.npc, 'Merhaba');
  sub = applySubtitleEvent(sub, { type: 'line', who: 'npc', text: 'Merhaba' });
  assert.equal(sub.partial.npc, '');
  assert.deepEqual(sub.lines, [{ who: 'npc', speaker: '', text: 'Merhaba' }]);
  assert.deepEqual(liveEventForPeers({ type: 'ended', outcome: NPC_SUMMARY, text: NPC_SUMMARY, transcriptPath: 'local.md' }), { type: 'ended' });
  assert.equal(liveEventForPeers({ type: 'audio', data: 'AA==' }), null);
});

async function openEvents(b, t) {
  const abort = new AbortController();
  t.after(() => abort.abort());
  const res = await fetch(`${b.base}/api/events`, { headers: { 'X-Host-Token': b.hostToken }, signal: abort.signal });
  assert.equal(res.status, 200);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  return async (matches) => {
    while (true) {
      const boundary = buffer.indexOf('\n\n');
      if (boundary < 0) {
        const { value, done } = await reader.read();
        if (done) throw new Error('SSE bağlantısı beklenen olaydan önce bitti');
        buffer += value;
        continue;
      }
      const chunk = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      const frame = /^event: (.+)\ndata: (.+)$/.exec(chunk);
      if (frame) {
        const data = JSON.parse(frame[2]);
        if (matches(frame[1], data)) return data;
      }
    }
  };
}

test('canlı NPC teklifi, Host yetkisi, SSE gizliliği ve geçerli turda döküm', { timeout: 20_000 }, async (t) => {
  const b = await startBridge({ state: baseState({ phase: 'playing', players: { [player.id]: player } }), env: LIVE_TEST_ENV });
  t.after(async () => b.stop());
  await b.gmReply({ tts: false, liveScene: LIVE_CARD });
  const scene = (await b.state()).liveScene;
  assert.equal(scene.status, 'offered');
  assert.equal(b.diskState().liveSceneCard.guards[0].secret, 'KARTTA-ÖZEL');
  const next = await openEvents(b, t);
  const initial = await next((name) => name === 'state_update');
  assert.deepEqual(initial.state.liveScene, scene);
  assert.equal(initial.state.liveSceneCard, undefined);
  assert.equal((await b.rawPost('/api/live-scene/start', { sceneId: scene.id })).status, 401);
  assert.equal((await b.post('/api/live-scene/start', { sceneId: 'eskimiş' })).status, 409);
  assert.equal((await b.post('/api/live-scene/start', { sceneId: scene.id })).status, 200);
  assert.equal((await b.get(`/api/live-npc/events?id=${scene.id}`)).status, 404);
  await next((name, data) => name === 'live_npc' && data.type === 'line' && data.text === NPC_OPENING);
  assert.equal((await b.post('/api/turn', { eventType: 'roll_result' })).status, 400);
  assert.equal((await b.state()).liveScene.status, 'live');

  await b.post('/api/live-npc/speaker', { id: scene.id, playerId: player.id, on: true });
  await b.post('/api/live-npc/audio', { id: scene.id, data: 'AQI=' });
  await next((name, data) => name === 'live_npc' && data.type === 'line' && data.text === PLAYER_LINE);
  const turn = await b.post('/api/turn', { eventType: 'player_turn', actions: [] });
  assert.equal(turn.status, 200);
  const ended = await next((name, data) => name === 'live_npc' && data.type === 'ended');
  assert.deepEqual(ended, { type: 'ended', sceneId: scene.id });
  const result = b.latestInbox().liveSceneResults[0];
  assert.equal(result.npcSummary, NPC_SUMMARY);
  assert.equal(result.endReason, 'tur gönderildi');
  assert.deepEqual(result.lines.map((line) => [line.speaker, line.text]), [
    [LIVE_CARD.npc.name, NPC_OPENING], [player.name, PLAYER_LINE]
  ]);
  assert.equal(turn.json.state.liveSceneCard, undefined);
  assert.equal(turn.json.state.liveSceneResults, undefined);
  await b.gmReply({ tts: false });
  assert.equal(b.diskState().liveSceneResults, undefined);
});

test('ses bağlantısı kopunca masa aynı konuşmayı ve dökümü korur', { timeout: 20_000 }, async (t) => {
  const b = await startBridge({
    state: baseState({ phase: 'playing', players: { [player.id]: player } }),
    env: { ...LIVE_TEST_ENV, YD_LIVE_IDLE_TEST: '1' }
  });
  t.after(() => b.stop());
  await b.gmReply({ tts: false, liveScene: LIVE_CARD });
  const { id } = (await b.state()).liveScene;
  const next = await openEvents(b, t);
  await b.post('/api/live-scene/start', { sceneId: id });
  await next((name, data) => name === 'live_npc' && data.text === NPC_OPENING);
  await b.post('/api/live-npc/speaker', { id, playerId: player.id, on: true });
  await b.post('/api/live-npc/audio', { id, data: 'AQI=' });
  const recovery = await next((name, data) => name === 'state_update' && data.state.liveScene?.reconnecting);
  assert.equal(recovery.state.liveScene.id, id);
  assert.equal(recovery.state.liveScene.status, 'live');
  assert.doesNotMatch(JSON.stringify(recovery), /fixture-live-conversation/);
  const connected = await next((name, data) => name === 'state_update' && data.state.liveScene?.id === id && !data.state.liveScene.reconnecting);
  assert.equal(connected.state.liveScene.status, 'live');
  await b.post('/api/live-npc/audio', { id, data: 'AQI=' });
  const resumedAudio = await next((name, data) => name === 'live_npc' && data.type === 'audio');
  assert.equal(resumedAudio.sceneId, id);
  assert.ok(resumedAudio.data);
  await next((name, data) => name === 'live_npc' && data.type === 'line' && data.text === RESUMED_LINE);
  await b.post('/api/turn', { eventType: 'player_turn', actions: [] });
  assert.deepEqual(b.latestInbox().liveSceneResults.map((result) => ({ id: result.id, lines: result.lines.map((line) => line.text) })), [
    { id, lines: [NPC_OPENING, PLAYER_LINE, RESUMED_LINE] }
  ]);
});

test('köprü yeniden açılınca eski canlı sahne yeni bir Host teklifi olur', { timeout: 15_000 }, async (t) => {
  const state = baseState({ phase: 'playing', liveSceneCard: LIVE_CARD, liveScene: { ...offered, status: 'live', reconnecting: true, startedAt: 'yesterday' } });
  const b = await startBridge({ state, env: LIVE_TEST_ENV });
  t.after(async () => b.stop());
  const scene = (await b.state()).liveScene;
  assert.equal(scene.status, 'offered');
  assert.notEqual(scene.id, offered.id);
  assert.equal(scene.startedAt, undefined);
  assert.equal(scene.reconnecting, undefined);
  assert.equal((await b.post('/api/live-scene/cancel', { sceneId: scene.id })).status, 200);
  assert.equal((await b.state()).liveScene, undefined);
  await b.post('/api/turn', { eventType: 'player_turn', actions: [] });
  assert.equal(b.latestInbox().liveSceneResults[0].endReason, 'Host vazgeçti');
});

test('iki NPC bağımsız çalışır, katılımcı değiştirilebilir ve brifing iki ayrı döküm taşır', { timeout: 20_000 }, async (t) => {
  const second = makePlayer('p_second', 'İkinci Oyuncu');
  const b = await startBridge({
    state: baseState({ phase: 'playing', players: { [player.id]: player, [second.id]: second } }),
    env: { ...LIVE_TEST_ENV, YD_LIVE_KEEP_OPEN: '1' }
  });
  t.after(() => b.stop());
  await b.gmReply({ tts: false, liveScenes: [LIVE_CARD, SECOND_LIVE_CARD] });
  const next = await openEvents(b, t);
  const { state } = await next((name) => name === 'state_update');
  const [a, c] = state.liveScenes;
  assert.equal(state.liveSceneCards, undefined);
  assert.equal(b.diskState().liveSceneCards[a.id].guards[0].secret, 'KARTTA-ÖZEL');

  const join = (scene, person) => b.post('/api/live-scene/join', { sceneId: scene.id, playerId: person.id });
  assert.equal((await b.rawPost('/api/live-scene/join', { sceneId: a.id, playerId: player.id })).status, 401);
  assert.equal((await join(a, player)).status, 200);
  assert.equal((await join(c, second)).status, 200);
  for (const [scene, line] of [[a, NPC_OPENING], [c, SECOND_NPC_OPENING]]) {
    const event = await next((name, data) => name === 'live_npc' && data.type === 'line' && data.sceneId === scene.id);
    assert.equal(event.text, line);
  }
  assert.deepEqual((await b.state()).liveScenes.map((scene) => scene.status), ['live', 'live']);
  assert.equal((await b.post('/api/live-npc/speaker', { id: a.id, playerId: second.id, on: true })).status, 403);
  assert.equal((await join(c, player)).status, 200);
  assert.deepEqual((await b.state()).liveScenes.map((scene) => scene.participantIds), [[], [second.id, player.id]]);

  const closed = await b.post('/api/live-scene/cancel', { sceneId: a.id });
  assert.equal(closed.status, 200);
  assert.deepEqual((await b.state()).liveScenes.map((scene) => scene.id), [c.id]);
  assert.equal((await b.post('/api/live-npc/audio', { id: c.id, data: 'AQI=' })).json.ok, true);
  const turn = await b.post('/api/turn', { eventType: 'player_turn', actions: [] });
  assert.equal(turn.status, 200);
  assert.equal(turn.json.state.liveScenes, undefined);
  assert.equal(turn.json.state.liveSceneResults, undefined);
  assert.deepEqual(b.latestInbox().liveSceneResults.map(({ id, participantIds, lines }) => ({
    id, participantIds, opening: lines[0].text
  })), [
    { id: a.id, participantIds: [player.id], opening: NPC_OPENING },
    { id: c.id, participantIds: [second.id, player.id], opening: SECOND_NPC_OPENING }
  ]);
});

test('kapalı geçitte eşlik mevcut keşif yolunda durur ve kapıya dokunmaz', () => {
  const door = { id: 'gecit', label: 'Kapalı Geçit', kind: 'door', x: 43, y: 42, w: 2, h: 100, locked: true, open: false };
  const state = baseState({
    phase: 'playing', turnNumber: 3, camp: { label: 'HQ' }, players: { [player.id]: player },
    tacticalMap: escortMap([player], [door])
  });
  const escort = bindLiveEscort(state, ESCORT_CARD.escort);
  const result = applyLiveEscortWalk(state, { offeredTurn: 3 }, escort, player.id, escort.destinations[0]);
  assert.equal(result.ok, true);
  assert.equal(result.escort.status, 'stopped');
  assert.ok(state.tacticalMap.tokens.every((token) => token.x < door.x));
  assert.equal(state.tacticalMap.props[0].open, false);
  assert.equal(state.tacticalMap.props[0].locked, true);
  assert.ok(state.exploreMoves[0].to.x > 20);
});

test('NPC reddedebilir ve başarılı eşlik yalnızca onaylanan oyuncu ile hedefi hareket ettirir', { timeout: 20_000 }, async (t) => {
  const observer = makePlayer('p_escortobs', 'Diğer Oyuncu');
  const b = await startBridge({ state: baseState({ phase: 'playing', players: { [player.id]: player, [observer.id]: observer } }), env: LIVE_TEST_ENV });
  t.after(() => b.stop());
  await b.gmReply({
    turnNumber: 3, phase: 'playing', tts: false, campPatch: { open: { label: 'HQ' } },
    tacticalMapPatch: { ...escortMap([player, observer]), replace: true }, liveScenes: [ESCORT_CARD]
  });
  const [scene] = (await b.state()).liveScenes;
  assert.deepEqual(scene.escortTargets, [{ id: 'arsiv', label: 'Arşiv' }, { id: 'depo', label: 'Depo' }]);
  const next = await openEvents(b, t);
  const initial = await next((name) => name === 'state_update');
  assert.equal(initial.state.liveSceneCards, undefined);
  const join = (person) => b.post('/api/live-scene/join', { sceneId: scene.id, playerId: person.id });
  assert.equal((await join(player)).status, 200);
  assert.equal((await join(observer)).status, 200);
  await next((name, data) => name === 'live_npc' && data.type === 'ready');
  const ask = (destinationId) => b.post('/api/live-scene/escort-request', { sceneId: scene.id, playerId: player.id, destinationId });
  const walk = (person, requestId) => b.post('/api/live-scene/escort-walk', { sceneId: scene.id, playerId: person.id, requestId, destinationId: 'depo' });
  const status = (want) => next((name, data) => name === 'live_npc' && data.type === 'escort_status' && data.status === want);
  const positions = async () => (await b.state()).tacticalMap.tokens.map(({ id, x, y }) => ({ id, x, y }));
  const before = await positions();
  assert.equal((await ask('kilitli-yer')).status, 409);
  assert.equal((await ask('depo')).status, 200);
  const declined = await status('declined');
  assert.equal(declined.playerId, player.id);
  assert.equal((await walk(player, declined.requestId)).status, 409);
  assert.deepEqual(await positions(), before);

  assert.equal((await ask('arsiv')).status, 200);
  const approved = await status('approved');
  assert.equal(approved.label, 'Arşiv');
  assert.equal((await walk(observer, approved.requestId)).status, 409);
  assert.deepEqual(await positions(), before);
  const walked = await walk(player, approved.requestId);
  assert.equal(walked.status, 200);
  assert.equal(walked.json.status, 'arrived');
  const after = await positions();
  assert.deepEqual(after.find((item) => item.id === player.id), { id: player.id, x: 65, y: 42 });
  assert.ok(after.find((item) => item.id === 'guide').x > 58);
  assert.deepEqual(after.find((item) => item.id === observer.id), before.find((item) => item.id === observer.id));
  assert.equal((await b.state()).liveScenes[0].status, 'live');
  assert.equal((await walk(player, approved.requestId)).status, 409);
  assert.equal((await b.post('/api/turn', { eventType: 'player_turn', actions: [] })).status, 200);
  assert.deepEqual(b.latestInbox().liveSceneResults[0].escorts.map(({ status, destination }) => [status, destination]), [
    ['declined', 'Depo'], ['arrived', 'Arşiv']
  ]);
});


test('ortak konuşmanın dört dakikası Host açınca değil ilk bas-konuşta başlar', { timeout: 15_000 }, async (t) => {
  const b = await startBridge({
    state: baseState({ phase: 'playing', turnNumber: 33, players: { [player.id]: player } }),
    env: { ...LIVE_TEST_ENV, YD_LIVE_DURATION_PROBE: '1', YD_LIVE_KEEP_OPEN: '1' }
  });
  t.after(() => b.stop());
  await b.gmReply({ tts: false, liveScene: { ...LIVE_CARD, maxMinutes: 4 } });
  const initial = await b.state();
  const { id } = initial.liveScene;
  const next = await openEvents(b, t);
  assert.equal((await b.post('/api/live-scene/start', { sceneId: id })).status, 200);
  await next((name, data) => name === 'live_npc' && data.sceneId === id && data.type === 'ready');
  assert.equal((await b.post('/api/live-npc/speaker', { id, playerId: 'unknown', on: true })).json.ok, false);
  assert.doesNotMatch(b.output, /fixture-live-duration: armed/);
  assert.equal((await b.post('/api/live-npc/speaker', { id, playerId: player.id, on: true })).json.ok, true);
  await waitFor(() => b.output.includes('fixture-live-duration: armed'));
  await next((name, data) => name === 'live_npc' && data.sceneId === id && data.type === 'ended');
  const after = await b.state();
  assert.equal(after.phase, 'playing');
  assert.equal(after.turnNumber, initial.turnNumber);
  await b.post('/api/turn', { eventType: 'player_turn', actions: [] });
  assert.equal(b.latestInbox().liveSceneResults[0].endReason, 'süre doldu');
});

test('ayrı kamp sohbeti ses hazırken ilk mevcut katılımcıyı bekler', { timeout: 15_000 }, async (t) => {
  const b = await startBridge({
    state: baseState({ phase: 'playing', players: { [player.id]: player } }),
    env: { ...LIVE_TEST_ENV, YD_LIVE_DURATION_PROBE: '1', YD_LIVE_SETUP_DELAY_MS: '700' }
  });
  t.after(() => b.stop());
  await b.gmReply({ tts: false, liveScenes: [{ ...LIVE_CARD, maxMinutes: 4 }, { ...SECOND_LIVE_CARD, maxMinutes: 4 }] });
  const [{ id }, second] = (await b.state()).liveScenes;
  const next = await openEvents(b, t);
  const move = (verb, sceneId = id) => b.post(`/api/live-scene/${verb}`, { sceneId, playerId: player.id });
  assert.equal((await move('join')).status, 200);
  assert.equal((await move('leave')).status, 200);
  await next((name, data) => name === 'live_npc' && data.sceneId === id && data.type === 'ready');
  assert.doesNotMatch(b.output, /fixture-live-duration: armed/);
  assert.equal((await move('join')).status, 200);
  await waitFor(() => b.output.includes('fixture-live-duration: armed'));
  assert.deepEqual((await b.state()).liveScenes[0].participantIds, [player.id]);
  await next((name, data) => name === 'live_npc' && data.sceneId === id && data.type === 'ended');
  assert.equal((await move('join', second.id)).status, 200);
  assert.equal((b.output.match(/fixture-live-duration: armed/g) || []).length, 1);
  await next((name, data) => name === 'live_npc' && data.sceneId === second.id && data.type === 'ready');
  await waitFor(() => (b.output.match(/fixture-live-duration: armed/g) || []).length === 2);
  await next((name, data) => name === 'live_npc' && data.sceneId === second.id && data.type === 'ended');
  await b.post('/api/turn', { eventType: 'player_turn', actions: [] });
  assert.deepEqual(b.latestInbox().liveSceneResults.map(({ id, endReason }) => [id, endReason]),
    [[id, 'süre doldu'], [second.id, 'süre doldu']]);
});
