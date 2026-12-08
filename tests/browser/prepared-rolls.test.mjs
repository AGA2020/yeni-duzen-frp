import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { makePlayer } from '../helpers.mjs';
import { expectTurn, startTwoPlayerGame } from './browser-helpers.mjs';

test('oyuncu ve Host hazır zarları animasyonla açar, GM cevabı son zarı bekler', { timeout: 90_000 }, async (t) => {
  const hostPlayer = makePlayer('p_hostroll', 'Deniz', { isHost: true, locked: true });
  const clientPlayer = makePlayer('p_clientroll', 'Derya', { locked: true });
  const { b, host, client } = await startTwoPlayerGame(t, { hostPlayer, clientPlayer, dice: [14, 7, 13] });
  await b.gmReply({ turnNumber: 2, pendingRolls: [
    { id: 'host_roll', playerId: hostPlayer.id, stat: 'agi', dc: 12, reason: 'Kapı' },
    { id: 'client_roll_1', playerId: clientPlayer.id, stat: 'agi', dc: 12, reason: 'Koridor' },
    { id: 'client_roll_2', playerId: clientPlayer.id, stat: 'agi', dc: 12, reason: 'Bahçe' }
  ] });
  await Promise.all([host.page, client.page].map(async (page) => {
    await page.locator('#btnRollNow').waitFor({ state: 'visible' });
    const hidden = await page.evaluate(async () => {
      const { app } = await import('./state.js');
      return app.state.preparedRolls == null && app.state.pendingRolls.every((roll) => roll.result === null);
    });
    assert.equal(hidden, true, 'kullanıcılara erken zar sonucu gitmez');
  }));
  const packet = b.latestInbox();
  assert.deepEqual(packet.resolvedRolls.map((roll) => roll.result.natural), [14, 7, 13]);
  fs.writeFileSync(path.join(b.dir, 'outbox', 'reply_prepared.json'), JSON.stringify({
    sessionId: packet.sessionId, requestId: packet.requestId, turnNumber: 3, tts: false,
    feedEntries: [{ type: 'narration', text: 'Herkes sonucunu gördü.' }]
  }));

  const revealed = (page, result) => page.waitForFunction((face) => {
    const box = document.getElementById('liveDiceBox');
    return box?.textContent === face && !box.classList.contains('rolling');
  }, String(result));
  await client.page.locator('#btnRollNow').click();
  await client.page.locator('#liveDiceBox.rolling').waitFor({ state: 'visible' });
  await revealed(client.page, 7);
  assert.equal((await b.state()).turnNumber, 2);

  await Promise.all([
    ...[host.page, client.page].map((page) => page.locator('#liveDiceBox.rolling').waitFor({ state: 'visible' })),
    host.page.locator('[data-roll-for="client_roll_2"]').click()
  ]);
  await Promise.all([host.page, client.page].map((page) => revealed(page, 13)));
  assert.equal((await b.state()).turnNumber, 2);

  await host.page.locator('#btnRollNow').click();
  await revealed(host.page, 14);
  await Promise.all([expectTurn(host.page, 3), expectTurn(client.page, 3)]);
});
