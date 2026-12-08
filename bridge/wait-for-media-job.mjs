// Görsel Ajanı döngüsü: kuyrukta iş yoksa bekler; iş gelince onu sahiplenir, basar ve çıkar.
//   node bridge/wait-for-media-job.mjs          → iş gelene kadar bekler (Görsel Ajanı sohbeti)
//   node bridge/wait-for-media-job.mjs --once   → iş yoksa hemen çıkar, kod 3 (GM'in alt ajanı)
//   --agent <ad>  (v4.66) ajanın adı (antigravity, codex…): kotası dolan ajan 60 dk iş almaz, kotaya
//                 takıldığı işi bir daha almaz. --once ile kotası doluysa kod 4.
// Ayrıntılar: GORSEL_AJAN_PROTOKOLU.md
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { agentQuotaUntil, claimNextJob, cleanAgentName, propsTemplate } from './media-jobs.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CAMPAIGN_DIR = process.env.YD_CAMPAIGN_DIR ? path.resolve(process.env.YD_CAMPAIGN_DIR) : path.resolve(__dirname, '..', 'campaign');
const JOBS_DIR = path.join(CAMPAIGN_DIR, 'media_jobs');

const agentIdx = process.argv.indexOf('--agent');
const AGENT = cleanAgentName(agentIdx >= 0 ? process.argv[agentIdx + 1] : process.env.YD_MEDIA_AGENT);
const agentFlag = ` --agent ${AGENT}`;
let quotaShown = false;

function tryClaim() {
  const until = agentQuotaUntil(JOBS_DIR, AGENT);
  if (until) {
    if (!quotaShown) {
      quotaShown = true;
      const at = new Date(until).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
      console.log(`=== MEDIA_AGENT_QUOTA === ${AGENT} için görsel kotası dolu; ${at}'e kadar iş alınmaz. İşler kuyrukta bekliyor; başka bir Görsel Ajanı alabilir.`);
    }
    if (process.argv.includes('--once')) process.exit(4);
    return false;
  }
  const job = claimNextJob(JOBS_DIR, Date.now(), { agent: AGENT });
  if (!job) return false;
  const { claimedAt, claimedBy, result, blockedAgents, quotaHeld, waitForBattlemaps, ...clean } = job;
  console.log(`=== MEDIA_JOB_ARRIVED: ${job.id} (${job.kindLabel}) ===`);
  console.log(JSON.stringify(clean, null, 2));
  console.log('');
  console.log(`1) Görseli üret (${job.aspect}) ve campaign/media/${job.fileName} olarak kaydet.`);
  // v4.75: protokolü yeniden okumamış uzun süreli ajan da konum bildirme adımını burada görür
  const props = propsTemplate(job);
  if (props) {
    console.log(`   Battlemap: "layout"taki nesneleri o yerlere çiz. Bitince her nesnenin görseldeki MERKEZİNİ ölç`);
    console.log('   (x: 0 sol kenar → 100 sağ kenar, y: 0 üst kenar → 66 alt kenar) ve aşağıdaki sayıları gerçek yerle değiştir.');
    console.log('   Köprü krokiyi (nesneler + üstlerindeki jetonlar) bu konumlara hizalar.');
  }
  console.log(`2) Teslim et:   node bridge/media-job.mjs done ${job.id} campaign/media/${job.fileName}${agentFlag}${props ? ` --props ${props}` : ''}`);
  console.log(`   Üretemezsen: node bridge/media-job.mjs fail ${job.id} "kısa sebep"${agentFlag}`);
  console.log(`   Kota doldu (429 / quota): node bridge/media-job.mjs fail ${job.id} "kota doldu"${agentFlag} --quota`);
  console.log(`3) Sonra tekrar: node bridge/wait-for-media-job.mjs${agentFlag}${process.argv.includes('--once') ? ' --once' : ''}`);
  return true;
}

if (tryClaim()) process.exit(0);
if (process.argv.includes('--once')) {
  console.log('=== MEDIA_QUEUE_EMPTY === Şu anda alınabilecek görsel işi yok; alt ajan görevini bitirebilir.');
  process.exit(3);
}
const timer = setInterval(() => {
  if (tryClaim()) {
    clearInterval(timer);
    process.exit(0);
  }
}, 500);
