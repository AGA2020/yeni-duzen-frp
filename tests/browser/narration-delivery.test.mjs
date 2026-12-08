import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pcmToWav } from '../../bridge/tts.mjs';
import { baseState, makePlayer, startBridge } from '../helpers.mjs';
import { chromium, startTwoPlayerGame } from './browser-helpers.mjs';

test('Sahne sesi kroki aktarımının önüne geçer ve geç kalan oyuncu başlama sinyalini uzatmaz', { timeout: 25_000 }, async (t) => {
  const bridge = await startBridge({ state: baseState() });
  t.after(() => bridge.stop());
  const browser = await chromium.launch({ channel: process.env.YD_HOST_BROWSER || 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.route('**/narration-test', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto(`${bridge.base}/narration-test`);
  await page.clock.install();
  await page.evaluate(async () => {
    const { app, audio } = await import('/state.js');
    const { enqueueMediaForPeer, hostScheduleSyncedAudioCue, MEDIA_CHUNK_BYTES } = await import('/p2p-media.js');
    const playback = [];
    audio.ttsEnabled = true;
    audio.enqueueNarration = (entryId) => playback.push(entryId);
    app.role = 'host';
    app.bridgeAvailable = true;
    const chunks = [];
    const cues = [];
    const connect = (peer) => ({
      open: true,
      peer,
      send(msg) {
        if (msg.type === 'media_chunk') chunks.push([msg.key, msg.idx]);
        if (msg.type === 'audio_cue') cues.push([peer, msg.entryId]);
      }
    });
    app.clientConns.set('ready', connect('ready'));
    app.clientConns.set('slow', connect('slow'));
    const mapUrl = '/media/mapa.jpg';
    const audioUrl = '/media/tts_turn.ogg';
    app.peerMediaReady.set('ready', new Set([audioUrl]));
    enqueueMediaForPeer('ready', mapUrl, { bytes: new Uint8Array(MEDIA_CHUNK_BYTES * 4), isAudio: false, mime: 'image/jpeg' });
    enqueueMediaForPeer('ready', audioUrl, { bytes: new Uint8Array(MEDIA_CHUNK_BYTES * 2), isAudio: true, mime: 'audio/ogg' });
    hostScheduleSyncedAudioCue({ id: 'turn', audioUrl });
    window.narrationTest = { chunks, cues, playback };
  });

  await page.clock.runFor(500);
  const read = () => page.evaluate(() => window.narrationTest);
  const { chunks, cues } = await read();
  assert.deepEqual(chunks, [
    ['/media/mapa.jpg', 0], ['/media/tts_turn.ogg', 0], ['/media/tts_turn.ogg', 1],
    ['/media/mapa.jpg', 1], ['/media/mapa.jpg', 2], ['/media/mapa.jpg', 3]
  ]);
  assert.deepEqual(cues, []);
  await page.clock.runFor(2_500);
  const started = await read();
  assert.deepEqual(started.cues, [['ready', 'turn'], ['slow', 'turn']]);
  assert.deepEqual(started.playback, ['turn']);
});

test('Host anlatıcıyı başlatır, aktarımı geciken oyuncu son parça gelince dinler', { timeout: 60_000 }, async (t) => {
  const { b, host, client } = await startTwoPlayerGame(t, {
    hostPlayer: makePlayer('p_narrhost', 'Anlatım Host', { locked: true }),
    clientPlayer: makePlayer('p_narrclient', 'Anlatım Oyuncu', { locked: true })
  });
  const filename = 'tts-delayed.wav';
  const mediaDir = path.join(b.dir, 'media');
  fs.mkdirSync(mediaDir, { recursive: true });
  fs.writeFileSync(path.join(mediaDir, filename), pcmToWav(Buffer.alloc(16000 * 2 * 5), 16000));
  await host.page.evaluate(async (audioUrl) => {
    const { app } = await import('./state.js');
    const { broadcastStateToPeers } = await import('./host.js');
    const { getPreferredMediaConn, tryAutoPlayLatestNarration } = await import('./p2p-media.js');
    const held = [];
    const originals = new Map();
    for (const conn of [...app.clientConns.values(), ...app.clientMediaConns.values()]) {
      const send = conn.send;
      originals.set(conn, send);
      conn.send = (msg, ...args) => {
        if (msg.type === 'media_chunk' && msg.key === audioUrl) held.push([msg, args]);
        else return send.call(conn, msg, ...args);
      };
    }
    window.releaseNarration = () => {
      for (const [conn, send] of originals) conn.send = send;
      const { conn } = getPreferredMediaConn([...app.clientConns.keys()][0]);
      for (const [msg, args] of held) conn.send(msg, ...args);
      return held.length;
    };
    app.state = { ...app.state, feed: [...app.state.feed, {
      id: 'delayed-narration', turn: app.state.turnNumber, type: 'narration', speaker: 'SAHNE',
      text: 'Anlatıcı test kaydı.', audioUrl
    }] };
    broadcastStateToPeers();
    tryAutoPlayLatestNarration();
  }, `/media/${filename}`);

  await client.page.waitForFunction(async () => {
    const { app } = await import('./state.js');
    return app.lateAudioCue?.entryId === 'delayed-narration';
  }, undefined, { timeout: 6_000 });
  await host.page.locator('#btnStopNarration').waitFor({ state: 'visible', timeout: 3_000 });
  assert.equal(await client.page.locator('#btnStopNarration').isVisible(), false);
  assert.ok(await host.page.evaluate(() => window.releaseNarration()) > 0);
  await client.page.locator('#btnStopNarration').waitFor({ state: 'visible', timeout: 3_000 });
});
