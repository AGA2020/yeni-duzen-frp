// v4.81: Masada canlı NPC konuşması (Gemini 4 Live) — bant, bas-konuş, ses yolu.
//  Host: köprünün `live_npc` SSE olaylarından NPC sesini çalar, aynı sesi WebRTC ses çağrısıyla (PeerJS)
//        her oyuncuya aktarır; oyuncuların bas-konuş mikrofonlarını karıştırıp 16 kHz PCM olarak köprüye yollar.
//  Oyuncu: V tuşunu (ya da 🎤 düğmesini) basılı tutunca mikrofonu Host'a açılır; NPC sesi ve altyazı Host'tan gelir.
// Kararlar saf olarak live-scene-rules.js'te (Node'da test edilir).
import { $, escapeHtml, showToast } from './dom.js';
import { bridgeFetch } from './host.js';
import { safeSend } from './p2p-media.js';
import { sendToHost } from './session.js';
import { app, audio } from './state.js';
import {
  LIVE_CALL_MIC, LIVE_CALL_NPC, PTT_KEY, PTT_TAIL_MS, applySubtitleEvent, base64Pcm16ToFloat32, cleanLiveScene,
  floatToPcm16, isPttKeyEvent, liveBandModel, liveEventForPeers, pcm16ToBase64, shouldStreamMic
} from './live-scene-rules.js';

const MIC_CHUNK = 1600; // 100 ms @ 16 kHz
const MAX_QUEUED_MIC_CHUNKS = 5;
const CALL_NEGOTIATION_MS = 5000;
const TAP_WORKLET = `
  class Tap extends AudioWorkletProcessor {
    process(inputs) {
      const samples = inputs[0]?.[0];
      if (samples) this.port.postMessage(samples);
      return true;
    }
  }
  registerProcessor('yd-tap', Tap);
`;
const MIC_CONSTRAINTS = { audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } };

const live = {
  sceneId: null,
  sub: null,
  talkingNames: [],
  pttInput: null,
  pttReleaseTimer: null,
  pendingMic: null,
  // Host
  host: null,
  // Oyuncu
  npcCall: null,
  npcEl: null,
  myMic: null, // MediaStream
  micCall: null
};

const sceneNow = () => cleanLiveScene(app.state?.liveScene);
const isHost = () => app.role === 'host';

// ---------------- Bant ----------------
export function renderLiveSceneBand() {
  const band = $('liveSceneBand');
  const head = band?.querySelector('.live-head');
  if (!head) return;
  const scene = sceneNow();
  if (!scene || scene.id !== live.sceneId) {
    if (live.sceneId) teardown();
    live.sceneId = scene?.id || null;
    live.sub = null;
    live.talkingNames = [];
  }
  const { talking, ...model } = liveBandModel(scene, { role: isHost() ? 'host' : 'client', talkingNames: live.talkingNames, bridgeOk: Boolean(app.bridgeAvailable) });
  band.classList.toggle('hidden', !model.show);
  band.classList.toggle('is-live', model.mode === 'live');
  if (!model.show) return;
  const key = JSON.stringify(model);
  if (band.dataset.key !== key) {
    band.dataset.key = key;
    const buttons = [
      model.canStart ? '<button type="button" class="btn-primary btn-sm" data-live="start">▶ Konuşmayı başlat</button>' : '',
      model.canCancel ? '<button type="button" class="btn-ghost btn-sm" data-live="cancel">Vazgeç</button>' : '',
      model.mode === 'live' ? '<button type="button" class="btn-primary btn-sm live-ptt" data-live="ptt" aria-pressed="false" aria-keyshortcuts="V">🎤 Bas-konuş (V)</button>' : '',
      model.canStop ? '<button type="button" class="btn-ghost btn-sm" data-live="stop">■ Bitir</button>' : ''
    ].join('');
    head.innerHTML = `
      <div class="live-title">${escapeHtml(model.title)}</div>
      <div class="live-hint">${escapeHtml(model.hint)} <strong class="live-talking" role="status"></strong></div>
      <div class="live-actions">${buttons}</div>`;
  }
  const indicator = head.querySelector('.live-talking');
  if (indicator.textContent !== (talking || '')) indicator.textContent = talking || '';
  if (scene.status === 'live' && isHost()) {
    const h = ensureHostPipeline();
    h?.ready.catch(() => {});
    if (h) hostCallPeers(h);
  }
  renderSubtitles();
}

function renderSubtitles() {
  const box = $('liveSceneBand')?.querySelector('.live-subs');
  if (!box) return;
  const scene = sceneNow();
  const npc = scene?.npcName || 'NPC';
  const sub = live.sub || { lines: [], partial: { npc: '', player: '', speaker: '' } };
  const rows = sub.lines.map((l) => ({ ...l, partial: false }));
  if (sub.partial.player) rows.push({ who: 'player', speaker: sub.partial.speaker, text: sub.partial.player, partial: true });
  if (sub.partial.npc) rows.push({ who: 'npc', text: sub.partial.npc, partial: true });
  box.innerHTML = rows.slice(-4).map((r) => `<p class="live-line ${r.who}${r.partial ? ' partial' : ''}"><b>${escapeHtml(r.who === 'npc' ? npc : (r.speaker || 'Ekip'))}:</b> ${escapeHtml(r.text)}</p>`).join('');
  box.classList.toggle('hidden', !rows.length);
}

function applyEvent(e) {
  if (!e) return;
  if (e.type === 'speaking') {
    live.talkingNames = e.names || [];
    renderLiveSceneBand();
    return;
  }
  if (e.type === 'error' && e.message) showToast(`Canlı konuşma: ${e.message}`);
  if (e.type === 'ended') showToast('🎙️ Canlı konuşma bitti.');
  live.sub = applySubtitleEvent(live.sub, e);
  renderSubtitles();
}

// ---------------- Bas-konuş ----------------
export function initLiveScene() {
  const band = $('liveSceneBand');
  if (!band || band.dataset.bound) return;
  band.dataset.bound = '1';
  band.innerHTML = '<div class="live-head"></div><div class="live-subs hidden"></div>';
  band.addEventListener('click', (ev) => {
    const button = ev.target.closest('[data-live]');
    const act = button?.dataset.live;
    if (act === 'start' || act === 'cancel' || act === 'stop') hostControlScene(act, button);
  });
  band.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0 || !ev.target.closest('[data-live="ptt"]')) return;
    ev.preventDefault();
    pttPress(ev.pointerId);
  });
  for (const type of ['pointerup', 'pointercancel']) {
    window.addEventListener(type, (e) => { if (live.pttInput === e.pointerId) pttRelease(); });
  }
  document.addEventListener('keydown', (e) => {
    const focusedPtt = document.activeElement?.dataset.live === 'ptt' && [' ', 'Enter'].includes(e.key);
    if (e.repeat || (!focusedPtt && !isPttKeyEvent(e, document.activeElement)) || sceneNow()?.status !== 'live') return;
    e.preventDefault();
    pttPress(e.key === 'Enter' || e.key === ' ' ? e.key : PTT_KEY);
  });
  document.addEventListener('keyup', (e) => {
    if (live.pttInput === e.key || (live.pttInput === PTT_KEY && e.key.toLowerCase() === PTT_KEY)) pttRelease();
  });
  window.addEventListener('blur', () => { if (live.pttInput !== null) pttRelease(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && live.pttInput !== null) pttRelease();
  });
  for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, resumeLiveAudio);
}

function markPtt(input) {
  live.pttInput = input;
  const band = $('liveSceneBand');
  band?.classList.toggle('is-talking', input !== null);
  band?.querySelector('.live-ptt')?.setAttribute('aria-pressed', String(input !== null));
}

async function pttPress(input) {
  const scene = sceneNow();
  if (live.pttInput !== null || scene?.status !== 'live' || !app.role) return;
  markPtt(input);
  clearTimeout(live.pttReleaseTimer);
  try {
    if (isHost()) {
      await ensureHostLocalMic(scene.id);
    } else {
      await ensureClientMic(scene.id);
    }
    if (scene.id !== live.sceneId || live.pttInput !== input) return;
    if (isHost()) {
      setLocalTrack(live.host?.local?.stream, true);
      hostSetTalking(app.myPlayerId, true);
    } else {
      setLocalTrack(live.myMic, true);
      sendToHost({ type: 'live_ptt', sceneId: scene.id, on: true }, { silent: true });
    }
  } catch (err) {
    if (scene.id !== live.sceneId || live.pttInput !== input) return;
    markPtt(null);
    showToast(`Mikrofon açılamadı: ${err?.message || err}`);
  }
}

function pttRelease() {
  markPtt(null);
  clearTimeout(live.pttReleaseTimer);
  const sceneId = live.sceneId;
  // Cümlenin sonu kesilmesin: mikrofon biraz sonra kapanır
  live.pttReleaseTimer = setTimeout(() => {
    if (live.pttInput !== null || live.sceneId !== sceneId) return;
    if (isHost()) {
      setLocalTrack(live.host?.local?.stream, false);
      hostSetTalking(app.myPlayerId, false);
    } else {
      setLocalTrack(live.myMic, false);
      sendToHost({ type: 'live_ptt', sceneId, on: false }, { silent: true });
    }
  }, 250);
}

function setLocalTrack(stream, on) {
  for (const t of stream?.getAudioTracks?.() || []) t.enabled = Boolean(on);
}

function requestMic(sceneId) {
  if (!live.pendingMic) {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Tarayıcı mikrofon erişimine izin vermiyor.');
    const pending = navigator.mediaDevices.getUserMedia(MIC_CONSTRAINTS).then((stream) => {
      setLocalTrack(stream, false);
      if (live.sceneId === sceneId && live.pendingMic === pending) return stream;
      for (const track of stream.getTracks()) track.stop();
      return null;
    }).finally(() => {
      if (live.pendingMic === pending) live.pendingMic = null;
    });
    live.pendingMic = pending;
  }
  return live.pendingMic;
}

// ---------------- Oyuncu ----------------
async function ensureClientMic(sceneId) {
  if (live.myMic && live.micCall) return;
  if (!live.myMic) {
    const stream = await requestMic(sceneId);
    if (!stream || live.sceneId !== sceneId) return;
    live.myMic = stream;
  }
  if (live.micCall) return;
  if (!app.peer || app.peer.destroyed || !app.hostConn?.open) throw new Error('Host bağlantısı yok');
  const call = app.peer.call(app.hostConn.peer, live.myMic, { metadata: { kind: LIVE_CALL_MIC, sceneId } });
  if (!call) throw new Error('Host’a ses çağrısı açılamadı');
  live.micCall = call;
  const drop = () => {
    if (live.micCall !== call) return;
    live.micCall = null;
    setLocalTrack(live.myMic, false);
    if (live.pttInput !== null) pttRelease();
  };
  call.on('close', drop);
  call.on('error', drop);
}

/** Oyuncu: Host'tan gelen NPC ses çağrısı. */
export function clientHandleLiveCall(call) {
  if (!app.hostConn?.open || call?.peer !== app.hostConn.peer || call?.metadata?.kind !== LIVE_CALL_NPC
    || call.metadata.sceneId !== sceneNow()?.id) {
    try { call?.close(); } catch { /* ignore */ }
    return;
  }
  try { live.npcCall?.close(); } catch { /* ignore */ }
  live.npcCall = call;
  call.on('stream', (stream) => {
    if (live.npcCall !== call) return;
    if (!live.npcEl) live.npcEl = new Audio();
    live.npcEl.srcObject = stream;
    live.npcEl.volume = audio.narrationVolume ?? 1;
    live.npcEl.play().catch(() => showToast('🔊 NPC sesini duymak için sayfada bir yere tıkla.'));
  });
  const drop = () => {
    if (live.npcCall !== call) return;
    live.npcCall = null;
    if (live.npcEl) live.npcEl.srcObject = null;
  };
  call.on('close', drop);
  call.on('error', drop);
  call.answer();
}

/** Oyuncu: Host'un aktardığı olay (altyazı, kim konuşuyor). */
export function clientLiveEvent(sceneId, e) {
  if (!isHost() && sceneId && sceneId === sceneNow()?.id) applyEvent(liveEventForPeers(e));
}

// ---------------- Host ----------------
async function hostControlScene(action, button) {
  const scene = sceneNow();
  if (!scene || !isHost() || button.disabled) return;
  button.disabled = true;
  try {
    if (action === 'start') {
      const h = ensureHostPipeline();
      if (!h) throw new Error('Tarayıcı canlı sesi desteklemiyor.');
      await Promise.all([h.playCtx.resume(), h.micCtx.resume(), h.ready]);
    }
    const res = await postLive(action === 'start' ? '/api/live-scene/start' : '/api/live-scene/cancel', { sceneId: scene.id });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) throw new Error(data.error || `HTTP ${res.status}`);
  } catch (err) {
    if (action === 'start' && sceneNow()?.status === 'offered') teardown();
    showToast(`Canlı konuşma: ${err.message}`);
  } finally {
    button.disabled = false;
  }
}

function resumeLiveAudio() {
  const h = live.host;
  if (h?.playCtx.state === 'suspended') h.playCtx.resume().catch(() => {});
  if (h?.micCtx.state === 'suspended') h.micCtx.resume().catch(() => {});
  if (live.npcEl?.srcObject && live.npcEl.paused) live.npcEl.play().catch(() => {});
}

function ensureHostPipeline() {
  if (live.host) return live.host;
  if (!isHost() || !globalThis.AudioContext || !globalThis.AudioWorkletNode) return null;
  const playCtx = new AudioContext({ sampleRate: 24000 });
  const npcDest = playCtx.createMediaStreamDestination();
  const localGain = playCtx.createGain();
  localGain.gain.value = audio.narrationVolume ?? 1;
  localGain.connect(playCtx.destination);
  const micCtx = new AudioContext({ sampleRate: 16000 });
  const mixer = micCtx.createGain();
  const h = live.host = {
    playCtx, npcDest, localGain, nextAt: 0, sources: new Set(),
    micCtx, mixer, npcCalls: new Map(), micInputs: new Map(), local: null,
    talking: new Map(), lastReleaseAt: 0, pending: new Int16Array(MIC_CHUNK), fill: 0, paused: true,
    chain: Promise.resolve(), abort: new AbortController(), queuedChunks: 0, timer: null, pauseTimer: null
  };
  const moduleUrl = URL.createObjectURL(new Blob([TAP_WORKLET], { type: 'application/javascript' }));
  h.ready = micCtx.audioWorklet.addModule(moduleUrl).then(() => {
    if (live.host !== h) return;
    const tap = new AudioWorkletNode(micCtx, 'yd-tap', { numberOfOutputs: 0, channelCount: 1 });
    mixer.connect(tap);
    tap.port.onmessage = (ev) => hostMicFrame(h, ev.data);
  }).finally(() => URL.revokeObjectURL(moduleUrl));
  h.timer = setInterval(() => hostCallPeers(h), 1500);
  hostCallPeers(h);
  return h;
}

/** Masadaki her oyuncuya NPC sesini aç (yeni katılan da alır). */
function hostCallPeers(h) {
  if (live.host !== h || !app.peer || app.peer.destroyed || sceneNow()?.status !== 'live') return;
  for (const [peerId, { call, startedAt }] of h.npcCalls) {
    if (!app.clientConns.has(peerId) || (!call.open && Date.now() - startedAt > CALL_NEGOTIATION_MS)) {
      try { call.close(); } catch { /* ignore */ }
      h.npcCalls.delete(peerId);
    }
  }
  for (const [peerId, conn] of app.clientConns) {
    if (!conn?.open || !app.peerToPlayer.has(peerId) || h.npcCalls.has(peerId)) continue;
    try {
      const call = app.peer.call(peerId, h.npcDest.stream, { metadata: { kind: LIVE_CALL_NPC, sceneId: live.sceneId } });
      if (!call) continue;
      const entry = { call, startedAt: Date.now() };
      h.npcCalls.set(peerId, entry);
      const drop = () => { if (h.npcCalls.get(peerId) === entry) h.npcCalls.delete(peerId); };
      call.on('close', drop);
      call.on('error', drop);
    } catch { /* bir sonraki turda yeniden denenir */ }
  }
}

function hostMicFrame(h, f32) {
  if (live.host !== h) return;
  const scene = sceneNow();
  if (scene?.status !== 'live' || !shouldStreamMic(h.talking.size, h.lastReleaseAt, Date.now())) return;
  h.paused = false;
  const pcm = floatToPcm16(f32);
  for (let i = 0; i < pcm.length; i++) {
    h.pending[h.fill++] = pcm[i];
    if (h.fill === MIC_CHUNK) {
      if (h.queuedChunks < MAX_QUEUED_MIC_CHUNKS) {
        h.queuedChunks += 1;
        const data = pcm16ToBase64(h.pending);
        queueLive(h, '/api/live-npc/audio', { id: scene.id, data }).finally(() => { h.queuedChunks -= 1; });
      }
      h.fill = 0;
    }
  }
}

function postLive(path, body, signal) {
  return bridgeFetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });
}

function queueLive(h, path, body) {
  h.chain = h.chain.then(() => {
    if (!h.abort.signal.aborted) return postLive(path, body, h.abort.signal);
  }).catch(() => {});
  return h.chain;
}

async function ensureHostLocalMic(sceneId) {
  const h = ensureHostPipeline();
  if (!h) throw new Error('Tarayıcı canlı sesi desteklemiyor.');
  await Promise.all([h.micCtx.resume(), h.ready]);
  if (live.host !== h || sceneId !== live.sceneId) return;
  if (h.local) return;
  const stream = await requestMic(sceneId);
  if (!stream || live.host !== h || h.local) return;
  const src = h.micCtx.createMediaStreamSource(stream);
  src.connect(h.mixer);
  h.local = { stream, src };
}

/** Host: kim konuşuyor (köprüye: dökümde ad; oyunculara: banttaki gösterge). */
function hostSetTalking(playerId, on) {
  const h = live.host;
  const scene = sceneNow();
  if (!h || scene?.status !== 'live' || !playerId) return;
  const name = String(app.state?.players?.[playerId]?.name || '').trim() || 'Ekip';
  const had = h.talking.has(playerId);
  if (on) {
    h.talking.set(playerId, name);
    clearTimeout(h.pauseTimer);
  }
  else {
    h.talking.delete(playerId);
    if (had && !h.talking.size) {
      h.lastReleaseAt = Date.now();
      h.pauseTimer = setTimeout(() => {
        if (h.paused || h.talking.size) return;
        h.paused = true;
        h.fill = 0;
        queueLive(h, '/api/live-npc/audio', { id: scene.id, pause: true });
      }, PTT_TAIL_MS);
    }
  }
  const remote = h.micInputs.get(app.playerToPeer.get(playerId));
  if (remote?.gate) remote.gate.gain.value = Number(on);
  if (had === Boolean(on)) return;
  queueLive(h, '/api/live-npc/speaker', { id: scene.id, playerId, on });
  hostRelay({ type: 'speaking', names: [...h.talking.values()] });
}

/** Host: oyuncunun bas-konuş mesajı. */
export function hostLivePtt(conn, msg) {
  const playerId = app.peerToPlayer.get(conn.peer);
  const scene = sceneNow();
  if (!playerId || app.clientConns.get(conn.peer) !== conn || scene?.status !== 'live' || msg.sceneId !== scene.id) return;
  hostSetTalking(playerId, msg?.on === true);
}

/** Host: oyuncunun mikrofon çağrısı (yalnız masadaki oyuncudan, canlı sahne sürerken). */
export function hostHandleLiveCall(call) {
  const h = live.host;
  const scene = sceneNow();
  const playerId = app.peerToPlayer.get(call?.peer);
  const ok = isHost() && h && call?.metadata?.kind === LIVE_CALL_MIC && playerId && app.clientConns.get(call.peer)?.open
    && scene?.status === 'live' && call.metadata.sceneId === scene.id;
  if (!ok) {
    try { call?.close(); } catch { /* ignore */ }
    return;
  }
  const prev = h.micInputs.get(call.peer);
  const input = { call, playerId, el: null, src: null, gate: null };
  h.micInputs.set(call.peer, input);
  if (prev) cleanupMicInput(prev);
  call.on('stream', (stream) => {
    if (live.host !== h || h.micInputs.get(call.peer) !== input) return;
    // Chrome: uzak WebRTC akışı Web Audio'ya ancak bir <audio> öğesine de bağlıyken akar
    input.el = new Audio();
    input.el.muted = true;
    input.el.srcObject = stream;
    input.el.play().catch(() => {});
    input.src = h.micCtx.createMediaStreamSource(stream);
    input.gate = h.micCtx.createGain();
    input.gate.gain.value = Number(h.talking.has(playerId));
    input.src.connect(input.gate);
    input.gate.connect(h.mixer);
  });
  const drop = () => {
    if (h.micInputs.get(call.peer) !== input) return;
    h.micInputs.delete(call.peer);
    cleanupMicInput(input);
    if (live.host === h) hostSetTalking(playerId, false);
  };
  call.on('close', drop);
  call.on('error', drop);
  call.answer();
}

function cleanupMicInput(input) {
  try { input.src?.disconnect(); } catch { /* ignore */ }
  input.gate?.disconnect();
  if (input.el) input.el.srcObject = null;
  try { input.call?.close(); } catch { /* ignore */ }
}

export function hostDropLivePeer(peerId) {
  const h = live.host;
  if (!h) return;
  const mic = h.micInputs.get(peerId);
  if (mic) {
    h.micInputs.delete(peerId);
    cleanupMicInput(mic);
  }
  const playerId = mic?.playerId ?? app.peerToPlayer.get(peerId);
  if (playerId) hostSetTalking(playerId, false);
  h.npcCalls.get(peerId)?.call.close();
  h.npcCalls.delete(peerId);
}

/** Host: köprüden gelen olay (ana SSE › live_npc). */
export function hostLiveEvent(e) {
  if (!isHost() || !e?.sceneId || e.sceneId !== sceneNow()?.id) return;
  if (e.type === 'audio') {
    hostPlayAudio(e.data, e.rate || 24000);
    return;
  }
  if (e.type === 'interrupted') hostFlushAudio();
  const pub = liveEventForPeers(e);
  if (!pub) return;
  hostRelay(pub);
}

function hostRelay(pub) {
  applyEvent(pub);
  for (const [peerId, conn] of app.clientConns) {
    if (app.peerToPlayer.has(peerId)) safeSend(conn, { type: 'live_event', sceneId: live.sceneId, e: pub });
  }
}

function hostPlayAudio(b64, rate) {
  const h = ensureHostPipeline();
  if (!h) return;
  const samples = base64Pcm16ToFloat32(b64);
  if (!samples.length) return;
  const buf = h.playCtx.createBuffer(1, samples.length, rate);
  buf.getChannelData(0).set(samples);
  const src = h.playCtx.createBufferSource();
  src.buffer = buf;
  src.connect(h.localGain);
  src.connect(h.npcDest);
  const delay = h.nextAt ? 0.05 : 0.25;
  const at = Math.max(h.nextAt, h.playCtx.currentTime + delay);
  src.start(at);
  h.nextAt = at + buf.duration;
  h.sources.add(src);
  src.onended = () => h.sources.delete(src);
}

function hostFlushAudio() {
  const h = live.host;
  if (!h) return;
  for (const s of h.sources) {
    try { s.stop(); } catch { /* ignore */ }
  }
  h.sources.clear();
  h.nextAt = 0;
}

export function syncLiveNarrationVolume() {
  if (live.host) live.host.localGain.gain.value = audio.narrationVolume;
  if (live.npcEl) live.npcEl.volume = audio.narrationVolume;
}

export function resetLiveScene() {
  teardown();
  live.sceneId = null;
  live.sub = null;
  const band = $('liveSceneBand');
  if (band) {
    band.classList.add('hidden');
    delete band.dataset.key;
  }
}

// ---------------- Kapanış ----------------
function teardown() {
  markPtt(null);
  live.pendingMic = null;
  clearTimeout(live.pttReleaseTimer);
  const h = live.host;
  if (h) {
    live.host = null;
    clearInterval(h.timer);
    clearTimeout(h.pauseTimer);
    h.abort.abort();
    for (const s of h.sources) { try { s.stop(); } catch { /* ignore */ } }
    for (const { call } of h.npcCalls.values()) { try { call.close(); } catch { /* ignore */ } }
    for (const input of h.micInputs.values()) cleanupMicInput(input);
    h.local?.stream.getTracks().forEach((t) => t.stop());
    h.playCtx.close().catch(() => {});
    h.micCtx.close().catch(() => {});
  }
  try { live.npcCall?.close(); } catch { /* ignore */ }
  live.npcCall = null;
  if (live.npcEl) live.npcEl.srcObject = null;
  try { live.micCall?.close(); } catch { /* ignore */ }
  live.micCall = null;
  live.myMic?.getTracks().forEach((t) => t.stop());
  live.myMic = null;
  live.talkingNames = [];
}
