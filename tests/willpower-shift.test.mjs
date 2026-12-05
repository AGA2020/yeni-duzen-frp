// v4.55: İrade kademe değiştirince oyuncu görür, GM anlatı ipucu alır
// (4 Aralık: "Kendini Zorla" ile 10 → 4; 10/10 yazsa fark anlaşılmazdı)
import test from 'node:test';
import assert from 'node:assert/strict';
import { willpowerTierShift } from '../docs/items.js';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

test('kademe düşüşü ipucu verir; aynı kademede ya da yükselişte vermez', () => {
  assert.equal(willpowerTierShift(10, 8), null);
  assert.equal(willpowerTierShift(4, 6), null);
  assert.equal(willpowerTierShift(4, 2), null);
  const t = willpowerTierShift(8, 6);
  assert.equal(t.to, 'TEREDDÜT');
  assert.equal(t.title, 'İRADE · TEREDDÜT');
  assert.match(t.cue, /anlatısında/);
  assert.equal(willpowerTierShift(6, 4).to, 'SARSILMIŞ');
  assert.equal(willpowerTierShift(2, 0).to, 'ÇÖKÜŞ');
});

test('köprü: kendini zorlayıp SARSILMIŞ kademesine inen oyuncu → akış satırı, anı ve pakette ipucu', async () => {
  const kael = makePlayer('p_kael', 'Kael', { willpower: 6 });
  const b = await startBridge({
    dice: [12],
    state: baseState({
      phase: 'awaiting_roll',
      turnNumber: 5,
      players: { p_kael: kael },
      pendingRolls: [{ id: 'r1', playerId: 'p_kael', playerName: 'Kael', stat: 'agi', statLabel: 'ÇEVİKLİK', dc: 14, reason: 'Projektörden kaç', resolved: false, result: null }]
    })
  });
  try {
    const r = await b.post('/api/turn', { eventType: 'roll_request', rollId: 'r1', playerId: 'p_kael', pushWillpower: true });
    assert.equal(r.status, 200);
    assert.equal(r.json.state.players.p_kael.willpower, 4);
    assert.equal(r.json.roll.willpowerTierShift.to, 'SARSILMIŞ');
    const line = r.json.state.feed.find((e) => e.speaker === 'İRADE · SARSILMIŞ' || e.title === 'İRADE · SARSILMIŞ' || String(e.text).includes('sınırda'));
    assert.ok(line, 'oyuncular kademe değişimini akışta görür');
    const pkt = b.latestInbox();
    const rolled = (pkt.resolvedRolls || []).find((x) => x.id === 'r1');
    assert.match(rolled.result.willpowerTierShift.cue, /ağlamaklı/);
  } finally {
    await b.stop();
  }
});
