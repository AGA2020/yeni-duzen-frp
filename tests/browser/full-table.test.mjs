// Gerçek masa 5 kişi: Host + 4 oyuncu. Bu test kayıtlı bir kampanyayı (tur 12) Host + 3 bağlı oyuncuyla açar;
// 5. oyuncu gelmez. Host onu AFK işaretleyince tur gider; iki oyuncu aynı anda zar atar; geç gelen oyuncu
// masaya döner ve bir oyuncu sayfayı yenileyip kaldığı yerden devam eder. GM sahte cevaplarla oynanır.
import test from 'node:test';
import assert from 'node:assert/strict';
import { baseState, GEAR, makePlayer, startBridge, waitFor } from '../helpers.mjs';
import { chromium, expectTurn, failOnPageErrors, launchGathering, newPlayerPage, startSignaling, waitInbox } from './browser-helpers.mjs';

const seat = (id, name, extra = {}) => makePlayer(id, name, { locked: true, temperament: 'stoic', willpower: 10, ...extra });

async function joinWithCode(client, code) {
  await client.page.locator('#inputRoomCode').fill(code);
  await client.page.locator('#btnJoinRoom').click();
}

// Bütün ekranlar aynı tura gelmeli; gelmeyen olursa hangisi, hangi turda ve ne gördüğü yazılır.
async function expectAllTurn(pages, turn, b) {
  const results = await Promise.allSettled(Object.values(pages).map((p) => expectTurn(p.page, turn)));
  if (results.every((r) => r.status === 'fulfilled')) return;
  const report = await Promise.all(Object.entries(pages).map(async ([who, p]) => {
    const info = await p.page.evaluate(() => ({
      badge: document.getElementById('hudTurnBadge')?.textContent,
      phase: document.getElementById('readyCounterBadge')?.textContent,
      banner: document.getElementById('connBannerText')?.textContent,
      toast: document.getElementById('toast')?.textContent
    })).catch((e) => ({ error: e.message }));
    return `${who}: ${JSON.stringify(info)}`;
  }));
  const bridge = b
    ? await b.state().then((st) => `köprü: tur ${st.turnNumber}, ${st.phase}\n${b.output.split('\n').slice(-25).join('\n')}`).catch(() => '')
    : '';
  throw new Error(`TUR #${turn} bekleniyordu:\n${report.join('\n')}\n${bridge}`);
}

const feedTexts = (page) => page.evaluate(() => [...document.querySelectorAll('#feedList .feed-entry')]
  .map((el) => el.textContent.replace(/\s+/g, ' ').trim()));

test('👥 5 kişilik masa: gelmeyen AFK, aynı anda iki zar, geç gelen döner, yenileyen kaldığı yerden sürer', { timeout: 240_000 }, async (t) => {
  const players = [
    seat('p_hostf', 'Masa Başı'),
    seat('p_ayse1', 'Ayşe', { inventory: [GEAR.medkit()] }),
    seat('p_bora2', 'Bora', { inventory: [GEAR.ak47()] }),
    seat('p_cem03', 'Cem', { hp: 6 }),
    seat('p_deniz4', 'Deniz')
  ];
  const [hostP, ayse, bora, cem, deniz] = players;
  const b = await startBridge({
    dice: [8, 14, 11],
    state: baseState({
      phase: 'playing', turnNumber: 12,
      scene: { title: 'Kuzey Viyadüğü', summary: 'Yağmur.' },
      tacticalMap: { title: 'Kuzey Viyadüğü', props: [{ id: 'wall', kind: 'cover', x: 70, y: 25 }] },
      players: Object.fromEntries(players.map((p) => [p.id, p])),
      feed: Array.from({ length: 30 }, (_, i) => ({ id: `old_${i}`, turn: 1 + Math.floor(i / 3), type: 'narration', speaker: 'SAHNE', text: `Eski kayıt ${i}` }))
    })
  });
  t.after(() => b.stop());
  const signaling = await startSignaling();
  t.after(() => signaling.close());
  const hostBrowser = await chromium.launch({ channel: process.env.YD_HOST_BROWSER || 'chrome' });
  t.after(() => hostBrowser.close());
  const clientBrowser = await chromium.launch({ channel: process.env.YD_CLIENT_BROWSER || 'msedge' });
  t.after(() => clientBrowser.close());

  const opts = { bridge: b, signalPort: signaling.port };
  const host = await newPlayerPage(hostBrowser, { ...opts, player: hostP, isHost: true });
  const seats = {};
  for (const p of [ayse, bora, cem]) seats[p.id] = await newPlayerPage(clientBrowser, { ...opts, player: p });
  const pages = { host, ayse: seats[ayse.id], bora: seats[bora.id], cem: seats[cem.id] };
  failOnPageErrors(t, pages);

  // Host kayıtlı kampanyayı açar → toplanma lobisi; üç oyuncu katılıp hazır der (Deniz gelmedi), Host oturumu başlatır
  await host.page.locator('#btnHostRoom').click();
  await host.page.locator('#btnHostContinueSession').click();
  const code = await waitFor(() => host.page.evaluate(() => localStorage.getItem('yd_last_host_code')), { what: 'room code', timeout: 15_000 });
  await Promise.all(Object.values(seats).map((s) => joinWithCode(s, code)));
  await launchGathering([host, ...Object.values(seats)]);
  await expectAllTurn(pages, 12, b);

  // Üç oyuncu aynı anda kilitler, Host da kilitler → Deniz eksik, tur gitmez
  await Promise.all([ayse, bora, cem].map(async (p) => {
    await seats[p.id].page.locator('#actionInput').fill(`${p.name} hamlesi`);
    await seats[p.id].page.locator('#btnToggleReady').click();
  }));
  await host.page.locator('#actionInput').fill('Masa Başı hamlesi');
  await host.page.locator('#btnToggleReady').click();
  await host.page.waitForFunction(() => /4\/5 HAZIR/.test(document.getElementById('readyCounterBadge').textContent));
  await waitFor(async () => {
    const s = await b.state();
    return [hostP, ayse, bora, cem].every((p) => s.players[p.id].ready);
  }, { what: 'four ready at the bridge' });
  assert.equal(b.latestInbox(), null, 'gelmeyen oyuncu varken tur gitmez');

  // Host Deniz'i AFK işaretler → tur hemen gider; Deniz pasif hamleyle pakette
  await host.page.locator(`[data-toggle-afk="${deniz.id}"]`).click();
  const turnPacket = await waitInbox(b, 'player_turn');
  assert.equal(turnPacket.actions.length, 5);
  for (const p of [hostP, ayse, bora, cem]) {
    assert.match(turnPacket.actions.find((a) => a.playerId === p.id).text, new RegExp(`${p.name} hamlesi`));
  }
  assert.match(turnPacket.actions.find((a) => a.playerId === deniz.id).text, /AFK/);

  // GM iki oyuncudan aynı anda zar ister; ikisi aynı anda atar → her zar bir kez, doğru kişiye
  await b.gmReply({
    turnNumber: 13, tts: false,
    feedEntries: [{ type: 'narration', speaker: 'SAHNE', text: 'Tur 13: projektör döner.' }],
    pendingRolls: [
      // v4.58: DC düşük; kıl payı ıskalama karar düğmesi açıp eşzamanlılık testini bekletmesin
      { id: 'r_ayse', playerId: ayse.id, stat: 'agi', dc: 6, reason: 'Kaçış' },
      { id: 'r_bora', playerId: bora.id, stat: 'agi', dc: 6, reason: 'Siper' }
    ]
  });
  await expectAllTurn(pages, 13, b);
  await Promise.all([ayse, bora].map((p) => seats[p.id].page.locator('#btnRollNow').waitFor({ state: 'visible' })));
  assert.equal(await seats[cem.id].page.locator('#btnRollNow').count(), 0, 'zar istenmeyen oyuncuda zar düğmesi yok');
  await Promise.all([ayse, bora].map((p) => seats[p.id].page.locator('#btnRollNow').click()));
  const s13 = await waitFor(async () => {
    const state = await b.state();
    return state.pendingRolls?.length === 2 && state.pendingRolls.every((r) => r.resolved && r.result) ? state : null;
  }, { what: 'both rolls resolved' });
  await waitInbox(b, 'roll_result', 'roll result packet queued');
  const naturals = ['r_ayse', 'r_bora'].map((id) => s13.pendingRolls.find((r) => r.id === id).result.natural).sort((x, y) => x - y);
  assert.deepEqual(naturals, [8, 14], 'iki zar da bir kez atıldı, sonuç kaybolmadı');
  assert.equal(s13.feed.filter((e) => e.type === 'roll' && e.turn === 13).length, 2);

  // Herkesin akışı Host'unkiyle aynı
  await b.gmReply({ turnNumber: 14, phase: 'playing', tts: false, feedEntries: [{ type: 'narration', speaker: 'SAHNE', text: 'Tur 14: sessizlik.' }] });
  await expectAllTurn(pages, 14, b);
  await waitFor(async () => (await Promise.all(Object.values(seats).map((s) => feedTexts(s.page))))
    .every((f) => f.some((x) => x.includes('Tur 14: sessizlik.'))), { what: 'feeds caught up', timeout: 10_000 });
  const hostFeed = await feedTexts(host.page);
  for (const [name, s] of Object.entries(seats)) assert.deepEqual(await feedTexts(s.page), hostFeed, `${name} akışı Host'unkiyle aynı`);

  // Deniz geç gelir: kendi karakterine bağlanır, Host onu masaya geri alır
  const late = await newPlayerPage(clientBrowser, { ...opts, player: deniz });
  pages.deniz = late;
  failOnPageErrors(t, { deniz: late });
  await joinWithCode(late, code);
  await expectTurn(late.page, 14);
  await host.page.locator(`[data-toggle-afk="${deniz.id}"]`).click();
  await waitFor(async () => !(await b.state()).players[deniz.id].afk, { what: 'deniz back' });
  await host.page.waitForFunction(() => /0\/5 HAZIR/.test(document.getElementById('readyCounterBadge').textContent));

  // Cem hamlesini yazıp sayfayı yeniler → kaldığı yerden; sonra herkes kilitler, Deniz de pakette
  await seats[cem.id].page.locator('#actionInput').fill('Cem yarım hamle');
  await seats[cem.id].page.reload({ waitUntil: 'domcontentloaded' });
  await expectTurn(seats[cem.id].page, 14);
  await seats[cem.id].page.waitForFunction(() => document.getElementById('actionInput').value === 'Cem yarım hamle');
  for (const p of [ayse, bora, cem, deniz]) {
    const page = (p.id === deniz.id ? late : seats[p.id]).page;
    if (p.id !== cem.id) await page.locator('#actionInput').fill(`${p.name} tur 14`);
    await page.locator('#btnToggleReady').click();
  }
  await host.page.locator('#actionInput').fill('Masa Başı tur 14');
  await host.page.locator('#btnToggleReady').click();
  const packet14 = await waitFor(() => {
    const p = b.latestInbox();
    return p?.eventType === 'player_turn' && p.actions.some((a) => /tur 14/.test(a.text)) && p;
  }, { what: 'turn 14 packet', timeout: 15_000 });
  assert.match(packet14.actions.find((a) => a.playerId === deniz.id).text, /Deniz tur 14/);
  assert.match(packet14.actions.find((a) => a.playerId === cem.id).text, /Cem yarım hamle/);
});
