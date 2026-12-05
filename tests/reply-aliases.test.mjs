// v4.55: GM'in uydurduğu alan adları (4 Aralık oturumu, Tur 24–27) sessizce kaybolmasın
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ambientMoodFromHint, normalizeReplyAliases } from '../bridge/server/reply-aliases.mjs';
import { checkReply } from '../bridge/reply-check.mjs';
import { makePlayer, startTable } from './helpers.mjs';

// Tur 25'in cevabının biçimi (metinler kısaltıldı)
const tur25 = () => ({
  sessionId: 's', requestId: 'r', turnNumber: 25, status: 'ok', promptHint: 'Sıradaki hamle?',
  scenePatch: {
    title: 'Eski Tren Hattı Alt Geçidi',
    location: 'Eski Tren Hattı Alt Geçidi',
    time: 'Gece 04:11 · Mutlak Sokağa Çıkma Yasağı',
    video: 'assets/crisis_tunnel_escape.mp4',
    coverAvailable: 'half',
    atmosphere: 'alert',
    audioCue: { ambience: 'underground_shelter', sfx: 'radio_burst', radio: true }
  },
  clockPatches: [
    { op: 'remove', id: 'tower_window' },
    { op: 'add', id: 'city_sweep', label: 'Mutlak Tarama', kind: 'danger', segments: 6, filled: 1 }
  ]
});

test('scenePatch.video / location / time / audioCue ve clockPatches doğru alanlara çevrilir', () => {
  const reply = tur25();
  const { fixes, unknown } = normalizeReplyAliases(reply);
  assert.equal(reply.scenePatch.mediaUrl, 'assets/crisis_tunnel_escape.mp4');
  assert.equal(reply.scenePatch.mediaType, 'video');
  assert.equal(reply.scenePatch.subtitle, 'Eski Tren Hattı Alt Geçidi · Gece 04:11 · Mutlak Sokağa Çıkma Yasağı');
  assert.equal(reply.sfx, 'radio_burst');
  assert.equal(reply.sectorPatch.ambientMood, 'hq_quiet');
  assert.deepEqual(reply.clockPatch, { remove: ['tower_window'], add: [{ id: 'city_sweep', label: 'Mutlak Tarama', kind: 'danger', segments: 6, filled: 1 }] });
  for (const k of ['video', 'location', 'time', 'audioCue']) assert.equal(Object.hasOwn(reply.scenePatch, k), false, k);
  assert.equal(Object.hasOwn(reply, 'clockPatches'), false);
  assert.equal(fixes.length, 4);
  assert.deepEqual(unknown, [], 'status ve promptHint zararsız sayılır, not düşülmez');
});

test('GM doğru alanı da yazdıysa yanlış adlı alan onu ezmez', () => {
  const reply = {
    scenePatch: { mediaUrl: '/media/a.jpg', mediaType: 'image', video: 'assets/x.mp4', subtitle: 'Doğrusu', location: 'Yanlış' },
    clockPatch: { tick: { a: 1 } },
    clockPatches: [{ op: 'advance', id: 'b', delta: 2 }],
    sfx: 'gunfire'
  };
  normalizeReplyAliases(reply);
  assert.equal(reply.scenePatch.mediaUrl, '/media/a.jpg');
  assert.equal(reply.scenePatch.mediaType, 'image');
  assert.equal(reply.scenePatch.subtitle, 'Doğrusu');
  assert.deepEqual(reply.clockPatch, { tick: { a: 1 } });
  assert.equal(reply.sfx, 'gunfire');
});

test('ilerletme listesi tick nesnesine toplanır; tanınmayan alanlar raporlanır', () => {
  const reply = { clockPatches: [{ op: 'advance', id: 'w', delta: 1 }, { op: 'advance', id: 'w' }], scenePatch: { weather: 'yağmur' }, mood: 'x' };
  const { unknown } = normalizeReplyAliases(reply);
  assert.deepEqual(reply.clockPatch, { tick: { w: 2 } });
  assert.deepEqual(unknown.sort(), ['mood', 'scenePatch.weather']);
  assert.deepEqual(normalizeReplyAliases(null), { fixes: [], unknown: [] });
});

test('ortam adı ses motorunun ruh haline çevrilir', () => {
  assert.equal(ambientMoodFromHint('combat_tension'), 'combat');
  assert.equal(ambientMoodFromHint('rain_night'), 'rain_dystopia');
  assert.equal(ambientMoodFromHint('underground_shelter'), 'hq_quiet');
  assert.equal(ambientMoodFromHint('stealth'), 'tension');
  assert.equal(ambientMoodFromHint('propaganda yayını'), 'broadcast');
  assert.equal(ambientMoodFromHint('bilinmez'), null);
  assert.equal(ambientMoodFromHint(undefined), null);
});

test('taslak denetimi (check-reply) aynı uyarıları verir ve taslağı değiştirmez', () => {
  const reply = tur25();
  const state = { pendingGmRequest: { requestId: 'r' }, gmSessionId: 's', players: {}, scene: { title: 'Eski' } };
  const report = checkReply(reply, state);
  assert.ok(report.warnings.some((w) => w.includes('scenePatch.video')), report.warnings.join('\n'));
  assert.ok(report.warnings.some((w) => w.includes('clockPatches')));
  assert.equal(reply.scenePatch.video, 'assets/crisis_tunnel_escape.mp4', 'taslak yerinde kalır');
});

test('köprü: Tur 25 biçimindeki cevap uygulanır — klip, alt başlık, sayaç ve GM notu', async () => {
  const b = await startTable([makePlayer('p1', 'Rüzgar')], { extra: { clocks: [{ id: 'tower_window', label: 'Kule', kind: 'danger', segments: 6, filled: 3 }] } });
  try {
    const { sessionId, requestId, ...rest } = tur25();
    const state = await b.gmReply({ ...rest, turnNumber: 2 });
    assert.equal(state.scene.mediaUrl, 'assets/crisis_tunnel_escape.mp4');
    assert.equal(state.scene.mediaType, 'video');
    assert.match(state.scene.subtitle, /Gece 04:11/);
    assert.equal(Object.hasOwn(state.scene, 'video'), false);
    assert.deepEqual(state.clocks.map((c) => c.id), ['city_sweep']);
    const notes = JSON.parse(fs.readFileSync(path.join(b.dir, 'logs', 'gm_notes.json'), 'utf8'));
    assert.ok(notes.some((n) => n.text.includes('scenePatch.video')), JSON.stringify(notes));
    assert.ok(notes.some((n) => n.text.includes('clockPatches')));
  } finally {
    await b.stop();
  }
});
