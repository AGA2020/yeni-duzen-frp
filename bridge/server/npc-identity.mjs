// v4.61: NPC kimliği ve sabit ses (4 Aralık incelemesi 28–29).
// Aynı NPC farklı etiketle konuştu ("ASAYİŞ SUBAYI KAEL" / "SUBAY KAEL (ESİR)") ve ilk replikleri farklı sesle
// okundu. Köprü her NPC repliğini kodeks kimliğine bağlar (`npcId`) ve o NPC'nin ilk aldığı sesi hatırlar:
// sonraki repliklerde etiket değişse de ses aynı kalır.
// v4.93: ses NPC'nin cinsiyetine uyar. 6 Aralık: Kuzgun (kadın) etiketinde tanıdık bir ad/söz olmadığı için
// varsayılan erkek sesi aldı ve 20 tur öyle konuştu; GM'in yazdığı "female_warm" da tanınmadı.
// Cinsiyet sırası: replikteki voice > kodeks gender/voice > ad listesi > dosyadaki tanım ("kadın ses").
import { speakerWords } from './portraits.mjs';
import { pickVoiceForEntry } from '../tts.mjs';
import { foldTr } from '../npc-cast.mjs';

/** Gemini TTS hazır sesleri (GM `voice` alanında bunlardan birini ya da "kadın"/"erkek" yazabilir). */
export const TTS_VOICES = Object.freeze([
  'Zephyr', 'Puck', 'Charon', 'Kore', 'Fenrir', 'Leda', 'Orus', 'Aoede', 'Callirrhoe', 'Autonoe',
  'Enceladus', 'Iapetus', 'Umbriel', 'Algieba', 'Despina', 'Erinome', 'Algenib', 'Rasalgethi', 'Laomedeia', 'Achernar',
  'Alnilam', 'Schedar', 'Gacrux', 'Pulcherrima', 'Achird', 'Zubenelgenubi', 'Vindemiatrix', 'Sadachbia', 'Sadaltager', 'Sulafat'
]);
const VOICE_BY_LOWER = new Map(TTS_VOICES.map((v) => [v.toLowerCase(), v]));
const GENDER_VOICE = { kadin: 'Aoede', kadın: 'Aoede', female: 'Aoede', erkek: 'Fenrir', male: 'Fenrir' };
// Unvanlar kişiyi belirlemez ("Subay Kael" ile "Subay Demir" ayrı kişiler)
const GENERIC = new Set(['asayiş', 'asayis', 'subay', 'subayi', 'subayı', 'nöbetçi', 'nobetci', 'devriye', 'komutan', 'başkan', 'baskan',
  'çavuş', 'cavus', 'doktor', 'genç', 'genc', 'kurtarilan', 'kurtarılan', 'esir', 'yayin', 'yayın', 'acil', 'telsiz', 'sürücü', 'surucu']);
export const VOICE_MEMORY_MAX = 60;

/** GM'in yazdığı ses: hazır ses adı ya da cinsiyet; tanınmazsa null. */
export function cleanVoiceName(raw) {
  const v = String(raw || '').trim().toLocaleLowerCase('tr-TR');
  if (!v) return null;
  const req = voiceRequest(raw);
  return VOICE_BY_LOWER.get(v) || GENDER_VOICE[v] || (req?.gender ? GENDER_VOICE[req.gender === 'f' ? 'female' : 'male'] : null);
}

// Gemini hazır seslerinin cinsiyeti (gerisi erkek)
const FEMALE_VOICES = new Set(['Zephyr', 'Kore', 'Leda', 'Aoede', 'Callirrhoe', 'Autonoe', 'Despina', 'Erinome', 'Laomedeia',
  'Achernar', 'Gacrux', 'Pulcherrima', 'Vindemiatrix', 'Sulafat']);
/** Hazır sesin cinsiyeti: 'f' | 'm' | null (tanınmayan ad). */
export function voiceGender(name) {
  const v = VOICE_BY_LOWER.get(String(name || '').toLowerCase());
  if (!v) return null;
  return FEMALE_VOICES.has(v) ? 'f' : 'm';
}
// Cinsiyete göre ses değişince sırayla denenir (başka NPC'nin kullandığı ses atlanır)
const VOICE_POOL = {
  f: ['Aoede', 'Kore', 'Leda', 'Despina', 'Gacrux', 'Erinome', 'Sulafat', 'Autonoe'],
  m: ['Fenrir', 'Orus', 'Algenib', 'Iapetus', 'Alnilam', 'Schedar', 'Enceladus', 'Umbriel']
};
const GENDER_STYLE = {
  f: 'clear steady female resistance voice, tense and controlled in a dark occupied land',
  m: 'gritty weathered male survivor speaking urgently in a dark occupied land'
};

/** "kadın", "female_warm", "erkek sesi", "K" … → 'f' | 'm' | null. */
export function parseGender(raw) {
  const v = foldTr(raw).trim();
  if (!v) return null;
  if (/^(k|f|w)$/.test(v) || /^(kadin|kiz|female|woman|girl|bayan|hanim)/.test(v)) return 'f';
  if (/^(e|m)$/.test(v) || /^(erkek|male|man|boy|bay\b|adam)/.test(v)) return 'm';
  return null;
}

/** GM'in `voice` alanı: { voice } (hazır ses) | { gender } | null (tanınmadı). */
export function voiceRequest(raw) {
  const v = String(raw || '').trim();
  if (!v) return null;
  const name = VOICE_BY_LOWER.get(v.toLowerCase());
  if (name) return { voice: name };
  const gender = parseGender(v);
  return gender ? { gender } : null;
}

const FEMALE_NAMES = new Set(('suna elena maya ayse fatma zeynep elif selin ece defne nehir leyla derya gul gulsen emine hatice merve '
  + 'esra ebru sibel aylin asli buse irem ipek nazli seda sevgi songul tugba yasemin zehra hulya nur nurcan sevim filiz canan dilek '
  + 'ozlem pinar hande melis melek aysel sule berna nilufer gamze serap meltem ana anna maria sara sarah lena nora irina olga katya '
  + 'mira eva ingrid helga greta vera nadia natasha sofia lara mila rosa ruth marta agnieszka svetlana').split(' '));
const MALE_NAMES = new Set(('marek tarik lukas kael kerim demir henrik hakki ahmet mehmet ali can emre murat mustafa hasan huseyin '
  + 'ibrahim ismail yusuf omer osman burak cem kemal orhan selim serkan volkan yilmaz ozan dogan erkan hakan kaan onur tolga '
  + 'ugur recep halil ramazan sinan levent tarkan anton ivan viktor piotr jan karl hans erik sven lars nikolai dmitri alexei yuri '
  + 'boris milan stefan tomas pavel jakub').split(' '));
// Kişinin kendisini anlatan çıplak sözler ("kadının", "kız kardeşini" gibi başkasını anlatan çekimler sayılmaz)
const FEMALE_MARK = /(?<!\p{L})(kadin|kiz(?! kardes)|hanim|bayan|abla|teyze|nine|woman|female|girl|lady)(?!\p{L})/gu;
const MALE_MARK = /(?<!\p{L})(adam|erkek(?! kardes)|bey|abi|amca|dede|oglan|delikanli|man|male|boy)(?!\p{L})/gu;

/**
 * NPC'nin cinsiyeti: kodeks `gender` > addaki tanıdık ad > dosyada kendisini anlatan söz. Belli değilse null.
 */
export function inferNpcGender(npc, speaker = '') {
  const explicit = parseGender(npc?.gender);
  if (explicit) return explicit;
  const words = foldTr(`${npc?.name || ''} ${speaker || ''}`).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const f = words.some((w) => FEMALE_NAMES.has(w));
  const m = words.some((w) => MALE_NAMES.has(w));
  if (f !== m) return f ? 'f' : 'm';
  const text = foldTr([speaker, npc?.role, npc?.notes, npc?.firstImpression].filter(Boolean).join(' . '));
  const fc = (text.match(FEMALE_MARK) || []).length;
  const mc = (text.match(MALE_MARK) || []).length;
  if (fc !== mc) return fc > mc ? 'f' : 'm';
  return null;
}

/** Profili cinsiyete uydurur: ses tutuyorsa aynen, tutmuyorsa havuzdan başka NPC'nin kullanmadığı ses. */
function fitProfile(base, gender, used) {
  if (!gender || voiceGender(base.voiceName) === gender) return { voiceName: base.voiceName, filter: base.filter, style: base.style };
  const pool = VOICE_POOL[gender];
  const voiceName = pool.find((v) => !used.has(v)) || pool[0];
  return { voiceName, filter: base.filter, style: GENDER_STYLE[gender] };
}

/**
 * Konuşmacı etiketinden kodeksteki NPC: önce kimlik, sonra addaki ayırt edici bir kelime (≥4 harf, unvan değil).
 * Birden fazla NPC uyarsa en uzun eşleşen kelimeye sahip olan; hiçbiri yoksa null.
 */
export function npcForSpeaker(speaker, codexNpcs = [], npcId = null) {
  const npcs = Array.isArray(codexNpcs) ? codexNpcs.filter((n) => n && n.id) : [];
  if (npcId) {
    const byId = npcs.find((n) => n.id === npcId);
    if (byId) return byId;
  }
  const words = speakerWords(speaker).filter((w) => w.length >= 4 && !GENERIC.has(w));
  if (!words.length) return null;
  let best = null;
  let bestLen = 0;
  for (const npc of npcs) {
    const nameWords = new Set(speakerWords(`${npc.name || ''} ${String(npc.id).replace(/_/g, ' ')}`).filter((w) => !GENERIC.has(w)));
    for (const w of words) {
      if (nameWords.has(w) && w.length > bestLen) {
        best = npc;
        bestLen = w.length;
      }
    }
  }
  return best;
}

const voiceKeyOf = (entry, npc) => (npc ? `id:${npc.id}` : (entry.npcId ? `id:${entry.npcId}` : `sp:${speakerWords(entry.speaker).filter((w) => !GENERIC.has(w)).join(' ')}`));

/**
 * GM cevabındaki NPC/yayın kayıtlarına kimlik ve sabit ses bağlar (kayıtları yerinde değiştirir).
 * `state.voiceMemory`: anahtar (kodeks kimliği ya da etiket) → { voiceName, filter, style }.
 * Ses önceliği: GM'in bu kayıtta yazdığı `voice` > kodeksteki `voice` > hafızadaki ses > etiketten seçilen ses.
 * Döner: GM'e gidecek notlar (tanınmayan ses adı).
 */
export function bindNpcVoices(state, entries, rawItems = []) {
  const notes = [];
  if (!state.voiceMemory || typeof state.voiceMemory !== 'object') state.voiceMemory = {};
  const mem = state.voiceMemory;
  (entries || []).forEach((entry, i) => {
    if (!entry || (entry.type !== 'npc' && entry.type !== 'broadcast')) return;
    const raw = rawItems[i] || {};
    const npc = npcForSpeaker(entry.speaker, state.codex?.npcs, typeof raw.npcId === 'string' ? raw.npcId.trim() : null);
    if (npc) entry.npcId = npc.id;
    else if (typeof raw.npcId === 'string' && /^[\w-]{2,48}$/.test(raw.npcId.trim())) entry.npcId = raw.npcId.trim();
    const key = voiceKeyOf(entry, npc);
    if (key === 'sp:') return;
    const asked = voiceRequest(raw.voice);
    if (raw.voice && !asked) notes.push(`"${String(raw.voice).slice(0, 30)}" tanınan bir ses değil (${entry.speaker}); hazır ses adı (ör. Kore, Aoede, Fenrir, Orus) ya da "kadın"/"erkek" yaz.`);
    const fromCodex = voiceRequest(npc?.voice);
    const base = pickVoiceForEntry({ type: entry.type, speaker: npc?.name || entry.speaker });
    const pinnedVoice = asked?.voice || fromCodex?.voice || null;
    const gender = asked?.gender || (asked?.voice ? voiceGender(asked.voice) : null)
      || parseGender(npc?.gender) || fromCodex?.gender || (fromCodex?.voice ? voiceGender(fromCodex.voice) : null)
      || inferNpcGender(npc, entry.speaker);
    const used = new Set(Object.entries(mem).filter(([k]) => k !== key).map(([, p]) => p?.voiceName).filter(Boolean));
    let profile = mem[key];
    if (pinnedVoice) {
      if (profile?.voiceName !== pinnedVoice) {
        const style = voiceGender(pinnedVoice) === voiceGender(base.voiceName) ? base.style : GENDER_STYLE[voiceGender(pinnedVoice)];
        profile = { voiceName: pinnedVoice, filter: base.filter, style, pinned: true };
      }
    } else if (!profile || (gender && voiceGender(profile.voiceName) !== gender && (!profile.pinned || asked?.gender))) {
      // Yeni NPC ya da hatırlanan ses cinsiyetine uymuyor (GM'in seçtiği ses yalnız GM'in yeni isteğiyle değişir)
      if (!profile && !gender && npc) {
        notes.push(`${npc.name || npc.id} için cinsiyet belli değil; ${voiceGender(base.voiceName) === 'f' ? 'kadın' : 'erkek'} ses (${base.voiceName}) seçildi ve bundan sonra hep o ses kullanılacak. Yanlışsa codexAdd.npcs[].gender: "kadın"/"erkek" yaz.`);
      }
      profile = { ...fitProfile(profile && !gender ? profile : base, gender, used), ...(asked?.gender ? { pinned: true } : {}) };
    }
    mem[key] = { voiceName: profile.voiceName, filter: profile.filter, style: profile.style, ...(profile.pinned ? { pinned: true } : {}) };
    entry.voice = profile.voiceName;
  });
  const keys = Object.keys(mem);
  if (keys.length > VOICE_MEMORY_MAX) for (const k of keys.slice(0, keys.length - VOICE_MEMORY_MAX)) delete mem[k];
  return notes;
}

/** TTS için kaydın sabit ses profili (yoksa null; tts.mjs etiketten seçer). */
export function voiceProfileFor(state, entry) {
  if (!entry || (entry.type !== 'npc' && entry.type !== 'broadcast')) return null;
  const mem = state?.voiceMemory || {};
  const key = entry.npcId ? `id:${entry.npcId}` : `sp:${speakerWords(entry.speaker).filter((w) => !GENERIC.has(w)).join(' ')}`;
  const p = mem[key];
  return p ? { voiceName: p.voiceName, filter: p.filter, style: p.style } : null;
}
