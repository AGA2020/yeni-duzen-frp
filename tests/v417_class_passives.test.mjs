import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARCHETYPES, GENERATIONS, PORTRAIT_PRESETS, recommendedAllocFor } from '../docs/game-data.js';
import { ARCHETYPE_PASSIVES, archetypePassiveOf, archetypeRollEffects, isProficientWithWeapon, rollAdvantage } from '../docs/items.js';
import { makePlayer, startTable } from './helpers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('v4.17 all 7 archetypes (including outlaw) have passives, portraits, and even-aligned recommended allocations', () => {
  assert.equal(ARCHETYPES.length, 7);
  assert.ok(ARCHETYPES.some((a) => a.id === 'outlaw'));
  assert.ok(PORTRAIT_PRESETS.some((p) => p.id === 'outlaw'));
  assert.ok(fs.existsSync(path.join(ROOT, 'docs', 'assets', 'portrait_outlaw.jpg')));

  for (const a of ARCHETYPES) {
    assert.ok(ARCHETYPE_PASSIVES[a.id], `Missing passive for ${a.id}`);
    for (const g of GENERATIONS) {
      const alloc = recommendedAllocFor(a.id, g.id);
      const total = Object.values(alloc).reduce((acc, v) => acc + v, 0);
      assert.equal(total, 10, `Bad alloc total for ${a.id}/${g.id}`);
    }
  }
});

test('v4.17 archetypeRollEffects & rollAdvantage enforce Outlaw, Infiltrator, Hacker, Veteran, and Medic passives', () => {
  // Outlaw: advantage on intimidate (humans), NOT on drone/robot fallback
  const outlaw = { archetypeId: 'outlaw', inventory: [], perks: [] };
  const advHuman = rollAdvantage({ stat: 'cha', tags: ['intimidate'], reason: 'Nöbetçiye gözdağı' }, outlaw);
  assert.equal(advHuman.mode, 'advantage');
  const advRobot = rollAdvantage({ stat: 'cha', tags: [], reason: 'Tarama dronunu tehdit et' }, outlaw);
  assert.equal(advRobot.mode, null);

  // Infiltrator: innate lockpick advantage + sleight/stealth +1
  const inf = { archetypeId: 'infiltrator', inventory: [], perks: [] };
  assert.equal(rollAdvantage({ stat: 'agi', tags: ['lockpick'], reason: 'Kapı kilidi' }, inf).mode, 'advantage');
  const sleightFx = archetypeRollEffects({ stat: 'agi', tags: ['sleight'], reason: 'Kartı aşırmak' }, inf);
  assert.equal(sleightFx.bonus, 1);

  // Techie / Hacker: innate hack advantage even without toolkit
  const hacker = { archetypeId: 'techie', inventory: [], perks: [] };
  assert.equal(rollAdvantage({ stat: 'int', tags: ['hack'], reason: 'Terminal kırma' }, hacker).mode, 'advantage');

  // Veteran: proficient with ALL weapons (military + alien)
  const vet = { archetypeId: 'veteran', inventory: [], perks: [] };
  assert.equal(isProficientWithWeapon(vet, { id: 'ak47', type: 'weapon' }), true);
  assert.equal(isProficientWithWeapon(vet, { id: 'alien_rifle', type: 'weapon', rules: { weaponTier: 'expert', proficiency: 'expert_alien' } }), true);

  // Medic: first_aid ignores stress and gives +1
  const med = { archetypeId: 'medic', inventory: [], perks: [] };
  const medFx = archetypeRollEffects({ stat: 'int', tags: ['first_aid'], reason: 'Kanamayı durdur' }, med);
  assert.equal(medFx.ignoreStress, true);
  assert.equal(medFx.bonus, 1);
  assert.equal(archetypePassiveOf(med)?.id, 'medic');
});

test('v4.17 bridge e2e: Medic ignores Panik (-2) stress penalty and gets +1 on first_aid roll; Outlaw rolls 2d20↑ on intimidate', async () => {
  const b = await startTable([
    makePlayer('p_med', 'Ece', {
      archetypeId: 'medic',
      archetype: 'Sıhhiye / Saha Doktoru',
      stress: 8, // Panik (-2 normal penalty)
      stats: { str: 10, agi: 10, end: 10, int: 12, cha: 10, ctrl: 10 } // INT +1
    }),
    makePlayer('p_out', 'Kaan', {
      archetypeId: 'outlaw',
      archetype: 'Eşkıya / Kabadayı',
      stress: 0,
      stats: { str: 14, agi: 10, end: 12, int: 10, cha: 12, ctrl: 10 } // CHA +1
    })
  ], { dice: [11, 5, 16] }); // Medic rolls 11; Outlaw rolls 2d20↑ -> max(5, 16) = 16
  try {
    await b.gmReply({
      turnNumber: 2,
      phase: 'awaiting_roll',
      pendingRolls: [
        { id: 'r_med', playerId: 'p_med', playerName: 'Ece', stat: 'int', statLabel: 'ZEKÂ', dc: 13, tags: ['first_aid'], reason: 'Ağır yaralıya ilk yardım' },
        { id: 'r_out', playerId: 'p_out', playerName: 'Kaan', stat: 'cha', statLabel: 'KARİZMA', dc: 14, tags: ['intimidate'], reason: 'Muhbire gözdağı ver' }
      ],
      feedEntries: [{ type: 'narration', text: 'Kurşun yağmuru altında kritik iki hamle.' }]
    });

    const medRes = await b.roll('r_med', 'p_med');
    assert.equal(medRes.status, 200);
    // 11 (d20) + 1 (INT) + 1 (Medic passive) + 0 (Panik -2 ignored!) = 13 >= DC 13 -> success!
    assert.equal(medRes.json.roll.stressPenalty, 0);
    assert.equal(medRes.json.roll.stressIgnoredByPassive, true);
    assert.equal(medRes.json.roll.passiveBonus, 1);
    assert.equal(medRes.json.roll.total, 13);
    assert.equal(medRes.json.roll.success, true);

    const outRes = await b.roll('r_out', 'p_out');
    assert.equal(outRes.status, 200);
    assert.equal(outRes.json.roll.advantageMode, 'advantage');
    assert.deepEqual(outRes.json.roll.dice, [5, 16]);
    assert.equal(outRes.json.roll.natural, 16);
    assert.equal(outRes.json.roll.total, 17);
    assert.equal(outRes.json.roll.success, true);
  } finally {
    await b.stop();
  }
});
