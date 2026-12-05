// "Oraya yürü" ipucu (v4.48): oyuncuların çoğu jetonu sürüklemeyi bilmez, yalnız yazar. Hamle metninde
// krokideki bir yerin ya da dost/NPC'nin adı geçiyor ve oyuncu ona uzaksa yazı kutusunun altında tek
// tıkla yürüten bir satır çıkar. Zorlamaz, kendiliğinden yürütmez: yürümek gizlilik zarı attırabilir.
import { escapeHtml } from './dom.js';
import {
  INTERACT_REACH_M, TACTICAL_M_PER_UNIT, approachPoint, cleanMoveIntent, distanceToTacticalTarget, exploreBlockReason,
  mentionedTacticalTargets, playerTacticalPos
} from './items.js';
import { isCommittedMoveActive } from './stage-layout.js';
import { app } from './state.js';

/** Metinde adı geçen en yakın hedef ve yürünecek nokta; zaten birinin yanındaysan ya da yürüyemiyorsan null. */
export function walkHintFor(text) {
  const st = app.state;
  const tm = st?.tacticalMap;
  const me = st?.players?.[app.myPlayerId];
  if (!tm || !me || me.alive === false || me.ready || st.phase !== 'playing' || !String(text || '').trim()) return null;
  const combat = isCommittedMoveActive();
  if (combat ? Boolean(cleanMoveIntent(me.moveIntent)) : exploreBlockReason(st, app.myPlayerId) !== null) return null;
  const pos = playerTacticalPos(tm, app.myPlayerId, Object.values(st.players || {}));
  if (!pos) return null;
  const list = mentionedTacticalTargets(tm, text, app.myPlayerId)
    .map((c) => ({ ...c, dist: distanceToTacticalTarget(tm, c.id, pos) }))
    .filter((c) => c.dist !== null);
  if (!list.length || list.some((c) => c.dist * TACTICAL_M_PER_UNIT <= INTERACT_REACH_M)) return null;
  const near = list.sort((a, b) => a.dist - b.dist)[0];
  const to = approachPoint(tm, near.id, pos);
  if (!to) return null;
  return { id: near.id, label: near.label, distM: Math.max(1, Math.round(near.dist * TACTICAL_M_PER_UNIT)), to, combat };
}

/** Yazı kutusunun altındaki satırı günceller (composer.js › updateComposerNudge çağırır). */
export function renderWalkHint(text) {
  const box = document.getElementById('composerWalkHint');
  if (!box) return;
  const h = walkHintFor(text);
  if (!h) {
    box.classList.add('hidden');
    box.innerHTML = '';
    return;
  }
  const verb = h.combat ? '🎯 Oraya hareket et' : '🚶 Oraya yürü';
  const why = h.combat ? 'tur gidince menzilin kadar ilerlersin' : 'jetonun hâlâ eski yerinde';
  box.classList.remove('hidden');
  box.innerHTML = `
    <span class="composer-item-hint-text">📍 <strong>${escapeHtml(h.label)}</strong> ~${h.distM} m uzakta: ${why}.</span>
    <span class="composer-item-hint-btns">
      <button type="button" class="btn-xs btn-cyan" data-walk-x="${h.to.x}" data-walk-y="${h.to.y}" data-walk-label="${escapeHtml(h.label)}" title="Jetonunu krokide oraya yürüt (krokide jetonunu sürükleyerek de yürüyebilirsin)">${verb}</button>
    </span>
  `;
}
