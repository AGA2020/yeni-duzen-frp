import assert from 'node:assert/strict';
import test from 'node:test';
import { baseState, makePlayer, startBridge } from '../helpers.mjs';
import { chromium, expectTurn, startTwoPlayerGame } from './browser-helpers.mjs';

test('Dosya kartı tutsaklığı ve işbirliğini öne alır, eski sevkiyat geçmişte kalır', async (t) => {
  const npc = {
    id: 'officer_arda', name: 'Asayiş Subayı Arda', status: 'Tutsak · Depo',
    trust: 1, cooperation: 'conditional', currentNotes: 'Depoda tutuluyor.',
    notes: 'Eski sevkiyat gece yarısı geçecek.'
  };
  const b = await startBridge({ state: baseState({ phase: 'playing', codex: { npcs: [npc], intel: [] } }) });
  t.after(() => b.stop());
  const browser = await chromium.launch({ channel: process.env.YD_HOST_BROWSER || 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(b.base, { waitUntil: 'domcontentloaded' });
  await page.evaluate(async (state) => {
    const [{ app }, { renderCodex }, { openNpcModal }] = await Promise.all([
      import('./state.js'), import('./panels.js'), import('./reader.js')
    ]);
    app.state = state;
    renderCodex();
    openNpcModal(state.codex.npcs[0].id);
  }, await b.state());
  const card = page.locator('.codex-npc[data-npc-id="officer_arda"]');
  const summary = await card.textContent();
  assert.match(summary, /TUTSAK[\s\S]*İŞBİRLİĞİ · KOŞULLU[\s\S]*GÜVEN · BELİRSİZ/);
  assert.match(summary, /Depoda tutuluyor/);
  assert.doesNotMatch(summary, /Eski sevkiyat|GÜVENİYOR/);
  await page.locator('#npcModalBody .npc-dossier-section').getByText(npc.notes).waitFor({ state: 'visible' });
  assert.equal(await page.locator('#npcModalBody .npc-modal-notes').textContent(), npc.currentNotes);
});

test('Nöbetçi durduramazsa oyuncu kaçışı ancak nöbetçinin haberi ulaşınca görür', { timeout: 90_000 }, async (t) => {
  const npc = { id: 'captive', name: 'Tutsak Rehber', custody: 'held', status: 'Depoda gözetim altında.' };
  const { b, client } = await startTwoPlayerGame(t, {
    hostPlayer: makePlayer('p_host', 'Host', { locked: true }),
    clientPlayer: makePlayer('p_client', 'Oyuncu', { locked: true }),
    state: { codex: { npcs: [npc], intel: [] } }
  });
  const { page } = client;
  await page.evaluate(async (id) => (await import('./reader.js')).openNpcModal(id), npc.id);
  const dossier = page.locator('#npcModalBody');

  const witness = 'Depo Nöbetçisi';
  await b.gmReply({
    turnNumber: 3, npcCustodyPatch: {
      intercept: [{ npcId: npc.id, witness, outcome: 'escaped', note: 'GM_TEST_GİZLİ_KONUM' }]
    }
  });
  await expectTurn(page, 3);
  assert.match(await dossier.textContent(), /TUTSAK[\s\S]*Depoda gözetim altında/);
  assert.doesNotMatch(await dossier.textContent(), /KAÇTI|GM_TEST_GİZLİ_KONUM/);

  const text = 'Depoya uğradım. Tutsak kaçmış.';
  await b.gmReply({ turnNumber: 4, npcCustodyPatch: { report: [{ npcId: npc.id, text }] } });
  await expectTurn(page, 4);
  await dossier.getByText('KAÇTI', { exact: true }).waitFor({ state: 'visible' });
  assert.doesNotMatch(await dossier.textContent(), /Depoda gözetim altında|GM_TEST_GİZLİ_KONUM/);
  assert.equal(await page.locator('#vnSpeaker').textContent(), witness);
  assert.equal(await page.locator('#vnText').textContent(), text);
});
