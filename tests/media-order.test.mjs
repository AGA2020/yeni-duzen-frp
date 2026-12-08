import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { JOB_TIMEOUT_MS, claimNextJob, jobFile, pendingSummary, writeResult } from '../bridge/media-jobs.mjs';
import { autoMediaRequests } from '../bridge/server/auto-media.mjs';
import { baseState, startBridge, waitFor } from './helpers.mjs';

const scenePatch = { title: 'Depo', summary: 'Beton zemine dar pencerelerden ışık vuruyor.' };
const tacticalMapPatch = {
  title: 'Depo Katı', replace: true,
  props: [
    { id: 'rampa', label: 'Rampa', kind: 'exit', x: 10, y: 50 },
    { id: 'kasa', label: 'Kasa', kind: 'cover', x: 42, y: 32 }
  ]
};
const scene = { kind: 'scene', id: 'depo', prompt: 'Pencerelerden ışık alan bir beton depo.' };
const battlemap = { kind: 'battlemap', id: 'depo', prompt: 'Beton deponun solunda rampa ve ortasında kasa.' };
const image = { kind: 'image', prompt: 'Paslı bir metal panonun yakın planı.' };

test('otomatik isteklerde tek yer kalırsa sahne yerine krokiye ayrılır', () => {
  const state = { scene: scenePatch, tacticalMap: tacticalMapPatch };
  const reply = { scenePatch, tacticalMapPatch };
  assert.deepEqual(autoMediaRequests(state, reply).map((r) => r.kind), ['battlemap', 'scene']);
  assert.deepEqual(autoMediaRequests(state, { ...reply, mediaRequests: [image, image] }).map((r) => r.kind), ['battlemap']);
});

for (const [title, mediaRequests] of [
  ['iki istek de otomatik', []],
  ['sahneyi GM istedi', [scene]],
  ['krokiyi GM istedi', [battlemap]],
  ['GM sahneyi önce yazdı', [scene, battlemap, image]]
]) {
  test(`kroki teslim edilene kadar başka ajan aynı cevabın sahnesini alamaz (${title})`, async () => {
    const bridge = await startBridge({ state: baseState({ phase: 'playing' }) });
    try {
      const state = await bridge.gmReply({ scenePatch, tacticalMapPatch, mediaRequests });
      const dir = path.join(bridge.dir, 'media_jobs');
      const mapId = state.tacticalMap.backdropPending;
      const sceneId = state.scene.mediaPending;
      assert.ok(mapId && sceneId);
      assert.equal(claimNextJob(dir, Date.now(), { agent: 'first' })?.id, mapId);
      if (mediaRequests.includes(image)) assert.equal(claimNextJob(dir, Date.now(), { agent: 'second' })?.kind, 'image');
      assert.equal(claimNextJob(dir, Date.now(), { agent: 'second' }), null);

      const backdrop = '/media/test-map.jpg';
      fs.mkdirSync(path.join(bridge.dir, 'media'), { recursive: true });
      fs.writeFileSync(path.join(bridge.dir, backdrop), 'test image');
      writeResult(dir, mapId, { status: 'done', url: backdrop });
      assert.equal((await waitFor(() => claimNextJob(dir, Date.now(), { agent: 'second' }))).id, sceneId);
      await waitFor(async () => (await bridge.state()).tacticalMap.backdropUrl === backdrop);
    } finally {
      await bridge.stop();
    }
  });
}

test('sahnenin süresi krokiyi beklerken işlemez ve kroki kesin olarak başarısız olursa sahne açılır', async () => {
  const bridge = await startBridge({ state: baseState({ phase: 'playing' }) });
  try {
    const state = await bridge.gmReply({ scenePatch, tacticalMapPatch });
    const dir = path.join(bridge.dir, 'media_jobs');
    const mapId = state.tacticalMap.backdropPending;
    const sceneId = state.scene.mediaPending;
    const file = jobFile(dir, sceneId);
    const job = JSON.parse(fs.readFileSync(file, 'utf8'));
    fs.writeFileSync(file, JSON.stringify({ ...job, createdAt: new Date(Date.now() - JOB_TIMEOUT_MS - 1000).toISOString() }));

    claimNextJob(dir, Date.now(), { agent: 'first' });
    writeResult(dir, mapId, { status: 'failed', quota: true, agent: 'first' });
    assert.equal(claimNextJob(dir, Date.now(), { agent: 'second' }), null, 'kota hatası teslim sayılmaz');
    await waitFor(async () => (await bridge.state()).mediaQuota);
    assert.equal(pendingSummary(dir).find((entry) => entry.id === sceneId)?.waitingForBattlemap, true);
    assert.equal(claimNextJob(dir, Date.now(), { agent: 'second' })?.id, mapId);
    writeResult(dir, mapId, { status: 'failed', reason: 'Üretim hatası', agent: 'second' });

    await waitFor(() => pendingSummary(dir)?.some((entry) => entry.id === sceneId && !entry.waitingForBattlemap && entry.ageSec < 10));
    assert.equal(claimNextJob(dir, Date.now(), { agent: 'second' })?.id, sceneId);
  } finally {
    await bridge.stop();
  }
});
