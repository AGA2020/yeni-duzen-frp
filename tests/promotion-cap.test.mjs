import test from 'node:test';
import assert from 'node:assert/strict';
import { PERKS, STAT_KEYS, STAT_MAX } from '../docs/items.js';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

test('terfi yalnızca hâlâ alınabilen ödülleri ister', async (t) => {
  const allPerks = PERKS.map(({ id }) => id);
  const almostAll = allPerks.filter((id) => id !== 'field_medic');
  const capped = Object.fromEntries(STAT_KEYS.map((key) => [key, STAT_MAX]));
  const p = (id, stats, perks) => makePlayer(id, id, { stats, perks, pendingPromotion: { statPoints: 1, perks: 1 } });
  const players = {
    full_perks: p('full_perks', { ...capped, int: 18 }, allPerks),
    full_stats: p('full_stats', capped, almostAll),
    full_both: p('full_both', capped, allPerks),
    open_both: p('open_both', { ...capped, int: 18 }, almostAll)
  };
  const b = await startBridge({ state: baseState({ phase: 'playing', players }) });
  t.after(() => b.stop());
  const claim = (playerId, choices) => b.post('/api/claim-promotion', { playerId, ...choices });

  const statOnly = await claim('full_perks', { stat: 'int', perkId: null });
  assert.equal(statOnly.status, 200);
  assert.equal(statOnly.json.state.players.full_perks.stats.int, STAT_MAX);
  assert.deepEqual(statOnly.json.state.players.full_perks.perks, allPerks);
  assert.equal(statOnly.json.state.players.full_perks.pendingPromotion, null);
  assert.equal((await claim('full_perks', { stat: 'int' })).status, 409);

  const perkOnly = await claim('full_stats', { stat: null, perkId: 'field_medic' });
  assert.equal(perkOnly.status, 200);
  assert.ok(perkOnly.json.state.players.full_stats.perks.includes('field_medic'));
  assert.deepEqual(perkOnly.json.state.players.full_stats.stats, capped);
  assert.equal(perkOnly.json.state.players.full_stats.pendingPromotion, null);

  const exhausted = await claim('full_both', {});
  assert.equal(exhausted.status, 200);
  assert.deepEqual(exhausted.json.gainedNotes, []);
  assert.equal(exhausted.json.state.players.full_both.pendingPromotion, null);
  assert.deepEqual(exhausted.json.state.players.full_both.perks, allPerks);
  assert.deepEqual(exhausted.json.state.players.full_both.stats, capped);

  assert.equal((await claim('open_both', { stat: 'int' })).status, 400, 'seçilebilir perk atlanamaz');
  assert.equal((await claim('open_both', { stat: 'int', perkId: 'ghost_step' })).status, 400, 'aynı perk ikinci kez alınamaz');
  assert.equal((await claim('open_both', { stat: 'cha', perkId: 'field_medic' })).status, 400, 'seçilebilir stat varken üst sınır aşılamaz');
  const rejected = (await b.state()).players.open_both;
  assert.equal(rejected.stats.int, 18);
  assert.ok(rejected.pendingPromotion);
  assert.deepEqual(rejected.perks, almostAll);
  assert.equal((await claim('open_both', { stat: 'int', perkId: 'field_medic' })).status, 200);
});
