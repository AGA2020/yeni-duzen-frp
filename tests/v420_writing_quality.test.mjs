import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makePlayer } from './helpers.mjs';
import { reviewReply, writingReport } from '../bridge/writing-aid.mjs';
import { checkReply } from '../bridge/reply-check.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ali = makePlayer('p_ali', 'Ali');

describe('v4.20 anti-kalıp üslup denetçisi', () => {
  test('duvar paragraf (>600 karakter tek narration bloğu) yakalanır; bölünmüş kısa bloklar temiz geçer', () => {
    const longPara = 'Ali yağmurlu sokakta ilerliyor. '.repeat(22).trim();
    assert.ok(longPara.length > 600);
    const state1 = { turnNumber: 2, players: { p_ali: ali } };
    const notes1 = reviewReply(state1, {}, [{ type: 'narration', text: longPara }], {});
    assert.ok(notes1.some((n) => n.kind === 'wallParagraph'), 'tek duvar paragraf uyarılmalı');
    assert.equal(writingReport(state1).stats.wallParagraph, 1);

    const state2 = { turnNumber: 2, players: { p_ali: ali } };
    const splitA = 'Ali yağmurlu sokakta ilerliyor. '.repeat(11).trim();
    const splitB = 'Karşı kaldırımda eski bir kepenk gıcırdıyor. '.repeat(9).trim();
    const notes2 = reviewReply(state2, {}, [
      { type: 'narration', text: splitA },
      { type: 'narration', text: splitB }
    ], {});
    assert.ok(!notes2.some((n) => n.kind === 'wallParagraph'), 'iki kısa blok temiz geçmeli');
  });

  test('zar öncesi uzun anlatı (çift anlatım riski) yakalanır; 2-3 cümlelik kısa çerçeve temiz geçer', () => {
    const state1 = { turnNumber: 3, players: { p_ali: ali } };
    const longPreRoll = [
      { type: 'narration', text: 'Ali kapıya yaklaşıp kilidi uzun uzun inceliyor. '.repeat(10).trim() },
      { type: 'narration', text: 'Dışarıda devriyenin adım sesleri yankılanıyor. '.repeat(10).trim() }
    ];
    const notes1 = reviewReply(state1, { pendingRolls: [{ id: 'r1', playerId: 'p_ali' }] }, longPreRoll, {});
    assert.ok(notes1.some((n) => n.kind === 'preRollLong'));

    const state2 = { turnNumber: 3, players: { p_ali: ali } };
    const shortPreRoll = [{ type: 'narration', text: 'Ali kilide eğiliyor. Köşeden bot sesleri yaklaşıyor.' }];
    const notes2 = reviewReply(state2, { pendingRolls: [{ id: 'r1', playerId: 'p_ali' }] }, shortPreRoll, {});
    assert.ok(!notes2.some((n) => n.kind === 'preRollLong'));
  });

  test('ünlem enflasyonu yakalanır; ölçülü ünlem temiz geçer', () => {
    const state1 = { turnNumber: 4, players: { p_ali: ali } };
    const loud = [{ type: 'narration', text: 'Kapı patladı! Ali sıçradı! Dron indi! Herkes eğildi! Siren çaldı!' }];
    const notes1 = reviewReply(state1, {}, loud, {});
    assert.ok(notes1.some((n) => n.kind === 'exclamationFlood'));

    const state2 = { turnNumber: 4, players: { p_ali: ali } };
    const calm = [{ type: 'narration', text: 'Kapı açıldı. Ali gölgeye çekildi. Dronun ışığı duvardan kaydı. Siren uzaktan öttü!' }];
    const notes2 = reviewReply(state2, {}, calm, {});
    assert.ok(!notes2.some((n) => n.kind === 'exclamationFlood'));
  });

  test('"1-2-3 seçenek menüsü" okuyan NPC repliği yakalanır; doğal diyalog ve broadcast temiz geçer', () => {
    const state1 = { turnNumber: 5, players: { p_ali: ali } };
    const menuNpc = [
      { type: 'narration', text: 'Elena haritaya bakıyor.' },
      { type: 'npc', speaker: 'KOMUTAN ELENA', text: '"İki yolumuz var: birincisi kuleye sızmak, ikincisi kırsala kaçmak. Karar sizin."' }
    ];
    const notes1 = reviewReply(state1, {}, menuNpc, {});
    assert.ok(notes1.some((n) => n.kind === 'npcMenu'));

    const state2 = { turnNumber: 5, players: { p_ali: ali } };
    const tripleChoice = [
      { type: 'npc', speaker: 'MAREK', text: '"Ya barikatı dille aşarız, ya ara sokağa dalarız, ya da kargaşadan faydalanırız."' }
    ];
    const notes2 = reviewReply(state2, {}, tripleChoice, {});
    assert.ok(notes2.some((n) => n.kind === 'npcMenu'));

    const state3 = { turnNumber: 5, players: { p_ali: ali } };
    const naturalNpc = [
      { type: 'npc', speaker: 'MAREK', text: '"İki araç kaldı. Şu çavuş kasa açtırmaya başlarsa hepimiz biteriz."' }
    ];
    const notes3 = reviewReply(state3, {}, naturalNpc, {});
    assert.ok(!notes3.some((n) => n.kind === 'npcMenu'));
  });

  test('klişe geçiş/benzetme aynı turda 2+ veya yakın turlarda tekrarlanınca yakalanır', () => {
    const state = { turnNumber: 2, players: { p_ali: ali } };
    // Tek klişe ilk turda sorun çıkarmaz
    let notes = reviewReply(state, {}, [{ type: 'narration', text: 'Ali aynı saniye kapıyı kapattı.' }], {});
    assert.ok(!notes.some((n) => n.kind === 'clicheRepeat'));

    // Ertesi turda aynı klişe tekrarlanınca yakalanır
    state.turnNumber = 3;
    notes = reviewReply(state, {}, [{ type: 'narration', text: 'Ali aynı saniye geri çekildi.' }], {});
    assert.ok(notes.some((n) => n.kind === 'clicheRepeat'));

    // Aynı turda 2 farklı klişe doğrudan yakalanır
    const state2 = { turnNumber: 4, players: { p_ali: ali } };
    const notes2 = reviewReply(state2, {}, [{ type: 'narration', text: 'Ali ok gibi fırladı, çelik gibi tutundu.' }], {});
    assert.ok(notes2.some((n) => n.kind === 'clicheRepeat'));
  });

  test('oyuncunun [Tarz: ...] etiketini sıfat diye kopyalamak yakalanır; eylemle göstermek temiz geçer', () => {
    const actions = [{ playerId: 'p_ali', text: 'Kilidi açıyorum [Tarz: kurnaz]', style: 'kurnaz' }];
    const state1 = { turnNumber: 6, players: { p_ali: ali } };
    const notes1 = reviewReply(state1, {}, [
      { type: 'narration', text: 'Ali kurnaz parmaklarıyla asma kilidi kurcalıyor.' }
    ], { eventType: 'player_turn', actions });
    assert.ok(notes1.some((n) => n.kind === 'styleEcho'));

    const state2 = { turnNumber: 6, players: { p_ali: ali } };
    const notes2 = reviewReply(state2, {}, [
      { type: 'narration', text: 'Ali nöbetçinin gölgesi dönene kadar bekleyip teli kilidin yan oluğundan kaydırıyor.' }
    ], { eventType: 'player_turn', actions });
    assert.ok(!notes2.some((n) => n.kind === 'styleEcho'));
  });

  test('checkReply yeni üslup kurallarını ve yazım karnesi satırlarını eksiksiz yansıtır', () => {
    const state = {
      turnNumber: 4,
      gmSessionId: 's1',
      pendingGmRequest: { requestId: 'req1' },
      players: { p_ali: ali }
    };
    const res = checkReply({
      sessionId: 's1',
      requestId: 'req1',
      feedEntries: [
        { type: 'narration', text: 'Ali ok gibi fırladı, buz gibi bir sessizlik çöktü! Kapı açıldı! Dron döndü! Alarm öttü!' },
        { type: 'npc', speaker: 'ELENA', text: '"Birincisi kuleye giriyoruz, ikincisi çıkıyoruz. Karar sizin."' }
      ]
    }, state, { eventType: 'player_turn', actions: [{ playerId: 'p_ali', text: 'Koşuyorum' }] });
    assert.equal(res.errors.length, 0);
    const joined = res.style.join('\n');
    assert.match(joined, /ünlem/);
    assert.match(joined, /seçenek menüsü/);
    assert.match(joined, /kalıp ifade/);
  });

  test('v4.20 edebî üslup ve hazırlık protokolü kuralları tüm ilgili dosyalarda yer alır', () => {
    const core = fs.readFileSync(path.join(ROOT, 'GM_PROTOCOL.md'), 'utf8');
    const yazim = fs.readFileSync(path.join(ROOT, 'protokol/YAZIM.md'), 'utf8');
    const prep = fs.readFileSync(path.join(ROOT, 'HAZIRLIK_AJANI_PROTOKOLU.md'), 'utf8');
    const feedback = fs.readFileSync(path.join(ROOT, 'bridge/server/gm-feedback.mjs'), 'utf8');
    assert.match(core, /Edebî Ritim & Anti-Kalıp/);
    assert.match(yazim, /## Edebî Üslup, Ritim & Anti-Kalıp Kuralları/);
    assert.match(prep, /Özgün ayrıntı:/);
    assert.match(prep, /\*\*tik:\*\*/);
    assert.match(feedback, /Edebî Ritim & Anti-Kalıp/);
  });
});
