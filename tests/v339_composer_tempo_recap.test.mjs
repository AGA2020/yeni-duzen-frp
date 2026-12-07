import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { baseState, makePlayer, startBridge } from './helpers.mjs';
import {
  parseActionExtras, recordActions, trackScene, tempoHint, recapDraft, recordMoment, buildWritingAid, reviewReply, writingReport
} from '../bridge/writing-aid.mjs';

const ali = makePlayer('p_ali', 'Ali');
const ayse = makePlayer('p_ayse', 'Ayşe');

describe('hamle kutusu: tarz & replik', () => {
  test('tarz ve replik düz metinden ayrıştırılır; bilinmeyen tarz yok sayılır', () => {
    assert.deepEqual(
      parseActionExtras('Telsiz kablosunu kesiyorum. [Tarz: sessiz]\n💬 "Kimse kıpırdamasın!"'),
      { style: 'sessiz', speech: 'Kimse kıpırdamasın!' }
    );
    assert.deepEqual(parseActionExtras('Kapıyı tekmeliyorum [Tarz: Gösterişli]'), { style: 'gösterişli', speech: null });
    assert.deepEqual(parseActionExtras('Koşuyorum [Tarz: uçarak]'), { style: null, speech: null });
    assert.deepEqual(parseActionExtras('Sadece bekliyorum.'), { style: null, speech: null });
    assert.deepEqual(parseActionExtras('💬 “Eğilin!”'), { style: null, speech: 'Eğilin!' });
    assert.deepEqual(parseActionExtras('Kapıya yaslanıp "Sessiz olun!" diye fısıldıyorum.'), { style: null, speech: 'Sessiz olun!' });
  });

  test('tarz/replik kullanımı karneye yazılır', () => {
    const state = { turnNumber: 1, players: { p_ali: ali, p_ayse: ayse } };
    recordActions(state, [
      { playerId: 'p_ali', text: 'Ateş [Tarz: hızlı]\n💬 "Yere yatın!"' },
      { playerId: 'p_ayse', text: 'Bekliyorum' }
    ], 1);
    const r = writingReport(state);
    assert.equal(r.stats.actionsTotal, 2);
    assert.equal(r.rates.actionsWithStylePct, 50);
    assert.equal(r.rates.actionsWithSpeechPct, 50);
    assert.match(r.lines.join('\n'), /%50'sinde tarz/);
  });
});

describe('tempo', () => {
  test('sahne 4 tur ilerlemezse ipucu gelir, 3 turda bir tekrarlanır; sayaç ilerleyince sıfırlanır', () => {
    const state = { turnNumber: 1, scene: { title: 'Kontrol Noktası' }, clocks: [{ id: 'alarm', filled: 0, segments: 4 }], players: {} };
    assert.equal(trackScene(state), true, 'ilk sahne kaydı ilerleme sayılır');
    assert.equal(tempoHint(state, 4), null);
    const hint = tempoHint(state, 5);
    assert.equal(hint.sceneTitle, 'Kontrol Noktası');
    assert.equal(hint.turnsSinceProgress, 4);
    assert.match(hint.hint, /RP, ilişki, bilgi veya oyuncu planı/);
    assert.match(hint.hint, /sahnede kal/);
    assert.match(hint.hint, /Yeni kriz yalnız mevcut nedenlerden/);
    assert.equal(tempoHint(state, 6), null, 'hemen tekrarlanmaz');
    assert.ok(tempoHint(state, 8));

    // Sayaç ilerler → sahne nefes alır
    state.turnNumber = 9;
    state.clocks[0].filled = 1;
    assert.equal(trackScene(state), true);
    assert.equal(tempoHint(state, 12), null);
    assert.ok(tempoHint(state, 13));

    // Yeni sahne → sayaç sıfırdan
    state.turnNumber = 14;
    state.scene = { title: 'Ara Sokak' };
    assert.equal(trackScene(state), true);
    assert.equal(tempoHint(state, 17), null);
  });

  test('tempo uyarısından sonra sahne ilerlerse karnede karşılık bulmuş sayılır', () => {
    const state = { turnNumber: 1, scene: { title: 'Depo' }, clocks: [], players: { p_ali: ali } };
    trackScene(state);
    state.turnNumber = 5;
    const tempo = tempoHint(state, 5);
    assert.ok(tempo);
    buildWritingAid(state, { tempo });
    state.combat = { active: true };
    reviewReply(state, {}, [{ type: 'narration', text: 'Kapı patlıyor, Ali yere kapanıyor.' }], {});
    const { stats } = writingReport(state);
    assert.equal(stats.tempoOffered, 1);
    assert.equal(stats.tempoAnswered, 1);
  });
});

describe('Önceki Bölümde taslağı', () => {
  test('son özetten beri 3+ anı ve 6+ tur → taslak; özet yazılınca sayaç sıfırlanır', () => {
    const state = { turnNumber: 1, players: { p_ali: ali }, scene: {} };
    recordMoment(state, { kind: 'nat20', playerIds: ['p_ali'], text: 'Ali doğal 20 attı' });
    state.turnNumber = 3;
    recordMoment(state, { kind: 'empty_mag', playerIds: ['p_ali'], text: 'Ali\'nin tetiği boşa düştü' });
    assert.equal(recapDraft(state, 7), null, '2 anı yetmez');
    state.turnNumber = 5;
    recordMoment(state, { kind: 'clock_goal', text: 'Hedef tamamlandı: HQ kapısı' });
    assert.equal(recapDraft(state, 5), null, '6 tur geçmeden gelmez');

    const draft = recapDraft(state, 7);
    assert.deepEqual(draft.beats, ['Tur 1 · Ali doğal 20 attı', 'Tur 3 · Ali\'nin tetiği boşa düştü', 'Tur 5 · Hedef tamamlandı: HQ kapısı']);
    assert.equal(draft.sinceTurn, 0);
    assert.match(draft.hint, /recapPatch/);
    assert.equal(recapDraft(state, 8), null, 'hemen tekrarlanmaz');

    // GM özeti yazar → öneri karneye işlenir, eski anılar bir sonraki taslağa girmez
    buildWritingAid(state, { recap: draft });
    state.recap = { turnNumber: 9, summary: 'Özet' };
    reviewReply(state, { recapPatch: { summary: 'Özet' } }, [{ type: 'narration', text: 'Gece çöküyor.' }], {});
    assert.equal(writingReport(state).stats.recapWritten, 1);
    assert.equal(recapDraft(state, 20), null);
  });
});

describe('köprü: tarz/replik, tempo ve taslak tur paketinde', () => {
  test('actions[].style / speech ayrışır; tıkanan sahnede writingAid.tempo gelir', async () => {
    const b = await startBridge({
      state: baseState({ phase: 'playing', turnNumber: 1, scene: { title: 'Kontrol Noktası', coverAvailable: 'half' }, players: { p_ali: ali } })
    });
    try {
      const turn = async (text) => {
        const res = await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text }] });
        assert.equal(res.status, 200);
        return b.latestInbox();
      };

      let pkt = await turn('Kabloyu kesiyorum. [Tarz: sessiz]\n💬 "Sessiz olun."');
      assert.equal(pkt.actions[0].style, 'sessiz');
      assert.equal(pkt.actions[0].speech, 'Sessiz olun.');
      assert.ok(pkt.gmBrief.some((l) => /actions\[\]\.style/.test(l)));
      assert.equal(pkt.writingAid?.tempo, undefined);
      await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Ali kabloyu kesiyor.' }] });

      for (let i = 0; i < 3; i++) {
        pkt = await turn('Bekliyorum');
        assert.equal(pkt.actions[0].style, undefined);
        assert.equal(pkt.writingAid?.tempo, undefined, `tur ${pkt.turnNumber}: henüz tıkanmadı`);
        await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Ali bekliyor.' }] });
      }
      pkt = await turn('Bekliyorum');
      assert.ok(pkt.writingAid?.tempo, 'dördüncü durgun turda tempo uyarısı');
      assert.equal(pkt.writingAid.tempo.sceneTitle, 'Kontrol Noktası');

      // GM sahneyi kapatıp yeni sahneye geçer → karnede karşılık bulur
      await b.gmReply({ scenePatch: { title: 'Ara Sokak', coverAvailable: 'none' }, feedEntries: [{ type: 'narration', text: 'Devriye geliyor; Ali ara sokağa dalıyor.' }] });
      const report = await b.get('/api/writing-stats');
      assert.equal(report.json.stats.tempoOffered, 1);
      assert.equal(report.json.stats.tempoAnswered, 1);
      assert.equal(report.json.stats.actionsWithStyle, 1);
      assert.equal(report.json.stats.actionsWithSpeech, 1);

      // Feed'deki hamle metni işaretleri taşır (arayüz rozete çevirir)
      const s = await b.state();
      assert.ok(s.feed.some((e) => e.type === 'action' && /\[Tarz: sessiz\]/.test(e.text) && /💬 "Sessiz olun."/.test(e.text)));
    } catch (err) {
      err.message += `\n--- bridge output ---\n${b.output}`;
      throw err;
    } finally {
      await b.stop();
    }
  });
});
