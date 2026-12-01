import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { polishCharacterBio } from '../bridge/bio-polish.mjs';
import { startBridge, baseState, makePlayer } from './helpers.mjs';

describe('v3.20 karakter kimliği (mizaç/amaç) ve lore zenginleştirme', () => {
  test('polishCharacterBio çevrimdışı modda mizaç ve direnişe katılma amacını korur', async () => {
    const prev = process.env.YD_DISABLE_AI;
    process.env.YD_DISABLE_AI = '1';
    try {
      const res = await polishCharacterBio({
        name: 'Kaan "Pas" Demir',
        age: 31,
        generation: 'Ara Kuşak (25–34)',
        archetype: 'Teknisyen / Hacker',
        temperament: 'Pragmatik / Soğukkanlı',
        motive: 'Kardeşimi sevkiyat listesinden çıkarmak',
        bio: 'Eski şebeke elektrikçisiyim'
      });
      assert.equal(res.ok, true);
      assert.match(res.bio, /Eski şebeke elektrikçisiyim/i);
      assert.match(res.bio, /pragmatik/i);
      assert.match(res.bio, /sevkiyat listesinden/i);
    } finally {
      if (prev === undefined) delete process.env.YD_DISABLE_AI;
      else process.env.YD_DISABLE_AI = prev;
    }
  });

  test('sync-players ve GM tur paketi (rosterSnapshot) firstName/lastName/callsign/temperament/motive alanlarını taşır', async () => {
    const p1 = makePlayer('p_kaan', 'Kaan "Pas" Demir', {
      firstName: 'Kaan',
      lastName: 'Demir',
      callsign: 'Pas',
      temperament: 'İntikamcı / Acımasız',
      motive: 'Mahallemdeki baskının hesabını sormak',
      bio: 'Eski belediye elektrikçisi.'
    });
    const b = await startBridge({
      state: baseState({
        turnNumber: 1,
        phase: 'playing',
        players: { p_kaan: p1 }
      })
    });
    try {
      const sync = await b.post('/api/sync-players', {
        players: {
          p_kaan: {
            ...p1,
            temperament: 'Pragmatik / Soğukkanlı',
            motive: 'Kardeşimi bulmak'
          }
        }
      });
      assert.equal(sync.status, 200);
      assert.equal(sync.json.state.players.p_kaan.temperament, 'Pragmatik / Soğukkanlı');
      assert.equal(sync.json.state.players.p_kaan.motive, 'Kardeşimi bulmak');
      assert.equal(sync.json.state.players.p_kaan.callsign, 'Pas');

      const turn = await b.post('/api/turn', {
        eventType: 'player_turn',
        players: sync.json.state.players,
        actions: [{ playerId: 'p_kaan', playerName: 'Kaan "Pas" Demir', text: 'Kabloyu kesiyorum.' }]
      });
      assert.equal(turn.status, 200);
      const inboxPath = path.join(b.dir, 'inbox', turn.json.queued);
      const packet = JSON.parse(fs.readFileSync(inboxPath, 'utf8'));
      const snap = packet.rosterSnapshot.find((p) => p.id === 'p_kaan');
      assert.equal(snap.temperament, 'Pragmatik / Soğukkanlı');
      assert.equal(snap.motive, 'Kardeşimi bulmak');
    } finally {
      await b.stop();
    }
  });
});
