import assert from 'node:assert/strict';
import test from 'node:test';
import { makePlayer } from '../helpers.mjs';
import { expectTurn, startTwoPlayerGame } from './browser-helpers.mjs';

test('Oyuncu dost NPC’nin son bombasının stoktan düştüğünü taktik incelemede görür', { timeout: 90_000 }, async (t) => {
  const hostPlayer = makePlayer('p_host', 'Masa Host', { locked: true });
  const clientPlayer = makePlayer('p_client', 'Masa Oyuncu', { locked: true });
  const grenade = { npcId: 'scout', itemId: 'grenade' };
  const { b, client } = await startTwoPlayerGame(t, {
    hostPlayer,
    clientPlayer,
    firstReply: {
      tacticalMapPatch: {
        replace: true, title: 'Avlu', tokens: [{ id: grenade.npcId, label: 'Dost Gözcü', side: 'ally', x: 35, y: 40 }]
      },
      npcInventoryPatch: { add: [{ ...grenade, uses: 1 }] }
    }
  });
  const { page } = client;
  await page.evaluate(async (id) => {
    const { openTacticalInspectModal } = await import('./panels.js');
    openTacticalInspectModal(id);
  }, grenade.npcId);
  const inspect = page.locator('#tacticalInspectBody');
  await inspect.getByText('El Bombası ×1').waitFor({ state: 'visible' });

  await b.gmReply({ turnNumber: 3, npcInventoryPatch: { use: [grenade] } });
  await expectTurn(page, 3);
  await inspect.getByText('Kayıtlı eşya yok').waitFor({ state: 'visible' });
  assert.equal(await inspect.getByText('El Bombası ×1').count(), 0);
});
