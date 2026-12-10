import assert from 'node:assert/strict';
import test from 'node:test';
import { baseState, makePlayer, startBridge } from '../helpers.mjs';
import { chromium } from './browser-helpers.mjs';

test('Kroki hedefi taslağı korur ve gönderilen serbest hamleye bağlam ekler', async (t) => {
  const friendPlayer = makePlayer('p_map_friend', 'İzci');
  const writer = makePlayer('p_map_writer', 'Deniz');
  const state = baseState({
    phase: 'playing', turnNumber: 2, players: { [friendPlayer.id]: friendPlayer, [writer.id]: writer },
    tacticalMap: {
      title: 'Prova Deposu',
      tokens: [
        { id: friendPlayer.id, side: 'player', x: 30, y: 43 },
        { id: writer.id, side: 'player', x: 20, y: 44 },
        { id: 'fixture_enemy', label: 'Prova Rakibi', side: 'enemy', x: 36, y: 27, hp: 5 }
      ],
      props: [
        { id: 'crate', label: 'Sandık', kind: 'cover', cover: 'half', x: 54, y: 43, w: 8, h: 5 },
        { id: 'door', label: 'Depo Kapısı', kind: 'door', locked: true, x: 72, y: 43, w: 2, h: 9 }
      ]
    }
  });
  const b = await startBridge({ state });
  t.after(() => b.stop());
  const browser = await chromium.launch({ channel: process.env.YD_HOST_BROWSER || 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } });
  await page.route('**/*', (route) => route.request().url().startsWith(b.base) ? route.continue() : route.abort());
  const setupHud = () => page.evaluate(async ({ state, id }) => {
    const { app } = await import('./state.js');
    const { renderAll, showGameScreen } = await import('./render.js');
    app.state = state;
    app.myPlayerId = id;
    showGameScreen();
    renderAll();
  }, { state, id: writer.id });
  await page.goto(b.base, { waitUntil: 'domcontentloaded' });
  await setupHud();
  const board = page.locator('#tacticalMapSvg');
  const input = page.locator('#actionInput');
  const card = page.locator('#composerMapTarget');
  const ownDraft = 'Acele etmeden etrafı dinliyorum.';
  await input.fill(ownDraft);

  const friend = board.locator(`[data-tac-id="${friendPlayer.id}"]`);
  await friend.click();
  assert.equal(await card.locator('[data-map-action-name]').textContent(), 'İzci');
  assert.equal(await card.locator('[data-map-action-example]').count(), 2);
  assert.equal(await input.inputValue(), ownDraft);

  await board.locator('[data-tac-id="crate"] > rect').first().click();
  assert.match(await card.locator('[data-map-action-example="1"]').textContent(), /Sandık.*siper/);
  await card.locator('[data-map-action-example="0"]').click();
  assert.match(await input.inputValue(), /^Acele etmeden etrafı dinliyorum\.\n“Sandık”/);
  assert.equal(await input.evaluate((el) => document.activeElement === el), true);

  await board.locator('[data-tac-id="door"] > .tac-door-art').click();
  assert.equal(await card.locator('[data-map-action-name]').textContent(), 'Depo Kapısı');
  await page.locator('#btnExpandTactical').click();
  await page.locator('#mapModalNodeList [data-tac-id="door"]').click();
  const modalCard = page.locator('#mapModalComposerTarget');
  assert.match(await modalCard.locator('[data-map-action-example="0"]').textContent(), /Depo Kapısı.*anahtar/);
  assert.equal(await page.locator('#mapModalInfo [data-interact-target="door"]').isVisible(), true);
  assert.equal((await b.state()).tacticalMap.props.find(({ id }) => id === 'door').locked, true);
  await modalCard.locator('[data-map-action-example="1"]').click();
  await page.locator('#mapModal').waitFor({ state: 'hidden' });
  assert.match(await input.inputValue(), /“Depo Kapısı”.*dinliyorum/);

  await input.fill('Diğer taraftan gelen sesleri dinliyorum.');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await setupHud();
  const composed = () => page.evaluate(async () => (await import('./composer.js')).composeActionText());
  assert.equal(await composed(), 'Hamle hedefi Depo Kapısı.\nDiğer taraftan gelen sesleri dinliyorum.');
  await card.getByRole('button', { name: 'Hamle hedefini kaldır' }).click();
  await card.waitFor({ state: 'hidden' });
  assert.equal(await composed(), 'Diğer taraftan gelen sesleri dinliyorum.');

  await input.fill(ownDraft);
  await board.locator('[data-tac-id="crate"] > rect').first().click();
  const enemy = board.locator('[data-tac-id="fixture_enemy"]');
  await enemy.click();
  assert.equal(await input.inputValue(), ownDraft);
  assert.equal(await card.locator('[data-map-action-name]').textContent(), 'Sandık');
  await page.getByRole('button', { name: 'Hedef Al' }).click();
  await card.waitFor({ state: 'hidden' });
  assert.match(await composed(), /^Acele etmeden etrafı dinliyorum\. Prova Rakibi hedefine karşı hamle yapıyorum:/);
  assert.doesNotMatch(await composed(), /Hamle hedefi Sandık/);

});
