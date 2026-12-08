// GM kartları köprüde kalır. Oyuncu durumunda yalnızca sahne özetleri ve katılım bilgisi bulunur.
import crypto from 'node:crypto';
import { cardWarnings, cleanLiveSceneCards, getLiveConfig, liveNpcId } from '../live-npc.mjs';
import { voiceProfileFor } from './npc-identity.mjs';
import { pushSystemFeed } from './rules.mjs';
import { bindLiveEscort } from './live-escort.mjs';

export const LIVE_RESULT_LINES = 80;
const RESULTS_MAX = 4;
const RESULT_HINT = 'Dökümdeki sözlerin, iknanın, güven değişiminin ve bedelin oyun sonucunu GM belirler. npcSummary GM’e özeldir.';
const makeId = () => crypto.randomBytes(5).toString('hex');

export function tableLiveScenes(state) {
  if (state.liveScene) return [state.liveScene];
  return Array.isArray(state.liveScenes) ? state.liveScenes : [];
}

export function tableLiveCard(state, scene) {
  return state.liveScene?.id === scene.id ? state.liveSceneCard : state.liveSceneCards?.[scene.id];
}

function clearScene(state, scene) {
  if (state.liveScene?.id === scene.id) {
    delete state.liveScene;
    delete state.liveSceneCard;
    return;
  }
  state.liveScenes = state.liveScenes.filter((item) => item.id !== scene.id);
  if (state.liveSceneCards) delete state.liveSceneCards[scene.id];
  if (!state.liveScenes.length) {
    delete state.liveScenes;
    delete state.liveSceneCards;
  }
}

function pushResult(state, result) {
  const previous = Array.isArray(state.liveSceneResults) ? state.liveSceneResults : [];
  state.liveSceneResults = [...previous, result].slice(-RESULTS_MAX);
}

/** Tek masa sahnesi veya katılımla açılan en çok iki ayrı NPC teklifi. */
export function applyLiveSceneReply(state, raw, { hasKey, group = false } = {}) {
  if (raw === undefined) return [];
  const field = group ? 'liveScenes' : 'liveScene';
  const oldScenes = tableLiveScenes(state);
  if (raw === false || raw === null || (group && Array.isArray(raw) && !raw.length)) {
    for (const scene of oldScenes) {
      if (scene.status === 'offered') clearScene(state, scene);
    }
    return [];
  }
  if (oldScenes.some((scene) => scene.status === 'live')) {
    return [['uyarı', `Canlı konuşma sürerken yeni ${field} uygulanamadı.`]];
  }
  const { cards, error } = cleanLiveSceneCards(group ? raw : [raw]);
  if (error) return [['uyarı', `${field}: ${error}`]];
  if (!(hasKey ?? getLiveConfig().apiKeys.length > 0)) {
    return [['uyarı', `${field}: köprüde Gemini API anahtarı yok. Konuşmayı yazıyla sür.`]];
  }

  const notes = [];
  const escortTokens = new Set();
  for (const scene of oldScenes) clearScene(state, scene);
  for (const { input, card } of cards) {
    const npcId = liveNpcId(input);
    if (!card.npc.voice) {
      const profile = voiceProfileFor(state, { type: 'npc', npcId: npcId || undefined, speaker: card.npc.name });
      if (profile?.voiceName) card.npc.voice = profile.voiceName;
    }
    const warnings = cardWarnings(card);
    if (warnings.length) notes.push(['uyarı', `${field} kartında NPC'nin bilemeyeceği bilgi olabilir: ${warnings.join(' · ')}`]);
    const dropped = (Array.isArray(input.guards) ? input.guards.length : 0) - card.guards.length;
    if (dropped > 0) notes.push(['uyarı', `${field}: ${dropped} sır karttan çıkarıldı. Her sır için secret ve revealIf gerekli.`]);
    if (card.escort) {
      const escort = bindLiveEscort(state, card.escort);
      if (escort && !escortTokens.has(escort.tokenId)) {
        card.escort = escort;
        escortTokens.add(escort.tokenId);
      } else {
        delete card.escort;
        notes.push(['uyarı', `${field} (${card.npc.name}): eşlik için kamp krokisinde ayrı ve görünür bir NPC jetonu gerekli.`]);
      }
    }
    const scene = {
      id: makeId(),
      npcName: card.npc.name,
      ...(npcId ? { npcId } : {}),
      ...(card.npc.role ? { npcRole: card.npc.role } : {}),
      status: 'offered',
      maxMinutes: card.maxMinutes,
      offeredTurn: state.turnNumber || 0
    };
    if (card.escort) scene.escortTargets = card.escort.destinations.map(({ id, label }) => ({ id, label }));
    if (group) {
      scene.participantIds = [];
      (state.liveScenes ??= []).push(scene);
      (state.liveSceneCards ??= {})[scene.id] = card;
    } else {
      state.liveScene = scene;
      state.liveSceneCard = card;
    }
  }
  return notes;
}

export function markLiveSceneStarted(scene, now = new Date()) {
  scene.status = 'live';
  scene.startedAt = now.toISOString();
}

/** Aynı oyuncunun bir anda tek ayrı sohbete katılmasını sağlar. */
export function moveLiveParticipant(state, playerId, target) {
  let changed = false;
  for (const scene of state.liveScenes || []) {
    const member = scene.participantIds.includes(playerId);
    if (scene === target && !member) {
      scene.participantIds.push(playerId);
      changed = true;
    } else if (scene !== target && member) {
      scene.participantIds = scene.participantIds.filter((id) => id !== playerId);
      changed = true;
    }
  }
  return changed;
}

// Köprü yeniden açıldığında ve yedek yüklendiğinde önceki WebSocket ve yarım kalan TTS artık yoktur.
export function restoreLiveSceneOffer(state) {
  let changed = false;
  if (state.ttsPending) {
    delete state.ttsPending;
    changed = true;
  }
  for (const scene of tableLiveScenes(state)) {
    if (scene.status !== 'live') continue;
    changed = true;
    const card = tableLiveCard(state, scene);
    if (!card) {
      clearScene(state, scene);
      continue;
    }
    if (Array.isArray(scene.participantIds)) {
      delete state.liveSceneCards[scene.id];
      scene.id = makeId();
      scene.participantIds = [];
      state.liveSceneCards[scene.id] = card;
    } else scene.id = makeId();
    scene.status = 'offered';
    delete scene.startedAt;
    delete scene.reconnecting;
    delete scene.sessionId;
  }
  return changed;
}

export function finishLiveScene(state, scene, session, joined, escorts = []) {
  const npcName = session.card.npc.name;
  const lines = session.lines.map((line) => ({ speaker: line.who === 'npc' ? npcName : (line.speaker || 'Oyuncu'), text: line.text }));
  const limited = Array.isArray(scene.participantIds);
  const result = {
    id: scene.id,
    npcName,
    ...(scene.npcId ? { npcId: scene.npcId } : {}),
    ...(limited ? { participantIds: [...joined] } : {}),
    ...(escorts.length ? { escorts } : {}),
    endReason: session.endReason || '',
    startedAt: session.startedAt,
    endedAt: session.endedAt,
    ...(session.outcome ? { npcSummary: session.outcome.ozet, npcEndReason: session.outcome.sebep } : {}),
    lines: lines.slice(-LIVE_RESULT_LINES),
    ...(lines.length > LIVE_RESULT_LINES ? { truncatedLines: lines.length - LIVE_RESULT_LINES } : {}),
    hint: RESULT_HINT
  };
  pushResult(state, result);
  clearScene(state, scene);
  if (!limited) {
    pushSystemFeed(state, 'CANLI KONUŞMA', lines.length
      ? `🎙️ ${npcName} ile canlı konuşma bitti (${lines.length} replik). Döküm bir sonraki GM paketine eklenecek.`
      : `🎙️ ${npcName} ile canlı konuşma kapandı.`);
  }
}

export function dropOfferedLiveScene(state, scene, reason = 'başlatılmadı') {
  if (scene.status !== 'offered') return false;
  pushResult(state, {
    id: scene.id,
    npcName: scene.npcName,
    endReason: reason,
    lines: [],
    hint: 'Sesli görüşme başlamadı. NPC ile konuşma yazıyla sürdürülebilir.'
  });
  clearScene(state, scene);
  return true;
}

export function partyNames(state, ids = Object.keys(state.players || {})) {
  return ids.map((id) => String(state.players?.[id]?.name || '').trim()).filter(Boolean).slice(0, 8);
}
