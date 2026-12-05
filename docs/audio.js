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
  // v4.61: köprü kodeks kimliği bağladıysa önce o (etiket "SUBAY KAEL (ESİR)" olsa da Kael'in dosyası)
  let matchedNpc = focus.npcId ? npcs.find((n) => n?.id === focus.npcId) || null : null;
  for (const npc of matchedNpc ? [] : npcs) {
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
  const uniqueSpeakers = new Set(sameTurnNpc.map((e) => e.npcId || normTr(e.speaker || '')));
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

/**
 * Splits long narration/dialogue text into compact 2–3 line VN pages at sentence boundaries
 * without dropping a single word (pure helper, Node-testable).
 */
export function splitTextIntoVnPages(rawText, maxChars = 250) {
  const clean = String(rawText || '').trim();
  if (!clean) return [{ text: '', startFrac: 0, endFrac: 1 }];
  if (clean.length <= maxChars) return [{ text: clean, startFrac: 0, endFrac: 1 }];

  // Preserve explicit paragraphs first, then split long paragraphs at sentence boundaries
  const paragraphs = clean.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  const sentences = [];
  for (const para of paragraphs) {
    const parts = para.match(/[^.!?…]+(?:[.!?…]+["”»']?|$)/g) || [para];
    for (const s of parts) {
      const t = s.trim();
      if (t) sentences.push(t);
    }
  }
  if (sentences.length <= 1) return [{ text: clean, startFrac: 0, endFrac: 1 }];

  const chunks = [];
  let cur = '';
  for (const s of sentences) {
    if (!cur) {
      cur = s;
    } else if (cur.length + 1 + s.length <= maxChars) {
      cur = `${cur} ${s}`;
    } else {
      chunks.push(cur);
      cur = s;
    }
  }
  if (cur) chunks.push(cur);
  // Avoid an awkward tiny trailing orphan (<55 chars) by merging into previous chunk if reasonable
  if (chunks.length >= 2 && chunks[chunks.length - 1].length < 55 && chunks[chunks.length - 2].length + chunks[chunks.length - 1].length <= maxChars + 75) {
    const tail = chunks.pop();
    chunks[chunks.length - 1] = `${chunks[chunks.length - 1]} ${tail}`;
  }

  const totalLen = Math.max(1, chunks.reduce((acc, c) => acc + c.length, 0));
  let offset = 0;
  return chunks.map((text) => {
    const startFrac = offset / totalLen;
    offset += text.length;
    const endFrac = offset / totalLen;
    return { text, startFrac, endFrac };
  });
}

export function paginateStoryEntries(entries = [], maxChars = 250) {
  const pages = [];
  for (const e of entries || []) {
    if (!e) continue;
    const parts = splitTextIntoVnPages(e.text || '', maxChars);
    for (let i = 0; i < parts.length; i++) {
      pages.push({
        ...e,
        parentId: e.id,
        text: parts[i].text,
        pageIndex: i,
        pageCount: parts.length,
        startFrac: parts[i].startFrac,
        endFrac: parts[i].endFrac
      });
    }
  }
  return pages;
}

/**
 * Given paginated VN pages, the currently playing audio anchor entry (with exact audioCues
 * or fallback entries from that same reply), and currentSec, returns the matching page index.
 */
export function findSyncedVnPageIndex(pages, anchorEntry, currentSec, durationSec = 0) {
  if (!Array.isArray(pages) || !pages.length || !anchorEntry) return -1;
  const sec = Math.max(0, Number(currentSec) || 0);
  const cues = Array.isArray(anchorEntry.audioCues) && anchorEntry.audioCues.length
    ? anchorEntry.audioCues
    : null;

  if (cues) {
    let activeCue = cues[0];
    for (const c of cues) {
      if (sec >= (Number(c.startSec) || 0) - 0.15) activeCue = c;
    }
    const matching = [];
    pages.forEach((p, idx) => {
      if (p.parentId === activeCue.entryId) matching.push({ p, idx });
    });
    if (!matching.length) return -1;
    if (matching.length === 1) return matching[0].idx;
    const cueDur = Math.max(0.5, (Number(activeCue.endSec) || 0) - (Number(activeCue.startSec) || 0));
    const frac = Math.max(0, Math.min(0.999, (sec - (Number(activeCue.startSec) || 0)) / cueDur));
    const hit = matching.find(({ p }) => frac >= p.startFrac && frac <= p.endFrac) || matching[matching.length - 1];
    return hit.idx;
  }

  // Fallback for legacy turns without audioCues: walk pages anchored to this turn proportionally
  const dur = Number(durationSec || anchorEntry.audioDurationSec || 0);
  if (!(dur > 0)) return -1;
  const startIdx = pages.findIndex((p) => p.parentId === anchorEntry.id);
  if (startIdx < 0) return -1;
  const group = [];
  for (let i = startIdx; i < pages.length; i++) {
    const p = pages[i];
    if (p.turn !== anchorEntry.turn) break;
    if (i > startIdx && p.audioUrl && p.parentId !== anchorEntry.id) break;
    group.push({ p, idx: i });
  }
  if (group.length <= 1) return startIdx;
  const totalChars = Math.max(1, group.reduce((acc, g) => acc + Math.max(1, (g.p.text || '').length), 0));
  const targetChars = Math.max(0, Math.min(0.999, sec / dur)) * totalChars;
  let acc = 0;
  for (const g of group) {
    acc += Math.max(1, (g.p.text || '').length);
    if (targetChars <= acc) return g.idx;
  }
  return group[group.length - 1].idx;
}

const STAT_SHORT_TR = {
  'GÜÇ': 'GÜÇ',
  'ÇEVİKLİK': 'ÇEV',
  'DAYAN.': 'DAY',
  'DAYANIKLILIK': 'DAY',
  'ZEKÂ': 'ZEK',
  'ZEKA': 'ZEK',
  'KARİZMA': 'KAR',
  'KONTROL': 'KNT',
  'NİŞAN': 'NİŞ',
  'İRADE': 'İRD'
};

/** Formats a roll feed entry into a crisp, never-truncated outcome pill with color class. */
export function formatCompactRollPill(entry) {
  const sp = String(entry?.speaker || '');
  const txt = String(entry?.text || '');
  const fullTitle = `${sp ? `${sp}: ` : ''}${txt}`;
  const firstName = sp.split(/\s*[·(]/)[0].trim().split(/\s+/)[0] || 'Oyuncu';
  const statMatch = sp.match(/\(([^)]+)\)/);
  const rawStat = statMatch ? statMatch[1].trim().toLocaleUpperCase('tr-TR') : '';
  const statShort = STAT_SHORT_TR[rawStat] || rawStat.slice(0, 3);
  const statTag = statShort ? ` (${statShort})` : '';

  if (/ŞARJÖR BOŞ/i.test(txt)) {
    return { text: `🔫 ${firstName}: BOŞ TETİK`, cls: 'roll-fail', title: fullTitle };
  }
  if (/İKNA ÇEKİŞMESİ/i.test(txt)) {
    const totM = txt.match(/=\s*(-?\d+)/);
    return { text: `⚖️ ${firstName}: ${totM ? totM[1] : '?'}`, cls: 'roll-contested', title: fullTitle };
  }
  const totM = txt.match(/=\s*(-?\d+)/);
  const dcM = txt.match(/Zorluk\s+(\d+)/i);
  const scorePart = totM ? (dcM ? `${totM[1]}/${dcM[1]}` : totM[1]) : '';

  if (/KRİTİK BAŞARI/i.test(txt)) {
    return { text: `🌟 ${firstName}${statTag}: KRİTİK 20!${scorePart ? ` (${scorePart})` : ''}`, cls: 'roll-crit', title: fullTitle };
  }
  if (/KRİTİK HATA/i.test(txt)) {
    return { text: `💀 ${firstName}${statTag}: KRİTİK 1!${scorePart ? ` (${scorePart})` : ''}`, cls: 'roll-fail', title: fullTitle };
  }
  if (/→\s*BAŞARILI/i.test(txt)) {
    return { text: `✅ ${firstName}${statTag}: ${scorePart || 'BAŞARILI'}`, cls: 'roll-ok', title: fullTitle };
  }
  if (/→\s*BAŞARISIZ/i.test(txt)) {
    return { text: `❌ ${firstName}${statTag}: ${scorePart || 'BAŞARISIZ'}`, cls: 'roll-fail', title: fullTitle };
  }
  const fallback = `${firstName}${statTag}: ${scorePart || txt.slice(0, 36)}`;
  return { text: `🎲 ${fallback}`, cls: '', title: fullTitle };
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
    this.combatMusicEnabled = this._readSavedBool('yd_combat_music', true);
    this.tensionLevel = 0; // 0: calm, 1: high threat (4+), 2: active combat
    this.tensionGain = null;
    this.tensionNodes = [];
    this.tensionTimer = null;
    this.tensionStep = 0;
    this.ttsEnabled = true;
    this.narrationEl = null;
    this.narrationSource = null;
    this.narrationNodes = [];
    this.narrationGain = null;
    this.narrationId = null;
    this.narrationToken = 0;
    this.narrationQueue = [];
    this.narrationProgressTimer = null;
    this.narrationStartCtxTime = 0;
    this.narrationStartOffset = 0;
    this.narrationDuration = 0;
    this.onNarrationChange = null;
    this.onNarrationProgress = null;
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

  _readSavedBool(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return fallback;
      return raw === '1' || raw === 'true';
    } catch {
      return fallback;
    }
  }

  setCombatMusicEnabled(on) {
    this.combatMusicEnabled = Boolean(on);
    try { localStorage.setItem('yd_combat_music', this.combatMusicEnabled ? '1' : '0'); } catch { /* ignore */ }
    this._syncTensionAudio();
    return this.combatMusicEnabled;
  }

  setTensionLevel(level) {
    const lvl = Math.max(0, Math.min(2, Math.round(Number(level) || 0)));
    if (lvl === this.tensionLevel) return;
    this.tensionLevel = lvl;
    this._syncTensionAudio();
  }

  _stopTensionAudio() {
    if (this.tensionTimer) {
      clearInterval(this.tensionTimer);
      this.tensionTimer = null;
    }
    for (const node of this.tensionNodes) {
      try {
        if (typeof node.stop === 'function') node.stop();
        if (typeof node.disconnect === 'function') node.disconnect();
      } catch { /* ignore */ }
    }
    this.tensionNodes = [];
    if (this.tensionGain) {
      try { this.tensionGain.disconnect(); } catch { /* ignore */ }
      this.tensionGain = null;
    }
  }

  _syncTensionAudio() {
    this._stopTensionAudio();
    if (!this.enabled || !this.combatMusicEnabled || this.tensionLevel <= 0) return;
    if (!this.ctx || !this.ambientGain) return;

    const now = this.ctx.currentTime;
    const bus = this.ctx.createGain();
    bus.gain.setValueAtTime(0.001, now);
    bus.gain.exponentialRampToValueAtTime(this.tensionLevel === 2 ? 0.42 : 0.28, now + 0.8);
    bus.connect(this.ambientGain);
    this.tensionGain = bus;

    if (this.tensionLevel === 1) {
      // High threat (4+): subtle sub-bass drone + slow tension pulse
      const oscA = this.ctx.createOscillator();
      const oscB = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const droneGain = this.ctx.createGain();
      oscA.type = 'sine';
      oscA.frequency.value = 55;
      oscB.type = 'triangle';
      oscB.frequency.value = 82.41;
      filter.type = 'lowpass';
      filter.frequency.value = 210;
      droneGain.gain.value = 0.22;
      oscA.connect(filter);
      oscB.connect(filter);
      filter.connect(droneGain);
      droneGain.connect(bus);
      oscA.start(now);
      oscB.start(now);
      this.tensionNodes.push(oscA, oscB, filter, droneGain);

      this.tensionTimer = setInterval(() => {
        if (!this.enabled || !this.combatMusicEnabled || this.tensionLevel !== 1 || !this.ctx || !this.tensionGain) return;
        const t = this.ctx.currentTime;
        const pOsc = this.ctx.createOscillator();
        const pGain = this.ctx.createGain();
        pOsc.type = 'sine';
        pOsc.frequency.setValueAtTime(110, t);
        pOsc.frequency.exponentialRampToValueAtTime(55, t + 0.55);
        pGain.gain.setValueAtTime(0.001, t);
        pGain.gain.linearRampToValueAtTime(0.18, t + 0.06);
        pGain.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
        pOsc.connect(pGain);
        pGain.connect(this.tensionGain);
        pOsc.start(t);
        pOsc.stop(t + 0.7);
      }, 2400);
      return;
    }

    // Active combat (level 2): rhythmic dark synth tactical pulse (105 BPM eighth-notes)
    const pattern = [73.42, 0, 73.42, 87.31, 65.41, 0, 82.41, 73.42]; // D2 / F2 / C2 / E2
    this.tensionStep = 0;
    const playStep = () => {
      if (!this.enabled || !this.combatMusicEnabled || this.tensionLevel !== 2 || !this.ctx || !this.tensionGain) return;
      const t = this.ctx.currentTime;
      const step = this.tensionStep % pattern.length;
      this.tensionStep += 1;
      const freq = pattern[step];
      if (freq > 0) {
        const osc = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const g = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, t);
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(step === 0 || step === 4 ? 380 : 260, t);
        filter.frequency.exponentialRampToValueAtTime(115, t + 0.22);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(step === 0 || step === 4 ? 0.34 : 0.22, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
        osc.connect(filter);
        filter.connect(g);
        g.connect(this.tensionGain);
        osc.start(t);
        osc.stop(t + 0.26);
      }
      if (step === 0 || step === 4) {
        const kick = this.ctx.createOscillator();
        const kg = this.ctx.createGain();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(98, t);
        kick.frequency.exponentialRampToValueAtTime(36, t + 0.14);
        kg.gain.setValueAtTime(0.001, t);
        kg.gain.linearRampToValueAtTime(0.32, t + 0.01);
        kg.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        kick.connect(kg);
        kg.connect(this.tensionGain);
        kick.start(t);
        kick.stop(t + 0.2);
      }
    };
    playStep();
    this.tensionTimer = setInterval(playStep, 285);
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
    this._stopTensionAudio();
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
    this._syncTensionAudio();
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

  playCritBurst(natural) {
    if ((!this.enabled && !this.ttsEnabled) || !this.ensureCtx()) return;
    if (natural !== 20 && natural !== 1) return;
    const vol = this.enabled
      ? Math.max(0.2, this.ambientVolume)
      : Math.max(0.18, this.narrationVolume * 0.45);
    if (vol <= 0.01) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.value = vol;
    out.connect(ctx.destination);
    const notes = natural === 20
      ? [
          [523.25, 0.14, 0, 'triangle', 0.24],
          [659.25, 0.16, 0.08, 'triangle', 0.24],
          [783.99, 0.2, 0.16, 'triangle', 0.26],
          [1046.5, 0.36, 0.24, 'sine', 0.24]
        ]
      : [
          [185, 0.22, 0, 'sawtooth', 0.22],
          [123.47, 0.3, 0.15, 'sawtooth', 0.24],
          [82.41, 0.38, 0.32, 'triangle', 0.22]
        ];
    for (const [freq, dur, delay, type, peak] of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + delay);
      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.exponentialRampToValueAtTime(peak, now + delay + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now + delay);
      osc.stop(now + delay + dur + 0.03);
    }
  }

  playReadyNudge() {
    if ((!this.enabled && !this.ttsEnabled) || !this.ensureCtx()) return;
    const vol = this.enabled
      ? Math.max(0.16, this.ambientVolume * 0.9)
      : Math.max(0.14, this.narrationVolume * 0.35);
    if (vol <= 0.01) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.value = vol;
    out.connect(ctx.destination);
    for (const [freq, dur, delay, peak] of [[659.25, 0.11, 0, 0.16], [880, 0.18, 0.1, 0.15]]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + delay);
      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.exponentialRampToValueAtTime(peak, now + delay + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now + delay);
      osc.stop(now + delay + dur + 0.03);
    }
  }

  playWhisperPing() {
    if ((!this.enabled && !this.ttsEnabled) || !this.ensureCtx()) return;
    const vol = this.enabled
      ? Math.max(0.18, this.ambientVolume)
      : Math.max(0.16, this.narrationVolume * 0.45);
    if (vol <= 0.01) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.value = vol;
    out.connect(ctx.destination);
    this.playNoiseClick(0.032, 2100, 0.06, 0, out);
    for (const [freq, dur, delay, peak] of [[880, 0.14, 0.025, 0.22], [1174.66, 0.28, 0.125, 0.2]]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + delay);
      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.exponentialRampToValueAtTime(peak, now + delay + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now + delay);
      osc.stop(now + delay + dur + 0.03);
    }
  }

  playMapPing() {
    if (!this.enabled || !this.ensureCtx()) return;
    this.playTone(1046.5, 0.09, 'sine', 0.13, 0);
    this.playTone(1567.98, 0.22, 'sine', 0.11, 0.075);
  }

  /** v4.60: tur GM'e gitti — telsiz açılış cızırtısı + kısa iki bip + kapanış (ses efektleri açıkken). */
  playTurnSent() {
    if (!this.enabled || !this.ensureCtx()) return;
    this.playRadioSquelch(true);
    this.playTone(1318.5, 0.07, 'square', 0.05, 0.09);
    this.playTone(1318.5, 0.07, 'square', 0.05, 0.19);
    setTimeout(() => this.playRadioSquelch(false), 330);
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

  _startProgressTicker(entryId, token) {
    this._stopProgressTicker();
    this.narrationProgressTimer = setInterval(() => {
      if (this.narrationToken !== token || !this.narrationId) {
        this._stopProgressTicker();
        return;
      }
      const cur = this.getNarrationCurrentTime();
      const dur = this.getNarrationDuration();
      if (Number.isFinite(cur)) {
        this.onNarrationProgress?.(entryId, cur, dur);
      }
    }, 240);
  }

  _stopProgressTicker() {
    if (this.narrationProgressTimer) {
      clearInterval(this.narrationProgressTimer);
      this.narrationProgressTimer = null;
    }
  }

  getNarrationCurrentTime() {
    if (this.narrationEl) {
      return Number(this.narrationEl.currentTime) || 0;
    }
    if (this.narrationSource && this.ctx && this.narrationStartCtxTime > 0) {
      const elapsed = Math.max(0, this.ctx.currentTime - this.narrationStartCtxTime);
      return this.narrationStartOffset + elapsed * this.narrationRate;
    }
    return 0;
  }

  getNarrationDuration() {
    if (this.narrationEl && Number.isFinite(this.narrationEl.duration)) {
      return this.narrationEl.duration;
    }
    return this.narrationDuration || 0;
  }

  _finishAndDrainQueue(token) {
    if (this.narrationToken !== token) return;
    this._stopProgressTicker();
    this.narrationEl = null;
    this._clearNarrationNodes();
    this.narrationId = null;
    this.narrationDuration = 0;
    this.narrationStartCtxTime = 0;
    this.narrationStartOffset = 0;
    this.duckAmbient(false);
    this.onNarrationChange?.(null, false);
    if (this.narrationQueue.length > 0 && this.ttsEnabled) {
      const next = this.narrationQueue.shift();
      if (next?.srcUrl) {
        this.playNarrationAudio(next.entryId, next.srcUrl, next.filterMode, { ...(next.opts || {}), keepQueue: true });
      }
    }
  }

  _playDirectNarration(entryId, srcUrl, token, startSec = 0) {
    try {
      const el = new Audio(srcUrl);
      el.volume = this.narrationVolume;
      el.playbackRate = this.narrationRate;
      el.preservesPitch = true;
      this.narrationEl = el;
      this.duckAmbient(true);
      const safeStart = Math.max(0, Number(startSec) || 0);
      if (safeStart > 0.05) {
        el.addEventListener('loadedmetadata', () => {
          if (this.narrationToken !== token) return;
          try {
            if (Number.isFinite(el.duration) && safeStart < el.duration - 0.25) {
              el.currentTime = safeStart;
            }
          } catch { /* ignore */ }
        }, { once: true });
      }
      const finish = () => this._finishAndDrainQueue(token);
      el.addEventListener('ended', finish);
      el.addEventListener('error', finish);
      this._startProgressTicker(entryId, token);
      el.play().catch(finish);
    } catch {
      this.stopNarration();
    }
  }

  async _playFilteredNarration(entryId, srcUrl, filterMode, token, startSec = 0) {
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
      this.narrationDuration = decoded.duration || 0;
      const safeOffset = Math.max(0, Math.min(Math.max(0, decoded.duration - 0.25), Number(startSec) || 0));
      this.narrationStartOffset = safeOffset;
      this.narrationStartCtxTime = ctx.currentTime + leadSec;
      src.onended = () => {
        if (this.narrationToken !== token) return;
        if (filterMode === 'radio') {
          this.playRadioSquelch(false, outGain);
        }
        const cleanupDelay = filterMode === 'radio' ? 140 : 280;
        setTimeout(() => this._finishAndDrainQueue(token), cleanupDelay);
      };
      this._startProgressTicker(entryId, token);
      src.start(ctx.currentTime + leadSec, safeOffset);
    } catch {
      if (this.narrationToken === token) {
        this._clearNarrationNodes();
        this._playDirectNarration(entryId, srcUrl, token, startSec);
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

  enqueueNarration(entryId, srcUrl, filterMode = 'clean', opts = {}) {
    if (!srcUrl) return;
    if (!this.narrationId) {
      this.playNarrationAudio(entryId, srcUrl, filterMode, { ...opts, keepQueue: true });
      return;
    }
    if (this.narrationId === entryId || this.narrationQueue.some((q) => q.entryId === entryId)) return;
    this.narrationQueue.push({ entryId, srcUrl, filterMode, opts });
    if (this.narrationQueue.length > 3) this.narrationQueue = this.narrationQueue.slice(-3);
  }

  playNarrationAudio(entryId, srcUrl, filterMode = 'clean', opts = {}) {
    if (!srcUrl) return;
    this.stopNarration(!opts.keepQueue);
    const token = ++this.narrationToken;
    this.narrationId = entryId;
    const startSec = Math.max(0, Number(opts.startSec) || 0);
    this.onNarrationChange?.(entryId, true);

    if (filterMode === 'radio' || filterMode === 'broadcast') {
      this._playFilteredNarration(entryId, srcUrl, filterMode, token, startSec);
    } else {
      this._playDirectNarration(entryId, srcUrl, token, startSec);
    }
  }

  stopNarration(clearQueue = true) {
    this.narrationToken++;
    this._stopProgressTicker();
    if (clearQueue) this.narrationQueue = [];
    if (this.narrationEl) {
      try {
        this.narrationEl.pause();
        this.narrationEl.currentTime = 0;
      } catch { /* ignore */ }
      this.narrationEl = null;
    }
    this._clearNarrationNodes();
    this.narrationDuration = 0;
    this.narrationStartCtxTime = 0;
    this.narrationStartOffset = 0;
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
