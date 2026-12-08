// v4.81: Masada canlı NPC konuşması — saf kararlar (DOM yok; Node'da test edilir).
// Ses yolu: Host köprüden NPC sesini alır, kendisi çalar ve WebRTC ses çağrısıyla oyunculara aktarır.
// Oyuncular bas-konuş tuşunu tutunca mikrofonları Host'a gider; Host karıştırıp köprüye (Live'a) yollar.

export const PTT_KEY = 'v';
export const LIVE_CALL_NPC = 'yd-live-npc';
export const LIVE_CALL_MIC = 'yd-live-mic';
export const PTT_TAIL_MS = 600; // tuş bırakıldıktan sonra cümlenin sonu kesilmesin
const PEER_EVENT_TYPES = new Set(['ready', 'said', 'heard', 'line', 'interrupted', 'ended', 'error', 'speaking', 'escort_status']);
const SUB_LINES = 4;

const clip = (s, n) => String(s ?? '').replace(/[\u0000-\u001f]+/g, ' ').slice(0, n);

/** Durumdaki kamuya açık sahne özeti (kart asla burada değil). Geçersizse null. */
export function cleanLiveScene(raw) {
  if (!raw || typeof raw !== 'object' || !['offered', 'live'].includes(raw.status)) return null;
  const npcName = clip(raw.npcName, 60).trim();
  if (!npcName || typeof raw.id !== 'string' || !raw.id) return null;
  return {
    id: raw.id,
    npcName,
    npcRole: clip(raw.npcRole, 80).trim(),
    status: raw.status,
    reconnecting: raw.status === 'live' && raw.reconnecting === true,
    maxMinutes: Number(raw.maxMinutes) || 0,
    offeredTurn: Number(raw.offeredTurn) || 0,
    startedAt: typeof raw.startedAt === 'string' ? raw.startedAt : '',
    participantIds: Array.isArray(raw.participantIds) ? raw.participantIds.filter((id) => typeof id === 'string') : null,
    escortTargets: (Array.isArray(raw.escortTargets) ? raw.escortTargets : [])
      .filter((target) => typeof target?.id === 'string' && typeof target.label === 'string')
      .map(({ id, label }) => ({ id: clip(id, 48), label: clip(label, 60) }))
  };
}

export function visibleLiveScenes(state) {
  const raw = state?.liveScene ? [state.liveScene] : state?.liveScenes;
  return Array.isArray(raw) ? raw.map(cleanLiveScene).filter(Boolean) : [];
}

export function belongsToLiveScene(scene, playerId) {
  return Boolean(scene && (scene.participantIds === null || scene.participantIds.includes(playerId)));
}

/** Oyuncu şu an aktif (live) bir canlı konuşmanın içinde mi? */
export function isMyLiveSceneActive(state, playerId) {
  return visibleLiveScenes(state).some((scene) => scene.status === 'live' && belongsToLiveScene(scene, playerId));
}

/** Köprü bu sahnenin turu için hâlâ TTS anlatıcı sesi üretiyor mu? */
export function isTtsPendingForScene(state, scene) {
  const pending = state?.ttsPending;
  if (!pending || typeof pending !== 'object' || !pending.entryId) return false;
  const sceneTurn = Number(scene?.offeredTurn) || 0;
  return !sceneTurn || (Number(pending.turn) || 0) >= sceneTurn;
}

/** Sahnenin turunda (ya da sonrasında) henüz çalınmamış bir anlatıcı sesi var mı? */
export function hasUnplayedTurnAudio(state, playedAudioIds, turnNumber = 0) {
  const feed = Array.isArray(state?.feed) ? state.feed : [];
  const minTurn = Number(turnNumber) || Number(state?.turnNumber) || 0;
  return feed.some((entry) => entry?.id && entry.audioUrl
    && (!minTurn || (Number(entry.turn) || 0) >= minTurn)
    && !(playedAudioIds?.has?.(entry.id)));
}

/** Anlatıcı şu an konuşuyor ya da konuşmaya hazırlanıyor mu? (Evetse canlı konuşma önce anlatıcıyı bekler.) */
export function liveNarrationBusy({
  ttsEnabled = true, narrationPlaying = false, audioCuePending = false, ttsPending = false, unplayedTurnAudio = false
} = {}) {
  return Boolean(narrationPlaying || (ttsEnabled && (audioCuePending || ttsPending || unplayedTurnAudio)));
}

/** Bandın içeriği. role: 'host' | 'client'. */
export function liveBandModel(rawScene, {
  role, playerId, talkingNames = [], bridgeOk = true, waitingForNarration = false, startQueued = false
} = {}) {
  const scene = cleanLiveScene(rawScene);
  if (!scene) return { show: false };
  const isHost = role === 'host';
  const who = scene.npcRole ? `${scene.npcName} (${scene.npcRole})` : scene.npcName;
  const reconnectingHint = 'Ses bağlantısı yeniden kuruluyor. Hazır olunca konuşabilirsin.';
  if (scene.participantIds) {
    const joined = belongsToLiveScene(scene, playerId);
    const count = scene.participantIds.length;
    const canConnect = !isHost || bridgeOk;
    const waitJoin = !joined && waitingForNarration;
    return {
      show: true,
      mode: scene.status,
      title: who,
      hint: scene.reconnecting ? reconnectingHint
        : joined ? 'Konuşmak için V tuşunu veya düğmeyi basılı tut.'
        : waitJoin ? 'Anlatıcı konuşuyor. Anlatım bitince sohbete katılabilirsin.'
        : (count ? `${count} oyuncu sohbette.` : 'Sohbete açık.'),
      talking: joined && talkingNames.length ? `${talkingNames.join(', ')} konuşuyor` : '',
      canJoin: !joined && canConnect && !waitJoin,
      canLeave: joined && canConnect,
      canSpeak: joined && scene.status === 'live' && !scene.reconnecting,
      canCancel: isHost && scene.status === 'offered',
      canStop: isHost && scene.status === 'live'
    };
  }
  if (scene.status === 'offered') {
    if (waitingForNarration) {
      return {
        show: true,
        mode: 'offered',
        title: `🎙️ Canlı konuşma bekliyor: ${who}`,
        hint: isHost
          ? (bridgeOk
            ? (startQueued
              ? 'Anlatıcı konuşuyor. Anlatım bitince canlı konuşma kendiliğinden başlayacak.'
              : 'Anlatıcı konuşuyor. Anlatım bitince canlı konuşmayı başlatabilirsin.')
            : 'Canlı konuşma için GM köprüsü gerekli.')
          : 'Anlatıcı konuşuyor. Anlatım bitince Host canlı konuşmayı başlatacak.',
        canStart: false,
        canQueueStart: isHost && bridgeOk && !startQueued,
        canCancelQueue: isHost && startQueued,
        canCancel: isHost
      };
    }
    return {
      show: true,
      mode: 'offered',
      title: `🎙️ Canlı konuşma hazır: ${who}`,
      hint: isHost
        ? (bridgeOk ? 'GM bu NPC ile sesli konuşma açtı. Başlatınca masadaki herkes V tuşunu basılı tutarak konuşabilir.' : 'Canlı konuşma için GM köprüsü gerekli.')
        : 'GM bu NPC ile sesli konuşma açtı. Host başlatınca V tuşunu basılı tutarak konuşabilirsin.',
      canStart: isHost && bridgeOk,
      canQueueStart: false,
      canCancelQueue: false,
      canCancel: isHost
    };
  }
  const names = talkingNames.map((n) => clip(n, 40)).filter(Boolean);
  return {
    show: true,
    mode: 'live',
    title: `🔴 CANLI · ${who}`,
    hint: scene.reconnecting ? reconnectingHint : 'Konuşmak için V tuşunu ya da 🎤 düğmesini basılı tut. Kulaklık takarsan NPC kendi sesini duymaz.',
    talking: names.length ? `🎤 ${names.join(', ')} konuşuyor` : '',
    canSpeak: !scene.reconnecting,
    canStop: isHost
  };
}

/** Bas-konuş tuşu mu? Yazı alanındayken ya da kısayol tuşlarıyla basılınca değil. */
export function isPttKeyEvent(e, activeEl = null) {
  if (!e || String(e.key || '').toLocaleLowerCase('tr') !== PTT_KEY) return false;
  if (e.ctrlKey || e.altKey || e.metaKey) return false;
  const tag = String(activeEl?.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || activeEl?.isContentEditable) return false;
  return true;
}

/**
 * Köprüden gelen olayın oyunculara gidecek hâli. Ses P2P ses çağrısıyla gider (burada yok);
 * NPC'nin GM'e özeti (outcome) ve dosya yolu asla gitmez.
 */
export function liveEventForPeers(e) {
  if (!e || typeof e !== 'object' || !PEER_EVENT_TYPES.has(e.type)) return null;
  const out = { type: e.type };
  if (['said', 'heard', 'line'].includes(e.type)) {
    out.text = clip(e.text, 600);
    if (e.who === 'npc' || e.who === 'player') out.who = e.who;
    if (typeof e.speaker === 'string' && e.speaker) out.speaker = clip(e.speaker, 60);
  }
  if (e.type === 'error' && typeof e.message === 'string') out.message = clip(e.message, 200);
  if (e.type === 'speaking') out.names = (Array.isArray(e.names) ? e.names : []).map((n) => clip(n, 40)).filter(Boolean).slice(0, 8);
  if (e.type === 'escort_status') {
    if (!e.playerId || !e.requestId || !['pending', 'approved', 'declined', 'expired', 'used'].includes(e.status)) return null;
    out.playerId = clip(e.playerId, 64);
    out.requestId = clip(e.requestId, 64);
    out.label = clip(e.label, 60);
    out.status = e.status;
  }
  return out;
}

/**
 * Altyazı durumu: son replikler + yazılmakta olan replik. Saf: yeni durum döner.
 * sub = { lines: [{who, speaker, text}], partial: { npc, player, speaker } }
 */
export function applySubtitleEvent(sub, e) {
  const cur = sub || { lines: [], partial: { npc: '', player: '', speaker: '' } };
  const next = { lines: cur.lines, partial: { ...cur.partial } };
  if (!e) return next;
  if (e.type === 'said') next.partial.npc = (next.partial.npc + (e.text || '')).slice(-600);
  else if (e.type === 'heard') {
    next.partial.player = (next.partial.player + (e.text || '')).slice(-600);
    if (e.speaker) next.partial.speaker = e.speaker;
  } else if (e.type === 'line' && e.text) {
    next.lines = [...cur.lines, { who: e.who === 'npc' ? 'npc' : 'player', speaker: e.speaker || '', text: e.text }].slice(-SUB_LINES);
    if (e.who === 'npc') next.partial.npc = '';
    else next.partial = { ...next.partial, player: '', speaker: '' };
  } else if (e.type === 'ended' || e.type === 'interrupted') {
    next.partial = { npc: '', player: '', speaker: '' };
  }
  return next;
}

/** Mikrofon parçası köprüye gitsin mi? Biri konuşuyorsa ya da az önce bıraktıysa evet. */
export function shouldStreamMic(talkingCount, lastReleaseAt, now) {
  return talkingCount > 0 || (lastReleaseAt > 0 && now - lastReleaseAt < PTT_TAIL_MS);
}

/** Float32 [-1,1] → Int16 PCM (küçük sonlu). */
export function floatToPcm16(f32) {
  const out = new Int16Array(f32.length);
  for (let i = 0; i < f32.length; i++) {
    const s = Math.max(-1, Math.min(1, f32[i]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

export function pcm16ToBase64(int16) {
  const bytes = new Uint8Array(int16.buffer, int16.byteOffset, int16.byteLength);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** base64 PCM16 (küçük sonlu) → Float32 örnekler. */
export function base64Pcm16ToFloat32(b64) {
  const bin = atob(String(b64 || ''));
  const n = bin.length >> 1;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8);
    if (v >= 0x8000) v -= 0x10000;
    out[i] = v / 32768;
  }
  return out;
}
