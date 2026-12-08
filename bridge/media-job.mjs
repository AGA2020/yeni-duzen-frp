// Görsel Ajanı teslim aracı.
//   node bridge/media-job.mjs done <jobId> campaign/media/<dosya>.jpg [--agent <ad>] [--props konteyner:42:30/rampa:12:55 | '<json>' | <dosya.json>]
//     (v4.73, battlemap: işin layout listesindeki nesnelerin görselde gerçekte durduğu yer → köprü krokiyi hizalar)
//   node bridge/media-job.mjs fail <jobId> "kısa sebep" [--agent <ad>] [--quota]
//   node bridge/media-job.mjs list
//   node bridge/media-job.mjs request <scene|battlemap|portrait> "prompt" [--npc <npcId>] [--id <kısa-ad>]
//     (v4.67, Hazırlık Ajanı: oturumdan önce görsel ısmarlar; sahne/battlemap kendiliğinden yerleşmez)
// v4.66: --quota (ya da sebepte 429/quota/kota) → iş kuyrukta bekler, o ajan 60 dk iş almaz.
// Köprü teslimatı ~1 sn içinde görür ve görseli sahneye/haritaya/portreye yerleştirir.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { agentQuotaUntil, cleanAgentName, cleanPropPositions, parsePlainProps, isQuotaReason, jobFile, listJobs, normalizeMediaRequests, readAgents, resolveMediaFile, writeJobs, writeResult } from './media-jobs.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CAMPAIGN_DIR = process.env.YD_CAMPAIGN_DIR ? path.resolve(process.env.YD_CAMPAIGN_DIR) : path.resolve(__dirname, '..', 'campaign');
const JOBS_DIR = path.join(CAMPAIGN_DIR, 'media_jobs');
const MEDIA_DIR = path.join(CAMPAIGN_DIR, 'media');

const argv = process.argv.slice(2);
const flagValue = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
const VALUE_FLAGS = ['--agent', '--npc', '--id', '--props'];
const positional = argv.filter((a, i) => !a.startsWith('--') && !VALUE_FLAGS.includes(argv[i - 1]));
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
    let props;
    const rawProps = flagValue('--props');
    if (rawProps) {
      let parsed;
      // v4.75: tırnaksız düz biçim "konteyner:42:30/rampa:12:55" (her kabukta çalışır), JSON ya da JSON dosyası
      parsed = parsePlainProps(rawProps);
      if (!parsed) {
        try {
          parsed = JSON.parse(/^\s*[[{]/.test(rawProps) ? rawProps : fs.readFileSync(path.resolve(rawProps), 'utf8'));
        } catch (err) {
          die(`--props okunamadı: ${err.message}. Biçim: konteyner:42:30/rampa:12:55 (id:x:y, "/" ile ayrılır)`);
        }
      }
      props = cleanPropPositions(parsed);
      if (!Object.keys(props).length) die('--props içinde geçerli konum yok (id → { x, y }; x 0..100, y 0..66).');
    }
    writeResult(JOBS_DIR, id, { status: 'done', url: file.url, agent, ...(props ? { props } : {}) });
    console.log(`✅ Teslim edildi: ${id} → ${file.url}${props ? ` · ${Object.keys(props).length} nesne konumu bildirildi` : ''}`);
  } else if (cmd === 'fail') {
    if (!id) die('Kullanım: node bridge/media-job.mjs fail <jobId> "kısa sebep"');
    const reason = String(arg || 'sebep belirtilmedi').slice(0, 300);
    const quota = argv.includes('--quota') || isQuotaReason(reason);
    writeResult(JOBS_DIR, id, { status: 'failed', reason, agent, ...(quota ? { quota: true } : {}) });
    console.log(quota
      ? `⛔ Kota bildirildi: ${id} kuyrukta bekleyecek; ${agent} 60 dakika iş almayacak. Bu birincil Antigravity kotasıysa yedek ajan işi alabilir.`
      : `⚠️ Başarısız olarak bildirildi: ${id}`);
  } else if (cmd === 'request') {
    // id = tür, arg = prompt
    const kind = id;
    if (!kind || !arg) die('Kullanım: node bridge/media-job.mjs request <scene|battlemap|portrait> "prompt" [--npc <npcId>] [--id <kısa-ad>]');
    let state = {};
    try { state = JSON.parse(fs.readFileSync(path.join(CAMPAIGN_DIR, 'public_state.json'), 'utf8')); } catch { /* boş durum */ }
    const { jobs, problems } = normalizeMediaRequests([{ id: `hz_${flagValue('--id') || flagValue('--npc') || kind}`, kind, prompt: arg, npcId: flagValue('--npc') }], state);
    if (!jobs.length) die(problems.join(' ') || 'İstek geçersiz.');
    // Oturum öncesi iş: GM oturumu değişse de düşmesin (sessionId yok)
    const job = { ...jobs[0], sessionId: null, prep: true, ...(kind === 'portrait' ? {} : { target: {} }) };
    delete job.layout; // oturum öncesi: şu anki kroki o mekânın krokisi değil
    if (fs.existsSync(jobFile(JOBS_DIR, job.id))) die(`"${job.id}" adında bir iş zaten var; --id ile başka bir kısa ad ver.`);
    writeJobs(JOBS_DIR, [job]);
    console.log(`🗂️ Ismarlandı: ${job.id} → hazır olunca /media/${job.fileName}${kind === 'portrait' ? ' (NPC dosyasına kendiliğinden eklenir)' : ' (kendiliğinden yerleşmez; deftere bu adı yaz, GM oraya geçince kullanır)'}`);
    if (state.mediaQuota) console.log('⚠️ Görsel kotası şu an dolu; iş kuyrukta bekleyecek.');
  } else {
    die('Kullanım: node bridge/media-job.mjs <done|fail|list|request> ...');
  }
} catch (err) {
  die(err.message);
}
