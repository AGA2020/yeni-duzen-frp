// v4.93: 6 Aralık: Kuzgun (kadın) etiketinde tanıdık ad/söz olmadığı için varsayılan erkek sesi aldı ve
// Tur 24–43 boyunca öyle okundu; GM'in yazdığı "female_warm" tanınmadı. Ses artık NPC'nin cinsiyetine uyar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bindNpcVoices, cleanVoiceName, inferNpcGender, parseGender, voiceGender, voiceProfileFor, voiceRequest } from '../bridge/server/npc-identity.mjs';
import { makePlayer, startTable } from './helpers.mjs';

const KUZGUN = {
  id: 'kuzgun_suna',
  name: 'Kuzgun (Anadolu Dağ Hattı)',
  role: 'Anadolu Direniş Sinyali',
  notes: "Sektör 04'e yıllar sonra ulaşan kırık kısa dalga hattındaki soğukkanlı kadın ses."
};

test('cinsiyet: GM yazımı, ad listesi, dosyadaki tanım', () => {
  assert.equal(parseGender('Kadın'), 'f');
  assert.equal(parseGender('female_warm'), 'f');
  assert.equal(parseGender('erkek sesi'), 'm');
  assert.equal(parseGender('male'), 'm');
  assert.equal(parseGender('robot'), null);
  assert.deepEqual(voiceRequest('female_warm'), { gender: 'f' });
  assert.deepEqual(voiceRequest('kore'), { voice: 'Kore' });
  assert.equal(voiceRequest('robot'), null);
  assert.equal(cleanVoiceName('female_warm'), 'Aoede');
  assert.equal(voiceGender('Kore'), 'f');
  assert.equal(voiceGender('Fenrir'), 'm');
  assert.equal(voiceGender('robot'), null);

  assert.equal(inferNpcGender(KUZGUN), 'f', 'dosyada "kadın ses"');
  assert.equal(inferNpcGender({ name: 'Kuzgun' }, 'KUZGUN / SUNA KAYA (KISA DALGA)'), 'f', 'etiketteki ad');
  assert.equal(inferNpcGender({ name: 'Lukas', notes: 'Kız kardeşini arıyor.' }), 'm', 'kız kardeşi başkasını anlatır');
  assert.equal(inferNpcGender({ name: 'İhtiyar Bağcı Hakkı' }), 'm');
  assert.equal(inferNpcGender({ name: 'Gölge', notes: 'Yaşlı bir adam, tek gözü kör.' }), 'm');
  assert.equal(inferNpcGender({ name: 'Gölge', gender: 'kadın', notes: 'Yaşlı bir adam kılığında.' }), 'f', 'kodeks gender önce gelir');
  assert.equal(inferNpcGender({ name: 'Gölge', notes: 'Kimse yüzünü görmedi.' }), null);
});

test('ses cinsiyete uyar; yanlış hatırlanan ses düzelir; GM seçimi korunur; belirsizse GM uyarılır', () => {
  const state = { codex: { npcs: [KUZGUN, { id: 'maya', name: 'Maya' }, { id: 'golge', name: 'Gölge' }] }, voiceMemory: {} };
  const first = [{ type: 'npc', speaker: 'KUZGUN / SUNA KAYA (KISA DALGA)', text: 'Dinliyorum.' }];
  assert.deepEqual(bindNpcVoices(state, first, [{}]), []);
  assert.equal(voiceGender(first[0].voice), 'f', 'ilk replikte kadın sesi');

  // Eski kampanya: hafızada erkek ses kalmış → kadın sesine döner, başka NPC'nin sesi seçilmez
  state.voiceMemory = { 'id:kuzgun_suna': { voiceName: 'Fenrir', filter: 'clean', style: 'x' }, 'id:maya': { voiceName: 'Aoede', filter: 'clean', style: 'y' } };
  const again = [{ type: 'npc', speaker: 'Kuzgun', text: 'Geliyorum.' }];
  bindNpcVoices(state, again, [{}]);
  assert.equal(voiceGender(again[0].voice), 'f');
  assert.notEqual(again[0].voice, 'Aoede', 'Maya\'nın sesi alınmaz');
  assert.equal(voiceProfileFor(state, again[0]).voiceName, again[0].voice);
  assert.equal('pinned' in voiceProfileFor(state, again[0]), false, 'TTS profiline köprü işareti gitmez');

  // GM'in açıkça seçtiği ses çıkarımla ezilmez
  const pinned = [{ type: 'npc', speaker: 'Kuzgun', text: 'x' }];
  bindNpcVoices(state, pinned, [{ voice: 'Orus' }]);
  assert.equal(pinned[0].voice, 'Orus');
  const after = [{ type: 'npc', speaker: 'Kuzgun', text: 'y' }];
  bindNpcVoices(state, after, [{}]);
  assert.equal(after[0].voice, 'Orus', 'GM seçimi kalır');
  // "female_warm" gibi cinsiyet isteği sesi cinsiyete döndürür
  const female = [{ type: 'npc', speaker: 'Kuzgun', text: 'z' }];
  assert.deepEqual(bindNpcVoices(state, female, [{ voice: 'female_warm' }]), []);
  assert.equal(voiceGender(female[0].voice), 'f');

  // Kayan yayın tipinde kadın: yayın filtresi kalır, ses kadın
  const radio = [{ type: 'broadcast', speaker: 'SUNA KAYA', text: 'Hat açık.' }];
  bindNpcVoices({ codex: { npcs: [] }, voiceMemory: {} }, radio, [{}]);
  assert.equal(voiceGender(radio[0].voice), 'f');

  // Cinsiyeti belli olmayan kayıtlı NPC: GM'e bir kez not
  const golge = [{ type: 'npc', speaker: 'Gölge', text: '...' }];
  const notes = bindNpcVoices(state, golge, [{}]);
  assert.equal(notes.length, 1);
  assert.match(notes[0], /Gölge için cinsiyet belli değil.*codexAdd\.npcs\[\]\.gender/);
  assert.deepEqual(bindNpcVoices(state, [{ type: 'npc', speaker: 'Gölge', text: '!' }], [{}]), [], 'ikinci replikte not yok');
});

test('köprü: codexAdd gender kadın/erkek olarak saklanır ve sesi belirler', async () => {
  const b = await startTable([makePlayer('p1', 'Ali')]);
  try {
    const state = await b.gmReply({
      turnNumber: 1,
      codexAdd: { npcs: [{ id: 'golge', name: 'Gölge', role: 'Kaçakçı', gender: 'F' }, { id: 'tilki', name: 'Tilki', gender: 'uzaylı' }] },
      feedEntries: [{ type: 'npc', speaker: 'Gölge', text: 'Paran var mı?' }]
    });
    assert.equal(state.codex.npcs.find((n) => n.id === 'golge').gender, 'kadın');
    assert.equal('gender' in state.codex.npcs.find((n) => n.id === 'tilki'), false, 'tanınmayan cinsiyet atılır');
    const line = state.feed.find((e) => e.speaker === 'Gölge');
    assert.equal(line.npcId, 'golge');
    assert.equal(voiceGender(line.voice), 'f');
  } finally {
    await b.stop();
  }
});
