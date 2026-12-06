// Canlı NPC (Gemini 4 Live) uçları. Hepsi yalnız Host (X-Host-Token / ?token=).
//  GET  /live-npc                  v4.80 deneme sayfası (bridge/live-npc-test.html; GitHub Pages'te yok)
//  POST /api/live-npc/start        deneme: { card } → { id, warnings }
//  POST /api/live-scene/start      v4.81 masada: GM'in teklif ettiği sahneyi başlat → { id }
//  POST /api/live-scene/cancel     teklifi geri çevir ya da süren konuşmayı bitir
//  GET  /api/live-npc/events?id=   SSE (deneme sayfası); masadaki sahnenin olayları ana SSE'ye `live_npc` olarak da gider
//  POST /api/live-npc/audio        { id, data, pause? }  16 kHz PCM16 base64 parça (Host'un karıştırdığı mikrofonlar)
//  POST /api/live-npc/speaker      { id, playerId, on }  bas-konuş: kim konuşuyor
//  POST /api/live-npc/text         { id, text, playerId? }
//  POST /api/live-npc/stop         { id }
// Live'a yalnız sahne kartı + masa kuralları + karakter adları gider; gm_secret/ burada hiç okunmaz.
import path from 'node:path';
import { tableLimitsForGm } from '../../docs/client-rules.js';
import { liveEventForPeers } from '../../docs/live-scene-rules.js';
import { cardWarnings, cleanSceneCard, startLiveNpcSession } from '../live-npc.mjs';
import { noteGm } from './gm-feedback.mjs';
import { broadcastSSE, corsHeaders, parseBody, sendJson, serveStaticFile, sseEvent } from './http.mjs';
import { dropOfferedLiveScene, finishLiveScene, markLiveSceneStarted, partyNames } from './live-scene.mjs';
import { LOGS_DIR, PUBLIC_STATE_PATH, ROOT, WHISPERS_PATH, readJsonSafe, writeJsonAtomic } from './store.mjs';

export const LIVE_NPC_DIR = path.join(LOGS_DIR, 'live_npc');
let active = null; // { handle, clients:Set, backlog:[], id, sceneId }

const publishState = (state) => {
  writeJsonAtomic(PUBLIC_STATE_PATH, state);
  broadcastSSE('state_update', { state, whispersByPlayer: readJsonSafe(WHISPERS_PATH, {}) });
};

function launch({ card, party = [], sceneId = null }, startSession) {
  const state = readJsonSafe(PUBLIC_STATE_PATH, {});
  const entry = { clients: new Set(), backlog: [], id: null, handle: null, sceneId };
  entry.handle = startSession({
    card,
    party,
    drainAudio: Boolean(sceneId),
    tableHint: tableLimitsForGm(state.tableLimits).hint,
    transcriptDir: LIVE_NPC_DIR,
    onEvent: (e) => {
      if (active === entry) {
        if (sceneId) {
          const pub = e.type === 'audio' ? { type: 'audio', data: e.data, rate: e.rate } : liveEventForPeers(e);
          if (pub) broadcastSSE('live_npc', { ...pub, sceneId });
        } else {
          if (!entry.clients.size && e.type !== 'audio' && entry.backlog.length < 50) entry.backlog.push(e);
          const chunk = sseEvent('live', e);
          for (const res of entry.clients) {
            try { res.write(chunk); } catch { entry.clients.delete(res); }
          }
        }
      }
      if (e.type === 'ended') {
        if (sceneId) {
          if (active === entry) active = null;
          const current = entry.finishState ?? readJsonSafe(PUBLIC_STATE_PATH, {});
          if (current.liveScene?.id !== sceneId || current.liveScene.status !== 'live') return;
          finishLiveScene(current, entry.handle.session);
          if (!entry.finishState) publishState(current);
        } else {
          for (const res of entry.clients) res.end();
          setTimeout(() => { if (active === entry) active = null; }, 2000).unref?.();
        }
      }
    }
  });
  entry.id = entry.handle.session.id;
  active = entry;
  return entry;
}

/** Paket hazırlanırken sonuç aynı durum yazımında kaydedilir. */
export function endTableLiveScene(reason, state) {
  if (!active?.sceneId || (state && active.sceneId !== state.liveScene?.id)) return false;
  active.finishState = state;
  active.handle.stop(reason);
  return true;
}

/** Uç bu modüle aitse işler ve true döner. startSession testte sahte oturumla değiştirilebilir. */
export async function handleLiveNpcRoute(req, res, url, pathname, requireHostAuth, startSession = startLiveNpcSession) {
  if (req.method === 'GET' && pathname === '/live-npc') {
    serveStaticFile(res, path.join(ROOT, 'bridge'), 'live-npc-test.html', req);
    return true;
  }
  if (!pathname.startsWith('/api/live-npc/') && !pathname.startsWith('/api/live-scene/')) return false;
  if (!requireHostAuth()) return true;
  const reply = (status, data) => { sendJson(res, status, data, req); return true; };
  const sameId = (id) => active && id === (active.sceneId ?? active.id);

  if (req.method === 'GET' && pathname === '/api/live-npc/events') {
    if (active?.sceneId || !sameId(url.searchParams.get('id'))) return reply(404, { ok: false, error: 'Oturum yok.' });
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive', ...corsHeaders(req) });
    res.write(': connected\n\n');
    const mine = active;
    mine.clients.add(res);
    for (const e of mine.backlog) res.write(sseEvent('live', e));
    if (mine.handle.session.status === 'closed') res.end();
    res.on('close', () => mine.clients.delete(res));
    return true;
  }

  let body;
  try {
    body = req.method === 'POST' ? await parseBody(req) : {};
  } catch {
    return reply(400, { ok: false, error: 'Geçersiz JSON.' });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return reply(400, { ok: false, error: 'Geçersiz istek.' });

  if (req.method === 'POST' && pathname === '/api/live-npc/start') {
    if (active?.sceneId) return reply(409, { ok: false, error: 'Masada canlı konuşma sürüyor; önce onu bitir.' });
    const { card, error } = cleanSceneCard(body.card);
    if (error) return reply(400, { ok: false, error });
    if (active) active.handle.stop('yeni oturum başladı');
    let entry;
    try {
      entry = launch({ card }, startSession);
    } catch (err) {
      return reply(400, { ok: false, error: err.message });
    }
    console.log(`[live-npc] deneme · ${card.npc.name} · oturum ${entry.id} · en çok ${card.maxMinutes} dk`);
    return reply(200, { ok: true, id: entry.id, maxMinutes: card.maxMinutes, warnings: cardWarnings(card) });
  }

  if (req.method === 'POST' && pathname === '/api/live-scene/start') {
    const state = readJsonSafe(PUBLIC_STATE_PATH, {});
    const scene = state.liveScene;
    if (scene?.status !== 'offered' || !state.liveSceneCard) return reply(409, { ok: false, error: 'Başlatılacak canlı konuşma yok.' });
    if (body.sceneId !== scene.id || state.sessionClosing || state.sessionClosed) return reply(409, { ok: false, error: 'Canlı konuşma teklifi değişti.' });
    if (active) active.handle.stop('masada canlı konuşma başladı');
    const sceneId = scene.id;
    let entry;
    try {
      entry = launch({
        card: state.liveSceneCard,
        party: partyNames(state),
        sceneId
      }, startSession);
    } catch (err) {
      return reply(400, { ok: false, error: err.message });
    }
    markLiveSceneStarted(state);
    try {
      publishState(state);
    } catch (err) {
      entry.handle.stop('sahne kaydedilemedi');
      return reply(500, { ok: false, error: 'Canlı konuşma kaydedilemedi.' });
    }
    console.log(`[live-npc] masa · ${scene.npcName} · oturum ${entry.id} · en çok ${scene.maxMinutes} dk`);
    return reply(200, { ok: true, id: sceneId, maxMinutes: scene.maxMinutes });
  }

  if (req.method === 'POST' && pathname === '/api/live-scene/cancel') {
    const state = readJsonSafe(PUBLIC_STATE_PATH, {});
    if (body.sceneId !== state.liveScene?.id || !state.liveScene) return reply(409, { ok: false, error: 'Canlı konuşma değişti.' });
    if (endTableLiveScene('Host bitirdi', state)) {
      publishState(state);
      return reply(200, { ok: true, ended: true });
    }
    if (!dropOfferedLiveScene(state, 'Host vazgeçti')) return reply(409, { ok: false, error: 'Canlı konuşma bulunamadı.' });
    noteGm('bilgi', 'Host canlı konuşmayı başlatmadı. Konuşmayı yazıyla sür.');
    publishState(state);
    return reply(200, { ok: true, cancelled: true });
  }

  if (!sameId(body.id) || active.handle.session.status === 'closed') return reply(404, { ok: false, error: 'Oturum yok ya da bitti.' });
  const nameOf = (playerId) => {
    const p = readJsonSafe(PUBLIC_STATE_PATH, {}).players?.[String(playerId || '')];
    return String(p?.name || '').trim();
  };

  if (req.method === 'POST' && pathname === '/api/live-npc/audio') {
    const data = typeof body.data === 'string' && body.data.length <= 200_000 ? body.data : '';
    if (body.pause) active.handle.audioPaused();
    return reply(200, { ok: data ? active.handle.sendAudio(data) : true });
  }
  if (req.method === 'POST' && pathname === '/api/live-npc/speaker') {
    const name = nameOf(body.playerId);
    if (name) active.handle.setSpeaker(name, body.on === true);
    return reply(200, { ok: Boolean(name) });
  }
  if (!active.sceneId && req.method === 'POST' && pathname === '/api/live-npc/text') {
    return reply(200, { ok: active.handle.sendText(body.text, nameOf(body.playerId)) });
  }
  if (!active.sceneId && req.method === 'POST' && pathname === '/api/live-npc/stop') {
    const s = active.handle.stop('Host durdurdu');
    return reply(200, { ok: true, transcriptPath: s.transcriptPath, lines: s.lines.length });
  }
  return reply(404, { ok: false, error: 'Bilinmeyen uç.' });
}
