import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { lastUnreadyStatus, playerHudAtmosphere } from '../docs/items.js';
import { startBridge, baseState, makePlayer, GEAR } from './helpers.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');

describe('Zar, son kalan hazır uyarısı ve HUD atmosferi', () => {
  test('lastUnreadyStatus ve playerHudAtmosphere saf kuralları doğru hesaplar', () => {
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

  test('köprü: eski pushWillpower bayrağı bonus vermez ve İrade harcamaz', async () => {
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
      const r1 = await b.post('/api/turn', { eventType: 'roll_request', rollId: 'r_push_ok', playerId: 'p_ali', pushWillpower: true, players: { p_ali: p1, p_ayse: p2 } });
      assert.equal(r1.status, 200);
      assert.equal(r1.json.roll.total, 13);
      assert.equal(r1.json.roll.success, false);
      assert.equal(r1.json.state.players.p_ali.willpower, 8);

      // Empty magazine must NOT deduct willpower
      const r2 = await b.post('/api/turn', { eventType: 'roll_request', rollId: 'r_push_empty', playerId: 'p_ali', pushWillpower: true, players: r1.json.state.players });
      assert.equal(r2.status, 200);
      assert.equal(r2.json.roll.outOfAmmo, true);
      assert.equal(r2.json.state.players.p_ali.willpower, 8);

      const r3 = await b.post('/api/turn', { eventType: 'roll_request', rollId: 'r_push_low', playerId: 'p_ayse', pushWillpower: true, players: r2.json.state.players });
      assert.equal(r3.status, 200);
      assert.equal(r3.json.roll.pushBonus, undefined);
      assert.equal(r3.json.state.players.p_ayse.willpower, 1);
    } finally {
      await b.stop();
    }
  });

  test('HUD uyarıları bulunur, İrade harcama düğmeleri kaldırılmıştır', () => {
    const html = fs.readFileSync(path.join(ROOT, 'docs/index.html'), 'utf8');
    const render = fs.readFileSync(path.join(ROOT, 'docs/render.js'), 'utf8');
    const composer = fs.readFileSync(path.join(ROOT, 'docs/composer.js'), 'utf8');
    const audio = fs.readFileSync(path.join(ROOT, 'docs/audio.js'), 'utf8');
    const css = fs.readFileSync(path.join(ROOT, 'docs/style.css'), 'utf8');

    assert.ok(html.includes('id="hudVignette"'));
    assert.doesNotMatch(render, /id="(?:chkPushWillpower|btnLatePush)"/);
    assert.ok(composer.includes('is-last-unready'));
    assert.ok(audio.includes('playReadyNudge('));
    assert.ok(css.includes('.hud-vignette[data-state="wounded"]'));
  });
});
