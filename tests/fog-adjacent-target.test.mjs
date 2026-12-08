import test from 'node:test';
import assert from 'node:assert/strict';
import { conditionRollMod } from '../docs/conditions.js';
import { visibleAdjacentTarget } from '../bridge/server/roll-visibility.mjs';
import { GEAR, makePlayer, startTable } from './helpers.mjs';

const player = makePlayer('p_test', 'Deniz', {
  cover: 'full', stats: { str: 10, agi: 10, end: 10, int: 10, cha: 10, ctrl: 10 },
  inventory: [GEAR.m4()]
});
const actor = { id: player.id, side: 'player', x: 40, y: 30 };
const near = { id: 'near', side: 'enemy', x: 44, y: 30 };
const shot = { playerId: player.id, stat: 'agi', fireMode: 'shot', weaponId: player.inventory[0].id };

test('yakın hedef istisnası mesafe, görüş, kat ve gerçek hedef gerektirir', () => {
  const state = { players: { [player.id]: player }, tacticalMap: { tokens: [actor, near] } };
  assert.equal(visibleAdjacentTarget(state, shot, near.id), true);
  assert.equal(visibleAdjacentTarget(state, shot, 'yok'), false);
  const withTarget = (change) => ({ ...state, tacticalMap: { tokens: [actor, { ...near, ...change }] } });
  assert.equal(visibleAdjacentTarget(withTarget({ x: 44.1 }), shot, near.id), false);
  assert.equal(visibleAdjacentTarget(withTarget({ hidden: true }), shot, near.id), false);
  assert.equal(visibleAdjacentTarget(withTarget({ alive: false }), shot, near.id), false);
  assert.equal(visibleAdjacentTarget(withTarget({ side: 'ally' }), shot, near.id), false);
  const roof = { ...state, tacticalMap: { roof: {}, tokens: [actor, { ...near, level: 1 }] } };
  assert.equal(visibleAdjacentTarget(roof, shot, near.id), false);
  const door = { id: 'door', kind: 'door', x: 42, y: 30, w: 1, h: 4, open: false };
  const obstructed = { ...state, tacticalMap: { ...state.tacticalMap, props: [door] } };
  assert.equal(visibleAdjacentTarget(obstructed, shot, near.id), false);
  door.open = true;
  assert.equal(visibleAdjacentTarget(obstructed, shot, near.id), true);
  assert.equal(visibleAdjacentTarget(state, { ...shot, fireMode: 'suppress' }, near.id), false);
});

test('köprü ve zar kartı yalnız doğrulanmış yakın hedefte sisin isabet cezasını kaldırır', async (t) => {
  const far = { ...near, id: 'far', x: 60 };
  const hidden = { ...near, id: 'hidden', hidden: true };
  const conditions = ['sis', 'karanlik'];
  const b = await startTable([player], { dice: [16, 16, 16, 16], scene: { conditions },
    extra: { tacticalMap: { tokens: [actor, near, far, hidden], props: [] } } });
  t.after(() => b.stop());
  const pending = (id, extra = {}) => ({ ...shot, id, reason: id, dc: 12, ...extra });
  const state = await b.gmReply({ tts: false, autoMedia: false, pendingRolls: [
    pending('near_shot', { targetTokenId: near.id }),
    pending('far_shot', { targetTokenId: far.id }),
    pending('hidden_shot', { targetTokenId: hidden.id }),
    pending('unknown_shot', { visibleAdjacentTarget: true })
  ] });
  assert.deepEqual(state.pendingRolls.map((r) => [r.visibleAdjacentTarget === true, Object.hasOwn(r, 'targetTokenId')]),
    [[true, false], [false, false], [false, false], [false, false]]);
  assert.deepEqual(state.pendingRolls.map((r) => conditionRollMod(r, state.scene.conditions).mod), [-2, -3, -3, -3]);
  assert.equal(conditionRollMod(state.pendingRolls[0], ['sis']).mod, 0);
  const first = (await b.roll('near_shot', player.id)).json.roll;
  assert.deepEqual(first.conditionSources, ['🌑 Karanlık −2']);
  assert.equal(first.conditionMod, -2, 'karanlık etkisi devam eder');
  assert.equal(first.coverMod, -2, 'tam siper etkisi devam eder');
  for (const id of ['far_shot', 'hidden_shot', 'unknown_shot']) {
    const rolled = (await b.roll(id, player.id)).json.roll;
    assert.equal(rolled.conditionMod, -3);
    assert.ok(rolled.conditionSources.includes('🌫️ Sis −2'));
  }
});
