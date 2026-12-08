import assert from 'node:assert/strict';
import test from 'node:test';
import { PERKS, STAT_KEYS, STAT_MAX } from '../../docs/items.js';
import { baseState, makePlayer, startBridge } from '../helpers.mjs';
import { chromium } from './browser-helpers.mjs';

test('Perkleri tamamlamış Host, açık stat artışını terfi penceresinden alır', async (t) => {
  const perks = PERKS.map(({ id }) => id);
  const stats = Object.fromEntries(STAT_KEYS.map((key) => [key, STAT_MAX]));
  const player = makePlayer('p_full', 'Deniz', {
    stats: { ...stats, int: 18 }, perks,
    pendingPromotion: { statPoints: 1, perks: 1, grantStat: true, grantPerk: true }
  });
  const b = await startBridge({ state: baseState({ phase: 'playing', players: { [player.id]: player } }) });
  t.after(() => b.stop());
  const browser = await chromium.launch({ channel: process.env.YD_HOST_BROWSER || 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
  await page.route('**/*', (route) => route.request().url().startsWith(b.base) ? route.continue() : route.abort());
  await page.goto(b.base, { waitUntil: 'domcontentloaded' });
  await page.evaluate(async ({ state, id, base, token }) => {
    const { app } = await import('./state.js');
    const { openPromotionModal } = await import('./promotion.js');
    Object.assign(app, { state, myPlayerId: id, role: 'host', bridgeBase: base, bridgeAvailable: true, hostToken: token });
    document.getElementById('entryScreen').classList.add('hidden');
    document.getElementById('gameScreen').classList.remove('hidden');
    openPromotionModal();
  }, { state: await b.state(), id: player.id, base: b.base, token: b.hostToken });
  const choices = page.locator('[data-promo-perk]');
  const confirm = page.locator('#btnConfirmPromotion');
  assert.equal(await choices.count(), 0);
  assert.equal(await confirm.isDisabled(), true);
  await page.locator('[data-promo-stat="int"]').click();
  assert.equal(await confirm.isEnabled(), true);
  const response = page.waitForResponse((r) => r.url().endsWith('/api/claim-promotion'));
  await confirm.click();
  assert.equal((await response).status(), 200);
  await page.locator('#promotionModal').waitFor({ state: 'hidden' });
  const result = (await b.state()).players[player.id];
  assert.equal(result.stats.int, STAT_MAX);
  assert.deepEqual(result.perks, perks);
  assert.equal(result.pendingPromotion, null);
});
