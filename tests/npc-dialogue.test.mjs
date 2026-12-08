import assert from 'node:assert/strict';
import test from 'node:test';
import { checkReply } from '../bridge/reply-check.mjs';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

const earlier = {
  type: 'npc', speaker: 'Deniz', turn: 60,
  text: 'Valf sürgüyü birkaç dakikalığına durdurdu. Paslı çark kapağı açarsa ekibi dışarı çıkarabiliriz.'
};
const reminder = {
  type: 'npc', speaker: 'Deniz',
  text: 'Bandajı iyi sardın, şimdi yürüyebilir. Ama çarkı çevirmezsek sürgü kapanacak.'
};
const progress = {
  type: 'npc', speaker: 'Deniz',
  text: 'Çark döndü, sürgü açıldı. İçeridekiler sedyeyi taşıyor.'
};
const player = makePlayer('medic', 'Ada');
const players = { [player.id]: player };
const repeat = /görev yönlendirmesi.*60\. tur/i;

test('prova aynı görevin başka sözlerle verilmesini yakalar, yeni durumu ve istenen hatırlatmayı korur', () => {
  const state = baseState({
    phase: 'playing', scene: { title: 'Depo' }, turnNumber: 60, feed: [earlier], players,
    gmSessionId: 's', pendingGmRequest: { requestId: 'r' }
  });
  const review = (entry, action = 'Bandajı sıkıyorum.', extra = {}) => checkReply({
    sessionId: 's', requestId: 'r', turnNumber: 61, feedEntries: [entry], ...extra
  }, state, { eventType: 'player_turn', actions: [{ playerId: player.id, text: action }] });

  assert.match(review(reminder).style.join('\n'), repeat);
  assert.doesNotMatch(review(progress).style.join('\n'), repeat);
  assert.doesNotMatch(review(reminder, 'Görevi hatırlatır mısın?').style.join('\n'), repeat);
  assert.doesNotMatch(review(reminder, 'Bir sonraki binaya geçiyorum.', { scenePatch: { title: 'Hangar' } }).style.join('\n'), repeat);
});

test('köprü tekrarı GM’e bildirir ve talimatı ses örneği olarak tekrar göndermez', async (t) => {
  const b = await startBridge({ state: baseState({
    phase: 'playing', scene: { title: 'Depo' }, turnNumber: 59, players
  }) });
  t.after(() => b.stop());
  const play = async () => {
    const response = await b.post('/api/turn', {
      eventType: 'player_turn', actions: [{ playerId: player.id, text: 'Yaralıya bakıyorum.' }]
    });
    assert.equal(response.status, 200);
  };

  await play();
  await b.gmReply({ turnNumber: 60, tts: false, feedEntries: [earlier] });
  await play();
  const voiceExample = 'İki senedir ilk kez bu kadar rahatım.';
  await b.gmReply({ turnNumber: 61, tts: false, feedEntries: [reminder,
    { type: 'npc', speaker: 'Deniz', text: voiceExample },
    { type: 'narration', text: 'Ada çantasını kapattı.' },
    { type: 'narration', text: 'Yaralı doğruldu.' },
    { type: 'narration', text: 'Yerde su birikiyor.' }
  ] });
  assert.ok((await b.state()).feed.some((entry) => entry.text === reminder.text));

  await play();
  const packet = b.latestInbox();
  assert.ok(packet.gmNotes.some((note) => note.level === 'üslup' && repeat.test(note.text)));
  assert.deepEqual(packet.writingAid.npcVoices?.find((voice) => voice.speaker === 'Deniz')?.lines, [voiceExample]);
});
