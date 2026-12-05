import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PUSH_ROLL_BONUS, PUSH_WILLPOWER_COST, canPushRoll, lastUnreadyStatus, playerHudAtmosphere } from '../docs/items.js';
import { startBridge, baseState, makePlayer, GEAR } from './helpers.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');

describe('v4.29 Kendini Zorla (İrade), Son Kalan Hazır Uyarısı & HUD Atmosferi', () => {
  test('canPushRoll, lastUnreadyStatus ve playerHudAtmosphere saf kuralları doğru hesaplar', () => {
    const p = makePlayer('p_ali', 'Ali', { willpower: 6 });
    const lowWp = makePlayer('p_low', 'Veli', { willpower: 1 });

    assert.equal(PUSH_WILLPOWER_COST, 2);
    assert.equal(PUSH_ROLL_BONUS, 2);
    assert.equal(canPushRoll({ stat: 'agi', dc: 14 }, p), true);
    assert.equal(canPushRoll({ stat: 'agi', dc: 14 }, lowWp), false, 'İrade < 2 iken zorlanamaz');
    assert.equal(canPushRoll({ kind: 'breaking', stat: 'ctrl', dc: 12 }, p), false, 'kırılma zarında zorlanamaz');
    assert.equal(canPushRoll({ contested: true, stat: 'cha' }, p), false, 'ikna çekişmesinde zorlanamaz');

    // Last unready detection
    const st = {
      phase: 'playing',
      players: {
        p1: { id: 'p1', alive: true, afk: false, ready: true },
        p2: { id: 'p2', alive: true, afk: false, ready: true },
        p3: { id: 'p3', alive: true, afk: false, ready: false },
        p4: { id: 'p4', alive: true, afk: true, ready: false }
      }
    };
    assert.deepEqual(lastUnreadyStatus(st, 'p3'), { isLast: true, readyCount: 2, activeCount: 3 });
    assert.deepEqual(lastUnreadyStatus(st, 'p1'), { isLast: false, readyCount: 2, activeCount: 3 });
    assert.deepEqual(lastUnreadyStatus({ phase: 'playing', players: { p1: { id: 'p1', alive: true, ready: false } } }, 'p1'), { isLast: false, readyCount: 0, activeCount: 1 });

    // HUD atmosphere states
    assert.equal(playerHudAtmosphere({ alive: true, hp: 12, maxHp: 12, stress: 2, willpower: 10 }), 'none');
    assert.equal(playerHudAtmosphere({ alive: true, hp: 4, maxHp: 12, stress: 2, willpower: 10 }), 'wounded');
    assert.equal(playerHudAtmosphere({ alive: true, hp: 10, maxHp: 12, statusEffects: ['Kanama'], stress: 0, willpower: 10 }), 'wounded');
    assert.equal(playerHudAtmosphere({ alive: true, hp: 12, maxHp: 12, stress: 8, willpower: 10 }), 'panic');
    assert.equal(playerHudAtmosphere({ alive: true, hp: 12, maxHp: 12, stress: 2, willpower: 4 }), 'panic');
    assert.equal(playerHudAtmosphere({ alive: true, hp: 3, maxHp: 12, stress: 8, willpower: 4 }), 'critical');
  });

  test('Köprü E2E: roll_request pushWillpower=true ile 2 İrade düşer, +2 bonus ekler; yetersiz İrade veya boş şarjörde harcanmaz', async () => {
    const p1 = makePlayer('p_ali', 'Ali', {
      willpower: 8,
      stats: { str: 10, agi: 12, end: 10, int: 10, cha: 10, ctrl: 10 }, // agi +1
      inventory: [{ ...GEAR.ak47(), ammo: 0 }]
    });
    const p2 = makePlayer('p_ayse', 'Ayşe', {
      willpower: 1,
      stats: { str: 10, agi: 12, end: 10, int: 10, cha: 10, ctrl: 10 }
    });
    const b = await startBridge({
      dice: [12, 10],
      state: baseState({
        turnNumber: 4,
        phase: 'awaiting_roll',
        players: { p_ali: p1, p_ayse: p2 },
        pendingRolls: [
          { id: 'r_push_ok', playerId: 'p_ali', playerName: 'Ali', stat: 'agi', statLabel: 'ÇEVİKLİK', dc: 15, reason: 'Zor sıyrılma', resolved: false, result: null },
          { id: 'r_push_empty', playerId: 'p_ali', playerName: 'Ali', stat: 'agi', statLabel: 'ÇEVİKLİK', dc: 14, weaponId: 'ak47', reason: 'Boş silah', resolved: false, result: null },
          { id: 'r_push_low', playerId: 'p_ayse', playerName: 'Ayşe', stat: 'agi', statLabel: 'ÇEVİKLİK', dc: 14, reason: 'Düşük irade', resolved: false, result: null }
        ]
      })
    });
    try {
      // 12 + 1 (agi) + 2 (push) = 15 vs DC 15 -> SUCCESS, willpower 8 -> 6 (TEREDDÜT system feed)
      const r1 = await b.post('/api/turn', { eventType: 'roll_request', rollId: 'r_push_ok', playerId: 'p_ali', pushWillpower: true, players: { p_ali: p1, p_ayse: p2 } });
      assert.equal(r1.status, 200);
      assert.equal(r1.json.roll.pushWillpower, true);
      assert.equal(r1.json.roll.pushBonus, 2);
      assert.equal(r1.json.roll.total, 15);
      assert.equal(r1.json.roll.success, true);
      assert.equal(r1.json.state.players.p_ali.willpower, 6);
      assert.ok(r1.json.state.feed.some((e) => e.type === 'system' && e.text.includes('TEREDDÜT')));

      // Empty magazine must NOT deduct willpower
      const r2 = await b.post('/api/turn', { eventType: 'roll_request', rollId: 'r_push_empty', playerId: 'p_ali', pushWillpower: true, players: r1.json.state.players });
      assert.equal(r2.status, 200);
      assert.equal(r2.json.roll.outOfAmmo, true);
      assert.equal(r2.json.roll.pushWillpower, false);
      assert.equal(r2.json.state.players.p_ali.willpower, 6, 'boş şarjörde İrade düşmemeli');

      // Insufficient willpower (1 < 2) must NOT grant bonus or go negative
      const r3 = await b.post('/api/turn', { eventType: 'roll_request', rollId: 'r_push_low', playerId: 'p_ayse', pushWillpower: true, players: r2.json.state.players });
      assert.equal(r3.status, 200);
      assert.equal(r3.json.roll.pushWillpower, false);
      assert.equal(r3.json.roll.pushBonus, 0);
      assert.equal(r3.json.state.players.p_ayse.willpower, 1);
    } finally {
      await b.stop();
    }
  });

  test('UI kablolaması: #hudVignette, #chkPushWillpower, playReadyNudge ve is-last-unready mevcut', () => {
    const html = fs.readFileSync(path.join(ROOT, 'docs/index.html'), 'utf8');
    const render = fs.readFileSync(path.join(ROOT, 'docs/render.js'), 'utf8');
    const composer = fs.readFileSync(path.join(ROOT, 'docs/composer.js'), 'utf8');
    const audio = fs.readFileSync(path.join(ROOT, 'docs/audio.js'), 'utf8');
    const css = fs.readFileSync(path.join(ROOT, 'docs/style.css'), 'utf8');

    assert.ok(html.includes('id="hudVignette"'));
    assert.ok(render.includes('id="chkPushWillpower"'));
    assert.ok(composer.includes('is-last-unready'));
    assert.ok(audio.includes('playReadyNudge('));
    assert.ok(css.includes('.hud-vignette[data-state="wounded"]'));
  });
});
