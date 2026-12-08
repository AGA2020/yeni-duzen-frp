// Proof for the tabletop's point-blank fog exception. Only the boolean reaches the dice UI.
import { isFirearmRoll } from '../../docs/combat-rolls.js';
import { TACTICAL_M_PER_UNIT, playerTacticalPos, sightBetween } from '../../docs/items.js';
import { levelPoint } from '../../docs/map-height.js';

const ADJACENT_M = 2;

export function directTargetRoll(roll) {
  return Boolean(roll?.weaponId && !roll.contested && !roll.defense && !roll.defenseReaction
    && roll.fireMode !== 'suppress' && isFirearmRoll(roll));
}

export function visibleAdjacentTarget(state, roll, targetTokenId) {
  if (!directTargetRoll(roll) || typeof targetTokenId !== 'string' || targetTokenId === roll.playerId) return false;
  const tm = state.tacticalMap;
  const target = tm?.tokens?.find((token) => token?.id === targetTokenId && token.side === 'enemy');
  if (!target || target.hidden === true || target.alive === false
    || !Number.isFinite(target.x) || !Number.isFinite(target.y)) return false;
  const enemy = state.combat?.enemies?.find((entry) => entry?.id === targetTokenId);
  if (enemy && (enemy.alive === false || (enemy.hp ?? 1) <= 0)) return false;
  const from = playerTacticalPos(tm, roll.playerId, Object.values(state.players || {}));
  const to = levelPoint(tm, target);
  return Boolean(from && Math.hypot(from.x - to.x, from.y - to.y) * TACTICAL_M_PER_UNIT <= ADJACENT_M
    && sightBetween(tm, from, to)?.block !== 'full');
}
