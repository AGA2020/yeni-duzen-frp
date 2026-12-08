import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import { baseState, startBridge } from '../helpers.mjs';
import { chromium } from './browser-helpers.mjs';

test('Sahne metni tek yerden kayar ve alttaki bildirimler tek sırada kalır', async (t) => {
  const [html, css] = await Promise.all([
    fs.readFile(new URL('../../docs/index.html', import.meta.url), 'utf8'),
    fs.readFile(new URL('../../docs/style.css', import.meta.url), 'utf8')
  ]);
  const browser = await chromium.launch({ channel: process.env.YD_HOST_BROWSER || 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, offline: true });

  await page.setContent('<div class="hud-grid" style="display:block"><section class="hud-col hud-col-center"></section></div>');
  await page.addStyleTag({ content: css });
  await page.evaluate((markup) => {
    const stage = new DOMParser().parseFromString(markup, 'text/html').querySelector('#stageCard');
    document.querySelector('.hud-col-center').append(stage);
    stage.querySelector('#vnDialogueBox').classList.add('type-npc');
    stage.querySelector('#vnPortrait').classList.remove('hidden');
    stage.querySelector('#vnSpeaker').textContent = 'Komutan Deniz';
    stage.querySelector('#vnText').textContent =
      'Köşeyi dönünce size işaret vereceğim. Köprüye geldiğinizde ekip arkadaşlarınızın nerede kaldığını bildirin. '.repeat(3);
    const hint = stage.querySelector('#vnClickHint');
    hint.classList.remove('hidden');
    hint.textContent = 'Devam için tıkla ▸ (+2)';
    const strip = stage.querySelector('#vnRecentStrip');
    for (const label of [
      '⚙ 🚐 KALKIŞ NOKTASI: Kuzey Patikası (Yaya Çıkış) → Kuzey Sırtı',
      '⚙ EKİP KASASI: 🚐 Ada → Yayla Sığınağı ve Minibüs Kasası',
      '⚙ EKİP KASASI: 📋 Cem → Yayla Sığınağı ve Minibüs Kasası'
    ]) {
      const pill = document.createElement('span');
      pill.className = 'vn-recent-pill type-system';
      pill.textContent = label;
      strip.append(pill);
    }
  }, html);

  for (const { tactical, width } of [
    { tactical: false, width: 1080 },
    { tactical: false, width: 432 },
    { tactical: true, width: 340 }
  ]) {
    const layout = await page.evaluate(({ tactical, width }) => {
      const hud = document.querySelector('.hud-grid');
      hud.classList.toggle('tactical-stage', tactical);
      hud.style.width = `${tactical ? width * 2 : width}px`;
      hud.firstElementChild.style.height = tactical ? '180px' : '290px';
      const box = document.querySelector('#vnDialogueBox');
      box.scrollTop = 0;
      const text = document.querySelector('#vnText');
      const textBounds = text.getBoundingClientRect();
      const firstBox = box.getBoundingClientRect();
      const strip = document.querySelector('#vnRecentStrip');
      const pills = Array.from(document.querySelector('#vnRecentStrip').children);
      const pillTops = pills.map((pill) => pill.getBoundingClientRect().top);
      box.scrollTop = box.scrollHeight;
      strip.scrollLeft = strip.scrollWidth;
      return {
        rows: new Set(pillTops).size,
        textHeight: textBounds.height,
        lineHeight: parseFloat(getComputedStyle(text).lineHeight),
        visibleText: Math.min(firstBox.bottom, textBounds.bottom) - textBounds.top,
        textClipped: text.scrollHeight > text.clientHeight + 1,
        firstPillTop: Math.min(...pillTops),
        textBottom: textBounds.bottom,
        endTextBottom: text.getBoundingClientRect().bottom,
        lastPillRight: pills.at(-1).getBoundingClientRect().right,
        boxBottom: box.getBoundingClientRect().bottom,
        stripRight: strip.getBoundingClientRect().right
      };
    }, { tactical, width });
    assert.equal(layout.rows, 1, 'bildirimler metnin alanını daraltacak şekilde alta dizilmez');
    assert.equal(layout.textClipped, false, 'metin kendi içinde ayrı bir kaydırma alanı açmaz');
    const minimumLines = tactical ? 2 : 3;
    assert.ok(layout.visibleText >= Math.min(layout.textHeight, minimumLines * layout.lineHeight) - 1, 'ilk açılışta metin okunur');
    assert.ok(layout.firstPillTop >= layout.textBottom, 'bildirim metnin üstüne taşmaz');
    assert.ok(layout.endTextBottom <= layout.boxBottom, 'son satıra paneli kaydırarak ulaşılır');
    assert.ok(layout.lastPillRight <= layout.stripRight + 1, 'son bildirime şeridi kaydırarak ulaşılır');
  }
});

test('bildirim güncellenince okuma konumu kalır, yeni sahne sayfası baştan açılır', async (t) => {
  const state = baseState({ phase: 'playing', turnNumber: 45, feed: [
    { id: 'scene_1', type: 'narration', turn: 45, speaker: 'SAHNE',
      text: 'Birinci satır.\nİkinci satır.\nÜçüncü satır.\nDördüncü satır.\nBeşinci satır.\nAltıncı satır.\nYedinci satır.\nSekizinci satır.' },
    { id: 'scene_2', type: 'narration', turn: 45, speaker: 'SAHNE', text: 'Yeni anlatı sayfası.' }
  ] });
  const bridge = await startBridge({ state });
  t.after(() => bridge.stop());
  const browser = await chromium.launch({ channel: process.env.YD_HOST_BROWSER || 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.route('**/*', (route) => route.request().url().startsWith(bridge.base) ? route.continue() : route.abort());
  await page.goto(bridge.base, { waitUntil: 'domcontentloaded' });
  const scroll = await page.evaluate(async (fixture) => {
    const { app } = await import('./state.js');
    const { renderVnDialogue, stepVn } = await import('./reader.js');
    const { showGameScreen } = await import('./render.js');
    app.state = fixture;
    app.vnIndex = 0;
    showGameScreen();
    const box = document.getElementById('vnDialogueBox');
    box.style.maxHeight = '120px';
    fixture.feed.push({ id: 'status_1', type: 'system', turn: 45, text: 'İlk bildirim' });
    renderVnDialogue();
    box.scrollTop = 30;
    const before = box.scrollTop;
    fixture.feed.push({ id: 'status_2', type: 'system', turn: 45, text: 'Yeni bildirim' });
    renderVnDialogue();
    const after = box.scrollTop;
    stepVn(1);
    return { before, after, next: box.scrollTop, text: document.getElementById('vnText').textContent };
  }, state);
  assert.ok(scroll.before > 0, 'uzun sayfa sahne kutusunda kaydırılabilir');
  assert.equal(scroll.after, scroll.before);
  assert.equal(scroll.next, 0);
  assert.equal(scroll.text, 'Yeni anlatı sayfası.');
});
