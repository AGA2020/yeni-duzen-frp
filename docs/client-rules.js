// Oyuncu tarayıcısının Host'tan gelen mesajlara verdiği kararlar (v4.52).
// Yenileyince durumun gelmemesi, eski durumun yenisinin üstüne yazılması, kaybolan zar sonucu ya da
// yarım kalan ses dosyası gibi oyun gecesi hatalarının çoğu burada doğar. Bu modül saf fonksiyonlardan
// oluşur; DOM'a, `app` durumuna, sese ve ağa dokunmaz. Böylece Node'da tarayıcı açmadan test edilir
// (tests/client-rules.test.mjs). Ekrana çizme ve yan etkiler session.js'te kalır.
import { applyFeedPatch } from './sync.js';
import { willpowerTierInfo } from './items.js';
import { findSyncedVnPageIndex, splitTextIntoVnPages } from './audio.js';
import { PRIMARY_MEDIA_AGENT, mediaAgentFamily } from './media-routing.js';

export const HOST_SILENCE_MS = 20000; // Host'tan bu kadar süre ses gelmezse bağlantı ölü sayılır
export const CLIENT_RETRY_DELAYS = [1000, 2000, 4000, 7000, 10000];
export const CLIENT_FIRST_JOIN_TRIES = 3; // yanlış oda kodu sonsuza dek dönmesin

/**
 * 'state_sync' mesajı: uygulanacak tam durum ya da yeniden eşitleme isteği.
 * Akış yaması (feedPatch) elimizdeki akışa oturmazsa durum uygulanmaz, tam durum istenir.
 * → { resync: true } | { state, kind: 'patched' | 'full', rev: yeni lastStateRev }
 */
export function planStateSync(msg, currentState, lastStateRev = 0) {
  if (!msg?.state) return null;
  let state = msg.state;
  let kind = 'full';
  if (msg.feedPatch) {
    const merged = currentState ? applyFeedPatch(currentState.feed, msg.feedPatch) : null;
    if (!merged) return { resync: true };
    state = { ...msg.state, feed: merged };
    kind = 'patched';
  }
  const rev = typeof msg.rev === 'number' ? Math.max(lastStateRev || 0, msg.rev) : (lastStateRev || 0);
  return { state, kind, rev };
}

/** 5 sn'lik 'ping': Host sürüm, evre ya da tur olarak öndeyse tam durum istenir. */
export function pingNeedsResync(msg, state, lastStateRev = 0) {
  if (!msg) return false;
  if (typeof msg.rev === 'number' && msg.rev > (lastStateRev || 0)) return true;
  if (!state) return false;
  if (msg.phase && msg.phase !== state.phase) return true;
  return typeof msg.turn === 'number' && msg.turn !== (state.turnNumber ?? 0);
}

/** 'typing_sync': yalnız metin kimlikler. */
export function cleanTypingIds(ids) {
  return Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : null;
}

/**
 * 'audio_cue' (Host anlatıcı sesini başlat dedi): 'skip' | 'play' | 'late'.
 * 'late': dosyanın son parçası henüz inmedi; inince hemen çalınır.
 */
export function audioCueDecision(msg, { ttsEnabled = true, introOpen = false, alreadyPlayed = false, playable = false } = {}) {
  if (!msg?.entryId || !msg?.url) return 'skip';
  if (!ttsEnabled || introOpen || alreadyPlayed) return 'skip';
  return playable ? 'play' : 'late';
}

/**
 * v5.0: Sağ panelde İnisiyatif ("⚡ SIRA") sekmesi geçişi (saf).
 * Çatışma açılınca mevcut sekmeyi kaydedip "initiative" sekmesine geçer;
 * çatışma bitince kullanıcı hâlâ "initiative" sekmesindeyse önceki sekmeye döner.
 */
export function nextTabForInitiative({ hasInitiative = false, wasActive = false, activeTab = 'whispers', savedTab = null, hasUnits = false } = {}) {
  const validSaved = savedTab && savedTab !== 'initiative' && (savedTab !== 'units' || hasUnits) ? savedTab : 'whispers';
  if (hasInitiative) {
    if (!wasActive) {
      const remembered = activeTab && activeTab !== 'initiative' ? activeTab : validSaved;
      return { switchTo: 'initiative', savedTab: remembered };
    }
    return { switchTo: null, savedTab };
  }
  if (activeTab === 'initiative') {
    return { switchTo: validSaved, savedTab: null };
  }
  return { switchTo: null, savedTab: null };
}

/**
 * v4.54 / v5.0: Anlatıcı sesi şu an kendiliğinden çalabilir mi? Toplanma lobisi, intro, lobi ekranı
 * ya da aktif canlı NPC konuşması açıkken anlatıcı sesi üstüne binmez.
 */
export function narrationBlocked({ gatheringActive = false, introOpen = false, lobbyOpen = false, liveActive = false } = {}) {
  return Boolean(gatheringActive || introOpen || lobbyOpen || liveActive);
}

/** v4.54: Host devam eden oturumu açarken akıştaki eski seslerin kimlikleri (yeniden çalınmasınlar). */
export function alreadyHeardAudioIds(feed) {
  return (Array.isArray(feed) ? feed : []).filter((e) => e?.audioUrl && e.id).map((e) => e.id);
}

/** 'media_chunk' mesajı geçerli mi (anahtar, tamsayı sıra, pozitif toplam, sıra aralıkta). */
export function isValidMediaChunk(msg) {
  return Boolean(msg?.key) && Number.isInteger(msg.idx) && Number.isInteger(msg.total)
    && msg.total > 0 && msg.idx >= 0 && msg.idx < msg.total;
}

/**
 * Parça parça gelen medya dosyasını biriktirir (chunks: Map(key → giriş), yerinde güncellenir).
 * Aynı parça iki kez gelirse bir kez sayılır; toplam değişirse (Host dosyayı yeniden gönderdi) baştan başlar.
 * Tamamlanınca giriş Map'ten çıkarılır ve { complete: true, parts, mime } döner.
 */
export function addMediaChunk(chunks, msg) {
  if (!isValidMediaChunk(msg)) return { complete: false, ignored: true };
  let entry = chunks.get(msg.key);
  if (!entry || entry.total !== msg.total) {
    entry = { total: msg.total, mime: msg.mime || '', parts: new Array(msg.total), received: 0 };
    chunks.set(msg.key, entry);
  }
  if (entry.parts[msg.idx] === undefined) {
    entry.parts[msg.idx] = msg.data;
    entry.received += 1;
  }
  if (entry.received < entry.total) return { complete: false, received: entry.received, total: entry.total };
  chunks.delete(msg.key);
  return { complete: true, parts: entry.parts, mime: entry.mime };
}

/** Bekleyen tur gönderimi yeni durumda hâlâ bekliyor mu? Host aldıysa ya da tur/evre değiştiyse düşer. */
export function turnSubmissionStillPending(submission, newState) {
  if (!submission) return false;
  if (!newState) return true;
  if (newState.turnSubmissions?.[submission.id]) return false;
  if (newState.phase !== submission.phase) return false;
  if ((newState.turnNumber || 0) !== submission.turnNumber) return false;
  return (newState.turnSubmissionEpoch ?? null) === submission.epoch;
}

/**
 * Okuma sırası (anlatı bloğu imleci). İlk durumda ya da imleç yoksa son bloğa gider; yeni tur geldiyse
 * yeni turun İLK bloğuna atlar (oyuncu sırayla okusun); bloklar azaldıysa sona çekilir.
 */
export function nextVnIndex({ isFirstSnapshot, vnIndex, prevStoryCount, newStoryCount }) {
  const last = Math.max(0, newStoryCount - 1);
  if (isFirstSnapshot || vnIndex < 0) return last;
  if (newStoryCount > prevStoryCount) return prevStoryCount;
  return vnIndex >= newStoryCount ? last : vnIndex;
}

/**
 * Tek seferlik efektler (ses efekti, dosya güncellemesi, kritik zar). Her biri yalnız bir kez gösterilir.
 * İlk durumda hiçbiri oynatılmaz, yalnız "görüldü" sayılır (sayfayı yenileyen eski efekti yeniden görmesin).
 * seen: { sfx: Set, codex: Set, crit: Set } — yalnız okunur; işaretlemeyi çağıran yapar.
 * → { markSeen: { sfx?, codex?, crit? } (id), fire: { sfx?, codex?, crit? } (oynatılacak kayıt) }
 */
export function freshOneShots(newState, seen, isFirstSnapshot) {
  const markSeen = {};
  const fire = {};
  const slots = [
    ['sfx', newState?.lastSfx, (e) => Boolean(e.cue)],
    ['codex', newState?.lastCodexUnlock, () => true],
    ['crit', newState?.lastCritRoll, () => true]
  ];
  for (const [slot, entry, playable] of slots) {
    if (!entry?.id || seen?.[slot]?.has(entry.id)) continue;
    if (isFirstSnapshot) {
      markSeen[slot] = entry.id;
    } else if (playable(entry)) {
      markSeen[slot] = entry.id;
      fire[slot] = entry;
    }
  }
  return { markSeen, fire };
}

/**
 * v4.60: tur GM'e gidince bir kez "📡 GM'e iletildi" sesi + parlaması. Lobiden geçişte, ilk durumda ve
 * aynı turun yeniden denemesinde (gm_thinking → playing → gm_thinking) tekrar çalmaz.
 */
export function shouldCueTurnSent(prevPhase, newState, lastCuedTurn) {
  if (!newState || newState.phase !== 'gm_thinking') return false;
  if (!prevPhase || prevPhase === 'gm_thinking' || prevPhase === 'lobby') return false;
  // v4.61: oturum kapanışı GM'e gidince telsiz sesi çalmaz (o an "Bölüm kapanıyor" ekranı açılır)
  if (newState.sessionClosing || newState.sessionClosed || newState.openingMapPending) return false;
  return (Number(newState.turnNumber) || 0) !== lastCuedTurn;
}

/** v4.61: Bölüm numarası — `state.chapter` yoksa tehdit etiketinden, özet ya da sahne başlığından ("BÖLÜM 2"). */
export function chapterNumberOf(state) {
  let minimum = state?.chapterThreeOpening?.startedAt ? 3 : 0;
  if (Number.isInteger(state?.chapterFourStartedTurn)) minimum = 4;
  const direct = Number(state?.chapter);
  if (Number.isInteger(direct) && direct > 0) return Math.max(minimum, direct);
  for (const text of [state?.sector?.threatLabel, state?.recap?.title, state?.scene?.title, state?.scene?.subtitle]) {
    const m = /B[ÖO]L[ÜU]M\s*(\d{1,3})/i.exec(String(text || ''));
    if (m) return Math.max(minimum, Number(m[1]));
  }
  return minimum || null;
}

export function resumedIntroMode(state) {
  if ((state?.turnNumber || 0) <= 1) return 'intro_ch1';
  if (state?.sessionClosed && chapterNumberOf(state) === 3) return 'intro_ch4';
  return 'recap_ch2';
}

/**
 * v4.61: Bölüm kapandığı an (kapanış cevabı uygulandı) herkeste oynayan jeneriğin içeriği; başka her durumda null.
 * Sayfa yeni açıldıysa (önceki durum yok) jenerik kendiliğinden oynamaz. Satırlar kapanış cevabının anlatı/NPC
 * satırlarıdır (`sessionClosed.feedIds`); yoksa o turun son anlatı satırları.
 */
export function creditsPlan(prevState, newState) {
  const closed = newState?.sessionClosed;
  if (!prevState || !closed || prevState.sessionClosed) return null;
  const feed = Array.isArray(newState.feed) ? newState.feed : [];
  const ids = Array.isArray(closed.feedIds) ? closed.feedIds : [];
  let entries = ids.length ? ids.map((id) => feed.find((e) => e?.id === id)).filter(Boolean) : [];
  if (!entries.length) {
    entries = feed.filter((e) => (e?.type === 'narration' || e?.type === 'npc') && e.turn === closed.turn).slice(-4);
  }
  const lines = entries.flatMap((entry) => {
    const text = String(entry.text || '').trim();
    if (!text) return [];
    const pages = entry.type === 'narration' ? splitTextIntoVnPages(text, 160) : [{ text, startFrac: 0, endFrac: 1 }];
    const speaker = entry.type === 'npc' ? String(entry.speaker || '').slice(0, 48) : '';
    return pages.map((page) => ({ ...page, parentId: entry.id ?? null, speaker }));
  });
  const recap = newState.recap?.summary?.trim() ? { title: String(newState.recap.title || 'Önceki Bölümde'), summary: newState.recap.summary.trim() } : null;
  return { key: String(closed.at || closed.turn || ''), chapter: chapterNumberOf(newState), lines, recap };
}

/** v4.61: Altyazı satırının ekranda kalma süresi (okuma hızı ~16 harf/sn; 4–14 sn). */
export function creditLineMs(text) {
  return Math.round(Math.max(4000, Math.min(14000, String(text || '').length * 62)));
}

/** v4.92: Jenerik, kapanış sahnesinin sesi gelmediyse en çok bu kadar bekler (köprüde ses kapalı olabilir). */
export const CREDITS_AUDIO_WAIT_MS = 15000;

/**
 * v4.92: Jenerikte altyazı satırı ne yapsın? Kapanış sahnesi sesli okunurken altyazı süreyle değil sesle
 * ilerler (6 Aralık: satırlar 14 sn'de geçiyor, karne ses bitmeden geliyordu).
 * - Kapanışın sesi çalıyorsa: zaman damgasından (audioCues) ve paragraf içindeki konumdan okunan sayfayı bul.
 * - Ses henüz gelmediyse (seslendirme açık, jenerik başlayalı CREDITS_AUDIO_WAIT_MS dolmadı): bekle.
 * - Ses bitti / durduruldu / hiç yok: satır kendi süresini doldurunca geç.
 * @returns {{ action: 'wait' } | { action: 'advance' } | { action: 'jump', index: number }}
 */
export function creditsLineAction({ lines = [], lineIndex = 0, narration = null, heard = false, ttsOn = false, stepElapsedMs = 0, stepMs = 0, waitedMs = 0 } = {}) {
  if (narration) {
    const ids = new Set(lines.map((line) => line.parentId));
    const cues = Array.isArray(narration.cues) ? narration.cues.filter((cue) => cue?.entryId != null && ids.has(cue.entryId)) : [];
    if (cues.length) {
      const at = findSyncedVnPageIndex(lines, { audioCues: cues }, narration.curSec);
      return at > lineIndex ? { action: 'jump', index: at } : { action: 'wait' };
    }
    // Zaman damgası yoksa (eski ses) altyazı süresiyle ilerler ama ses bitmeden son satırdan çıkmaz.
    if (narration.entryId != null && ids.has(narration.entryId)) {
      return stepElapsedMs >= stepMs && lineIndex < lines.length - 1 ? { action: 'advance' } : { action: 'wait' };
    }
  }
  if (stepElapsedMs < stepMs) return { action: 'wait' };
  if (!heard && ttsOn && waitedMs < CREDITS_AUDIO_WAIT_MS) return { action: 'wait' };
  return { action: 'advance' };
}

/** GM düşünürken yeni anlatı geldiyse "sıra sende" sesi çalar. */
export function shouldNotifyTurn(prevPhase, prevFeedLen, newState) {
  const len = (newState?.feed || []).length;
  // v4.55: kapanış sahnesi yeni tur değildir; "sıra sende" sesi bölüm bitti hissini bozuyordu
  if (newState?.sessionClosed) return false;
  return len > (prevFeedLen || 0) && prevPhase === 'gm_thinking' && newState?.phase !== 'gm_thinking';
}

/**
 * v4.55: Geçen oturumdan taşınan hamle yazı kutusuna konmalı mı? Bölüm açık, oyuncu hazır değil,
 * kutu boş ve bu taşıma daha önce uygulanmadıysa metni döndürür; yoksa null.
 */
export function carriedDraftFor(state, playerId, { inputValue = '', appliedKey = '' } = {}) {
  if (!state || state.sessionClosed) return null;
  const text = state.carriedDrafts?.[playerId];
  if (typeof text !== 'string' || !text.trim()) return null;
  if (state.players?.[playerId]?.ready || String(inputValue).trim()) return null;
  if (appliedKey === `${state.turnNumber ?? 0}:${text}`) return null;
  return text;
}

/** v4.55: Bitir'e basmadan önce hamlesi kaybolabilecek oyuncular (yazıyor, ya da yazıp Hazır vermiş). */
export function playersWithPendingActions(players, typingIds = []) {
  const typing = new Set(typingIds);
  return Object.entries(players || {})
    .filter(([id, p]) => p && p.alive !== false && (typing.has(id) || (typeof p.draftAction === 'string' && p.draftAction.trim())))
    .map(([id, p]) => p.name || id);
}

/**
 * Oyuncu zar atarken (spinner dönüyor) yeni durum geldi: zar çözüldüyse sonucu göster ('finish'),
 * zar artık beklenmiyorsa spinner'ı durdur ('stop'), yoksa beklemeye devam (null).
 */
export function rollSpinResolution(newState, rollingRollId) {
  const pending = (newState?.pendingRolls || []).find((r) => r.id === rollingRollId);
  if (pending?.resolved && pending.result) return { action: 'finish', roll: pending.result };
  if (newState?.phase !== 'awaiting_roll' || !pending) return { action: 'stop' };
  return null;
}

/**
 * Bağlantı koptu, n. deneme: ilk girişte birkaç denemeden sonra vazgeç (yanlış kod / Host kapalı);
 * bir kez girmiş oyuncu için artan aralıklarla sonsuza dek dene.
 */
export function retryPlan(attempt, everConnected) {
  if (!everConnected && attempt > CLIENT_FIRST_JOIN_TRIES) return { giveUp: true };
  const delay = CLIENT_RETRY_DELAYS[Math.min(Math.max(attempt, 1) - 1, CLIENT_RETRY_DELAYS.length - 1)];
  return { giveUp: false, delay };
}

/** Host sessiz kaldı mı (uyku, ağ değişimi, çökme: kapanmadan kaybolan bağlantı)? */
export function hostSilent(now, lastHostMsgAt) {
  return now - (lastHostMsgAt || 0) > HOST_SILENCE_MS;
}

/** Host'tan gelen 'gathering_sync' mesajını temizler: aktiflik, bağlılar ve hazırlar. */
export function cleanGatheringPayload(msg) {
  const onlyStrings = (arr) => (Array.isArray(arr) ? arr.filter((x) => typeof x === 'string' && x) : []);
  const onlineIds = onlyStrings(msg?.onlineIds);
  const onlineSet = new Set(onlineIds);
  const readyIds = onlyStrings(msg?.readyIds).filter((id) => onlineSet.has(id));
  return {
    active: Boolean(msg?.active),
    onlineIds,
    readyIds
  };
}

/**
 * v4.66: Görsel kotası doldu → yalnız Host'ta kalıcı uyarı (4 Aralık: kota 22:53'te doldu, beş NPC portresiz kaldı).
 * Döner: { text, copy } (copy: yedek Görsel Ajanına söylenecek söz) ya da null.
 */
export function mediaQuotaNotice(mq) {
  const agents = Array.isArray(mq?.agents) ? mq.agents.filter(Boolean) : [];
  if (!agents.length) return null;
  const until = Date.parse(mq.until);
  const at = Number.isFinite(until) ? new Date(until).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : '';
  const held = Number(mq.held) || 0;
  const families = agents.map(mediaAgentFamily);
  const primaryLimited = families.includes(PRIMARY_MEDIA_AGENT);
  const codexLimited = families.includes('codex');
  const next = primaryLimited ? (codexLimited ? null : 'codex') : PRIMARY_MEDIA_AGENT;
  const direction = next === 'codex' ? 'Codex’te yedek Görsel Ajanı başlat.'
    : next === PRIMARY_MEDIA_AGENT ? 'Birincil Görsel Ajanını Antigravity’de kontrol et.'
      : 'İki görsel hattı da dolu; oyun eldeki görsellerle devam edebilir.';
  return {
    text: `🖼️ Görsel kotası doldu (${agents.join(', ')})${held ? ` · ${held} görsel bekliyor` : ''}${at ? ` · ${at}'e kadar` : ''}. ${direction}`,
    copy: next ? `GORSEL_AJAN_PROTOKOLU.md'yi oku ve Görsel Ajanı ol. Bütün komutlarda --agent ${next} kullan.` : null
  };
}

/**
 * v4.77: Hiçbir Görsel Ajanı işleri almıyor (sohbet açık değil ya da sessizce durdu) → yalnız Host'ta uyarı.
 * Döner: { text, copy } ya da null.
 */
export function mediaIdleNotice(mi) {
  const n = Number(mi?.jobs) || 0;
  if (!n) return null;
  return {
    text: `🖼️ Görsel Ajanı bağlı değil: ${n} görsel ${Math.max(3, Number(mi.oldestMin) || 0)} dakikadır bekliyor. Önce Antigravity Görsel Ajanını çalıştır; bekleme tek başına kota dolduğu anlamına gelmez.`,
    copy: "GORSEL_AJAN_PROTOKOLU.md'yi oku ve Görsel Ajanı ol. Bütün komutlarda --agent antigravity kullan."
  };
}

/**
 * v4.68: Portrede irade kademesinin izi (4 Aralık incelemesi 21): sayı düşünce yüz de değişsin.
 * TEREDDÜT amber çerçeve · SARSILMIŞ kırmızı çerçeve, soluk renk, ara ara titreme · ÇÖKÜŞ gri, kırmızı nabız.
 * Döner: { cls, title } — KARARLI ya da ölü oyuncuda cls boş.
 */
export function willpowerPortraitTrace(player) {
  if (!player || player.alive === false) return { cls: '', title: '' };
  const wp = player.willpower ?? 10;
  const { tier, tip } = willpowerTierInfo(wp);
  const cls = { 'TEREDDÜT': 'wp-tereddut', 'SARSILMIŞ': 'wp-sarsilmis', 'ÇÖKÜŞ': 'wp-cokus' }[tier] || '';
  return { cls, title: cls ? `İrade ${Math.max(0, Math.round(Number(wp) || 0))}/10 · ${tier}: ${tip}` : '' };
}

/**
 * v4.70: Masa sınırları (4 Aralık incelemesi 14). Host belirler, GM her tur görür.
 * romance: acik (sahnede, ayrıntısız) · kapali_kapi (varsayılan: kapı kapanır, sahne kesilir) · yok (romantik ilerleme yok)
 * lines: masanın kesin sınırları, serbest metin (ör. "çocuğa şiddet yok").
 */
export const TABLE_ROMANCE = {
  acik: { label: 'Açık', desc: 'Flört ve yakınlık sahnede oynanır; cinsel ayrıntı yine yok.' },
  kapali_kapi: { label: 'Kapalı kapı', desc: 'Flört serbest; yakınlaşınca kapı kapanır, sahne başka ana kesilir.' },
  yok: { label: 'Yok', desc: 'Romantik ilerleme yok; NPC’ler flörtü nazikçe geri çevirir, bağ dostluk ya da güven olarak kalır.' }
};
export const DEFAULT_TABLE_ROMANCE = 'kapali_kapi';
/**
 * v4.76: Masanın sabit kuralı (Host isteği, ayar değil): her pakette GM'e gider, Host değiştiremez.
 * Romantik seçenekler açık kalır; yalnız erkek–erkek romantik/cinsel yakınlık hiç yazılmaz.
 */
export const TABLE_FIXED_ROMANCE_RULE = 'Sabit kural: romantik ya da cinsel yakınlık yalnızca erkek–kadın ya da kadın–kadın arasında olabilir; erkek–erkek arasında asla yok (NPC’ler dahil: flört, ima, kıskançlık ya da aşk üçgeni de yok). Erkekler arasındaki bağ yoldaşlık, kardeşlik ve güven olarak yazılır; kamptaki ikili sahne de böyle oynanır.';

export function cleanTableLimits(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const romance = Object.prototype.hasOwnProperty.call(TABLE_ROMANCE, r.romance) ? r.romance : DEFAULT_TABLE_ROMANCE;
  const lines = String(r.lines ?? '').replace(/[\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 240);
  return lines ? { romance, lines } : { romance };
}

/** GM paketi için: { romance, lines?, hint } */
export function tableLimitsForGm(raw) {
  const t = cleanTableLimits(raw);
  const hint = `Romantizm: ${TABLE_ROMANCE[t.romance].label} — ${TABLE_ROMANCE[t.romance].desc} ${TABLE_FIXED_ROMANCE_RULE}${t.lines ? ` Kesin sınırlar: ${t.lines}. Bunlara hiçbir NPC, olay ya da anlatı dokunmaz.` : ''}`;
  return { ...t, hint };
}

/** A background or title can arrive before there is a scene layout to view. */
export function hasOpeningMap(map) {
  const placed = (entry) => Number.isFinite(entry?.x) && Number.isFinite(entry?.y);
  return Boolean(placed(map?.roof) || (Array.isArray(map?.props) && map.props.some(placed))
    || (Array.isArray(map?.zones) && map.zones.some(placed))
    || (Array.isArray(map?.tokens) && map.tokens.some((token) =>
      placed(token) && !token.hidden && !(map.fog && token.side === 'enemy'))));
}

export function openingMapReady(state) {
  return !state?.openingMapPending && hasOpeningMap(state?.tacticalMap)
    && (state.tacticalMapScene === undefined || state.tacticalMapScene === (state.scene?.title || null));
}

// A late guest download may finish after the recap was replaced.
export function canPlayRequestedAudio(id, url, currentRecapUrl) {
  return id !== '__recap__' || Boolean(url && url === currentRecapUrl);
}
