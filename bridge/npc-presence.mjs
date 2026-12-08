// v4.91: NPC'nin nerede olduğu unutulmasın. 6 Aralık: Lukas Tur 15'te İstasyon 9'da son kez konuştu; ekip
// yola çıktı, kız kardeşi Maya kampa geldi ama Lukas 29 tur boyunca hiç anılmadı, gidişi de anlatılmadı.
// Sahnedekiler listesi mekânla sıfırlandığı için köprü bunu fark etmiyordu.
//  - Kodeks NPC'sine köprünün yazdığı açık alanlar: seenTurn / seenAt (son görüldüğü tur ve sahne; oyuncular
//    gördü, sır değildir) ve statusTurn (GM'in durumu/yerini en son yazdığı tur).
//  - Unutulan NPC: hayatta, ekibe dost (güven ≥ 1), UNUTMA_TURU turdan uzun süredir görünmüyor ve o zamandan
//    beri durumu yazılmamış → GM'e not (aynı NPC için en çok UNUTMA_TURU turda bir).
//  - Kart eşleme: gm_secret/npcs.json'daki id kodekste yoksa kart adıyla kodeks NPC'sine bağlanır.
// Saf fonksiyonlar; dosya okumaz (story ve kartlar dışarıdan verilir).
import { foldTr } from './npc-cast.mjs';

export const FORGOTTEN_TURNS = 10;
// \b Türkçe harfle (Ö) başlayan kelimede çalışmaz; yalnız ASCII kelimelerde kullanılır
const DEAD_RE = /(öl[üd]|ölmüş|\bkia\b|\bdead\b|hayatını kaybetti|şehit)/iu;
/** Köprünün kodeks NPC'sine yazdığı alanlar; GM codexAdd ile yazamaz. */
export const PRESENCE_FIELDS = ['seenTurn', 'seenAt', 'statusTurn'];

const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const codexNpcs = (state) => (Array.isArray(state?.codex?.npcs) ? state.codex.npcs.filter((n) => n?.id) : []);
// Unvanlar ad sayılmaz: "Komutan Elena Varga" anlatıda "Elena" diye geçer
const TITLE_WORDS = new Set(['komutan', 'onbasi', 'cavus', 'subay', 'subayi', 'asayis', 'chairman', 'baskan', 'ihtiyar', 'bagci',
  'doktor', 'dr', 'yuzbasi', 'tegmen', 'er', 'bay', 'bayan', 'hanim', 'bey', 'amca', 'teyze', 'abi', 'abla', 'usta', 'sef', 'kaptan', 'lider']);

/** NPC'nin anlatıda geçebilecek ad kelimeleri (unvansız, parantezsiz) + id parçaları. */
export function npcNameWords(npc) {
  const name = foldTr(String(npc?.name || '').replace(/\([^)]*\)/g, ' ').replace(/["“”«»]/g, ' '));
  const words = name.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3 && !TITLE_WORDS.has(w));
  if (!words.length) words.push(...foldTr(npc?.id).split(/[_\-\s]+/).filter((w) => w.length >= 3 && !TITLE_WORDS.has(w)));
  return [...new Set(words)];
}

/** Metinde NPC'nin ad kelimelerinden biri kelime başında geçiyor mu (ekler serbest: "Elena'yı"). */
export function namesNpc(text, npc) {
  const t = foldTr(text);
  if (!t) return false;
  return npcNameWords(npc).some((w) => new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u').test(t));
}

/** Çift tırnak içi (replikler) atılır: Kael'in "Lukas'tan aldığınız verici" demesi Lukas'ı sahneye koymaz. */
const unquoted = (text) => String(text || '').replace(/"[^"]*"|“[^”]*”|«[^»]*»/g, ' ');

/** Bir akış/hikâye kaydında hangi kodeks NPC'leri sahnede: konuşan (npcId ya da ad) + anlatıda anılan. */
export function npcsPresentIn(entry, npcs) {
  if (!entry || typeof entry !== 'object') return [];
  const type = entry.type || entry.kind;
  if (type === 'npc' || type === 'broadcast') {
    if (entry.npcId) return npcs.filter((n) => n.id === entry.npcId);
    return npcs.filter((n) => namesNpc(entry.speaker, n));
  }
  if (type === 'narration') {
    const text = unquoted(entry.text);
    return npcs.filter((n) => namesNpc(text, n));
  }
  return [];
}

/** Bu cevabın akışında görünen NPC'lerin seenTurn/seenAt alanlarını günceller. Döner: güncellenen id'ler. */
export function markNpcsSeen(state, entries, turn = state.turnNumber || 0, place = state.scene?.title, excludedIds = new Set()) {
  const npcs = codexNpcs(state).filter((npc) => !excludedIds.has(npc.id));
  const seen = new Set();
  for (const e of Array.isArray(entries) ? entries : []) for (const n of npcsPresentIn(e, npcs)) seen.add(n.id);
  for (const n of npcs) {
    if (!seen.has(n.id)) continue;
    n.seenTurn = turn;
    if (clip(place, 80)) n.seenAt = clip(place, 80);
  }
  return [...seen];
}

/**
 * Eski kampanyalar için bir kez: hikâye kitabından (story.jsonl kayıtları) son görülmeyi doldurur.
 * Yalnız seenTurn'ü olmayan NPC'lere yazar. Döner: doldurulan id'ler.
 */
export function backfillNpcSeen(state, story = []) {
  const npcs = codexNpcs(state).filter((n) => typeof n.seenTurn !== 'number');
  if (!npcs.length) return [];
  const found = {};
  let place = null;
  for (const rec of Array.isArray(story) ? story : []) {
    if (!rec || typeof rec !== 'object') continue;
    if (rec.kind === 'scene' && rec.title) place = rec.title;
    const turn = Number(rec.turn);
    if (!Number.isFinite(turn)) continue;
    // Hikâye kitabında NPC repliğinin konuşanı `speaker`, türü `kind`
    for (const n of npcsPresentIn({ ...rec, type: rec.kind }, npcs)) found[n.id] = { turn, place };
  }
  for (const n of npcs) {
    const f = found[n.id];
    if (!f) continue;
    n.seenTurn = f.turn;
    if (clip(f.place, 80)) n.seenAt = clip(f.place, 80);
  }
  return Object.keys(found);
}

function presenceMem(state) {
  if (!state.npcPresence || typeof state.npcPresence !== 'object') state.npcPresence = {};
  const m = state.npcPresence;
  if (!m.notedTurn || typeof m.notedTurn !== 'object') m.notedTurn = {};
  if (!Array.isArray(m.aliasNoted)) m.aliasNoted = [];
  return m;
}

/**
 * Uzun süredir görünmeyen dost NPC'ler (tur başına bir kez çağır). Not verilenler hafızaya yazılır.
 * → [{ id, name, seenTurn, seenAt, status, silentTurns }]
 */
export function forgottenNpcs(state, turn = state.turnNumber || 0) {
  const mem = presenceMem(state);
  const out = [];
  for (const n of codexNpcs(state)) {
    if (typeof n.seenTurn !== 'number') continue;
    if (DEAD_RE.test(String(n.status || ''))) continue;
    if ((Number(n.trust) || 0) < 1) continue;
    const silent = turn - n.seenTurn;
    if (silent < FORGOTTEN_TURNS) continue;
    if (typeof n.statusTurn === 'number' && n.statusTurn >= n.seenTurn) continue; // GM yerini yazdı
    const last = mem.notedTurn[n.id];
    if (typeof last === 'number' && turn - last < FORGOTTEN_TURNS) continue;
    mem.notedTurn[n.id] = turn;
    out.push({ id: n.id, name: n.name || n.id, seenTurn: n.seenTurn, seenAt: n.seenAt || null, status: clip(n.status, 80) || null, silentTurns: silent });
  }
  return out;
}

/** GM notu metni (boş liste → null). */
export function forgottenNote(list) {
  if (!list?.length) return null;
  const who = list.map((n) => `${n.name} ${n.silentTurns} turdur yok (son: Tur ${n.seenTurn}${n.seenAt ? ` · ${n.seenAt}` : ''}${n.status ? `; dosyada "${n.status}"` : ''})`).join('; ');
  return `Uzun süredir görünmeyen dost NPC: ${who}. Oyuncular "nerede?" diye soruyor olabilir. Ya sahneye al (ekiple geldiyse bir anda göster), ya da nerede olduğunu codexAdd.npcs[].status ile yaz (ör. "İstasyon 9'da kaldı · telsizde"). Yerini yazınca bu not susar.`;
}

/**
 * gm_secret/npcs.json listesindeki kartları kodeks kimliklerine bağlar. Kodekste olmayan id adıyla
 * eşleşirse kodeks id'sine taşınır; ilişki hedefleri de çevrilir.
 * → { cards: { codexId: card }, aliases: [{ from, to, name }] }
 */
export function bindCardsToCodex(cardsById, secretList, codexList) {
  const codex = (Array.isArray(codexList) ? codexList : []).filter((n) => n?.id);
  const codexIds = new Set(codex.map((n) => n.id));
  const names = {};
  for (const n of Array.isArray(secretList) ? secretList : []) if (n?.id) names[n.id] = n.name || '';
  const aliases = [];
  const map = {};
  const allIds = [...new Set([...Object.keys(names), ...Object.keys(cardsById || {})])];
  for (const id of allIds) {
    if (codexIds.has(id)) { map[id] = id; continue; }
    const name = names[id] || id;
    const key = foldTr(clip(name, 80));
    const match = codex.find((n) => foldTr(n.name) === key)
      || codex.find((n) => !names[n.id] && npcNameWords({ name }).some((w) => npcNameWords(n).includes(w)));
    if (match && !Object.values(map).includes(match.id) && !names[match.id] && !(cardsById || {})[match.id]) {
      map[id] = match.id;
      aliases.push({ from: id, to: match.id, name: match.name || match.id });
    }
  }
  const cards = {};
  for (const [id, card] of Object.entries(cardsById || {})) {
    const target = map[id];
    if (!target) continue;
    const rels = Array.isArray(card.relations)
      ? card.relations.map((r) => (map[r.to] && map[r.to] !== r.to ? { ...r, to: map[r.to] } : r))
      : null;
    cards[target] = rels ? { ...card, relations: rels } : card;
  }
  return { cards, aliases };
}

/** Bağlanan kartlar için GM'e bir kez not (aynı eşleme tekrar not edilmez). Döner: not metni ya da null. */
export function aliasNote(state, aliases) {
  const mem = presenceMem(state);
  const fresh = (aliases || []).filter((a) => !mem.aliasNoted.includes(`${a.from}>${a.to}`));
  if (!fresh.length) return null;
  for (const a of fresh) mem.aliasNoted.push(`${a.from}>${a.to}`);
  const list = fresh.map((a) => `"${a.from}" → "${a.to}" (${a.name})`).join(', ');
  return `gm_secret/npcs.json'daki şu NPC'lerin id'si kodekste yok; köprü adıyla eşleyip bağladı: ${list}. Kart, ilişki ve sahnedekiler ipuçlarının her zaman tutması için npcs.json'da id'yi kodeksteki gibi yaz.`;
}
