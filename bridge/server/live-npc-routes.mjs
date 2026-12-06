// v4.80 DENEME — Canlı NPC (Gemini 4 Live) uçları. Yalnız Host (X-Host-Token / ?token=).
//  GET  /live-npc                 deneme sayfası (bridge/live-npc-test.html; GitHub Pages'te yok)
//  POST /api/live-npc/start       { card } → { id, warnings }   (aynı anda tek oturum)
//  GET  /api/live-npc/events?id=  SSE: ready · audio · heard · said · line · interrupted · ended · error
//  POST /api/live-npc/audio       { id, data }  16 kHz PCM16 base64 parça
//  POST /api/live-npc/text        { id, text }  mikrofonsuz deneme
//  POST /api/live-npc/stop        { id }        → { transcriptPath }
// Live'a yalnız sahne kartı + masa kuralları gider; gm_secret/ burada hiç okunmaz.
import path from 'node:path';
import { tableLimitsForGm } from '../../docs/client-rules.js';
import { cardWarnings, cleanSceneCard, startLiveNpcSession } from '../live-npc.mjs';
import { corsHeaders, parseBody, sendJson, serveStaticFile, sseEvent } from './http.mjs';
import { LOGS_DIR, PUBLIC_STATE_PATH, ROOT, readJsonSafe } from './store.mjs';

export const LIVE_NPC_DIR = path.join(LOGS_DIR, 'live_npc');
let active = null; // { handle, clients:Set, id }

function broadcast(e) {
  if (!active) return;
  const chunk = sseEvent('live', e);
  for (const res of active.clients) {
    try { res.write(chunk); } catch { active.clients.delete(res); }
  }
}

/** Uç bu modüle aitse işler ve true döner. startSession testte sahte oturumla değiştirilebilir. */
export async function handleLiveNpcRoute(req, res, url, pathname, requireHostAuth, startSession = startLiveNpcSession) {
  if (req.method === 'GET' && pathname === '/live-npc') {
    serveStaticFile(res, path.join(ROOT, 'bridge'), 'live-npc-test.html', req);
    return true;
  }
  if (!pathname.startsWith('/api/live-npc/')) return false;
  if (!requireHostAuth()) return true;
  const sameId = (id) => active && id && String(id) === active.id;

  if (req.method === 'GET' && pathname === '/api/live-npc/events') {
    if (!sameId(url.searchParams.get('id'))) return sendJson(res, 404, { ok: false, error: 'Oturum yok.' }, req), true;
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive', ...corsHeaders(req) });
    res.write(': connected\n\n');
    const mine = active;
    mine.clients.add(res);
    for (const e of mine.backlog) res.write(sseEvent('live', e));
    res.on('close', () => mine.clients.delete(res));
    return true;
  }

  let body;
  try {
    body = req.method === 'POST' ? await parseBody(req) : {};
  } catch {
    return sendJson(res, 400, { ok: false, error: 'Geçersiz JSON.' }, req), true;
  }

  if (req.method === 'POST' && pathname === '/api/live-npc/start') {
    const { card, error } = cleanSceneCard(body.card);
    if (error) return sendJson(res, 400, { ok: false, error }, req), true;
    if (active) active.handle.stop('yeni oturum başladı');
    const state = readJsonSafe(PUBLIC_STATE_PATH, {});
    const entry = { clients: new Set(), backlog: [], id: null, handle: null };
    try {
      entry.handle = startSession({
        card,
        tableHint: tableLimitsForGm(state.tableLimits).hint,
        transcriptDir: LIVE_NPC_DIR,
        onEvent: (e) => {
          // SSE bağlanana kadar gelen ilk olaylar kaybolmasın (ses hariç, küçük tutulur)
          if (!entry.clients.size && e.type !== 'audio' && entry.backlog.length < 50) entry.backlog.push(e);
          if (active === entry) broadcast(e);
          if (e.type === 'ended' && active === entry) setTimeout(() => { if (active === entry) active = null; }, 2000).unref?.();
        }
      });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message }, req), true;
    }
    entry.id = entry.handle.session.id;
    active = entry;
    console.log(`[live-npc] ${card.npc.name} · oturum ${entry.id} · en çok ${card.maxMinutes} dk`);
    return sendJson(res, 200, { ok: true, id: entry.id, maxMinutes: card.maxMinutes, warnings: cardWarnings(card) }, req), true;
  }

  if (!sameId(body.id)) return sendJson(res, 404, { ok: false, error: 'Oturum yok ya da bitti.' }, req), true;

  if (req.method === 'POST' && pathname === '/api/live-npc/audio') {
    const data = typeof body.data === 'string' && body.data.length <= 200_000 ? body.data : '';
    if (body.pause) active.handle.audioPaused();
    return sendJson(res, 200, { ok: data ? active.handle.sendAudio(data) : true }, req), true;
  }
  if (req.method === 'POST' && pathname === '/api/live-npc/text') {
    return sendJson(res, 200, { ok: active.handle.sendText(body.text) }, req), true;
  }
  if (req.method === 'POST' && pathname === '/api/live-npc/stop') {
    const s = active.handle.stop('Host durdurdu');
    return sendJson(res, 200, { ok: true, transcriptPath: s.transcriptPath, lines: s.lines.length }, req), true;
  }
  return sendJson(res, 404, { ok: false, error: 'Bilinmeyen uç.' }, req), true;
}
