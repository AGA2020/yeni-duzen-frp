// Host uçları. Her masa sahnesi kendi Gemini oturumunu ve sunucu olaylarını taşır.
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { tableLimitsForGm } from '../../docs/client-rules.js';
import { liveEventForPeers } from '../../docs/live-scene-rules.js';
import { cardWarnings, cleanSceneCard, MAX_LIVE_SCENES, startLiveNpcSession } from '../live-npc.mjs';
import { broadcastSSE, corsHeaders, parseBody, sendJson, serveStaticFile, sseEvent } from './http.mjs';
import { applyLiveEscortWalk, checkLiveEscort } from './live-escort.mjs';
import {
  dropOfferedLiveScene, finishLiveScene, markLiveSceneStarted, moveLiveParticipant, partyNames, tableLiveCard, tableLiveScenes
} from './live-scene.mjs';
import { LOGS_DIR, PUBLIC_STATE_PATH, ROOT, WHISPERS_PATH, readJsonSafe, writeJsonAtomic } from './store.mjs';

export const LIVE_NPC_DIR = path.join(LOGS_DIR, 'live_npc');
const sessions = new Map();
let demo = null;
const ESCORT_REPLY_MS = 25_000;
const ESCORT_APPROVAL_MS = 60_000;

function escortStatus(entry, invite, status) {
  broadcastSSE('live_npc', {
    type: 'escort_status', sceneId: entry.sceneId, playerId: invite.playerId,
    requestId: invite.id, label: invite.target.label, status
  });
}

function clearEscortInvite(entry, status) {
  const invite = entry?.invite;
  if (!invite) return;
  clearTimeout(invite.timer);
  delete entry.invite;
  if (status) escortStatus(entry, invite, status);
}

function setEscortExpiry(entry, ms) {
  const invite = entry.invite;
  clearTimeout(invite.timer);
  invite.timer = setTimeout(() => clearEscortInvite(entry, 'expired'), ms);
  invite.timer.unref?.();
}

function recordEscort(entry, record) {
  entry.escorts.push(record);
  if (entry.escorts.length > 12) entry.escorts.shift();
}

function participates(scene, playerId) {
  return Boolean(scene && (!scene.participantIds || scene.participantIds.includes(playerId)));
}

function decideEscort(entry, { requestId, accepted }) {
  const invite = entry.invite;
  if (!invite || invite.id !== requestId || invite.approved) return false;
  const state = readJsonSafe(PUBLIC_STATE_PATH, {});
  const scene = tableLiveScenes(state).find((item) => item.id === entry.sceneId && item.status === 'live');
  if (!participates(scene, invite.playerId) || checkLiveEscort(state, scene, entry.escort, invite.playerId).error) {
    clearEscortInvite(entry, 'expired');
    return false;
  }
  if (accepted) {
    invite.approved = true;
    setEscortExpiry(entry, ESCORT_APPROVAL_MS);
    escortStatus(entry, invite, 'approved');
  } else {
    recordEscort(entry, { playerId: invite.playerId, destination: invite.target.label, status: 'declined' });
    clearEscortInvite(entry, 'declined');
  }
  return true;
}

function publishState(state) {
  writeJsonAtomic(PUBLIC_STATE_PATH, state);
  broadcastSSE('state_update', { state, whispersByPlayer: readJsonSafe(WHISPERS_PATH, {}) });
}

function publishLiveEvent(entry, event) {
  if (entry.sceneId) {
    if (sessions.get(entry.sceneId) !== entry) return;
    if (event.type === 'reconnecting' || event.type === 'ready') {
      const state = readJsonSafe(PUBLIC_STATE_PATH, {});
      const scene = tableLiveScenes(state).find((item) => item.id === entry.sceneId && item.status === 'live');
      const reconnecting = event.type === 'reconnecting';
      if (scene && Boolean(scene.reconnecting) !== reconnecting) {
        if (reconnecting) scene.reconnecting = true;
        else delete scene.reconnecting;
        publishState(state);
      }
      if (!reconnecting && scene?.participantIds?.length) entry.handle.startDuration();
    }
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
  clearEscortInvite(entry);
  sessions.delete(entry.sceneId);
  const state = entry.finishState ?? readJsonSafe(PUBLIC_STATE_PATH, {});
  const scene = tableLiveScenes(state).find((item) => item.id === entry.sceneId && item.status === 'live');
  if (!scene) return;
  finishLiveScene(state, scene, entry.handle.session, entry.joined, entry.escorts);
  if (!entry.finishState) publishState(state);
}

function launch(startSession, state, { card, sceneId, party = [] }) {
  const entry = sceneId
    ? { sceneId, joined: new Set(), escort: card.escort, escorts: [], publicSpeaker: false }
    : { clients: new Set(), backlog: [] };
  entry.handle = startSession({
    card,
    party,
    drainAudio: Boolean(sceneId),
    deferDuration: Boolean(sceneId),
    tableHint: tableLimitsForGm(state.tableLimits).hint,
    transcriptDir: LIVE_NPC_DIR,
    onEscortDecision: (decision) => sessions.get(sceneId) === entry && decideEscort(entry, decision),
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
  if (join) {
    entry.joined.add(playerId);
    // Bağlantı zaten kurulmuşsa hazır olayı yeniden gelmez.
    entry.handle.startDuration();
  }
  if (previous && (!join || previous !== scene)) {
    const previousEntry = sessions.get(previous.id);
    previousEntry?.handle.setSpeaker(partyNames(state, [playerId])[0], false);
    if (previousEntry?.invite?.playerId === playerId) clearEscortInvite(previousEntry, 'expired');
  }
}

function handleEscortControl(pathname, body, reply, state, scene, entry) {
  const { playerId } = body;
  if (typeof playerId !== 'string' || !entry?.escort || scene.status !== 'live' || !participates(scene, playerId)) {
    return reply(403, { ok: false, error: 'Bu canlı görüşmede eşlik hakkın yok.' });
  }
  const check = checkLiveEscort(state, scene, entry.escort, playerId);
  if (check.error) return reply(409, { ok: false, error: check.error });

  if (pathname === '/api/live-scene/escort-request') {
    const target = entry.escort.destinations.find((item) => item.id === body.destinationId);
    if (!target) return reply(409, { ok: false, error: 'Bu hedef için GM eşlik izni gerekli.' });
    if (entry.invite) {
      const current = entry.invite;
      if (current.playerId === playerId && current.target.id === target.id) {
        escortStatus(entry, current, current.approved ? 'approved' : 'pending');
        return reply(200, { ok: true });
      }
      return reply(409, { ok: false, error: 'NPC bir eşlik isteğini değerlendiriyor.' });
    }
    const invite = { id: randomUUID(), playerId, target };
    entry.invite = invite;
    setEscortExpiry(entry, ESCORT_REPLY_MS);
    escortStatus(entry, invite, 'pending');
    const [name] = partyNames(state, [playerId]);
    if (!entry.handle.inviteEscort({ id: invite.id, name, target })) {
      clearEscortInvite(entry, 'expired');
      return reply(409, { ok: false, error: 'NPC henüz yeni bir istek alamıyor.' });
    }
    return reply(200, { ok: true });
  }

  const invite = entry.invite;
  if (!invite?.approved || invite.playerId !== playerId || invite.id !== body.requestId) {
    return reply(409, { ok: false, error: 'Geçerli NPC onayı gerekli.' });
  }
  const result = applyLiveEscortWalk(state, scene, entry.escort, playerId, invite.target);
  if (!result.ok || !result.move) {
    return reply(409, { ok: false, error: result.error || 'Birlikte yürüyüş için geçilebilir yol yok.' });
  }
  publishState(state);
  recordEscort(entry, result.escort);
  clearEscortInvite(entry, 'used');
  entry.handle.reportEscortPosition(result.escort.status === 'arrived'
    ? `${invite.target.label} noktasına birlikte vardınız. Konuşma burada sürüyor.`
    : 'Yürüyüş yolda durdu. Hedefe henüz varılmadı.');
  return reply(200, { ok: true, status: result.escort.status });
}

function handleTableControl(pathname, body, reply, startSession) {
  const state = readJsonSafe(PUBLIC_STATE_PATH, {});
  const scene = tableLiveScenes(state).find((item) => item.id === body.sceneId);
  if (!scene) return reply(409, { ok: false, error: 'Canlı konuşma teklifi değişti.' });
  const limited = Array.isArray(scene.participantIds);
  const entry = sessions.get(scene.id);
  if (pathname === '/api/live-scene/escort-request' || pathname === '/api/live-scene/escort-walk') {
    return handleEscortControl(pathname, body, reply, state, scene, entry);
  }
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
      delete card.escort;
      demo?.handle.stop('yeni oturum başladı');
      const entry = launch(startSession, readJsonSafe(PUBLIC_STATE_PATH, {}), { card });
      return reply(200, { ok: true, id: entry.handle.session.id, maxMinutes: card.maxMinutes, warnings: cardWarnings(card) });
    }
    const entry = sessions.get(body.id) ?? (demo?.handle.session.id === body.id ? demo : null);
    if (!entry || entry.handle.session.status === 'closed') return reply(404, { ok: false, error: 'Oturum yok ya da bitti.' });
    if (pathname === '/api/live-npc/audio') {
      const data = typeof body.data === 'string' && body.data.length <= 200_000 ? body.data : '';
      if (body.pause) entry.handle.audioPaused();
      const ok = data ? entry.handle.sendAudio(data) : true;
      if (ok && data && entry.publicSpeaker) entry.handle.startDuration();
      return reply(200, { ok });
    }
    if (pathname === '/api/live-npc/speaker') {
      const state = readJsonSafe(PUBLIC_STATE_PATH, {});
      const scene = entry.sceneId && tableLiveScenes(state).find((item) => item.id === entry.sceneId);
      if (scene?.participantIds && !scene.participantIds.includes(body.playerId)) {
        return reply(403, { ok: false, error: 'Oyuncu bu canlı konuşmaya katılmadı.' });
      }
      const [name] = partyNames(state, [body.playerId]);
      if (name) {
        entry.handle.setSpeaker(name, body.on === true);
        // Ortak konuşmada katıl düğmesi yok; ilk oyuncunun açılmış mikrofonu katılım sayılır.
        if (scene && !scene.participantIds && body.on === true
          && state.players[body.playerId]?.alive !== false && !state.players[body.playerId]?.afk) {
          entry.publicSpeaker = true;
          entry.handle.startDuration();
        }
      }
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
