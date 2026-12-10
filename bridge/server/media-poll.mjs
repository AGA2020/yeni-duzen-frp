// Görsel Ajanı teslimatlarını izleme
// (bridge/gm-bridge.mjs'ten bölündü; giriş noktası ve zamanlayıcılar gm-bridge.mjs'te)
import { JOB_TIMEOUT_MS, QUOTA_COOLDOWN_MS, applyMediaResult, archiveJob, clearMediaPending, listJobs, markAgentQuota, mediaBackupEnabled, releaseSceneJob, requeueAfterQuota, resolveMediaFile, unclaimedJobs } from '../media-jobs.mjs';
import { noteGm } from './gm-feedback.mjs';
import { PRIMARY_MEDIA_AGENT, mediaAgentFamily } from '../../docs/media-routing.js';
import { broadcastSSE } from './http.mjs';
import { MEDIA_DIR, MEDIA_JOBS_DIR, PUBLIC_STATE_PATH, WHISPERS_PATH, readJsonSafe, writeJsonAtomic } from './store.mjs';

// Görsel Ajanı teslimatları: hazır görseli yerleştir, başarısız/zaman aşımı işleri GM'e bildir
// v4.66: kota uyarısı açıkken (ya da köprü yeni açıldıysa) durum en çok 5 sn'de bir okunur
let quotaWatch = null;
let quotaCheckedAt = 0;
// v4.77: ~3 dk hiçbir Görsel Ajanının almadığı iş → Host'ta "Görsel Ajanı bağlı değil" bandı
export const MEDIA_IDLE_MS = Number(process.env.YD_MEDIA_IDLE_MS) > 0 ? Number(process.env.YD_MEDIA_IDLE_MS) : 3 * 60 * 1000;
let idleKey = null; // son bakılan sahipsiz iş listesi: değişmedikçe durum dosyası yeniden okunmaz

export function pollMediaJobs() {
  try {
    const jobs = listJobs(MEDIA_JOBS_DIR);
    const now = Date.now();
    const watchNow = quotaWatch !== false && now - quotaCheckedAt > 5000;
    if (!jobs.length && !watchNow && idleKey === '') return;
    let state = null;
    let changed = false;
    if (watchNow) {
      quotaCheckedAt = now;
      state = readJsonSafe(PUBLIC_STATE_PATH, {});
    }
    for (const job of jobs) {
      if (job.waitingForBattlemap) continue;
      if (job.waitForBattlemaps?.length) {
        releaseSceneJob(MEDIA_JOBS_DIR, job.id, now);
        if (!job.result) continue;
      }
      // v4.66: kotaya takılıp bekleyen iş 20 dk'da düşmez, başka ajanı 3 saat bekler
      // v4.67: Hazırlık işi oturumdan önce ısmarlanır; Görsel Ajanı oturumda başlayınca alsın diye bir gün bekler
      const limit = job.prep ? PREP_TIMEOUT_MS : (job.quotaHeld ? HELD_TIMEOUT_MS : JOB_TIMEOUT_MS);
      const timedOut = !job.result && now - Date.parse(job.createdAt) > limit;
      if (!job.result && !timedOut) {
        if (job.claimedBy && state) {
          const blocked = quotaAgentsOf(state);
          // Kotası dolmamış bir ajan işi aldı → hat yeniden çalışıyor
          if (blocked.length && !blocked.includes(job.claimedBy)) changed = clearMediaQuota(state, `${job.claimedBy} ${job.id} işini aldı`) || changed;
        }
        continue;
      }
      state ??= readJsonSafe(PUBLIC_STATE_PATH, {});
      if (job.sessionId && job.sessionId !== state.gmSessionId) {
        archiveJob(MEDIA_JOBS_DIR, job.id, 'stale_');
        continue;
      }
      changed = true;
      if (timedOut) {
        clearMediaPending(state, job.id);
        noteGm('uyarı', job.quotaHeld
          ? `Görsel işi ${job.id} kota yüzünden ${Math.round(HELD_TIMEOUT_MS / 3600000)} saat bekledi, başka ajan almadı; iptal edildi. Hâlâ gerekiyorsa yeniden iste.`
          : `Görsel işi ${job.id} ${Math.round((job.prep ? PREP_TIMEOUT_MS : JOB_TIMEOUT_MS) / 60000)} dakikada teslim edilmedi ve iptal edildi. Görsel Ajanı çalışıyor mu?`);
        archiveJob(MEDIA_JOBS_DIR, job.id, 'timeout_');
        continue;
      }
      if (job.result.status === 'failed' && job.result.quota) {
        const agent = job.result.agent && job.result.agent !== 'isimsiz' ? job.result.agent : (job.claimedBy || 'isimsiz');
        markAgentQuota(MEDIA_JOBS_DIR, agent, job.result.reason, now);
        requeueAfterQuota(MEDIA_JOBS_DIR, job, agent);
        noteMediaQuota(state, agent, job, now);
        console.log(`[media] ${job.id}: ${agent} quota hit, job held in queue`);
        continue;
      }
      if (job.result.status === 'done') {
        const file = resolveMediaFile(MEDIA_DIR, job.result.url);
        if (file) {
          clearMediaQuota(state, `${job.result.agent && job.result.agent !== 'isimsiz' ? job.result.agent : 'Görsel Ajanı'} ${job.id} işini teslim etti`);
          const result = applyMediaResult(state, job, file.url);
          const scope = result.applied && job.kind === 'battlemap' ? {
            sessionId: state.gmSessionId ?? null,
            sceneTitle: state.scene?.title ?? null,
            mapTitle: state.tacticalMap?.title ?? null,
            backdropUrl: file.url
          } : null;
          noteGm('bilgi', result.note, scope);
          archiveJob(MEDIA_JOBS_DIR, job.id);
          console.log(`[media] ${job.id} -> ${file.url}`);
          continue;
        }
        noteGm('uyarı', `Görsel işi ${job.id} teslim edildi ama dosya (${job.result.url}) campaign/media/ içinde yok.`);
      } else {
        noteGm('uyarı', `Görsel Ajanı ${job.id} işini üretemedi: ${job.result.reason || 'sebep yok'}.`);
      }
      clearMediaPending(state, job.id);
      archiveJob(MEDIA_JOBS_DIR, job.id, 'failed_');
    }
    const key = unclaimedJobs(jobs, { now, idleMs: MEDIA_IDLE_MS }).map((j) => j.id).join(',');
    if (key !== idleKey) state ??= readJsonSafe(PUBLIC_STATE_PATH, {});
    if (state?.mediaQuota && !jobs.some((j) => j.quotaHeld && !j.result) && Date.parse(state.mediaQuota.until) <= now) {
      changed = clearMediaQuota(state, 'kota bekleme süresi doldu, bekleyen iş kalmadı') || changed;
    }
    // Aynı iş beklemeye devam ediyorsa kota uyarısı bitince sahipsiz iş uyarısını göster.
    if (state) {
      changed = updateMediaIdle(state, unclaimedJobs(jobs, { now, idleMs: MEDIA_IDLE_MS, sessionId: state.gmSessionId })) || changed;
      idleKey = key;
      quotaWatch = Boolean(state.mediaQuota);
    }
    if (changed && state) {
      writeJsonAtomic(PUBLIC_STATE_PATH, state);
      broadcastSSE('state_update', { state, whispersByPlayer: readJsonSafe(WHISPERS_PATH, {}) });
    }
  } catch (err) {
    console.error('[media] Job poll error:', err.message);
  }
}

// ---------------- v4.66: Görsel kotası (4 Aralık incelemesi 24) ----------------
// 4 Aralık 22:53'te kota doldu; işler sessizce düştü, beş NPC portresiz kaldı. Artık iş kuyrukta bekler,
// Host kalıcı uyarı görür (yedek ajan talimatıyla), GM görsel istemez; başka ajan alınca uyarı kalkar.
export const HELD_TIMEOUT_MS = 3 * 60 * 60 * 1000;
export const PREP_TIMEOUT_MS = 24 * 60 * 60 * 1000;
const quotaAgentsOf = (state) => (Array.isArray(state?.mediaQuota?.agents) ? state.mediaQuota.agents : []);

function noteMediaQuota(state, agent, job, now) {
  const prev = state.mediaQuota;
  const agents = [...new Set([...quotaAgentsOf(state), agent])];
  state.mediaQuota = {
    since: prev?.since || new Date(now).toISOString(),
    agents,
    until: new Date(now + QUOTA_COOLDOWN_MS).toISOString(),
    held: listJobs(MEDIA_JOBS_DIR).filter((j) => j.quotaHeld && !j.result).length,
    lastJob: job.id
  };
  if (!prev || !quotaAgentsOf({ mediaQuota: prev }).includes(agent)) {
    const primaryLimited = agents.some((name) => mediaAgentFamily(name) === PRIMARY_MEDIA_AGENT);
    const direction = !mediaBackupEnabled(MEDIA_JOBS_DIR) ? 'Host yedeği kapattı; Codex isteme.'
      : primaryLimited ? 'İş gerekiyorsa Codex yedek olarak devralabilir.' : 'Önce Antigravity görsel hattını kontrol et.';
    noteGm('uyarı', `Görsel Ajanı (${agent}) kotası doldu (${job.id}). İş kuyrukta bekliyor. Kota açılana kadar YENİ görsel isteme (mediaRequests yazma), sahneyi eldeki görsellerle ve anlatıyla sür. ${direction}`);
  }
}

/** v4.77: sahipsiz iş uyarısını kurar / kaldırır; değiştiyse true. Kota uyarısı varken ayrıca gösterilmez. */
function updateMediaIdle(state, idle) {
  const prev = state.mediaIdle;
  if (!idle.length || state.mediaQuota) {
    if (!prev) return false;
    delete state.mediaIdle;
    if (!state.mediaQuota) noteGm('bilgi', 'Bir Görsel Ajanı bekleyen görsel işlerini aldı; "bağlı değil" uyarısı kalktı.');
    return true;
  }
  const next = { since: prev?.since || new Date().toISOString(), jobs: idle.length, oldestMin: Math.max(...idle.map((j) => j.ageMin)) };
  if (prev && prev.jobs === next.jobs) return false;
  state.mediaIdle = next;
  if (!prev) noteGm('uyarı', `Görsel Ajanı bağlı değil: ${idle.map((j) => j.id).join(', ')} ${Math.round(MEDIA_IDLE_MS / 60000)} dakikadır alınmadı. Önce Antigravity Görsel Ajanını başlat veya kendi Antigravity görsel hattını kullan. Bekleme, kota bildirimi değildir; Codex isteme. Bu arada yeni görsel isteme, anlatıyı sür.`);
  return true;
}

/** Uyarıyı kaldırır; değiştiyse true. */
function clearMediaQuota(state, why) {
  if (!state?.mediaQuota) return false;
  delete state.mediaQuota;
  noteGm('bilgi', `Görsel hattı yeniden çalışıyor (${why}). Gerekirse yeniden görsel isteyebilirsin.`);
  return true;
}
