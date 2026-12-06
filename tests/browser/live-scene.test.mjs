import test from 'node:test';
import assert from 'node:assert/strict';
import { makePlayer, waitFor } from '../helpers.mjs';
import { LIVE_CARD, LIVE_TEST_ENV, NPC_OPENING, NPC_SUMMARY, PLAYER_LINE } from '../live-scene-fixtures.mjs';
import { startTwoPlayerGame, waitInbox } from './browser-helpers.mjs';

test('Host canlı NPC’yi açar, oyuncu WebRTC mikrofonuyla konuşur ve iki tarayıcı altyazı alır', { timeout: 90_000 }, async (t) => {
  const hostPlayer = makePlayer('p_livehost', 'Canlı Host', { locked: true });
  const clientPlayer = makePlayer('p_liveplayer', 'Canlı Oyuncu', { locked: true });
  const { b, host, client } = await startTwoPlayerGame(t, {
    hostPlayer, clientPlayer, env: LIVE_TEST_ENV, firstReply: { liveScene: LIVE_CARD },
    clientArgs: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']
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
