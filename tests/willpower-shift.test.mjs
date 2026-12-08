// İrade değişiminde kademe bildirimi ve göreve bağlı toparlanma.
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

test('köprü: ağır olaylar İradeyi düşürür, toparlanma sınırı görev ve karakter bazında uygulanır', async () => {
  const principle = 'Takım arkadaşımı geride bırakmam.';
  const kael = makePlayer('p_kael', 'Kael', { willpower: 6, principle });
  const ada = makePlayer('p_ada', 'Ada', { willpower: 8 });
  const b = await startBridge({
    state: baseState({
      phase: 'playing', turnNumber: 5, players: { p_kael: kael, p_ada: ada }
    })
  });
  const turn = async () => {
    const res = await b.post('/api/turn', {
      eventType: 'player_turn', actions: [{ playerId: 'p_kael', playerName: 'Kael', text: 'Konuşuyorum.' }]
    });
    assert.equal(res.status, 200);
    return b.latestInbox();
  };
  const reply = (willpowerEvent, extra = {}) => b.gmReply({
    playerPatches: { p_kael: { willpowerEvent } }, ...extra
  });
  try {
    assert.deepEqual((await turn()).rosterSnapshot.find((p) => p.id === kael.id).principles, [principle]);
    let state = await reply('shock', { missionId: 'gorev-1' });
    assert.equal(state.players.p_kael.willpower, 4);
    assert.ok(state.feed.some((e) => e.speaker === 'İRADE · SARSILMIŞ'));

    let packet = await turn();
    assert.equal(packet.missionId, 'gorev-1');
    assert.equal(packet.writingAid.willpower.find((p) => p.playerId === kael.id).tier, 'SARSILMIŞ');
    state = await reply('compromise');
    assert.equal(state.players.p_kael.willpower, 3);

    await turn();
    state = await reply('stand_by_principle');
    assert.equal(state.players.p_kael.willpower, 4);
    assert.equal((await b.state()).willpowerProgress, undefined);

    packet = await turn();
    assert.equal(packet.rosterChanges.upsert.find((p) => p.id === kael.id).willpowerRecovered, true);
    state = await reply('reflection', {
      missionId: 'gorev-1',
      scenePatch: { title: 'Yeni sahne' },
      playerPatches: { p_kael: { willpowerEvent: 'reflection' }, p_ada: { willpowerEvent: 'reflection' } }
    });
    assert.equal(state.players.p_kael.willpower, 4);
    assert.equal(state.players.p_ada.willpower, 9);

    await turn();
    state = await reply('reflection', { missionId: 'gorev-2' });
    assert.equal(state.players.p_kael.willpower, 5);

    await turn();
    state = await reply('reflection', { missionId: 'gorev-1' });
    assert.equal(state.players.p_kael.willpower, 5, 'aynı görev kimliğine dönmek hakkı yenilemez');

    await turn();
    state = await b.gmReply({ playerPatches: { p_kael: { willpowerDelta: 9 }, p_ada: { willpowerEvent: 'compromise' } } });
    assert.equal(state.players.p_kael.willpower, 5, 'eski mutlak/delta yamaları uygulanmaz');
    assert.equal(state.players.p_ada.willpower, 9, 'ilke oyuncu tarafından belirlenir');
  } finally {
    await b.stop();
  }
});
