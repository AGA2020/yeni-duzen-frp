// v4.72: Kamp aşaması (4 Aralık incelemesi 13 + 21 "kampta toparlanma").
// GM kamp açınca tehlike sayaçları durur; her oyuncu tur başına bir kamp etkinliği seçer. Etkinlik hamle
// metnine "[Kamp: Sohbet → Maya]" etiketi olarak işlenir (P2P protokolü değişmez); köprü ayrıştırıp
// mekaniği uygular, GM sahnesini oynatır. Kamptan çıkış kalkış noktasıyla (departure) olur.
// Saf modül: köprü de tarayıcı da kullanır.
import { STAT_KEYS, STAT_LABELS, normalizeNpcTrust, npcIsHeld } from './items.js';

export const CAMP_ACTIVITIES = {
  dinlen: { label: 'Dinlen', icon: '😴', desc: '−2 stres' },
  sohbet: { label: 'Sohbet', icon: '🗣️', target: 'npc', desc: 'Bir NPC ile baş başa; iyi geçerse güveni artar' },
  sorgula: { label: 'Sorgula', icon: '🔎', target: 'captive', desc: 'Tutsağın cevap verip vermeyeceğini Neon belirler' },
  tamir: { label: 'Tamir', icon: '🔧', desc: 'Silah, araç ya da teçhizat elden geçer; GM bir şey kazandırır' },
  antrenman: { label: 'Antrenman', icon: '🎯', target: 'stat', desc: 'Seçtiğin statla atacağın sonraki zara +1' },
  ikili: { label: 'İkili sahne', icon: '🤝', target: 'player', desc: 'Bir takım arkadaşınla; ikiniz de birbirinizi seçerseniz ikinize −1 stres' }
};
export const CAMP_REST_STRESS = 2;
export const CAMP_TRAIN_BONUS = 1;
const TAG_RE = /\[Kamp:\s*([^\]\n]{1,64})\]/u;

const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const fold = (s) => String(s || '').toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

const tagFields = (content) => content.split(/\s*(?:→|->)\s*/u);

function livingCampNpcs(state) {
  return (state?.codex?.npcs || []).filter((npc) => npc?.id && npc.name && npc.alive !== false
    && !/(öl[üd]|ölmüş|\bkia\b|\bdead\b|hayatını kaybetti|şehit)/iu.test(String(npc.status || '')));
}

/** Camp chat is available through a visible NPC token or the GM's public list for this camp. */
export function campChatTargets(state) {
  const roster = new Set(Array.isArray(state?.camp?.chatNpcIds) ? state.camp.chatNpcIds : []);
  const currentMap = state?.tacticalMapScene === undefined || state.tacticalMapScene === (state.scene?.title || null);
  if (currentMap && Array.isArray(state?.tacticalMap?.tokens)) {
    for (const token of state.tacticalMap.tokens) {
      if (token?.id && ['ally', 'npc'].includes(token.side) && !token.hidden && token.alive !== false && (token.hp ?? 1) > 0) {
        roster.add(token.id);
      }
    }
  }
  return livingCampNpcs(state).filter((npc) => roster.has(npc.id)
    && !npcIsHeld(npc) && npc.custody !== 'escaped' && (normalizeNpcTrust(npc.trust) ?? 0) > -2);
}

/** The public camp roster records who the group can request access to. */
export function campInterrogationTargets(state, ids = state?.camp?.interrogationNpcIds) {
  if (!state?.camp || !Array.isArray(ids) || !ids.length) return [];
  const roster = new Set(ids);
  return livingCampNpcs(state).filter((npc) => roster.has(npc.id) && npcIsHeld(npc));
}

export function openCamp(raw, turn = 0) {
  if (!raw || typeof raw !== 'object') return null;
  const label = clip(raw.label, 80);
  return label ? { id: `camp_${turn}`, label, openedTurn: turn, rounds: 0 } : null;
}

/** Hamle metnine eklenecek etiket: "[Kamp: Sohbet → Maya]" */
export function campTag(kind, targetLabel = '') {
  const a = CAMP_ACTIVITIES[kind];
  if (!a) return '';
  return `[Kamp: ${a.label}${a.target && targetLabel ? ` → ${clip(targetLabel, 40)}` : ''}]`;
}

/** Etiketsiz metin (rozet çizerken). */
export const stripCampTag = (text) => String(text ?? '').replace(/\s*\[Kamp:\s*[^\]\n]{1,64}\]/u, '').trim();

export function stripUnavailableCampNpcTags(text, state) {
  const cleaned = text.replace(/\s*\[Kamp:\s*([^\]\n]{1,64})\]/gu, (tag, content) => {
    const [kind] = tagFields(content);
    return ['sohbet', 'sorgula'].includes(fold(kind)) && (!state?.camp || !parseCampTag(tag, state)) ? '' : tag;
  });
  return cleaned === text ? text : cleaned.trim();
}

/**
 * Hamle metnindeki kamp etiketi → { kind, label, targetId?, targetName? } ya da null.
 * Hedef: sohbet → kampta erişilebilir NPC, sorgula → tutsak, ikili → takım arkadaşı, antrenman → stat etiketi.
 */
export function parseCampTag(text, state, selfId = null) {
  const m = String(text ?? '').match(TAG_RE);
  if (!m) return null;
  const [rawKind, rawTarget = ''] = tagFields(m[1]);
  const kind = Object.keys(CAMP_ACTIVITIES).find((k) => fold(CAMP_ACTIVITIES[k].label) === fold(rawKind) || k === fold(rawKind));
  if (!kind) return null;
  const a = CAMP_ACTIVITIES[kind];
  const out = { kind, label: a.label };
  const t = fold(rawTarget);
  if (a.target === 'npc' || a.target === 'captive') {
    const targets = a.target === 'captive' ? campInterrogationTargets(state) : campChatTargets(state);
    const npc = t && targets.find((n) => fold(n.name) === t || fold(clip(n.name, 40)) === t || fold(n.id) === t);
    if (!npc) return null;
    Object.assign(out, { targetId: npc.id, targetName: npc.name });
  } else if (a.target === 'player') {
    const p = Object.values(state?.players || {}).find((x) => x?.id && x.id !== selfId && x.alive !== false && fold(x.name) === t);
    if (p) Object.assign(out, { targetId: p.id, targetName: p.name });
  } else if (a.target === 'stat') {
    const key = STAT_KEYS.find((k) => fold(STAT_LABELS[k]) === t || k === t);
    if (key) Object.assign(out, { targetId: key, targetName: STAT_LABELS[key] });
  }
  return out;
}

/** Antrenman bonusu: oyuncunun çalıştığı statla attığı sonraki zar (çekişme ve kırılma hariç). */
export function trainBonusFor(roll, player) {
  if (!roll || !player?.trainStat || roll.contested || roll.kind === 'breaking') return 0;
  return roll.stat === player.trainStat ? CAMP_TRAIN_BONUS : 0;
}

/**
 * Kamp turunda etkinlikleri uygular (oyuncu nesnelerini yerinde değiştirir).
 * → { activities: [{ playerId, name, kind, label, targetId?, targetName?, effect }], summary }
 */
export function applyCampActivities(state, actions = []) {
  const players = state?.players || {};
  const picks = [];
  for (const a of Array.isArray(actions) ? actions : []) {
    const p = players[a?.playerId];
    if (!p || p.alive === false) continue;
    const c = parseCampTag(a.text, state, p.id);
    if (c) picks.push({ playerId: p.id, name: p.name || p.id, ...c });
  }
  const byId = new Map(picks.map((x) => [x.playerId, x]));
  const paired = new Set();
  for (const x of picks) {
    const p = players[x.playerId];
    if (x.kind === 'dinlen') {
      p.stress = Math.max(0, (Number(p.stress) || 0) - CAMP_REST_STRESS);
      x.effect = `−${CAMP_REST_STRESS} stres`;
    } else if (x.kind === 'antrenman' && x.targetId) {
      p.trainStat = x.targetId;
      x.effect = `sonraki ${x.targetName} zarına +${CAMP_TRAIN_BONUS}`;
    } else if (x.kind === 'ikili' && x.targetId) {
      const other = byId.get(x.targetId);
      if (other?.kind === 'ikili' && other.targetId === x.playerId) {
        if (!paired.has(x.playerId)) {
          for (const id of [x.playerId, x.targetId]) {
            const q = players[id];
            q.stress = Math.max(0, (Number(q.stress) || 0) - 1);
            paired.add(id);
          }
        }
        x.effect = '−1 stres (karşılıklı)';
      } else {
        x.effect = 'tek taraflı: kısa bir an';
      }
    } else if (x.kind === 'sorgula') {
      x.effect = 'Erişimi ve tutsağın yanıtını Neon belirler';
    } else {
      x.effect = x.kind === 'sohbet' ? 'GM sahnesini oynar; iyi geçerse güven +1' : 'GM sahnesini oynar';
    }
  }
  const summary = picks.map((x) => `${x.name}: ${CAMP_ACTIVITIES[x.kind].icon} ${x.label}${x.targetName ? ` → ${x.targetName}` : ''}${x.effect ? ` (${x.effect})` : ''}`).join(' · ');
  return { activities: picks, summary };
}

/** Kamp açıkken tehlike sayacı ilerlemez: clockPatch.tick/set'ten tehlike ilerlemesini çıkarır. → { patch, frozen } */
export function freezeDangerTicks(clocks, patch) {
  if (!patch || typeof patch !== 'object') return { patch, frozen: [] };
  const danger = new Map((Array.isArray(clocks) ? clocks : []).filter((c) => c?.kind === 'danger').map((c) => [c.id, c]));
  const frozen = [];
  const out = { ...patch };
  for (const key of ['tick', 'set']) {
    if (!out[key] || typeof out[key] !== 'object') continue;
    const kept = {};
    for (const [id, v] of Object.entries(out[key])) {
      const c = danger.get(id);
      const rises = c && (key === 'tick' ? Number(v) > 0 : Number(v) > Number(c.filled));
      if (rises) frozen.push(c.label || id); else kept[id] = v;
    }
    out[key] = kept;
  }
  return { patch: out, frozen };
}
