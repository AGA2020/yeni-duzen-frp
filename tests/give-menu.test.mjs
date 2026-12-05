// v4.55: "Kime ver" menüsü sığmayan alıcıyı gerekçesiyle gösterir; kural reddi 409 döner
// (4 Aralık Tur 15: alıcının slotu doluydu, devir sessizce reddedildi)
import test from 'node:test';
import assert from 'node:assert/strict';
import { giveTargetOptions } from '../docs/items.js';
import { GEAR, makePlayer, startTable } from './helpers.mjs';

const full = { id: 'p_iso', name: 'İso', inventory: [GEAR.ak47(), GEAR.makarov(), GEAR.bandage(), GEAR.smoke(), GEAR.fakeId()] };
const roomy = { id: 'p_ata', name: 'Atakan', inventory: [GEAR.ak47()] };

test('dolu alıcı gerekçeyle, boş alıcı seçilebilir', () => {
  const opts = giveTargetOptions(GEAR.medkit(), [full, roomy]);
  assert.deepEqual(opts.map((o) => [o.name, o.ok]), [['İso', false], ['Atakan', true]]);
  assert.match(opts[0].reason, /^3 ekipman slotu/);
  assert.equal(opts[1].reason, '');
});

test('aynı sarf eşyası üstüne eklenir, slot doluluğu engel olmaz', () => {
  assert.equal(giveTargetOptions(GEAR.bandage(), [full])[0].ok, true);
  assert.deepEqual(giveTargetOptions(GEAR.bandage(), undefined), []);
});

test('köprü: slotu dolu alıcıya devir 409 ve gerekçe döner, eşya yerinde kalır', async () => {
  const giver = makePlayer('p_ali', 'Ali', { inventory: [GEAR.medkit()] });
  const b = await startTable([giver, makePlayer('p_iso', 'İso', { inventory: full.inventory })]);
  try {
    const r = await b.post('/api/transfer-item', { fromPlayerId: 'p_ali', toPlayerId: 'p_iso', itemId: 'medkit' });
    assert.equal(r.status, 409);
    assert.match(r.json.error, /ekipman slotu/);
    assert.equal((await b.state()).players.p_ali.inventory[0].id, 'medkit');
  } finally {
    await b.stop();
  }
});
