// v4.55: GM cevabındaki yanlış/uydurma alan adlarını yakalar (saf fonksiyonlar; DOM ve dosya yok).
// 4 Aralık oturumunda GM gece ilerledikçe `scenePatch.video`, `location`/`time`, `audioCue` ve
// üst düzey `clockPatches` yazmaya başladı; köprü bunları sessizce yok saydı ve üç sahne klibi,
// alt başlık, ortam sesi ve iki sayaç güncellemesi kayboldu. Artık bilinen yanlış adlar doğru
// alana çevrilip uygulanır, bilinmeyen alanlar GM'e not düşülür.

/** Köprünün okuduğu üst düzey cevap alanları. */
export const KNOWN_REPLY_KEYS = new Set([
  'sessionId', 'requestId', 'turnNumber', 'phase', 'sectorPatch', 'scenePatch', 'feedEntries',
  'pendingRolls', 'clearPendingRolls', 'playerPatches', 'whispers', 'codexAdd', 'combatPatch',
  'clockPatch', 'mapPatch', 'worldMapPatch', 'tacticalMapPatch', 'triggersPatch', 'stashPatch', 'npcInventoryPatch', 'npcCustodyPatch',
  'promotionPatch', 'recapPatch', 'mediaRequests', 'autoMedia', 'departurePatch', 'campPatch', 'missionId', 'memoryAdd', 'usedCallbacks', 'noises', 'sfx',
  'tts', 'keepReady', 'needBrief', 'needContext', 'liveScene', 'liveScenes', 'continuityPatch', 'profileReview'
]);

/** Zararsız ama kullanılmayan alanlar: GM her tur yazıyor, her tur not düşmek gürültü olur. */
const TOLERATED_REPLY_KEYS = new Set(['status', 'promptHint', 'plan', 'gmPlan', 'writingPlan', 'draft', 'checklist']);

/** Arayüzün ve köprünün okuduğu sahne alanları. */
export const KNOWN_SCENE_KEYS = new Set([
  'title', 'subtitle', 'summary', 'atmosphere', 'mediaType', 'mediaUrl', 'mediaPending',
  'coverAvailable', 'coverNote', 'sfx', 'conditions', 'cast', 'transition'
]);

const VIDEO_RE = /\.(mp4|webm)(\?|$)/i;

/** Zar isteğinde `reason` yerine yazılan alan adları (ilk dolu olan `reason` olur). */
export const ROLL_REASON_ALIASES = ['label', 'text', 'description', 'title', 'action'];

/** GM'in serbest yazdığı ortam adını ses motorunun bildiği ruh haline çevirir (yoksa null). */
export function ambientMoodFromHint(raw) {
  const s = String(raw || '').toLowerCase();
  if (!s) return null;
  if (/combat|battle|fight|çatışma|savaş/.test(s)) return 'combat';
  if (/broadcast|yayın|propaganda/.test(s)) return 'broadcast';
  if (/rain|yağmur/.test(s)) return 'rain_dystopia';
  if (/shelter|hq|quiet|underground|sığınak|karargah|bunker/.test(s)) return 'hq_quiet';
  if (/tension|gergin|stealth|sızma|alarm/.test(s)) return 'tension';
  return null;
}

/**
 * Cevabı yerinde düzeltir. Döner: `{ fixes: string[], unknown: string[] }`
 * - fixes: çevrilen alanlar (GM'e "şunu şöyle yaz" notu)
 * - unknown: hiçbir yere gitmeyen alanlar (GM'e "bu alan yok" notu)
 */
export function normalizeReplyAliases(reply) {
  const fixes = [];
  const unknown = [];
  if (!reply || typeof reply !== 'object' || Array.isArray(reply)) return { fixes, unknown };

  // Üst düzey: clockPatches (çoğul) → clockPatch
  if (Object.hasOwn(reply, 'clockPatches')) {
    const converted = clockPatchFromList(reply.clockPatches);
    if (converted && !reply.clockPatch) reply.clockPatch = converted;
    delete reply.clockPatches;
    fixes.push('`clockPatches` diye bir alan yok, `clockPatch` yaz ({ add: [...], tick: { id: n }, remove: [id] }); bu tur çevrilip uygulandı.');
  }

  // v4.88: 6 Aralık tren baskınında GM zar isteklerine `reason` yerine `label` yazdı; 28 zar
  // oyunculara "Kritik kontrol" diye göründü. Bilinen eş anlamlıları `reason`a çevir.
  if (Array.isArray(reply.pendingRolls)) {
    const used = new Set();
    for (const r of reply.pendingRolls) {
      if (!r || typeof r !== 'object' || Array.isArray(r)) continue;
      const hasReason = typeof r.reason === 'string' && r.reason.trim();
      for (const key of ROLL_REASON_ALIASES) {
        if (!Object.hasOwn(r, key)) continue;
        if (!hasReason && !r.reason && typeof r[key] === 'string' && r[key].trim()) r.reason = r[key].trim();
        delete r[key];
        used.add(key);
      }
    }
    if (used.size) {
      fixes.push(`Zar isteğinde ${[...used].map((k) => `\`${k}\``).join(', ')} diye alan yok; oyuncunun gördüğü zar açıklaması \`reason\` alanıdır. Bu tur çevrilip uygulandı.`);
    }
  }

  const sp = reply.scenePatch;
  if (sp && typeof sp === 'object' && !Array.isArray(sp)) {
    if (Object.hasOwn(sp, 'video')) {
      const url = typeof sp.video === 'string' ? sp.video.trim() : '';
      if (url && !sp.mediaUrl) {
        sp.mediaUrl = url;
        sp.mediaType = VIDEO_RE.test(url) ? 'video' : 'image';
      }
      delete sp.video;
      fixes.push('`scenePatch.video` diye bir alan yok, `mediaUrl` + `mediaType: "video"` yaz; bu tur çevrilip uygulandı.');
    }
    if (Object.hasOwn(sp, 'location') || Object.hasOwn(sp, 'time')) {
      const parts = [sp.location, sp.time].filter((v) => typeof v === 'string' && v.trim()).map((v) => v.trim());
      if (parts.length && !sp.subtitle) sp.subtitle = parts.join(' · ').slice(0, 160);
      delete sp.location;
      delete sp.time;
      fixes.push('`scenePatch.location` / `time` diye alan yok, ikisini `subtitle` içine yaz ("Yer · Saat"); bu tur çevrilip uygulandı.');
    }
    if (Object.hasOwn(sp, 'audioCue')) {
      const cue = sp.audioCue && typeof sp.audioCue === 'object' ? sp.audioCue : {};
      if (typeof cue.sfx === 'string' && cue.sfx.trim() && !reply.sfx) reply.sfx = cue.sfx.trim();
      const mood = ambientMoodFromHint(cue.ambience || cue.ambient || cue.mood);
      if (mood) {
        const sec = reply.sectorPatch && typeof reply.sectorPatch === 'object' ? reply.sectorPatch : {};
        if (!sec.ambientMood) reply.sectorPatch = { ...sec, ambientMood: mood };
      }
      delete sp.audioCue;
      fixes.push('`scenePatch.audioCue` diye alan yok: ses efekti için üst düzey `sfx`, ortam sesi için `sectorPatch.ambientMood` (combat | tension | rain_dystopia | hq_quiet | broadcast) yaz; bu tur çevrilip uygulandı.');
    }
    for (const key of Object.keys(sp)) {
      if (!KNOWN_SCENE_KEYS.has(key)) unknown.push(`scenePatch.${key}`);
    }
  }

  for (const key of Object.keys(reply)) {
    if (!KNOWN_REPLY_KEYS.has(key) && !TOLERATED_REPLY_KEYS.has(key)) unknown.push(key);
  }
  return { fixes, unknown };
}

/** `[{ op: "advance"|"add"|"remove", id, delta, ... }]` listesini `clockPatch` nesnesine çevirir. */
function clockPatchFromList(list) {
  if (!Array.isArray(list)) return list && typeof list === 'object' ? list : null;
  const out = {};
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const op = String(item.op || '').toLowerCase();
    const { op: _op, delta, ...rest } = item;
    if (op === 'add') (out.add ||= []).push(rest);
    else if (op === 'remove' && item.id) (out.remove ||= []).push(item.id);
    else if ((op === 'advance' || op === 'tick') && item.id) {
      out.tick ||= {};
      out.tick[item.id] = (out.tick[item.id] || 0) + (Number(delta ?? item.ticks ?? 1) || 1);
    }
  }
  return Object.keys(out).length ? out : null;
}
