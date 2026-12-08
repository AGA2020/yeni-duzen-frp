// v4.88: 6 Aralık tren baskınında (Tur 44) GM uzun oturumun sonunda şemadan kaydı:
// zar isteklerine `reason` yerine `label` yazdı (28 zar "Kritik kontrol" göründü) ve zarları çözen
// beş cevapta turnNumber'ı 44'te bıraktı (tur sayacı yarım saat takıldı, "GM'e iletildi" sesi çalmadı).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { normalizeReplyAliases } from '../bridge/server/reply-aliases.mjs';
import { checkReply, nextTurnNumber } from '../bridge/reply-check.mjs';
import { recordRoll, writingReport } from '../bridge/writing-aid.mjs';
import { shouldCueTurnSent } from '../docs/client-rules.js';
import { makePlayer, startTable, waitFor } from './helpers.mjs';

// Tur 44'ün zar isteği biçimi (metin kısaltıldı)
const t44Roll = () => ({ id: 'roll_t45_dogukan_lever', playerId: 'p1', stat: 'agi', tier: 'orta', dc: 12, label: 'Kırmızı şaltere susturuculu atış' });

test('zar isteğindeki label reason olur ve GM uyarılır', () => {
  const reply = { pendingRolls: [t44Roll(), { id: 'r2', playerId: 'p1', stat: 'agi', dc: 10, reason: 'Asıl', label: 'Yedek' }] };
  const { fixes, unknown } = normalizeReplyAliases(reply);
  assert.equal(reply.pendingRolls[0].reason, 'Kırmızı şaltere susturuculu atış');
  assert.equal(reply.pendingRolls[1].reason, 'Asıl', 'yazılmış reason ezilmez');
  assert.equal(Object.hasOwn(reply.pendingRolls[0], 'label'), false);
  assert.equal(fixes.length, 1);
  assert.match(fixes[0], /`label`/);
  assert.deepEqual(unknown, []);
});

test('nextTurnNumber: zar isteyen cevap turu tutar, çözüm cevabı ilerletir', () => {
  const resolved = [{ id: 'roll_t45', resolved: true, result: { success: true } }];
  const st = { turnNumber: 44, pendingRolls: resolved };
  assert.deepEqual(nextTurnNumber(st, { turnNumber: 44, pendingRolls: [t44Roll()] }), { turn: 44, bumped: false, from: 44 });
  assert.deepEqual(nextTurnNumber(st, { turnNumber: 44 }), { turn: 45, bumped: true, from: 44 });
  assert.deepEqual(nextTurnNumber(st, { turnNumber: 44, pendingRolls: [] }), { turn: 45, bumped: true, from: 44 });
  assert.deepEqual(nextTurnNumber(st, { turnNumber: 46 }), { turn: 46, bumped: false, from: 44 });
  assert.deepEqual(nextTurnNumber(st, {}), { turn: 45, bumped: false, from: 44 });
  // pendingRolls yazılmadı ama çözülmemiş zar bekliyor: tur aynı kalabilir
  assert.equal(nextTurnNumber({ turnNumber: 44, pendingRolls: [{ id: 'x', resolved: false }] }, { turnNumber: 44 }).bumped, false);
  // zar çözmeyen kurulum cevabı (ör. canlı NPC sahnesi açmak) turu tutabilir
  assert.deepEqual(nextTurnNumber({ turnNumber: 12, pendingRolls: [] }, { turnNumber: 12 }), { turn: 12, bumped: false, from: 12 });
});

test('prova aracı: reason yok ve tur ilerlemiyor uyarıları', () => {
  const state = { turnNumber: 44, players: { p1: makePlayer('p1', 'Doğukan') }, pendingRolls: [{ id: 'roll_t45', resolved: true, result: { success: false } }] };
  const noReason = checkReply({ sessionId: 's', requestId: 'r', turnNumber: 44, pendingRolls: [{ id: 'r1', playerId: 'p1', stat: 'agi', dc: 12 }], feedEntries: [{ type: 'narration', text: 'Şalter kıvılcım saçıyor.' }] }, state);
  assert.match(noReason.warnings.join('\n'), /"reason" yok/);
  const aliased = checkReply({ sessionId: 's', requestId: 'r', turnNumber: 44, pendingRolls: [t44Roll()], feedEntries: [{ type: 'narration', text: 'Şalter kıvılcım saçıyor.' }] }, state);
  assert.doesNotMatch(aliased.warnings.join('\n'), /"reason" yok/, 'label yeterli; yalnız çeviri notu');
  const stalled = checkReply({ sessionId: 's', requestId: 'r', turnNumber: 44, feedEntries: [{ type: 'narration', text: 'Kule susuyor.' }] }, state);
  assert.match(stalled.warnings.join('\n'), /turu ilerletmeli; köprü #45/);
});

test('köprü: label → reason, zar çözülünce takılan tur ilerler, GM notları yazılır', async () => {
  const b = await startTable([makePlayer('p1', 'Doğukan')]);
  try {
    let state = await b.gmReply({ turnNumber: 1, pendingRolls: [{ ...t44Roll(), playerId: 'p1' }, { id: 'r_bos', playerId: 'p1', stat: 'agi', dc: 10 }], feedEntries: [{ type: 'narration', text: 'Şalter.' }] });
    assert.equal(state.turnNumber, 1, 'zar isteyen cevap turu tutar');
    assert.equal(state.pendingRolls[0].reason, 'Kırmızı şaltere susturuculu atış');
    assert.equal(state.pendingRolls[1].reason, 'Kritik kontrol');
    const readNotes = () => JSON.parse(fs.readFileSync(path.join(b.dir, 'logs', 'gm_notes.json'), 'utf8')).map((n) => n.text).join('\n');
    const rollNotes = b.latestInbox().gmNotes.map((note) => note.text).join('\n');
    assert.match(rollNotes, /`label`/);
    assert.match(rollNotes, /"reason" yazılmadı/);
    for (const r of state.pendingRolls) assert.equal((await b.roll(r.id, 'p1')).status, 200);
    await waitFor(async () => (await b.state()).phase === 'gm_thinking', { what: 'zar sonuçları GM\'e gitti' });
    state = await b.gmReply({ turnNumber: 1, feedEntries: [{ type: 'narration', text: 'Kule karardı.' }] });
    assert.equal(state.turnNumber, 2, 'zarları çözen cevap turu ilerletir');
    assert.match(readNotes(), /köprü turu #2 yaptı/);
  } finally {
    await b.stop();
  }
});

test('"GM\'e iletildi" sesi: ilerleyen turda yeniden çalar', () => {
  // Tur 44'te zarlar çözüldü; köprü artık turu 45 yapar, sonraki hamle gönderimi sesi çalar
  assert.equal(shouldCueTurnSent('playing', { phase: 'gm_thinking', turnNumber: 45 }, 44), true);
  // zar sonuçları aynı turda gider: o turun sesi zaten çaldı
  assert.equal(shouldCueTurnSent('awaiting_roll', { phase: 'gm_thinking', turnNumber: 44 }, 44), false);
});

test('karne: son rapordan bu yana sayar, zar dengesi bütün oturumu kapsar', () => {
  const state = { turnNumber: 27, writingMemory: { stats: { gmReplies: 50 }, timings: [{ turn: 27, at: '2026-12-04T21:00:00.000Z', ms: 90000 }] } };
  for (let i = 0; i < 20; i++) recordRoll(state, { dc: 13, success: i < 11, stat: 'agi' });
  const baseline = { stats: { ...state.writingMemory.stats }, at: '2026-12-05T00:00:00.000Z' };
  state.writingMemory.stats.gmReplies += 37;
  state.writingMemory.timings.push({ turn: 30, at: '2026-12-06T19:00:00.000Z', ms: 60000 });
  for (let i = 0; i < 69; i++) recordRoll(state, { dc: 12, success: i < 38, stat: 'agi' });
  const r = writingReport(state, { baseline });
  assert.equal(r.stats.gmReplies, 37);
  assert.deepEqual(r.sessionBalance, { rolls: 69, successRate: 55, avgDc: 12 });
  assert.equal(r.timing.count, 1, 'yalnız bu oturumun cevap süresi');
  assert.ok(r.lines.some((l) => l.startsWith("Zar dengesi (bu oturum): 69 zarın %55'i başarılı")), r.lines.join('\n'));
  assert.equal(r.totals.gmReplies, 87, 'sonraki raporun tabanı');
  // taban yoksa eski davranış: toplam
  assert.equal(writingReport(state).stats.gmReplies, 87);
});
