// v4.55: Oturum sonu "tur devam ediyor" gibi görünmesin, o an yazılmış hamleler kaybolmasın
// (4 Aralık: Bitir'den sonra kapanış sahnesi sıradan bir tur gibi geldi; Doğukan "yazdıklarım gitmedi" dedi)
import test from 'node:test';
import assert from 'node:assert/strict';
import { carriedDraftFor, playersWithPendingActions, shouldNotifyTurn } from '../docs/client-rules.js';
import { carriedDraftsOf } from '../bridge/server/rules.mjs';
import { makePlayer, startTable } from './helpers.mjs';

test('taşınacak hamleler: yalnız yaşayan ve dolu taslaklar', () => {
  const players = {
    a: { name: 'Doğukan', draftAction: '  Kuru dereden sürünüyorum ' },
    b: { name: 'Atakan', draftAction: '' },
    c: { name: 'Ölü', draftAction: 'x', alive: false }
  };
  assert.deepEqual(carriedDraftsOf(players), { a: 'Kuru dereden sürünüyorum' });
  assert.deepEqual(carriedDraftsOf(undefined), {});
});

test('Bitir uyarısı: yazan ya da hazır vermiş oyuncular adıyla', () => {
  const players = { a: { name: 'Doğukan', draftAction: 'x' }, b: { name: 'Atakan' }, c: { name: 'İsmail' } };
  assert.deepEqual(playersWithPendingActions(players, ['c']), ['Doğukan', 'İsmail']);
  assert.deepEqual(playersWithPendingActions({}, []), []);
});

test('kapanış sahnesi "sıra sende" sesi çaldırmaz', () => {
  const st = { phase: 'playing', feed: [1, 2, 3] };
  assert.equal(shouldNotifyTurn('gm_thinking', 1, st), true);
  assert.equal(shouldNotifyTurn('gm_thinking', 1, { ...st, sessionClosed: { turn: 27 } }), false);
});

test('taşınan hamle yazı kutusuna bir kez, bölüm açıkken ve kutu boşken gelir', () => {
  const st = { turnNumber: 27, carriedDrafts: { a: 'Dereden geç' }, players: { a: {} } };
  assert.equal(carriedDraftFor(st, 'a'), 'Dereden geç');
  assert.equal(carriedDraftFor({ ...st, sessionClosed: { turn: 27 } }, 'a'), null, 'bölüm kapalıyken bekler');
  assert.equal(carriedDraftFor(st, 'a', { inputValue: 'yeni yazı' }), null, 'yazılanı ezmez');
  assert.equal(carriedDraftFor(st, 'a', { appliedKey: '27:Dereden geç' }), null, 'bir kez');
  assert.equal(carriedDraftFor({ ...st, players: { a: { ready: true } } }, 'a'), null);
  assert.equal(carriedDraftFor(st, 'b'), null);
  assert.equal(carriedDraftFor(null, 'a'), null);
});

test('köprü: hazır hamle taşınır, kapanış tur açmaz, bölüm kapanır; yeni oturumda açılır', async () => {
  const dogukan = makePlayer('p_d', 'Doğukan', { ready: true, draftAction: 'Kuru dereden sürünüp projektörün altından geçiyorum.' });
  const atakan = makePlayer('p_a', 'Atakan');
  const b = await startTable([dogukan, atakan], { extra: {
    tacticalMap: { title: 'Çatışma', props: [{ id: 'ditch', kind: 'cover', x: 70, y: 25 }] }
  } });
  try {
    let res = await b.post('/api/session/end', {});
    assert.equal(res.status, 200);
    const pkt = b.latestInbox();
    assert.equal(pkt.sessionEnd.carriedActions.length, 1);
    assert.equal(pkt.sessionEnd.carriedActions[0].name, 'Doğukan');
    assert.match(pkt.sessionEnd.carriedNote, /sonuçlandırma/);

    // GM kapanışta turnNumber'ı ilerletse bile tur numarası sabit kalır
    let st = await b.gmReply({ turnNumber: 2, feedEntries: [{ type: 'narration', text: 'Bölüm burada kapanıyor.' }], recapPatch: { summary: 'Ekip tünel eşiğinde.' } });
    assert.equal(st.turnNumber, 1);
    assert.equal(st.sessionClosed.turn, 1);
    assert.equal(st.carriedDrafts.p_d, 'Kuru dereden sürünüp projektörün altından geçiyorum.');
    assert.equal(st.players.p_d.draftAction, '', 'oyuncu kaydı sıfırlanır, metin carriedDrafts\'ta durur');

    res = await b.post('/api/session/end', {});
    assert.equal(res.status, 409, 'kapanmış bölüm ikinci kez bitirilmez');
    res = await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_a', playerName: 'Atakan', text: 'Bekliyorum' }] });
    assert.equal(res.status, 409);
    assert.match(res.json.error, /Bölüm kapandı/);

    assert.equal((await b.rawPost('/api/session/open', {})).status, 401, 'yalnız host');
    res = await b.post('/api/session/open', {});
    assert.equal(res.status, 200);
    st = await b.state();
    assert.equal(st.sessionClosed, undefined);
    assert.ok(st.carriedDrafts.p_d, 'taşınan hamle ilk tura kadar durur');

    res = await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_d', playerName: 'Doğukan', text: 'Kuru dereden sürünüyorum.' }] });
    assert.equal(res.status, 200);
    assert.equal((await b.state()).carriedDrafts, undefined);
  } finally {
    await b.stop();
  }
});
