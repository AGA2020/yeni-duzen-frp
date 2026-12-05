import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startBridge, baseState, makePlayer } from './helpers.mjs';

describe('oturum kayıtları, özet ve AFK', () => {
  test('yedek al, geri yükle (otomatik güvenlik yedeğiyle) ve Tur 0 sıfırla', async () => {
    const initial = baseState({
      turnNumber: 3,
      phase: 'playing',
      players: { p_ali: makePlayer('p_ali', 'Ali', { hp: 9 }) }
    });
    const b = await startBridge({ state: initial });
    try {
      // Seed a secret GM file to verify gm_secret backs up & restores without leaking to HTTP
      const secretDir = path.join(b.dir, 'gm_secret');
      fs.mkdirSync(secretDir, { recursive: true });
      fs.writeFileSync(path.join(secretDir, 'story_ledger.md'), 'GİZLİ_BÖLÜM_1', 'utf8');

      // 1. Create named snapshot
      const created = await b.post('/api/saves/create', { label: 'Oturum 1 Sonu' });
      assert.equal(created.status, 200);
      assert.equal(created.json.ok, true);
      const saveId = created.json.save.id;
      assert.equal(created.json.save.turnNumber, 3);
      assert.equal(created.json.save.label, 'Oturum 1 Sonu');

      // Ensure saves directory is NOT readable over HTTP
      const leakRes = await b.get(`/media/..%2fsaves%2f${saveId}%2fgm_secret%2fstory_ledger.md`);
      assert.notEqual(leakRes.status, 200);

      // Ensure invalid/traversal save ids are rejected
      const badLoad = await b.post('/api/saves/load', { id: '../gm_secret' });
      assert.equal(badLoad.status, 400);

      // 2. Advance campaign & mutate gm_secret
      await b.gmReply({
        turnNumber: 4,
        phase: 'playing',
        recapPatch: { title: 'Bölüm 1 Özeti', summary: 'Ekip 3. Bulvar barikatını aşıp HQ\'ya ulaştı.' },
        feedEntries: [{ type: 'narration', text: 'Dördüncü tur.' }]
      });
      fs.writeFileSync(path.join(secretDir, 'story_ledger.md'), 'GİZLİ_BÖLÜM_2', 'utf8');
      const st4 = await b.state();
      assert.equal(st4.turnNumber, 4);
      assert.equal(st4.recap.title, 'Bölüm 1 Özeti');

      // 3. Load earlier Turn 3 save -> restores both state & gm_secret and takes auto-backup of Turn 4
      const loaded = await b.post('/api/saves/load', { id: saveId });
      assert.equal(loaded.status, 200);
      assert.equal(loaded.json.state.turnNumber, 3);
      assert.equal(fs.readFileSync(path.join(secretDir, 'story_ledger.md'), 'utf8'), 'GİZLİ_BÖLÜM_1');
      assert.ok(loaded.json.saves.some((s) => s.auto && s.turnNumber === 4), 'yükleme öncesi otomatik yedek alınmalı');

      // 4. Reset to Turn 0 -> auto-backups Turn 3 and resets cleanly to lobby
      const resetRes = await b.post('/api/saves/reset', {});
      assert.equal(resetRes.status, 200);
      assert.equal(resetRes.json.state.turnNumber, 0);
      assert.equal(resetRes.json.state.phase, 'lobby');
      assert.deepEqual(resetRes.json.state.players, {});
      assert.equal(resetRes.json.state.recap, null);
      assert.ok(resetRes.json.backup?.auto, 'sıfırlama öncesi otomatik yedek alınmalı');
    } finally {
      await b.stop();
    }
  });

  test('AFK durumu sync-players ve GM tur paketinde korunur', async () => {
    const pAli = makePlayer('p_ali', 'Ali', { locked: true, ready: false, afk: false });
    const pAyse = makePlayer('p_ayse', 'Ayşe', { locked: true, ready: true, afk: false });
    const b = await startBridge({
      state: baseState({ turnNumber: 1, phase: 'playing', players: { p_ali: pAli, p_ayse: pAyse } })
    });
    try {
      const sync = await b.post('/api/sync-players', {
        players: {
          p_ali: { ...pAli, afk: true, ready: false },
          p_ayse: pAyse
        }
      });
      assert.equal(sync.status, 200);
      assert.equal(sync.json.state.players.p_ali.afk, true);
      assert.equal(sync.json.state.players.p_ayse.afk, false);

      // Submit turn and check inbox rosterSnapshot carries afk
      await b.post('/api/turn', {
        eventType: 'player_turn',
        players: sync.json.state.players,
        actions: [
          { playerId: 'p_ali', playerName: 'Ali', text: '(AFK)' },
          { playerId: 'p_ayse', playerName: 'Ayşe', text: 'Kapıyı kolluyorum.' }
        ]
      });
      const inboxFiles = fs.readdirSync(path.join(b.dir, 'inbox')).filter((f) => f.endsWith('.json'));
      assert.equal(inboxFiles.length, 1);
      const packet = JSON.parse(fs.readFileSync(path.join(b.dir, 'inbox', inboxFiles[0]), 'utf8'));
      const aliSnap = packet.rosterSnapshot.find((p) => p.id === 'p_ali');
      assert.equal(aliSnap.afk, true);
    } finally {
      await b.stop();
    }
  });
});
