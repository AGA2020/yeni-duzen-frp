import test from 'node:test';
import assert from 'node:assert/strict';
import { canStartChapterThree, chapterThreePending, characterPrinciples, submittedPrinciples } from '../docs/principles.js';
import { chapterNumberOf, resumedIntroMode } from '../docs/client-rules.js';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

const principles = ['Ekibimi geride bırakmam.', 'Teslim olana zarar vermem.', 'Tehlike varsa emre itiraz ederim.'];
const tacticalMap = { title: 'Toplanma Noktası', props: [{ id: 'table', kind: 'cover', x: 45, y: 28 }] };

test('Bölüm 4 introsu Bölüm 3 kapandıktan sonraki oturumda seçilir', () => {
  const closed = {
    turnNumber: 44,
    recap: { title: 'Önceki Bölümde — Bölüm 3: Anadolu Dağ Hattı' },
    chapterThreeOpening: { startedAt: 5000 },
    sessionClosed: { turn: 44 }
  };
  assert.equal(resumedIntroMode(closed), 'intro_ch4');
  assert.equal(resumedIntroMode({ ...closed, sessionClosed: undefined }), 'recap_ch2');
  assert.equal(resumedIntroMode({ ...closed, chapter: 4 }), 'recap_ch2');
  assert.equal(resumedIntroMode({ ...closed, chapterFourStartedTurn: 44 }), 'recap_ch2');
  assert.equal(resumedIntroMode({ turnNumber: 27, chapter: 2, sessionClosed: { turn: 27 } }), 'recap_ch2');
  assert.equal(resumedIntroMode({ turnNumber: 1 }), 'intro_ch1');
});

test('Bölüm 4 brifingi ilk turda videodan bağımsız olarak Neon’a gider', async () => {
  const host = makePlayer('host', 'Host', { isHost: true });
  const b = await startBridge({ state: baseState({
    phase: 'playing', turnNumber: 44, players: { host }, tacticalMap,
    recap: { title: 'Önceki Bölümde — Bölüm 3: Anadolu Dağ Hattı' },
    chapterThreeOpening: { startedAt: 5000 }, sessionClosed: { turn: 44 }
  }) });
  const play = () => b.post('/api/turn', {
    eventType: 'player_turn', actions: [{ playerId: 'host', playerName: 'Host', text: 'Önce ne bildiğimizi konuşalım.' }]
  });
  try {
    const opened = await b.post('/api/session/open', {});
    assert.equal(opened.status, 200);
    assert.equal(chapterNumberOf(opened.json.state), 4);
    assert.equal((await b.post('/api/session/open', {})).json.state.chapterFourStartedTurn, 44);

    assert.equal((await play()).status, 200);
    let packet = b.latestInbox();
    assert.equal(packet.chapter, 4);
    assert.equal(packet.chapterOpening.objective, 'Sektör 04’ü işgalden kurtarmak.');
    assert.equal(packet.chapterOpening.purpose, 'İnsanlığın kendi geleceğini belirleyebilmesi için.');
    assert.equal(packet.chapterOpening.firstDecision, 'Sektör 04 ile bağlantıyı nasıl açık tutacağız?');
    assert.match(packet.chapterOpening.directive, /aynı harita masasından devam et/);
    assert.match(packet.chapterOpening.directive, /İstasyon 9 tehdidini ve eldeki iki plazma kasasını/);
    assert.match(packet.chapterOpening.directive, /yayını veya intro brifingini baştan oynatma/);
    assert.match(packet.chapterOpening.directive, /bir plan söylemişse soruyu tekrarlama/);

    await b.gmReply({ turnNumber: 45, feedEntries: [{ type: 'narration', text: 'Ekip haritanın başında toplandı.' }] });
    assert.equal((await play()).status, 200);
    packet = b.latestInbox();
    assert.equal(packet.chapter, 4);
    assert.equal(packet.chapterOpening, undefined);
  } finally {
    await b.stop();
  }
});

test('Bölüm 3 bir kez açılır ve eski profildeki tek ilke korunur', () => {
  const old = { principle: ' Sözümü tutarım. ' };
  assert.deepEqual(characterPrinciples(old), ['Sözümü tutarım.']);
  assert.deepEqual(characterPrinciples({ ...old, principles: [] }), []);
  assert.equal(submittedPrinciples([principles[0], '  ', principles[2]]), null);
  assert.equal(submittedPrinciples([principles[0], 'EKİBİMİ   GERİDE BIRAKMAM.', principles[2]]), null);
  assert.equal(submittedPrinciples(['a'.repeat(161), ...principles.slice(1)]), null);
  assert.deepEqual(submittedPrinciples(principles), principles);
  const prior = { phase: 'playing', recap: { title: 'Bölüm 2' } };
  assert.equal(canStartChapterThree(prior), true);
  assert.equal(canStartChapterThree({ ...prior, chapter: 1 }), false);
  const finished = { ...prior, chapterThreeOpening: { startedAt: 5000 } };
  assert.equal(chapterNumberOf(finished), 3);
  assert.equal(canStartChapterThree(finished), false);
});

test('köprü tüm ilkeleri bekler, yeniden açılınca tekrar sormaz ve ilk turda Neon’a iletir', async () => {
  const host = makePlayer('host', 'Host', { principle: principles[0], isHost: true });
  const player = makePlayer('player', 'Oyuncu');
  const fallen = makePlayer('fallen', 'Düşen', { alive: false });
  const b = await startBridge({ state: baseState({
    phase: 'playing', turnNumber: 27, sector: { threatLabel: 'Bölüm 2' },
    sessionClosed: { turn: 27 }, players: { host, player, fallen }, tacticalMap
  }) });
  const opening = (body) => b.post('/api/session/chapter-three', body);
  const submit = (playerId, values = principles) => opening({ action: 'submit', playerId, principles: values });
  try {
    assert.equal((await b.rawPost('/api/session/chapter-three', { action: 'begin' })).status, 401);
    let res = await opening({ action: 'begin' });
    assert.deepEqual(res.json.state.chapterThreeOpening.playerIds, ['host', 'player']);
    assert.equal(chapterThreePending(res.json.state), true);
    assert.equal((await submit('player', [principles[0]])).status, 400);
    assert.equal((await submit('fallen')).status, 409);
    res = await submit('host');
    assert.deepEqual(res.json.state.chapterThreeOpening.submittedIds, ['host']);
    await b.post('/api/sync-players', { players: { host, player, fallen } });
    assert.deepEqual((await b.state()).players.host.principles, principles, 'eski tarayıcı durumu kaydedilen ilkeleri ezmez');
    res = await submit('host', ['Bir', 'İki', 'Üç']);
    assert.deepEqual(res.json.state.players.host.principles, principles);
    assert.equal((await b.post('/api/session/open', {})).status, 409);
    assert.equal((await b.post('/api/turn', { eventType: 'player_turn' })).status, 409);

    res = await submit('player');
    const startedAt = res.json.state.chapterThreeOpening.startedAt;
    assert.ok(startedAt > 0);
    assert.equal(res.json.state.sessionClosed, undefined);
    assert.deepEqual(res.json.state.chapterThreeOpening.submittedIds, ['host', 'player']);
    res = await opening({ action: 'begin' });
    assert.equal(res.json.state.chapterThreeOpening.startedAt, startedAt);
    assert.equal(chapterThreePending(res.json.state), false);

    await b.post('/api/sync-players', { players: { host: { ...host, principles: [] }, player, fallen } });
    assert.deepEqual((await b.state()).players.host.principles, principles, 'gecikmiş kadro isteği tamamlanan ilkeleri ezmez');
    const edited = [...principles.slice(0, 2), 'Baskı altında yoldaşımı savunurum.'];
    res = await b.post('/api/sync-players', { players: { host: { ...host, principles: edited }, player, fallen }, principlePlayerId: 'host' });
    assert.deepEqual(res.json.state.players.host.principles, edited);

    await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'host', playerName: 'Host', text: 'Bekliyorum.' }] });
    const packet = b.latestInbox();
    assert.equal(packet.chapter, 3);
    assert.deepEqual(packet.rosterSnapshot.find((p) => p.id === 'host').principles, edited);
    assert.deepEqual(packet.rosterSnapshot.find((p) => p.id === 'player').principles, principles);
  } finally {
    await b.stop();
  }
});
