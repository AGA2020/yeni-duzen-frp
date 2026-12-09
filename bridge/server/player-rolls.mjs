import crypto from 'node:crypto';
import { ASSIST_STRESS_COST, assistBonusFor } from '../../docs/assist.js';
import { trainBonusFor } from '../../docs/camp.js';
import { conditionRollMod } from '../../docs/conditions.js';
import { OUTCOME_LABELS, archetypeRollEffects, ensurePlayerSessionStats, hasPerk, isTenseScene, rollAdvantage, rollOutcomeTier, statModOf } from '../../docs/items.js';
import { recordMoment, recordRoll } from '../writing-aid.mjs';
import { defenseCriticalHitZone } from './enemy-units.mjs';
import { COVER_LABEL, addStress, capCover, coverRollMod, pushSystemFeed, resolveBreakingRoll, rollDie, sceneCoverMax, stressPenalty, tickClock, validCover } from './rules.mjs';

function calculateRoll(state, targetRoll, now) {
  const player = state.players?.[targetRoll.playerId];
  const isBreaking = targetRoll.kind === 'breaking';
  const perkBonus = (!isBreaking && (targetRoll.stat === 'ctrl' || targetRoll.stat === 'wil') && hasPerk(player, 'iron_nerves')) ? 1 : 0;
  const passFx = archetypeRollEffects(targetRoll, player);
  const bonus = statModOf(player, targetRoll.stat) + perkBonus + passFx.bonus;
  // The Breaking roll itself ignores stress; Medic's first_aid passive also ignores stress
  const rawPenalty = isBreaking ? 0 : stressPenalty(player?.stress, targetRoll.stat, player);
  const stressIgnoredByPassive = Boolean(passFx.ignoreStress && rawPenalty !== 0);
  const penalty = passFx.ignoreStress ? 0 : rawPenalty;
  // Cover: +2/+4 on GM-flagged defense rolls, −2 on NİŞAN rolls from full cover (ignored by Sharpshooter)
  const coverMod = coverRollMod(player?.cover, targetRoll, player);
  // v4.59: ortam koşulları (sis, karanlık, yağmur…) iki yönlü, toplam ±3
  const cond = conditionRollMod(targetRoll, state.scene?.conditions);

  // Ammo: a roll linked to a weapon spends its rounds; an empty magazine means no shot at all
  let ammo = null;
  const weapon = targetRoll.weaponId ? (player?.inventory || []).find((i) => i.id === targetRoll.weaponId) : null;
  let outOfAmmo = Boolean(targetRoll.fireMode && !Number.isFinite(weapon?.ammo));
  if (weapon && Number.isFinite(weapon.ammo)) {
    const cost = targetRoll.ammoCost || 1;
    if (weapon.ammo < cost) {
      outOfAmmo = true;      ammo = { itemId: weapon.id, name: weapon.name, cost, left: weapon.ammo };
    } else {
      ammo = { itemId: weapon.id, name: weapon.name, cost, left: weapon.ammo - cost };
    }
  }

  // Advantage: 2d20 keep high / disadvantage: keep low
  const adv = rollAdvantage(targetRoll, player, state.squadEffects);
  // v4.57: destek +2 (ek destekçi +1, en fazla +3), yalnız bu ilk zara; gergin sahnede destekçi +1 stres
  const assist = outOfAmmo ? { bonus: 0, sources: [], effects: [] } : assistBonusFor(targetRoll, player, state.squadEffects);
  const tense = isTenseScene(state);
  const assistStress = [];
  const assistIndices = [];
  for (const effect of assist.effects) {
    if (effect.usedRollId) continue;
    assistIndices.push(state.squadEffects.indexOf(effect));
    const helper = state.players?.[effect.byPlayerId];
    if (effect.kind === 'assist' && tense && helper && helper.alive !== false) {
      assistStress.push({ id: helper.id, name: helper.name || effect.by || helper.id });
    }
  }
  const trainBonus = outOfAmmo ? 0 : trainBonusFor(targetRoll, player);
  let natural = null;
  let dice = [];
  if (!outOfAmmo) {
    if (adv.mode) {
      dice = [rollDie(20), rollDie(20)];
      natural = adv.mode === 'advantage' ? Math.max(...dice) : Math.min(...dice);
    } else {
      natural = rollDie(20);
      dice = [natural];
    }
  }
  const total = outOfAmmo ? null : natural + bonus + assist.bonus + trainBonus + penalty + coverMod + cond.mod;
  const success = outOfAmmo
    ? false
    : targetRoll.contested
      ? true
      : natural === 20 ? true : natural === 1 ? false : total >= targetRoll.dc;
  const outcome = rollOutcomeTier({ kind: targetRoll.kind, contested: targetRoll.contested, outOfAmmo, natural, total, dc: targetRoll.dc, success });
  const hitZone = outcome === 'critical_fail' ? defenseCriticalHitZone(state.combat, targetRoll) : undefined;
  const result = {
    id: targetRoll.id,
    kind: targetRoll.kind || 'gm',
    playerId: targetRoll.playerId,
    playerName: player?.name || targetRoll.playerName,
    stat: targetRoll.stat,
    statLabel: targetRoll.statLabel,
    dc: targetRoll.dc,
    contested: Boolean(targetRoll.contested),
    reason: targetRoll.reason,
    natural,
    bonus,
    perkBonus,
    passiveBonus: passFx.bonus,
    passiveSources: passFx.bonusSources,
    assistBonus: assist.bonus,
    assistSources: assist.sources,
    ...(trainBonus ? { trainBonus } : {}),
    ...(assistStress.length ? { assistStress: assistStress.map(({ name }) => name) } : {}),
    stressIgnoredByPassive,
    stressPenalty: penalty,
    coverMod,
    ...(cond.mod || cond.sources.length ? { conditionMod: cond.mod, conditionSources: cond.sources } : {}),
    cover: validCover(player?.cover) || 'open',
    dice,
    advantageMode: adv.mode,
    advantageSources: adv.sources,
    ammo,
    outOfAmmo,
    total,
    success,
    ...(outcome ? { outcome } : {}),
    ...(hitZone ? { hitZone } : {}),
    ...(outcome === 'near_miss' ? { softFail: true } : {}),
    rolledAt: now
  };
  return { result, assistIndices, stressedPlayers: assistStress.map(({ id }) => id) };
}

function applyRollCosts(state, { result, assistIndices, stressedPlayers }) {
  const player = state.players?.[result.playerId];
  if (result.ammo && !result.outOfAmmo) {
    const weapon = player?.inventory?.find((item) => item.id === result.ammo.itemId);
    if (weapon) weapon.ammo = Math.max(0, weapon.ammo - result.ammo.cost);
  }
  for (const index of assistIndices) {
    const effect = state.squadEffects?.[index];
    if (effect) effect.usedRollId = result.id;
  }
  for (const id of stressedPlayers) {
    const helper = state.players?.[id];
    if (helper && helper.alive !== false) addStress(helper, ASSIST_STRESS_COST);
  }
  if (result.trainBonus && player) delete player.trainStat;
}

export function rollsAwaitingReveal(state) {
  return (state.pendingRolls || []).some((roll) => !roll.resolved || roll.awaitingDecision);
}

function copyRollState(state) {
  return structuredClone({
    players: state.players, squadEffects: state.squadEffects, clocks: state.clocks,
    scene: state.scene, combat: state.combat, camp: state.camp, turnNumber: state.turnNumber, feed: []
  });
}

// Resolve once in the GM's roll order against a private copy. Apply each roll's costs when opened.
export function preparePlayerRolls(state) {
  const pending = (state.pendingRolls || []).filter((roll) => !roll.resolved);
  if (!pending.some((roll) => !Object.hasOwn(state.preparedRolls || {}, roll.id))) return false;
  const projected = copyRollState(state);
  const prepared = new Map(Object.entries(state.preparedRolls || {}));
  const now = new Date().toISOString();
  for (const roll of pending) {
    const plan = prepared.get(roll.id) || calculateRoll(projected, roll, now);
    applyRollCosts(projected, plan);
    publishRoll(projected, roll, plan.result, now);
    prepared.set(roll.id, plan);
  }
  state.preparedRolls = Object.fromEntries(prepared);
  return true;
}

export function previewRollConsequences(state) {
  const projected = copyRollState(state);
  const prepared = new Map(Object.entries(state.preparedRolls || {}));
  for (const roll of state.pendingRolls || []) {
    const plan = prepared.get(roll.id);
    if (roll.resolved || !plan) continue;
    applyRollCosts(projected, plan);
    publishRoll(projected, roll, plan.result, plan.result.rolledAt);
  }
  return projected;
}

export function revealPreparedRoll(state, roll) {
  const plan = Object.hasOwn(state.preparedRolls || {}, roll.id) && state.preparedRolls[roll.id];
  if (!plan) throw new Error('Bu zarın sonucu henüz hazırlanmadı.');
  applyRollCosts(state, plan);
  delete state.preparedRolls[roll.id];
  if (!Object.keys(state.preparedRolls).length) delete state.preparedRolls;
  roll.resolved = true;
  roll.result = plan.result;
  return roll.result;
}

export function publishRoll(state, targetRoll, rolled, now, settledLegacyRoll = false) {
  const r = rolled;
  const houndBite = r.hitZone === 'groin';
  if (houndBite && state.combat?.active) state.combat.houndCriticalBiteUsed = true;
  const isContested = r.contested;
  const isBreaking = r.kind === 'breaking';
  const badge = r.natural === 20 ? 'KRİTİK BAŞARI!' : r.natural === 1 ? 'KRİTİK HATA!'
    : r.outcome === 'strong' ? 'GÜÇLÜ BAŞARI!' : r.outcome === 'near_miss' ? `${OUTCOME_LABELS.near_miss} ISKALADI` : r.success ? 'BAŞARILI' : 'BAŞARISIZ';
  const diceText = r.advantageMode
    ? `2d20${r.advantageMode === 'advantage' ? '↑' : '↓'}(${r.dice.join(', ')}→${r.natural})`
    : `d20(${r.natural})`;
  const extraMath = (r.assistBonus ? ` +${r.assistBonus} destek` : '') + (r.trainBonus ? ` +${r.trainBonus} antrenman` : '');
  const math = `${diceText} ${r.bonus >= 0 ? '+' : ''}${r.bonus}${extraMath}${r.stressPenalty ? ` ${r.stressPenalty} stres` : ''}${r.coverMod ? ` ${r.coverMod > 0 ? '+' : ''}${r.coverMod} siper` : ''}${r.conditionMod ? ` ${r.conditionMod > 0 ? '+' : ''}${r.conditionMod} ortam` : ''} = ${r.total}`;
  const advNote = r.advantageMode && r.advantageSources?.length
    ? ` [${r.advantageMode === 'advantage' ? 'Avantaj' : 'Dezavantaj'}: ${r.advantageSources.join(', ')}]`
    : '';
  const passiveTags = [
    ...(Array.isArray(r.passiveSources) ? r.passiveSources : []),
    ...(r.stressIgnoredByPassive ? ['Stres Yoksayıldı'] : [])
  ];
  const passiveNote = (passiveTags.length ? ` [Pasif: ${passiveTags.join(' · ')}]` : '')
    + (r.conditionSources?.length ? ` [Ortam: ${r.conditionSources.join(' · ')}]` : '');
  const ammoNote = r.ammo && !r.outOfAmmo ? ` · 🔫 ${r.ammo.name}: ${r.ammo.left} mermi kaldı` : '';
  const hitNote = houndBite ? ' · Asayiş Tazısı · kasık ısırığı' : '';
  const rollLine = r.outOfAmmo
    ? `🔫 ŞARJÖR BOŞ — ${r.ammo?.name || 'silah'} tık diye boşa düştü${r.ammo ? ' (' + r.ammo.left + '/' + r.ammo.cost + ' mermi)' : ''} → BAŞARISIZ — "${r.reason}"`
    : isContested
      ? `⚖️ İKNA ÇEKİŞMESİ: ${math}${advNote}${passiveNote} — "${r.reason}"`
      : `${isBreaking ? '💥' : '🎲'} ${math} (Zorluk ${r.dc}) → ${badge}${advNote}${passiveNote} — "${r.reason}"${ammoNote}${hitNote}`;

  const decisionLine = settledLegacyRoll
    ? `🍃 Kıl payı ıskalama (${r.total} / Zorluk ${r.dc}). Hedefe ulaşamadı, bedeli hafif. — "${r.reason}"`
    : null;
  state.feed.push({
    id: `roll_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
    turn: state.turnNumber || 0,
    timestamp: now,
    type: 'roll',
    speaker: `${r.playerName} · ${isBreaking ? 'KIRILMA' : isContested ? 'İKNA' : settledLegacyRoll ? 'KIL PAYI' : 'ZAR'} (${r.statLabel})`,
    portrait: state.players?.[r.playerId]?.portrait || null,
    text: decisionLine || rollLine
  });

  // Consequences: Breaking outcome, critical-failure stress, roll-linked clocks
  const roller = state.players?.[r.playerId];
  recordRoll(state, { ...r, defense: targetRoll?.defense, weaponId: targetRoll?.weaponId, fireMode: targetRoll?.fireMode });
  const rStats = ensurePlayerSessionStats(state, r.playerId);
  if (rStats && !r.outOfAmmo) {
    rStats.rolls += 1;
    if (r.success) rStats.successes += 1;
    if (r.natural === 20) rStats.nat20 += 1;
    if (r.natural === 1) rStats.nat1 += 1;
  }
  if (r.assistStress?.length) {
    pushSystemFeed(state, 'DESTEK BEDELİ', `😰 ${r.assistStress.join(', ')} ${r.playerName} için açıkta kalıp dikkatini böldü (+1 stres).`);
  }
  if (r.outOfAmmo) {
    recordMoment(state, { kind: 'empty_mag', playerIds: [r.playerId], text: `${r.playerName} kritik anda tetiğe bastı ama ${r.ammo?.name || 'silah'} tık diye boşa düştü — "${r.reason}"` });
  } else {
    if (r.natural === 20 || r.natural === 1) {
      state.lastCritRoll = {
        id: `crit_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        playerId: r.playerId,
        playerName: r.playerName,
        statLabel: r.statLabel || '',
        natural: r.natural,
        total: r.total,
        reason: String(r.reason || '').slice(0, 96),
        turn: state.turnNumber || 0
      };
    }
    if (!isBreaking && !isContested && (r.natural === 20 || r.natural === 1)) {
      recordMoment(state, { kind: r.natural === 20 ? 'nat20' : 'nat1', playerIds: [r.playerId], text: `${r.playerName} doğal ${r.natural} attı — "${r.reason}"` });
    }
  }
  if (isBreaking) {
    resolveBreakingRoll(state, roller, r);
    if (roller) {
      recordMoment(state, r.breakEffect
        ? { kind: 'breaking', playerIds: [roller.id], text: `${roller.name} stres altında kırıldı (${r.breakEffect})` }
        : { kind: 'rallied', playerIds: [roller.id], text: `${roller.name} kırılmanın eşiğinden dişlerini sıkıp geri döndü` });
    }
  } else {
    if (r.natural === 1 && roller) {
      addStress(roller, 1);
      pushSystemFeed(state, 'STRES', `😰 Kritik hata ${roller.name} üzerinde iz bıraktı (+1 stres → ${roller.stress}/10).`);
    }
    if (!isContested && targetRoll) {
      if (r.success && targetRoll.fireMode === 'suppress' && state.combat?.active) {
        const ally = state.players?.[targetRoll.suppressForPlayerId];
        if (ally && ally.alive !== false && (ally.hp ?? 1) > 0) {
          state.squadEffects ??= [];
          if (!state.squadEffects.some((e) => e?.kind === 'suppression' && e.targetPlayerId === ally.id && e.forNextTurn)) {
            state.squadEffects.push({ kind: 'suppression', targetPlayerId: ally.id, forNextTurn: true, source: `Bastırma (${r.playerName})` });
            pushSystemFeed(state, 'BASTIRMA', `🛡️ ${r.playerName}, ${ally.name} için geçiş alanı açtı. Sonraki turdaki ilk riskli geçiş zarı +2 destek alır.`);
          }
        }
      }
      const clockId = r.success ? targetRoll.clockOnSuccess : targetRoll.clockOnFail;
      // v4.72: kampta tehlike sayaçları durur
      const frozenInCamp = state.camp && (state.clocks || []).some((c) => c.id === clockId && c.kind === 'danger');
      if (clockId && !frozenInCamp) {
        tickClock(state, clockId, targetRoll.clockTicks || 1, `${r.playerName} · ${r.success ? 'başarı' : 'başarısızlık'}`);
      }
      // Dashing for cover: a successful roll puts the player in it (still capped by the scene)
      if (targetRoll.coverOnSuccess && roller) {
        if (r.success) {
          roller.cover = capCover(targetRoll.coverOnSuccess, sceneCoverMax(state));
          pushSystemFeed(state, 'SİPER', `🛡️ ${roller.name} siper aldı: ${COVER_LABEL[roller.cover]}.`);
        } else {
          pushSystemFeed(state, 'SİPER', `⚠️ ${roller.name} sipere ulaşamadı — ${COVER_LABEL[validCover(roller.cover) || 'open']} kaldı.`);
        }
      }
    }
  }
}
