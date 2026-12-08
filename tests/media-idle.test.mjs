// v4.77: Görsel Ajanı bağlı değilse Host uyarılır (işi ~3 dk kimse almadı).
// Kota bandı (v4.66) yalnız ajan 429 bildirince çıkıyordu; ajan sohbeti hiç açık değilse Host bilmiyordu.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CLAIM_STALE_MS, unclaimedJobs } from '../bridge/media-jobs.mjs';
import { mediaIdleNotice } from '../docs/client-rules.js';
import { baseState, makePlayer, startBridge, waitFor } from './helpers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WAIT = path.join(ROOT, 'bridge', 'wait-for-media-job.mjs');

test('sahipsiz iş: hazırlık, kota bekleyen, teslim edilmiş, yeni alınmış, genç ve başka oturumun işi sayılmaz', () => {
  const now = Date.parse('2026-12-05T20:10:00Z');
  const at = (min) => new Date(now - min * 60000).toISOString();
  const jobs = [
    { id: 'a', kind: 'scene', createdAt: at(5), sessionId: 's1' },
    { id: 'genc', kind: 'scene', createdAt: at(1), sessionId: 's1' },
    { id: 'hazirlik', kind: 'battlemap', createdAt: at(30), prep: true },
    { id: 'kota', kind: 'portrait', createdAt: at(30), quotaHeld: true },
    { id: 'bitti', kind: 'scene', createdAt: at(30), result: { status: 'done' } },
    { id: 'aliniyor', kind: 'scene', createdAt: at(30), claimedAt: now - 60000 },
    { id: 'sessiz', kind: 'portrait', createdAt: at(30), claimedAt: now - CLAIM_STALE_MS - 1 },
    { id: 'eski', kind: 'scene', createdAt: at(30), sessionId: 's0' }
  ];
  assert.deepEqual(unclaimedJobs(jobs, { now, idleMs: 3 * 60000, sessionId: 's1' }), [
    { id: 'a', kind: 'scene', ageMin: 5 },
    { id: 'sessiz', kind: 'portrait', ageMin: 30 }
  ]);
  assert.equal(unclaimedJobs(jobs, { now, idleMs: 3 * 60000 }).length, 3, 'oturum bilinmiyorsa eski oturumun işi de sayılır');
  assert.deepEqual(unclaimedJobs(null, { now, idleMs: 1 }), []);
});

test('Host uyarısı: metin ve Antigravity talimatı', () => {
  assert.equal(mediaIdleNotice(null), null);
  assert.equal(mediaIdleNotice({ jobs: 0 }), null);
  const n = mediaIdleNotice({ jobs: 2, oldestMin: 7 });
  assert.match(n.text, /Görsel Ajanı bağlı değil: 2 görsel 7 dakikadır bekliyor\. Önce Antigravity Görsel Ajanını çalıştır/);
  assert.equal(n.copy, "GORSEL_AJAN_PROTOKOLU.md'yi oku ve Görsel Ajanı ol. Bütün komutlarda --agent antigravity kullan.");
  assert.match(mediaIdleNotice({ jobs: 1, oldestMin: 0 }).text, /3 dakikadır/);
});

test('köprü: iş alınmayınca Host bandı + GM uyarısı; bir ajan alınca kalkar', async () => {
  const b = await startBridge({
    state: baseState({ phase: 'playing', turnNumber: 1, players: { p_ali: makePlayer('p_ali', 'Ali') } }),
    env: { YD_MEDIA_IDLE_MS: '400' }
  });
  const env = { ...process.env, YD_CAMPAIGN_DIR: b.dir };
  const turn = (text) => b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text }] });
  try {
    await turn('Depoya giriyorum.');
    await b.gmReply({
      feedEntries: [{ type: 'narration', text: 'Depo karanlık.' }],
      mediaRequests: [{ id: 'depo', kind: 'scene', prompt: 'Yağmurda yarı yıkık bir liman deposu, kırık çatıdan sızan sodyum ışığı.' }]
    });
    let s = await waitFor(async () => { const st = await b.state(); return st.mediaIdle && st; }, { what: 'Görsel Ajanı bağlı değil uyarısı' });
    assert.equal(s.mediaIdle.jobs, 1);
    await turn('Bekliyorum.');
    assert.match(b.latestInbox().gmNotes.map((n) => `${n.level}:${n.text}`).join(' | '), /uyarı:Görsel Ajanı bağlı değil: scene_t002_depo/);

    // Gecikme kota değildir. Codex alamaz, Antigravity alınca uyarı kalkar.
    const backup = spawnSync(process.execPath, [WAIT, '--once', '--agent', 'codex'], { env, encoding: 'utf8', timeout: 5000 });
    assert.equal(backup.status, 3);
    assert.match(backup.stdout, /MEDIA_QUEUE_EMPTY/);
    const res = spawnSync(process.execPath, [WAIT, '--once', '--agent', 'antigravity'], { env, encoding: 'utf8', timeout: 5000 });
    assert.equal(res.status, 0, res.stderr);
    s = await waitFor(async () => { const st = await b.state(); return !st.mediaIdle && st; }, { what: 'uyarının kalkması' });
    assert.equal(s.mediaIdle, undefined);
  } catch (err) {
    err.message += `\n--- bridge output ---\n${b.output}`;
    throw err;
  } finally {
    await b.stop();
  }
});

test('köprü: kota kalkınca kuyruktaki sahipsiz iş için Host uyarısı gösterilir', async () => {
  const b = await startBridge({
    state: baseState({
      phase: 'playing',
      turnNumber: 1,
      players: { p_ali: makePlayer('p_ali', 'Ali') },
      mediaQuota: { agents: ['onceki-ajan'], held: 0, until: new Date(Date.now() + 3000).toISOString() }
    }),
    env: { YD_MEDIA_IDLE_MS: '400' }
  });
  try {
    await b.post('/api/turn', {
      eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Depoya giriyorum.' }]
    });
    await b.gmReply({
      feedEntries: [{ type: 'narration', text: 'Depo karanlık.' }],
      mediaRequests: [{ id: 'depo', kind: 'scene', prompt: 'Yağmurda yarı yıkık bir liman deposu.' }]
    });
    const duringQuota = await b.state();
    assert.ok(duringQuota.mediaQuota);
    assert.equal(duringQuota.mediaIdle, undefined);

    const afterQuota = await waitFor(async () => {
      const state = await b.state();
      return !state.mediaQuota && state;
    }, { timeout: 10000, what: 'kotanın kalkması' });
    assert.equal(afterQuota.mediaIdle?.jobs, 1);
  } finally {
    await b.stop();
  }
});
