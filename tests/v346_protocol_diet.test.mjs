import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { baseState, makePlayer, startBridge } from './helpers.mjs';
import { CURRENT_VERSION } from '../docs/changelog.js';
import { PROTOCOL_CHANGES, protocolChangesSince, compareVersions } from '../bridge/protocol-changes.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

describe('protokol bütünlüğü', () => {
  test('çekirdek sürümü, değişiklik özeti ve changelog aynı', () => {
    assert.match(read('GM_PROTOCOL.md'), new RegExp(`\\*\\*Protokol sürümü: ${CURRENT_VERSION.replace('.', '\\.')}\\*\\*`));
    assert.equal(PROTOCOL_CHANGES[0].version, CURRENT_VERSION, 'protocol-changes.mjs en üst kaydı güncel sürüm olmalı');
    for (let i = 1; i < PROTOCOL_CHANGES.length; i++) {
      assert.ok(compareVersions(PROTOCOL_CHANGES[i - 1].version, PROTOCOL_CHANGES[i].version) > 0, 'kayıtlar yeniden eskiye sıralı');
    }
  });

  test('atıf yapılan her protokol dosyası var; çekirdek hafif kalır', () => {
    const files = new Set(PROTOCOL_CHANGES.flatMap((e) => e.files));
    for (const m of read('GM_PROTOCOL.md').matchAll(/`(protokol\/[A-Z_]+\.md)`/g)) files.add(m[1]);
    for (const f of files) assert.ok(fs.existsSync(path.join(ROOT, f)), `${f} bulunamadı`);
    assert.ok(Buffer.byteLength(read('GM_PROTOCOL.md')) < 24000, 'çekirdek 24 KB altında kalmalı; ayrıntıyı eklere koy');
  });

  test('baş düşman dramaturjisi GM, kampanya ve hazırlık talimatlarına bağlıdır', () => {
    assert.match(read('GM_PROTOCOL.md'), /Baş düşman da bağımsız aktör/);
    const campaign = read('protokol/KAMPANYA.md');
    assert.match(campaign, /Baş Düşman Dramaturjisi/);
    assert.match(campaign, /Chairman Henry|Chairman Henrik Solberg/);
    assert.match(campaign, /Zorla yüzleşme yok|zorla yüzleşme yok/);
    assert.match(read('HAZIRLIK_AJANI_PROTOKOLU.md'), /zorunlu karşılaşma veya misilleme yok/);
    assert.match(read('bridge/server/gm-feedback.mjs'), /misilleme ya da yüzleşme dayatma/);
    assert.ok(PROTOCOL_CHANGES.find((entry) => entry.version === '5.2')?.files.includes('protokol/KAMPANYA.md'));
  });

  test('doğal 1 ayrı bir anlatı anı alır ve zar etiketi hamleyi söyler', () => {
    const core = read('GM_PROTOCOL.md');
    assert.ok(core.includes('pendingRolls[].reason'));
    assert.match(core, /doğal 1'i ayrı kısa bir anlatı bloğunda/);
    const writing = read('protokol/YAZIM.md');
    assert.match(writing, /kurtarışı sonraki `narration` bloğunda anlat ve o bloğa `pauseBefore: true` koy/);
    assert.match(writing, /ek hasar, stres, zorunlu kriz veya yeni tur üretme/);
    assert.match(read('bridge/server/gm-feedback.mjs'), /Zar kartı: pendingRolls\[\]\.reason somut/);
    const change = protocolChangesSince('5.7', '5.8');
    assert.deepEqual(change.reread, ['GM_PROTOCOL.md', 'protokol/YAZIM.md']);
  });

  test('köprü yalnız işaretlenmiş anlatı bloğundaki ses durağını korur', async () => {
    const b = await startBridge({ state: baseState({ phase: 'playing', turnNumber: 3 }) });
    try {
      await b.gmReply({ tts: false, feedEntries: [
        { id: 'fall', type: 'narration', text: 'Yere düştü.' },
        { id: 'rescue', type: 'narration', pauseBefore: true, text: 'Arkadaşı yetişti.' },
        { id: 'other', type: 'npc', pauseBefore: true, text: 'Buradayım.' }
      ] });
      const feed = b.diskState().feed;
      assert.equal(feed.find(e => e.id === 'fall').pauseBefore, undefined);
      assert.equal(feed.find(e => e.id === 'rescue').pauseBefore, true);
      assert.equal(feed.find(e => e.id === 'other').pauseBefore, undefined);
    } finally {
      await b.stop();
    }
  });

  test('tehlike sayacının bedeli karar öncesinde görünür, dolunca aynı sahnede uygulanır', () => {
    const rules = read('protokol/MEKANIK.md');
    assert.match(rules, /karar verilmeden önce göster/);
    assert.match(rules, /bir sonraki GM cevabında, yeni oyuncu hamlesi istemeden önce göster/);
    assert.match(read('protokol/KAMPANYA.md'), /Temel başarıyla geri çekilmek gerçek bir zafer/);
    assert.match(read('HAZIRLIK_AJANI_PROTOKOLU.md'), /kalmanın görünür riski/);
    assert.match(read('bridge/server/gm-feedback.mjs'), /Dolunca sonucu aynı sahnede uygula/);
    assert.deepEqual(protocolChangesSince('5.9', '5.10').reread,
      ['GM_PROTOCOL.md', 'protokol/MEKANIK.md', 'protokol/KAMPANYA.md', 'HAZIRLIK_AJANI_PROTOKOLU.md']);
  });

  test('hazırlık devrinde güncel oyuncu hedefi ve başarı ölçütü korunur', () => {
    const agents = read('protokol/AJANLAR.md');
    const prep = read('HAZIRLIK_AJANI_PROTOKOLU.md');
    assert.match(agents, /iki ayrı satır ver: \*\*Ekibin seçtiği hedef:\*\*.*\*\*Başarı ölçütü:\*\*/);
    assert.match(agents, /henüz belirlenmedi/);
    assert.match(prep, /Arşivci henüz güncellememişse eski notu öne alma/i);
    assert.match(prep, /hedef veya ölçüt uydurma/);
    assert.deepEqual(protocolChangesSince('5.10', '5.11').reread,
      ['GM_PROTOCOL.md', 'protokol/AJANLAR.md', 'HAZIRLIK_AJANI_PROTOKOLU.md']);
  });

  test('çekirdek her tur gereken kuralları taşır', () => {
    const core = read('GM_PROTOCOL.md');
    for (const needle of ['check-reply.mjs', 'Planla → Yaz → Denetle', 'Plan ASLA oyunculara ulaşmaz', 'coverAvailable', 'mediaRequests', 'usedCallbacks', 'needBrief', 'protocolChanges', '"sessionId"', 'Ekler Dizini']) {
      assert.ok(core.includes(needle), `çekirdekte "${needle}" yok`);
    }
  });
});

describe('değişiklik özeti', () => {
  test('aralıktaki kayıtlar ve yeniden okunacak dosyaların birleşimi', () => {
    const c = protocolChangesSince('3.43', '3.46');
    assert.deepEqual(c.entries.map((e) => e.version), ['3.44', '3.45', '3.46']);
    assert.deepEqual(c.reread.sort(), ['GM_PROTOCOL.md', 'protokol/AJANLAR.md']);
    assert.equal(protocolChangesSince('3.46', '3.46'), undefined);
    assert.equal(protocolChangesSince(null, '3.46'), undefined);
    assert.ok(compareVersions('3.10', '3.9') > 0, 'sürümler sayısal karşılaştırılır');
    assert.deepEqual(protocolChangesSince('2.0', '2.5').reread, ['GM_PROTOCOL.md'], 'özeti olmayan aralıkta çekirdek yeniden okunur');
  });

  test('aynı oturumda eski sürümü okumuş GM\'e protocolChanges gelir; yeni oturumda gelmez', async () => {
    const b = await startBridge({
      state: baseState({ phase: 'playing', turnNumber: 3, players: { p_ali: makePlayer('p_ali', 'Ali') }, gmSessionId: 's1', gmBriefState: { key: 's1:3.43', sinceFull: 2 } })
    });
    try {
      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Bekliyorum' }] });
      let pkt = b.latestInbox();
      assert.equal(pkt.protocolChanges.fromVersion, '3.43');
      assert.equal(pkt.protocolChanges.toVersion, CURRENT_VERSION);
      assert.ok(pkt.protocolChanges.reread.includes('protokol/AJANLAR.md'));
      assert.match(pkt.protocolChanges.hint, /baştan okuma/);

      await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Ali bekliyor.' }] });
      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Bekliyorum' }] });
      pkt = b.latestInbox();
      assert.equal(pkt.protocolChanges, undefined, 'bir kez bildirilir');
    } finally {
      await b.stop();
    }

    const b2 = await startBridge({
      state: baseState({ phase: 'playing', turnNumber: 3, players: { p_ali: makePlayer('p_ali', 'Ali') }, gmSessionId: 'yeni', gmBriefState: { key: 'eski:3.43' } })
    });
    try {
      await b2.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Bekliyorum' }] });
      const pkt = b2.latestInbox();
      assert.equal(pkt.protocolChanges, undefined, 'yeni oturumda GM çekirdeği zaten baştan okur');
      assert.equal(pkt.briefMode, 'full');
    } finally {
      await b2.stop();
    }
  });
});
