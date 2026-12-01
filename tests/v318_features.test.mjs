import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { PERKS, PERKS_BY_ID, hasPerk, armorOf, rollAdvantage } from '../docs/items.js';
import { startBridge, baseState, makePlayer, GEAR } from './helpers.mjs';

describe('v3.18 perk kuralları (items.js)', () => {
  test('5 perk tanımlı ve hasPerk / armorOf / rollAdvantage doğru çalışır', () => {
    assert.equal(PERKS.length, 5);
    assert.ok(PERKS_BY_ID.iron_nerves);
    assert.ok(PERKS_BY_ID.sharpshooter);
    assert.ok(PERKS_BY_ID.field_medic);
    assert.ok(PERKS_BY_ID.ghost_step);
    assert.ok(PERKS_BY_ID.hardened);

    const p = makePlayer('p_a', 'Ali', {
      inventory: [GEAR.vest()],
      perks: ['hardened', 'ghost_step']
    });
    assert.equal(hasPerk(p, 'hardened'), true);
    assert.equal(hasPerk(p, 'sharpshooter'), false);
    assert.equal(armorOf(p), 2, 'Yelek (+1) + Sertleşmiş (+1) = 2 Zırh');

    const advStealth = rollAdvantage({ tags: ['stealth'] }, p, []);
    assert.equal(advStealth.mode, 'advantage');
    assert.ok(advStealth.sources.some((s) => s.includes('Gölge Adım')));

    const advEscape = rollAdvantage({ tags: ['escape'] }, p, []);
    assert.equal(advEscape.mode, 'advantage');
  });
});

describe('v3.18 ekip içi eşya devretme, prosedürel SFX ve terfi sistemi', () => {
  test('POST /api/transfer-item canlı oyuncular arası eşya devreder, sarf eşyasını birleştirir ve geçersizleri reddeder', async () => {
    const p1 = makePlayer('p_ali', 'Ali', { inventory: [GEAR.ak47(), GEAR.bandage()] });
    const p2 = makePlayer('p_ayse', 'Ayşe', { inventory: [GEAR.bandage()] });
    const pDead = makePlayer('p_dead', 'Veli', { alive: false, hp: 0 });
    const b = await startBridge({
      state: baseState({
        turnNumber: 2,
        phase: 'playing',
        players: { p_ali: p1, p_ayse: p2, p_dead: pDead }
      })
    });
    try {
      // Transfer weapon
      const t1 = await b.post('/api/transfer-item', { fromPlayerId: 'p_ali', toPlayerId: 'p_ayse', itemId: 'ak47' });
      assert.equal(t1.status, 200);
      assert.equal(t1.json.ok, true);
      assert.ok(!t1.json.state.players.p_ali.inventory.some((i) => i.id === 'ak47'));
      assert.ok(t1.json.state.players.p_ayse.inventory.some((i) => i.id === 'ak47'));

      // Transfer consumable that receiver already owns -> stacks uses
      const t2 = await b.post('/api/transfer-item', { fromPlayerId: 'p_ali', toPlayerId: 'p_ayse', itemId: 'bandage_1' });
      assert.equal(t2.status, 200);
      const ayseBandage = t2.json.state.players.p_ayse.inventory.find((i) => i.id === 'bandage_1');
      assert.equal(ayseBandage.uses, 2, 'Aynı sarf eşyasının kullanım sayısı toplanmalı');

      // Dead target rejected
      const tBad = await b.post('/api/transfer-item', { fromPlayerId: 'p_ayse', toPlayerId: 'p_dead', itemId: 'ak47' });
      assert.equal(tBad.status, 400);
      assert.equal(tBad.json.ok, false);
    } finally {
      await b.stop();
    }
  });

  test('GM promotionPatch + POST /api/claim-promotion ve perk mekanik etkileri (iron_nerves, sharpshooter, field_medic, hardened) + sfx', async () => {
    const p1 = makePlayer('p_ali', 'Ali', {
      hp: 8,
      maxHp: 12,
      stress: 6, // GERGİN
      cover: 'full',
      stats: { aim: 2, agi: 1, end: 1, int: 1, wil: 2 },
      inventory: [GEAR.bandage(), GEAR.ak47()]
    });
    const p2 = makePlayer('p_ayse', 'Ayşe', {
      hp: 10,
      maxHp: 12,
      cover: 'full',
      stats: { aim: 3, agi: 1, end: 1, int: 1, wil: 1 },
      inventory: [GEAR.m4()]
    });
    const b = await startBridge({
      state: baseState({
        turnNumber: 4,
        phase: 'playing',
        players: { p_ali: p1, p_ayse: p2 }
      }),
      dice: [10, 10]
    });
    try {
      // 1. GM grants chapter promotion + fires procedural SFX
      await b.gmReply({
        turnNumber: 5,
        phase: 'playing',
        sfx: 'explosion',
        promotionPatch: {
          playerIds: ['all'],
          reason: 'Bölüm 1 Tamamlandı — Sektör 04 HQ',
          grantStat: true,
          grantPerk: true
        },
        feedEntries: [{ type: 'narration', text: 'Barikat arkada patladı.' }]
      });

      const st5 = await b.state();
      assert.equal(st5.lastSfx?.cue, 'explosion');
      assert.ok(st5.players.p_ali.pendingPromotion);
      assert.ok(st5.players.p_ayse.pendingPromotion);

      // 2. Ali claims +1 WIL + iron_nerves, Ayşe claims +1 AIM (becomes +4) + sharpshooter
      const c1 = await b.post('/api/claim-promotion', { playerId: 'p_ali', stat: 'wil', perkId: 'iron_nerves' });
      assert.equal(c1.status, 200);
      assert.equal(c1.json.state.players.p_ali.stats.wil, 3);
      assert.deepEqual(c1.json.state.players.p_ali.perks, ['iron_nerves']);
      assert.equal(c1.json.state.players.p_ali.pendingPromotion, null);

      // Duplicate claim rejected
      const c1Dup = await b.post('/api/claim-promotion', { playerId: 'p_ali', stat: 'aim', perkId: 'hardened' });
      assert.equal(c1Dup.status, 409);
      assert.equal(c1Dup.json.ok, false);

      const c2 = await b.post('/api/claim-promotion', { playerId: 'p_ayse', stat: 'aim', perkId: 'sharpshooter' });
      assert.equal(c2.status, 200);
      assert.equal(c2.json.state.players.p_ayse.stats.aim, 4);
      assert.deepEqual(c2.json.state.players.p_ayse.perks, ['sharpshooter']);

      // 3. Test iron_nerves (+1 WIL + ignores stress 6 GERGİN penalty) and sharpshooter (ignores full cover -2 on AIM)
      await b.gmReply({
        turnNumber: 6,
        phase: 'awaiting_roll',
        sfx: 'gunfire',
        feedEntries: [{ type: 'narration', text: 'Çatışma!' }],
        pendingRolls: [
          { id: 'r_wil', playerId: 'p_ali', stat: 'wil', statLabel: 'İRADE', dc: 14, reason: 'Panik direnci' },
          { id: 'r_aim', playerId: 'p_ayse', stat: 'aim', statLabel: 'NİŞAN', dc: 14, reason: 'Tam siperden atış', weaponId: 'm4' }
        ]
      });

      const r1 = await b.post('/api/turn', { eventType: 'roll_request', playerId: 'p_ali', rollId: 'r_wil' });
      assert.equal(r1.status, 200);
      // natural 10 + stat wil 3 + iron_nerves 1 + stressPenalty 0 = 14
      assert.equal(r1.json.roll.total, 14);
      assert.equal(r1.json.roll.stressPenalty, 0);
      assert.equal(r1.json.roll.perkBonus, 1);

      const r2 = await b.post('/api/turn', { eventType: 'roll_request', playerId: 'p_ayse', rollId: 'r_aim' });
      assert.equal(r2.status, 200);
      // natural 10 + stat aim 4 + coverMod 0 (sharpshooter ignores full cover -2) = 14
      assert.equal(r2.json.roll.coverMod, 0);
      assert.equal(r2.json.roll.total, 14);

      // 4. Grant field_medic to Ali & hardened to Ayşe and verify both
      await b.gmReply({
        turnNumber: 7,
        phase: 'playing',
        promotionPatch: { playerIds: ['p_ali', 'p_ayse'], reason: 'Özel Ödül', grantStat: false, grantPerk: true },
        feedEntries: [{ type: 'narration', text: 'Saha uzmanlığı!' }]
      });
      await b.post('/api/claim-promotion', { playerId: 'p_ali', perkId: 'field_medic' });
      await b.post('/api/claim-promotion', { playerId: 'p_ayse', perkId: 'hardened' });

      // Ali uses bandage (+2 base + 2 field_medic = +4 HP -> 8 to 12)
      const st7 = await b.state();
      st7.players.p_ali.pendingUse = { itemId: 'bandage_1', targetId: 'p_ali' };
      const turnRes = await b.post('/api/turn', {
        eventType: 'player_turn',
        players: st7.players,
        actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Sargı basıyorum.' }]
      });
      assert.equal(turnRes.status, 200);
      assert.equal(turnRes.json.state.players.p_ali.hp, 12, 'Saha Sıhhiyecisi sargı bezini +2 -> +4 HP yapmalı');

      // Ayşe (hardened perk: +2 maxHp/hp -> 12/14, +1 armor) takes -3 HP -> reduced to -2 (12 -> 10)
      await b.gmReply({
        turnNumber: 8,
        phase: 'playing',
        playerPatches: { p_ayse: { cover: 'open', ignoreCover: true, hpDelta: -3 } },
        feedEntries: [{ type: 'narration', text: 'Şarapnel!' }]
      });
      const st8 = await b.state();
      assert.equal(st8.players.p_ayse.maxHp, 14, 'Sertleşmiş +2 maks HP vermeli');
      assert.equal(st8.players.p_ayse.hp, 10, 'Sertleşmiş (+1 Zırh) gelen 3 hasarı 2 ye düşürmeli');
    } finally {
      await b.stop();
    }
  });
});
