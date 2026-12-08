import assert from 'node:assert/strict';
import test from 'node:test';
import { baseState, makePlayer, startBridge, waitFor } from '../helpers.mjs';
import { chromium, expectTurn, failOnPageErrors, launchGathering, newPlayerPage, startSignaling } from './browser-helpers.mjs';

test('Host ve oyuncu açılışta ve kampın ilk turunda krokisini görür', { timeout: 120_000 }, async (t) => {
  const hostPlayer = makePlayer('p_hostmap', 'Deniz', { isHost: true, locked: true });
  const clientPlayer = makePlayer('p_clientmap', 'Derya', { locked: true });
  const b = await startBridge({ state: baseState({
    phase: 'playing', turnNumber: 44, sessionClosed: { turn: 44 },
    scene: { title: 'Avlu' }, players: { [hostPlayer.id]: hostPlayer, [clientPlayer.id]: clientPlayer }
  }) });
  t.after(() => b.stop());
  const signaling = await startSignaling();
  t.after(() => signaling.close());
  const hostBrowser = await chromium.launch({ channel: process.env.YD_HOST_BROWSER || 'chrome' });
  const clientBrowser = await chromium.launch({ channel: process.env.YD_CLIENT_BROWSER || 'msedge' });
  t.after(() => Promise.all([hostBrowser.close(), clientBrowser.close()]));
  const host = await newPlayerPage(hostBrowser, { player: hostPlayer, bridge: b, signalPort: signaling.port, isHost: true });
  const client = await newPlayerPage(clientBrowser, { player: clientPlayer, bridge: b, signalPort: signaling.port });
  failOnPageErrors(t, { host, client });

  await host.page.locator('#btnHostRoom').click();
  await host.page.locator('#btnHostContinueSession').click();
  const room = await waitFor(() => host.page.evaluate(() => localStorage.getItem('yd_last_host_code')), { what: 'room open' });
  await host.page.locator('#lobbyGatheringBox').waitFor({ state: 'visible' });
  await client.page.locator('#inputRoomCode').fill(room);
  await client.page.locator('#btnJoinRoom').click();
  await launchGathering([host, client], { withIntro: false });
  await waitFor(() => b.latestInbox()?.eventType === 'opening_map', { what: 'the opening map request' });

  const pages = [host.page, client.page];
  for (const page of pages) {
    await page.locator('#lobbyOpeningMapStatus').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#gameScreen').isVisible(), false);
  }
  await b.gmReply({ tacticalMapPatch: { title: 'Avlu', props: [{ id: 'wall', kind: 'cover', x: 70, y: 28 }] } });
  await Promise.all(pages.map(async (page) => {
    await expectTurn(page, 44);
    await page.locator('#tacticalMapSvg').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#tacticalMapTitle').textContent(), 'Avlu');
  }));

  const actions = [{ playerId: hostPlayer.id, playerName: hostPlayer.name, text: 'Depoya gidiyoruz.' }];
  assert.equal((await b.post('/api/turn', { eventType: 'player_turn', actions })).status, 200);
  await b.gmReply({
    scenePatch: { title: 'Depo', coverAvailable: 'half' }, campPatch: { open: { label: 'Depo' } },
    tacticalMapPatch: { replace: true, title: 'Depo', props: [{ id: 'door', kind: 'door', x: 50, y: 28 }] }
  });
  await Promise.all(pages.map(async (page) => {
    await expectTurn(page, 45);
    await page.locator('#campActivitySelect').waitFor({ state: 'visible' });
    await page.locator('#tacticalMapSvg').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#tacticalMapTitle').textContent(), 'Depo');
    assert.equal(await page.locator('#actionInput').isEnabled(), true);
  }));
});
