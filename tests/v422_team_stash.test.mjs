import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { applyStashPatch } from '../bridge/server/rules.mjs';
import { startBridge, baseState, makePlayer, GEAR } from './helpers.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');

describe('v4.22 Ortak Araç / HQ Kasası (Ekip Stash)', () => {
  test('applyStashPatch kasa oluşturur, sarf eşyalarını istifler, intel eşyasını reddeder ve erişim değişimini duyurur', () => {
    const state = baseState({ turnNumber: 2, phase: 'playing' });
    applyStashPatch(state, {
      label: 'İstasyon 9 Cephaneliği',
      accessible: true,
      add: [
        { id: 'smoke', name: 'Duman Bombası', type: 'tool', uses: 1 },
        { id: 'smoke', name: 'Duman Bombası', type: 'tool', uses: 2 },
        { id: 'secret_card', name: 'Gizli Kart', type: 'intel' }
      ]
    });

    assert.equal(state.stash.label, 'İstasyon 9 Cephaneliği');
    assert.equal(state.stash.accessible, true);
    assert.equal(state.stash.items.length, 1);
    assert.equal(state.stash.items[0].uses, 3, 'aynı sarf eşyası üst üste istiflenmeli');

    applyStashPatch(state, { accessible: false, remove: ['smoke'] });
    assert.equal(state.stash.accessible, false);
    assert.equal(state.stash.items.length, 0);
    assert.ok(state.feed.some((e) => e.type === 'system' && e.text.includes('geride kaldı')));
  });

  test('Köprü E2E: GM stashPatch + stash-put / stash-take 5-slot kontrolü, 1\'er adet sarf paylaşımı ve erişim kilidi', async () => {
    const p1 = makePlayer('p_ali', 'Ali', {
      inventory: [
        GEAR.ak47(),
        { id: 'keycard_01', name: 'Asayiş Kartı', type: 'intel', desc: 'Görev kartı' }
      ]
    });
    const p2 = makePlayer('p_ayse', 'Ayşe', {
      inventory: [GEAR.bandage()]
    });

    const b = await startBridge({
      state: baseState({
        turnNumber: 3,
        phase: 'playing',
        players: { p_ali: p1, p_ayse: p2 }
      })
    });

    try {
      // GM opens HQ stash with M4 rifle + 2x Smoke bombs
      const st1 = await b.gmReply({
        turnNumber: 4,
        phase: 'playing',
        feedEntries: [{ type: 'narration', speaker: 'SAHNE', text: 'İstasyon 9 cephanelik kasası açılıyor.' }],
        stashPatch: {
          label: 'İstasyon 9 Cephaneliği',
          accessible: true,
          add: [
            GEAR.m4(),
            { id: 'smoke', name: 'Duman Bombası', type: 'tool', uses: 2 }
          ]
        }
      });
      assert.equal(st1.stash.accessible, true);
      assert.equal(st1.stash.items.length, 2);

      // Ali already has AK-47 in primary slot -> taking M4 fails 5-slot check
      const takeFull = await b.post('/api/stash-take', { playerId: 'p_ali', itemId: 'm4' });
      assert.equal(takeFull.status, 400);
      assert.equal(takeFull.json.ok, false);

      // Ali cannot stash intel item
      const putIntel = await b.post('/api/stash-put', { playerId: 'p_ali', itemId: 'keycard_01' });
      assert.equal(putIntel.status, 400);

      // Ali swaps: puts AK-47 in stash, then takes M4
      const putRifle = await b.post('/api/stash-put', { playerId: 'p_ali', itemId: 'ak47' });
      assert.equal(putRifle.status, 200);
      assert.ok(putRifle.json.state.stash.items.some((i) => i.id === 'ak47'));
      assert.ok(!putRifle.json.state.players.p_ali.inventory.some((i) => i.id === 'ak47'));

      const takeM4 = await b.post('/api/stash-take', { playerId: 'p_ali', itemId: 'm4' });
      assert.equal(takeM4.status, 200);
      assert.ok(takeM4.json.state.players.p_ali.inventory.some((i) => i.id === 'm4'));
      assert.ok(!takeM4.json.state.stash.items.some((i) => i.id === 'm4'));

      // Shared consumables: Ali takes 1 smoke, leaving 1 in stash; Ayşe takes the remaining 1
      const takeSmoke1 = await b.post('/api/stash-take', { playerId: 'p_ali', itemId: 'smoke' });
      assert.equal(takeSmoke1.status, 200);
      assert.equal(takeSmoke1.json.state.players.p_ali.inventory.find((i) => i.id === 'smoke')?.uses, 1);
      assert.equal(takeSmoke1.json.state.stash.items.find((i) => i.id === 'smoke')?.uses, 1);

      const takeSmoke2 = await b.post('/api/stash-take', { playerId: 'p_ayse', itemId: 'smoke' });
      assert.equal(takeSmoke2.status, 200);
      assert.equal(takeSmoke2.json.state.players.p_ayse.inventory.find((i) => i.id === 'smoke')?.uses, 1);
      assert.ok(!takeSmoke2.json.state.stash.items.some((i) => i.id === 'smoke'));

      // Submit turn and verify GM inbox carries stash snapshot
      const turnRes = await b.post('/api/turn', {
        eventType: 'player_turn',
        players: takeSmoke2.json.state.players,
        actions: [
          { playerId: 'p_ali', playerName: 'Ali', text: 'Tünel girişine doğru ilerliyorum.' },
          { playerId: 'p_ayse', playerName: 'Ayşe', text: 'Ali\'yi arkadan kolluyorum.' }
        ]
      });
      assert.equal(turnRes.status, 200);
      const inbox = b.latestInbox();
      assert.equal(inbox.stash.label, 'İstasyon 9 Cephaneliği');
      assert.equal(inbox.stash.accessible, true);
      assert.ok(inbox.stash.items.some((i) => i.id === 'ak47'));

      // Squad leaves HQ -> GM locks stash (accessible: false)
      await b.gmReply({
        turnNumber: 5,
        phase: 'playing',
        feedEntries: [{ type: 'narration', speaker: 'SAHNE', text: 'Tünele indiniz; üs arkada kaldı.' }],
        stashPatch: { accessible: false }
      });

      const lockedTake = await b.post('/api/stash-take', { playerId: 'p_ayse', itemId: 'ak47' });
      assert.equal(lockedTake.status, 409);
      const lockedPut = await b.post('/api/stash-put', { playerId: 'p_ayse', itemId: 'smoke' });
      assert.equal(lockedPut.status, 409);
    } finally {
      await b.stop();
    }
  });

  test('UI ve protokol dosyaları v4.22 Ortak Kasa kablolamasını içerir', () => {
    const html = fs.readFileSync(path.join(ROOT, 'docs/index.html'), 'utf8');
    const host = fs.readFileSync(path.join(ROOT, 'docs/host.js'), 'utf8');
    const render = fs.readFileSync(path.join(ROOT, 'docs/render.js'), 'utf8');
    const protocol = fs.readFileSync(path.join(ROOT, 'GM_PROTOCOL.md'), 'utf8');
    const mekanik = fs.readFileSync(path.join(ROOT, 'protokol/MEKANIK.md'), 'utf8');

    assert.ok(html.includes('id="btnOpenStash"'));
    assert.ok(html.includes('id="stashModal"'));
    assert.ok(host.includes("msg.type === 'stash_put'"));
    assert.ok(host.includes("msg.type === 'stash_take'"));
    assert.ok(render.includes('data-stash-put='));
    assert.ok(protocol.includes('stashPatch'));
    assert.ok(mekanik.includes('stashPatch'));
  });
});
