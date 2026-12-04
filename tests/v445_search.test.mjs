// v4.45 — Arama ve vazgeçme: şüphelenen düşman vardığı yerde SEARCH_TURNS tur bakınır, kimseyi görmezse
// rotasına ya da ilk yerine (post) döner. Bakınırken konisine giren oyuncuya zar atılır.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { SEARCH_TURNS, advancePatrols } from '../bridge/server/patrol.mjs';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

const guardTok = (extra = {}) => ({ id: 'guard', label: 'Nöbetçi', side: 'enemy', x: 90, y: 30, facing: 180, cone: 20, ...extra });

function scene({ stealth = false, p1 = { x: 10, y: 10 }, guard = {}, props = [] } = {}) {
  const stats = { str: 12, agi: 12, end: 12, int: 12, cha: 10, ctrl: 12 };
  return baseState({
    phase: 'playing',
    turnNumber: 4,
    players: { p1: makePlayer('p1', 'Bora', { archetypeId: 'veteran', stats, hp: 12, maxHp: 12, willpower: 10 }) },
    tacticalMap: { title: 'Avlu', stealth, props, zones: [], tokens: [{ id: 'p1', label: 'Bora', side: 'player', ...p1 }, guardTok(guard)] }
  });
}
const guardOf = (st) => st.tacticalMap.tokens.find((t) => t.id === 'guard');
const step = (st) => {
  st.turnNumber += 1;
  return advancePatrols(st)[0];
};

describe('v4.45 arama ve vazgeçme', () => {
  test('rotasız nöbetçi: yürür, iki tur sağa sola bakınır, vazgeçip ilk yerine ve yönüne döner', () => {
    assert.equal(SEARCH_TURNS, 2);
    const s = scene({ guard: { alert: { x: 60, y: 30, by: 'Bora' } } });
    const kinds = [];
    const facings = [];
    for (let i = 0; i < 5; i += 1) {
      const ev = step(s);
      kinds.push(ev.kind);
      facings.push(guardOf(s).facing);
      if (i === 0) assert.deepEqual(guardOf(s).post, { x: 90, y: 30, facing: 180 }, 'ilk yeri hatırlanır');
    }
    assert.deepEqual(kinds, ['investigate', 'investigate', 'search', 'search', 'giveup']);
    assert.deepEqual(facings.slice(2, 4), [270, 90], 'önce sağına, sonra soluna bakar');
    const g = guardOf(s);
    assert.equal(g.alert, undefined, 'şüphe kalktı');
    assert.deepEqual([g.x, g.y, g.facing], [90, 30, 180], 'yerine ve eski yönüne döndü');
    assert.equal(g.post, undefined);
    assert.deepEqual(advancePatrols(s), [], 'yerinde, artık yürümez');
  });

  test('devriyeli nöbetçi vazgeçince rotasına döner; post tutulmaz', () => {
    const s = scene({ guard: { x: 64, y: 30, alert: { x: 60, y: 30, by: 'Bora' }, patrol: [{ x: 80, y: 10 }, { x: 80, y: 50 }], patrolNext: 1 } });
    assert.deepEqual([step(s).kind, step(s).kind], ['search', 'search']);
    const ev = step(s);
    assert.equal(ev.kind, 'giveup');
    assert.deepEqual(ev.to, { x: 80, y: 50 }, 'sıradaki durağa yürüdü');
    assert.equal(guardOf(s).post, undefined);
    assert.equal(step(s).kind, 'patrol');
  });

  test('duvar yolu kesiyorsa olduğu yerden arar, takılı kalmaz', () => {
    const wall = { id: 'w', label: 'Duvar', kind: 'wall', x: 75, y: 30, w: 4, h: 60 };
    const s = scene({ guard: { x: 80, alert: { x: 60, y: 30, by: 'Bora' } }, props: [wall] });
    const kinds = [];
    // v4.49: duvarın dibine kadar yürür (yol yok), sonra olduğu yerden arar
    for (let i = 0; i < 5; i += 1) kinds.push(step(s).kind);
    assert.ok(kinds.includes('search') && kinds.at(-1) === 'giveup', kinds.join(','));
    assert.ok(guardOf(s).x > 76, 'duvarın içinden geçmedi');
  });

  test('yeni şüphe (ses, fark etme) aramayı baştan başlatır', () => {
    const s = scene({ guard: { x: 64, alert: { x: 60, y: 30, by: 'Bora' } } });
    assert.equal(step(s).kind, 'search');
    guardOf(s).alert = { x: 40, y: 30, by: 'Bir taş', noise: true };
    assert.equal(step(s).kind, 'investigate');
    assert.deepEqual(guardOf(s).post, { x: 64, y: 30, facing: 180 }, 'şüphelendiği andaki yeri korunur');
  });
});

describe('v4.45 köprüde arama', () => {
  test('bakınırken konisine giren oyuncuya zar atılır; fark edilince arama yeniden başlar', async () => {
    // Nöbetçi (64,30) şüpheli noktada; ilk bakış sağına (270°, yukarı). Bora (64,20) o konide.
    const state = scene({ stealth: true, p1: { x: 64, y: 20 }, guard: { x: 64, alert: { x: 60, y: 30, by: 'Ses' } } });
    const b = await startBridge({ state, env: { YD_TEST_DICE: '1' } });
    try {
      await b.gmReply({ phase: 'playing', feedEntries: [{ type: 'narration', text: 'Nöbetçi durdu.' }] });
      const ev = b.diskState().patrolEvents.find((e) => e.id === 'guard');
      assert.equal(ev.kind, 'search');
      assert.deepEqual(ev.spotted, ['Bora']);
      const g = b.diskState().tacticalMap.tokens.find((t) => t.id === 'guard');
      assert.equal(g.alert.searched, undefined, 'yeni şüphe: arama baştan');
      assert.deepEqual([g.alert.x, g.alert.y, g.alert.by], [64, 20, 'Bora'], 'Bora gördüğü yere bakar');
    } finally {
      await b.stop();
    }
  });

  test('alert: false yerine döndürür; GM x/y yazarsa eski yer unutulur', async () => {
    const b = await startBridge({ state: scene({ guard: { alert: { x: 60, y: 30, by: 'Bora' } } }) });
    try {
      let st = await b.gmReply({ phase: 'playing', feedEntries: [{ type: 'narration', text: 'Nöbetçi yürüdü.' }] });
      assert.ok(guardOf(st).x < 90);
      st = await b.gmReply({ phase: 'playing', feedEntries: [{ type: 'narration', text: 'Omuz silkti.' }], tacticalMapPatch: { tokens: [{ id: 'guard', alert: false }] } });
      assert.equal(guardOf(st).alert, undefined);
      assert.deepEqual([guardOf(st).x, guardOf(st).facing], [90, 180], 'aynı cevapta yerine döndü');
      const b2 = await startBridge({ state: scene({ guard: { x: 70, alert: { x: 60, y: 30, by: 'Bora' }, post: { x: 90, y: 30 } } }) });
      try {
        const st2 = await b2.gmReply({ phase: 'playing', feedEntries: [{ type: 'narration', text: 'Kapıda kaldı.' }], tacticalMapPatch: { tokens: [{ id: 'guard', x: 72, y: 30, alert: false }] } });
        assert.equal(guardOf(st2).post, undefined);
        assert.equal(guardOf(st2).x, 72);
      } finally {
        await b2.stop();
      }
    } finally {
      await b.stop();
    }
  });
});
