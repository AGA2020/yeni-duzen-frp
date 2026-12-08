// v4.61: bölüm sonu jeneriği (20b) ve NPC kimliği / sabit ses (28–29). v4.62: kapanışta yazı kutusundaki taslak taşınır (20a).
// 4 Aralık: kapanış sıradan bir tur gibi geldi; Kael iki farklı etiketle konuştu, Maya'nın ilk replikleri başka sesle okundu.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CREDITS_AUDIO_WAIT_MS, chapterNumberOf, creditLineMs, creditsLineAction, creditsPlan, shouldCueTurnSent } from '../docs/client-rules.js';
import { bindNpcVoices, cleanVoiceName, npcForSpeaker, voiceProfileFor } from '../bridge/server/npc-identity.mjs';
import { pickVoiceForEntry } from '../bridge/tts.mjs';
import { carryDraftAtClose, draftForTurn } from '../docs/sync.js';
import { npcVoices } from '../bridge/writing-aid.mjs';
import { makePlayer, startTable } from './helpers.mjs';

const CODEX = [
  { id: 'kael', name: 'Asayiş Subayı Kael' },
  { id: 'maya', name: 'Maya' },
  { id: 'demir', name: 'Çavuş Demir' },
  { id: 'tarik', name: 'Tarık', voice: 'Orus' }
];

test('bölüm numarası: alan, tehdit etiketi, özet ya da sahne başlığından', () => {
  assert.equal(chapterNumberOf({ chapter: 3 }), 3);
  assert.equal(chapterNumberOf({ sector: { threatLabel: 'BÖLÜM 2 · KONSOL AÇILDI' } }), 2);
  assert.equal(chapterNumberOf({ recap: { title: 'Önceki Bölümde — Bölüm 4: Kül' } }), 4);
  assert.equal(chapterNumberOf({ scene: { title: 'Liman' } }), null);
});

test('jenerik yalnız bölüm kapandığı an oynar; satırlar kapanış cevabından, özet sonda', () => {
  const feed = [
    { id: 'a', turn: 27, type: 'narration', text: 'Eski tur.' },
    { id: 'c1', turn: 27, type: 'narration', text: 'Konvoy tünelde durdu.' },
    { id: 'c2', turn: 27, type: 'npc', speaker: 'Marek', text: 'Uyuyun.' },
    { id: 's', turn: 27, type: 'system', text: 'OTURUM SONU' }
  ];
  const before = { phase: 'gm_thinking', sessionClosing: { turn: 27 }, feed: feed.slice(0, 1) };
  const after = { phase: 'playing', feed, sector: { threatLabel: 'BÖLÜM 2' }, recap: { title: 'Önceki Bölümde', summary: 'Ekip tünelde.' }, sessionClosed: { turn: 27, at: 't1', feedIds: ['c1', 'c2'] } };
  const plan = creditsPlan(before, after);
  assert.equal(plan.chapter, 2);
  assert.equal(plan.key, 't1');
  assert.deepEqual(plan.lines.map(({ parentId, speaker, text }) => ({ parentId, speaker, text })), [
    { parentId: 'c1', speaker: '', text: 'Konvoy tünelde durdu.' }, { parentId: 'c2', speaker: 'Marek', text: 'Uyuyun.' }
  ]);
  assert.deepEqual(plan.recap, { title: 'Önceki Bölümde', summary: 'Ekip tünelde.' });
  assert.equal(creditsPlan(null, after), null, 'sayfa yeni açıldı: jenerik kendiliğinden oynamaz');
  assert.equal(creditsPlan(after, after), null, 'zaten kapalıydı');
  assert.equal(creditsPlan(before, before), null);
  const noIds = creditsPlan(before, { ...after, sessionClosed: { turn: 27, at: 't2' } });
  assert.equal(noIds.lines.length, 3, 'kimlik yoksa o turun anlatı/NPC satırları');
  assert.equal(creditLineMs('kısa'), 4000);
  assert.equal(creditLineMs('x'.repeat(1000)), 14000);
});

test('oturum kapanışı GM\'e gidince "GM\'e iletildi" telsizi çalmaz', () => {
  assert.equal(shouldCueTurnSent('playing', { phase: 'gm_thinking', turnNumber: 9, sessionClosing: { turn: 9 } }, 8), false);
});

test('Hazır verilmemiş taslak: kapanışta işaretlenir, yeni oturumun turunda bir kez geri gelir', () => {
  const typing = { turn: 27, text: 'Tünelin ağzına mayın döşüyorum', style: 'temkinli' };
  const marked = carryDraftAtClose(typing, 27);
  assert.equal(marked.carry, true);
  assert.equal(draftForTurn(typing, 28), null, 'işaretsiz taslak yeni tura gelmez');
  assert.deepEqual(draftForTurn(marked, 28), { text: 'Tünelin ağzına mayın döşüyorum', speech: '', style: 'temkinli', carried: true });
  assert.equal(draftForTurn(marked, 27).carried, undefined, 'aynı turda sıradan taslak');
  assert.equal(carryDraftAtClose({ turn: 12, text: 'eski tur' }, 27), null, 'eski turların taslağı taşınmaz');
  assert.equal(carryDraftAtClose({ turn: 27, text: '  ' }, 27), null, 'boş taslak');
  assert.equal(carryDraftAtClose(marked, 27), null, 'zaten işaretli');
  assert.equal(carryDraftAtClose(null, 27), null);
});

test('NPC kimliği: etiket değişse de aynı kodeks kaydı; unvanlar kişiyi belirlemez', () => {
  assert.equal(npcForSpeaker('SUBAY KAEL (ESİR)', CODEX).id, 'kael');
  assert.equal(npcForSpeaker('ASAYİŞ SUBAYI KAEL', CODEX).id, 'kael');
  assert.equal(npcForSpeaker('MAYA (KURTARILAN GENÇ)', CODEX).id, 'maya');
  assert.equal(npcForSpeaker('TARIK', CODEX).id, 'tarik');
  assert.equal(npcForSpeaker('ASAYİŞ SUBAYI', CODEX), null, 'yalnız unvan: kimse');
  assert.equal(npcForSpeaker('Genç kız', CODEX, 'maya').id, 'maya', 'GM npcId yazarsa o');
  assert.equal(cleanVoiceName('kore'), 'Kore');
  assert.equal(cleanVoiceName('Kadın'), 'Aoede');
  assert.equal(cleanVoiceName('robot'), null);
  assert.equal(pickVoiceForEntry({ type: 'npc', speaker: 'KURTARILAN GENÇ KIZ' }).voiceName, 'Aoede', 'kız etiketi kadın sesi');
});

test('sabit ses: ilk alınan ses hatırlanır; GM ya da kodeks sesi önce gelir; tanınmayan ses notu', () => {
  const state = { codex: { npcs: CODEX } };
  const first = [{ type: 'npc', speaker: 'ASAYİŞ SUBAYI KAEL', text: 'Dur!' }];
  bindNpcVoices(state, first, [{}]);
  assert.equal(first[0].npcId, 'kael');
  const kaelVoice = first[0].voice;
  const later = [{ type: 'npc', speaker: 'SUBAY KAEL (ESİR)', text: 'Konuşmayacağım.' }];
  bindNpcVoices(state, later, [{}]);
  assert.equal(later[0].voice, kaelVoice, 'etiket değişti, ses aynı');
  assert.equal(voiceProfileFor(state, later[0]).voiceName, kaelVoice);
  assert.equal(pickVoiceForEntry({ ...later[0], voiceProfile: voiceProfileFor(state, later[0]) }).voiceName, kaelVoice);

  const tarik = [{ type: 'npc', speaker: 'Tarık', text: 'Hazır.' }];
  bindNpcVoices(state, tarik, [{}]);
  assert.equal(tarik[0].voice, 'Orus', 'kodeksteki ses');

  const maya = [{ type: 'npc', speaker: 'Maya', text: 'Burada.' }];
  const notes = bindNpcVoices(state, maya, [{ voice: 'Leda' }]);
  assert.equal(maya[0].voice, 'Leda', 'GM sesi');
  const maya2 = [{ type: 'npc', speaker: 'MAYA', text: 'Gidelim.' }];
  bindNpcVoices(state, maya2, [{}]);
  assert.equal(maya2[0].voice, 'Leda', 'GM bir kez seçti, kalır');
  assert.deepEqual(notes, []);
  assert.match(bindNpcVoices(state, [{ type: 'npc', speaker: 'Maya', text: 'x' }], [{ voice: 'robot' }])[0], /tanınan bir ses değil/);

  const narration = [{ type: 'narration', speaker: 'GM', text: 'Yağmur.' }];
  bindNpcVoices(state, narration, [{}]);
  assert.equal(narration[0].voice, undefined, 'anlatıcıya dokunulmaz');
});

test('köprü: aynı cevapta kodekse eklenen NPC bağlanır; NPC replik hafızası etiketten bağımsız tek kayıt', async () => {
  const b = await startTable([makePlayer('p_ali', 'Ali')]);
  try {
    await b.gmReply({
      turnNumber: 2,
      codexAdd: { npcs: [{ id: 'kael', name: 'Asayiş Subayı Kael', role: 'Esir subay', desc: 'Yakalanan subay.' }] },
      feedEntries: [{ type: 'npc', speaker: 'ASAYİŞ SUBAYI KAEL', text: 'Bırakın beni!' }]
    });
    const st = await b.gmReply({
      turnNumber: 3,
      feedEntries: [{ type: 'npc', speaker: 'SUBAY KAEL (ESİR)', text: 'Konuşmayacağım.' }]
    });
    const kaelLines = st.feed.filter((e) => e.type === 'npc');
    assert.deepEqual(kaelLines.map((e) => e.npcId), ['kael', 'kael']);
    assert.equal(kaelLines[0].voice, kaelLines[1].voice);
    const voices = npcVoices(b.diskState(), 3);
    assert.equal(voices.length, 1, 'iki etiket tek NPC');
    assert.equal(voices[0].speaker, 'Asayiş Subayı Kael');
    assert.equal(voices[0].lines.length, 2);
  } finally {
    await b.stop();
  }
});

test('köprü: Bitir → herkeste "kapanıyor" bayrağı; kapanış cevabı satır kimlikleriyle kapanır', async () => {
  const b = await startTable([makePlayer('p_ali', 'Ali')]);
  try {
    const res = await b.post('/api/session/end', {});
    assert.equal(res.status, 200);
    assert.ok(res.json.state.sessionClosing, 'kapanış sürüyor');
    const st = await b.gmReply({
      feedEntries: [
        { type: 'narration', text: 'Konvoy tünelde durdu.' },
        { type: 'npc', speaker: 'Marek', text: 'Uyuyun.' }
      ],
      recapPatch: { summary: 'Ekip tünel eşiğinde.' }
    });
    assert.equal(st.sessionClosing, undefined);
    assert.equal(st.sessionClosed.feedIds.length, 2);
    const plan = creditsPlan({ ...st, sessionClosed: undefined }, st);
    assert.deepEqual(plan.lines.map((l) => l.text), ['Konvoy tünelde durdu.', 'Uyuyun.']);
    assert.equal((await b.post('/api/session/open', {})).status, 200);
    const reopened = await b.state();
    assert.equal(reopened.sessionClosed, undefined);
    assert.equal(reopened.sessionClosing, undefined);
  } finally {
    await b.stop();
  }
});

// v4.92: 6 Aralık bölüm sonu: kapanış sahnesi sesli okunurken jenerik satırları 14 sn'de geçiyor, karne ses bitmeden geliyordu
test('jenerik anlatıcının sayfalarını NPC konuşmaya başlamadan ilerletir', () => {
  const firstSentence = 'İstasyondaki lambalar sönünce peronun diğer ucundaki bekleme salonu karanlığa gömüldü.';
  const secondSentence = 'Pencerelerin arkasında biriken su, eski peronun üstüne ağır damlalar halinde akmaya başladı.';
  const feed = [
    { id: 'c1', type: 'narration', text: `${firstSentence} ${secondSentence}` },
    { id: 'c2', type: 'narration', text: 'Koridorun ucunda bir ışık yandı.' },
    { id: 'c3', type: 'npc', speaker: 'Marek', text: 'Buraya gelin.' }
  ];
  const { lines } = creditsPlan({}, { feed, sessionClosed: { feedIds: feed.map((e) => e.id) } });
  assert.deepEqual(lines.map((line) => line.text), [firstSentence, secondSentence, feed[1].text, feed[2].text]);
  assert.equal(lines[3].speaker, 'Marek');
  const cues = [
    { entryId: 'c1', startSec: 0, endSec: 20 },
    { entryId: 'c2', startSec: 20.32, endSec: 28 },
    { entryId: 'c3', startSec: 28.32, endSec: 32 }
  ];
  const actionAt = (lineIndex, curSec) => creditsLineAction({ lines, lineIndex, narration: { entryId: 'c1', curSec, cues } });
  assert.deepEqual(actionAt(0, 8), { action: 'wait' });
  assert.deepEqual(actionAt(0, 12), { action: 'jump', index: 1 });
  assert.deepEqual(actionAt(1, 21), { action: 'jump', index: 2 });
  assert.deepEqual(actionAt(2, 29), { action: 'jump', index: 3 });
});

test('jenerik satırları kapanışın sesini bekler ve onunla ilerler', () => {
  const lines = ['c1', 'c2', 'c3'].map((parentId) => ({ parentId, startFrac: 0, endFrac: 1 }));
  const cues = [{ entryId: 'c1', startSec: 0, endSec: 30 }, { entryId: 'c2', startSec: 30.3, endSec: 50 }, { entryId: 'c3', startSec: 50.3, endSec: 70 }];
  const base = { lines, stepMs: 4000, ttsOn: true };
  // ses çalıyor: satırın süresi dolsa da okunan satırda kalır
  assert.deepEqual(creditsLineAction({ ...base, lineIndex: 0, heard: true, stepElapsedMs: 20000, waitedMs: 25000, narration: { entryId: 'c1', curSec: 20, cues } }), { action: 'wait' });
  // ses ikinci satıra geçti: altyazı da geçer; ses ilerdeyse doğrudan oraya atlar
  assert.deepEqual(creditsLineAction({ ...base, lineIndex: 0, heard: true, stepElapsedMs: 500, narration: { entryId: 'c1', curSec: 31, cues } }), { action: 'jump', index: 1 });
  assert.deepEqual(creditsLineAction({ ...base, lineIndex: 0, heard: true, narration: { entryId: 'c1', curSec: 55, cues } }), { action: 'jump', index: 2 });
  // son satır okunurken özet/karne gelmez
  assert.deepEqual(creditsLineAction({ ...base, lineIndex: 2, heard: true, stepElapsedMs: 60000, narration: { entryId: 'c1', curSec: 65, cues } }), { action: 'wait' });
  // ses henüz gelmedi: seslendirme açıksa bir süre bekler, sonra kendi süresiyle geçer
  assert.deepEqual(creditsLineAction({ ...base, lineIndex: 0, stepElapsedMs: 5000, waitedMs: 8000 }), { action: 'wait' });
  assert.deepEqual(creditsLineAction({ ...base, lineIndex: 0, stepElapsedMs: 5000, waitedMs: CREDITS_AUDIO_WAIT_MS }), { action: 'advance' });
  assert.deepEqual(creditsLineAction({ ...base, ttsOn: false, lineIndex: 0, stepElapsedMs: 5000, waitedMs: 8000 }), { action: 'advance' }, 'seslendirme kapalı: beklemez');
  assert.deepEqual(creditsLineAction({ ...base, lineIndex: 0, stepElapsedMs: 3000, waitedMs: 8000 }), { action: 'wait' }, 'satır süresi dolmadı');
  // ses bitti ya da durduruldu: süreyle devam
  assert.deepEqual(creditsLineAction({ ...base, lineIndex: 1, heard: true, stepElapsedMs: 4000, waitedMs: 9000 }), { action: 'advance' });
  // başka bir sesin çalması jeneriği tutmaz
  assert.deepEqual(creditsLineAction({ ...base, lineIndex: 0, heard: true, stepElapsedMs: 4000, narration: { entryId: 'eski', curSec: 3, cues: [] } }), { action: 'advance' });
  // zaman damgası olmayan ses: süreyle geçer ama son satırda sesi bekler
  assert.deepEqual(creditsLineAction({ ...base, lineIndex: 0, heard: true, stepElapsedMs: 4000, narration: { entryId: 'c1', curSec: 3, cues: [] } }), { action: 'advance' });
  assert.deepEqual(creditsLineAction({ ...base, lineIndex: 2, heard: true, stepElapsedMs: 90000, narration: { entryId: 'c1', curSec: 80, cues: [] } }), { action: 'wait' });
});
