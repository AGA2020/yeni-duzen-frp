import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { baseState, makePlayer, startBridge, waitFor } from '../helpers.mjs';
import { LIVE_CARD, LIVE_TEST_ENV, NPC_OPENING, NPC_SUMMARY, PLAYER_LINE, SECOND_LIVE_CARD, SECOND_NPC_OPENING } from '../live-scene-fixtures.mjs';
import { chromium, expectTurn, failOnPageErrors, launchGathering, newPlayerPage, startSignaling, startTwoPlayerGame, waitInbox } from './browser-helpers.mjs';

const fakeMic = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'];

async function watchLiveMedia(page) {
  await page.evaluate(() => {
    const calls = new Map();
    const Peer = window.Peer;
    const emit = Peer.prototype.emit;
    Peer.prototype.emit = function (name, ...args) {
      const [call] = args;
      if (name === 'call' && call?.metadata?.kind === 'yd-live-npc') {
        calls.set(call.metadata.sceneId, call);
      }
      return emit.call(this, name, ...args);
    };
    window.liveCallIds = () => [...calls.keys()];
    window.liveCallOpen = (id) => calls.get(id)?.open === true;
    window.liveAudioEnergy = async (id) => {
      const rtc = calls.get(id)?.peerConnection;
      if (!rtc || rtc.connectionState === 'closed') return 0;
      const stats = await rtc.getStats();
      return [...stats.values()].reduce((total, row) => (
        row.type === 'inbound-rtp' && row.kind === 'audio' ? total + (row.totalAudioEnergy || 0) : total
      ), 0);
    };
  });
}

test('Host canlı NPC’yi açar, oyuncu WebRTC mikrofonuyla konuşur ve iki tarayıcı altyazı alır', { timeout: 90_000 }, async (t) => {
  const hostPlayer = makePlayer('p_livehost', 'Canlı Host', { locked: true });
  const clientPlayer = makePlayer('p_liveplayer', 'Canlı Oyuncu', { locked: true });
  const { b, host, client } = await startTwoPlayerGame(t, {
    hostPlayer, clientPlayer, env: LIVE_TEST_ENV, firstReply: { liveScene: LIVE_CARD },
    clientArgs: fakeMic
  });
  const hostBand = host.page.locator('#liveSceneBand');
  const clientBand = client.page.locator('#liveSceneBand');
  await Promise.all([hostBand.waitFor({ state: 'visible' }), clientBand.waitFor({ state: 'visible' })]);
  assert.equal(await clientBand.locator('[data-live="start"]').count(), 0);
  await client.page.evaluate(() => {
    const connections = [];
    const NativeRTC = window.RTCPeerConnection;
    window.RTCPeerConnection = class extends NativeRTC {
      constructor(...args) {
        super(...args);
        connections.push(this);
      }
    };
    window.receivedNpcAudio = async () => {
      for (const connection of connections) {
        const stats = await connection.getStats();
        if ([...stats.values()].some((row) => row.type === 'inbound-rtp' && row.kind === 'audio' && row.totalAudioEnergy > 0)) return true;
      }
      return false;
    };
  });

  await hostBand.locator('[data-live="start"]').click();
  await Promise.all([
    hostBand.getByText(NPC_OPENING, { exact: false }).waitFor({ timeout: 15_000 }),
    clientBand.getByText(NPC_OPENING, { exact: false }).waitFor({ timeout: 15_000 })
  ]);
  await client.page.waitForFunction(() => window.receivedNpcAudio(), undefined, { timeout: 15_000 });
  await clientBand.locator('[data-live="ptt"]').focus();
  await client.page.keyboard.down('v');
  try {
    await Promise.all([
      hostBand.getByText(PLAYER_LINE, { exact: false }).waitFor({ timeout: 15_000 }),
      clientBand.getByText(PLAYER_LINE, { exact: false }).waitFor({ timeout: 15_000 })
    ]);
  } finally {
    await client.page.keyboard.up('v');
  }
  await Promise.all([
    clientBand.getByText('Başvurunuzu aldım.', { exact: false }).waitFor({ timeout: 15_000 }),
    hostBand.getByText('Başvurunuzu aldım.', { exact: false }).waitFor({ timeout: 15_000 })
  ]);
  await waitFor(async () => !(await b.state()).liveScene, { what: 'live conversation ends' });
  await Promise.all([hostBand.waitFor({ state: 'hidden' }), clientBand.waitFor({ state: 'hidden' })]);
  await host.page.locator('#actionInput').fill('Yanıtı bekliyorum.');
  await client.page.locator('#actionInput').fill('Başvuruyu tamamlıyorum.');
  await client.page.locator('#btnToggleReady').click();
  await waitFor(async () => (await b.state()).players[clientPlayer.id].ready, { what: 'client ready' });
  await host.page.locator('#btnToggleReady').click();
  const packet = await waitInbox(b, 'player_turn');
  assert.equal(packet.liveSceneResults[0].npcSummary, NPC_SUMMARY);
  assert.ok(packet.liveSceneResults[0].lines.some((line) => line.speaker === clientPlayer.name && line.text === PLAYER_LINE));
  assert.equal((await b.state()).liveSceneResults, undefined);
});

test('beş kişi HQ’da iki NPC sohbetini ayrı duyar, oyuncu sohbet değiştirince eski akış kapanır', { timeout: 160_000 }, async (t) => {
  const players = Array.from({ length: 5 }, (_, index) => makePlayer(`p_camp${index}`, `Kamp Oyuncusu ${index}`, { locked: true }));
  const b = await startBridge({
    env: { ...LIVE_TEST_ENV, YD_LIVE_KEEP_OPEN: '1' },
    state: baseState({
      phase: 'playing', turnNumber: 12, camp: { label: 'HQ', rounds: 0 },
      tacticalMap: { title: 'HQ', props: [{ id: 'wall', kind: 'cover', x: 70, y: 25 }] },
      players: Object.fromEntries(players.map((player) => [player.id, player]))
    })
  });
  t.after(() => b.stop());
  await b.gmReply({ turnNumber: 12, phase: 'playing', tts: false, liveScenes: [LIVE_CARD, SECOND_LIVE_CARD] });
  const [first, second] = (await b.state()).liveScenes;

  const signal = await startSignaling();
  t.after(() => signal.close());
  const hostBrowser = await chromium.launch({ channel: process.env.YD_HOST_BROWSER || 'chrome' });
  t.after(() => hostBrowser.close());
  const clientBrowser = await chromium.launch({ channel: process.env.YD_CLIENT_BROWSER || 'msedge', args: fakeMic });
  t.after(() => clientBrowser.close());
  const options = { bridge: b, signalPort: signal.port };
  const host = await newPlayerPage(hostBrowser, { ...options, player: players[0], isHost: true });
  const clients = [];
  for (const player of players.slice(1)) clients.push(await newPlayerPage(clientBrowser, { ...options, player }));
  const [talker, other, listener, wanderer] = clients.map(({ page }) => page);
  const everyone = [host, ...clients];
  failOnPageErrors(t, Object.fromEntries(everyone.map((seat, index) => [players[index].id, seat])));
  await host.page.locator('#btnHostRoom').click();
  await host.page.locator('#btnHostContinueSession').click();
  const code = await waitFor(() => host.page.evaluate(() => localStorage.getItem('yd_last_host_code')), { what: 'HQ room code' });
  await Promise.all(clients.map(async ({ page }) => {
    await page.locator('#inputRoomCode').fill(code);
    await page.locator('#btnJoinRoom').click();
  }));
  await launchGathering(everyone, { withIntro: false });
  await Promise.all(everyone.map(({ page }) => expectTurn(page, 12)));
  await Promise.all(clients.map(({ page }) => watchLiveMedia(page)));

  const room = (page, scene) => page.getByRole('region', { name: `${scene.npcName} ile canlı konuşma`, exact: true });
  const join = (page, scene) => room(page, scene).getByRole('button', { name: 'Sohbete katıl' }).click();
  await join(talker, first);
  await room(talker, first).getByText(NPC_OPENING, { exact: false }).waitFor();
  await talker.waitForFunction(async (id) => await window.liveAudioEnergy(id) > 0, first.id, { timeout: 15_000 });
  await join(other, second);
  await room(other, second).getByText(SECOND_NPC_OPENING, { exact: false }).waitFor();
  await other.waitForFunction(async (id) => await window.liveAudioEnergy(id) > 0, second.id, { timeout: 15_000 });
  await join(listener, first);
  await listener.waitForFunction((id) => window.liveCallOpen(id), first.id, { timeout: 15_000 });
  assert.deepEqual((await b.state()).liveScenes.map((scene) => scene.status), ['live', 'live']);
  assert.deepEqual(await talker.evaluate(() => window.liveCallIds()), [first.id]);
  assert.deepEqual(await other.evaluate(() => window.liveCallIds()), [second.id]);
  assert.deepEqual(await listener.evaluate(() => window.liveCallIds()), [first.id]);
  assert.deepEqual(await wanderer.evaluate(() => window.liveCallIds()), []);
  assert.equal(await host.page.locator('#liveSceneBand .live-subs:visible').count(), 0);
  assert.equal(await room(talker, second).getByText(SECOND_NPC_OPENING, { exact: false }).count(), 0);
  assert.equal(await room(other, first).getByText(NPC_OPENING, { exact: false }).count(), 0);
  const energyBefore = await listener.evaluate((id) => window.liveAudioEnergy(id), first.id);
  await room(talker, first).locator('[data-live="ptt"]').focus();
  await talker.keyboard.down('v');
  try {
    await room(listener, first).getByText(PLAYER_LINE, { exact: false }).waitFor({ timeout: 15_000 });
    await listener.waitForFunction(async ({ id, baseline }) => await window.liveAudioEnergy(id) > baseline,
      { id: first.id, baseline: energyBefore }, { timeout: 15_000 });
  } finally {
    await talker.keyboard.up('v');
  }
  assert.equal(await room(other, second).getByText(PLAYER_LINE, { exact: false }).count(), 0);
  assert.equal(await wanderer.locator('#liveSceneBand .live-subs:visible').count(), 0);

  await join(talker, second);
  await room(talker, second).locator('[data-live="ptt"]').waitFor();
  await room(talker, first).locator('.live-subs').waitFor({ state: 'hidden' });
  await talker.waitForFunction(({ old, current }) => !window.liveCallOpen(old) && window.liveCallOpen(current),
    { old: first.id, current: second.id }, { timeout: 15_000 });
  assert.deepEqual((await b.state()).liveScenes.map((scene) => scene.participantIds), [[players[3].id], [players[2].id, players[1].id]]);

  const turn = await b.post('/api/turn', { eventType: 'player_turn', actions: [] });
  assert.equal(turn.status, 200);
  assert.equal(b.latestInbox().liveSceneResults.length, 2);
  await Promise.all(everyone.map(({ page }) => page.locator('#liveSceneBand').waitFor({ state: 'hidden' })));
});

function makeSilentWav(seconds = 2.5, sampleRate = 8000) {
  const numSamples = Math.round(seconds * sampleRate);
  const dataBytes = numSamples * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);
  return buf;
}

test('önce anlatıcı konuşur, canlı konuşma anlatım bitince kendiliğinden devreye girer', { timeout: 90_000 }, async (t) => {
  const hostPlayer = makePlayer('p_orderhost', 'Sıra Host', { locked: true });
  const clientPlayer = makePlayer('p_orderclient', 'Sıra Oyuncu', { locked: true });
  const { b, host, client } = await startTwoPlayerGame(t, {
    hostPlayer, clientPlayer, env: LIVE_TEST_ENV,
    state: {
      feed: [{ id: 'narr_t1', turn: 1, type: 'narration', speaker: 'ANLATICI', text: 'Tünel çıkışı sisle kaplı.', audioUrl: '/media/test_narr.wav' }]
    },
    firstReply: { liveScene: LIVE_CARD }
  });
  fs.mkdirSync(path.join(b.dir, 'media'), { recursive: true });
  fs.writeFileSync(path.join(b.dir, 'media', 'test_narr.wav'), makeSilentWav(2.8));

  const hostBand = host.page.locator('#liveSceneBand');
  const clientBand = client.page.locator('#liveSceneBand');
  await Promise.all([hostBand.waitFor({ state: 'visible' }), clientBand.waitFor({ state: 'visible' })]);

  // Host anlatıcı sesini oynatır (gerçek WAV): canlı konuşma hemen başlatılamaz, sıraya alınabilir
  await host.page.locator('[data-play-audio="narr_t1"]').first().click();
  await host.page.locator('#btnStopNarration').waitFor({ state: 'visible', timeout: 5_000 });
  await hostBand.locator('[data-live="queue_start"]').waitFor({ state: 'visible', timeout: 5_000 });
  assert.equal(await hostBand.locator('[data-live="start"]').count(), 0);

  await hostBand.locator('[data-live="queue_start"]').click();
  await hostBand.locator('[data-live="unqueue_start"]').waitFor({ state: 'visible', timeout: 5_000 });
  assert.equal((await b.state()).liveScene.status, 'offered');

  // Anlatıcı bitince canlı konuşma kendiliğinden başlar ve iki tarayıcı da NPC açılışını alır
  await host.page.locator('#btnStopNarration').waitFor({ state: 'hidden', timeout: 10_000 });
  await Promise.all([
    hostBand.getByText(NPC_OPENING, { exact: false }).waitFor({ timeout: 15_000 }),
    clientBand.getByText(NPC_OPENING, { exact: false }).waitFor({ timeout: 15_000 })
  ]);
  assert.equal((await b.state()).liveScene.status, 'live');
  assert.equal(await host.page.locator('#btnStopNarration').isVisible(), false);
});
