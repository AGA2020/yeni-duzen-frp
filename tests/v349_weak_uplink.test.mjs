import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFeedPatch, applyFeedPatch, buildStateSyncMessage, stateSyncForPeer, createUploadBudget, FEED_PATCH_TAIL } from '../docs/sync.js';

const entry = (i, extra = {}) => ({ id: `e${i}`, turn: Math.floor(i / 5), type: 'narration', text: `Kayıt ${i} — ${'yağmur '.repeat(30)}`, ...extra });
const feedOf = (from, to) => Array.from({ length: to - from + 1 }, (_, k) => entry(from + k));

describe('akış yaması (feed patch)', () => {
  test('kısa akış tamamen gider; uzun akışta yalnız son kayıtlar + dayanak id', () => {
    const short = feedOf(1, 10);
    assert.deepEqual(buildFeedPatch(short), { baseId: null, tail: short, total: 10 });
    const long = feedOf(1, 90);
    const p = buildFeedPatch(long);
    assert.equal(p.tail.length, FEED_PATCH_TAIL);
    assert.equal(p.baseId, `e${90 - FEED_PATCH_TAIL}`);
    assert.equal(p.tail[0].id, `e${91 - FEED_PATCH_TAIL}`);
    assert.equal(p.total, 90);
  });

  test('oyuncu yamayı kendi akışına uygular; sonuç Host\'un akışıyla birebir aynı', () => {
    const client = feedOf(1, 80);
    // Host'ta 10 yeni kayıt + son kayıtlardan birine sonradan audioUrl eklendi
    const host = feedOf(1, 90);
    host[85] = { ...host[85], audioUrl: '/media/tts_t017.ogg' };
    const merged = applyFeedPatch(client, buildFeedPatch(host));
    assert.deepEqual(merged, host);
  });

  test('Host baştan kırptıysa (90 sınırı) oyuncu da aynı uzunluğa iner', () => {
    const client = feedOf(1, 90);
    const host = feedOf(6, 95); // 5 yeni kayıt, en eski 5 kırpıldı
    assert.deepEqual(applyFeedPatch(client, buildFeedPatch(host)), host);
  });

  test('dayanak oyuncuda yoksa (çok geride kalmış) null → tam eşitleme', () => {
    const client = feedOf(1, 40);
    const host = feedOf(1, 90);
    assert.equal(applyFeedPatch(client, buildFeedPatch(host)), null);
    assert.equal(applyFeedPatch(null, buildFeedPatch(host)), null);
    assert.equal(applyFeedPatch(client, null), null);
  });

  test('state_sync: rutin güncelleme yamalı ve çok daha küçük; tam istek akışın tamamını taşır', () => {
    const state = { turnNumber: 18, phase: 'playing', players: { p1: { id: 'p1', name: 'Ali' } }, feed: feedOf(1, 90) };
    const routine = buildStateSyncMessage(state, 7);
    assert.equal(routine.state.feed, undefined);
    assert.equal(routine.feedPatch.tail.length, FEED_PATCH_TAIL);
    assert.equal(routine.rev, 7);
    const full = buildStateSyncMessage(state, 7, { full: true });
    assert.equal(full.state.feed.length, 90);
    assert.equal(full.feedPatch, undefined);
    const saved = 1 - JSON.stringify(routine).length / JSON.stringify(full).length;
    assert.ok(saved > 0.6, `rutin güncelleme en az %60 küçük olmalı (kazanç %${Math.round(saved * 100)})`);
    // Oyuncu tarafında birleşince tam durumla aynı
    const merged = applyFeedPatch(feedOf(1, 85), routine.feedPatch);
    assert.deepEqual({ ...routine.state, feed: merged }, state);
  });
});

describe('sürüm uyumu', () => {
  test('yamayı yalnız destekleyen oyuncu alır; eski sayfadaki oyuncuya tam durum gider', () => {
    const state = { turnNumber: 3, feed: feedOf(1, 60) };
    assert.ok(stateSyncForPeer({ ttsEnabled: true, feedPatch: true }, state, 1).feedPatch, 'yeni sürüm: yamalı');
    for (const prefs of [undefined, null, { ttsEnabled: true }, { feedPatch: false }]) {
      const msg = stateSyncForPeer(prefs, state, 1);
      assert.equal(msg.feedPatch, undefined, `eski/bilinmeyen oyuncu (${JSON.stringify(prefs)}): yamasız`);
      assert.equal(msg.state.feed.length, 60, 'akışın tamamı gider');
    }
  });
});

describe('yükleme bütçesi (zayıf bağlantı modu)', () => {
  test('saniyede belirlenen bayttan fazlası bekletilir; zaman geçtikçe bütçe dolar', () => {
    let t = 0;
    const budget = createUploadBudget(48 * 1024, () => t);
    assert.equal(budget.take(16 * 1024), 0);
    assert.equal(budget.take(16 * 1024), 0);
    assert.equal(budget.take(16 * 1024), 0);
    const wait = budget.take(16 * 1024);
    assert.ok(wait >= 330 && wait <= 335, `48 KB/sn'de 16 KB için ~333 ms beklenmeli (${wait})`);
    t += 2000; // 2 sn sessizlik: bütçe en fazla 1 saniyelik dolar
    assert.equal(budget.take(32 * 1024), 0);
    assert.ok(budget.take(32 * 1024) > 0, 'birikim 1 saniyelik bütçeyle sınırlı');
  });
});
