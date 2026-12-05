// v4.65: Destek yakınlığı (~10 m) ve "Takım" desteği (4 Aralık incelemesi 22).
// 4 Aralık: 27 zara 13 destek; destek kime gerekeceği bilinmeden, krokinin öbür ucundan da veriliyordu.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ASSIST_RANGE_M, ASSIST_TEAM, assistBonusFor, assistReach, bindTeamAssists, cleanAssistTarget } from '../docs/assist.js';
import { makePlayer, startTable } from './helpers.mjs';

const tokens = (pos) => ({ tacticalMap: { title: 'Avlu', props: [], tokens: Object.entries(pos).map(([id, [x, y]]) => ({ id, side: 'player', x, y })) } });

test('Takım seçeneği: en az bir canlı arkadaş varsa geçerli', () => {
  const players = { a: { id: 'a' }, b: { id: 'b' }, c: { id: 'c', alive: false } };
  assert.equal(cleanAssistTarget('team', 'a', players), ASSIST_TEAM);
  assert.equal(cleanAssistTarget('team', 'a', { a: { id: 'a' }, c: { id: 'c', alive: false } }), null, 'tek başına takım olmaz');
  assert.equal(cleanAssistTarget('b', 'a', players), 'b');
  assert.equal(cleanAssistTarget('c', 'a', players), null, 'ölüye destek yok');
  assert.equal(cleanAssistTarget('a', 'a', players), null);
});

test('yakınlık: 10 m (20 birim) içinde ulaşır; kroki ya da jeton yoksa sınır yok', () => {
  const st = tokens({ a: [10, 10], b: [30, 10], c: [41, 10] });
  assert.deepEqual(assistReach(st, 'a', 'b'), { distM: 10, inRange: true });
  assert.deepEqual(assistReach(st, 'a', 'c'), { distM: 16, inRange: false });
  assert.deepEqual(assistReach(st, 'a', 'zz'), { distM: null, inRange: true });
  assert.deepEqual(assistReach({}, 'a', 'b'), { distM: null, inRange: true });
  assert.equal(ASSIST_RANGE_M, 10);
});

test('takım desteği: desteği olmayan yakın arkadaşın zarına bağlanır; kendi zarı, uzak, çekişme ve kırılma sayılmaz', () => {
  const state = {
    ...tokens({ a: [10, 10], b: [14, 10], c: [16, 10], far: [70, 10] }),
    players: { a: { id: 'a', name: 'Ada' }, b: { id: 'b', name: 'Bora' }, c: { id: 'c', name: 'Cem' }, far: { id: 'far', name: 'Uzak' } },
    squadEffects: [
      { kind: 'assist', targetPlayerId: 'b', byPlayerId: 'c', by: 'Cem' },
      { kind: 'assist', team: true, targetPlayerId: null, byPlayerId: 'a', by: 'Ada', source: 'Destek (Ada)' }
    ],
    pendingRolls: [
      { id: 'r_self', playerId: 'a', dc: 12 },
      { id: 'r_far', playerId: 'far', dc: 12 },
      { id: 'r_contest', playerId: 'c', contested: true },
      { id: 'r_b', playerId: 'b', dc: 12 },
      { id: 'r_c', playerId: 'c', dc: 14 }
    ]
  };
  assert.deepEqual(bindTeamAssists(state), [{ by: 'Ada', targetName: 'Cem', rollId: 'r_c' }], 'Bora zaten destekli → Cem');
  const team = state.squadEffects[1];
  assert.equal(team.targetPlayerId, 'c');
  assert.equal(team.forRollId, 'r_c');
  assert.deepEqual(bindTeamAssists(state), [], 'bir kez bağlanır');
  assert.equal(assistBonusFor({ id: 'r_c' }, { id: 'c' }, state.squadEffects).bonus, 2);
  assert.equal(assistBonusFor({ id: 'r_c2' }, { id: 'c' }, state.squadEffects).bonus, 0, 'takım desteği yalnız bağlandığı zara');
  assert.equal(assistBonusFor({ id: 'r_b' }, { id: 'b' }, state.squadEffects).bonus, 2, 'kişiye destek eskisi gibi');

  const lonely = { ...tokens({ a: [10, 10], far: [70, 10] }), players: state.players, squadEffects: [{ kind: 'assist', team: true, byPlayerId: 'a' }], pendingRolls: [{ id: 'x', playerId: 'far' }] };
  assert.deepEqual(bindTeamAssists(lonely), [], 'yakında zarı olan yoksa bağlanmaz');
  assert.equal(lonely.squadEffects[0].targetPlayerId, undefined);
});

test('köprü: uzaktaki arkadaşa destek düşer; takım desteği GM zar isteyince bağlanır, zara +2 ve bedel', async () => {
  const b = await startTable([makePlayer('p_ali', 'Ali'), makePlayer('p_ayse', 'Ayşe'), makePlayer('p_can', 'Can')], {
    dice: [10],
    extra: {
      ...tokens({ p_ali: [20, 20], p_ayse: [26, 20], p_can: [80, 20] }),
      clocks: [{ id: 'alarm', label: 'Alarm', kind: 'danger', segments: 4, filled: 1, completedTurn: null }]
    }
  });
  try {
    const t = await b.post('/api/turn', { eventType: 'player_turn', actions: [
      { playerId: 'p_ali', playerName: 'Ali', assistTarget: 'team', text: 'Arkanızdayım.' },
      { playerId: 'p_can', playerName: 'Can', assistTarget: 'p_ayse', text: 'Ayşe’yi koruyorum.' },
      { playerId: 'p_ayse', playerName: 'Ayşe', text: 'Kilidi açıyorum.' }
    ] });
    assert.equal(t.status, 200);
    const sent = b.latestInbox();
    assert.equal(sent.actions.find((a) => a.playerId === 'p_ali').assistTargetName, 'Takım');
    assert.equal(sent.actions.find((a) => a.playerId === 'p_can').assistTarget, undefined, 'Can 27 m uzakta');
    const afterTurn = await b.state();
    assert.ok(afterTurn.feed.some((e) => e.speaker === 'DESTEK ULAŞMADI' && /Can.*Ayşe.*~27 m/.test(e.text)));
    assert.equal(afterTurn.squadEffects.filter((e) => e.kind === 'assist').length, 1);

    const st = await b.gmReply({
      turnNumber: 2,
      phase: 'awaiting_roll',
      feedEntries: [{ type: 'narration', text: 'Kilit tıklıyor.' }],
      pendingRolls: [{ id: 'r1', playerId: 'p_ayse', stat: 'agi', statLabel: 'ÇEVİKLİK', dc: 12, reason: 'Kilit' }]
    });
    const team = st.squadEffects.find((e) => e.team);
    assert.equal(team.targetPlayerId, 'p_ayse');
    assert.equal(team.forRollId, 'r1');
    assert.ok(st.feed.some((e) => e.speaker === 'DESTEK' && /Ali.*Ayşe/.test(e.text)));
    const r = await b.roll('r1', 'p_ayse');
    assert.equal(r.status, 200);
    assert.equal(r.json.roll.assistBonus, 2);
    assert.equal(r.json.state.players.p_ali.stress, 1, 'gergin sahnede takım desteği de +1 stres');
  } finally {
    await b.stop();
  }
});
