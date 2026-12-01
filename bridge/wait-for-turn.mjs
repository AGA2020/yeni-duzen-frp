import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CAMPAIGN_DIR = process.env.YD_CAMPAIGN_DIR ? path.resolve(process.env.YD_CAMPAIGN_DIR) : path.resolve(__dirname, '..', 'campaign');
const INBOX_DIR = path.join(CAMPAIGN_DIR, 'inbox');

fs.mkdirSync(INBOX_DIR, { recursive: true });

function checkInbox() {
  const files = fs.readdirSync(INBOX_DIR).filter((f) => f.endsWith('.json')).sort();
  if (files.length === 0) return false;
  const target = path.join(INBOX_DIR, files[0]);
  try {
    const raw = fs.readFileSync(target, 'utf8');
    const parsed = JSON.parse(raw);
    console.log(`=== GM_TURN_ARRIVED: ${files[0]} ===`);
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
