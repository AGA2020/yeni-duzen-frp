// v4.70: Masa sınırları (Host) ve kodekste ilk izlenim (4 Aralık incelemesi 14, son parçalar).
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_TABLE_ROMANCE, TABLE_FIXED_ROMANCE_RULE, TABLE_ROMANCE, cleanTableLimits, tableLimitsForGm } from '../docs/client-rules.js';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

test('masa sınırları: geçersiz romantizm varsayılana döner, sınır metni temizlenir', () => {
  assert.equal(DEFAULT_TABLE_ROMANCE, 'kapali_kapi');
  assert.deepEqual(Object.keys(TABLE_ROMANCE), ['acik', 'kapali_kapi', 'yok']);
  assert.deepEqual(cleanTableLimits(null), { romance: 'kapali_kapi' });
  assert.deepEqual(cleanTableLimits({ romance: 'hepsi', lines: '   ' }), { romance: 'kapali_kapi' });
  assert.deepEqual(cleanTableLimits({ romance: 'yok', lines: 'çocuğa\n\tşiddet   yok' }), { romance: 'yok', lines: 'çocuğa şiddet yok' });
  assert.equal(cleanTableLimits({ lines: 'x'.repeat(400) }).lines.length, 240);
  const gm = tableLimitsForGm({ romance: 'yok', lines: 'işkence ayrıntısı yok' });
  assert.match(gm.hint, /^Romantizm: Yok — Romantik ilerleme yok.*Kesin sınırlar: işkence ayrıntısı yok\. Bunlara hiçbir NPC/);
  assert.match(tableLimitsForGm(undefined).hint, /^Romantizm: Kapalı kapı/);
});

test('köprü: yalnız Host değiştirir, GM her tur görür ve değişince uyarılır; kart kodekse sızmaz; ilk izlenim sabit kalır', async () => {
  const b = await startBridge({ state: baseState({ phase: 'playing', turnNumber: 1, players: { p_ali: makePlayer('p_ali', 'Ali') } }) });
  const turn = (text) => b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text }] });
  const notes = () => b.latestInbox().gmNotes.map((n) => `${n.level}:${n.text}`).join('\n');
  try {
    assert.equal((await b.rawPost('/api/table-limits', { romance: 'yok' })).status, 401, 'yalnız Host');
    await turn('Etrafa bakıyorum.');
    assert.deepEqual(b.latestInbox().tableLimits.romance, 'kapali_kapi', 'varsayılan her pakette');

    const r = await b.post('/api/table-limits', { romance: 'yok', lines: 'çocuğa şiddet yok' });
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.tableLimits, { romance: 'yok', lines: 'çocuğa şiddet yok' });
    assert.deepEqual((await b.state()).tableLimits, { romance: 'yok', lines: 'çocuğa şiddet yok' });

    await b.gmReply({
      feedEntries: [{ type: 'narration', text: 'Kapı açılıyor.' }],
      codexAdd: { npcs: [{ id: 'maya', name: 'Maya', notes: 'Sert bakışlı, yorgun bir kaçakçı.', card: { want: 'kaçmak', fear: 'Asayiş' } }] }
    });
    await turn('Maya ile konuşuyorum.');
    const pkt = b.latestInbox();
    assert.equal(pkt.tableLimits.romance, 'yok');
    assert.match(pkt.tableLimits.hint, /Kesin sınırlar: çocuğa şiddet yok/);
    assert.ok(pkt.tableLimits.hint.includes(TABLE_FIXED_ROMANCE_RULE), 'sabit kural her pakette');
    assert.match(notes(), /uyarı:Host masa sınırlarını değiştirdi → Romantizm: Yok · Kesin sınırlar: çocuğa şiddet yok/);
    assert.match(notes(), /uyarı:codexAdd\.npcs "maya": card oyunculara gideceği için atıldı/);
    let maya = (await b.state()).codex.npcs.find((n) => n.id === 'maya');
    assert.equal(maya.card, undefined, 'kart oyunculara gitmez');
    assert.equal(maya.firstImpression, 'Sert bakışlı, yorgun bir kaçakçı.', 'ilk notlar ilk izlenim olur');
    assert.equal(maya.firstImpressionTurn, 2);

    await b.gmReply({
      feedEntries: [{ type: 'narration', text: 'Maya gülümsüyor.' }],
      codexAdd: { npcs: [{ id: 'maya', notes: 'Kardeşini koruyan, sandığından yumuşak biri.', firstImpression: 'Yeni izlenim' }] }
    });
    maya = (await b.state()).codex.npcs.find((n) => n.id === 'maya');
    assert.equal(maya.firstImpression, 'Sert bakışlı, yorgun bir kaçakçı.', 'ilk izlenim değişmez');
    assert.equal(maya.notes, 'Kardeşini koruyan, sandığından yumuşak biri.');

    // Aynı değeri yeniden kaydetmek GM'i tekrar uyarmaz
    await b.post('/api/table-limits', { romance: 'yok', lines: 'çocuğa şiddet yok' });
    await turn('Devam.');
    assert.doesNotMatch(notes(), /Host masa sınırlarını değiştirdi/);
  } catch (err) {
    err.message += `\n--- bridge output ---\n${b.output}`;
    throw err;
  } finally {
    await b.stop();
  }
});

test('v4.76: sabit kural her romantizm ayarında GM ipucunda; Host kapatamaz', () => {
  assert.match(TABLE_FIXED_ROMANCE_RULE, /yalnızca erkek–kadın ya da kadın–kadın.*erkek–erkek arasında asla yok \(NPC’ler dahil/);
  for (const romance of [...Object.keys(TABLE_ROMANCE), 'gecersiz', undefined]) {
    assert.ok(tableLimitsForGm({ romance, lines: 'x' }).hint.includes(TABLE_FIXED_ROMANCE_RULE), String(romance));
  }
  assert.ok(tableLimitsForGm(null).hint.includes(TABLE_FIXED_ROMANCE_RULE));
});
