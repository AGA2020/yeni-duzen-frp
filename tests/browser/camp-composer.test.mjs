import assert from 'node:assert/strict';
import test from 'node:test';
import { baseState, makePlayer, startBridge } from '../helpers.mjs';
import { chromium } from './browser-helpers.mjs';

test('Kamp durumu hamle menüsünün yanında görünür ve etkinlik seçimi çalışır', async (t) => {
  const player = makePlayer('p1', 'Deniz');
  const camp = { label: 'Yayla Sığınağı — Zafer Gecesi' };
  const state = baseState({
    phase: 'playing', players: { [player.id]: player }, camp: { ...camp, chatNpcIds: ['maya'], interrogationNpcIds: ['kael'] },
    codex: { npcs: [
      { id: 'chairman', name: 'Chairman Henrik Solberg' }, { id: 'kuzgun', name: 'Kuzgun' },
      { id: 'kael', name: 'Kael', custody: 'held' }, { id: 'maya', name: 'Maya' },
      { id: 'remote', name: 'Uzaktaki Tutsak', custody: 'held' }
    ] },
    tacticalMap: { tokens: [{ id: 'kuzgun', side: 'ally' }, { id: 'kael', side: 'npc' }] }
  });
  const b = await startBridge({ state });
  t.after(() => b.stop());
  const browser = await chromium.launch({ channel: process.env.YD_HOST_BROWSER || 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1680, height: 900 } });
  await page.route('**/*', (route) => route.request().url().startsWith(b.base) ? route.continue() : route.abort());
  await page.goto(b.base, { waitUntil: 'domcontentloaded' });
  await page.evaluate(async (initial) => {
    const { app } = await import('./state.js');
    const { renderComposer } = await import('./composer.js');
    app.state = initial;
    app.myPlayerId = 'p1';
    document.getElementById('entryScreen').classList.add('hidden');
    document.getElementById('gameScreen').classList.remove('hidden');
    renderComposer();
  }, await b.state());

  const menu = page.locator('#campActivitySelect');
  assert.deepEqual(await menu.locator('optgroup[label$="Sohbet"] option').allTextContents(), ['Kuzgun', 'Maya']);
  assert.deepEqual(await menu.locator('optgroup[label$="Sorgula"] option').allTextContents(), ['Kael']);
  const status = page.locator('#campPickerWrap #campStatusLabel');
  assert.equal(await page.locator('#campBanner').count(), 0);
  assert.equal(await menu.locator('option:checked').textContent(), 'Bu tur etkinlik seç');
  assert.equal(await status.textContent(), `${camp.label} · Tehlike sayaçları durdu`);
  const menuBounds = await menu.boundingBox();
  const statusBounds = await status.boundingBox();
  assert.ok(statusBounds.x >= menuBounds.x + menuBounds.width - 1);
  assert.ok(Math.abs(statusBounds.y + statusBounds.height / 2 - menuBounds.y - menuBounds.height / 2) <= 2);

  await menu.selectOption({ label: 'Kael' });
  const interrogation = await page.evaluate(async () => {
    document.getElementById('actionInput').value = 'Emri kimden aldığını soruyorum.';
    return (await import('./composer.js')).composeActionText();
  });
  assert.equal(interrogation, 'Emri kimden aldığını soruyorum. [Kamp: Sorgula → Kael]');
  await page.locator('#actionInput').fill('');

  await menu.selectOption('dinlen');
  const action = await page.evaluate(async () => (await import('./composer.js')).composeActionText());
  assert.match(action, /Kampta dinleniyorum.*\[Kamp: Dinlen\]/);

  const narrow = await page.evaluate(async () => {
    document.querySelector('.action-composer').style.width = '280px';
    const { app } = await import('./state.js');
    const { renderComposer } = await import('./composer.js');
    app.state.camp = { label: 'Yüksek Yayla Sığınağı — Yeraltı Ekibi Geçici Toplanma ve Dinlenme Noktası' };
    renderComposer();
    const toolbar = document.querySelector('.composer-toolbar');
    const label = document.getElementById('campStatusLabel');
    return { toolbar: toolbar.getBoundingClientRect().right, label: label.getBoundingClientRect().right };
  });
  assert.ok(narrow.label <= narrow.toolbar + 1, 'uzun kamp adı dar araç çubuğundan taşmaz');

  await page.evaluate(async () => {
    const { app } = await import('./state.js');
    const { renderComposer } = await import('./composer.js');
    app.state.players.p1.alive = false;
    renderComposer();
  });
  assert.equal(await page.locator('#deadBanner #campStatusLabel').isVisible(), true);
  assert.equal(await menu.isVisible(), false);

  await page.evaluate(async () => {
    const { app } = await import('./state.js');
    const { renderComposer } = await import('./composer.js');
    app.state.players.p1.alive = true;
    delete app.state.camp;
    renderComposer();
  });
  assert.equal(await status.isVisible(), false);
  assert.equal(await menu.isVisible(), false);
  assert.equal(await menu.inputValue(), '');
});
