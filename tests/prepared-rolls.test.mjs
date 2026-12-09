import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import test from 'node:test';
import { summarizeGmRoll } from '../bridge/gm-roll-summary.mjs';
import { GEAR, WAIT_FOR_TURN, makePlayer, startTable, waitFor } from './helpers.mjs';

const ali = makePlayer('p_ali', 'Ali', { inventory: [GEAR.ak47()] });
const ayse = makePlayer('p_ayse', 'Ayşe');
const roll = (id, playerId, extra = {}) => ({ id, playerId, stat: 'agi', dc: 13, reason: 'Engeli geçmek', ...extra });

test('Neon zarları hemen alır, erken cevabı bekletilir ve oyuncular sonuçları tek tek açar', async (t) => {
  const b = await startTable([ali, ayse], { dice: [17, 4] });
  t.after(() => b.stop());
  const requested = await b.gmReply({ turnNumber: 1, pendingRolls: [
    roll('ali', ali.id, { weaponId: 'ak47' }), roll('ayse', ayse.id)
  ] });
  assert.equal(requested.phase, 'awaiting_roll');
  assert.ok(requested.pendingRolls.every((r) => !r.resolved && r.result === null));
  assert.equal(requested.preparedRolls, undefined);
  assert.equal(requested.players[ali.id].inventory[0].ammo, 24);
  const packet = b.latestInbox();
  assert.equal(packet.eventType, 'roll_result');
  assert.equal(packet.rollFormat, 'summary');
  assert.deepEqual(packet.resolvedRolls.map((r) => r.result.natural), [17, 4]);
  const shot = packet.resolvedRolls[0];
  assert.equal(shot.playerName, 'Ali');
  assert.equal(shot.reason, 'Engeli geçmek');
  assert.equal(shot.dc, 13);
  assert.equal(shot.resolved, true);
  assert.equal(shot.result.ammo.left, 23);
  assert.equal(shot.result.playerName, undefined);
  assert.equal(shot.result.dice, undefined);
  assert.equal(shot.result.rolledAt, undefined);
  const env = { ...process.env, YD_CAMPAIGN_DIR: b.dir };
  const allDetails = JSON.parse(execFileSync(process.execPath, [WAIT_FOR_TURN, '--rolls'], { env, encoding: 'utf8', timeout: 5_000 }));
  assert.deepEqual(allDetails.resolvedRolls.map((entry) => entry.id), ['ali', 'ayse']);
  const details = JSON.parse(execFileSync(process.execPath, [WAIT_FOR_TURN, '--rolls', 'ali'], { env, encoding: 'utf8', timeout: 5_000 }));
  assert.equal(details.requestId, packet.requestId);
  assert.deepEqual(details.resolvedRolls.map((entry) => entry.id), ['ali']);
  assert.deepEqual(details.resolvedRolls[0].result.dice, [17]);
  assert.equal(details.resolvedRolls[0].result.total, shot.result.total);
  assert.ok(details.resolvedRolls[0].result.rolledAt);
  const logged = fs.readFileSync(path.join(b.dir, 'logs', 'session_01.jsonl'), 'utf8').trim().split('\n')
    .map(JSON.parse).find((entry) => entry.packet?.requestId === packet.requestId);
  assert.deepEqual(logged.packet.resolvedRolls, packet.resolvedRolls);
  assert.deepEqual(logged.rollDetails[0], details.resolvedRolls[0]);
  assert.equal(packet.rosterChanges.upsert.find((p) => p.id === ali.id).inventory[0].ammo, 23);
  const draft = path.join(b.dir, 'outbox', 'drafts', 'reply_early.json');
  fs.writeFileSync(draft, JSON.stringify({ sessionId: packet.sessionId, requestId: packet.requestId,
    turnNumber: 2, feedEntries: [{ type: 'narration', text: 'Zarlar açıldı.' }] }));
  const premature = spawnSync(process.execPath, [WAIT_FOR_TURN, '--after', packet.requestId], { env, encoding: 'utf8', timeout: 5_000 });
  assert.equal(premature.status, 2, premature.stdout + premature.stderr);
  assert.match(premature.stderr, /GM_REPLY_REQUIRED.*check-reply.*--send/);
  assert.equal(premature.stdout, '');
  assert.ok(fs.existsSync(draft));
  assert.equal((await b.state()).phase, 'awaiting_roll');

  const checkReply = path.join(path.dirname(WAIT_FOR_TURN), 'check-reply.mjs');
  const sent = execFileSync(process.execPath, [checkReply, draft, '--send'], { env, encoding: 'utf8', timeout: 5_000 });
  assert.ok(sent.includes(`node bridge/wait-for-turn.mjs --after ${packet.requestId}`));
  const readyReply = path.join(b.dir, 'outbox', b.files('outbox')[0]);
  assert.equal(fs.existsSync(draft), false);
  const listener = spawn(process.execPath, [WAIT_FOR_TURN, '--after', packet.requestId], { env, stdio: ['ignore', 'pipe', 'ignore'] });
  t.after(() => listener.kill());
  let nextPacket = '';
  listener.stdout.on('data', (chunk) => { nextPacket += chunk; });
  // Leave time for the outcome poller to see the early answer.
  await new Promise((resolve) => setTimeout(resolve, 550));
  assert.ok(fs.existsSync(readyReply));
  assert.equal(nextPacket, '', 'gönderilen hazır cevap dinleyiciyi aynı istek için yeniden uyandırmaz');
  assert.equal((await b.state()).turnNumber, 1);
  assert.equal((await b.post('/api/turn', { eventType: 'player_turn', actions: [] })).status, 409);

  const first = await b.roll('ayse', ayse.id);
  assert.equal(first.json.roll.natural, 4);
  assert.equal(first.json.state.pendingRolls[0].result, null);
  assert.equal(first.json.state.turnNumber, 1);
  assert.equal((await b.roll('ayse', ayse.id)).status, 409);

  const last = await b.roll('ali', ali.id);
  assert.equal(last.json.roll.natural, 17);
  assert.equal(last.json.state.players[ali.id].inventory[0].ammo, 23);
  await waitFor(async () => (await b.state()).turnNumber === 2, { what: 'the early answer to be applied after the final reveal' });
  assert.equal(fs.existsSync(readyReply), false);
  assert.equal((await b.state()).preparedRolls, undefined);
  assert.equal((await b.post('/api/turn', { eventType: 'player_turn', actions: [] })).status, 200);
  await waitFor(() => nextPacket.includes(b.latestInbox().requestId), { what: 'the listener to announce the next request' });
});

test('kırılma zarı açılmadan eski erken cevap uygulanmaz ve yeni sonuç bir kez hesaplanır', async (t) => {
  const b = await startTable([{ ...ali, stress: 9 }], { dice: [1, 3, 2] });
  t.after(() => b.stop());
  await b.gmReply({ turnNumber: 1, needBrief: true, pendingRolls: [roll('initial', ali.id)] });
  const initial = b.latestInbox();
  assert.equal(initial.briefMode, 'full');
  fs.writeFileSync(path.join(b.dir, 'outbox', 'reply_old.json'), JSON.stringify({
    sessionId: initial.sessionId, requestId: initial.requestId, turnNumber: 50
  }));
  const critical = await b.roll('initial', ali.id);
  assert.equal(critical.json.roll.natural, 1);
  assert.equal(critical.json.state.phase, 'awaiting_roll');
  const breaking = b.latestInbox();
  assert.notEqual(breaking.requestId, initial.requestId);
  assert.equal(breaking.briefMode, 'full');
  assert.deepEqual(breaking.gmBrief, initial.gmBrief);
  assert.ok(initial.contextBaseRequestId);
  assert.equal(breaking.contextBaseRequestId, initial.contextBaseRequestId);
  assert.deepEqual(breaking.resolvedRolls.map((r) => r.result.natural), [1, 3]);
  const next = breaking.resolvedRolls[1];
  assert.equal(next.result.breakEffect, 'KIRILMA: Kaçış');
  assert.equal(critical.json.state.pendingRolls[1].result, null);
  assert.equal(critical.json.state.turnNumber, 1);

  const env = { ...process.env, YD_CAMPAIGN_DIR: b.dir };
  const newPacket = execFileSync(process.execPath, [WAIT_FOR_TURN, '--after', initial.requestId], { env, encoding: 'utf8', timeout: 5_000 });
  assert.ok(newPacket.includes(breaking.requestId), 'yeni kırılma isteği eski cevaptan bağımsız olarak duyurulur');
  const fullNext = JSON.parse(execFileSync(process.execPath, [WAIT_FOR_TURN, '--rolls', next.id], { env, encoding: 'utf8', timeout: 5_000 })).resolvedRolls[0];
  const opened = await b.roll(next.id, ali.id);
  assert.deepEqual(opened.json.roll, fullNext.result);
  assert.equal(opened.json.roll.breakEffect, next.result.breakEffect);
  assert.equal(opened.json.roll.total, next.result.total);
  assert.equal(opened.json.state.players[ali.id].stress, 6);
  assert.equal((await b.gmReply({ turnNumber: 2 })).turnNumber, 2);
  assert.equal((await b.post('/api/turn', { eventType: 'player_turn', actions: [] })).status, 200);
  assert.equal(b.latestInbox().briefMode, 'short');
});

test('reddedilen erken cevap aynı istekle GM’e yeniden duyurulur', async (t) => {
  const b = await startTable([ali], { dice: [17] });
  t.after(() => b.stop());
  await b.gmReply({ turnNumber: 1, pendingRolls: [roll('early', ali.id)] });
  const packet = b.latestInbox();
  await b.gmReply({ feedEntries: [{ text: '[GM NOT] prova' }] });
  const reissued = b.latestInbox();
  assert.equal(reissued.requestId, packet.requestId);
  assert.ok(reissued.rejectedReply);
  const env = { ...process.env, YD_CAMPAIGN_DIR: b.dir };
  const retried = execFileSync(process.execPath, [WAIT_FOR_TURN, '--after', packet.requestId], { env, encoding: 'utf8', timeout: 5_000 });
  assert.ok(retried.includes(reissued.rejectedReply));
  assert.equal((await b.state()).phase, 'awaiting_roll');
});

test('kayıt yüklemek açılmamış sonucu tekrar atmaz', async (t) => {
  const b = await startTable([ali], { dice: [17, 4] });
  t.after(() => b.stop());
  await b.gmReply({ turnNumber: 1, pendingRolls: [roll('saved', ali.id)] });
  const previous = b.latestInbox();
  const saved = await b.post('/api/saves/create', { label: 'Zar açılmadan önce' });
  const loaded = await b.post('/api/saves/load', { id: saved.json.save.id });
  assert.equal(loaded.status, 200);
  assert.equal(loaded.json.state.pendingRolls[0].result, null);
  const next = b.latestInbox();
  assert.notEqual(next.sessionId, previous.sessionId);
  assert.equal(next.contextMode, 'full');
  assert.equal(next.rosterSnapshot[0].id, ali.id);
  assert.equal(next.resolvedRolls[0].result.natural, 17);
  assert.equal((await b.roll('saved', ali.id)).json.roll.natural, 17);
});

test('summarizeGmRoll önemli mekanikleri korur, gereksiz hesap alanlarını ayıklar', () => {
  const unresolved = { id: 'u1', resolved: false, result: null };
  assert.equal(summarizeGmRoll(unresolved), unresolved);

  const summary = summarizeGmRoll({
    id: 'r1', playerId: 'p1', playerName: 'Ali', stat: 'int', statLabel: 'ZEKÂ', dc: 15, tier: 'zor',
    reason: 'Kilidi açmak', resolved: true, tags: ['lockpick'], clockOnSuccess: 'kapı', clockOnFail: 'alarm', clockTicks: 2,
    weaponId: null, advantage: true, disadvantage: false,
    result: {
      id: 'r1', kind: 'gm', playerId: 'p1', playerName: 'Ali', stat: 'int', statLabel: 'ZEKÂ', dc: 15,
      reason: 'Kilidi açmak', natural: 14, bonus: 2, perkBonus: 0, passiveBonus: 0, passiveSources: [],
      assistBonus: 2, assistSources: ['Ayşe'], assistStress: ['Ayşe'], stressIgnoredByPassive: false,
      stressPenalty: -1, coverMod: 0, cover: 'open', dice: [14, 7], advantageMode: 'advantage',
      advantageSources: ['Maymuncuk'], ammo: null, outOfAmmo: false, total: 17, success: true,
      outcome: 'success', rolledAt: '2026-12-08T00:00:00.000Z'
    }
  });
  assert.equal(summary.clockOnSuccess, 'kapı');
  assert.equal(summary.clockTicks, 2);
  assert.equal(summary.clockOnFail, undefined);
  assert.equal(summary.result.kind, undefined);
  assert.equal(summary.result.cover, undefined);
  assert.equal(summary.result.dice, undefined);
  assert.deepEqual(summary.result.advantageSources, ['Maymuncuk']);
  assert.deepEqual(summary.result.assistSources, ['Ayşe']);
  assert.deepEqual(summary.result.assistStress, ['Ayşe']);
  assert.equal(summary.result.stressPenalty, -1);

  const contested = summarizeGmRoll({
    id: 'c1', playerId: 'p1', playerName: 'Ali', stat: 'cha', dc: 0, tier: null, contested: true,
    clockOnSuccess: 'ignored', clockTicks: 1, reason: 'Karar', resolved: true,
    result: { natural: 12, total: 13, success: true, advantageMode: null, advantageSources: ['GM', 'Silah'] }
  });
  assert.equal('tier' in contested, false);
  assert.equal(contested.contested, true);
  assert.equal(contested.clockOnSuccess, undefined);
  assert.equal(contested.result.advantageSources, undefined);
});
