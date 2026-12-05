// v4.55: GM'in yazdığı portre yolu yoksa kırık resim yerine konuşmacının bilinen portresi
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { checkFeedPortrait, localMediaExists, portraitForSpeaker, speakerWords } from '../bridge/server/portraits.mjs';
import { makePlayer, startTable } from './helpers.mjs';

const codex = [
  { id: 'chairman_solberg', name: 'Chairman Henrik Solberg', portrait: 'assets/npc_chairman_solberg.jpg' },
  { id: 'lukas', name: 'Lukas', portrait: '/media/portrait_t005_lukas_portrait.jpg' },
  { id: 'maya', name: 'Maya' }
];
const docsDir = path.resolve('docs');
const onDisk = new Set([path.join(docsDir, 'assets', 'npc_chairman_solberg.jpg'), path.join('/m', 'portrait_t005_lukas_portrait.jpg')]);
const exists = (p) => onDisk.has(p);

test('konuşmacı adı kelimelere ayrılır, parantez içi atılır', () => {
  assert.deepEqual(speakerWords('BAŞKAN SOLBERG (ACİL YAYIN)'), ['başkan', 'solberg']);
  assert.deepEqual(speakerWords(''), []);
});

test('Tur 25: "npc_solberg.jpg" yok → kodeksteki Solberg portresi', () => {
  const r = checkFeedPortrait({ speaker: 'BAŞKAN SOLBERG (ACİL YAYIN)', portrait: 'assets/npc_solberg.jpg' }, { codexNpcs: codex, docsDir, mediaDir: '/m', exists });
  assert.equal(r.portrait, 'assets/npc_chairman_solberg.jpg');
  assert.match(r.note, /npc_solberg\.jpg" bulunamadı/);
});

test('var olan yol olduğu gibi kalır; uzak adres denetlenmez', () => {
  const ok = checkFeedPortrait({ speaker: 'LUKAS', portrait: '/media/portrait_t005_lukas_portrait.jpg' }, { codexNpcs: codex, docsDir, mediaDir: '/m', exists });
  assert.deepEqual(ok, { portrait: '/media/portrait_t005_lukas_portrait.jpg', note: null });
  assert.equal(localMediaExists('https://example.com/a.jpg', { docsDir, mediaDir: '/m', exists }), true);
  assert.equal(checkFeedPortrait({ speaker: 'X' }, {}).portrait, null);
});

test('yedeği de olmayan konuşmacı portresiz gösterilir ve GM uyarılır', () => {
  const r = checkFeedPortrait({ speaker: 'MAYA', portrait: 'assets/npc_maya.jpg' }, { codexNpcs: codex, docsDir, mediaDir: '/m', exists });
  assert.equal(r.portrait, null);
  assert.match(r.note, /portresiz/);
});

test('noktasız ı farkı eşleşmeyi bozmaz: "TARIK (TEKNİSYEN)" → kodeksteki Tarik', () => {
  const npcs = [{ id: 'tarik_gunsmith', name: 'Tarik', portrait: 'assets/npc_tarik.jpg' }];
  assert.equal(portraitForSpeaker('TARIK (TEKNİSYEN)', npcs), 'assets/npc_tarik.jpg');
  assert.equal(portraitForSpeaker('TARİK (SİLAHÇI & TEKNİSYEN)', npcs), 'assets/npc_tarik.jpg');
  assert.ok(portraitForSpeaker('UZAYLI GÖZETMEN', []), 'ı içeren bilinen anahtarlar da eşleşir');
});

test('kodekste yoksa bilinen NPC/düşman portrelerine bakılır', () => {
  assert.equal(portraitForSpeaker('MAREK (SÜRÜCÜ)', []), 'assets/npc_marek.jpg');
  assert.equal(portraitForSpeaker('Asayiş Devriyesi', []), 'assets/enemy_peacekeeper.jpg');
  assert.equal(portraitForSpeaker('', codex), null);
});

test('köprü: bozuk portre yolu akışa girmez, GM notu düşer', async () => {
  const b = await startTable([makePlayer('p1', 'Rüzgar')], { extra: { codex: { npcs: codex, intel: [], fallen: [] } } });
  try {
    const state = await b.gmReply({ turnNumber: 2, feedEntries: [{ type: 'broadcast', speaker: 'BAŞKAN SOLBERG (ACİL YAYIN)', portrait: 'assets/npc_solberg.jpg', text: 'Sokağa çıkma yasağı başladı.' }] });
    const entry = state.feed.find((e) => e.text === 'Sokağa çıkma yasağı başladı.');
    assert.equal(entry.portrait, 'assets/npc_chairman_solberg.jpg');
    const notes = JSON.parse(fs.readFileSync(path.join(b.dir, 'logs', 'gm_notes.json'), 'utf8'));
    assert.ok(notes.some((n) => n.text.includes('npc_solberg.jpg')));
  } finally {
    await b.stop();
  }
});
