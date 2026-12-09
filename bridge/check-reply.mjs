// GM prova aracı: taslak cevabı outbox'a göndermeden önce köprünün kurallarıyla denetler.
//
//   node bridge/check-reply.mjs campaign/outbox/drafts/reply_5.json          → yalnız rapor
//   node bridge/check-reply.mjs campaign/outbox/drafts/reply_5.json --send   → hata yoksa outbox'a taşır
//   node bridge/check-reply.mjs <dosya> --json                               → makine okunur rapor
//
// Çıkış kodu: 0 = hata yok (uyarı/üslup olabilir), 1 = hata var veya dosya okunamadı.
// Yalnızca campaign/public_state.json ve bekleyen inbox paketini okur; gizli GM dosyalarına dokunmaz.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkReply, formatReport } from './reply-check.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CAMPAIGN_DIR = process.env.YD_CAMPAIGN_DIR ? path.resolve(process.env.YD_CAMPAIGN_DIR) : path.resolve(__dirname, '..', 'campaign');
const OUTBOX_DIR = path.join(CAMPAIGN_DIR, 'outbox');
const INBOX_DIR = path.join(CAMPAIGN_DIR, 'inbox');

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const send = args.includes('--send');
const asJson = args.includes('--json');

function fail(message) {
  if (asJson) console.log(JSON.stringify({ ok: false, errors: [message], warnings: [], infos: [], style: [] }, null, 2));
  else console.error(`❌ ${message}`);
  process.exit(1);
}

if (!file) fail('Kullanım: node bridge/check-reply.mjs <taslak.json> [--send] [--json]');

const draftPath = path.resolve(file);
let raw;
try {
  raw = fs.readFileSync(draftPath, 'utf8');
} catch (err) {
  fail(`Taslak okunamadı: ${err.message}`);
}
let reply;
try {
  reply = JSON.parse(raw);
} catch (err) {
  fail(`Taslak geçerli JSON değil: ${err.message}`);
}

let state = {};
try {
  state = JSON.parse(fs.readFileSync(path.join(CAMPAIGN_DIR, 'public_state.json'), 'utf8'));
} catch {
  fail('campaign/public_state.json okunamadı (köprü hiç çalıştırılmadı mı?).');
}
let packet = null;
if (state.pendingGmRequest?.inboxFile) {
  try {
    packet = JSON.parse(fs.readFileSync(path.join(INBOX_DIR, state.pendingGmRequest.inboxFile), 'utf8'));
  } catch { /* paket arşivlenmiş olabilir; kimlik kontrolü yine yapılır */ }
}

const report = checkReply(reply, state, packet);
const inOutboxRoot = path.dirname(draftPath) === OUTBOX_DIR;
if (inOutboxRoot) {
  report.warnings.unshift('Taslak doğrudan outbox köküne yazılmış: köprü onu denetimi beklemeden hemen alır. Taslakları campaign/outbox/drafts/ içine yaz.');
}

let sentTo = null;
if (send && !report.errors.length && !inOutboxRoot) {
  fs.mkdirSync(OUTBOX_DIR, { recursive: true });
  const turn = String(typeof reply.turnNumber === 'number' ? reply.turnNumber : (state.turnNumber || 0) + 1).padStart(3, '0');
  sentTo = path.join(OUTBOX_DIR, `reply_${turn}_${Date.now()}.json`);
  // Önce geçici adla yaz, sonra tek adımda yeniden adlandır: köprü yarım dosya görmez
  const tmp = `${sentTo}.writing`;
  fs.writeFileSync(tmp, raw);
  fs.renameSync(tmp, sentTo);
  fs.unlinkSync(draftPath);
}

if (asJson) {
  console.log(JSON.stringify({ ok: !report.errors.length, ...report, sentTo }, null, 2));
} else {
  console.log(formatReport(report));
  if (send) {
    console.log(sentTo
      ? `📤 Gönderildi: ${path.relative(process.cwd(), sentTo)}`
      : report.errors.length ? '⛔ Hata olduğu için gönderilmedi; düzeltip tekrar dene.' : '⛔ Gönderilmedi.');
    if (sentTo) console.log(`Sonraki istek için: node bridge/wait-for-turn.mjs --after ${reply.requestId}`);
  }
}
process.exit(report.errors.length ? 1 : 0);
