// Host'un oyunculardan gelen P2P mesajlarına uyguladığı kurallar (v4.51).
// Oyuncu tarayıcısına güvenilmez: Host her mesajı burada denetler, temizler ya da reddeder.
// Bu modül saf fonksiyonlardan oluşur; DOM'a, `app` durumuna ve ağa dokunmaz. Böylece Node'da
// tarayıcı açmadan test edilir (tests/host-rules.test.mjs). Ağ ve durum işi host.js'te kalır.
import { cleanAssistTarget, cleanMoveIntent, isUsable, itemRule } from './items.js';

// Siper kuralının tarayıcı kopyası; köprüdeki asıl kural bridge/server/rules.mjs (test ikisini karşılaştırır)
export const VALID_COVERS = ['open', 'half', 'full'];
export const COVER_RANK = { open: 0, half: 1, full: 2 };

export function sceneCoverMax(state) {
  const c = state?.scene?.coverAvailable;
  if (c === 'none') return 'open';
  return VALID_COVERS.includes(c) ? c : 'half';
}

export const PLAYER_ID_RE = /^p_[a-z0-9]{4,16}$/;
export const MIN_PLAYER_SECRET = 16;
export const DRAFT_ACTION_MAX = 1200;

/**
 * 'hello' el sıkışması: bağlantı tam bir oyuncu kimliğine bağlanabilir mi?
 * knownSecret: Host'un bu kimlik için daha önce kaydettiği gizli anahtar (yoksa ilk kez geliyor).
 * Hata metni döndürür; kabul edilirse null.
 */
export function verifyHello(msg, { hostPlayerId = null, knownSecret = null } = {}) {
  const playerId = typeof msg?.playerId === 'string' ? msg.playerId : '';
  const secret = typeof msg?.secret === 'string' ? msg.secret : '';
  if (!PLAYER_ID_RE.test(playerId) || secret.length < MIN_PLAYER_SECRET) return 'Geçersiz oyuncu kimliği.';
  if (hostPlayerId && playerId === hostPlayerId) return 'Bu kimlik Host oyuncusuna ait.';
  if (knownSecret && knownSecret !== secret) {
    return 'Bu oyuncu kimliği başka bir cihaza kayıtlı. Kendi tarayıcından bağlan.';
  }
  return null;
}

/**
 * Herkes hazırsa köprüye gidecek tur hamleleri; tur henüz gönderilmemeliyse null.
 * Ölüler pakete girmez; AFK oyuncu hazır beklenmez, pasif hamleyle girer ve niyetleri taşınmaz.
 */
export function buildTurnActions(players) {
  const alive = Object.values(players || {}).filter((p) => p && p.alive !== false);
  const active = alive.filter((p) => !p.afk);
  if (!active.length || !active.every((p) => p.ready)) return null;
  return alive.map((p) => {
    const move = p.afk ? null : cleanMoveIntent(p.moveIntent);
    const assist = p.afk ? null : cleanAssistTarget(p.assistTarget, p.id, players);
    return {
      playerId: p.id,
      playerName: p.name,
      cover: p.cover,
      coverIntent: p.afk ? null : (p.coverIntent ?? null),
      ...(move ? { moveIntent: move } : {}),
      ...(assist ? { assistTarget: assist } : {}),
      text: p.afk
        ? '(AFK — geçici olarak pasif, grubu takip ediyor)'
        : (p.draftAction || '(Pozisyonunu koruyor / bekliyor)')
    };
  });
}

/** Siper niyeti: sahnenin sunduğu en iyi siperi aşamaz; zaten bulunduğu siper "yerinde kal" (null) olur. */
export function cleanCoverIntent(player, intent, state) {
  if (!VALID_COVERS.includes(intent)) return null;
  if (COVER_RANK[intent] > COVER_RANK[sceneCoverMax(state)]) return null;
  return intent === (player?.cover || 'open') ? null : intent;
}

/** Tur başına sıraya alınan tek eşya kullanımı; köprü turu işlerken uygular. Geçersizse null. */
export function cleanPendingUse(player, itemId, targetId, players) {
  if (!player || !itemId) return null;
  if (player.alive === false || (player.hp ?? 1) <= 0) return null;
  const item = (player.inventory || []).find((i) => i.id === itemId);
  if (!item || !isUsable(item)) return null;
  const rule = itemRule(item);
  const tid = targetId || player.id;
  if (tid !== player.id) {
    if (rule.target !== 'any') return null;
    const target = players?.[tid];
    if (!target || target.alive === false) return null;
    if ((target.hp ?? 1) <= 0 && !rule.revive) return null;
  }
  return { itemId, targetId: tid };
}

/** Oyuncunun 'player_ready' mesajından yalnızca izin verilen alanlar; hazır bayrağı ve hamle metni sınırlı. */
export function readyUpdate(player, msg, state) {
  const out = {
    ready: Boolean(msg?.ready),
    draftAction: String(msg?.draftAction || '').slice(0, DRAFT_ACTION_MAX)
  };
  if (msg && 'coverIntent' in msg) out.coverIntent = cleanCoverIntent(player, msg.coverIntent, state);
  if (msg && 'moveIntent' in msg) out.moveIntent = cleanMoveIntent(msg.moveIntent);
  if (msg && 'assistTarget' in msg) out.assistTarget = cleanAssistTarget(msg.assistTarget, player?.id, state?.players);
  return out;
}

/** Harita işareti: mod, hedef ve etiket sınırlanır; gönderen her zaman bağlantının doğrulanmış oyuncusudur. */
export function cleanMapPing(msg, playerId, player, { now = Date.now(), rand = Math.random } = {}) {
  if (!player) return null;
  const targetId = String(msg?.targetId || '').slice(0, 64);
  if (!targetId) return null;
  return {
    id: `mp_${now}_${rand().toString(36).slice(2, 6)}`,
    mode: ['tactical', 'local', 'world'].includes(msg.mode) ? msg.mode : 'local',
    targetId,
    label: String(msg.label || targetId).slice(0, 80),
    byId: playerId,
    byName: player.name || playerId
  };
}
