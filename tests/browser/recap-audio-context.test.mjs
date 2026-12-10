import assert from 'node:assert/strict';
import test from 'node:test';
import { startBridge } from '../helpers.mjs';
import { chromium } from './browser-helpers.mjs';

test('misafir, değişen özetten sonra ulaşan eski ses dosyasını çalmaz', async (t) => {
  const bridge = await startBridge();
  t.after(() => bridge.stop());
  const browser = await chromium.launch({ channel: process.env.YD_HOST_BROWSER || 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.route('**/*', (route) => route.request().url().startsWith(bridge.base) ? route.continue() : route.abort());
  await page.goto(bridge.base, { waitUntil: 'domcontentloaded' });
  const result = await page.evaluate(async () => {
    const { app, audio } = await import('./state.js');
    const { handleHostMessage } = await import('./session.js');
    const plays = [];
    audio.playNarrationAudio = (id, url) => plays.push([id, url]);
    const lateUrl = '/media/old.ogg';
    const currentUrl = '/media/current.ogg';
    app.state = { ...app.state, recap: { title: 'Yeni', summary: 'Yeni', audioUrl: null } };
    const deliver = (key) => {
      app.requestedMedia.add(key);
      app.pendingPlayAudio = { id: '__recap__', url: key, filter: 'clean' };
      handleHostMessage({ type: 'media_chunk', key, mime: 'audio/ogg', idx: 0, total: 1, data: new Uint8Array([0, 0]) });
    };
    deliver(lateUrl);
    const oldWasCached = app.mediaCache.has(lateUrl);
    const oldPlayCount = plays.length;
    app.state.recap.audioUrl = currentUrl;
    deliver(currentUrl);
    return { oldWasCached, oldPlayCount, currentPlayed: plays.length === 1 &&
      plays[0][0] === '__recap__' && plays[0][1] === app.mediaCache.get(currentUrl) };
  });
  assert.deepEqual(result, { oldWasCached: true, oldPlayCount: 0, currentPlayed: true });
});
