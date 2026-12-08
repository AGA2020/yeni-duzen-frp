export const FIRE_MODES = {
  shot: { stat: 'agi', label: 'Hızlı Atış' },
  suppress: { stat: 'ctrl', label: 'Kontrollü Bastırma' }
};

export const DEFENSE_REACTIONS = {
  evade: { stat: 'agi', label: 'Kaçınma' },
  hold: { stat: 'ctrl', label: 'Konumu Koruma' },
  endure: { stat: 'end', label: 'Etkisine Direnme' }
};

/** Açıkça türü verilmiş ateş ile eski Nişan ve Çeviklik + silah istekleri. */
export function isFirearmRoll(roll) {
  return Boolean(roll && (roll.stat === 'aim' || (roll.weaponId
    && (roll.fireMode === 'shot' || roll.fireMode === 'suppress' || roll.stat === 'agi'))));
}

/** Yeni çatışma alanlarının köprü ve GM provası için ortak doğrulaması. */
export function combatRollFields(roll, actor, players, inCombat) {
  const { fireMode, defenseReaction } = roll;
  if (fireMode === undefined && defenseReaction === undefined) return {};

  if (fireMode !== undefined) {
    if (typeof fireMode !== 'string' || !Object.hasOwn(FIRE_MODES, fireMode)) return { error: 'fireMode için "shot" ya da "suppress" yaz.' };
    if (roll.defense || defenseReaction !== undefined || roll.contested) return { error: 'Ateş ve savunma/çekişme aynı zarda kullanılamaz.' };
    if (!actor.inventory?.some((item) => item.id === roll.weaponId && Number.isFinite(item.ammo))) {
      return { error: 'Ateş zarı için oyuncunun envanterindeki bir ateşli silahın weaponId alanı gerekli.' };
    }
    const fields = { fireMode, stat: FIRE_MODES[fireMode].stat };
    if (fireMode === 'suppress') {
      if (!inCombat) return { error: 'Kontrollü Bastırma için aktif çatışma gerekli.' };
      const id = roll.suppressForPlayerId;
      const ally = typeof id === 'string' && Object.hasOwn(players, id) ? players[id] : null;
      if (!ally || id === roll.playerId || ally.alive === false || (ally.hp ?? 1) <= 0) {
        return { error: 'suppressForPlayerId için ateş edenin kendisi dışında ayakta bir takım arkadaşı seç.' };
      }
      fields.suppressForPlayerId = id;
    }
    return { fields };
  }

  if (typeof defenseReaction !== 'string' || !Object.hasOwn(DEFENSE_REACTIONS, defenseReaction)) return { error: 'defenseReaction için "evade", "hold" ya da "endure" yaz.' };
  if (roll.weaponId || roll.contested) return { error: 'Savunma tepkisi ve ateş/çekişme aynı zarda kullanılamaz.' };
  return { fields: { defenseReaction, defense: true, stat: DEFENSE_REACTIONS[defenseReaction].stat } };
}
