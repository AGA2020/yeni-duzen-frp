import assert from 'node:assert/strict';
import test from 'node:test';
import { baseState, makePlayer, startBridge } from '../helpers.mjs';
import { chromium } from './browser-helpers.mjs';

test('trait ikonları tek sırada kalır, ad ve etki fareyle veya odaklanınca açılır', { timeout: 90_000 }, async (t) => {
  const player = makePlayer('p_trait', 'Deniz', {
    archetypeId: 'defector', perks: ['sharpshooter', 'hardened', 'ghost_step']
  });
  const state = baseState({ phase: 'playing', players: { [player.id]: player } });
  const bridge = await startBridge({ state });
  t.after(() => bridge.stop());
  const browser = await chromium.launch({ channel: process.env.YD_HOST_BROWSER || 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  await page.route('**/*', (route) => route.request().url().startsWith(bridge.base) ? route.continue() : route.abort());
  await page.goto(bridge.base, { waitUntil: 'domcontentloaded' });
  await page.evaluate(async ({ state, playerId }) => {
    const { app } = await import('./state.js');
    const { renderSquadAndSheet, showGameScreen } = await import('./render.js');
    app.state = state;
    app.myPlayerId = playerId;
    app.statsCollapsed = true;
    showGameScreen();
    renderSquadAndSheet();
  }, { state, playerId: player.id });

  const row = page.locator('#myPerksRow');
  const badges = row.locator('.perk-chip');
  const tooltips = row.getByRole('tooltip', { includeHidden: true });
  assert.deepEqual(await badges.allTextContents(), ['📡', '🎯', '🛡️', '👤']);
  assert.deepEqual(await badges.evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label'))), [
    'Asayiş Protokolü', 'Keskin Nişancı', 'Zırhlı İrade', 'Gölge Adım'
  ]);
  assert.equal(await row.getByRole('tooltip').count(), 0);
  await badges.first().hover();
  await tooltips.first().waitFor({ state: 'visible' });
  assert.match(await tooltips.first().textContent(), /Asayiş Protokolü.*Asayişe karşı blöf/s);
  await page.mouse.move(0, 0);
  await tooltips.first().waitFor({ state: 'hidden' });

  await badges.nth(1).focus();
  await tooltips.nth(1).waitFor({ state: 'visible' });
  assert.match(await tooltips.nth(1).textContent(), /Keskin Nişancı.*Tam siperde ateşli silah/s);
  await page.evaluate(async () => (await import('./render.js')).renderSquadAndSheet());
  assert.equal(await badges.nth(1).evaluate((button) => button === document.activeElement), true);
  await badges.nth(1).blur();
  await tooltips.nth(1).waitFor({ state: 'hidden' });

  const layout = () => row.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    const boxes = [...element.querySelectorAll('.perk-chip')].map((badge) => badge.getBoundingClientRect());
    return {
      rows: new Set(boxes.map((box) => box.top)).size,
      fits: boxes.every((box) => box.left >= bounds.left && box.right <= bounds.right + 1)
    };
  });
  assert.deepEqual(await layout(), { rows: 1, fits: true });

  await page.evaluate(() => { document.documentElement.style.fontSize = '20px'; });
  assert.deepEqual(await layout(), { rows: 1, fits: true });

  await row.evaluate((element) => { element.style.width = '128px'; });
  assert.deepEqual(await layout(), { rows: 1, fits: true });
});
