import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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

// Wrap raw 16-bit signed PCM (24kHz mono default) in a standard 44-byte RIFF/WAV header
function pcmToWav(pcmBuf, sampleRate = 24000, channels = 1, bitsPerSample = 16) {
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

function parseSampleRate(mimeType) {
  const m = String(mimeType || '').match(/rate=(\d+)/i);
  return m ? Number(m[1]) : 24000;
}

function pickVoiceForEntry(entry) {
  const type = entry.type || 'narration';
  const speaker = String(entry.speaker || '').toLowerCase().replace(/\u0307/g, '');
  if (type === 'broadcast' || /(solberg|chairman|yay[ıi]n|hoparlör|anons)/i.test(speaker)) {
    return {
      voiceName: 'Orus',
      filter: 'broadcast',
      style: 'Speak in natural Turkish like a smooth, cold, calculating 64-year-old puppet statesman delivering a calm, authoritative state propaganda broadcast.'
    };
  }
  if (type === 'npc') {
    if (/(elena|varga|kad[ıi]n|zeynep|selin|ece|nehir|defne|doktor)/i.test(speaker)) {
      return {
        voiceName: 'Kore',
        filter: 'clean',
        style: 'Speak in natural Turkish like a stern, battle-hardened female underground resistance commander.'
      };
    }
    if (/(asayi[şs]|devriye|memur|telsiz|subay|komuta|dron)/i.test(speaker)) {
      return {
        voiceName: 'Puck',
        filter: 'radio',
        style: 'Speak in natural Turkish like a tense, curt occupation peacekeeper officer speaking through a helmet radio.'
      };
    }
    return {
      voiceName: 'Fenrir',
      filter: 'clean',
      style: 'Speak in natural Turkish like a gritty, weathered underground resistance survivor speaking urgently in a dark occupied city.'
    };
  }
  // Default: Baldur's Gate 3-inspired dark atmospheric narrator
  return {
    voiceName: 'Charon',
    filter: 'clean',
    style: 'Read in natural Turkish like a deep, resonant, dramatic Baldur\'s Gate 3 narrator. Calm, dark, measured pacing with cinematic pauses and atmospheric tension.'
  };
}

/**
 * Generates a single Gemini TTS audio file for the speakable GM entries of a turn.
 * Uses 1 API call per turn (single-speaker or 2-speaker multi-speaker when Narration + NPC appear together).
 */
export async function synthesizeTurnAudio(entries, outDir, fileStem) {
  const cfg = getTtsConfig();
  if (!cfg.enabled) return null;

  const speakable = (entries || []).filter((e) =>
    e && (e.type === 'narration' || e.type === 'npc' || e.type === 'broadcast') && String(e.text || '').trim().length > 0
  );
  if (speakable.length === 0) return null;

  // Build either single-speaker or 2-speaker prompt to keep every turn to strictly 1 API request
  const firstProfile = pickVoiceForEntry(speakable[0]);
  const npcEntry = speakable.find((e) => e.type === 'npc' || e.type === 'broadcast');
  const narEntries = speakable.filter((e) => e.type === 'narration');

  let promptText = '';
  let speechConfig;
  let audioFilter = firstProfile.filter;

  if (narEntries.length > 0 && npcEntry && pickVoiceForEntry(npcEntry).voiceName !== firstProfile.voiceName) {
    const npcProfile = pickVoiceForEntry(npcEntry);
    const scriptLines = [];
    for (const e of speakable) {
      const label = e.type === 'narration' ? 'Anlatici' : 'Karakter';
      const clean = String(e.text).replace(/\s+/g, ' ').trim();
      scriptLines.push(`${label}: ${clean}`);
    }
    promptText =
      `Perform this Turkish tabletop RPG scene dramatically. ` +
      `Anlatici is a deep, grim, atmospheric Baldur's Gate 3 style narrator. ` +
      `Karakter speaks in character (${npcProfile.style}). ` +
      `Read only the dialogue text naturally in Turkish without reading speaker labels aloud:\n\n` +
      scriptLines.join('\n');

    speechConfig = {
      multiSpeakerVoiceConfig: {
        speakerVoiceConfigs: [
          { speaker: 'Anlatici', voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Charon' } } },
          { speaker: 'Karakter', voiceConfig: { prebuiltVoiceConfig: { voiceName: npcProfile.voiceName } } }
        ]
      }
    };
    audioFilter = 'clean';
  } else {
    const combined = speakable.map((e) => String(e.text).replace(/\s+/g, ' ').trim()).join('\n\n');
    promptText = `${firstProfile.style}\n\nMetin:\n${combined}`;
    speechConfig = {
      voiceConfig: {
        prebuiltVoiceConfig: { voiceName: firstProfile.voiceName }
      }
    };
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
  const body = {
    contents: [{ parts: [{ text: promptText }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig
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

  let finalBuf = rawBuf;
  let ext = '.wav';
  if (/pcm|l16/i.test(mime)) {
    finalBuf = pcmToWav(rawBuf, parseSampleRate(mime));
    ext = '.wav';
  } else if (/mpeg|mp3/i.test(mime)) {
    ext = '.mp3';
  } else if (/ogg/i.test(mime)) {
    ext = '.ogg';
  } else if (/wav/i.test(mime)) {
    ext = '.wav';
  }

  fs.mkdirSync(outDir, { recursive: true });
  const fileName = `${fileStem}${ext}`;
  const fullPath = path.join(outDir, fileName);
  fs.writeFileSync(fullPath, finalBuf);

  return {
    fileName,
    url: `/media/${fileName}`,
    bytes: finalBuf.length,
    filter: audioFilter,
    model: cfg.model
  };
}
