import assert from 'node:assert/strict';
import test from 'node:test';
import { assignLoadoutSlots, canFitInLoadout, itemSlotCategory } from '../docs/items.js';
import { GEAR } from './helpers.mjs';

test('Özel kimlikli tabanca, ana silah taşınırken yan silah slotuna sığar', () => {
  const rifle = GEAR.m4();
  const pistol = { id: 'loot_spare_9mm', name: 'Saha 9mm Yedek Tabanca', type: 'weapon', ammo: 7 };
  assert.equal(canFitInLoadout([rifle], pistol).ok, true);

  const inventory = [rifle, pistol];
  const slots = assignLoadoutSlots(inventory);
  assert.equal(slots.primary, rifle);
  assert.equal(slots.sidearm, pistol);
  assert.deepEqual(slots.overflow, []);
  assert.equal(canFitInLoadout(inventory, GEAR.makarov()).ok, false);
});

test('Slot bilgisi eşya adından önce gelir ve ad yalnız silahlar için dikkate alınır', () => {
  const weapon = { id: 'loot_weapon', type: 'weapon' };
  assert.equal(itemSlotCategory({ ...weapon, name: 'DEVRİYE TABANCASI' }), 'sidearm');
  assert.equal(itemSlotCategory({ ...weapon, name: 'Service Pistol' }), 'sidearm');
  assert.equal(itemSlotCategory({ ...weapon, name: 'Özel Tabanca', slot: 'primary' }), 'primary');
  assert.equal(itemSlotCategory({ ...weapon, name: 'Kompakt Model', rules: { slot: 'sidearm' } }), 'sidearm');
  assert.equal(itemSlotCategory({ ...weapon, name: 'Kısa Av Tüfeği', desc: 'Tabanca fişeği kullanır.' }), 'primary');
  assert.equal(itemSlotCategory({ id: 'pistol_ammo', name: 'Tabanca Mermisi', type: 'tool' }), 'equipment');
});
