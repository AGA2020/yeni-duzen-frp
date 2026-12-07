// İki tarayıcılı (gerçek P2P) testlerin ortak araçları. Test dosyası değil: `*.test.mjs` deseni bunu çalıştırmaz.
// Araçlar (playwright-core, peer, peerjs) depoya girmez: YD_BROWSER_TEST_DEPS klasöründen yüklenir (README › Tarayıcı testleri).
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { baseState, startBridge, waitFor } from '../helpers.mjs';

const requireTestPackage = createRequire(process.env.YD_BROWSER_TEST_DEPS
  ? path.resolve(process.env.YD_BROWSER_TEST_DEPS, 'package.json')
  : import.meta.url);
export const { chromium } = requireTestPackage('playwright-core');
const peerServerModule = requireTestPackage.resolve('peer');
const peerClient = fs.readFileSync(path.join(path.dirname(requireTestPackage.resolve('peerjs')), 'peerjs.min.js'), 'utf8');
const peerScriptUrl = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';

export async function startSignaling() {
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

export async function newPlayerPage(browser, { player, bridge, signalPort, isHost, isOffline = () => false }) {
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
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('dialog', (dialog) => dialog.accept());
  // YD_TEST_CPU_SLOWDOWN=4: yavaş bir CI makinesini taklit eder (yalnız Chromium tabanlı tarayıcılar)
  const slowdown = Number(process.env.YD_TEST_CPU_SLOWDOWN || 0);
  if (slowdown > 1) {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: slowdown });
  }
  await page.goto(bridge.base, { waitUntil: 'domcontentloaded' });
  return { context, page, errors };
}

// v4.13+: Host "Kampanyayı Başlat" deyince Bölüm 1 sinematik girişi her zaman açılır. Gerçek bir oyuncu
// gibi "✕ Geç" ile oyuna dön (açılmadıysa bir şey yapma) ve girişin gerçekten kapandığını doğrula.
export async function skipIntroIfOpen(page, { expectOpen = false } = {}) {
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

export async function expectTurn(page, turn) {
  await page.locator('#gameScreen').waitFor({ state: 'visible' });
  await page.waitForFunction((number) => document.getElementById('hudTurnBadge').textContent === `TUR #${number}`, turn);
}

/**
 * v4.53+: kayıtlı bir oturum (tur > 0) önce "Oturum Toplanma Lobisi"nde açılır. Bağlanan herkes
 * "✋ Oturuma Hazırım" der; Host "🎬 Özet İntroyu Başlat & Oyuna Devam Et" ile (onay penceresini
 * `newPlayerPage` kabul eder) introyu bütün masada başlatır. Her ekran introyu "✕ Geç" ile kapatır.
 * `pages`: Host dahil bağlı bütün sayfalar ({ page } nesneleri); ilk eleman Host olmalı.
 */
export async function launchGathering(pages, { withIntro = true } = {}) {
  const [host] = pages;
  await Promise.all(pages.map((p) => p.page.locator('#lobbyGatheringBox').waitFor({ state: 'visible' })));
  // Oyuncunun düğmesi Host'un onayladığı listeyi gösterir: "HAZIRSIN" yazısı Host'un hazırı aldığı anlamına gelir
  await Promise.all(pages.map(async (p) => {
    const ready = p.page.locator('#btnGatheringReady');
    await ready.waitFor({ state: 'visible' });
    await ready.click();
    await p.page.waitForFunction(() => /HAZIRSIN/.test(document.getElementById('btnGatheringReady').textContent));
  }));
  await host.page.waitForFunction((count) => new RegExp(`· ${count}/\\d+ HAZIR`)
    .test(document.getElementById('lobbyCountBadge').textContent), pages.length);
  await host.page.locator(withIntro ? '#btnLaunchWithIntro' : '#btnLaunchDirect').click();
  if (withIntro) await Promise.all(pages.map((p) => skipIntroIfOpen(p.page, { expectOpen: true })));
}

/** Host odayı kurar, oyuncu katılır. Henüz kampanya başlamamıştır (lobi). */
export async function joinRoom(host, client) {
  await host.page.locator('#btnHostRoom').click();
  const room = host.page.locator('#lobbyRoomBadge');
  await room.waitFor({ state: 'visible' });
  await client.page.locator('#inputRoomCode').fill((await room.textContent()).replace(/^ODA:\s*/, ''));
  await client.page.locator('#btnJoinRoom').click();
  await client.page.locator('#lobbyRoomBadge').waitFor({ state: 'visible' });
}

/**
 * Köprü + sinyal sunucusu + iki tarayıcı (Host ve oyuncu) kurar, odayı açar, kampanyayı başlatır ve
 * GM'in ilk cevabıyla iki ekranı da `turn` numaralı tura getirir. Kapanışlar `t.after` ile kaydedilir.
 */
export async function startTwoPlayerGame(t, { hostPlayer, clientPlayer, dice = [], state = {}, env = {}, turn = 2, firstReply = {}, clientArgs = [] }) {
  const b = await startBridge({
    dice, env,
    state: baseState({ players: { [hostPlayer.id]: hostPlayer, [clientPlayer.id]: clientPlayer }, ...state })
  });
  t.after(() => b.stop());
  const signaling = await startSignaling();
  t.after(() => signaling.close());
  const hostBrowser = await chromium.launch({ channel: process.env.YD_HOST_BROWSER || 'chrome' });
  t.after(() => hostBrowser.close());
  const clientBrowser = await chromium.launch({ channel: process.env.YD_CLIENT_BROWSER || 'msedge', args: clientArgs });
  t.after(() => clientBrowser.close());
  const host = await newPlayerPage(hostBrowser, { player: hostPlayer, bridge: b, signalPort: signaling.port, isHost: true });
  const client = await newPlayerPage(clientBrowser, { player: clientPlayer, bridge: b, signalPort: signaling.port });
  failOnPageErrors(t, { host, client });
  await joinRoom(host, client);
  await host.page.locator('#btnStartCampaign').click();
  await waitFor(() => b.latestInbox()?.eventType === 'start_campaign', { what: 'campaign start' });
  await b.gmApproveProfiles({ turnNumber: turn, phase: 'playing', tts: false, ...firstReply });
  await skipIntroIfOpen(host.page, { expectOpen: true });
  await Promise.all([expectTurn(host.page, turn), expectTurn(client.page, turn)]);
  return { b, host, client, signaling };
}

/** Test bitince herhangi bir sayfada yakalanmamış JavaScript hatası olduysa testi düşürür. */
export function failOnPageErrors(t, pages) {
  t.after(() => {
    const found = Object.entries(pages).flatMap(([who, p]) => p.errors.map((m) => `${who}: ${m}`));
    if (found.length) throw new Error(`Sayfada JavaScript hatası:\n${found.join('\n')}`);
  });
}

/** Köprü kutusundaki en son paket bu türdeyse onu döndürür. */
export function waitInbox(b, eventType, what = eventType) {
  return waitFor(() => {
    const packet = b.latestInbox();
    return packet?.eventType === eventType && packet;
  }, { what, timeout: 10_000 });
}
