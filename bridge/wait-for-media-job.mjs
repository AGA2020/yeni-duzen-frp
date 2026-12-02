// Görsel Ajanı döngüsü: kuyrukta iş yoksa bekler; iş gelince onu sahiplenir, basar ve çıkar.
//   node bridge/wait-for-media-job.mjs
// Ayrıntılar: GORSEL_AJAN_PROTOKOLU.md
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { claimNextJob } from './media-jobs.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CAMPAIGN_DIR = process.env.YD_CAMPAIGN_DIR ? path.resolve(process.env.YD_CAMPAIGN_DIR) : path.resolve(__dirname, '..', 'campaign');
const JOBS_DIR = path.join(CAMPAIGN_DIR, 'media_jobs');

function tryClaim() {
  const job = claimNextJob(JOBS_DIR);
  if (!job) return false;
  const { claimedAt, result, ...clean } = job;
  console.log(`=== MEDIA_JOB_ARRIVED: ${job.id} (${job.kindLabel}) ===`);
  console.log(JSON.stringify(clean, null, 2));
  console.log('');
  console.log(`1) Görseli üret (${job.aspect}) ve campaign/media/${job.fileName} olarak kaydet.`);
  console.log(`2) Teslim et:   node bridge/media-job.mjs done ${job.id} campaign/media/${job.fileName}`);
  console.log(`   Üretemezsen: node bridge/media-job.mjs fail ${job.id} "kısa sebep"`);
  console.log('3) Sonra tekrar: node bridge/wait-for-media-job.mjs');
  return true;
}

if (tryClaim()) process.exit(0);
const timer = setInterval(() => {
  if (tryClaim()) {
    clearInterval(timer);
    process.exit(0);
  }
}, 500);
