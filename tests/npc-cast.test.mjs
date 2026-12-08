// v4.69: NPC zekâsı I (4 Aralık incelemesi 14): sahnedekiler, NPC kartı, tepki ipucu, ilişki iplikleri.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { THREAD_STALL, castAid, cleanCard, mentionsNpc, readNpcProfiles, updateSceneCast } from '../bridge/npc-cast.mjs';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

const MAYA = { id: 'maya', name: 'Maya' };
const LUKAS = { id: 'lukas', name: 'Lukas "Kurt" Brandt' };
const TARIK = { id: 'tarik', name: 'Tarık' };
const CARDS = {
  maya: { softensTo: 'dürüstlük', angeredBy: 'acımak', romance: 'yavaş' },
  lukas: { temperament: 'korumacı', relations: [{ to: 'maya', kind: 'abi', note: 'korumacı' }] }
};

test('NPC anılması: büyük/küçük harf, ı/i, ekler; kelime ortası sayılmaz', () => {
  assert.equal(mentionsNpc("MAYA'ya yaklaşıyorum", MAYA), true);
  assert.equal(mentionsNpc('Mayayı kenara çekiyorum', MAYA), true);
  assert.equal(mentionsNpc('tarik ile konuşuyorum', TARIK), true);
  assert.equal(mentionsNpc('TARIK nerede?', TARIK), true);
  assert.equal(mentionsNpc('Kurt’a bakıyorum', LUKAS), false, 'lakap değil ilk ad');
  assert.equal(mentionsNpc('Lukas susuyor', LUKAS), true);
  assert.equal(mentionsNpc('Kemaya gidiyoruz', MAYA), false);
  assert.equal(mentionsNpc('', MAYA), false);
});

test('kart temizliği ve npcs.json okuma', () => {
  assert.equal(cleanCard(null), null);
  assert.equal(cleanCard({ foo: 'x' }), null);
  const c = cleanCard({ want: '  kardeşini   kurtarmak ', fear: 'x'.repeat(300), relations: [{ to: 'maya', kind: 'abi' }, { to: 'x' }, { npcId: 'ali', type: 'borçlu', note: 'kumar' }] });
  assert.equal(c.want, 'kardeşini kurtarmak');
  assert.equal(c.fear.length, 160);
  assert.deepEqual(c.relations, [{ to: 'maya', kind: 'abi' }, { to: 'ali', kind: 'borçlu', note: 'kumar' }]);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yd-cards-'));
  const file = path.join(dir, 'npcs.json');
  fs.writeFileSync(file, JSON.stringify({ npcs: [{ id: 'maya', card: { want: 'kaçmak' } }, { id: 'kerim' }] }));
  assert.deepEqual(readNpcProfiles(file), {
    cards: { maya: { want: 'kaçmak' } }, list: [{ id: 'maya', name: '' }, { id: 'kerim', name: '' }]
  });
  assert.deepEqual(readNpcProfiles(path.join(dir, 'yok.json')), { cards: {}, list: [] });
  fs.writeFileSync(file, '{bozuk');
  assert.deepEqual(readNpcProfiles(file), { cards: {}, list: [] });
});

test('sahnedekiler: cast yazar, konuşan eklenir, mekân değişince sıfırlanır', () => {
  const state = { scene: { title: 'Depo' }, codex: { npcs: [MAYA, LUKAS, TARIK] } };
  assert.deepEqual(updateSceneCast(state, { scenePatch: { cast: ['Maya', 'lukas', 'Hayalet'] } }), ['Hayalet']);
  assert.deepEqual(state.sceneCast.ids, ['maya', 'lukas']);
  updateSceneCast(state, {}, [{ type: 'npc', npcId: 'tarik', text: 'Hey.' }, { type: 'broadcast', npcId: 'maya', text: 'x' }, { type: 'npc', npcId: 'yok' }]);
  assert.deepEqual(state.sceneCast.ids, ['maya', 'lukas', 'tarik'], 'konuşan eklenir; yayın ve kodeks dışı değil');
  state.scene.title = 'İskele';
  updateSceneCast(state, {}, []);
  assert.deepEqual(state.sceneCast.ids, [], 'yeni mekân');
});

test('paket: kart/needsCard, son replik, tepki ipucu ve sahnedeki yakının bakışı', () => {
  const state = {
    scene: { title: 'Depo' },
    players: { p1: { id: 'p1', name: 'Doğukan' } },
    codex: { npcs: [{ ...MAYA, trust: 1 }, LUKAS, TARIK] },
    sceneCast: { title: 'Depo', ids: ['maya', 'lukas', 'tarik'] },
    writingMemory: { npcLines: { 'id:tarik': { lines: [{ text: 'Motor ısındı.' }] } } }
  };
  const { cast, threads } = castAid(state, [{ playerId: 'p1', text: "Maya'ya gülümseyip yanına oturuyorum." }], CARDS, 5);
  assert.deepEqual(cast.map((c) => c.id), ['maya', 'lukas', 'tarik']);
  assert.equal(cast[0].trust, 1);
  assert.equal(cast[0].reaction, 'Doğukan → Maya · yumuşatır: dürüstlük · kızdırır: acımak · sahnede Lukas "Kurt" Brandt: Maya için abi (korumacı)');
  assert.equal(cast[1].reaction, undefined);
  assert.equal(cast[2].needsCard, true);
  assert.equal(cast[2].lastLine, 'Motor ısındı.');
  assert.deepEqual(threads, []);
  state.scene.title = 'İskele';
  assert.deepEqual(castAid(state, [], CARDS, 6).cast, [], 'mekân değişti, cevap gelmeden de sıfır');
});

test('ilişki ipliği: güven değişmeden 5 girişim → ipucu; 3 tur ara; güven değişince sayaç sıfırlanır', () => {
  const state = { scene: { title: 'Depo' }, players: { p1: { id: 'p1', name: 'Doğukan' } }, codex: { npcs: [{ ...MAYA, trust: 0 }] } };
  const act = [{ playerId: 'p1', text: 'Maya ile konuşuyorum.' }];
  for (let t = 1; t < THREAD_STALL; t++) assert.deepEqual(castAid(state, act, {}, t).threads, [], `tur ${t}`);
  assert.deepEqual(castAid(state, act, {}, THREAD_STALL - 1).threads, [], 'aynı tur iki kez sayılmaz');
  let th = castAid(state, act, {}, THREAD_STALL).threads;
  assert.equal(th.length, 1);
  assert.match(th[0].hint, /^Doğukan → Maya: 5 girişim, güven 0 hiç değişmedi/);
  assert.deepEqual(castAid(state, act, {}, 6).threads, [], 'hemen tekrar etmez');
  assert.equal(castAid(state, act, {}, 8).threads[0].attempts, 7, '3 tur sonra yeniden');
  state.codex.npcs[0].trust = 1;
  assert.deepEqual(castAid(state, act, {}, 9).threads, []);
  assert.equal(state.npcThreads['p1|maya'].attempts, 1, 'güven değişti → baştan');
});

test('köprü: sahnedekiler pakette kalır, kart gm_secret/npcs.json’dan gelir; liste tarayıcıya gitmez', async () => {
  const b = await startBridge({ state: baseState({
    phase: 'playing', turnNumber: 1,
    players: { p_dogu: makePlayer('p_dogu', 'Doğukan') },
    codex: { npcs: [MAYA, LUKAS], intel: [], fallen: [] }
  }) });
  fs.mkdirSync(path.join(b.dir, 'gm_secret'), { recursive: true });
  fs.writeFileSync(path.join(b.dir, 'gm_secret', 'npcs.json'), JSON.stringify({ npcs: [{ id: 'lukas', card: CARDS.lukas }, { id: 'maya', card: CARDS.maya }] }));
  const turn = (text) => b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_dogu', playerName: 'Doğukan', text }] });
  try {
    await turn('İçeri giriyorum.');
    assert.equal(b.latestInbox().writingAid?.cast, undefined, 'sahnede kimse yok');
    await b.gmReply({ scenePatch: { title: 'Depo', summary: 'Loş.', coverAvailable: 'half', cast: ['Maya', 'Lukas', 'Hayalet'] }, feedEntries: [{ type: 'narration', text: 'Maya ve abisi sandıkların yanında.' }] });
    await turn("Maya'ya gülümsüyorum.");
    const pkt = b.latestInbox();
    assert.match(pkt.gmNotes.map((n) => n.text).join('\n'), /scenePatch\.cast: Hayalet kodekste yok/);
    const cast = pkt.writingAid.castChanges.upsert;
    assert.deepEqual(cast.map((c) => c.id), ['maya', 'lukas']);
    assert.match(cast[0].reaction, /sahnede Lukas "Kurt" Brandt: Maya için abi \(korumacı\)/);
    assert.equal(cast[1].card.temperament, 'korumacı');
    const s = await b.state();
    assert.equal(s.sceneCast, undefined);
    assert.equal(s.npcThreads, undefined);
    assert.equal(s.scene.cast, undefined, 'cast sahne nesnesine yazılmaz');
    assert.deepEqual(b.diskState().sceneCast.ids, ['maya', 'lukas']);
  } catch (err) {
    err.message += `\n--- bridge output ---\n${b.output}`;
    throw err;
  } finally {
    await b.stop();
  }
});

test('köprü: esir NPC’nin tur içinde değişen durumu zar sonucunda GM’e ulaşır', async (t) => {
  const npc = { id: 'arda', name: 'Arda', role: 'Asayiş subayı', status: 'Ekibin elinde esir.', trust: 0 };
  const b = await startBridge({ dice: [14], state: baseState({
    phase: 'playing', turnNumber: 7,
    players: { p_deniz: makePlayer('p_deniz', 'Deniz') },
    scene: { title: 'Depo' },
    codex: { npcs: [npc] },
    sceneCast: { title: 'Depo', ids: [npc.id] },
    tacticalMap: { tokens: [{ id: npc.id, x: 58, y: 40, side: 'ally' }] }
  }) });
  t.after(() => b.stop());

  const turn = await b.post('/api/turn', {
    eventType: 'player_turn',
    actions: [{ playerId: 'p_deniz', playerName: 'Deniz', text: 'Arda’ya bakıyorum.' }]
  });
  assert.equal(turn.status, 200);
  const turnPacket = b.latestInbox();
  assert.equal(turnPacket.tacticalMap.tokens[0].side, 'ally');
  assert.equal(turnPacket.writingAid.cast[0].role, npc.role);
  assert.equal(turnPacket.writingAid.cast[0].status, npc.status);

  const newStatus = 'Ekip gözetiminde, elleri bağlı.';
  await b.gmReply({ codexAdd: { npcs: [{ id: npc.id, status: newStatus }] },
    pendingRolls: [{ id: 'r_depo', playerId: 'p_deniz', stat: 'agi', dc: 10, reason: 'Eşiği geç' }] });
  const roll = await b.roll('r_depo', 'p_deniz');
  assert.equal(roll.status, 200);
  const rollPacket = b.latestInbox();
  assert.equal(rollPacket.eventType, 'roll_result');
  assert.equal(rollPacket.writingAid.cast, undefined);
  const change = rollPacket.writingAid.castChanges.upsert.find(({ id }) => id === npc.id);
  assert.equal(change.status, newStatus);
  assert.equal(change.role, undefined);
  assert.equal(b.diskState().npcThreads[`p_deniz|${npc.id}`].attempts, 1);
  assert.equal((await b.state()).sceneCast, undefined);
});
