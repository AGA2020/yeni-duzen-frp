import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { weaponTierOf, isProficientWithWeapon, playerProficiencies, rollAdvantage } from '../docs/items.js';
import { startBridge, baseState, makePlayer, GEAR } from './helpers.mjs';

describe('v3.22 basit & uzman silah yeterlilik sistemi', () => {
  test('basit silahları herkes kullanır, uzman silahlarda sınıf/perk yeterliliği kontrol edilir', () => {
    const medic = makePlayer('p_doc', 'Dr. Selin', {
      archetype: 'Saha Doktoru',
      archetypeId: 'medic',
      inventory: [GEAR.makarov(), GEAR.ak47()]
    });
    const vet = makePlayer('p_vet', 'Kaan', {
      archetype: 'Eski Asker / Nişancı',
      archetypeId: 'veteran',
      inventory: [GEAR.ak47()]
    });
    const techie = makePlayer('p_tech', 'Arda', {
      archetype: 'Teknisyen / Hacker',
      archetypeId: 'techie',
      inventory: [{ id: 'plasma_rifle', name: 'Uzaylı Plazma Tüfeği', type: 'weapon', ammo: 8, rules: { weaponTier: 'expert', proficiency: 'expert_alien' } }]
    });

    assert.equal(weaponTierOf(GEAR.makarov()), 'simple');
    assert.equal(weaponTierOf(GEAR.ak47()), 'expert');
    assert.equal(isProficientWithWeapon(medic, GEAR.makarov()), true);
    assert.equal(isProficientWithWeapon(medic, GEAR.ak47()), false);
    assert.equal(isProficientWithWeapon(vet, GEAR.ak47()), true);
    assert.equal(isProficientWithWeapon(techie, techie.inventory[0]), true);
    assert.equal(isProficientWithWeapon(vet, techie.inventory[0]), true); // v4.17 Gazi: tüm silahlara yeterli
    const defector = makePlayer('p_def', 'Mert', { archetypeId: 'defector' });
    assert.equal(isProficientWithWeapon(defector, techie.inventory[0]), false);

    // Non-proficient medic firing AK-47 gets automatic disadvantage
    const advMedic = rollAdvantage({ stat: 'aim', weaponId: 'ak47' }, medic, []);
    assert.equal(advMedic.mode, 'disadvantage');
    assert.ok(advMedic.sources.some((s) => s.includes('Uzman Silah Yeterliliği Yok')));

    // Sharpshooter perk grants expert_military proficiency
    const trainedMedic = { ...medic, perks: ['sharpshooter'] };
    assert.ok(playerProficiencies(trainedMedic).includes('expert_military'));
    assert.equal(isProficientWithWeapon(trainedMedic, GEAR.ak47()), true);
    assert.equal(rollAdvantage({ stat: 'aim', weaponId: 'ak47' }, trainedMedic, []).mode, null);
  });

  test('köprü yetersiz uzman silah atışında 2d20↓ (dezavantaj) uygular ve GM proficienciesAdd eğitimi açar', async () => {
    const medic = makePlayer('p_doc', 'Dr. Selin', {
      archetype: 'Saha Doktoru',
      archetypeId: 'medic',
      stats: { aim: 1, agi: 1, end: 1, int: 2, wil: 1 },
      inventory: [GEAR.ak47()]
    });
    const b = await startBridge({
      state: baseState({ turnNumber: 2, phase: 'playing', players: { p_doc: medic } }),
      dice: [17, 4, 15]
    });
    try {
      // 1. Fire AK-47 without proficiency -> rolls 2d20 (17, 4), keeps lower (4)!
      await b.gmReply({
        turnNumber: 3,
        phase: 'awaiting_roll',
        feedEntries: [{ type: 'narration', text: 'Çatışma!' }],
        pendingRolls: [
          { id: 'r_ak_unprof', playerId: 'p_doc', stat: 'aim', statLabel: 'NİŞAN', dc: 12, reason: 'AK-47 ile acil ateş', weaponId: 'ak47' }
        ]
      });

      const r1 = await b.post('/api/turn', { eventType: 'roll_request', playerId: 'p_doc', rollId: 'r_ak_unprof' });
      assert.equal(r1.status, 200);
      assert.equal(r1.json.roll.advantageMode, 'disadvantage');
      assert.deepEqual(r1.json.roll.dice, [17, 4]);
      assert.equal(r1.json.roll.natural, 4, 'Yeterlilik yokken düşük zar seçilmeli');
      assert.equal(r1.json.roll.success, false);

      // 2. GM grants expert_military proficiency -> next shot rolls normal 1d20 (15)
      await b.gmReply({
        turnNumber: 4,
        phase: 'awaiting_roll',
        playerPatches: { p_doc: { proficienciesAdd: ['expert_military'] } },
        feedEntries: [{ type: 'narration', text: 'HQ\'da tüfek eğitimi tamamlandı.' }],
        pendingRolls: [
          { id: 'r_ak_prof', playerId: 'p_doc', stat: 'aim', statLabel: 'NİŞAN', dc: 12, reason: 'Eğitim sonrası atış', weaponId: 'ak47' }
        ]
      });

      const r2 = await b.post('/api/turn', { eventType: 'roll_request', playerId: 'p_doc', rollId: 'r_ak_prof' });
      assert.equal(r2.status, 200);
      assert.equal(r2.json.roll.advantageMode, null);
      assert.equal(r2.json.roll.natural, 15);
      assert.equal(r2.json.roll.success, true);
    } finally {
      await b.stop();
    }
  });
});
