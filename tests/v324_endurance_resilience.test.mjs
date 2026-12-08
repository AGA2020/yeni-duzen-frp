import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { maxStressOf, bleedOutTurnsOf } from '../docs/items.js';
import { startBridge, baseState, makePlayer } from './helpers.mjs';

describe('v3.24 yüksek Dayanıklılık (DAYAN.) maks stres ve can çekişme ödülü', () => {
  test('maxStressOf ve bleedOutTurnsOf DAYAN. seviyesine göre doğru hesaplar', () => {
    assert.equal(maxStressOf({ stats: { end: 0 } }), 10);
    assert.equal(maxStressOf({ stats: { end: 2 } }), 10);
    assert.equal(maxStressOf({ stats: { end: 3 } }), 11);
    assert.equal(maxStressOf({ stats: { end: 4 } }), 12);

    assert.equal(bleedOutTurnsOf({ stats: { end: 2 } }), 2);
    assert.equal(bleedOutTurnsOf({ stats: { end: 3 } }), 3);
    assert.equal(bleedOutTurnsOf({ stats: { end: 4 } }), 3);
  });

  test('DAYAN. +3 oyuncu 10 streste kırılmaz, 11 streste kırılır ve 0 HP de 3 tur can çekişir', async () => {
    const tank = makePlayer('p_tank', 'Bora', {
      hp: 4,
      maxHp: 15,
      stress: 8,
      stats: { aim: 1, agi: 0, end: 3, int: 0, wil: 1 }
    });
    const b = await startBridge({
      state: baseState({ turnNumber: 1, phase: 'playing', players: { p_tank: tank } }),
      dice: [14]
    });
    try {
      // +2 stress -> 10/11 -> NO breaking roll yet!
      await b.gmReply({
        turnNumber: 2,
        phase: 'playing',
        playerPatches: { p_tank: { stressDelta: 2 } },
        feedEntries: [{ type: 'narration', text: 'Gerginlik tırmandı.' }]
      });
      const st2 = await b.state();
      assert.equal(st2.players.p_tank.stress, 10);
      assert.equal(st2.phase, 'playing', 'DAYAN +3 oyuncu 10 streste kırılmamalı');
      assert.equal((st2.pendingRolls || []).length, 0);

      // +1 stress -> 11/11 -> Breaking roll opens!
      await b.gmReply({
        turnNumber: 3,
        phase: 'playing',
        playerPatches: { p_tank: { stressDelta: 1 } },
        feedEntries: [{ type: 'narration', text: 'Kırılma eşiği!' }]
      });
      const st3 = await b.state();
      assert.equal(st3.players.p_tank.stress, 11);
      assert.equal(st3.phase, 'awaiting_roll');
      const br = st3.pendingRolls.find((r) => r.kind === 'breaking');
      assert.ok(br, '11/11 streste kırılma zarı açılmalı');

      // Resolve breaking roll successfully (d20=14 + wil 1 = 15 >= 12) -> stress drops to 11 - 2 = 9
      const rolled = await b.post('/api/turn', { eventType: 'roll_request', playerId: 'p_tank', rollId: br.id });
      assert.equal(rolled.status, 200);
      assert.equal(rolled.json.state.players.p_tank.stress, 9);

      // The result packet reports the new stress; static limits stay in the base roster.
      const packet = JSON.parse(fs.readFileSync(path.join(b.dir, 'inbox', rolled.json.queued), 'utf8'));
      const change = packet.rosterChanges.upsert.find((p) => p.id === 'p_tank');
      assert.equal(change.stress, 9);
      assert.equal(change.maxStress, undefined);
      assert.equal(change.bleedOutTurns, undefined);

      // Drop tank to 0 HP -> dyingTurns automatically set to 3!
      await b.gmReply({
        turnNumber: 4,
        phase: 'playing',
        playerPatches: { p_tank: { hpDelta: -4, ignoreCover: true, ignoreArmor: true } },
        feedEntries: [{ type: 'narration', text: 'Ağır darbe!' }]
      });
      const st4 = await b.state();
      assert.equal(st4.players.p_tank.hp, 0);
      assert.equal(st4.players.p_tank.dyingTurns, 3, 'DAYAN +3 oyuncu 0 HP de 3 tur can çekişmeli');
    } finally {
      await b.stop();
    }
  });
});
