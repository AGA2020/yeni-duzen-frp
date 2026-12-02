// Yazım Yardımı — GM'in "Planla → Yaz → Denetle" döngüsü için köprü tarafı hafıza ve denetim.
// Saf fonksiyonlar: durum (state.writingMemory) dışarıdan verilir, burada dosya/ağ erişimi yoktur.
// Hepsi sezgiseldir: GM'e yalnızca ipucu ve "üslup" notu üretir, oyun durumunu asla değiştirmez.

const HISTORY_LIMIT = 6;      // oyuncu başına tutulan son hamle sayısı
const HABIT_WINDOW = 4;       // alışkanlık için bakılan son hamle sayısı
const HABIT_MIN_COUNT = 3;    // pencerede en az bu kadar aynı tür hamle
const HABIT_COOLDOWN = 4;     // aynı alışkanlık en erken bu kadar tur sonra tekrar önerilir
const QUIET_AFTER = 2;        // bu kadar GM turu boyunca adı geçmeyen oyuncu "sessiz" sayılır
const OPENINGS_LIMIT = 4;
const LONG_REPLY_CHARS = 2600;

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

export function emptyWritingMemory() {
  return { actionHistory: {}, lastMentionedTurn: {}, openings: [], habitFlags: {} };
}

function memoryOf(state) {
  const m = state.writingMemory && typeof state.writingMemory === 'object' ? state.writingMemory : {};
  state.writingMemory = {
    actionHistory: m.actionHistory && typeof m.actionHistory === 'object' ? m.actionHistory : {},
    lastMentionedTurn: m.lastMentionedTurn && typeof m.lastMentionedTurn === 'object' ? m.lastMentionedTurn : {},
    openings: Array.isArray(m.openings) ? m.openings : [],
    habitFlags: m.habitFlags && typeof m.habitFlags === 'object' ? m.habitFlags : {}
  };
  return state.writingMemory;
}

/** Oyuncu turu gönderildiğinde hamleleri oyuncu başına kısa geçmişe ekler. */
export function recordActions(state, actions, turn) {
  const mem = memoryOf(state);
  for (const act of actions || []) {
    const text = String(act?.text ?? '').trim();
    if (!text || !act.playerId || !state.players?.[act.playerId]) continue;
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

/** Tur paketindeki `writingAid` alanı: planlama için hazır malzeme. */
export function buildWritingAid(state, { habits = [] } = {}) {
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
  return {
    reminder: 'Önce kısa plan (her hamleye bir sonuç, zarlara sadakat, 1 komplikasyon, konuşan NPC ve niyeti, net bir seçimle kapanış), sonra yaz, sonra denetle. Planı ASLA outbox\'a yazma.',
    quietPlayers,
    recentOpenings: mem.openings.slice(-OPENINGS_LIMIT),
    habits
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
export function reviewReply(state, reply, addedEntries, { actions = [], eventType } = {}) {
  const mem = memoryOf(state);
  const notes = [];
  const turn = state.turnNumber || 0;
  const story = (addedEntries || []).filter((e) => ['narration', 'npc', 'broadcast'].includes(e.type) && e.text);
  const storyText = story.map((e) => e.text).join('\n');

  const patched = new Set(Object.keys(reply?.playerPatches || {}));
  const rolled = new Set((Array.isArray(reply?.pendingRolls) ? reply.pendingRolls : []).map((r) => r?.playerId));

  // 1) Hamlesi karşılıksız kalan oyuncu
  if (eventType === 'player_turn' && story.length) {
    const seen = new Set();
    for (const act of actions) {
      const p = state.players?.[act?.playerId];
      if (!p || seen.has(p.id) || p.alive === false || !String(act.text || '').trim()) continue;
      seen.add(p.id);
      if (mentionsPlayer(storyText, p) || patched.has(p.id) || rolled.has(p.id)) continue;
      notes.push({ level: 'üslup', text: `${p.name} hamlesinin ("${String(act.text).trim().slice(0, 80)}") anlatıda karşılığı yok: adı geçmedi, yaması veya zarı da yok. Bir sonraki cevapta sonucunu göster.` });
    }
  }

  // 2) NPC/yayın repliğine sahne tasviri karışması
  for (const e of story) {
    if (e.type === 'narration') continue;
    if (/\*[^*\n]{3,}\*|^\s*\([^)]{3,}\)|\([^)]*(?:yor|arak|erek)\)/u.test(e.text)) {
      notes.push({ level: 'üslup', text: `"${e.speaker || 'NPC'}" repliğinde *yıldızlı* veya (parantezli) sahne tasviri var. Seslendirici bunu da okur; tasviri üstteki narration bloğuna taşı.` });
      break;
    }
  }

  // 3) Tekrarlanan açılış
  const opening = openingOf(addedEntries);
  if (opening && mem.openings.some((o) => sameOpening(o, opening))) {
    notes.push({ level: 'üslup', text: `Anlatı yine aynı kalıpla açıldı ("${opening}…"). Yeni sahne/turda farklı bir duyu, ses veya hareketle aç.` });
  }

  // 4) Uzunluk (seslendirme ve okuma temposu)
  if (storyText.length > LONG_REPLY_CHARS) {
    notes.push({ level: 'üslup', text: `Anlatı ${storyText.length} karakter; ${LONG_REPLY_CHARS} üstü metin seslendirmede uzun sürer. Bir sonraki turda daha kısa ve vurucu yaz.` });
  }

  // Hafızayı güncelle
  for (const p of Object.values(state.players || {})) {
    if (p && (mentionsPlayer(storyText, p) || patched.has(p.id) || rolled.has(p.id))) mem.lastMentionedTurn[p.id] = turn;
  }
  if (opening) mem.openings = [...mem.openings, opening].slice(-OPENINGS_LIMIT);

  return notes;
}
