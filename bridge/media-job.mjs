// Görsel Ajanı teslim aracı.
//   node bridge/media-job.mjs done <jobId> campaign/media/<dosya>.jpg
//   node bridge/media-job.mjs fail <jobId> "kısa sebep"
//   node bridge/media-job.mjs list
// Köprü teslimatı ~1 sn içinde görür ve görseli sahneye/haritaya/portreye yerleştirir.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listJobs, resolveMediaFile, writeResult } from './media-jobs.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CAMPAIGN_DIR = process.env.YD_CAMPAIGN_DIR ? path.resolve(process.env.YD_CAMPAIGN_DIR) : path.resolve(__dirname, '..', 'campaign');
const JOBS_DIR = path.join(CAMPAIGN_DIR, 'media_jobs');
const MEDIA_DIR = path.join(CAMPAIGN_DIR, 'media');

const [cmd, id, arg] = process.argv.slice(2);

function die(msg) {
  console.error(`❌ ${msg}`);
  process.exit(1);
}

try {
  if (cmd === 'list') {
    const jobs = listJobs(JOBS_DIR);
    if (!jobs.length) console.log('Kuyruk boş.');
    for (const j of jobs) {
      const st = j.result ? `teslim: ${j.result.status}` : j.claimedAt ? 'üretiliyor' : 'bekliyor';
      console.log(`${j.id} · ${j.kindLabel} · ${st}`);
    }
  } else if (cmd === 'done') {
    if (!id || !arg) die('Kullanım: node bridge/media-job.mjs done <jobId> campaign/media/<dosya>.jpg');
    const file = resolveMediaFile(MEDIA_DIR, arg);
    if (!file) die(`Görsel bulunamadı: "${arg}". Dosya campaign/media/ içinde olmalı ve .jpg/.png/.webp uzantılı olmalı.`);
    writeResult(JOBS_DIR, id, { status: 'done', url: file.url });
    console.log(`✅ Teslim edildi: ${id} → ${file.url}`);
  } else if (cmd === 'fail') {
    if (!id) die('Kullanım: node bridge/media-job.mjs fail <jobId> "kısa sebep"');
    writeResult(JOBS_DIR, id, { status: 'failed', reason: String(arg || 'sebep belirtilmedi').slice(0, 300) });
    console.log(`⚠️ Başarısız olarak bildirildi: ${id}`);
  } else {
    die('Kullanım: node bridge/media-job.mjs <done|fail|list> ...');
  }
} catch (err) {
  die(err.message);
}
