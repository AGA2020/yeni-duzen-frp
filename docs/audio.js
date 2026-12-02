// Procedural Web Audio API soundscape & SFX (zero external audio dependencies)
export const NARRATION_RATES = [1, 1.15, 1.3];

export function normalizeNarrationRate(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 1;
  let best = NARRATION_RATES[0];
  let bestDiff = Math.abs(n - best);
  for (const r of NARRATION_RATES) {
    const d = Math.abs(n - r);
    if (d < bestDiff) {
      best = r;
      bestDiff = d;
    }
  }
  return best;
}

export function formatNarrationRate(rate) {
  const r = normalizeNarrationRate(rate);
  return r === 1 ? '1.0x' : `${r}x`;
}

const SPEAKER_GENERIC_TITLES = new Set(['komutan', 'subay', 'chairman', 'asayiş', 'doktor', 'sürücü', 'lider', 'memur', 'ajan', 'teğmen', 'yüzbaşı', 'başkan']);

/**
 * Resolves who is currently speaking during active TTS narration for the live stage portrait pill.
 * Pure helper (Node-safe for direct unit testing).
 */
export function resolveActiveSpeakerInfo(state, narrationId, currentEntry = null, knownPortraits = {}) {
  if (!narrationId || !state) return null;
  if (narrationId === '__recap__' || String(narrationId).startsWith('recap')) {
    return {
      kind: 'recap',
      speaker: state.recap?.title || 'Önceki Bölümde',
      portrait: '',
      npcId: '',
      filter: 'clean',
      extraSpeakers: 0
    };
  }
  const feed = Array.isArray(state.feed) ? state.feed : [];
  const playingEntry = feed.find((e) => e.id === narrationId) || null;
  if (!playingEntry) {
    return { kind: 'narrator', speaker: 'ANLATICI', portrait: '', npcId: '', filter: 'clean', extraSpeakers: 0 };
  }
  const sameTurnNpc = feed.filter((e) => e.turn === playingEntry.turn && (e.type === 'npc' || e.type === 'broadcast'));
  let focus = null;
  if (currentEntry && currentEntry.turn === playingEntry.turn && (currentEntry.type === 'npc' || currentEntry.type === 'broadcast')) {
    focus = currentEntry;
  } else if (playingEntry.type === 'npc' || playingEntry.type === 'broadcast') {
    focus = playingEntry;
  } else if (sameTurnNpc.length > 0) {
    focus = sameTurnNpc[0];
  }

  const filter = playingEntry.audioFilter || focus?.audioFilter || 'clean';
  if (!focus) {
    return { kind: 'narrator', speaker: 'ANLATICI', portrait: '', npcId: '', filter, extraSpeakers: 0 };
  }

  const normTr = (s) => String(s || '').toLocaleLowerCase('tr-TR');
  const rawSpeaker = String(focus.speaker || 'NPC').trim();
  const normSp = normTr(rawSpeaker);
  const npcs = state.codex?.npcs || [];
  let matchedNpc = null;
  for (const npc of npcs) {
    if (!npc?.name) continue;
    const normNpc = normTr(npc.name);
    const firstTok = normNpc.split(/[\s()"'—–-]+/).find((w) => w.length >= 4 && !SPEAKER_GENERIC_TITLES.has(w));
    if (normSp.includes(normNpc) || (firstTok && normSp.includes(firstTok))) {
      matchedNpc = npc;
      break;
    }
  }
  let portrait = focus.portrait || matchedNpc?.portrait || '';
  if (!portrait && knownPortraits) {
    for (const [key, url] of Object.entries(knownPortraits)) {
      if (normSp.includes(key)) {
        portrait = url;
        break;
      }
    }
  }
  const uniqueSpeakers = new Set(sameTurnNpc.map((e) => normTr(e.speaker || '')));
  const extraSpeakers = Math.max(0, uniqueSpeakers.size - 1);
  return {
    kind: focus.type === 'broadcast' ? 'broadcast' : 'npc',
    speaker: rawSpeaker,
    portrait,
    npcId: matchedNpc?.id || '',
    mood: focus.mood || '',
    filter,
    extraSpeakers
  };
}

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.ambientGain = null;
    this.enabled = false;
    this.ambientVolume = this._readSavedVol('yd_vol_ambient', 0.35);
    this.narrationVolume = this._readSavedVol('yd_vol_narration', 0.75);
    this.narrationRate = this._readSavedRate('yd_narration_rate', 1);
    this.videoVolume = this._readSavedVol('yd_vol_video', 0.45);
    this.videoDucked = false;
    this.volume = this.ambientVolume;
    this.currentMood = 'rain_dystopia';
    this.activeNodes = [];
    this.ttsEnabled = true;
    this.narrationEl = null;
    this.narrationSource = null;
    this.narrationNodes = [];
    this.narrationGain = null;
    this.narrationId = null;
    this.narrationToken = 0;
    this.onNarrationChange = null;
  }

  ensureCtx() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return false;
      this.ctx = new Ctx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.ctx.destination);

      this.ambientGain = this.ctx.createGain();
      this.ambientGain.gain.value = 0.4;
      this.ambientGain.connect(this.masterGain);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return true;
  }

  _readSavedVol(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return fallback;
      const n = Number(raw);
      return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fallback;
    } catch {
      return fallback;
    }
  }

  _readSavedRate(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : normalizeNarrationRate(raw);
    } catch {
      return fallback;
    }
  }

  setNarrationRate(rate) {
    this.narrationRate = normalizeNarrationRate(rate);
    try { localStorage.setItem('yd_narration_rate', String(this.narrationRate)); } catch { /* ignore */ }
    if (this.narrationEl) {
      try {
        this.narrationEl.playbackRate = this.narrationRate;
        this.narrationEl.preservesPitch = true;
      } catch { /* ignore */ }
    }
    if (this.narrationSource?.playbackRate) {
      try {
        this.narrationSource.playbackRate.value = this.narrationRate;
      } catch { /* ignore */ }
    }
    return this.narrationRate;
  }

  cycleNarrationRate() {
    const idx = NARRATION_RATES.indexOf(normalizeNarrationRate(this.narrationRate));
    const next = NARRATION_RATES[(idx + 1) % NARRATION_RATES.length];
    return this.setNarrationRate(next);
  }

  setAmbientVolume(v) {
    this.ambientVolume = Math.max(0, Math.min(1, Number(v)));
    this.volume = this.ambientVolume;
    try { localStorage.setItem('yd_vol_ambient', String(this.ambientVolume)); } catch { /* ignore */ }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.ambientVolume, this.ctx.currentTime, 0.08);
    }
  }

  setNarrationVolume(v) {
    this.narrationVolume = Math.max(0, Math.min(1, Number(v)));
    try { localStorage.setItem('yd_vol_narration', String(this.narrationVolume)); } catch { /* ignore */ }
    if (this.narrationEl) {
      this.narrationEl.volume = this.narrationVolume;
    }
    if (this.narrationGain && this.ctx) {
      this.narrationGain.gain.setTargetAtTime(this.narrationVolume, this.ctx.currentTime, 0.05);
    }
  }

  setVideoVolume(v) {
    this.videoVolume = Math.max(0, Math.min(1, Number(v)));
    try { localStorage.setItem('yd_vol_video', String(this.videoVolume)); } catch { /* ignore */ }
    this.applyVideoVolumes();
  }

  applyVideoVolumes() {
    const scale = this.videoDucked ? 0.25 : 1;
    const effective = Math.max(0, Math.min(1, this.videoVolume * scale));
    if (typeof document === 'undefined') return;
    for (const id of ['stageVideo', 'introVideo', 'lightboxVideo']) {
      const el = document.getElementById(id);
      if (el) el.volume = id === 'stageVideo' ? effective : this.videoVolume;
    }
  }

  setVolume(v) {
    this.setAmbientVolume(v);
  }

  duckAmbient(ducked) {
    this.videoDucked = Boolean(ducked);
    this.applyVideoVolumes();
    if (!this.ambientGain || !this.ctx) return;
    this.ambientGain.gain.setTargetAtTime(ducked ? 0.13 : 0.4, this.ctx.currentTime, 0.18);
  }

  toggle() {
    if (!this.enabled) {
      if (!this.ensureCtx()) return false;
      this.enabled = true;
      this.startAmbient(this.currentMood);
    } else {
      this.enabled = false;
      this.stopAmbient();
    }
    return this.enabled;
  }

  stopAmbient() {
    for (const node of this.activeNodes) {
      try {
        if (typeof node.stop === 'function') node.stop();
        if (typeof node.disconnect === 'function') node.disconnect();
      } catch { /* ignore */ }
    }
    this.activeNodes = [];
  }

  setMood(mood) {
    if (!mood || mood === this.currentMood) return;
    this.currentMood = mood;
    if (this.enabled) {
      this.startAmbient(mood);
    }
  }

  createNoiseBuffer(seconds = 3) {
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * seconds;
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Pinkish rain noise
      last = (last + 0.06 * white) / 1.06;
      data[i] = last * 2.5;
    }
    return buffer;
  }

  startAmbient(mood) {
    this.stopAmbient();
    if (!this.enabled || !this.ensureCtx()) return;
    const now = this.ctx.currentTime;

    // Layer 1: Low dystopian city / citadel hum
    const osc = this.ctx.createOscillator();
    const oscFilter = this.ctx.createBiquadFilter();
    const oscGain = this.ctx.createGain();
    osc.type = mood === 'combat' ? 'sawtooth' : 'triangle';
    osc.frequency.value = mood === 'combat' ? 52 : mood === 'tension' ? 44 : 38;
    oscFilter.type = 'lowpass';
    oscFilter.frequency.value = mood === 'combat' ? 140 : 100;
    oscGain.gain.setValueAtTime(0.001, now);
    oscGain.gain.exponentialRampToValueAtTime(mood === 'combat' ? 0.22 : 0.14, now + 1.2);

    // Subtle LFO pulse for tension/combat
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = mood === 'combat' ? 2.1 : mood === 'tension' ? 0.65 : 0.18;
    lfoGain.gain.value = mood === 'combat' ? 0.08 : 0.04;
    lfo.connect(lfoGain);
    lfoGain.connect(oscGain.gain);

    osc.connect(oscFilter);
    oscFilter.connect(oscGain);
    oscGain.connect(this.ambientGain);
    osc.start();
    lfo.start();
    this.activeNodes.push(osc, lfo, oscFilter, oscGain, lfoGain);

    // Layer 2: Rain / static wind noise
    if (mood === 'rain_dystopia' || mood === 'hq_quiet' || mood === 'tension' || mood === 'broadcast') {
      const src = this.ctx.createBufferSource();
      src.buffer = this.createNoiseBuffer(4);
      src.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = mood === 'rain_dystopia' ? 1150 : mood === 'broadcast' ? 1800 : 650;
      filter.Q.value = mood === 'rain_dystopia' ? 0.7 : 1.4;

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.exponentialRampToValueAtTime(mood === 'rain_dystopia' ? 0.26 : 0.11, now + 1.2);

      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.ambientGain);
      src.start();
      this.activeNodes.push(src, filter, nGain);
    }
  }

  playTone(freq, duration = 0.16, type = 'sine', gainVal = 0.18, delay = 0) {
    if (!this.enabled || !this.ensureCtx()) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  makeDistortionCurve(amount = 16) {
    const samples = 256;
    const curve = new Float32Array(samples);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  playNoiseClick(duration = 0.035, freq = 1400, gainVal = 0.14, delay = 0, dest = null) {
    if (!this.ensureCtx()) return;
    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(0.25);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = 1.6;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0005, gainVal), now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest || this.masterGain);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  playDiceRoll() {
    if (!this.enabled || !this.ensureCtx()) return;
    for (let i = 0; i < 6; i++) {
      const d = i * 0.072;
      this.playNoiseClick(0.032, 950 + Math.random() * 1400, 0.14, d);
      this.playTone(240 + Math.random() * 380, 0.042, 'triangle', 0.09, d);
    }
  }

  playRollResult(natural, success) {
    if (natural === 20) {
      this.playTone(523.25, 0.16, 'triangle', 0.22, 0);
      this.playTone(659.25, 0.18, 'triangle', 0.22, 0.1);
      this.playTone(783.99, 0.35, 'triangle', 0.25, 0.2);
    } else if (natural === 1) {
      this.playTone(170, 0.25, 'sawtooth', 0.2, 0);
      this.playTone(115, 0.4, 'sawtooth', 0.22, 0.18);
    } else if (success) {
      this.playTone(440, 0.14, 'sine', 0.16, 0);
      this.playTone(554.37, 0.22, 'sine', 0.18, 0.1);
    } else {
      this.playTone(240, 0.2, 'triangle', 0.16, 0);
      this.playTone(190, 0.28, 'triangle', 0.16, 0.12);
    }
  }

  playWhisperPing() {
    if (!this.enabled || !this.ensureCtx()) return;
    this.playNoiseClick(0.04, 2100, 0.07, 0);
    this.playTone(880, 0.1, 'sine', 0.15, 0.02);
    this.playTone(1174.66, 0.2, 'sine', 0.13, 0.1);
  }

  playMapPing() {
    if (!this.enabled || !this.ensureCtx()) return;
    this.playTone(1046.5, 0.09, 'sine', 0.13, 0);
    this.playTone(1567.98, 0.22, 'sine', 0.11, 0.075);
  }

  playTurnNotify() {
    this.playTone(392, 0.12, 'triangle', 0.12, 0);
    this.playTone(523.25, 0.18, 'triangle', 0.14, 0.09);
  }

  playSceneSfx(cue) {
    if (!this.enabled || !cue || !this.ensureCtx()) return;
    const key = String(cue).toLowerCase().trim();
    const ctx = this.ctx;
    const base = ctx.currentTime;

    const triggerSweep = (fStart, fEnd, dur, type, peakGain, delay = 0, filterFreq = 0) => {
      const t = base + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(fStart, t);
      osc.frequency.exponentialRampToValueAtTime(Math.max(18, fEnd), t + dur);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(peakGain, t + Math.min(0.025, dur * 0.18));
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      if (filterFreq > 0) {
        const flt = ctx.createBiquadFilter();
        flt.type = 'lowpass';
        flt.frequency.setValueAtTime(filterFreq, t);
        osc.connect(flt);
        flt.connect(gain);
      } else {
        osc.connect(gain);
      }
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    };

    const triggerNoise = (dur, filterType, freqStart, freqEnd, peakGain, delay = 0, q = 1.0) => {
      const t = base + delay;
      const src = ctx.createBufferSource();
      src.buffer = this.createNoiseBuffer(Math.max(0.5, dur + 0.2));
      const flt = ctx.createBiquadFilter();
      flt.type = filterType;
      flt.Q.value = q;
      flt.frequency.setValueAtTime(freqStart, t);
      if (freqEnd && freqEnd !== freqStart) {
        flt.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t + dur);
      }
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(peakGain, t + Math.min(0.015, dur * 0.15));
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(flt);
      flt.connect(gain);
      gain.connect(this.masterGain);
      src.start(t);
      src.stop(t + dur + 0.04);
    };

    switch (key) {
      case 'gunfire':
        for (let i = 0; i < 3; i++) {
          const d = i * 0.115;
          triggerNoise(0.095, 'bandpass', 2400, 520, 0.34, d, 0.9);
          triggerSweep(190, 48, 0.085, 'triangle', 0.24, d);
        }
        break;
      case 'explosion':
        triggerSweep(120, 26, 0.95, 'sawtooth', 0.34, 0, 260);
        triggerNoise(1.25, 'lowpass', 980, 140, 0.42, 0.01, 0.7);
        triggerNoise(0.55, 'bandpass', 1900, 620, 0.16, 0.14, 1.4);
        break;
      case 'alarm':
        for (let i = 0; i < 3; i++) {
          const d = i * 0.38;
          triggerSweep(480, 740, 0.18, 'sawtooth', 0.18, d, 1450);
          triggerSweep(740, 460, 0.18, 'sawtooth', 0.16, d + 0.18, 1300);
        }
        break;
      case 'plasma':
        triggerSweep(260, 1420, 0.14, 'sine', 0.14, 0);
        triggerSweep(1750, 130, 0.36, 'sawtooth', 0.24, 0.13, 2400);
        triggerNoise(0.28, 'bandpass', 2800, 600, 0.2, 0.13, 1.8);
        break;
      case 'heartbeat':
        for (let i = 0; i < 2; i++) {
          const d = i * 0.62;
          triggerSweep(76, 38, 0.15, 'sine', 0.34, d);
          triggerSweep(66, 34, 0.18, 'sine', 0.26, d + 0.19);
        }
        break;
      case 'door_breach':
        triggerNoise(0.22, 'bandpass', 1350, 320, 0.34, 0, 1.2);
        triggerSweep(260, 52, 0.24, 'square', 0.22, 0, 480);
        triggerSweep(820, 310, 0.32, 'sawtooth', 0.12, 0.05, 1100);
        triggerNoise(0.42, 'lowpass', 520, 140, 0.24, 0.12, 0.8);
        break;
      case 'radio_burst':
        this.playRadioSquelch(true, this.masterGain);
        triggerNoise(0.24, 'bandpass', 1800, 1200, 0.18, 0.06, 2.0);
        this.playTone(1320, 0.05, 'sine', 0.12, 0.1);
        this.playTone(1680, 0.05, 'sine', 0.12, 0.16);
        setTimeout(() => this.playRadioSquelch(false, this.masterGain), 310);
        break;
      default:
        break;
    }
  }

  playRadioSquelch(opening = true, dest = null) {
    if (!this.ensureCtx()) return;
    const target = dest || this.ctx.destination;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(opening ? 1480 : 1120, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.08, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.048);
    osc.connect(gain);
    gain.connect(target);
    osc.start(now);
    osc.stop(now + 0.06);
    this.playNoiseClick(opening ? 0.075 : 0.065, 1750, 0.11, opening ? 0.02 : 0, target);
  }

  playPaChime(dest = null) {
    if (!this.ensureCtx()) return;
    const target = dest || this.ctx.destination;
    const notes = [
      { freq: 659.25, delay: 0, dur: 0.22 },
      { freq: 493.88, delay: 0.17, dur: 0.32 }
    ];
    for (const n of notes) {
      const now = this.ctx.currentTime + n.delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(n.freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.11, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.dur);
      osc.connect(gain);
      gain.connect(target);
      osc.start(now);
      osc.stop(now + n.dur + 0.03);
    }
  }

  _playDirectNarration(entryId, srcUrl, token) {
    try {
      const el = new Audio(srcUrl);
      el.volume = this.narrationVolume;
      el.playbackRate = this.narrationRate;
      el.preservesPitch = true;
      this.narrationEl = el;
      this.duckAmbient(true);
      const finish = () => {
        if (this.narrationToken !== token) return;
        this.narrationEl = null;
        this.narrationId = null;
        this.duckAmbient(false);
        this.onNarrationChange?.(null, false);
      };
      el.addEventListener('ended', finish);
      el.addEventListener('error', finish);
      el.play().catch(finish);
    } catch {
      this.stopNarration();
    }
  }

  async _playFilteredNarration(entryId, srcUrl, filterMode, token) {
    try {
      if (!this.ensureCtx()) {
        this._playDirectNarration(entryId, srcUrl, token);
        return;
      }
      if (this.ctx.state === 'suspended') {
        await this.ctx.resume().catch(() => {});
      }
      const res = await fetch(srcUrl);
      if (!res.ok) throw new Error('Audio fetch failed');
      const arrBuf = await res.arrayBuffer();
      if (this.narrationToken !== token) return;
      const decoded = await this.ctx.decodeAudioData(arrBuf.slice(0));
      if (this.narrationToken !== token) return;

      const ctx = this.ctx;
      const outGain = ctx.createGain();
      outGain.gain.value = this.narrationVolume;
      outGain.connect(ctx.destination);
      this.narrationGain = outGain;
      this.duckAmbient(true);

      const src = ctx.createBufferSource();
      src.buffer = decoded;
      src.playbackRate.value = this.narrationRate;
      this.narrationSource = src;
      const createdNodes = [src, outGain];

      let leadSec = 0;
      if (filterMode === 'radio') {
        leadSec = 0.13;
        this.playRadioSquelch(true, outGain);

        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 420;

        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 2650;

        const peak = ctx.createBiquadFilter();
        peak.type = 'peaking';
        peak.frequency.value = 1450;
        peak.Q.value = 1.4;
        peak.gain.value = 5.5;

        const shaper = ctx.createWaveShaper();
        shaper.curve = this.makeDistortionCurve(16);
        shaper.oversample = '2x';

        const boost = ctx.createGain();
        boost.gain.value = 1.12;

        src.connect(hp);
        hp.connect(lp);
        lp.connect(peak);
        peak.connect(shaper);
        shaper.connect(boost);
        boost.connect(outGain);
        createdNodes.push(hp, lp, peak, shaper, boost);

        // Subtle underlying comms static bed while talking
        const staticSrc = ctx.createBufferSource();
        staticSrc.buffer = this.createNoiseBuffer(2);
        staticSrc.loop = true;
        const staticFilter = ctx.createBiquadFilter();
        staticFilter.type = 'bandpass';
        staticFilter.frequency.value = 1650;
        staticFilter.Q.value = 1.1;
        const staticGain = ctx.createGain();
        staticGain.gain.value = 0.022;
        staticSrc.connect(staticFilter);
        staticFilter.connect(staticGain);
        staticGain.connect(outGain);
        staticSrc.start(ctx.currentTime + leadSec);
        staticSrc.stop(ctx.currentTime + leadSec + decoded.duration + 0.08);
        createdNodes.push(staticSrc, staticFilter, staticGain);
      } else {
        // 'broadcast' — City 17 street megaphone / PA tower
        leadSec = 0.38;
        this.playPaChime(outGain);

        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 260;

        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 3350;

        const peak = ctx.createBiquadFilter();
        peak.type = 'peaking';
        peak.frequency.value = 1220;
        peak.Q.value = 1.1;
        peak.gain.value = 4.2;

        const dry = ctx.createGain();
        dry.gain.value = 0.92;

        const delay = ctx.createDelay(0.5);
        delay.delayTime.value = 0.115;
        const fb = ctx.createGain();
        fb.gain.value = 0.2;
        const echoLp = ctx.createBiquadFilter();
        echoLp.type = 'lowpass';
        echoLp.frequency.value = 1800;
        const wet = ctx.createGain();
        wet.gain.value = 0.25;

        src.connect(hp);
        hp.connect(lp);
        lp.connect(peak);
        peak.connect(dry);
        dry.connect(outGain);

        peak.connect(delay);
        delay.connect(echoLp);
        echoLp.connect(fb);
        fb.connect(delay);
        echoLp.connect(wet);
        wet.connect(outGain);
        createdNodes.push(hp, lp, peak, dry, delay, fb, echoLp, wet);
      }

      this.narrationNodes = createdNodes;
      src.onended = () => {
        if (this.narrationToken !== token) return;
        if (filterMode === 'radio') {
          this.playRadioSquelch(false, outGain);
        }
        const cleanupDelay = filterMode === 'radio' ? 140 : 280;
        setTimeout(() => {
          if (this.narrationToken !== token) return;
          this._clearNarrationNodes();
          this.narrationId = null;
          this.duckAmbient(false);
          this.onNarrationChange?.(null, false);
        }, cleanupDelay);
      };
      src.start(ctx.currentTime + leadSec);
    } catch {
      if (this.narrationToken === token) {
        this._clearNarrationNodes();
        this._playDirectNarration(entryId, srcUrl, token);
      }
    }
  }

  _clearNarrationNodes() {
    for (const node of this.narrationNodes) {
      try {
        if (typeof node.stop === 'function') node.stop();
        if (typeof node.disconnect === 'function') node.disconnect();
      } catch { /* ignore */ }
    }
    this.narrationNodes = [];
    this.narrationSource = null;
    this.narrationGain = null;
  }

  playNarrationAudio(entryId, srcUrl, filterMode = 'clean') {
    if (!srcUrl) return;
    this.stopNarration();
    const token = ++this.narrationToken;
    this.narrationId = entryId;
    this.onNarrationChange?.(entryId, true);

    if (filterMode === 'radio' || filterMode === 'broadcast') {
      this._playFilteredNarration(entryId, srcUrl, filterMode, token);
    } else {
      this._playDirectNarration(entryId, srcUrl, token);
    }
  }

  stopNarration() {
    this.narrationToken++;
    if (this.narrationEl) {
      try {
        this.narrationEl.pause();
        this.narrationEl.currentTime = 0;
      } catch { /* ignore */ }
      this.narrationEl = null;
    }
    this._clearNarrationNodes();
    this.duckAmbient(false);
    if (this.narrationId !== null) {
      this.narrationId = null;
      this.onNarrationChange?.(null, false);
    }
  }

  speak() {
    // Robotic browser speechSynthesis intentionally disabled; Gemini AI Narrator audio is used instead.
  }

  stopSpeak() {
    this.stopNarration();
  }
}
