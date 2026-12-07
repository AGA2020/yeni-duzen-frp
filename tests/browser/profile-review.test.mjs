import test from 'node:test';
import assert from 'node:assert/strict';
import { baseState, makePlayer, startBridge, waitFor } from '../helpers.mjs';
import { chromium, expectTurn, failOnPageErrors, joinRoom, newPlayerPage, skipIntroIfOpen, startSignaling } from './browser-helpers.mjs';

test('GM’in profil düzeltmesi sadece ilgili oyuncuya gelir ve onay kampanyayı açar', { timeout: 90_000 }, async (t) => {
  const hostPlayer = makePlayer('p_reviewhost', 'Ada', { locked: true, isHost: true });
  const guestPlayer = makePlayer('p_reviewguest', 'Deniz', {
    locked: true, temperament: 'İyicil / Koruyucu', bio: 'Yeraltı revirinde çalıştım.', principles: ['asdsadsadsa']
  });
  const players = { [hostPlayer.id]: hostPlayer, [guestPlayer.id]: guestPlayer };
  const bridge = await startBridge({ state: baseState({ players }) });
  t.after(() => bridge.stop());
  const signal = await startSignaling();
  t.after(() => signal.close());
  const hostBrowser = await chromium.launch({ channel: process.env.YD_HOST_BROWSER || 'chrome' });
  t.after(() => hostBrowser.close());
  const guestBrowser = await chromium.launch({ channel: process.env.YD_CLIENT_BROWSER || 'msedge' });
  t.after(() => guestBrowser.close());
  const host = await newPlayerPage(hostBrowser, { player: hostPlayer, bridge, signalPort: signal.port, isHost: true });
  const guest = await newPlayerPage(guestBrowser, { player: guestPlayer, bridge, signalPort: signal.port });
  failOnPageErrors(t, { host, guest });
  await joinRoom(host, guest);

  const start = host.page.locator('#btnStartCampaign');
  await start.click();
  const first = await waitFor(() => bridge.latestInbox(), { what: 'profil denetimi' });
  await guest.page.getByText('Neon karakter profillerini inceliyor…').waitFor();
  assert.equal(await host.page.locator('#gameScreen').isVisible(), false);
  await bridge.gmReply({ profileReview: [
    { playerId: hostPlayer.id, issues: [] },
    { playerId: guestPlayer.id, issues: [{ field: 'principles', reason: 'Anlaşılır bir karakter ilkesi yaz.' }] }
  ] });

  await guest.page.getByText('Anlaşılır bir karakter ilkesi yaz.').waitFor();
  assert.equal(await host.page.getByText('Anlaşılır bir karakter ilkesi yaz.').count(), 0);
  assert.equal(await start.isDisabled(), true);
  assert.equal(await guest.page.locator('#charBio').inputValue(), guestPlayer.bio);
  await guest.page.locator('#charPrinciple').fill('Masumları korurum.');
  await guest.page.locator('#btnLockChar').click();
  await start.click();
  const next = await waitFor(() => {
    const packet = bridge.latestInbox();
    return packet && packet.requestId !== first.requestId && packet;
  }, { what: 'düzeltilen profil' });
  assert.deepEqual(next.rosterSnapshot.find(({ id }) => id === guestPlayer.id).principles, ['Masumları korurum.']);

  await bridge.gmApproveProfiles({ turnNumber: 1, phase: 'playing', tts: false });
  await skipIntroIfOpen(host.page, { expectOpen: true });
  await Promise.all([host, guest].map(({ page }) => expectTurn(page, 1)));
});
