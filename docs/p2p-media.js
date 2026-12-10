// Güvenli P2P gönderim & medya motoru
// (docs/app.js'ten bölündü; ortak durum: state.js › app, DOM yardımcıları: dom.js)
import { $ } from './dom.js';
import { renderRecapModal } from './host-tools.js';
import { bridgeUrl, recordHostDiagnostic } from './host.js';
import { renderFeed } from './reader.js';
import { sendToHost } from './session.js';
import { app, audio } from './state.js';
import { createUploadBudget } from './sync.js';
import { canPlayRequestedAudio, narrationBlocked } from './client-rules.js';
import { isMyLiveSceneActive } from './live-scene-rules.js';

// ================= SAFE P2P SEND & MEDIA P2P ENGINE =================
export const MEDIA_CHUNK_BYTES = 16384; // 16 KB binary chunks — WebRTC SCTP sweet spot
export const MEDIA_MAX_BUFFERED = 131072; // 128 KB backpressure ceiling (Chrome hard limit is ~16 MB)
export const MEDIA_MAX_CACHED_AUDIOS = 2; // Keep only recent audio buffers in host RAM; older ones fetch on-demand
if (typeof window !== 'undefined') window.__ydSyncStats = () => ({ ...app.syncStats });
export const LOW_BW_BYTES_PER_SEC = 48 * 1024; // weak-uplink mode: media upload cap (~384 kbps), leaves room for Discord
const AUDIO_CUE_WAIT_MS = 2500;

export function safeSend(conn, payload) {
  if (!conn || !conn.open) return false;
  try {
    conn.send(payload);
    return true;
  } catch (err) {
    recordHostDiagnostic('p2p_send_failed', { errorType: err?.name });
    console.warn('P2P send error:', conn.peer, err);
    return false;
  }
}

export function getDataChannelBufferedAmount(conn) {
  const dc = conn?.dataChannel || conn?._dc;
  return typeof dc?.bufferedAmount === 'number' ? dc.bufferedAmount : 0;
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isAudioMediaKey(url) {
  return /\.(wav|mp3|ogg|m4a|opus)(\?|$)/i.test(String(url || '')) || /\/tts_/i.test(String(url || ''));
}

export async function prepareMediaPayload(url) {
  if (app.mediaPayloads.has(url)) return app.mediaPayloads.get(url);
  if (app.mediaFetching.has(url)) return app.mediaFetching.get(url);

  const job = (async () => {
    const fetchTarget = url.startsWith('/media/') ? bridgeUrl(url) : url;
    const resp = await fetch(fetchTarget);
    if (!resp.ok) throw new Error(`Media fetch failed (${resp.status})`);
    const blob = await resp.blob();
    const isAudio = blob.type.startsWith('audio/') || isAudioMediaKey(url);
    const isVideo = blob.type.startsWith('video/');

    let finalBlob = blob;
    let mime = blob.type || (isAudio ? 'audio/wav' : 'application/octet-stream');

    if (!isAudio && !isVideo && blob.type.startsWith('image/')) {
      const bmp = await createImageBitmap(blob);
      const maxW = 1280;
      const scale = bmp.width > maxW ? maxW / bmp.width : 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bmp.width * scale);
      canvas.height = Math.round(bmp.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      bmp.close();
      finalBlob = await new Promise((resolve, reject) => {
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Canvas compress failed'))), 'image/jpeg', 0.82);
      });
      mime = 'image/jpeg';
    }

    const bytes = new Uint8Array(await finalBlob.arrayBuffer());
    const payload = { bytes, mime, isAudio };
    app.mediaPayloads.set(url, payload);
    if (!app.mediaCache.has(url)) {
      app.mediaCache.set(url, URL.createObjectURL(finalBlob));
    }
    return payload;
  })();

  app.mediaFetching.set(url, job);
  try {
    return await job;
  } finally {
    app.mediaFetching.delete(url);
  }
}

export function pruneOldAudioPayloads(keepUrls) {
  const audioKeys = [];
  for (const [k, v] of app.mediaPayloads.entries()) {
    if (v?.isAudio) audioKeys.push(k);
  }
  while (audioKeys.length > MEDIA_MAX_CACHED_AUDIOS) {
    const oldest = audioKeys.shift();
    if (keepUrls.has(oldest)) continue;
    app.mediaPayloads.delete(oldest);
    const cachedUrl = app.mediaCache.get(oldest);
    if (typeof cachedUrl === 'string' && cachedUrl.startsWith('blob:')) {
      try { URL.revokeObjectURL(cachedUrl); } catch { /* ignore */ }
    }
    app.mediaCache.delete(oldest);
  }
}

export function getPeerMediaState(peerId) {
  let st = app.peerMediaState.get(peerId);
  if (!st) {
    st = { queue: [], activeJob: null, pumping: false, sentKeys: new Set(), audioGen: 0 };
    app.peerMediaState.set(peerId, st);
  }
  return st;
}

export function getPreferredMediaConn(peerId) {
  const mediaConn = app.clientMediaConns.get(peerId);
  if (mediaConn && mediaConn.open) return { conn: mediaConn, dedicated: true };
  const ctrlConn = app.clientConns.get(peerId);
  if (ctrlConn && ctrlConn.open) return { conn: ctrlConn, dedicated: false };
  return { conn: null, dedicated: false };
}

function queueMediaJob(queue, job) {
  const insertAt = job.isAudio ? 0 : queue.findLastIndex((queued) => queued.isAudio) + 1;
  queue.splice(insertAt, 0, job);
}

export function enqueueMediaForPeer(peerId, key, payload, { onDemand = false } = {}) {
  if (!peerId || !key || !payload?.bytes) return;
  const { conn } = getPreferredMediaConn(peerId);
  if (!conn) return;
  const st = getPeerMediaState(peerId);
  if (!onDemand && st.sentKeys.has(key)) return;
  const existingJob = st.activeJob?.key === key ? st.activeJob : st.queue.find((job) => job.key === key);
  if (existingJob && (existingJob.onDemand || !existingJob.isAudio || existingJob.audioGen === st.audioGen)) {
    if (onDemand) existingJob.onDemand = true;
    return;
  }

  let audioGen = st.audioGen;
  if (payload.isAudio && !onDemand) {
    // Supersede any stale auto-pushed audio from earlier turns so upload stays fresh
    st.audioGen += 1;
    audioGen = st.audioGen;
    st.queue = st.queue.filter((q) => !q.isAudio || q.onDemand);
  }

  const job = { key, payload, isAudio: Boolean(payload.isAudio), onDemand, audioGen, nextChunk: 0 };
  queueMediaJob(st.queue, job);

  if (!st.pumping) pumpPeerMedia(peerId);
}

export async function pumpPeerMedia(peerId) {
  const st = getPeerMediaState(peerId);
  if (st.pumping) return;
  st.pumping = true;
  try {
    while (st.queue.length > 0) {
      const job = st.queue.shift();
      st.activeJob = job;
      if (job.isAudio && !job.onDemand && job.audioGen < st.audioGen) continue;

      const bytes = job.payload.bytes;
      const total = Math.max(1, Math.ceil(bytes.byteLength / MEDIA_CHUNK_BYTES));
      let interrupted = false;

      while (job.nextChunk < total) {
        // Cancel stale background audio mid-transfer if a newer turn arrived
        if (job.isAudio && !job.onDemand && job.audioGen < st.audioGen) break;
        // Let audio through at a chunk boundary and resume the visual at its next unsent chunk.
        if (!job.isAudio && st.queue[0]?.isAudio) {
          interrupted = true;
          break;
        }
        const { conn, dedicated } = getPreferredMediaConn(peerId);
        if (!conn?.open) break;

        // Strict backpressure: never let RTCDataChannel buffer climb near Chrome's 16 MB limit
        let waitedMs = 0;
        while (conn.open && getDataChannelBufferedAmount(conn) > MEDIA_MAX_BUFFERED && waitedMs <= 30000) {
          await sleep(40);
          waitedMs += 40;
        }
        if (!conn.open || waitedMs > 30000) break;

        const idx = job.nextChunk;
        const start = idx * MEDIA_CHUNK_BYTES;
        const slice = bytes.slice(start, start + MEDIA_CHUNK_BYTES);
        // Weak-uplink mode: one shared budget across all players, so media never starves voice chat
        if (app.lowBandwidth) {
          app.uploadBudget ??= createUploadBudget(LOW_BW_BYTES_PER_SEC);
          const waitMs = app.uploadBudget.take(slice.byteLength);
          if (waitMs > 0) await sleep(waitMs);
          if (!conn.open) break;
        }
        const ok = safeSend(conn, {
          type: 'media_chunk',
          key: job.key,
          mime: job.payload.mime,
          idx,
          total,
          data: slice
        });
        if (!ok) break;
        job.nextChunk++;

        // Gentle pacing so control messages (state_sync, roll_outcome, ping) always win weak uplinks
        const isBusyControl = app.state?.phase === 'awaiting_roll' || !dedicated;
        await sleep(isBusyControl ? 30 : 8);
      }

      if (job.nextChunk === total) {
        st.sentKeys.add(job.key);
      } else if (interrupted) {
        queueMediaJob(st.queue, job);
      } else if (!app.clientConns.get(peerId)?.open) {
        st.queue.length = 0;
        break;
      }
    }
  } finally {
    st.activeJob = null;
    st.pumping = false;
  }
}

export function collectActiveVisualUrls(state) {
  const urls = new Set();
  if (!state) return urls;
  if (state.scene?.mediaUrl?.startsWith('/media/')) urls.add(state.scene.mediaUrl);
  if (state.tacticalMap?.backdropUrl?.startsWith('/media/')) urls.add(state.tacticalMap.backdropUrl);
  for (const t of state.tacticalMap?.tokens || []) {
    if (t.portrait?.startsWith('/media/')) urls.add(t.portrait);
  }
  for (const e of (state.feed || []).slice(-12)) {
    if (e.portrait?.startsWith('/media/')) urls.add(e.portrait);
  }
  for (const n of state.codex?.npcs || []) {
    if (n.portrait?.startsWith('/media/')) urls.add(n.portrait);
  }
  for (const p of Object.values(state.players || {})) {
    if (p.portrait?.startsWith('/media/')) urls.add(p.portrait);
  }
  return urls;
}

export async function sendActiveVisualMediaToPeer(peerId) {
  if (app.role !== 'host' || !app.state) return;
  const visualUrls = collectActiveVisualUrls(app.state);
  for (const url of visualUrls) {
    try {
      const payload = await prepareMediaPayload(url);
      enqueueMediaForPeer(peerId, url, payload, { onDemand: false });
    } catch (err) {
      console.warn('Visual media prep error:', url, err);
    }
  }
}

export async function handleMediaRequest(conn, key) {
  if (app.role !== 'host' || typeof key !== 'string' || !key.startsWith('/media/')) return;
  if (!/^\/media\/[\w.-]+$/.test(key)) return;
  try {
    const payload = await prepareMediaPayload(key);
    enqueueMediaForPeer(conn.peer, key, payload, { onDemand: true });
  } catch (err) {
    console.warn('On-demand media request failed:', key, err);
    safeSend(conn, { type: 'media_error', key });
  }
}

export async function ensureAndBroadcastDynamicMedia(state) {
  if (app.role !== 'host' || !state) return;
  const visualUrls = collectActiveVisualUrls(state);
  // Auto-broadcast ONLY the single latest turn's narration audio (never 3 giant WAVs at once!)
  const latestAudioUrl = [...(state.feed || [])]
    .reverse()
    .find((e) => e.audioUrl?.startsWith('/media/'))?.audioUrl || null;

  const keepAudio = new Set();
  if (latestAudioUrl) keepAudio.add(latestAudioUrl);

  // Prioritize latest narration audio AHEAD of visuals so battlemaps/portraits never delay synced TTS
  if (latestAudioUrl && !app.lowBandwidth) {
    try {
      const payload = await prepareMediaPayload(latestAudioUrl);
      for (const peerId of app.clientConns.keys()) {
        const prefs = app.peerPrefs.get(peerId);
        if (prefs && prefs.ttsEnabled === false) continue; // skip muted clients
        enqueueMediaForPeer(peerId, latestAudioUrl, payload, { onDemand: false });
      }
    } catch (err) {
      console.warn('Audio media prep error:', err);
    }
  }

  for (const url of visualUrls) {
    try {
      const payload = await prepareMediaPayload(url);
      for (const peerId of app.clientConns.keys()) {
        enqueueMediaForPeer(peerId, url, payload, { onDemand: false });
      }
    } catch (err) {
      console.warn('Media compress error:', err);
    }
  }

  pruneOldAudioPayloads(keepAudio);
}

export function resolveMediaUrl(url) {
  if (!url) return '';
  if (app.mediaCache.has(url)) return app.mediaCache.get(url);
  if (url.startsWith('/media/') && app.role === 'host' && app.bridgeAvailable) {
    return bridgeUrl(url);
  }
  return url;
}

export function isAudioPlayable(url) {
  if (!url) return false;
  if (!url.startsWith('/media/')) return true;
  if (app.mediaCache.has(url)) return true;
  return app.role === 'host' && app.bridgeAvailable;
}

export function playRequestedAudio(playInfo, url, resolvedSrc) {
  if (!canPlayRequestedAudio(playInfo.id, url, app.state?.recap?.audioUrl)) return false;
  app.playedAudioIds.add(playInfo.id);
  audio.playNarrationAudio(playInfo.id, resolvedSrc, playInfo.filter || 'clean', { startSec: playInfo.startSec || 0 });
  return true;
}

export function requestMediaFromHost(url, playInfo = null) {
  if (!url || !url.startsWith('/media/') || app.role !== 'client') return;
  if (playInfo) app.pendingPlayAudio = { url, ...playInfo };
  if (app.mediaCache.has(url)) {
    if (playInfo) {
      app.pendingPlayAudio = null;
      playRequestedAudio(playInfo, url, resolveMediaUrl(url));
    }
    return;
  }
  if (!app.requestedMedia.has(url)) {
    if (!sendToHost({ type: 'media_request', key: url })) {
      app.pendingPlayAudio = null;
      return;
    }
    app.requestedMedia.add(url);
    renderFeed();
    if ($('recapModal') && !$('recapModal').classList.contains('hidden')) renderRecapModal();
  }
}

export function cancelPendingNarrationCues() {
  if (app.pendingAudioCue) {
    clearTimeout(app.pendingAudioCue.timer);
    app.pendingAudioCue = null;
  }
  clearTimeout(app.narrationLeadInTimer);
  app.narrationLeadInTimer = null;
  clearTimeout(app.clientCueFallbackTimer);
  app.clientCueFallbackTimer = null;
  app.lateAudioCue = null;
  app.pendingPlayAudio = null;
}

export function hostFireAudioCue(entryId) {
  const cue = app.pendingAudioCue;
  if (!cue || cue.entryId !== entryId) return;
  clearTimeout(cue.timer);
  app.pendingAudioCue = null;
  if (isNarrationBlocked()) {
    app.onLiveNarrationStateChange?.();
    return;
  }

  let sentToPeers = 0;
  for (const conn of app.clientConns.values()) {
    if (conn.open) {
      safeSend(conn, { type: 'audio_cue', entryId: cue.entryId, url: cue.url, filter: cue.filter });
      sentToPeers++;
    }
  }
  const playLocally = () => {
    app.narrationLeadInTimer = null;
    if (audio.ttsEnabled && !isNarrationBlocked() && !app.playedAudioIds.has(cue.entryId) && isAudioPlayable(cue.url)) {
      app.playedAudioIds.add(cue.entryId);
      audio.enqueueNarration(cue.entryId, resolveMediaUrl(cue.url), cue.filter || 'clean');
    } else {
      app.onLiveNarrationStateChange?.();
    }
  };
  clearTimeout(app.narrationLeadInTimer);
  // Brief lead-in delay when clients are connected so WebRTC cue delivery + decode aligns with host playback
  if (sentToPeers > 0) app.narrationLeadInTimer = setTimeout(playLocally, 120);
  else playLocally();
}

export function hostMaybeCompleteAudioCue() {
  const cue = app.pendingAudioCue;
  if (!cue) return;
  let allReady = true;
  for (const peerId of cue.expectedPeers) {
    const conn = app.clientConns.get(peerId);
    if (!conn || !conn.open) continue;
    if (!cue.readyPeers.has(peerId)) {
      allReady = false;
      break;
    }
  }
  if (allReady) hostFireAudioCue(cue.entryId);
}

export function hostScheduleSyncedAudioCue(entry) {
  if (!entry?.audioUrl) return;
  if (app.pendingAudioCue?.entryId === entry.id) return;
  if (app.pendingAudioCue) {
    clearTimeout(app.pendingAudioCue.timer);
    app.pendingAudioCue = null;
  }

  const expectedPeers = new Set();
  const readyPeers = new Set();
  for (const [peerId, conn] of app.clientConns.entries()) {
    if (!conn.open) continue;
    if (app.peerPrefs.get(peerId)?.ttsEnabled === false) continue;
    expectedPeers.add(peerId);
    if (app.peerMediaReady.get(peerId)?.has(entry.audioUrl)) {
      readyPeers.add(peerId);
    }
  }

  if (expectedPeers.size === 0 || readyPeers.size >= expectedPeers.size) {
    app.pendingAudioCue = {
      url: entry.audioUrl,
      entryId: entry.id,
      filter: entry.audioFilter || 'clean',
      expectedPeers,
      readyPeers,
      timer: null
    };
    hostFireAudioCue(entry.id);
    return;
  }

  // Give peers a short head start. A slower peer plays once its own download finishes.
  app.pendingAudioCue = {
    url: entry.audioUrl,
    entryId: entry.id,
    filter: entry.audioFilter || 'clean',
    expectedPeers,
    readyPeers,
    timer: setTimeout(() => hostFireAudioCue(entry.id), AUDIO_CUE_WAIT_MS)
  };
}

const isShown = (id) => Boolean($(id) && !$(id).classList.contains('hidden'));

export function isNarrationBlocked() {
  return narrationBlocked({
    gatheringActive: app.gathering?.active,
    introOpen: isShown('introOverlay'),
    lobbyOpen: isShown('lobbyScreen'),
    liveActive: isMyLiveSceneActive(app.state, app.myPlayerId)
  });
}

export function scheduleClientCueFallback(entry) {
  if (!entry?.audioUrl || app.playedAudioIds.has(entry.id)) return;
  clearTimeout(app.clientCueFallbackTimer);
  app.clientCueFallbackTimer = setTimeout(() => {
    app.clientCueFallbackTimer = null;
    if (!audio.ttsEnabled || isNarrationBlocked() || app.playedAudioIds.has(entry.id) || !isAudioPlayable(entry.audioUrl)) {
      app.onLiveNarrationStateChange?.();
      return;
    }
    app.playedAudioIds.add(entry.id);
    audio.enqueueNarration(entry.id, resolveMediaUrl(entry.audioUrl), entry.audioFilter || 'clean');
  }, 8500);
}

export function tryAutoPlayLatestNarration() {
  if (!audio.ttsEnabled || !app.state?.feed?.length) return;
  if (isNarrationBlocked()) return;
  const latest = [...app.state.feed].reverse().find((e) => e.audioUrl);
  if (!latest || app.playedAudioIds.has(latest.id)) return;
  if (!isAudioPlayable(latest.audioUrl)) return;

  if (app.role === 'host') {
    hostScheduleSyncedAudioCue(latest);
    return;
  }
  if (app.role === 'client') {
    // Wait briefly for the host's synchronized audio_cue (with an 8.5s safety fallback)
    if (app.lateAudioCue?.entryId === latest.id) {
      const cue = app.lateAudioCue;
      app.lateAudioCue = null;
      clearTimeout(app.clientCueFallbackTimer);
      app.playedAudioIds.add(latest.id);
      audio.enqueueNarration(latest.entryId || latest.id, resolveMediaUrl(latest.audioUrl), cue.filter || latest.audioFilter || 'clean');
      return;
    }
    scheduleClientCueFallback(latest);
    return;
  }

  app.playedAudioIds.add(latest.id);
  audio.enqueueNarration(latest.id, resolveMediaUrl(latest.audioUrl), latest.audioFilter || 'clean');
}
