// NPC dosyası oyunculara gider: adı gizli bilgiye işaret eden alanlar (secret, gizli, agenda, plan…) atılır.
import test from 'node:test';
import assert from 'node:assert/strict';
import { baseState, makePlayer, startBridge } from './helpers.mjs';
import { checkReply, secretNpcFields } from '../bridge/reply-check.mjs';

test('gizli görünümlü alanlar tanınır; meşru NPC alanları dokunulmaz', () => {
  assert.deepEqual(secretNpcFields({ id: 'x', secret: 1, gizliPlan: 1, hiddenAgenda: 1, truth: 1, gercekKimlik: 1, gmNote: 1 }).sort(),
    ['gercekKimlik', 'gizliPlan', 'gmNote', 'hiddenAgenda', 'secret', 'truth']);
  assert.deepEqual(secretNpcFields({ id: 'x', name: 1, role: 1, notes: 1, mood: 1, trust: 1, portrait: 1, faction: 1, motive: 1, unknownSlots: 1, facts: 1 }), []);
});

test('köprü gizli alanı oyunculara göndermez ve GM\'i uyarır; prova aracı önceden uyarır', async () => {
  const ali = makePlayer('p_ali', 'Ali');
  const b = await startBridge({ state: baseState({ phase: 'playing', turnNumber: 2, players: { p_ali: ali } }) });
  try {
    await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Bekçiyle konuşuyorum' }] });
    const reply = {
      feedEntries: [{ type: 'narration', text: 'Ali bekçiyle konuşuyor.' }],
      codexAdd: { npcs: [{ id: 'bekci', name: 'Liman Bekçisi', role: 'Bekçi', notes: 'Yorgun görünüyor.', secret: 'ASAYIS_MUHBIRI', hiddenAgenda: 'EKIBI_SATACAK' }] }
    };
    const pkt = b.latestInbox();
    const pre = checkReply({ ...reply, sessionId: pkt.sessionId, requestId: pkt.requestId }, b.diskState(), pkt);
    assert.match(pre.warnings.join('\n'), /secret, hiddenAgenda alanı oyunculara gider/);

    const s = await b.gmReply(reply);
    const npc = s.codex.npcs.find((n) => n.id === 'bekci');
    assert.equal(npc.name, 'Liman Bekçisi');
    assert.equal(npc.notes, 'Yorgun görünüyor.');
    assert.equal(npc.secret, undefined);
    assert.equal(npc.hiddenAgenda, undefined);
    assert.doesNotMatch(JSON.stringify(s), /ASAYIS_MUHBIRI|EKIBI_SATACAK/, 'gizli metin oyunculara giden durumda yok');

    await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Devam' }] });
    assert.match(b.latestInbox().gmNotes.map((n) => `${n.level}:${n.text}`).join('\n'), /uyarı:codexAdd\.npcs "bekci": secret, hiddenAgenda alanı oyunculara gideceği için atıldı/);
  } catch (err) {
    err.message += `\n--- bridge output ---\n${b.output}`;
    throw err;
  } finally {
    await b.stop();
  }
});
