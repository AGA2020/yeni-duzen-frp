import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  ENEMY_PORTRAITS,
  KNOWN_TACTICAL_PORTRAITS,
  resolveKnownTacticalPortrait
} from '../docs/game-data.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('v4.23: all 6 enemy portrait JPEG files exist in docs/assets with valid JPEG headers', () => {
  for (const [key, rel] of Object.entries(ENEMY_PORTRAITS)) {
    const abs = path.join(ROOT, 'docs', rel);
    assert.ok(fs.existsSync(abs), `missing enemy portrait for ${key}: ${abs}`);
    const buf = fs.readFileSync(abs);
    assert.ok(buf.length > 10_000, `portrait too small for ${key}: ${buf.length} bytes`);
    assert.equal(buf[0], 0xff, `invalid JPEG header byte 0 for ${key}`);
    assert.equal(buf[1], 0xd8, `invalid JPEG header byte 1 for ${key}`);
  }
});

test('v4.23: resolveKnownTacticalPortrait matches explicit portraits, icons, Turkish labels, and preserves named civilian NPCs', () => {
  // Explicit portraits always win
  assert.equal(
    resolveKnownTacticalPortrait({ id: 'dron_1', icon: 'drone', portrait: '/media/custom_boss.jpg', side: 'enemy' }),
    '/media/custom_boss.jpg'
  );
  assert.equal(
    resolveKnownTacticalPortrait({ id: 'lukas', label: 'Lukas', side: 'enemy' }, { id: 'lukas', portrait: '/media/lukas.jpg' }),
    '/media/lukas.jpg'
  );

  // Icon & Turkish label automatic matching
  assert.equal(
    resolveKnownTacticalPortrait({ id: 'drone_1', label: 'MK-IV Tarama Dronu', icon: 'drone', side: 'enemy' }),
    ENEMY_PORTRAITS.drone
  );
  assert.equal(
    resolveKnownTacticalPortrait({ id: 'patrol_2', label: 'Devriye-2 Pikabı', side: 'enemy' }),
    ENEMY_PORTRAITS.peacekeeper
  );
  assert.equal(
    resolveKnownTacticalPortrait({ id: 'raid_1', label: 'Ağır Baskın Komandosu', side: 'enemy' }),
    ENEMY_PORTRAITS.heavy
  );
  assert.equal(
    resolveKnownTacticalPortrait({ id: 'roof_1', label: 'Çatı Keskin Nişancısı', side: 'enemy' }),
    ENEMY_PORTRAITS.sniper
  );
  assert.equal(
    resolveKnownTacticalPortrait({ id: 'gang_1', label: 'Sokak Çetesi Muhbiri', side: 'enemy' }),
    ENEMY_PORTRAITS.thug
  );
  assert.equal(
    resolveKnownTacticalPortrait({ id: 'ov_1', label: 'Uzaylı Gözetmen', icon: 'alien', side: 'enemy' }),
    ENEMY_PORTRAITS.overseer
  );

  // Named friendly NPCs (even with "Komutan" in label!) must NOT get alien Overseer portrait
  assert.equal(
    resolveKnownTacticalPortrait({ id: 'elena', label: 'Komutan Elena', side: 'npc' }),
    KNOWN_TACTICAL_PORTRAITS.elena
  );
  assert.equal(
    resolveKnownTacticalPortrait({ id: 'cmd_ali', label: 'Komutan Ali', side: 'npc' }),
    ''
  );
  // Named civilian codex NPC turning hostile without custom portrait must NOT get a Peacekeeper helmet
  assert.equal(
    resolveKnownTacticalPortrait({ id: 'lukas', label: 'Lukas', side: 'enemy' }, { id: 'lukas', name: 'Lukas' }),
    ''
  );
});
