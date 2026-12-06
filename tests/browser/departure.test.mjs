import test from 'node:test';
import assert from 'node:assert/strict';
import { makePlayer } from '../helpers.mjs';
import { startTwoPlayerGame, waitInbox } from './browser-helpers.mjs';

test('Minibüse binen oyuncu yazı yazmadan hazır verir', { timeout: 120_000 }, async (t) => {
  const hostPlayer = makePlayer('p_departurehost', 'Host', { locked: true });
  const clientPlayer = makePlayer('p_departureclient', 'Deniz', { locked: true });
  const { b, host, client } = await startTwoPlayerGame(t, {
    hostPlayer, clientPlayer,
    firstReply: { departurePatch: { open: { label: 'Minibüs' } } }
  });
  const board = client.page.locator('#btnBoard');
  const ready = client.page.locator('#btnToggleReady');
  const waitBoarded = (boarded) => client.page.waitForFunction(
    (expected) => document.getElementById('btnBoard').textContent.includes('İn') === expected,
    boarded
  );

  await board.click();
  await waitBoarded(true);
  await board.click();
  await waitBoarded(false);
  await ready.click();
  assert.match(await client.page.locator('#toast').textContent(), /Önce bu tur ne yapacağını/);

  await board.click();
  await waitBoarded(true);
  assert.equal(await client.page.locator('#actionInput').inputValue(), '');
  await ready.click();
  assert.match(await ready.textContent(), /Hazırı Geri Al/);

  await host.page.locator('#btnBoard').click();
  await host.page.waitForFunction(() => document.getElementById('departureText').textContent.includes('Herkes bindi'));
  const hostAction = 'Sokak boş mu diye camdan bakıyorum.';
  await host.page.locator('#actionInput').fill(hostAction);
  await host.page.locator('#btnToggleReady').click();
  const packet = await waitInbox(b, 'player_turn');
  assert.deepEqual(packet.departure.boarded.sort(), ['Deniz', 'Host']);
  assert.equal(packet.actions.find((a) => a.playerId === hostPlayer.id).text, hostAction);
  assert.match(packet.actions.find((a) => a.playerId === clientPlayer.id).text, /kalkış/i);
});
