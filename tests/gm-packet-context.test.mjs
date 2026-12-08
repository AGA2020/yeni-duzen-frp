import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { GEAR, WAIT_FOR_TURN, makePlayer, startTable } from './helpers.mjs';

test('Neon ilk bağlamı alır, zar paketinde değişen alanları görür ve tam bağlamı yeniden isteyebilir', async (t) => {
  const ali = makePlayer('p_ali', 'Ali', { inventory: [GEAR.ak47()] });
  const ayse = makePlayer('p_ayse', 'Ayşe');
  const npc = { id: 'testnpc', name: 'Örnek NPC' };
  const b = await startTable([ali, ayse], { dice: [17], extra: {
    sceneCast: { title: 'Çatışma', ids: [npc.id] }, codex: { npcs: [npc] },
    tacticalMap: { title: 'Çatışma', props: [{ id: 'door', kind: 'door', x: 20, y: 20 }] },
    gmTriggers: [{ id: 'quiet_test', gmNote: 'fixture-only note' }]
  } });
  t.after(() => b.stop());
  const gmDir = path.join(b.dir, 'gm_secret');
  fs.mkdirSync(gmDir, { recursive: true });
  fs.writeFileSync(path.join(gmDir, 'npcs.json'), JSON.stringify({ npcs: [{ id: npc.id, card: { temperament: 'sakin' } }] }));
  const submit = () => b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: ali.id, text: 'Yerimi koruyorum.' }] });

  assert.equal((await submit()).status, 200);
  const first = b.latestInbox();
  assert.equal(first.contextMode, 'full');
  assert.equal(first.rosterSnapshot.length, 2);
  assert.equal(first.writingAid.cast[0].card.temperament, 'sakin');
  assert.equal(first.triggers[0].id, 'quiet_test');
  assert.equal(first.tacticalMap.props[0].id, 'door');
  await b.gmReply({ turnNumber: 1, tts: false, pendingRolls: [
    { id: 'fire', playerId: ali.id, stat: 'agi', dc: 13, weaponId: 'ak47', reason: 'Deneme' }
  ] });

  const roll = b.latestInbox();
  assert.equal(roll.eventType, 'roll_result');
  assert.equal(roll.contextBaseRequestId, first.requestId);
  assert.equal(roll.resolvedRolls[0].result.natural, 17);
  for (const key of ['rosterSnapshot', 'actions', 'tacticalMap', 'combat', 'clocks', 'triggers', 'gmBrief']) {
    assert.equal(roll[key], undefined, key);
  }
  assert.equal(roll.writingAid?.cast, undefined);
  assert.deepEqual(roll.rosterChanges.upsert.map(({ id }) => id), [ali.id]);
  assert.equal(roll.rosterChanges.upsert[0].inventory[0].ammo, 23);
  assert.equal(roll.rosterChanges.upsert[0].stats, undefined);
  const current = JSON.parse(execFileSync(process.execPath, [WAIT_FOR_TURN, '--context'], {
    env: { ...process.env, YD_CAMPAIGN_DIR: b.dir }, encoding: 'utf8'
  }));
  assert.equal(current.requestId, roll.requestId);
  assert.equal(current.rosterSnapshot.length, 2);
  assert.equal(current.rosterSnapshot[0].inventory[0].ammo, 23);
  assert.equal(current.writingAid.cast[0].card.temperament, 'sakin');
  assert.equal(current.triggers.length, 1);
  assert.deepEqual(current.tacticalMap, first.tacticalMap);
  assert.equal((await b.state()).gmPacketContext, undefined);
  assert.ok(!JSON.stringify(await b.state()).includes('fixture-only note'));
  assert.equal(b.diskState().gmPacketContext.acknowledged, first.requestId);
  assert.deepEqual(b.diskState().gmPacketContext.pending, { requestId: roll.requestId, full: false });
  assert.equal((await b.rawGet('/campaign/logs/gm-packet-context.json')).status, 404);

  await b.roll('fire', ali.id);
  await b.gmReply({ turnNumber: 2, tts: false, needContext: true });
  assert.equal((await submit()).status, 200);
  const refreshed = b.latestInbox();
  assert.equal(refreshed.contextMode, 'full');
  assert.equal(refreshed.rosterSnapshot.length, 2);
  assert.equal(refreshed.writingAid.cast[0].id, npc.id);
  assert.deepEqual(refreshed.tacticalMap, first.tacticalMap);

  await b.gmReply({ turnNumber: 3, tts: false, triggersPatch: { remove: ['quiet_test'] } });
  fs.writeFileSync(path.join(gmDir, 'npcs.json'), JSON.stringify({ npcs: [{ id: npc.id, card: { temperament: 'tedirgin' } }] }));
  assert.equal((await submit()).status, 200);
  const changes = b.latestInbox();
  assert.equal(changes.rosterSnapshot, undefined);
  assert.deepEqual(changes.triggerChanges.remove, ['quiet_test']);
  assert.deepEqual(changes.writingAid.castChanges.upsert, [{ id: npc.id, card: { temperament: 'tedirgin' } }]);

  await b.gmReply({ turnNumber: 4, tts: false });
  assert.equal((await b.post('/api/session/end', {})).status, 200);
  await b.gmReply({ turnNumber: 4, tts: false });
  assert.equal((await b.post('/api/session/open', {})).status, 200);
  assert.equal((await submit()).status, 200);
  const reopened = b.latestInbox();
  assert.equal(reopened.contextMode, 'full');
  assert.equal(reopened.briefMode, 'full');
  assert.equal(reopened.rosterSnapshot.length, 2);
  assert.deepEqual(reopened.triggers, []);
  assert.deepEqual(reopened.tacticalMap, first.tacticalMap);
});

test('Aynı sahnede kroki farkı gider, sahne değişiminde tam kroki ve silinince null gelir', async (t) => {
  const ali = makePlayer('p_ali', 'Ali');
  const door = { id: 'door', label: 'Kapı', kind: 'door', x: 20, y: 24, w: 2, h: 8, open: false };
  const token = { id: ali.id, label: ali.name, side: 'player', x: 40, y: 40 };
  const guard = { id: 'guard', label: 'Nöbetçi', side: 'enemy', x: 80, y: 40, hidden: true };
  const b = await startTable([ali], { dice: [15], extra: { tacticalMap: {
    title: 'Ortak Kroki', scaleLabel: '1 kare ≈ 5m', environment: 'street', tokens: [token, guard], backdropUrl: 'assets/map.jpg',
    props: [door], zones: [{ id: 'light', label: 'Işık', kind: 'danger', x: 80, y: 20, r: 6 }]
  } } });
  t.after(() => b.stop());
  const submit = async () => {
    assert.equal((await b.post('/api/turn', { eventType: 'player_turn', actions: [
      { playerId: ali.id, text: 'Bekliyorum.' }
    ] })).status, 200);
    return b.latestInbox();
  };
  const first = await submit();
  assert.deepEqual(first.tacticalMap.tokens, [token, guard]);
  await b.gmReply({ turnNumber: 2, tts: false });
  const still = await submit();
  assert.equal(still.tacticalMap, undefined);
  assert.equal(still.tacticalMapChanges, undefined);

  await b.gmReply({ turnNumber: 2, tts: false, autoMedia: false, tacticalMapPatch: {
    props: [{ ...door, open: true }], zonesRemove: ['light'], tokenMoves: { [ali.id]: [45, 40] }, backdropUrl: null
  }, pendingRolls: [{ id: 'spot', playerId: ali.id, stat: 'int', dc: 10, reason: 'Çevreye bak' }] });
  const roll = b.latestInbox();
  assert.equal(roll.eventType, 'roll_result');
  assert.equal(roll.contextBaseRequestId, still.requestId);
  assert.equal(roll.tacticalMap, undefined);
  assert.equal(roll.tacticalMapChanges.props.upsert.find(({ id }) => id === door.id).open, true);
  assert.deepEqual(roll.tacticalMapChanges.tokens.upsert, [{ id: ali.id, x: 45 }]);
  assert.deepEqual(roll.tacticalMapChanges.zones.remove, ['light']);
  assert.deepEqual(roll.tacticalMapChanges.unset, ['backdropUrl']);

  const actual = b.diskState().tacticalMap;
  const env = { ...process.env, YD_CAMPAIGN_DIR: b.dir };
  const view = (flag) => JSON.parse(execFileSync(process.execPath, [WAIT_FOR_TURN, flag], { env, encoding: 'utf8' }));
  assert.deepEqual(view('--map').tacticalMap, actual);
  assert.deepEqual(view('--context').tacticalMap, actual);
  assert.ok(!JSON.stringify(await b.state()).includes('"id":"guard"'));

  await b.roll('spot', ali.id);
  await b.gmReply({ turnNumber: 3, tts: false, autoMedia: false, tacticalMapPatch: {
    replace: true, title: 'Ortak Kroki', props: [{ ...door, open: true }], tokens: [guard, { ...token, x: 45 }]
  } });
  const reordered = await submit();
  assert.equal(reordered.tacticalMap, undefined);
  assert.deepEqual(reordered.tacticalMapChanges.tokens.order, [guard.id, ali.id]);

  await b.gmReply({ turnNumber: 4, tts: false, autoMedia: false, scenePatch: { title: 'Yeni Sahne' },
    tacticalMapPatch: { replace: true, title: 'Ortak Kroki', props: [door] } });
  const next = await submit();
  assert.equal(next.tacticalMap.title, first.tacticalMap.title);
  assert.equal(next.tacticalMapChanges, undefined);
  await b.gmReply({ turnNumber: 5, tts: false, tacticalMapPatch: { clear: true } });
  assert.equal((await submit()).tacticalMap, null);
  await b.gmReply({ turnNumber: 6, tts: false });
  assert.equal(view('--map').tacticalMap, null);
  assert.equal((await submit()).tacticalMap, undefined);
});
