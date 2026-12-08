// Savaş sisi (v4.42): sisli sahnede (`tacticalMap.fog`) ve `hidden: true` jetonlarda ekip yalnız gördüğünü
// görür. Görülmeyen jeton tarayıcıya HİÇ gitmez (yalnız gizlenmez); en son görüldüğü yer `lastSeen` olarak
// gider. Hafıza (`tacticalMap.fogSeen`) köprüde tutulur ve konumlar değiştiğinde güncellenir. GM tam krokiyi görür.
import { fogApplies, fogHiddenIds } from '../../docs/items.js';
import { levelPoint } from '../../docs/map-height.js';

/** Konumlar değiştikten sonra: ekibin şu an gördüğü sisli jetonların yerini hafızaya yazar. */
export function refreshFog(state) {
  const tm = state?.tacticalMap;
  if (!tm || !Array.isArray(tm.tokens)) return;
  const mem = tm.fogSeen && typeof tm.fogSeen === 'object' ? tm.fogSeen : {};
  if (!state.combat?.active) {
    const hidden = fogHiddenIds(state);
    const turn = state.turnNumber || 0;
    for (const t of tm.tokens) {
      if (t && fogApplies(state, t) && !hidden.has(t.id)) mem[t.id] = { ...levelPoint(tm, { ...t, x: Number(t.x), y: Number(t.y) }), turn };
    }
  }
  const ids = new Set(tm.tokens.map((t) => t?.id));
  for (const k of Object.keys(mem)) if (!ids.has(k)) delete mem[k];
  if (Object.keys(mem).length) tm.fogSeen = mem;
  else delete tm.fogSeen;
}

/**
 * Tarayıcıya giden durum: görülmeyen jetonları, onlara bağlı etkileşimleri ve keşif/devriye kayıtlarındaki
 * izlerini çıkarır; son görüldükleri yeri `tacticalMap.lastSeen` olarak ekler. Değişiklik yoksa aynı nesneyi döndürür.
 */
export function fogView(state) {
  // v4.43: oyuncular sesi duyar ama kimin duyduğunu bilmez
  if (Array.isArray(state?.noiseEvents) && state.noiseEvents.some((e) => e?.heard)) {
    state = { ...state, noiseEvents: state.noiseEvents.map(({ heard, ...e }) => e) };
  }
  // v4.46: kilidin zorluğu, zar türü ve anahtarın adı oyunculara gitmez (kilitli olduğu görünür)
  const doorSecret = (p) => p?.kind === 'door' && (p.lockDc !== undefined || p.key !== undefined || p.lockStat !== undefined);
  if (Array.isArray(state?.tacticalMap?.props) && state.tacticalMap.props.some(doorSecret)) {
    const props = state.tacticalMap.props.map((p) => {
      if (!doorSecret(p)) return p;
      const { lockDc, key, lockStat, ...rest } = p;
      return rest;
    });
    state = { ...state, tacticalMap: { ...state.tacticalMap, props } };
  }
  const tm = state?.tacticalMap;
  if (!tm || typeof tm !== 'object' || !Array.isArray(tm.tokens)) return state;
  const hidden = fogHiddenIds(state);
  if (!hidden.size && !tm.fogSeen) return state;
  const { fogSeen, ...rest } = tm;
  const outTm = { ...rest, tokens: tm.tokens.filter((t) => !hidden.has(t?.id)) };
  const lastSeen = [];
  const hiddenLabels = new Set();
  for (const t of tm.tokens) {
    if (!t || !hidden.has(t.id)) continue;
    hiddenLabels.add(String(t.label || t.id).slice(0, 40));
    const seen = fogSeen?.[t.id];
    if (seen && t.alive !== false) {
      lastSeen.push({ id: t.id, label: t.label || t.id, side: t.side, ...levelPoint(tm, seen), turn: seen.turn, ...(t.icon ? { icon: t.icon } : {}) });
    }
  }
  if (lastSeen.length) outTm.lastSeen = lastSeen;
  if (Array.isArray(tm.interactables)) outTm.interactables = tm.interactables.filter((i) => !hidden.has(i?.target));
  const out = { ...state, tacticalMap: outTm };
  if (hidden.size && Array.isArray(state.exploreMoves)) {
    out.exploreMoves = state.exploreMoves.map((m) => {
      if (!m || typeof m !== 'object') return m;
      const next = { ...m };
      if (Array.isArray(m.watchers)) next.watchers = m.watchers.filter((w) => !hiddenLabels.has(w));
      if (Array.isArray(m.checks)) next.checks = m.checks.map((c) => (hiddenLabels.has(c?.source) ? { ...c, source: 'görülmeyen biri' } : c));
      return next;
    });
  }
  if (hidden.size && Array.isArray(state.patrolEvents)) {
    out.patrolEvents = state.patrolEvents.filter((e) => !hidden.has(e?.id));
  }
  return out;
}
