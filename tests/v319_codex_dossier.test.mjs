import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { startBridge, baseState, makePlayer } from './helpers.mjs';

describe('v3.19 kademeli NPC geçmiş dosyaları (Codex)', () => {
  test('Turn 0 sıfırlamada Solberg kamuya açık bilgiler + gizli slotlarla gelir', async () => {
    const b = await startBridge({ state: baseState({ turnNumber: 2, phase: 'playing' }) });
    try {
      const reset = await b.post('/api/saves/reset', {});
      assert.equal(reset.status, 200);
      const solberg = (reset.json.state.codex?.npcs || []).find((n) => n.id === 'solberg');
      assert.ok(solberg, 'Solberg Turn 0 dosyasında bulunmalı');
      assert.ok(Array.isArray(solberg.facts) && solberg.facts.length >= 2, 'Solberg kamuya açık geçmiş maddeleriyle başlamalı');
      assert.ok(solberg.facts.every((f) => f.public === true));
      assert.equal(solberg.unknownSlots, 2);
    } finally {
      await b.stop();
    }
  });

  test('codexAdd.npcs mevcut kayıtları silmeden factsAdd birleştirir, unknownSlots düşürür ve lastCodexUnlock yazar', async () => {
    const b = await startBridge({
      state: baseState({
        turnNumber: 1,
        phase: 'playing',
        players: { p_ali: makePlayer('p_ali', 'Ali') },
        codex: {
          npcs: [
            {
              id: 'marek',
              name: 'Marek',
              role: 'Direniş Sürücüsü',
              notes: 'Az konuşan direniş şoförü.',
              facts: [],
              unknownSlots: 2
            }
          ],
          intel: []
        }
      })
    });
    try {
      // Turn 2: unlock first past fact -> unknownSlots 2 -> 1
      await b.gmReply({
        turnNumber: 2,
        phase: 'playing',
        codexAdd: {
          npcs: [
            {
              id: 'marek',
              factsAdd: [
                { id: 'm_1', label: 'Eski Dünya', text: 'İşgalden önce belediye tünel bakımında çalışıyordu.' }
              ]
            }
          ]
        },
        feedEntries: [{ type: 'narration', text: 'Marek geçmişinden bir parça anlattı.' }]
      });

      const st2 = await b.state();
      const m2 = st2.codex.npcs.find((n) => n.id === 'marek');
      assert.equal(m2.facts.length, 1);
      assert.equal(m2.facts[0].turn, 2);
      assert.equal(m2.facts[0].public, false);
      assert.equal(m2.unknownSlots, 1, 'Yeni gizli bilgi açılınca unknownSlots otomatik 1 azalmalı');
      assert.ok(st2.lastCodexUnlock?.names.includes('Marek'));
      assert.equal(m2.factsAdd, undefined, 'Geçici factsAdd alanı kaydedilmemeli');

      // Turn 3: unlock second fact + send duplicate of m_1 -> deduplicated, preserves m_1, unknownSlots 1 -> 0
      await b.gmReply({
        turnNumber: 3,
        phase: 'playing',
        codexAdd: {
          npcs: [
            {
              id: 'marek',
              factsAdd: [
                { id: 'm_1', label: 'Eski Dünya', text: 'İşgalden önce belediye tünel bakımında çalışıyordu.' },
                { id: 'm_2', label: 'Bağlantı', text: 'Elena ile beş yıl önce viyadük tahliyesinde tanıştı.' }
              ]
            }
          ]
        },
        feedEntries: [{ type: 'narration', text: 'İkinci detay da ortaya çıktı.' }]
      });

      const st3 = await b.state();
      const m3 = st3.codex.npcs.find((n) => n.id === 'marek');
      assert.equal(m3.facts.length, 2, 'Eski kayıt korunmalı ve aynı id tekrarlanmamalı');
      assert.equal(m3.unknownSlots, 0, 'İkinci bilgi açılınca unknownSlots 0 olmalı');
    } finally {
      await b.stop();
    }
  });
});
