// v4.69: NPC zekâsı I (4 Aralık incelemesi 14).
// 4 Aralık: sahnede duran NPC'ler 6 tur konuşmayınca npcVoices'tan düşüp unutuldu; bir oyuncunun bir NPC'ye
// 9 girişimi hiçbir yere varmadı; yanındaki NPC'nin (abisi) tepkisi hiç gelmedi.
//  - Sahnedekiler (state.sceneCast, tarayıcıya gitmez): GM scenePatch.cast ile yazar; konuşan kodeks NPC'si
//    kendiliğinden eklenir; mekân değişince sıfırlanır. Pakette writingAid.cast olarak HER tur kalır.
//  - Karakter kartı: gm_secret/npcs.json › npcs[].card (temperament, voice, want, fear, quirk, softensTo,
//    angeredBy, relations, romance). GM/arşivci yazar; köprü yalnız okur ve sahnedekilerin kartını pakete koyar.
//  - Tepki ipucu: hamle bir sahne NPC'sini anıyorsa o NPC'nin yumuşatan/kızdıran şeyi ve sahnedeki
//    yakınlarının (relations) bakışı.
//  - İlişki ipliği: aynı oyuncu aynı NPC'yi 5+ hamlede andı ama güven değişmediyse → ilerlet ya da kapat.
import fs from 'node:fs';
import { normalizeNpcTrust, npcIsHeld } from '../docs/items.js';
import { npcEscapePending } from './server/npc-custody.mjs';

export const CAST_MAX = 8;
export const THREAD_STALL = 5;
const THREAD_HINT_GAP = 3;
const CARD_TEXT_FIELDS = ['temperament', 'voice', 'want', 'fear', 'quirk', 'softensTo', 'angeredBy', 'romance'];

const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
// Türkçe büyük/küçük harf ve aksan farkı eşleşmeyi bozmasın ("MAYA'ya", "Tarık" = "tarik")
export const foldTr = (s) => String(s || '').toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/[̀-ͯ]/g, '');

/** NPC'nin metinde anılması: adının ilk kelimesi (ya da id) kelime başında; ekler serbest ("Maya'ya"). */
export function mentionsNpc(text, npc) {
  const t = foldTr(text);
  if (!t || !npc) return false;
  const parts = foldTr(String(npc.name || '').replace(/["“”'(].*$/, '')).split(/\s+/).filter((w) => w.length >= 3);
  return [parts[0], parts.at(-1), foldTr(npc.id)].filter((w) => w && w.length >= 3)
    .some((w) => new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u').test(t));
}

/** Kartı temizle: kısa metinler + en çok 6 ilişki. Geçersizse null. */
export function cleanCard(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const card = {};
  for (const k of CARD_TEXT_FIELDS) if (clip(raw[k], 160)) card[k] = clip(raw[k], 160);
  const rels = (Array.isArray(raw.relations) ? raw.relations : [])
    .map((r) => (r && typeof r === 'object' ? { to: clip(r.to || r.npcId || r.name, 48), kind: clip(r.kind || r.type, 40), note: clip(r.note, 120) } : null))
    .filter((r) => r && r.to && r.kind)
    .map((r) => (r.note ? r : { to: r.to, kind: r.kind }))
    .slice(0, 6);
  if (rels.length) card.relations = rels;
  return Object.keys(card).length ? card : null;
}

/** gm_secret/npcs.json → kartlar ve bunları kodekse bağlamak için kimlikler. */
export function readNpcProfiles(file) {
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    const profiles = Array.isArray(j) ? j : (Array.isArray(j?.npcs) ? j.npcs : []);
    const cards = {};
    const list = [];
    for (const n of profiles) {
      if (!n?.id) continue;
      list.push({ id: String(n.id), name: clip(n.name, 80) });
      const card = cleanCard(n?.card);
      if (card) cards[n.id] = card;
    }
    return { cards, list };
  } catch {
    return { cards: {}, list: [] };
  }
}

const codexNpcs = (state) => (Array.isArray(state?.codex?.npcs) ? state.codex.npcs.filter((n) => n?.id) : []);

export function currentSceneNpcs(state) {
  const cast = state.sceneCast;
  if (cast?.title !== String(state.scene?.title || '') || !Array.isArray(cast?.ids)) return [];
  const npcs = codexNpcs(state);
  return cast.ids.map((id) => npcs.find((npc) => npc.id === id))
    .filter((npc) => npc && !npcEscapePending(state, npc.id));
}

export function offSceneCustodyAid(state, cast = []) {
  const covered = new Set(cast.map((npc) => npc.id));
  const captives = codexNpcs(state)
    .filter((npc) => !covered.has(npc.id) && npcIsHeld(npc) && !npcEscapePending(state, npc.id))
    .map((npc) => {
      const status = clip(npc.status, 160);
      return {
        id: npc.id,
        name: clip(npc.name, 80) || npc.id,
        ...(status ? { status } : {}),
        ...(Number.isInteger(npc.statusTurn) ? { statusTurn: npc.statusTurn } : {})
      };
    });
  if (!captives.length) return undefined;
  return {
    captives,
    hint: 'Bu tutsaklar sahne listesinde yer almıyor. Son bilinen gözetim durumunu güncel olaylarla karşılaştır. Somut bir kaçış fırsatı doğduysa NPC’nin bildiklerine, imkânına ve amacına göre bir girişimde bulunup bulunmayacağına sen karar ver. Nöbetçi girişimi görürse oyuncuları beklemeden durdurmaya çalışır. Sonucu npcCustodyPatch.intercept ile kaydet.'
  };
}

function castMem(state) {
  const m = state.sceneCast && typeof state.sceneCast === 'object' ? state.sceneCast : {};
  if (!Array.isArray(m.ids)) m.ids = [];
  state.sceneCast = m;
  return m;
}

/**
 * GM cevabından sonra sahnedekileri güncelle. Mekân değişince liste sıfırlanır; scenePatch.cast (id ya da ad)
 * listeyi baştan yazar; bu cevapta konuşan kodeks NPC'leri eklenir. Döner: tanınmayan cast adları.
 */
export function updateSceneCast(state, reply, addedEntries = []) {
  const mem = castMem(state);
  const title = String(state.scene?.title || '');
  if (mem.title !== title) { mem.title = title; mem.ids = []; }
  const npcs = codexNpcs(state);
  const unknown = [];
  if (Array.isArray(reply?.scenePatch?.cast)) {
    const ids = [];
    for (const raw of reply.scenePatch.cast.slice(0, CAST_MAX * 2)) {
      const key = foldTr(clip(raw, 60));
      const npc = npcs.find((n) => foldTr(n.id) === key || foldTr(n.name) === key) || npcs.find((n) => mentionsNpc(raw, n) && key.length >= 3);
      if (npc) { if (!ids.includes(npc.id)) ids.push(npc.id); } else if (key) unknown.push(clip(raw, 60));
    }
    mem.ids = ids;
  }
  for (const e of addedEntries) {
    if (e?.type === 'npc' && e.npcId && npcs.some((n) => n.id === e.npcId) && !mem.ids.includes(e.npcId)) mem.ids.push(e.npcId);
  }
  mem.ids = mem.ids.slice(-CAST_MAX);
  return unknown;
}

function threadMem(state) {
  if (!state.npcThreads || typeof state.npcThreads !== 'object') state.npcThreads = {};
  return state.npcThreads;
}

/**
 * Oyuncu turu paketi için: sahnedekiler (kart + son replik + tepki ipucu) ve tıkanan ilişki iplikleri.
 * İplik sayacını günceller (tur başına bir kez çağır). → { cast, threads }
 */
export function castAid(state, actions = [], cards = {}, turn = state.turnNumber || 0) {
  const mem = castMem(state);
  const npcs = codexNpcs(state);
  if (mem.title !== String(state.scene?.title || '')) { mem.title = String(state.scene?.title || ''); mem.ids = []; }
  const present = currentSceneNpcs(state);
  const acts = (Array.isArray(actions) ? actions : []).filter((a) => a?.playerId && clip(a.text, 2000));
  const nameOf = (pid) => state.players?.[pid]?.name || pid;
  const mentionedCaptives = npcs.filter((npc) => !mem.ids.includes(npc.id) && npcIsHeld(npc) && !npcEscapePending(state, npc.id)
    && acts.some((action) => mentionsNpc(action.text, npc)));

  const cast = [...present, ...mentionedCaptives].slice(0, CAST_MAX).map((npc) => {
    const card = cards[npc.id] || null;
    const lines = state.writingMemory?.npcLines?.[`id:${npc.id}`]?.lines || [];
    const entry = { id: npc.id, name: npc.name, trust: normalizeNpcTrust(npc.trust) ?? 0 };
    const role = clip(npc.role, 80);
    const status = clip(npc.status, 160);
    if (role) entry.role = role;
    if (status) entry.status = status;
    if (npcIsHeld(npc)) {
      entry.custody = 'held';
      entry.cooperation = npc.cooperation || 'unknown';
      entry.custodyHint = 'NPC’nin kendi çıkarını ve erişebildiği bilgiyi hesaba kat. Talebe koşul koyabilir, reddedebilir veya bekleyebilir. Sahnede gerçek bir fırsat varsa onu değerlendirebilir. Nöbetçi kaçış girişimini görürse oyuncuları beklemeden durdurmaya çalışır. Sonucu npcCustodyPatch.intercept ile kaydet. İşbirliği kendi başına güven artışı sayılmaz.';
      if (!mem.ids.includes(npc.id)) entry.offScene = true;
    } else if (npc.cooperation) entry.cooperation = npc.cooperation;
    if (npc.trustReason) entry.trustReason = clip(npc.trustReason, 160);
    if (card) entry.card = card; else entry.needsCard = true;
    if (lines.length) entry.lastLine = lines[lines.length - 1].text;
    // Bu turda onu anan oyuncular → kendi tepkisi + sahnedeki yakınlarının bakışı
    const by = acts.filter((a) => mentionsNpc(a.text, npc)).map((a) => nameOf(a.playerId));
    if (by.length) {
      const react = [];
      if (card?.softensTo) react.push(`yumuşatır: ${card.softensTo}`);
      if (card?.angeredBy) react.push(`kızdırır: ${card.angeredBy}`);
      for (const other of present) {
        if (other.id === npc.id) continue;
        const rel = (cards[other.id]?.relations || []).find((r) => foldTr(r.to) === foldTr(npc.id) || mentionsNpc(r.to, npc));
        if (rel) react.push(`sahnede ${other.name}: ${npc.name} için ${rel.kind}${rel.note ? ` (${rel.note})` : ''}`);
      }
      entry.reaction = `${[...new Set(by)].join(', ')} → ${npc.name}${react.length ? ` · ${react.join(' · ')}` : ''}`;
    }
    return entry;
  });

  // İlişki iplikleri: aynı oyuncu + aynı NPC, güven değişmeden 5+ girişim
  const tm = threadMem(state);
  const threads = [];
  for (const a of acts) {
    for (const npc of npcs) {
      if (!mentionsNpc(a.text, npc)) continue;
      const key = `${a.playerId}|${npc.id}`;
      const trust = normalizeNpcTrust(npc.trust) ?? 0;
      const t = tm[key] && typeof tm[key] === 'object' ? tm[key] : { attempts: 0, trustAt: trust, lastTurn: null };
      if (t.lastTurn === turn) continue; // aynı turda bir kez say
      if (t.trustAt !== trust) { t.attempts = 0; t.trustAt = trust; t.lastHint = null; }
      t.attempts += 1;
      t.lastTurn = turn;
      tm[key] = t;
      if (t.attempts >= THREAD_STALL && (t.lastHint == null || turn - t.lastHint >= THREAD_HINT_GAP)) {
        t.lastHint = turn;
        threads.push({
          playerId: a.playerId, npcId: npc.id, attempts: t.attempts, trust,
          hint: `${nameOf(a.playerId)} → ${npc.name}: ${t.attempts} girişim, güven ${trust} hiç değişmedi. Bu ipliği ilerlet (güven, bir itiraf, ikili bir an) ya da NPC’nin ağzından net kapat; “sonra konuşuruz” döngüsüne girme.`
        });
      }
    }
  }
  return { cast, threads };
}
