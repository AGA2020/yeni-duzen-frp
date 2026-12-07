import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { baseState, makePlayer, startBridge, waitFor } from './helpers.mjs';
import { recordTiming, timingSummary, writingReport } from '../bridge/writing-aid.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SIM = path.join(ROOT, 'bridge', 'sim-players.mjs');

describe('GM cevap süresi', () => {
  test('özet: ortalama, medyan, uç değerler, görselli/görselsiz, eğilim; aşırı uzunlar dışarıda', () => {
    const state = { turnNumber: 1 };
    assert.equal(timingSummary(state), null);
    const list = [60, 40, 80, 50, 70, 30, 20, 25, 35, 30];
    list.forEach((s, i) => recordTiming(state, { ms: s * 1000, eventType: 'player_turn', media: i % 3 === 0 }));
    recordTiming(state, { ms: 3 * 60 * 60 * 1000 }); // masa ara verdi: sayılmaz
    recordTiming(state, { ms: -5 });
    const t = timingSummary(state);
    assert.equal(t.count, 10);
    assert.equal(t.avgSec, 44);
    assert.equal(t.minSec, 20);
    assert.equal(t.maxSec, 80);
    assert.equal(t.medianSec, 40);
    assert.equal(t.first5AvgSec, 60);
    assert.equal(t.last5AvgSec, 28);
    assert.ok(t.withMediaAvgSec != null && t.withoutMediaAvgSec != null);
    const lines = writingReport(state).lines.join('\n');
    assert.match(lines, /GM cevap süresi: ortalama 44 sn · medyan 40 sn · en hızlı 20 sn · en yavaş 80 sn \(10 cevap\)/);
    assert.match(lines, /hızlandı/);
    assert.match(lines, /Görsel isteyen turlarda/);
  });

  test('köprü paket kuyruğa girdiği andan cevabın uygulanmasına kadar ölçer', async () => {
    const b = await startBridge({ state: baseState({ phase: 'playing', turnNumber: 1, players: { p_ali: makePlayer('p_ali', 'Ali') } }) });
    try {
      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'İlerliyorum' }] });
      await new Promise((r) => setTimeout(r, 1200));
      await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Ali ilerliyor.' }], mediaRequests: [{ kind: 'scene', prompt: 'Yağmurlu karanlık bir sokak, kırık neon tabelalar.' }] });
      const report = (await b.get('/api/writing-stats')).json;
      assert.equal(report.timing.count, 1);
      assert.ok(report.timing.avgSec >= 1, `en az 1 sn ölçülmeli (${report.timing.avgSec})`);
      assert.equal(report.timing.withMediaAvgSec, report.timing.avgSec);
      assert.equal(b.diskState().writingMemory.timings[0].eventType, 'player_turn');
      const health = (await b.rawGet('/api/health')).json;
      assert.ok(['opus', 'wav'].includes(health.audio), 'sağlık uç noktası ses sıkıştırma durumunu söyler');
      assert.equal(JSON.stringify(health).includes('writingMemory'), false);
    } finally {
      await b.stop();
    }
  });
});

describe('bot oyuncularla prova (sim-players)', () => {
  test('--yeni: yedek alır, botlarla başlatır, zar atar, turları oynar, karneyi basar; --geri-yukle geri döner', async () => {
    const b = await startBridge({
      state: baseState({ phase: 'playing', turnNumber: 7, players: { p_gercek: makePlayer('p_gercek', 'Gerçek Oyuncu') } }),
      dice: [20, 4, 11]
    });
    const env = { ...process.env, YD_CAMPAIGN_DIR: b.dir };
    try {
      // Köprü host anahtarını yerel araçlar için yazar (yalnız sahibi okuyabilir)
      const tokenFile = path.join(b.dir, 'logs', 'host_token');
      await waitFor(() => fs.existsSync(tokenFile), { what: 'host_token dosyası' });
      assert.equal(fs.readFileSync(tokenFile, 'utf8').split('\n')[0], b.hostToken);
      if (process.platform !== 'win32') assert.equal(fs.statSync(tokenFile).mode & 0o077, 0, 'başkaları okuyamamalı');

      const sim = spawn(process.execPath, [SIM, '--yeni', '--oyuncu', '2', '--tur', '2', '--tohum', '7'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '';
      sim.stdout.on('data', (d) => { out += d; });
      sim.stderr.on('data', (d) => { out += d; });
      const exited = new Promise((r) => sim.once('exit', r));

      // GM rolünü test oynar
      const nextPacket = async (eventType, prevId) => waitFor(() => {
        const p = b.latestInbox();
        return p && p.eventType === eventType && p.requestId !== prevId && p;
      }, { timeout: 8000, what: `${eventType} paketi` });

      let pkt = await nextPacket('start_campaign');
      assert.deepEqual(pkt.rosterSnapshot.map((p) => p.id).sort(), ['bot_elif', 'bot_kartal']);
      await b.gmApproveProfiles({
        scenePatch: { title: 'Minibüs', coverAvailable: 'half' },
        feedEntries: [{ type: 'narration', speaker: 'SAHNE', text: 'Minibüs yağmurda sarsılıyor.' }, { type: 'npc', speaker: 'MAREK', text: 'Herkes sakin.' }],
        pendingRolls: [{ id: 'r1', playerId: 'bot_kartal', stat: 'wil', dc: 10, reason: 'Sinirlerine hâkim ol' }]
      });
      pkt = await nextPacket('roll_result', pkt.requestId);
      assert.equal(pkt.resolvedRolls[0].result.natural, 20);
      await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Kaan ve Elif nefes alıyor.' }] });

      pkt = await nextPacket('player_turn', pkt.requestId);
      assert.equal(pkt.actions.length, 2);
      await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Kaan ve Elif kontrol noktasına yaklaşıyor.' }] });
      pkt = await nextPacket('player_turn', pkt.requestId);
      await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Bariyer kalkıyor.' }] });

      assert.equal(await exited, 0, out);
      assert.match(out, /Mevcut kampanya yedekleniyor/);
      assert.match(out, /\[SAHNE\] Minibüs yağmurda sarsılıyor/);
      assert.match(out, /MAREK: Herkes sakin/);
      assert.match(out, /🎲/);
      assert.match(out, /TUR 1\/2/);
      assert.match(out, /TUR 2\/2/);
      assert.match(out, /GM YAZIM KARNESİ/);
      assert.match(out, /GM cevap süresi/);
      assert.match(out, /--geri-yukle/);

      // Provadan önceki gerçek kampanyaya dönüş
      const back = spawnSync(process.execPath, [SIM, '--geri-yukle'], { env, encoding: 'utf8' });
      assert.equal(back.status, 0, back.stderr);
      const s = await b.state();
      assert.equal(s.turnNumber, 7);
      assert.deepEqual(Object.keys(s.players), ['p_gercek']);
    } catch (err) {
      err.message += `\n--- bridge output ---\n${b.output}`;
      throw err;
    } finally {
      await b.stop();
    }
  });

  test('köprü yoksa ya da kampanya lobideyse anlaşılır hata verir', async () => {
    const bad = spawnSync(process.execPath, [SIM, '--port', '1', '--token', 'x'], { encoding: 'utf8', timeout: 8000 });
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /Köprüye ulaşılamadı/);

    const b = await startBridge({ state: baseState({ phase: 'lobby' }) });
    try {
      await waitFor(() => fs.existsSync(path.join(b.dir, 'logs', 'host_token')), { what: 'host_token' });
      const res = spawnSync(process.execPath, [SIM], { env: { ...process.env, YD_CAMPAIGN_DIR: b.dir }, encoding: 'utf8', timeout: 8000 });
      assert.equal(res.status, 1);
      assert.match(res.stderr, /--yeni/);
    } finally {
      await b.stop();
    }
  });
});
