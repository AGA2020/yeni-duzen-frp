// Unit tests for docs/items.js — the rules module shared by the browser and the bridge.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ITEM_RULES, ROLL_TAGS, itemRule, isUsable, armorOf, describeRule, rollAdvantage } from '../docs/items.js';

test('itemRule: GM\'in verdiği rules alanı katalogdan önce gelir', () => {
  assert.equal(itemRule({ id: 'vest' }).armor, 1);
  assert.equal(itemRule({ id: 'vest', rules: { armor: 3 } }).armor, 3);
  assert.equal(itemRule({ id: 'bilinmeyen' }), null);
  assert.equal(itemRule(null), null);
});

test('isUsable: kullanım kuralı ve kalan hak gerekir', () => {
  assert.equal(isUsable({ id: 'medkit', uses: 2 }), true);
  assert.equal(isUsable({ id: 'medkit', uses: 0 }), false);
  assert.equal(isUsable({ id: 'medkit' }), false);
  assert.equal(isUsable({ id: 'vest', uses: 1 }), false, 'pasif eşya kullanılamaz');
});

test('armorOf: birden fazla zırh toplanır, zırhsız oyuncu 0', () => {
  assert.equal(armorOf({ inventory: [{ id: 'vest' }, { id: 'kask', rules: { armor: 1 } }, { id: 'ak47' }] }), 2);
  assert.equal(armorOf({}), 0);
  assert.equal(armorOf(null), 0);
});

test('katalogdaki tüm etiketler tanımlı', () => {
  for (const [id, rule] of Object.entries(ITEM_RULES)) {
    for (const tag of [...(rule.advantageTags || []), ...(rule.use?.squadAdvantage || [])]) {
      assert.ok(ROLL_TAGS[tag], `${id}: "${tag}" ROLL_TAGS içinde yok`);
    }
  }
});

test('describeRule: kartta görünen mekanik özet', () => {
  assert.equal(describeRule({ id: 'medkit' }), '+4 HP · Kanama giderir · Can çekişene ve arkadaşa uygulanır');
  assert.equal(describeRule({ id: 'vest' }), 'Zırh: her isabette −1 hasar');
  assert.equal(describeRule({ id: 'smoke' }), 'Bu tur ekibe avantaj: Gizlilik, Kaçış');
  assert.equal(describeRule({ id: 'crowbar' }), '');
});

test('rollAdvantage: kaynaklar ve iptal', () => {
  const thief = { inventory: [{ id: 'lockpick', name: 'Maymuncuk' }, { id: 'toolkit', name: 'Kit' }] };
  assert.deepEqual(rollAdvantage({ tags: ['lockpick'] }, thief), { mode: 'advantage', sources: ['Maymuncuk', 'Kit'] });
  assert.deepEqual(rollAdvantage({ tags: ['bluff'] }, thief), { mode: null, sources: [] });
  assert.deepEqual(rollAdvantage({ disadvantage: true }, thief), { mode: 'disadvantage', sources: ['GM'] });
  assert.equal(rollAdvantage({ tags: ['hack'], disadvantage: true }, thief).mode, null, 'avantaj + dezavantaj iptal');
  assert.deepEqual(
    rollAdvantage({ tags: ['stealth'] }, {}, [{ tag: 'stealth', source: 'Duman' }, { tag: 'stealth', source: 'Duman' }]),
    { mode: 'advantage', sources: ['Duman'] },
    'aynı kaynak bir kez yazılır'
  );
  assert.equal(rollAdvantage({ kind: 'breaking', advantage: true }, thief).mode, null, 'kırılma zarına avantaj işlemez');
  assert.equal(rollAdvantage(null, thief).mode, null);
});
