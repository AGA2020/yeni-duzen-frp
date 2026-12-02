import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { baseState, makePlayer, startBridge } from './helpers.mjs';
import {
  classifyAction, mentionsPlayer, recordActions, detectHabits, buildWritingAid, reviewReply, findPlanLeak
} from '../bridge/writing-aid.mjs';

const ali = makePlayer('p_ali', 'Ali Kaya', { callsign: 'Kartal' });
const ayse = makePlayer('p_ayse', 'Ayşe');

describe('yazım yardımı — saf fonksiyonlar', () => {
  test('hamle türleri Türkçe eklerle tanınır', () => {
    assert.deepEqual(classifyAction('Drona ATEŞ ediyorum!'), ['shooting']);
    assert.deepEqual(classifyAction('Tetiğe asılıp koridoru tarıyorum'), ['shooting']);
    assert.ok(classifyAction('Nöbetçiyi ikna etmeye çalışıyorum').includes('talking'));
    assert.deepEqual(classifyAction('Kapıyı açıyorum'), []);
  });

  test('ad, ilk ad ve kod adı kesme ekleriyle bulunur; başka kelimenin içinde bulunmaz', () => {
    assert.ok(mentionsPlayer("Ali'nin elleri titriyor.", ali));
    assert.ok(mentionsPlayer('Marek: "Kartal, yine mi?"', ali));
    assert.ok(mentionsPlayer('Ali Kaya barikata koşuyor.', ali));
    assert.ok(!mentionsPlayer('Alize rüzgârı esiyor.', ali));
    assert.ok(!mentionsPlayer('', ali));
  });

  test('alışkanlık: 4 hamlenin 3\'ü aynı türse bulunur, sonra bekleme süresine girer', () => {
    const state = { turnNumber: 3, players: { p_ali: ali } };
    recordActions(state, [{ playerId: 'p_ali', text: 'Ateş ediyorum' }], 1);
    recordActions(state, [{ playerId: 'p_ali', text: 'Kapıyı tekmeliyorum' }], 2);
    assert.deepEqual(detectHabits(state, 2), []);
    recordActions(state, [{ playerId: 'p_ali', text: 'Yine ateş!' }], 3);
    recordActions(state, [{ playerId: 'p_ali', text: 'Tetiğe asılıyorum' }], 4);
    const habits = detectHabits(state, 4);
    assert.equal(habits.length, 1);
    assert.equal(habits[0].playerId, 'p_ali');
    assert.equal(habits[0].habit, 'ateş etmek');
    assert.equal(habits[0].count, 3);
    // Aynı alışkanlık hemen sonraki turlarda tekrar önerilmez
    recordActions(state, [{ playerId: 'p_ali', text: 'Ateş ediyorum' }], 5);
    assert.deepEqual(detectHabits(state, 5), []);
    recordActions(state, [{ playerId: 'p_ali', text: 'Ateş ediyorum' }], 8);
    assert.equal(detectHabits(state, 8).length, 1);
  });

  test('kelimesi kelimesine tekrar ayrıca yakalanır; ölü/AFK oyuncu atlanır', () => {
    const state = { players: { p_ali: ali, p_ayse: { ...ayse, afk: true } } };
    recordActions(state, [{ playerId: 'p_ali', text: 'Bekliyorum.' }, { playerId: 'p_ayse', text: 'Ateş' }], 1);
    recordActions(state, [{ playerId: 'p_ali', text: 'bekliyorum.' }, { playerId: 'p_ayse', text: 'Ateş' }], 2);
    const habits = detectHabits(state, 2);
    assert.deepEqual(habits.map((h) => h.playerId), ['p_ali']);
    assert.match(habits[0].habit, /kelimesi kelimesine/);
  });

  test('plan sızıntısı yakalanır, NPC\'nin "Plan şu" demesi serbesttir', () => {
    assert.match(findPlanLeak({ feedEntries: [{ text: 'PLAN: 1) Ali vurulur 2) Marek kaçar' }] }), /plan/);
    assert.match(findPlanLeak({ feedEntries: [{ text: '<plan>gizli</plan> Yağmur yağıyor.' }] }), /plan/);
    assert.match(findPlanLeak({ scenePatch: { summary: '## Plan\n- komplikasyon' } }), /scenePatch/);
    assert.match(findPlanLeak({ whispers: [{ playerId: 'p_ali', text: '[GM NOT] bunu sonra aç' }] }), /whispers/);
    assert.equal(findPlanLeak({ feedEntries: [{ type: 'npc', text: 'Plan şu: arka kapıdan gireceğiz.' }] }), null);
    assert.equal(findPlanLeak({}), null);
  });

  test('cevap denetimi: karşılıksız hamle, NPC repliğinde tasvir, tekrar açılış, uzunluk', () => {
    const state = { turnNumber: 2, players: { p_ali: ali, p_ayse: ayse }, writingMemory: { openings: ['Yağmur camlara vuruyor ve sokak'] } };
    const entries = [
      { type: 'narration', text: 'Yağmur camlara vuruyor ve sokak lambası titriyor. Ali barikata ulaşıyor.' },
      { type: 'npc', speaker: 'MAREK', text: '*sigarasını yakıyor* Kaşkafa, mermi ağaçta yetişmiyor!' }
    ];
    const notes = reviewReply(state, {}, entries, {
      eventType: 'player_turn',
      actions: [{ playerId: 'p_ali', text: 'Koşuyorum' }, { playerId: 'p_ayse', text: 'Telsizi dinliyorum' }]
    });
    const text = notes.map((n) => n.text).join('\n');
    assert.ok(notes.every((n) => n.level === 'üslup'));
    assert.match(text, /Ayşe hamlesinin/);
    assert.doesNotMatch(text, /Ali Kaya hamlesinin/);
    assert.match(text, /MAREK/);
    assert.match(text, /aynı kalıpla/);
    assert.equal(state.writingMemory.lastMentionedTurn.p_ali, 2);
    assert.equal(state.writingMemory.lastMentionedTurn.p_ayse, undefined);

    // Zar istenen veya yamalanan oyuncu karşılık almış sayılır
    const state2 = { turnNumber: 3, players: { p_ayse: ayse } };
    const notes2 = reviewReply(state2, { pendingRolls: [{ playerId: 'p_ayse' }] }, [{ type: 'narration', text: 'x'.repeat(2700) }], {
      eventType: 'player_turn', actions: [{ playerId: 'p_ayse', text: 'Dinliyorum' }]
    });
    assert.deepEqual(notes2.map((n) => /karakter;/.test(n.text)), [true]);
    assert.equal(state2.writingMemory.lastMentionedTurn.p_ayse, 3);
  });

  test('sessiz oyuncular: 2 GM turu boyunca adı geçmeyen, yaşayan ve AFK olmayan', () => {
    const state = {
      turnNumber: 4,
      players: { p_ali: ali, p_ayse: ayse, p_x: makePlayer('p_x', 'Xa', { afk: true }) },
      writingMemory: { lastMentionedTurn: { p_ali: 3, p_ayse: 1 } }
    };
    const aid = buildWritingAid(state);
    assert.deepEqual(aid.quietPlayers, [{ playerId: 'p_ayse', name: 'Ayşe', turnsSinceMentioned: 3 }]);
    assert.match(aid.reminder, /ASLA outbox/);
  });
});

describe('yazım yardımı — köprü', () => {
  test('tekrar eden hamle tur paketine writingAid.habits olarak gelir; üslup notları sonraki pakete düşer', async () => {
    const b = await startBridge({
      state: baseState({ phase: 'playing', turnNumber: 1, players: { p_ali: ali, p_ayse: ayse } })
    });
    try {
      const turn = async (aliText, ayseText) => {
        const res = await b.post('/api/turn', {
          eventType: 'player_turn',
          actions: [
            { playerId: 'p_ali', playerName: 'Ali Kaya', text: aliText },
            { playerId: 'p_ayse', playerName: 'Ayşe', text: ayseText }
          ]
        });
        assert.equal(res.status, 200);
        return b.latestInbox();
      };

      let pkt = await turn('Drona ateş ediyorum', 'Telsizi dinliyorum');
      assert.equal(pkt.writingAid?.habits, undefined, 'boş writingAid alanları gönderilmez');
      assert.ok(pkt.gmBrief.some((l) => /PLANLA/.test(l)));
      // Ayşe'nin hamlesi karşılıksız kalıyor
      await b.gmReply({ feedEntries: [{ type: 'narration', speaker: 'SAHNE', text: 'Ali tetiğe asılıyor, dron kıvılcımlar saçıyor.' }] });

      pkt = await turn('Yine ateş!', 'Kapıyı kolluyorum');
      assert.match(pkt.gmNotes.map((n) => `${n.level}:${n.text}`).join('\n'), /üslup:Ayşe hamlesinin/);
      await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Ali ve Ayşe siperde.' }] });

      pkt = await turn('Şarjörü boşaltıyorum', 'Bekliyorum');
      assert.equal(pkt.writingAid.habits.length, 1);
      assert.equal(pkt.writingAid.habits[0].playerId, 'p_ali');
      assert.equal(pkt.writingAid.habits[0].habit, 'ateş etmek');
      assert.equal(pkt.gmNotes.length, 0);

      assert.equal(b.diskState().writingMemory.actionHistory.p_ali.length, 3);
      assert.equal((await b.state()).writingMemory, undefined, 'GM hafızası tarayıcıya/P2P\'ye gitmez');
    } catch (err) {
      err.message += `\n--- bridge output ---\n${b.output}`;
      throw err;
    } finally {
      await b.stop();
    }
  });

  test('plan sızdıran cevap bütünüyle reddedilir ve tur hata notuyla yeniden gönderilir', async () => {
    const b = await startBridge({
      state: baseState({ phase: 'playing', turnNumber: 1, players: { p_ali: ali } })
    });
    try {
      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'İlerliyorum' }] });
      let s = await b.gmReply({
        feedEntries: [{ type: 'narration', text: 'PLAN: Ali pusuya düşecek.\nSokak sessiz.' }]
      });
      assert.equal(s.phase, 'gm_thinking');
      assert.equal(s.turnNumber, 1);
      assert.doesNotMatch(JSON.stringify(s.feed), /pusuya/);
      const pkt = b.latestInbox();
      assert.ok(pkt.rejectedReply);
      assert.match(pkt.gmNotes.map((n) => `${n.level}:${n.text}`).join('\n'), /hata:.*plan/);

      // Plan alanı outbox'ta yok sayılır ve GM bilgilendirilir
      s = await b.gmReply({ plan: 'Ali pusuya düşecek', feedEntries: [{ type: 'narration', text: 'Ali köşeyi dönüyor.' }] });
      assert.equal(s.phase, 'playing');
      assert.doesNotMatch(JSON.stringify(s), /pusuya/);
      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Bekliyorum' }] });
      assert.match(b.latestInbox().gmNotes.map((n) => `${n.level}:${n.text}`).join('\n'), /bilgi:.*plan alanı yok sayıldı/);
    } catch (err) {
      err.message += `\n--- bridge output ---\n${b.output}`;
      throw err;
    } finally {
      await b.stop();
    }
  });
});
