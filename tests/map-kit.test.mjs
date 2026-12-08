import test from 'node:test';
import assert from 'node:assert/strict';
import { applyExploreMove, applyTacticalMapPatch, commitCombatMove } from '../bridge/server/battle.mjs';
import { segmentWalkable } from '../docs/items.js';
import { modularMapEnabled } from '../docs/map-kit.js';
import { buildMapKitPiece } from '../docs/map-kit-svg.js';
import { combatTileAt, exploreStepTarget, reachableCombatTiles, tacticalMovementScope } from '../docs/map-movement.js';
import { depotKitMap, stationKitMap } from './map-kit-fixtures.mjs';
import { baseState, makePlayer } from './helpers.mjs';

test('Aynı katalog istasyon ve depoyu kurar; dönüş görseli, duvarı, kapıyı ve siperi birlikte etkiler', () => {
  const state = baseState();
  applyTacticalMapPatch(state, stationKitMap);
  assert.equal(modularMapEnabled(state.tacticalMap), true);
  const station = state.tacticalMap.props.find((p) => p.id === 'station_box_b');
  assert.deepEqual([station.kind, station.w, station.h, station.cover], ['cover', 5, 6, 'half']);
  assert.match(buildMapKitPiece(station), /data-kit-piece="supply_crate".*rotate\(90\)/s);
  applyTacticalMapPatch(state, { props: [{ id: 'station_box_b', rotation: 0 }] });
  const rotated = state.tacticalMap.props.find((p) => p.id === station.id);
  assert.deepEqual([rotated.x, rotated.y, rotated.w, rotated.h], [station.x, station.y, 6, 5]);
  assert.equal(state.tacticalMap.visualStyle, 'kit');

  applyTacticalMapPatch(state, depotKitMap);
  assert.ok(!state.tacticalMap.props.some((p) => p.id === station.id));
  assert.equal(state.tacticalMap.props.filter((p) => p.kitPiece === 'supply_crate').length, 3);
  assert.equal(segmentWalkable(state.tacticalMap.props, { x: 45, y: 60 }, { x: 45, y: 53 }), true);
  applyTacticalMapPatch(state, { props: [{ id: 'depot_door', open: false }] });
  assert.equal(segmentWalkable(state.tacticalMap.props, { x: 45, y: 60 }, { x: 45, y: 53 }), false);
});

test('Keşif adımı düz kalır ve eski turdan gelen komut uygulanmaz', () => {
  const scout = makePlayer('p_scout', 'İzci');
  const state = baseState({ phase: 'playing', turnNumber: 4, players: { [scout.id]: scout } });
  applyTacticalMapPatch(state, {
    title: 'Prova', props: [{ id: 'wall', kitPiece: 'wall_panel', x: 25, y: 30, rotation: 90 }],
    tokens: [{ id: scout.id, side: 'player', x: 20, y: 30 }]
  });
  const target = exploreStepTarget({ x: 20, y: 30 }, { x: 1, y: 0 }, state.tacticalMap, null);
  assert.equal(target?.y, 30);
  assert.ok(target.x > 20 && target.x < 23);
  assert.equal(applyExploreMove(state, scout.id, { ...target, step: { ...tacticalMovementScope(state), turn: 3 } }).ok, false);
  assert.equal(applyExploreMove(state, scout.id, { x: 28, y: 30, step: tacticalMovementScope(state) }).move, null);
  const move = applyExploreMove(state, scout.id, { ...target, step: tacticalMovementScope(state) });
  assert.deepEqual([move.move.x, move.move.y, state.exploreMoves[0].steps], [target.x, target.y, 1]);
});

test('Çatışma karesi ulaşılabilir ve boş olmalı; siper önizlemesi köprü sonucuyla aynı', () => {
  const scout = makePlayer('p_scout', 'İzci');
  const state = baseState({ phase: 'playing', players: { [scout.id]: scout }, combat: { active: true } });
  applyTacticalMapPatch(state, {
    props: [{ id: 'wall', kind: 'wall', x: 30, y: 33, w: 4, h: 58 }],
    tokens: [{ id: scout.id, side: 'player', x: 22.5, y: 22.5 }]
  });
  assert.deepEqual(combatTileAt({ x: 26, y: 21 }), { x: 27.5, y: 22.5 });
  const tiles = reachableCombatTiles(state.tacticalMap, { x: 22.5, y: 22.5 }, 7, [{ x: 22.5, y: 27.5 }]);
  assert.ok(!tiles.some(({ x }) => x > 30));
  assert.ok(!tiles.some(({ x, y }) => x === 22.5 && y === 27.5));
  const byWall = tiles.find(({ x, y }) => x === 27.5 && y === 22.5);
  assert.equal(byWall?.cover, 'full');
  assert.equal(commitCombatMove(state, scout.id, byWall).coverNear, 'full');
});
