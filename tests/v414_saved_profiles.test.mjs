import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MAX_SAVED_PROFILES,
  deleteSavedProfile,
  draftFromSavedProfile,
  normalizeSavedProfile,
  parseSavedProfiles,
  upsertSavedProfile
} from '../docs/game-data.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('v4.14 normalizeSavedProfile validates fields and repairs invalid/over-budget stat allocs', () => {
  assert.equal(normalizeSavedProfile({}), null);

  const p = normalizeSavedProfile({
    firstName: 'Kaan',
    lastName: 'Demir',
    callsign: 'Pas',
    age: 31,
    generation: 'between',
    archetype: 'techie',
    portrait: 'assets/portrait_techie.jpg',
    portraitManual: true,
    alloc: { str: 0, agi: 2, end: 2, int: 6, cha: 0, ctrl: 0 },
    temperament: 'Pragmatik / Soğukkanlı',
    bio: 'Eski şebeke mühendisi.',
    motive: 'Kardeşini arıyor.'
  });
  assert.equal(p.name, 'Kaan "Pas" Demir');
  assert.equal(p.archetype, 'techie');
  assert.deepEqual(p.alloc, { str: 0, agi: 2, end: 2, int: 6, cha: 0, ctrl: 0 });
  assert.equal(p.bio, 'Eski şebeke mühendisi.');

  // Tampered / over-budget stat allocation falls back cleanly to a legal preset
  const tampered = normalizeSavedProfile({
    name: 'Hileci Test',
    generation: 'old_world',
    archetype: 'veteran',
    alloc: { str: 8, agi: 8, end: 8, int: 8, cha: 8, ctrl: 8 }
  });
  const totalSpent = Object.values(tampered.alloc).reduce((a, b) => a + b, 0);
  assert.equal(totalSpent, 10);
});

test('v4.14 upsertSavedProfile updates same-name profiles in place, enforces limit, and deletes cleanly', () => {
  let list = [];
  const first = upsertSavedProfile(list, {
    firstName: 'Bora',
    lastName: 'Karaca',
    callsign: 'Barut',
    archetype: 'veteran',
    generation: 'between',
    bio: 'İlk taslak'
  });
  assert.equal(first.updated, false);
  assert.equal(first.profiles.length, 1);
  list = first.profiles;

  // Same name (case-insensitive) updates existing entry instead of duplicating
  const second = upsertSavedProfile(list, {
    firstName: 'bora',
    lastName: 'karaca',
    callsign: 'barut',
    archetype: 'smuggler',
    generation: 'between',
    bio: 'Güncellenmiş taslak'
  });
  assert.equal(second.updated, true);
  assert.equal(second.profiles.length, 1);
  assert.equal(second.saved.id, first.saved.id);
  assert.equal(second.saved.archetype, 'smuggler');
  assert.equal(second.saved.bio, 'Güncellenmiş taslak');

  // Enforces MAX_SAVED_PROFILES cap
  let capped = [];
  for (let i = 1; i <= MAX_SAVED_PROFILES + 4; i++) {
    capped = upsertSavedProfile(capped, { firstName: `Ajan${i}`, archetype: 'veteran', generation: 'between' }).profiles;
  }
  assert.equal(capped.length, MAX_SAVED_PROFILES);

  const afterDel = deleteSavedProfile(capped, capped[0].id);
  assert.equal(afterDel.length, MAX_SAVED_PROFILES - 1);
});

test('v4.14 parseSavedProfiles handles corrupt JSON and draftFromSavedProfile returns unlocked draft', () => {
  assert.deepEqual(parseSavedProfiles('{bad json'), []);
  assert.deepEqual(parseSavedProfiles(null), []);

  const parsed = parseSavedProfiles(JSON.stringify([
    { name: 'Selin Kaya', archetype: 'medic', generation: 'occupation_child', age: 23, bio: 'Saha hemşiresi.' },
    { broken: true }
  ]));
  assert.equal(parsed.length, 1);

  const draft = draftFromSavedProfile(parsed[0]);
  assert.equal(draft.locked, false);
  assert.equal(draft.name, 'Selin Kaya');
  assert.equal(draft.archetype, 'medic');
  assert.equal(draft.bio, 'Saha hemşiresi.');
});

test('v4.14 Lobby wires Saved Profiles top-bar button, modal, and handlers', () => {
  const html = fs.readFileSync(path.join(ROOT, 'docs', 'index.html'), 'utf8');
  const render = fs.readFileSync(path.join(ROOT, 'docs', 'render.js'), 'utf8');
  const events = fs.readFileSync(path.join(ROOT, 'docs', 'events.js'), 'utf8');

  assert.match(html, /id="btnSavedProfilesLobby"/);
  assert.match(html, /id="savedProfilesModal"/);
  assert.match(html, /id="btnSaveCharProfile"/);
  assert.match(html, /id="savedProfilesList"/);
  assert.match(render, /data-load-profile=/);
  assert.match(render, /data-delete-profile=/);
  assert.match(events, /upsertSavedProfile/);
  assert.match(events, /draftFromSavedProfile/);
});
