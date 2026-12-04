import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startBridge, baseState, makePlayer } from './helpers.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');

describe('v4.24 Masa Geneli Kritik Zar (Doğal 20 / Doğal 1) & Kişisel Saha Notlarım', () => {
  test('Köprü E2E: Doğal 20 ve Doğal 1 atıldığında state.lastCritRoll set edilir, normal zar set etmez', async () => {
    const p1 = makePlayer('p_ali', 'Ali', { stats: { str: 10, agi: 12, end: 10, int: 10, cha: 10, ctrl: 10 } });
    const p2 = makePlayer('p_ayse', 'Ayşe', { stats: { str: 10, agi: 10, end: 10, int: 12, cha: 10, ctrl: 10 } });
    const b = await startBridge({
      dice: [14, 20, 1],
      state: baseState({
        turnNumber: 2,
        phase: 'awaiting_roll',
        players: { p_ali: p1, p_ayse: p2 },
        pendingRolls: [
          { id: 'r_norm', playerId: 'p_ali', playerName: 'Ali', stat: 'agi', statLabel: 'ÇEVİKLİK', dc: 12, reason: 'Normal hamle', resolved: false, result: null },
          { id: 'r_nat20', playerId: 'p_ali', playerName: 'Ali', stat: 'agi', statLabel: 'ÇEVİKLİK', dc: 15, reason: 'Kritik atış', resolved: false, result: null },
          { id: 'r_nat1', playerId: 'p_ayse', playerName: 'Ayşe', stat: 'int', statLabel: 'ZEKÂ', dc: 14, reason: 'Kabloyu kesme', resolved: false, result: null }
        ]
      })
    });
    try {
      const r1 = await b.roll('r_norm', 'p_ali');
      assert.equal(r1.status, 200);
      assert.equal(r1.json.state.lastCritRoll ?? null, null, 'normal zar lastCritRoll üretmemeli');

      const r2 = await b.roll('r_nat20', 'p_ali');
      assert.equal(r2.status, 200);
      assert.equal(r2.json.state.lastCritRoll?.natural, 20);
      assert.equal(r2.json.state.lastCritRoll?.playerId, 'p_ali');
      assert.equal(r2.json.state.lastCritRoll?.statLabel, 'ÇEVİKLİK');
      const nat20Id = r2.json.state.lastCritRoll.id;
      assert.ok(nat20Id);

      const r3 = await b.roll('r_nat1', 'p_ayse');
      assert.equal(r3.status, 200);
      assert.equal(r3.json.state.lastCritRoll?.natural, 1);
      assert.equal(r3.json.state.lastCritRoll?.playerId, 'p_ayse');
      assert.notEqual(r3.json.state.lastCritRoll?.id, nat20Id);
    } finally {
      await b.stop();
    }
  });

  test('UI kablolaması: critRollOverlay, playCritBurst ve localStorage Kişisel Saha Notlarım mevcut', () => {
    const html = fs.readFileSync(path.join(ROOT, 'docs/index.html'), 'utf8');
    const audio = fs.readFileSync(path.join(ROOT, 'docs/audio.js'), 'utf8');
    const render = fs.readFileSync(path.join(ROOT, 'docs/render.js'), 'utf8');
    const session = fs.readFileSync(path.join(ROOT, 'docs/session.js'), 'utf8');
    const panels = fs.readFileSync(path.join(ROOT, 'docs/panels.js'), 'utf8');
    const events = fs.readFileSync(path.join(ROOT, 'docs/events.js'), 'utf8');

    assert.ok(html.includes('id="critRollOverlay"'));
    assert.ok(html.includes('id="personalFieldNotes"'));
    assert.ok(html.includes('id="codexContent"'));
    assert.ok(audio.includes('playCritBurst('));
    assert.ok(render.includes('export function triggerCritRollOverlay('));
    // v4.52: kritik zarın "yeni mi" kararı client-rules.js'te (davranışı tests/client-rules.test.mjs sınar)
    const clientRules = fs.readFileSync(path.join(ROOT, 'docs/client-rules.js'), 'utf8');
    assert.ok(clientRules.includes('newState?.lastCritRoll'));
    assert.ok(session.includes('triggerCritRollOverlay(oneShots.fire.crit)'));
    assert.ok(panels.includes('FIELD_NOTES_STORAGE_KEY'));
    assert.ok(panels.includes("$('codexContent')"), 'renderCodex not kutusunu ezmemeli');
    assert.ok(events.includes('savePersonalFieldNotes('));
  });
});
