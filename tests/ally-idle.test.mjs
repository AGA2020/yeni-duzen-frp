// v4.89: 6 Aralık tren baskınında Kuzgun 13 raunt boyunca yalnız emir verdi; oyuncular "aşağıda bekliyor" dedi
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ALLY_IDLE_ROUNDS, allyNarrated, allyShortName, trackIdleAllies, trackedAllies, withoutQuotes } from '../bridge/server/ally-idle.mjs';
import { makePlayer, startTable } from './helpers.mjs';

const kuzgun = { id: 'kuzgun_suna', label: 'Kuzgun (Köprü Altı)', side: 'ally', x: 50, y: 52 };
const map = { tokens: [kuzgun, { id: 'partizan_1', label: 'Partizan', side: 'ally' }, { id: 'p1', label: 'Rüzgar', side: 'player' }, { id: 'rail_heavy', label: 'Komando', side: 'enemy' }] };
const codex = [{ id: 'kuzgun_suna', name: 'Kuzgun (Anadolu Dağ Hattı)' }];
const narr = (text) => ({ type: 'narration', text });
// Tur 44'ün Kuzgun repliği: yalnız emir
const ordersOnly = { feedEntries: [{ type: 'npc', speaker: 'Kuzgun (Anadolu Dağ Hattı)', text: 'Doğukan şu kırmızı vagon kesiciyi elle indir!' }] };

test('yalnız kodekste kayıtlı, ayakta, görünür müttefikler izlenir', () => {
  assert.deepEqual(trackedAllies(map, codex).map((t) => t.id), ['kuzgun_suna']);
  assert.deepEqual(trackedAllies({ tokens: [{ ...kuzgun, id: 'kz_2' }] }, codex).map((t) => t.id), ['kz_2'], 'kısa ad kodeks adında geçer');
  assert.deepEqual(trackedAllies({ tokens: [{ ...kuzgun, alive: false }, { ...kuzgun, id: 'x', hidden: true }] }, codex), []);
  assert.equal(allyShortName(kuzgun), 'Kuzgun');
});

test('anlatıda adı geçen müttefik iş yapmış sayılır; ona yapılan telsiz çağrısı sayılmaz', () => {
  assert.equal(allyNarrated(kuzgun, { feedEntries: [narr('Kuzgun köprü ayağından bastırma ateşi açar.')] }), true);
  assert.equal(allyNarrated(kuzgun, { feedEntries: [narr('Rüzgar telsizden "Kuzgun, kuleden trene acil dur sinyali ver!" diye seslenir.')] }), false);
  assert.equal(allyNarrated(kuzgun, ordersOnly), false, 'NPC repliği eylem değildir');
  assert.equal(withoutQuotes('Kuzgun\'un peşine “dur” der'), 'Kuzgun\'un peşine   der');
});

test('2 raunt boşta kalan müttefiğe not; zar isteyen cevap raundu kapatmaz', () => {
  const active = { active: true };
  let before = { active: true };
  const step = (reply) => {
    const r = trackIdleAllies({ before, after: active, reply, tacticalMap: map, codexNpcs: codex });
    before = { active: true, allyIdle: r.carry };
    return r;
  };
  assert.equal(step({ ...ordersOnly, pendingRolls: [{ id: 'r' }] }).notes.length, 0, 'zar isteği: raunt sürüyor');
  assert.equal(step(ordersOnly).notes.length, 0, '1. boş raunt');
  const second = step(ordersOnly);
  assert.equal(second.notes.length, 1, `${ALLY_IDLE_ROUNDS}. boş raunt`);
  assert.match(second.notes[0], /^Kuzgun 2 raunttur çatışmada kendisi bir şey yapmıyor/);
  assert.equal(before.allyIdle.kuzgun_suna.rounds, 0, 'not sonrası sayaç sıfırlanır');
  // Zar isteyen cevapta eylem anlatılırsa raunt sonunda sayılır
  step({ feedEntries: [narr('Kuzgun partizanlarıyla platforma ateş açar.')], pendingRolls: [{ id: 'r2' }] });
  assert.equal(step(ordersOnly).notes.length, 0);
  assert.equal(before.allyIdle.kuzgun_suna.rounds, 0);
});

test('çatışma dışında ve bitince izleme yok', () => {
  assert.deepEqual(trackIdleAllies({ before: null, after: null, reply: ordersOnly, tacticalMap: map, codexNpcs: codex }), { carry: null, notes: [] });
  assert.deepEqual(trackIdleAllies({ before: { active: true, allyIdle: { kuzgun_suna: { rounds: 1 } } }, after: { active: false }, reply: ordersOnly, tacticalMap: map, codexNpcs: codex }), { carry: null, notes: [] });
  assert.equal(trackIdleAllies({ before: null, after: { active: true }, reply: ordersOnly, tacticalMap: { tokens: [] }, codexNpcs: codex }).carry, null);
});

test('köprü: boşta kalan müttefik için GM notu yazar', async () => {
  const b = await startTable([makePlayer('p1', 'Rüzgar')], {
    extra: {
      codex: { npcs: [{ id: 'kuzgun_suna', name: 'Kuzgun (Anadolu Dağ Hattı)' }], intel: [] },
      tacticalMap: { title: 'Köprü', props: [], zones: [], tokens: [{ ...kuzgun }, { id: 'p1', label: 'Rüzgar', side: 'player', x: 40, y: 40 }, { id: 'rail_heavy', label: 'Komando', side: 'enemy', x: 60, y: 20 }] }
    }
  });
  try {
    const enemies = [{ id: 'rail_heavy', name: 'Ağır Zırhlı Komando', hp: 12, maxHp: 12 }];
    let state = await b.gmReply({ turnNumber: 2, combatPatch: { active: true, enemies }, ...ordersOnly });
    assert.equal(state.combat.allyIdle.kuzgun_suna.rounds, 1);
    state = await b.gmReply({ turnNumber: 3, ...ordersOnly });
    const notes = JSON.parse(fs.readFileSync(path.join(b.dir, 'logs', 'gm_notes.json'), 'utf8')).map((n) => n.text).join('\n');
    assert.match(notes, /Kuzgun 2 raunttur çatışmada kendisi bir şey yapmıyor/);
  } finally {
    await b.stop();
  }
});
