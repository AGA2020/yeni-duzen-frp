// Host'un oyuncu mesajlarına uyguladığı kurallar (docs/host-rules.js, v4.51).
// Oyuncu tarayıcısına güvenilmez: sahte kimlik, sahnede olmayan siper, başkasının eşyası, ölüye ilaç,
// sınırsız metin ya da yanlış gönderen adı Host'ta durmalı.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COVER_RANK, DRAFT_ACTION_MAX, VALID_COVERS, buildTurnActions, cleanCoverIntent, cleanMapPing,
  cleanPendingUse, readyUpdate, sceneCoverMax, verifyHello
} from '../docs/host-rules.js';
import * as bridgeRules from '../bridge/server/rules.mjs';

const SECRET = 'a'.repeat(32);
const player = (id, extra = {}) => ({ id, name: id.toUpperCase(), alive: true, hp: 6, cover: 'open', ready: false, ...extra });

test('hello: kimlik biçimi ve gizli anahtar uzunluğu denetlenir', () => {
  assert.equal(verifyHello({ playerId: 'p_abc123', secret: SECRET }), null);
  for (const bad of [
    {},
    { playerId: 'p_abc123' },
    { playerId: 'p_abc123', secret: 'kısa' },
    { playerId: 'abc123', secret: SECRET },
    { playerId: 'p_ABC123', secret: SECRET },
    { playerId: 'p_ab', secret: SECRET },
    { playerId: 'p_' + 'a'.repeat(17), secret: SECRET },
    { playerId: ['p_abc123'], secret: SECRET },
    { playerId: 'p_abc123', secret: 12345678901234567 }
  ]) {
    assert.equal(verifyHello(bad), 'Geçersiz oyuncu kimliği.', JSON.stringify(bad));
  }
  assert.equal(verifyHello(null), 'Geçersiz oyuncu kimliği.');
});

test('hello: Host\'un kimliği ve başka cihaza kayıtlı kimlik alınamaz', () => {
  assert.match(verifyHello({ playerId: 'p_host01', secret: SECRET }, { hostPlayerId: 'p_host01' }), /Host/);
  assert.match(verifyHello({ playerId: 'p_abc123', secret: SECRET }, { knownSecret: 'b'.repeat(32) }), /başka bir cihaz/);
  // Aynı cihaz yeniden bağlanır (sayfa yenileme)
  assert.equal(verifyHello({ playerId: 'p_abc123', secret: SECRET }, { knownSecret: SECRET }), null);
});

test('tur paketi: herkes hazır olmadan gönderilmez; AFK beklenmez, ölü girmez', () => {
  const players = {
    p_a: player('p_a', { ready: true, draftAction: 'Kapıyı dinliyorum.' }),
    p_b: player('p_b', { ready: false })
  };
  assert.equal(buildTurnActions(players), null);
  players.p_b.afk = true;
  players.p_b.draftAction = 'gizli taslak';
  players.p_b.coverIntent = 'half';
  players.p_dead = player('p_dead', { alive: false, ready: false });
  const actions = buildTurnActions(players);
  assert.deepEqual(actions.map((a) => a.playerId), ['p_a', 'p_b']);
  assert.equal(actions[0].text, 'Kapıyı dinliyorum.');
  assert.match(actions[1].text, /AFK/);
  assert.equal(actions[1].coverIntent, null, 'AFK oyuncunun niyeti taşınmaz');
  assert.ok(!JSON.stringify(actions).includes('gizli taslak'), 'AFK taslağı pakete sızmaz');
});

test('tur paketi: yalnız AFK ya da ölü varsa gönderilmez; boş hamle bekleme olur', () => {
  assert.equal(buildTurnActions({}), null);
  assert.equal(buildTurnActions(null), null);
  assert.equal(buildTurnActions({ p_a: player('p_a', { afk: true, ready: true }) }), null);
  assert.equal(buildTurnActions({ p_a: player('p_a', { alive: false, ready: true }) }), null);
  const [a] = buildTurnActions({ p_a: player('p_a', { ready: true }) });
  assert.equal(a.text, '(Pozisyonunu koruyor / bekliyor)');
});

test('tur paketi: hareket ve destek niyeti temizlenerek girer', () => {
  const players = {
    p_a: player('p_a', { ready: true, moveIntent: { x: 500, y: -3, label: '  Kapı  ' }, assistTarget: 'p_b' }),
    p_b: player('p_b', { ready: true, assistTarget: 'p_b', moveIntent: { x: 'abc', y: 1 } }),
    p_c: player('p_c', { ready: true, assistTarget: 'p_dead' }),
    p_dead: player('p_dead', { alive: false })
  };
  const byId = Object.fromEntries(buildTurnActions(players).map((a) => [a.playerId, a]));
  assert.deepEqual(byId.p_a.moveIntent, { x: 96, y: 5, label: 'Kapı' });
  assert.equal(byId.p_a.assistTarget, 'p_b');
  assert.ok(!('moveIntent' in byId.p_b), 'sayı olmayan hareket düşer');
  assert.ok(!('assistTarget' in byId.p_b), 'kendine destek olmaz');
  assert.ok(!('assistTarget' in byId.p_c), 'ölüye destek olmaz');
});

test('siper niyeti: sahnenin sunduğunu aşamaz; bulunduğu siper "yerinde kal" olur', () => {
  const half = { scene: { coverAvailable: 'half' } };
  const full = { scene: { coverAvailable: 'full' } };
  const none = { scene: { coverAvailable: 'none' } };
  assert.equal(cleanCoverIntent(player('p_a'), 'half', half), 'half');
  assert.equal(cleanCoverIntent(player('p_a'), 'full', half), null);
  assert.equal(cleanCoverIntent(player('p_a'), 'full', full), 'full');
  assert.equal(cleanCoverIntent(player('p_a'), 'half', none), null);
  assert.equal(cleanCoverIntent(player('p_a', { cover: 'half' }), 'half', full), null);
  assert.equal(cleanCoverIntent(player('p_a', { cover: 'full' }), 'open', full), 'open');
  assert.equal(cleanCoverIntent(player('p_a'), 'bunker', full), null);
  assert.equal(cleanCoverIntent(player('p_a'), 'half', {}), 'half', 'sahne söylemiyorsa yarım siper vardır');
});

test('siper kuralı: tarayıcı kopyası köprüdeki asıl kuralla aynı', () => {
  assert.deepEqual(COVER_RANK, bridgeRules.COVER_RANK);
  assert.deepEqual(VALID_COVERS, bridgeRules.COVER_BY_RANK);
  for (const coverAvailable of [undefined, null, '', 'none', 'open', 'half', 'full', 'bunker', 3]) {
    const state = { scene: { coverAvailable } };
    assert.equal(sceneCoverMax(state), bridgeRules.sceneCoverMax(state), `coverAvailable=${coverAvailable}`);
  }
  assert.equal(sceneCoverMax({}), bridgeRules.sceneCoverMax({}));
});

test('eşya kullanımı: yalnız kendi çantasındaki, hakkı kalmış eşya', () => {
  const me = player('p_a', { inventory: [
    { id: 'medkit', name: 'Travma Çantası', uses: 1 },
    { id: 'jammer', name: 'Sinyal Bozucu', uses: 1 },
    { id: 'stim', name: 'Ağrı Kesici', uses: 0 },
    { id: 'vest', name: 'Yelek' }
  ] });
  const players = { p_a: me, p_b: player('p_b') };
  assert.deepEqual(cleanPendingUse(me, 'medkit', null, players), { itemId: 'medkit', targetId: 'p_a' });
  assert.deepEqual(cleanPendingUse(me, 'medkit', 'p_b', players), { itemId: 'medkit', targetId: 'p_b' });
  assert.equal(cleanPendingUse(me, 'stim', null, players), null, 'hakkı bitmiş');
  assert.equal(cleanPendingUse(me, 'vest', null, players), null, 'kullanılabilir değil');
  assert.equal(cleanPendingUse(me, 'bandage_1', null, players), null, 'çantada yok');
  assert.equal(cleanPendingUse(me, 'jammer', 'p_b', players), null, 'yalnız kendine kullanılır');
  assert.equal(cleanPendingUse(me, 'medkit', 'p_ghost', players), null, 'olmayan hedef');
  assert.equal(cleanPendingUse(me, null, null, players), null);
  assert.equal(cleanPendingUse(null, 'medkit', null, players), null);
});

test('eşya kullanımı: ölü kullanamaz; düşmüş takım arkadaşını yalnız diriltici eşya kaldırır', () => {
  const inv = [{ id: 'medkit', uses: 1 }, { id: 'bandage_1', uses: 2 }];
  const players = {
    p_a: player('p_a', { inventory: inv }),
    p_down: player('p_down', { hp: 0 }),
    p_kia: player('p_kia', { alive: false })
  };
  assert.deepEqual(cleanPendingUse(players.p_a, 'medkit', 'p_down', players), { itemId: 'medkit', targetId: 'p_down' });
  assert.equal(cleanPendingUse(players.p_a, 'bandage_1', 'p_down', players), null);
  assert.equal(cleanPendingUse(players.p_a, 'medkit', 'p_kia', players), null);
  assert.equal(cleanPendingUse({ ...players.p_a, hp: 0 }, 'medkit', null, players), null);
  assert.equal(cleanPendingUse({ ...players.p_a, alive: false }, 'medkit', null, players), null);
});

test('hazır mesajı: yalnız izinli alanlar; hamle metni sınırlı, niyetler temizlenir', () => {
  const state = { scene: { coverAvailable: 'half' }, players: { p_a: player('p_a'), p_b: player('p_b') } };
  const upd = readyUpdate(state.players.p_a, {
    ready: 'evet',
    draftAction: 'x'.repeat(5000),
    coverIntent: 'full',
    moveIntent: [50, 30],
    assistTarget: 'p_b',
    hp: 99,
    alive: true,
    inventory: [{ id: 'ak47' }]
  }, state);
  assert.deepEqual(Object.keys(upd).sort(), ['assistTarget', 'coverIntent', 'draftAction', 'moveIntent', 'ready']);
  assert.equal(upd.ready, true);
  assert.equal(upd.draftAction.length, DRAFT_ACTION_MAX);
  assert.equal(upd.coverIntent, null, 'sahnede tam siper yok');
  assert.deepEqual(upd.moveIntent, { x: 50, y: 30 });
  assert.equal(upd.assistTarget, 'p_b');
});

test('hazır mesajı: gönderilmeyen niyete dokunulmaz', () => {
  const upd = readyUpdate(player('p_a'), { ready: false }, {});
  assert.deepEqual(upd, { ready: false, draftAction: '' });
});

test('harita işareti: gönderen bağlantının oyuncusudur; alanlar sınırlı', () => {
  const p = player('p_a');
  const ping = cleanMapPing(
    { mode: 'space', targetId: 't'.repeat(200), label: 'L'.repeat(200), byId: 'p_b', byName: 'Sahte' },
    'p_a', p, { now: 1000, rand: () => 0.5 }
  );
  assert.equal(ping.mode, 'local');
  assert.equal(ping.targetId.length, 64);
  assert.equal(ping.label.length, 80);
  assert.equal(ping.byId, 'p_a');
  assert.equal(ping.byName, 'P_A');
  assert.match(ping.id, /^mp_1000_/);
  assert.equal(cleanMapPing({ mode: 'tactical', targetId: 'door1' }, 'p_a', p).mode, 'tactical');
  assert.equal(cleanMapPing({ mode: 'tactical', targetId: 'door1' }, 'p_a', p).label, 'door1');
  assert.equal(cleanMapPing({ mode: 'world' }, 'p_a', p), null, 'hedefsiz');
  assert.equal(cleanMapPing({ targetId: 'door1' }, 'p_a', null), null, 'kayıtsız oyuncu');
});
