// v4.60: 4 Aralık incelemesinin arayüz (B) maddeleri — kroki ortada büyük, Birlikler sekmesi, araç rozeti,
// üst üste binen jetonların yelpazesi, dolu noktaya yürüyenin yanına bırakılması, "GM'e iletildi" işareti.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { applyExploreMove, settleBesideOthers, TOKEN_SPACING_U } from '../bridge/server/battle.mjs';
import { nextTabForInitiative, shouldCueTurnSent } from '../docs/client-rules.js';
import { fanOutStacked, groupUnits, insideVehicle, vehicleCrews } from '../docs/token-layout.js';
import { baseState, makePlayer } from './helpers.mjs';

const html = fs.readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../docs/style.css', import.meta.url), 'utf8');

test('Birlikler listesi: taraflara ayrılır, ekipte önce ben, yakından uzağa, düşen sona; sis izi ayrı', () => {
  const actors = [
    { id: 'p1', label: 'Bora', side: 'player', isMe: true, x: 10, y: 10 },
    { id: 'p2', label: 'Cem', side: 'player', x: 30, y: 10, alive: false },
    { id: 'p3', label: 'Ada', side: 'player', x: 14, y: 10 },
    { id: 'e1', label: 'Nöbetçi', side: 'enemy', x: 50, y: 10, hp: 6, maxHp: 8, cover: 'half' },
    { id: 'e2', label: 'Dron', side: 'enemy', x: 20, y: 10 },
    { id: 'n1', label: 'Marek', side: 'npc', x: 10, y: 20, suspicious: true }
  ];
  const { groups, ghosts } = groupUnits(actors, [{ id: 'e9', label: 'Çavuş', turn: 4 }]);
  assert.deepEqual(groups.map((g) => g.side), ['player', 'npc', 'enemy']);
  assert.deepEqual(groups[0].rows.map((r) => r.id), ['p1', 'p3', 'p2'], 'önce ben, sonra canlılar yakından uzağa, ölü sonda');
  assert.equal(groups[0].rows[0].distM, null, 'kendime uzaklık yazılmaz');
  assert.equal(groups[0].rows[1].distM, 2, '4 birim = 2 m');
  assert.deepEqual(groups[2].rows.map((r) => r.id), ['e2', 'e1']);
  assert.equal(groups[2].rows[1].hp, 6);
  assert.equal(groups[2].rows[1].cover, 'half');
  assert.equal(groups[1].rows[0].suspicious, true);
  assert.deepEqual(ghosts, [{ id: 'e9', label: 'Çavuş', turn: 4 }]);
  assert.deepEqual(groupUnits([], []), { groups: [], ghosts: [] });
});

test('araçtaki ekip tek rozete toplanır; ben ve seçili jeton görünür kalır', () => {
  const van = { id: 'van', kind: 'vehicle', x: 30, y: 40, w: 14, h: 8, label: 'Minibüs' };
  const actors = [
    { id: 'me', side: 'player', isMe: true, x: 28, y: 40 },
    { id: 'a', side: 'player', x: 32, y: 41 },
    { id: 'b', side: 'player', x: 25, y: 38 },
    { id: 'c', side: 'player', x: 60, y: 40 },
    { id: 'npc', side: 'npc', x: 30, y: 40 }
  ];
  assert.equal(insideVehicle(van, 36.5, 44.4), true);
  assert.equal(insideVehicle(van, 40, 40), false);
  const crews = vehicleCrews(actors, [van], ['b']);
  assert.equal(crews.length, 1);
  assert.deepEqual(crews[0].ids, ['me', 'a', 'b'], 'araç dışındaki ve NPC sayılmaz');
  assert.deepEqual(crews[0].hiddenIds, ['a'], 'ben ve seçili (b) gizlenmez');
  assert.deepEqual(vehicleCrews([actors[0], actors[3]], [van]), [], 'tek kişi rozet açmaz');
  assert.deepEqual(vehicleCrews([actors[0], { ...actors[1], alive: false }], [van]), [], 'ölü sayılmaz');
});

test('aynı noktadaki jetonlar yelpaze açar; uzaktakiler yerinde kalır', () => {
  const out = fanOutStacked([
    { id: 'g1', x: 50, y: 30, r: 2.2 },
    { id: 'g2', x: 50, y: 30, r: 2.2 },
    { id: 'g3', x: 50.5, y: 30.4, r: 2.2 },
    { id: 'far', x: 80, y: 30, r: 2.2 }
  ]);
  assert.equal(out.has('far'), false);
  const pts = ['g1', 'g2', 'g3'].map((id) => out.get(id));
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      assert.ok(Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y) >= 4.4, 'jetonlar birbirine değmez');
    }
  }
  const edge = fanOutStacked([{ id: 'a', x: 4, y: 5 }, { id: 'b', x: 4, y: 5 }]);
  for (const p of edge.values()) assert.ok(p.x >= 4 && p.y >= 5, 'kroki sınırında kalır');
});

test('dolu noktaya yürüyen yanına bırakılır; düşman sayılmaz (sis ele verilmesin)', () => {
  const tm = {
    props: [],
    tokens: [
      { id: 'p1', side: 'player', x: 20, y: 30 },
      { id: 'p2', side: 'player', x: 50, y: 30 },
      { id: 'e1', side: 'enemy', x: 70, y: 30 }
    ]
  };
  const settled = settleBesideOthers(tm, 'p1', { x: 50, y: 30 }, { x: 20, y: 30 });
  assert.ok(Math.hypot(settled.x - 50, settled.y - 30) >= TOKEN_SPACING_U);
  assert.ok(settled.x < 50, 'önce geldiği yöne geri çekilir');
  assert.deepEqual(settleBesideOthers(tm, 'p1', { x: 70, y: 30 }, { x: 20, y: 30 }), { x: 70, y: 30 }, 'düşmanın üstü GM işi');
  assert.deepEqual(settleBesideOthers(tm, 'p1', { x: 35, y: 30 }, { x: 20, y: 30 }), { x: 35, y: 30 }, 'boş yer aynen kalır');

  const state = baseState({
    phase: 'playing',
    turnNumber: 3,
    players: { p1: makePlayer('p1', 'Bora'), p2: makePlayer('p2', 'Cem') },
    tacticalMap: { title: 'Avlu', props: [], tokens: [{ id: 'p1', label: 'Bora', side: 'player', x: 20, y: 30 }, { id: 'p2', label: 'Cem', side: 'player', x: 50, y: 30 }] }
  });
  const r = applyExploreMove(state, 'p1', { x: 50, y: 30 });
  assert.equal(r.ok, true);
  const tok = state.tacticalMap.tokens.find((t) => t.id === 'p1');
  assert.ok(Math.hypot(tok.x - 50, tok.y - 30) >= TOKEN_SPACING_U, 'köprü jetonu arkadaşının üstüne koymaz');
  assert.deepEqual(state.exploreMoves[0].to, { x: tok.x, y: tok.y });
  assert.deepEqual({ x: r.move.x, y: r.move.y }, { x: tok.x, y: tok.y });
});

test('"GM\'e iletildi" tur başına bir kez; lobi, ilk durum ve yeniden deneme çalmaz', () => {
  const thinking = { phase: 'gm_thinking', turnNumber: 5 };
  assert.equal(shouldCueTurnSent('playing', thinking, 4), true);
  assert.equal(shouldCueTurnSent('playing', thinking, 5), false, 'aynı tur yeniden gönderildi');
  assert.equal(shouldCueTurnSent('gm_thinking', thinking, 4), false);
  assert.equal(shouldCueTurnSent(undefined, thinking, null), false, 'sayfa yeni açıldı');
  assert.equal(shouldCueTurnSent('lobby', thinking, null), false);
  assert.equal(shouldCueTurnSent('playing', { phase: 'playing', turnNumber: 5 }, 4), false);
  assert.equal(shouldCueTurnSent('awaiting_roll', thinking, null), true);
});

test('arayüz iskeleti: kroki ızgarası, Birlikler sekmesi, Kalan göstergesi, 🔍 düğmesi yok', () => {
  assert.doesNotMatch(html, /id="btnExpandMedia"/, 'sahne görseline tıklamak büyütür');
  assert.match(html, /data-tab="units"/);
  assert.match(html, /id="tabUnits"/);
  assert.match(html, /data-tab="initiative"/);
  assert.match(html, /id="tabInitiative"/);
  assert.match(html, /id="tacticalWalkBudget"/);
  assert.match(html, /id="tacticalWalkTip"/);
  assert.match(html, /id="turnSentFlash"/);
  assert.match(html, /id="sceneThumbPending"/);
  for (const mod of ['units-panel.js', 'token-layout.js']) {
    assert.match(html, new RegExp(`"\\./${mod.replace('.', '\\.')}": "\\./${mod.replace('.', '\\.')}\\?v=`), `${mod} importmap'te`);
  }
  assert.match(css, /\.hud-grid\.tactical-stage \.hud-col-center \{\s*display: grid;/);
  assert.match(css, /\.hud-grid\.tactical-stage \.hud-col-center > \.stage-card \{ order: 5; grid-column: 1; \}/);
  assert.match(css, /\.hud-grid\.tactical-stage \.hud-col-center > \.action-composer \{ order: 6; grid-column: 2;/);
  assert.match(css, /\.sm-effects:empty\s*\{\s*display:\s*none;/, 'takım kartı rozet yoksa boş satır ayırmaz');
});

test('v5.0: inisiyatif gelince ⚡ SIRA sekmesi açılır, gidince önceki sekmeye döner', () => {
  const opened = nextTabForInitiative({ hasInitiative: true, wasActive: false, activeTab: 'codex', savedTab: null, hasUnits: true });
  assert.deepEqual(opened, { switchTo: 'initiative', savedTab: 'codex' });

  // Çatışma sürerken kullanıcı başka sekmeye geçtiyse zorla geri çekmez
  const stayed = nextTabForInitiative({ hasInitiative: true, wasActive: true, activeTab: 'whispers', savedTab: 'codex', hasUnits: true });
  assert.deepEqual(stayed, { switchTo: null, savedTab: 'codex' });

  // Çatışma bitince SIRA sekmesindeyse önceki sekmeye döner
  const restored = nextTabForInitiative({ hasInitiative: false, wasActive: true, activeTab: 'initiative', savedTab: 'codex', hasUnits: true });
  assert.deepEqual(restored, { switchTo: 'codex', savedTab: null });

  // Çatışma bitince kullanıcı zaten başka sekmedeyse (whispers) ona dokunmaz
  const keptManual = nextTabForInitiative({ hasInitiative: false, wasActive: true, activeTab: 'whispers', savedTab: 'codex', hasUnits: true });
  assert.deepEqual(keptManual, { switchTo: null, savedTab: null });

  // Önceki sekme units idiyse ama kroki de kalktıysa whispers'a düşer
  const fallback = nextTabForInitiative({ hasInitiative: false, wasActive: true, activeTab: 'initiative', savedTab: 'units', hasUnits: false });
  assert.deepEqual(fallback, { switchTo: 'whispers', savedTab: null });
});
