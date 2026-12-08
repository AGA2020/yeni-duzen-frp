import test from 'node:test';
import assert from 'node:assert/strict';
import { applyExploreMove, applyTacticalMapPatch, commitCombatMove } from '../bridge/server/battle.mjs';
import { cleanMoveIntent, fogHiddenIds, sightBetween } from '../docs/items.js';
import { resolveTacticalMove } from '../docs/level-movement.js';
import { cameraRelativeDirection, exploreStepTarget, reachableCombatTiles } from '../docs/map-movement.js';
import { characterModelMesh, sampleModelTravel } from '../docs/character-model.js';
import { roofKitMap } from './map-kit-fixtures.mjs';
import { baseState, makePlayer } from './helpers.mjs';

const scout = makePlayer('p_roofscout', 'İzci');
const ground = { x: 42.5, y: 42.5, level: 0 };
const goal = { x: 62.5, y: 42.5, level: 1 };

function roofState({ combat = false } = {}) {
  const state = baseState({ phase: 'playing', players: { [scout.id]: scout }, combat: { active: combat } });
  applyTacticalMapPatch(state, {
    ...roofKitMap, fog: true,
    tokens: [
      { id: scout.id, side: 'player', ...ground },
      { id: 'roof_guard', side: 'enemy', x: 66, y: 42.5, level: 1 }
    ]
  });
  return state;
}

test('Merdiven menzile dahildir; çatının dışına veya merdivensiz üst kata gidilmez', () => {
  const { tacticalMap: tm } = roofState();
  assert.equal(resolveTacticalMove({ tm, from: ground, to: goal, budgetM: 5 }), null);
  assert.ok(resolveTacticalMove({ tm, from: ground, to: goal, budgetM: 7 }).x < goal.x);
  const route = resolveTacticalMove({ tm, from: ground, to: goal, budgetM: 9 });
  assert.equal(route.distanceM, 8);
  assert.equal(route.stairs, true);
  assert.deepEqual(route.path.slice(1, 3), [tm.roof.stairs.ground, tm.roof.stairs.landing]);
  assert.ok(reachableCombatTiles(tm, ground, 9, [], 1).some((tile) => tile.x === goal.x && tile.y === goal.y && tile.level === 1));
  assert.equal(resolveTacticalMove({ tm, from: goal, to: { x: 49, y: 42, level: 1 }, budgetM: 9 }), null);
  assert.equal(exploreStepTarget({ x: 83.5, y: 42, level: 1 }, { x: 1, y: 0 }, tm, null), null);
});

test('Oyuncu keşifte çatıya çıkar, çatıdaki görüş açılır ve merdivenden yine inebilir', () => {
  const state = roofState();
  assert.ok(fogHiddenIds(state).has('roof_guard'));
  assert.equal(sightBetween(state.tacticalMap, ground, goal)?.block, 'full');
  const up = applyExploreMove(state, scout.id, goal);
  assert.deepEqual([up.move.x, up.move.y, up.move.level], [goal.x, goal.y, 1]);
  assert.deepEqual(state.exploreMoves[0].to, goal);
  assert.ok(!fogHiddenIds(state).has('roof_guard'));
  const down = applyExploreMove(state, scout.id, ground);
  assert.deepEqual([down.move.x, down.move.y, down.move.level], [ground.x, ground.y, 0]);
});

test('Çatışmada onaylanan kat, rota ve merdiven tur verisine girer', () => {
  const state = roofState({ combat: true });
  assert.deepEqual(cleanMoveIntent([goal.x, goal.y, 1]), goal);
  const move = commitCombatMove(state, scout.id, goal);
  assert.deepEqual(move.from, ground);
  assert.deepEqual(move.to, goal);
  assert.equal(move.stairs, true);
  assert.equal(state.tacticalMap.tokens.find((token) => token.id === scout.id).level, 1);
  const path = state.tacticalMap.tokens.find((token) => token.id === scout.id).modelStairPath;
  assert.deepEqual(path, [move.from, ...move.via, move.to]);
  assert.equal(sampleModelTravel(path, .05).action, 'walk');
  const climb = sampleModelTravel(path, .5);
  assert.equal(climb.action, 'climb');
  assert.ok(climb.height > 0);
  assert.equal(sampleModelTravel(path, 1).height, sampleModelTravel(path, .95).height);
  applyTacticalMapPatch(state, { tokenMoves: { [scout.id]: [66, 42.5, 1] } });
  assert.equal(state.tacticalMap.tokens.find((token) => token.id === scout.id).modelStairPath, undefined);
});

test('Karakter kareleri yön, yürüyüş, merdiven ve siper duruşuna göre değişir', () => {
  const idle = characterModelMesh();
  assert.match(idle, /<image href="assets\/workshop\/scout\.webp"/);
  assert.doesNotMatch(idle, /NaN|Infinity/);
  for (const pose of [{ heading: 190 }, { action: 'walk', phase: 1 }, { action: 'climb', phase: 1 }, { stance: 1 }]) {
    const mesh = characterModelMesh(pose);
    assert.notEqual(mesh, idle);
    assert.doesNotMatch(mesh, /NaN|Infinity/);
  }
});

test('Eğik kamerada W ekranın yukarısına, D sağına gider', () => {
  const matrix = { a: .88, b: .13, c: -.14, d: .64 };
  for (const direction of [{ x: 0, y: -1 }, { x: 1, y: 0 }, { x: 1, y: -1 }]) {
    const world = cameraRelativeDirection(matrix, direction);
    assert.ok(Math.abs(matrix.a * world.x + matrix.c * world.y - direction.x) < 1e-8);
    assert.ok(Math.abs(matrix.b * world.x + matrix.d * world.y - direction.y) < 1e-8);
  }
  const stepped = exploreStepTarget(ground, { x: 0, y: -1 }, roofState().tacticalMap, null, 1.13);
  assert.ok(stepped && stepped.y < ground.y && ground.y - stepped.y < 1.25);
});
