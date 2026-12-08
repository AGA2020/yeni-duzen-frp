import assert from 'node:assert/strict';
import test from 'node:test';
import { checkReply } from '../bridge/reply-check.mjs';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

const scout = { id: 'scout', side: 'ally', label: 'Dost Gözcü', x: 45, y: 35 };
const hidden = { ...scout, id: 'hidden-scout', hidden: true };
const player = makePlayer('p1', 'Deniz');
const state = baseState({
  turnNumber: 48,
  phase: 'playing',
  players: { [player.id]: player },
  tacticalMap: { title: 'Avlu', tokens: [scout, hidden] }
});
const grenade = { npcId: scout.id, itemId: 'grenade' };
const stockOf = (s) => s.tacticalMap.tokens.find((token) => token.id === scout.id)?.inventory;

test('Eski kayıtta stok yoksa prova kullanımı ve geçersiz stok eklemeyi reddeder', () => {
  const request = { sessionId: 'session', requestId: 'request' };
  const saved = { ...state, gmSessionId: request.sessionId, pendingGmRequest: { requestId: request.requestId } };
  const report = (patch) => checkReply({ ...request, npcInventoryPatch: patch }, saved).errors.join('\n');
  assert.match(report({ use: [grenade] }), /Dost Gözcü.*El Bombası.*0/);
  assert.match(report({ add: [{ ...grenade, uses: -1 }] }), /pozitif/);
  assert.match(report({ add: [{ ...grenade, npcId: player.id, uses: 1 }] }), /dost NPC/);
  assert.match(report({ uses: [grenade] }), /uses/);
  assert.doesNotMatch(report({ add: [{ ...grenade, uses: 1 }], use: [grenade] }), /\S/);
});

test('Bomba kullanımı tek stok düşer, stok aşıldığında cevap bütünüyle reddedilir', async (t) => {
  const b = await startBridge({ state });
  t.after(() => b.stop());
  const supplied = await b.gmReply({
    turnNumber: 49,
    npcInventoryPatch: {
      add: [
        { ...grenade, uses: 2 },
        { ...grenade, npcId: hidden.id, itemId: 'smoke', uses: 3 }
      ]
    }
  });
  assert.deepEqual(stockOf(supplied), [{ id: 'grenade', name: 'El Bombası', uses: 2 }]);
  assert.equal(Object.hasOwn(supplied, 'allyInventories'), false);
  assert.equal(supplied.tacticalMap.tokens.find((token) => token.id === hidden.id)?.inventory, undefined);

  const started = await b.post('/api/turn', {
    eventType: 'player_turn', players: supplied.players,
    actions: [{ playerId: player.id, text: 'Gözcüden destek istiyorum.' }]
  });
  assert.equal(started.status, 200);
  const { sessionId, requestId, allyInventories } = b.latestInbox();
  assert.equal(allyInventories[scout.id][0].uses, 2);
  const shot = {
    sessionId, requestId, turnNumber: 50,
    npcInventoryPatch: { use: [grenade] },
    feedEntries: [{ type: 'narration', text: 'Gözcü bombasını attı.' }]
  };
  assert.equal(stockOf(await b.gmReply(shot))[0].uses, 1);
  assert.equal(stockOf(await b.gmReply(shot))[0].uses, 1, 'eski istek yeniden tüketmez');

  const overdrawn = await b.gmReply({
    turnNumber: 51,
    npcInventoryPatch: { use: [grenade, grenade] },
    playerPatches: { [player.id]: { hpDelta: -4 } },
    feedEntries: [{ type: 'narration', text: 'Reddedilmesi gereken ikinci bomba.' }]
  });
  assert.equal(overdrawn.turnNumber, 50);
  assert.equal(overdrawn.players[player.id].hp, player.hp);
  assert.equal(stockOf(overdrawn)[0].uses, 1);
  assert.ok(!overdrawn.feed.some((entry) => /Reddedilmesi/.test(entry.text)));
  assert.match(b.latestInbox().gmNotes.map((note) => note.text).join('\n'), /Dost Gözcü.*El Bombası.*0/);

  assert.deepEqual(stockOf(await b.gmReply({ turnNumber: 51, npcInventoryPatch: { use: [grenade] } })), []);
  const empty = await b.gmReply({ turnNumber: 52, npcInventoryPatch: { use: [grenade] } });
  assert.equal(empty.turnNumber, 51);
  assert.deepEqual(stockOf(empty), []);
});

test('Stok kroki değişince korunur, düşmana ifşa edilmez ve kayıtla geri yüklenir', async (t) => {
  const b = await startBridge({ state: { ...state, tacticalMap: null } });
  t.after(() => b.stop());
  let saved = await b.gmReply({
    turnNumber: 49,
    tacticalMapPatch: { replace: true, tokens: [scout] },
    npcInventoryPatch: { add: [{ ...grenade, uses: 2 }] }
  });
  assert.equal(stockOf(saved)[0].uses, 2);
  const snapshot = await b.post('/api/saves/create', { label: 'Gözcünün ikmali' });
  assert.equal(snapshot.status, 200);

  saved = await b.gmReply({
    turnNumber: 50,
    tacticalMapPatch: { replace: true, tokens: [{ ...scout, side: 'enemy' }] },
    npcInventoryPatch: { use: [grenade] }
  });
  assert.equal(stockOf(saved), undefined);
  saved = await b.gmReply({ turnNumber: 51, tacticalMapPatch: { replace: true, tokens: [scout] } });
  assert.equal(stockOf(saved)[0].uses, 1);
  const restored = await b.post('/api/saves/load', { id: snapshot.json.save.id });
  assert.equal(restored.status, 200);
  assert.equal(stockOf(await b.state())[0].uses, 2);
});
