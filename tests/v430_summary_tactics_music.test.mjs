import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifyTacticalRange, ensurePlayerSessionStats } from '../docs/items.js';
import { buildSessionAwards, formatSessionSummaryDiscord } from '../docs/session-awards.js';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('v4.30 pure helpers: session awards, Discord summary & tactical range classification', () => {
  const st = baseState({
    turnNumber: 9,
    sector: { name: 'Sektör 04', threatLevel: 4 },
    scene: { title: 'Kuzey Viyadüğü Pususu' },
    codex: {
      npcs: [{ id: 'n1', name: 'Marek' }],
      intel: [{ id: 'i1', title: 'Sevk Tableti' }],
      fallen: []
    },
    players: {
      p1: makePlayer('p1', 'Kaan', { archetype: 'Keskin Nişancı', hp: 10, maxHp: 12 }),
      p2: makePlayer('p2', 'Elif', { archetype: 'Saha Doktoru', hp: 11, maxHp: 12 }),
      p3: makePlayer('p3', 'Bora', { archetype: 'Gazi', hp: 7, maxHp: 14 })
    },
    sessionStats: {
      players: {
        p1: { rolls: 5, successes: 4, nat20: 2, nat1: 0, assists: 1, heals: 0, itemsGiven: 0, damageTaken: 2, maxStress: 3 },
        p2: { rolls: 4, successes: 3, nat20: 0, nat1: 2, assists: 3, heals: 2, itemsGiven: 1, damageTaken: 1, maxStress: 4 },
        p3: { rolls: 3, successes: 2, nat20: 0, nat1: 0, assists: 0, heals: 0, itemsGiven: 0, damageTaken: 7, maxStress: 6 }
      }
    }
  });

  const { totals, awards, rows } = buildSessionAwards(st);
  assert.equal(totals.rolls, 12);
  assert.equal(totals.successes, 9);
  assert.equal(totals.successRate, 75);
  assert.equal(totals.nat20, 2);
  assert.equal(totals.nat1, 2);
  assert.equal(totals.codexCount, 2);
  assert.equal(rows.length, 3);

  const byId = Object.fromEntries(awards.map((a) => [a.id, a]));
  assert.equal(byId.sharp_hand.playerName, 'Kaan');
  assert.equal(byId.cursed_dice.playerName, 'Elif');
  assert.equal(byId.team_spirit.playerName, 'Elif');
  assert.equal(byId.iron_nerve.playerName, 'Bora');
  assert.equal(byId.lifesaver.playerName, 'Elif');
  assert.equal(totals.heals, 2);

  const md = formatSessionSummaryDiscord(st);
  assert.match(md, /OTURUM KARNESİ/);
  assert.match(md, /Kuzey Viyadüğü Pususu/);
  assert.match(md, /Keskin El.*Kaan/);
  assert.match(md, /Lanetli Zar.*Elif/);
  assert.match(md, /Demir Sinir.*Bora/);

  assert.equal(classifyTacticalRange(4).band, 'close');
  assert.equal(classifyTacticalRange(6).label, 'Yakın');
  assert.equal(classifyTacticalRange(14).band, 'mid');
  assert.equal(classifyTacticalRange(18).label, 'Orta');
  assert.equal(classifyTacticalRange(25).band, 'far');
  assert.equal(classifyTacticalRange(25).label, 'Uzak');

  const fresh = {};
  const bucket = ensurePlayerSessionStats(fresh, 'px');
  assert.equal(bucket.rolls, 0);
  assert.equal(fresh.sessionStats.players.px, bucket);
});

test('v4.30 bridge E2E: tracks rolls (nat20/nat1), assists, item transfer, heals & GM damage/stress', async (t) => {
  const b = await startBridge({
    dice: [20, 1, 1],
    state: baseState({
      phase: 'playing',
      turnNumber: 1,
      players: {
        p1: makePlayer('p1', 'Kaan', {
          hp: 12,
          maxHp: 12,
          stress: 1,
          pendingUse: { itemId: 'med1', targetId: 'p2' },
          inventory: [
            { id: 'med1', name: 'Sargı Bezi', type: 'consumable', uses: 1, maxUses: 1, rules: { use: { heal: 3 }, target: 'any' } },
            { id: 'fl1', name: 'İşaret Fişeği', type: 'gear', qty: 1 }
          ]
        }),
        p2: makePlayer('p2', 'Elif', { hp: 8, maxHp: 12, stress: 2, inventory: [] })
      }
    })
  });
  t.after(() => b.stop());

  // 1. Transfer an item from p1 -> p2
  const tr = await b.post('/api/transfer-item', { fromPlayerId: 'p1', toPlayerId: 'p2', itemId: 'fl1' });
  assert.equal(tr.status, 200);
  assert.equal(tr.json.ok, true);

  // 2. Submit a turn where p1 uses bandage on p2 and assists p2
  const submit = await b.post('/api/turn', {
    eventType: 'player_turn',
    actions: [
      { playerId: 'p1', text: 'Elif\'e bandaj sarıp ona destek oluyorum.', assistTarget: 'p2' },
      { playerId: 'p2', text: 'Düşman hattına bakıyorum.' }
    ]
  });
  assert.equal(submit.status, 200);
  assert.equal(submit.json.ok, true);

  // 3. GM replies with pending rolls + damage/stress on p2
  await b.gmReply({
    narration: 'Kaan bandajı sararken karşı ateş açılıyor.',
    playerPatches: {
      p2: { hpDelta: -3, stressDelta: 2 }
    },
    pendingRolls: [
      { id: 'r1', playerId: 'p1', stat: 'aim', dc: 12, reason: 'Karşı ateş' },
      { id: 'r2', playerId: 'p2', stat: 'control', dc: 12, reason: 'Siper tutma' }
    ]
  });

  // 4. Resolve both rolls (deterministic dice: 20 for p1, [1, 1] with advantage for p2)
  const roll1 = await b.post('/api/turn', { eventType: 'roll_request', rollId: 'r1', playerId: 'p1' });
  assert.equal(roll1.status, 200);
  assert.equal(roll1.json.roll.natural, 20);
  const roll2 = await b.post('/api/turn', { eventType: 'roll_request', rollId: 'r2', playerId: 'p2' });
  assert.equal(roll2.status, 200);
  assert.equal(roll2.json.roll.natural, 1);

  const st = await b.state();
  const s1 = st.sessionStats?.players?.p1;
  const s2 = st.sessionStats?.players?.p2;
  assert.ok(s1 && s2, 'sessionStats.players should be populated');
  assert.equal(s1.itemsGiven, 1);
  assert.equal(s1.assists, 1);
  assert.equal(s1.heals, 1);
  assert.equal(s1.rolls, 1);
  assert.equal(s1.successes, 1);
  assert.equal(s1.nat20, 1);
  assert.equal(s2.rolls, 1);
  assert.equal(s2.nat1, 1);
  assert.ok(s2.damageTaken >= 3, `expected damageTaken >= 3, got ${s2.damageTaken}`);
  assert.ok(s2.maxStress >= 4, `expected maxStress >= 4, got ${s2.maxStress}`);
});

test('v4.30 UI wiring: summary modal, battlemap hover/drag hooks & dynamic combat music', () => {
  const html = fs.readFileSync(path.join(ROOT, 'docs', 'index.html'), 'utf8');
  const hostTools = fs.readFileSync(path.join(ROOT, 'docs', 'host-tools.js'), 'utf8');
  const sessionJs = fs.readFileSync(path.join(ROOT, 'docs', 'session.js'), 'utf8');
  // v4.49: kroki çizimi panels.js'ten tactical-svg.js'e taşındı; ikisi birlikte aranır
  const panelsJs = fs.readFileSync(path.join(ROOT, 'docs', 'panels.js'), 'utf8') + fs.readFileSync(path.join(ROOT, 'docs', 'tactical-svg.js'), 'utf8');
  const squadJs = fs.readFileSync(path.join(ROOT, 'docs', 'squad.js'), 'utf8');
  const audioJs = fs.readFileSync(path.join(ROOT, 'docs', 'audio.js'), 'utf8');
  const eventsJs = fs.readFileSync(path.join(ROOT, 'docs', 'events.js'), 'utf8');
  const renderJs = fs.readFileSync(path.join(ROOT, 'docs', 'render.js'), 'utf8');

  assert.match(html, /id="sessionSummaryModal"/);
  assert.match(html, /id="combatMusicToggle"/);
  assert.match(hostTools, /export function openSessionSummaryModal/);
  assert.match(hostTools, /watch_party_summary/);
  assert.match(sessionJs, /msg\.type === 'watch_party_summary'/);
  assert.match(panelsJs, /class="tac-hover-ruler"/);
  assert.match(panelsJs, /class="tac-drag-preview"/);
  assert.match(panelsJs, /data-tac-x=/);
  assert.match(squadJs, /export function buildRangeRulerSvg/);
  assert.match(squadJs, /export function buildDragMovePreviewSvg/);
  assert.match(audioJs, /setTensionLevel\(/);
  assert.match(audioJs, /setCombatMusicEnabled\(/);
  assert.match(renderJs, /audio\.setTensionLevel\(/);
  assert.match(eventsJs, /bindTacticalPointerTools/);
  assert.match(eventsJs, /combatMusicToggle/);
});
