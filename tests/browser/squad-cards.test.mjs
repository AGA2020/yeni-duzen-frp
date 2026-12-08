import assert from 'node:assert/strict';
import test from 'node:test';
import { baseState, makePlayer, startBridge } from '../helpers.mjs';
import { chromium } from './browser-helpers.mjs';

test('Beş kişilik timde boş rozet satırı yer kaplamaz, dolu rozetler kesilmez', async (t) => {
  const players = Object.fromEntries(['Deniz', 'Bora', 'Ekin', 'Mete', 'Duru'].map((name, i) => {
    const id = `p_${i}`;
    return [id, makePlayer(id, name, i === 4 ? { statusEffects: ['Yorgun', 'Üşümüş', 'Yaralı'] } : {})];
  }));
  const b = await startBridge({ state: baseState({ phase: 'playing', players }) });
  t.after(() => b.stop());
  const browser = await chromium.launch({ channel: process.env.YD_HOST_BROWSER || 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1600, height: 1280 } });
  await page.route('**/*', (route) => route.request().url().startsWith(b.base) ? route.continue() : route.abort());
  await page.goto(b.base, { waitUntil: 'domcontentloaded' });
  await page.evaluate(async (state) => {
    const { app } = await import('./state.js');
    const { renderSquadAndSheet } = await import('./render.js');
    Object.assign(app, { state, myPlayerId: 'p_0', role: 'host' });
    document.getElementById('entryScreen').classList.add('hidden');
    document.getElementById('gameScreen').classList.remove('hidden');
    renderSquadAndSheet();
  }, await b.state());
  const list = page.locator('#hudSquadList');
  const cards = list.locator('.squad-member');
  assert.equal(await cards.count(), 5);
  const stats = await list.evaluate((el) => {
    const cards = [...el.querySelectorAll('.squad-member')];
    const first = cards[0];
    const last = cards.at(-1);
    const compact = first.getBoundingClientRect();
    const font = getComputedStyle(first.querySelector('.sm-name')).fontSize;
    const tall = last.getBoundingClientRect();
    const bottomBadge = Math.max(...[...last.querySelectorAll('.sm-effects .badge')].map((e) => e.getBoundingClientRect().bottom));
    const listHeight = el.scrollHeight;
    const available = el.clientHeight;
    const old = document.createElement('style');
    old.textContent = '.squad-member {height:104px} .sm-effects:empty {display:flex} .sm-effects {height:18px}';
    document.head.append(old);
    const before = first.getBoundingClientRect();
    const beforeFont = getComputedStyle(first.querySelector('.sm-name')).fontSize;
    const oldListHeight = el.scrollHeight;
    old.remove();
    return { height: compact.height, beforeHeight: before.height, width: compact.width, beforeWidth: before.width,
      font, beforeFont, firstBadgeRow: getComputedStyle(first.querySelector('.sm-effects')).display,
      bottomBadge, cardBottom: tall.bottom, listHeight, available, oldListHeight };
  });
  assert.equal(stats.firstBadgeRow, 'none');
  assert.ok(stats.beforeHeight - stats.height >= 18, JSON.stringify(stats));
  assert.equal(stats.width, stats.beforeWidth);
  assert.equal(stats.font, stats.beforeFont);
  assert.ok(stats.cardBottom >= stats.bottomBadge, 'durum rozetleri kırpılmaz');
  assert.ok(stats.listHeight <= stats.available && stats.oldListHeight > stats.available, JSON.stringify(stats));
  assert.equal(await cards.first().locator('.btn-afk-mini').isVisible(), true);
  await page.setViewportSize({ width: 1600, height: 900 });
  await cards.last().getByText('Yorgun').scrollIntoViewIfNeeded();
  assert.equal(await cards.last().getByText('Yorgun').isVisible(), true);
});
