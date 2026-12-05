// v4.67: Otomatik portre/sahne görseli ve Hazırlık Ajanının oturum öncesi görselleri (4 Aralık incelemesi 24).
// 4 Aralık: beş NPC defalarca konuştu ama portresiz kaldı; yeni mekânlar eski stok videoda geçti.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { AUTO_PORTRAIT_MIN_LINES, autoMediaRequests, npcLineCounts, portraitPrompt, rememberAutoMedia, scenePrompt } from '../bridge/server/auto-media.mjs';
import { applyMediaResult } from '../bridge/media-jobs.mjs';
import { baseState, makePlayer, startBridge, waitFor } from './helpers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const JOB_CLI = path.join(ROOT, 'bridge', 'media-job.mjs');
const JPG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==', 'base64');
const MAYA = { id: 'maya', name: 'Maya', role: 'Liman kaçakçısı', notes: 'Otuzlarında, kısa kesilmiş saçlar, yağ lekeli deri ceket, sol kaşında yara izi.' };
const KERIM = { id: 'kerim', name: 'Kerim', role: 'Eski polis', notes: 'Ellilerinde, gri sakal, yıpranmış üniforma ceketi, yorgun gözler.' };
const line = (npcId) => ({ type: 'npc', speaker: npcId, npcId, text: 'Konuşuyor.' });

function scenario(over = {}) {
  return {
    turnNumber: 3,
    scene: { title: 'Liman Deposu', summary: 'Paslı vinçler, sodyum ışığı ve ıslak beton; uzaktan devriye düdükleri.' },
    codex: { npcs: [MAYA, KERIM, { id: 'demir', name: 'Demir', portrait: '/media/demir.jpg' }] },
    feed: [line('maya'), line('kerim'), line('maya'), line('demir'), line('demir'), line('kerim'), line('maya')],
    ...over
  };
}

test('prompt yalnız açık bilgiden: kodeks adı/rol/not, sahne başlığı/özeti', () => {
  assert.match(portraitPrompt(MAYA), /^Maya portresi, Liman kaçakçısı\. Otuzlarında.*yara izi\. Göğüsten yukarı/);
  assert.equal(scenePrompt({ title: 'Avlu' }), '', 'özet yoksa sahne isteği yok');
  assert.match(scenePrompt({ title: 'Avlu', subtitle: 'Gece', atmosphere: 'Yağmur ve sis.' }), /^Avlu — Gece\. Yağmur ve sis\./);
  assert.deepEqual([...npcLineCounts(scenario().feed)], [['maya', 3], ['kerim', 2], ['demir', 2]]);
  assert.deepEqual([...npcLineCounts([{ type: 'narration', npcId: 'maya' }, { type: 'broadcast', npcId: 'maya' }])], [['maya', 1]]);
  assert.equal(AUTO_PORTRAIT_MIN_LINES, 2);
});

test('otomatik istek: yeni mekâna sahne, en çok konuşan portresize portre; GM seçimi, kota, hafıza ve autoMedia:false', () => {
  const st = scenario();
  const moved = { scenePatch: { title: 'Liman Deposu' } };
  const out = autoMediaRequests(st, moved, { prevSceneTitle: 'Avlu' });
  assert.deepEqual(out.map((r) => [r.kind, r.auto, r.npcId || r.title]), [['scene', 'scene', 'Liman Deposu'], ['portrait', 'portrait', 'maya']]);
  assert.match(out[0].prompt, /^Liman Deposu\. Paslı vinçler/);
  assert.equal(out[1].id, 'auto_maya');
  assert.equal(out[1].lines, 3);

  assert.deepEqual(autoMediaRequests(st, { ...moved, autoMedia: false }, { prevSceneTitle: 'Avlu' }), [], 'GM istemedi');
  assert.deepEqual(autoMediaRequests({ ...st, mediaQuota: { agents: ['a'] } }, moved, { prevSceneTitle: 'Avlu' }), [], 'kota dolu');
  assert.deepEqual(autoMediaRequests(st, { scenePatch: { title: 'Liman Deposu', video: 'rain' } }, { prevSceneTitle: 'Avlu' }).map((r) => r.kind), ['portrait'], 'GM video seçti');
  assert.deepEqual(autoMediaRequests(st, { scenePatch: { title: 'Liman Deposu' }, mediaRequests: [{ kind: 'scene', prompt: 'x' }, { kind: 'portrait', npcId: 'maya', prompt: 'y' }] }, { prevSceneTitle: 'Avlu' })
    .map((r) => r.npcId), ['kerim'], 'GM sahneyi ve Maya’yı kendisi istedi → yalnız Kerim');
  assert.deepEqual(autoMediaRequests(st, {}, { prevSceneTitle: 'Liman Deposu' }).map((r) => r.kind), ['portrait'], 'aynı mekân: sahne yok');
  assert.deepEqual(autoMediaRequests(st, {}, { pending: [{ kind: 'portrait', target: { npcId: 'maya' } }] }).map((r) => r.npcId), ['kerim'], 'Maya’nın işi zaten bekliyor');
  assert.deepEqual(autoMediaRequests({ ...st, feed: [line('maya')] }, {}), [], 'tek replik yetmez');

  rememberAutoMedia(st, out);
  assert.deepEqual(st.autoMedia, { portraits: ['maya'], scenes: ['Liman Deposu'] });
  assert.deepEqual(autoMediaRequests(st, moved, { prevSceneTitle: 'Avlu' }).map((r) => r.npcId), ['kerim'], 'bir kez ısmarlanan bir daha istenmez');
});

test('hazırlık görseli: sahne/battlemap yerleşmez, GM’e not döner', () => {
  const st = { scene: { title: 'Depo', mediaPending: 'x' }, tacticalMap: { backdropUrl: '/media/eski.jpg' } };
  const r = applyMediaResult(st, { id: 'battlemap_t000_hz_depo', kind: 'battlemap', kindLabel: 'Battlemap', prep: true, prompt: 'Depo zemini' }, '/media/battlemap_t000_hz_depo.jpg');
  assert.equal(r.applied, false);
  assert.match(r.note, /Hazırlık görseli hazır: \/media\/battlemap_t000_hz_depo\.jpg.*tacticalMapPatch\.backdropUrl/);
  assert.equal(st.tacticalMap.backdropUrl, '/media/eski.jpg');
});

test('köprü: iki kez konuşan portresiz NPC ve görselsiz yeni mekân için iş açılır; autoMedia:false bastırır; hazırlık isteği CLI ile', async () => {
  const b = await startBridge({ state: baseState({ phase: 'playing', turnNumber: 1, players: { p_ali: makePlayer('p_ali', 'Ali') }, codex: { npcs: [MAYA, KERIM], intel: [], fallen: [] } }) });
  const env = { ...process.env, YD_CAMPAIGN_DIR: b.dir };
  const jobs = () => b.files('media_jobs').filter((f) => !f.endsWith('.result.json') && f !== 'agents.json');
  const notes = () => b.latestInbox().gmNotes.map((x) => `${x.level}:${x.text}`).join('\n');
  try {
    await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Maya’ya soruyorum.' }] });
    let s = await b.gmReply({ autoMedia: false, scenePatch: { title: 'İskele', summary: 'Çürümüş tahtalar, siyah su, kırık fenerler.' }, feedEntries: [{ type: 'npc', speaker: 'Maya', text: 'Ne istiyorsun?' }, { type: 'npc', speaker: 'Maya', text: 'Çabuk ol.' }] });
    assert.deepEqual(jobs(), [], 'autoMedia:false → iş yok');
    assert.equal(s.autoMedia, undefined);

    await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Depoya geçiyoruz.' }] });
    s = await b.gmReply({ scenePatch: { title: 'Liman Deposu', summary: 'Paslı vinçler, sodyum ışığı ve ıslak beton.' }, feedEntries: [{ type: 'npc', speaker: 'Kerim', text: 'Burası temiz.' }] });
    const opened = jobs();
    assert.equal(opened.length, 2, opened.join());
    assert.ok(opened.includes('portrait_t003_auto_maya.json'), opened.join());
    const sceneJob = opened.find((f) => f.startsWith('scene_t003_auto'));
    assert.ok(sceneJob);
    assert.equal(s.scene.mediaPending, sceneJob.replace('.json', ''));
    assert.deepEqual(s.autoMedia, { portraits: ['maya'], scenes: ['Liman Deposu'] });
    const portraitJob = JSON.parse(fs.readFileSync(path.join(b.dir, 'media_jobs', 'portrait_t003_auto_maya.json'), 'utf8'));
    assert.match(portraitJob.prompt, /^Maya portresi, Liman kaçakçısı/);
    await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Bakınıyorum.' }] });
    assert.match(notes(), /bilgi:🤖 Köprü otomatik görsel ısmarladı: "Liman Deposu" sahne görseli .* · Maya portresi \(2 repliği var/);

    // Hazırlık Ajanı: battlemap yerleşmez, portre NPC'ye eklenir
    let res = spawnSync(process.execPath, [JOB_CLI, 'request', 'battlemap', 'Liman iskelesi, kuşbakışı, konteyner sıraları ve vinç rayları.', '--id', 'iskele'], { env, encoding: 'utf8' });
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /Ismarlandı: battlemap_t003_hz_iskele → hazır olunca \/media\/battlemap_t003_hz_iskele\.jpg \(kendiliğinden yerleşmez/);
    const prepJob = JSON.parse(fs.readFileSync(path.join(b.dir, 'media_jobs', 'battlemap_t003_hz_iskele.json'), 'utf8'));
    assert.equal(prepJob.prep, true);
    assert.equal(prepJob.sessionId, null);
    res = spawnSync(process.execPath, [JOB_CLI, 'request', 'battlemap', 'Başka bir istek, aynı kısa ad.', '--id', 'iskele'], { env, encoding: 'utf8' });
    assert.notEqual(res.status, 0, 'aynı ad ikinci kez açılmaz');
    assert.match(res.stderr + res.stdout, /zaten var/);
    res = spawnSync(process.execPath, [JOB_CLI, 'request', 'portrait', 'Ellilerinde, gri sakal, yıpranmış üniforma ceketi.', '--npc', 'kerim'], { env, encoding: 'utf8' });
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /portrait_t003_hz_kerim.*NPC dosyasına kendiliğinden eklenir/);

    for (const id of ['battlemap_t003_hz_iskele', 'portrait_t003_hz_kerim']) {
      fs.writeFileSync(path.join(b.dir, 'media', `${id}.jpg`), JPG);
      res = spawnSync(process.execPath, [JOB_CLI, 'done', id, `campaign/media/${id}.jpg`], { env, encoding: 'utf8' });
      assert.equal(res.status, 0, res.stderr);
    }
    s = await waitFor(async () => { const st = await b.state(); return st.codex.npcs.find((n) => n.id === 'kerim')?.portrait && st; }, { what: 'Kerim portresi', timeout: 15000 });
    assert.match(s.codex.npcs.find((n) => n.id === 'kerim').portrait, /portrait_t003_hz_kerim\.jpg/);
    assert.notEqual(s.tacticalMap?.backdropUrl, '/media/battlemap_t003_hz_iskele.jpg', 'hazırlık battlemap’i kendiliğinden yerleşmedi');
    await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Sessizlik.' }] });
    await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Devam.' }] });
    assert.match(notes(), /🗂️ Hazırlık görseli hazır: \/media\/battlemap_t003_hz_iskele\.jpg/);
  } catch (err) {
    err.message += `\n--- bridge output ---\n${b.output}`;
    throw err;
  } finally {
    await b.stop();
  }
});
