// v4.61: NPC kimliği ve sabit ses (4 Aralık incelemesi 28–29).
// Aynı NPC farklı etiketle konuştu ("ASAYİŞ SUBAYI KAEL" / "SUBAY KAEL (ESİR)") ve ilk replikleri farklı sesle
// okundu. Köprü her NPC repliğini kodeks kimliğine bağlar (`npcId`) ve o NPC'nin ilk aldığı sesi hatırlar:
// sonraki repliklerde etiket değişse de ses aynı kalır.
import { speakerWords } from './portraits.mjs';
import { pickVoiceForEntry } from '../tts.mjs';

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
  return VOICE_BY_LOWER.get(v) || GENDER_VOICE[v] || null;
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
    const asked = cleanVoiceName(raw.voice);
    if (raw.voice && !asked) notes.push(`"${String(raw.voice).slice(0, 30)}" tanınan bir ses değil (${entry.speaker}); hazır ses adı (ör. Kore, Aoede, Fenrir, Orus) ya da "kadın"/"erkek" yaz.`);
    const fromCodex = cleanVoiceName(npc?.voice);
    const base = pickVoiceForEntry({ type: entry.type, speaker: npc?.name || entry.speaker });
    const pinned = asked || fromCodex;
    let profile = mem[key];
    if (pinned && profile?.voiceName !== pinned) profile = { ...base, voiceName: pinned };
    if (!profile) profile = { voiceName: base.voiceName, filter: base.filter, style: base.style };
    mem[key] = { voiceName: profile.voiceName, filter: profile.filter, style: profile.style };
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
  return mem[key] || null;
}
