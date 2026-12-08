// Yazım Yardımı — GM'in "Planla → Yaz → Denetle" döngüsü için köprü tarafı hafıza ve denetim.
// Saf fonksiyonlar: durum (state.writingMemory) dışarıdan verilir, burada dosya/ağ erişimi yoktur.
// Hepsi sezgiseldir: GM'e yalnızca ipucu ve "üslup" notu üretir, oyun durumunu asla değiştirmez.
import { isFirearmRoll } from '../docs/combat-rolls.js';
import { repeatedNpcDirection } from './npc-dialogue.mjs';

const HISTORY_LIMIT = 6;      // oyuncu başına tutulan son hamle sayısı
const HABIT_WINDOW = 4;       // alışkanlık için bakılan son hamle sayısı
const HABIT_MIN_COUNT = 3;    // pencerede en az bu kadar aynı tür hamle
const HABIT_COOLDOWN = 4;     // aynı alışkanlık en erken bu kadar tur sonra tekrar önerilir
const QUIET_AFTER = 2;        // bu kadar GM turu boyunca adı geçmeyen oyuncu "sessiz" sayılır
const OPENINGS_LIMIT = 4;
const LONG_REPLY_CHARS = 2600;
const WALL_PARAGRAPH_CHARS = 600;
const PRE_ROLL_NARRATION_CHARS = 750;
const EXCLAMATION_MIN_COUNT = 4;
const EXCLAMATION_MAX_RATIO = 0.35;
const CLICHE_WINDOW_TURNS = 2;
const MOMENTS_LIMIT = 24;     // anı bankasında tutulan en fazla anı
const CALLBACK_MIN_AGE = 3;   // anı en erken bu kadar tur sonra geri çağrılır
// v4.61: 4 Aralık'ta 42 öneriden 3'ü kullanıldı (%7) → tur başına 1, en erken 3 turda bir, çatışmada yok;
// iki kez önerilip kullanılmayan anı emekli olur; bu turda hamle yapan oyuncunun anısı öne geçer.
const CALLBACKS_PER_TURN = 1;
const CALLBACK_GAP = 3;
const CALLBACK_MAX_OFFERS = 2;
const TEMPO_STALL_TURNS = 4;  // sahne bu kadar turdur ilerlemiyorsa tempo uyarısı
const TEMPO_REPEAT = 3;       // uyarı sürerse en erken bu kadar turda bir tekrarlanır
const RECAP_MIN_MOMENTS = 3;  // özet taslağı için son özetten beri gereken anı sayısı
const RECAP_MIN_TURNS = 6;    // ve geçmesi gereken tur sayısı
const RECAP_REPEAT = 4;
const NPC_LINES_KEPT = 3;       // NPC başına saklanan son replik
export const NPC_LINE_LIMIT = 180;
const NPC_VOICE_WINDOW = 6;     // son bu kadar turda konuşan NPC'ler pakete girer
const NPC_VOICES_MAX = 3;       // pakette en fazla bu kadar NPC
const BALANCE_WINDOW = 12;      // zorluk dengesi için bakılan son zar sayısı
const BALANCE_MIN_ROLLS = 8;
// Son zarları gözden geçirmek için başarı oranı ve DC dağılımı eşikleri.
const BALANCE_EASY = 0.8;
const BALANCE_HARD = 0.45;
const BALANCE_MONO_SHARE = 0.7; // v4.59: zarların bu kadarı aynı stattaysa (4 Aralık: 27 zarın 19'u ÇEVİKLİK)
const STAT_NAMES = { str: 'GÜÇ', agi: 'ÇEVİKLİK', end: 'DAYANIKLILIK', int: 'ZEKÂ', cha: 'KARİZMA', ctrl: 'KONTROL' };
const STAT_SUGGESTIONS = 'Kapıyı omuzlamak, yaralıyı taşımak GÜÇ; yorgunluğa, soğuğa, acıya dayanmak DAYANIKLILIK; ateş altında konumu korumak ve bastırma ateşiyle geçiş açmak KONTROL; ilk yardım, kilit, hack ZEKÂ; blöf ve ikna KARİZMA';
const BALANCE_NARROW_SPREAD = 3; // en yüksek ve en düşük DC arasındaki fark bu kadar ya da azsa zorluk tekdüze
const BALANCE_REPEAT = 5;

const norm = (s) => String(s ?? '').toLocaleLowerCase('tr').replace(/\s+/g, ' ').trim();
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Kelime başında eşleşen kökler (Türkçe ekler kökün arkasına gelir)
export const HABIT_CATEGORIES = [
  { id: 'shooting', label: 'ateş etmek', stems: ['ateş', 'tetiğ', 'tetik', 'kurşun', 'şarjör', 'tarıyor', 'tararım', 'tarayalım', 'sıkıyor', 'sıkarım', 'nişan al'] },
  { id: 'melee', label: 'yakın dövüşe dalmak', stems: ['yumruk', 'tekme', 'bıçakl', 'saldır', 'kafa at', 'dalıyor', 'dalarım'] },
  { id: 'explosives', label: 'bir şeyleri patlatmak', stems: ['patlat', 'bomba', 'dinamit', 'c4'] },
  { id: 'hiding', label: 'saklanmak', stems: ['saklan', 'gizlen', 'siper', 'pusu', 'sinsi'] },
  { id: 'fleeing', label: 'kaçmak', stems: ['kaçıyor', 'kaçarım', 'kaçalım', 'kaçmak', 'tüyüyor', 'tüyerim', 'tabanları yağla'] },
  { id: 'talking', label: 'lafla çözmeye çalışmak', stems: ['ikna', 'konuş', 'pazarlık', 'rüşvet', 'blöf', 'yalan söyl', 'tehdit ed'] },
  { id: 'scouting', label: 'etrafı kolaçan etmek', stems: ['gözetl', 'kolaçan', 'etrafı', 'incel', 'dürbün', 'dinliyor', 'dinlerim'] },
  { id: 'waiting', label: 'bekleyip izlemek', stems: ['bekliyor', 'beklerim', 'bekleyelim', 'izliyor', 'izlerim', 'hiçbir şey'] }
];

const CATEGORY_RES = HABIT_CATEGORIES.map((c) => ({
  ...c,
  re: new RegExp(`(?<![\\p{L}\\p{N}])(?:${c.stems.map((s) => escapeRe(norm(s))).join('|')})`, 'u')
}));

/** Hamle metnindeki hamle türleri (birden fazla olabilir). */
export function classifyAction(text) {
  const t = norm(text);
  if (!t) return [];
  return CATEGORY_RES.filter((c) => c.re.test(t)).map((c) => c.id);
}

/** Oyuncunun anlatıda geçebileceği adları (tam ad, ilk ad, soyad, kod adı). */
export function nameTokens(player) {
  if (!player) return [];
  const out = new Set();
  for (const raw of [player.name, player.firstName, player.lastName, player.callsign]) {
    const v = String(raw ?? '').replace(/["“”]/g, '').trim();
    if (v.length >= 2) out.add(v);
  }
  const first = String(player.name ?? '').trim().split(/\s+/)[0];
  if (first && first.length >= 2) out.add(first);
  return [...out];
}

/** Metinde oyuncunun adı (Türkçe kesme ekleriyle birlikte) geçiyor mu? */
export function mentionsPlayer(text, player) {
  const t = norm(text);
  if (!t) return false;
  return nameTokens(player).some((n) =>
    new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(norm(n))}(?![\\p{L}\\p{N}])`, 'u').test(t)
  );
}

// Oturum boyunca biriken yazım karnesi sayaçları
export const STAT_KEYS = [
  'gmReplies', 'actionsReviewed', 'unaddressed', 'npcStage', 'repeatOpening', 'tooLong',
  'wallParagraph', 'exclamationFlood', 'npcMenu', 'npcBriefRepeat', 'clicheRepeat', 'styleEcho', 'preRollLong',
  'planLeak', 'planField',
  'quietOffered', 'quietAnswered', 'habitsOffered', 'habitsAnswered', 'callbacksOffered', 'callbacksAnswered', 'moments',
  'tempoOffered', 'tempoAnswered', 'recapOffered', 'recapWritten', 'actionsWithStyle', 'actionsWithSpeech', 'actionsTotal',
  'prepHints', 'prepRefreshes', 'balanceHints',
  // v4.88: oturum karnesi için zar sayaçları (rolls listesi yalnız son 40 zarı tutar)
  'rollsTotal', 'rollSuccesses', 'rollDcSum', 'rollDcCount', 'turnBumped',
  'rollsFire', 'rollsFireAgi', 'rollsDefense', 'rollsDefenseAgi', 'rollsOther', 'rollsOtherAgi'
];

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

export function emptyWritingMemory() {
  return {
    actionHistory: {}, lastMentionedTurn: {}, openings: [], recentCliches: [], habitFlags: {},
    moments: [], pending: { quiet: [], habits: [], callbacks: [], tempo: false, recap: false },
    scene: { title: null, sinceTurn: 0, lastProgressTurn: 0, signature: '', lastTempoHint: null, lastRecapHint: null },
    prep: { lastMtime: null, lastHintTurn: null, hintedScene: null },
    timings: [],
    npcLines: {},
    sceneNotes: [],
    rolls: [],
    balance: { lastHintTurn: null },
    stats: Object.fromEntries(STAT_KEYS.map((k) => [k, 0]))
  };
}

// Yazım hafızasını YERİNDE tamamlar ve hep AYNI nesneyi döndürür. (Eskiden her çağrıda yeni nesne
// kuruluyordu; hafızayı tutan bir fonksiyon arada bumpStat çağırınca elindeki kopya kopuyor ve sonraki
// yazımlar — ör. son açılışlar — sessizce kayboluyordu.)
function memoryOf(state) {
  if (!isObj(state.writingMemory)) state.writingMemory = {};
  const m = state.writingMemory;
  const fresh = emptyWritingMemory();
  for (const [key, def] of Object.entries(fresh)) {
    if (Array.isArray(def)) {
      if (!Array.isArray(m[key])) m[key] = def;
    } else if (isObj(def)) {
      if (!isObj(m[key])) {
        m[key] = def;
      } else {
        for (const [sub, subDef] of Object.entries(def)) {
          const cur = m[key][sub];
          const bad = cur === undefined || (Array.isArray(subDef) && !Array.isArray(cur));
          if (bad) m[key][sub] = subDef;
        }
      }
    }
  }
  return m;
}

export function bumpStat(state, key, n = 1) {
  const mem = memoryOf(state);
  mem.stats[key] = (Number(mem.stats[key]) || 0) + n;
}

// ================= ANI BANKASI (geri çağırma) =================
// Köprünün kendi çözdüğü olaylar: GM'in hatırlamasına gerek kalmadan sonraki turlarda anılabilir.
export const MOMENT_KINDS = {
  death: { tone: 'dram', weight: 5 },
  vow: { tone: 'dram', weight: 5 },
  nat20: { tone: 'zafer', weight: 4 },
  nat1: { tone: 'komik/acı', weight: 4 },
  breaking: { tone: 'dram', weight: 4 },
  bond: { tone: 'dram', weight: 4 },
  rallied: { tone: 'zafer', weight: 3 },
  empty_mag: { tone: 'komik', weight: 3 },
  contest_win: { tone: 'gerilim', weight: 3 },
  trust_shift: { tone: 'gerilim', weight: 3 },
  clock_danger: { tone: 'gerilim', weight: 3 },
  clock_goal: { tone: 'zafer', weight: 2 }
};

/** Bir anıyı bankaya ekler (aynı tur + tür + metin tekrar eklenmez). */
export function recordMoment(state, { kind, playerIds = [], text }) {
  if (!MOMENT_KINDS[kind] || !String(text || '').trim()) return null;
  const mem = memoryOf(state);
  const turn = state.turnNumber || 0;
  const clean = String(text).trim().slice(0, 160);
  if (mem.moments.some((m) => m.turn === turn && m.kind === kind && m.text === clean)) return null;
  const moment = {
    id: `m_${turn}_${mem.moments.length}_${Math.random().toString(36).slice(2, 6)}`,
    turn, kind, tone: MOMENT_KINDS[kind].tone,
    playerIds: playerIds.filter(Boolean), text: clean, offered: 0
  };
  mem.moments = [...mem.moments, moment].slice(-MOMENTS_LIMIT);
  bumpStat(state, 'moments');
  return moment;
}

/**
 * Bu tur GM'e önerilecek eski anı(lar): en az CALLBACK_MIN_AGE tur önce yaşanmış, en çok CALLBACK_MAX_OFFERS kez
 * önerilmiş ve kullanılmamış. Sıra: bu turda hamle yapan oyuncuyu içeren > en az önerilmiş > en ağır > en eski.
 * Çatışmada ve son öneriden CALLBACK_GAP tur geçmeden öneri yok. Seçilenlerin öneri sayacı artar.
 */
export function pickCallbacks(state, turn = state.turnNumber || 0, limit = CALLBACKS_PER_TURN, { actorIds = [] } = {}) {
  const mem = memoryOf(state);
  if (state.combat?.active) return [];
  if (typeof mem.lastCallbackTurn === 'number' && turn - mem.lastCallbackTurn < CALLBACK_GAP) return [];
  const actors = new Set(actorIds.filter(Boolean));
  const involves = (m) => (m.playerIds || []).some((id) => actors.has(id)) ? 1 : 0;
  const picked = mem.moments
    .filter((m) => turn - m.turn >= CALLBACK_MIN_AGE && m.usedTurn == null && (m.offered || 0) < CALLBACK_MAX_OFFERS)
    .sort((a, b) => (involves(b) - involves(a))
      || (a.offered - b.offered)
      || ((MOMENT_KINDS[b.kind]?.weight || 0) - (MOMENT_KINDS[a.kind]?.weight || 0))
      || (a.turn - b.turn))
    .slice(0, limit);
  for (const m of picked) {
    m.offered += 1;
    m.lastOffered = turn;
  }
  if (picked.length) mem.lastCallbackTurn = turn;
  return picked.map((m) => ({
    id: m.id,
    turnsAgo: turn - m.turn,
    tone: m.tone,
    players: m.playerIds.map((id) => state.players?.[id]?.name).filter(Boolean),
    text: m.text
  }));
}

// ================= GM CEVAP SÜRESİ =================
const TIMINGS_LIMIT = 60;
const TIMING_MAX_MS = 2 * 60 * 60 * 1000; // 2 saatten uzunu (masa ara verdi) ölçüme katma

/** Paketin kuyruğa girmesinden cevabın uygulanmasına kadar geçen süreyi kaydeder. */
export function recordTiming(state, { ms, eventType, media = false, rejected = false }) {
  if (!Number.isFinite(ms) || ms < 0 || ms > TIMING_MAX_MS) return;
  const mem = memoryOf(state);
  mem.timings = [...mem.timings, { turn: state.turnNumber || 0, at: new Date().toISOString(), ms: Math.round(ms), eventType: eventType || null, media: Boolean(media), rejected: Boolean(rejected) }].slice(-TIMINGS_LIMIT);
}

const secs = (ms) => Math.round(ms / 1000);
const avg = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);
const fmtSec = (ms) => {
  const s = secs(ms);
  return s >= 90 ? `${Math.floor(s / 60)} dk ${s % 60} sn` : `${s} sn`;
};

/** `since` (ISO) verilirse yalnız o andan sonraki cevaplar sayılır (oturum karnesi). */
export function timingSummary(state, since = null) {
  const t = memoryOf(state).timings.filter((x) => !since || (typeof x.at === 'string' && x.at > since));
  if (!t.length) return null;
  const all = t.map((x) => x.ms);
  const sorted = [...all].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const withMedia = t.filter((x) => x.media).map((x) => x.ms);
  const withoutMedia = t.filter((x) => !x.media).map((x) => x.ms);
  const last5 = all.slice(-5);
  const first5 = all.slice(0, Math.min(5, Math.max(0, all.length - 5)));
  return {
    count: all.length,
    avgSec: secs(avg(all)),
    medianSec: secs(median),
    minSec: secs(sorted[0]),
    maxSec: secs(sorted.at(-1)),
    withMediaAvgSec: withMedia.length ? secs(avg(withMedia)) : null,
    withoutMediaAvgSec: withoutMedia.length ? secs(avg(withoutMedia)) : null,
    last5AvgSec: secs(avg(last5)),
    first5AvgSec: first5.length ? secs(avg(first5)) : null,
    rejectedReplies: t.filter((x) => x.rejected).length
  };
}

// ================= YAZIM KARNESİ =================
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : null);

// Türkçe iyelik eki yüzdenin okunuşuna göre: %0'ı, %1'i, %2'si, %3'ü, %6'sı, %9'u, %10'u, %40'ı, %50'si, %100'ü
const UNIT_SUFFIX = ['ı', 'i', 'si', 'ü', 'ü', 'i', 'sı', 'si', 'i', 'u'];
const TENS_SUFFIX = { 1: 'u', 2: 'si', 3: 'u', 4: 'ı', 5: 'si', 6: 'ı', 7: 'i', 8: 'i', 9: 'ı' };
export function percentTr(n, locative = false) {
  const v = Math.round(Number(n) || 0);
  let suf;
  if (v % 100 === 0 && v !== 0) suf = 'ü';
  else if (v % 10 !== 0 || v === 0) suf = UNIT_SUFFIX[Math.abs(v) % 10];
  else suf = TENS_SUFFIX[Math.floor(Math.abs(v) / 10) % 10];
  // bulunma hâli: %50'sinde, %10'unda, %0'ında
  return `%${v}'${locative ? `${suf}nd${{ ı: 'a', i: 'e', u: 'a', ü: 'e' }[suf.at(-1)]}` : suf}`;
}

/**
 * Host'a gösterilen oturum özeti: ham sayaçlar + okunabilir satırlar.
 * v4.88: `baseline` ({ stats, at }: son raporun anındaki sayaçlar) verilirse yalnız o rapordan bu yana
 * olanlar sayılır. Sayaçlar kampanya boyunca birikiyor; 6 Aralık karnesi bu geceki 37 cevaba "87" diyordu.
 */
export function writingReport(state, { baseline = null } = {}) {
  const mem = memoryOf(state);
  const base = isObj(baseline?.stats) ? baseline.stats : null;
  const s = base
    ? Object.fromEntries(STAT_KEYS.map((k) => [k, Math.max(0, (Number(mem.stats[k]) || 0) - (Number(base[k]) || 0))]))
    : { ...Object.fromEntries(STAT_KEYS.map((k) => [k, 0])), ...mem.stats };
  const since = base && typeof baseline.at === 'string' ? baseline.at : null;
  const styleIssues = s.unaddressed + s.npcStage + s.repeatOpening + s.tooLong
    + s.wallParagraph + s.exclamationFlood + s.npcMenu + s.npcBriefRepeat + s.clicheRepeat + s.styleEcho + s.preRollLong;
  const lines = [];
  lines.push(`GM ${s.gmReplies} cevap yazdı; ${styleIssues} üslup notu aldı (cevap başına ${s.gmReplies ? (styleIssues / s.gmReplies).toFixed(2) : '0'}).`);
  if (s.actionsReviewed) {
    lines.push(`Oyuncu hamlelerinin ${percentTr(pct(s.actionsReviewed - s.unaddressed, s.actionsReviewed))} anlatıda karşılık buldu (${s.unaddressed}/${s.actionsReviewed} karşılıksız).`);
  }
  if (s.npcStage) lines.push(`NPC repliğine sahne tasviri karıştı: ${s.npcStage} kez.`);
  if (s.npcMenu) lines.push(`NPC seçenek menüsü / anket kalıbı: ${s.npcMenu} kez.`);
  if (s.npcBriefRepeat) lines.push(`NPC görev yönlendirmesi tekrarı: ${s.npcBriefRepeat} kez.`);
  if (s.repeatOpening) lines.push(`Aynı kalıpla açılan anlatı: ${s.repeatOpening} kez.`);
  if (s.wallParagraph) lines.push(`Tek blok duvar paragraf (>${WALL_PARAGRAPH_CHARS} karakter): ${s.wallParagraph} kez.`);
  if (s.preRollLong) lines.push(`Zar öncesi uzun anlatı (çift anlatım riski): ${s.preRollLong} kez.`);
  if (s.exclamationFlood) lines.push(`Ünlem yoğunluğu uyarısı: ${s.exclamationFlood} kez.`);
  if (s.clicheRepeat) lines.push(`Klişe/geçiş kalıbı tekrarı: ${s.clicheRepeat} kez.`);
  if (s.styleEcho) lines.push(`[Tarz] kelimesini sıfat diye kopyalama: ${s.styleEcho} kez.`);
  if (s.tooLong) lines.push(`Seslendirme için fazla uzun anlatı: ${s.tooLong} kez.`);
  if (s.planLeak || s.planField) lines.push(`Plan sızıntısı reddi: ${s.planLeak} · outbox'ta plan alanı: ${s.planField}.`);
  if (s.quietOffered) lines.push(`Sessiz oyuncu hatırlatması: ${s.quietOffered} · ardından sahneye alınan: ${s.quietAnswered} (%${pct(s.quietAnswered, s.quietOffered)}).`);
  if (s.habitsOffered) lines.push(`Alışkanlık önerisi: ${s.habitsOffered} · NPC'nin tepki verdiği: ${s.habitsAnswered} (%${pct(s.habitsAnswered, s.habitsOffered)}).`);
  if (s.callbacksOffered) lines.push(`Anı önerisi: ${s.callbacksOffered} · anlatıda anılan: ${s.callbacksAnswered} (%${pct(s.callbacksAnswered, s.callbacksOffered)}).`);
  if (s.tempoOffered) lines.push(`Tempo uyarısı: ${s.tempoOffered} · ardından mekanik değişim kaydedildi: ${s.tempoAnswered} (%${pct(s.tempoAnswered, s.tempoOffered)}).`);
  if (s.recapOffered) lines.push(`Özet taslağı önerisi: ${s.recapOffered} · yazılan özet: ${s.recapWritten}.`);
  const sessionBal = sessionBalance(s);
  if (sessionBal) lines.push(`Zar dengesi (${base ? 'bu oturum' : 'toplam'}): ${sessionBal.rolls} zarın ${percentTr(sessionBal.successRate)} başarılı, ortalama zorluk ${sessionBal.avgDc ?? '?'}.`);
  const rollMix = [
    ['ateş', s.rollsFireAgi, s.rollsFire], ['savunma', s.rollsDefenseAgi, s.rollsDefense], ['diğer', s.rollsOtherAgi, s.rollsOther]
  ].filter(([, , total]) => total > 0);
  if (rollMix.length) lines.push(`Çeviklik payı (atılan zarlar): ${rollMix.map(([name, agi, total]) => `${name} ${agi}/${total}`).join(' · ')}.`);
  if (s.turnBumped) lines.push(`Tur numarasını ilerletmeyen çözüm cevabı (köprü ilerletti): ${s.turnBumped} kez.`);
  const bal = balanceSummary(state);
  if (bal) lines.push(`Zar dengesi: son ${bal.rolls} zarın ${percentTr(bal.successRate)} başarılı, ortalama zorluk ${bal.avgDc ?? '?'}${s.balanceHints ? ` · GM'e ${s.balanceHints} denge uyarısı verildi` : ''}.`);
  if (s.prepHints) lines.push(`Hazırlık defteri hatırlatması: ${s.prepHints} · defter tazelendi: ${s.prepRefreshes} kez.`);
  if (s.actionsTotal) lines.push(`Oyuncu hamlelerinin ${percentTr(pct(s.actionsWithStyle, s.actionsTotal), true)} tarz, ${percentTr(pct(s.actionsWithSpeech, s.actionsTotal), true)} replik vardı (${s.actionsTotal} hamle).`);
  const tm = timingSummary(state, since);
  if (tm) {
    lines.push(`GM cevap süresi: ortalama ${fmtSec(tm.avgSec * 1000)} · medyan ${fmtSec(tm.medianSec * 1000)} · en hızlı ${fmtSec(tm.minSec * 1000)} · en yavaş ${fmtSec(tm.maxSec * 1000)} (${tm.count} cevap).`);
    if (tm.withMediaAvgSec != null && tm.withoutMediaAvgSec != null) {
      lines.push(`Görsel isteyen turlarda ortalama ${fmtSec(tm.withMediaAvgSec * 1000)}, istemeyenlerde ${fmtSec(tm.withoutMediaAvgSec * 1000)}.`);
    }
    if (tm.first5AvgSec != null) {
      const diff = tm.last5AvgSec - tm.first5AvgSec;
      lines.push(`Eğilim: ilk cevaplar ortalama ${fmtSec(tm.first5AvgSec * 1000)}, son 5 cevap ${fmtSec(tm.last5AvgSec * 1000)} (${diff <= 0 ? 'hızlandı' : 'yavaşladı'}).`);
    }
    if (tm.rejectedReplies) lines.push(`Reddedilip yeniden yazılan cevaplı tur: ${tm.rejectedReplies}.`);
  }
  lines.push(`Anı bankasında ${mem.moments.length} anı var.`);
  return {
    stats: { ...s },
    rates: {
      addressedPct: pct(s.actionsReviewed - s.unaddressed, s.actionsReviewed),
      quietAnsweredPct: pct(s.quietAnswered, s.quietOffered),
      habitsAnsweredPct: pct(s.habitsAnswered, s.habitsOffered),
      callbacksAnsweredPct: pct(s.callbacksAnswered, s.callbacksOffered),
      tempoAnsweredPct: pct(s.tempoAnswered, s.tempoOffered),
      actionsWithStylePct: pct(s.actionsWithStyle, s.actionsTotal),
      actionsWithSpeechPct: pct(s.actionsWithSpeech, s.actionsTotal),
      styleNotesPerReply: s.gmReplies ? Number((styleIssues / s.gmReplies).toFixed(2)) : 0
    },
    momentCount: mem.moments.length,
    timing: tm,
    balance: balanceSummary(state),
    sessionBalance: sessionBal,
    totals: { ...mem.stats },
    lines
  };
}

// ================= OYUNCU HAMLESİ: TARZ & REPLİK =================
// Hamle kutusu tarz etiketini ve karakterin repliğini düz metnin içine işler (P2P protokolü değişmez):
//   "Nöbetçinin arkasından dolanıyorum. [Tarz: sessiz]\n💬 "Kimse kıpırdamasın.""
export const ACTION_STYLES = ['dikkatli', 'hızlı', 'sessiz', 'gösterişli', 'kurnaz'];

export function parseActionExtras(text) {
  const raw = String(text ?? '');
  const styleMatch = raw.match(/\[Tarz:\s*([^\]\n]{1,24})\]/u);
  const style = styleMatch ? norm(styleMatch[1]) : null;
  const speechMatch = raw.match(/💬\s*["“]([^"”\n]{1,200})["”]/u)
    || raw.match(/["“]([^"”\n]{2,200})["”]/u);
  const speech = speechMatch ? speechMatch[1].trim() : null;
  return {
    style: style && ACTION_STYLES.includes(style) ? style : null,
    speech: speech || null
  };
}

/** Oyuncu turu gönderildiğinde hamleleri oyuncu başına kısa geçmişe ekler. */
export function recordActions(state, actions, turn) {
  const mem = memoryOf(state);
  for (const act of actions || []) {
    const text = String(act?.text ?? '').trim();
    if (!text || !act.playerId || !state.players?.[act.playerId]) continue;
    bumpStat(state, 'actionsTotal');
    const extras = parseActionExtras(text);
    if (extras.style) bumpStat(state, 'actionsWithStyle');
    if (extras.speech) bumpStat(state, 'actionsWithSpeech');
    const list = mem.actionHistory[act.playerId] || [];
    list.push({ turn, text: text.slice(0, 200), kinds: classifyAction(text) });
    mem.actionHistory[act.playerId] = list.slice(-HISTORY_LIMIT);
  }
}

/**
 * Son hamlelerde belirgin bir alışkanlık görünen oyuncular. Bulunanlar bekleme süresine alınır
 * (aynı alışkanlık her tur tekrar önerilmez).
 */
export function detectHabits(state, turn) {
  const mem = memoryOf(state);
  const habits = [];
  for (const [pid, list] of Object.entries(mem.actionHistory)) {
    const p = state.players?.[pid];
    if (!p || p.alive === false || p.afk || !list.length) continue;
    const recent = list.slice(-HABIT_WINDOW);
    const last = recent.at(-1);
    const prev = recent.at(-2);
    let found = null;
    if (prev && norm(prev.text) === norm(last.text)) {
      found = { id: 'verbatim', label: 'aynı hamleyi kelimesi kelimesine tekrarlamak', count: 2 };
    } else {
      for (const kind of last.kinds || []) {
        const count = recent.filter((a) => (a.kinds || []).includes(kind)).length;
        if (count >= HABIT_MIN_COUNT) {
          found = { id: kind, label: HABIT_CATEGORIES.find((c) => c.id === kind)?.label || kind, count };
          break;
        }
      }
    }
    if (!found) continue;
    const key = `${pid}:${found.id}`;
    if (typeof mem.habitFlags[key] === 'number' && turn - mem.habitFlags[key] < HABIT_COOLDOWN) continue;
    mem.habitFlags[key] = turn;
    habits.push({
      playerId: pid,
      name: p.name,
      habit: found.label,
      count: found.count,
      window: recent.length,
      examples: recent.filter((a) => found.id === 'verbatim' || (a.kinds || []).includes(found.id)).map((a) => a.text).slice(-3)
    });
  }
  return habits;
}

// ================= TEMPO =================
function sceneSignature(state) {
  const clocks = (Array.isArray(state.clocks) ? state.clocks : []).map((c) => `${c.id}:${c.filled}/${c.segments}`).sort().join(',');
  return `${clocks}|combat:${state.combat?.active ? 1 : 0}`;
}

/** Sahne değişimi ve ilerlemeyi (sayaç, çatışma) izler; GM cevabından sonra çağrılır. */
export function trackScene(state) {
  const mem = memoryOf(state);
  const turn = state.turnNumber || 0;
  const title = state.scene?.title || null;
  const sig = sceneSignature(state);
  let progressed = false;
  if (title !== mem.scene.title) {
    mem.scene = { ...mem.scene, title, sinceTurn: turn, lastProgressTurn: turn, signature: sig, lastTempoHint: null };
    progressed = true;
  } else if (sig !== mem.scene.signature) {
    mem.scene.signature = sig;
    mem.scene.lastProgressTurn = turn;
    progressed = true;
  }
  return progressed;
}

/** Sahne TEMPO_STALL_TURNS turdur ilerlemiyorsa kısa bir tempo ipucu (yoksa null). */
export function tempoHint(state, turn = state.turnNumber || 0) {
  const mem = memoryOf(state);
  if (!mem.scene.title) {
    // İlk tur paketinde sahne takibini başlat (sayım GM'in ilk cevabını beklemesin)
    if (state.scene?.title) trackScene(state);
    return null;
  }
  const stalled = turn - mem.scene.lastProgressTurn;
  if (stalled < TEMPO_STALL_TURNS) return null;
  if (mem.scene.lastTempoHint != null && turn - mem.scene.lastTempoHint < TEMPO_REPEAT) return null;
  mem.scene.lastTempoHint = turn;
  return {
    sceneTitle: mem.scene.title,
    turnsInScene: turn - mem.scene.sinceTurn,
    turnsSinceProgress: stalled,
    hint: 'Mekanik ilerleme görünmüyor; anlatı tıkanmış olmayabilir. RP, ilişki, bilgi veya oyuncu planı ilerliyorsa sahnede kal. Gerçek tıkanmada hedefi ve kazanımları netleştir, anlamlı bir fırsat ver. Yeni kriz yalnız mevcut nedenlerden doğsun.'
  };
}

// ================= HAZIRLIK DEFTERİ =================
// Köprü defterin (campaign/gm_secret/hazirlik.md) İÇERİĞİNİ okumaz; yalnız var mı ve ne zaman
// güncellendi bilgisine bakar. Bilgiyi GM'e "ne zaman bakmalı / ne zaman tazeletmeli" ipucu olarak verir.
export const PREP_FILE_LABEL = 'campaign/gm_secret/hazirlik.md';

/**
 * @param {{ exists: boolean, mtimeMs?: number }} status  defterin dosya bilgisi
 * @param {{ tempo?: object|null, briefFull?: boolean }} ctx
 * @returns {object|null} writingAid.prep
 */
export function prepHint(state, status, { tempo = null, briefFull = false } = {}) {
  const mem = memoryOf(state);
  const turn = state.turnNumber || 0;
  const sceneTitle = state.scene?.title || null;
  // Defter tazelendiyse (önceki ipucundan sonra) karneye yaz
  if (status?.exists && mem.prep.lastMtime != null && status.mtimeMs > mem.prep.lastMtime) bumpStat(state, 'prepRefreshes');
  if (status?.exists) mem.prep.lastMtime = status.mtimeMs;

  const sceneChanged = Boolean(sceneTitle) && mem.prep.hintedScene !== sceneTitle;
  let hint = null;
  let action = null;
  if (!status?.exists) {
    if (sceneChanged || briefFull) {
      action = 'create';
      hint = `Hazırlık defteri yok (${PREP_FILE_LABEL}). Gönderimden sonra hazırlık alt ajanını "tam" modda çıkar (HAZIRLIK_AJANI_PROTOKOLU.md).`;
    }
  } else if (sceneChanged) {
    action = 'check';
    hint = `Sahne "${sceneTitle}": planlarken defterde bu mekânın bölümüne bak (NPC istek/korkuları, ortam, hazır promptlar). Bölüm yoksa veya bayatsa gönderimden sonra hazırlık alt ajanını "sahne" modunda çıkar.`;
  } else if (tempo) {
    action = 'complication';
    hint = 'Defterdeki aktif hedefi, açık iplikleri ve fırsatları gözden geçir. Sakin/RP sahnesini bölme. Yalnız mevcut tetik oluşmuşsa uygun komplikasyonu kullan; kullandıysan [x] KULLANILDI diye işaretle.';
  }
  if (sceneTitle) mem.prep.hintedScene = sceneTitle;
  if (!hint) return null;
  mem.prep.lastHintTurn = turn;
  bumpStat(state, 'prepHints');
  return {
    action,
    file: PREP_FILE_LABEL,
    exists: Boolean(status?.exists),
    ageMinutes: status?.exists && status.mtimeMs ? Math.max(0, Math.round((Date.now() - status.mtimeMs) / 60000)) : null,
    hint
  };
}

// ================= ÖNCEKİ BÖLÜMDE TASLAĞI =================
/** Son özetten beri yeterince anı biriktiyse recapPatch için ham taslak (yoksa null). */
export function recapDraft(state, turn = state.turnNumber || 0) {
  const mem = memoryOf(state);
  const lastRecap = typeof state.recap?.turnNumber === 'number' ? state.recap.turnNumber : null;
  const fresh = mem.moments.filter((m) => lastRecap == null || m.turn > lastRecap);
  if (fresh.length < RECAP_MIN_MOMENTS || turn - (lastRecap ?? 0) < RECAP_MIN_TURNS) return null;
  if (mem.scene.lastRecapHint != null && turn - mem.scene.lastRecapHint < RECAP_REPEAT) return null;
  mem.scene.lastRecapHint = turn;
  return {
    sinceTurn: lastRecap ?? 0,
    beats: fresh.map((m) => `Tur ${m.turn} · ${m.text}`),
    hint: 'Bölüm/sahne kapanışında recapPatch yazarken bu anları kendi anlatıcı üslubunla 4–6 cümlelik bir "Önceki Bölümde" özetine dönüştür. Listeyi olduğu gibi kopyalama; gizli bilgi ekleme.'
  };
}

// ================= NPC SES HAFIZASI =================
// "MAREK (SÜRÜCÜ)" ile "Marek" aynı kişi: parantezli ek ve büyük/küçük harf farkı atılır.
export function npcKey(speaker) {
  // Türkçe büyük/küçük harf tuzağı: "TARIK", "Tarik", "Tarık" aynı anahtara düşsün (ı/İ → i)
  return String(speaker || '').replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('tr').replace(/ı/g, 'i');
}

/** GM cevabındaki NPC/yayın repliklerini konuşan başına son birkaç replik olarak saklar. */
export function rememberNpcLines(state, entries, turn = state.turnNumber || 0) {
  const mem = memoryOf(state);
  for (const e of entries || []) {
    if (!['npc', 'broadcast'].includes(e?.type)) continue;
    // v4.61: köprü kodeks kimliği bağladıysa etiket değişse de aynı kayıt ("SUBAY KAEL (ESİR)" = "ASAYİŞ SUBAYI KAEL")
    const codexName = e.npcId ? (state.codex?.npcs || []).find((n) => n?.id === e.npcId)?.name : null;
    const key = e.npcId ? `id:${e.npcId}` : npcKey(e.speaker);
    const text = String(e.text || '').trim();
    if (!key || !text) continue;
    const rec = mem.npcLines[key] || { speaker: String(codexName || e.speaker || key).slice(0, 60), lines: [] };
    rec.lastTurn = turn;
    rec.lines = [...rec.lines, { turn, text: text.slice(0, NPC_LINE_LIMIT) }].slice(-NPC_LINES_KEPT);
    mem.npcLines[key] = rec;
  }
}

/** Son turlarda konuşan NPC'lerin son replikleri: GM aynı sesi sürdürsün diye. */
export function npcVoices(state, turn = state.turnNumber || 0) {
  const mem = memoryOf(state);
  return Object.entries(mem.npcLines)
    .filter(([, r]) => typeof r.lastTurn === 'number' && turn - r.lastTurn <= NPC_VOICE_WINDOW && r.lines.length)
    .sort(([, a], [, b]) => b.lastTurn - a.lastTurn)
    .slice(0, NPC_VOICES_MAX)
    .map(([key, r]) => ({
      speaker: r.speaker, ...(key.startsWith('id:') ? { npcId: key.slice(3) } : {}),
      lastTurn: r.lastTurn, lines: r.lines.map((l) => l.text)
    }));
}

// ================= ZORLUK DENGESİ =================
/** Köprünün attığı (ikna/kırılma dışı) her zarı kaydeder. */
export function recordRoll(state, roll, turn = state.turnNumber || 0) {
  if (!roll || roll.contested || roll.kind === 'breaking') return;
  const mem = memoryOf(state);
  mem.rolls = [...mem.rolls, {
    turn, dc: Number(roll.dc) || 0, success: Boolean(roll.success), natural: roll.natural ?? null,
    stat: roll.stat || null, outOfAmmo: Boolean(roll.outOfAmmo),
    ...(roll.tier ? { tier: roll.tier } : {}), ...(roll.outcome ? { outcome: roll.outcome } : {})
  }].slice(-40);
  bumpStat(state, 'rollsTotal');
  if (!roll.outOfAmmo) {
    const category = roll.defense ? 'rollsDefense' : isFirearmRoll(roll) ? 'rollsFire' : 'rollsOther';
    bumpStat(state, category);
    if (roll.stat === 'agi') bumpStat(state, `${category}Agi`);
  }
  if (roll.success) bumpStat(state, 'rollSuccesses');
  if (Number(roll.dc) > 0) {
    bumpStat(state, 'rollDcSum', Number(roll.dc));
    bumpStat(state, 'rollDcCount');
  }
}

/** v4.88: karne sayaçlarından (oturum farkı ya da toplam) zar başarı oranı; zar yoksa null. */
export function sessionBalance(stats) {
  const n = Number(stats?.rollsTotal) || 0;
  if (!n) return null;
  const dcN = Number(stats.rollDcCount) || 0;
  return {
    rolls: n,
    successRate: Math.round(((Number(stats.rollSuccesses) || 0) / n) * 100),
    avgDc: dcN ? Math.round(((Number(stats.rollDcSum) || 0) / dcN) * 10) / 10 : null
  };
}

export function balanceSummary(state, window = BALANCE_WINDOW) {
  const recent = memoryOf(state).rolls.filter((roll) => !roll.outOfAmmo).slice(-window);
  if (!recent.length) return null;
  const successes = recent.filter((r) => r.success).length;
  const dcs = recent.map((r) => r.dc).filter((d) => d > 0);
  const statCounts = {};
  for (const r of recent) if (r.stat) statCounts[r.stat] = (statCounts[r.stat] || 0) + 1;
  const [topStat, topCount] = Object.entries(statCounts).sort((a, b) => b[1] - a[1])[0] || [null, 0];
  return {
    rolls: recent.length,
    successRate: Math.round((successes / recent.length) * 100),
    avgDc: dcs.length ? Math.round((dcs.reduce((a, b) => a + b, 0) / dcs.length) * 10) / 10 : null,
    maxDc: dcs.length ? Math.max(...dcs) : null,
    minDc: dcs.length ? Math.min(...dcs) : null,
    topStat,
    topStatShare: recent.length ? Math.round((topCount / recent.length) * 100) : 0
  };
}

/** Masa fazla rahat, fazla zor ya da tüm zorluklar 10–12'ye sıkışmışsa GM'e ipucu (yoksa null). Aynı uyarı 5 turda bir. */
export function balanceHint(state, turn = state.turnNumber || 0) {
  const mem = memoryOf(state);
  const sum = balanceSummary(state);
  if (!sum) return null;
  const rate = sum.successRate / 100;
  let level = null;
  if (sum.rolls >= BALANCE_MIN_ROLLS && rate >= BALANCE_EASY) level = 'easy';
  else if (sum.rolls >= BALANCE_MIN_ROLLS && rate <= BALANCE_HARD) level = 'hard';
  else if (sum.rolls >= BALANCE_MIN_ROLLS && sum.maxDc != null && sum.maxDc <= 12) level = 'flat_low_dc';
  else if (sum.rolls >= BALANCE_MIN_ROLLS && sum.maxDc != null && sum.maxDc - sum.minDc <= BALANCE_NARROW_SPREAD) level = 'narrow';
  const monoStat = sum.rolls >= BALANCE_MIN_ROLLS && sum.topStat && sum.topStatShare >= BALANCE_MONO_SHARE * 100;
  if (!level && monoStat) level = 'mono_stat';
  if (!level) return null;
  if (mem.balance.lastHintTurn != null && turn - mem.balance.lastHintTurn < BALANCE_REPEAT) return null;
  mem.balance.lastHintTurn = turn;
  bumpStat(state, 'balanceHints');
  const rateText = `Son ${sum.rolls} zarın ${percentTr(sum.successRate)} başarılı (ort. zorluk ${sum.avgDc ?? '?'}).`;
  const hint = level === 'easy'
    ? `${rateText} Sonucu belli olan rutin işler için zar gerekip gerekmediğine bak. Aynı engel ve koşullar için aynı DC'yi koru.`
    : level === 'hard'
      ? `${rateText} Stres, siper, ortam ve hazırlık etkilerinin hem zarda hem DC'de sayılıp sayılmadığını kontrol et. Aynı engel ve koşullar için aynı DC'yi koru.`
      : level === 'flat_low_dc' || level === 'narrow'
        ? `Son ${sum.rolls} zarın DC aralığı ${sum.minDc}–${sum.maxDc}. Hamleler farklı engelleri aşıyorsa her birinin zorluğunu kendi koşullarına göre değerlendir.`
        : '';
  const monoText = monoStat
    ? `Son ${sum.rolls} zarın ${percentTr(sum.topStatShare)} ${STAT_NAMES[sum.topStat] || sum.topStat}: hep aynı stat isteniyor, diğer statlara yatırım yapan oyuncu zar görmüyor. Hamlenin ne yaptığına bak: ${STAT_SUGGESTIONS}.`
    : '';
  return { ...sum, level, hint: [hint, monoText].filter(Boolean).join(' ') };
}

/** Oyuncular uzun süredir aynı hazır videoda kaldıysa özel sahne görseli (`kind: "scene"`) dürtüsü. */
export function visualSceneHint(state, turn = state.turnNumber || 0) {
  const mem = memoryOf(state);
  if (turn < 4 || state.scene?.mediaPending || state.mediaQuota) return null; // v4.66: kota doluyken dürtme
  const url = String(state.scene?.mediaUrl || '');
  const onStockVideo = state.scene?.mediaType === 'video' || /\.mp4(\?|$)/i.test(url);
  if (!onStockVideo) return null;
  const lastImg = typeof mem.scene.lastSceneImageTurn === 'number' ? mem.scene.lastSceneImageTurn : 0;
  const since = turn - lastImg;
  if (since < 4) return null;
  if (mem.scene.lastVisualHintTurn != null && turn - mem.scene.lastVisualHintTurn < 4) return null;
  mem.scene.lastVisualHintTurn = turn;
  return {
    turnsWithoutSceneImage: since,
    hint: `Son ${since} turdur hazır videoda kaldın — bu anı/mekânı canlandırmak için mediaRequests içine [{ kind: "scene", prompt: "..." }] ile özel sahne görseli ısmarla (turunu bekletmez, Görsel Ajanı paralelde çizer).`
  };
}

/** Oturum sonu için: son özetten bu yana TÜM anılar (eşik/bekleme yok). */
export function sessionBeats(state) {
  const mem = memoryOf(state);
  const lastRecap = typeof state.recap?.turnNumber === 'number' ? state.recap.turnNumber : null;
  return mem.moments.filter((m) => lastRecap == null || m.turn > lastRecap).map((m) => `Tur ${m.turn} · ${m.text}`);
}

/** Tur paketindeki `writingAid` alanı: planlama için hazır malzeme. */
export function buildWritingAid(state, { habits = [], callbacks = [], tempo = null, recap = null, prep = null, voices = [], balance = null } = {}) {
  const mem = memoryOf(state);
  const turn = state.turnNumber || 0;
  const quietPlayers = [];
  for (const p of Object.values(state.players || {})) {
    if (!p || p.alive === false || p.afk) continue;
    const last = mem.lastMentionedTurn[p.id];
    const since = typeof last === 'number' ? turn - last : null;
    if ((since === null && turn >= QUIET_AFTER) || (since !== null && since >= QUIET_AFTER)) {
      quietPlayers.push({ playerId: p.id, name: p.name, turnsSinceMentioned: since });
    }
  }
  mem.pending = {
    quiet: quietPlayers.map((q) => q.playerId),
    habits: habits.map((h) => h.playerId),
    callbacks: callbacks.map((c) => ({ id: c.id })),
    tempo: Boolean(tempo),
    recap: Boolean(recap)
  };
  if (tempo) bumpStat(state, 'tempoOffered');
  if (recap) bumpStat(state, 'recapOffered');
  bumpStat(state, 'quietOffered', quietPlayers.length);
  bumpStat(state, 'habitsOffered', habits.length);
  bumpStat(state, 'callbacksOffered', callbacks.length);
  return {
    reminder: 'Önce kısa plan (her hamleye bir sonuç, zarlara sadakat, 1 komplikasyon, konuşan NPC ve niyeti, net bir seçimle kapanış), sonra yaz, sonra denetle. Planı ASLA outbox\'a yazma.',
    quietPlayers,
    recentOpenings: mem.openings.slice(-OPENINGS_LIMIT),
    habits,
    callbacks,
    tempo,
    recapDraft: recap,
    prep,
    npcVoices: voices,
    balance,
    visual: visualSceneHint(state, turn)
  };
}

function openingOf(entries) {
  const first = (entries || []).find((e) => e.type === 'narration' && String(e.text || '').trim());
  return first ? String(first.text).trim().split(/\s+/).slice(0, 8).join(' ') : '';
}

const sameOpening = (a, b) => {
  const wa = norm(a).split(' ').slice(0, 4).join(' ');
  return wa.split(' ').length >= 3 && wa === norm(b).split(' ').slice(0, 4).join(' ');
};

// Anti-kalıp üslup denetçileri (v4.20)
const NPC_MENU_RES = [
  /(?<![\p{L}\p{N}])(?:birincisi|1\)|ilk olarak)(?![\p{L}\p{N}]).*?(?<![\p{L}\p{N}])(?:ikincisi|2\))(?![\p{L}\p{N}])/isu,
  /(?<![\p{L}\p{N}])ya\s+[^.!?\n]{4,80},\s*ya\s+[^.!?\n]{4,80},?\s*ya\s+da(?![\p{L}\p{N}])/iu,
  /(?<![\p{L}\p{N}])(?:karar\s+sizin|hangisiyle\s+ilgilen\p{L}*|hangi\s+yoldan\s+gid\p{L}*|seçenekleriniz\s+şunlar)(?![\p{L}\p{N}])/iu
];

const CLICHE_PATTERNS = [
  { label: 'aynı saniye', re: /(?<![\p{L}\p{N}])aynı\s+saniye(?:de)?(?![\p{L}\p{N}])/iu },
  { label: 'tam o saniye', re: /(?<![\p{L}\p{N}])tam\s+o\s+saniye(?:de)?(?![\p{L}\p{N}])/iu },
  { label: 'tam o anda', re: /(?<![\p{L}\p{N}])tam\s+o\s+anda(?![\p{L}\p{N}])/iu },
  { label: 'ok gibi', re: /(?<![\p{L}\p{N}])ok\s+gibi(?![\p{L}\p{N}])/iu },
  { label: 'çelik gibi', re: /(?<![\p{L}\p{N}])çelik\s+gibi(?![\p{L}\p{N}])/iu },
  { label: 'gök gürültüsü gibi', re: /(?<![\p{L}\p{N}])gök\s+gürültüsü\s+gibi(?![\p{L}\p{N}])/iu },
  { label: 'buz gibi', re: /(?<![\p{L}\p{N}])buz\s+gibi(?![\p{L}\p{N}])/iu }
];

const STYLE_ECHO_RES = {
  dikkatli: /(?<![\p{L}\p{N}])dikkatli(?:ce|\s+(?:bir|göz\p{L}*|hamle\p{L}*|parmak\p{L}*|bakış\p{L}*|adım\p{L}*|ses\p{L}*))(?![\p{L}\p{N}])/iu,
  kurnaz: /(?<![\p{L}\p{N}])kurnaz(?:ca|\s+(?:bir|parmak\p{L}*|göz\p{L}*|bakış\p{L}*|gülümse\p{L}*|dil\p{L}*|söz\p{L}*))(?![\p{L}\p{N}])/iu,
  gösterişli: /(?<![\p{L}\p{N}])gösterişli(?:\s+bir)?(?![\p{L}\p{N}])/iu,
  sessiz: /(?<![\p{L}\p{N}])sessizce\s+(?:süzül|kay|ilerle|bak|saklan)\p{L}*/iu,
  hızlı: /(?<![\p{L}\p{N}])hızlı\s+(?:bir\s+(?:hamle|atış|hareket)|tempo\p{L}*)/iu
};

// Planın/denetimin oyunculara sızdığını gösteren kalıplar. "PLAN:" büyük harf ve satır başında
// aranır; NPC'nin "Plan şu..." demesi serbesttir.
const PLAN_LEAK_RES = [
  /<\/?\s*(plan|taslak|düşünce|thinking)\s*>/iu,
  /^\s*\[?\s*(GM\s+)?(PLAN|TASLAK|KONTROL LİSTESİ|DENETİM)\s*\]?\s*:/mu,
  /^\s*\[\s*(GM\s+)?(PLAN|TASLAK|NOT)\s*\]/mu,
  /^\s*#{1,4}\s*(plan|taslak|kontrol listesi|denetim)\b/imu
];

/** Oyunculara gidecek metinde plan/taslak sızıntısı varsa hata mesajı döner. */
export function findPlanLeak(reply) {
  const fields = [];
  for (const e of Array.isArray(reply?.feedEntries) ? reply.feedEntries : []) fields.push(['feedEntries', e?.text]);
  const reports = reply?.npcCustodyPatch?.report;
  for (const report of Array.isArray(reports) ? reports : []) fields.push(['npcCustodyPatch.report', report?.text]);
  fields.push(['scenePatch.summary', reply?.scenePatch?.summary]);
  fields.push(['recapPatch.summary', reply?.recapPatch?.summary]);
  for (const w of Array.isArray(reply?.whispers) ? reply.whispers : []) fields.push(['whispers', w?.text]);
  for (const [where, text] of fields) {
    if (typeof text !== 'string') continue;
    if (PLAN_LEAK_RES.some((re) => re.test(text))) {
      return `${where} içinde plan/taslak/kontrol listesi metni var; oyunculara ve seslendirmeye sızardı`;
    }
  }
  return null;
}

/**
 * GM cevabı uygulandıktan sonra: üslup notlarını üretir ve hafızayı (adı geçenler, açılışlar) günceller.
 * @returns {{ level: string, text: string }[]}
 */
export function reviewReply(state, reply, addedEntries, { actions = [], eventType, sceneChanged = false } = {}) {
  const mem = memoryOf(state);
  const notes = [];
  const turn = state.turnNumber || 0;
  const requestedSceneImg = Array.isArray(reply?.mediaRequests) && reply.mediaRequests.some((m) => m?.kind === 'scene' || m?.kind === 'image');
  if (requestedSceneImg || (reply?.scenePatch?.mediaType === 'image' && String(reply?.scenePatch?.mediaUrl || '').startsWith('/media/'))) {
    mem.scene.lastSceneImageTurn = turn;
  }
  const story = (addedEntries || []).filter((e) => ['narration', 'npc', 'broadcast'].includes(e.type) && e.text);
  const storyText = story.map((e) => e.text).join('\n');
  if (!sceneChanged) {
    const sceneStart = mem.scene.title === state.scene?.title ? mem.scene.sinceTurn : 0;
    const repeat = repeatedNpcDirection(state, story, actions, Math.max(sceneStart, turn - 3));
    if (repeat) {
      notes.push({ level: 'üslup', kind: 'npcBriefRepeat', text: `"${repeat.entry.speaker || 'NPC'}" görev yönlendirmesi ${repeat.previous.turn}. turdaki talimatı yineliyor olabilir. Oyuncunun son sözüne veya hamlesine verilen yeni tepkiyi koru. Görevle ilgili yalnız değişen koşulu söyle.` });
    }
  }

  const patched = new Set(Object.keys(reply?.playerPatches || {}));
  const rolled = new Set((Array.isArray(reply?.pendingRolls) ? reply.pendingRolls : []).map((r) => r?.playerId));

  // 1) Hamlesi karşılıksız kalan oyuncu
  if (eventType === 'player_turn' && story.length) {
    const seen = new Set();
    for (const act of actions) {
      const p = state.players?.[act?.playerId];
      if (!p || seen.has(p.id) || p.alive === false || !String(act.text || '').trim()) continue;
      seen.add(p.id);
      bumpStat(state, 'actionsReviewed');
      if (mentionsPlayer(storyText, p) || patched.has(p.id) || rolled.has(p.id)) continue;
      notes.push({ level: 'üslup', kind: 'unaddressed', text: `${p.name} hamlesinin ("${String(act.text).trim().slice(0, 80)}") anlatıda karşılığı yok: adı geçmedi, yaması veya zarı da yok. Bir sonraki cevapta sonucunu göster.` });
    }
  }

  // 2) NPC/yayın repliğine sahne tasviri karışması
  for (const e of story) {
    if (e.type === 'narration') continue;
    if (/\*[^*\n]{3,}\*|^\s*\([^)]{3,}\)|\([^)]*(?:yor|arak|erek)\)/u.test(e.text)) {
      notes.push({ level: 'üslup', kind: 'npcStage', text: `"${e.speaker || 'NPC'}" repliğinde *yıldızlı* veya (parantezli) sahne tasviri var. Seslendirici bunu da okur; tasviri üstteki narration bloğuna taşı.` });
      break;
    }
  }

  // 3) Tekrarlanan açılış
  const opening = openingOf(addedEntries);
  if (opening && mem.openings.some((o) => sameOpening(o, opening))) {
    notes.push({ level: 'üslup', kind: 'repeatOpening', text: `Anlatı yine aynı kalıpla açıldı ("${opening}…"). Yeni sahne/turda farklı bir duyu, ses veya hareketle aç.` });
  }

  // 4) Uzunluk (seslendirme ve okuma temposu)
  if (storyText.length > LONG_REPLY_CHARS) {
    notes.push({ level: 'üslup', kind: 'tooLong', text: `Anlatı ${storyText.length} karakter; ${LONG_REPLY_CHARS} üstü metin seslendirmede uzun sürer. Bir sonraki turda daha kısa ve vurucu yaz.` });
  }

  // 5) Tek blok duvar paragraf (600+ karakter tek narration bloğu)
  const narrations = story.filter((e) => e.type === 'narration');
  const wall = storyText.length <= LONG_REPLY_CHARS
    ? narrations.find((e) => String(e.text || '').trim().length > WALL_PARAGRAPH_CHARS)
    : null;
  if (wall) {
    notes.push({ level: 'üslup', kind: 'wallParagraph', text: `Tek bir SAHNE bloğu ${String(wall.text).trim().length} karakter (duvar metin). Okuma ve seslendirme ritmi için 2–3 kısa narration bloğuna böl.` });
  }

  // 6) Zar öncesi uzun anlatı (çift anlatım riski)
  const hasPendingRolls = Array.isArray(reply?.pendingRolls) && reply.pendingRolls.length > 0;
  const narrationTotalChars = narrations.reduce((sum, e) => sum + String(e.text || '').trim().length, 0);
  if (hasPendingRolls && storyText.length <= LONG_REPLY_CHARS && narrationTotalChars > PRE_ROLL_NARRATION_CHARS) {
    notes.push({ level: 'üslup', kind: 'preRollLong', text: `Zar istenen turda anlatı ${narrationTotalChars} karakter; zar öncesinde 2–3 cümleyle anlık gerilimi kurup asıl tasviri zar sonucuna sakla.` });
  }

  // 7) Ünlem enflasyonu
  const exclamations = (storyText.match(/!/g) || []).length;
  const sentences = Math.max(1, (storyText.match(/[.!?…]+/g) || []).length);
  if (exclamations >= EXCLAMATION_MIN_COUNT && (exclamations / sentences) >= EXCLAMATION_MAX_RATIO) {
    notes.push({ level: 'üslup', kind: 'exclamationFlood', text: `Anlatıda fazla ünlem (!) var (${exclamations} ünlem / ${sentences} cümle). Nokta ve kısa cümle gerilimi daha iyi taşır; tur başına en fazla 1–2 ünlem kullan.` });
  }

  // 8) "1-2-3 seçenek menüsü" okuyan NPC repliği
  for (const e of story) {
    if (e.type !== 'npc') continue;
    if (NPC_MENU_RES.some((re) => re.test(e.text))) {
      notes.push({ level: 'üslup', kind: 'npcMenu', text: `"${e.speaker || 'NPC'}" repliği doğal diyalogdan çok 1-2-3 seçenek menüsü gibi tınlıyor. NPC yalnız kendi isteğini/korkusunu söylesin; seçenekleri oyuncular çıkarsın.` });
      break;
    }
  }

  // 9) Klişe geçiş / benzetme tekrarı (aynı turda 2+ veya son 2 turda tekrar)
  const matchedCliches = CLICHE_PATTERNS.filter((c) => c.re.test(storyText)).map((c) => c.label);
  const recentSet = new Set(
    (mem.recentCliches || [])
      .filter((c) => typeof c?.turn === 'number' && turn - c.turn >= 0 && turn - c.turn <= CLICHE_WINDOW_TURNS)
      .map((c) => c.label)
  );
  const repeatedCliches = matchedCliches.filter((l) => recentSet.has(l));
  if (matchedCliches.length >= 2 || repeatedCliches.length > 0) {
    const shown = [...new Set([...repeatedCliches, ...matchedCliches])].slice(0, 3).join(', ');
    notes.push({ level: 'üslup', kind: 'clicheRepeat', text: `Tekrarlanan kalıp ifade kullanıldı (${shown}). Aynı geçiş ve benzetmeler yerine sahneye özgü somut ayrıntılar kullan.` });
  }

  // 10) Oyuncunun [Tarz: ...] etiketini anlatıya sıfat diye kopyalama
  if (eventType === 'player_turn' && narrations.length) {
    const narrationText = narrations.map((e) => e.text).join('\n');
    const echoed = [];
    const checkedStyles = new Set();
    for (const act of actions) {
      const st = act?.style || parseActionExtras(act?.text).style;
      if (!st || checkedStyles.has(st) || !STYLE_ECHO_RES[st]) continue;
      checkedStyles.add(st);
      if (STYLE_ECHO_RES[st].test(narrationText)) echoed.push(st);
    }
    if (echoed.length) {
      notes.push({ level: 'üslup', kind: 'styleEcho', text: `Oyuncunun [Tarz: ${echoed.join(', ')}] etiketi anlatıya sıfat olarak kopyalanmış. Tarzı kelimesiyle değil, somut eylem ve sonuçla göster.` });
    }
  }

  // Önerilerin karşılık bulup bulmadığı (karne için; GM'e not üretmez)
  const addressed = (pid) => {
    const p = state.players?.[pid];
    return Boolean(p) && (mentionsPlayer(storyText, p) || patched.has(pid) || rolled.has(pid));
  };
  const npcText = story.filter((e) => e.type !== 'narration').map((e) => e.text).join('\n');
  bumpStat(state, 'gmReplies');
  bumpStat(state, 'quietAnswered', mem.pending.quiet.filter(addressed).length);
  bumpStat(state, 'habitsAnswered', mem.pending.habits.filter((pid) => mentionsPlayer(npcText, state.players?.[pid])).length);
  // Anılar: GM kullandığı anıları reply.usedCallbacks ile bildirir; kullanılan anı bir daha önerilmez
  const used = new Set(Array.isArray(reply?.usedCallbacks) ? reply.usedCallbacks.filter((id) => typeof id === 'string') : []);
  for (const m of mem.moments) if (used.has(m.id) && m.usedTurn == null) m.usedTurn = turn;
  bumpStat(state, 'callbacksAnswered', mem.pending.callbacks.filter((c) => used.has(c.id)).length);
  const progressed = trackScene(state);
  if (mem.pending.tempo && progressed) bumpStat(state, 'tempoAnswered');
  if (mem.pending.recap && isObj(reply?.recapPatch)) bumpStat(state, 'recapWritten');
  mem.pending = { quiet: [], habits: [], callbacks: [], tempo: false, recap: false };
  for (const n of notes) if (n.kind) bumpStat(state, n.kind);

  // Hafızayı güncelle
  for (const p of Object.values(state.players || {})) {
    if (p && (mentionsPlayer(storyText, p) || patched.has(p.id) || rolled.has(p.id))) mem.lastMentionedTurn[p.id] = turn;
  }
  if (opening) mem.openings = [...mem.openings, opening].slice(-OPENINGS_LIMIT);
  if (matchedCliches.length) {
    mem.recentCliches = [...(mem.recentCliches || []), ...matchedCliches.map((label) => ({ turn, label }))].slice(-12);
  }
  rememberNpcLines(state, addedEntries, turn);

  return notes;
}
