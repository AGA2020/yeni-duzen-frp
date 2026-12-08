import test from 'node:test';
import assert from 'node:assert/strict';
import { checkReply } from '../bridge/reply-check.mjs';
import { planContinuityPatch, sceneContinuity } from '../bridge/scene-continuity.mjs';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

const players = { scout: makePlayer('scout', 'İzci'), driver: makePlayer('driver', 'Şoför') };

async function play(bridge, text) {
  const response = await bridge.post('/api/turn', {
    eventType: 'player_turn', actions: [{ playerId: 'scout', playerName: 'İzci', text }]
  });
  assert.equal(response.status, 200);
  return bridge.latestInbox();
}

test('kalkıştan önce önceki sahne, açık rota kararı ve bekleyen kişi Neon’a ulaşır', async () => {
  const bridge = await startBridge({ state: baseState({
    phase: 'playing', turnNumber: 26, scene: { title: 'Yeraltı Deposu' }, players
  }) });
  try {
    await play(bridge, 'Çıkışa kim hazır?');
    await bridge.gmReply({
      turnNumber: 27,
      feedEntries: [{ type: 'narration', text: 'Minibüs kapıda. Şoför depoda yaralıları bekliyor.' }],
      departurePatch: { open: { label: 'Minibüs', destination: 'Taş Tünel' } },
      continuityPatch: { open: [{ id: 'rota', text: 'Tünele hangi yoldan gidileceği henüz karara bağlanmadı.' }] }
    });
    assert.equal((await bridge.post('/api/departure/board', { playerId: 'scout', board: true })).status, 200);
    const packet = await play(bridge, 'Araca bindim. Şoförü bekliyorum.');
    assert.equal(packet.writingAid.continuity.scene, 'Yeraltı Deposu');
    assert.deepEqual(packet.writingAid.continuity.notes, [{ id: 'rota', text: 'Tünele hangi yoldan gidileceği henüz karara bağlanmadı.' }]);
    assert.match(packet.writingAid.continuity.recent[0].text, /yaralıları bekliyor/);
    assert.equal(packet.departure.ready, false);
    assert.deepEqual(packet.departure.missing, ['Şoför']);
  } finally {
    await bridge.stop();
  }
});

test('NPC’nin sözü başka sahnede hatırlatılır ve karşılığı oynanınca kapanır', async () => {
  const bridge = await startBridge({ state: baseState({
    phase: 'playing', turnNumber: 37, scene: { title: 'Bağ Evi' }, players,
    codex: { npcs: [{ id: 'defne', name: 'Defne' }] }
  }) });
  const promise = 'Defne ilk şişeyi bulana masasında yer ayıracağını söyledi. İzci şişeyi buldu.';
  try {
    await play(bridge, 'İlk şişeyi buldum.');
    let state = await bridge.gmReply({
      turnNumber: 38, autoMedia: false,
      feedEntries: [{ type: 'narration', text: 'İzci mahzenden şişeyle çıkıyor.' }],
      continuityPatch: { open: [{ id: 'sise_sozu', text: promise, npcIds: ['defne'] }] }
    });
    assert.equal(state.writingMemory, undefined, 'editoryal not tarayıcıya gitmez');
    assert.equal(bridge.diskState().writingMemory.sceneNotes[0].text, promise);

    await play(bridge, 'Kampa dönelim.');
    await bridge.gmReply({
      turnNumber: 39, autoMedia: false, scenePatch: { title: 'Yayla Kampı', coverAvailable: 'half' },
      feedEntries: [{ type: 'narration', text: 'Ekip kampa dönüyor.' }]
    });
    let packet = await play(bridge, 'Yaramı sarıyorum.');
    assert.equal(packet.writingAid.continuity.notes, undefined, 'ilgisiz sahneye eski söz eklenmez');
    await bridge.gmReply({ turnNumber: 40, feedEntries: [{ type: 'narration', text: 'İzci yarasını sardı.' }] });
    packet = await play(bridge, 'Defne’ye verdiği sözü soruyorum.');
    assert.deepEqual(packet.writingAid.continuity.notes, [{ id: 'sise_sozu', text: promise }]);
    assert.equal(packet.writingAid.continuity.scene, 'Yayla Kampı');

    state = await bridge.gmReply({
      turnNumber: 41, autoMedia: false,
      feedEntries: [{ type: 'npc', speaker: 'Defne', text: 'Sözümü hatırlıyorum. Masada yerin hazır.' }],
      continuityPatch: { close: ['sise_sozu'] }
    });
    assert.equal(state.writingMemory, undefined);
    packet = await play(bridge, 'Defne’nin yanına oturuyorum.');
    assert.equal(packet.writingAid.continuity.notes, undefined);
    assert.equal(packet.writingAid.continuity.recent.at(-1).speaker, 'Defne');
  } finally {
    await bridge.stop();
  }
});

test('kamp konuşmasında NPC’nin gerekçesi ve kazanım içeren yakın anlatı birlikte gelir', async () => {
  const bridge = await startBridge({ state: baseState({
    phase: 'playing', turnNumber: 44, scene: { title: 'Dağ Sığınağı' }, players,
    feed: [
      { turn: 39, type: 'npc', speaker: 'Gözcü', text: 'Eski replik.' },
      { turn: 44, type: 'narration', speaker: 'GM', text: 'Ekip iki kasayı sığınağa sağ salim taşıdı.' },
      { turn: 44, type: 'npc', speaker: 'Kamp Sorumlusu', text: 'Bir nöbetçi uyuyakaldığında dört kişi öldü. O günden beri burada içki yok.' },
      { turn: 44, type: 'whisper', speaker: 'GM', text: 'Özel not.' }
    ]
  }) });
  try {
    const packet = await play(bridge, 'Kamp sorumlusuna kayıpları soruyorum.');
    assert.deepEqual(packet.writingAid.continuity.recent.map(({ type, speaker, text }) => [type, speaker, text]), [
      ['narration', 'GM', 'Ekip iki kasayı sığınağa sağ salim taşıdı.'],
      ['npc', 'Kamp Sorumlusu', 'Bir nöbetçi uyuyakaldığında dört kişi öldü. O günden beri burada içki yok.']
    ]);
    assert.equal(packet.writingAid.continuity.notes, undefined, 'köprü yeni bir yorum ya da açık söz üretmez');
  } finally {
    await bridge.stop();
  }
});

test('Bir NPC repliği sahne geçmişinde durur, kart ve ses hafızası yalnız farklı replikleri taşır', async (t) => {
  const bridge = await startBridge({ state: baseState({
    phase: 'playing', turnNumber: 41, scene: { title: 'Depo' }, players,
    codex: { npcs: [{ id: 'defne', name: 'Defne' }, { id: 'gokce', name: 'Gökçe' }] }
  }) });
  t.after(() => bridge.stop());
  const historical = 'Şu anahtarı yıllarca sakladım.';
  const dialogue = `Kanal hâlâ kapalı. ${'Herkes cevabı burada bekliyor. '.repeat(8)}`.trim();
  await play(bridge, 'Kapıda bekliyorum.');
  await bridge.gmReply({ turnNumber: 42, tts: false, feedEntries: [
    { type: 'npc', speaker: 'Defne', npcId: 'defne', text: historical },
    { type: 'npc', speaker: 'Gökçe', npcId: 'gokce', text: dialogue }
  ] });
  await play(bridge, 'Defne orada mı?');
  await bridge.gmReply({ turnNumber: 43, tts: false, feedEntries: [
    { type: 'narration', text: 'Kapının önünde bekleyen ekip yerinde kalıyor.' },
    { type: 'npc', speaker: 'Gözcü Defne (Telsiz)', npcId: 'defne', text: dialogue },
    { type: 'narration', text: 'Arkadaki geçit açık.' }
  ], continuityPatch: { open: [{ id: 'kanal', text: 'Kanalı kimin açacağına ekip karar verecek.' }] } });

  const packet = await play(bridge, 'Geçidi kontrol ediyorum.');
  const { continuity, castChanges, npcVoices } = packet.writingAid;
  assert.deepEqual(continuity.notes, [{ id: 'kanal', text: 'Kanalı kimin açacağına ekip karar verecek.' }]);
  assert.equal(continuity.recent[1].speaker, 'Gözcü Defne (Telsiz)');
  assert.equal(continuity.recent[1].text, dialogue);
  assert.equal(continuity.recent[2].text, 'Arkadaki geçit açık.');
  assert.ok(!castChanges?.upsert.some((entry) => entry.id === 'defne' && entry.lastLine));
  assert.deepEqual(npcVoices.find((voice) => voice.speaker === 'Defne')?.lines, [historical]);
  assert.deepEqual(npcVoices.find((voice) => voice.speaker === 'Gökçe')?.lines, [dialogue.slice(0, 180)]);
  assert.equal(bridge.diskState().writingMemory.npcLines['id:defne'].lines.at(-1).text, dialogue.slice(0, 180));
  assert.equal((await bridge.state()).feed.find((entry) => entry.speaker === 'Gözcü Defne (Telsiz)').text, dialogue);
});

test('prova, açık not sınırını ve geçersiz notu köprüyle aynı şekilde bildirir', () => {
  const state = baseState({ scene: { title: 'Depo' } });
  const initial = Array.from({ length: 5 }, (_, i) => ({ id: `note_${i}`, text: `Açık konu ${i}` }));
  state.writingMemory = { sceneNotes: planContinuityPatch(state, { open: initial }).notes };
  const patch = { open: [{ id: 'bad id', text: 'Geçersiz.' }, { id: 'yeni', text: 'Fazla not.' }] };
  const planned = planContinuityPatch(state, patch);
  assert.equal(planned.warnings.length, 2);
  assert.deepEqual(planned.notes, state.writingMemory.sceneNotes);
  assert.deepEqual(checkReply({ continuityPatch: patch }, state).warnings.filter((w) => w.startsWith('continuityPatch')), planned.warnings);

  state.writingMemory.sceneNotes = planContinuityPatch(state, {
    close: ['note_0'], open: [{ id: 'genel', text: 'Bağlantı tehdidi sürüyor.', scope: 'campaign' }]
  }).notes;
  assert.equal(sceneContinuity(state).notes.length, 3);
  assert.deepEqual(sceneContinuity({ ...state, scene: { title: 'Kamp' } }).notes, [{ id: 'genel', text: 'Bağlantı tehdidi sürüyor.' }]);
});
