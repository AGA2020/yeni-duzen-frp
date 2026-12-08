import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { baseState, makePlayer, startBridge, GEAR, waitFor } from './helpers.mjs';
import { checkReply, formatReport } from '../bridge/reply-check.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = path.join(ROOT, 'bridge', 'check-reply.mjs');

const ali = makePlayer('p_ali', 'Ali', { inventory: [GEAR.ak47(), GEAR.makarov()], bio: 'Uzun bir geçmiş. '.repeat(20) });
const ayse = makePlayer('p_ayse', 'Ayşe', { bio: 'Eski hemşire.' });

const pendingState = (extra = {}) => ({
  ...baseState({ phase: 'gm_thinking', turnNumber: 3, scene: { title: 'Depo', coverAvailable: 'half' }, players: { p_ali: ali, p_ayse: ayse } }),
  gmSessionId: 'sess-1',
  pendingGmRequest: { requestId: 'req-1', inboxFile: 'turn_x.json' },
  clocks: [{ id: 'alarm', label: 'Alarm', filled: 1, segments: 4 }],
  ...extra
});
const ids = { sessionId: 'sess-1', requestId: 'req-1' };
const packet = { eventType: 'player_turn', actions: [{ playerId: 'p_ali', text: 'Ateş' }, { playerId: 'p_ayse', text: 'Telsizi dinliyorum' }] };

describe('prova denetimi (checkReply)', () => {
  test('temiz cevap: hata, uyarı ve üslup notu yok', () => {
    const r = checkReply({
      ...ids,
      feedEntries: [{ type: 'narration', text: 'Ali tetiğe asılıyor; Ayşe telsizden bir fısıltı yakalıyor.' }],
      pendingRolls: [{ id: 'r1', playerId: 'p_ali', stat: 'aim', dc: 12, reason: 'Nöbetçiye ateş', weaponId: 'ak47', clockOnFail: 'alarm' }]
    }, pendingState(), packet);
    assert.deepEqual(r, { errors: [], warnings: [], infos: [], style: [] });
    assert.match(formatReport(r), /Temiz/);
  });

  test('köprünün reddedeceği cevaplar hata olarak yakalanır', () => {
    assert.match(checkReply([], pendingState()).errors[0], /JSON nesnesi/);
    assert.match(checkReply({ feedEntries: [{ text: 'x' }] }, pendingState()).errors.join(), /sessionId/);
    assert.match(checkReply({ ...ids, feedEntries: [{ text: 'PLAN: Ali vurulur' }] }, pendingState()).errors.join(), /plan/);
    assert.match(checkReply({ ...ids }, pendingState({ pendingGmRequest: undefined })).errors.join(), /bekleyen/);
  });

  test('köprünün "uyarı" vereceği şema sorunları önceden görünür', () => {
    const r = checkReply({
      ...ids,
      scenePatch: { title: 'Çatı' },
      playerPatches: { p_yok: { hpDelta: -2 } },
      pendingRolls: [
        { id: 'r1', playerId: 'p_ali', stat: 'aim' },
        { id: 'r2', playerId: 'p_ayse', stat: 'güç', dc: 10, tags: ['uçuş'], clockOnFail: 'patlama' },
        { id: 'r3', playerId: 'p_hayalet', stat: 'agi', dc: 10 }
      ],
      clockPatch: { tick: { kayip: 1 } },
      whispers: [{ playerId: 'p_yok', text: 'psst' }],
      feedEntries: [{ type: 'narration', text: 'Ali ve Ayşe çatıya çıkıyor.' }]
    }, pendingState(), packet);
    const w = r.warnings.join('\n');
    assert.match(w, /coverAvailable yok/);
    assert.match(w, /playerPatches: bilinmeyen oyuncu id'si "p_yok"/);
    assert.match(r.errors.join(), /r1.*Zorluk/);
    assert.match(w, /r1.*birden fazla silahı/);
    assert.match(w, /r2.*stat "güç"/);
    assert.match(w, /r2.*etiket.*uçuş/);
    assert.match(w, /r2.*clockOnFail "patlama"/);
    assert.match(w, /r3.*bilinmeyen oyuncu/);
    assert.match(w, /clockPatch\.tick: "kayip"/);
    assert.match(w, /whispers: bilinmeyen/);
    assert.equal(r.errors.length, 1);
  });

  test('aynı cevapta eklenen sayaç geçerli sayılır; üslup notları köprüyle aynı', () => {
    const r = checkReply({
      ...ids,
      clockPatch: { add: [{ id: 'kacis', label: 'Kaçış', segments: 4 }] },
      pendingRolls: [{ id: 'r1', playerId: 'p_ayse', stat: 'agi', dc: 10, reason: 'Duvardan atla', clockOnSuccess: 'kacis' }],
      feedEntries: [
        { type: 'narration', text: 'Ali barikata koşuyor.' },
        { type: 'npc', speaker: 'MAREK', text: '*öksürüyor* Çabuk olun!' }
      ]
    }, pendingState(), packet);
    assert.deepEqual(r.warnings, []);
    assert.equal(r.style.length, 1, 'Ayşe zar aldığı için karşılıksız sayılmaz; yalnız NPC tasviri');
    assert.match(r.style[0], /MAREK/);
  });

  test('anlatısız cevap uyarılır; plan alanı bilgi olarak bildirilir', () => {
    const r = checkReply({ ...ids, plan: 'gizli', feedEntries: [] }, pendingState(), null);
    assert.match(r.warnings.join(), /anlatı\/replik yok/);
    assert.match(r.infos.join(), /plan alanı yok sayılacak/);
  });
});

describe('check-reply CLI', () => {
  test('taslak denetlenir; --send yalnız hatasızsa outbox\'a taşır ve köprü uygular', async () => {
    const b = await startBridge({ state: baseState({ phase: 'playing', turnNumber: 1, players: { p_ali: ali } }) });
    try {
      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'İlerliyorum' }] });
      const pkt = b.latestInbox();
      const drafts = path.join(b.dir, 'outbox', 'drafts');
      assert.ok(fs.existsSync(drafts), 'köprü drafts klasörünü oluşturur');
      const run = (...args) => spawnSync(process.execPath, [CHECK, ...args], { env: { ...process.env, YD_CAMPAIGN_DIR: b.dir }, encoding: 'utf8' });

      // Bozuk taslak: plan sızıntısı → çıkış 1, gönderilmez
      const bad = path.join(drafts, 'reply_bad.json');
      fs.writeFileSync(bad, JSON.stringify({ sessionId: pkt.sessionId, requestId: pkt.requestId, feedEntries: [{ text: '[GM NOT] pusu var' }] }));
      let res = run(bad, '--send');
      assert.equal(res.status, 1);
      assert.match(res.stdout, /HATA/);
      assert.match(res.stdout, /gönderilmedi/);
      assert.ok(fs.existsSync(bad));

      // JSON çıktı
      res = run(bad, '--json');
      const json = JSON.parse(res.stdout);
      assert.equal(json.ok, false);
      assert.ok(json.errors.length);

      // Geçersiz JSON
      fs.writeFileSync(bad, '{ yarım');
      res = run(bad);
      assert.equal(res.status, 1);
      assert.match(res.stderr, /geçerli JSON değil/);

      // Temiz taslak → gönderilir, köprü uygular
      const good = path.join(drafts, 'reply_good.json');
      fs.writeFileSync(good, JSON.stringify({ sessionId: pkt.sessionId, requestId: pkt.requestId, feedEntries: [{ type: 'narration', text: 'Ali karanlık koridorda ilerliyor.' }] }));
      res = run(good, '--send');
      assert.equal(res.status, 0, res.stdout + res.stderr);
      assert.match(res.stdout, /Temiz/);
      assert.match(res.stdout, /Gönderildi/);
      assert.ok(!fs.existsSync(good));
      await waitFor(async () => (await b.state()).phase === 'playing', { what: 'köprünün cevabı uygulaması' });
      assert.match(JSON.stringify((await b.state()).feed), /karanlık koridorda/);
    } catch (err) {
      err.message += `\n--- bridge output ---\n${b.output}`;
      throw err;
    } finally {
      await b.stop();
    }
  });

  test('outbox köküne yazılmış taslak için uyarır ve taşımaz', () => {
    const dir = fs.mkdtempSync(path.join(ROOT, 'tests', '.tmp-check-'));
    try {
      fs.mkdirSync(path.join(dir, 'outbox'));
      fs.writeFileSync(path.join(dir, 'public_state.json'), JSON.stringify(pendingState()));
      const f = path.join(dir, 'outbox', 'reply_9.json.draft');
      fs.writeFileSync(f, JSON.stringify({ ...ids, feedEntries: [{ text: 'Ali ve Ayşe bekliyor.' }] }));
      const res = spawnSync(process.execPath, [CHECK, f, '--send'], { env: { ...process.env, YD_CAMPAIGN_DIR: dir }, encoding: 'utf8' });
      assert.match(res.stdout, /outbox köküne/);
      assert.ok(fs.existsSync(f));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('paket diyeti', () => {
  test('tam kural özeti açılışta ve açık istekte gelir, rutin paketlerde tekrarlanmaz', async () => {
    const b = await startBridge({ state: baseState({ phase: 'playing', turnNumber: 1, players: { p_ali: ali, p_ayse: ayse } }) });
    try {
      const turn = async () => {
        await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Ali bekliyor' }] });
        return b.latestInbox();
      };
      const first = await turn();
      assert.equal(first.briefMode, 'full');
      assert.ok(first.gmBrief.length > 10);
      assert.match(first.rosterSnapshot.find((p) => p.id === 'p_ali').bio, /Uzun bir geçmiş/);
      await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Ali ve Ayşe bekliyor.' }] });

      const second = await turn();
      assert.equal(second.briefMode, 'short');
      assert.equal(second.gmBrief.length, 1);
      assert.match(second.gmBrief[0], /needBrief/);
      assert.equal(second.rosterSnapshot, undefined);
      assert.equal(second.rosterChanges, undefined);
      const saved = JSON.stringify(first).length - JSON.stringify(second).length;
      assert.ok(saved > 1500, `kısa paket belirgin şekilde küçük olmalı (fark ${saved} karakter)`);

      // GM tam özet ister
      await b.gmReply({ needBrief: true, feedEntries: [{ type: 'narration', text: 'Ali ve Ayşe bekliyor.' }] });
      const requested = await turn();
      assert.equal(requested.briefMode, 'full');
      assert.deepEqual(requested.rosterSnapshot[0].loadout, first.rosterSnapshot[0].loadout);
      await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Ali ve Ayşe bekliyor.' }] });

      // Normal play should stay short past the old refresh threshold.
      const modes = [];
      for (let i = 0; i < 12; i++) {
        modes.push((await turn()).briefMode);
        await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Ali ve Ayşe bekliyor.' }] });
      }
      assert.deepEqual(modes, Array(12).fill('short'));
    } catch (err) {
      err.message += `\n--- bridge output ---\n${b.output}`;
      throw err;
    } finally {
      await b.stop();
    }
  });

  test('eski anahtardaki protokol sürümünden yalnız değişen kurallar gelir', async () => {
    const b = await startBridge({
      state: baseState({ phase: 'playing', turnNumber: 4, players: { p_ali: ali }, gmSessionId: 'eski', gmBriefState: { key: 'eski:3.00', sinceFull: 2 } })
    });
    try {
      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Bekliyorum' }] });
      const packet = b.latestInbox();
      assert.equal(packet.briefMode, 'short');
      assert.equal(packet.gmBrief, undefined);
      assert.equal(packet.protocolChanges.fromVersion, '3.00');
      assert.ok(packet.protocolChanges.reread.length);
    } finally {
      await b.stop();
    }
  });
});
