// v4.57: Çatışma baskısı ve destek bedeli
// (4 Aralık: iki çatışmada toplam 7 hasar, kimsenin canı yarıya inmedi; 27 zarın 16'sı destekle avantajlıydı)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { assistBonusFor } from '../docs/assist.js';
import { DEFAULT_ENEMY_DAMAGE, combatScaleTarget, enemyDamageOf, scaleAdvice, trackCombatPressure } from '../bridge/server/combat-pressure.mjs';
import { isTenseScene } from '../docs/items.js';
import { makePlayer, startTable } from './helpers.mjs';

test('düşman hasarı: GM yazdıysa o, yoksa türüne göre', () => {
  assert.equal(enemyDamageOf({ name: 'Uzaylı Gözetmen' }), 6);
  assert.equal(enemyDamageOf({ name: 'Asayiş Şok Timi (2 Komando)' }), 5);
  assert.equal(enemyDamageOf({ name: 'MK-IV Avcı Dronu' }), 3);
  assert.equal(enemyDamageOf({ name: 'ASAYIŞ DEVRİYESİ' }), 4, 'büyük harf ve ı/i farkı');
  assert.equal(enemyDamageOf({ name: 'Bilinmeyen' }), DEFAULT_ENEMY_DAMAGE);
  assert.equal(enemyDamageOf({ name: 'Uzaylı Gözetmen', damage: 8 }), 8);
  assert.equal(enemyDamageOf({ name: 'Uzaylı Gözetmen', damage: 40 }), 6, 'saçma değer yok sayılır');
  assert.equal(enemyDamageOf({ name: 'X' }, { damage: 5 }), 5, 'önceki değer korunur');
});

test('ölçek: 5 oyuncuya 2 düşman / 26 can zayıf; 3 düşman / 30 can yeterli', () => {
  assert.deepEqual(combatScaleTarget(5), { minEnemies: 3, minTotalHp: 30 });
  assert.match(scaleAdvice([{ name: 'Gözetmen', hp: 20 }, { name: 'Dron', hp: 6 }], 5), /en az 3 düşman ve toplam 30 can/);
  assert.equal(scaleAdvice([{ name: 'A', hp: 10 }, { name: 'B', hp: 10 }, { name: 'C', hp: 10 }], 5), null);
  assert.equal(scaleAdvice([{ name: 'A', hp: 10, alive: false }, { name: 'B', hp: 30 }], 2), null);
});

test('çatışma turu saldırısız kapanırsa not; savunma zarı ya da hasar saldırı sayılır', () => {
  const enemies = [{ name: 'Gözetmen', hp: 20, damage: 6 }];
  const started = trackCombatPressure({ before: null, after: { active: true, enemies }, reply: { pendingRolls: [{ id: 'r' }] }, livingPlayers: 1 });
  assert.equal(started.notes.length, 0, 'tek oyuncuya tek düşman yeterli');
  const quiet = trackCombatPressure({ before: { active: true, pressure: started.carry }, after: { active: true, enemies }, reply: {}, livingPlayers: 1 });
  assert.match(quiet.notes[0], /hiçbiri saldırmadı.*Gözetmen 6/);
  assert.equal(quiet.carry.roundsWithoutAttack, 1);

  const asked = trackCombatPressure({ before: { active: true, pressure: quiet.carry }, after: { active: true, enemies }, reply: { pendingRolls: [{ id: 'd', defense: true }] }, livingPlayers: 1 });
  const closed = trackCombatPressure({ before: { active: true, pressure: asked.carry }, after: { active: true, enemies }, reply: {}, livingPlayers: 1 });
  assert.equal(closed.notes.length, 0, 'savunma zarı istendiyse tur saldırılı sayılır');

  const hit = trackCombatPressure({ before: { active: true, pressure: closed.carry }, after: null, reply: { playerPatches: { p: { hpDelta: -4 } } }, livingPlayers: 1 });
  assert.equal(hit.notes.length, 0, 'hasarla biten çatışmada not yok');
  assert.equal(hit.carry, null);
});

test('ekibe hasar vermeden biten çatışma notu; çatışma dışı cevap dokunulmaz', () => {
  const r = trackCombatPressure({ before: { active: true, pressure: { damageTaken: 0 } }, after: null, reply: {}, livingPlayers: 3 });
  assert.match(r.notes.at(-1), /hiç hasar vermeden bitti/);
  assert.deepEqual(trackCombatPressure({ before: null, after: null, reply: {} }), { carry: null, notes: [] });
});

test('destek: +2, ek destekçi +1 (en fazla +3), yalnız ilk zara', () => {
  const me = { id: 'a' };
  const effs = [
    { kind: 'assist', targetPlayerId: 'a', byPlayerId: 'b', by: 'Berkay' },
    { kind: 'assist', targetPlayerId: 'a', byPlayerId: 'c', by: 'Doğukan' },
    { kind: 'assist', targetPlayerId: 'a', byPlayerId: 'd', by: 'İsmail' }
  ];
  assert.equal(assistBonusFor({ id: 'r1' }, me, effs.slice(0, 1)).bonus, 2);
  assert.equal(assistBonusFor({ id: 'r1' }, me, effs.slice(0, 2)).bonus, 3);
  assert.equal(assistBonusFor({ id: 'r1' }, me, effs).bonus, 3);
  for (const e of effs) e.usedRollId = 'r1';
  assert.equal(assistBonusFor({ id: 'r1' }, me, effs).bonus, 3, 'aynı zar için tekrar sorulunca aynı sonuç');
  assert.equal(assistBonusFor({ id: 'r2' }, me, effs).bonus, 0, 'ikinci zara işlemez');
});

test('gergin sahne: çatışma ya da dolmamış tehlike sayacı', () => {
  assert.equal(isTenseScene({ combat: { active: true } }), true);
  assert.equal(isTenseScene({ clocks: [{ kind: 'danger', filled: 2, segments: 4, completedTurn: null }] }), true);
  assert.equal(isTenseScene({ clocks: [{ kind: 'danger', filled: 4, segments: 4, completedTurn: 9 }] }), false);
  assert.equal(isTenseScene({ clocks: [{ kind: 'goal', filled: 1, segments: 4 }] }), false);
  assert.equal(isTenseScene(null), false);
});

test('köprü: gergin sahnede destek +2 verir, destekçi +1 stres öder; zayıf çatışmaya GM notu, düşmana hasar değeri', async () => {
  const ali = makePlayer('p_ali', 'Ali');
  const ayse = makePlayer('p_ayse', 'Ayşe');
  const b = await startTable([ali, ayse], { dice: [10], extra: { clocks: [{ id: 'alarm', label: 'Alarm', kind: 'danger', segments: 4, filled: 1, completedTurn: null }] } });
  try {
    const t = await b.post('/api/turn', { eventType: 'player_turn', actions: [
      { playerId: 'p_ali', playerName: 'Ali', assistTarget: 'p_ayse', text: 'Ayşe\'yi koruyorum.' },
      { playerId: 'p_ayse', playerName: 'Ayşe', text: 'Kilidi açıyorum.' }
    ] });
    assert.equal(t.status, 200);
    const st = await b.gmReply({
      turnNumber: 2,
      phase: 'awaiting_roll',
      feedEntries: [{ type: 'narration', text: 'Projektör dönüyor.' }],
      combatPatch: { active: true, enemies: [{ id: 'g1', name: 'Uzaylı Gözetmen', ctrl: 12, hp: 8, maxHp: 8 }] },
      pendingRolls: [{ id: 'r1', playerId: 'p_ayse', stat: 'agi', statLabel: 'ÇEVİKLİK', dc: 15, reason: 'Kilit' }]
    });
    assert.equal(st.combat.enemies[0].damage, 6);
    const notes = JSON.parse(fs.readFileSync(path.join(b.dir, 'logs', 'gm_notes.json'), 'utf8'));
    assert.ok(notes.some((n) => /zayıf kuruldu/.test(n.text)), '2 oyuncuya toplam 8 can: hedef 12 can → GM notu');
    const r = await b.roll('r1', 'p_ayse');
    assert.equal(r.status, 200);
    assert.equal(r.json.roll.assistBonus, 2);
    assert.equal(r.json.roll.total, r.json.roll.natural + r.json.roll.bonus + 2 + (r.json.roll.stressPenalty || 0) + (r.json.roll.coverMod || 0));
    assert.equal(r.json.state.players.p_ali.stress, 1, 'destekçi gergin sahnede +1 stres öder');
    assert.ok(r.json.state.feed.some((e) => e.speaker === 'DESTEK BEDELİ' || String(e.text).includes('dikkatini böldü')));
  } finally {
    await b.stop();
  }
});
