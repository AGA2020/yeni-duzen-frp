import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CAMPAIGN_DIR = process.env.YD_CAMPAIGN_DIR ? path.resolve(process.env.YD_CAMPAIGN_DIR) : path.resolve(__dirname, '..', 'campaign');
const INBOX_DIR = path.join(CAMPAIGN_DIR, 'inbox');
const STATE_PATH = path.join(CAMPAIGN_DIR, 'public_state.json');

fs.mkdirSync(INBOX_DIR, { recursive: true });

function checkInbox() {
  try {
    const state = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
    const request = state.pendingGmRequest;
    if (!request) return false;
    const target = path.join(INBOX_DIR, request.inboxFile);
    const raw = fs.readFileSync(target, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed.requestId !== request.requestId || parsed.sessionId !== state.gmSessionId) return false;
    console.log(`=== GM_TURN_ARRIVED: ${request.inboxFile} ===`);
    console.log(JSON.stringify(parsed, null, 2));
    return true;
  } catch {
    return false;
  }
}

if (checkInbox()) {
  process.exit(0);
}

const timer = setInterval(() => {
  if (checkInbox()) {
    clearInterval(timer);
    process.exit(0);
  }
}, 300);
