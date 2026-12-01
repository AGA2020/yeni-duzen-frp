// Procedural Web Audio API soundscape & SFX (zero external audio dependencies)
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.ambientGain = null;
    this.enabled = false;
    this.volume = 0.35;
    this.currentMood = 'rain_dystopia';
    this.activeNodes = [];
    this.ttsEnabled = true;
    this.narrationEl = null;
    this.narrationId = null;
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

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, Number(v)));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.08);
    }
    if (this.narrationEl) {
      this.narrationEl.volume = this.volume === 0 ? 0 : Math.min(1, Math.max(0.45, this.volume * 1.45));
    }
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

  playDiceRoll() {
    for (let i = 0; i < 6; i++) {
      this.playTone(260 + Math.random() * 420, 0.05, 'triangle', 0.12, i * 0.075);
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
    this.playTone(880, 0.11, 'sine', 0.16, 0);
    this.playTone(1174.66, 0.22, 'sine', 0.14, 0.09);
  }

  playTurnNotify() {
    this.playTone(392, 0.12, 'triangle', 0.12, 0);
    this.playTone(523.25, 0.18, 'triangle', 0.14, 0.09);
  }

  playNarrationAudio(entryId, srcUrl) {
    if (!srcUrl) return;
    this.stopNarration();
    try {
      const el = new Audio(srcUrl);
      el.volume = this.volume === 0 ? 0 : Math.min(1, Math.max(0.55, this.volume * 1.45));
      this.narrationEl = el;
      this.narrationId = entryId;
      this.onNarrationChange?.(entryId, true);
      const finish = () => {
        if (this.narrationEl === el) {
          this.narrationEl = null;
          this.narrationId = null;
          this.onNarrationChange?.(null, false);
        }
      };
      el.addEventListener('ended', finish);
      el.addEventListener('error', finish);
      el.play().catch(finish);
    } catch {
      this.stopNarration();
    }
  }

  stopNarration() {
    if (this.narrationEl) {
      try {
        this.narrationEl.pause();
        this.narrationEl.currentTime = 0;
      } catch { /* ignore */ }
      this.narrationEl = null;
    }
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
