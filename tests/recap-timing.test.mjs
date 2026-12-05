// v4.55: "Önceki Bölümde" taslağı oyun ortasında gelmez; anlar yalnız oturum sonu paketinde
// (4 Aralık Tur 26→27: taslak GM'i sahneyi kapatıp zaman atlamaya itti)
import test from 'node:test';
import assert from 'node:assert/strict';
import { recordMoment } from '../bridge/writing-aid.mjs';
import { makePlayer, startTable } from './helpers.mjs';

test('köprü: anılar birikmiş olsa da oyuncu turu paketinde recapDraft yok; oturum sonunda beats var', async () => {
  const extra = { turnNumber: 9 };
  for (const [turn, text] of [[1, 'Doğal 20'], [3, 'Tetik boşa düştü'], [5, 'Hedef tamamlandı']]) {
    extra.turnNumber = turn;
    recordMoment(extra, { kind: 'nat20', playerIds: ['p1'], text });
  }
  const b = await startTable([makePlayer('p1', 'Rüzgar')], { extra: { turnNumber: 9, writingMemory: extra.writingMemory } });
  try {
    await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p1', playerName: 'Rüzgar', text: 'Araca biniyorum.' }] });
    assert.equal(b.latestInbox().writingAid?.recapDraft, undefined);
    await b.gmReply({ turnNumber: 10, feedEntries: [{ type: 'narration', text: 'Motor çalıştı.' }] });
    await b.post('/api/session/end', {});
    const end = b.latestInbox();
    assert.equal(end.eventType, 'session_end');
    assert.ok(end.sessionEnd.beats.length > 0);
  } finally {
    await b.stop();
  }
});
