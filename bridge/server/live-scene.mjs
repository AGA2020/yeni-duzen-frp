// v4.81: Masada canlı NPC konuşması (Gemini 4 Live) — durum kuralları (saf; ağ yok).
//  - GM cevabına `liveScene` (sahne kartı) yazar. Kart SIR içerir (saklananlar, açılma koşulları):
//    yalnız köprüde durur (state.liveSceneCard, BRIDGE_ONLY_FIELDS). Oyunculara state.liveScene gider: kartsız özet.
//  - Host başlatır → status 'live'. Bitince döküm state.liveSceneResults'a (köprüde) düşer, sonraki tur paketine girer.
//  - NPC'nin kendi özeti (npcSummary) sakladıklarını anabilir: yalnız GM'e gider, oyunculara asla.
import crypto from 'node:crypto';
import { cardWarnings, cleanSceneCard, getLiveConfig } from '../live-npc.mjs';
import { voiceProfileFor } from './npc-identity.mjs';
import { pushSystemFeed } from './rules.mjs';

export const LIVE_RESULT_LINES = 80;
const RESULTS_MAX = 3;
const RESULT_HINT = 'Canlı konuşmanın dökümü: NPC bunları masada söyledi, oyuncular duydu. Verdiği sözler, ikna sonucu, güven değişimi ve bedel senin kararın; gerekirse zar iste ya da playerPatches/codexAdd ile işle. npcSummary yalnız sana: oyunculara aktarma.';

const pushResult = (state, result) => {
  state.liveSceneResults = [...(Array.isArray(state.liveSceneResults) ? state.liveSceneResults : []), result].slice(-RESULTS_MAX);
};
const clearScene = (state) => {
  delete state.liveScene;
  delete state.liveSceneCard;
};

/**
 * GM cevabındaki `liveScene`: nesne → teklif (Host başlatınca canlı), false/null → bekleyen teklifi kaldır.
 * Döner: GM notları [[düzey, metin]].
 */
export function applyLiveSceneReply(state, raw, { hasKey } = {}) {
  const notes = [];
  if (raw === undefined) return notes;
  if (raw === false || raw === null) {
    if (state.liveScene?.status === 'offered') {
      clearScene(state);
      notes.push(['bilgi', 'Bekleyen canlı konuşma kaldırıldı.']);
    }
    return notes;
  }
  if (state.liveScene?.status === 'live') {
    notes.push(['uyarı', 'Canlı konuşma sürerken yeni liveScene yazıldı; yok sayıldı.']);
    return notes;
  }
  const { card, error } = cleanSceneCard(raw);
  if (error) {
    notes.push(['uyarı', `liveScene uygulanamadı: ${error}`]);
    return notes;
  }
  if (!(hasKey ?? getLiveConfig().apiKeys.length > 0)) {
    notes.push(['uyarı', 'liveScene: köprüde Gemini API anahtarı yok, canlı konuşma açılamaz. Konuşmayı yazıyla sür.']);
    return notes;
  }
  const npcId = typeof raw.npcId === 'string' && /^[\w-]{2,48}$/.test(raw.npcId.trim()) ? raw.npcId.trim() : '';
  // TTS'te bu NPC'ye bağlı ses varsa canlıda da aynı ses konuşsun
  if (!card.npc.voice) {
    const prof = voiceProfileFor(state, { type: 'npc', npcId: npcId || undefined, speaker: card.npc.name });
    if (prof?.voiceName) card.npc.voice = prof.voiceName;
  }
  const warnings = cardWarnings(card);
  if (warnings.length) notes.push(['uyarı', `liveScene kartında NPC'nin bilemeyeceği bilgi olabilir (kart Live'a gider): ${warnings.join(' · ')}`]);
  const dropped = (Array.isArray(raw.guards) ? raw.guards.length : 0) - card.guards.length;
  if (dropped > 0) notes.push(['uyarı', `liveScene: ${dropped} sır açılma koşulu (revealIf) olmadığı için karttan çıkarıldı.`]);
  state.liveSceneCard = card;
  state.liveScene = {
    id: crypto.randomBytes(5).toString('hex'),
    npcName: card.npc.name,
    ...(npcId ? { npcId } : {}),
    ...(card.npc.role ? { npcRole: card.npc.role } : {}),
    status: 'offered',
    maxMinutes: card.maxMinutes,
    offeredTurn: state.turnNumber || 0
  };
  return notes;
}

/** Host başlattı: kamuya açık alan canlıya geçer. */
export function markLiveSceneStarted(state, now = new Date()) {
  if (state.liveScene?.status !== 'offered') return false;
  state.liveScene = { ...state.liveScene, status: 'live', startedAt: now.toISOString() };
  return true;
}

// Köprü yeniden açıldığında ve yedek yüklendiğinde önceki WebSocket artık yoktur.
export function restoreLiveSceneOffer(state) {
  if (state.liveScene?.status !== 'live') return false;
  if (state.liveSceneCard) {
    const { startedAt, sessionId, ...offer } = state.liveScene;
    state.liveScene = { ...offer, id: crypto.randomBytes(5).toString('hex'), status: 'offered' };
  } else {
    clearScene(state);
  }
  return true;
}

/** Oturum bitti: sonuç GM paketine, oyunculara yalnız kısa bir akış notu. */
export function finishLiveScene(state, session) {
  const npcName = session.card.npc.name;
  const lines = session.lines.map((l) => ({ speaker: l.who === 'npc' ? npcName : (l.speaker || 'Oyuncu'), text: l.text }));
  const result = {
    id: state.liveScene.id,
    npcName,
    ...(state.liveScene?.npcId ? { npcId: state.liveScene.npcId } : {}),
    endReason: session.endReason || '',
    startedAt: session.startedAt,
    endedAt: session.endedAt,
    ...(session.outcome ? { npcSummary: session.outcome.ozet, npcEndReason: session.outcome.sebep } : {}),
    lines: lines.slice(-LIVE_RESULT_LINES),
    ...(lines.length > LIVE_RESULT_LINES ? { truncatedLines: lines.length - LIVE_RESULT_LINES } : {}),
    hint: RESULT_HINT
  };
  pushResult(state, result);
  clearScene(state);
  pushSystemFeed(state, 'CANLI KONUŞMA', lines.length
    ? `🎙️ ${npcName} ile canlı konuşma bitti (${lines.length} replik). Döküm bir sonraki GM paketine eklenecek.`
    : `🎙️ ${npcName} ile canlı konuşma kapandı.`);
  return result;
}

/** Tur gönderilirken başlatılmamış teklif düşer; GM'e bildirilir. */
export function dropOfferedLiveScene(state, reason = 'başlatılmadı') {
  if (state.liveScene?.status !== 'offered') return false;
  pushResult(state, {
    id: state.liveScene.id,
    npcName: state.liveScene.npcName,
    endReason: reason,
    lines: [],
    hint: 'Host canlı konuşmayı başlatmadan tur gönderildi. Konuşmayı yazıyla sür ya da gerekiyorsa yeniden liveScene yaz.'
  });
  clearScene(state);
  return true;
}

/** Masadaki karakter adları (NPC kimin konuştuğunu ayırt etsin diye). */
export function partyNames(state) {
  return Object.values(state.players || {}).map((p) => String(p?.name || '').trim()).filter(Boolean).slice(0, 8);
}
