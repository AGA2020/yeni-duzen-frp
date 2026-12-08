// v4.71: Kalkış noktası ve geçiş kartı (4 Aralık incelemesi 12).
// Tur 26→27: sahne tek hamlede atlandı, ekibin yarısı daha avludaydı.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanTransition, departureBanner, departureEligible, departureStatus, openDeparture, setBoarded } from '../docs/departure.js';
import { baseState, makePlayer, startBridge } from './helpers.mjs';
import { CURRENT_VERSION } from '../docs/changelog.js';

const players = () => ({
  a: { id: 'a', name: 'Ada' },
  b: { id: 'b', name: 'Bora' },
  c: { id: 'c', name: 'Cem', afk: true },
  d: { id: 'd', name: 'Dila', alive: false }
});

test('kalkış: açılış, uygunlar, bin/in ve hazır olma', () => {
  assert.equal(openDeparture(null), null);
  assert.equal(openDeparture({ label: '  ' }), null);
  const dep = openDeparture({ label: 'Minibüs', destination: 'Viyadük', propId: 'van' }, 7, [{ id: 'van' }]);
  assert.match(dep.id, /^dep_7_/);
  assert.deepEqual({ ...dep, id: 'x' }, { id: 'x', label: 'Minibüs', destination: 'Viyadük', propId: 'van', boarded: [], openedTurn: 7 });
  assert.equal(openDeparture({ label: 'Çıkış', propId: 'yok' }, 1, []).propId, undefined, 'krokide olmayan nesne yazılmaz');

  const ps = players();
  assert.deepEqual(departureEligible(ps).map((p) => p.id), ['a', 'b'], 'AFK ve ölü beklenmez');
  assert.deepEqual(setBoarded(dep, ps, 'a', true), { ok: true, changed: true });
  assert.deepEqual(setBoarded(dep, ps, 'a', true), { ok: true, changed: false });
  assert.equal(setBoarded(dep, ps, 'd', true).ok, false);
  assert.equal(setBoarded(null, ps, 'a', true).error, 'Açık bir kalkış noktası yok.');
  let st = departureStatus(dep, ps);
  assert.deepEqual([st.boarded.length, st.total, st.ready, st.missing.map((m) => m.name)], [1, 2, false, ['Bora']]);
  assert.equal(departureBanner(dep, ps, 'a').text, '🚐 KALKIŞ: Minibüs → Viyadük · Binenler 1/2 · bekleniyor: Bora');
  assert.equal(departureBanner(dep, ps, 'a').isBoarded, true);
  setBoarded(dep, ps, 'b', true);
  st = departureStatus(dep, ps);
  assert.equal(st.ready, true);
  assert.match(departureBanner(dep, ps, 'b').text, /Herkes bindi \(2\/2\)/);
  setBoarded(dep, ps, 'b', false);
  assert.equal(departureStatus(dep, ps).ready, false, 'inen olunca hazır değil');
  assert.equal(departureBanner(null, ps, 'a'), null);
  assert.equal(departureStatus(dep, {}).ready, false, 'kimse yoksa hazır sayılmaz');
});

test('geçiş kartı metni', () => {
  assert.deepEqual(cleanTransition(' 20 dakika  sonra ', 'Viyadük'), { text: '20 dakika sonra', title: 'Viyadük' });
  assert.equal(cleanTransition('', 'X'), null);
  assert.equal(cleanTransition('x'.repeat(90), 'X').text.length, 60);
});

test('köprü: kalkış açılır, binenler sayılır, erken atlamada GM uyarılır; geçiş kartı; Host herkesi bindirir', async () => {
  const b = await startBridge({ state: baseState({
    phase: 'playing', turnNumber: 1, scene: { title: 'Avlu', summary: 'Islak.' },
    players: { p_ali: makePlayer('p_ali', 'Ali'), p_ayse: makePlayer('p_ayse', 'Ayşe') }
  }) });
  const turn = (text) => b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text }, { playerId: 'p_ayse', playerName: 'Ayşe', text: 'Bekliyorum.' }] });
  const notes = () => b.latestInbox().gmNotes.map((n) => `${n.level}:${n.text}`).join('\n');
  try {
    assert.equal((await b.post('/api/departure/board', { playerId: 'p_ali' })).status, 409, 'kalkış yokken binilmez');
    await turn('Minibüse koşuyorum.');
    let s = await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Marek motoru çalıştırıyor.' }], departurePatch: { open: { label: 'Minibüs', destination: 'Viyadük' } } });
    assert.equal(s.departure.label, 'Minibüs');
    assert.ok(s.feed.some((e) => e.speaker === '🚐 KALKIŞ NOKTASI' && /Minibüs → Viyadük/.test(e.text)));

    assert.equal((await b.rawPost('/api/departure/board', { playerId: 'p_ali' })).status, 401, 'yalnız Host iletir');
    let r = await b.post('/api/departure/board', { playerId: 'p_ali', board: true });
    assert.equal(r.status, 200);
    assert.deepEqual([r.json.status.boarded.length, r.json.status.ready], [1, false]);

    await turn('Bindim.');
    let pkt = b.latestInbox();
    assert.deepEqual(pkt.departure.boarded, ['Ali']);
    assert.deepEqual(pkt.departure.missing, ['Ayşe']);
    assert.match(pkt.departure.hint, /Bekleniyor: Ayşe\. Sahneyi değiştirme/);

    // Ayşe binmeden sahne atlandı → uyarı; kalkış kapanır; geçiş kartı
    s = await b.gmReply({ scenePatch: { title: 'Viyadük', summary: 'Rüzgâr.', coverAvailable: 'half', transition: '20 dakika sonra' }, feedEntries: [{ type: 'narration', text: 'Yol uzun.' }] });
    assert.equal(s.departure, undefined);
    assert.equal(s.scene.transition, undefined, 'geçiş sahne nesnesine yazılmaz');
    assert.deepEqual([s.sceneTransition.text, s.sceneTransition.title], ['20 dakika sonra', 'Viyadük']);
    assert.ok(s.feed.some((e) => e.speaker === '⏩ GEÇİŞ' && e.text === '20 dakika sonra — Viyadük'));
    assert.ok(s.feed.some((e) => e.speaker === '🚐 YOLA ÇIKILDI' && /Minibüs → Viyadük · Ali/.test(e.text)));
    await turn('Etrafa bakıyorum.');
    assert.match(notes(), /uyarı:Kalkış noktası "Minibüs" açıkken herkes binmeden sahne değişti \(binen 1\/2; binmeyen: Ayşe\)/);

    // Host herkesi bindirir → hazır; sonra geçiş uyarısız
    s = await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Bir tünel.' }], departurePatch: { open: { label: 'Tünel' } } });
    r = await b.post('/api/departure/board', { all: true });
    assert.equal(r.json.status.ready, true);
    s = await b.state();
    assert.ok(s.feed.some((e) => e.speaker === '🚐 KALKIŞ' && /Host herkesi bindirdi/.test(e.text)));
    assert.ok(s.feed.some((e) => e.speaker === '🚐 KALKIŞ' && /Herkes bindi \(2\/2\)/.test(e.text)));
    await turn('Tünele giriyorum.');
    pkt = b.latestInbox();
    assert.equal(pkt.departure.ready, true);
    assert.match(pkt.departure.hint, /^Herkes bindi: bu cevapta yola çık/);
    await b.gmReply({ scenePatch: { title: 'Tünel Sonu', summary: 'Karanlık.', coverAvailable: 'none' }, feedEntries: [{ type: 'narration', text: 'Işık.' }] });
    await turn('Devam.');
    assert.doesNotMatch(notes(), /herkes binmeden/);

    // Zorunlu geçiş uyarı üretmez
    await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Siren.' }], departurePatch: { open: { label: 'Kanal' } } });
    await turn('Bekliyorum.');
    await b.gmReply({ scenePatch: { title: 'Pusu', summary: 'Ateş.', coverAvailable: 'half' }, departurePatch: { forced: true }, feedEntries: [{ type: 'narration', text: 'Pusu!' }] });
    await turn('Siper!');
    assert.doesNotMatch(notes(), /herkes binmeden/);
  } catch (err) {
    err.message += `\n--- bridge output ---\n${b.output}`;
    throw err;
  } finally {
    await b.stop();
  }
});


test('hazır kalkışta oyuncunun itirazı ve geçiş kuralı aynı GM paketine gelir', async () => {
  const b = await startBridge({ state: baseState({
    phase: 'playing', turnNumber: 3, scene: { title: 'Avlu' },
    players: { p_ali: makePlayer('p_ali', 'Ali') },
    departure: openDeparture({ label: 'Minibüs', destination: 'Kuzey Yolu' }, 3),
    gmSessionId: 's1', gmBriefState: { key: 's1:5.56' }
  }) });
  try {
    assert.equal((await b.post('/api/departure/board', { all: true })).json.status.ready, true);
    const speech = 'O sözü neye dayanarak verdiniz?';
    const posted = await b.post('/api/turn', { eventType: 'player_turn', actions: [
      { playerId: 'p_ali', playerName: 'Ali', text: speech, speech }
    ] });
    assert.equal(posted.status, 200);
    const pkt = b.latestInbox();
    assert.equal(pkt.protocolVersion, CURRENT_VERSION);
    assert.ok(pkt.protocolChanges.reread.includes('GM_PROTOCOL.md'));
    assert.ok(pkt.protocolChanges.reread.includes('protokol/YAZIM.md'));
    assert.ok(pkt.protocolChanges.entries.some((entry) => entry.changes.some((change) =>
      change.includes('somut bir karşılık') && change.includes('kalkışı geciktirme'))));
    assert.equal(pkt.actions[0].speech, speech);
    assert.equal(pkt.departure.ready, true);
    assert.equal(pkt.departure.destination, 'Kuzey Yolu');

    // Örnek GM yanıtı: diyalog için kalkışı ayrı bir tura bırakmak gerekmez.
    const reply = 'Ben onun adına söz veremem.';
    const state = await b.gmReply({
      scenePatch: { title: 'Kuzey Yolu', coverAvailable: 'none' },
      feedEntries: [
        { type: 'narration', text: 'Minibüs avludan çıkıyor.' },
        { type: 'npc', speaker: 'Marek', text: reply }
      ]
    });
    assert.equal(state.scene.title, 'Kuzey Yolu');
    assert.equal(state.departure, undefined);
    assert.ok(state.feed.some((entry) => entry.text === reply));
  } finally {
    await b.stop();
  }
});
