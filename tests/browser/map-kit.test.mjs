import test from 'node:test';
import assert from 'node:assert/strict';
import { makePlayer, waitFor } from '../helpers.mjs';
import { depotKitMap, stationKitMap } from '../map-kit-fixtures.mjs';
import { expectTurn, startTwoPlayerGame, waitInbox } from './browser-helpers.mjs';

test('Aynı parçalar iki kroki kurar, WASD keşiften kareli çatışmaya geçer', { timeout: 120_000 }, async (t) => {
  const player = (id, name) => makePlayer(id, name, { locked: true, temperament: 'stoic', willpower: 10 });
  const hostPlayer = player('p_kithost', 'Kroki Host');
  const clientPlayer = player('p_kitguest', 'İzci');
  const { b, host, client } = await startTwoPlayerGame(t, {
    hostPlayer, clientPlayer,
    firstReply: {
      autoMedia: false,
      tacticalMapPatch: {
        ...stationKitMap,
        tokens: [
          { id: hostPlayer.id, side: 'player', x: 15, y: 47 },
          { id: clientPlayer.id, side: 'player', x: 22.5, y: 49.5 }
        ]
      }
    }
  });
  const board = (page) => page.locator('#tacticalMapSvg');
  const guestMap = board(client.page);
  const hostMap = board(host.page);
  await guestMap.locator('[data-kit-piece="rail_straight"]').first().waitFor();
  assert.equal(await hostMap.locator('[data-kit-piece="supply_crate"]').count(), 3);
  assert.equal(await guestMap.locator('.tac-combat-tile').count(), 0);

  await client.page.keyboard.down('w');
  try {
    await waitFor(async () => (await b.state()).exploreMoves?.some((move) => move.playerId === clientPlayer.id && move.steps >= 2),
      { what: 'iki doğrulanmış WASD adımı' });
  } finally {
    await client.page.keyboard.up('w');
  }
  const tokenOf = (state) => state.tacticalMap.tokens.find((token) => token.id === clientPlayer.id);
  await waitFor(async () => {
    const token = tokenOf(await b.state());
    const shown = await hostMap.locator(`.tac-token[data-tac-id="${clientPlayer.id}"]`).getAttribute('data-tac-y');
    return token.y < 48 && Math.abs(Number(shown) - token.y) < .2;
  }, { what: 'Host keşif konumunu alır' });
  const action = client.page.locator('#actionInput');
  await action.fill('');
  await action.press('a');
  assert.equal(await action.inputValue(), 'a');

  const beforeCombat = tokenOf(await b.state());
  await b.gmReply({
    turnNumber: 3,
    tts: false,
    autoMedia: false,
    combatPatch: { active: true, enemies: [{ id: 'demo_guard', name: 'Prova Hedefi', hp: 10 }] }
  });
  await Promise.all([expectTurn(host.page, 3), expectTurn(client.page, 3)]);
  assert.equal(await client.page.locator('#tacticalKeyboardHint').textContent(), 'Hedef karesini seç');
  const tile = guestMap.locator('.tac-combat-tile[data-tile-x="22.5"][data-tile-y="37.5"]');
  await tile.waitFor({ state: 'visible' });
  await client.page.evaluate(() => document.activeElement.blur());
  await client.page.keyboard.press('d');
  assert.equal(await guestMap.locator('.tac-combat-draft').count(), 0);
  assert.deepEqual(tokenOf(await b.state()), beforeCombat);

  await tile.click();
  await guestMap.locator('.tac-combat-draft .move-intent-line').waitFor({ state: 'attached' });
  assert.equal((await b.state()).players[clientPlayer.id].moveIntent ?? null, null);
  await client.page.locator('#btnConfirmTacticalMove').click();
  const target = { x: 22.5, y: 37.5 };
  await waitFor(async () => (await b.state()).players[clientPlayer.id].moveIntent?.y === target.y,
    { what: 'onaylanan rota köprüye ulaşır' });
  assert.deepEqual(tokenOf(await b.state()), beforeCombat);

  await client.page.locator('#actionInput').fill('Seçtiğim kareye ilerliyorum.');
  await client.page.locator('#btnToggleReady').click();
  await host.page.locator('#actionInput').fill('Konumumu koruyorum.');
  await host.page.locator('#btnToggleReady').click();
  const packet = await waitInbox(b, 'player_turn');
  assert.deepEqual(packet.actions.find((action) => action.playerId === clientPlayer.id).move.to, target);
  const arrived = tokenOf(await b.state());
  assert.deepEqual({ x: arrived.x, y: arrived.y }, target);

  await b.gmReply({
    turnNumber: 4, tts: false, autoMedia: false,
    combatPatch: { active: false }, tacticalMapPatch: depotKitMap
  });
  await Promise.all([expectTurn(host.page, 4), expectTurn(client.page, 4)]);
  await guestMap.locator('[data-kit-piece="floor_metal"]').first().waitFor({ state: 'attached' });
  assert.equal(await guestMap.locator('[data-kit-piece="supply_crate"]').count(), 3);
  assert.equal(await guestMap.locator('[data-kit-piece="rail_straight"]').count(), 0);
  assert.equal(await client.page.locator('#tacticalKeyboardHint').textContent(), 'WASD · Yürü');
});
