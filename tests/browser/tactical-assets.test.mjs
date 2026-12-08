import test from 'node:test';
import assert from 'node:assert/strict';
import { makePlayer, waitFor } from '../helpers.mjs';
import { expectTurn, startTwoPlayerGame } from './browser-helpers.mjs';

test('Eğik tren krokisi: köprü, vagon ve ekrandan oyun koordinatına hareket', { timeout: 120_000 }, async t => {
  const player = (id, name) => makePlayer(id, name, { locked: true, temperament: 'stoic', willpower: 10 });
  const hostPlayer = player('p_railhost', 'Kroki Host');
  const clientPlayer = player('p_railguest', 'Kroki Oyuncu');
  const { b, host, client } = await startTwoPlayerGame(t, {
    hostPlayer,
    clientPlayer,
    firstReply: {
      tacticalMapPatch: { replace:true, title:'Kuzey Demiryolu Aktarıcısı', props:[
        {id:'rail_tracks',label:'Ray',kind:'road',x:55,y:37,w:72,h:6},
        {id:'dry_creek_rocks',label:'Kuru Dere',kind:'cover',cover:'half',x:52,y:58,w:36,h:9},
        {id:'control_tower',label:'Kontrol Kulesi',kind:'building',x:90,y:17,w:14,h:16}
      ], tokens: [
        { id: hostPlayer.id, label: hostPlayer.name, side: 'player', x: 15, y: 20 },
        { id: clientPlayer.id, label: clientPlayer.name, side: 'player', x: 23, y: 44 }
      ] }
    }
  });
  for (const p of [host.page, client.page]) {
    const m = p.locator('#tacticalMapSvg');
    await m.locator('.tac-ground-plane').waitFor({ state: 'attached' });
    await m.locator('.tac-rail-piece[data-visual-asset="rail_bridge"]').waitFor({ state:'attached' });
    assert.equal(await m.getAttribute('viewBox'), '0 0 100 80');
    assert.match(await m.textContent(), /KÖPRÜ ALTI · KURU DERE/);
    assert.equal(await m.locator('[data-visual-asset="freight_wagon"]').count(),0);
    assert.ok(await m.locator('[data-tac-id="dry_creek_rocks"]').count());
  }
  await client.page.locator('#btnExpandTactical').click();
  const modal = client.page.locator('#mapModalSvg');
  const plane = modal.locator('.tac-ground-plane');
  await plane.locator('[data-visual-asset="control_tower"]').waitFor({ state:'attached' });
  assert.equal(await modal.getAttribute('viewBox'), '0 0 100 80');
  assert.ok(await plane.locator('[data-visual-asset="rail_bridge"] polygon').count());

  const screenPoint = (x, y) => plane.evaluate((g, target) => {
    const { x, y } = new DOMPoint(target.x, target.y).matrixTransform(g.getScreenCTM());
    return { x, y };
  }, { x, y });
  const waitForPlayer = (x, y) => waitFor(async () => {
    const moved = (await b.state()).tacticalMap.tokens.find(token => token.id === clientPlayer.id);
    return moved && Math.hypot(moved.x - x, moved.y - y) < 0.6;
  }, { what: `taktik koordinat (${x}, ${y})` });

  const clickTarget = await screenPoint(32, 46);
  await client.page.keyboard.down('Shift');
  await client.page.mouse.click(clickTarget.x, clickTarget.y);
  await client.page.keyboard.up('Shift');
  await waitForPlayer(32, 46);

  const token = modal.locator(`.tac-token[data-tac-id="${clientPlayer.id}"]`);
  const marker = await client.page.waitForFunction((id) => {
    const el = document.querySelector(`#mapModalSvg .tac-token[data-tac-id="${id}"]`);
    if (!el || Math.abs(Number(el.dataset.tacX) - 32) >= 0.6) return false;
    if (el.hasAttribute('transform')) return false; // kayma animasyonu tamamlandı
    const { x, y } = new DOMPoint(Number(el.dataset.tacX), Number(el.dataset.tacY)).matrixTransform(el.getScreenCTM());
    return document.elementFromPoint(x, y)?.closest('.tac-token') === el && { x, y };
  }, clientPlayer.id);
  const from = await marker.jsonValue();
  const to = await screenPoint(41, 47);
  await client.page.mouse.move(from.x, from.y);
  await client.page.mouse.down();
  await client.page.mouse.move(to.x, to.y, { steps: 6 });
  await modal.locator('.tac-drag-preview .move-intent-line').waitFor({ state: 'attached' });
  await client.page.mouse.up();
  await waitForPlayer(41, 47);
  assert.ok(Math.abs(Number(await token.getAttribute('data-tac-x')) - 41) < 0.6);

  await b.gmReply({turnNumber:3,tts:false,tacticalMapPatch:{props:[{id:'armored_train',label:'Vagon',kind:'vehicle',x:54,y:37,w:46,h:6}]}});
  await Promise.all([expectTurn(host.page,3), expectTurn(client.page,3)]);
  await host.page.locator('#tacticalMapSvg [data-visual-asset="freight_wagon"]').waitFor({ state:'attached' });
  await client.page.locator('#mapModalSvg [data-visual-asset="freight_wagon"]').waitFor({ state:'attached' });
  assert.ok(await client.page.locator('#mapModalSvg [data-tac-id="armored_train"]').count());
});
