import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { startBridge, baseState, makePlayer, waitFor } from './helpers.mjs';

describe('v3.26 güvenlik, yetki kontrolü ve yedek kilitlenme koruması', () => {
  test('yetkisiz istemciler fısıltıları okuyamaz, kampanyayı sıfırlayamaz ve yabancı Origin CORS 403 alır', async () => {
    const b = await startBridge({
      state: baseState({ turnNumber: 2, phase: 'playing', players: { p_ali: makePlayer('p_ali', 'Ali') } })
    });
    try {
      // 1. Missing host token -> 401 on sensitive Host routes
      const noTokRelay = await b.rawGet('/api/state?relay=1');
      assert.equal(noTokRelay.status, 401);
      assert.equal(noTokRelay.json.whispersByPlayer, undefined);

      const noTokReset = await b.rawPost('/api/saves/reset', {});
      assert.equal(noTokReset.status, 401);

      const noTokTurn = await b.rawPost('/api/turn', { eventType: 'player_turn', actions: [] });
      assert.equal(noTokTurn.status, 401);

      const noTokEvents = await b.rawGet('/api/events');
      assert.equal(noTokEvents.status, 401);

      // 2. Untrusted browser Origin -> 403 and NO Access-Control-Allow-Origin header
      const evilCors = await b.rawGet('/api/health', { Origin: 'https://evil.example' });
      assert.equal(evilCors.status, 403);
      assert.equal(evilCors.headers.get('access-control-allow-origin'), null);

      // 3. Trusted Origin gets echoed CORS header (never '*')
      const goodCors = await b.rawGet('/api/health', { Origin: 'https://aga2020.github.io' });
      assert.equal(goodCors.status, 200);
      assert.equal(goodCors.headers.get('access-control-allow-origin'), 'https://aga2020.github.io');

      // 4. Localhost index.html MUST NOT leak the host token in HTML
      const htmlRes = await b.rawGet('/');
      assert.equal(htmlRes.status, 200);
      assert.equal(htmlRes.text.includes(b.hostToken), false, 'index.html HTML çıktısı Host anahtarını sızdırmamalı');
      assert.equal(htmlRes.text.includes('yd-host-token'), false);

      // 5. Authorized Host token succeeds on relay=1
      const okRelay = await b.get('/api/state?relay=1');
      assert.equal(okRelay.status, 200);
      assert.ok(okRelay.json.whispersByPlayer !== undefined);
    } finally {
      await b.stop();
    }
  });

  test('terminaldeki Host bağlantısı özel karakterli anahtarı eksiksiz taşır', async () => {
    const hostToken = 'test&host#%+ key';
    const b = await startBridge({ hostToken });
    try {
      const match = await waitFor(() => b.output.match(/^  Host Yetkili Adres: +([^\r\n]+)\r?\n/m), {
        what: 'Host Yetkili Adres'
      });
      const url = new URL(match[1]);
      const tokenFromLink = new URLSearchParams(url.hash.slice(1)).get('host_token');
      assert.equal(tokenFromLink, hostToken);
      assert.equal((await b.rawGet('/api/saves', { 'X-Host-Token': tokenFromLink })).status, 200);
    } finally {
      await b.stop();
    }
  });

  test('bekleyen zar yoksa GM bekleme yedeği Oyuncu Turu aşamasına döner', async () => {
    const pAli = makePlayer('p_ali', 'Ali', { ready: true, draftAction: 'Kapıyı dinliyorum.' });
    const b = await startBridge({
      state: baseState({
        turnNumber: 3,
        phase: 'gm_thinking',
        players: { p_ali: pAli }
      })
    });
    try {
      const snap = await b.post('/api/saves/create', { label: 'GM Beklerken Yedek' });
      assert.equal(snap.status, 200);
      const saveId = snap.json.save.id;

      // Load snapshot -> must recover to 'playing' with ready=false instead of deadlocking in gm_thinking
      const loaded = await b.post('/api/saves/load', { id: saveId });
      assert.equal(loaded.status, 200);
      assert.equal(loaded.json.state.phase, 'playing');
      assert.equal(loaded.json.state.players.p_ali.ready, false);
    } finally {
      await b.stop();
    }
  });

  test('GM bekleme yedeğinden dönen bekleyen zar atılır ve GM kuyruğuna iletilir', async () => {
    const player = makePlayer('p_ali', 'Ali');
    const roll = { id: 'r_wait', playerId: player.id, stat: 'agi', statLabel: 'ÇEVİKLİK', dc: 12, reason: 'Atla' };
    const b = await startBridge({
      dice: [15],
      state: baseState({
        turnNumber: 4,
        phase: 'gm_thinking',
        players: { [player.id]: player },
        pendingRolls: [{ ...roll, resolved: false, result: null }]
      })
    });
    try {
      const snap = await b.post('/api/saves/create', { label: 'Bekleyen Zarla Yedek' });
      assert.equal(snap.status, 200);
      await b.gmReply({ phase: 'playing', clearPendingRolls: true });
      const loaded = await b.post('/api/saves/load', { id: snap.json.save.id });
      assert.equal(loaded.status, 200);
      assert.equal(loaded.json.state.phase, 'awaiting_roll');
      assert.equal(loaded.json.state.pendingRolls[0].resolved, false);

      const rolled = await b.roll(roll.id, player.id);
      assert.equal(rolled.status, 200);
      assert.equal(rolled.json.roll.natural, 15);
      assert.equal(rolled.json.state.phase, 'gm_thinking');
      assert.equal(b.latestInbox().resolvedRolls[0].result.natural, 15);
    } finally {
      await b.stop();
    }
  });
});
