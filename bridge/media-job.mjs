// Görsel Ajanı teslim aracı.
//   node bridge/media-job.mjs done <jobId> campaign/media/<dosya>.jpg [--agent <ad>]
//   node bridge/media-job.mjs fail <jobId> "kısa sebep" [--agent <ad>] [--quota]
//   node bridge/media-job.mjs list
// v4.66: --quota (ya da sebepte 429/quota/kota) → iş kuyrukta bekler, o ajan 60 dk iş almaz.
// Köprü teslimatı ~1 sn içinde görür ve görseli sahneye/haritaya/portreye yerleştirir.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { agentQuotaUntil, cleanAgentName, isQuotaReason, listJobs, readAgents, resolveMediaFile, writeResult } from './media-jobs.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CAMPAIGN_DIR = process.env.YD_CAMPAIGN_DIR ? path.resolve(process.env.YD_CAMPAIGN_DIR) : path.resolve(__dirname, '..', 'campaign');
const JOBS_DIR = path.join(CAMPAIGN_DIR, 'media_jobs');
const MEDIA_DIR = path.join(CAMPAIGN_DIR, 'media');

const argv = process.argv.slice(2);
const flagValue = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
const positional = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--agent');
const [cmd, id, arg] = positional;
const agent = cleanAgentName(flagValue('--agent') || process.env.YD_MEDIA_AGENT);

function die(msg) {
  console.error(`❌ ${msg}`);
  process.exit(1);
}

try {
  if (cmd === 'list') {
    const jobs = listJobs(JOBS_DIR);
    if (!jobs.length) console.log('Kuyruk boş.');
    for (const j of jobs) {
      const st = j.result ? `teslim: ${j.result.status}` : j.claimedAt ? `üretiliyor (${j.claimedBy || 'isimsiz'})` : j.quotaHeld ? `bekliyor · kota (${(j.blockedAgents || []).join(', ')} denemez)` : 'bekliyor';
      console.log(`${j.id} · ${j.kindLabel} · ${st}`);
    }
    for (const [name, a] of Object.entries(readAgents(JOBS_DIR))) {
      if (agentQuotaUntil(JOBS_DIR, name)) console.log(`⛔ ${name}: kota dolu, ${new Date(a.quotaUntil).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}'e kadar iş almaz.`);
    }
  } else if (cmd === 'done') {
    if (!id || !arg) die('Kullanım: node bridge/media-job.mjs done <jobId> campaign/media/<dosya>.jpg');
    const file = resolveMediaFile(MEDIA_DIR, arg);
    if (!file) die(`Görsel bulunamadı: "${arg}". Dosya campaign/media/ içinde olmalı ve .jpg/.png/.webp uzantılı olmalı.`);
    writeResult(JOBS_DIR, id, { status: 'done', url: file.url, agent });
    console.log(`✅ Teslim edildi: ${id} → ${file.url}`);
  } else if (cmd === 'fail') {
    if (!id) die('Kullanım: node bridge/media-job.mjs fail <jobId> "kısa sebep"');
    const reason = String(arg || 'sebep belirtilmedi').slice(0, 300);
    const quota = argv.includes('--quota') || isQuotaReason(reason);
    writeResult(JOBS_DIR, id, { status: 'failed', reason, agent, ...(quota ? { quota: true } : {}) });
    console.log(quota
      ? `⛔ Kota bildirildi: ${id} kuyrukta bekleyecek; ${agent} 60 dakika iş almayacak. Başka bir Görsel Ajanı (ör. Codex) işi alabilir.`
      : `⚠️ Başarısız olarak bildirildi: ${id}`);
  } else {
    die('Kullanım: node bridge/media-job.mjs <done|fail|list> ...');
  }
} catch (err) {
  die(err.message);
}
