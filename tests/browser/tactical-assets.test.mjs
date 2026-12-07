import test from 'node:test';
import assert from 'node:assert/strict';
import { makePlayer } from '../helpers.mjs';
import { expectTurn, startTwoPlayerGame } from './browser-helpers.mjs';

test('2.5D tren krokisi: köprü, alt seviye, ardından gelen vagon ve tıklanabilir nesneler', { timeout: 120_000 }, async t => {
  const player = (id, name) => makePlayer(id, name, { locked: true, temperament: 'stoic', willpower: 10 });
  const { b, host, client } = await startTwoPlayerGame(t, {
    hostPlayer: player('p_railhost', 'Kroki Host'),
    clientPlayer: player('p_railguest', 'Kroki Oyuncu'),
    firstReply: {
      tacticalMapPatch: { replace:true, title:'Kuzey Demiryolu Aktarıcısı', props:[
        {id:'rail_tracks',label:'Ray',kind:'road',x:55,y:37,w:72,h:6},
        {id:'dry_creek_rocks',label:'Kuru Dere',kind:'cover',cover:'half',x:52,y:58,w:36,h:9},
        {id:'control_tower',label:'Kontrol Kulesi',kind:'building',x:90,y:17,w:14,h:16}
      ], tokens:[] }
    }
  });
  for (const p of [host.page, client.page]) {
    const m = p.locator('#tacticalMapSvg');
    await m.locator('[data-visual-asset="rail_bridge"]').waitFor({ state:'attached' });
    assert.match(await m.textContent(), /KÖPRÜ ALTI · KURU DERE/);
    assert.equal(await m.locator('[data-visual-asset="freight_wagon"]').count(),0);
    assert.ok(await m.locator('[data-tac-id="dry_creek_rocks"]').count());
  }
  await client.page.locator('#btnExpandTactical').click();
  await client.page.locator('#mapModalSvg [data-visual-asset="control_tower"]').waitFor({ state:'attached' });
  const url = await client.page.locator('#mapModalSvg [data-visual-asset="rail_bridge"] image').getAttribute('href');
  assert.equal((await client.page.request.get(new URL(url,b.base).href)).status(),200);

  await b.gmReply({turnNumber:3,tts:false,tacticalMapPatch:{props:[{id:'armored_train',label:'Vagon',kind:'vehicle',x:54,y:37,w:46,h:6}]}});
  await Promise.all([expectTurn(host.page,3), expectTurn(client.page,3)]);
  await host.page.locator('#tacticalMapSvg [data-visual-asset="freight_wagon"]').waitFor({ state:'attached' });
  await client.page.locator('#mapModalSvg [data-visual-asset="freight_wagon"]').waitFor({ state:'attached' });
  assert.ok(await client.page.locator('#mapModalSvg [data-tac-id="armored_train"]').count());
});
