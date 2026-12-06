// v4.91: 6 Aralık oyununda dost bir NPC 29 tur hiç anılmadı (son görüldüğü istasyonda kaldı mı, ekiple mi
// geldi belirsizdi). Köprü son görülmeyi izler, uzun süre görünmeyen dost NPC için GM'e not düşer,
// oyuncu dosyasında "📍 Son görülme" gösterir; gizli kart id'si kodeksten farklıysa adıyla bağlar.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FORGOTTEN_TURNS, aliasNote, backfillNpcSeen, bindCardsToCodex, forgottenNote, forgottenNpcs,
  markNpcsSeen, namesNpc, npcNameWords, npcsPresentIn
} from '../bridge/npc-presence.mjs';
import { npcSeenInfo } from '../docs/items.js';
import { makePlayer, startTable } from './helpers.mjs';

const npcs = () => [
  { id: 'elena', name: 'Komutan Elena Varga', trust: 2 },
  { id: 'ravi', name: 'Ravi', trust: 1 },
  { id: 'kael', name: 'Subay Kael', trust: 1 }
];

test('ad eşleme: unvan sayılmaz, ek serbest, kelime ortası eşleşmez', () => {
  assert.deepEqual(npcNameWords({ name: 'Komutan Elena Varga' }), ['elena', 'varga']);
  assert.deepEqual(npcNameWords({ id: 'kuzgun_suna', name: '' }), ['kuzgun', 'suna']);
  assert.equal(namesNpc("Elena'yı telsizde duydular.", { name: 'Komutan Elena Varga' }), true);
  assert.equal(namesNpc('Kelenaz geçidi', { name: 'Elena' }), false);
});

test('sahnede kim var: konuşan sayılır, replik içinde anılan sayılmaz', () => {
  const list = npcs();
  const ids = (e) => npcsPresentIn(e, list).map((n) => n.id);
  assert.deepEqual(ids({ type: 'npc', npcId: 'ravi', speaker: 'Ravi', text: 'Hadi.' }), ['ravi']);
  assert.deepEqual(ids({ type: 'npc', speaker: 'Subay Kael', text: '"Elena bekliyor" dedi.' }), ['kael']);
  assert.deepEqual(ids({ type: 'narration', text: 'Kael fısıldar: "Ravi\'den aldığınız verici çalışıyor."' }), ['kael']);
  assert.deepEqual(ids({ type: 'narration', text: 'Elena haritayı açar.' }), ['elena']);
  assert.deepEqual(ids({ type: 'system', text: 'Elena' }), []);
});

test('markNpcsSeen ve hikâye kitabından bir kez doldurma', () => {
  const state = { turnNumber: 7, scene: { title: 'İstasyon 9' }, codex: { npcs: npcs() } };
  assert.deepEqual(markNpcsSeen(state, [{ type: 'narration', text: 'Ravi kapıyı tutar.' }]), ['ravi']);
  const ravi = state.codex.npcs.find((n) => n.id === 'ravi');
  assert.equal(ravi.seenTurn, 7);
  assert.equal(ravi.seenAt, 'İstasyon 9');

  const story = [
    { kind: 'scene', title: 'Depo', turn: 2 },
    { kind: 'narration', turn: 3, text: 'Elena içeri girer.' },
    { kind: 'scene', title: 'Köprü', turn: 5 },
    { kind: 'npc', turn: 6, speaker: 'Subay Kael', text: 'Durun.' },
    { kind: 'npc', turn: 9, speaker: 'Ravi', text: 'Geç kalmadım.' }
  ];
  const filled = backfillNpcSeen(state, story).sort();
  assert.deepEqual(filled, ['elena', 'kael'], 'yalnız seenTurn\'ü olmayanlar doldurulur');
  const by = Object.fromEntries(state.codex.npcs.map((n) => [n.id, n]));
  assert.deepEqual([by.elena.seenTurn, by.elena.seenAt], [3, 'Depo']);
  assert.deepEqual([by.kael.seenTurn, by.kael.seenAt], [6, 'Köprü']);
  assert.equal(by.ravi.seenTurn, 7, 'seenTurn yazılmış NPC ezilmez');
});

test('unutulan dost NPC: eşik, ölü/düşman ayrımı, GM yer yazınca susar, tekrar aralığı', () => {
  const state = {
    codex: {
      npcs: [
        { id: 'lukas', name: 'Lukas', trust: 1, seenTurn: 15, seenAt: 'İstasyon 9', status: 'Serbest' },
        { id: 'yakin', name: 'Yakın', trust: 2, seenTurn: 40 },
        { id: 'olu', name: 'Ölü', trust: 2, seenTurn: 5, status: 'Öldü · köprüde' },
        { id: 'dusman', name: 'Düşman', trust: -1, seenTurn: 5 },
        { id: 'yazildi', name: 'Yazıldı', trust: 1, seenTurn: 10, statusTurn: 12 }
      ]
    }
  };
  const first = forgottenNpcs(state, 44);
  assert.deepEqual(first.map((n) => n.id), ['lukas']);
  assert.equal(first[0].silentTurns, 29);
  const note = forgottenNote(first);
  assert.match(note, /Lukas 29 turdur yok \(son: Tur 15 · İstasyon 9; dosyada "Serbest"\)/);
  assert.match(note, /codexAdd\.npcs\[\]\.status/);
  assert.equal(forgottenNote([]), null);

  assert.deepEqual(forgottenNpcs(state, 45), [], 'aynı NPC hemen tekrar not edilmez');
  // 10 tur sonra Lukas yeniden, Tur 40'ta görülen de artık 14 turdur yok
  assert.deepEqual(forgottenNpcs(state, 44 + FORGOTTEN_TURNS).map((n) => n.id), ['lukas', 'yakin']);
  assert.ok(!('npcPresence' in state) || state.npcPresence.notedTurn.lukas === 44 + FORGOTTEN_TURNS);

  state.codex.npcs[0].statusTurn = 60;
  assert.deepEqual(forgottenNpcs(state, 80).map((n) => n.id), ['yakin'], 'GM yerini yazınca Lukas susar');
});

test('gizli kart id\'si kodekste yoksa adıyla bağlanır; ilişkiler çevrilir; not bir kez', () => {
  const codex = [{ id: 'lukas_hq', name: 'Lukas' }, { id: 'maya', name: 'Maya' }, { id: 'solberg', name: 'Chairman Henrik Solberg' }];
  const secret = [
    { id: 'lukas_mole', name: 'Lukas' },
    { id: 'maya', name: 'Maya' },
    { id: 'chairman_solberg', name: 'Henrik Solberg' },
    { id: 'yabanci', name: 'Hiç Görülmemiş' }
  ];
  const cards = {
    lukas_mole: { want: 'x', relations: [{ to: 'maya', kind: 'kardeş' }] },
    maya: { want: 'y', relations: [{ to: 'lukas_mole', kind: 'kardeş' }] },
    yabanci: { want: 'z' }
  };
  const { cards: bound, aliases } = bindCardsToCodex(cards, secret, codex);
  assert.deepEqual(Object.keys(bound).sort(), ['lukas_hq', 'maya']);
  assert.deepEqual(bound.maya.relations, [{ to: 'lukas_hq', kind: 'kardeş' }]);
  assert.deepEqual(aliases.map((a) => `${a.from}>${a.to}`).sort(), ['chairman_solberg>solberg', 'lukas_mole>lukas_hq']);

  const state = {};
  assert.match(aliasNote(state, aliases), /"lukas_mole" → "lukas_hq" \(Lukas\)/);
  assert.equal(aliasNote(state, aliases), null, 'aynı eşleme bir daha not edilmez');
});

test('oyuncu dosyası: son görülme satırı', () => {
  assert.equal(npcSeenInfo({ seenTurn: 44 }, 44), null, 'sahnedeyken gösterilmez');
  assert.equal(npcSeenInfo({}, 44), null);
  const info = npcSeenInfo({ seenTurn: 15, seenAt: 'İstasyon 9', status: 'Serbest' }, 44);
  assert.equal(info.text, '📍 Son görülme: Tur 15 · İstasyon 9');
  assert.equal(info.stale, true);
  assert.match(info.tip, /29 tur önce/);
  assert.equal(npcSeenInfo({ seenTurn: 40 }, 44).stale, false);
});

test('köprü: anlatı son görülmeyi yazar, GM alanları ezemez, unutulan NPC notu pakete girer', async () => {
  const b = await startTable([makePlayer('p1', 'Ali')], {
    extra: { turnNumber: 30, codex: { npcs: [{ id: 'lukas', name: 'Lukas', trust: 1, seenTurn: 15, seenAt: 'İstasyon 9' }, { id: 'ravi', name: 'Ravi', trust: 1 }], intel: [], fallen: [] } }
  });
  try {
    let state = await b.gmReply({
      turnNumber: 30,
      scenePatch: { title: 'Yayla Sığınağı', coverAvailable: 'half' },
      feedEntries: [{ type: 'narration', text: 'Ravi ateşi harlar.' }],
      codexAdd: { npcs: [{ id: 'ravi', name: 'Ravi', seenTurn: 1, statusTurn: 999 }] }
    });
    const ravi = state.codex.npcs.find((n) => n.id === 'ravi');
    assert.equal(ravi.seenTurn, state.turnNumber, 'anlatıda anılan NPC görüldü sayılır');
    assert.equal(ravi.seenAt, 'Yayla Sığınağı');
    assert.equal(ravi.statusTurn, undefined, 'GM köprü alanını yazamaz');
    assert.equal('npcPresence' in state, false, 'köprü hafızası tarayıcıya gitmez');

    await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p1', playerName: 'Ali', text: 'Etrafa bakıyorum.' }] });
    const notes = (b.latestInbox().gmNotes || []).map((n) => n.text).join('\n');
    assert.match(notes, /Lukas \d+ turdur yok \(son: Tur 15 · İstasyon 9\)/);
    assert.doesNotMatch(notes, /Ravi \d+ turdur/);

    state = await b.gmReply({ turnNumber: state.turnNumber + 1, codexAdd: { npcs: [{ id: 'lukas', name: 'Lukas', status: 'İstasyon 9\'da kaldı · telsizde' }] } });
    const lukas = state.codex.npcs.find((n) => n.id === 'lukas');
    assert.equal(lukas.statusTurn, state.turnNumber, 'durum değişince köprü statusTurn yazar');
    assert.equal(b.diskState().codex.npcs.find((n) => n.id === 'lukas').statusTurn, state.turnNumber);
  } finally {
    await b.stop();
  }
});
