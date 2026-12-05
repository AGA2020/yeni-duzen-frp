import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildTacticalInspectData, cleanTokenInspect, threatLevelInfo } from '../docs/items.js';
import { applyTacticalMapPatch, defaultOpeningTacticalMap } from '../bridge/server/battle.mjs';
import { makePlayer, startTable } from './helpers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('v4.11 cleanTokenInspect normalizes Turkish threat levels and merges revealed weaknesses without wiping prior fields', () => {
  assert.equal(threatLevelInfo('yüksek')?.id, 'high');
  assert.equal(threatLevelInfo('kritik')?.id, 'boss');

  const initial = cleanTokenInspect({
    role: 'Asayiş Piyadesi',
    threat: 'orta',
    armor: 1,
    weapon: 'Darbe Tüfeği',
    traits: ['Kask Telsizi', 'Kask Telsizi'],
    hiddenWeakness: true
  });
  assert.equal(initial.threat, 'medium');
  assert.equal(initial.armor, 1);
  assert.deepEqual(initial.traits, ['Kask Telsizi']);
  assert.equal(initial.hiddenWeakness, true);

  // Later turn: GM reveals a weakness after player's INT examine check
  const revealed = cleanTokenInspect({
    weaknessesAdd: ['Kask Eklem Boşluğu']
  }, initial);
  assert.equal(revealed.weapon, 'Darbe Tüfeği');
  assert.equal(revealed.armor, 1);
  assert.deepEqual(revealed.traits, ['Kask Telsizi']);
  assert.deepEqual(revealed.weaknesses, ['Kask Eklem Boşluğu']);
  assert.equal(revealed.hiddenWeakness, false);
});

test('v4.11 buildTacticalInspectData merges token, combat enemy HP/weaknesses, distance, and codex NPC trust', () => {
  const myActor = { id: 'p1', x: 20, y: 50, side: 'player', isMe: true };
  const token = {
    id: 'pk_guard',
    label: 'Asayiş Devriyesi',
    side: 'enemy',
    x: 80,
    y: 50,
    cover: 'full',
    cone: 20,
    note: 'Barikat arkasında.',
    inspect: {
      role: 'Asayiş Piyadesi',
      threat: 'medium',
      armor: 1,
      weapon: 'Darbe Tüfeği',
      traits: ['Kask Telsizi'],
      hiddenWeakness: true
    }
  };
  const combatEnemy = {
    id: 'pk_guard',
    name: 'Asayiş Devriyesi',
    hp: 4,
    maxHp: 10,
    alive: true,
    inspect: {
      effects: ['Kanıyor'],
      weaknesses: ['Yan Kuşatma']
    }
  };
  const info = buildTacticalInspectData({ token, combatEnemy, myActor });
  assert.equal(info.distanceM, 30);
  assert.equal(info.coneRangeM, 10);
  assert.equal(info.hp, 4);
  assert.equal(info.maxHp, 10);
  assert.equal(info.hpPct, 40);
  assert.equal(info.condition.label, 'YARALI');
  assert.equal(info.armor, 1);
  assert.equal(info.weapon, 'Darbe Tüfeği');
  assert.deepEqual(info.weaknesses, ['Yan Kuşatma']);
  assert.deepEqual(info.effects, ['Kanıyor']);
  assert.equal(info.hiddenWeakness, false);
  assert.equal(info.canDeepInspect, true);

  // Player token automatically pulls weapon & armor from loadout
  const player = {
    id: 'p2',
    name: 'Selin',
    archetype: 'Teknisyen',
    hp: 12,
    maxHp: 12,
    alive: true,
    cover: 'half',
    statusEffects: ['Odaklanmış'],
    inventory: [
      { id: 'ak47', name: 'AK-47', type: 'weapon' },
      { id: 'vest', name: 'Kevlar Yelek', type: 'armor', rules: { armor: 1 } }
    ]
  };
  const allyInfo = buildTacticalInspectData({
    token: { id: 'p2', label: 'Selin', side: 'player', x: 30, y: 50 },
    player,
    myActor
  });
  assert.equal(allyInfo.armor, 1);
  assert.equal(allyInfo.weapon, 'AK-47');
  assert.deepEqual(allyInfo.effects, ['Odaklanmış']);
  assert.equal(allyInfo.canDeepInspect, false);
});

test('v4.11 defaultOpeningTacticalMap seeds inspect data and applyTacticalMapPatch merges token inspect updates', () => {
  const tm = defaultOpeningTacticalMap();
  const guard = tm.tokens.find((t) => t.id === 'pk_guard');
  const drone = tm.tokens.find((t) => t.id === 'pk_drone');
  assert.equal(guard?.inspect?.armor, 1);
  assert.equal(guard?.inspect?.hiddenWeakness, true);
  assert.ok(drone?.inspect?.weaknesses?.includes('EMP / Sinyal Bozucu'));

  const state = { tacticalMap: tm, players: {} };
  applyTacticalMapPatch(state, {
    tokens: [{
      id: 'pk_guard',
      hp: 6,
      maxHp: 10,
      inspect: { weaknesses: ['Yan Kuşatma'], effects: ['Bastırılmış'] }
    }]
  });
  const updated = state.tacticalMap.tokens.find((t) => t.id === 'pk_guard');
  assert.equal(updated.hp, 6);
  assert.equal(updated.maxHp, 10);
  assert.equal(updated.inspect.weapon, 'Darbe Tüfeği & Şok Copu');
  assert.deepEqual(updated.inspect.weaknesses, ['Yan Kuşatma']);
  assert.deepEqual(updated.inspect.effects, ['Bastırılmış']);
  assert.equal(updated.inspect.hiddenWeakness, false);
});

test('v4.11 bridge e2e preserves combatPatch enemy inspect/HP and merges tacticalMapPatch inspect reveals', async () => {
  const b = await startTable([
    makePlayer('p1', 'Bora "Barut" Karaca', {
      stats: { str: 12, agi: 14, end: 14, int: 12, cha: 10, ctrl: 12 },
      hp: 14,
      maxHp: 14
    })
  ], { extra: { tacticalMap: defaultOpeningTacticalMap() } });
  try {
    const st = await b.gmReply({
      turnNumber: 2,
      phase: 'playing',
      combatPatch: {
        active: true,
        enemies: [{
          id: 'pk_guard',
          name: 'Asayiş Devriyesi',
          ctrl: 12,
          agi: 12,
          hp: 8,
          maxHp: 10,
          armor: 1,
          threat: 'medium',
          weaknesses: ['Barikat Yan Boşluğu']
        }]
      },
      tacticalMapPatch: {
        tokens: [{
          id: 'pk_guard',
          inspect: { weaknesses: ['Barikat Yan Boşluğu'] }
        }]
      },
      feedEntries: [{ type: 'narration', text: 'Barikatın solundaki boşluğu fark ettin; nöbetçinin kaskı zırh plakasına tam oturmuyor.' }]
    });

    const enemy = st.combat?.enemies?.find((e) => e.id === 'pk_guard');
    assert.equal(enemy?.hp, 8);
    assert.equal(enemy?.maxHp, 10);
    assert.deepEqual(enemy?.inspect?.weaknesses, ['Barikat Yan Boşluğu']);

    const tok = st.tacticalMap?.tokens?.find((t) => t.id === 'pk_guard');
    assert.equal(tok?.inspect?.weapon, 'Darbe Tüfeği & Şok Copu');
    assert.deepEqual(tok?.inspect?.weaknesses, ['Barikat Yan Boşluğu']);
    assert.equal(tok?.inspect?.hiddenWeakness, false);
  } finally {
    await b.stop();
  }
});

test('v4.11 UI wires BG3-style tactical inspect modal, button, and double-click hook', () => {
  const html = fs.readFileSync(path.join(ROOT, 'docs', 'index.html'), 'utf8');
  const panels = fs.readFileSync(path.join(ROOT, 'docs', 'panels.js'), 'utf8');
  const events = fs.readFileSync(path.join(ROOT, 'docs', 'events.js'), 'utf8');

  assert.match(html, /id="tacticalInspectModal"/);
  assert.match(html, /id="tacticalInspectBody"/);
  assert.match(panels, /data-inspect-tactical=/);
  assert.match(panels, /Zayıf Nokta Ara/);
  assert.match(events, /openTacticalInspectModal/);
  assert.match(events, /addEventListener\('dblclick',\s*handleTacticalDblClickInspect\)/);
});
