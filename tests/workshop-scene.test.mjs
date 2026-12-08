import test from 'node:test';
import assert from 'node:assert/strict';
import { applyTacticalMapPatch } from '../bridge/server/battle.mjs';
import { projectElevatedPosition } from '../docs/elevated-map.js';
import { resolveTacticalMove } from '../docs/level-movement.js';
import { buildWorkshopScene, followWorkshopGround, workshopRoofBox, workshopWallBlocks } from '../docs/workshop-scene.js';
import { roofKitMap, workshopYardMap } from './map-kit-fixtures.mjs';
import { baseState } from './helpers.mjs';

test('3B duvar, kamera ile karakter arasına girdiğinde saydamlaşır', () => {
  const wall = [[61, 46, 71, 48], 0, 7];
  assert.equal(workshopWallBlocks(wall, { x: 65, y: 43, height: 0 }), true);
  assert.equal(workshopWallBlocks(wall, { x: 65, y: 49, height: 0 }), false);
  assert.equal(workshopWallBlocks(wall, { x: 65, y: 43, height: 9.8 }), false);
  assert.equal(workshopWallBlocks(wall, { x: 55, y: 42, height: 0 }), false);
});

test('Atölye 07 aynı kit parçalarıyla açık bir giriş, siperler ve oynanabilir çatı oluşturur', () => {
  const state = baseState();
  applyTacticalMapPatch(state, workshopYardMap);
  const tm = state.tacticalMap;
  const street = { x: 52.5, y: 51, level: 0 };
  const shop = { x: 52.5, y: 40, level: 0 };
  const walk = resolveTacticalMove({ tm, from: street, to: shop, budgetM: 6 });
  assert.equal(walk.y, shop.y);
  assert.equal(tm.props.find(prop => prop.id === 'maintenance_pickup').cover, 'half');

  const tile = { x: 77.5, y: 42.5, level: 1 };
  const climb = resolveTacticalMove({ tm, from: { x: 79, y: 54.5, level: 0 }, to: tile, budgetM: 8 });
  assert.equal(climb.stairs, true);
  assert.equal(climb.level, 1);
  assert.equal(climb.x, tile.x);
  assert.equal(climb.y, tile.y);

  const scene = buildWorkshopScene(tm, 0);
  assert.equal(scene.opaque.filter(object => object.model === 'bench').length, 2);
  assert.equal(scene.opaque.filter(object => object.model === 'pickup').length, 1);
  assert.equal(scene.lights.entry[0], 52.5);
  assert.ok(scene.walls.some(wall => wall.meshes.some(mesh => mesh.material === 'entry-sign')));
});

test('Avlu kamerası yürüyüş alanının bütün kenarlarında karakteri gösterir', () => {
  const box = followWorkshopGround(roofKitMap.roof);
  const roof = workshopRoofBox(roofKitMap.roof);
  assert.ok(Math.abs(box[2] / box[3] - roof[2] / roof[3]) < .0001);
  for (const [x, y] of [[4, 5], [4, 61], [96, 5], [96, 61]]) {
    const point = { x, y, height: 0 };
    const [left, top, width, height] = followWorkshopGround(roofKitMap.roof, point, box);
    const projected = projectElevatedPosition(point);
    assert.ok(projected.x > left && projected.x < left + width);
    assert.ok(projected.y > top && projected.y < top + height);
    assert.equal(width / height, box[2] / box[3]);
  }
});
