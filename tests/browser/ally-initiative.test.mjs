import assert from 'node:assert/strict';
import test from 'node:test';
import { makePlayer } from '../helpers.mjs';
import { expectTurn, startTwoPlayerGame } from './browser-helpers.mjs';

test('SIRA sekmesi dost NPC’nin inisiyatifini Host ve oyuncuya gösterir ve sonraki rauntta korur', { timeout: 90_000 }, async (t) => {
  const hostPlayer = makePlayer('p_host', 'Masa Host', { locked: true });
  const clientPlayer = makePlayer('p_client', 'Masa Oyuncu', { locked: true });
  const { b, host, client } = await startTwoPlayerGame(t, {
    hostPlayer,
    clientPlayer,
    dice: [8, 16, 7, 11],
    state: { codex: { npcs: [{ id: 'scout', name: 'Dost Gözcü' }], intel: [] } },
    firstReply: {
      tacticalMapPatch: { replace: true, tokens: [{ id: 'scout', label: 'Dost Gözcü', side: 'ally', x: 30, y: 35, ctrl: 14 }] },
      combatPatch: { active: true, enemies: [{ id: 'guard', name: 'Nöbetçi' }] }
    }
  });
  await Promise.all([host, client].map(async ({ page }) => {
    await page.locator('[data-tab="initiative"]').click();
    const npcRow = page.locator('#tabInitiative .init-pill.ally').filter({ hasText: 'Dost Gözcü' });
    await npcRow.waitFor({ state: 'visible' });
    assert.equal(await npcRow.locator('.init-npc').textContent(), 'NPC');
    assert.equal(await npcRow.locator('.init-val').textContent(), '13');
    assert.match(await npcRow.getAttribute('title'), /KONTROL = 13/);
  }));

  const response = await b.post('/api/turn', {
    eventType: 'player_turn', actions: [{ playerId: hostPlayer.id, text: 'Mevzimi koruyorum.' }]
  });
  assert.equal(response.status, 200);
  await b.gmReply({ turnNumber: 3, feedEntries: [{ type: 'narration', text: 'Ekip mevzisini korudu.' }] });
  await Promise.all([host, client].map(async ({ page }) => {
    await expectTurn(page, 3);
    await page.getByText('⚡ İNİSİYATİF · R#2', { exact: true }).waitFor({ state: 'visible' });
    const npcRow = page.locator('#tabInitiative .init-pill.ally').filter({ hasText: 'Dost Gözcü' });
    assert.equal(await npcRow.locator('.init-val').textContent(), '13');
  }));
});
