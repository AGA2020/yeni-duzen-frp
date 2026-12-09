const ROLL_CONTEXT_FIELDS = [
  'contested', 'defense', 'defenseReaction', 'fireMode', 'suppressForPlayerId', 'coverOnSuccess',
  'tags', 'pushWillpower', 'latePush', 'willpowerTierShift'
];

const ROLL_EFFECT_FIELDS = [
  'outcome', 'hitZone', 'softFail', 'outOfAmmo', 'ammo', 'advantageMode', 'assistBonus', 'assistSources',
  'assistStress', 'trainBonus', 'stressPenalty', 'stressIgnoredByPassive', 'coverMod', 'conditionMod',
  'conditionSources', 'passiveSources', 'breakEffect', 'pushWillpower', 'latePush', 'willpowerTierShift'
];

function meaningfulFields(source, fields) {
  return Object.fromEntries(fields.flatMap((key) => {
    const value = source[key];
    return (Array.isArray(value) ? value.length : value) ? [[key, value]] : [];
  }));
}

export function summarizeGmRoll(roll) {
  const result = roll.result;
  if (!result) return roll;
  const clockKey = result.success ? 'clockOnSuccess' : 'clockOnFail';
  const linkedClock = !roll.contested && roll[clockKey];
  const kind = result.kind || roll.kind;
  return {
    id: roll.id,
    playerId: roll.playerId ?? result.playerId,
    playerName: result.playerName ?? roll.playerName,
    stat: roll.stat ?? result.stat,
    dc: roll.dc ?? result.dc,
    ...(roll.tier ? { tier: roll.tier } : {}),
    reason: roll.reason ?? result.reason,
    resolved: roll.resolved,
    ...meaningfulFields(roll, ROLL_CONTEXT_FIELDS),
    ...(linkedClock ? { [clockKey]: linkedClock, clockTicks: roll.clockTicks } : {}),
    ...(roll.weaponId && roll.weaponId !== result.ammo?.itemId ? { weaponId: roll.weaponId } : {}),
    result: {
      natural: result.natural,
      total: result.total,
      success: result.success,
      ...(kind && kind !== 'gm' ? { kind } : {}),
      ...(result.cover && result.cover !== 'open' ? { cover: result.cover } : {}),
      ...(result.advantageMode && result.advantageSources?.length ? { advantageSources: result.advantageSources } : {}),
      ...meaningfulFields(result, ROLL_EFFECT_FIELDS)
    }
  };
}
