import assert from 'node:assert/strict';
import test from 'node:test';
import { mapActionTargetFor, withMapActionTarget } from '../docs/map-action.js';
import { draftForTurn } from '../docs/sync.js';

const actors = [
  { id: 'me', label: 'Deniz', side: 'player', isMe: true },
  { id: 'friend', label: 'İzci', side: 'player' },
  { id: 'npc', label: 'Maya', side: 'npc' },
  { id: 'enemy', side: 'enemy' },
  { id: 'lost', side: 'ally', alive: false }
];
const props = [
  { id: 'crate', label: 'Sandık', kind: 'cover', cover: 'half' },
  { id: 'radio', label: 'Telsiz', kind: 'obstacle' },
  { id: 'door', label: 'Depo Kapısı', kind: 'door' },
  { id: 'open', label: 'Arka Kapı', kind: 'door', open: true },
  { id: 'locked', label: 'Yan Kapı', kind: 'door', locked: true },
  { id: 'floor', kind: 'floor' },
  { id: 'road', kind: 'road' }
];
const targetFor = (id) => mapActionTargetFor(id, actors, props);

test('Kroki dost, NPC, nesne ve kapıya uygun ikişer örnek verir', () => {
  for (const id of ['friend', 'npc', 'crate', 'radio', 'door', 'open', 'locked']) {
    const { label, examples } = targetFor(id);
    assert.equal(examples.length, 2);
    assert.ok(examples.every((example) => example.includes(label)));
    assert.notEqual(examples[0], examples[1]);
  }
  assert.match(targetFor('friend').examples[0], /konuşup/);
  assert.match(targetFor('crate').examples[1], /siper/);
  assert.match(targetFor('radio').examples[1], /kullanabileceğimi/);
  assert.match(targetFor('door').examples[0], /açmayı/);
  assert.match(targetFor('open').examples[0], /kapatmayı/);
  assert.match(targetFor('locked').examples[0], /anahtarını/);
});

test('Kendi jetonu, düşman, düşmüş dost ve zemin hamle önerisi açmaz', () => {
  for (const id of [null, 'me', 'enemy', 'lost', 'floor', 'road', 'stale-id']) {
    assert.equal(targetFor(id), null);
  }
});

test('Serbest hamleye hedef bağlamı eklenir, tek başına hedef gönderilmez', () => {
  const target = targetFor('friend');
  assert.equal(withMapActionTarget('Ne gördüğünü soruyorum.', target), 'Hamle hedefi İzci.\nNe gördüğünü soruyorum.');
  assert.equal(withMapActionTarget('İZCİ ile konuşuyorum.', target), 'İZCİ ile konuşuyorum.');
  assert.equal(withMapActionTarget("İzci'ye bakıyorum.", target), "İzci'ye bakıyorum.");
  assert.equal(withMapActionTarget('Orada bekliyorum.', { label: 'Ada' }), 'Hamle hedefi Ada.\nOrada bekliyorum.');
  assert.equal(withMapActionTarget('', target), '');
  assert.equal(withMapActionTarget('/zar agi 13', target), '/zar agi 13');
  assert.equal(withMapActionTarget('Biraz bekliyorum.', null), 'Biraz bekliyorum.');
});

test('Kroki hedefi aynı turun taslağıyla geri gelir ve sonraki tura taşınmaz', () => {
  const stored = { turn: 3, text: 'Yanında duruyorum.', mapTargetId: 'friend', carry: true };
  assert.equal(draftForTurn(stored, 3).mapTargetId, 'friend');
  assert.equal(draftForTurn({ turn: 3, mapTargetId: 'friend' }, 3).mapTargetId, 'friend');
  const carried = draftForTurn(stored, 4);
  assert.equal(carried.text, stored.text);
  assert.equal(carried.mapTargetId, undefined);
});
