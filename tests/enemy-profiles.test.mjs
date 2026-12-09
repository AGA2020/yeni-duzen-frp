import assert from 'node:assert/strict';
import test from 'node:test';
import { buildTacticalInspectData } from '../docs/items.js';
import { ENEMY_PORTRAITS, resolveKnownTacticalPortrait } from '../docs/game-data.js';
import { OVERSEER_ALPHA, TRACKER_HOUND } from '../docs/enemy-profiles.js';
import { checkReply } from '../bridge/reply-check.mjs';
import { advancePatrols } from '../bridge/server/patrol.mjs';
import { portraitForSpeaker } from '../bridge/server/portraits.mjs';
import { baseState, makePlayer, startBridge, startTable } from './helpers.mjs';

function briefing(bridge) {
  return bridge.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p1', playerName: 'İzci', text: 'Çevreyi inceliyorum.' }] });
}

test('Tazının çenesinden kaçınırken ilk doğal 1, kasık ısırığını açılan zara taşır', async (t) => {
  const player = makePlayer('p1', 'İzci');
  const enemies = [
    { id: 'tazi', name: 'Asayiş Tazısı', profile: TRACKER_HOUND, hp: 8 },
    { id: 'guard', name: 'Nöbetçi', hp: 10 }
  ];
  const bridge = await startTable([player], { dice: [18, 11, 3, 1, 4, 1, 1, 1] });
  t.after(() => bridge.stop());
  await bridge.gmReply({ combatPatch: { active: true, enemies } });
  const houndRoll = { playerId: player.id, dc: 14, reason: 'Asayiş Tazısı’nın mekanik çenesinden kaçınmak' };
  const requested = await bridge.gmReply({ pendingRolls: [
    { id: 'guard', ...houndRoll, reason: 'Nöbetçinin ateşinden sıyrılmak', defenseReaction: 'evade' },
    { id: 'miss', ...houndRoll, defenseReaction: 'evade' },
    { id: 'bite', ...houndRoll, defense: true, stat: 'agi' },
    { id: 'same-batch', ...houndRoll, defenseReaction: 'evade' }
  ] });
  assert.ok(requested.pendingRolls.every((roll) => roll.result === null));
  assert.ok(requested.feed.every((entry) => !entry.text.includes('kasık')));
  assert.deepEqual(bridge.latestInbox().resolvedRolls.map(({ id, result }) => [id, result.natural, result.hitZone]), [
    ['guard', 1, undefined], ['miss', 4, undefined], ['bite', 1, 'groin'], ['same-batch', 1, undefined]
  ]);

  const earlier = (await bridge.roll('same-batch', player.id)).json;
  assert.equal(earlier.roll.hitZone, undefined);
  assert.ok(earlier.state.feed.every((entry) => !entry.text.includes('kasık')));
  const revealed = (await bridge.roll('bite', player.id)).json;
  assert.equal(revealed.roll.hitZone, 'groin');
  assert.equal(revealed.roll.outcome, 'critical_fail');
  assert.equal(revealed.state.players[player.id].stress, earlier.state.players[player.id].stress + 1);
  assert.equal(revealed.state.players[player.id].hp, player.hp);
  assert.equal(revealed.state.feed.filter((entry) => entry.type === 'roll' && entry.text.includes('kasık')).length, 1);
  for (const id of ['guard', 'miss']) assert.equal((await bridge.roll(id, player.id)).status, 200);
  const resolved = await bridge.gmReply({ playerPatches: { [player.id]: { hpDelta: -3 } } });
  assert.equal(resolved.players[player.id].hp, player.hp - 3);

  assert.equal((await briefing(bridge)).status, 200);
  await bridge.gmReply({ pendingRolls: [{ id: 'next-batch', ...houndRoll, defenseReaction: 'evade' }] });
  const later = (await bridge.roll('next-batch', player.id)).json.roll;
  assert.equal(later.natural, 1);
  assert.equal(later.hitZone, undefined);
});

test('yeni profiller ayrı portre kullanır; Gözetmen ve MK-IV yerleşik portrelerini korur', () => {
  assert.equal(resolveKnownTacticalPortrait({ profile: TRACKER_HOUND, side: 'enemy' }), ENEMY_PORTRAITS.hound);
  assert.equal(resolveKnownTacticalPortrait({ profile: OVERSEER_ALPHA, icon: 'alien', side: 'enemy' }), ENEMY_PORTRAITS.overseerAlpha);
  assert.equal(resolveKnownTacticalPortrait({ label: 'Gözetmen Alpha', side: 'enemy' }), ENEMY_PORTRAITS.overseerAlpha);
  assert.equal(resolveKnownTacticalPortrait({ label: 'Uzaylı Gözetmen', side: 'enemy' }), ENEMY_PORTRAITS.overseer);
  assert.equal(resolveKnownTacticalPortrait({ label: 'MK-IV Tarama Dronu', side: 'enemy' }), ENEMY_PORTRAITS.drone);
  assert.equal(portraitForSpeaker('GÖZETMEN ALPHA'), ENEMY_PORTRAITS.overseerAlpha);
});

test('Asayiş Tazısı GM turundan sonra yakın yürüyüş izini alır', async () => {
  const bridge = await startBridge({ state: baseState({ phase: 'playing', turnNumber: 6, players: { p1: makePlayer('p1', 'İzci') } }) });
  try {
    let state = await bridge.gmReply({
      turnNumber: 7,
      autoMedia: false,
      tacticalMapPatch: { replace: true, title: 'Servis Koridoru', tokens: [
        { id: 'p1', side: 'player', x: 24, y: 30 },
        { id: 'tazi', profile: TRACKER_HOUND, x: 24, y: 35 },
        { id: 'guard', side: 'enemy', x: 24, y: 40 }
      ] }
    });
    assert.equal(state.tacticalMap.tokens.find((t) => t.id === 'tazi').label, 'Asayiş Tazısı');
    assert.equal((await bridge.post('/api/explore-move', { playerId: 'p1', x: 49, y: 30 })).status, 200);
    assert.equal((await briefing(bridge)).status, 200);
    state = await bridge.gmReply({ turnNumber: 8, autoMedia: false });
    assert.deepEqual(state.patrolEvents.map(({ id, kind }) => [id, kind]), [['tazi', 'track']]);
    assert.ok(state.tacticalMap.tokens.find((t) => t.id === 'tazi').x > 24);
    assert.equal(state.tacticalMap.tokens.find((t) => t.id === 'guard').x, 24);
    assert.equal((await briefing(bridge)).status, 200);
    assert.equal(bridge.latestInbox().patrolEvents[0].kind, 'track');
  } finally {
    await bridge.stop();
  }
});

test('tazı duvarın ötesinden veya menzil dışından iz alamaz', () => {
  const tracker = { id: 'tazi', profile: TRACKER_HOUND, side: 'enemy', x: 20, y: 30 };
  const wall = { id: 'wall', kind: 'wall', x: 22, y: 30, w: 1, h: 20 };
  const state = { phase: 'playing', tacticalMap: { tokens: [tracker], props: [wall] } };
  const crossing = [{ distanceM: 6, from: { x: 25, y: 30 }, to: { x: 37, y: 30 } }];
  assert.deepEqual(advancePatrols(state, new Set(), crossing), []);
  assert.equal(tracker.alert, undefined);
  state.tacticalMap.props = [];
  const distant = [{ distanceM: 6, from: { x: 49, y: 30 }, to: { x: 61, y: 30 } }];
  assert.deepEqual(advancePatrols(state, new Set(), distant), []);
  const throughRange = [{ distanceM: 29, from: { x: 5, y: 10 }, to: { x: 50, y: 47 } }];
  assert.equal(advancePatrols(state, new Set(), throughRange)[0].kind, 'track');
});

test('Gözetmen Alpha göğüs hasarını ve kapalı kanat vuruşunu engeller, açık kanat hasarını uygular', async () => {
  const bridge = await startBridge({ state: baseState({ phase: 'playing', turnNumber: 6, players: { p1: makePlayer('p1', 'İzci') } }) });
  const alpha = (state) => state.combat.enemies.find((e) => e.id === 'alpha');
  const hit = (zone, hp) => ({ combatPatch: { enemiesAdd: [{ id: 'alpha', hp, hitZone: zone }] } });
  const vents = (open) => ({ combatPatch: { enemiesAdd: [{ id: 'alpha', ventsOpen: open }] } });
  try {
    let state = await bridge.gmReply({
      turnNumber: 7, autoMedia: false,
      tacticalMapPatch: { replace: true, title: 'Hangar', tokens: [{ id: 'alpha', profile: OVERSEER_ALPHA, x: 64, y: 30 }] },
      combatPatch: { active: true, enemies: [{ id: 'alpha' }, { id: 'legacy', name: 'Uzaylı Gözetmen', hp: 10 }] }
    });
    assert.equal(state.tacticalMap.tokens.find((t) => t.id === 'alpha').label, 'Gözetmen Alpha');
    assert.equal(alpha(state).name, 'Gözetmen Alpha');
    assert.ok(state.combat.order.some((e) => e.name === 'Gözetmen Alpha'));
    assert.equal(alpha(state).hp, 18);
    assert.equal(alpha(state).inspect.hiddenWeakness, true);
    assert.equal(state.combat.enemies.find((e) => e.id === 'legacy').profile, undefined);

    const missing = { combatPatch: { enemiesAdd: [{ id: 'alpha', hp: 0, alive: false }] } };
    const missingPreview = checkReply(missing, bridge.diskState());
    assert.ok(missingPreview.warnings.some((warning) => warning.includes('Vuruş bölgesini hitZone')));
    state = await bridge.gmReply(missing);
    assert.equal(alpha(state).hp, 18);
    assert.equal(alpha(state).alive, true);
    state = await bridge.gmReply(hit(undefined, 9));
    assert.equal(alpha(state).hp, 18);
    state = await bridge.gmReply(hit('unknown', 9));
    assert.equal(alpha(state).hp, 18);

    const preview = checkReply(hit('chest', 9), bridge.diskState());
    assert.ok(preview.warnings.some((warning) => warning.includes('göğüs plakası kapalı')));
    state = await bridge.gmReply(hit('chest', 9));
    assert.equal(alpha(state).hp, 18);
    state = await bridge.gmReply(hit('vents', 9));
    assert.equal(alpha(state).hp, 18);

    state = await bridge.gmReply(vents(true));
    const inspect = buildTacticalInspectData({ token: state.tacticalMap.tokens.find((t) => t.id === 'alpha'), combatEnemy: alpha(state) });
    assert.equal(inspect.label, 'Gözetmen Alpha');
    assert.equal(inspect.hiddenWeakness, false);
    assert.deepEqual(inspect.effects, ['Soğutma kanatları açık']);
    assert.deepEqual(inspect.weaknesses, ['Mızrak savuruşunda açılan sırt kanatları']);
    state = await bridge.gmReply(hit('vents', 9));
    assert.equal(alpha(state).hp, 9);
    state = await bridge.gmReply(vents(false));
    assert.deepEqual(alpha(state).inspect.effects, ['Soğutma kanatları kapalı']);
    assert.equal(alpha(state).inspect.hiddenWeakness, false);
    state = await bridge.gmReply(hit('vents', 0));
    assert.equal(alpha(state).hp, 9);
    assert.equal(alpha(state).alive, true);

    // Gerçekten başka bir bölge hedeflendiyse hasar devam eder; eski Gözetmen etkilenmez.
    state = await bridge.gmReply(hit('other', 8));
    assert.equal(alpha(state).hp, 8);
    state = await bridge.gmReply({ combatPatch: { enemies: [
      { id: 'alpha', hp: 0, alive: false },
      { id: 'legacy', name: 'Uzaylı Gözetmen', hp: 7 }
    ] } });
    assert.equal(alpha(state).hp, 8);
    assert.equal(alpha(state).alive, true);
    assert.equal(state.combat.enemies.find(e => e.id === 'legacy').hp, 7);
    state = await bridge.gmReply({ combatPatch: { active: false } });
    assert.equal(state.combat, null, 'ekip Alpha’yı yenmeden çatışmadan ayrılabilir');
  } finally {
    await bridge.stop();
  }
});
