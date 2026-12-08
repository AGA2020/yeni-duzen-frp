import assert from 'node:assert/strict';
import test from 'node:test';
import { checkReply } from '../bridge/reply-check.mjs';
import { npcBackgroundNotes, npcIsHeld, npcProfileInfo } from '../docs/items.js';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

const captive = {
  id: 'officer_arda', name: 'Asayiş Subayı Arda', role: 'Sevkiyat Komutanı',
  status: 'Tutsak · Depo', trust: 1, notes: 'Eski sevkiyat bu gece geçecek.',
  firstImpression: 'Eski sevkiyat bu gece geçecek.'
};
const state = baseState({
  turnNumber: 48, phase: 'playing', players: { p1: makePlayer('p1', 'Deniz') },
  codex: { npcs: [captive], intel: [] }, tacticalMap: { tokens: [{ id: captive.id, side: 'ally', x: 30, y: 30 }] }
});

test('Eski kayıt tutsaklığı gösterir, olumlu güveni doğrulamaz ve eski notu geçmişte sunar', () => {
  const info = npcProfileInfo(captive);
  assert.equal(info.held, true);
  assert.equal(info.status, 'Depo');
  assert.equal(info.trust.label, 'BELİRSİZ');
  assert.equal(info.cooperation.label, 'BELİRSİZ');
  assert.equal(info.currentNotes, '');
  assert.deepEqual(npcBackgroundNotes(captive), [{ label: 'Önceki Saha Notu', text: captive.notes }]);
  assert.equal(npcIsHeld({ ...captive, custody: 'free' }), false);
  assert.equal(npcIsHeld({ status: 'Ekibin elinde esir.' }), true);
  assert.equal(npcIsHeld({ status: 'Artık gözaltında değil.' }), false);
});

test('Tutsak NPC hakkında hamle GM paketine gider, işbirliği güven puanını değiştirmez', async (t) => {
  const b = await startBridge({ state });
  t.after(() => b.stop());
  const sent = await b.post('/api/turn', {
    eventType: 'player_turn', players: state.players, actions: [{ playerId: 'p1', text: 'Arda’ya son isteğini soruyorum.' }]
  });
  assert.equal(sent.status, 200);
  const packet = b.latestInbox();
  const target = packet.writingAid.cast.find((npc) => npc.id === captive.id);
  assert.equal(target.custody, 'held');
  assert.equal(target.cooperation, 'unknown');
  assert.match(target.custodyHint, /çıkarını/);
  assert.equal(target.offScene, true);
  assert.equal(packet.writingAid.offSceneCaptives, undefined, 'adı geçen tutsak mevcut cast içinde hatırlatılır');

  const noReason = { codexAdd: { npcs: [{ id: captive.id, cooperation: 'conditional', trustDelta: 1 }] } };
  assert.match(checkReply(noReason, b.diskState(), packet).warnings.join('\n'), /trustReason/);
  let applied = await b.gmReply({ turnNumber: 49, ...noReason });
  let record = applied.codex.npcs[0];
  assert.equal(record.trust, 1);
  assert.equal(record.cooperation, 'conditional');
  assert.ok(!applied.feed.some((entry) => entry.speaker === 'İLİŞKİ & GÜVEN'));

  applied = await b.gmReply({
    turnNumber: 50, codexAdd: { npcs: [{
      id: captive.id, trust: 2, trustReason: 'Teslim edilen belgeyi kendi isteğiyle doğruladı.',
      currentNotes: 'Depoda tutuluyor.', custody: 'held'
    }] }
  });
  record = applied.codex.npcs[0];
  assert.equal(npcProfileInfo(record).trust.label, 'SADIK');
  assert.equal(record.notes, captive.notes);
  assert.equal(npcProfileInfo(record).currentNotes, 'Depoda tutuluyor.');
  assert.equal(record.cooperation, 'conditional');
  assert.ok(applied.feed.some((entry) => entry.speaker === 'İLİŞKİ & GÜVEN'));

  applied = await b.gmReply({
    turnNumber: 51, codexAdd: { npcs: [{ id: captive.id, trust: -2, cooperation: { hiddenAgenda: 'özel' } }] }
  });
  record = applied.codex.npcs[0];
  assert.equal(record.cooperation, 'conditional');
  assert.equal(record.trust, -2);
  assert.equal(record.trustReason, undefined);
  assert.equal(applied.tacticalMap.tokens[0].side, 'ally');
});

test('Sahne dışında ve adı geçmeyen tutsak hamle paketinde Neon’a hatırlatılır', async (t) => {
  const present = { id: 'visitor', name: 'Ekin', custody: 'held' };
  const freed = { id: 'freed', name: 'Baran', custody: 'free', status: 'Tutsak · Eski Depo' };
  const b = await startBridge({ state: {
    ...state,
    scene: { title: 'Avlu' },
    sceneCast: { title: 'Avlu', ids: [present.id] },
    tacticalMap: null,
    codex: { npcs: [{ ...captive, statusTurn: 44 }, present, freed], intel: [] }
  } });
  t.after(() => b.stop());

  const send = () => b.post('/api/turn', {
    eventType: 'player_turn', players: state.players, actions: [{ playerId: 'p1', text: 'Avluyu kontrol ediyorum.' }]
  });
  assert.equal((await send()).status, 200);
  const { requestId, writingAid } = b.latestInbox();
  assert.deepEqual(writingAid.cast.map((entry) => entry.id), [present.id]);
  assert.deepEqual(writingAid.offSceneCaptives.captives, [
    { id: captive.id, name: captive.name, status: captive.status, statusTurn: 44 }
  ]);
  assert.match(writingAid.offSceneCaptives.hint, /fırsat[\s\S]*karar/);
  assert.equal((await b.state()).writingAid, undefined);

  await b.gmReply({ pendingRolls: [{ id: 'observe', playerId: 'p1', stat: 'int', dc: 10, reason: 'Avluyu kontrol et' }] });
  assert.equal((await b.roll('observe', 'p1')).status, 200);
  const rollPacket = b.latestInbox();
  assert.equal(rollPacket.eventType, 'roll_result');
  assert.equal(rollPacket.contextBaseRequestId, requestId);
  assert.equal(rollPacket.writingAid?.offSceneCaptives, undefined);

  await b.gmReply({ codexAdd: { npcs: [{ id: captive.id, custody: 'free', status: 'Serbest' }] } });
  assert.equal((await send()).status, 200);
  assert.equal(b.latestInbox().writingAid.offSceneCaptives, undefined);
});
