import {
  EXPLORE_MAX_M, INTERACT_REACH_M, TACTICAL_M_PER_UNIT, exploreBlockReason, playerTacticalPos,
  resolveCommittedMove, segmentWalkable
} from '../../docs/items.js';
import { applyExploreMove, settleBesideOthers, TOKEN_SPACING_U } from './battle.mjs';
import { refreshFog } from './fog.mjs';

const within = (a, b, units) => Math.hypot(a.x - b.x, a.y - b.y) <= units;
const reach = INTERACT_REACH_M / TACTICAL_M_PER_UNIT;

function escortToken(tm, id) {
  const token = (Array.isArray(tm?.tokens) ? tm.tokens : []).find((item) => item?.id === id);
  return token && ['npc', 'ally'].includes(token.side) && token.alive !== false && !token.hidden
    && Number.isFinite(token.x) && Number.isFinite(token.y) ? token : null;
}

export function bindLiveEscort(state, escort) {
  const tm = state.tacticalMap;
  if (!state.camp || !tm || tm.explore === false || state.combat?.active || !escortToken(tm, escort.tokenId)) return null;
  return { ...escort, mapTitle: tm.title, campLabel: state.camp.label };
}

export function checkLiveEscort(state, scene, escort, playerId) {
  const tm = state.tacticalMap;
  if (!escort || !state.camp || state.camp.label !== escort.campLabel || !tm || tm.title !== escort.mapTitle
    || scene.offeredTurn !== (state.turnNumber || 0) || state.sessionClosing || state.sessionClosed) {
    return { error: 'Bu eşlik izni mevcut kamp sahnesinde kullanılamıyor.' };
  }
  const blocker = exploreBlockReason(state, playerId);
  if (blocker) return { error: blocker.reason };
  const token = escortToken(tm, escort.tokenId);
  if (!token) return { error: 'NPC bu krokide eşlik edebilecek durumda değil.' };
  const from = playerTacticalPos(tm, playerId, Object.values(state.players || {}));
  if (!from || !within(from, token, reach) || !segmentWalkable(tm.props, from, token)) {
    return { error: 'Eşlik için krokide NPC’nin yanına yaklaş.' };
  }
  return { token, tm };
}

/** Mevcut keşif kuralları oyuncuyu yürütür. NPC de aynı varış noktasının yanına doğru yürür. */
export function applyLiveEscortWalk(state, scene, escort, playerId, destination) {
  const { token, tm, error } = checkLiveEscort(state, scene, escort, playerId);
  if (error) return { ok: false, error };
  const before = { x: token.x, y: token.y };
  const result = applyExploreMove(state, playerId, destination);
  if (!result.ok || !result.move) return result;

  const playerEnd = { x: result.move.x, y: result.move.y };
  const npcDestination = settleBesideOthers(tm, token.id, playerEnd, before);
  const npcMove = resolveCommittedMove({ from: before, to: npcDestination, budgetM: EXPLORE_MAX_M, props: tm.props });
  if (npcMove && !within(npcMove, playerEnd, TOKEN_SPACING_U - 0.1)) {
    token.x = npcMove.x;
    token.y = npcMove.y;
  }
  refreshFog(state);
  const together = within(token, playerEnd, reach) && segmentWalkable(tm.props, token, playerEnd);
  const arrived = together && !result.move.spotted && within(playerEnd, destination, reach)
    && segmentWalkable(tm.props, playerEnd, destination);
  return {
    ...result,
    escort: {
      npcId: token.id,
      playerId,
      destinationId: destination.id,
      destination: destination.label,
      status: arrived ? 'arrived' : 'stopped',
      npcFrom: before,
      npcTo: { x: token.x, y: token.y },
      playerTo: playerEnd
    }
  };
}
