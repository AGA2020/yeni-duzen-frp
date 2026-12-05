import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { npcMoodInfo } from '../docs/items.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

// Load local .env once (never overrides already-set process.env variables)
function loadDotEnv() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return {};
  const out = {};
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

export function getTtsConfig() {
  const fileEnv = loadDotEnv();
  const apiKey = (process.env.GEMINI_API_KEY || fileEnv.GEMINI_API_KEY || '').trim();
  const model = (process.env.GEMINI_TTS_MODEL || fileEnv.GEMINI_TTS_MODEL || 'gemini-3.8-flash-tts').trim();
  const disabled = process.env.YD_DISABLE_TTS === '1' || Boolean(process.env.YD_CAMPAIGN_DIR);
  return { apiKey, model, enabled: Boolean(apiKey) && !disabled };
}

// Downsample 16-bit signed mono PCM (e.g. 24kHz -> 16kHz wideband speech) with zero dependencies.
// Reduces raw WAV size by 33% while keeping Turkish narration crisp over P2P links.
export function downsamplePcm16(pcmBuf, srcRate = 24000, dstRate = 16000) {
  if (!Buffer.isBuffer(pcmBuf) || pcmBuf.length < 4 || !srcRate || !dstRate || dstRate >= srcRate) {
    return pcmBuf;
  }
  const srcSamples = Math.floor(pcmBuf.length / 2);
  const ratio = srcRate / dstRate;
  const dstSamples = Math.max(1, Math.floor(srcSamples / ratio));
  const out = Buffer.allocUnsafe(dstSamples * 2);
  for (let i = 0; i < dstSamples; i++) {
    const pos = i * ratio;
    const i0 = Math.min(srcSamples - 1, Math.floor(pos));
    const i1 = Math.min(srcSamples - 1, i0 + 1);
    const frac = pos - i0;
    const s0 = pcmBuf.readInt16LE(i0 * 2);
    const s1 = pcmBuf.readInt16LE(i1 * 2);
    const val = Math.max(-32768, Math.min(32767, Math.round(s0 + (s1 - s0) * frac)));
    out.writeInt16LE(val, i * 2);
  }
  return out;
}

// Lightweight zero-dependency PCM DSP filter for mixed-turn radio/broadcast segments
export function applyPcmFilter(pcmBuf, sampleRate = 16000, filterMode = 'clean') {
  if (!Buffer.isBuffer(pcmBuf) || pcmBuf.length < 4 || (filterMode !== 'radio' && filterMode !== 'broadcast')) {
    return pcmBuf;
  }
  const samples = Math.floor(pcmBuf.length / 2);
  const out = Buffer.allocUnsafe(samples * 2);

  // 1st-order RC high-pass + low-pass coefficients
  const hpCut = filterMode === 'radio' ? 420 : 280;
  const lpCut = filterMode === 'radio' ? 2500 : 3200;
  const dt = 1 / sampleRate;
  const rcHp = 1 / (2 * Math.PI * hpCut);
  const aHp = rcHp / (rcHp + dt);
  const rcLp = 1 / (2 * Math.PI * lpCut);
  const aLp = dt / (rcLp + dt);

  const drive = filterMode === 'radio' ? 1.85 : 1.35;
  const delaySamples = filterMode === 'broadcast' ? Math.round(sampleRate * 0.11) : 0;
  const echoBuf = delaySamples > 0 ? new Float32Array(delaySamples) : null;
  let echoIdx = 0;

  let prevIn = 0;
  let prevHp = 0;
  let prevLp = 0;

  for (let i = 0; i < samples; i++) {
    const x = pcmBuf.readInt16LE(i * 2) / 32768;
    const hp = aHp * (prevHp + x - prevIn);
    prevIn = x;
    prevHp = hp;
    const lp = prevLp + aLp * (hp - prevLp);
    prevLp = lp;

    // Gentle soft-clipping for radio/PA character
    let y = Math.tanh(lp * drive) * 0.92;
    if (echoBuf) {
      const delayed = echoBuf[echoIdx];
      const mixed = y * 0.88 + delayed * 0.24;
      echoBuf[echoIdx] = y + delayed * 0.2;
      echoIdx = (echoIdx + 1) % delaySamples;
      y = mixed;
    }
    const clamped = Math.max(-1, Math.min(1, y));
    out.writeInt16LE(Math.round(clamped * 32767), i * 2);
  }
  return out;
}

// Wrap raw 16-bit signed PCM (mono default) in a standard 44-byte RIFF/WAV header
export function pcmToWav(pcmBuf, sampleRate = 24000, channels = 1, bitsPerSample = 16) {
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmBuf.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20);  // PCM format
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmBuf.length, 40);
  return Buffer.concat([header, pcmBuf]);
}

let cachedFfmpegBin = undefined;
function resolveFfmpegBin() {
  if (cachedFfmpegBin !== undefined) return cachedFfmpegBin;
  const probe = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore', timeout: 5000 });
  if (!probe.error && probe.status === 0) {
    cachedFfmpegBin = 'ffmpeg';
    return cachedFfmpegBin;
  }
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    const candidates = [
      path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links', 'ffmpeg.exe')
    ];
    const pkgRoot = path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Packages');
    try {
      for (const pkg of fs.readdirSync(pkgRoot)) {
        if (!/ffmpeg/i.test(pkg)) continue;
        const pkgDir = path.join(pkgRoot, pkg);
        for (const sub of fs.readdirSync(pkgDir)) {
          candidates.push(path.join(pkgDir, sub, 'bin', 'ffmpeg.exe'));
        }
        candidates.push(path.join(pkgDir, 'bin', 'ffmpeg.exe'));
      }
    } catch { /* ignore */ }
    for (const c of candidates) {
      if (fs.existsSync(c)) {
        cachedFfmpegBin = c;
        return cachedFfmpegBin;
      }
    }
  }
  cachedFfmpegBin = null;
  return null;
}

/** Ses sıkıştırması var mı? (ffmpeg + libopus). Yoksa sesler ~8 kat büyük WAV olarak gider. */
export function audioCodecInfo() {
  return resolveFfmpegBin() ? { codec: 'opus', kbPerSec: 4 } : { codec: 'wav', kbPerSec: 32 };
}

export function tryCompressWavToOpus(wavBuf) {
  const bin = resolveFfmpegBin();
  if (!bin) return null;
  try {
    const res = spawnSync(
      bin,
      ['-hide_banner', '-loglevel', 'error', '-f', 'wav', '-i', 'pipe:0', '-ac', '1', '-ar', '16000', '-c:a', 'libopus', '-b:a', '32k', '-f', 'ogg', 'pipe:1'],
      { input: wavBuf, maxBuffer: 16 * 1024 * 1024, timeout: 15000 }
    );
    if (res.status === 0 && Buffer.isBuffer(res.stdout) && res.stdout.length > 64) {
      return res.stdout;
    }
  } catch { /* fallback to WAV */ }
  return null;
}

function parseSampleRate(mimeType) {
  const m = String(mimeType || '').match(/rate=(\d+)/i);
  return m ? Number(m[1]) : 24000;
}

const NARRATOR_PROFILE = {
  voiceName: 'Charon',
  filter: 'clean',
  style: 'deep resonant dark dramatic narrator, calm measured cinematic pacing with atmospheric tension'
};

// Fixed per-character voice map: every recurring NPC and narrator keeps the EXACT same voice every scene.
function applyMoodStyle(profile, entry) {
  const mood = npcMoodInfo(entry?.mood);
  if (!mood || !profile) return profile;
  return { ...profile, style: `${profile.style}, ${mood.ttsHint}` };
}

export function pickVoiceForEntry(entry) {
  const type = entry?.type || 'narration';
  if (type === 'narration') return NARRATOR_PROFILE;
  // v4.61: köprü NPC'nin sabit sesini bağladıysa (npc-identity.mjs) etiket ne olursa olsun o ses
  if (entry?.voiceProfile?.voiceName) return applyMoodStyle({ ...entry.voiceProfile }, entry);

  const speaker = String(entry?.speaker || '').toLowerCase().replace(/\u0307/g, '');
  let base;
  if (type === 'broadcast' || /(solberg|chairman|yay[ıi]n|hoparlör|megafon|anons)/i.test(speaker)) {
    base = {
      voiceName: 'Orus',
      filter: 'broadcast',
      style: 'cold calculating 64-year-old statesman, calm authoritative state broadcast tone'
    };
  } else if (/(elena|varga)/i.test(speaker)) {
    base = {
      voiceName: 'Kore',
      filter: 'clean',
      style: 'stern battle-hardened 51-year-old female resistance commander, resolute and controlled'
    };
  } else if (/(maya|kad[ıi]n|zeynep|selin|ece|nehir|defne|doktor|k[ıi]z\b|anne|abla|teyze|hem[şs]ire)/i.test(speaker)) {
    base = {
      voiceName: 'Aoede',
      filter: 'clean',
      style: 'clear expressive female survivor speaking urgently in a tense underground resistance'
    };
  } else if (/(marek|sürücü)/i.test(speaker)) {
    base = {
      voiceName: 'Fenrir',
      filter: 'clean',
      style: 'gritty weathered 48-year-old underground driver, rough urgent voice'
    };
  } else if (/(tar[ıi]k|silahç[ıi])/i.test(speaker)) {
    base = {
      voiceName: 'Orus',
      filter: 'clean',
      style: 'grounded calm 31-year-old resistance gunsmith and mechanic, pragmatic tone'
    };
  } else if (/(lukas)/i.test(speaker)) {
    base = {
      voiceName: 'Puck',
      filter: 'clean',
      style: 'young 21-year-old nervous frightened resistance courier, breathless and anxious'
    };
  } else if (/(kael|asayi[şs]|devriye|memur|telsiz|subay|komuta|dron)/i.test(speaker)) {
    base = {
      voiceName: 'Puck',
      filter: 'radio',
      style: 'cold curt occupation peacekeeper officer speaking over helmet radio'
    };
  } else {
    base = {
      voiceName: 'Fenrir',
      filter: 'clean',
      style: 'gritty weathered underground survivor speaking urgently in a dark city'
    };
  }
  return applyMoodStyle(base, entry);
}

/**
 * Splits an entry into ordered speech segments.
 * If an NPC/broadcast entry mixes 3rd-person stage directions outside quotes with quoted dialogue,
 * the stage directions are automatically routed to the Narrator (Charon) and only the quoted
 * speech is routed to the NPC's own fixed voice.
 */
export function splitEntryIntoSegments(entry) {
  const raw = String(entry?.text || '').replace(/\s+/g, ' ').trim();
  if (!raw) return [];
  const profile = pickVoiceForEntry(entry);
  const entryId = entry?.id || null;

  if (entry.type === 'narration') {
    return [{ text: raw, entryId, ...NARRATOR_PROFILE }];
  }

  // Match quoted dialogue ("...", “...”, «...»)
  const quoteRe = /["“«]([^"”»]+)["”»]/g;
  const matches = [...raw.matchAll(quoteRe)];
  if (matches.length === 0) {
    return [{ text: raw, entryId, ...profile }];
  }

  const segments = [];
  let cursor = 0;
  for (const m of matches) {
    const before = raw.slice(cursor, m.index).replace(/^[\s:;—–-]+|[\s:;—–-]+$/g, '').trim();
    if (before.length >= 3) {
      segments.push({ text: before, entryId, ...NARRATOR_PROFILE });
    }
    const spoken = String(m[1] || '').trim();
    if (spoken.length > 0) {
      segments.push({ text: spoken, entryId, ...profile });
    }
    cursor = m.index + m[0].length;
  }
  const tail = raw.slice(cursor).replace(/^[\s:;—–-]+|[\s:;—–-]+$/g, '').trim();
  if (tail.length >= 3) {
    segments.push({ text: tail, entryId, ...NARRATOR_PROFILE });
  }
  return segments.length > 0 ? segments : [{ text: raw, entryId, ...profile }];
}

// Merge adjacent segments with identical voice+filter+style so consecutive SAHNE paragraphs stay 1 call
export function buildTurnSegments(entries) {
  const speakable = (entries || []).filter((e) =>
    e && (e.type === 'narration' || e.type === 'npc' || e.type === 'broadcast') && String(e.text || '').trim().length > 0
  );
  const rawSegments = speakable.flatMap((e) => splitEntryIntoSegments(e));
  const merged = [];
  for (const seg of rawSegments) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      prev.voiceName === seg.voiceName &&
      prev.filter === seg.filter &&
      prev.style === seg.style &&
      (prev.text.length + seg.text.length) < 900
    ) {
      prev.text = `${prev.text} ${seg.text}`;
      prev.entrySpans.push({ entryId: seg.entryId || null, chars: seg.text.length });
    } else {
      merged.push({ ...seg, entrySpans: [{ entryId: seg.entryId || null, chars: seg.text.length }] });
    }
  }
  return merged;
}

/** Computes per-entry startSec/endSec cue offsets from exact stitched segment durations. */
export function buildAudioCuesFromDurations(segments, segmentDurationsSec, pauseSec = 0.32) {
  const cues = [];
  let cursor = 0;
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const dur = Math.max(0, Number(segmentDurationsSec[i]) || 0);
    const spans = Array.isArray(seg?.entrySpans) && seg.entrySpans.length
      ? seg.entrySpans
      : [{ entryId: seg?.entryId || null, chars: Math.max(1, String(seg?.text || '').length) }];
    const totalChars = Math.max(1, spans.reduce((acc, s) => acc + Math.max(1, Number(s.chars) || 1), 0));
    let subCursor = cursor;
    for (const sp of spans) {
      const partDur = dur * (Math.max(1, Number(sp.chars) || 1) / totalChars);
      if (sp.entryId) {
        const last = cues[cues.length - 1];
        if (last && last.entryId === sp.entryId) {
          last.endSec = Math.round((subCursor + partDur) * 100) / 100;
        } else {
          cues.push({
            entryId: sp.entryId,
            startSec: Math.round(subCursor * 100) / 100,
            endSec: Math.round((subCursor + partDur) * 100) / 100
          });
        }
      }
      subCursor += partDur;
    }
    cursor += dur + (i < segments.length - 1 ? pauseSec : 0);
  }
  return { cues, durationSec: Math.round(cursor * 100) / 100 };
}

async function synthesizeSingleSegment(cfg, seg) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
  const body = {
    contents: [{
      parts: [{
        text: seg.text,
        speechMetadata: {
          style: seg.style
        }
      }]
    }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: seg.voiceName }
        }
      }
    }
  };

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini TTS HTTP ${res.status}: ${errText.slice(0, 240)}`);
  }

  const json = await res.json();
  const parts = json?.candidates?.[0]?.content?.parts || [];
  const audioPart = parts.find((p) => p?.inlineData?.data);
  if (!audioPart) {
    throw new Error('Gemini TTS response contained no inlineData audio');
  }

  const mime = String(audioPart.inlineData.mimeType || 'audio/L16;codec=pcm;rate=24000');
  const rawBuf = Buffer.from(audioPart.inlineData.data, 'base64');
  return { rawBuf, mime, filter: seg.filter };
}

async function mapWithConcurrency(items, limit, fn) {
  const results = new Array(items.length);
  let nextIdx = 0;
  async function worker() {
    while (nextIdx < items.length) {
      const i = nextIdx++;
      results[i] = await fn(items[i], i);
    }
  }
  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

/**
 * Generates a single consistent, stitched audio file for the speakable GM entries of a turn.
 * Each speaker segment is synthesized in parallel using its own fixed single-speaker voice
 * (preventing multi-speaker voice bleed/gender swaps and cutting API wait time 2-3x),
 * stitched at 16kHz with natural pauses + per-segment radio/broadcast DSP, and compressed to Opus if ffmpeg is installed.
 */
export async function synthesizeTurnAudio(entries, outDir, fileStem) {
  const cfg = getTtsConfig();
  if (!cfg.enabled) return null;

  const segments = buildTurnSegments(entries);
  if (segments.length === 0) return null;

  const TARGET_RATE = 16000;
  const rendered = await mapWithConcurrency(segments, 3, (seg) => synthesizeSingleSegment(cfg, seg));

  // If the entire turn is a single non-PCM file (e.g. mp3/ogg), save directly
  if (rendered.length === 1 && !/pcm|l16/i.test(rendered[0].mime)) {
    const { rawBuf, mime, filter } = rendered[0];
    let finalBuf = rawBuf;
    let ext = /mpeg|mp3/i.test(mime) ? '.mp3' : /ogg/i.test(mime) ? '.ogg' : '.wav';
    if (ext === '.wav') {
      const opus = tryCompressWavToOpus(rawBuf);
      if (opus) { finalBuf = opus; ext = '.ogg'; }
    }
    fs.mkdirSync(outDir, { recursive: true });
    const fileName = `${fileStem}${ext}`;
    fs.writeFileSync(path.join(outDir, fileName), finalBuf);
    return { fileName, url: `/media/${fileName}`, bytes: finalBuf.length, filter, model: cfg.model };
  }

  // Uniformly convert every segment to 16kHz 16-bit mono PCM and stitch with 320ms natural pauses
  const allSameNonCleanFilter =
    rendered.length === 1 && (rendered[0].filter === 'radio' || rendered[0].filter === 'broadcast');
  const PAUSE_SEC = 0.32;
  const pauseBuf = Buffer.alloc(Math.round(TARGET_RATE * PAUSE_SEC) * 2); // 320ms silence
  const pcmPieces = [];
  const segDurations = [];

  for (let i = 0; i < rendered.length; i++) {
    const { rawBuf, mime, filter } = rendered[i];
    const srcRate = parseSampleRate(mime);
    let pcm = srcRate > TARGET_RATE ? downsamplePcm16(rawBuf, srcRate, TARGET_RATE) : rawBuf;
    // When a turn mixes clean narration with radio/broadcast lines, bake the DSP directly into that segment
    if (!allSameNonCleanFilter && (filter === 'radio' || filter === 'broadcast')) {
      pcm = applyPcmFilter(pcm, TARGET_RATE, filter);
    }
    segDurations.push(pcm.length / (TARGET_RATE * 2));
    pcmPieces.push(pcm);
    if (i < rendered.length - 1) pcmPieces.push(pauseBuf);
  }

  const { cues, durationSec } = buildAudioCuesFromDurations(segments, segDurations, PAUSE_SEC);
  const stitchedPcm = Buffer.concat(pcmPieces);
  const wavBuf = pcmToWav(stitchedPcm, TARGET_RATE);
  const opusBuf = tryCompressWavToOpus(wavBuf);
  const finalBuf = opusBuf || wavBuf;
  const ext = opusBuf ? '.ogg' : '.wav';

  fs.mkdirSync(outDir, { recursive: true });
  const fileName = `${fileStem}${ext}`;
  fs.writeFileSync(path.join(outDir, fileName), finalBuf);

  return {
    fileName,
    url: `/media/${fileName}`,
    bytes: finalBuf.length,
    filter: allSameNonCleanFilter ? rendered[0].filter : 'clean',
    model: cfg.model,
    cues,
    durationSec
  };
}
