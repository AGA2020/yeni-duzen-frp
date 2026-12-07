import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { baseState, makePlayer, startBridge } from './helpers.mjs';
import { prepHint, writingReport } from '../bridge/writing-aid.mjs';

describe('hazırlık defteri ipuçları — saf fonksiyon', () => {
  test('defter yoksa: oluştur (yalnız sahne değişiminde veya tam özetli pakette)', () => {
    const state = { turnNumber: 1, scene: { title: 'Kontrol Noktası' } };
    const h = prepHint(state, { exists: false });
    assert.equal(h.action, 'create');
    assert.match(h.hint, /tam/);
    assert.equal(prepHint(state, { exists: false }), null, 'aynı sahnede tekrar etmez');
    assert.equal(prepHint(state, { exists: false }, { briefFull: true }).action, 'create', 'tam özetli pakette hatırlatılır');
  });

  test('defter varsa: sahne değişince "bak/tazelet", tıkanınca "komplikasyon", tazelenince karneye yazılır', () => {
    const t0 = Date.now() - 10 * 60000;
    const state = { turnNumber: 2, scene: { title: 'Depo' } };
    let h = prepHint(state, { exists: true, mtimeMs: t0 });
    assert.equal(h.action, 'check');
    assert.match(h.hint, /"Depo"/);
    assert.equal(h.ageMinutes, 10);
    assert.equal(prepHint(state, { exists: true, mtimeMs: t0 }), null, 'aynı sahne: sessiz');
    h = prepHint(state, { exists: true, mtimeMs: t0 }, { tempo: { sceneTitle: 'Depo' } });
    assert.equal(h.action, 'complication');
    assert.match(h.hint, /KULLANILDI/);
    assert.match(h.hint, /Yalnız mevcut tetik oluşmuşsa/);
    assert.match(h.hint, /Sakin\/RP sahnesini bölme/);

    // Hazırlık alt ajanı defteri tazeler
    state.scene = { title: 'Çatı' };
    h = prepHint(state, { exists: true, mtimeMs: t0 + 60000 });
    assert.equal(h.action, 'check');
    const { stats } = writingReport(state);
    assert.equal(stats.prepHints, 3);
    assert.equal(stats.prepRefreshes, 1);
    assert.match(writingReport(state).lines.join('\n'), /Hazırlık defteri hatırlatması: 3 · defter tazelendi: 1/);
  });
});

describe('hazırlık defteri — köprü', () => {
  test('ilk pakette "oluştur", defter yazılıp sahne değişince "bak", içerik pakete hiç girmez', async () => {
    const b = await startBridge({
      state: baseState({ phase: 'playing', turnNumber: 1, scene: { title: 'Kontrol Noktası', coverAvailable: 'half' }, players: { p_ali: makePlayer('p_ali', 'Ali') } })
    });
    try {
      const turn = async () => {
        await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'İlerliyorum' }] });
        return b.latestInbox();
      };
      let pkt = await turn();
      assert.equal(pkt.writingAid.prep.action, 'create');
      assert.equal(pkt.writingAid.prep.file, 'campaign/gm_secret/hazirlik.md');
      assert.ok(pkt.gmBrief.some((l) => /Hazırlık defteri/.test(l)));

      // Hazırlık ajanı defteri yazar (sır içerir; köprü okumamalı)
      fs.mkdirSync(path.join(b.dir, 'gm_secret'), { recursive: true });
      fs.writeFileSync(path.join(b.dir, 'gm_secret', 'hazirlik.md'), '# HAZIRLIK DEFTERİ\n- Sahne sırrı: GİZLİ_TÜNEL_KODU_7741\n');
      await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Ali ilerliyor.' }] });

      pkt = await turn();
      assert.equal(pkt.writingAid?.prep, undefined, 'aynı sahnede defter varken sessiz');

      await b.gmReply({ scenePatch: { title: 'Ara Sokak', coverAvailable: 'none' }, feedEntries: [{ type: 'narration', text: 'Ali ara sokağa dalıyor.' }] });
      pkt = await turn();
      assert.equal(pkt.writingAid.prep.action, 'check');
      assert.equal(pkt.writingAid.prep.exists, true);
      assert.match(pkt.writingAid.prep.hint, /"Ara Sokak"/);

      // Defter içeriği ne pakete ne oyuncu durumuna sızar; tarayıcıya sunulmaz
      assert.doesNotMatch(JSON.stringify(pkt), /GİZLİ_TÜNEL_KODU_7741/);
      assert.doesNotMatch(JSON.stringify(await b.state()), /GİZLİ_TÜNEL_KODU_7741/);
      assert.notEqual((await b.rawGet('/media/../gm_secret/hazirlik.md')).status, 200);
    } catch (err) {
      err.message += `\n--- bridge output ---\n${b.output}`;
      throw err;
    } finally {
      await b.stop();
    }
  });

  test('zar sonucu paketlerinde hazırlık ipucu gönderilmez', async () => {
    const b = await startBridge({
      state: baseState({ phase: 'playing', turnNumber: 1, scene: { title: 'Depo', coverAvailable: 'half' }, players: { p_ali: makePlayer('p_ali', 'Ali') } }),
      dice: [12]
    });
    try {
      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Kilidi kırıyorum' }] });
      await b.gmReply({
        scenePatch: { title: 'Depo Ofisi', coverAvailable: 'half' },
        feedEntries: [{ type: 'narration', text: 'Ali kilide eğiliyor.' }],
        pendingRolls: [{ id: 'r1', playerId: 'p_ali', stat: 'agi', dc: 10, reason: 'Kilit' }]
      });
      await b.roll('r1', 'p_ali');
      const pkt = b.latestInbox();
      assert.equal(pkt.eventType, 'roll_result');
      assert.equal(pkt.writingAid?.prep, undefined);
    } catch (err) {
      err.message += `\n--- bridge output ---\n${b.output}`;
      throw err;
    } finally {
      await b.stop();
    }
  });
});
