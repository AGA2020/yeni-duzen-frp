export const DIAGNOSTIC_LIMIT = 200;

export const DIAGNOSTIC_OPERATIONS = Object.freeze({
  '/api/state': 'state',
  '/api/turn': 'turn',
  '/api/sync-players': 'sync_players',
  '/api/saves': 'saves',
  '/api/saves/create': 'save_create',
  '/api/saves/load': 'save_load',
  '/api/saves/reset': 'save_reset',
  '/api/transfer-item': 'transfer_item',
  '/api/drop-item': 'drop_item',
  '/api/explore-move': 'explore_move',
  '/api/interact': 'interact',
  '/api/noise': 'noise',
  '/api/stash-put': 'stash_put',
  '/api/stash-take': 'stash_take',
  '/api/claim-promotion': 'claim_promotion'
});

const OPERATIONS = new Set(Object.values(DIAGNOSTIC_OPERATIONS));
const HOST_EVENTS = new Set([
  'host_start', 'host_ready', 'host_auth_rejected', 'host_state_unavailable', 'host_closed',
  'p2p_open', 'p2p_closed', 'p2p_send_failed', 'p2p_signaling_disconnected', 'p2p_signaling_error',
  'sse_connected', 'sse_disconnected', 'sse_invalid_event', 'api_response', 'api_network_failed',
  'turn_submit', 'turn_retry', 'turn_failed', 'javascript_error', 'unhandled_rejection'
]);
const BRIDGE_EVENTS = new Set([
  'bridge_started', 'api_response', 'turn_queued', 'turn_replayed', 'turn_conflict',
  'gm_reply_applied', 'gm_reply_rejected', 'gm_reply_stale', 'outbox_failed', 'tts_failed'
]);
const TTS_TARGETS = new Set(['turn', 'recap']);
const TTS_REASONS = new Set(['missing_key', 'network', 'invalid_response', 'no_audio', 'http', 'output', 'unknown']);
const PHASES = new Set(['lobby', 'playing', 'awaiting_roll', 'gm_thinking']);
const SCRIPTS = new Set(['app.js', 'audio.js', 'items.js', 'diagnostics.js', 'changelog.js']);
const ERROR_TYPES = new Set([
  'AbortError', 'Error', 'InvalidStateError', 'NetworkError', 'NotAllowedError', 'RangeError',
  'ReferenceError', 'SecurityError', 'SyntaxError', 'TimeoutError', 'TypeError',
  'browser-incompatible', 'disconnected', 'invalid-id', 'invalid-key', 'network', 'peer-unavailable',
  'server-error', 'socket-closed', 'socket-error', 'ssl-unavailable', 'unavailable-id', 'webrtc'
]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * v4.59: Köprünün 4xx/5xx cevabındaki hata metni (4 Aralık'ta 409'ların nedeni raporda görünmüyordu).
 * Yalnız köprü kayıtlarında tutulur. Tırnak içindeki her şey (istek gövdesinden gelebilecek metin), adresler,
 * dosya yolları ve uzun anahtar benzeri diziler atılır; 140 karakterle sınırlanır.
 */
export function cleanDiagnosticError(text) {
  if (typeof text !== 'string') return null;
  const clean = text
    .replace(/"[^"]*"|“[^”]*”/g, '…')
    .replace(/(^|[\s(:,])'[^']*'/g, '$1…') // tırnaklı alıntı; "Ali'nin" gibi kesme işareti kalır
    .replace(/\b(?:https?|wss?|file):\/\/\S+/gi, '<adres>')
    .replace(/[A-Za-z]:[\\/][^\s,;)]*|(?:^|\s)\/[\w.-]+(?:\/[\w.-]+)+/g, ' <yol>')
    .replace(/\b[0-9a-f]{16,}\b|\b[A-Za-z0-9_-]{32,}\b/gi, '<gizli>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
  return clean || null;
}

// Rebuild with approved fields so request bodies, arbitrary error messages and URLs are never exported.
export function normalizeDiagnosticEvent(entry) {
  const {
    source, event, at, version, phase, turn, operation, status, submissionId, peers,
    errorType, error, script, line, column, ttsTarget, ttsReason
  } = entry ?? {};
  const events = source === 'host' ? HOST_EVENTS : source === 'bridge' ? BRIDGE_EVENTS : null;
  if (!events?.has(event) || typeof at !== 'string' || at.length > 30) return null;
  const time = Date.parse(at);
  if (!Number.isFinite(time)) return null;
  const clean = { at: new Date(time).toISOString(), source, event };
  if (typeof version === 'string' && /^\d{1,4}(\.\d{1,4}){1,2}$/.test(version)) clean.version = version;
  if (PHASES.has(phase)) clean.phase = phase;
  if (Number.isSafeInteger(turn) && turn >= 0) clean.turn = turn;
  if (OPERATIONS.has(operation)) clean.operation = operation;
  if (Number.isInteger(status) && status >= 100 && status <= 599) clean.status = status;
  if (typeof submissionId === 'string' && UUID.test(submissionId)) clean.submissionId = submissionId;
  if (Number.isSafeInteger(peers) && peers >= 0) clean.peers = peers;
  if (ERROR_TYPES.has(errorType)) clean.errorType = errorType;
  if (source === 'bridge' && event === 'api_response' && clean.status >= 400) {
    const text = cleanDiagnosticError(error);
    if (text) clean.error = text;
  }
  if (event === 'tts_failed') {
    if (TTS_TARGETS.has(ttsTarget)) clean.ttsTarget = ttsTarget;
    if (TTS_REASONS.has(ttsReason)) clean.ttsReason = ttsReason;
  }
  if (SCRIPTS.has(script)) {
    clean.script = script;
    if (Number.isSafeInteger(line) && line > 0) clean.line = line;
    if (Number.isSafeInteger(column) && column > 0) clean.column = column;
  }
  return clean;
}

export function diagnosticHistory(entries, source) {
  if (!Array.isArray(entries)) return [];
  return entries.slice(-DIAGNOSTIC_LIMIT).map(normalizeDiagnosticEvent).filter((entry) => entry?.source === source);
}
