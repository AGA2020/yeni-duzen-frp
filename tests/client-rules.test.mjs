// Oyuncu tarayıcısının Host mesajlarına verdiği kararlar (docs/client-rules.js, v4.52).
// Oyun gecesi hataları: yenileyince durum gelmez, eski durum yenisini ezer, zar spinner'ı takılır,
// ses dosyası yarım kalır, eski efekt yeniden patlar, okuma imleci yanlış yere atlar.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLIENT_FIRST_JOIN_TRIES, CLIENT_RETRY_DELAYS, HOST_SILENCE_MS, addMediaChunk, alreadyHeardAudioIds, audioCueDecision,
  cleanGatheringPayload, cleanTypingIds, freshOneShots, hostSilent, isValidMediaChunk, narrationBlocked, nextVnIndex,
  pingNeedsResync, planStateSync, retryPlan, rollSpinResolution, shouldNotifyTurn,
  turnSubmissionStillPending
} from '../docs/client-rules.js';
import { buildStateSyncMessage } from '../docs/sync.js';

const feed = (n, from = 1) => Array.from({ length: n }, (_, i) => ({ id: `f${from + i}`, text: `kayıt ${from + i}` }));

test('durum eşitleme: tam durum olduğu gibi uygulanır, sürüm ileri gider', () => {
  const state = { phase: 'playing', feed: feed(3) };
  const plan = planStateSync({ type: 'state_sync', rev: 7, state }, null, 3);
  assert.equal(plan.kind, 'full');
  assert.equal(plan.state, state);
  assert.equal(plan.rev, 7);
});

test('durum eşitleme: geç gelen eski sürüm numarası geri almaz', () => {
  assert.equal(planStateSync({ rev: 4, state: {} }, null, 9).rev, 9);
  assert.equal(planStateSync({ state: {} }, null, 9).rev, 9, 'sürümsüz mesaj sürümü değiştirmez');
  assert.equal(planStateSync({ state: {} }, null, undefined).rev, 0);
  assert.equal(planStateSync({ type: 'state_sync' }, null, 0), null, 'durumsuz mesaj yok sayılır');
});

test('durum eşitleme: akış yaması elimizdeki akışa oturur (Host ile gerçek gidiş-dönüş)', () => {
  const hostFeed = feed(30);
  const mine = { phase: 'playing', feed: hostFeed.slice(0, 25) };
  const msg = buildStateSyncMessage({ phase: 'gm_thinking', feed: hostFeed }, 12);
  assert.ok(msg.feedPatch, 'Host yamalı gönderir');
  const plan = planStateSync(msg, mine, 11);
  assert.equal(plan.kind, 'patched');
  assert.deepEqual(plan.state.feed.map((e) => e.id), hostFeed.map((e) => e.id));
  assert.equal(plan.state.phase, 'gm_thinking');
  assert.equal(plan.rev, 12);
});

test('durum eşitleme: yama oturmazsa (ilk bağlantı, çok geride) durum uygulanmaz, tam durum istenir', () => {
  const msg = buildStateSyncMessage({ phase: 'playing', feed: feed(60) }, 20);
  assert.deepEqual(planStateSync(msg, null, 0), { resync: true }, 'elimizde durum yok');
  assert.deepEqual(planStateSync(msg, { feed: feed(10) }, 5), { resync: true }, 'dayanak kayıt bizde yok');
});

test('ping: Host sürüm, evre ya da tur olarak öndeyse tam durum istenir', () => {
  const state = { phase: 'playing', turnNumber: 4 };
  assert.equal(pingNeedsResync({ rev: 5, phase: 'playing', turn: 4 }, state, 5), false);
  assert.equal(pingNeedsResync({ rev: 6 }, state, 5), true);
  assert.equal(pingNeedsResync({ rev: 6 }, null, 5), true, 'durumu olmayan oyuncu da sürüme göre ister');
  assert.equal(pingNeedsResync({ rev: 4, phase: 'gm_thinking' }, state, 5), true);
  assert.equal(pingNeedsResync({ turn: 5 }, state, 5), true);
  assert.equal(pingNeedsResync({ turn: 0 }, { phase: 'lobby' }, 0), false, 'tur numarası yoksa 0');
  assert.equal(pingNeedsResync({ phase: 'playing', turn: 9 }, null, 0), false, 'durum yoksa evre/tur kıyaslanmaz');
  assert.equal(pingNeedsResync(null, state, 0), false);
});

test('yazıyor bilgisi: yalnız metin kimlikler', () => {
  assert.deepEqual(cleanTypingIds(['p_a', 3, null, 'p_b', { id: 'x' }]), ['p_a', 'p_b']);
  assert.equal(cleanTypingIds('p_a'), null);
});

test('anlatıcı sesi: kapalıysa, intro açıksa ya da zaten çaldıysa çalmaz; inmediyse inince çalar', () => {
  const cue = { entryId: 'e1', url: 'assets/tts/e1.wav' };
  assert.equal(audioCueDecision(cue, { playable: true }), 'play');
  assert.equal(audioCueDecision(cue, { playable: false }), 'late');
  assert.equal(audioCueDecision(cue, { ttsEnabled: false, playable: true }), 'skip');
  assert.equal(audioCueDecision(cue, { introOpen: true, playable: true }), 'skip');
  assert.equal(audioCueDecision(cue, { alreadyPlayed: true, playable: true }), 'skip');
  assert.equal(audioCueDecision({ entryId: 'e1' }, { playable: true }), 'skip');
  assert.equal(audioCueDecision({ url: 'x' }, { playable: true }), 'skip');
});

test('medya parçaları: sırası karışık ve tekrarlı gelse de dosya bir kez, doğru sırayla birleşir', () => {
  const chunks = new Map();
  const send = (idx, data) => addMediaChunk(chunks, { key: 'a.wav', idx, total: 3, mime: 'audio/wav', data });
  assert.deepEqual(send(2, 'C'), { complete: false, received: 1, total: 3 });
  assert.deepEqual(send(2, 'X'), { complete: false, received: 1, total: 3 }, 'aynı parça iki kez sayılmaz');
  assert.equal(send(0, 'A').complete, false);
  const done = send(1, 'B');
  assert.equal(done.complete, true);
  assert.deepEqual(done.parts, ['A', 'B', 'C']);
  assert.equal(done.mime, 'audio/wav');
  assert.equal(chunks.has('a.wav'), false, 'tamamlanan dosya bekleyenlerden çıkar');
});

test('medya parçaları: toplam değişirse (Host yeniden gönderdi) baştan başlar; dosyalar karışmaz', () => {
  const chunks = new Map();
  addMediaChunk(chunks, { key: 'a.wav', idx: 0, total: 3, data: 'eski' });
  addMediaChunk(chunks, { key: 'b.png', idx: 0, total: 2, data: 'B0' });
  assert.equal(addMediaChunk(chunks, { key: 'a.wav', idx: 0, total: 2, data: 'A0' }).received, 1);
  const a = addMediaChunk(chunks, { key: 'a.wav', idx: 1, total: 2, data: 'A1' });
  assert.deepEqual(a.parts, ['A0', 'A1']);
  assert.equal(chunks.get('b.png').received, 1, 'diğer dosya etkilenmez');
});

test('medya parçaları: bozuk parça yok sayılır; dosya delikli tamamlanamaz', () => {
  for (const bad of [
    { idx: 0, total: 2 },
    { key: 'a', idx: 1.5, total: 2 },
    { key: 'a', idx: 0, total: 0 },
    { key: 'a', idx: 0, total: 2.5 },
    { key: 'a', idx: -1, total: 2 },
    { key: 'a', idx: 5, total: 2 },
    { key: 'a', idx: '0', total: 2 }
  ]) {
    assert.equal(isValidMediaChunk(bad), false, JSON.stringify(bad));
  }
  const chunks = new Map();
  addMediaChunk(chunks, { key: 'a', idx: 0, total: 2, data: 'A0' });
  assert.deepEqual(addMediaChunk(chunks, { key: 'a', idx: 7, total: 2, data: 'x' }), { complete: false, ignored: true });
  assert.equal(chunks.get('a').received, 1, 'aralık dışı parça dosyayı "tamamlanmış" saydıramaz');
});

test('tur gönderimi: Host aldıysa, evre/tur/dönem değiştiyse bekleyen gönderim düşer', () => {
  const sub = { id: 's1', phase: 'playing', turnNumber: 3, epoch: 2 };
  const base = { phase: 'playing', turnNumber: 3, turnSubmissionEpoch: 2 };
  assert.equal(turnSubmissionStillPending(sub, base), true);
  assert.equal(turnSubmissionStillPending(sub, { ...base, turnSubmissions: { s1: { ok: true } } }), false);
  assert.equal(turnSubmissionStillPending(sub, { ...base, phase: 'gm_thinking' }), false);
  assert.equal(turnSubmissionStillPending(sub, { ...base, turnNumber: 4 }), false);
  assert.equal(turnSubmissionStillPending(sub, { ...base, turnSubmissionEpoch: 3 }), false);
  assert.equal(turnSubmissionStillPending({ ...sub, epoch: null }, { phase: 'playing', turnNumber: 3 }), true, 'dönemsiz eski durum');
  assert.equal(turnSubmissionStillPending({ ...sub, turnNumber: 0 }, { phase: 'playing', turnSubmissionEpoch: 2 }), true, 'tur numarası yoksa 0');
  assert.equal(turnSubmissionStillPending(null, base), false);
});

test('okuma imleci: ilk durumda sona; yeni tur gelince yeni turun ilk bloğuna; bloklar azalınca sona', () => {
  assert.equal(nextVnIndex({ isFirstSnapshot: true, vnIndex: 0, prevStoryCount: 0, newStoryCount: 12 }), 11);
  assert.equal(nextVnIndex({ isFirstSnapshot: false, vnIndex: -1, prevStoryCount: 5, newStoryCount: 5 }), 4);
  assert.equal(nextVnIndex({ isFirstSnapshot: false, vnIndex: 3, prevStoryCount: 8, newStoryCount: 11 }), 8, 'oyuncu geride okuyor olsa da yeni turun başına');
  assert.equal(nextVnIndex({ isFirstSnapshot: false, vnIndex: 3, prevStoryCount: 8, newStoryCount: 8 }), 3, 'yeni blok yoksa yerinde kalır');
  assert.equal(nextVnIndex({ isFirstSnapshot: false, vnIndex: 9, prevStoryCount: 10, newStoryCount: 4 }), 3, 'sıfırlanan kampanya');
  assert.equal(nextVnIndex({ isFirstSnapshot: true, vnIndex: 0, prevStoryCount: 0, newStoryCount: 0 }), 0);
});

test('tek seferlik efektler: sayfayı yenileyen eski efekti yeniden görmez, yalnız "görüldü" sayar', () => {
  const state = {
    lastSfx: { id: 's1', cue: 'explosion' },
    lastCodexUnlock: { id: 'c1', names: ['Solberg'] },
    lastCritRoll: { id: 'r1', outcome: 'crit' }
  };
  const seen = { sfx: new Set(), codex: new Set(), crit: new Set() };
  assert.deepEqual(freshOneShots(state, seen, true), { markSeen: { sfx: 's1', codex: 'c1', crit: 'r1' }, fire: {} });
});

test('tek seferlik efektler: yeni olanlar bir kez oynar; görülmüş olan tekrar oynamaz', () => {
  const state = {
    lastSfx: { id: 's2', cue: 'alarm' },
    lastCodexUnlock: { id: 'c1', names: [] },
    lastCritRoll: { id: 'r2', outcome: 'fumble' }
  };
  const seen = { sfx: new Set(['s1']), codex: new Set(['c1']), crit: new Set() };
  const out = freshOneShots(state, seen, false);
  assert.deepEqual(out.markSeen, { sfx: 's2', crit: 'r2' });
  assert.equal(out.fire.sfx.cue, 'alarm');
  assert.equal(out.fire.crit.outcome, 'fumble');
  assert.ok(!out.fire.codex);
});

test('tek seferlik efektler: sesi olmayan efekt harcanmaz (ses sonradan gelirse çalar)', () => {
  const seen = { sfx: new Set(), codex: new Set(), crit: new Set() };
  assert.deepEqual(freshOneShots({ lastSfx: { id: 's3' } }, seen, false), { markSeen: {}, fire: {} });
  assert.equal(freshOneShots({ lastSfx: { id: 's3', cue: 'door' } }, seen, false).fire.sfx.cue, 'door');
  assert.deepEqual(freshOneShots({}, seen, false), { markSeen: {}, fire: {} });
  assert.deepEqual(freshOneShots(null, null, false), { markSeen: {}, fire: {} });
});

test('"sıra sende" sesi: yalnız GM düşünürken yeni anlatı gelince', () => {
  assert.equal(shouldNotifyTurn('gm_thinking', 5, { phase: 'playing', feed: feed(7) }), true);
  assert.equal(shouldNotifyTurn('gm_thinking', 5, { phase: 'gm_thinking', feed: feed(7) }), false, 'GM hâlâ düşünüyor');
  assert.equal(shouldNotifyTurn('playing', 5, { phase: 'playing', feed: feed(7) }), false, 'oyuncu sohbeti');
  assert.equal(shouldNotifyTurn('gm_thinking', 7, { phase: 'playing', feed: feed(7) }), false, 'yeni kayıt yok');
});

test('zar spinner\'ı: çözülen zarın sonucu gösterilir; zar artık beklenmiyorsa takılı kalmaz', () => {
  const result = { total: 9, outcome: 'success' };
  assert.deepEqual(
    rollSpinResolution({ phase: 'playing', pendingRolls: [{ id: 'r1', resolved: true, result }] }, 'r1'),
    { action: 'finish', roll: result },
    'evre ilerlemiş olsa da sonuç önce gösterilir'
  );
  assert.equal(rollSpinResolution({ phase: 'awaiting_roll', pendingRolls: [{ id: 'r1' }] }, 'r1'), null, 'hâlâ bekliyor');
  assert.deepEqual(rollSpinResolution({ phase: 'awaiting_roll', pendingRolls: [{ id: 'r2' }] }, 'r1'), { action: 'stop' }, 'zarım listeden kalktı');
  assert.deepEqual(rollSpinResolution({ phase: 'gm_thinking', pendingRolls: [{ id: 'r1' }] }, 'r1'), { action: 'stop' }, 'tur ilerledi');
  assert.deepEqual(rollSpinResolution({ phase: 'awaiting_roll', pendingRolls: [{ id: 'r1', resolved: true }] }, 'r1'), null, 'sonuçsuz çözüm: bekle');
  assert.deepEqual(rollSpinResolution({}, 'r1'), { action: 'stop' });
});

test('yeniden bağlanma: ilk girişte birkaç denemede vazgeçer; girmiş oyuncu artan aralıkla hep dener', () => {
  for (let a = 1; a <= CLIENT_FIRST_JOIN_TRIES; a++) assert.equal(retryPlan(a, false).giveUp, false);
  assert.deepEqual(retryPlan(CLIENT_FIRST_JOIN_TRIES + 1, false), { giveUp: true });
  const delays = [1, 2, 3, 4, 5, 6, 50].map((a) => retryPlan(a, true));
  assert.ok(delays.every((d) => !d.giveUp));
  assert.deepEqual(delays.map((d) => d.delay), [...CLIENT_RETRY_DELAYS, CLIENT_RETRY_DELAYS.at(-1), CLIENT_RETRY_DELAYS.at(-1)]);
  assert.equal(retryPlan(0, true).delay, CLIENT_RETRY_DELAYS[0]);
});

test('Host sessizliği: eşik aşılınca bağlantı ölü sayılır', () => {
  assert.equal(hostSilent(100_000, 100_000 - HOST_SILENCE_MS), false);
  assert.equal(hostSilent(100_000, 100_000 - HOST_SILENCE_MS - 1), true);
  assert.equal(hostSilent(HOST_SILENCE_MS + 1, undefined), true, 'hiç mesaj gelmediyse');
});

test('toplanma durumu temizleme: yalnız çevrimiçi metin kimlikler hazır kalır', () => {
  assert.deepEqual(
    cleanGatheringPayload({ active: 1, onlineIds: ['p_a', 42, '', 'p_b'], readyIds: ['p_a', 'p_offline', null] }),
    { active: true, onlineIds: ['p_a', 'p_b'], readyIds: ['p_a'] }
  );
  assert.deepEqual(cleanGatheringPayload(null), { active: false, onlineIds: [], readyIds: [] });
});

test('v4.54 anlatıcı sesi: toplanma lobisi, intro ya da lobi ekranı açıkken kendiliğinden çalmaz', () => {
  assert.equal(narrationBlocked({}), false);
  assert.equal(narrationBlocked({ gatheringActive: true }), true);
  assert.equal(narrationBlocked({ introOpen: true }), true);
  assert.equal(narrationBlocked({ lobbyOpen: true }), true);
  assert.equal(narrationBlocked(), false);
});

test('v4.54 devam eden oturum: Host açılışta akıştaki eski sesleri "duyulmuş" sayar', () => {
  const feed = [{ id: 'a', audioUrl: '/media/a.wav' }, { id: 'b' }, { audioUrl: '/media/c.wav' }, null, { id: 'd', audioUrl: '/media/d.wav' }];
  assert.deepEqual(alreadyHeardAudioIds(feed), ['a', 'd']);
  assert.deepEqual(alreadyHeardAudioIds(undefined), []);
});
