import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setImmediate } from 'node:timers/promises';
import {
  downsamplePcm16,
  pcmToWav,
  applyPcmFilter,
  pickVoiceForEntry,
  splitEntryIntoSegments,
  buildTurnSegments,
  buildAudioCuesFromDurations,
  synthesizeTurnAudio,
  getTtsConfig,
  synthesizeSingleSegment,
  resetTtsRateLimiterForTests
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

test('kapanışta ardışık anlatıcı paragraflarının zaman damgası ses sürelerinden gelir', () => {
  const entries = [
    { id: 'first', type: 'narration', text: 'Yağmur yağıyor.' },
    { id: 'second', type: 'narration', text: 'Kapı açılıyor.' },
    { id: 'npc', type: 'npc', speaker: 'Marek', text: 'Girin.' }
  ];
  const segments = buildTurnSegments(entries, { separateEntries: true });
  assert.deepEqual(segments.map((segment) => segment.entryId), ['first', 'second', 'npc']);
  assert.deepEqual(buildAudioCuesFromDurations(segments, [7, 2, 1]).cues, [
    { entryId: 'first', startSec: 0, endSec: 7 },
    { entryId: 'second', startSec: 7.32, endSec: 9.32 },
    { entryId: 'npc', startSec: 9.64, endSec: 10.64 }
  ]);
});

test('işaretli kurtarıştan önce ses parçaları birleşmez ve 320 ms durak kalır', async () => {
  const entries = [
    { id: 'fall', type: 'narration', text: 'Yere düştü. Açıkta kaldı.' },
    { id: 'rescue', type: 'narration', pauseBefore: true, text: 'Arkadaşı yetişti.' },
    { id: 'rest', type: 'narration', text: 'Ekip geri çekildi.' }
  ];
  const segments = buildTurnSegments(entries, { maxSegments: 1 });
  assert.deepEqual(segments.map(s => s.entrySpans.map(e => e.entryId)), [['fall'], ['rescue', 'rest']]);
  const timeline = buildAudioCuesFromDurations(segments, [1, 1]);
  assert.equal(Math.round((timeline.cues[1].startSec - timeline.cues[0].endSec) * 1000), 320);

  // Sahte PCM yanıtıyla gerçek ses birleştirme hattını kullan; API anahtarı gerekmez.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yd-tts-pause-'));
  resetTtsRateLimiterForTests();
  try {
    const pcm = Buffer.alloc(24000 * 2);
    for (let offset = 0; offset < pcm.length; offset += 2) pcm.writeInt16LE(1000, offset);
    let calls = 0;
    const result = await synthesizeTurnAudio(entries, dir, 'pause', {
      config: { enabled: true, apiKeys: ['fixture'], apiKey: 'fixture', model: 'fixture-tts', maxRpm: 8, maxSegments: 4 },
      fetchImpl: async () => {
        calls++;
        return { ok: true, json: async () => ({ candidates: [{ content: { parts: [
          { inlineData: { data: pcm.toString('base64'), mimeType: 'audio/L16;codec=pcm;rate=24000' } }
        ] } }] }) };
      }
    });
    assert.equal(calls, 2);
    assert.equal(Math.round(result.durationSec * 1000), 2320);
    assert.equal(Math.round((result.cues[1].startSec - result.cues[0].endSec) * 1000), 320);
    assert.ok(fs.statSync(path.join(dir, result.fileName)).size > 0);
  } finally {
    resetTtsRateLimiterForTests();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Dört ses parçası ilk yanıtı beklemeden başlar ve dosyada sahne sırasını korur', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yd-tts-parallel-'));
  resetTtsRateLimiterForTests();
  t.after(() => {
    resetTtsRateLimiterForTests();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const entries = [
    { id: 'scene', type: 'narration', text: 'Kapı açıldı.' },
    { id: 'elena', type: 'npc', speaker: 'KOMUTAN ELENA VARGA', text: '"Durun!"' },
    { id: 'tarik', type: 'npc', speaker: 'TARİK', text: '"Yol açık."' },
    { id: 'marek', type: 'npc', speaker: 'MAREK', text: '"Gidiyoruz!"' }
  ];
  const gates = [];
  const pcm = Buffer.alloc(24000 * 2).toString('base64');
  const response = { ok: true, json: async () => ({ candidates: [{ content: { parts: [
    { inlineData: { data: pcm, mimeType: 'audio/L16;codec=pcm;rate=24000' } }
  ] } }] }) };
  let releaseRemaining = false;
  const synthesis = synthesizeTurnAudio(entries, dir, 'parallel', {
    config: { enabled: true, apiKeys: ['fixture'], model: 'fixture-tts', maxRpm: 8, maxSegments: 4 },
    fetchImpl: () => releaseRemaining ? Promise.resolve(response) : new Promise((resolve) => gates.push(resolve))
  });
  await setImmediate();
  const startedBeforeAnyResponse = gates.length;
  releaseRemaining = true;
  for (const resolve of gates.reverse()) resolve(response);
  const result = await synthesis;
  assert.equal(startedBeforeAnyResponse, 4);
  assert.deepEqual(result.cues.map((cue) => cue.entryId), entries.map((entry) => entry.id));
});

test('RPD tasarrufu: kısa "dedi." ara tasvirleri ayrı API çağrısına bölünmez, kalabalık turda ikincil köprüler budanır', () => {
  const segs = buildTurnSegments([
    {
      id: 'e1',
      type: 'npc',
      speaker: 'MAREK (SÜRÜCÜ)',
      text: '"Motoru çalıştırıyorum!" dedi. "Herkes sıkı tutunsun!"'
    }
  ]);
  assert.equal(segs.length, 1);
  assert.equal(segs[0].voiceName, 'Fenrir');
  assert.match(segs[0].text, /Motoru çalıştırıyorum!.*Herkes sıkı tutunsun!/);

  const capped = buildTurnSegments([
    { id: 'n1', type: 'narration', speaker: 'SAHNE', text: 'Soğuk yağmur altgeçidi yıkıyor.' },
    { id: 'npc1', type: 'npc', speaker: 'KOMUTAN ELENA VARGA', text: 'Elena harita masasına eğilip elini sertçe vuruyor: "İki dakika içinde çıkıyoruz!"' },
    { id: 'npc2', type: 'npc', speaker: 'TARİK', text: 'Tarık cephanelik sandığının kilidini kırıp bakıyor: "Son iki şarjör kaldı."' },
    { id: 'npc3', type: 'npc', speaker: 'MAREK', text: '"Vitesi taktım, kapıyı çek!"' }
  ], { maxSegments: 4 });
  assert.ok(capped.length <= 4, `Beklenen <=4 parça, bulunan ${capped.length}`);
  assert.ok(capped.some((s) => s.voiceName === 'Kore'));
  assert.ok(capped.some((s) => s.voiceName === 'Orus'));
  assert.ok(capped.some((s) => s.voiceName === 'Fenrir'));
});

test('getTtsConfig: ana + birden fazla yedek API anahtarını (numaralı ve virgüllü) sırayla tekilleştirir', () => {
  const cfg = getTtsConfig({
    GEMINI_API_KEY: 'key-primary',
    GEMINI_API_KEY_BACKUP: 'key-backup-1',
    GEMINI_API_KEY_BACKUP_2: 'key-backup-2',
    GEMINI_API_KEY_BACKUP_3: 'key-backup-3',
    GEMINI_API_KEY_FALLBACK: 'key-backup-1',
    GEMINI_API_KEYS: 'key-backup-3,key-extra',
    GEMINI_TTS_MAX_RPM: '7',
    GEMINI_TTS_MAX_SEGMENTS: '3'
  });
  assert.equal(cfg.enabled, true);
  assert.deepEqual(cfg.apiKeys, ['key-primary', 'key-backup-1', 'key-backup-2', 'key-backup-3', 'key-extra']);
  assert.equal(cfg.maxRpm, 7);
  assert.equal(cfg.maxSegments, 3);
});

test('TTS başarısızlığında sağlayıcının yanıt gövdesi yerine güvenli neden ve HTTP durumu taşınır', async (t) => {
  resetTtsRateLimiterForTests();
  t.after(resetTtsRateLimiterForTests);
  const config = { apiKey: 'test-key', model: 'test-tts', maxRpm: 60 };
  const segment = { text: 'yerel anlatım', style: 'neutral', voiceName: 'Charon' };
  const providerError = 'ham sağlayıcı metni: test-key ve yerel anlatım';
  const sanitized = (error) => error.cause === undefined && !/test-key|yerel anlatım|ham sağlayıcı metni/.test(error.stack || '');

  await assert.rejects(synthesizeSingleSegment(config, segment, {
    fetchImpl: async () => new Response(providerError, { status: 401 })
  }), (error) => error.ttsReason === 'http' && error.status === 401 && sanitized(error));
  await assert.rejects(synthesizeSingleSegment(config, segment, {
    fetchImpl: async () => { throw new TypeError(providerError); }
  }), (error) => error.ttsReason === 'network' && sanitized(error));
  await assert.rejects(synthesizeSingleSegment(config, segment, {
    fetchImpl: async () => new Response(providerError)
  }), { ttsReason: 'invalid_response' });
  await assert.rejects(synthesizeSingleSegment(config, segment, {
    fetchImpl: async () => Response.json({ candidates: [] })
  }), { ttsReason: 'no_audio' });
  await assert.rejects(synthesizeSingleSegment({}, segment), { ttsReason: 'missing_key' });
});

test('TTS ses dosyası yazılamadığında rapora dosya yolu taşınmaz', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yd-tts-output-'));
  const file = path.join(dir, 'engellenen-yol');
  t.after(() => {
    fs.rmSync(file, { force: true });
    fs.rmdirSync(dir);
    resetTtsRateLimiterForTests();
  });
  resetTtsRateLimiterForTests();
  fs.writeFileSync(file, '');
  const fetchImpl = async () => Response.json({
    candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/ogg', data: 'YQ==' } }] } }]
  });
  await assert.rejects(synthesizeTurnAudio([{ type: 'narration', text: 'Yerel anlatım.' }], file, 'turn', {
    config: { enabled: true, apiKey: 'test-key', model: 'test-tts', maxRpm: 60 }, fetchImpl
  }), (error) => error.ttsReason === 'output' && !String(error).includes(file));
});

test('429/RPD koruması: günlük kota hatasında birden fazla yedek anahtar arasında sırayla devralır, tek anahtarda RPM bekleyip tekrar dener', async () => {
  resetTtsRateLimiterForTests();
  const fakeB64 = Buffer.from([1, 0, 2, 0]).toString('base64');
  const calledKeys = [];
  const cfg = {
    apiKey: 'key-1',
    apiKeys: ['key-1', 'key-2', 'key-3'],
    model: 'gemini-3.8-flash-tts',
    maxRpm: 8,
    enabled: true
  };

  const out1 = await synthesizeSingleSegment(cfg, { text: 'Test satırı.', style: 'calm', voiceName: 'Charon', filter: 'clean' }, {
    fetchImpl: async (url) => {
      const key = new URL(url).searchParams.get('key');
      calledKeys.push(key);
      if (key === 'key-1' || key === 'key-2') {
        return {
          ok: false,
          status: 429,
          headers: new Map(),
          text: async () => '{"error":{"message":"Quota exceeded for quota metric generate_requests_per_day"}}'
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ inlineData: { data: fakeB64, mimeType: 'audio/L16;codec=pcm;rate=24000' } }] } }] })
      };
    },
    sleepImpl: async () => {}
  });
  assert.equal(out1.keyIndex, 2);
  assert.deepEqual(calledKeys, ['key-1', 'key-2', 'key-3']);

  // Sonraki istek artık doğrudan 3. anahtarı tercih etmeli
  const secondCalls = [];
  const out2 = await synthesizeSingleSegment(cfg, { text: 'İkinci satır.', style: 'calm', voiceName: 'Charon', filter: 'clean' }, {
    fetchImpl: async (url) => {
      secondCalls.push(new URL(url).searchParams.get('key'));
      return {
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ inlineData: { data: fakeB64, mimeType: 'audio/L16;codec=pcm;rate=24000' } }] } }] })
      };
    },
    sleepImpl: async () => {}
  });
  assert.equal(out2.keyIndex, 2);
  assert.deepEqual(secondCalls, ['key-3']);

  // Tek anahtarlı RPM pacing & 429 retry testi
  resetTtsRateLimiterForTests();
  let now = 100_000;
  const sleeps = [];
  let hits = 0;
  const singleCfg = { apiKey: 'only-key', apiKeys: ['only-key'], model: 'gemini-3.8-flash-tts', maxRpm: 2, enabled: true };
  for (let i = 0; i < 3; i++) {
    await synthesizeSingleSegment(singleCfg, { text: `Parça ${i}`, style: 'calm', voiceName: 'Charon', filter: 'clean' }, {
      nowImpl: () => now,
      sleepImpl: async (ms) => { sleeps.push(ms); now += ms; },
      fetchImpl: async () => {
        hits += 1;
        if (hits === 1) {
          return {
            ok: false,
            status: 429,
            headers: new Map([['retry-after', '2']]),
            text: async () => 'Requests per minute limit exceeded'
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ candidates: [{ content: { parts: [{ inlineData: { data: fakeB64, mimeType: 'audio/L16;codec=pcm;rate=24000' } }] } }] })
        };
      }
    });
  }
  assert.ok(sleeps.length >= 2, `Beklenen >=2 RPM/429 beklemesi, gerçekleşen ${sleeps.length}`);
});
