import test from 'node:test';
import assert from 'node:assert/strict';
import { checkReply } from '../bridge/reply-check.mjs';
import { applySubtitleEvent, isPttKeyEvent, liveBandModel, liveEventForPeers } from '../docs/live-scene-rules.js';
import { baseState, makePlayer, startBridge } from './helpers.mjs';
import { LIVE_CARD, LIVE_TEST_ENV, NPC_OPENING, NPC_SUMMARY, PLAYER_LINE, SECOND_LIVE_CARD, SECOND_NPC_OPENING } from './live-scene-fixtures.mjs';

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

test('köprü yeniden açılınca eski canlı sahne yeni bir Host teklifi olur', { timeout: 15_000 }, async (t) => {
  const state = baseState({ phase: 'playing', liveSceneCard: LIVE_CARD, liveScene: { ...offered, status: 'live', startedAt: 'yesterday' } });
  const b = await startBridge({ state, env: LIVE_TEST_ENV });
  t.after(async () => b.stop());
  const scene = (await b.state()).liveScene;
  assert.equal(scene.status, 'offered');
  assert.notEqual(scene.id, offered.id);
  assert.equal(scene.startedAt, undefined);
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
