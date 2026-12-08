// Uygulama durumu (app), ses motoru, oyuncu kimliği
// (docs/app.js'ten bölündü; ortak durum: state.js › app, DOM yardımcıları: dom.js)
import { AudioEngine } from './audio.js';
import { STORAGE_KEY_PROFILES, formatCharacterName, parseSavedProfiles, splitCharacterName } from './game-data.js';

// Uygulama sürümü: modüller index.html importmap'inde ?v=X ile yüklenir (teknik raporda kullanılır)
export const APP_VERSION_QS = new URL(import.meta.url).searchParams.get('v') || '';

// ================= APPLICATION STATE =================
export const audio = new AudioEngine();

export function getOrCreatePlayerId() {
  let id = localStorage.getItem('yd_player_id');
  if (!id) {
    id = 'p_' + Math.random().toString(36).slice(2, 10);
    localStorage.setItem('yd_player_id', id);
  }
  return id;
}

// Private per-browser secret proving ownership of myPlayerId to the host.
// Never broadcast; only sent once in the 'hello' handshake.
export function getOrCreatePlayerSecret() {
  let s = localStorage.getItem('yd_player_secret');
  if (!s) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    s = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem('yd_player_secret', s);
  }
  return s;
}

export function loadHostPlayerSecrets() {
  try {
    return new Map(Object.entries(JSON.parse(localStorage.getItem('yd_host_player_secrets') || '{}')));
  } catch {
    return new Map();
  }
}

export function saveHostPlayerSecrets() {
  try {
    localStorage.setItem('yd_host_player_secrets', JSON.stringify(Object.fromEntries(app.playerSecrets)));
  } catch { /* ignore */ }
}

export function loadSavedProfiles() {
  try {
    return parseSavedProfiles(localStorage.getItem(STORAGE_KEY_PROFILES));
  } catch {
    return [];
  }
}

export function persistSavedProfiles() {
  try {
    localStorage.setItem(STORAGE_KEY_PROFILES, JSON.stringify(app.savedProfiles || []));
  } catch { /* ignore */ }
}

export const app = {
  myPlayerId: getOrCreatePlayerId(),
  mySecret: getOrCreatePlayerSecret(),
  role: null, // 'host' | 'client' | 'solo'
  bridgeAvailable: false,
  bridgeBase: '', // '' on localhost:3847, or 'http://127.0.0.1:3847' from GitHub Pages
  roomCode: '',
  peer: null,
  hostConn: null, // for clients (control channel)
  hostMediaConn: null, // for clients (dedicated media channel)
  clientConns: new Map(), // peerId -> Control DataConnection (host only)
  clientMediaConns: new Map(), // peerId -> Media DataConnection (host only)
  peerMediaState: new Map(), // peerId -> { queue, pumping, sentKeys, audioGen } (host only)
  peerMediaReady: new Map(), // peerId -> Set<mediaKey> (host only, for synced audio cue)
  peerPrefs: new Map(), // peerId -> { ttsEnabled } (host only)
  pendingAudioCue: null, // host only: { url, entryId, filter, expectedPeers, readyPeers, timer }
  narrationLeadInTimer: null, // host only: brief lead-in timer before local synced narration starts
  onLiveNarrationStateChange: null, // callback registered by live-scene.js to react to narration changes
  clientCueFallbackTimer: null, // client only: safety timer if audio_cue is missed
  lateAudioCue: null, // client only: cue that arrived just before our final audio chunk finished
  profilePortraitDraft: null, // in-game profile edit modal portrait selection
  playerToPeer: new Map(), // playerId -> peerId (host only)
  peerToPlayer: new Map(), // peerId -> verified playerId (host only)
  peerSecrets: new Map(), // peerId -> client secret (host only, for character reclaim)
  playerSecrets: new Map(), // playerId -> secret (host only, persisted locally)
  gathering: { active: false, onlineIds: new Set(), readyIds: new Set() }, // resumed-session staging lobby
  resumedLaunch: null,
  clientLaunch: null,
  chapterThreeTimer: null,
  chapterThreeSeen: null,
  rollsInFlight: new Set(), // rollIds currently being resolved (host only)
  turnSubmission: null,
  stateRev: 0, // monotonic revision counter for host state_sync & ping auto-resync
  lowBandwidth: (() => { try { return localStorage.getItem('yd_low_bandwidth') === '1'; } catch { return false; } })(), // host only: weak-uplink mode
  whispersSentFor: new WeakMap(), // host only: conn -> last whispers JSON sent (skip unchanged resends)
  uploadBudget: null, // host only: token bucket for media uploads in weak-uplink mode
  syncStats: { patched: 0, full: 0, patchMisses: 0 }, // client only: how state_sync arrived (diagnostics/tests)
  pendingReady: null, // client only: "Hazır" pressed while the host was unreachable -> { turn, draftAction, coverIntent, moveIntent }
  moveIntentMode: false, // tactical battlemap click-to-set movement arrow mode
  keyboardMoveDraft: null, // yerel rota taslağı; yalnız oyuncu onaylayınca eşitlenir
  tacticalLevel: null, // null ise oyuncunun bulunduğu kat izlenir
  throwMode: false, // v4.43: next battlemap click throws a stone (distraction)
  inspectedTacticalId: null, // active token id in BG3-style tactical inspect modal
  lastStateJson: '', // host dedup for identical back-to-back SSE + HTTP broadcasts
  lastStateRev: 0, // client latest applied stateRev
  lastSyncRequestAt: 0, // client throttle for sync_request
  sse: null,
  didInitialHydrate: false,

  // Game data
  state: null,
  whispersByPlayer: {}, // Host keeps relay copy; UI strictly renders ONLY myPlayerId
  myWhispers: [],
  unreadWhispers: 0,
  seenWhisperIds: new Set(),
  didInitialWhispers: false,
  whisperAlertCount: 0,
  whisperAlertFrom: '',
  whisperAlertIsGm: true,
  mediaCache: new Map(), // '/media/...' -> objectUrl or dataUrl
  mediaPayloads: new Map(), // host only: '/media/...' -> { bytes: Uint8Array, mime, isAudio }
  mediaFetching: new Map(), // host only: '/media/...' -> Promise
  incomingChunks: new Map(), // chunkKey -> { total, mime, parts[], received }
  requestedMedia: new Set(), // client only: keys requested on-demand from host
  pendingPlayAudio: null, // client only: { url, id, filter } waiting for download
  playedAudioIds: new Set(), // feed entry ids already auto-played

  // Character builder draft
  savedProfiles: loadSavedProfiles(),
  draft: (() => {
    const saved = splitCharacterName(localStorage.getItem('yd_char_name') || '');
    return {
      firstName: saved.firstName,
      lastName: saved.lastName,
      callsign: saved.callsign,
      name: formatCharacterName(saved.firstName, saved.lastName, saved.callsign),
      age: 29,
      gender: '',
      generation: 'between',
      archetype: 'veteran',
      portrait: 'assets/portrait_veteran.jpg',
      portraitManual: false,
      alloc: { str: 0, agi: 4, end: 4, int: 0, cha: 0, ctrl: 2 },
      temperament: '',
      bio: '',
      motive: '',
      principles: [],
      locked: false
    };
  })(),

  // UI state
  activeTab: 'whispers',
  initiativeActive: false,
  tabBeforeInitiative: null,
  lastFeedId: null,
  lastMediaUrl: null,
  vnIndex: -1,
  lastStoryCount: 0,
  vnCollapsed: false,
  vnManualBrowse: false,
  statsCollapsed: (() => { try { return localStorage.getItem('yd_stats_collapsed') === '1'; } catch { return false; } })(),
  charBioUndo: null,
  profileBioUndo: null,
  pendingBioPolish: new Map(),
  peerPolishLastAt: new Map(),
  selectedMapNode: null,
  selectedTacticalItem: null,
  mapMode: 'local', // bottom Harita tab: 'local' | 'world'
  modalMapMode: 'tactical', // map modal: 'tactical' | 'local' | 'world'
  tacticalCollapsed: null, // null = auto (open when tacticalMap exists), boolean = manual
  stageLayoutPref: null, // v4.36: null = auto (kroki ortada yalnız çatışmada) | 'map' | 'scene'
  stageLayoutCombat: null, // last seen combat.active; flipping it resets stageLayoutPref to auto
  selectedWorldSector: 'sector_04',
  rollingNow: false,
  rollingRollId: null,
  lastUnreadyAlertKey: '',
  usePickerFor: null, // itemId whose target picker is open
  givePickerFor: null, // itemId whose teammate transfer picker is open
  typingPeers: new Map(), // host only: playerId -> expire timer
  typingActiveIds: new Set(), // playerIds currently typing (ephemeral)
  myTypingTimer: null,
  myTypingSentAt: 0,
  playedSfxIds: new Set(),
  seenCodexUnlockIds: new Set(),
  seenCritRollIds: new Set(),
  critOverlayTimer: null,
  unreadCodex: false,
  activeMapPing: null,
  unreadMapPing: false,
  inspectedPlayerId: null,
  promoSelectedStat: null,
  promoSelectedPerk: null,
  diceSpinTimer: null,
  diceTimeout: null,
  diceSpinStartedAt: 0,
  diceLandingTimer: null,
  proxyDiceOutcomes: [],
  respawning: false
};
