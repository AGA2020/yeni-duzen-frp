import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import { baseState, GEAR, makePlayer, startBridge, waitFor } from '../helpers.mjs';

const requireTestPackage = createRequire(process.env.YD_BROWSER_TEST_DEPS
  ? path.resolve(process.env.YD_BROWSER_TEST_DEPS, 'package.json')
  : import.meta.url);
const { chromium } = requireTestPackage('playwright-core');
const peerServerModule = requireTestPackage.resolve('peer');
const peerClient = fs.readFileSync(path.join(path.dirname(requireTestPackage.resolve('peerjs')), 'peerjs.min.js'), 'utf8');
const peerScriptUrl = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';

async function startSignaling() {
  const child = spawn(process.execPath, ['-e', `
    const { PeerServer } = require(process.argv[1]);
    PeerServer({ port: 0, host: '127.0.0.1', path: '/signal' },
      (server) => process.stdout.write(String(server.address().port) + '\\n'));
  `, peerServerModule], { stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk; });
  try {
    const port = await waitFor(() => /^\d+\r?\n/.test(output) && Number(output.trim()), { what: 'local signaling server' });
    return { port, close: () => child.kill() };
  } catch (error) {
    child.kill();
    throw error;
  }
}

async function newPlayerPage(browser, { player, bridge, signalPort, isHost, isOffline }) {
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
  const signalOrigin = `http://127.0.0.1:${signalPort}`;
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin === bridge.base || url.origin === signalOrigin) return route.continue();
    return route.abort();
  });
  await context.route(peerScriptUrl, (route) => route.fulfill({
    contentType: 'text/javascript',
    body: `${peerClient}\n;window.Peer = class extends window.Peer {
      constructor(id) {
        const options = { host: '127.0.0.1', port: ${signalPort}, path: '/signal', secure: false, config: { iceServers: [] } };
        super(...(id ? [id, options] : [options]));
      }
    };`
  }));
  if (isHost) {
    await context.routeWebSocket((url) => url.hostname === '127.0.0.1' && url.port === String(signalPort), (socket) => {
      if (isOffline()) socket.close();
      else socket.connectToServer();
    });
  }
  await context.addInitScript(({ playerId, token, port }) => {
    localStorage.setItem('yd_player_id', playerId);
    sessionStorage.setItem('yd_intro_played', '1');
    if (!token) return;
    sessionStorage.setItem('yd_host_token', token);
    const signals = new Set();
    const connections = new Set();
    const NativeSocket = window.WebSocket;
    const NativeRTC = window.RTCPeerConnection;
    window.WebSocket = class extends NativeSocket {
      constructor(url, ...args) {
        super(url, ...args);
        if (new URL(url).port === String(port)) signals.add(this);
      }
    };
    window.RTCPeerConnection = class extends NativeRTC {
      constructor(...args) {
        super(...args);
        connections.add(this);
      }
    };
    window.cutTestConnections = () => {
      for (const socket of signals) socket.close();
      for (const connection of connections) connection.close();
      signals.clear();
      connections.clear();
    };
  }, { playerId: player.id, token: isHost ? bridge.hostToken : '', port: signalPort });
  const page = await context.newPage();
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto(bridge.base, { waitUntil: 'domcontentloaded' });
  return { context, page };
}

// v4.13+: Host "Kampanyayı Başlat" deyince Bölüm 1 sinematik girişi her zaman açılır. Gerçek bir oyuncu
// gibi "✕ Geç" ile oyuna dön (açılmadıysa bir şey yapma) ve girişin gerçekten kapandığını doğrula.
async function skipIntroIfOpen(page, { expectOpen = false } = {}) {
  const overlay = page.locator('#introOverlay');
  try {
    await overlay.waitFor({ state: 'visible', timeout: expectOpen ? 10_000 : 3_000 });
  } catch (err) {
    if (expectOpen) throw err;
    return false;
  }
  await page.locator('#btnIntroSkip').click();
  await overlay.waitFor({ state: 'hidden' });
  return true;
}

async function expectTurn(page, turn) {
  await page.locator('#gameScreen').waitFor({ state: 'visible' });
  await page.waitForFunction((number) => document.getElementById('hudTurnBadge').textContent === `TUR #${number}`, turn);
}

test('Host P2P bağlantısı tur gönderilirken 30 saniye kopar ve iki tarayıcı aynı tura döner', { timeout: 120_000 }, async (t) => {
  const hostPlayer = makePlayer('p_host1', 'Test Host', { locked: true });
  const remotePlayer = makePlayer('p_client1', 'Test Oyuncu', { locked: true, hp: 3, inventory: [GEAR.medkit()] });
  const b = await startBridge({
    dice: [15], state: baseState({ players: { [hostPlayer.id]: hostPlayer, [remotePlayer.id]: remotePlayer } })
  });
  t.after(() => b.stop());
  const signaling = await startSignaling();
  t.after(() => signaling.close());
  const hostBrowser = await chromium.launch({ channel: process.env.YD_HOST_BROWSER || 'chrome' });
  t.after(() => hostBrowser.close());
  const clientBrowser = await chromium.launch({ channel: process.env.YD_CLIENT_BROWSER || 'msedge' });
  t.after(() => clientBrowser.close());

  let offline = false;
  const host = await newPlayerPage(hostBrowser, {
    player: hostPlayer, bridge: b, signalPort: signaling.port, isHost: true, isOffline: () => offline
  });
  const client = await newPlayerPage(clientBrowser, { player: remotePlayer, bridge: b, signalPort: signaling.port });
  await host.page.locator('#btnHostRoom').click();
  const room = host.page.locator('#lobbyRoomBadge');
  await room.waitFor({ state: 'visible' });
  await client.page.locator('#inputRoomCode').fill((await room.textContent()).replace(/^ODA:\s*/, ''));
  await client.page.locator('#btnJoinRoom').click();
  await client.page.locator('#lobbyRoomBadge').waitFor({ state: 'visible' });
  await host.page.locator('#btnStartCampaign').click();
  await skipIntroIfOpen(host.page, { expectOpen: true });
  await waitFor(() => b.latestInbox()?.eventType === 'start_campaign', { what: 'campaign start' });
  await b.gmReply({ turnNumber: 3, phase: 'playing', tts: false });
  await Promise.all([expectTurn(host.page, 3), expectTurn(client.page, 3)]);

  const guestAction = 'Test oyuncu hamlesi';
  const hostAction = 'Test Host hamlesi';
  await client.page.locator('[data-use-open="medkit"]').click();
  await client.page.locator(`[data-use-target="${remotePlayer.id}"]`).click();
  await client.page.locator('#actionInput').fill(guestAction);
  await client.page.locator('#btnToggleReady').click();
  await waitFor(async () => (await b.state()).players[remotePlayer.id].draftAction === guestAction, { what: 'locked client action' });

  let outageStarted;
  await host.context.route('**/api/turn', async (route) => {
    if (route.request().postDataJSON().eventType === 'player_turn' && !outageStarted) {
      offline = true;
      outageStarted = Date.now();
      await host.page.evaluate(() => window.cutTestConnections());
    }
    await route.continue();
  });
  await host.page.locator('#actionInput').fill(hostAction);
  await host.page.locator('#btnToggleReady').click();
  const lockedTurn = await waitFor(() => {
    const packet = b.latestInbox();
    return packet?.eventType === 'player_turn' && packet;
  }, { what: 'queued player turn during outage' });
  assert.ok(outageStarted);
  assert.deepEqual(lockedTurn.actions.map((action) => action.text).sort(), [guestAction, hostAction].sort());
  assert.equal((await b.state()).players[remotePlayer.id].inventory[0].uses, 1);
  await b.gmReply({
    turnNumber: 4, tts: false,
    pendingRolls: [{ id: 'outage_roll', playerId: remotePlayer.id, stat: 'agi', dc: 10, reason: 'Kopma testi zarı' }]
  });
  await expectTurn(host.page, 4);
  assert.match(await client.page.locator('#hudTurnBadge').textContent(), /#3$/);
  await client.page.getByText(/Host bağlantısı koptu/).waitFor({ state: 'visible', timeout: 27_000 });
  await delay(Math.max(0, 30_000 - (Date.now() - outageStarted)));
  assert.match(await client.page.locator('#hudTurnBadge').textContent(), /#3$/, 'player must still be offline when the cut ends');
  offline = false;

  await expectTurn(client.page, 4);
  await client.page.locator('#btnRollNow').click();
  const result = await waitFor(() => {
    const packet = b.latestInbox();
    return packet?.eventType === 'roll_result' && packet;
  }, { what: 'client roll after reconnection' });
  assert.equal(result.resolvedRolls[0].result.natural, 15);
  assert.equal(b.files('inbox').length, 1);
  const s = await b.state();
  assert.equal(s.players[remotePlayer.id].hp, 7);
  assert.equal(s.players[remotePlayer.id].inventory[0].uses, 1);
  assert.equal(s.feed.filter((entry) => entry.type === 'action').length, 2);
  assert.equal(s.feed.filter((entry) => entry.type === 'roll').length, 1);
  await b.gmReply({ turnNumber: 5, phase: 'playing', tts: false });
  await Promise.all([expectTurn(host.page, 5), expectTurn(client.page, 5)]);
});

test('Uzun akışta rutin güncellemeler yalnız son kayıtları taşır; oyuncunun akışı Host\'la birebir aynı kalır', { timeout: 90_000 }, async (t) => {
  const hostPlayer = makePlayer('p_host2', 'Yama Host', { locked: true });
  const remotePlayer = makePlayer('p_client2', 'Yama Oyuncu', { locked: true });
  const oldFeed = Array.from({ length: 60 }, (_, i) => ({
    id: `old_${i}`, turn: 1 + Math.floor(i / 6), timestamp: '2046-11-30T19:40:00Z', type: i % 4 ? 'narration' : 'npc',
    speaker: i % 4 ? 'SAHNE' : 'MAREK', text: `Eski kayıt ${i}: yağmur, beton ve uzak sirenler.`
  }));
  const b = await startBridge({
    state: baseState({ feed: oldFeed, players: { [hostPlayer.id]: hostPlayer, [remotePlayer.id]: remotePlayer } }),
    env: { YD_REPORT_REPO: '/nonexistent/yd-report-test.git' } // oturum raporu gönderimi başarısız olsun
  });
  t.after(() => b.stop());
  const signaling = await startSignaling();
  t.after(() => signaling.close());
  const hostBrowser = await chromium.launch({ channel: process.env.YD_HOST_BROWSER || 'chrome' });
  t.after(() => hostBrowser.close());
  const clientBrowser = await chromium.launch({ channel: process.env.YD_CLIENT_BROWSER || 'msedge' });
  t.after(() => clientBrowser.close());

  const host = await newPlayerPage(hostBrowser, { player: hostPlayer, bridge: b, signalPort: signaling.port, isHost: true, isOffline: () => false });
  const client = await newPlayerPage(clientBrowser, { player: remotePlayer, bridge: b, signalPort: signaling.port });
  await host.page.locator('#btnHostRoom').click();
  const room = host.page.locator('#lobbyRoomBadge');
  await room.waitFor({ state: 'visible' });
  await client.page.locator('#inputRoomCode').fill((await room.textContent()).replace(/^ODA:\s*/, ''));
  await client.page.locator('#btnJoinRoom').click();
  await client.page.locator('#lobbyRoomBadge').waitFor({ state: 'visible' });
  await host.page.locator('#btnStartCampaign').click();
  await skipIntroIfOpen(host.page, { expectOpen: true });
  await waitFor(() => b.latestInbox()?.eventType === 'start_campaign', { what: 'campaign start' });
  await b.gmReply({ turnNumber: 11, phase: 'playing', tts: false, feedEntries: [{ type: 'narration', speaker: 'SAHNE', text: 'Yeni kayıt A1' }] });
  await Promise.all([expectTurn(host.page, 11), expectTurn(client.page, 11)]);

  for (let turn = 12; turn <= 14; turn++) {
    await b.gmReply({
      turnNumber: turn, phase: 'playing', tts: false,
      feedEntries: [
        { type: 'narration', speaker: 'SAHNE', text: `Yeni kayıt T${turn}-1` },
        { type: 'npc', speaker: 'MAREK', text: `Yeni kayıt T${turn}-2` },
        { type: 'narration', speaker: 'SAHNE', text: `Yeni kayıt T${turn}-3` }
      ]
    });
    await Promise.all([expectTurn(host.page, turn), expectTurn(client.page, turn)]);
  }

  const feedTexts = (page) => page.evaluate(() => [...document.querySelectorAll('#feedList .feed-entry')].map((el) => el.textContent.replace(/\s+/g, ' ').trim()));
  await waitFor(async () => (await feedTexts(client.page)).some((x) => x.includes('Yeni kayıt T14-3')), { what: 'client feed caught up' });
  const [hostFeed, clientFeed] = await Promise.all([feedTexts(host.page), feedTexts(client.page)]);
  assert.ok(hostFeed.length > 40, `akış yamanın devreye gireceği kadar uzun olmalı (${hostFeed.length})`);
  assert.deepEqual(clientFeed, hostFeed, 'oyuncunun akışı Host\'unkiyle birebir aynı');
  assert.ok(clientFeed.some((x) => x.includes('Eski kayıt 30')), 'eski kayıtlar yamada kaybolmaz');
  const stats = await client.page.evaluate(() => window.__ydSyncStats());
  assert.ok(stats.patched >= 4, `rutin güncellemeler yamalı gelmeli (${JSON.stringify(stats)})`);
  assert.equal(stats.patchMisses, 0, 'yama hiç ıskalamamalı');

  // Host: Zayıf Bağlantı Modu düğmesi kalıcı olarak açılır/kapanır
  await host.page.locator('#btnSavesHud').click();
  const toggle = host.page.locator('#lowBandwidthToggle');
  await toggle.waitFor({ state: 'visible' });
  assert.equal(await toggle.isChecked(), false);
  await toggle.check();
  assert.equal(await host.page.evaluate(() => localStorage.getItem('yd_low_bandwidth')), '1');
  await host.page.getByText(/Zayıf Bağlantı Modu açık/).waitFor({ state: 'visible' });
  await toggle.uncheck();
  assert.equal(await host.page.evaluate(() => localStorage.getItem('yd_low_bandwidth')), '0');

  // Host: Oturumu Bitir → hiçbir dosya inmez (karne rapora girer), GM'e kapanış paketi gider, masa GM'i bekler
  let downloads = 0;
  host.page.on('download', () => { downloads++; });
  await host.page.locator('#btnEndSession').click();
  await waitFor(() => b.latestInbox()?.eventType === 'session_end', { what: 'session_end packet' });
  assert.equal(downloads, 0, 'oturum sonunda dosya indirilmez');

  // v4.30+: oturum bitince Host'ta "Operasyon Karnesi & Ekip Ödülleri" açılır; gördükten sonra kapat
  const summary = host.page.locator('#sessionSummaryModal');
  await summary.waitFor({ state: 'visible' });
  await host.page.locator('#btnCloseSessionSummary').click();
  await summary.waitFor({ state: 'hidden' });

  // Host: Hikâye Kitabı iner ve bu oturumun anlatısını içerir
  await host.page.locator('#btnSavesHud').click();
  const [book] = await Promise.all([
    host.page.waitForEvent('download'),
    host.page.locator('#btnDownloadStory').click()
  ]);
  assert.match(book.suggestedFilename(), /^yeni-duzen-hikaye-\d{4}-\d{2}-\d{2}-tur14\.html$/);
  const bookHtml = fs.readFileSync(await book.path(), 'utf8');
  assert.match(bookHtml, /Yeni kayıt T14-3/);
  assert.match(bookHtml, /Oturum sonu/);
  await client.page.waitForFunction(() => /OTURUM SONU/.test(document.getElementById('feedList').textContent));

  // GM kapanışı → rapor gönderilemez → Host'ta kalıcı uyarı + Tekrar Dene (oyuncuda yok)
  await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Kapanış sahnesi.' }], recapPatch: { title: 'Önceki Bölümde', summary: 'Kapanış.' } });
  await host.page.locator('#connBannerText', { hasText: 'Oturum raporu gönderilemedi' }).waitFor({ state: 'visible', timeout: 20_000 });
  assert.equal((await host.page.locator('#connBannerAction').textContent()).trim(), 'Tekrar Dene');
  assert.equal(await client.page.locator('#connBannerText', { hasText: 'Oturum raporu' }).count(), 0, 'oyuncu rapor uyarısı görmez');
});

test('Yarım hamle sayfa yenilenince geri gelir; bağlantı yokken basılan "Hazır" bağlantı dönünce Host\'a ulaşır', { timeout: 150_000 }, async (t) => {
  const hostPlayer = makePlayer('p_host3', 'Taslak Host', { locked: true });
  const remotePlayer = makePlayer('p_client3', 'Taslak Oyuncu', { locked: true });
  const b = await startBridge({ state: baseState({ players: { [hostPlayer.id]: hostPlayer, [remotePlayer.id]: remotePlayer } }) });
  t.after(() => b.stop());
  const signaling = await startSignaling();
  t.after(() => signaling.close());
  const hostBrowser = await chromium.launch({ channel: process.env.YD_HOST_BROWSER || 'chrome' });
  t.after(() => hostBrowser.close());
  const clientBrowser = await chromium.launch({ channel: process.env.YD_CLIENT_BROWSER || 'msedge' });
  t.after(() => clientBrowser.close());

  let offline = false;
  const host = await newPlayerPage(hostBrowser, { player: hostPlayer, bridge: b, signalPort: signaling.port, isHost: true, isOffline: () => offline });
  const client = await newPlayerPage(clientBrowser, { player: remotePlayer, bridge: b, signalPort: signaling.port });
  await host.page.locator('#btnHostRoom').click();
  const room = host.page.locator('#lobbyRoomBadge');
  await room.waitFor({ state: 'visible' });
  await client.page.locator('#inputRoomCode').fill((await room.textContent()).replace(/^ODA:\s*/, ''));
  await client.page.locator('#btnJoinRoom').click();
  await client.page.locator('#lobbyRoomBadge').waitFor({ state: 'visible' });
  await host.page.locator('#btnStartCampaign').click();
  await skipIntroIfOpen(host.page, { expectOpen: true });
  await waitFor(() => b.latestInbox()?.eventType === 'start_campaign', { what: 'campaign start' });
  await b.gmReply({ turnNumber: 2, phase: 'playing', tts: false });
  await Promise.all([expectTurn(host.page, 2), expectTurn(client.page, 2)]);

  // 1) Taslak: yaz, tarz seç, tırnakla replik ekle → sayfayı yenile → geri gelir
  await client.page.locator('#actionInput').fill('Taslak hamle: arka kapıya süzülüyorum "Sessiz olun"');
  await client.page.locator('#styleChips [data-style="sessiz"]').click();
  await client.page.reload({ waitUntil: 'domcontentloaded' });
  await expectTurn(client.page, 2);
  await client.page.waitForFunction(() => document.getElementById('actionInput').value.startsWith('Taslak hamle'));
  assert.equal(await client.page.locator('#actionInput').inputValue(), 'Taslak hamle: arka kapıya süzülüyorum "Sessiz olun"');
  assert.equal(await client.page.locator('#styleChips [data-style="sessiz"]').getAttribute('aria-pressed'), 'true');

  // 2) Bağlantı kopar → oyuncu "Hazır"a basar → bağlantı döner → hazır bilgisi Host'a/köprüye ulaşır
  offline = true;
  await host.page.evaluate(() => window.cutTestConnections());
  await client.page.getByText(/Host bağlantısı koptu/).waitFor({ state: 'visible', timeout: 27_000 });
  await client.page.locator('#btnToggleReady').click();
  await client.page.getByText(/hazır bilgin bağlantı gelince otomatik gönderilecek/).waitFor({ state: 'visible' });
  assert.equal((await b.state()).players[remotePlayer.id].ready, false, 'bağlantı yokken Host bilmiyor');
  offline = false;

  const delivered = await waitFor(async () => {
    const p = (await b.state()).players[remotePlayer.id];
    return p.ready && p;
  }, { timeout: 70_000, what: 'offline ready delivered after reconnect' });
  assert.match(delivered.draftAction, /^Taslak hamle: arka kapıya süzülüyorum "Sessiz olun" \[Tarz: sessiz\]$/);
  await client.page.getByText(/hazır bilgin gönderildi/).waitFor({ state: 'visible' });
});
