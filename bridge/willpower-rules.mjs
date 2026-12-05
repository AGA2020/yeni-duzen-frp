import { WILLPOWER_MAX, willpowerOf } from '../docs/items.js';
import { characterPrinciples } from '../docs/principles.js';

const EVENT_DELTA = {
  compromise: -1,
  shock: -2,
  stand_by_principle: 1,
  reflection: 1
};

export function validMissionId(id) {
  return typeof id === 'string' && /^[a-z0-9][a-z0-9_-]{0,47}$/.test(id);
}

export function willpowerMissionId(state, proposedId) {
  if (validMissionId(proposedId)) return proposedId;
  return state.willpowerProgress?.missionId || 'mevcut';
}

export function recoveredThisMission(state, player, missionId) {
  return state.willpowerProgress?.recovered?.[`mission:${missionId}`]?.includes(player.charId || player.id) ?? false;
}

export function planWillpowerChange(state, player, patch, missionId) {
  if (!Object.hasOwn(patch, 'willpowerEvent')) {
    if (Object.hasOwn(patch, 'willpower') || Object.hasOwn(patch, 'willpowerDelta')) {
      return { warning: 'İrade değişikliği için willpowerEvent kullan.' };
    }
    return {};
  }

  const event = patch.willpowerEvent;
  if (typeof event !== 'string' || !Object.hasOwn(EVENT_DELTA, event)) {
    return { warning: 'willpowerEvent şunlardan biri olmalı: compromise, shock, stand_by_principle, reflection.' };
  }
  if (player.alive === false || patch.alive === false) return { warning: 'Düşen karakterin iradesi değişmez.' };
  if ((event === 'compromise' || event === 'stand_by_principle') && !characterPrinciples(player).length) {
    return { warning: 'Bu olay için oyuncu profilinde kendi ilkesini yazmış olmalı.' };
  }
  const delta = EVENT_DELTA[event];
  if (delta > 0 && recoveredThisMission(state, player, missionId)) {
    return { warning: 'Bu karakter bu görevde İradesini zaten toparladı.' };
  }
  const before = willpowerOf(player);
  return { before, after: Math.max(0, Math.min(WILLPOWER_MAX, before + delta)) };
}
