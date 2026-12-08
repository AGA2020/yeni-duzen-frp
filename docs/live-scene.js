// Host her canlı konuşma için ayrı WebRTC ses ve mikrofon hattı kurar.
import { $, escapeHtml, showToast } from './dom.js';
import { bridgeFetch } from './host.js';
import { cancelPendingNarrationCues, safeSend } from './p2p-media.js';
import { sendToHost } from './session.js';
import { app, audio } from './state.js';
import {
  LIVE_CALL_MIC, LIVE_CALL_NPC, PTT_KEY, PTT_TAIL_MS, applySubtitleEvent, base64Pcm16ToFloat32,
  belongsToLiveScene, floatToPcm16, hasUnplayedTurnAudio, isPttKeyEvent, isTtsPendingForScene,
  liveBandModel, liveEventForPeers, liveNarrationBusy, pcm16ToBase64,
  shouldStreamMic, visibleLiveScenes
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
  escort: null,
  pttInput: null,
  pttReleaseTimer: null,
  pendingMic: null,
  queuedStartSceneId: null,
  startingSceneId: null,
  // Host
  host: new Map(),
  // Oyuncu
  npcCall: null,
  npcEl: null,
  myMic: null, // MediaStream
  micCall: null
};

const sceneById = (id) => visibleLiveScenes(app.state).find((scene) => scene.id === id);
const sceneNow = () => visibleLiveScenes(app.state).find((scene) => belongsToLiveScene(scene, app.myPlayerId));
const isHost = () => app.role === 'host';
const sceneBand = (id) => [...($('liveSceneBand')?.children || [])].find((row) => row.dataset.liveSceneId === id);

function isNarrationBusyForLive(scene = null) {
  const turn = scene?.offeredTurn || app.state?.turnNumber || 0;
  return liveNarrationBusy({
    ttsEnabled: Boolean(audio.ttsEnabled),
    narrationPlaying: Boolean(audio.narrationId) || audio.narrationQueue.length > 0,
    audioCuePending: Boolean(
      app.pendingAudioCue || app.narrationLeadInTimer || app.lateAudioCue
      || app.clientCueFallbackTimer || app.pendingPlayAudio
    ),
    ttsPending: isTtsPendingForScene(app.state, scene),
    unplayedTurnAudio: hasUnplayedTurnAudio(app.state, app.playedAudioIds, turn)
  });
}

function stopConflictingNarration() {
  cancelPendingNarrationCues();
  if (audio.narrationId || audio.narrationQueue.length) audio.stopNarration();
}

// ---------------- Bant ----------------
export function renderLiveSceneBand() {
  const band = $('liveSceneBand');
  if (!band) return;
  const scenes = visibleLiveScenes(app.state);
  if (live.queuedStartSceneId && !scenes.some((scene) => scene.id === live.queuedStartSceneId && scene.status === 'offered' && !scene.participantIds)) {
    live.queuedStartSceneId = null;
  }
  const mine = scenes.find((scene) => belongsToLiveScene(scene, app.myPlayerId));
  if ((mine?.id ?? null) !== live.sceneId) {
    teardownLocal();
    live.sceneId = mine?.id ?? null;
  }
  if (mine?.reconnecting && live.pttInput !== null) pttRelease();
  // Aktif canlı konuşmaya girince anlatıcı sesi üstüne binmesin
  if (mine?.status === 'live') stopConflictingNarration();
  band.classList.toggle('hidden', !scenes.length);
  for (const row of [...band.children]) {
    if (!scenes.some((scene) => scene.id === row.dataset.liveSceneId)) row.remove();
  }
  for (const scene of scenes) renderSceneRow(band, scene);
  if (isHost()) {
    for (const [id, h] of live.host) {
      if (!scenes.some((scene) => scene.id === id)) closeHostPipeline(h);
    }
    for (const scene of scenes) {
      if (scene.status !== 'live') continue;
      const h = ensureHostPipeline(scene.id);
      h?.ready.catch(() => {});
      if (h) {
        if (scene.reconnecting) h.fill = 0;
        h.localGain.gain.value = localVolume(scene);
        hostCallPeers(h);
      }
    }
  }
  renderSubtitles();
}

function renderSceneRow(band, scene) {
  const waitingForNarration = isNarrationBusyForLive(scene);
  const { talking, ...model } = liveBandModel(scene, {
    role: app.role, playerId: app.myPlayerId, talkingNames: scene.id === live.sceneId ? live.talkingNames : [],
    bridgeOk: Boolean(app.bridgeAvailable), waitingForNarration, startQueued: live.queuedStartSceneId === scene.id
  });
  if (!model.show) return;
  let row = sceneBand(scene.id);
  if (!row) {
    row = document.createElement('section');
    row.className = 'live-band';
    row.dataset.liveSceneId = scene.id;
    row.setAttribute('aria-label', `${scene.npcName} ile canlı konuşma`);
    row.innerHTML = '<div class="live-head"></div><div class="live-escort hidden"></div><div class="live-subs hidden"></div>';
    band.append(row);
  }
  row.classList.toggle('is-live', model.mode === 'live');
  const head = row.querySelector('.live-head');
  const key = JSON.stringify(model);
  if (row.dataset.key !== key) {
    row.dataset.key = key;
    const active = scene.id === live.sceneId && live.pttInput !== null;
    const buttons = [
      model.canStart ? '<button type="button" class="btn-primary btn-sm" data-live="start">▶ Konuşmayı başlat</button>' : '',
      model.canQueueStart ? '<button type="button" class="btn-primary btn-sm" data-live="queue_start">⏳ Anlatım bitince başlat</button>' : '',
      model.canCancelQueue ? '<button type="button" class="btn-ghost btn-sm" data-live="unqueue_start">Sıradan çıkar</button>' : '',
      model.canCancel ? '<button type="button" class="btn-ghost btn-sm" data-live="cancel">Vazgeç</button>' : '',
      model.canJoin ? '<button type="button" class="btn-primary btn-sm" data-live="join">Sohbete katıl</button>' : '',
      model.canSpeak ? `<button type="button" class="btn-primary btn-sm live-ptt" data-live="ptt" aria-pressed="${active}" aria-keyshortcuts="V">🎤 Bas-konuş (V)</button>` : '',
      model.canLeave ? '<button type="button" class="btn-ghost btn-sm" data-live="leave">Sohbetten ayrıl</button>' : '',
      model.canStop ? '<button type="button" class="btn-ghost btn-sm" data-live="stop">■ Bitir</button>' : ''
    ].join('');
    head.innerHTML = `
      <div class="live-title">${escapeHtml(model.title)}</div>
      <div class="live-hint"><span role="status">${escapeHtml(model.hint)}</span> <strong class="live-talking" role="status"></strong></div>
      <div class="live-actions">${buttons}</div>`;
  }
  const indicator = head.querySelector('.live-talking');
  if (indicator.textContent !== (talking || '')) indicator.textContent = talking || '';
  renderEscortControls(row, scene, model.canSpeak);
}

function renderEscortControls(row, scene, canSpeak) {
  const box = row.querySelector('.live-escort');
  const visible = Boolean(canSpeak && scene.escortTargets.length && app.state?.camp);
  box.classList.toggle('hidden', !visible);
  if (!visible) return;
  const escort = live.escort;
  const key = JSON.stringify([scene.escortTargets, escort]);
  if (box.dataset.key === key) return;
  box.dataset.key = key;

  if (escort?.status === 'pending') {
    box.innerHTML = `<span role="status">${escapeHtml(escort.label)} için NPC’nin yanıtı bekleniyor.</span>`;
    return;
  }
  if (escort?.status === 'approved') {
    box.innerHTML = `<button type="button" class="btn-primary btn-sm" data-live="escort_walk">Birlikte yürü · ${escapeHtml(escort.label)}</button>`;
    return;
  }
  const selected = box.querySelector('select')?.value;
  const options = scene.escortTargets.map((target) => {
    const chosen = target.id === selected ? ' selected' : '';
    return `<option value="${escapeHtml(target.id)}"${chosen}>${escapeHtml(target.label)}</option>`;
  }).join('');
  const status = escort?.status === 'declined' ? 'NPC eşlik etmeyi reddetti.'
    : escort?.status === 'expired' ? 'Eşlik isteğinin süresi doldu.' : '';
  box.innerHTML = `<select aria-label="Eşlik hedefi">${options}</select>
    <button type="button" class="btn-ghost btn-sm" data-live="escort_request">Eşlik iste</button>
    <span role="status">${status}</span>`;
}

function renderSubtitles() {
  const box = sceneBand(live.sceneId)?.querySelector('.live-subs');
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
  if (e.type === 'escort_status') {
    if (e.playerId === app.myPlayerId) {
      live.escort = e.status === 'used' ? null : e;
      renderLiveSceneBand();
    }
    return;
  }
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
export function onLiveNarrationStateChange() {
  if (!app.state) return;
  renderLiveSceneBand();
  if (!isHost() || !live.queuedStartSceneId) return;
  const scene = sceneById(live.queuedStartSceneId);
  if (!scene || scene.status !== 'offered' || scene.participantIds) {
    live.queuedStartSceneId = null;
    return;
  }
  if (isNarrationBusyForLive(scene)) return;
  live.queuedStartSceneId = null;
  hostControlScene('start', scene, null);
}

export function initLiveScene() {
  app.onLiveNarrationStateChange = onLiveNarrationStateChange;
  const band = $('liveSceneBand');
  if (!band || band.dataset.bound) return;
  band.dataset.bound = '1';
  band.addEventListener('click', (ev) => {
    const button = ev.target.closest('[data-live]');
    const act = button?.dataset.live;
    const scene = sceneById(button?.closest('[data-live-scene-id]')?.dataset.liveSceneId);
    if (!scene) return;
    if (act === 'join' || act === 'leave') changeMyLiveScene(act, scene, button);
    else if (act === 'start' || act === 'queue_start' || act === 'unqueue_start' || act === 'cancel' || act === 'stop') {
      hostControlScene(act, scene, button);
    }
    else if (act === 'escort_request' || act === 'escort_walk') myLiveEscort(act, scene, button);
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
  const band = sceneBand(live.sceneId);
  band?.classList.toggle('is-talking', input !== null);
  band?.querySelector('.live-ptt')?.setAttribute('aria-pressed', String(input !== null));
}

async function pttPress(input) {
  const scene = sceneNow();
  if (live.pttInput !== null || scene?.status !== 'live' || scene.reconnecting || !app.role) return;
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
      const h = live.host.get(scene.id);
      setLocalTrack(h?.local?.stream, true);
      hostSetTalking(h, app.myPlayerId, true);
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
      const h = live.host.get(sceneId);
      setLocalTrack(h?.local?.stream, false);
      hostSetTalking(h, app.myPlayerId, false);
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
async function changeMyLiveScene(action, scene, button) {
  if (action === 'join' && isNarrationBusyForLive(scene)) {
    showToast('🎙️ Önce anlatıcının bitmesini bekle.');
    return;
  }
  if (action === 'join') stopConflictingNarration();
  if (!isHost()) {
    sendToHost({ type: 'live_membership', sceneId: scene.id, join: action === 'join' });
    return;
  }
  button.disabled = true;
  try {
    await changeLiveMembership(app.myPlayerId, scene.id, action === 'join');
  } catch (err) {
    showToast(`Canlı konuşma: ${err.message}`);
  } finally {
    button.disabled = false;
  }
}

export async function hostLiveMembership(conn, msg) {
  const playerId = app.peerToPlayer.get(conn.peer);
  if (!playerId || app.clientConns.get(conn.peer) !== conn || typeof msg.join !== 'boolean') return;
  try {
    await changeLiveMembership(playerId, msg.sceneId, msg.join);
  } catch (err) {
    safeSend(conn, { type: 'host_notice', text: `Canlı konuşma: ${err.message}` });
  }
}

async function myLiveEscort(action, scene, button) {
  if (scene.id !== live.sceneId) return;
  const msg = {
    type: 'live_escort', sceneId: scene.id, action,
    destinationId: button.closest('.live-escort')?.querySelector('select')?.value,
    requestId: live.escort?.requestId
  };
  if (!isHost()) {
    sendToHost(msg);
    return;
  }
  button.disabled = true;
  try {
    await sendLiveEscort(app.myPlayerId, msg);
  } catch (err) {
    showToast(err.message);
  } finally {
    button.disabled = false;
  }
}

export async function hostLiveEscort(conn, msg) {
  const playerId = app.peerToPlayer.get(conn.peer);
  if (!playerId || app.clientConns.get(conn.peer) !== conn) return;
  try {
    await sendLiveEscort(playerId, msg);
  } catch (err) {
    safeSend(conn, { type: 'host_notice', text: err.message });
  }
}

async function sendLiveEscort(playerId, msg) {
  const scene = sceneById(msg.sceneId);
  if (scene?.status !== 'live' || !belongsToLiveScene(scene, playerId)) return;
  const path = msg.action === 'escort_request' ? '/api/live-scene/escort-request'
    : msg.action === 'escort_walk' ? '/api/live-scene/escort-walk' : null;
  if (path) await requestLiveChange(path, { playerId, sceneId: scene.id, destinationId: msg.destinationId, requestId: msg.requestId });
}

async function changeLiveMembership(playerId, sceneId, join) {
  const scene = sceneById(sceneId);
  if (!scene?.participantIds) throw new Error('Canlı konuşma teklifi değişti.');
  const h = join ? ensureHostPipeline(scene.id) : null;
  if (join && !h) throw new Error('Host tarayıcısı canlı sesi desteklemiyor.');
  if (h) resumePipeline(h);
  try {
    if (h) await h.ready;
    await requestLiveChange(join ? '/api/live-scene/join' : '/api/live-scene/leave', { sceneId: scene.id, playerId });
  } catch (err) {
    if (h && sceneById(sceneId)?.status === 'offered') closeHostPipeline(h);
    throw err;
  }
}

async function hostControlScene(action, scene, button) {
  if (!scene || !isHost() || button?.disabled) return;
  if (action === 'queue_start') {
    if (!isNarrationBusyForLive(scene)) return hostControlScene('start', scene, button);
    live.queuedStartSceneId = scene.id;
    renderLiveSceneBand();
    return;
  }
  if (action === 'unqueue_start') {
    live.queuedStartSceneId = null;
    renderLiveSceneBand();
    return;
  }
  if (action === 'start' && isNarrationBusyForLive(scene)) {
    live.queuedStartSceneId = scene.id;
    renderLiveSceneBand();
    showToast('🎙️ Anlatıcı konuşuyor — bitince canlı konuşma kendiliğinden başlayacak.');
    return;
  }
  if (action === 'start' && live.startingSceneId === scene.id) return;
  live.queuedStartSceneId = null;
  if (action === 'start') {
    live.startingSceneId = scene.id;
    stopConflictingNarration();
  }
  if (button) button.disabled = true;
  try {
    if (action === 'start') {
      const h = ensureHostPipeline(scene.id);
      if (!h) throw new Error('Tarayıcı canlı sesi desteklemiyor.');
      await Promise.all([h.playCtx.resume(), h.micCtx.resume(), h.ready]);
    }
    await requestLiveChange(action === 'start' ? '/api/live-scene/start' : '/api/live-scene/cancel', { sceneId: scene.id });
  } catch (err) {
    const h = live.host.get(scene.id);
    if (h && action === 'start' && sceneById(scene.id)?.status === 'offered') closeHostPipeline(h);
    showToast(`Canlı konuşma: ${err.message}`);
  } finally {
    if (action === 'start' && live.startingSceneId === scene.id) live.startingSceneId = null;
    if (button) button.disabled = false;
  }
}

async function requestLiveChange(path, body) {
  const response = await postLive(path, body);
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.ok === false) throw new Error(data.error || `HTTP ${response.status}`);
}

function resumeLiveAudio() {
  for (const h of live.host.values()) resumePipeline(h);
  if (live.npcEl?.srcObject && live.npcEl.paused) live.npcEl.play().catch(() => {});
}

function resumePipeline(h) {
  if (h.playCtx.state === 'suspended') h.playCtx.resume().catch(() => {});
  if (h.micCtx.state === 'suspended') h.micCtx.resume().catch(() => {});
}

function localVolume(scene) {
  return belongsToLiveScene(scene, app.myPlayerId) ? (audio.narrationVolume ?? 1) : 0;
}

function ensureHostPipeline(sceneId) {
  const current = live.host.get(sceneId);
  if (current) return current;
  if (!isHost() || !globalThis.AudioContext || !globalThis.AudioWorkletNode) return null;
  const playCtx = new AudioContext({ sampleRate: 24000 });
  const npcBus = playCtx.createGain();
  const tableOutput = sceneById(sceneId)?.participantIds ? null : playCtx.createMediaStreamDestination();
  const localGain = playCtx.createGain();
  localGain.gain.value = localVolume(sceneById(sceneId));
  localGain.connect(playCtx.destination);
  npcBus.connect(localGain);
  if (tableOutput) npcBus.connect(tableOutput);
  const micCtx = new AudioContext({ sampleRate: 16000 });
  const mixer = micCtx.createGain();
  const h = {
    sceneId, playCtx, npcBus, tableOutput, localGain, nextAt: 0, sources: new Set(),
    micCtx, mixer, npcCalls: new Map(), micInputs: new Map(), local: null,
    talking: new Map(), lastReleaseAt: 0, pending: new Int16Array(MIC_CHUNK), fill: 0, paused: true,
    chain: Promise.resolve(), abort: new AbortController(), queuedChunks: 0, timer: null, pauseTimer: null
  };
  live.host.set(sceneId, h);
  const moduleUrl = URL.createObjectURL(new Blob([TAP_WORKLET], { type: 'application/javascript' }));
  h.ready = micCtx.audioWorklet.addModule(moduleUrl).then(() => {
    if (live.host.get(sceneId) !== h) return;
    const tap = new AudioWorkletNode(micCtx, 'yd-tap', { numberOfOutputs: 0, channelCount: 1 });
    mixer.connect(tap);
    tap.port.onmessage = (ev) => hostMicFrame(h, ev.data);
  }).finally(() => URL.revokeObjectURL(moduleUrl));
  h.timer = setInterval(() => hostCallPeers(h), 1500);
  resumePipeline(h);
  hostCallPeers(h);
  return h;
}

function peerIsParticipant(scene, peerId) {
  const playerId = app.peerToPlayer.get(peerId);
  return Boolean(playerId && app.clientConns.get(peerId)?.open && belongsToLiveScene(scene, playerId));
}

// Katılımcı kendi mikrofonunun dönüşünü duymaz. Host sadece dahil olduğu sohbeti duyar.
function attachVoiceRelay(h, stream, peerId, talking) {
  if (h.tableOutput) return null;
  const source = h.playCtx.createMediaStreamSource(stream);
  const gain = h.playCtx.createGain();
  gain.gain.value = Number(talking);
  source.connect(gain);
  if (peerId) gain.connect(h.localGain);
  for (const [listener, entry] of h.npcCalls) {
    if (listener !== peerId) gain.connect(entry.output);
  }
  return { source, gain };
}

function createPeerOutput(h, peerId) {
  if (h.tableOutput) return null;
  const output = h.playCtx.createMediaStreamDestination();
  h.npcBus.connect(output);
  h.local?.relay?.gain.connect(output);
  for (const [speaker, input] of h.micInputs) {
    if (speaker !== peerId) input.relay?.gain.connect(output);
  }
  return output;
}

function disconnectOutput(node, output) {
  try { node?.disconnect(output); } catch { /* bağlantı zaten kapalı */ }
}

function releasePeerOutput(h, peerId, output) {
  if (!output) return;
  disconnectOutput(h.npcBus, output);
  disconnectOutput(h.local?.relay?.gain, output);
  for (const [speaker, input] of h.micInputs) {
    if (speaker !== peerId) disconnectOutput(input.relay?.gain, output);
  }
  for (const track of output.stream.getTracks()) track.stop();
}

function closeNpcCall(h, peerId, entry) {
  if (h.npcCalls.get(peerId) !== entry) return;
  h.npcCalls.delete(peerId);
  releasePeerOutput(h, peerId, entry.output);
  try { entry.call.close(); } catch { /* çağrı zaten kapalı */ }
}

function hostCallPeers(h) {
  const scene = sceneById(h.sceneId);
  if (live.host.get(h.sceneId) !== h || !app.peer || app.peer.destroyed || scene?.status !== 'live') return;
  for (const peerId of h.micInputs.keys()) {
    if (!peerIsParticipant(scene, peerId)) dropPeerFromPipeline(h, peerId);
  }
  for (const playerId of h.talking.keys()) {
    if (!belongsToLiveScene(scene, playerId)) hostSetTalking(h, playerId, false);
  }
  for (const [peerId, entry] of h.npcCalls) {
    if (!peerIsParticipant(scene, peerId) || (!entry.call.open && Date.now() - entry.startedAt > CALL_NEGOTIATION_MS)) {
      closeNpcCall(h, peerId, entry);
    }
  }
  for (const peerId of app.clientConns.keys()) {
    if (!peerIsParticipant(scene, peerId) || h.npcCalls.has(peerId)) continue;
    const output = createPeerOutput(h, peerId);
    try {
      const call = app.peer.call(peerId, (output ?? h.tableOutput).stream, { metadata: { kind: LIVE_CALL_NPC, sceneId: scene.id } });
      if (!call) {
        releasePeerOutput(h, peerId, output);
        continue;
      }
      const entry = { call, output, startedAt: Date.now() };
      h.npcCalls.set(peerId, entry);
      const drop = () => closeNpcCall(h, peerId, entry);
      call.on('close', drop);
      call.on('error', drop);
    } catch {
      releasePeerOutput(h, peerId, output);
    }
  }
}

function hostMicFrame(h, f32) {
  if (live.host.get(h.sceneId) !== h) return;
  const scene = sceneById(h.sceneId);
  if (scene?.status !== 'live' || scene.reconnecting || !shouldStreamMic(h.talking.size, h.lastReleaseAt, Date.now())) return;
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
  const h = ensureHostPipeline(sceneId);
  if (!h) throw new Error('Tarayıcı canlı sesi desteklemiyor.');
  await Promise.all([h.micCtx.resume(), h.ready]);
  if (live.host.get(sceneId) !== h || sceneId !== live.sceneId) return;
  if (h.local) return;
  const stream = await requestMic(sceneId);
  if (!stream || live.host.get(sceneId) !== h || h.local) return;
  const src = h.micCtx.createMediaStreamSource(stream);
  src.connect(h.mixer);
  h.local = { stream, src, relay: attachVoiceRelay(h, stream, null, true) };
}

/** Host: kim konuşuyor (köprüye: dökümde ad; oyunculara: banttaki gösterge). */
function hostSetTalking(h, playerId, on) {
  const scene = sceneById(h?.sceneId);
  if (!h || scene?.status !== 'live' || !playerId || (on && scene.reconnecting)) return;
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
  if (remote?.relay) remote.relay.gain.gain.value = Number(on);
  if (had === Boolean(on)) return;
  if (belongsToLiveScene(scene, playerId)) queueLive(h, '/api/live-npc/speaker', { id: scene.id, playerId, on });
  hostRelay(scene, { type: 'speaking', names: [...h.talking.values()] });
}

/** Host: oyuncunun bas-konuş mesajı. */
export function hostLivePtt(conn, msg) {
  const playerId = app.peerToPlayer.get(conn.peer);
  const scene = sceneById(msg.sceneId);
  if (app.clientConns.get(conn.peer) !== conn || scene?.status !== 'live' || !peerIsParticipant(scene, conn.peer)) return;
  hostSetTalking(live.host.get(scene.id), playerId, msg.on === true);
}

/** Host: oyuncunun mikrofon çağrısı (yalnız masadaki oyuncudan, canlı sahne sürerken). */
export function hostHandleLiveCall(call) {
  const scene = sceneById(call?.metadata?.sceneId);
  const h = live.host.get(scene?.id);
  const playerId = app.peerToPlayer.get(call?.peer);
  const ok = isHost() && h && call?.metadata?.kind === LIVE_CALL_MIC && scene?.status === 'live'
    && peerIsParticipant(scene, call.peer);
  if (!ok) {
    try { call?.close(); } catch { /* ignore */ }
    return;
  }
  const prev = h.micInputs.get(call.peer);
  const input = { call, playerId, el: null, src: null, gate: null };
  h.micInputs.set(call.peer, input);
  if (prev) cleanupMicInput(prev);
  call.on('stream', (stream) => {
    if (live.host.get(h.sceneId) !== h || h.micInputs.get(call.peer) !== input) return;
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
    input.relay = attachVoiceRelay(h, stream, call.peer, h.talking.has(playerId));
  });
  const drop = () => {
    if (h.micInputs.get(call.peer) !== input) return;
    h.micInputs.delete(call.peer);
    cleanupMicInput(input);
    if (live.host.get(h.sceneId) === h) hostSetTalking(h, playerId, false);
  };
  call.on('close', drop);
  call.on('error', drop);
  call.answer();
}

function cleanupMicInput(input) {
  try { input.src?.disconnect(); } catch { /* ignore */ }
  input.gate?.disconnect();
  input.relay?.source.disconnect();
  input.relay?.gain.disconnect();
  if (input.el) input.el.srcObject = null;
  try { input.call?.close(); } catch { /* ignore */ }
}

function dropPeerFromPipeline(h, peerId) {
  const mic = h.micInputs.get(peerId);
  if (mic) {
    h.micInputs.delete(peerId);
    cleanupMicInput(mic);
  }
  const playerId = mic?.playerId ?? app.peerToPlayer.get(peerId);
  if (playerId) hostSetTalking(h, playerId, false);
  const outbound = h.npcCalls.get(peerId);
  if (outbound) closeNpcCall(h, peerId, outbound);
}

export function hostDropLivePeer(peerId) {
  for (const h of live.host.values()) dropPeerFromPipeline(h, peerId);
}

/** Host: köprüden gelen olay (ana SSE › live_npc). */
export function hostLiveEvent(e) {
  if (!isHost() || !e?.sceneId) return;
  const scene = sceneById(e.sceneId);
  if (scene?.status !== 'live') return;
  const h = live.host.get(scene.id);
  if (e.type === 'audio') {
    if (h) hostPlayAudio(h, e.data, e.rate || 24000);
    return;
  }
  if (e.type === 'interrupted' && h) hostFlushAudio(h);
  const pub = liveEventForPeers(e);
  if (!pub) return;
  hostRelay(scene, pub);
}

function hostRelay(scene, pub) {
  if (scene.id === live.sceneId && belongsToLiveScene(scene, app.myPlayerId)) applyEvent(pub);
  for (const [peerId, conn] of app.clientConns) {
    if (pub.type === 'escort_status' && pub.playerId !== app.peerToPlayer.get(peerId)) continue;
    if (peerIsParticipant(scene, peerId)) safeSend(conn, { type: 'live_event', sceneId: scene.id, e: pub });
  }
}

function hostPlayAudio(h, b64, rate) {
  const samples = base64Pcm16ToFloat32(b64);
  if (!samples.length) return;
  const buf = h.playCtx.createBuffer(1, samples.length, rate);
  buf.getChannelData(0).set(samples);
  const src = h.playCtx.createBufferSource();
  src.buffer = buf;
  src.connect(h.npcBus);
  const delay = h.nextAt ? 0.05 : 0.25;
  const at = Math.max(h.nextAt, h.playCtx.currentTime + delay);
  src.start(at);
  h.nextAt = at + buf.duration;
  h.sources.add(src);
  src.onended = () => h.sources.delete(src);
}

function hostFlushAudio(h) {
  for (const s of h.sources) {
    try { s.stop(); } catch { /* ignore */ }
  }
  h.sources.clear();
  h.nextAt = 0;
}

export function syncLiveNarrationVolume() {
  for (const [id, h] of live.host) h.localGain.gain.value = localVolume(sceneById(id));
  if (live.npcEl) live.npcEl.volume = audio.narrationVolume;
}

export function resetLiveScene() {
  teardownLocal();
  for (const h of live.host.values()) closeHostPipeline(h);
  live.sceneId = null;
  live.queuedStartSceneId = null;
  live.startingSceneId = null;
  const band = $('liveSceneBand');
  if (band) {
    band.classList.add('hidden');
    band.replaceChildren();
  }
}

// ---------------- Kapanış ----------------
function releaseHostMic(h) {
  if (!h?.local) return;
  h.local.stream.getTracks().forEach((track) => track.stop());
  h.local.src.disconnect();
  h.local.relay?.source.disconnect();
  h.local.relay?.gain.disconnect();
  h.local = null;
}

function closeHostPipeline(h) {
  if (live.host.get(h.sceneId) !== h) return;
  live.host.delete(h.sceneId);
  clearInterval(h.timer);
  clearTimeout(h.pauseTimer);
  h.abort.abort();
  hostFlushAudio(h);
  for (const [peerId, entry] of h.npcCalls) closeNpcCall(h, peerId, entry);
  for (const input of h.micInputs.values()) cleanupMicInput(input);
  releaseHostMic(h);
  h.playCtx.close().catch(() => {});
  h.micCtx.close().catch(() => {});
}

function teardownLocal() {
  markPtt(null);
  live.pendingMic = null;
  clearTimeout(live.pttReleaseTimer);
  const h = live.host.get(live.sceneId);
  if (h) {
    releaseHostMic(h);
    // Katılım değişirken eski konuşmanın sesi aynı anda kesilir.
    h.localGain.gain.value = 0;
  }
  const box = sceneBand(live.sceneId)?.querySelector('.live-subs');
  box?.replaceChildren();
  box?.classList.add('hidden');
  try { live.npcCall?.close(); } catch { /* ignore */ }
  live.npcCall = null;
  if (live.npcEl) live.npcEl.srcObject = null;
  try { live.micCall?.close(); } catch { /* ignore */ }
  live.micCall = null;
  live.myMic?.getTracks().forEach((t) => t.stop());
  live.myMic = null;
  live.sub = null;
  live.escort = null;
  live.talkingNames = [];
}
