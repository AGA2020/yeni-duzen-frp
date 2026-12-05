// Görsel Ajanı teslimatlarını izleme
// (bridge/gm-bridge.mjs'ten bölündü; giriş noktası ve zamanlayıcılar gm-bridge.mjs'te)
import { JOB_TIMEOUT_MS, applyMediaResult, archiveJob, clearMediaPending, listJobs, resolveMediaFile } from '../media-jobs.mjs';
import { noteGm } from './gm-feedback.mjs';
import { broadcastSSE } from './http.mjs';
import { MEDIA_DIR, MEDIA_JOBS_DIR, PUBLIC_STATE_PATH, WHISPERS_PATH, readJsonSafe, writeJsonAtomic } from './store.mjs';

// Görsel Ajanı teslimatları: hazır görseli yerleştir, başarısız/zaman aşımı işleri GM'e bildir
export function pollMediaJobs() {
  try {
    const jobs = listJobs(MEDIA_JOBS_DIR);
    if (!jobs.length) return;
    const now = Date.now();
    let state = null;
    let changed = false;
    for (const job of jobs) {
      const timedOut = !job.result && now - Date.parse(job.createdAt) > JOB_TIMEOUT_MS;
      if (!job.result && !timedOut) continue;
      state ??= readJsonSafe(PUBLIC_STATE_PATH, {});
      if (job.sessionId && job.sessionId !== state.gmSessionId) {
        archiveJob(MEDIA_JOBS_DIR, job.id, 'stale_');
        continue;
      }
      changed = true;
      if (timedOut) {
        clearMediaPending(state, job.id);
        noteGm('uyarı', `Görsel işi ${job.id} ${Math.round(JOB_TIMEOUT_MS / 60000)} dakikada teslim edilmedi ve iptal edildi. Görsel Ajanı çalışıyor mu?`);
        archiveJob(MEDIA_JOBS_DIR, job.id, 'timeout_');
        continue;
      }
      if (job.result.status === 'done') {
        const file = resolveMediaFile(MEDIA_DIR, job.result.url);
        if (file) {
          noteGm('bilgi', applyMediaResult(state, job, file.url).note);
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
    if (changed && state) {
      writeJsonAtomic(PUBLIC_STATE_PATH, state);
      broadcastSSE('state_update', { state, whispersByPlayer: readJsonSafe(WHISPERS_PATH, {}) });
    }
  } catch (err) {
    console.error('[media] Job poll error:', err.message);
  }
}
