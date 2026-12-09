// P2P durum eşitleme yardımcıları (Host ↔ oyuncu). Saf fonksiyonlar: hem tarayıcı hem testler kullanır.
//
// Akış (feed) oyun durumunun en büyük parçasıdır (~90 kayıt). Host her güncellemede akışın tamamını
// her oyuncuya ayrı ayrı yollarsa zayıf bir yükleme hattı tıkanır. Bunun yerine yalnızca son kayıtlar
// (+ bir "dayanak" kaydın id'si) gider; oyuncu bunu kendi elindeki akışla birleştirir. Dayanak bulunamazsa
// oyuncu tam eşitleme ister (mevcut sync_request yolu).

// Son N kayıt her seferinde yeniden gönderilir: TTS'in sonradan eklediği audioUrl gibi yerinde
// güncellemeler de böylece oyuncuya ulaşır.
export const FEED_PATCH_TAIL = 20;

/**
 * @param {object[]} feed  Host'un tam akışı
 * @returns {{ baseId: string|null, tail: object[], total: number }}
 */
export function buildFeedPatch(feed, tailSize = FEED_PATCH_TAIL) {
  const list = Array.isArray(feed) ? feed : [];
  if (list.length <= tailSize) return { baseId: null, tail: list, total: list.length };
  return { baseId: list[list.length - tailSize - 1]?.id ?? null, tail: list.slice(-tailSize), total: list.length };
}

/**
 * Oyuncunun akışına yamayı uygular.
 * @returns {object[]|null} birleşmiş akış; dayanak bulunamazsa null (tam eşitleme gerekir)
 */
export function applyFeedPatch(currentFeed, patch) {
  if (!patch || !Array.isArray(patch.tail)) return null;
  const total = Number.isInteger(patch.total) && patch.total >= 0 ? patch.total : null;
  if (patch.baseId == null) return patch.tail.slice();
  const cur = Array.isArray(currentFeed) ? currentFeed : [];
  const idx = cur.findIndex((e) => e?.id === patch.baseId);
  if (idx < 0) return null;
  const merged = [...cur.slice(0, idx + 1), ...patch.tail];
  return total != null && merged.length > total ? merged.slice(-total) : merged;
}

/**
 * Host'un oyunculara yolladığı state_sync mesajı. `full` ise akışın tamamı gider (ilk bağlantı, tam eşitleme isteği).
 */
export function buildStateSyncMessage(state, rev, { full = false, tailSize = FEED_PATCH_TAIL } = {}) {
  if (full || !state || !Array.isArray(state.feed) || state.feed.length <= tailSize) {
    return { type: 'state_sync', rev, state };
  }
  const { feed, ...rest } = state;
  return { type: 'state_sync', rev, state: rest, feedPatch: buildFeedPatch(feed, tailSize) };
}

/**
 * Bir oyuncuya gidecek state_sync: yalnız `hello` mesajında `caps.feedPatch` bildiren (yeni sürüm)
 * oyunculara yamalı; eski sayfayla bağlı oyunculara tam durum (yoksa akışları boşalır).
 */
export function stateSyncForPeer(prefs, state, rev) {
  return buildStateSyncMessage(state, rev, { full: !prefs?.feedPatch });
}

// ---------------- Hamle taslağı (kopma / yenileme koruması) ----------------
export const draftStorageKey = (playerId) => `yd_draft_${playerId}`;

/** Saklı taslak bu tura mı ait ve içi dolu mu? Değilse null (eski turun taslağı geri gelmez). */
export function draftForTurn(stored, turnNumber) {
  if (!stored || typeof stored !== 'object') return null;
  // v4.62: bölüm kapanırken yazılan (Hazır verilmemiş) taslak sonraki oturumun turunda da geri gelir
  const carried = stored.carry === true && Number(turnNumber) > Number(stored.turn);
  if (stored.turn !== turnNumber && !carried) return null;
  const text = typeof stored.text === 'string' ? stored.text : '';
  const speech = typeof stored.speech === 'string' ? stored.speech : '';
  const assistTarget = typeof stored.assistTarget === 'string' ? stored.assistTarget.trim() : '';
  const mapTargetId = !carried && typeof stored.mapTargetId === 'string' ? stored.mapTargetId.trim() : '';
  if (!text.trim() && !speech.trim() && !assistTarget && !mapTargetId) return null;
  const out = { text, speech, style: typeof stored.style === 'string' ? stored.style : '' };
  if (assistTarget) out.assistTarget = assistTarget;
  if (mapTargetId) out.mapTargetId = mapTargetId;
  if (carried) out.carried = true;
  return out;
}

/**
 * v4.62: Bölüm kapanırken yazı kutusundaki taslak taşınmak üzere işaretlenir (tur numarası kapanış cevabıyla
 * artınca kaybolmasın). Yalnız kapanış turuna (ya da sonrasına) ait, içi dolu taslak; değilse null.
 */
export function carryDraftAtClose(stored, closeTurn) {
  if (!stored || typeof stored !== 'object' || stored.carry === true) return null;
  if (!Number.isFinite(Number(stored.turn)) || Number(stored.turn) < Number(closeTurn)) return null;
  if (!draftForTurn(stored, stored.turn)) return null;
  return { ...stored, carry: true };
}

/** Saklı taslağın hamle metni; eski sürümlerin ayrı replik alanı varsa metnin sonuna 💬 "…" olarak eklenir. */
export function draftText(draft) {
  const text = String(draft?.text || '');
  const speech = String(draft?.speech || '').trim().replace(/["“”]/g, "'");
  if (!speech) return text;
  return `${text.trimEnd()}${text.trim() ? ' ' : ''}💬 "${speech}"`;
}

/**
 * 💬 Replik düğmesi: imlecin olduğu yere 💬 "" ekler, imleci tırnakların arasına koyar.
 * Seçili metin varsa onu tırnağın içine alır. Dönüş: { text, caret }.
 */
export function insertSpeechMarker(text, start = String(text ?? '').length, end = start) {
  const src = String(text ?? '');
  const s = Math.max(0, Math.min(start, src.length));
  const e = Math.max(s, Math.min(end, src.length));
  const before = src.slice(0, s);
  const after = src.slice(e);
  const inner = src.slice(s, e).replace(/["“”]/g, "'");
  const lead = before && !/\s$/.test(before) ? ' ' : '';
  const trail = after && !/^\s/.test(after) ? ' ' : '';
  const marker = `${lead}💬 "${inner}"`;
  return { text: `${before}${marker}${trail}${after}`, caret: before.length + marker.length - 1 };
}

/**
 * Bağlantı yokken basılan "Hazır" ne olacak? Yeniden bağlanınca:
 *  'send'  → aynı tur hâlâ oynanıyor, Host'ta henüz hazır değilsin: gönder
 *  'done'  → Host zaten hazır görüyor: bir şey yapma
 *  'drop'  → tur ilerledi ya da faz değişti: iptal et
 */
export function pendingReadyAction(pending, state, playerId) {
  if (!pending || !state) return 'drop';
  if (state.turnNumber !== pending.turn || state.phase !== 'playing') return 'drop';
  const me = state.players?.[playerId];
  if (!me || me.alive === false) return 'drop';
  return me.ready ? 'done' : 'send';
}

// ---------------- Zayıf bağlantı: yükleme bütçesi ----------------
// Host'un medya (görsel/ses) gönderimini saniyede `bytesPerSec` ile sınırlayan token kovası.
// Kontrol mesajları (durum, zar, ping) bu sınıra takılmaz.
export function createUploadBudget(bytesPerSec, now = () => Date.now()) {
  let tokens = bytesPerSec;
  let last = now();
  return {
    /** `bytes` gönderebilmek için beklenmesi gereken ms (0 = hemen). Bütçeyi düşer. */
    take(bytes) {
      const t = now();
      tokens = Math.min(bytesPerSec, tokens + ((t - last) / 1000) * bytesPerSec);
      last = t;
      tokens -= bytes;
      return tokens >= 0 ? 0 : Math.ceil((-tokens / bytesPerSec) * 1000);
    }
  };
}

/**
 * Köprü public_state'i her yazışında artan bir `stateSeq` basar. Host durumu birden çok yoldan alır (SSE ve kendi
 * isteklerinin HTTP cevapları); yavaş bir cevap daha yeni bir durumdan sonra gelirse masayı bir tur geri sarar.
 * Eski damgalı durum yok sayılır. Damgası olmayan durum (eski kayıt, önizleme) her zaman kabul edilir.
 */
export function isStaleState(incoming, current) {
  const next = Number(incoming?.stateSeq);
  const have = Number(current?.stateSeq);
  return next > 0 && have > 0 && next < have;
}
