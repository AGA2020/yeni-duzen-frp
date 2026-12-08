import test from 'node:test';
import assert from 'node:assert/strict';
import { checkReply } from '../bridge/reply-check.mjs';
import { trackCombatPressure } from '../bridge/server/combat-pressure.mjs';
import { recordRoll, writingReport } from '../bridge/writing-aid.mjs';
import { assistBonusFor } from '../docs/assist.js';
import { baseState, GEAR, makePlayer, startTable } from './helpers.mjs';

const shooter = makePlayer('p_shooter', 'Deniz', {
  cover: 'full', stats: { str: 10, agi: 10, end: 10, int: 10, cha: 10, ctrl: 16 }, inventory: [GEAR.m4()]
});
const runner = makePlayer('p_runner', 'Ekin');
const combat = { active: true, round: 1, enemies: [{ id: 'sentry', name: 'Nöbetçi', hp: 12 }] };
const roll = (id, playerId, extra = {}) => ({ id, playerId, dc: 12, reason: id, ...extra });

test('bastırma sis, tam siper ve mermiyi uygular; geçişe yalnız bir kez destek verir', async (t) => {
  const b = await startTable([shooter, runner], { dice: [9, 7, 5, 17, 12, 12, 12, 12], scene: { conditions: ['sis'] } });
  t.after(() => b.stop());
  await b.gmReply({ combatPatch: { active: true, enemies: combat.enemies } });
  const suppressed = await b.gmReply({ pendingRolls: [roll('bastır', shooter.id, {
    fireMode: 'suppress', weaponId: 'm4', ammoCost: 2, suppressForPlayerId: runner.id
  })] });
  assert.equal(suppressed.pendingRolls[0].stat, 'ctrl');
  const fire = (await b.roll('bastır', shooter.id)).json.roll;
  assert.equal(fire.success, true);
  assert.equal(fire.conditionMod, -2);
  assert.equal(fire.coverMod, -2);
  assert.equal(fire.ammo.left, 18);
  const closed = await b.gmReply({});
  assert.equal(closed.combat.enemies[0].hp, 12);
  assert.ok(closed.squadEffects.some((e) => e.kind === 'suppression' && e.forNextTurn));

  const turn = await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: runner.id, text: 'Açılan aralıktan geçiyorum.' }] });
  assert.equal(turn.status, 200);
  await b.gmReply({ pendingRolls: [
    roll('mekanizma', runner.id, { stat: 'int' }),
    roll('geçiş', runner.id, { stat: 'agi', tags: ['escape'] }),
    roll('ikinci geçiş', runner.id, { stat: 'agi', tags: ['escape'] }),
    roll('şoka diren', shooter.id, { defenseReaction: 'endure' })
  ] });
  assert.equal((await b.roll('mekanizma', runner.id)).json.roll.assistBonus, 0);
  const covered = (await b.roll('geçiş', runner.id)).json.roll;
  assert.equal(covered.assistBonus, 2);
  assert.match(covered.assistSources[0], /Bastırma/);
  assert.equal((await b.roll('ikinci geçiş', runner.id)).json.roll.assistBonus, 0);
  const endurance = (await b.roll('şoka diren', shooter.id)).json.roll;
  assert.equal(endurance.stat, 'end');
  assert.equal(endurance.coverMod, 0);
  assert.equal(endurance.conditionMod, undefined);
  assert.equal((await b.state()).players[shooter.id].stress, 0);
  await b.gmReply({ combatPatch: { active: false } });
  assert.equal((await b.state()).squadEffects.some((e) => e.kind === 'suppression'), false);
});

test('prova kendi kendine bastırma desteğini ve çelişkili savunma seçimini yakalar', () => {
  const state = baseState({ combat, players: { [shooter.id]: shooter, [runner.id]: runner } });
  const checked = checkReply({ pendingRolls: [
    roll('kendisi', shooter.id, { fireMode: 'suppress', weaponId: 'm4', suppressForPlayerId: shooter.id }),
    roll('silahsız', shooter.id, { fireMode: 'suppress', suppressForPlayerId: runner.id }),
    roll('çelişki', shooter.id, { fireMode: 'shot', weaponId: 'm4', defenseReaction: 'hold' })
  ] }, state);
  assert.match(checked.warnings.join(' '), /kendisi dışında/);
  assert.match(checked.warnings.join(' '), /weaponId/);
  assert.match(checked.warnings.join(' '), /aynı zarda/);
});

test('bir geçidi kapatan düşmanın baskısı savunma zarı istemeden de sayılır', () => {
  const outcome = trackCombatPressure({ before: combat, after: combat, reply: {
    combatPatch: { pressureAction: 'Nöbetçi geçidin kepengini indiriyor.' }
  } });
  assert.equal(outcome.notes.length, 0);
});

test('bastırma desteği sonraki tur açılır; ateş, konumda direnme ve başka oyuncu desteği tüketemez', () => {
  const effect = { kind: 'suppression', targetPlayerId: runner.id, source: 'Bastırma', forNextTurn: true };
  const crossing = { id: 'geçiş', tags: ['escape'] };
  assert.equal(assistBonusFor(crossing, runner, [effect]).bonus, 0);
  effect.forNextTurn = false;
  assert.equal(assistBonusFor(crossing, shooter, [effect]).bonus, 0);
  assert.equal(assistBonusFor({ ...crossing, defenseReaction: 'endure' }, runner, [effect]).bonus, 0);
  assert.equal(assistBonusFor({ ...crossing, fireMode: 'shot', weaponId: 'm4' }, runner, [effect]).bonus, 0);
  assert.equal(assistBonusFor(crossing, runner, [effect]).bonus, 2);
});

test('boş tetik geçiş açmaz; konumu koruma Kontrol ile siperden faydalanır', async (t) => {
  const empty = { ...shooter, inventory: [{ ...GEAR.m4(), ammo: 0 }] };
  const b = await startTable([empty, runner], { dice: [9, 7, 5, 15] });
  t.after(() => b.stop());
  await b.gmReply({ combatPatch: { active: true, enemies: combat.enemies } });
  await b.gmReply({ pendingRolls: [
    roll('boş tetik', empty.id, { fireMode: 'suppress', weaponId: 'm4', suppressForPlayerId: runner.id }),
    roll('konum', empty.id, { defenseReaction: 'hold', stat: 'agi' })
  ] });
  const blank = (await b.roll('boş tetik', empty.id)).json.roll;
  assert.equal(blank.outOfAmmo, true);
  assert.equal(blank.natural, null);
  assert.equal(blank.success, false);
  assert.equal((await b.state()).squadEffects?.some((e) => e.kind === 'suppression') ?? false, false);
  const hold = (await b.roll('konum', empty.id)).json.roll;
  assert.equal(hold.stat, 'ctrl');
  assert.equal(hold.coverMod, 4);
});

test('karne Çeviklik payını ateş, savunma ve diğer zarlarda ayrı gösterir', () => {
  const state = {};
  recordRoll(state, { fireMode: 'suppress', weaponId: 'm4', stat: 'ctrl', success: true });
  recordRoll(state, { weaponId: 'm4', stat: 'agi', success: true });
  recordRoll(state, { defense: true, stat: 'agi' });
  recordRoll(state, { stat: 'int', success: true });
  recordRoll(state, { weaponId: 'm4', stat: 'agi', outOfAmmo: true });
  assert.ok(writingReport(state).lines.includes('Çeviklik payı (atılan zarlar): ateş 1/2 · savunma 1/1 · diğer 0/1.'));
});
