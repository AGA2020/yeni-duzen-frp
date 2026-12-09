import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildGmOpeningSummary } from './gm-opening-summary.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CAMPAIGN_DIR = process.env.YD_CAMPAIGN_DIR ? path.resolve(process.env.YD_CAMPAIGN_DIR) : path.resolve(__dirname, '..', 'campaign');
const INBOX_DIR = path.join(CAMPAIGN_DIR, 'inbox');
const OUTBOX_DIR = path.join(CAMPAIGN_DIR, 'outbox');
const STATE_PATH = path.join(CAMPAIGN_DIR, 'public_state.json');
const CONTEXT_PATH = path.join(CAMPAIGN_DIR, 'logs', 'gm-packet-context.json');

function hasQueuedReply(packet) {
  if (!fs.existsSync(OUTBOX_DIR)) return false;
  return fs.readdirSync(OUTBOX_DIR).some((name) => {
    if (!name.endsWith('.json')) return false;
    try {
      const reply = JSON.parse(fs.readFileSync(path.join(OUTBOX_DIR, name), 'utf8'));
      return reply?.requestId === packet.requestId && reply.sessionId === packet.sessionId;
    } catch {
      return false;
    }
  });
}

function readPendingPacket(state) {
  const request = state.pendingGmRequest;
  if (!request) return null;
  const packet = JSON.parse(fs.readFileSync(path.join(INBOX_DIR, request.inboxFile), 'utf8'));
  return packet.requestId === request.requestId && packet.sessionId === state.gmSessionId ? packet : null;
}

function checkInbox(afterRequestId) {
  try {
    const state = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
    let packet = readPendingPacket(state);
    if (!packet) return false;
    const sameRequest = packet.requestId === afterRequestId;
    if ((sameRequest || state.pendingGmRequest.waitForRolls) && hasQueuedReply(packet)) return false;
    if (sameRequest) {
      // The bridge may have applied or rejected the reply while the outbox was being scanned.
      const freshState = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
      packet = readPendingPacket(freshState);
      if (!packet || packet.requestId !== afterRequestId || hasQueuedReply(packet)) return false;
      if (!packet.rejectedReply) {
        console.error('GM_REPLY_REQUIRED: Bu isteğin cevabı henüz outbox’a gönderilmedi. Taslağı node bridge/check-reply.mjs <taslak> --send ile şimdi gönder.');
        process.exitCode = 2;
        return true;
      }
    }
    console.log(`=== GM_TURN_ARRIVED: ${state.pendingGmRequest.inboxFile} ===`);
    console.log(JSON.stringify(packet, null, 2));
    return true;
  } catch {
    return false;
  }
}

const wantSummary = process.argv.includes('--summary');
const rollsArg = process.argv.indexOf('--rolls');
if (wantSummary || process.argv.includes('--map')) {
  try {
    const state = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
    if (!state || typeof state !== 'object' || Array.isArray(state)) throw new Error('Invalid state');
    const gmSecretDir = path.join(CAMPAIGN_DIR, 'gm_secret');
    const snapshot = wantSummary ? buildGmOpeningSummary(state, {
      npcPath: path.join(gmSecretDir, 'npcs.json'),
      ledgerPath: path.join(gmSecretDir, 'story_ledger.md')
    }) : { turnNumber: state.turnNumber || 0, scene: state.scene?.title, tacticalMap: state.tacticalMap ?? null };
    console.log(JSON.stringify(snapshot));
  } catch {
    console.error('campaign/public_state.json okunamadı.');
    process.exitCode = 1;
  }
} else if (process.argv.includes('--context') || rollsArg >= 0) {
  try {
    const state = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
    const saved = fs.existsSync(CONTEXT_PATH) ? JSON.parse(fs.readFileSync(CONTEXT_PATH, 'utf8')) : [];
    const context = saved.find((entry) => entry.requestId === state.pendingGmRequest?.requestId && entry.sessionId === state.gmSessionId);
    if (rollsArg >= 0) {
      const legacy = context?.resolvedRolls ? null : readPendingPacket(state);
      const rolls = context?.resolvedRolls ?? (legacy?.rollFormat !== 'summary' ? legacy?.resolvedRolls : undefined);
      const nextArg = process.argv[rollsArg + 1];
      const rollId = nextArg && !nextArg.startsWith('-') ? nextArg : null;
      const selected = rollId ? rolls?.filter((roll) => roll.id === rollId) : rolls;
      if (!selected?.length) throw new Error('Bekleyen GM paketinde bu seçim için tam zar dökümü yok.');
      console.log(JSON.stringify({ requestId: state.pendingGmRequest.requestId, sessionId: state.gmSessionId,
        resolvedRolls: selected }, null, 2));
    } else {
      if (!context) throw new Error('Bekleyen GM paketi için tam bağlam yok.');
      console.log(JSON.stringify({ requestId: context.requestId, sessionId: context.sessionId,
        rosterSnapshot: context.roster, writingAid: { cast: context.cast }, triggers: context.triggers,
        tacticalMap: context.tacticalMap === undefined ? state.tacticalMap ?? null : context.tacticalMap }, null, 2));
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
} else {
  const afterArg = process.argv.indexOf('--after', 2);
  const afterRequestId = afterArg >= 0 ? process.argv[afterArg + 1] : undefined;
  if (afterArg >= 0 && (!afterRequestId || afterRequestId.startsWith('-'))) {
    console.error('Kullanım: node bridge/wait-for-turn.mjs --after <requestId>');
    process.exitCode = 1;
  } else {
    fs.mkdirSync(INBOX_DIR, { recursive: true });
    if (!checkInbox(afterRequestId)) {
      const timer = setInterval(() => {
        if (checkInbox(afterRequestId)) clearInterval(timer);
      }, 300);
    }
  }
}
