// v4.66: Görsel kotası (4 Aralık incelemesi 24). Kota 22:53'te doldu; işler sessizce düştü, beş NPC portresiz kaldı.
// Artık kotaya takılan iş kuyrukta bekler, o ajan işi bir daha denemez, Host uyarılır, GM görsel istemez.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  QUOTA_COOLDOWN_MS, agentQuotaUntil, claimNextJob, cleanAgentName, isQuotaReason, listJobs, markAgentQuota,
  normalizeMediaRequests, pendingSummary, requeueAfterQuota, writeJobs, writeResult
} from '../bridge/media-jobs.mjs';
import { mediaQuotaNotice } from '../docs/client-rules.js';
import { baseState, makePlayer, startBridge, waitFor } from './helpers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WAIT = path.join(ROOT, 'bridge', 'wait-for-media-job.mjs');
const JOB_CLI = path.join(ROOT, 'bridge', 'media-job.mjs');
const PROMPT = 'Yağmurlu bir avluda paslı konteynerler, sodyum ışığı ve ıslak beton.';
const JPG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==', 'base64');

test('kota sebebi ve ajan adı tanınır', () => {
  for (const r of ['HTTP 429', 'Quota exceeded for image generation', 'RESOURCE_EXHAUSTED', 'kota doldu', 'rate limit reached']) assert.equal(isQuotaReason(r), true, r);
  for (const r of ['içerik reddi', 'araç hatası', 'a4290 kod']) assert.equal(isQuotaReason(r), false, r);
  assert.equal(cleanAgentName('Codex 2'), 'codex-2');
  assert.equal(cleanAgentName(''), 'isimsiz');
});

test('kuyruk: kotası dolan ajan iş almaz, takıldığı işi bir daha almaz; başka ajan alır', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yd-quota-'));
  const st = { turnNumber: 4, scene: { title: 'Avlu' }, codex: { npcs: [{ id: 'maya', name: 'Maya' }] } };
  const { jobs } = normalizeMediaRequests([{ id: 'avlu', kind: 'scene', prompt: PROMPT }, { id: 'maya', kind: 'portrait', npcId: 'maya', prompt: 'Genç kadın, ıslak saçlar, yorgun bakış, yırtık parka.' }], st);
  writeJobs(dir, jobs);
  assert.equal(claimNextJob(dir, Date.now(), { agent: 'codex' }), null, 'Antigravity kotası dolmadan Codex iş almaz');
  assert.equal(claimNextJob(dir, Date.now(), { agent: 'dot' }), null);
  const first = claimNextJob(dir, Date.now(), { agent: 'antigravity' });
  assert.equal(first.id, 'scene_t004_avlu');
  assert.equal(listJobs(dir)[0].claimedBy, 'antigravity');

  const now = Date.now();
  markAgentQuota(dir, 'antigravity', '429', now);
  const held = requeueAfterQuota(dir, first, 'antigravity');
  assert.deepEqual(held.blockedAgents, ['antigravity']);
  assert.equal(held.quotaHeld, true);
  assert.equal(listJobs(dir)[0].claimedAt, null, 'sahiplik silindi, iş kuyrukta');
  assert.deepEqual(pendingSummary(dir, now).map((j) => [j.id, Boolean(j.held)]), [['scene_t004_avlu', true], ['portrait_t004_maya', false]]);

  assert.ok(agentQuotaUntil(dir, 'antigravity', now) >= now + QUOTA_COOLDOWN_MS - 1);
  assert.equal(claimNextJob(dir, now, { agent: 'antigravity' }), null, 'kotası dolu: hiçbir iş almaz');
  assert.equal(claimNextJob(dir, now, { agent: 'neon' }), null, 'birincil hattın alternatif adı kotayı atlamaz');
  const later = now + QUOTA_COOLDOWN_MS + 1;
  assert.equal(claimNextJob(dir, later, { agent: 'codex' }).id, 'scene_t004_avlu', 'kotaya takılmış eski işi yedek tamamlayabilir');
  writeResult(dir, 'scene_t004_avlu', { status: 'done', agent: 'codex' });
  assert.equal(claimNextJob(dir, later, { agent: 'codex' }), null, 'kota açıldıktan sonra el değmemiş iş birincil hattın');
  assert.equal(claimNextJob(dir, later, { agent: 'antigravity' }).id, 'portrait_t004_maya', 'birincil hat yeni işi alır');
});

test('Host uyarısı: kotası dolan ajan, bekleyen iş, saat ve yedek ajan talimatı', () => {
  const until = new Date(2026, 11, 5, 23, 53).toISOString();
  const n = mediaQuotaNotice({ agents: ['antigravity'], held: 2, until });
  assert.match(n.text, /Görsel kotası doldu \(antigravity\) · 2 görsel bekliyor · 23:53'e kadar/);
  assert.match(n.text, /Codex’te yedek Görsel Ajanı başlat/);
  assert.equal(n.copy, "GORSEL_AJAN_PROTOKOLU.md'yi oku ve Görsel Ajanı ol. Bütün komutlarda --agent codex kullan.");
  const both = mediaQuotaNotice({ agents: ['antigravity', 'codex'], held: 1, until });
  assert.equal(both.copy, null, 'Codex kotası da doluysa başka adla tekrar denenmez');
  assert.match(mediaQuotaNotice({ agents: ['codex'], held: 1, until }).copy, /--agent antigravity/);
  assert.equal(mediaQuotaNotice(null), null);
  assert.equal(mediaQuotaNotice({ agents: [] }), null);
});

test('köprü: kota bildirimi işi bekletir, GM uyarılır ve görsel dürtmesi durur; yedek ajan teslim edince uyarı kalkar', async () => {
  const b = await startBridge({ state: baseState({ phase: 'playing', turnNumber: 1, players: { p_ali: makePlayer('p_ali', 'Ali') } }) });
  const env = { ...process.env, YD_CAMPAIGN_DIR: b.dir };
  const notes = () => b.latestInbox().gmNotes.map((x) => `${x.level}:${x.text}`).join('\n');
  try {
    await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Avluya çıkıyorum' }] });
    let s = await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Avlu ıslak.' }], mediaRequests: [{ id: 'avlu', kind: 'scene', prompt: PROMPT }] });
    assert.equal(s.scene.mediaPending, 'scene_t002_avlu');
    const early = spawnSync(process.execPath, [WAIT, '--once', '--agent', 'codex'], { env, encoding: 'utf8', timeout: 5000 });
    assert.equal(early.status, 3, 'açılışta yedek görselci işi alamaz');
    const direct = spawnSync(process.execPath, [JOB_CLI, 'fail', 'scene_t002_avlu', 'kota doldu', '--agent', 'codex', '--quota'], { env, encoding: 'utf8', timeout: 5000 });
    assert.equal(direct.status, 1, 'yedek sahiplenmeden teslim veya kota kaydı yazamaz');

    let res = spawnSync(process.execPath, [WAIT, '--once', '--agent', 'antigravity'], { env, encoding: 'utf8', timeout: 5000 });
    assert.equal(res.status, 0);
    assert.match(res.stdout, /--agent antigravity --quota/, 'teslim talimatı kota komutunu gösterir');
    res = spawnSync(process.execPath, [JOB_CLI, 'fail', 'scene_t002_avlu', 'Error 429: RESOURCE_EXHAUSTED', '--agent', 'antigravity'], { env, encoding: 'utf8' });
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /Kota bildirildi/);

    s = await waitFor(async () => { const st = await b.state(); return st.mediaQuota && st; }, { what: 'kota uyarısı' });
    assert.deepEqual(s.mediaQuota.agents, ['antigravity']);
    assert.equal(s.mediaQuota.held, 1);
    assert.equal(s.scene.mediaPending, 'scene_t002_avlu', 'görsel hâlâ geliyor');
    assert.equal(fs.existsSync(path.join(b.dir, 'media_jobs', 'scene_t002_avlu.json')), true, 'iş düşmedi');

    res = spawnSync(process.execPath, [WAIT, '--once', '--agent', 'antigravity'], { env, encoding: 'utf8', timeout: 5000 });
    assert.equal(res.status, 4, 'kotası dolu ajan iş almaz');
    assert.match(res.stdout, /MEDIA_AGENT_QUOTA/);

    await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Bekliyorum' }] });
    let pkt = b.latestInbox();
    assert.deepEqual(pkt.mediaQuota.agents, ['antigravity']);
    assert.match(pkt.mediaQuota.hint, /yeni mediaRequests yazma/);
    assert.equal(pkt.mediaJobs[0].held, true);
    assert.match(notes(), /uyarı:Görsel Ajanı \(antigravity\) kotası doldu/);
    assert.equal(pkt.writingAid?.visual, undefined, 'kota doluyken görsel dürtmesi yok');

    // Kota doluyken istenen görsel bekler; GM yeniden uyarılır
    s = await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Yağmur.' }], mediaRequests: [{ id: 'maya', kind: 'scene', prompt: PROMPT }] });
    await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Bakıyorum' }] });
    assert.match(notes(), /Görsel kotası dolu \(antigravity\): scene_t003_maya kuyrukta bekleyecek/);

    // Yedek ajan (Codex) bekleyen işi alır ve teslim eder → uyarı kalkar
    res = spawnSync(process.execPath, [WAIT, '--once', '--agent', 'codex'], { env, encoding: 'utf8', timeout: 5000 });
    assert.equal(res.status, 0);
    assert.match(res.stdout, /MEDIA_JOB_ARRIVED: scene_t002_avlu/);
    fs.writeFileSync(path.join(b.dir, 'media', 'scene_t002_avlu.jpg'), JPG);
    res = spawnSync(process.execPath, [JOB_CLI, 'done', 'scene_t002_avlu', 'campaign/media/scene_t002_avlu.jpg', '--agent', 'codex'], { env, encoding: 'utf8' });
    assert.equal(res.status, 0, res.stderr);
    s = await waitFor(async () => { const st = await b.state(); return !st.mediaQuota && st; }, { what: 'uyarının kalkması', timeout: 15000 });
    assert.equal(s.mediaQuota, undefined);
    await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Işık.' }] });
    await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Devam' }] });
    pkt = b.latestInbox();
    assert.equal(pkt.mediaQuota, undefined);
    assert.match(notes(), /bilgi:Görsel hattı yeniden çalışıyor \(codex/);
  } catch (err) {
    err.message += `\n--- bridge output ---\n${b.output}`;
    throw err;
  } finally {
    await b.stop();
  }
});
