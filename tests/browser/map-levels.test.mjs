import test from 'node:test';
import assert from 'node:assert/strict';
import { makePlayer, waitFor } from '../helpers.mjs';
import { roofKitMap } from '../map-kit-fixtures.mjs';
import { expectTurn, startTwoPlayerGame, waitInbox } from './browser-helpers.mjs';

test('Üstten görünümde merdiven rotası seçilir, turda çatıya çıkılır ve keşifte zemine inilir', { timeout: 180_000 }, async (t) => {
  const hostPlayer = makePlayer('p_heightlead', 'Kroki Host', { locked: true, temperament: 'stoic', willpower: 10 });
  const clientPlayer = makePlayer('p_heightscout', 'İzci', { locked: true, temperament: 'stoic', willpower: 10 });
  const { b, host, client } = await startTwoPlayerGame(t, {
    hostPlayer, clientPlayer,
    firstReply: {
      autoMedia: false,
      combatPatch: { active: true, enemies: [{ id: 'roof_guard', name: 'Prova Hedefi', hp: 10 }] },
      tacticalMapPatch: {
        ...roofKitMap,
        tokens: [
          { id: hostPlayer.id, side: 'player', x: 34, y: 45, level: 0 },
          { id: clientPlayer.id, side: 'player', x: 42.5, y: 42.5, level: 0 },
          { id: 'roof_guard', side: 'enemy', x: 77.5, y: 33.5, level: 1 }
        ]
      }
    }
  });
  const page = client.page;
  const board = page.locator('#tacticalMapSvg');
  const controls = page.locator('#pinnedTacticalPanel [data-tactical-level-bar]');
  const onFloor = (level) => board.locator(`[data-view-level="${level}"]`);
  const tokenOf = async () => (await b.state()).tacticalMap.tokens.find((token) => token.id === clientPlayer.id);
  const clientModel = board.locator(`[data-tac-id="${clientPlayer.id}"] .tac-character`);
  await onFloor(0).waitFor({ state: 'attached' });
  const atlas = await clientModel.locator('image').getAttribute('href');
  assert.equal(atlas, 'assets/workshop/scout.webp');
  assert.ok((await page.request.get(new URL(atlas, page.url()).href)).ok());
  const liveCanvas = page.locator('.pinned-battlemap-wrap .tac-workshop-canvas');
  await liveCanvas.waitFor({ state: 'visible' });
  assert.ok(await liveCanvas.evaluate(canvas => canvas.width > 0 && canvas.height > 0));
  assert.equal(await clientModel.locator('image').isVisible(), false);
  await board.locator('.tac-stair-model').waitFor({ state: 'attached' });
  assert.equal(await board.locator('[data-tac-id="roof_guard"]').count(), 0);

  await controls.locator('[data-tactical-level="1"]').click();
  await onFloor(1).waitFor({ state: 'attached' });
  assert.equal(await board.locator('[data-tac-id="roof_guard"]').count(), 1);
  const tile = board.locator('[data-tile-x="62.5"][data-tile-y="42.5"][data-tile-level="1"]');
  await tile.click();
  await board.locator('.tac-combat-draft .tac-elevated-route').waitFor({ state: 'attached' });
  assert.match(await page.locator('#tacticalKeyboardHint').textContent(), /Merdiven/);
  await page.locator('#btnConfirmTacticalMove').click();
  await waitFor(async () => (await b.state()).players[clientPlayer.id].moveIntent?.level === 1, { what: 'üst kat rotasının onayı' });
  assert.equal((await tokenOf()).level, 0);

  await page.locator('#actionInput').fill('Merdivenden çatıya çıkıyorum.');
  await page.locator('#btnToggleReady').click();
  await host.page.locator('#actionInput').fill('Zeminde bekliyorum.');
  const climbingUp = board.locator('.tac-character-travel[data-model-pose="climb"]').waitFor({ state: 'attached' });
  await host.page.locator('#btnToggleReady').click();
  await climbingUp;
  assert.ok(await liveCanvas.isVisible());
  assert.equal(await board.locator('.tac-character-travel').isVisible(), false);
  const packet = await waitInbox(b, 'player_turn');
  const move = packet.actions.find((action) => action.playerId === clientPlayer.id).move;
  assert.equal(move.stairs, true);
  assert.deepEqual(move.to, { x: 62.5, y: 42.5, level: 1 });
  await onFloor(1).locator(`.tac-token[data-tac-id="${clientPlayer.id}"]`).waitFor({ state: 'attached' });
  await board.locator('.tac-character-travel').waitFor({ state: 'detached' });

  await b.gmReply({ turnNumber: 3, tts: false, playerPatches: { [clientPlayer.id]: { cover: 'half' } }, combatPatch: { active: false } });
  await expectTurn(page, 3);
  await clientModel.locator('xpath=self::*[@data-model-pose="crouch"]').waitFor({ state: 'attached' });
  const climbingDown = board.locator('.tac-character-travel[data-model-pose="climb"]').waitFor({ state: 'attached' });
  await controls.getByRole('button', { name: 'Merdivenden in' }).click();
  await climbingDown;
  await waitFor(async () => (await tokenOf()).level === 0, { what: 'keşifte merdivenden iniş' });
  await onFloor(0).locator(`.tac-token[data-tac-id="${clientPlayer.id}"]`).waitFor({ state: 'attached' });
  await board.locator('.tac-character-travel').waitFor({ state: 'detached' });
  await page.evaluate(() => document.activeElement.blur());
  const beforeWalk = await tokenOf();
  await page.keyboard.down('s');
  await clientModel.locator('xpath=self::*[@data-model-pose="walk"]').waitFor({ state: 'attached' });
  const screenDelta = await clientModel.evaluate((model) => {
    const actor = model.closest('.tac-token');
    const translate = actor.transform.baseVal.getItem(0).matrix;
    const plane = actor.closest('.tac-ground-plane').getScreenCTM();
    return [plane.a * translate.e + plane.c * translate.f, plane.b * translate.e + plane.d * translate.f];
  });
  assert.ok(screenDelta[1] >= 0 && Math.abs(screenDelta[0]) <= Math.max(.5, screenDelta[1] * .05));
  await page.keyboard.up('s');
  await waitFor(async () => (await tokenOf()).y > beforeWalk.y, { what: 'WASD hareketinin köprü onayı' });
});
