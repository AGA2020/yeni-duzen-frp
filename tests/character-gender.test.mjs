import test from 'node:test';
import assert from 'node:assert/strict';
import { draftFromSavedProfile, parseSavedProfiles, upsertSavedProfile } from '../docs/game-data.js';
import { makePlayer, startBridge } from './helpers.mjs';

test('Karakter profili cinsiyet seçimini kaydeder ve eski profili boş açar', () => {
  const old = { id: 'prof_deniz', firstName: 'Deniz' };
  const profiles = parseSavedProfiles(JSON.stringify([old]));
  assert.equal(draftFromSavedProfile(profiles[0]).gender, '');

  const updated = upsertSavedProfile(profiles, { ...old, gender: ' KADIN ' });
  const reloaded = parseSavedProfiles(JSON.stringify(updated.profiles));
  assert.equal(reloaded[0].id, old.id);
  assert.equal(draftFromSavedProfile(reloaded[0]).gender, 'kadın');

  const cleared = upsertSavedProfile(reloaded, { ...old, gender: '' });
  assert.equal(draftFromSavedProfile(cleared.saved).gender, '');
});

test('Köprü karakterin profil seçimini hem ilk pakete hem sonraki tura yazar', async (t) => {
  const bridge = await startBridge();
  t.after(() => bridge.stop());
  const players = {
    p_deniz: makePlayer('p_deniz', 'Deniz', { gender: 'female', locked: true }),
    p_ece: makePlayer('p_ece', 'Ece', { gender: ['kadın'], locked: true }),
    p_doga: makePlayer('p_doga', 'Doğa', { locked: true })
  };
  assert.equal((await bridge.post('/api/sync-players', { players })).status, 200);
  assert.equal((await bridge.state()).players.p_deniz.gender, 'kadın');
  assert.equal((await bridge.state()).players.p_ece.gender, '');

  assert.equal((await bridge.post('/api/turn', { eventType: 'start_campaign', players })).status, 200);
  const genders = () => Object.fromEntries(bridge.latestInbox().rosterSnapshot.map((p) => [p.id, p.gender]));
  assert.deepEqual(genders(), { p_deniz: 'kadın', p_ece: '', p_doga: '' });
  await bridge.gmApproveProfiles({ feedEntries: [{ text: 'Masa hazır.' }] });

  const previous = await bridge.state();
  const updatedPlayers = {
    p_deniz: { ...previous.players.p_deniz, gender: '' },
    p_ece: { ...previous.players.p_ece, gender: ' ERKEK ', hp: 1 },
    p_doga: players.p_doga
  };
  assert.equal((await bridge.post('/api/sync-players', { players: updatedPlayers })).status, 200);
  const synced = await bridge.state();
  assert.equal(synced.players.p_ece.hp, previous.players.p_ece.hp);
  const { gender, ...oldHostCopy } = updatedPlayers.p_ece;
  assert.equal((await bridge.post('/api/turn', {
    eventType: 'player_turn',
    actions: [],
    players: { ...updatedPlayers, p_ece: oldHostCopy }
  })).status, 200);
  const changes = bridge.latestInbox().rosterChanges.upsert;
  assert.deepEqual(Object.fromEntries(changes.filter((p) => Object.hasOwn(p, 'gender')).map((p) => [p.id, p.gender])),
    { p_deniz: '', p_ece: 'erkek' });
});
