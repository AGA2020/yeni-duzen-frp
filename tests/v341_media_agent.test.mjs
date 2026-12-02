import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { baseState, makePlayer, startBridge, waitFor } from './helpers.mjs';
import {
  normalizeMediaRequests, writeJobs, listJobs, claimNextJob, resolveMediaFile, applyMediaResult, writeResult, CLAIM_STALE_MS
} from '../bridge/media-jobs.mjs';
import { checkReply } from '../bridge/reply-check.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WAIT = path.join(ROOT, 'bridge', 'wait-for-media-job.mjs');
const JOB_CLI = path.join(ROOT, 'bridge', 'media-job.mjs');
const PROMPT = 'Yağmurda yarı yıkık bir liman deposu, kırık çatıdan sızan sodyum ışığı.';
// 1x1 JPEG
const JPG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==', 'base64');

const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'yd-media-'));
const state = () => ({
  turnNumber: 7, gmSessionId: 's1',
  scene: { title: 'Liman Deposu' },
  tacticalMap: { title: 'Depo İçi', tokens: [] },
  codex: { npcs: [{ id: 'marek', name: 'Marek' }] },
  players: { p_ali: makePlayer('p_ali', 'Ali') }
});

describe('görsel iş kuyruğu — saf fonksiyonlar', () => {
  test('istekler doğrulanır: tür, prompt uzunluğu, portre için npcId, en fazla 3', () => {
    const { jobs, problems } = normalizeMediaRequests([
      { id: 'depo', kind: 'scene', prompt: PROMPT },
      { kind: 'portrait', npcId: 'marek', prompt: PROMPT },
      { kind: 'portrait', npcId: 'yok', prompt: PROMPT },
      { kind: 'video', prompt: PROMPT },
      { kind: 'battlemap', prompt: 'kısa' }
    ], state());
    assert.deepEqual(jobs.map((j) => j.kind), ['scene', 'portrait']);
    assert.equal(jobs[0].id, 'scene_t007_depo');
    assert.equal(jobs[0].fileName, 'scene_t007_depo.jpg');
    assert.equal(jobs[0].aspect, '16:9');
    assert.deepEqual(jobs[0].target, { sceneTitle: 'Liman Deposu' });
    assert.equal(jobs[1].aspect, '1:1');
    const p = problems.join('\n');
    assert.match(p, /en fazla 3/);
    assert.match(p, /npcId/);
    assert.match(normalizeMediaRequests([{ kind: 'video', prompt: PROMPT }], state()).problems[0], /kind "video"/);
    assert.equal(normalizeMediaRequests('x', state()).problems.length, 1);
    assert.deepEqual(normalizeMediaRequests(undefined, state()), { jobs: [], problems: [] });
  });

  test('sahiplenme atomiktir; bayat sahiplik devralınır', () => {
    const dir = tmpDir();
    try {
      const { jobs } = normalizeMediaRequests([{ id: 'a', kind: 'image', prompt: PROMPT }, { id: 'b', kind: 'image', prompt: PROMPT }], state());
      jobs[1].createdAt = new Date(Date.now() + 1000).toISOString();
      writeJobs(dir, jobs);
      assert.equal(claimNextJob(dir).id, 'image_t007_a');
      assert.equal(claimNextJob(dir).id, 'image_t007_b');
      assert.equal(claimNextJob(dir), null);
      assert.equal(claimNextJob(dir, Date.now() + CLAIM_STALE_MS + 1).id, 'image_t007_a', '10 dk sonra yeniden alınabilir');
      writeResult(dir, 'image_t007_a', { status: 'done', url: '/media/x.jpg' });
      assert.throws(() => writeResult(dir, 'image_t007_a', { status: 'done' }), /zaten/);
      assert.throws(() => writeResult(dir, 'yok', { status: 'done' }), /iş yok/);
      assert.equal(listJobs(dir).find((j) => j.id === 'image_t007_a').result.status, 'done');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('--once: kuyruk boşsa hemen çıkar (alt ajan takılmaz), iş varsa alır', () => {
    const dir = tmpDir();
    try {
      const env = { ...process.env, YD_CAMPAIGN_DIR: dir };
      let res = spawnSync(process.execPath, [WAIT, '--once'], { env, encoding: 'utf8', timeout: 5000 });
      assert.equal(res.status, 3);
      assert.match(res.stdout, /MEDIA_QUEUE_EMPTY/);
      writeJobs(path.join(dir, 'media_jobs'), normalizeMediaRequests([{ id: 'q', kind: 'image', prompt: PROMPT }], state()).jobs);
      res = spawnSync(process.execPath, [WAIT, '--once'], { env, encoding: 'utf8', timeout: 5000 });
      assert.equal(res.status, 0);
      assert.match(res.stdout, /MEDIA_JOB_ARRIVED: image_t007_q/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('medya dosyası yalnız campaign/media içinden ve görsel uzantılı çözülür', () => {
    const dir = tmpDir();
    try {
      fs.writeFileSync(path.join(dir, 'a.jpg'), JPG);
      fs.writeFileSync(path.join(dir, 'a.txt'), 'x');
      assert.deepEqual(resolveMediaFile(dir, 'campaign/media/a.jpg'), { abs: path.join(dir, 'a.jpg'), url: '/media/a.jpg' });
      assert.equal(resolveMediaFile(dir, '/media/a.jpg').url, '/media/a.jpg');
      assert.equal(resolveMediaFile(dir, '../../etc/a.jpg').url, '/media/a.jpg', 'yol kırpılır, dizin dışına çıkılamaz');
      assert.equal(resolveMediaFile(dir, 'a.txt'), null);
      assert.equal(resolveMediaFile(dir, 'yok.jpg'), null);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('yerleştirme: hedef geçerliyse uygulanır, sahne değiştiyse yalnız bildirilir', () => {
    const s = state();
    const [scene, map, portrait, free] = normalizeMediaRequests([
      { kind: 'scene', prompt: PROMPT }, { kind: 'battlemap', prompt: PROMPT },
      { kind: 'portrait', npcId: 'marek', prompt: PROMPT }
    ], s).jobs.concat(normalizeMediaRequests([{ kind: 'image', prompt: PROMPT }], s).jobs);
    s.scene.mediaPending = scene.id;
    assert.equal(applyMediaResult(s, scene, '/media/s.jpg').applied, true);
    assert.equal(s.scene.mediaUrl, '/media/s.jpg');
    assert.equal(s.scene.mediaType, 'image');
    assert.equal(s.scene.mediaPending, undefined);
    assert.equal(applyMediaResult(s, map, '/media/m.jpg').applied, true);
    assert.equal(s.tacticalMap.backdropUrl, '/media/m.jpg');
    assert.equal(applyMediaResult(s, portrait, '/media/p.jpg').applied, true);
    assert.equal(s.codex.npcs[0].portrait, '/media/p.jpg');
    const r = applyMediaResult(s, free, '/media/f.jpg');
    assert.equal(r.applied, false);
    assert.match(r.note, /\/media\/f\.jpg/);

    s.scene = { title: 'Başka Yer', mediaUrl: '/media/eski.jpg' };
    const stale = applyMediaResult(s, scene, '/media/s2.jpg');
    assert.equal(stale.applied, false);
    assert.equal(s.scene.mediaUrl, '/media/eski.jpg');
    assert.match(stale.note, /sahne değişti/);
  });

  test('prova aracı mediaRequests sorunlarını uyarır; aynı cevapta eklenen NPC portre için geçerli', () => {
    const st = { ...state(), pendingGmRequest: { requestId: 'r', inboxFile: 'x' } };
    const ids = { sessionId: 's1', requestId: 'r' };
    const feed = [{ type: 'narration', text: 'Depo karanlık.' }];
    let r = checkReply({ ...ids, feedEntries: feed, mediaRequests: [{ kind: 'scene', prompt: 'kısa' }] }, st);
    assert.match(r.warnings.join(), /prompt çok kısa/);
    r = checkReply({
      ...ids, feedEntries: feed,
      codexAdd: { npcs: [{ id: 'bekci', name: 'Bekçi' }] },
      mediaRequests: [{ kind: 'portrait', npcId: 'bekci', prompt: PROMPT }]
    }, st);
    assert.deepEqual(r.warnings, []);
    assert.match(r.infos.join(), /1 görsel işi/);
  });
});

describe('görsel ajanı — uçtan uca', () => {
  test('GM ısmarlar → ajan bekler/alır → teslim eder → köprü yerleştirir ve GM\'e bildirir', async () => {
    const b = await startBridge({ state: baseState({ phase: 'playing', turnNumber: 1, players: { p_ali: makePlayer('p_ali', 'Ali') } }) });
    const env = { ...process.env, YD_CAMPAIGN_DIR: b.dir };
    try {
      // Ajan önceden beklemeye başlar
      const waiter = spawn(process.execPath, [WAIT], { env, stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '';
      waiter.stdout.on('data', (d) => { out += d; });
      const exited = new Promise((r) => waiter.once('exit', r));

      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Depoya giriyorum' }] });
      let s = await b.gmReply({
        scenePatch: { title: 'Liman Deposu', coverAvailable: 'full' },
        feedEntries: [{ type: 'narration', text: 'Ali depoya giriyor.' }],
        mediaRequests: [{ id: 'depo', kind: 'scene', prompt: PROMPT }, { kind: 'scene', prompt: 'kısa' }]
      });
      assert.equal(s.scene.mediaPending, 'scene_t002_depo');
      assert.equal(await exited, 0);
      assert.match(out, /MEDIA_JOB_ARRIVED: scene_t002_depo/);
      assert.match(out, /media-job\.mjs done scene_t002_depo/);

      // Bekleyen iş bir sonraki pakette görünür; geçersiz istek uyarı olarak döner
      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Etrafa bakıyorum' }] });
      let pkt = b.latestInbox();
      assert.deepEqual(pkt.mediaJobs.map((j) => [j.id, j.claimed]), [['scene_t002_depo', true]]);
      assert.match(pkt.gmNotes.map((n) => n.text).join('\n'), /prompt çok kısa/);

      // Olmayan dosya teslim edilemez
      let res = spawnSync(process.execPath, [JOB_CLI, 'done', 'scene_t002_depo', 'campaign/media/yok.jpg'], { env, encoding: 'utf8' });
      assert.equal(res.status, 1);
      assert.match(res.stderr, /bulunamadı/);

      // Ajan görseli kaydedip teslim eder
      fs.writeFileSync(path.join(b.dir, 'media', 'scene_t002_depo.jpg'), JPG);
      res = spawnSync(process.execPath, [JOB_CLI, 'done', 'scene_t002_depo', 'campaign/media/scene_t002_depo.jpg'], { env, encoding: 'utf8' });
      assert.equal(res.status, 0, res.stderr);
      s = await waitFor(async () => { const st = await b.state(); return st.scene.mediaUrl === '/media/scene_t002_depo.jpg' && st; }, { what: 'görselin yerleşmesi' });
      assert.equal(s.scene.mediaType, 'image');
      assert.equal(s.scene.mediaPending, undefined);
      assert.ok(fs.existsSync(path.join(b.dir, 'media_jobs', 'done', 'scene_t002_depo.json')));

      // Görsel tarayıcıya sunulur, iş dosyaları sunulmaz
      assert.equal((await b.rawGet('/media/scene_t002_depo.jpg')).status, 200);
      assert.equal((await b.rawGet('/media/../media_jobs/done/scene_t002_depo.json')).status === 200, false);

      // GM bir sonraki pakette bilgi notunu alır
      await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Ali etrafa bakıyor.' }] });
      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Bekliyorum' }] });
      pkt = b.latestInbox();
      assert.match(pkt.gmNotes.map((n) => `${n.level}:${n.text}`).join('\n'), /bilgi:🖼️ Sahne görseli hazır/);
      assert.equal(pkt.mediaJobs, undefined);
    } catch (err) {
      err.message += `\n--- bridge output ---\n${b.output}`;
      throw err;
    } finally {
      await b.stop();
    }
  });

  test('başarısız iş GM\'e uyarı olarak döner ve bekleme rozeti kalkar', async () => {
    const b = await startBridge({ state: baseState({ phase: 'playing', turnNumber: 1, players: { p_ali: makePlayer('p_ali', 'Ali') } }) });
    const env = { ...process.env, YD_CAMPAIGN_DIR: b.dir };
    try {
      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Giriyorum' }] });
      let s = await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Ali giriyor.' }], mediaRequests: [{ id: 'x', kind: 'scene', prompt: PROMPT }] });
      assert.equal(s.scene.mediaPending, 'scene_t002_x');
      const res = spawnSync(process.execPath, [JOB_CLI, 'fail', 'scene_t002_x', 'içerik reddi'], { env, encoding: 'utf8' });
      assert.equal(res.status, 0, res.stderr);
      s = await waitFor(async () => { const st = await b.state(); return !st.scene.mediaPending && st; }, { what: 'rozetin kalkması' });
      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Bekliyorum' }] });
      assert.match(b.latestInbox().gmNotes.map((n) => `${n.level}:${n.text}`).join('\n'), /uyarı:Görsel Ajanı scene_t002_x işini üretemedi: içerik reddi/);
      assert.ok(fs.existsSync(path.join(b.dir, 'media_jobs', 'done', 'failed_scene_t002_x.json')));
    } catch (err) {
      err.message += `\n--- bridge output ---\n${b.output}`;
      throw err;
    } finally {
      await b.stop();
    }
  });
});
