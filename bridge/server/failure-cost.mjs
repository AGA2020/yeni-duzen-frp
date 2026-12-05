// v4.58: Başarısızlığın bedeli. 4 Aralık gecesi 27 zarın 8'i başarısız oldu ama ekip toplam 7 can kaybetti ve
// herkesin stresi 0'da kaldı: ıskalamalar çoğu zaman hiçbir şey götürmedi. Bu modül GM'in zar sonuçlarına verdiği
// cevaplarda başarısız zarların görünür bir bedel getirip getirmediğini izler; çoğu bedelsiz geçiyorsa GM'e not yazar.
// Saf fonksiyonlar; durumu yalnız dönüş değeriyle değiştirir (apply-reply.mjs uygular).

/** Son kaç başarısız zara bakılır. */
export const FAILURE_WINDOW = 6;
/** Bu pencerede en az bu kadar bedelsiz ıskalama varsa not yazılır. */
export const FAILURE_COSTLESS_LIMIT = 4;
/** Aynı not en erken kaç tur sonra tekrarlanır. */
export const FAILURE_NOTE_GAP = 4;

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const nonEmpty = (v) => Array.isArray(v) && v.length > 0;

/** GM'in cevapladığı zarlar arasında başarısız olanlar (ikna, kırılma ve boş şarjör hariç; boş şarjör zaten bedeldir). */
export function answeredFailures(rolls) {
  return (Array.isArray(rolls) ? rolls : []).filter((r) => r?.resolved && r.result && !r.awaitingDecision
    && !r.contested && r.kind !== 'breaking' && !r.result.outOfAmmo && r.result.success === false);
}

/** Cevapta ekibin hissedeceği bir bedel var mı: can, stres, irade, mermi, eşya, durum, tehlike sayacı, yeni düşman, savunma zarı. */
export function replyCarriesCost(reply) {
  const patches = Object.values(reply?.playerPatches || {});
  if (patches.some((p) => p && (num(p.hpDelta) < 0 || num(p.stressDelta) > 0
    || num(p.ammoDelta) < 0 || nonEmpty(p.statusEffectsAdd) || nonEmpty(p.inventoryRemove) || p.alive === false))) return true;
  const tick = reply?.clockPatch?.tick;
  if (tick && typeof tick === 'object' && Object.values(tick).some((v) => num(Number(v)) > 0)) return true;
  if ((Array.isArray(reply?.clockPatch?.add) ? reply.clockPatch.add : []).some((c) => c?.kind === 'danger')) return true;
  if (nonEmpty(reply?.combatPatch?.enemiesAdd) || reply?.combatPatch?.active === true) return true;
  if ((Array.isArray(reply?.pendingRolls) ? reply.pendingRolls : []).some((r) => r?.defense === true)) return true;
  return false;
}

/**
 * answeredRolls: cevaptan önceki state.pendingRolls (çözülmüş zarlar) · memory: önceki izleme (state.failureCost)
 * → { memory: yeni izleme, note: GM notu | null }
 */
export function trackFailureCost({ memory = null, answeredRolls = [], reply = {}, willpowerLost = false, turn = 0 } = {}) {
  const prev = memory && typeof memory === 'object' ? memory : {};
  const failures = answeredFailures(answeredRolls);
  if (!failures.length) return { memory: prev, note: null };
  const replyCost = willpowerLost || replyCarriesCost(reply);
  const recent = [
    ...(Array.isArray(prev.recent) ? prev.recent : []),
    ...failures.map((f) => ({ turn, costed: replyCost || Boolean(f.clockOnFail), nearMiss: f.result.outcome === 'near_miss' }))
  ].slice(-FAILURE_WINDOW);
  const next = { ...prev, recent };
  const costless = recent.filter((x) => !x.costed).length;
  const quiet = prev.lastNoteTurn == null || turn - prev.lastNoteTurn >= FAILURE_NOTE_GAP;
  if (costless < FAILURE_COSTLESS_LIMIT || !quiet) return { memory: next, note: null };
  next.lastNoteTurn = turn;
  return {
    memory: next,
    note: `Son ${recent.length} başarısız zarın ${costless} tanesi görünür bir bedel getirmedi (can, stres, irade, mermi, eşya, tehlike sayacı, yeni düşman). Iskalama hikâyeyi ilerletsin ama bir şey götürsün: tehlike sayacını işlet (clockPatch.tick ya da zarda clockOnFail), stres ya da hasar ver, mermi veya eşya harcat, takviye getir. Kıl payı ıskalamada (outcome "near_miss") bedel hafif olabilir ama sıfır olmasın.`
  };
}
