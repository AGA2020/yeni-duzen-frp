import assert from 'node:assert/strict';
import test from 'node:test';
import { checkReply } from '../bridge/reply-check.mjs';
import { sseEvent } from '../bridge/server/http.mjs';
import { npcIsHeld, npcProfileInfo } from '../docs/items.js';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

const captive = {
  id: 'officer_arda', name: 'Asayiş Subayı Arda', custody: 'held', status: 'Tutsak · Depo',
  statusTurn: 44, seenTurn: 45, seenAt: 'Depo', currentNotes: 'Gözetimde tutuluyor.'
};
const player = makePlayer('p1', 'Deniz');
const state = baseState({ turnNumber: 48, phase: 'playing', players: { [player.id]: player }, codex: { npcs: [captive] } });
const npc = (s) => s.codex.npcs[0];
const escape = { npcId: captive.id, note: 'GM_TEST_GİZLİ_KONUM' };
const reveal = { npcId: captive.id, evidenceId: 'escape_discovered' };

test('Gizli kaçış köprüde saklanır ve gözleme kadar yalnız Neon’un tur paketinde görünür', async (t) => {
  const b = await startBridge({ state });
  t.after(() => b.stop());
  const publicState = await b.gmReply({
    turnNumber: 49,
    npcCustodyPatch: { escape: [escape] },
    codexAdd: { npcs: [{ id: captive.id, custody: 'free', status: 'Erken kaçış bilgisi', currentNotes: escape.note }] }
  });
  assert.deepEqual(npc(publicState), captive);
  assert.equal(publicState.pendingNpcEscapes, undefined);
  assert.doesNotMatch(JSON.stringify(publicState), /GM_TEST_GİZLİ_KONUM/);
  assert.equal(b.diskState().pendingNpcEscapes[captive.id].note, escape.note);
  assert.doesNotMatch(sseEvent('state_update', { state: b.diskState() }), /pendingNpcEscapes|GM_TEST_GİZLİ_KONUM/);
  const saved = await b.post('/api/saves/create', { label: 'Gizli kaçıştan sonra' });
  assert.equal(saved.status, 200);

  const turn = await b.post('/api/turn', {
    eventType: 'player_turn', players: publicState.players, actions: [{ playerId: player.id, text: 'Haritaya bakıyorum.' }]
  });
  assert.equal(turn.status, 200);
  const packet = b.latestInbox();
  assert.equal(packet.writingAid.offSceneCaptives, undefined);
  assert.equal(packet.writingAid.hiddenNpcEscapes[0].note, escape.note);
  assert.equal(packet.writingAid.hiddenNpcEscapes[0].npcId, captive.id);

  const invalid = { npcCustodyPatch: { reveal: [reveal] }, turnNumber: 50 };
  assert.match(checkReply({ ...invalid, requestId: packet.requestId, sessionId: packet.sessionId }, b.diskState(), packet).errors.join('\n'), /evidenceId/);
  const rejected = await b.gmReply(invalid);
  assert.equal(rejected.turnNumber, 49);
  assert.deepEqual(npc(rejected), captive);

  const discovered = await b.gmReply({
    turnNumber: 50, npcCustodyPatch: { reveal: [reveal] },
    feedEntries: [{ id: reveal.evidenceId, type: 'narration', text: 'Depoya vardığınızda Arda’nın kaçtığını fark ediyorsunuz.' }]
  });
  assert.equal(npc(discovered).custody, 'escaped');
  assert.equal(npcProfileInfo(npc(discovered)).escaped, true);
  assert.equal(npcIsHeld(npc(discovered)), false);
  assert.equal(npc(discovered).statusTurn, 50);
  assert.equal(npc(discovered).seenTurn, captive.seenTurn);
  assert.equal(npc(discovered).currentNotes, '');
  assert.doesNotMatch(JSON.stringify(discovered), /GM_TEST_GİZLİ_KONUM/);
  assert.equal(b.diskState().pendingNpcEscapes, undefined);
  const restored = await b.post('/api/saves/load', { id: saved.json.save.id });
  assert.equal(restored.status, 200);
  assert.deepEqual(npc(await b.state()), captive);
  assert.equal(b.diskState().pendingNpcEscapes[captive.id].note, escape.note);
});

test('Oyuncular aynı cevapta fark ederse kaçış açık dosyaya aynı turda işlenebilir', async (t) => {
  const b = await startBridge({ state });
  t.after(() => b.stop());
  const next = await b.gmReply({
    turnNumber: 49, npcCustodyPatch: { escape: [escape], reveal: [{ ...reveal, status: 'Kaçtı, yeri bilinmiyor.' }] },
    feedEntries: [{ id: reveal.evidenceId, text: 'Depodaki tutsağın kaçtığını fark ediyorsunuz.' }]
  });
  assert.equal(npc(next).status, 'Kaçtı, yeri bilinmiyor.');
  assert.equal(npc(next).custody, 'escaped');
  assert.doesNotMatch(JSON.stringify(next), /GM_TEST_GİZLİ_KONUM/);
});

test('Nöbetçinin bekleyen haberi GM’e hatırlatılır, iletilince replik ve dosya birlikte güncellenir', async (t) => {
  const b = await startBridge({ state });
  t.after(() => b.stop());
  const notice = { npcId: captive.id, witness: 'Depo Nöbetçisi' };
  const text = 'Depodaki tutsak kaçmış. İçeriyi kontrol ettiğimde yoktu.';
  const report = { npcId: captive.id, text };

  await b.gmReply({ turnNumber: 49, npcCustodyPatch: { escape: [escape] } });
  const noWitness = await b.gmReply({ turnNumber: 50, npcCustodyPatch: { report: [report] } });
  assert.equal(noWitness.turnNumber, 49);
  assert.match(b.latestInbox().gmNotes.map((note) => note.text).join('\n'), /notice/);

  const witnessed = await b.gmReply({ turnNumber: 50, npcCustodyPatch: { notice: [notice] } });
  assert.deepEqual(npc(witnessed), captive);
  assert.ok(!witnessed.feed.some((entry) => entry.speaker === notice.witness));
  assert.doesNotMatch(sseEvent('state_update', { state: b.diskState() }), /Depo Nöbetçisi|GM_TEST_GİZLİ_KONUM/);
  assert.equal((await b.post('/api/turn', {
    eventType: 'player_turn', players: witnessed.players, actions: [{ playerId: player.id, text: 'Haritayı katlıyorum.' }]
  })).status, 200);

  const packet = b.latestInbox();
  const waiting = packet.writingAid.hiddenNpcEscapes[0];
  assert.equal(waiting.witness, notice.witness);
  assert.match(waiting.reportHint, /sormasını beklemeden/);
  assert.equal(packet.writingAid.offSceneCaptives, undefined);
  const ids = { requestId: packet.requestId, sessionId: packet.sessionId };
  const leaked = { ...ids, npcCustodyPatch: { report: [{ ...report, text: 'PLAN: Bu özel taslaktır.' }] } };
  assert.match(checkReply(leaked, b.diskState(), packet).errors.join('\n'), /plan\/taslak/);
  assert.equal((await b.gmReply(leaked)).turnNumber, 50);

  const delivery = { ...ids, turnNumber: 51, npcCustodyPatch: { report: [report] } };
  const delivered = await b.gmReply(delivery);
  assert.equal(npc(delivered).custody, 'escaped');
  assert.equal(npc(delivered).statusTurn, 51);
  const messages = (snapshot) => snapshot.feed.filter((entry) => entry.text === text);
  assert.deepEqual(messages(delivered).map(({ speaker, type, turn }) => [speaker, type, turn]), [[notice.witness, 'npc', 51]]);
  assert.equal(b.diskState().pendingNpcEscapes, undefined);
  assert.equal(messages(await b.gmReply(delivery)).length, 1, 'aynı GM cevabı yinelenince haber tekrar çıkmaz');
});

test('Nöbetçi tutsaklığı korur veya başarılı kaçışın haberini oyuncu hamlesi beklemeden sıraya alır', async (t) => {
  const b = await startBridge({ state });
  t.after(() => b.stop());
  const witness = 'Depo Nöbetçisi';
  const stopped = { npcId: captive.id, witness, outcome: 'stopped' };
  const intervene = (outcome) => ({ intercept: [{ ...stopped, outcome }] });
  const invalid = await b.gmReply({ turnNumber: 49, npcCustodyPatch: intervene('pending') });
  assert.equal(invalid.turnNumber, 48);
  assert.match(b.latestInbox().gmNotes.map((note) => note.text).join('\n'), /stopped.*escaped/);

  const held = await b.gmReply({
    turnNumber: 49, npcCustodyPatch: intervene('stopped'),
    codexAdd: { npcs: [{ id: captive.id, custody: 'free', status: 'Serbest' }] }
  });
  assert.deepEqual(npc(held), captive);
  assert.equal(b.diskState().pendingNpcEscapes, undefined);
  assert.equal(held.feed.length, 0);

  const turn = await b.post('/api/turn', {
    eventType: 'player_turn', players: held.players, actions: [{ playerId: player.id, text: 'Haritayı inceliyorum.' }]
  });
  assert.equal(turn.status, 200);
  const packet = b.latestInbox();
  assert.match(packet.gmNotes.map((note) => note.text).join('\n'), /Nöbetçisi.*durdurdu/);
  assert.match(packet.writingAid.offSceneCaptives.hint, /oyuncuları beklemeden/);

  const text = 'Gördüm, müdahale ettim ama tutsak kaçtı.';
  const simultaneous = {
    turnNumber: 50, npcCustodyPatch: {
      intercept: [{ ...stopped, outcome: 'escaped' }],
      report: [{ npcId: captive.id, text }]
    }
  };
  const report = checkReply({ ...simultaneous, sessionId: packet.sessionId, requestId: packet.requestId }, b.diskState(), packet);
  assert.deepEqual(report.errors, []);
  const delivered = await b.gmReply(simultaneous);
  assert.equal(npc(delivered).custody, 'escaped');
  const message = delivered.feed.find((entry) => entry.text === text);
  assert.equal(message?.speaker, witness);
  assert.equal(message?.type, 'npc');
});
