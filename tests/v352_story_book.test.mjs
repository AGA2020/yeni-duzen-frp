import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { baseState, makePlayer, startBridge } from './helpers.mjs';
import { groupChapters, renderStoryHtml, renderStoryMarkdown, storyRecordFromFeed } from '../bridge/story-book.mjs';

describe('hikâye kitabı — biçim', () => {
  test('akıştan yalnız anlatı, replik, yayın ve oyuncu hamlesi alınır', () => {
    assert.equal(storyRecordFromFeed({ type: 'system', text: 'SAYAÇ' }, 1), null);
    assert.equal(storyRecordFromFeed({ type: 'roll', text: 'd20' }, 1), null);
    assert.equal(storyRecordFromFeed({ type: 'narration', text: '   ' }, 1), null);
    assert.deepEqual(storyRecordFromFeed({ type: 'npc', speaker: 'MAREK', text: 'Eğilin!' }, 3), { turn: 3, kind: 'npc', speaker: 'MAREK', text: 'Eğilin!' });
  });

  test('sahneler bölüm olur; hamlede tarz ve replik okunaklı yazılır; HTML güvenli', () => {
    const records = [
      { turn: 1, kind: 'narration', text: 'Yağmur başladı.' },
      { turn: 2, kind: 'scene', title: 'Kontrol Noktası', subtitle: 'Sektör 04' },
      { turn: 2, kind: 'action', speaker: 'Kartal', text: 'Barikata koşuyorum [Tarz: hızlı]\n💬 "Arkamdan gelin!"' },
      { turn: 2, kind: 'npc', speaker: 'MAREK', text: '<b>Dur!</b>' },
      { turn: 3, kind: 'recap', title: 'Önceki Bölümde', text: 'Ekip geçti.' },
      { turn: 3, kind: 'session', text: 'Oturum sonu — 2 Aralık 2026 · Tur #3' }
    ];
    const ch = groupChapters(records);
    assert.deepEqual(ch.map((c) => c.title), ['Başlangıç', 'Kontrol Noktası']);
    const md = renderStoryMarkdown(records);
    assert.match(md, /## Kontrol Noktası _\(Tur 2\)_/);
    assert.match(md, /▸ \*\*Kartal\*\* _\(hızla\)_: Barikata koşuyorum — “Arkamdan gelin!”/);
    assert.doesNotMatch(md, /\[Tarz:/);
    const html = renderStoryHtml(records, { title: 'TEST <KAMPANYA>' });
    assert.match(html, /^<!DOCTYPE html>/);
    assert.match(html, /&lt;b&gt;Dur!&lt;\/b&gt;/, 'NPC metni kaçışlanır');
    assert.match(html, /TEST &lt;KAMPANYA&gt;/);
    assert.match(html, /<blockquote><b>Önceki Bölümde<\/b>/);
    assert.match(html, /Oturum sonu — 2 Aralık 2026/);
  });
});

describe('hikâye kitabı — köprü', () => {
  test('90 kaydı aşan anlatı kitapta kalır; fısıltı/gizli bilgi ve reddedilen cevap girmez; yalnız host indirir', async () => {
    const ali = makePlayer('p_ali', 'Ali');
    const b = await startBridge({ state: baseState({ phase: 'playing', turnNumber: 1, scene: { title: 'Depo', coverAvailable: 'half' }, players: { p_ali: ali } }) });
    try {
      // İlk tur: yeni sahne + fısıltı (kitaba GİRMEMELİ)
      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Kapıyı itiyorum [Tarz: sessiz]' }] });
      await b.gmReply({
        scenePatch: { title: 'Liman Deposu', subtitle: 'Gece', coverAvailable: 'full' },
        feedEntries: [{ type: 'narration', speaker: 'SAHNE', text: 'İLK_ANLATI: kapı gıcırdıyor.' }],
        whispers: [{ playerId: 'p_ali', text: 'GİZLİ_FISILTI_42' }]
      });
      // Reddedilen cevap (plan sızıntısı) kitaba girmez
      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Bekliyorum' }] });
      await b.gmReply({ feedEntries: [{ type: 'narration', text: 'PLAN: REDDEDILEN_METIN' }] });
      await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Ali bekliyor.' }] });
      // Akışı 90 kaydın çok ötesine taşı
      for (let i = 0; i < 25; i++) {
        await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: `Hamle ${i}` }] });
        await b.gmReply({ feedEntries: [1, 2, 3, 4].map((k) => ({ type: 'narration', text: `Dolgu ${i}-${k}` })) });
      }
      const st = await b.state();
      assert.doesNotMatch(JSON.stringify(st.feed), /İLK_ANLATI/, 'ilk anlatı artık akışta yok (90 sınırı)');

      assert.equal((await b.rawGet('/api/story?format=json')).status, 401, 'yalnız host');
      const json = (await b.get('/api/story?format=json')).json;
      const all = JSON.stringify(json.records);
      assert.match(all, /İLK_ANLATI/, 'ama kitapta duruyor');
      assert.match(all, /"kind":"scene","title":"Liman Deposu"/);
      assert.match(all, /"kind":"action","speaker":"Ali","text":"Kapıyı itiyorum \[Tarz: sessiz\]"/);
      assert.doesNotMatch(all, /GİZLİ_FISILTI_42/, 'fısıltı kitaba girmez');
      assert.doesNotMatch(all, /REDDEDILEN_METIN/, 'reddedilen cevap kitaba girmez');
      assert.equal(json.records.filter((r) => r.kind === 'narration' && /^Dolgu/.test(r.text)).length, 100);

      const html = (await b.get('/api/story?format=html')).text;
      assert.match(html, /Liman Deposu/);
      assert.match(html, /▸ <b>Ali<\/b> <i>\(sessizce\)<\/i>: Kapıyı itiyorum/);
      const md = (await b.get('/api/story?format=md')).text;
      assert.match(md, /İLK_ANLATI/);
      // Dosya tarayıcıya statik olarak sunulmaz
      assert.notEqual((await b.rawGet('/media/../logs/story.jsonl')).status, 200);
    } catch (err) {
      err.message += `\n--- bridge output ---\n${b.output}`;
      throw err;
    } finally {
      await b.stop();
    }
  });

  test('yedekle birlikte taşınır: sıfırlama yeni kitap başlatır, yedek yükleme eskisini geri getirir', async () => {
    const b = await startBridge({ state: baseState({ phase: 'playing', turnNumber: 5, players: { p_ali: makePlayer('p_ali', 'Ali') } }) });
    try {
      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'İlerliyorum' }] });
      await b.gmReply({ feedEntries: [{ type: 'narration', text: 'GERCEK_KAMPANYA_ANLATISI' }] });
      const save = (await b.post('/api/saves/create', { label: 'Prova öncesi (otomatik)' })).json.save;
      await b.post('/api/saves/reset', {});
      let story = (await b.get('/api/story?format=json')).json;
      assert.equal(story.count, 0, 'yeni kampanya boş kitapla başlar');
      assert.ok(fs.readdirSync(path.join(b.dir, 'logs')).some((f) => /^story_archived_\d+\.jsonl$/.test(f)), 'eski kitap arşivlenir');

      await b.post('/api/saves/load', { id: save.id });
      story = (await b.get('/api/story?format=json')).json;
      assert.match(JSON.stringify(story.records), /GERCEK_KAMPANYA_ANLATISI/, 'yedekle birlikte geri döner');
    } finally {
      await b.stop();
    }
  });
});
