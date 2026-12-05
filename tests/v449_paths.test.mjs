// v4.49 — Duvarlar yol keser: duvar, bina, tam siper ve kapalı kapı yürünemez; köprü jetonu A* ile
// etrafından dolaştırır, gidilemeyen yerde en yakın noktada durur. Zarlar ve tehlikeler gerçek yol boyunca,
// çatışma menzili yol uzunluğuyla ölçülür. Yarım siper ve araç geçilebilir.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findRoute, resolveCommittedMove, segmentWalkable, tacticalHazardsAlong } from '../docs/items.js';
import { applyExploreMove } from '../bridge/server/battle.mjs';
import { baseState, makePlayer } from './helpers.mjs';

const TOWER = { id: 'tower', label: 'Su Kulesi', kind: 'building', x: 60, y: 30, w: 6, h: 30 }; // x 57–63, y 15–45
const inside = (p, q) => q.x > p.x - p.w / 2 && q.x < p.x + p.w / 2 && q.y > p.y - p.h / 2 && q.y < p.y + p.h / 2;
const lengthOf = (pts) => pts.slice(1).reduce((sum, q, k) => sum + Math.hypot(q.x - pts[k].x, q.y - pts[k].y), 0);

// Kapısı batıda olan kapalı oda: x 60–80, y 20–40
const ROOM = [
  { id: 'wn', label: 'Kuzey Duvarı', kind: 'wall', x: 70, y: 20, w: 22, h: 2 },
  { id: 'ws', label: 'Güney Duvarı', kind: 'wall', x: 70, y: 40, w: 22, h: 2 },
  { id: 'we', label: 'Doğu Duvarı', kind: 'wall', x: 80, y: 30, w: 2, h: 22 },
  { id: 'wa', label: 'Batı Duvarı', kind: 'wall', x: 60, y: 22.5, w: 2, h: 5 },
  { id: 'wb', label: 'Batı Duvarı', kind: 'wall', x: 60, y: 37.5, w: 2, h: 5 }
];
const DOOR = { id: 'door', label: 'Oda Kapısı', kind: 'door', x: 60, y: 30, w: 2, h: 10 };

describe('v4.49 yol bulma', () => {
  test('binanın içinden değil etrafından dolaşır; yol uzunluğu ölçülür', () => {
    assert.equal(segmentWalkable([TOWER], { x: 50, y: 30 }, { x: 70, y: 30 }), false);
    const res = resolveCommittedMove({ from: { x: 50, y: 30 }, to: { x: 70, y: 30 }, budgetM: 999, props: [TOWER] });
    assert.deepEqual([res.x, res.y, res.blockedBy], [70, 30, undefined]);
    assert.ok(res.path.length > 2, 'köşe noktaları var');
    assert.deepEqual(res.path[0], { x: 50, y: 30 });
    for (let k = 1; k < res.path.length; k += 1) {
      assert.ok(segmentWalkable([TOWER], res.path[k - 1], res.path[k]), `yolun ${k}. parçası binaya girmez`);
    }
    assert.ok(res.distanceM > 15, `mesafe dolanan yol boyunca (${res.distanceM} m), düz 10 m değil`);
    assert.ok(Math.abs(res.distanceM - lengthOf(res.path) * 0.5) < 0.6);
  });

  test('kapalı odaya giremez, kapının önünde durur; açık kapıdan girer', () => {
    const closed = resolveCommittedMove({ from: { x: 40, y: 30 }, to: { x: 70, y: 30 }, budgetM: 999, props: [...ROOM, DOOR] });
    assert.ok(closed.x < 60, `odanın dışında kaldı (${closed.x})`);
    assert.equal(closed.blockedBy, 'Oda Kapısı');
    const props = [...ROOM, { ...DOOR, open: true }];
    const open = resolveCommittedMove({ from: { x: 40, y: 8 }, to: { x: 70, y: 30 }, budgetM: 999, props });
    assert.deepEqual([open.x, open.y, open.blockedBy], [70, 30, undefined]);
    assert.ok(open.path.length > 2, 'kapıya kıvrılır');
    for (let k = 1; k < open.path.length; k += 1) {
      assert.ok(segmentWalkable(props, open.path[k - 1], open.path[k]), 'duvarlardan geçmez');
    }
    assert.equal(findRoute([...ROOM, DOOR], { x: 40, y: 30 }, { x: 70, y: 30 }).reached, false);
  });

  test('kapalı kapının ardındaki hedefe dolanarak kapının önüne varır, arka duvara değil', () => {
    const wallInWay = { id: 'tower', label: 'Su Kulesi', kind: 'building', x: 45, y: 30, w: 6, h: 34 };
    const res = resolveCommittedMove({ from: { x: 30, y: 30 }, to: { x: 70, y: 30 }, budgetM: 999, props: [wallInWay, ...ROOM, DOOR] });
    assert.equal(res.blockedBy, 'Oda Kapısı');
    assert.ok(res.x > 55 && res.x < 59 && res.y > 25 && res.y < 35, `kapının önünde (${res.x}, ${res.y})`);
    assert.ok(res.path.length > 2, 'kuleyi dolandı');
  });

  test('çatışmada menzil yol boyunca harcanır', () => {
    const res = resolveCommittedMove({ from: { x: 50, y: 30 }, to: { x: 70, y: 30 }, budgetM: 9, props: [TOWER] });
    assert.equal(res.clamped, true);
    assert.ok(res.distanceM <= 9.1, `${res.distanceM} m`);
    assert.ok(res.x < 57 || res.y < 15 || res.y > 45, 'binanın içinde değil');
    assert.ok(res.y !== 30, 'düz çizgi üstünde değil, dolanma yolunda');
  });

  test('yarım siper ve araç yolu kesmez', () => {
    const props = [
      { id: 'van', label: 'Minibüs', kind: 'vehicle', x: 60, y: 30, w: 10, h: 6 },
      { id: 'crate', label: 'Sandık', kind: 'cover', cover: 'half', x: 45, y: 30, w: 4, h: 4 }
    ];
    const res = resolveCommittedMove({ from: { x: 35, y: 30 }, to: { x: 75, y: 30 }, budgetM: 999, props });
    assert.deepEqual([res.x, res.y, res.path, res.blockedBy], [75, 30, undefined, undefined]);
  });

  test('tehlike alanı gerçek yolda değilse sayılmaz; pakete köşeler (via) gider', () => {
    const zone = { id: 'mine', label: 'Mayın', kind: 'danger', x: 54, y: 30, r: 2.5 };
    const stats = { str: 12, agi: 12, end: 12, int: 12, cha: 10, ctrl: 12 };
    const state = baseState({
      phase: 'playing',
      turnNumber: 3,
      players: { p1: makePlayer('p1', 'Bora', { archetypeId: 'veteran', stats, hp: 12, maxHp: 12, willpower: 10 }) },
      tacticalMap: { title: 'Avlu', props: [TOWER], zones: [zone], tokens: [{ id: 'p1', label: 'Bora', side: 'player', x: 50, y: 30 }] }
    });
    assert.deepEqual(tacticalHazardsAlong(state.tacticalMap, { x: 50, y: 30 }, { x: 70, y: 30 }).zones, ['Mayın'], 'düz çizgi mayından geçerdi');
    const r = applyExploreMove(state, 'p1', { x: 70, y: 30 });
    assert.equal(r.ok, true);
    const entry = state.exploreMoves[0];
    assert.deepEqual(entry.to, { x: 70, y: 30 });
    assert.equal(entry.zones, undefined, 'dolanan yol mayına girmedi');
    assert.ok(Array.isArray(entry.via) && entry.via.length >= 1, 'köşeler pakette');
    assert.ok(entry.distanceM > 15);
  });

  test('sürükleme önizlemesi kırık yolu çizer', () => {
    const squad = readFileSync(new URL('../docs/squad.js', import.meta.url), 'utf8');
    const events = readFileSync(new URL('../docs/events.js', import.meta.url), 'utf8');
    assert.match(squad, /buildDragMovePreviewSvg\(fromPt, toPt, targetLabel = '', large = false, budgetM = null, route = null\)/);
    assert.match(squad, /<polyline class="move-intent-line"/);
    assert.match(events, /resolved\?\.path \|\| null\)/);
  });
});
