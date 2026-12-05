import test from 'node:test';
import assert from 'node:assert/strict';
import {
  downsamplePcm16,
  pcmToWav,
  applyPcmFilter,
  pickVoiceForEntry,
  splitEntryIntoSegments,
  buildTurnSegments
} from '../bridge/tts.mjs';

test('downsamplePcm16: 24kHz -> 16kHz mono PCM boyutunu %33 azaltır ve genliği korur', () => {
  const srcRate = 24000;
  const dstRate = 16000;
  const srcSamples = 2400; // 0.1s
  const src = Buffer.alloc(srcSamples * 2);
  for (let i = 0; i < srcSamples; i++) {
    const sample = Math.round(Math.sin((2 * Math.PI * 440 * i) / srcRate) * 16000);
    src.writeInt16LE(sample, i * 2);
  }

  const dst = downsamplePcm16(src, srcRate, dstRate);
  assert.equal(dst.length, 1600 * 2);

  let peak = 0;
  for (let i = 0; i < dst.length / 2; i++) {
    peak = Math.max(peak, Math.abs(dst.readInt16LE(i * 2)));
  }
  assert.ok(peak > 14000 && peak <= 16000, `Beklenen genlik ~16000, bulunan ${peak}`);
});

test('downsamplePcm16: hedef hız kaynak hızdan küçük değilse tamponu aynen döner', () => {
  const buf = Buffer.from([0, 0, 100, 0, 200, 0]);
  assert.equal(downsamplePcm16(buf, 16000, 16000), buf);
  assert.equal(downsamplePcm16(buf, 16000, 24000), buf);
});

test('pcmToWav: geçerli RIFF/WAVE başlığı ve doğru örnekleme hızı yazar', () => {
  const pcm = Buffer.alloc(3200);
  const wav = pcmToWav(pcm, 16000);
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
  assert.equal(wav.readUInt32LE(24), 16000);
  assert.equal(wav.readUInt32LE(40), 3200);
  assert.equal(wav.length, 44 + 3200);
});

test('applyPcmFilter: radio ve broadcast filtreleri aynı uzunlukta geçerli 16-bit PCM döner', () => {
  const samples = 1600;
  const pcm = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i++) {
    pcm.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 1000 * i) / 16000) * 12000), i * 2);
  }
  const radio = applyPcmFilter(pcm, 16000, 'radio');
  const broadcast = applyPcmFilter(pcm, 16000, 'broadcast');
  assert.equal(radio.length, pcm.length);
  assert.equal(broadcast.length, pcm.length);
  assert.notDeepEqual(radio, pcm);
  assert.notDeepEqual(broadcast, pcm);
  assert.equal(applyPcmFilter(pcm, 16000, 'clean'), pcm);
});

test('pickVoiceForEntry: her ana karakter ve anlatıcı tutarlı sabit ses alır', () => {
  assert.equal(pickVoiceForEntry({ type: 'narration', speaker: 'SAHNE' }).voiceName, 'Charon');
  assert.equal(pickVoiceForEntry({ type: 'npc', speaker: 'KOMUTAN ELENA VARGA' }).voiceName, 'Kore');
  assert.equal(pickVoiceForEntry({ type: 'npc', speaker: 'MAREK (SÜRÜCÜ)' }).voiceName, 'Fenrir');
  assert.equal(pickVoiceForEntry({ type: 'npc', speaker: 'TARİK (SİLAHÇI)' }).voiceName, 'Orus');
  assert.equal(pickVoiceForEntry({ type: 'npc', speaker: 'LUKAS' }).voiceName, 'Puck');
  assert.equal(pickVoiceForEntry({ type: 'npc', speaker: 'MAYA' }).voiceName, 'Aoede');
  const megafon = pickVoiceForEntry({ type: 'broadcast', speaker: 'ASAYİŞ MEGAFONU' });
  assert.equal(megafon.voiceName, 'Orus');
  assert.equal(megafon.filter, 'broadcast');
  const kael = pickVoiceForEntry({ type: 'npc', speaker: 'SUBAY KAEL (TELSİZ)' });
  assert.equal(kael.voiceName, 'Puck');
  assert.equal(kael.filter, 'radio');
});

test('splitEntryIntoSegments: NPC bloğundaki 3. şahıs tasviri Anlatıcıya, tırnak içi repliği NPC sesine ayırır', () => {
  const segs = splitEntryIntoSegments({
    type: 'npc',
    speaker: 'KOMUTAN ELENA VARGA',
    text: 'Elena belindeki tabancayı çekiyor ama ateş etmiyor; yüzü taş gibi sertleşmiş: "O TELSİZ ASAYİŞ FREKANSI! Canlı yakalayın!"'
  });
  assert.equal(segs.length, 2);
  assert.equal(segs[0].voiceName, 'Charon');
  assert.match(segs[0].text, /Elena belindeki tabancayı/);
  assert.equal(segs[1].voiceName, 'Kore');
  assert.match(segs[1].text, /O TELSİZ ASAYİŞ FREKANSI/);
});

test('buildTurnSegments: 3+ farklı karakterde ses karışmaz, ardışık SAHNE blokları birleşir', () => {
  const segs = buildTurnSegments([
    { type: 'narration', speaker: 'SAHNE', text: 'Yağmur yağıyor.' },
    { type: 'narration', speaker: 'SAHNE', text: 'Kapı açılıyor.' },
    { type: 'npc', speaker: 'KOMUTAN ELENA VARGA', text: '"Durun!"' },
    { type: 'npc', speaker: 'TARİK', text: '"Mermiler burada."' },
    { type: 'npc', speaker: 'MAREK', text: '"Gaza basıyorum!"' }
  ]);
  assert.deepEqual(segs.map((s) => s.voiceName), ['Charon', 'Kore', 'Orus', 'Fenrir']);
  assert.equal(segs[0].text, 'Yağmur yağıyor. Kapı açılıyor.');
});
