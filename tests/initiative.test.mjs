import assert from 'node:assert/strict';
import test from 'node:test';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

test('eski tekrar ayarı açık kalsa bile ara zarlar ve yeni raunt mevcut inisiyatifi korur', async (t) => {
  const player = makePlayer('ada', 'Ada', { stats: { str: 10, agi: 10, end: 10, int: 10, cha: 10, ctrl: 10 } });
  const enemy = { id: 'guard', name: 'Gözcü', ctrl: 10 };
  const order = [
    { id: player.id, name: player.name, side: 'ally', agi: 0, ctrl: 0, natural: 16, total: 16, tiebreaks: [] },
    { id: enemy.id, name: enemy.name, side: 'enemy', agi: 0, ctrl: 0, natural: 6, total: 6, tiebreaks: [] }
  ];
  const b = await startBridge({ dice: [12, 16, 3], state: baseState({
    turnNumber: 47, phase: 'playing', players: { [player.id]: player },
    combat: { active: true, round: 3, rerollEachRound: true, enemies: [enemy], order }
  }) });
  t.after(() => b.stop());
  const play = async () => {
    const response = await b.post('/api/turn', {
      eventType: 'player_turn', actions: [{ playerId: player.id, text: 'Mevzimi koruyorum.' }]
    });
    assert.equal(response.status, 200);
  };

  await play();
  let state = await b.gmReply({ turnNumber: 47, pendingRolls: [{ id: 'defend', playerId: player.id, stat: 'ctrl', dc: 10 }] });
  assert.equal(state.combat.round, 3);
  assert.deepEqual(state.combat.order, order);
  assert.equal((await b.roll('defend', player.id)).json.roll.natural, 12);

  state = await b.gmReply({ turnNumber: 48, combatPatch: { reroll: true, enemiesAdd: [{ id: 'backup', name: 'Takviye', ctrl: 10 }] } });
  assert.equal(state.combat.round, 4);
  assert.deepEqual(state.combat.order.map(({ id, natural }) => [id, natural]), [['ada', 16], ['backup', 16], ['guard', 6]]);
  assert.deepEqual(state.combat.order.filter(({ id }) => id !== 'backup'), order);
  assert.equal(state.feed.filter(({ speaker }) => speaker?.startsWith('İNİSİYATİF')).length, 0);

  await play();
  state = await b.gmReply({ turnNumber: 48, pendingRolls: [{ id: 'move', playerId: player.id, stat: 'agi', dc: 10 }] });
  assert.equal(state.combat.round, 4);
  assert.equal((await b.roll('move', player.id)).json.roll.natural, 3);
});
