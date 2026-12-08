import test from 'node:test';
import assert from 'node:assert/strict';
import { baseState, makePlayer, startBridge, waitFor } from '../helpers.mjs';
import { chromium, failOnPageErrors, newPlayerPage, startSignaling } from './browser-helpers.mjs';

test('Bölüm 3 ilkeleri Host ve oyuncuda aynı açılışta toplanır', { timeout: 120_000 }, async (t) => {
  const hostPlayer = makePlayer('p_chapterhost', 'Masa Host', { locked: true, isHost: true, principle: 'Ekibimi geride bırakmam.', motive: 'Ekibimi kurtarmak.', bio: 'Ayrılmış bir telsiz operatörü.' });
  const guestPlayer = makePlayer('p_chapterguest', 'Masa Oyuncu', { locked: true, motive: 'Kayıpları bulmak.' });
  const players = { [hostPlayer.id]: hostPlayer, [guestPlayer.id]: guestPlayer };
  const bridge = await startBridge({ state: baseState({
    phase: 'playing', turnNumber: 27, chapter: 2, sessionClosed: { turn: 27 }, players,
    tacticalMap: { title: 'Bölüm 3 Açılışı', props: [{ id: 'wall', kind: 'cover', x: 70, y: 25 }] }
  }) });
  t.after(() => bridge.stop());
  const signal = await startSignaling();
  t.after(() => signal.close());
  const hostBrowser = await chromium.launch({ channel: process.env.YD_HOST_BROWSER || 'chrome' });
  t.after(() => hostBrowser.close());
  const clientBrowser = await chromium.launch({ channel: process.env.YD_CLIENT_BROWSER || 'msedge' });
  t.after(() => clientBrowser.close());
  const host = await newPlayerPage(hostBrowser, { player: hostPlayer, bridge, signalPort: signal.port, isHost: true });
  const guest = await newPlayerPage(clientBrowser, { player: guestPlayer, bridge, signalPort: signal.port });
  failOnPageErrors(t, { host, guest });
  await host.page.locator('#btnHostRoom').click();
  await host.page.locator('#btnHostContinueSession').click();
  const room = host.page.locator('#lobbyRoomBadge');
  await room.waitFor({ state: 'visible' });
  await guest.page.locator('#inputRoomCode').fill((await room.textContent()).replace(/^ODA:\s*/, ''));
  await guest.page.locator('#btnJoinRoom').click();
  const pages = [host.page, guest.page];
  await Promise.all(pages.map((page) => page.locator('#btnGatheringReady').click()));
  await host.page.locator('#btnLaunchWithIntro').click();
  await Promise.all(pages.map((page) => page.locator('#chapterThreeScreen').waitFor({ state: 'visible' })));
  assert.equal(await host.page.locator('#chapterThreePrinciple1').inputValue(), hostPlayer.principle);
  assert.equal(await host.page.locator('#chapterThreeMotiveText').textContent(), hostPlayer.motive);
  await host.page.locator('#chapterThreeBio summary').click();
  assert.equal(await host.page.locator('#chapterThreeBioText').isVisible(), true);
  assert.equal(await host.page.locator('#chapterThreeBioText').textContent(), hostPlayer.bio);
  assert.equal(await guest.page.locator('#chapterThreeMotiveText').textContent(), guestPlayer.motive);
  assert.equal(await guest.page.locator('#chapterThreeBio').isVisible(), false);

  const fill = async (page, values) => {
    for (const [i, value] of values.entries()) await page.locator(`#chapterThreePrinciple${i + 1}`).fill(value);
    await page.locator('#btnSaveChapterThreePrinciples').click();
  };
  const hostPrinciples = [hostPlayer.principle, 'Teslim olana zarar vermem.', 'Ekibim için emre itiraz ederim.'];
  const guestPrinciples = ['Yaralıya ulaşırım.', 'Sivile zarar vermem.', 'Gerçeği açıklarım.'];
  await fill(host.page, hostPrinciples);
  await guest.page.waitForFunction(() => document.querySelector('#chapterThreeStatus').textContent.includes('1/2'));
  assert.equal(await host.page.locator('#introOverlay').isVisible(), false);
  const intros = Promise.all(pages.map((page) => page.locator('#introOverlay[data-chapter-three]').waitFor({ state: 'visible' })));
  await fill(guest.page, guestPrinciples);
  await intros;
  await Promise.all(pages.map(async (page) => {
    if (await page.locator('#btnIntroSkip').isVisible()) await page.locator('#btnIntroSkip').click();
    await page.locator('#gameScreen').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#chapterThreeScreen').isVisible(), false);
  }));
  const state = await waitFor(async () => {
    const snapshot = await bridge.state();
    return snapshot.chapterThreeOpening?.startedAt && snapshot;
  });
  assert.deepEqual(state.players[hostPlayer.id].principles, hostPrinciples);
  assert.deepEqual(state.players[guestPlayer.id].principles, guestPrinciples);
});

test('Bölüm 4 introsu kapalı oturumdan Host ve oyuncuda birlikte açılır', { timeout: 90_000 }, async (t) => {
  const hostPlayer = makePlayer('p_introhost', 'Masa Host', { locked: true, isHost: true });
  const guestPlayer = makePlayer('p_introguest', 'Masa Oyuncu', { locked: true });
  const players = { [hostPlayer.id]: hostPlayer, [guestPlayer.id]: guestPlayer };
  const bridge = await startBridge({ state: baseState({
    phase: 'playing', turnNumber: 44, sessionClosed: { turn: 44 }, players,
    tacticalMap: { title: 'Bölüm 4 Açılışı', props: [{ id: 'wall', kind: 'cover', x: 70, y: 25 }] },
    recap: { title: 'Önceki Bölümde — Bölüm 3: Anadolu Dağ Hattı', turnNumber: 44 },
    chapterThreeOpening: { startedAt: 5000 }
  }) });
  t.after(() => bridge.stop());
  const signal = await startSignaling();
  t.after(() => signal.close());
  const hostBrowser = await chromium.launch({ channel: process.env.YD_HOST_BROWSER || 'chrome' });
  t.after(() => hostBrowser.close());
  const clientBrowser = await chromium.launch({ channel: process.env.YD_CLIENT_BROWSER || 'msedge' });
  t.after(() => clientBrowser.close());
  const host = await newPlayerPage(hostBrowser, { player: hostPlayer, bridge, signalPort: signal.port, isHost: true });
  const guest = await newPlayerPage(clientBrowser, { player: guestPlayer, bridge, signalPort: signal.port });
  failOnPageErrors(t, { host, guest });

  await host.page.locator('#btnHostRoom').click();
  await host.page.locator('#btnHostContinueSession').click();
  const room = host.page.locator('#lobbyRoomBadge');
  await room.waitFor({ state: 'visible' });
  await guest.page.locator('#inputRoomCode').fill((await room.textContent()).replace(/^ODA:\s*/, ''));
  await guest.page.locator('#btnJoinRoom').click();
  const pages = [host.page, guest.page];
  await Promise.all(pages.map((page) => page.locator('#btnGatheringReady').click()));
  assert.match(await host.page.locator('#btnLaunchWithIntro').textContent(), /Bölüm 4 İntrosuyla/);
  await host.page.locator('#btnLaunchWithIntro').click();

  await Promise.all(pages.map(async (page) => {
    await page.locator('#introOverlay').waitFor({ state: 'visible' });
    assert.match(await page.locator('#introVideo').getAttribute('src'), /intro_chapter4\.mp4/);
    await page.waitForFunction(() => document.querySelector('#introVideo').duration === 82.5);
    assert.equal(await page.locator('.intro-caption').isVisible(), false);
    await page.locator('#btnIntroSkip').click();
    await page.locator('#introOverlay').waitFor({ state: 'hidden' });
  }));
  const state = await bridge.state();
  assert.equal(state.sessionClosed, undefined);
  assert.equal(state.turnNumber, 44);
});
