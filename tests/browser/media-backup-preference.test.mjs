import test from 'node:test';
import assert from 'node:assert/strict';
import { baseState, startBridge } from '../helpers.mjs';
import { chromium } from './browser-helpers.mjs';

test('Host görsel bandını kapatır, yenilemede kapalı kalır ve ayarlardan açılır', async (t) => {
  const b = await startBridge({ state: baseState({ phase: 'playing' }) });
  t.after(() => b.stop());
  const browser = await chromium.launch({ channel: process.env.YD_HOST_BROWSER || 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1400, height: 800 } });
  await page.route('**/*', (route) => route.request().url().startsWith(b.base) ? route.continue() : route.abort());
  const state = { ...await b.state(), mediaIdle: { jobs: 2, oldestMin: 3 } };
  async function load() {
    await page.goto(b.base, { waitUntil: 'domcontentloaded' });
    await page.locator('#bridgeStatusPill.online').waitFor({ state: 'visible' });
    await page.evaluate(async ({ state, token }) => {
      const { app } = await import('./state.js');
      const { renderMediaQuotaBanner } = await import('./host-tools.js');
      Object.assign(app, { role: 'host', state, hostToken: token });
      renderMediaQuotaBanner();
    }, { state, token: b.hostToken });
  }
  await load();
  const banner = page.locator('#mediaQuotaBanner');
  await banner.waitFor({ state: 'visible' });
  const saved = page.waitForResponse((r) => r.url().endsWith('/api/media-preferences') && r.request().method() === 'POST');
  await banner.getByRole('button', { name: 'Yedeği kapat' }).click();
  assert.equal((await (await saved).json()).backupEnabled, false);
  await banner.waitFor({ state: 'hidden' });
  await load();
  await page.evaluate(async () => (await import('./host-tools.js')).openSavesModal());
  await banner.waitFor({ state: 'hidden' });
  const toggle = page.getByRole('checkbox', { name: 'Codex görsel yedeği' });
  assert.equal(await toggle.isChecked(), false);
  const restored = page.waitForResponse((r) => r.url().endsWith('/api/media-preferences') && r.request().method() === 'POST');
  await toggle.check();
  assert.equal((await (await restored).json()).backupEnabled, true);
  await page.locator('#savesModal').evaluate((element) => element.classList.add('hidden'));
  await banner.waitFor({ state: 'visible' });
});
