// v4.59: 4 Aralık incelemesinin küçük maddeleri — ortam koşulları, gergin sahnede yürüme bütçesi,
// çözülmeden kaldırılan tehlike sayacı, tek stata yığılan zarlar ve teşhis kaydında hata metni.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanSceneConditions, conditionRollMod, rollConditionKinds } from '../docs/conditions.js';
import { cleanDiagnosticError, normalizeDiagnosticEvent } from '../docs/diagnostics.js';
import { EXPLORE_TENSE_BUDGET_M, exploreBudgetM, exploreRemainingM } from '../docs/items.js';
import { applyExploreMove, applyTacticalMapPatch } from '../bridge/server/battle.mjs';
import { droppedDangerClocks } from '../bridge/server/rules.mjs';
import { balanceHint, recordRoll } from '../bridge/writing-aid.mjs';
import { GEAR, baseState, makePlayer, startTable } from './helpers.mjs';

const NEUTRAL = { str: 10, agi: 10, end: 10, int: 10, cha: 10, ctrl: 10 };
const gmNotes = (b) => {
  const file = path.join(b.dir, 'logs', 'gm_notes.json');
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).map((n) => n.text) : [];
};

test('ortam koşulları: Türkçe/İngilizce adlar, tanınmayanlar, en çok 3', () => {
  assert.deepEqual(cleanSceneConditions(['Sisli', 'gece', 'YAĞMUR', 'sis', 'asit']), { conditions: ['sis', 'karanlik', 'yagmur'], unknown: ['asit'] });
  assert.deepEqual(cleanSceneConditions('duman; kalabalık').conditions, ['duman', 'kalabalik']);
  assert.deepEqual(cleanSceneConditions(['sis', 'kar', 'fırtına', 'duman']).conditions.length, 3);
  assert.deepEqual(cleanSceneConditions(null), { conditions: [], unknown: [] });
});

test('ortam koşulları zara iki yönlü işler, toplam ±3', () => {
  const shot = { stat: 'agi', weaponId: 'ak47' };
  assert.deepEqual(rollConditionKinds(shot), ['shoot']);
  assert.deepEqual(conditionRollMod(shot, ['sis']), { mod: -2, sources: ['🌫️ Sis −2'] });
  assert.equal(conditionRollMod(shot, ['sis', 'karanlik', 'yagmur']).mod, -3, 'ceza en çok −3');
  const sneak = { stat: 'agi', tags: ['stealth'] };
  assert.equal(conditionRollMod(sneak, ['sis', 'karanlik']).mod, 3, 'bonus en çok +3');
  assert.equal(conditionRollMod(sneak, ['kar']).mod, -1, 'karda ayak izi');
  assert.equal(conditionRollMod({ stat: 'agi', defense: true }, ['duman']).mod, 1);
  assert.equal(conditionRollMod({ stat: 'int', tags: ['lockpick'] }, ['karanlik']).mod, -1);
  assert.equal(conditionRollMod({ stat: 'str' }, ['kar']).mod, -2);
  assert.equal(conditionRollMod({ stat: 'cha' }, ['sis']).mod, 0, 'ikna sisten etkilenmez');
  assert.deepEqual(rollConditionKinds({ stat: 'cha', contested: true }), []);
  assert.deepEqual(rollConditionKinds({ stat: 'ctrl', kind: 'breaking' }), []);
  assert.deepEqual(conditionRollMod(shot, undefined), { mod: 0, sources: [] });
});

test('yürüme bütçesi: gizlilikte ve açık tehlike sayacında tur başına 20 m; GM değiştirebilir', () => {
  const tm = { tokens: [] };
  assert.equal(exploreBudgetM({}), null);
  assert.equal(exploreBudgetM({ tacticalMap: tm }), null, 'sakin sahne sınırsız');
  assert.equal(exploreBudgetM({ tacticalMap: { ...tm, stealth: true } }), EXPLORE_TENSE_BUDGET_M);
  assert.equal(exploreBudgetM({ tacticalMap: tm, clocks: [{ kind: 'danger', filled: 2, segments: 6 }] }), 20);
  assert.equal(exploreBudgetM({ tacticalMap: { ...tm, exploreBudgetM: 30 } }), 30);
  assert.equal(exploreBudgetM({ tacticalMap: { ...tm, stealth: true, exploreBudgetM: false } }), null, 'false hep sınırsız');
  const st = { turnNumber: 4, tacticalMap: { ...tm, stealth: true }, exploreMoves: [{ playerId: 'p1', turn: 4, distanceM: 12.5 }, { playerId: 'p1', turn: 3, distanceM: 99 }] };
  assert.equal(exploreRemainingM(st, 'p1'), 7.5);
  assert.equal(exploreRemainingM(st, 'p2'), 20);
  assert.equal(exploreRemainingM({ tacticalMap: tm }, 'p1'), null);

});

test('yürüme bütçesi köprüde: uzun yürüyüş 20 m\'de kesilir, hak bitince reddedilir', () => {
  const state = baseState({
    phase: 'playing',
    turnNumber: 2,
    players: { p1: makePlayer('p1', 'Bora') },
    tacticalMap: { title: 'Depo', stealth: true, props: [], tokens: [{ id: 'p1', label: 'Bora', side: 'player', x: 20, y: 30 }] }
  });
  const r = applyExploreMove(state, 'p1', { x: 90, y: 30 });
  assert.equal(r.ok, true);
  assert.ok(Math.abs(r.move.distanceM - 20) < 0.6, `20 m civarı yürür (${r.move.distanceM})`);
  assert.match(state.exploreMoves[0].endsAt, /20 m yürüme hakkı bitti/);
  const again = applyExploreMove(state, 'p1', { x: 30, y: 40 });
  assert.equal(again.ok, false);
  assert.match(again.error, /yürüme hakkın bitti \(20 m\)/);

  applyTacticalMapPatch(state, { exploreBudgetM: 500 });
  assert.equal(state.tacticalMap.exploreBudgetM, 200, 'GM bütçesi 5–200 m');
  applyTacticalMapPatch(state, { exploreBudgetM: false });
  assert.equal(state.tacticalMap.exploreBudgetM, false);
  applyTacticalMapPatch(state, { exploreBudgetM: null });
  assert.equal(state.tacticalMap.exploreBudgetM, undefined);
});

test('çözülmeden kaldırılan tehlike sayacı bulunur; aynı cevapta dolan sayılmaz', () => {
  const before = [
    { id: 'tower', label: 'Kule Penceresi', kind: 'danger', filled: 5, segments: 6, completedTurn: null },
    { id: 'alarm', label: 'Alarm', kind: 'danger', filled: 3, segments: 4, completedTurn: null },
    { id: 'gate', label: 'Kapı', kind: 'danger', filled: 1, segments: 4, completedTurn: null },
    { id: 'plan', label: 'Plan', kind: 'progress', filled: 1, segments: 4 },
    { id: 'done', label: 'Bitti', kind: 'danger', filled: 4, segments: 4, completedTurn: 3 }
  ];
  const dropped = droppedDangerClocks(before, { tick: { alarm: 1 }, set: { gate: 4 }, remove: ['tower', 'alarm', 'gate', 'plan', 'done'] }, []);
  assert.deepEqual(dropped, [{ id: 'tower', label: 'Kule Penceresi', filled: 5, segments: 6 }]);
  assert.deepEqual(droppedDangerClocks(before, {}, before), []);
  assert.deepEqual(droppedDangerClocks(null, null, null), []);
});

test('tek stata yığılan zarlar: hangi hamlede hangi stat örnekli uyarı', () => {
  const state = { turnNumber: 9 };
  for (let i = 0; i < 10; i++) recordRoll(state, { dc: [10, 13, 16, 18][i % 4], success: i % 3 !== 0, stat: i < 8 ? 'agi' : 'int' });
  const h = balanceHint(state, 9);
  assert.equal(h.level, 'mono_stat');
  assert.equal(h.topStat, 'agi');
  assert.equal(h.topStatShare, 80);
  assert.match(h.hint, /%80'i ÇEVİKLİK/);
  assert.match(h.hint, /KONTROL/);

  const both = { turnNumber: 9 };
  for (let i = 0; i < 10; i++) recordRoll(both, { dc: 13, success: true, stat: 'agi' });
  const h2 = balanceHint(both, 9);
  assert.equal(h2.level, 'easy', 'asıl uyarı önce gelir');
  assert.match(h2.hint, /fazla rahat.*ÇEVİKLİK/s, 'tek stat notu yanına eklenir');
});

test('teşhis kaydı: köprünün hata metni temizlenip yazılır, host kaydında yazılmaz', () => {
  assert.equal(cleanDiagnosticError('Krokide yalnız Oyuncu Turu sırasında yürüyebilirsin.'), 'Krokide yalnız Oyuncu Turu sırasında yürüyebilirsin.');
  assert.equal(cleanDiagnosticError('Unexpected token \'x\', "{gizli gövde}" is not valid JSON'), 'Unexpected token …, … is not valid JSON');
  assert.equal(cleanDiagnosticError('ENOENT C:\\Users\\x\\a.json'), 'ENOENT <yol>');
  assert.equal(cleanDiagnosticError('bak https://x.y/z?token=1 ve 0123456789abcdef0123'), 'bak <adres> ve <gizli>');
  assert.equal(cleanDiagnosticError("Ali'nin envanterinde yok"), "Ali'nin envanterinde yok", 'kesme işareti kalır');
  assert.equal(cleanDiagnosticError('   '), null);
  assert.equal(cleanDiagnosticError(42), null);
  const at = new Date().toISOString();
  assert.equal(normalizeDiagnosticEvent({ source: 'bridge', event: 'api_response', at, status: 409, error: 'Zaten atıldı.' }).error, 'Zaten atıldı.');
  assert.equal(normalizeDiagnosticEvent({ source: 'bridge', event: 'api_response', at, status: 200, error: 'x' }).error, undefined);
  assert.equal(normalizeDiagnosticEvent({ source: 'host', event: 'api_response', at, status: 409, error: 'x' }).error, undefined);
});

test('köprü: sis ateşe −2 işler ve akışta görünür; koşul yeni sahneye sessizce taşınmaz; sayaç ve teşhis notları', async () => {
  const ali = makePlayer('p_ali', 'Ali', { stats: NEUTRAL, inventory: [GEAR.ak47()] });
  const b = await startTable([ali], {
    dice: [15],
    extra: { clocks: [{ id: 'tower', label: 'Kule Penceresi', kind: 'danger', segments: 6, filled: 5, completedTurn: null }] }
  });
  try {
    let st = await b.gmReply({
      turnNumber: 2,
      scenePatch: { title: 'Sisli Liman', coverAvailable: 'half', conditions: ['sisli', 'asit'] },
      pendingRolls: [{ id: 'r1', playerId: 'p_ali', stat: 'agi', weaponId: 'ak47', dc: 13, reason: 'Nöbetçiye ateş' }]
    });
    assert.deepEqual(st.scene.conditions, ['sis']);
    let notes = b.latestInbox().gmNotes.map((n) => n.text);
    assert.ok(notes.some((n) => /asit tanınmadı/.test(n)));
    assert.ok(notes.some((n) => /Sahne "Sisli Liman" oldu ama tehlike sayacı açık: Kule Penceresi 5\/6/.test(n)));

    const r = await b.roll('r1', 'p_ali', st.players);
    assert.equal(r.json.roll.conditionMod, -2);
    assert.deepEqual(r.json.roll.conditionSources, ['🌫️ Sis −2']);
    assert.equal(r.json.roll.total, 15 + r.json.roll.bonus - 2 + (r.json.roll.coverMod || 0));
    assert.ok(r.json.state.feed.some((e) => /−2 ortam|-2 ortam/.test(e.text) && /\[Ortam: 🌫️ Sis −2\]/.test(e.text)));

    st = await b.gmReply({ turnNumber: 3, scenePatch: { title: 'Depo İçi', coverAvailable: 'full' }, clockPatch: { remove: ['tower'] } });
    assert.deepEqual(st.scene.conditions, ['sis'], 'GM yazmazsa koşul sürer');
    notes = gmNotes(b);
    assert.ok(notes.some((n) => /önceki sahnenin koşullarını sürdürüyor: Sis/.test(n)));
    assert.ok(notes.some((n) => /"Kule Penceresi" tehlike sayacı 5\/6 doluyken çözülmeden kaldırıldı/.test(n)));
    st = await b.gmReply({ turnNumber: 4, scenePatch: { conditions: [] } });
    assert.equal(st.scene.conditions, undefined, '[] temizler');

    // 409 cevabının hata metni teşhis günlüğüne düşer
    const bad = await b.post('/api/turn', { eventType: 'roll_decision', rollId: 'yok', playerId: 'p_ali', push: true, players: st.players });
    assert.equal(bad.status, 409);
    const log = fs.readFileSync(path.join(b.dir, 'logs', 'host_diagnostics.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.ok(log.some((e) => e.status === 409 && e.error === 'Bu zarda bekleyen bir kıl payı kararı yok.'), JSON.stringify(log.slice(-3)));
  } finally {
    await b.stop();
  }
});
