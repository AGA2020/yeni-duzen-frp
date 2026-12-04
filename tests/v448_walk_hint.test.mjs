// v4.48 — Yazdığın yere yürü: hamle metninde adı geçen kroki nesnesi / dost jetonu bulunur ve oyuncunun
// yürüyeceği nokta (nesnenin oyuncuya bakan kenarı) hesaplanır. Türkçe ekler ana kelimenin köküyle yakalanır.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { approachPoint, labelStem, mentionedTacticalTargets, resolveCommittedMove } from '../docs/items.js';

const TM = {
  props: [
    { id: 'door', label: 'Depo Kapısı', kind: 'door', x: 50, y: 30, w: 2, h: 8 },
    { id: 'bus', label: 'Devrik Otobüs', kind: 'cover', x: 20, y: 50, w: 20, h: 8 },
    { id: 'alley', label: 'Karanlık Ara Sokak', kind: 'exit', x: 80, y: 10, w: 10, h: 10 },
    { id: 'road', label: 'Ana Cadde', kind: 'road', x: 50, y: 60, w: 98, h: 8 }
  ],
  tokens: [
    { id: 'p1', label: 'Bora', side: 'player', x: 30, y: 30 },
    { id: 'p2', label: 'Deniz', side: 'player', x: 70, y: 50 },
    { id: 'guard', label: 'Nöbetçi', side: 'enemy', x: 60, y: 30 },
    { id: 'seller', label: 'Satıcı', side: 'npc', x: 30, y: 20 }
  ]
};
const found = (text) => mentionedTacticalTargets(TM, text, 'p1').map((c) => c.id);

describe('v4.48 hamlede adı geçen yer', () => {
  test('ana kelimenin kökü: ekler ve yumuşama yakalanır', () => {
    assert.equal(labelStem('Depo Kapısı'), 'kapı');
    assert.equal(labelStem('Karanlık Ara Sokak'), 'soka');
    assert.equal(labelStem('X'), null);
    assert.deepEqual(found('Kapıyı dinliyorum'), ['door']);
    assert.deepEqual(found('Otobüsün arkasına geçiyorum'), ['bus']);
    assert.deepEqual(found('Sokağa sapıp gözden kayboluyorum'), ['alley']);
  });

  test('düşman, yol ve kendi adın sayılmaz; dost ve NPC sayılır', () => {
    assert.deepEqual(found('Nöbetçiye nişan alıyorum'), [], 'uzaktan ateş / izleme uyarı vermez');
    assert.deepEqual(found('Caddeyi gözlüyorum'), []);
    assert.deepEqual(found('Bora olarak bekliyorum'), []);
    assert.deepEqual(found('Satıcıyla pazarlık ediyorum, Deniz\'in yanına geçiyorum').sort(), ['p2', 'seller']);
    assert.deepEqual(found('Kapatıyorum ve bekliyorum'), [], 'benzer ama farklı kelime yakalanmaz');
  });

  test('yürünecek nokta: nesnenin oyuncuya bakan kenarı, kişinin yanı; köprü kuralı onu kabul eder', () => {
    const atDoor = approachPoint(TM, 'door', { x: 30, y: 30 });
    assert.deepEqual(atDoor, { x: 47, y: 30 }, 'kapının bu yanında, önünde');
    const walk = resolveCommittedMove({ from: { x: 30, y: 30 }, to: atDoor, budgetM: 999, props: TM.props });
    assert.deepEqual([walk.x, walk.y, walk.blockedBy], [47, 30, undefined], 'kapalı kapıya takılmadan varır');
    assert.deepEqual(approachPoint(TM, 'seller', { x: 30, y: 40 }), { x: 30, y: 23 });
    assert.equal(approachPoint(TM, 'nope', { x: 1, y: 1 }), null);
  });
});
