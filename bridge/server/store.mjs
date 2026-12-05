// Yapılandırma, kampanya yolları, JSON okuma/yazma, günlük, teşhis kaydı
// (bridge/gm-bridge.mjs'ten bölündü; giriş noktası ve zamanlayıcılar gm-bridge.mjs'te)
import { CURRENT_VERSION } from '../../docs/changelog.js';
import { DIAGNOSTIC_LIMIT, diagnosticHistory, normalizeDiagnosticEvent } from '../../docs/diagnostics.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const __filename = fileURLToPath(import.meta.url);
export const __dirname = path.dirname(__filename);
export const ROOT = path.resolve(__dirname, '..', '..'); // bridge/server/ → depo kökü

export const PORT = Number(process.env.PORT || 3847);
export const HOST_TOKEN = (process.env.YD_HOST_TOKEN || '').trim() || crypto.randomBytes(16).toString('hex');
export const ALLOWED_CORS_ORIGINS = new Set([
  `http://localhost:${PORT}`,
  `http://127.0.0.1:${PORT}`,
  'https://aga2020.github.io'
]);
export const DOCS_DIR = path.join(ROOT, 'docs');
// YD_CAMPAIGN_DIR lets tests run the bridge against a throwaway copy of the campaign
export const CAMPAIGN_DIR = process.env.YD_CAMPAIGN_DIR ? path.resolve(process.env.YD_CAMPAIGN_DIR) : path.join(ROOT, 'campaign');
export const MEDIA_DIR = path.join(CAMPAIGN_DIR, 'media');
export const INBOX_DIR = path.join(CAMPAIGN_DIR, 'inbox');
export const STAGED_TURN_PATH = path.join(INBOX_DIR, '.turn-submission.pending');
export const OUTBOX_DIR = path.join(CAMPAIGN_DIR, 'outbox');
export const DRAFTS_DIR = path.join(OUTBOX_DIR, 'drafts');
export const MEDIA_JOBS_DIR = path.join(CAMPAIGN_DIR, 'media_jobs');
export const LOGS_DIR = path.join(CAMPAIGN_DIR, 'logs');
export const PROCESSED_DIR = path.join(LOGS_DIR, 'processed');
export const SAVES_DIR = path.join(CAMPAIGN_DIR, 'saves');
export const GM_SECRET_DIR = path.join(CAMPAIGN_DIR, 'gm_secret');
export const PREP_PATH = path.join(GM_SECRET_DIR, 'hazirlik.md');
export const NPCS_SECRET_PATH = path.join(GM_SECRET_DIR, 'npcs.json');

// Hazırlık defterinin yalnız dosya bilgisi (içerik ASLA okunmaz)
export function prepStatus() {
  try {
    const st = fs.statSync(PREP_PATH);
    return st.isFile() ? { exists: true, mtimeMs: st.mtimeMs } : { exists: false };
  } catch {
    return { exists: false };
  }
}
export const PUBLIC_STATE_PATH = path.join(CAMPAIGN_DIR, 'public_state.json');
export const WHISPERS_PATH = path.join(CAMPAIGN_DIR, 'whispers.json');
export const SESSION_LOG_PATH = path.join(LOGS_DIR, 'session_01.jsonl');
export const STORY_PATH = path.join(LOGS_DIR, 'story.jsonl'); // Hikâye Kitabı: yalnız oyuncuların gördüğü anlatı
export const DIAGNOSTICS_PATH = path.join(LOGS_DIR, 'host_diagnostics.json');
// v4.55: kayan pencere (son 200) uzun gecede oturumun başını kaybediyordu; rapor bu sona eklenen günlükten okur
export const DIAGNOSTICS_LOG_PATH = path.join(LOGS_DIR, 'host_diagnostics.jsonl');

for (const dir of [DOCS_DIR, MEDIA_DIR, INBOX_DIR, OUTBOX_DIR, DRAFTS_DIR, MEDIA_JOBS_DIR, LOGS_DIR, PROCESSED_DIR, SAVES_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

export const bridgeDiagnostics = diagnosticHistory(readJsonSafe(DIAGNOSTICS_PATH, []), 'bridge');

export function recordBridgeDiagnostic(event, state, details = {}) {
  const entry = normalizeDiagnosticEvent({
    ...details, at: new Date().toISOString(), source: 'bridge', event, version: CURRENT_VERSION,
    turn: state?.turnNumber, phase: state?.phase
  });
  if (!entry) return;
  bridgeDiagnostics.push(entry);
  if (bridgeDiagnostics.length > DIAGNOSTIC_LIMIT) bridgeDiagnostics.shift();
  try { writeJsonAtomic(DIAGNOSTICS_PATH, bridgeDiagnostics); } catch { /* the in-memory report is still available */ }
  try { fs.appendFileSync(DIAGNOSTICS_LOG_PATH, JSON.stringify(entry) + '\n'); } catch { /* rapor kayan pencereye düşer */ }
}

export function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (err) {
    console.error(`[bridge] Failed reading ${filePath}:`, err.message);
    return fallback;
  }
}

// Every write of the public state gets a strictly increasing stateSeq (also across bridge restarts: it starts
// from the clock). The host browser gets states from several paths at once — SSE pushes and the HTTP answers
// to its own requests (rolls, item use, turns) — and a slow answer can land after a newer push. With stateSeq
// the host keeps the newest state instead of rolling the table back a turn (docs/session.js applyIncomingState).
let lastStateSeq = 0;
export function nextStateSeq() {
  if (!lastStateSeq) lastStateSeq = Number(readJsonSafe(PUBLIC_STATE_PATH, {})?.stateSeq) || 0; // clock may have gone back
  lastStateSeq = Math.max(lastStateSeq + 1, Date.now());
  return lastStateSeq;
}

// v4.55: Windows'ta hedef dosya bir anlığına kilitliyse (antivirüs, dosyayı okuyan GM ajanı) yer değiştirme
// EPERM/EBUSY/EACCES ile düşer. 4 Aralık'ta üç yazım böyle kayboldu (2 oyuncu eşitlemesi, 1 keşif hareketi)
// ve .tmp dosyaları ortada kaldı. Kısa aralıklarla yeniden dener; olmazsa geçici dosyayı siler.
const RENAME_RETRY_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);
const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

export function renameWithRetry(from, to, { rename = fs.renameSync, tries = 8, waitMs = 25 } = {}) {
  for (let i = 1; ; i++) {
    try {
      rename(from, to);
      return i;
    } catch (err) {
      if (!RENAME_RETRY_CODES.has(err?.code) || i >= tries) {
        try { fs.rmSync(from, { force: true }); } catch { /* geçici dosya zaten yok */ }
        throw err;
      }
      sleepSync(waitMs * i);
    }
  }
}

export function writeJsonAtomic(filePath, data) {
  if (filePath === PUBLIC_STATE_PATH && data && typeof data === 'object') data.stateSeq = nextStateSeq();
  const tmp = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  renameWithRetry(tmp, filePath);
}

export function appendLog(entry) {
  const line = JSON.stringify({ loggedAt: new Date().toISOString(), ...entry }) + '\n';
  fs.appendFileSync(SESSION_LOG_PATH, line, 'utf8');
}
