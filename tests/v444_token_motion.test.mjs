// v4.44 — Jetonlar yeni tura kayarak geçer: kayma planı (kayacak / belirecek / solacak) ve süre.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { MOTION_MAX_MS, MOTION_MIN_MS, planTokenMotion, slideDurationMs } from '../docs/token-motion.js';

const at = (entries) => new Map(entries.map(([id, x, y]) => [id, { x, y }]));
const WALL = { id: 'wall', label: 'Beton Duvar', kind: 'wall', x: 50, y: 30, w: 4, h: 30 };

describe('v4.44 jeton hareketi planı', () => {
  test('yer değiştiren kayar, yerinde duran oynamaz', () => {
    const plan = planTokenMotion(at([['a', 10, 10], ['b', 30, 30]]), at([['a', 20, 10], ['b', 30, 30]]), { props: [] });
    assert.deepEqual(plan.slides.map((s) => s.id), ['a']);
    assert.deepEqual(plan.slides[0].from, { x: 10, y: 10 });
    assert.deepEqual(plan.slides[0].to, { x: 20, y: 10 });
    assert.deepEqual([plan.fadeIn, plan.fadeOut], [[], []]);
  });

  test('sise giren (artık gelmeyen) solar, sisten çıkan (yeni gelen) belirir; ikisi de kaymaz', () => {
    const plan = planTokenMotion(at([['guard', 60, 30], ['p1', 20, 20]]), at([['p1', 20, 20], ['ambush', 70, 50]]), { props: [] });
    assert.deepEqual(plan.slides, []);
    assert.deepEqual(plan.fadeOut, ['guard']);
    assert.deepEqual(plan.fadeIn, ['ambush']);
  });

  test('çok uzun sıçrama ya da yolu olmayan duvar arkası kaymaz: eski yerde solar, yenisinde belirir', () => {
    // v4.50: duvarın etrafından yol varsa dolaşarak kayar (v450_map_check); burada duvar kroki boyu, yol yok
    const tall = { ...WALL, y: 33, h: 70 };
    const plan = planTokenMotion(at([['npc', 40, 30], ['run', 5, 5]]), at([['npc', 60, 30], ['run', 95, 60]]), { props: [tall] });
    assert.deepEqual(plan.slides, []);
    assert.deepEqual(plan.fadeOut.sort(), ['npc', 'run']);
    assert.deepEqual(plan.fadeIn.sort(), ['npc', 'run']);
  });

  test('yarım siperin (araç, engel) yanından geçen kayar', () => {
    const car = { id: 'car', kind: 'vehicle', x: 50, y: 30, w: 6, h: 4 };
    const plan = planTokenMotion(at([['g', 40, 30]]), at([['g', 60, 30]]), { props: [car] });
    assert.deepEqual(plan.slides.map((s) => s.id), ['g']);
  });

  test('süre mesafeyle artar, en az kısa bir an, en fazla ~1 sn', () => {
    assert.equal(slideDurationMs(1), MOTION_MIN_MS);
    assert.equal(slideDurationMs(500), MOTION_MAX_MS);
    assert.ok(slideDurationMs(30) > slideDurationMs(20));
  });
});
