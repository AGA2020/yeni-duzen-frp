// HTTP yardımcıları: SSE, CORS, host yetkisi, JSON yanıt, statik dosya
// (bridge/gm-bridge.mjs'ten bölündü; giriş noktası ve zamanlayıcılar gm-bridge.mjs'te)
import { ALLOWED_CORS_ORIGINS, HOST_TOKEN, recordBridgeDiagnostic } from './store.mjs';
import crypto from 'node:crypto';
import { fogView } from './fog.mjs';
import { showAllyInventories } from './ally-inventory.mjs';
import fs from 'node:fs';
import path from 'node:path';

export const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav'
};

export const sseClients = new Set();

export function sseEvent(eventName, payload) {
  return `event: ${eventName}\ndata: ${JSON.stringify(browserPayload(payload))}\n\n`;
}

// Tarayıcıya giden durumdan GM'e özel defter tutma alanlarını çıkar. Host bu durumu her
// güncellemede P2P ile HER oyuncuya ayrı ayrı yollar; zayıf yükleme hattında her bayt önemli.
// v4.38: gmTriggers / gmTriggerEvents GM'in gizli tetikleyicileri (tuzak, sonuç metni, not) — oyuncuya asla gitmez
export const BRIDGE_ONLY_FIELDS = ['writingMemory', 'gmBriefState', 'gmPacketContext', 'gmTriggers', 'gmTriggerEvents', 'doorPicks', 'willpowerAid', 'willpowerProgress', 'sceneCast', 'npcThreads', 'liveSceneCard', 'liveSceneCards', 'liveSceneResults', 'npcPresence', 'allyInventories', 'pendingNpcEscapes', 'preparedRolls', 'previousRollBatches', 'combatInitiative'];
// v4.42: savaş sisi — ekibin görmediği düşmanlar tarayıcıya hiç gitmez (fog.mjs › fogView)
export function browserState(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return state;
  const fogged = showAllyInventories(fogView(state));
  if (!BRIDGE_ONLY_FIELDS.some((k) => Object.hasOwn(fogged, k))) return fogged;
  const out = fogged === state ? { ...state } : fogged;
  for (const k of BRIDGE_ONLY_FIELDS) delete out[k];
  return out;
}
export function browserPayload(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data) || !data.state || typeof data.state !== 'object') return data;
  return { ...data, state: browserState(data.state) };
}

export function broadcastSSE(eventName, payload) {
  const chunk = sseEvent(eventName, payload);
  for (const res of sseClients) {
    try {
      res.write(chunk);
    } catch {
      sseClients.delete(res);
    }
  }
}

export function parseBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 5 * 1024 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

export function getAllowedOrigin(req) {
  const origin = req?.headers?.origin;
  if (!origin) return null;
  return ALLOWED_CORS_ORIGINS.has(origin) ? origin : null;
}

export function isOriginAllowed(req) {
  const origin = req?.headers?.origin;
  if (!origin) return true;
  return ALLOWED_CORS_ORIGINS.has(origin);
}

export function corsHeaders(req) {
  const headers = {
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Host-Token',
    'Access-Control-Allow-Private-Network': 'true'
  };
  const allowed = getAllowedOrigin(req);
  if (allowed) headers['Access-Control-Allow-Origin'] = allowed;
  return headers;
}

export function isAuthorizedHost(req, url) {
  const supplied = String(req?.headers?.['x-host-token'] || url?.searchParams?.get('token') || '').trim();
  if (!supplied || supplied.length !== HOST_TOKEN.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(supplied, 'utf8'), Buffer.from(HOST_TOKEN, 'utf8'));
  } catch {
    return false;
  }
}

export function sendJson(res, status, data, req = res?._req) {
  const operation = req?.diagnosticOperation;
  if (operation && (operation !== 'sync_players' || status >= 400)) {
    recordBridgeDiagnostic('api_response', data?.state ?? req.diagnosticState, {
      operation, status, submissionId: req.diagnosticSubmissionId,
      ...(status >= 400 && typeof data?.error === 'string' ? { error: data.error } : {})
    });
  }
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...corsHeaders(req)
  });
  res.end(JSON.stringify(browserPayload(data)));
}

export function serveStaticFile(res, baseDir, relPath, req = res?._req) {
  const safePath = path.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, '');
  const fullPath = path.resolve(baseDir, safePath);
  const baseWithSep = baseDir.endsWith(path.sep) ? baseDir : `${baseDir}${path.sep}`;
  if (fullPath !== baseDir && !fullPath.startsWith(baseWithSep)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  if (!fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }
  const ext = path.extname(fullPath).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  const stat = fs.statSync(fullPath);
  res.writeHead(200, {
    'Content-Type': mime,
    'Content-Length': stat.size,
    'Cache-Control': ext === '.html' || ext === '.js' || ext === '.css' ? 'no-cache' : 'public, max-age=3600',
    ...corsHeaders(req)
  });
  fs.createReadStream(fullPath).pipe(res);
}
