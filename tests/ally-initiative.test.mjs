import assert from 'node:assert/strict';
import test from 'node:test';
import { checkReply } from '../bridge/reply-check.mjs';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

const player = makePlayer('p1', 'Deniz');
const enemy = { id: 'guard', name: 'Nöbetçi' };
const scout = { id: 'scout', label: 'Gözcü', side: 'ally', x: 35, y: 40 };
const token = (id, fields = {}) => ({ ...scout, id, label: id, ...fields });
const codexNpc = ({ id, label }) => ({ id, name: label });
const battleState = (overrides = {}) => baseState({
  turnNumber: 47,
  phase: 'playing',
  players: { [player.id]: player },
  codex: { npcs: [codexNpc(scout)], intel: [] },
  tacticalMap: { title: 'Avlu', props: [], tokens: [scout] },
  ...overrides
});

test('GM provasındaki NPC katılım alanları köprüyle aynı biçimi kabul eder', () => {
  const draft = (fields) => ({ tacticalMapPatch: { tokens: [{ ...scout, ...fields }] } });
  const warnings = (fields) => checkReply(draft(fields), battleState(), null).warnings.join('\n');
  assert.match(warnings({ combatant: 'true', ctrl: 21 }), /combatant[\s\S]*ctrl/);
  assert.doesNotMatch(warnings({ combatant: false, ctrl: 0 }), /combatant|ctrl/);
});

test('Çatışmaya katılan dost NPC’ler inisiyatif atar ve pusu sırasında ekiple hareket eder', async (t) => {
  const otherTokens = [
    token('rehber', { combatant: true, ctrl: 14 }),
    token('esir', { combatant: false }),
    token('sakli', { hidden: true }),
    token('yarali', { hp: 0 }),
    token('saf-disi', { alive: false }),
    token('sivil', { side: 'npc', combatant: true }),
    token(enemy.id, { label: enemy.name }),
    token(player.id, { label: player.name, combatant: true })
  ];
  const b = await startBridge({
    state: battleState({ codex: { npcs: [scout, ...otherTokens.slice(1)].map(codexNpc), intel: [] } }),
    dice: [10, 20, 11, 10, 4, 15]
  });
  t.after(() => b.stop());
  const state = await b.gmReply({
    turnNumber: 48,
    tacticalMapPatch: { tokens: otherTokens },
    combatPatch: { active: true, surprise: 'players', enemies: [enemy] }
  });
  const { order } = state.combat;
  assert.deepEqual(order.map(({ id, total, npc }) => [id, total, Boolean(npc)]), [
    ['rehber', 12, true], ['scout', 11, true], ['p1', 11, false], ['guard', 20, false]
  ]);
  assert.deepEqual(order[1].tiebreaks, [15]);
  assert.equal(order[1].ctrl, 0, 'KONTROL yazılmadığında +0');
  assert.equal(order[3].surprised, true);
  assert.match(state.feed.find((entry) => /İNİSİYATİF/.test(entry.speaker))?.text, /Gözcü \(11/);
  assert.doesNotMatch(JSON.stringify(state.combat), /sakli/);

  const turn = await b.post('/api/turn', {
    eventType: 'player_turn', players: state.players, actions: [{ playerId: player.id, text: 'Siperde kalıyorum.' }]
  });
  assert.equal(turn.status, 200);
  assert.deepEqual(b.latestInbox().combat.order, order);
});

test('Yeni NPC eşitlikte mevcut sıranın arkasına girer ve döndüğünde zarını korur', async (t) => {
  const sameTotal = { agi: 0, ctrl: 0, natural: 11, total: 11 };
  const prevOrder = [
    { ...sameTotal, id: enemy.id, name: enemy.name, side: 'enemy', tiebreaks: [18] },
    { ...sameTotal, id: player.id, name: player.name, side: 'ally', tiebreaks: [4] }
  ];
  const b = await startBridge({
    state: battleState({ combat: { active: true, round: 2, rerollEachRound: false, enemies: [enemy], order: prevOrder } }),
    dice: [11]
  });
  t.after(() => b.stop());

  let state = await b.gmReply({ turnNumber: 48 });
  assert.equal(state.combat.round, 2);
  assert.deepEqual(state.combat.order.map(({ id, tiebreaks }) => [id, tiebreaks]), [
    [enemy.id, [18]], [player.id, [4]], [scout.id, []]
  ]);
  assert.deepEqual(state.combat.order.filter((actor) => !actor.npc), prevOrder);
  assert.equal(Object.hasOwn(state, 'combatInitiative'), false);
  const joined = state.combat.order;

  state = await b.gmReply({ turnNumber: 49, tacticalMapPatch: { tokens: [{ id: scout.id, combatant: false }] } });
  assert.equal(state.combat.round, 2);
  assert.deepEqual(state.combat.order, prevOrder);

  state = await b.gmReply({ turnNumber: 50, tacticalMapPatch: { tokens: [{ id: scout.id, combatant: true }] } });
  assert.deepEqual(state.combat.order, joined);
});
