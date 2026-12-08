import assert from 'node:assert/strict';
import test from 'node:test';
import { baseState, startBridge } from '../helpers.mjs';
import { chromium } from './browser-helpers.mjs';

test('Kodeks açık ve kapanmış izleri oyuncunun okuyacağı biçimde gösterir', async (t) => {
  const b = await startBridge({ state: baseState({ phase: 'playing' }) });
  t.after(() => b.stop());
  const browser = await chromium.launch({ channel: process.env.YD_HOST_BROWSER || 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1400, height: 800 } });
  await page.route('**/*', (route) => route.request().url().startsWith(b.base) ? route.continue() : route.abort());
  await page.goto(b.base, { waitUntil: 'domcontentloaded' });
  await page.evaluate(async () => {
    const { app } = await import('./state.js');
    const { renderCodex } = await import('./panels.js');
    const base = { cause: 'Verilen söz tutulmadı.', scope: 'Bahçe Mahallesi', effect: 'Defne kefil olmuyor.',
      repair: 'Eksik kutuları teslim edin.' };
    app.state = { codex: { traces: [
      { ...base, title: '<i>Bir söz</i>', openedTurn: 5 },
      { ...base, title: 'Telafi', openedTurn: 4, closedTurn: 6, outcome: 'Defne yeniden kefil oldu.' }
    ] } };
    document.getElementById('entryScreen').classList.add('hidden');
    document.getElementById('gameScreen').classList.remove('hidden');
    document.getElementById('tabCodex').classList.remove('hidden');
    renderCodex();
  });
  const cards = page.getByRole('region', { name: 'İzler' }).locator('[data-decision-trace]');
  assert.equal(await cards.count(), 2);
  const first = await cards.first().textContent();
  assert.match(first, /Açık/);
  assert.match(first, /Neden: Verilen söz tutulmadı/);
  assert.match(first, /Nerede: Bahçe Mahallesi/);
  assert.match(first, /Etkisi: Defne kefil olmuyor/);
  assert.match(first, /Nasıl kapanır: Eksik kutuları teslim edin/);
  assert.match(first, /<i>Bir söz<\/i>/);
  assert.equal(await cards.first().locator('i').count(), 0);
  assert.match(await cards.last().textContent(), /Nasıl kapandı: Defne yeniden kefil oldu/);
});
