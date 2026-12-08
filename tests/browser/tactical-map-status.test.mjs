import assert from 'node:assert/strict';
import test from 'node:test';
import { baseState, makePlayer, startBridge } from '../helpers.mjs';
import { chromium } from './browser-helpers.mjs';

test('Kroki olmayan kamp ile zemini çizilen kroki ayrı durumlar gösterir', async (t) => {
  const player = makePlayer('p1', 'Deniz');
  const state = baseState({ phase: 'playing', players: { [player.id]: player }, camp: { label: 'Sığınak' }, tacticalMap: null });
  const b = await startBridge({ state });
  t.after(() => b.stop());
  const browser = await chromium.launch({ channel: process.env.YD_HOST_BROWSER || 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.route('**/*', (route) => route.request().url().startsWith(b.base) ? route.continue() : route.abort());
  await page.goto(b.base, { waitUntil: 'domcontentloaded' });
  await page.evaluate(async (initial) => {
    const { app } = await import('./state.js');
    const { renderTacticalMap, openMapModal } = await import('./panels.js');
    app.state = initial;
    app.myPlayerId = 'p1';
    document.getElementById('entryScreen').classList.add('hidden');
    document.getElementById('gameScreen').classList.remove('hidden');
    renderTacticalMap();
    openMapModal('tactical');
  }, await b.state());

  assert.equal(await page.locator('#tacticalMapTitle').textContent(), 'Bu sahnede kroki yok');
  assert.equal(await page.locator('#tacticalBackdropPending').isVisible(), false);
  assert.equal(await page.locator('#mapModalBackdropPending').isVisible(), false);
  await page.locator('#mapModalSvg').getByText('BU SAHNEDE KROKİ YOK').waitFor({ state: 'visible' });

  await page.evaluate(async () => {
    const { app } = await import('./state.js');
    const { renderTacticalMap, renderMapModal } = await import('./panels.js');
    app.state.tacticalMap = { title: 'Sığınak', tokens: [], props: [], zones: [], backdropPending: 'test' };
    app.tacticalCollapsed = null;
    renderTacticalMap();
    renderMapModal();
  });

  assert.equal(await page.locator('#tacticalMapTitle').textContent(), 'Sığınak');
  assert.match(await page.locator('#tacticalBackdropPending').textContent(), /Zemin çiziliyor/);
  assert.equal(await page.locator('#tacticalBackdropPending').isVisible(), true);
  assert.equal(await page.locator('#mapModalBackdropPending').isVisible(), true);
  await page.locator('#tacticalMapSvg .tac-token[data-tac-id="p1"]').waitFor({ state: 'attached' });

  await page.evaluate(async () => {
    const { app } = await import('./state.js');
    const { renderTacticalMap, renderMapModal } = await import('./panels.js');
    app.state.tacticalMap.backdropUrl = 'assets/battlemap_3rd_avenue.jpg';
    renderTacticalMap();
    renderMapModal();
  });
  assert.equal(await page.locator('#tacticalBackdropPending').isVisible(), false);
  assert.equal(await page.locator('#mapModalBackdropPending').isVisible(), false);
});
