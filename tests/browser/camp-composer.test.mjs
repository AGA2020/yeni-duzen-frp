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

test('Kısa ekranda iki kamp sohbeti krokiden ayrı kalır ve hamle kutusuna kaydırılır', async (t) => {
  const player = makePlayer('p1', 'Deniz');
  const state = baseState({
    phase: 'playing',
    turnNumber: 3,
    players: { [player.id]: player },
    scene: { title: 'Yayla Sığınağı — Kamp Avlusu' },
    camp: { label: 'Yayla Sığınağı' },
    tacticalMap: { title: 'Yayla Sığınağı — Kamp Avlusu', props: [], tokens: [] },
    liveScenes: [
      { id: 'suna', npcName: 'Suna Kaya', npcRole: 'Anadolu Dağ Hattı komutanı', status: 'live', participantIds: ['p1'],
        escortTargets: [{ id: 'radyo', label: 'Radyo Kulübesi (Harita Masası)' }] },
      { id: 'kael', npcName: 'Asayiş Subayı Kael', npcRole: 'Eski Sektör 04 Sevkiyat Komutanı (Esir)', status: 'live', participantIds: [] }
    ]
  });
  const b = await startBridge({ state: baseState() });
  t.after(() => b.stop());
  const browser = await chromium.launch({ channel: process.env.YD_HOST_BROWSER || 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1180, height: 600 } });
  await page.route('**/*', (route) => route.request().url().startsWith(b.base) ? route.continue() : route.abort());
  await page.goto(b.base, { waitUntil: 'domcontentloaded' });
  await page.evaluate(async (initial) => {
    const { app } = await import('./state.js');
    const { renderAll } = await import('./render.js');
    app.state = initial;
    app.myPlayerId = 'p1';
    app.role = 'client';
    document.getElementById('entryScreen').classList.add('hidden');
    document.getElementById('gameScreen').classList.remove('hidden');
    renderAll();
    // Bağlantı kurmadan, canlı konuşmanın en çok dört altyazı satırlık halini göster.
    const subtitles = document.querySelector('[data-live-scene-id="suna"] .live-subs');
    subtitles.classList.remove('hidden');
    for (let i = 0; i < 4; i++) {
      const line = document.createElement('p');
      line.className = 'live-line';
      line.textContent = 'Suna: Harita masasına geçince yarınki hazırlıkları da konuşalım. '.repeat(i % 2 + 1);
      subtitles.append(line);
    }
  }, state);

  const mapHeader = await page.locator('.pinned-tactical-head').boundingBox();
  const live = await page.locator('#liveSceneBand').boundingBox();
  assert.ok(mapHeader.y + mapHeader.height <= live.y, 'kroki başlığı sohbet alanına taşmaz');
  const center = page.locator('.hud-col-center');
  assert.equal(await center.evaluate((el) => el.scrollHeight > el.clientHeight && getComputedStyle(el).overflowY === 'auto'), true);
  await page.locator('#campActivitySelect').scrollIntoViewIfNeeded();
  assert.ok(await center.evaluate((el) => el.scrollTop > 0), 'kamp menüsüne kaydırılabilir');
  await page.locator('#actionInput').fill('Kampta bekliyorum.');
  assert.equal(await page.locator('#actionInput').inputValue(), 'Kampta bekliyorum.');

  await page.setViewportSize({ width: 1760, height: 900 });
  assert.equal(await center.evaluate((el) => el.scrollHeight <= el.clientHeight + 1), true, 'normal pencerede fazladan kaydırma gerekmez');
});
