// v4.42 — Savaş sisi: ekip yalnız görüş menzilinde ve görüş hattında olan düşmanları görür; görülmeyen
// düşman tarayıcıya hiç gitmez, son görüldüğü yer `lastSeen` olarak kalır. Çatışmada sis kalkar.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { fogApplies, fogHiddenIds, fogVisionUnits, teamViewers } from '../docs/items.js';
import { fogView, refreshFog } from '../bridge/server/fog.mjs';
import { browserState } from '../bridge/server/http.mjs';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

const WALL = { id: 'wall', label: 'Beton Duvar', kind: 'wall', x: 18, y: 30, w: 4, h: 16 };
const NEAR = { id: 'near', label: 'Kapı Nöbetçisi', side: 'enemy', x: 14, y: 52, facing: 180, cone: 12 };
const FAR = { id: 'sniper', label: 'Keskin Nişancı', side: 'enemy', x: 80, y: 30, facing: 180, cone: 30 };
const BEHIND = { id: 'lurker', label: 'Duvar Ardındaki', side: 'enemy', x: 26, y: 30 };

function scene({ fog = true, tokens = [NEAR, FAR, BEHIND], extra = {} } = {}) {
  const stats = { str: 12, agi: 12, end: 12, int: 12, cha: 10, ctrl: 12 };
  return baseState({
    phase: 'playing',
    turnNumber: 6,
    players: { p1: makePlayer('p1', 'Bora', { archetypeId: 'veteran', stats, hp: 12, maxHp: 12, willpower: 10 }) },
    tacticalMap: { title: 'Depo', fog, props: [WALL], zones: [], tokens: [{ id: 'p1', label: 'Bora', side: 'player', x: 10, y: 30 }, ...tokens.map((t) => ({ ...t }))] },
    ...extra
  });
}

describe('v4.42 sis kuralları', () => {
  test('görüş menzili varsayılan 15 m (30 birim), visionM 4–50 m arası', () => {
    assert.equal(fogVisionUnits({}), 30);
    assert.equal(fogVisionUnits({ visionM: 5 }), 10);
    assert.equal(fogVisionUnits({ visionM: 200 }), 100);
    assert.equal(fogVisionUnits({ visionM: 1 }), 8);
  });

  test('kime uygulanır: sisli sahnede düşman; her sahnede hidden; oyuncu ve çatışmada asla', () => {
    const s = scene();
    assert.equal(fogApplies(s, FAR), true);
    assert.equal(fogApplies(s, { side: 'npc' }), false);
    assert.equal(fogApplies(scene({ fog: false }), FAR), false);
    assert.equal(fogApplies(scene({ fog: false }), { side: 'npc', hidden: true }), true, 'pusucu her sahnede saklı');
    assert.equal(fogApplies(s, { side: 'player', hidden: true }), false);
    assert.equal(fogApplies(scene({ extra: { combat: { active: true } } }), FAR), false);
  });

  test('menzil dışı ve duvar arkası görülmez; dost jeton da göz olur', () => {
    assert.deepEqual([...fogHiddenIds(scene())].sort(), ['lurker', 'sniper']);
    const withAlly = scene({ tokens: [NEAR, FAR, BEHIND, { id: 'scout', label: 'İzci', side: 'ally', x: 70, y: 30 }] });
    assert.equal(teamViewers(withAlly).length, 2);
    assert.deepEqual([...fogHiddenIds(withAlly)], ['lurker'], 'izci nişancıyı görüyor');
    assert.equal(fogHiddenIds(scene({ extra: { combat: { active: true } } })).size, 0);
  });

  test('tarayıcı durumu: görülmeyen düşman hiç yok; son görüldüğü yer, bağlı etkileşim ve kayıt izleri süzülür', () => {
    const s = scene();
    s.tacticalMap.fogSeen = { sniper: { x: 60, y: 30, turn: 5 } };
    s.tacticalMap.interactables = [{ target: 'sniper', verb: 'Üstünü Ara' }, { target: 'near', verb: 'Konuş' }];
    s.exploreMoves = [{ playerId: 'p1', name: 'Bora', watchers: ['Keskin Nişancı', 'Kapı Nöbetçisi'] }];
    s.patrolEvents = [{ id: 'sniper', kind: 'patrol' }, { id: 'near', kind: 'patrol' }];
    const out = browserState(s);
    assert.deepEqual(out.tacticalMap.tokens.map((t) => t.id), ['p1', 'near']);
    assert.deepEqual(out.tacticalMap.lastSeen, [{ id: 'sniper', label: 'Keskin Nişancı', side: 'enemy', x: 60, y: 30, turn: 5 }]);
    assert.deepEqual(out.tacticalMap.interactables, [{ target: 'near', verb: 'Konuş' }]);
    assert.deepEqual(out.exploreMoves[0].watchers, ['Kapı Nöbetçisi']);
    assert.deepEqual(out.patrolEvents.map((e) => e.id), ['near']);
    assert.equal(out.tacticalMap.fogSeen, undefined);
    const json = JSON.stringify(out);
    assert.doesNotMatch(json, /Duvar Ardındaki|lurker/, 'hiç görülmemiş düşmandan iz yok');
    assert.doesNotMatch(json, /"x":80/, 'nişancının gerçek yeri gitmez');
    assert.equal(s.tacticalMap.tokens.length, 4, 'köprünün durumu değişmez');
  });

  test('sis yoksa aynı nesne döner', () => {
    const s = scene({ fog: false });
    assert.equal(fogView(s), s);
  });

  test('hafıza: görülen düşmanın yeri yazılır, krokiden kalkan unutulur', () => {
    const s = scene();
    refreshFog(s);
    assert.deepEqual(s.tacticalMap.fogSeen, { near: { x: 14, y: 52, turn: 6 } });
    s.tacticalMap.tokens = s.tacticalMap.tokens.filter((t) => t.id !== 'near');
    refreshFog(s);
    assert.equal(s.tacticalMap.fogSeen, undefined);
  });
});

describe('v4.42 köprüde savaş sisi', () => {
  test('GM sisi açar; uzaktaki düşman gitmez, yaklaşınca görünür, uzaklaşınca son görüldüğü yer kalır', async () => {
    const b = await startBridge({ state: scene({ fog: false }) });
    try {
      let st = await b.gmReply({ phase: 'playing', feedEntries: [{ type: 'narration', text: 'Karanlık depo.' }], tacticalMapPatch: { fog: true } });
      assert.equal(st.tacticalMap.fog, true);
      assert.deepEqual(st.tacticalMap.tokens.map((t) => t.id).sort(), ['near', 'p1']);
      assert.equal(b.diskState().tacticalMap.tokens.length, 4, 'GM tam krokiyi tutar');

      const walk = await b.post('/api/explore-move', { playerId: 'p1', x: 55, y: 20 });
      assert.equal(walk.status, 200);
      const ids = walk.json.state.tacticalMap.tokens.map((t) => t.id);
      assert.ok(ids.includes('sniper'), 'yaklaşınca nişancı görünür');

      await new Promise((r) => setTimeout(r, 300));
      const back = await b.post('/api/explore-move', { playerId: 'p1', x: 10, y: 20 });
      const tm = back.json.state.tacticalMap;
      assert.ok(!tm.tokens.some((t) => t.id === 'sniper'));
      const ghost = tm.lastSeen.find((g) => g.id === 'sniper');
      assert.deepEqual([ghost.x, ghost.y], [80, 30]);
    } finally {
      await b.stop();
    }
  });

  test('görüşten çıkan devriyenin yalnız son görüldüğü yer kalır; çatışmada herkes görünür', async () => {
    const guard = { id: 'guard', label: 'Devriye', side: 'enemy', x: 12, y: 50, facing: 0, cone: 10, patrol: [{ x: 85, y: 30 }], patrolNext: 0 };
    const b = await startBridge({ state: scene({ tokens: [guard] }), dice: [10] });
    try {
      let st = await b.gmReply({ phase: 'playing', feedEntries: [{ type: 'narration', text: 'Bekleyin.' }], tacticalMapPatch: { tokens: [{ id: 'guard', label: 'Devriye' }] } });
      assert.deepEqual([st.tacticalMap.lastSeen[0].x, st.tacticalMap.lastSeen[0].y], [12, 50], 'devriye uzaklaştı, son görüldüğü yer kaldı');
      assert.ok(!st.tacticalMap.tokens.some((t) => t.id === 'guard'));
      assert.equal(b.diskState().tacticalMap.tokens.find((t) => t.id === 'guard').x, 85);

      st = await b.gmReply({ phase: 'playing', feedEntries: [{ type: 'narration', text: 'Saldırı!' }], combatPatch: { active: true, enemies: [{ id: 'guard', name: 'Devriye', ctrl: 12 }] } });
      assert.ok(st.tacticalMap.tokens.some((t) => t.id === 'guard'), 'çatışmada sis kalkar');
      assert.equal(st.tacticalMap.lastSeen, undefined);
    } finally {
      await b.stop();
    }
  });

  test('sissiz sahnede hidden: true pusucu görülene kadar gitmez', async () => {
    const b = await startBridge({ state: scene({ fog: false, tokens: [] }) });
    try {
      const st = await b.gmReply({ phase: 'playing', feedEntries: [{ type: 'narration', text: 'Sessiz.' }], tacticalMapPatch: { tokens: [{ id: 'amb', label: 'Pusucu', side: 'enemy', x: 70, y: 40, hidden: true }, { id: 'npc', label: 'Seyyar Satıcı', side: 'npc', x: 75, y: 40 }] } });
      assert.deepEqual(st.tacticalMap.tokens.map((t) => t.id).sort(), ['npc', 'p1']);
      assert.doesNotMatch(JSON.stringify(st), /Pusucu/);
      assert.equal(b.diskState().tacticalMap.tokens.find((t) => t.id === 'amb').hidden, true);
    } finally {
      await b.stop();
    }
  });
});
