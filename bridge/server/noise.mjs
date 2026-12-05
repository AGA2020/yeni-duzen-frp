// Gürültü ve dikkat dağıtma (v4.43): bir ses krokide bir halka açar; halkanın içindeki düşmanlar görmeden
// şüphelenir (`alert`, v4.41) ve sıradaki tur o noktaya yürür. Kaynaklar: oyuncunun "🪨 Taş At" eylemi,
// tetikleyicilerin `noise` / `failNoise` alanı ve GM cevabındaki `noises`. Kimin duyduğu yalnız GM'e gider.
import { TACTICAL_M_PER_UNIT, exploreBlockReason, playerTacticalPos } from '../../docs/items.js';
import { pushSystemFeed } from './rules.mjs';

export const NOISE_DEFAULT_M = 10;
export const THROW_RANGE_M = 12;
export const THROW_NOISE_M = 8;

const r1 = (v) => Math.round(Number(v) * 10) / 10;

/** Gürültü yarıçapı (m), 2–40 arası; geçersizse null. */
export function noiseRadiusM(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.max(2, Math.min(40, n)) : null;
}

/**
 * Bir gürültü çıkarır: masaya "🔊 SES" satırı, halkadaki düşmanlara şüphe (çatışma dışında, `detect: false` olanlar hariç).
 * Sonuç `state.noiseEvents`'e eklenir (pakette GM'e gider; tarayıcıya `heard` olmadan).
 */
export function makeNoise(state, { x, y, rM = NOISE_DEFAULT_M, label, by = null, kind = 'gm' }) {
  const tm = state?.tacticalMap;
  const px = Number(x);
  const py = Number(y);
  if (!tm || !Number.isFinite(px) || !Number.isFinite(py)) return null;
  const radiusM = noiseRadiusM(rM) ?? NOISE_DEFAULT_M;
  const r = radiusM / TACTICAL_M_PER_UNIT;
  const text = String(label || 'Bir ses yankılandı.').slice(0, 200);
  const heard = [];
  if (!state.combat?.active) {
    for (const t of Array.isArray(tm.tokens) ? tm.tokens : []) {
      if (!t || t.side !== 'enemy' || t.alive === false || t.detect === false || state.players?.[t.id]) continue;
      if (Math.hypot(Number(t.x) - px, Number(t.y) - py) > r) continue;
      t.alert = { x: r1(px), y: r1(py), by: text.slice(0, 48), noise: true };
      heard.push(t.id);
    }
  }
  const ev = { x: r1(px), y: r1(py), rM: radiusM, label: text, kind, turn: state.turnNumber || 0, heard, ...(by ? { by } : {}) };
  if (!Array.isArray(state.noiseEvents)) state.noiseEvents = [];
  state.noiseEvents.push(ev);
  if (state.noiseEvents.length > 12) state.noiseEvents.splice(0, state.noiseEvents.length - 12);
  pushSystemFeed(state, '🔊 SES', text);
  return ev;
}

/** Oyuncu krokide bir noktaya taş atar (en fazla 12 m, tur başına bir kez): küçük bir gürültü (8 m). */
export function applyThrow(state, playerId, target) {
  const block = exploreBlockReason(state, playerId);
  if (block) return { ok: false, error: block.applies ? block.reason : 'Taş yalnız çatışma dışında, keşif sırasında atılır.' };
  const tm = state.tacticalMap;
  const player = state.players?.[playerId];
  const pos = playerTacticalPos(tm, playerId, Object.values(state.players || {}));
  const x = Number(target?.x);
  const y = Number(target?.y);
  if (!pos || !Number.isFinite(x) || !Number.isFinite(y)) return { ok: false, error: 'Geçersiz hedef nokta.' };
  const distM = Math.hypot(x - pos.x, y - pos.y) * TACTICAL_M_PER_UNIT;
  if (distM > THROW_RANGE_M) return { ok: false, error: `En fazla ${THROW_RANGE_M} m uzağa atabilirsin (~${Math.round(distM)} m).` };
  const turn = state.turnNumber || 0;
  if ((state.noiseEvents || []).some((e) => e.kind === 'throw' && e.by === playerId && e.turn === turn)) {
    return { ok: false, error: 'Bu tur zaten bir taş attın.' };
  }
  const name = player?.name || playerId;
  const ev = makeNoise(state, {
    x: Math.max(2, Math.min(98, x)),
    y: Math.max(2, Math.min(64, y)),
    rM: THROW_NOISE_M,
    label: `${name} bir taş fırlattı; ileride bir tıkırtı yankılandı.`,
    by: playerId,
    kind: 'throw'
  });
  return { ok: true, noise: { x: ev.x, y: ev.y, rM: ev.rM } };
}

/** GM cevabındaki `noises: [{ x, y, rM?, label }]` (sorunlar uyarı olarak döner). */
export function applyGmNoises(state, list) {
  const problems = [];
  for (const n of Array.isArray(list) ? list.slice(0, 6) : []) {
    if (!n || !Number.isFinite(Number(n.x)) || !Number.isFinite(Number(n.y))) {
      problems.push('noises: x/y sayı olmalı; atlandı.');
      continue;
    }
    makeNoise(state, { x: n.x, y: n.y, rM: n.rM, label: n.label, kind: 'gm' });
  }
  return problems;
}
