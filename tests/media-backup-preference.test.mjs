import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { claimNextJob, listJobs, markAgentQuota, normalizeMediaRequests, writeJobs } from '../bridge/media-jobs.mjs';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

test('Host görsel yedeğini kapatabilir; kuyruk silinmez, Antigravity ve tur devam eder', async (t) => {
  const p = makePlayer('p_ali', 'Ali');
  const b = await startBridge({ state: baseState({ phase: 'playing', turnNumber: 4, players: { [p.id]: p } }) });
  t.after(() => b.stop());
  const endpoint = '/api/media-preferences';
  const dir = path.join(b.dir, 'media_jobs');
  assert.equal((await b.rawPost(endpoint, { backupEnabled: false })).status, 401);
  assert.equal((await b.post(endpoint, { backupEnabled: 'false' })).status, 400);
  assert.equal((await b.post(endpoint, { backupEnabled: false })).json.backupEnabled, false);
  const { jobs } = normalizeMediaRequests([
    { kind: 'image', id: 'one', prompt: 'Yağmur altında avlunun ışığı ve sessiz kapı.' },
    { kind: 'image', id: 'two', prompt: 'Sisli bir tepede yanan eski bir istasyon lambası.' }
  ], { turnNumber: 4 });
  writeJobs(dir, jobs);
  const first = claimNextJob(dir, Date.now(), { agent: 'antigravity' });
  assert.ok(first, 'ana hat açık kalır');
  markAgentQuota(dir, 'antigravity', 'fixture');
  assert.equal(claimNextJob(dir, Date.now(), { agent: 'codex' }), null);
  assert.equal(claimNextJob(dir, Date.now(), { agent: 'dot' }), null);
  assert.equal(listJobs(dir).length, 2, 'tercih dosyası iş sayılmaz ve işler silinmez');
  const r = await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: p.id, text: 'Bekliyorum.' }] });
  assert.equal(r.status, 200);
  assert.equal(b.latestInbox().mediaBackupEnabled, false);
  assert.equal((await b.post(endpoint, { backupEnabled: true })).json.backupEnabled, true);
  assert.ok(claimNextJob(dir, Date.now(), { agent: 'codex' }), 'Host yeniden açınca kota yedeği çalışır');
});
