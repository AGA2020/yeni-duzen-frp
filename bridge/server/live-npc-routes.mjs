// Host uçları. Her masa sahnesi kendi Gemini oturumunu ve sunucu olaylarını taşır.
import path from 'node:path';
import { tableLimitsForGm } from '../../docs/client-rules.js';
import { liveEventForPeers } from '../../docs/live-scene-rules.js';
import { cardWarnings, cleanSceneCard, MAX_LIVE_SCENES, startLiveNpcSession } from '../live-npc.mjs';
import { broadcastSSE, corsHeaders, parseBody, sendJson, serveStaticFile, sseEvent } from './http.mjs';
import {
  dropOfferedLiveScene, finishLiveScene, markLiveSceneStarted, moveLiveParticipant, partyNames, tableLiveCard, tableLiveScenes
} from './live-scene.mjs';
import { LOGS_DIR, PUBLIC_STATE_PATH, ROOT, WHISPERS_PATH, readJsonSafe, writeJsonAtomic } from './store.mjs';

export const LIVE_NPC_DIR = path.join(LOGS_DIR, 'live_npc');
const sessions = new Map();
let demo = null;

function publishState(state) {
  writeJsonAtomic(PUBLIC_STATE_PATH, state);
  broadcastSSE('state_update', { state, whispersByPlayer: readJsonSafe(WHISPERS_PATH, {}) });
}

function publishLiveEvent(entry, event) {
  if (entry.sceneId) {
    if (sessions.get(entry.sceneId) !== entry) return;
    const pub = event.type === 'audio' ? { type: 'audio', data: event.data, rate: event.rate } : liveEventForPeers(event);
    if (pub) broadcastSSE('live_npc', { ...pub, sceneId: entry.sceneId });
  } else if (demo === entry) {
    if (!entry.clients.size && event.type !== 'audio' && entry.backlog.length < 50) entry.backlog.push(event);
    const chunk = sseEvent('live', event);
    for (const res of entry.clients) {
      try { res.write(chunk); } catch { entry.clients.delete(res); }
    }
  }
}

function finishEntry(entry) {
  if (!entry.sceneId) {
    for (const res of entry.clients) res.end();
    setTimeout(() => { if (demo === entry) demo = null; }, 2000).unref?.();
    return;
  }
  if (sessions.get(entry.sceneId) !== entry) return;
  sessions.delete(entry.sceneId);
  const state = entry.finishState ?? readJsonSafe(PUBLIC_STATE_PATH, {});
  const scene = tableLiveScenes(state).find((item) => item.id === entry.sceneId && item.status === 'live');
  if (!scene) return;
  finishLiveScene(state, scene, entry.handle.session, entry.joined);
  if (!entry.finishState) publishState(state);
}

function launch(startSession, state, { card, sceneId, party = [] }) {
  const entry = sceneId
    ? { sceneId, joined: new Set() }
    : { clients: new Set(), backlog: [] };
  entry.handle = startSession({
    card,
    party,
    drainAudio: Boolean(sceneId),
    tableHint: tableLimitsForGm(state.tableLimits).hint,
    transcriptDir: LIVE_NPC_DIR,
    onEvent: (event) => {
      publishLiveEvent(entry, event);
      if (event.type === 'ended') finishEntry(entry);
    }
  });
  if (sceneId) sessions.set(sceneId, entry);
  else demo = entry;
  return entry;
}

function endScene(entry, reason, state) {
  entry.finishState = state;
  entry.handle.stop(reason);
}

/** Tur açılırken sonuçlar aynı durum yazımında kaydedilir. */
export function endTableLiveScenes(reason, state) {
  for (const entry of sessions.values()) endScene(entry, reason, state);
}

function openScene(startSession, state, scene, card, playerId) {
  if (sessions.size >= MAX_LIVE_SCENES) throw new Error('İki canlı konuşma zaten açık.');
  demo?.handle.stop('masada canlı konuşma başladı');
  const party = partyNames(state, playerId ? [playerId] : undefined);
  const entry = launch(startSession, state, { card, party, sceneId: scene.id });
  markLiveSceneStarted(scene);
  return entry;
}

function changeParticipant(state, scene, playerId, join, startSession) {
  const previous = tableLiveScenes(state).find((item) => item.participantIds?.includes(playerId));
  if (!join && previous !== scene) return;
  let entry = sessions.get(scene.id);
  let opened = false;
  if (join && !entry) {
    const card = tableLiveCard(state, scene);
    if (!card || scene.status !== 'offered') throw new Error('Canlı konuşma bulunamadı.');
    entry = openScene(startSession, state, scene, card, playerId);
    opened = true;
  }
  if (!moveLiveParticipant(state, playerId, join ? scene : null) && !opened) return;
  try {
    publishState(state);
  } catch (err) {
    if (opened) endScene(entry, 'sahne kaydedilemedi');
    throw err;
  }
  if (join) entry.joined.add(playerId);
  if (previous && (!join || previous !== scene)) {
    sessions.get(previous.id)?.handle.setSpeaker(partyNames(state, [playerId])[0], false);
  }
}

function handleTableControl(pathname, body, reply, startSession) {
  const state = readJsonSafe(PUBLIC_STATE_PATH, {});
  const scene = tableLiveScenes(state).find((item) => item.id === body.sceneId);
  if (!scene) return reply(409, { ok: false, error: 'Canlı konuşma teklifi değişti.' });
  const limited = Array.isArray(scene.participantIds);
  const entry = sessions.get(scene.id);
  if (pathname === '/api/live-scene/cancel') {
    if (entry) endScene(entry, 'Host bitirdi', state);
    else if (!dropOfferedLiveScene(state, scene, 'Host vazgeçti')) {
      return reply(409, { ok: false, error: 'Canlı konuşma bulunamadı.' });
    }
    publishState(state);
    return reply(200, { ok: true, ...(entry ? { ended: true } : { cancelled: true }) });
  }
  if (state.sessionClosing || state.sessionClosed) return reply(409, { ok: false, error: 'Oturum kapanıyor.' });
  if (pathname === '/api/live-scene/start') {
    const card = tableLiveCard(state, scene);
    if (limited || scene.status !== 'offered' || !card) return reply(409, { ok: false, error: 'Başlatılacak masa konuşması yok.' });
    const opened = openScene(startSession, state, scene, card);
    try {
      publishState(state);
    } catch {
      endScene(opened, 'sahne kaydedilemedi');
      return reply(500, { ok: false, error: 'Canlı konuşma kaydedilemedi.' });
    }
    return reply(200, { ok: true, id: scene.id, maxMinutes: scene.maxMinutes });
  }
  const join = pathname === '/api/live-scene/join';
  if (!join && pathname !== '/api/live-scene/leave') return reply(404, { ok: false, error: 'Bilinmeyen uç.' });
  const player = Object.hasOwn(state.players || {}, body.playerId) ? state.players[body.playerId] : null;
  if (!limited || !player || (join && (player.alive === false || player.afk))) {
    return reply(403, { ok: false, error: 'Bu oyuncu canlı konuşmaya katılamaz.' });
  }
  changeParticipant(state, scene, body.playerId, join, startSession);
  return reply(200, { ok: true, id: scene.id });
}

/** Uç bu modüle aitse işler ve true döner. */
export async function handleLiveNpcRoute(req, res, url, pathname, requireHostAuth, startSession = startLiveNpcSession) {
  if (req.method === 'GET' && pathname === '/live-npc') {
    serveStaticFile(res, path.join(ROOT, 'bridge'), 'live-npc-test.html', req);
    return true;
  }
  if (!pathname.startsWith('/api/live-npc/') && !pathname.startsWith('/api/live-scene/')) return false;
  if (!requireHostAuth()) return true;
  const reply = (status, data) => { sendJson(res, status, data, req); return true; };

  if (req.method === 'GET' && pathname === '/api/live-npc/events') {
    const entry = demo;
    if (!entry || url.searchParams.get('id') !== entry.handle.session.id) return reply(404, { ok: false, error: 'Oturum yok.' });
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive', ...corsHeaders(req) });
    res.write(': connected\n\n');
    entry.clients.add(res);
    for (const event of entry.backlog) res.write(sseEvent('live', event));
    if (entry.handle.session.status === 'closed') res.end();
    res.on('close', () => entry.clients.delete(res));
    return true;
  }
  if (req.method !== 'POST') return reply(404, { ok: false, error: 'Bilinmeyen uç.' });

  let body;
  try { body = await parseBody(req); } catch { return reply(400, { ok: false, error: 'Geçersiz JSON.' }); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return reply(400, { ok: false, error: 'Geçersiz istek.' });

  try {
    if (pathname.startsWith('/api/live-scene/')) return handleTableControl(pathname, body, reply, startSession);
    if (pathname === '/api/live-npc/start') {
      if (sessions.size) return reply(409, { ok: false, error: 'Masada canlı konuşma sürüyor; önce onu bitir.' });
      const { card, error } = cleanSceneCard(body.card);
      if (error) return reply(400, { ok: false, error });
      demo?.handle.stop('yeni oturum başladı');
      const entry = launch(startSession, readJsonSafe(PUBLIC_STATE_PATH, {}), { card });
      return reply(200, { ok: true, id: entry.handle.session.id, maxMinutes: card.maxMinutes, warnings: cardWarnings(card) });
    }
    const entry = sessions.get(body.id) ?? (demo?.handle.session.id === body.id ? demo : null);
    if (!entry || entry.handle.session.status === 'closed') return reply(404, { ok: false, error: 'Oturum yok ya da bitti.' });
    if (pathname === '/api/live-npc/audio') {
      const data = typeof body.data === 'string' && body.data.length <= 200_000 ? body.data : '';
      if (body.pause) entry.handle.audioPaused();
      return reply(200, { ok: data ? entry.handle.sendAudio(data) : true });
    }
    if (pathname === '/api/live-npc/speaker') {
      const state = readJsonSafe(PUBLIC_STATE_PATH, {});
      const scene = entry.sceneId && tableLiveScenes(state).find((item) => item.id === entry.sceneId);
      if (scene?.participantIds && !scene.participantIds.includes(body.playerId)) {
        return reply(403, { ok: false, error: 'Oyuncu bu canlı konuşmaya katılmadı.' });
      }
      const [name] = partyNames(state, [body.playerId]);
      if (name) entry.handle.setSpeaker(name, body.on === true);
      return reply(200, { ok: Boolean(name) });
    }
    if (!entry.sceneId && pathname === '/api/live-npc/text') {
      const [name] = partyNames(readJsonSafe(PUBLIC_STATE_PATH, {}), [body.playerId]);
      return reply(200, { ok: entry.handle.sendText(body.text, name) });
    }
    if (!entry.sceneId && pathname === '/api/live-npc/stop') {
      const s = entry.handle.stop('Host durdurdu');
      return reply(200, { ok: true, transcriptPath: s.transcriptPath, lines: s.lines.length });
    }
    return reply(404, { ok: false, error: 'Bilinmeyen uç.' });
  } catch (err) {
    return reply(400, { ok: false, error: err.message });
  }
}
