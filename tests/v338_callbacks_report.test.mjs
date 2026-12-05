import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { baseState, makePlayer, startBridge, GEAR } from './helpers.mjs';
import { recordMoment, pickCallbacks, writingReport, reviewReply, buildWritingAid } from '../bridge/writing-aid.mjs';

const ali = makePlayer('p_ali', 'Ali', { callsign: 'Kartal', inventory: [GEAR.ak47()] });
const ayse = makePlayer('p_ayse', 'Ayşe');

describe('anı bankası — saf fonksiyonlar', () => {
  test('anı kaydı: aynı tur/tür/metin tekrar eklenmez, bilinmeyen tür reddedilir', () => {
    const state = { turnNumber: 2, players: { p_ali: ali } };
    assert.ok(recordMoment(state, { kind: 'nat1', playerIds: ['p_ali'], text: 'Ali doğal 1 attı' }));
    assert.equal(recordMoment(state, { kind: 'nat1', playerIds: ['p_ali'], text: 'Ali doğal 1 attı' }), null);
    assert.equal(recordMoment(state, { kind: 'bilinmeyen', text: 'x' }), null);
    assert.equal(recordMoment(state, { kind: 'nat20', text: '  ' }), null);
    assert.equal(state.writingMemory.moments.length, 1);
    assert.equal(state.writingMemory.moments[0].tone, 'komik/acı');
    assert.equal(state.writingMemory.stats.moments, 1);
  });

  test('geri çağırma: en az 3 tur eski, az önerilen ve ağır anılar önce; kullanılan anı bir daha gelmez', () => {
    const state = { turnNumber: 1, players: { p_ali: ali, p_ayse: ayse } };
    recordMoment(state, { kind: 'clock_goal', text: 'Hedef tamamlandı: Kapı' });
    recordMoment(state, { kind: 'nat1', playerIds: ['p_ali'], text: 'Ali doğal 1 attı' });
    state.turnNumber = 3;
    recordMoment(state, { kind: 'death', playerIds: ['p_ayse'], text: 'Ayşe düştü' });

    assert.deepEqual(pickCallbacks(state, 3), [], '3 turdan yeni anı önerilmez');

    // v4.61: tur başına tek öneri, en erken 3 turda bir
    let picked = pickCallbacks(state, 4);
    assert.deepEqual(picked.map((c) => c.text), ['Ali doğal 1 attı'], 'ağır anı önce, tek öneri');
    assert.deepEqual(picked[0].players, ['Ali']);
    assert.equal(picked[0].turnsAgo, 3);
    assert.deepEqual(pickCallbacks(state, 5), [], 'son öneriden 3 tur geçmeden yeni öneri yok');

    picked = pickCallbacks(state, 7);
    assert.equal(picked[0].text, 'Ayşe düştü', 'hiç önerilmemiş anı öne geçer');

    // GM anıyı kullandığını bildirir → karneye yazılır, anı emekliye ayrılır
    const nat1 = state.writingMemory.moments.find((m) => m.kind === 'nat1');
    buildWritingAid(state, { callbacks: [{ id: nat1.id }] });
    reviewReply(state, { usedCallbacks: [nat1.id] }, [{ type: 'narration', text: 'Ali yine tetiği düşünüyor.' }], {});
    assert.equal(state.writingMemory.stats.callbacksAnswered, 1);
    for (let t = 10; t < 30; t += 3) {
      assert.ok(!pickCallbacks(state, t).some((c) => c.id === nat1.id));
    }
  });

  test('v4.61 anı önerisi: hamle yapanın anısı öne geçer, çatışmada yok, iki kez kullanılmayan emekli olur', () => {
    const state = { turnNumber: 1, players: { p_ali: ali, p_ayse: ayse } };
    recordMoment(state, { kind: 'death', playerIds: ['p_ayse'], text: 'Ayşe düştü' });
    recordMoment(state, { kind: 'empty_mag', playerIds: ['p_ali'], text: 'Ali’nin şarjörü boşaldı' });
    assert.equal(pickCallbacks(state, 5, undefined, { actorIds: ['p_ali'] })[0].text, 'Ali’nin şarjörü boşaldı', 'bu tur Ali oynuyor');
    state.combat = { active: true };
    assert.deepEqual(pickCallbacks(state, 9, undefined, { actorIds: ['p_ali'] }), [], 'çatışmada anı önerilmez');
    state.combat = { active: false };
    assert.equal(pickCallbacks(state, 9)[0].text, 'Ayşe düştü');
    assert.equal(pickCallbacks(state, 12)[0].text, 'Ayşe düştü', 'eşit öneride ağır anı önce');
    assert.equal(pickCallbacks(state, 15)[0].text, 'Ali’nin şarjörü boşaldı');
    assert.deepEqual(pickCallbacks(state, 18), [], 'ikişer kez önerilip kullanılmayanlar emekli');
  });

  test('yazım karnesi: oranlar ve okunabilir satırlar', () => {
    const state = { turnNumber: 5, players: { p_ali: ali, p_ayse: ayse } };
    const report0 = writingReport(state);
    assert.equal(report0.rates.addressedPct, null);
    assert.equal(report0.stats.gmReplies, 0);

    reviewReply(state, {}, [{ type: 'narration', text: 'Ali barikata koşuyor.' }], {
      eventType: 'player_turn',
      actions: [{ playerId: 'p_ali', text: 'Koşuyorum' }, { playerId: 'p_ayse', text: 'Bekliyorum' }]
    });
    const r = writingReport(state);
    assert.equal(r.stats.gmReplies, 1);
    assert.equal(r.stats.actionsReviewed, 2);
    assert.equal(r.stats.unaddressed, 1);
    assert.equal(r.rates.addressedPct, 50);
    assert.equal(r.rates.styleNotesPerReply, 1);
    assert.match(r.lines.join('\n'), /%50'si anlatıda karşılık buldu/);
  });

  test('sessiz oyuncu ve alışkanlık önerilerinin karşılığı ölçülür', () => {
    const state = { turnNumber: 6, players: { p_ali: ali, p_ayse: ayse }, writingMemory: { lastMentionedTurn: { p_ali: 5, p_ayse: 1 } } };
    const aid = buildWritingAid(state, { habits: [{ playerId: 'p_ali' }] });
    assert.deepEqual(aid.quietPlayers.map((q) => q.playerId), ['p_ayse']);
    reviewReply(state, {}, [
      { type: 'narration', text: 'Ayşe telsizi kulağına bastırıyor.' },
      { type: 'npc', speaker: 'MAREK', text: 'Kartal, mermi ağaçta yetişmiyor!' }
    ], {});
    const { stats } = writingReport(state);
    assert.equal(stats.quietOffered, 1);
    assert.equal(stats.quietAnswered, 1);
    assert.equal(stats.habitsOffered, 1);
    assert.equal(stats.habitsAnswered, 1);
  });
});

describe('anı bankası & karne — köprü', () => {
  test('doğal 1 anısı 3 tur sonra writingAid.callbacks ile gelir; usedCallbacks ve karne uç noktası', async () => {
    const b = await startBridge({
      state: baseState({ phase: 'playing', turnNumber: 1, players: { p_ali: ali, p_ayse: ayse } }),
      dice: [1]
    });
    try {
      const turn = async () => {
        const res = await b.post('/api/turn', {
          eventType: 'player_turn',
          actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Etrafa bakıyorum' }, { playerId: 'p_ayse', playerName: 'Ayşe', text: 'Telsizi dinliyorum' }]
        });
        assert.equal(res.status, 200);
        return b.latestInbox();
      };

      await turn();
      await b.gmReply({
        feedEntries: [{ type: 'narration', text: 'Ali ve Ayşe dronu görüyor.' }],
        pendingRolls: [{ id: 'r1', playerId: 'p_ali', stat: 'aim', dc: 12, reason: 'Drona ateş', weaponId: 'ak47' }]
      });
      const rolled = await b.roll('r1', 'p_ali');
      assert.equal(rolled.json.roll.natural, 1);
      let s = b.diskState();
      assert.equal(s.writingMemory.moments.length, 1);
      assert.equal(s.writingMemory.moments[0].kind, 'nat1');
      const momentId = s.writingMemory.moments[0].id;
      await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Ali\'nin mermisi duvara gömülüyor; Ayşe eğiliyor.' }] });

      // Tur 2 ve 3: anı henüz taze
      let pkt = await turn();
      assert.equal(pkt.writingAid?.callbacks, undefined);
      await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Ali ve Ayşe ilerliyor.' }] });
      pkt = await turn();
      assert.equal(pkt.writingAid?.callbacks, undefined);
      await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Ali ve Ayşe köşeyi dönüyor.' }] });

      // Tur 4: anı geri çağrılır
      pkt = await turn();
      assert.equal(pkt.writingAid.callbacks.length, 1);
      assert.equal(pkt.writingAid.callbacks[0].id, momentId);
      assert.match(pkt.writingAid.callbacks[0].text, /doğal 1/);
      assert.equal(pkt.briefMode, 'short');
      assert.match(pkt.gmBrief.join('\n'), /check-reply/);
      await b.gmReply({
        usedCallbacks: [momentId],
        feedEntries: [
          { type: 'narration', text: 'Ali ve Ayşe minibüse biniyor.' },
          { type: 'npc', speaker: 'MAREK', text: 'Ali, bu sefer duvarı değil düşmanı vur.' }
        ]
      });

      // Karne: yalnız host görebilir
      assert.equal((await b.rawGet('/api/writing-stats')).status, 401);
      const report = await b.get('/api/writing-stats');
      assert.equal(report.status, 200);
      assert.equal(report.json.stats.callbacksOffered, 1);
      assert.equal(report.json.stats.callbacksAnswered, 1);
      assert.equal(report.json.rates.callbacksAnsweredPct, 100);
      assert.equal(report.json.momentCount, 1);
      assert.ok(report.json.lines.length >= 2);

      // Kullanılan anı tekrar önerilmez
      pkt = await turn();
      assert.equal(pkt.writingAid?.callbacks, undefined);
    } catch (err) {
      err.message += `\n--- bridge output ---\n${b.output}`;
      throw err;
    } finally {
      await b.stop();
    }
  });

  test('plan sızıntısı reddi karneye yazılır', async () => {
    const b = await startBridge({
      state: baseState({ phase: 'playing', turnNumber: 1, players: { p_ali: ali } })
    });
    try {
      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'İlerliyorum' }] });
      await b.gmReply({ feedEntries: [{ type: 'narration', text: '<plan>pusu</plan>' }] });
      const report = await b.get('/api/writing-stats');
      assert.equal(report.json.stats.planLeak, 1);
      assert.match(report.json.lines.join('\n'), /Plan sızıntısı reddi: 1/);
    } catch (err) {
      err.message += `\n--- bridge output ---\n${b.output}`;
      throw err;
    } finally {
      await b.stop();
    }
  });
});
