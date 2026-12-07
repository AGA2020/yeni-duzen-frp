// v4.67: Otomatik görsel istekleri (4 Aralık incelemesi 24).
// 4 Aralık: Maya, Kuzgun, Kerim, Demir, Marek defalarca konuştu ama portresiz kaldı; yeni mekânlar eski stok
// videoda geçti. Köprü bunları GM'in yerine ısmarlar, ama yalnız oyuncuların zaten gördüğü bilgiden:
// kodeksteki ad/rol/not ve sahnenin başlığı/özeti. Gizli dosya okunmaz, sır prompt'a giremez.
// GM bir cevapta `autoMedia: false` yazarsa o cevapta otomatik istek yok. Kota doluyken hiç yok.
import { MAX_REQUESTS_PER_REPLY, battlemapLayout } from '../media-jobs.mjs';
import { tacticalReliefEnabled } from '../../docs/tactical-assets.js';

export const AUTO_PORTRAIT_MIN_LINES = 2;
const clip = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

/** Kodeks NPC'sinin akışta kaç repliği var (npcId ile bağlı npc/yayın kayıtları). */
export function npcLineCounts(feed = []) {
  const counts = new Map();
  for (const e of Array.isArray(feed) ? feed : []) {
    if (!e?.npcId || (e.type !== 'npc' && e.type !== 'broadcast')) continue;
    counts.set(e.npcId, (counts.get(e.npcId) || 0) + 1);
  }
  return counts;
}

export function portraitPrompt(npc) {
  const role = clip(npc.role, 120);
  const notes = clip(npc.desc || npc.notes, 300);
  return clip(`${npc.name || npc.id} portresi${role ? `, ${role}` : ''}. ${notes} Göğüsten yukarı, yüz net; karanlık arka plan, dramatik yan ışık.`, 600);
}

export function scenePrompt(scene) {
  const head = [clip(scene?.title, 80), clip(scene?.subtitle, 120)].filter(Boolean).join(' — ');
  const body = clip(scene?.summary || scene?.atmosphere, 500);
  if (!head || !body) return '';
  return clip(`${head}. ${body} Oyuncuların gözünden, insan ölçeğinde sinematik an.`, 700);
}

const AREA_X = (x) => (x < 34 ? 'sol' : x > 66 ? 'sağ' : '');
const AREA_Y = (y) => (y < 22 ? 'üst' : y > 44 ? 'alt' : '');
/** Nesnenin krokideki yeri: "sol üstte", "ortada", "sağda"… */
export function areaOf(x, y) {
  const a = [AREA_X(x), AREA_Y(y)].filter(Boolean).join(' ');
  if (!a) return 'ortada';
  // bulunma eki: sert ünsüzden sonra -t-, ünlü uyumu (sol→solda, sağ→sağda, üst→üstte, alt→altta)
  const cons = /[çfhkpsşt]$/.test(a) ? 't' : 'd';
  const vowel = /[aıou][^aeıioöuü]*$/.test(a) ? 'a' : 'e';
  return `${a}${cons}${vowel}`;
}

/** v4.73: Krokinin başlığı ve sabit nesnelerinin yerleşiminden battlemap prompt'u (yalnız krokide görünen bilgi). */
export function battlemapPrompt(tm) {
  const layout = battlemapLayout(tm).slice(0, 10);
  const title = clip(tm?.title, 80);
  if (!title || layout.length < 2) return '';
  const where = layout.map((p) => `${areaOf(p.x, p.y)} ${clip(p.label, 40)}`).join('; ');
  return clip(`${title} (${clip(tm.environment || 'sokak', 24)}). Yerleşim: ${where}.`, 900);
}

/**
 * Bu GM cevabından sonra köprünün ısmarlayacağı görseller (mediaRequests biçiminde; en çok bir portre ve bir sahne).
 * @param {object} opts.pending  bekleyen işler (listJobs): aynı NPC'ye/sahneye ikinci iş açılmaz
 * @param {string} opts.prevSceneTitle  cevaptan önceki sahne başlığı
 */
export function autoMediaRequests(state, reply, { pending = [], prevSceneTitle = '' } = {}) {
  if (!state || reply?.autoMedia === false || state.mediaQuota) return [];
  const asked = Array.isArray(reply?.mediaRequests) ? reply.mediaRequests.filter((r) => r && typeof r === 'object') : [];
  let room = MAX_REQUESTS_PER_REPLY - asked.length;
  if (room <= 0) return [];
  const memo = state.autoMedia && typeof state.autoMedia === 'object' ? state.autoMedia : {};
  const out = [];

  // Yeni mekân: başlık değişti, GM ne görsel ne video seçti
  const scene = state.scene || {};
  const sp = reply?.scenePatch || {};
  const movedTo = typeof sp.title === 'string' && sp.title.trim() && sp.title.trim() !== prevSceneTitle ? sp.title.trim() : '';
  if (movedTo && !sp.mediaUrl && !sp.video && !scene.mediaPending
    && !asked.some((r) => r.kind === 'scene')
    && !(memo.scenes || []).includes(movedTo)) {
    const prompt = scenePrompt(scene);
    if (prompt) {
      out.push({ id: `auto${Date.now().toString(36).slice(-4)}`, kind: 'scene', prompt, auto: 'scene', title: movedTo });
      room -= 1;
    }
  }

  // v4.73: Yeni saha krokisi battlemap'siz kaldı: GM bu cevapta krokiyi kurdu/değiştirdi, görsel seçmedi, istemedi
  const tm = state.tacticalMap;
  const tp = reply?.tacticalMapPatch;
  if (room > 0 && tm && tp && typeof tp === 'object' && !tm.backdropUrl && !tm.backdropPending && !tacticalReliefEnabled(tm)
    && !asked.some((r) => r.kind === 'battlemap')
    && !pending.some((j) => j.kind === 'battlemap' && !j.result && j.target?.mapTitle === tm.title)
    && !(memo.battlemaps || []).includes(tm.title)) {
    const prompt = battlemapPrompt(tm);
    if (prompt) {
      out.push({ id: `auto${Date.now().toString(36).slice(-4)}`, kind: 'battlemap', prompt, auto: 'battlemap', title: tm.title });
      room -= 1;
    }
  }

  // Portresiz ama en az iki kez konuşmuş kodeks NPC'si (en çok konuşan önce)
  if (room > 0) {
    const counts = npcLineCounts(state.feed);
    const busy = new Set([
      ...asked.filter((r) => r.kind === 'portrait').map((r) => String(r.npcId || '')),
      ...pending.filter((j) => j.kind === 'portrait' && !j.result).map((j) => j.target?.npcId),
      ...(memo.portraits || [])
    ]);
    const npc = (state.codex?.npcs || [])
      .filter((n) => n?.id && !n.portrait && !busy.has(n.id) && (counts.get(n.id) || 0) >= AUTO_PORTRAIT_MIN_LINES)
      .sort((a, b) => (counts.get(b.id) || 0) - (counts.get(a.id) || 0))[0];
    if (npc) out.push({ id: `auto_${npc.id}`, kind: 'portrait', npcId: npc.id, prompt: portraitPrompt(npc), auto: 'portrait', lines: counts.get(npc.id) });
  }
  return out;
}

/** Ismarlananı hatırla: aynı NPC'ye ya da mekâna ikinci kez otomatik istek açılmaz (başarısız olsa da). */
export function rememberAutoMedia(state, requests) {
  if (!requests.length) return;
  const memo = state.autoMedia && typeof state.autoMedia === 'object' ? state.autoMedia : {};
  const portraits = new Set(memo.portraits || []);
  const scenes = new Set(memo.scenes || []);
  const maps = new Set(memo.battlemaps || []);
  for (const r of requests) {
    if (r.auto === 'portrait') portraits.add(r.npcId);
    if (r.auto === 'scene') scenes.add(r.title);
    if (r.auto === 'battlemap') maps.add(r.title);
  }
  state.autoMedia = { portraits: [...portraits].slice(-80), scenes: [...scenes].slice(-40), ...(maps.size ? { battlemaps: [...maps].slice(-40) } : {}) };
}
