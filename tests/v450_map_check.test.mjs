// v4.50 — Kroki denetimi ve dolanarak kayma: duvara gömülü jeton en yakın boş yere çekilir; kapalı alanda
// kalan oyuncu, ulaşılamayan çıkış ve yolu olmayan devriye durağı GM'e not düşer. Jeton duvarın içinden
// geçecekse köşeleri dönerek kayar.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { freeSpotNear, reachMap, tokenStuckIn } from '../docs/items.js';
import { checkTacticalMap, mapReachProblems, unstickTokens } from '../bridge/server/map-check.mjs';
import { planTokenMotion, pointAlong } from '../docs/token-motion.js';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

// Kapısı olmayan oda: x 60–80, y 20–40
const SEALED = [
  { id: 'wn', label: 'Kuzey Duvarı', kind: 'wall', x: 70, y: 20, w: 22, h: 2 },
  { id: 'ws', label: 'Güney Duvarı', kind: 'wall', x: 70, y: 40, w: 22, h: 2 },
  { id: 'we', label: 'Doğu Duvarı', kind: 'wall', x: 80, y: 30, w: 2, h: 22 },
  { id: 'ww', label: 'Batı Duvarı', kind: 'wall', x: 60, y: 30, w: 2, h: 22 }
];
const EXIT = { id: 'alley', label: 'Arka Sokak', kind: 'exit', x: 93, y: 10, w: 6, h: 8 };
const tok = (id, side, x, y, extra = {}) => ({ id, label: id, side, x, y, ...extra });

describe('v4.50 kroki denetimi', () => {
  test('duvara gömülü jeton en yakın boş yere çekilir; bina içindeki (kulübe) ve kapıdaki kalır', () => {
    const hut = { id: 'hut', label: 'Kulübe', kind: 'building', x: 30, y: 30, w: 10, h: 10 };
    const door = { id: 'door', label: 'Kapı', kind: 'door', x: 60, y: 50, w: 2, h: 6 };
    const tm = { props: [...SEALED, hut, door], tokens: [tok('g', 'enemy', 80, 25), tok('h', 'enemy', 30, 30), tok('d', 'enemy', 60, 50)] };
    assert.equal(tokenStuckIn(tm.props, { x: 80, y: 25 })?.id, 'we');
    const notes = unstickTokens(tm);
    assert.equal(notes.length, 1);
    assert.match(notes[0], /g jetonu "Doğu Duvarı" içindeydi/);
    const g = tm.tokens[0];
    assert.equal(tokenStuckIn(tm.props, g), null);
    assert.ok(Math.hypot(g.x - 80, g.y - 25) < 4, `yakına çekildi (${g.x}, ${g.y})`);
    assert.deepEqual([tm.tokens[1].x, tm.tokens[2].x], [30, 60]);
    assert.deepEqual(freeSpotNear([], { x: 50, y: 30 }), { x: 50.5, y: 30 });
  });

  test('kapalı alandaki oyuncular tek notta; kapı (kilitli de) açılabilir sayılır', () => {
    const tm = { props: [...SEALED, EXIT], tokens: [tok('Bora', 'player', 70, 30), tok('Deniz', 'player', 72, 34), tok('Ece', 'player', 20, 30)] };
    const problems = mapReachProblems(tm);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /^Bora, Deniz kapalı bir alanda/);
    const withDoor = SEALED.map((w) => (w.id === 'ww' ? { ...w, y: 22.5, h: 5 } : w))
      .concat({ ...SEALED[3], id: 'wb', y: 37.5, h: 5 }, { id: 'door', label: 'Hücre Kapısı', kind: 'door', locked: true, x: 60, y: 30, w: 2, h: 10 });
    assert.deepEqual(mapReachProblems({ ...tm, props: [...withDoor, EXIT] }), []);
    assert.equal(reachMap(withDoor, { x: 70, y: 30 }).has({ x: 40, y: 30 }), true);
  });

  test('ulaşılamayan çıkış ve yolu olmayan devriye durağı', () => {
    const tm = {
      props: [...SEALED, { ...EXIT, x: 70, y: 30, w: 4, h: 4 }],
      tokens: [tok('Bora', 'player', 20, 30), tok('Nöbetçi', 'enemy', 40, 50, { patrol: [{ x: 30, y: 50 }, { x: 70, y: 28 }] })]
    };
    const problems = mapReachProblems(tm);
    assert.equal(problems.length, 2);
    assert.match(problems[0], /"Arka Sokak" çıkışına hiçbir oyuncunun/);
    assert.match(problems[1], /Nöbetçi devriyesinin 2\. durağına \(70, 28\) yol yok/);
  });

  test('yol denetimi yalnız kroki kurulunca / nesne-jeton değişince; her tokenMoves turunda değil', () => {
    const tm = { props: SEALED, tokens: [tok('Bora', 'player', 70, 30)] };
    assert.equal(checkTacticalMap(tm, { tokenMoves: [{ id: 'Bora', x: 70, y: 30 }] }).problems.length, 0);
    assert.equal(checkTacticalMap(tm, { props: SEALED }).problems.length, 1);
    assert.equal(checkTacticalMap(tm, { replace: true }).problems.length, 1);
  });
});

describe('v4.50 köprüde kroki denetimi', () => {
  test('GM kapalı kutu çizer, jetonu duvara koyar: jeton çekilir, sonraki pakette not', async () => {
    const stats = { str: 12, agi: 12, end: 12, int: 12, cha: 10, ctrl: 12 };
    const state = baseState({ phase: 'playing', turnNumber: 2, players: { p1: makePlayer('p1', 'Bora', { archetypeId: 'veteran', stats, hp: 12, maxHp: 12, willpower: 10 }) } });
    const b = await startBridge({ state });
    try {
      await b.gmReply({
        phase: 'playing',
        feedEntries: [{ type: 'narration', text: 'Depoya girdiniz.' }],
        tacticalMapPatch: { replace: true, title: 'Depo', props: SEALED, tokens: [tok('p1', 'player', 70, 30), tok('guard', 'enemy', 80, 25)] }
      });
      const guard = b.diskState().tacticalMap.tokens.find((t) => t.id === 'guard');
      assert.equal(tokenStuckIn(SEALED, guard), null, 'duvardan çekildi');
      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p1', playerName: 'Bora', text: 'Etrafa bakıyorum.' }] });
      const notes = JSON.stringify(b.latestInbox());
      assert.match(notes, /guard jetonu \\"Doğu Duvarı\\" içindeydi/);
      assert.match(notes, /p1 kapalı bir alanda/);
    } finally {
      await b.stop();
    }
  });
});

describe('v4.50 dolanarak kayma', () => {
  const at = (entries) => new Map(entries.map(([id, x, y]) => [id, { x, y }]));
  const WALL = { id: 'wall', label: 'Beton Duvar', kind: 'wall', x: 50, y: 30, w: 4, h: 30 };

  test('duvarın içinden geçecek jeton köşeleri dönerek kayar; iz de yolu izler', () => {
    const plan = planTokenMotion(at([['npc', 40, 30]]), at([['npc', 60, 30]]), { props: [WALL] });
    assert.equal(plan.slides.length, 1);
    const s = plan.slides[0];
    assert.ok(s.path.length > 2, 'köşe noktaları var');
    assert.deepEqual([s.path[0], s.path.at(-1)], [{ x: 40, y: 30 }, { x: 60, y: 30 }]);
    assert.ok(s.dist > 20, 'süre dolanan yol uzunluğuna göre');
    assert.deepEqual([plan.fadeIn, plan.fadeOut], [[], []]);
  });

  test('yol boyunca nokta: uzunluğa göre ilerler', () => {
    const pts = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }];
    assert.deepEqual(pointAlong(pts, 0), { x: 0, y: 0 });
    assert.deepEqual(pointAlong(pts, 0.5), { x: 10, y: 0 });
    assert.deepEqual(pointAlong(pts, 0.75), { x: 10, y: 5 });
    assert.deepEqual(pointAlong(pts, 1), { x: 10, y: 10 });
  });
});
