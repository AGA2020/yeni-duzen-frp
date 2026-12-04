import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { assignLoadoutSlots, canFitInLoadout } from '../docs/items.js';
import { startBridge, baseState, makePlayer, GEAR } from './helpers.mjs';

describe('v3.23 5 slotlu taktik envanter ve çatışma inisiyatifi', () => {
  test('5 slot kuralı: 1 Ana Silah (her silah), 2 Yan Silah (tabanca/küçük yakın dövüş), 3-5 Ekipman; zırh ve belgeler slot yemez', () => {
    const inv = [
      GEAR.ak47(),
      GEAR.makarov(),
      GEAR.bandage(),
      GEAR.smoke(),
      GEAR.stim(),
      GEAR.vest(),
      { id: 'keycard', name: 'Erişim Kartı', type: 'intel' }
    ];
    const slots = assignLoadoutSlots(inv);
    assert.equal(slots.primary.id, 'ak47');
    assert.equal(slots.sidearm.id, 'makarov');
    assert.equal(slots.equipment.filter(Boolean).length, 3);
    assert.equal(slots.armor.length, 1);
    assert.equal(slots.intel.length, 1);
    assert.equal(slots.overflow.length, 0);

    // 4th distinct equipment item does not fit, but stacking existing bandage fits!
    assert.equal(canFitInLoadout(inv, GEAR.medkit()).ok, false);
    assert.equal(canFitInLoadout(inv, GEAR.bandage()).ok, true);

    // 2nd rifle does not fit when Primary is occupied (rifles cannot go into Sidearm slot)
    assert.equal(canFitInLoadout([GEAR.ak47()], GEAR.m4()).ok, false);

    // A second small weapon / pistol CAN fit into Primary slot if Primary is empty
    const twoSmall = assignLoadoutSlots([GEAR.makarov(), { id: 'bayonet', name: 'Kasatura', type: 'melee' }]);
    assert.equal(twoSmall.sidearm.id, 'makarov');
    assert.equal(twoSmall.primary.id, 'bayonet');
    assert.equal(twoSmall.overflow.length, 0);
  });

  test('POST /api/transfer-item alıcının 5 slot sınırını korur', async () => {
    const p1 = makePlayer('p_ali', 'Ali', { inventory: [GEAR.m4(), GEAR.medkit()] });
    const p2 = makePlayer('p_ayse', 'Ayşe', {
      inventory: [GEAR.ak47(), GEAR.makarov(), GEAR.bandage(), GEAR.smoke(), GEAR.stim()]
    });
    const b = await startBridge({
      state: baseState({ turnNumber: 2, phase: 'playing', players: { p_ali: p1, p_ayse: p2 } })
    });
    try {
      const rWeapon = await b.post('/api/transfer-item', { fromPlayerId: 'p_ali', toPlayerId: 'p_ayse', itemId: 'm4' });
      assert.equal(rWeapon.status, 409);
      assert.equal(rWeapon.json.ok, false);

      const rEquip = await b.post('/api/transfer-item', { fromPlayerId: 'p_ali', toPlayerId: 'p_ayse', itemId: 'medkit' });
      assert.equal(rEquip.status, 409);
      assert.equal(rEquip.json.ok, false);
    } finally {
      await b.stop();
    }
  });

  test('combatPatch dost/düşman için inisiyatif atar, eşitlikleri tekrar zarla kırar, raunt yeniler ve kapatır', async () => {
    const p1 = makePlayer('p_ali', 'Ali', { stats: { aim: 2, agi: 2, end: 1, int: 0, wil: 1 } });
    const p2 = makePlayer('p_ayse', 'Ayşe', { stats: { aim: 1, agi: 1, end: 1, int: 2, wil: 1 } });
    // Round 1 rolls:
    // Ali (agi 2): d20=10 -> total 12
    // Ayşe (agi 1): d20=15 -> total 16
    // Enemy pk_1 (agi 2): d20=10 -> total 12 (TIES WITH Ali!)
    // Tiebreak between Ali & pk_1: Ali rolls 4, pk_1 rolls 18 -> pk_1 beats Ali!
    // Round 2 rolls (pk_1 removed, drone_1 added with agi 3):
    // Ali (agi 2): d20=19 -> 21; Ayşe (agi 1): d20=6 -> 7; drone_1 (agi 3): d20=11 -> 14
    const b = await startBridge({
      state: baseState({ turnNumber: 1, phase: 'playing', players: { p_ali: p1, p_ayse: p2 } }),
      dice: [10, 15, 10, 4, 18, 19, 6, 11]
    });
    try {
      await b.gmReply({
        turnNumber: 2,
        phase: 'playing',
        combatPatch: {
          active: true,
          rerollEachRound: true,
          enemies: [{ id: 'pk_1', name: 'Asayiş Çavuşu', agi: 2 }]
        },
        feedEntries: [{ type: 'narration', text: 'Barikatta çatışma başladı!' }]
      });

      const st2 = await b.state();
      assert.equal(st2.combat?.active, true);
      assert.equal(st2.combat.round, 1);
      assert.deepEqual(st2.combat.order.map((a) => a.id), ['p_ayse', 'pk_1', 'p_ali']);
      assert.deepEqual(st2.combat.order.find((a) => a.id === 'pk_1').tiebreaks, [18]);
      assert.deepEqual(st2.combat.order.find((a) => a.id === 'p_ali').tiebreaks, [4]);

      // Submit a player turn -> GM inbox packet includes combat.order
      const turn = await b.post('/api/turn', {
        eventType: 'player_turn',
        players: st2.players,
        actions: [{ playerId: 'p_ayse', playerName: 'Ayşe', text: 'Duman atıyorum.' }]
      });
      const packet = JSON.parse(fs.readFileSync(path.join(b.dir, 'inbox', turn.json.queued), 'utf8'));
      assert.equal(packet.combat?.round, 1);
      assert.deepEqual(packet.combat.order.map((a) => a.id), ['p_ayse', 'pk_1', 'p_ali']);

      // Round 2: remove pk_1, add drone_1 -> auto reroll new order!
      await b.gmReply({
        turnNumber: 3,
        phase: 'playing',
        combatPatch: {
          enemiesRemove: ['pk_1'],
          enemiesAdd: [{ id: 'drone_1', name: 'Tarama Dronu', agi: 3 }]
        },
        feedEntries: [{ type: 'narration', text: 'Çavuş düştü ama gökten dron indi!' }]
      });

      const st3 = await b.state();
      assert.equal(st3.combat.round, 2);
      assert.deepEqual(st3.combat.order.map((a) => a.id), ['p_ali', 'drone_1', 'p_ayse']);

      // End combat
      await b.gmReply({
        turnNumber: 4,
        phase: 'playing',
        combatPatch: { active: false },
        feedEntries: [{ type: 'narration', text: 'Dron kıvılcımlar saçarak düştü, sokak sessizleşti.' }]
      });
      const st4 = await b.state();
      assert.equal(st4.combat, null);
    } finally {
      await b.stop();
    }
  });
});
