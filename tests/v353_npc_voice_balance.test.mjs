import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { baseState, makePlayer, startBridge } from './helpers.mjs';
import { npcKey, rememberNpcLines, npcVoices, recordRoll, balanceSummary, balanceHint, writingReport } from '../bridge/writing-aid.mjs';

describe('NPC ses hafızası', () => {
  test('aynı NPC farklı yazımlarla tek kişi sayılır; son 3 replik saklanır', () => {
    assert.equal(npcKey('MAREK (SÜRÜCÜ)'), npcKey('Marek'));
    assert.equal(npcKey('  chairman  solberg (YAYIN) '), npcKey('CHAIRMAN SOLBERG'));
    assert.equal(npcKey('TARIK'), npcKey('Tarik'));
    assert.equal(npcKey('Tarık'), npcKey('TARİK'));
    const state = { turnNumber: 2 };
    rememberNpcLines(state, [
      { type: 'npc', speaker: 'MAREK (SÜRÜCÜ)', text: 'Eğilin lan!' },
      { type: 'narration', speaker: 'SAHNE', text: 'Yağmur.' },
      { type: 'broadcast', speaker: 'CHAIRMAN SOLBERG (YAYIN)', text: 'Düzen sizi korur.' }
    ], 2);
    rememberNpcLines(state, [{ type: 'npc', speaker: 'Marek', text: 'Kaşkafa, mermi ağaçta yetişmiyor.' }], 3);
    rememberNpcLines(state, [{ type: 'npc', speaker: 'Marek', text: 'Kemerleri bağlayın.' }], 4);
    rememberNpcLines(state, [{ type: 'npc', speaker: 'Marek', text: 'Sustum.' }], 5);
    const v = npcVoices(state, 5);
    assert.equal(v[0].speaker, 'MAREK (SÜRÜCÜ)', 'ilk görülen yazım korunur');
    assert.deepEqual(v[0].lines, ['Kaşkafa, mermi ağaçta yetişmiyor.', 'Kemerleri bağlayın.', 'Sustum.']);
    assert.equal(v[1].speaker, 'CHAIRMAN SOLBERG (YAYIN)');
    assert.deepEqual(npcVoices(state, 12).map((x) => x.speaker), [], '6 turdan uzun süre konuşmayan NPC pakete girmez');
  });
});

describe('zorluk dengesi', () => {
  test('ikna ve kırılma zarları sayılmaz; 8+ zarda kolay/zor uyarısı, 5 turda bir', () => {
    const state = { turnNumber: 10 };
    recordRoll(state, { dc: 12, success: true, contested: true });
    recordRoll(state, { dc: 12, success: false, kind: 'breaking' });
    assert.equal(balanceSummary(state), null);
    for (let i = 0; i < 7; i++) recordRoll(state, { dc: 10, success: true, natural: 12 });
    assert.equal(balanceHint(state, 10), null, '8 zardan az: sessiz');
    recordRoll(state, { dc: 12, success: true, natural: 15 });
    const h = balanceHint(state, 10);
    assert.equal(h.level, 'easy');
    assert.equal(h.successRate, 100);
    assert.equal(h.avgDc, 10.3);
    assert.match(h.hint, /Aynı engel ve koşullar/);
    assert.equal(balanceHint(state, 12), null, 'hemen tekrarlanmaz');
    for (let i = 0; i < 12; i++) recordRoll(state, { dc: 16, success: false, natural: 5 });
    const hard = balanceHint(state, 15);
    assert.equal(hard.level, 'hard');
    assert.match(hard.hint, /hem zarda hem DC'de/);
    assert.match(writingReport(state).lines.join('\n'), /Zar dengesi: son 12 zarın %0'ı başarılı, ortalama zorluk 16 · GM'e 2 denge uyarısı verildi/);
  });

  test('dengeli masada uyarı yok', () => {
    const state = { turnNumber: 4 };
    // Sonuçlar uyarı aralığına girmiyor ve DC’ler birkaç kademeye yayılmış.
    for (let i = 0; i < 12; i++) recordRoll(state, { dc: [10, 13, 16][i % 3], success: i % 3 !== 2 });
    assert.equal(balanceHint(state, 4), null);
    assert.equal(balanceSummary(state).successRate, 67);
  });
});

describe('köprü: npcVoices ve balance tur paketinde', () => {
  test('konuşan NPC\'ler sonraki oyuncu paketinde; çok kolay zarlar denge uyarısı doğurur', async () => {
    const ali = makePlayer('p_ali', 'Ali');
    const b = await startBridge({ state: baseState({ phase: 'playing', turnNumber: 1, players: { p_ali: ali } }), dice: Array(10).fill(18) });
    try {
      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Konuşuyorum' }] });
      await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Ali Marek\'e dönüyor.' }, { type: 'npc', speaker: 'MAREK (SÜRÜCÜ)', text: 'Ne bakıyorsun lan, sür şunu!' }] });
      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Gülüyorum' }] });
      let pkt = b.latestInbox();
      assert.deepEqual(pkt.writingAid.continuity.recent.at(-1), {
        type: 'npc', speaker: 'MAREK (SÜRÜCÜ)', turn: 2, text: 'Ne bakıyorsun lan, sür şunu!'
      });
      assert.equal(pkt.writingAid.npcVoices, undefined);
      assert.ok(pkt.gmBrief.length === 1 || pkt.gmBrief.some((l) => /npcVoices/.test(l)));

      // 8 kolay zar (doğal 18, zorluk 8) → masa fazla rahat
      for (let i = 0; i < 8; i++) {
        await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Ali deniyor.' }], pendingRolls: [{ id: `r${i}`, playerId: 'p_ali', stat: 'agi', dc: 8, reason: 'Kolay iş' }] });
        await b.roll(`r${i}`, 'p_ali');
        await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Ali başarıyor.' }] });
        await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Devam' }] });
      }
      pkt = b.latestInbox();
      assert.equal(pkt.writingAid.balance.level, 'easy');
      assert.equal(pkt.writingAid.balance.successRate, 100);
      const report = (await b.get('/api/writing-stats')).json;
      assert.equal(report.balance.rolls, 8);
      assert.match(report.lines.join('\n'), /Zar dengesi/);
    } catch (err) {
      err.message += `\n--- bridge output ---\n${b.output}`;
      throw err;
    } finally {
      await b.stop();
    }
  });
});

describe('yazım hafızası kopmaz (regresyon)', () => {
  test('köprüde aynı kalıpla açılan anlatı artık gerçekten yakalanır', async () => {
    const ali = makePlayer('p_ali', 'Ali');
    const b = await startBridge({ state: baseState({ phase: 'playing', turnNumber: 1, players: { p_ali: ali } }) });
    try {
      const opening = 'Yağmur camlara vuruyor ve sokak lambası titriyor.';
      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Bekliyorum' }] });
      await b.gmReply({ feedEntries: [{ type: 'narration', text: `${opening} Ali bekliyor.` }] });
      assert.equal(b.diskState().writingMemory.openings.length, 1, 'açılış hafızaya yazıldı');
      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Yine bekliyorum' }] });
      await b.gmReply({ feedEntries: [{ type: 'narration', text: `${opening} Ali yine bekliyor.` }] });
      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Hâlâ bekliyorum' }] });
      assert.match(b.latestInbox().gmNotes.map((n) => n.text).join('\n'), /aynı kalıpla açıldı/);
      assert.equal(b.diskState().writingMemory.stats.repeatOpening, 1);
    } catch (err) {
      err.message += `\n--- bridge output ---\n${b.output}`;
      throw err;
    } finally {
      await b.stop();
    }
  });

  test('hazırlık defterinin güncellenme zamanı sayaç artışından sonra da kalır', async () => {
    const { prepHint } = await import('../bridge/writing-aid.mjs');
    const state = { turnNumber: 3, scene: { title: 'Depo' } };
    prepHint(state, { exists: true, mtimeMs: 1000 });
    state.scene = { title: 'Çatı' };
    prepHint(state, { exists: true, mtimeMs: 2000 }); // tazelendi → bumpStat
    assert.equal(state.writingMemory.prep.lastMtime, 2000);
    assert.equal(state.writingMemory.prep.hintedScene, 'Çatı');
    prepHint(state, { exists: true, mtimeMs: 2000 });
    assert.equal(state.writingMemory.stats.prepRefreshes, 1, 'aynı dosya iki kez sayılmaz');
  });
});

test('yüzde ekleri Türkçe okunuşa göre', async () => {
  const { percentTr } = await import('../bridge/writing-aid.mjs');
  assert.deepEqual([0, 1, 2, 3, 6, 9, 10, 40, 50, 60, 70, 90, 100, 25].map((n) => percentTr(n)),
    ["%0'ı", "%1'i", "%2'si", "%3'ü", "%6'sı", "%9'u", "%10'u", "%40'ı", "%50'si", "%60'ı", "%70'i", "%90'ı", "%100'ü", "%25'i"]);
  assert.deepEqual([50, 10, 0, 100].map((n) => percentTr(n, true)), ["%50'sinde", "%10'unda", "%0'ında", "%100'ünde"]);
});
