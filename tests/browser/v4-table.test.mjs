// v4.18–v4.33 masa özellikleri, iki gerçek tarayıcıda (Host + oyuncu, gerçek P2P). Tek bir gerçek oyun
// gecesi hem prova hem oyun olduğu için, GM'e (Neon) yakıt harcatmadan burada sınanır: GM sahte cevaplarla oynanır.
import test from 'node:test';
import assert from 'node:assert/strict';
import { GEAR, makePlayer, waitFor } from '../helpers.mjs';
import { startTwoPlayerGame, expectTurn, waitInbox } from './browser-helpers.mjs';

const lockedPlayer = (id, name, extra = {}) => makePlayer(id, name, { locked: true, temperament: 'stoic', willpower: 10, ...extra });

test('🤝 Destek +2, 🌟 kritik rozet herkeste, 🤫 GM fısıltı şeridi yalnız alıcıda', { timeout: 120_000 }, async (t) => {
  const hostPlayer = lockedPlayer('p_hosta', 'Masa Host');
  const clientPlayer = lockedPlayer('p_clienta', 'Masa Oyuncu');
  // Host'un destekli zarı 17, oyuncunun zarı 20 (kritik).
  const { b, host, client } = await startTwoPlayerGame(t, { hostPlayer, clientPlayer, dice: [17, 20] });
  // The opening map defaults to the center. The whisper alert banner is shown in scene view.
  await Promise.all([host.page, client.page].map((page) => page.locator('#btnToggleStageLayout').click()));

  // 1) Oyuncu Host'a destek verir, ikisi de kilitler → tur paketi destek bilgisini taşır
  await client.page.locator('#assistTargetSelect').selectOption(hostPlayer.id);
  await client.page.locator('#actionInput').fill('Kapıyı tutup Host\'a siper veriyorum');
  await client.page.locator('#btnToggleReady').click();
  await waitFor(async () => (await b.state()).players[clientPlayer.id].ready, { what: 'client ready' });
  await host.page.locator('#actionInput').fill('Kilidi açmaya çalışıyorum');
  await host.page.locator('#btnToggleReady').click();
  const turnPacket = await waitInbox(b, 'player_turn');
  const clientAction = turnPacket.actions.find((a) => a.playerId === clientPlayer.id);
  assert.equal(clientAction.assistTarget, hostPlayer.id, 'destek hedefi GM paketine gider');
  assert.ok((await b.state()).squadEffects.some((e) => e.kind === 'assist' && e.targetPlayerId === hostPlayer.id));

  // 2) GM iki zar ister + oyuncuya özel fısıltı yollar
  await b.gmReply({
    turnNumber: 3, tts: false,
    pendingRolls: [
      { id: 'r_host', playerId: hostPlayer.id, stat: 'agi', dc: 12, reason: 'Kilit' },
      { id: 'r_client', playerId: clientPlayer.id, stat: 'agi', dc: 12, reason: 'Siper' }
    ],
    whispers: [{ playerId: clientPlayer.id, text: 'Test fısıltısı: kapının ardında nefes sesi.' }]
  });
  await Promise.all([expectTurn(host.page, 3), expectTurn(client.page, 3)]);

  // Fısıltı şeridi: oyuncuda görünür, Host'ta görünmez; tıklayınca Fısıltı sekmesi açılır
  await client.page.locator('#whisperAlertBanner').waitFor({ state: 'visible' });
  assert.match(await client.page.locator('#whisperAlertText').textContent(), /GM gözlemi/);
  assert.equal(await host.page.locator('#whisperAlertBanner').isVisible(), false, 'başkasının fısıltısı Host\'ta şerit açmaz');
  await client.page.locator('#btnOpenWhisperAlert').click();
  await client.page.locator('#whisperAlertBanner').waitFor({ state: 'hidden' });

  // 3) Host'un zarı destek sayesinde +2 (v4.57: tek zar, avantaj yok)
  await client.page.getByText('🎲 GM ZAR İSTEĞİ · ZORLUK 12 · ORTA', { exact: true }).waitFor({ state: 'visible' });
  const hostRollBtn = host.page.locator('#btnRollNow');
  await hostRollBtn.waitFor({ state: 'visible' });
  assert.match(await hostRollBtn.textContent(), /1d20/, 'destek avantaj zarı açmaz');
  assert.match(await host.page.locator('.roll-banner-meta').textContent(), /🤝 Destek \(Masa Oyuncu\) \+2/, 'zar şeridi desteği +2 olarak gösterir');
  await hostRollBtn.click();
  const hostRoll = await waitFor(async () => (await b.state()).pendingRolls.find((r) => r.id === 'r_host' && r.resolved), { what: 'host roll resolved' });
  assert.equal(hostRoll.result.advantageMode ?? null, null);
  assert.deepEqual(hostRoll.result.dice, [17]);
  assert.equal(hostRoll.result.natural, 17);
  assert.equal(hostRoll.result.assistBonus, 2, 'destek +2');

  // 4) Oyuncu doğal 20 atar. Kritik rozet iki ekranda görünür.
  const critSeen = (page) => page.waitForSelector('#critRollOverlay.is-nat20', { state: 'attached', timeout: 15_000 });
  const clientRollBtn = client.page.locator('#btnRollNow');
  await clientRollBtn.waitFor({ state: 'visible' });
  assert.equal(await client.page.locator('#chkPushWillpower, #btnLatePush').count(), 0);
  const crits = Promise.all([critSeen(host.page), critSeen(client.page)]);
  await clientRollBtn.click();
  const clientRoll = await waitFor(async () => (await b.state()).pendingRolls.find((r) => r.id === 'r_client' && r.resolved), { what: 'client roll resolved' });
  assert.equal(clientRoll.result.natural, 20);
  assert.equal(clientRoll.result.advantageMode ?? null, null, 'destek veren kendi zarında avantaj almaz');
  const s = await b.state();
  assert.equal(s.players[clientPlayer.id].willpower, 10);
  assert.equal(clientRoll.result.pushBonus, undefined);
  await crits;
  assert.match(await host.page.locator('#critRollOverlay').textContent(), /Masa Oyuncu/);
  await waitInbox(b, 'roll_result');
});

test('🚐 Ortak kasa: oyuncu eşya koyar ve alır, Host aynı kasayı görür; kasa kilitliyken eşya çekilemez', { timeout: 120_000 }, async (t) => {
  const hostPlayer = lockedPlayer('p_hostb', 'Kasa Host');
  const clientPlayer = lockedPlayer('p_clientb', 'Kasa Oyuncu', {
    inventory: [GEAR.m4(), GEAR.makarov(), GEAR.smoke()]
  });
  const sparePistol = { ...GEAR.makarov(), id: 'loot_spare_9mm', name: 'Saha 9mm Yedek Tabanca' };
  const { b, host, client } = await startTwoPlayerGame(t, {
    hostPlayer, clientPlayer,
    firstReply: { stashPatch: { label: 'Marek\'in Minibüsü', accessible: true, add: [GEAR.bandage(), sparePistol] } }
  });
  const stashOf = async () => (await b.state()).stash;
  assert.equal((await stashOf()).items.length, 2);

  // Oyuncu kasayı açar, Makarov'u koyar
  await client.page.locator('#btnOpenStash').click();
  await client.page.locator('#stashModal').waitFor({ state: 'visible' });
  await client.page.locator('#stashModalBody [data-stash-put="makarov"]').click();
  await waitFor(async () => (await stashOf()).items.some((i) => i.id === 'makarov'), { what: 'makarov in stash' });
  assert.ok(!(await b.state()).players[clientPlayer.id].inventory.some((i) => i.id === 'makarov'));
  // Host'un düğmesi yeni sayıyı gösterir
  await host.page.waitForFunction(() => /Kasa \(3\)/.test(document.getElementById('btnOpenStash').textContent));

  // Oyuncu kasadan sargıyı alır
  await client.page.locator('#stashModalBody [data-stash-take="bandage_1"]').click();
  await waitFor(async () => (await b.state()).players[clientPlayer.id].inventory.some((i) => i.id === 'bandage_1'), { what: 'bandage taken' });

  // Ana silah doluyken özel kimlikli tabanca kasadan yan slota alınır.
  await client.page.locator('#stashModalBody [data-stash-take="loot_spare_9mm"]').click();
  const pistolCard = client.page.locator('#myInventoryList .inv-item').filter({ hasText: sparePistol.name });
  assert.equal(await pistolCard.locator('.inv-slot-tag').textContent(), '2 · YAN SİLAH');
  assert.deepEqual((await b.state()).players[clientPlayer.id].inventory.find((i) => i.id === sparePistol.id), sparePistol);
  await host.page.waitForFunction(() => /Kasa \(1\)/.test(document.getElementById('btnOpenStash').textContent));
  await client.page.locator('#btnCloseStash').click();

  // GM ekibi sahaya çıkarır: kasa kilitlenir, al düğmesi yoktur, köprü de reddeder
  await b.gmReply({ turnNumber: 3, tts: false, stashPatch: { accessible: false } });
  await Promise.all([expectTurn(host.page, 3), expectTurn(client.page, 3)]);
  await client.page.waitForFunction(() => /🔒 Kasa/.test(document.getElementById('btnOpenStash').textContent));
  await client.page.locator('#btnOpenStash').click();
  await client.page.locator('#stashModal').waitFor({ state: 'visible' });
  assert.equal(await client.page.locator('#stashModalBody [data-stash-take]').count(), 0, 'kilitli kasadan alınamaz');
  const refused = await b.post('/api/stash-take', { playerId: clientPlayer.id, itemId: 'makarov' });
  assert.notEqual(refused.json?.ok, true, 'köprü kilitli kasadan eşya vermez');
});

test('🚶 Krokide jetonu sürükle → keşifte jeton yürür, Host\'ta da yer değiştirir; 📦 Bırak; ⏳ son kalan oyuncu uyarısı', { timeout: 120_000 }, async (t) => {
  const hostPlayer = lockedPlayer('p_hostc', 'Kroki Host');
  const clientPlayer = lockedPlayer('p_clientc', 'Kroki Oyuncu', { inventory: [GEAR.makarov(), GEAR.fakeId()] });
  const { b, host, client } = await startTwoPlayerGame(t, {
    hostPlayer, clientPlayer,
    firstReply: {
      tacticalMapPatch: {
        replace: true, title: 'Test Krokisi',
        props: [{ id: 'pillar', label: 'Beton Kolon', kind: 'cover', cover: 'full', x: 60, y: 30, w: 7, h: 12 }],
        tokens: [
          { id: hostPlayer.id, label: 'Kroki Host', side: 'player', x: 15, y: 20 },
          { id: clientPlayer.id, label: 'Kroki Oyuncu', side: 'player', x: 20, y: 45 },
          { id: 'drone', label: 'Tarama Dronu', side: 'enemy', x: 80, y: 40 }
        ]
      }
    }
  });

  // Oyuncu kendi jetonunu tutup sağa sürükler
  const token = client.page.locator(`#tacticalMapSvg [data-tac-id="${clientPlayer.id}"]`).first();
  await token.waitFor({ state: 'visible' });
  // Kroki ilk çizimden sonra birkaç yüz ms içinde yerine oturur; yavaş CI'da erken ölçülen yer boş zemine düşer
  // (v4.53 koşusundaki kırmızı). Jetonun kutusu nabız animasyonuyla büyüyüp küçülür ama merkezi sabittir:
  // merkez iki ölçümde aynı kalana ve o noktada gerçekten kendi jetonumuz olana dek bekle.
  let lastCenter = null;
  const from = await waitFor(async () => {
    const box = await token.boundingBox();
    if (!box) return null;
    const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const settled = lastCenter && Math.hypot(center.x - lastCenter.x, center.y - lastCenter.y) < 1;
    lastCenter = center;
    if (!settled) return null;
    const hit = await client.page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[data-tac-id]')?.dataset.tacId, [center.x, center.y]);
    return hit === clientPlayer.id ? center : null;
  }, { timeout: 10_000, interval: 250, what: 'token settled on the map' });
  await client.page.mouse.move(from.x, from.y);
  await client.page.mouse.down();
  for (let i = 1; i <= 8; i++) await client.page.mouse.move(from.x + i * 25, from.y - i * 4);
  // Önizleme bir pointermove'da çizilir; yavaş CI'da ilk hareketler sürükleme başlamadan gelebilir.
  // Hemen saymak yerine fareyi hafifçe kıpırdatarak çizilmesini bekle (rastlantısal kırmızıyı önler).
  let nudge = 0;
  const previewDrawn = await waitFor(async () => {
    if ((await client.page.locator('#tacticalMapSvg .tac-drag-preview *').count()) > 0) return true;
    nudge = 1 - nudge;
    await client.page.mouse.move(from.x + 200 + nudge, from.y - 32);
    return false;
  }, { timeout: 5000, interval: 100, what: 'drag preview' }).catch(() => false);
  assert.ok(previewDrawn, 'sürüklerken önizleme oku çizilir');
  await client.page.mouse.up();
  // v4.37 keşif: çatışma yokken sürüklemek ok bırakmaz, jetonu gerçekten yürütür (köprü uygular)
  const moved = await waitFor(async () => {
    const tok = (await b.state()).tacticalMap?.tokens?.find((x) => x.id === clientPlayer.id);
    return tok && tok.x > 25 ? tok : null;
  }, { what: 'explore move at the bridge' });
  assert.ok(moved.x > 25, `jeton sağa yürür (${JSON.stringify(moved)})`);
  // Host'un krokisinde takım arkadaşının jetonu yeni yerinde
  await host.page.waitForFunction(([id, x]) => {
    const el = document.querySelector(`#tacticalMapSvg g[data-tac-id="${id}"]`);
    return Boolean(el) && Math.abs(Number(el.dataset.tacX) - x) < 0.6;
  }, [clientPlayer.id, moved.x]);

  // Eşya bırakma: onay sonrası köprü eşyayı envanterden çıkarır
  await client.page.locator('[data-drop-item="makarov"]').click();
  await waitFor(async () => !(await b.state()).players[clientPlayer.id].inventory.some((i) => i.id === 'makarov'), { what: 'makarov dropped' });

  // Host kilitler → oyuncu masadaki son kişi: düğmesi "⏳" ile parlar
  await host.page.locator('#actionInput').fill('Kolona koşuyorum');
  await host.page.locator('#btnToggleReady').click();
  const readyBtn = client.page.locator('#btnToggleReady');
  await client.page.waitForFunction(() => document.getElementById('btnToggleReady').classList.contains('is-last-unready'));
  assert.match(await readyBtn.textContent(), /⏳/);
  assert.equal(await host.page.locator('#btnToggleReady.is-last-unready').count(), 0, 'kilitleyen Host uyarı görmez');
  await client.page.locator('#actionInput').fill('Dronun arkasına dolanıyorum');
  await readyBtn.click();
  const packet = await waitInbox(b, 'player_turn');
  const act = packet.actions.find((a) => a.playerId === clientPlayer.id);
  assert.equal(act.moveIntent, undefined, 'keşifte hareket oku yok');
  const walk = (packet.exploreMoves || []).find((m) => m.playerId === clientPlayer.id);
  assert.ok(walk && walk.to.x === moved.x, `keşif hareketi GM paketine gider (${JSON.stringify(packet.exploreMoves)})`);
});

test('📺 Watch Party ve 📊 Operasyon Karnesi Host\'un tek tıkıyla oyuncunun ekranında da açılır', { timeout: 120_000 }, async (t) => {
  const hostPlayer = lockedPlayer('p_hostd', 'Parti Host');
  const clientPlayer = lockedPlayer('p_clientd', 'Parti Oyuncu');
  const { host, client } = await startTwoPlayerGame(t, { hostPlayer, clientPlayer, turn: 4 });

  // Oyuncu kendi "Önceki Bölümde" penceresinde Watch Party düğmesini görmez
  await client.page.locator('#btnRecap').click();
  await client.page.locator('#recapModal').waitFor({ state: 'visible' });
  assert.equal(await client.page.locator('#recapModalBody [data-watch-party-video]').count(), 0);
  // Host başlatır → oyuncunun açık penceresi kapanır, video ikisinde de açılır
  await host.page.locator('#btnRecap').click();
  await host.page.locator('#recapModalBody [data-watch-party-video]').click();
  await Promise.all([
    host.page.locator('#introOverlay').waitFor({ state: 'visible' }),
    client.page.locator('#introOverlay').waitFor({ state: 'visible' })
  ]);
  assert.equal(await client.page.locator('#recapModal').isVisible(), false);
  await host.page.locator('#btnIntroSkip').click();
  await client.page.locator('#btnIntroSkip').click();
  await Promise.all([
    host.page.locator('#introOverlay').waitFor({ state: 'hidden' }),
    client.page.locator('#introOverlay').waitFor({ state: 'hidden' })
  ]);

  // Karne: Host açar, "Tüm Masada Göster" → oyuncuda da açılır
  await host.page.locator('#btnRecap').click();
  await host.page.locator('#recapModalBody [data-open-session-summary]').click();
  await host.page.locator('#sessionSummaryModal').waitFor({ state: 'visible' });
  await host.page.locator('#sessionSummaryBody [data-broadcast-summary]').click();
  await client.page.locator('#sessionSummaryModal').waitFor({ state: 'visible' });
  assert.match(await client.page.locator('#sessionSummaryBody').textContent(), /Parti Oyuncu/);
  assert.equal(await client.page.locator('#sessionSummaryBody [data-broadcast-summary]').count(), 0, 'oyuncu karneyi masaya yayınlayamaz');
});

// Oyun gecesi Host'un ilk tıkı: kayıtlı kampanya (tur 12) açılırken "▶ Kaldığın Yerden Devam Et".
// YD_RESUME_STATE verilirse (ör. gerçek campaign/public_state.json) o kayıtla koşar; yoksa küçük bir örnek kayıt kullanır.
test('▶ Kaldığın yerden devam: tur 12 kaydı Host\'ta seçimle açılır, oyuncu karakterine döner, tur ilerler', { timeout: 120_000 }, async (t) => {
  const fs = await import('node:fs');
  const { baseState, startBridge } = await import('../helpers.mjs');
  const { chromium, failOnPageErrors, launchGathering, newPlayerPage, startSignaling } = await import('./browser-helpers.mjs');
  let state;
  let hostPlayer;
  let clientPlayer;
  if (process.env.YD_RESUME_STATE) {
    state = JSON.parse(fs.readFileSync(process.env.YD_RESUME_STATE, 'utf8'));
    const alive = Object.values(state.players).filter((p) => p.alive !== false && !p.afk);
    [hostPlayer, clientPlayer] = alive;
    for (const p of Object.values(state.players)) {
      p.ready = false;
      if (p !== hostPlayer && p !== clientPlayer) p.afk = true; // bu testte yalnız iki kişi bağlanır
    }
  } else {
    hostPlayer = lockedPlayer('p_hoste', 'Devam Host', { inventory: [GEAR.ak47()] });
    clientPlayer = lockedPlayer('p_cliente', 'Devam Oyuncu', { hp: 7, stress: 3, inventory: [GEAR.medkit()] });
    state = baseState({
      phase: 'playing', turnNumber: 12,
      scene: { title: 'Kuzey Viyadüğü', summary: 'Yağmur altında bekleyiş.' },
      tacticalMap: { title: 'Kuzey Viyadüğü', props: [{ id: 'wall', kind: 'cover', x: 70, y: 25 }] },
      players: { [hostPlayer.id]: hostPlayer, [clientPlayer.id]: clientPlayer },
      feed: [{ id: 'f1', turn: 12, type: 'narration', speaker: 'SAHNE', text: 'Tur 12 anlatısı.' }],
      stash: { label: 'Minibüs', accessible: false, items: [GEAR.smoke()] },
      recap: { title: 'Önceki Bölümde', summary: 'Kısa özet.' }
    });
  }
  const turn = state.turnNumber;
  const b = await startBridge({ state });
  t.after(() => b.stop());
  const signaling = await startSignaling();
  t.after(() => signaling.close());
  const hostBrowser = await chromium.launch({ channel: process.env.YD_HOST_BROWSER || 'chrome' });
  t.after(() => hostBrowser.close());
  const clientBrowser = await chromium.launch({ channel: process.env.YD_CLIENT_BROWSER || 'msedge' });
  t.after(() => clientBrowser.close());
  const host = await newPlayerPage(hostBrowser, { player: hostPlayer, bridge: b, signalPort: signaling.port, isHost: true });
  const client = await newPlayerPage(clientBrowser, { player: clientPlayer, bridge: b, signalPort: signaling.port });
  failOnPageErrors(t, { host, client });

  await host.page.locator('#btnHostRoom').click();
  await host.page.locator('#hostLaunchModal').waitFor({ state: 'visible' });
  assert.match(await host.page.locator('#hostLaunchSummary').textContent(), new RegExp(`Tur #${turn}`));
  await host.page.locator('#btnHostContinueSession').click();
  // v4.53: kayıtlı oturum önce toplanma lobisinde açılır; oyuncu bağlanıp hazır der, Host özet introyu başlatır
  const room = await waitFor(() => host.page.evaluate(() => localStorage.getItem('yd_last_host_code')), { what: 'room open', timeout: 15_000 });
  await host.page.locator('#lobbyGatheringBox').waitFor({ state: 'visible' });
  assert.match(await host.page.locator('#lobbyGatheringTurnBadge').textContent(), new RegExp(`TUR #${turn}`));
  await client.page.locator('#inputRoomCode').fill(room);
  await client.page.locator('#btnJoinRoom').click();
  await launchGathering([host, client]);
  await Promise.all([expectTurn(host.page, turn), expectTurn(client.page, turn)]);
  await host.page.waitForFunction((code) => document.getElementById('btnHudRoomCopy').textContent.includes(code), room);

  // Kayıt aynen korunur: tur, oyuncunun HP/stresi, envanter
  const s = await b.state();
  assert.equal(s.turnNumber, turn);
  assert.equal(s.players[clientPlayer.id].hp, clientPlayer.hp);
  assert.equal(s.players[clientPlayer.id].stress, clientPlayer.stress);
  assert.deepEqual(s.players[clientPlayer.id].inventory.map((i) => i.id), clientPlayer.inventory.map((i) => i.id));
  await client.page.waitForFunction((name) => document.getElementById('gameScreen').textContent.includes(name), clientPlayer.name);

  // Bir tur döner
  await client.page.locator('#actionInput').fill('Devam testi: oyuncu hamlesi');
  await client.page.locator('#btnToggleReady').click();
  await host.page.locator('#actionInput').fill('Devam testi: Host hamlesi');
  await host.page.locator('#btnToggleReady').click();
  const packet = await waitInbox(b, 'player_turn');
  assert.equal(packet.actions.length >= 2, true);
  await b.gmReply({ turnNumber: turn + 1, tts: false, feedEntries: [{ type: 'narration', speaker: 'SAHNE', text: 'Devam eden sahne.' }] });
  await Promise.all([expectTurn(host.page, turn + 1), expectTurn(client.page, turn + 1)]);
});
