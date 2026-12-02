import { AudioEngine } from './audio.js';
import { stateSyncForPeer, applyFeedPatch, createUploadBudget, draftStorageKey, draftForTurn, pendingReadyAction } from './sync.js';

// Shared rule modules are loaded with the same ?v= as app.js so a version bump refreshes them too
const APP_VERSION_QS = new URL(import.meta.url).searchParams.get('v') || '';
const withV = (p) => (APP_VERSION_QS ? `${p}?v=${APP_VERSION_QS}` : p);
const { DIAGNOSTIC_LIMIT, DIAGNOSTIC_OPERATIONS, diagnosticHistory, normalizeDiagnosticEvent }
  = await import(withV('./diagnostics.js'));
const {
  ROLL_TAGS, PERKS, PERKS_BY_ID, WEAPON_PROFICIENCIES, ARCHETYPE_PROFICIENCIES,
  hasPerk, weaponTierOf, isProficientWithWeapon, playerProficiencies, assignLoadoutSlots, maxStressOf, bleedOutTurnsOf,
  itemRule, isUsable, describeRule, rollAdvantage
} = await import(withV('./items.js'));

// ================= GAME DATA DEFINITIONS =================
const GENERATIONS = [
  {
    id: 'old_world',
    label: 'Eski Dünya (35+)',
    ageDefault: 42,
    desc: 'İşgali ve özgür dünyayı bizzat gördün. Eski mekanikleri ve eski taktikleri bilirsin.',
    bonusText: '+1 İRADE, +1 DAYANIKLILIK',
    bonuses: { wil: 1, end: 1 }
  },
  {
    id: 'between',
    label: 'Ara Kuşak (25–34)',
    ageDefault: 29,
    desc: 'Çocukluğun enkazda geçti. Sokaklarda hayatta kalma ve doğaçlama refleksi yüksek.',
    bonusText: '+1 ÇEVİKLİK, +1 NİŞAN',
    bonuses: { agi: 1, aim: 1 }
  },
  {
    id: 'occupation_child',
    label: 'İşgal Çocuğu (18–24)',
    ageDefault: 21,
    desc: 'İmparatorluk düzeninde büyüdün. Asayiş protokollerini ve dron sistemlerini içeriden tanırsın.',
    bonusText: '+1 ZEKÂ, +1 ÇEVİKLİK',
    bonuses: { int: 1, agi: 1 }
  }
];

const ARCHETYPES = [
  {
    id: 'veteran',
    label: 'Eski Asker / Nişancı',
    desc: 'Çatışma tecrübesi yüksek. Eski dünya tüfeklerine hâkim.',
    gearText: 'Kasatura · Sargı Bezi (Ateşli silah yok)',
    hqWeaponText: 'AK-47 (24 mermi)',
    hpBonus: 2,
    hqWeapon: { id: 'ak47', name: 'Yıpranmış AK-47', type: 'weapon', ammo: 24, maxAmmo: 30, desc: '7.62mm eski dünya tüfeği. İnsan asayişe ölümcül, ağır uzaylı zırhına karşı zayıf.' },
    inventory: [
      { id: 'bayonet', name: 'Eski Kasatura', type: 'melee', desc: 'Sessiz yakın dövüş ve acil alet.' },
      { id: 'bandage_1', name: 'Saha Sargı Bezi', type: 'med', uses: 1, desc: 'Kanamayı durdurur ve +2 HP verir.' }
    ]
  },
  {
    id: 'smuggler',
    label: 'Kaçakçı / Sürücü',
    desc: 'Kontrol noktalarını, ara sokakları ve karaborsayı avucunun içi gibi bilir.',
    gearText: 'Sahte Kimlik · Levye (Ateşli silah yok)',
    hqWeaponText: 'Makarov (12 mermi)',
    hpBonus: 1,
    hqWeapon: { id: 'makarov', name: 'Makarov Tabanca', type: 'weapon', ammo: 12, maxAmmo: 16, desc: 'Gizlemesi kolay, eski 9mm tabanca.' },
    inventory: [
      { id: 'fake_id', name: 'Sahte Asayiş Geçiş Kartı', type: 'tool', desc: 'Rutin kontrol noktalarında blöf zarına avantaj sağlar.' },
      { id: 'crowbar', name: 'Çelik Levye', type: 'melee', desc: 'Kapı zorlama ve yakın savunma.' }
    ]
  },
  {
    id: 'medic',
    label: 'Saha Doktoru',
    desc: 'Ağır yaraları ve uzaylı silahı yanıklarını hayatta tutabilen nadir insanlardan.',
    gearText: 'Travma Çantası (2) · Ağrı Kesici (Ateşli silah yok)',
    hqWeaponText: '9mm Tabanca (10 mermi)',
    hpBonus: 0,
    hqWeapon: { id: 'pistol9', name: 'Eski 9mm Tabanca', type: 'weapon', ammo: 10, maxAmmo: 15, desc: 'Öz savunma için hafif tabanca.' },
    inventory: [
      { id: 'medkit', name: 'Travma Çantası', type: 'med', uses: 2, desc: 'Can çekişen arkadaşı kurtarır, +4 HP ve kanama tedavisi.' },
      { id: 'stim', name: 'Acil Ağrı Kesici', type: 'med', uses: 1, desc: 'Stresi 2 azaltır, şok etkisini giderir.' }
    ]
  },
  {
    id: 'techie',
    label: 'Teknisyen / Hacker',
    desc: 'Tarama dronlarını kör edebilir, eski elektroniklerle harikalar yaratır.',
    gearText: 'Sinyal Bozucu (2) · Bypass Kiti (Ateşli silah yok)',
    hqWeaponText: 'Kısa Av Tüfeği (6 fişek)',
    hpBonus: 0,
    hqWeapon: { id: 'shotgun', name: 'Kısa Namlu Av Tüfeği', type: 'weapon', ammo: 6, maxAmmo: 8, desc: 'Yakın mesafede yıkıcı, çok gürültülü.' },
    inventory: [
      { id: 'jammer', name: 'El Yapımı Sinyal Bozucu', type: 'tool', uses: 2, desc: 'Dron/kamera taramasını 1 tur kör eder.' },
      { id: 'toolkit', name: 'Bypass & Lehim Kiti', type: 'tool', desc: 'Kilit kırma, telsiz dinleme ve tamir.' }
    ]
  },
  {
    id: 'defector',
    label: 'Firari Asayiş Memuru',
    desc: 'İmparatorluk düzeninin içinden kaçtı. Telsiz kodlarını ve devriye düzenini bilir.',
    gearText: 'Çatlak Yelek · Devriye Telsizi (Ateşli silah yok)',
    hqWeaponText: 'M4 Karabina (20 mermi)',
    hpBonus: 2,
    hqWeapon: { id: 'm4', name: 'Eski Stok M4 Karabina', type: 'weapon', ammo: 20, maxAmmo: 30, desc: '5.56mm hassas tüfek. İnsan hedeflere etkili.' },
    inventory: [
      { id: 'vest', name: 'Çatlak Asayiş Yeleği', type: 'armor', desc: 'Her isabette gelen hasarı 1 azaltır.' },
      { id: 'radio', name: 'Eski Devriye Telsizi', type: 'tool', desc: 'Yakındaki asayiş frekanslarını dinleyebilir.' }
    ]
  },
  {
    id: 'infiltrator',
    label: 'Yeraltı Casusu',
    desc: 'Gölgelerde ilerler, kilit açar ve çatışmaya girmeden hedefi etkisizleştirir.',
    gearText: 'Maymuncuk · Duman Bombası (Ateşli silah yok)',
    hqWeaponText: 'Susturuculu .22 (14 mermi)',
    hpBonus: 0,
    hqWeapon: { id: 'silenced22', name: 'Susturuculu .22 Tabanca', type: 'weapon', ammo: 14, maxAmmo: 20, desc: 'Sessiz atış, düşük hasar, kafa/zayıf nokta odaklı.' },
    inventory: [
      { id: 'lockpick', name: 'Maymuncuk Takımı', type: 'tool', desc: 'Mekanik kilitleri sessizce açar.' },
      { id: 'smoke', name: 'El Yapımı Duman Bombası', type: 'tool', uses: 1, desc: 'Görüş hattını keser, kaçış veya siper sağlar.' }
    ]
  }
];

const STATS_META = [
  { key: 'aim', label: 'NİŞAN', title: 'Ateşli silahlar, yakın dövüş, pusu' },
  { key: 'agi', label: 'ÇEVİKLİK', title: 'Gizlilik, siper, kaçış, refleks' },
  { key: 'end', label: 'DAYAN.', title: 'Can (HP), kanama/şok direnci; +3/+4\'te maks stres 11/12 ve 3 tur can çekişme' },
  { key: 'int', label: 'ZEKÂ', title: 'Teknoloji, ilk yardım, hack, araştırma' },
  { key: 'wil', label: 'İRADE', title: 'Blöf, sosyal, panik direnci, liderlik' }
];

const PORTRAIT_PRESETS = [
  { id: 'veteran', label: 'Eski Asker', url: 'assets/portrait_veteran.jpg' },
  { id: 'smuggler', label: 'Kaçakçı', url: 'assets/portrait_smuggler.jpg' },
  { id: 'medic', label: 'Saha Doktoru', url: 'assets/portrait_medic.jpg' },
  { id: 'techie', label: 'Teknisyen', url: 'assets/portrait_techie.jpg' },
  { id: 'defector', label: 'Firari Asayiş', url: 'assets/portrait_defector.jpg' },
  { id: 'infiltrator', label: 'Yeraltı Casusu', url: 'assets/portrait_infiltrator.jpg' }
];

const TEMPERAMENTS = [
  { id: 'iyicil', label: 'İyicil / Koruyucu', icon: '🛡️' },
  { id: 'pragmatik', label: 'Pragmatik / Soğukkanlı', icon: '⚖️' },
  { id: 'idealist', label: 'İdealist / Kararlı', icon: '🔥' },
  { id: 'intikamci', label: 'İntikamcı / Acımasız', icon: '🗡️' },
  { id: 'alayci', label: 'Alaycı / Kurnaz', icon: '😏' },
  { id: 'kotucul', label: 'Kötücül / Çıkarcı', icon: '🌑' }
];

const ARCH_BIO_HINTS = {
  veteran: 'Örn: Eski savunma birliğinde keskin nişancıydım; teslimiyet emrinden sonra silahımı gömüp yeraltına indim.',
  smuggler: 'Örn: Yıllarca kontrol noktalarından ilaç ve parça geçirdim; Sektör 04\'ün kör noktalarını ezbere bilirim.',
  medic: 'Örn: Resmi kliniklerden atılınca yeraltı revirlerinde yaralı sivilleri gizlice tedavi etmeye başladım.',
  techie: 'Örn: Eski şebeke teknisyeniyim; tarama dronlarının kör frekanslarını söküp yeniden programlamayı öğrendim.',
  defector: 'Örn: İki yıl Asayiş devriyesinde görev yaptım; sevkiyat listelerinin gerçek yüzünü görünce üniformamı yaktım.',
  infiltrator: 'Örn: Şehir arşivlerinden ve kilitli depolardan veri çalarak hayatta kaldım; kimse yüzümü iki kez görmedi.'
};

function formatCharacterName(first, last, callsign) {
  const f = String(first || '').trim();
  const l = String(last || '').trim();
  const c = String(callsign || '').trim().replace(/^["'“”]+|["'“”]+$/g, '');
  if (!f && !l && !c) return '';
  return [f, c ? `"${c}"` : '', l].filter(Boolean).join(' ').slice(0, 64);
}

function splitCharacterName(full) {
  const raw = String(full || '').trim();
  if (!raw) return { firstName: '', lastName: '', callsign: '' };
  const quoted = raw.match(/^(.*?)\s*["'“”]([^"'“”]+)["'“”]\s*(.*)$/);
  if (quoted) {
    return {
      firstName: quoted[1].trim(),
      callsign: quoted[2].trim(),
      lastName: quoted[3].trim()
    };
  }
  const parts = raw.split(/\s+/);
  if (parts.length === 1) return { firstName: parts[0], lastName: '', callsign: '' };
  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(' '),
    callsign: ''
  };
}

function portraitForArchetype(archId) {
  const found = PORTRAIT_PRESETS.find((p) => p.id === archId);
  return found ? found.url : PORTRAIT_PRESETS[0].url;
}

const PEER_PREFIX = 'yeniduzen20-';
const MAX_FREE_POINTS = 4;

// ================= APPLICATION STATE =================
const audio = new AudioEngine();

function getOrCreatePlayerId() {
  let id = localStorage.getItem('yd_player_id');
  if (!id) {
    id = 'p_' + Math.random().toString(36).slice(2, 10);
    localStorage.setItem('yd_player_id', id);
  }
  return id;
}

// Private per-browser secret proving ownership of myPlayerId to the host.
// Never broadcast; only sent once in the 'hello' handshake.
function getOrCreatePlayerSecret() {
  let s = localStorage.getItem('yd_player_secret');
  if (!s) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    s = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem('yd_player_secret', s);
  }
  return s;
}

function loadHostPlayerSecrets() {
  try {
    return new Map(Object.entries(JSON.parse(localStorage.getItem('yd_host_player_secrets') || '{}')));
  } catch {
    return new Map();
  }
}

function saveHostPlayerSecrets() {
  try {
    localStorage.setItem('yd_host_player_secrets', JSON.stringify(Object.fromEntries(app.playerSecrets)));
  } catch { /* ignore */ }
}

const app = {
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
  clientCueFallbackTimer: null, // client only: safety timer if audio_cue is missed
  lateAudioCue: null, // client only: cue that arrived just before our final audio chunk finished
  profilePortraitDraft: null, // in-game profile edit modal portrait selection
  playerToPeer: new Map(), // playerId -> peerId (host only)
  peerToPlayer: new Map(), // peerId -> verified playerId (host only)
  playerSecrets: new Map(), // playerId -> secret (host only, persisted locally)
  rollsInFlight: new Set(), // rollIds currently being resolved (host only)
  turnSubmission: null,
  stateRev: 0, // monotonic revision counter for host state_sync & ping auto-resync
  lowBandwidth: (() => { try { return localStorage.getItem('yd_low_bandwidth') === '1'; } catch { return false; } })(), // host only: weak-uplink mode
  whispersSentFor: new WeakMap(), // host only: conn -> last whispers JSON sent (skip unchanged resends)
  uploadBudget: null, // host only: token bucket for media uploads in weak-uplink mode
  syncStats: { patched: 0, full: 0, patchMisses: 0 }, // client only: how state_sync arrived (diagnostics/tests)
  pendingReady: null, // client only: "Hazır" pressed while the host was unreachable -> { turn, draftAction, coverIntent }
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
  mediaCache: new Map(), // '/media/...' -> objectUrl or dataUrl
  mediaPayloads: new Map(), // host only: '/media/...' -> { bytes: Uint8Array, mime, isAudio }
  mediaFetching: new Map(), // host only: '/media/...' -> Promise
  incomingChunks: new Map(), // chunkKey -> { total, mime, parts[], received }
  requestedMedia: new Set(), // client only: keys requested on-demand from host
  pendingPlayAudio: null, // client only: { url, id, filter } waiting for download
  playedAudioIds: new Set(), // feed entry ids already auto-played

  // Character builder draft
  draft: (() => {
    const saved = splitCharacterName(localStorage.getItem('yd_char_name') || '');
    return {
      firstName: saved.firstName,
      lastName: saved.lastName,
      callsign: saved.callsign,
      name: formatCharacterName(saved.firstName, saved.lastName, saved.callsign),
      age: 29,
      generation: 'between',
      archetype: 'veteran',
      portrait: 'assets/portrait_veteran.jpg',
      portraitManual: false,
      alloc: { aim: 1, agi: 1, end: 1, int: 1, wil: 0 },
      temperament: '',
      bio: '',
      motive: '',
      locked: false
    };
  })(),

  // UI state
  activeTab: 'whispers',
  lastFeedId: null,
  lastMediaUrl: null,
  vnIndex: -1,
  lastStoryCount: 0,
  charBioUndo: null,
  profileBioUndo: null,
  pendingBioPolish: new Map(),
  peerPolishLastAt: new Map(),
  selectedMapNode: null,
  selectedTacticalItem: null,
  mapMode: 'local', // bottom Harita tab: 'local' | 'world'
  modalMapMode: 'tactical', // map modal: 'tactical' | 'local' | 'world'
  tacticalCollapsed: null, // null = auto (open when tacticalMap exists), boolean = manual
  selectedWorldSector: 'sector_04',
  rollingNow: false,
  rollingRollId: null,
  usePickerFor: null, // itemId whose target picker is open
  givePickerFor: null, // itemId whose teammate transfer picker is open
  typingPeers: new Map(), // host only: playerId -> expire timer
  typingActiveIds: new Set(), // playerIds currently typing (ephemeral)
  myTypingTimer: null,
  myTypingSentAt: 0,
  playedSfxIds: new Set(),
  seenCodexUnlockIds: new Set(),
  unreadCodex: false,
  activeMapPing: null,
  unreadMapPing: false,
  inspectedPlayerId: null,
  promoSelectedStat: null,
  promoSelectedPerk: null,
  diceSpinTimer: null,
  diceTimeout: null,
  respawning: false
};

// ================= DOM HELPERS =================
const $ = (id) => document.getElementById(id);

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add('hidden'), 2800);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function generateRoomCode() {
  const digits = Math.floor(1000 + Math.random() * 9000);
  return `DZN-${digits}`;
}

function computeStats(genId, alloc) {
  const gen = GENERATIONS.find((g) => g.id === genId) || GENERATIONS[1];
  const out = {};
  for (const s of STATS_META) {
    out[s.key] = (alloc[s.key] || 0) + (gen.bonuses[s.key] || 0);
  }
  return out;
}

function buildCharacterObject() {
  const gen = GENERATIONS.find((g) => g.id === app.draft.generation) || GENERATIONS[1];
  const arch = ARCHETYPES.find((a) => a.id === app.draft.archetype) || ARCHETYPES[0];
  const stats = computeStats(app.draft.generation, app.draft.alloc);
  const maxHp = 10 + (stats.end || 0) + (arch.hpBonus || 0);
  const existing = app.state?.players?.[app.myPlayerId];
  const inLobby = !app.state || app.state.phase === 'lobby';
  const freshRecruit = inLobby || app.respawning;
  const sameArch = existing && existing.archetypeId === arch.id;

  const assembledName = formatCharacterName(app.draft.firstName, app.draft.lastName, app.draft.callsign) || (app.draft.name || '').trim();
  return {
    id: app.myPlayerId,
    name: assembledName || `Direnişçi-${app.myPlayerId.slice(-3).toUpperCase()}`,
    firstName: (app.draft.firstName || '').trim().slice(0, 24),
    lastName: (app.draft.lastName || '').trim().slice(0, 24),
    callsign: (app.draft.callsign || '').trim().slice(0, 20),
    age: Number(app.draft.age) || gen.ageDefault,
    generation: gen.label,
    generationId: gen.id,
    archetype: arch.label,
    archetypeId: arch.id,
    portrait: app.draft.portrait || portraitForArchetype(arch.id),
    stats,
    alloc: { ...app.draft.alloc },
    hp: freshRecruit ? maxHp : (existing ? Math.min(existing.hp, maxHp) : maxHp),
    maxHp,
    stress: app.respawning ? 0 : (existing?.stress ?? 0),
    cover: app.respawning ? 'open' : (existing?.cover || 'open'),
    statusEffects: app.respawning ? [] : (existing?.statusEffects || []),
    inventory: (!freshRecruit && sameArch && existing?.inventory?.length)
      ? existing.inventory
      : (app.respawning && !inLobby && arch.hqWeapon
        ? [structuredClone(arch.hqWeapon), ...structuredClone(arch.inventory)]
        : structuredClone(arch.inventory)),
    temperament: (app.draft.temperament || '').trim().slice(0, 48),
    bio: (app.draft.bio || '').trim(),
    motive: (app.draft.motive || '').trim().slice(0, 220),
    locked: Boolean(app.draft.locked),
    ready: app.respawning ? false : (existing?.ready || false),
    draftAction: app.respawning ? '' : (existing?.draftAction || ''),
    alive: app.respawning ? true : (existing?.alive ?? true),
    dyingTurns: app.respawning ? 0 : (existing?.dyingTurns ?? 0),
    isHost: app.role === 'host'
  };
}

// ================= CHARACTER RULES (HOST-AUTHORITATIVE) =================
const VALID_COVERS = ['open', 'half', 'full'];

// Display copy of the bridge's stress rules (the bridge applies them to real rolls)
function stressPenalty(stress, stat, player = null) {
  const s = Number(stress) || 0;
  if (s >= 8) return -2;
  if (s >= 5) {
    if (player && hasPerk(player, 'iron_nerves')) return 0;
    return stat === 'wil' ? 0 : -1;
  }
  return 0;
}

// Display copy of the bridge's cover rules
const COVER_RANK = { open: 0, half: 1, full: 2 };
const COVER_LABEL = { open: 'Açıkta', half: 'Yarım siper', full: 'Tam siper' };
const COVER_EFFECT = {
  open: 'Siper yok.',
  half: 'Gelen hasar −1 · savunma zarları +2.',
  full: 'Gelen hasar −2 · savunma zarları +4 · NİŞAN zarları −2.'
};

function sceneCoverMax(state) {
  const c = state?.scene?.coverAvailable;
  if (c === 'none') return 'open';
  return VALID_COVERS.includes(c) ? c : 'half';
}

function coverRollMod(cover, roll, player = null) {
  if (roll.kind === 'breaking' || roll.contested) return 0;
  const c = VALID_COVERS.includes(cover) ? cover : 'open';
  if (roll.defense) return { open: 0, half: 2, full: 4 }[c];
  if (roll.stat === 'aim' && c === 'full') {
    if (player && hasPerk(player, 'sharpshooter')) return 0;
    return -2;
  }
  return 0;
}

function stressTierInfo(stress, player = null) {
  const s = Number(stress) || 0;
  const maxS = player ? maxStressOf(player) : 10;
  if (s >= maxS) return { label: 'KIRILMA', cls: 'red', tip: 'Kırılma zarı bekleniyor (İRADE, Zorluk 12).' };
  if (s >= 8) return { label: 'PANİK EŞİĞİ', cls: 'red', tip: 'Tüm zarlarda −2.' };
  if (s >= 5) return { label: 'GERGİN', cls: 'amber', tip: 'İRADE dışındaki zarlarda −1.' };
  return null;
}

function validateAlloc(genId, alloc) {
  if (!alloc || typeof alloc !== 'object') return 'Stat dağılımı eksik.';
  let spent = 0;
  for (const s of STATS_META) {
    const v = alloc[s.key];
    if (!Number.isInteger(v) || v < -1) return `Geçersiz ${s.label} değeri.`;
    spent += v;
  }
  if (spent > MAX_FREE_POINTS) return `Stat puanı sınırı aşıldı (${spent}/${MAX_FREE_POINTS}).`;
  const computed = computeStats(genId, alloc);
  if (STATS_META.some((s) => computed[s.key] > 4)) return 'Bir stat +4 sınırını aşıyor.';
  return null;
}

function cleanPortrait(url, fallback) {
  if (typeof url !== 'string') return fallback;
  if (PORTRAIT_PRESETS.some((p) => p.url === url)) return url;
  if (/^\/media\/[\w.-]+\.(png|jpe?g|webp)$/i.test(url)) return url; // GM-generated portrait
  return fallback;
}

/**
 * Applies the game's character rules to an incoming character object.
 * - Lobby, brand-new players and dead players (KIA replacement) may build a fresh recruit.
 *   Stats, HP and gear are derived here from generation/archetype/alloc — never trusted from input.
 * - A living character in an active campaign may only change cosmetic fields (name, bio, portrait).
 *   HP, stress, stats, inventory, status effects etc. change only through GM patches.
 * Returns { ok, player, error, recruited }.
 */
function applyCharacterRules(playerId, incoming, state) {
  const existing = state?.players?.[playerId];
  const inLobby = !state || state.phase === 'lobby';
  const canRebuild = inLobby || !existing || existing.alive === false;
  const firstName = String(incoming?.firstName ?? '').trim().slice(0, 24);
  const lastName = String(incoming?.lastName ?? '').trim().slice(0, 24);
  const callsign = String(incoming?.callsign ?? '').trim().slice(0, 20);
  const name = String(incoming?.name ?? '').trim().slice(0, 64)
    || formatCharacterName(firstName, lastName, callsign)
    || `Direnişçi-${playerId.slice(-3).toUpperCase()}`;
  const bio = String(incoming?.bio ?? '').trim().slice(0, 600);
  const motive = String(incoming?.motive ?? '').trim().slice(0, 220);
  const temperament = String(incoming?.temperament ?? '').trim().slice(0, 48);

  if (!canRebuild) {
    return {
      ok: true,
      recruited: false,
      player: {
        ...existing,
        name,
        firstName: firstName || existing.firstName || '',
        lastName: lastName || existing.lastName || '',
        callsign: callsign || existing.callsign || '',
        bio,
        motive,
        temperament,
        portrait: cleanPortrait(incoming?.portrait, existing.portrait)
      }
    };
  }

  const gen = GENERATIONS.find((g) => g.id === incoming?.generationId);
  const arch = ARCHETYPES.find((a) => a.id === incoming?.archetypeId);
  if (!gen || !arch) return { ok: false, error: 'Geçersiz kuşak veya arketip.' };
  const allocError = validateAlloc(gen.id, incoming.alloc);
  if (allocError) return { ok: false, error: allocError };

  const alloc = {};
  for (const s of STATS_META) alloc[s.key] = incoming.alloc[s.key];
  const stats = computeStats(gen.id, alloc);
  const maxHp = 10 + (stats.end || 0) + (arch.hpBonus || 0);
  const age = Math.max(16, Math.min(90, Math.round(Number(incoming.age) || gen.ageDefault)));
  const wasDead = existing?.alive === false;
  const locked = Boolean(incoming.locked);

  return {
    ok: true,
    recruited: wasDead && locked,
    player: {
      id: playerId,
      // New on every rebuild: lets the bridge tell a fresh recruit from a stale copy of the fallen character
      charId: `c_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      name,
      firstName,
      lastName,
      callsign,
      age,
      generation: gen.label,
      generationId: gen.id,
      archetype: arch.label,
      archetypeId: arch.id,
      portrait: cleanPortrait(incoming.portrait, portraitForArchetype(arch.id)),
      stats,
      alloc,
      hp: maxHp,
      maxHp,
      stress: 0,
      cover: 'open',
      coverIntent: null,
      pendingUse: null,
      statusEffects: [],
      inventory: (!inLobby && wasDead && arch.hqWeapon)
        ? [structuredClone(arch.hqWeapon), ...structuredClone(arch.inventory)]
        : structuredClone(arch.inventory),
      temperament,
      bio,
      motive,
      // A dead player's slot stays "dead" until the replacement recruit is locked in
      locked,
      ready: false,
      draftAction: '',
      alive: wasDead && !locked ? false : true,
      dyingTurns: 0,
      isHost: playerId === app.myPlayerId && app.role === 'host'
    }
  };
}

// ================= SAFE P2P SEND & MEDIA P2P ENGINE =================
const MEDIA_CHUNK_BYTES = 16384; // 16 KB binary chunks — WebRTC SCTP sweet spot
const MEDIA_MAX_BUFFERED = 131072; // 128 KB backpressure ceiling (Chrome hard limit is ~16 MB)
const MEDIA_MAX_CACHED_AUDIOS = 2; // Keep only recent audio buffers in host RAM; older ones fetch on-demand
if (typeof window !== 'undefined') window.__ydSyncStats = () => ({ ...app.syncStats });
const LOW_BW_BYTES_PER_SEC = 48 * 1024; // weak-uplink mode: media upload cap (~384 kbps), leaves room for Discord

function safeSend(conn, payload) {
  if (!conn || !conn.open) return false;
  try {
    conn.send(payload);
    return true;
  } catch (err) {
    recordHostDiagnostic('p2p_send_failed', { errorType: err?.name });
    console.warn('P2P send error:', conn.peer, err);
    return false;
  }
}

function getDataChannelBufferedAmount(conn) {
  const dc = conn?.dataChannel || conn?._dc;
  return typeof dc?.bufferedAmount === 'number' ? dc.bufferedAmount : 0;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isAudioMediaKey(url) {
  return /\.(wav|mp3|ogg|m4a|opus)(\?|$)/i.test(String(url || '')) || /\/tts_/i.test(String(url || ''));
}

async function prepareMediaPayload(url) {
  if (app.mediaPayloads.has(url)) return app.mediaPayloads.get(url);
  if (app.mediaFetching.has(url)) return app.mediaFetching.get(url);

  const job = (async () => {
    const fetchTarget = url.startsWith('/media/') ? bridgeUrl(url) : url;
    const resp = await fetch(fetchTarget);
    if (!resp.ok) throw new Error(`Media fetch failed (${resp.status})`);
    const blob = await resp.blob();
    const isAudio = blob.type.startsWith('audio/') || isAudioMediaKey(url);
    const isVideo = blob.type.startsWith('video/');

    let finalBlob = blob;
    let mime = blob.type || (isAudio ? 'audio/wav' : 'application/octet-stream');

    if (!isAudio && !isVideo && blob.type.startsWith('image/')) {
      const bmp = await createImageBitmap(blob);
      const maxW = 1280;
      const scale = bmp.width > maxW ? maxW / bmp.width : 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bmp.width * scale);
      canvas.height = Math.round(bmp.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      bmp.close();
      finalBlob = await new Promise((resolve, reject) => {
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Canvas compress failed'))), 'image/jpeg', 0.82);
      });
      mime = 'image/jpeg';
    }

    const bytes = new Uint8Array(await finalBlob.arrayBuffer());
    const payload = { bytes, mime, isAudio };
    app.mediaPayloads.set(url, payload);
    if (!app.mediaCache.has(url)) {
      app.mediaCache.set(url, URL.createObjectURL(finalBlob));
    }
    return payload;
  })();

  app.mediaFetching.set(url, job);
  try {
    return await job;
  } finally {
    app.mediaFetching.delete(url);
  }
}

function pruneOldAudioPayloads(keepUrls) {
  const audioKeys = [];
  for (const [k, v] of app.mediaPayloads.entries()) {
    if (v?.isAudio) audioKeys.push(k);
  }
  while (audioKeys.length > MEDIA_MAX_CACHED_AUDIOS) {
    const oldest = audioKeys.shift();
    if (keepUrls.has(oldest)) continue;
    app.mediaPayloads.delete(oldest);
    const cachedUrl = app.mediaCache.get(oldest);
    if (typeof cachedUrl === 'string' && cachedUrl.startsWith('blob:')) {
      try { URL.revokeObjectURL(cachedUrl); } catch { /* ignore */ }
    }
    app.mediaCache.delete(oldest);
  }
}

function getPeerMediaState(peerId) {
  let st = app.peerMediaState.get(peerId);
  if (!st) {
    st = { queue: [], pumping: false, sentKeys: new Set(), audioGen: 0 };
    app.peerMediaState.set(peerId, st);
  }
  return st;
}

function getPreferredMediaConn(peerId) {
  const mediaConn = app.clientMediaConns.get(peerId);
  if (mediaConn && mediaConn.open) return { conn: mediaConn, dedicated: true };
  const ctrlConn = app.clientConns.get(peerId);
  if (ctrlConn && ctrlConn.open) return { conn: ctrlConn, dedicated: false };
  return { conn: null, dedicated: false };
}

function enqueueMediaForPeer(peerId, key, payload, { onDemand = false } = {}) {
  if (!peerId || !key || !payload?.bytes) return;
  const { conn } = getPreferredMediaConn(peerId);
  if (!conn) return;
  const st = getPeerMediaState(peerId);
  if (!onDemand && st.sentKeys.has(key)) return;
  if (st.queue.some((q) => q.key === key)) return;

  let audioGen = st.audioGen;
  if (payload.isAudio && !onDemand) {
    // Supersede any stale auto-pushed audio from earlier turns so upload stays fresh
    st.audioGen += 1;
    audioGen = st.audioGen;
    st.queue = st.queue.filter((q) => !q.isAudio || q.onDemand);
  }

  const job = { key, payload, isAudio: Boolean(payload.isAudio), onDemand, audioGen };
  // Visual assets and user-clicked audio jump ahead of background auto-audio
  if (!job.isAudio || job.onDemand) st.queue.unshift(job);
  else st.queue.push(job);

  if (!st.pumping) pumpPeerMedia(peerId);
}

async function pumpPeerMedia(peerId) {
  const st = getPeerMediaState(peerId);
  if (st.pumping) return;
  st.pumping = true;
  try {
    while (st.queue.length > 0) {
      const job = st.queue.shift();
      if (!job) break;
      if (job.isAudio && !job.onDemand && job.audioGen < st.audioGen) continue;

      const bytes = job.payload.bytes;
      const total = Math.max(1, Math.ceil(bytes.byteLength / MEDIA_CHUNK_BYTES));
      let completed = true;

      for (let idx = 0; idx < total; idx++) {
        // Cancel stale background audio mid-transfer if a newer turn arrived
        if (job.isAudio && !job.onDemand && job.audioGen < st.audioGen) {
          completed = false;
          break;
        }
        const { conn, dedicated } = getPreferredMediaConn(peerId);
        if (!conn || !conn.open) {
          completed = false;
          break;
        }

        // Strict backpressure: never let RTCDataChannel buffer climb near Chrome's 16 MB limit
        let waitedMs = 0;
        while (conn.open && getDataChannelBufferedAmount(conn) > MEDIA_MAX_BUFFERED) {
          await sleep(40);
          waitedMs += 40;
          if (waitedMs > 30000) {
            completed = false;
            break;
          }
        }
        if (!completed || !conn.open) {
          completed = false;
          break;
        }

        const start = idx * MEDIA_CHUNK_BYTES;
        const slice = bytes.slice(start, start + MEDIA_CHUNK_BYTES);
        // Weak-uplink mode: one shared budget across all players, so media never starves voice chat
        if (app.lowBandwidth) {
          app.uploadBudget ??= createUploadBudget(LOW_BW_BYTES_PER_SEC);
          const waitMs = app.uploadBudget.take(slice.byteLength);
          if (waitMs > 0) await sleep(waitMs);
          if (!conn.open) {
            completed = false;
            break;
          }
        }
        const ok = safeSend(conn, {
          type: 'media_chunk',
          key: job.key,
          mime: job.payload.mime,
          idx,
          total,
          data: slice
        });
        if (!ok) {
          completed = false;
          break;
        }

        // Gentle pacing so control messages (state_sync, roll_outcome, ping) always win weak uplinks
        const isBusyControl = app.state?.phase === 'awaiting_roll' || !dedicated;
        await sleep(isBusyControl ? 30 : 8);
      }

      if (completed) {
        st.sentKeys.add(job.key);
      } else if (!app.clientConns.get(peerId)?.open) {
        st.queue.length = 0;
        break;
      }
    }
  } finally {
    st.pumping = false;
  }
}

function collectActiveVisualUrls(state) {
  const urls = new Set();
  if (!state) return urls;
  if (state.scene?.mediaUrl?.startsWith('/media/')) urls.add(state.scene.mediaUrl);
  if (state.tacticalMap?.backdropUrl?.startsWith('/media/')) urls.add(state.tacticalMap.backdropUrl);
  for (const t of state.tacticalMap?.tokens || []) {
    if (t.portrait?.startsWith('/media/')) urls.add(t.portrait);
  }
  for (const e of (state.feed || []).slice(-12)) {
    if (e.portrait?.startsWith('/media/')) urls.add(e.portrait);
  }
  for (const n of state.codex?.npcs || []) {
    if (n.portrait?.startsWith('/media/')) urls.add(n.portrait);
  }
  for (const p of Object.values(state.players || {})) {
    if (p.portrait?.startsWith('/media/')) urls.add(p.portrait);
  }
  return urls;
}

async function sendActiveVisualMediaToPeer(peerId) {
  if (app.role !== 'host' || !app.state) return;
  const visualUrls = collectActiveVisualUrls(app.state);
  for (const url of visualUrls) {
    try {
      const payload = await prepareMediaPayload(url);
      enqueueMediaForPeer(peerId, url, payload, { onDemand: false });
    } catch (err) {
      console.warn('Visual media prep error:', url, err);
    }
  }
}

async function handleMediaRequest(conn, key) {
  if (app.role !== 'host' || typeof key !== 'string' || !key.startsWith('/media/')) return;
  if (!/^\/media\/[\w.-]+$/.test(key)) return;
  try {
    const payload = await prepareMediaPayload(key);
    enqueueMediaForPeer(conn.peer, key, payload, { onDemand: true });
  } catch (err) {
    console.warn('On-demand media request failed:', key, err);
    safeSend(conn, { type: 'media_error', key });
  }
}

async function ensureAndBroadcastDynamicMedia(state) {
  if (app.role !== 'host' || !state) return;
  const visualUrls = collectActiveVisualUrls(state);
  // Auto-broadcast ONLY the single latest turn's narration audio (never 3 giant WAVs at once!)
  const latestAudioUrl = [...(state.feed || [])]
    .reverse()
    .find((e) => e.audioUrl?.startsWith('/media/'))?.audioUrl || null;

  const keepAudio = new Set();
  if (latestAudioUrl) keepAudio.add(latestAudioUrl);

  for (const url of visualUrls) {
    try {
      const payload = await prepareMediaPayload(url);
      for (const peerId of app.clientConns.keys()) {
        enqueueMediaForPeer(peerId, url, payload, { onDemand: false });
      }
    } catch (err) {
      console.warn('Media compress error:', err);
    }
  }

  // Weak-uplink mode: narration audio is NOT auto-pushed; players fetch it with "📥 Dinle" when they want it
  if (latestAudioUrl && !app.lowBandwidth) {
    try {
      const payload = await prepareMediaPayload(latestAudioUrl);
      for (const peerId of app.clientConns.keys()) {
        const prefs = app.peerPrefs.get(peerId);
        if (prefs && prefs.ttsEnabled === false) continue; // skip muted clients
        enqueueMediaForPeer(peerId, latestAudioUrl, payload, { onDemand: false });
      }
    } catch (err) {
      console.warn('Audio media prep error:', err);
    }
  }

  pruneOldAudioPayloads(keepAudio);
}

function resolveMediaUrl(url) {
  if (!url) return '';
  if (app.mediaCache.has(url)) return app.mediaCache.get(url);
  if (url.startsWith('/media/') && app.role === 'host' && app.bridgeAvailable) {
    return bridgeUrl(url);
  }
  return url;
}

function isAudioPlayable(url) {
  if (!url) return false;
  if (!url.startsWith('/media/')) return true;
  if (app.mediaCache.has(url)) return true;
  return app.role === 'host' && app.bridgeAvailable;
}

function requestMediaFromHost(url, playInfo = null) {
  if (!url || !url.startsWith('/media/') || app.role !== 'client') return;
  if (playInfo) app.pendingPlayAudio = { url, ...playInfo };
  if (app.mediaCache.has(url)) {
    if (playInfo) {
      app.pendingPlayAudio = null;
      app.playedAudioIds.add(playInfo.id);
      audio.playNarrationAudio(playInfo.id, resolveMediaUrl(url), playInfo.filter || 'clean');
    }
    return;
  }
  if (!app.requestedMedia.has(url)) {
    if (!sendToHost({ type: 'media_request', key: url })) {
      app.pendingPlayAudio = null;
      return;
    }
    app.requestedMedia.add(url);
    renderFeed();
    if ($('recapModal') && !$('recapModal').classList.contains('hidden')) renderRecapModal();
  }
}

function hostFireAudioCue(entryId) {
  const cue = app.pendingAudioCue;
  if (!cue || cue.entryId !== entryId) return;
  clearTimeout(cue.timer);
  app.pendingAudioCue = null;

  for (const conn of app.clientConns.values()) {
    safeSend(conn, { type: 'audio_cue', entryId: cue.entryId, url: cue.url, filter: cue.filter });
  }
  const introOpen = $('introOverlay') && !$('introOverlay').classList.contains('hidden');
  if (audio.ttsEnabled && !introOpen && !app.playedAudioIds.has(cue.entryId) && isAudioPlayable(cue.url)) {
    app.playedAudioIds.add(cue.entryId);
    audio.playNarrationAudio(cue.entryId, resolveMediaUrl(cue.url), cue.filter || 'clean');
  }
}

function hostMaybeCompleteAudioCue() {
  const cue = app.pendingAudioCue;
  if (!cue) return;
  let allReady = true;
  for (const peerId of cue.expectedPeers) {
    const conn = app.clientConns.get(peerId);
    if (!conn || !conn.open) continue;
    if (!cue.readyPeers.has(peerId)) {
      allReady = false;
      break;
    }
  }
  if (allReady) hostFireAudioCue(cue.entryId);
}

function hostScheduleSyncedAudioCue(entry) {
  if (!entry?.audioUrl) return;
  if (app.pendingAudioCue?.entryId === entry.id) return;
  if (app.pendingAudioCue) {
    clearTimeout(app.pendingAudioCue.timer);
    app.pendingAudioCue = null;
  }

  const expectedPeers = new Set();
  const readyPeers = new Set();
  for (const [peerId, conn] of app.clientConns.entries()) {
    if (!conn.open) continue;
    if (app.peerPrefs.get(peerId)?.ttsEnabled === false) continue;
    expectedPeers.add(peerId);
    if (app.peerMediaReady.get(peerId)?.has(entry.audioUrl)) {
      readyPeers.add(peerId);
    }
  }

  if (expectedPeers.size === 0 || readyPeers.size >= expectedPeers.size) {
    app.pendingAudioCue = {
      url: entry.audioUrl,
      entryId: entry.id,
      filter: entry.audioFilter || 'clean',
      expectedPeers,
      readyPeers,
      timer: null
    };
    hostFireAudioCue(entry.id);
    return;
  }

  // Wait up to 4.5s for connected clients to finish downloading the compact Opus clip, then play together
  app.pendingAudioCue = {
    url: entry.audioUrl,
    entryId: entry.id,
    filter: entry.audioFilter || 'clean',
    expectedPeers,
    readyPeers,
    timer: setTimeout(() => hostFireAudioCue(entry.id), 4500)
  };
}

function scheduleClientCueFallback(entry) {
  if (!entry?.audioUrl || app.playedAudioIds.has(entry.id)) return;
  clearTimeout(app.clientCueFallbackTimer);
  app.clientCueFallbackTimer = setTimeout(() => {
    app.clientCueFallbackTimer = null;
    const introOpen = $('introOverlay') && !$('introOverlay').classList.contains('hidden');
    if (!audio.ttsEnabled || introOpen || app.playedAudioIds.has(entry.id)) return;
    if (!isAudioPlayable(entry.audioUrl)) return;
    app.playedAudioIds.add(entry.id);
    audio.playNarrationAudio(entry.id, resolveMediaUrl(entry.audioUrl), entry.audioFilter || 'clean');
  }, 5000);
}

function tryAutoPlayLatestNarration() {
  if (!audio.ttsEnabled || !app.state?.feed?.length) return;
  const introOpen = $('introOverlay') && !$('introOverlay').classList.contains('hidden');
  if (introOpen) return;
  const latest = [...app.state.feed].reverse().find((e) => e.audioUrl);
  if (!latest || app.playedAudioIds.has(latest.id)) return;
  if (!isAudioPlayable(latest.audioUrl)) return;

  if (app.role === 'host') {
    hostScheduleSyncedAudioCue(latest);
    return;
  }
  if (app.role === 'client') {
    // Wait briefly for the host's synchronized audio_cue (with a 5s safety fallback)
    if (app.lateAudioCue?.entryId === latest.id) {
      const cue = app.lateAudioCue;
      app.lateAudioCue = null;
      clearTimeout(app.clientCueFallbackTimer);
      app.playedAudioIds.add(latest.id);
      audio.playNarrationAudio(latest.id, resolveMediaUrl(latest.audioUrl), cue.filter || latest.audioFilter || 'clean');
      return;
    }
    scheduleClientCueFallback(latest);
    return;
  }

  app.playedAudioIds.add(latest.id);
  audio.playNarrationAudio(latest.id, resolveMediaUrl(latest.audioUrl), latest.audioFilter || 'clean');
}

// ================= BRIDGE / HOST / CLIENT NETWORKING =================
const HOST_DIAGNOSTICS_KEY = 'yd_host_diagnostics';
const hostDiagnostics = (() => {
  try {
    return diagnosticHistory(JSON.parse(localStorage.getItem(HOST_DIAGNOSTICS_KEY) || '[]'), 'host');
  } catch { return []; }
})();

function recordHostDiagnostic(event, details = {}) {
  if (app.role !== 'host') return;
  const entry = normalizeDiagnosticEvent({
    ...details, at: new Date().toISOString(), source: 'host', event,
    version: APP_VERSION_QS || app.latestVersion, turn: app.state?.turnNumber, phase: app.state?.phase,
    peers: app.clientConns.size
  });
  if (!entry) return;
  hostDiagnostics.push(entry);
  if (hostDiagnostics.length > DIAGNOSTIC_LIMIT) hostDiagnostics.shift();
  try { localStorage.setItem(HOST_DIAGNOSTICS_KEY, JSON.stringify(hostDiagnostics)); } catch { /* keep memory history */ }
  $('btnDiagnosticsEntry')?.classList.remove('hidden');
}

function consumeHostTokenFromHash() {
  try {
    const hash = String(location.hash || '');
    const m = hash.match(/(?:^#|&)host_token=([^&]+)/);
    if (!m) return '';
    const token = decodeURIComponent(m[1]).trim();
    if (token) {
      sessionStorage.setItem('yd_host_token', token);
      history.replaceState(null, '', `${location.pathname}${location.search}`);
    }
    return token;
  } catch {
    return '';
  }
}

function readHostToken() {
  const fromHash = consumeHostTokenFromHash();
  if (fromHash) return fromHash;
  try { return sessionStorage.getItem('yd_host_token') || ''; } catch { return ''; }
}

function bridgeUrl(path) {
  return `${app.bridgeBase}${path}`;
}

function bridgeHeaders(extra = {}) {
  const headers = { ...extra };
  const token = app.hostToken || readHostToken();
  if (token) headers['X-Host-Token'] = token;
  return headers;
}

function bridgeFetch(path, opts = {}, submissionId) {
  const operation = DIAGNOSTIC_OPERATIONS[path.split('?')[0]];
  const request = fetch(bridgeUrl(path), {
    ...opts,
    headers: bridgeHeaders(opts.headers || {})
  });
  if (!operation) return request;
  return request.then((res) => {
    if (operation !== 'sync_players' || !res.ok) {
      recordHostDiagnostic('api_response', { operation, status: res.status, submissionId });
    }
    return res;
  }, (error) => {
    recordHostDiagnostic('api_network_failed', { operation, errorType: error?.name, submissionId });
    throw error;
  });
}

async function detectBridge() {
  const pill = $('bridgeStatusPill');
  const candidates = (location.hostname === 'localhost' || location.hostname === '127.0.0.1')
    ? ['']
    : ['http://127.0.0.1:3847', 'http://localhost:3847'];

  for (const base of candidates) {
    try {
      const res = await fetch(`${base}/api/health`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data.ok && data.mode === 'gm-bridge') {
          app.bridgeAvailable = true;
          app.bridgeBase = base;
          pill.className = 'bridge-pill online';
          pill.innerHTML = `<span>🟢 ANTIGRAVITY GM KÖPRÜSÜ BAĞLI</span><span>Tur #${data.turnNumber || 0}</span>`;
          return;
        }
      }
    } catch { /* try next candidate */ }
  }

  app.bridgeAvailable = false;
  app.bridgeBase = '';
  pill.className = 'bridge-pill remote';
  pill.innerHTML = `<span>🌐 GITHUB PAGES OYUNCU MODU</span><span>Oda Kodu ile Katıl</span>`;
  $('hostBox').style.opacity = '0.88';
}

function defaultOfflineState() {
  return {
    campaignTitle: 'YENİ DÜZEN: İŞGALİN 20. YILI',
    turnNumber: 0,
    phase: 'lobby',
    sector: {
      name: 'Sektör 04 — Eski Sanayi Çevre Yolu',
      region: 'Kuzeybatı Megapolis Çeperi',
      threatLevel: 2,
      threatLabel: 'GÖZETİM ALTINDA',
      timeOfDay: 'Akşamüstü · Şiddetli Yağmur',
      ambientMood: 'rain_dystopia'
    },
    scene: {
      title: 'Toplanma Noktası — Direniş Konvoyu Beklemede',
      subtitle: 'İşgalin 20. Yılı · Sektör 04 Sınırı',
      mediaType: 'video',
      mediaUrl: 'assets/scene_opening_convoy.mp4?v=3.3',
      atmosphere: 'rain',
      summary: 'Karakterler kilitlendiğinde araç hareket edecek.'
    },
    players: {},
    pendingRolls: [],
    feed: [
      {
        id: 'off_1',
        turn: 0,
        type: 'broadcast',
        speaker: 'CHAIRMAN HENRIK SOLBERG (YAYIN)',
        portrait: 'assets/npc_chairman_solberg.jpg',
        text: '"Yirmi yıl önce harabeler içindeydik. Bugün düzenimiz, güvencemiz ve yıldızlara uzanan bir geleceğimiz var. Asayiş devriyelerine yardımcı olun."'
      }
    ],
    map: {
      title: 'Sektör 04 — Transit Güzergâhı',
      nodes: [
        { id: 'depot', label: 'Terk Edilmiş Hangar', x: 14, y: 74, status: 'visited', type: 'safe', desc: 'Kamyonete bindiğiniz eski depo.' },
        { id: 'avenue', label: '3. Bulvar Kontrol Noktası', x: 44, y: 54, status: 'current', type: 'danger', desc: 'Asayiş barikatları ve öfkeli kalabalık.' },
        { id: 'viaduct', label: 'Kuzey Viyadüğü', x: 68, y: 38, status: 'unknown', type: 'unknown', desc: 'Henüz keşfedilmedi.' },
        { id: 'hq_metro', label: 'Eski Metro Deposu (HQ)', x: 86, y: 22, status: 'rumor', type: 'objective', desc: 'Gizli direniş karargâhı.' }
      ],
      edges: [['depot', 'avenue'], ['avenue', 'viaduct'], ['viaduct', 'hq_metro']]
    },
    tacticalMap: {
      title: '3. Bulvar Kontrol Noktası — Anlık Saha Krokisi',
      scaleLabel: '1 kare ≈ 5m',
      environment: 'street',
      backdropUrl: 'assets/battlemap_3rd_avenue.jpg',
      props: [
        { id: 'road', label: '3. Bulvar Asfaltı', kind: 'road', x: 50, y: 46.5, w: 98, h: 27, desc: 'Yağmur altında ıslak ana cadde.' },
        { id: 'van', label: 'Direniş Minibüsü', kind: 'vehicle', cover: 'half', x: 21, y: 52.5, w: 17.5, h: 8.2, desc: 'Paslı bakım minibüsü · Yarım siper.' },
        { id: 'bus', label: 'Devrik Otobüs', kind: 'cover', cover: 'half', x: 49, y: 30.2, w: 24.5, h: 9.2, desc: 'Yol kenarındaki paslı otobüs enkazı · Yarım siper.' },
        { id: 'barricade', label: 'Beton Barikat', kind: 'cover', cover: 'full', x: 74, y: 46, w: 7.2, h: 27.5, desc: 'Asayiş kontrol barikatı · Tam siper.' },
        { id: 'alley', label: 'Karanlık Ara Sokak', kind: 'exit', x: 24.5, y: 12.5, w: 11, h: 22, desc: 'Kuzey yönüne sessiz kaçış geçidi.' }
      ],
      zones: [
        { id: 'drone_scan', label: 'Dron Tarama Işığı', kind: 'danger', x: 52, y: 49, r: 10.5, desc: 'Kırmızı lazer tarama alanı — içine girenler fark edilir.' }
      ],
      tokens: [
        { id: 'marek', label: 'Marek', side: 'npc', portrait: 'assets/npc_marek.jpg', x: 27.5, y: 52.5, note: 'Direksiyonda, motor rölantide.' },
        { id: 'pk_guard', label: 'Asayiş Devriyesi', side: 'enemy', icon: 'guard', x: 82.5, y: 44, facing: 180, cone: 20, note: 'Barikat arkasında geçişleri denetliyor.' },
        { id: 'pk_drone', label: 'Tarama Dronu', side: 'enemy', icon: 'drone', x: 61.5, y: 49, facing: 195, cone: 18, note: 'Alçaktan süzülerek araçları tarıyor.' }
      ]
    },
    worldMap: {
      sectors: [
        { id: 'sector_04', name: 'Sektör 04 — Avrasya Çeperi', short: 'S-04', x: 56, y: 29, status: 'current', kind: 'MEGAPOLİS ÇEPERİ', control: 78, resistance: 'İstasyon 9 (Aktif)', desc: 'Ekibin bulunduğu başlangıç sektörü. 3. Bulvar kontrol noktası ve yeraltı metro deposu HQ burada.' },
        { id: 'citadel_prime', name: 'Merkez Kule — Kuzey Megapolisi', short: 'KULE', x: 49, y: 21, status: 'hostile', kind: 'YÖNETİM MERKEZİ', control: 98, resistance: 'Karartma', desc: 'Chairman Henrik Solberg\'in dev ekranlardan yayın yaptığı ana İmparatorluk Kulesi.' },
        { id: 'anatolia_rural', name: 'Anadolu & Karadeniz Kırsalı', short: 'KIRSAL', x: 60, y: 33, status: 'rumor', kind: 'KIRSAL BÖLGE', control: 36, resistance: 'Zayıf Radyo Sinyali', desc: 'Nüfusu boşaltılmış dağlık kırsal hat; eski dünya silah depoları söylentisi var.' },
        { id: 'siberia_deadzone', name: 'Kuzey Bozkırları (Maden Hattı)', short: 'S-06', x: 72, y: 17, status: 'locked', kind: 'KIRSAL / ÖLÜ BÖLGE', control: 28, resistance: 'Sinyal Yok', desc: '20 yıldır kaynak çekimi yapılan soğuk maden bölgesi.' },
        { id: 'east_asia_mega', name: 'Doğu Pasifik Megapolisi (Sektör 09)', short: 'S-09', x: 83, y: 32, status: 'locked', kind: 'MEGAPOLİS', control: 93, resistance: 'Şifreli Yankı', desc: 'Devasa yörünge üretim tersaneleri ve uzay cephesi lojistik merkezi.' },
        { id: 'americas_rust', name: 'Kuzey Amerika Pas Kuşağı (Sektör 02)', short: 'S-02', x: 22, y: 28, status: 'locked', kind: 'MEGAPOLİS & KIRSAL', control: 84, resistance: 'Bağlantı Kopuk', desc: 'İşgalin ilk günlerinde en uzun direnen kıta; bağlantı yıllardır kesik.' },
        { id: 'sahara_array', name: 'Güney Çöl Aktarma Hattı (Sektör 07)', short: 'S-07', x: 51, y: 43, status: 'locked', kind: 'ENERJİ TESİSİ', control: 67, resistance: 'Bilinmiyor', desc: 'Gökyüzüne enerji ileten dev İmparatorluk aktarma kuleleri.' }
      ],
      links: [
        ['sector_04', 'citadel_prime'],
        ['sector_04', 'anatolia_rural'],
        ['anatolia_rural', 'siberia_deadzone'],
        ['anatolia_rural', 'sahara_array'],
        ['siberia_deadzone', 'east_asia_mega'],
        ['citadel_prime', 'americas_rust']
      ]
    },
    codex: {
      npcs: [
        {
          id: 'chairman_solberg',
          name: 'Chairman Henrik Solberg',
          role: 'Dünya Valisi (İmparatorluk Atamalı)',
          status: 'Aktif · Merkez Kule',
          portrait: 'assets/npc_chairman_solberg.jpg',
          broadcastVideo: 'assets/broadcast_solberg.mp4?v=3.1',
          notes: 'Eski dünyada gözden düşmüş 64 yaşındaki politikacı. Uzaylıların kuklası olarak yeniden zirveye çıktı.',
          facts: [
            {
              id: 'solberg_pub_1',
              label: 'Eski Dünya Kariyeri',
              text: 'İşgalden önce yolsuzluk skandallarıyla siyasi hayatı bitmiş eski bir bakan ve diplomat olarak tanınıyordu.',
              public: true,
              turn: 0
            },
            {
              id: 'solberg_pub_2',
              label: 'İşgalin Yüzü',
              text: 'Yirmi yıldır Merkez Kule\'den yapılan zorunlu yayınların yüzü; insan Asayiş idaresini ve sektör kotalarını yönetiyor.',
              public: true,
              turn: 0
            }
          ],
          unknownSlots: 4
        }
      ],
      intel: []
    }
  };
}

function bumpHostStateRev() {
  if (app.role !== 'host' || !app.state) return false;
  const serialized = JSON.stringify(app.state);
  if (serialized === app.lastStateJson) return false;
  app.lastStateJson = serialized;
  app.stateRev += 1;
  return true;
}

function sendStateToPeer(conn, playerId = null) {
  if (!conn || !conn.open || !app.state) return;
  safeSend(conn, { type: 'state_sync', rev: app.stateRev, state: app.state });
  const pid = playerId || app.peerToPlayer.get(conn.peer);
  if (pid) {
    const list = app.whispersByPlayer[pid] || [];
    safeSend(conn, { type: 'whispers_sync', whispers: list });
    app.whispersSentFor.set(conn, JSON.stringify(list));
  }
}

function broadcastStateToPeers({ forceState = false } = {}) {
  if (app.role !== 'host' || !app.state) return;
  const stateChanged = bumpHostStateRev();
  if (stateChanged || forceState) {
    // Only the feed tail travels on routine updates (the feed is most of the state); peers that
    // can't apply it ask for a full sync. One message object is built once and shared by all peers.
    // Players on an older page (no feedPatch capability) keep getting the full state.
    const built = new Map(); // build each variant once, share it across peers
    for (const conn of app.clientConns.values()) {
      if (!conn.open) continue;
      const prefs = app.peerPrefs.get(conn.peer);
      const variant = prefs?.feedPatch ? 'patch' : 'full';
      if (!built.has(variant)) built.set(variant, stateSyncForPeer(prefs, app.state, app.stateRev));
      safeSend(conn, built.get(variant));
    }
  }
  // Strictly route private whispers ONLY to each target player's peer connection — and only when they changed
  for (const [playerId, peerId] of app.playerToPeer.entries()) {
    const conn = app.clientConns.get(peerId);
    if (conn && conn.open) {
      const list = app.whispersByPlayer[playerId] || [];
      const json = JSON.stringify(list);
      if (app.whispersSentFor.get(conn) === json) continue;
      safeSend(conn, { type: 'whispers_sync', whispers: list });
      app.whispersSentFor.set(conn, json);
    }
  }
  ensureAndBroadcastDynamicMedia(app.state);
}

async function hostPersistPlayers(announcement = null) {
  if (app.role !== 'host' || !app.bridgeAvailable) return;
  try {
    await bridgeFetch('/api/sync-players', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ players: app.state.players, announcement })
    });
  } catch (err) {
    console.warn('sync-players failed:', err);
  }
}

async function hostDispatchPlayerWhisper({ fromPlayerId, fromName, toPlayerId, toName, text }) {
  if (!fromPlayerId || !toPlayerId || !text?.trim()) return;
  const cleanText = text.trim().slice(0, 400);
  if (app.bridgeAvailable) {
    try {
      const res = await bridgeFetch('/api/whisper', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fromPlayerId, fromName, toPlayerId, toName, text: cleanText })
      });
      const data = await res.json();
      if (res.ok && data.whispersByPlayer) {
        app.whispersByPlayer = data.whispersByPlayer;
        app.myWhispers = app.whispersByPlayer[app.myPlayerId] || [];
        broadcastStateToPeers();
        renderWhispers();
        return;
      }
    } catch (err) {
      console.warn('whisper bridge failed:', err);
    }
  }
  // Pure P2P fallback without bridge
  const turn = app.state?.turnNumber || 0;
  if (!Array.isArray(app.whispersByPlayer[toPlayerId])) app.whispersByPlayer[toPlayerId] = [];
  if (!Array.isArray(app.whispersByPlayer[fromPlayerId])) app.whispersByPlayer[fromPlayerId] = [];
  app.whispersByPlayer[toPlayerId].push({
    id: `p2p_${Date.now()}`,
    turn,
    kind: 'p2p',
    from: `🤫 ${fromName} (SADECE SANA)`,
    text: cleanText
  });
  app.whispersByPlayer[fromPlayerId].push({
    id: `p2p_s_${Date.now()}`,
    turn,
    kind: 'p2p_sent',
    from: `🤫 SEN → ${toName}`,
    text: cleanText
  });
  if (toPlayerId === app.myPlayerId) {
    app.unreadWhispers++;
    audio.playWhisperPing();
    showToast(`🤫 ${fromName} sana gizli fısıltı gönderdi!`);
  }
  app.myWhispers = app.whispersByPlayer[app.myPlayerId] || [];
  broadcastStateToPeers();
  renderWhispers();
}

async function hostSubmitTurnToBridge(payload) {
  if (app.role === 'solo') {
    app.state.phase = 'playing';
    renderAll();
    showToast('Önizleme modunda GM köprüsü bağlı değil (localhost:3847 ile açın).');
    return;
  }
  const submittedState = app.state;
  const phase = submittedState.phase || 'playing';
  if (phase === 'gm_thinking') return;
  if (!app.bridgeAvailable) {
    recordHostDiagnostic('turn_failed');
    showToast('Yerel GM köprüsü algılanmadı! Host bilgisayarda `node bridge/gm-bridge.mjs` çalışmalı.');
    return;
  }

  const retrying = Boolean(app.turnSubmission);
  const submission = app.turnSubmission ??= {
    id: crypto.randomUUID(),
    turnNumber: submittedState.turnNumber || 0,
    epoch: submittedState.turnSubmissionEpoch ?? null,
    phase
  };
  const rollbackPhase = (errMsg) => {
    if (app.turnSubmission !== submission) return;
    if (app.state === submittedState) {
      app.state.phase = phase;
      broadcastStateToPeers();
      renderAll();
    }
    recordHostDiagnostic('turn_failed', { submissionId: submission.id });
    showToast(errMsg);
  };

  recordHostDiagnostic(retrying ? 'turn_retry' : 'turn_submit', { submissionId: submission.id });
  submittedState.phase = 'gm_thinking';
  broadcastStateToPeers();
  renderAll();

  try {
    const res = await bridgeFetch('/api/turn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, players: submittedState.players, submission })
    }, submission.id);
    const data = await res.json().catch(() => ({}));
    if (app.turnSubmission !== submission) return;
    if (res.status === 409 && data.state) {
      app.turnSubmission = null;
      applyIncomingState(data.state, app.whispersByPlayer);
      broadcastStateToPeers();
      showToast(data.error);
      return;
    }
    if (!res.ok || !data?.ok || !data?.state) {
      rollbackPhase(data?.error || `Tur GM köprüsüne iletilemedi (HTTP ${res.status}) — tekrar dene.`);
      return;
    }
    app.turnSubmission = null;
    applyIncomingState(data.state, app.whispersByPlayer);
    broadcastStateToPeers();
  } catch (err) {
    rollbackPhase('GM köprüsüne iletilemedi: ' + err.message);
  }
}

function checkAllPlayersReadyAndSubmit() {
  if (app.role !== 'host' || !app.state) return;
  if (app.state.phase !== 'playing') return;
  const alivePlayers = Object.values(app.state.players || {}).filter((p) => p.alive !== false);
  const activePlayers = alivePlayers.filter((p) => !p.afk);
  if (activePlayers.length === 0) return;
  const allReady = activePlayers.every((p) => p.ready);
  if (allReady) {
    const actions = alivePlayers.map((p) => ({
      playerId: p.id,
      playerName: p.name,
      cover: p.cover,
      coverIntent: p.afk ? null : (p.coverIntent ?? null),
      text: p.afk
        ? '(AFK — geçici olarak pasif, grubu takip ediyor)'
        : (p.draftAction || '(Pozisyonunu koruyor / bekliyor)')
    }));
    hostSubmitTurnToBridge({ eventType: 'player_turn', actions });
  }
}

// Verifies a 'hello' handshake and binds this connection to exactly one playerId.
function hostBindConnection(conn, msg) {
  const playerId = typeof msg.playerId === 'string' ? msg.playerId : '';
  const secret = typeof msg.secret === 'string' ? msg.secret : '';
  if (!/^p_[a-z0-9]{4,16}$/.test(playerId) || secret.length < 16) {
    return 'Geçersiz oyuncu kimliği.';
  }
  if (playerId === app.myPlayerId) return 'Bu kimlik Host oyuncusuna ait.';
  const known = app.playerSecrets.get(playerId);
  if (known && known !== secret) {
    return 'Bu oyuncu kimliği başka bir cihaza kayıtlı. Kendi tarayıcından bağlan.';
  }
  if (!known) {
    app.playerSecrets.set(playerId, secret);
    saveHostPlayerSecrets();
  }
  // Drop any stale connection previously bound to this player
  const oldPeer = app.playerToPeer.get(playerId);
  if (oldPeer && oldPeer !== conn.peer) {
    // The player came back on a new connection (reconnect/refresh): retire the old one
    app.peerToPlayer.delete(oldPeer);
    const stale = app.clientConns.get(oldPeer);
    app.clientConns.delete(oldPeer);
    const staleMedia = app.clientMediaConns.get(oldPeer);
    app.clientMediaConns.delete(oldPeer);
    app.peerMediaState.delete(oldPeer);
    app.peerPrefs.delete(oldPeer);
    try { stale?.close(); } catch { /* ignore */ }
    try { staleMedia?.close(); } catch { /* ignore */ }
  }
  app.playerToPeer.set(playerId, conn.peer);
  app.peerToPlayer.set(conn.peer, playerId);
  return null;
}

// Applies a character update from any player (host included) under the game rules.
function hostApplyCharacter(playerId, incoming) {
  const result = applyCharacterRules(playerId, incoming, app.state);
  if (!result.ok) return result;
  app.state.players[playerId] = result.player;
  const announcement = result.recruited
    ? `🪖 TAKVİYE HAZIR: ${result.player.name} yeni direnişçi olarak sıradaki uygun anda ekibe katılacak.`
    : null;
  hostPersistPlayers(announcement);
  return result;
}

function handleClientMessage(conn, msg) {
  if (!msg || !msg.type) return;

  if (msg.type === 'hello') {
    const err = hostBindConnection(conn, msg);
    if (err) {
      safeSend(conn, { type: 'join_rejected', reason: err });
      setTimeout(() => { try { conn.close(); } catch { /* ignore */ } }, 300);
      return;
    }
    const playerId = msg.playerId;
    app.peerPrefs.set(conn.peer, { ttsEnabled: msg.ttsEnabled !== false, feedPatch: msg.caps?.feedPatch === 1 });
    // Only seed a character for a brand-new slot; returning players keep the host's record
    if (msg.character && !app.state.players[playerId]) {
      const result = hostApplyCharacter(playerId, msg.character);
      if (!result.ok) safeSend(conn, { type: 'host_notice', text: `Karakter reddedildi: ${result.error}` });
    }
    bumpHostStateRev();
    // Send fresh state + ONLY this player's whispers immediately; NEVER dump old WAVs on refresh!
    sendStateToPeer(conn, playerId);
    // Queue only active scene/portrait visuals over the paced media pump
    sendActiveVisualMediaToPeer(conn.peer);
    broadcastStateToPeers();
    renderAll();
    return;
  }

  if (msg.type === 'sync_request') {
    bumpHostStateRev();
    sendStateToPeer(conn);
    return;
  }

  // Every other message acts ONLY on the player verified for this connection
  const playerId = app.peerToPlayer.get(conn.peer);
  if (!playerId) return;
  const p = app.state.players?.[playerId];

  if (msg.type === 'client_prefs') {
    app.peerPrefs.set(conn.peer, { ...app.peerPrefs.get(conn.peer), ttsEnabled: msg.ttsEnabled !== false });
    if (msg.ttsEnabled === false && app.pendingAudioCue) {
      app.pendingAudioCue.expectedPeers.delete(conn.peer);
      hostMaybeCompleteAudioCue();
    }
  } else if (msg.type === 'media_ready' && typeof msg.key === 'string') {
    let set = app.peerMediaReady.get(conn.peer);
    if (!set) {
      set = new Set();
      app.peerMediaReady.set(conn.peer, set);
    }
    set.add(msg.key);
    if (app.pendingAudioCue && app.pendingAudioCue.url === msg.key) {
      app.pendingAudioCue.readyPeers.add(conn.peer);
      hostMaybeCompleteAudioCue();
    }
  } else if (msg.type === 'media_request') {
    handleMediaRequest(conn, msg.key);
  } else if (msg.type === 'polish_bio_request') {
    const reqId = String(msg.requestId || '');
    const now = Date.now();
    const last = app.peerPolishLastAt.get(conn.peer) || 0;
    if (now - last < 2500) {
      safeSend(conn, { type: 'polish_bio_result', requestId: reqId, ok: false, error: 'Birkaç saniye bekleyip tekrar dene.' });
      return;
    }
    app.peerPolishLastAt.set(conn.peer, now);
    hostPolishBio(msg.draft || {}).then((res) => {
      safeSend(conn, { type: 'polish_bio_result', requestId: reqId, ...res });
    });
  } else if (msg.type === 'update_character') {
    if (!msg.character) return;
    const result = hostApplyCharacter(playerId, msg.character);
    if (!result.ok) {
      safeSend(conn, { type: 'host_notice', text: `Karakter reddedildi: ${result.error}` });
      sendStateToPeer(conn, playerId);
      return;
    }
    broadcastStateToPeers();
    renderAll();
  } else if (msg.type === 'player_whisper') {
    const target = app.state.players?.[msg.toPlayerId];
    if (!p || !target || msg.toPlayerId === playerId) return;
    hostDispatchPlayerWhisper({
      fromPlayerId: playerId,
      fromName: p.name,
      toPlayerId: msg.toPlayerId,
      toName: target.name,
      text: String(msg.text || '')
    });
  } else if (msg.type === 'player_ready') {
    if (!p || p.alive === false) return;
    p.ready = Boolean(msg.ready);
    p.draftAction = String(msg.draftAction || '').slice(0, 1200);
    if ('coverIntent' in msg) p.coverIntent = cleanCoverIntent(p, msg.coverIntent);
    if (p.ready) hostSetTyping(playerId, false);
    hostPersistPlayers();
    broadcastStateToPeers();
    renderAll();
    checkAllPlayersReadyAndSubmit();
  } else if (msg.type === 'typing_state') {
    if (!p || p.alive === false || p.ready) return;
    hostSetTyping(playerId, Boolean(msg.typing));
  } else if (msg.type === 'map_ping') {
    if (!p) return;
    const mode = ['tactical', 'local', 'world'].includes(msg.mode) ? msg.mode : 'local';
    const targetId = String(msg.targetId || '').slice(0, 64);
    const label = String(msg.label || targetId).slice(0, 80);
    if (!targetId) return;
    const ping = {
      id: `mp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      mode,
      targetId,
      label,
      byId: playerId,
      byName: p.name || playerId
    };
    applyMapPing(ping);
    for (const [peerId, otherConn] of app.clientConns.entries()) {
      if (peerId !== conn.peer && otherConn.open) {
        safeSend(otherConn, { type: 'map_ping', ping });
      }
    }
  } else if (msg.type === 'transfer_item') {
    hostTransferItem(playerId, String(msg.itemId || ''), String(msg.toPlayerId || '')).then((res) => {
      if (!res?.ok) {
        safeSend(conn, { type: 'host_notice', text: res?.error || 'Eşya devredilemedi.' });
      }
    });
  } else if (msg.type === 'claim_promotion') {
    hostClaimPromotion(playerId, { stat: msg.stat, perkId: msg.perkId }).then((res) => {
      if (!res?.ok) {
        safeSend(conn, { type: 'host_notice', text: res?.error || 'Terfi uygulanamadı.' });
      } else {
        safeSend(conn, { type: 'host_notice', text: '🎖️ Terfi ve saha uzmanlığın onaylandı!' });
      }
    });
  } else if (msg.type === 'item_use') {
    if (!p) return;
    p.pendingUse = cleanPendingUse(p, msg.itemId, msg.targetId);
    hostPersistPlayers();
    broadcastStateToPeers();
    renderAll();
  } else if (msg.type === 'cover_intent') {
    // Players only declare where they're TRYING to get; the bridge/GM decide where they end up
    if (!p || p.alive === false) return;
    p.coverIntent = cleanCoverIntent(p, msg.coverIntent);
    hostPersistPlayers();
    broadcastStateToPeers();
    renderAll();
  } else if (msg.type === 'roll_request') {
    hostResolveRoll(playerId, String(msg.rollId || '')).then(({ state, ...outcome }) => {
      safeSend(conn, { type: 'roll_outcome', rollId: msg.rollId, ...outcome });
      if (state) {
        applyIncomingState(state, app.whispersByPlayer);
        broadcastStateToPeers();
      }
    });
  }
}

// A cover intent must be a real cover level within what the scene offers; "stay where I am" is null
function cleanCoverIntent(player, intent) {
  if (!VALID_COVERS.includes(intent)) return null;
  if (COVER_RANK[intent] > COVER_RANK[sceneCoverMax(app.state)]) return null;
  return intent === (player.cover || 'open') ? null : intent;
}

// One queued item use per turn; validated here, applied by the bridge when the turn is submitted
function cleanPendingUse(player, itemId, targetId) {
  if (!player || !itemId) return null;
  if (player.alive === false || (player.hp ?? 1) <= 0) return null;
  const item = (player.inventory || []).find((i) => i.id === itemId);
  if (!item || !isUsable(item)) return null;
  const rule = itemRule(item);
  const tid = targetId || player.id;
  if (tid !== player.id) {
    if (rule.target !== 'any') return null;
    const target = app.state.players?.[tid];
    if (!target || target.alive === false) return null;
    if ((target.hp ?? 1) <= 0 && !rule.revive) return null;
  }
  return { itemId, targetId: tid };
}

function queueItemUse(itemId, targetId) {
  const me = app.state.players?.[app.myPlayerId];
  if (!me) return;
  const use = cleanPendingUse(me, itemId, targetId);
  if (itemId && !use) {
    showToast('Bu eşya şu an bu hedefe kullanılamaz.');
    return;
  }
  const prevUse = me.pendingUse;
  me.pendingUse = use;
  if (app.role === 'host') {
    hostPersistPlayers();
    broadcastStateToPeers();
  } else if (app.role === 'client' && !sendToHost({ type: 'item_use', itemId: use?.itemId || null, targetId: use?.targetId || null })) {
    me.pendingUse = prevUse;
    return;
  }
  if (use) {
    const item = me.inventory.find((i) => i.id === use.itemId);
    showToast(`🎒 ${item?.name} bu tur kullanılacak — hamleni kilitleyince uygulanır.`);
  }
  renderSquadAndSheet();
}

// ================= EPHEMERAL TYPING INDICATOR =================
function broadcastTypingSync() {
  if (app.role !== 'host') return;
  const typingIds = [...app.typingActiveIds];
  const msg = { type: 'typing_sync', typingIds };
  for (const conn of app.clientConns.values()) {
    if (conn.open) safeSend(conn, msg);
  }
}

function hostSetTyping(playerId, active) {
  if (app.role !== 'host' || !playerId) return;
  const prevTimer = app.typingPeers.get(playerId);
  if (prevTimer) {
    clearTimeout(prevTimer);
    app.typingPeers.delete(playerId);
  }
  const had = app.typingActiveIds.has(playerId);
  if (active) {
    app.typingActiveIds.add(playerId);
    const t = setTimeout(() => {
      app.typingPeers.delete(playerId);
      if (app.typingActiveIds.delete(playerId)) {
        broadcastTypingSync();
        renderSquadAndSheet();
      }
    }, 4500);
    app.typingPeers.set(playerId, t);
  } else {
    app.typingActiveIds.delete(playerId);
  }
  if (had !== app.typingActiveIds.has(playerId)) {
    broadcastTypingSync();
    renderSquadAndSheet();
  }
}

function notifyMyTyping(active) {
  if (app.role === 'solo' || !app.state || app.state.phase !== 'playing') return;
  const me = app.state.players?.[app.myPlayerId];
  if (!me || me.alive === false || me.ready) active = false;
  clearTimeout(app.myTypingTimer);
  app.myTypingTimer = null;

  if (active) {
    app.myTypingTimer = setTimeout(() => notifyMyTyping(false), 3500);
    const now = Date.now();
    if (now - app.myTypingSentAt < 1800) return;
    app.myTypingSentAt = now;
    if (app.role === 'host') {
      hostSetTyping(app.myPlayerId, true);
    } else if (app.role === 'client') {
      sendToHost({ type: 'typing_state', typing: true }, { silent: true });
    }
  } else {
    app.myTypingSentAt = 0;
    if (app.role === 'host') {
      hostSetTyping(app.myPlayerId, false);
    } else if (app.role === 'client') {
      sendToHost({ type: 'typing_state', typing: false }, { silent: true });
    }
  }
}

// ================= EPHEMERAL MAP TACTICAL PING =================
function applyMapPing(ping) {
  if (!ping?.targetId) return;
  if (app.activeMapPing?.timer) clearTimeout(app.activeMapPing.timer);
  const timer = setTimeout(() => {
    if (app.activeMapPing?.id === ping.id) {
      app.activeMapPing = null;
      if (app.state) renderMap();
    }
  }, 6500);
  app.activeMapPing = { ...ping, timer };
  audio.playMapPing();
  const modalOpen = $('mapModal') && !$('mapModal').classList.contains('hidden');
  if (ping.mode === 'tactical') {
    if (app.tacticalCollapsed === true) app.tacticalCollapsed = false;
  } else if (app.activeTab !== 'map' && !modalOpen) {
    app.unreadMapPing = true;
    $('mapDot')?.classList.remove('hidden');
  }
  const byMe = ping.byId === app.myPlayerId;
  showToast(byMe
    ? `📍 Ekibe işaretlendi: ${ping.label}`
    : `📍 ${ping.byName} haritada işaretledi: ${ping.label}`);
  if (app.state) renderMap();
}

function sendMapPing(mode, targetId, label) {
  if (!targetId) return;
  const me = app.state?.players?.[app.myPlayerId];
  const ping = {
    id: `mp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    mode: ['tactical', 'local', 'world'].includes(mode) ? mode : 'local',
    targetId: String(targetId),
    label: String(label || targetId).slice(0, 80),
    byId: app.myPlayerId,
    byName: me?.name || 'Direnişçi'
  };
  if (app.role === 'client') {
    if (!sendToHost({ type: 'map_ping', mode: ping.mode, targetId: ping.targetId, label: ping.label })) {
      return;
    }
    applyMapPing(ping);
    return;
  }
  applyMapPing(ping);
  if (app.role === 'host') {
    for (const conn of app.clientConns.values()) {
      if (conn.open) safeSend(conn, { type: 'map_ping', ping });
    }
  }
}

// ================= TEAMMATE LOADOUT INSPECTOR =================
function openTeammateModal(playerId) {
  if (!app.state?.players?.[playerId]) return;
  app.inspectedPlayerId = playerId;
  $('teammateModal')?.classList.remove('hidden');
  renderTeammateModal();
}

function closeTeammateModal() {
  app.inspectedPlayerId = null;
  $('teammateModal')?.classList.add('hidden');
}

function renderTeammateModal() {
  const modal = $('teammateModal');
  if (!modal || modal.classList.contains('hidden') || !app.inspectedPlayerId) return;
  const p = app.state?.players?.[app.inspectedPlayerId];
  const body = $('teammateModalBody');
  const titleEl = $('teammateModalTitle');
  if (!p || !body) {
    closeTeammateModal();
    return;
  }
  const isMe = p.id === app.myPlayerId;
  if (titleEl) titleEl.textContent = `🎒 ${p.name}${isMe ? ' (SEN)' : ''}`;

  const pUrl = resolveMediaUrl(p.portrait || portraitForArchetype(p.archetypeId));
  const maxS = maxStressOf(p);
  const myPerks = (p.perks || []).map((id) => PERKS_BY_ID[id]).filter(Boolean);
  const profKeys = playerProficiencies(p);
  const profText = profKeys.length
    ? `Basit + ${profKeys.map((k) => WEAPON_PROFICIENCIES[k] || k).join(', ')}`
    : 'Yalnızca Basit Silahlar';

  const renderSlotReadOnly = (item, slotTag, emptyHint) => {
    if (!item) {
      return `<div class="inv-slot-empty"><span class="inv-slot-tag">${slotTag}</span><span class="inv-slot-hint">${escapeHtml(emptyHint)}</span></div>`;
    }
    const wTier = weaponTierOf(item);
    const tierBadge = wTier === 'expert'
      ? (isProficientWithWeapon(p, item) ? '<span class="badge cyan">★ UZMAN ✓</span>' : '<span class="badge red">⚠ YETERSİZ</span>')
      : wTier === 'simple' ? '<span class="badge">BASİT</span>' : '';
    const qtyBadge = typeof item.ammo === 'number'
      ? `<span class="badge ${item.ammo <= 4 ? 'red' : 'amber'}">${item.ammo}${item.maxAmmo ? '/' + item.maxAmmo : ''} MERMİ</span>`
      : typeof item.uses === 'number'
        ? `<span class="badge cyan">${item.uses} KULLANIM</span>`
        : '';
    const ruleText = describeRule(item);
    return `
      <div class="inv-item" style="cursor:default;">
        ${slotTag ? `<div class="inv-slot-tag">${slotTag}</div>` : ''}
        <div class="inv-head">
          <span>${escapeHtml(item.name)}</span>
          <div style="display:flex; gap:4px; align-items:center; flex-wrap:wrap;">${[tierBadge, qtyBadge].filter(Boolean).join(' ')}</div>
        </div>
        ${item.desc ? `<div class="inv-desc">${escapeHtml(item.desc)}</div>` : ''}
        ${ruleText ? `<div class="inv-rule">⚙ ${escapeHtml(ruleText)}</div>` : ''}
      </div>
    `;
  };

  const slots = assignLoadoutSlots(p.inventory || []);
  const freeLabels = [];
  if (!slots.primary) freeLabels.push('Ana Silah');
  if (!slots.sidearm) freeLabels.push('Yan Silah');
  const eqFree = slots.equipment.filter((x) => !x).length;
  if (eqFree > 0) freeLabels.push(`${eqFree} Ekipman`);

  const extraSections = [];
  if (slots.armor.length) {
    extraSections.push('<div class="inv-subhead">🛡️ GİYİLEN ZIRH</div>', ...slots.armor.map((it) => renderSlotReadOnly(it, '', '')));
  }
  if (slots.intel.length) {
    extraSections.push('<div class="inv-subhead">📄 BELGELER &amp; İSTİHBARAT</div>', ...slots.intel.map((it) => renderSlotReadOnly(it, '', '')));
  }
  if (slots.overflow.length) {
    extraSections.push('<div class="inv-subhead warn">⚠ FAZLA YÜK</div>', ...slots.overflow.map((it) => renderSlotReadOnly(it, '', '')));
  }

  body.innerHTML = `
    <div class="tm-hero">
      <img class="tm-portrait" src="${escapeHtml(pUrl)}" alt="${escapeHtml(p.name)}" />
      <div style="flex:1; min-width:0;">
        <div style="font-size:1.02rem; font-weight:700; color:var(--text);">${escapeHtml(p.name)}</div>
        <div class="mono tm-meta-line">${escapeHtml(p.archetype || '')} · ${escapeHtml(p.generation || '')}${p.age ? ` (${p.age})` : ''}</div>
        <div style="display:flex; flex-wrap:wrap; gap:5px;">
          <span class="badge ${p.hp <= 0 ? 'red' : 'green'}">HP ${p.hp}/${p.maxHp}</span>
          <span class="badge ${(p.stress ?? 0) >= 8 ? 'red' : 'amber'}">STRES ${p.stress ?? 0}/${maxS}</span>
          <span class="badge">🛡️ ${COVER_LABEL[p.cover] || 'Açıkta'}</span>
          ${p.temperament ? `<span class="badge cyan">${escapeHtml(p.temperament)}</span>` : ''}
        </div>
      </div>
    </div>
    ${(p.bio || p.motive) ? `<div class="tm-bio">
      ${p.bio ? `<div>${escapeHtml(p.bio)}</div>` : ''}
      ${p.motive ? `<div style="margin-top:4px; color:var(--amber);"><strong>Amaç:</strong> ${escapeHtml(p.motive)}</div>` : ''}
    </div>` : ''}
    <div class="my-stats-row" style="margin-bottom:8px;">
      ${STATS_META.map((s) => {
        const val = p.stats?.[s.key] ?? 0;
        return `<div class="my-stat-chip"><span class="k">${s.label}</span><span class="v">${val >= 0 ? '+' : ''}${val}</span></div>`;
      }).join('')}
    </div>
    <div class="mono" style="font-size:0.68rem; color:var(--cyan); margin-bottom:8px;">🎖️ Silah Yeterliliği: ${escapeHtml(profText)}</div>
    ${myPerks.length ? `<div class="my-perks-row">${myPerks.map((pk) => `<span class="perk-chip" title="${escapeHtml(pk.desc)}">${pk.icon} ${escapeHtml(pk.name)}</span>`).join('')}</div>` : ''}
    <div class="mono" style="font-size:0.7rem; color:var(--amber); margin:8px 0 6px;">5 SLOTLU TAKTİK TEÇHİZAT</div>
    ${renderSlotReadOnly(slots.primary, '1 · ANA SİLAH', 'Boş')}
    ${renderSlotReadOnly(slots.sidearm, '2 · YAN SİLAH', 'Boş')}
    ${slots.equipment.map((eq, i) => renderSlotReadOnly(eq, `${i + 3} · EKİPMAN`, 'Boş')).join('')}
    ${extraSections.join('')}
    ${!isMe && p.alive !== false ? `<div class="mono tm-slot-summary">
      ${freeLabels.length
        ? `🤝 Boş slotlar: <strong>${escapeHtml(freeLabels.join(', '))}</strong> — kendi envanterinden "🤝 Ver" ile paylaşabilirsin.`
        : '⚠ Tüm 5 taktik slotu dolu (yalnızca mevcut sarf eşyalarının üstüne eklenebilir).'}
    </div>` : ''}
  `;
}

// ================= SQUAD ITEM TRANSFER =================
async function hostTransferItem(fromPlayerId, itemId, toPlayerId) {
  if (app.role !== 'host' || !app.state) return { ok: false, error: 'Host aktif değil.' };
  if (!app.bridgeAvailable) {
    return { ok: false, error: 'Yerel GM köprüsü bağlı değil.' };
  }
  try {
    const res = await bridgeFetch('/api/transfer-item', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fromPlayerId, toPlayerId, itemId })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || 'Eşya devredilemedi.' };
    }
    if (data.state) {
      applyIncomingState(data.state, app.whispersByPlayer);
      broadcastStateToPeers();
    }
    return { ok: true, state: data.state };
  } catch (err) {
    return { ok: false, error: 'GM köprüsüne ulaşılamadı: ' + err.message };
  }
}

async function transferItemToTeammate(itemId, toPlayerId) {
  if (!itemId || !toPlayerId) return;
  const targetName = app.state?.players?.[toPlayerId]?.name || 'Takım arkadaşı';
  if (app.role === 'host') {
    const res = await hostTransferItem(app.myPlayerId, itemId, toPlayerId);
    if (!res.ok) showToast(res.error || 'Eşya devredilemedi.');
    else showToast(`🤝 Eşya ${targetName} kişisine verildi!`);
  } else if (app.role === 'client') {
    if (sendToHost({ type: 'transfer_item', itemId, toPlayerId })) {
      showToast(`🤝 ${targetName} kişisine devir isteği gönderildi...`);
    }
  } else {
    showToast('Önizleme modunda eşya devri kapalı.');
  }
}

// ================= CHAPTER PROMOTION & PERKS =================
async function hostClaimPromotion(playerId, { stat, perkId }) {
  if (app.role !== 'host' || !app.state) return { ok: false, error: 'Host aktif değil.' };
  if (!app.bridgeAvailable) {
    return { ok: false, error: 'Yerel GM köprüsü bağlı değil.' };
  }
  try {
    const res = await bridgeFetch('/api/claim-promotion', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId, stat, perkId })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || 'Terfi onaylanamadı.' };
    }
    if (data.state) {
      applyIncomingState(data.state, app.whispersByPlayer);
      broadcastStateToPeers();
    }
    return { ok: true, state: data.state };
  } catch (err) {
    return { ok: false, error: 'GM köprüsüne ulaşılamadı: ' + err.message };
  }
}

function openPromotionModal() {
  const me = app.state?.players?.[app.myPlayerId];
  if (!me?.pendingPromotion) return;
  app.promoSelectedStat = null;
  app.promoSelectedPerk = null;
  renderPromotionModal();
  $('promotionModal')?.classList.remove('hidden');
}

function closePromotionModal() {
  $('promotionModal')?.classList.add('hidden');
}

function renderPromotionModal() {
  const body = $('promotionModalBody');
  const me = app.state?.players?.[app.myPlayerId];
  const promo = me?.pendingPromotion;
  if (!body) return;
  if (!promo) {
    closePromotionModal();
    return;
  }
  const ownedPerks = new Set(me.perks || []);
  const needStat = promo.grantStat !== false && STATS_META.some((s) => (me.stats?.[s.key] ?? 0) < 4);
  const needPerk = promo.grantPerk !== false && PERKS.some((pk) => !ownedPerks.has(pk.id));

  const statSection = needStat ? `
    <div class="promo-section">
      <div class="mono promo-section-title">1. STAT ARTIR (+1 · MAKS +4)</div>
      <div class="promo-stat-grid">
        ${STATS_META.map((s) => {
          const cur = me.stats?.[s.key] ?? 0;
          const maxed = cur >= 4;
          const sel = app.promoSelectedStat === s.key;
          return `
            <button type="button" class="promo-stat-card ${sel ? 'selected' : ''}" data-promo-stat="${s.key}" ${maxed ? 'disabled' : ''}>
              <span class="k">${s.label}</span>
              <span class="v">${cur >= 0 ? '+' : ''}${cur}${maxed ? ' (MAKS)' : ` → +${cur + 1}`}</span>
            </button>
          `;
        }).join('')}
      </div>
    </div>
  ` : '';

  const perkSection = needPerk ? `
    <div class="promo-section">
      <div class="mono promo-section-title">${needStat ? '2. ' : ''}SAHA UZMANLIĞI (KALICI PERK) SEÇ</div>
      <div class="promo-perk-grid">
        ${PERKS.map((pk) => {
          const owned = ownedPerks.has(pk.id);
          const sel = app.promoSelectedPerk === pk.id;
          return `
            <button type="button" class="promo-perk-card ${sel ? 'selected' : ''} ${owned ? 'owned' : ''}" data-promo-perk="${pk.id}" ${owned ? 'disabled' : ''}>
              <div class="promo-perk-head">
                <span>${pk.icon} <strong>${escapeHtml(pk.name)}</strong></span>
                ${owned ? '<span class="badge green">SAHİPSİN</span>' : ''}
              </div>
              <div class="promo-perk-desc">${escapeHtml(pk.desc)}</div>
            </button>
          `;
        }).join('')}
      </div>
    </div>
  ` : '';

  const readyToConfirm = (!needStat || Boolean(app.promoSelectedStat)) && (!needPerk || Boolean(app.promoSelectedPerk));
  body.innerHTML = `
    <div class="promo-reason-box">
      <div class="mono" style="font-size:0.7rem; color:var(--amber); margin-bottom:4px;">OPERASYON ÖDÜLÜ</div>
      <div style="font-size:0.88rem; color:var(--text); line-height:1.45;">${escapeHtml(promo.reason || 'Bölüm sonu terfisi kazandın!')}</div>
    </div>
    ${statSection}
    ${perkSection}
    <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:14px;">
      <button type="button" id="btnCancelPromotion" class="btn-ghost btn-sm">Sonra Seç</button>
      <button type="button" id="btnConfirmPromotion" class="btn-amber" ${readyToConfirm ? '' : 'disabled'}>🎖️ Terfiyi Onayla</button>
    </div>
  `;
}

async function submitPromotionClaim() {
  const me = app.state?.players?.[app.myPlayerId];
  const promo = me?.pendingPromotion;
  if (!promo) return;
  const payload = {
    stat: app.promoSelectedStat || null,
    perkId: app.promoSelectedPerk || null
  };
  if (app.role === 'host') {
    const res = await hostClaimPromotion(app.myPlayerId, payload);
    if (!res.ok) {
      showToast(res.error || 'Terfi uygulanamadı.');
      return;
    }
    audio.playRollResult(20, true);
    closePromotionModal();
    showToast('🎖️ Terfi onaylandı! Yeni gücün aktif.');
  } else if (app.role === 'client') {
    if (sendToHost({ type: 'claim_promotion', ...payload })) {
      audio.playRollResult(20, true);
      closePromotionModal();
      showToast('🎖️ Terfi seçimin gönderildi...');
    }
  } else {
    showToast('Önizleme modunda terfi kaydı kapalı.');
  }
}

// Asks the bridge to roll the d20 for a pending roll. The bridge is the only place dice are rolled.
async function hostResolveRoll(playerId, rollId) {
  const roll = (app.state.pendingRolls || []).find((r) => r.id === rollId);
  if (!roll || roll.resolved || roll.playerId !== playerId) {
    return { ok: false, error: 'Bu zar sana ait değil ya da zaten atıldı.' };
  }
  if (app.rollsInFlight.has(rollId)) return { ok: false, error: 'Bu zar zaten atılıyor.' };
  if (!app.bridgeAvailable) return { ok: false, error: 'Yerel GM köprüsü algılanmadı (Host).' };
  app.rollsInFlight.add(rollId);
  try {
    const res = await bridgeFetch('/api/turn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventType: 'roll_request', rollId, playerId, players: app.state.players })
    });
    const data = await res.json();
    if (!res.ok || !data.ok || !data.roll) {
      return { ok: false, error: data.error || 'Zar köprüde reddedildi.', state: data.state };
    }
    return { ok: true, roll: data.roll, state: data.state };
  } catch (err) {
    return { ok: false, error: 'GM köprüsüne ulaşılamadı: ' + err.message };
  } finally {
    app.rollsInFlight.delete(rollId);
  }
}

function connectHostSSE() {
  if (!app.bridgeAvailable) return;
  if (app.sse) app.sse.close();
  const token = app.hostToken || readHostToken();
  const qs = token ? `?token=${encodeURIComponent(token)}` : '';
  const stream = app.sse = new EventSource(bridgeUrl(`/api/events${qs}`));
  let streamFailed = false;
  let authPromptShown = false;
  stream.addEventListener('open', () => {
    if (app.sse !== stream) return;
    streamFailed = false;
    recordHostDiagnostic('sse_connected');
  });
  stream.addEventListener('error', () => {
    if (app.sse !== stream) return;
    if (!streamFailed) {
      streamFailed = true;
      recordHostDiagnostic('sse_disconnected');
    }
    if (stream.readyState !== EventSource.CLOSED || authPromptShown) return;
    authPromptShown = true;
    setConnBanner('warn', 'GM köprüsüne yeniden bağlanılamadı. Köprü yeniden başladıysa terminaldeki güncel anahtarı kullan.', {
      label: 'Köprüye Bağlan',
      fn: () => {
        const token = window.prompt('Köprü terminalindeki Host Yetki Anahtarını gir.')?.trim();
        if (!token) return;
        app.hostToken = token;
        try { sessionStorage.setItem('yd_host_token', token); } catch { /* ignore */ }
        setConnBanner(null);
        connectHostSSE();
      }
    });
  });
  stream.addEventListener('state_update', (ev) => {
    if (app.sse !== stream) return;
    try {
      const data = JSON.parse(ev.data);
      applyIncomingState(data.state, data.whispersByPlayer || app.whispersByPlayer);
      broadcastStateToPeers();
    } catch (err) {
      recordHostDiagnostic('sse_invalid_event', { errorType: err?.name });
      console.warn('SSE parse error:', err);
    }
  });
}

// ================= CONNECTION STATUS / SESSION =================
// sessionStorage survives a refresh of the SAME tab only, so a reload drops you back into your
// room automatically while a brand-new tab still shows the entry screen.
const SESSION_KEY = 'yd_session';
function saveNetSession(data) {
  try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(data)); } catch { /* ignore */ }
}
function loadNetSession() {
  try { return JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null'); } catch { return null; }
}
function clearNetSession() {
  try { sessionStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
}

// kind: 'warn' (reconnecting) | 'ok' (brief "back online") | null (hide)
function setConnBanner(kind, text = '', action = null) {
  const el = $('connBanner');
  if (!el) return;
  clearTimeout(app.connBannerTimer);
  if (!kind) {
    el.classList.add('hidden');
    return;
  }
  el.className = `conn-banner ${kind}`;
  $('connBannerText').textContent = text;
  const btn = $('connBannerAction');
  if (action) {
    btn.textContent = action.label;
    btn.onclick = action.fn;
    btn.classList.remove('hidden');
  } else {
    btn.onclick = null;
    btn.classList.add('hidden');
  }
  if (kind === 'ok') app.connBannerTimer = setTimeout(() => el.classList.add('hidden'), 3500);
}

// Clients: send to the host, or say plainly that it did not go through.
function sendToHost(msg, { silent = false } = {}) {
  if (safeSend(app.hostConn, msg)) {
    return true;
  }
  if (!silent && app.role === 'client') showToast('Host bağlantısı yok — yeniden bağlanınca tekrar dene.');
  return false;
}

function requestStateSync(force = false) {
  if (app.role !== 'client' || !app.hostConn?.open) return;
  const now = Date.now();
  if (!force && now - (app.lastSyncRequestAt || 0) < 2000) return;
  app.lastSyncRequestAt = now;
  sendToHost({ type: 'sync_request' }, { silent: true });
}

const HOST_PING_MS = 5000;
const HOST_SILENCE_MS = 20000; // no message from the host for this long = dead connection
const HOST_ID_RETRIES = 20; // ~60s to win back our room code after a host refresh
const CLIENT_RETRY_DELAYS = [1000, 2000, 4000, 7000, 10000];
const CLIENT_FIRST_JOIN_TRIES = 3; // a wrong code should not spin forever

async function startHostMode() {
  $('entryStatus').textContent = 'Oda oluşturuluyor...';
  app.role = 'host';
  recordHostDiagnostic('host_start');
  app.playerSecrets = loadHostPlayerSecrets();
  app.roomCode = localStorage.getItem('yd_last_host_code') || generateRoomCode();
  localStorage.setItem('yd_last_host_code', app.roomCode);
  saveNetSession({ role: 'host' });

  if (app.bridgeAvailable) {
    app.hostToken = readHostToken();
    if (!app.hostToken) {
      const entered = window.prompt('Yerel GM köprüsü için Host Yetki Anahtarını gir (köprü terminalinde yazar; terminaldeki #host_token linkiyle tek tıkla da açabilirsin):');
      if (entered && entered.trim()) {
        app.hostToken = entered.trim();
        try { sessionStorage.setItem('yd_host_token', app.hostToken); } catch { /* ignore */ }
      }
    }
    try {
      const res = await bridgeFetch('/api/state?relay=1', { cache: 'no-store' });
      const data = await res.json();
      if (res.status === 401) {
        recordHostDiagnostic('host_auth_rejected');
        try { sessionStorage.removeItem('yd_host_token'); } catch { /* ignore */ }
        app.hostToken = '';
        app.role = null;
        clearNetSession();
        $('entryStatus').textContent = 'Host yetki anahtarı geçersiz veya girilmedi. Köprü terminalindeki Host Yetkili Adresi veya anahtarı kullan.';
        showToast('Host yetki anahtarı doğrulanamadı.');
        return;
      }
      if (!data.state) recordHostDiagnostic('host_state_unavailable');
      app.state = data.state || defaultOfflineState();
      app.whispersByPlayer = data.whispersByPlayer || {};
      app.myWhispers = app.whispersByPlayer[app.myPlayerId] || [];
    } catch (err) {
      recordHostDiagnostic('host_state_unavailable', { errorType: err?.name });
      app.state = defaultOfflineState();
    }
  } else {
    recordHostDiagnostic('host_state_unavailable');
    app.state = defaultOfflineState();
  }

  // Ensure Host's own character slot exists if previously saved
  if (app.state.players?.[app.myPlayerId]) {
    hydrateDraftFromPlayer(app.state.players[app.myPlayerId]);
  } else {
    app.state.players[app.myPlayerId] = buildCharacterObject();
    await hostPersistPlayers();
  }
  connectHostSSE();

  if (typeof window.Peer === 'undefined') {
    recordHostDiagnostic('p2p_signaling_error');
    $('entryStatus').textContent = 'PeerJS yüklenemedi; yerel modda devam ediliyor.';
    enterRoomUI();
    return;
  }

  app.hostIdRetries = 0;
  hostStartPeer(app.roomCode);

  // Heartbeat: keeps clients' watchdogs quiet and heals a lost signaling link
  clearInterval(app.netTimer);
  app.netTimer = setInterval(hostNetTick, HOST_PING_MS);
}

function hostInRoomUI() {
  if ($('lobbyScreen').classList.contains('hidden') && $('gameScreen').classList.contains('hidden')) {
    enterRoomUI();
  }
}

function hostStartPeer(code) {
  const peer = new window.Peer(PEER_PREFIX + code);
  app.peer = peer;

  peer.on('open', () => {
    if (app.peer !== peer) return;
    const firstOpen = !app.hostOnline;
    app.hostOnline = true;
    recordHostDiagnostic('host_ready');
    app.hostIdRetries = 0;
    app.roomCode = code;
    localStorage.setItem('yd_last_host_code', code);
    $('entryStatus').textContent = '';
    hostInRoomUI();
    renderAll();
    if (firstOpen) {
      setConnBanner(null);
      showToast(`Oda açıldı: ${code}`);
    } else {
      setConnBanner('ok', `🔌 Oda ${code} yeniden yayında.`);
    }
  });

  peer.on('connection', (conn) => {
    const isMediaChannel = conn.label === 'yd-media' || conn.metadata?.kind === 'media';
    if (isMediaChannel) {
      conn.on('open', () => {
        const prev = app.clientMediaConns.get(conn.peer);
        if (prev && prev !== conn) {
          try { prev.close(); } catch { /* ignore */ }
        }
        app.clientMediaConns.set(conn.peer, conn);
      });
      const cleanupMedia = () => {
        if (app.clientMediaConns.get(conn.peer) === conn) app.clientMediaConns.delete(conn.peer);
      };
      conn.on('close', cleanupMedia);
      conn.on('error', cleanupMedia);
      return;
    }

    conn.on('open', () => {
      app.clientConns.set(conn.peer, conn);
      recordHostDiagnostic('p2p_open');
      bumpHostStateRev();
      safeSend(conn, { type: 'state_sync', rev: app.stateRev, state: app.state });
    });
    conn.on('data', (msg) => handleClientMessage(conn, msg));
    const cleanupCtrl = (error) => {
      if (app.clientConns.get(conn.peer) === conn) {
        app.clientConns.delete(conn.peer);
        recordHostDiagnostic('p2p_closed', { errorType: error?.type || error?.name });
      }
      const pid = app.peerToPlayer.get(conn.peer);
      app.peerToPlayer.delete(conn.peer);
      if (pid && app.playerToPeer.get(pid) === conn.peer) app.playerToPeer.delete(pid);
      if (pid) hostSetTyping(pid, false);
      app.peerMediaState.delete(conn.peer);
      app.peerMediaReady.delete(conn.peer);
      app.peerPrefs.delete(conn.peer);
      hostMaybeCompleteAudioCue();
      const mediaConn = app.clientMediaConns.get(conn.peer);
      if (mediaConn) {
        app.clientMediaConns.delete(conn.peer);
        try { mediaConn.close(); } catch { /* ignore */ }
      }
    };
    conn.on('close', cleanupCtrl);
    conn.on('error', cleanupCtrl);
  });

  peer.on('disconnected', () => {
    if (app.peer !== peer || peer.destroyed) return;
    recordHostDiagnostic('p2p_signaling_disconnected');
    // Open games keep running over the existing data channels; only new joins wait for this
    setConnBanner('warn', 'Sinyal sunucusuyla bağlantı koptu — yeniden deneniyor. Masadakiler oynamaya devam edebilir.');
  });

  peer.on('error', (err) => {
    if (app.peer !== peer) return;
    recordHostDiagnostic('p2p_signaling_error', { errorType: err?.type });
    if (err.type === 'unavailable-id') {
      // After a refresh the server can hold our old id for a while: wait it out so players
      // that are auto-reconnecting find us again under the SAME code.
      try { peer.destroy(); } catch { /* ignore */ }
      app.hostIdRetries = (app.hostIdRetries || 0) + 1;
      hostInRoomUI();
      $('entryStatus').textContent = '';
      if (app.hostIdRetries <= HOST_ID_RETRIES) {
        setConnBanner('warn', `Oda kodu ${code} geri alınıyor… (deneme ${app.hostIdRetries}/${HOST_ID_RETRIES})`, {
          label: 'Yeni kod al',
          fn: () => hostSwitchToFreshCode()
        });
        clearTimeout(app.hostRetryTimer);
        app.hostRetryTimer = setTimeout(() => {
          app.hostRetryTimer = null;
          if (app.peer === peer) hostStartPeer(code);
        }, 3000);
      } else {
        hostSwitchToFreshCode();
      }
      return;
    }
    if (err.type === 'peer-unavailable') return;
    $('entryStatus').textContent = `Ağ uyarısı (${err.type}) — yerel host aktif.`;
    hostInRoomUI();
  });
}

function hostSwitchToFreshCode() {
  clearTimeout(app.hostRetryTimer);
  app.hostRetryTimer = null;
  try { app.peer?.destroy(); } catch { /* ignore */ }
  const fresh = generateRoomCode();
  app.hostIdRetries = 0;
  app.hostOnline = false;
  showToast(`Eski oda kodu alınamadı — yeni kod: ${fresh}. Oyunculara bu kodu ilet.`);
  hostStartPeer(fresh);
}

function hostNetTick() {
  if (app.role !== 'host') return;
  const pingMsg = {
    type: 'ping',
    rev: app.stateRev,
    phase: app.state?.phase || 'lobby',
    turn: app.state?.turnNumber ?? 0
  };
  for (const conn of app.clientConns.values()) {
    if (conn.open) safeSend(conn, pingMsg);
  }
  const peer = app.peer;
  if (!peer || app.hostRetryTimer) return;
  if (peer.destroyed) {
    if (app.hostOnline) hostStartPeer(app.roomCode);
  } else if (peer.disconnected) {
    try { peer.reconnect(); } catch { /* ignore */ }
  }
}

function startClientMode(rawCode) {
  const code = rawCode.trim().toUpperCase();
  if (!code) {
    $('entryStatus').textContent = 'Lütfen geçerli bir oda kodu gir (ör. DZN-4821).';
    return;
  }
  if (typeof window.Peer === 'undefined') {
    $('entryStatus').textContent = 'PeerJS kütüphanesi yüklenemedi. İnternet bağlantısını kontrol et.';
    return;
  }

  app.role = 'client';
  app.roomCode = code;
  app.joinRejected = false;
  app.everConnected = false;
  app.reconnectAttempt = 0;
  localStorage.setItem('yd_last_join_code', code);
  $('entryStatus').textContent = `${code} odasına bağlanılıyor...`;

  clientConnect();
  clearInterval(app.netTimer);
  app.netTimer = setInterval(clientNetTick, 3000);
}

// Opens (or reuses) our signaling peer, then dials the host.
function clientConnect() {
  if (app.role !== 'client' || app.joinRejected) return;
  const old = app.peer;
  if (old && !old.destroyed && old.open) {
    clientDialHost(old);
    return;
  }
  try { old?.destroy(); } catch { /* ignore */ }
  const peer = new window.Peer();
  app.peer = peer;
  peer.on('open', () => {
    // 'open' fires again after peer.reconnect(); dial only if we are not already talking
    if (app.peer === peer && !app.hostConn) clientDialHost(peer);
  });
  peer.on('error', (err) => {
    if (app.peer !== peer) return;
    if (err.type === 'peer-unavailable') {
      // The host's id is not registered (yet): drop the half-open dial and retry
      if (app.hostConn && !app.hostConn.open) {
        try { app.hostConn.close(); } catch { /* ignore */ }
        app.hostConn = null;
      }
    }
    clientRetry(err.type);
  });
}

function clientOpenMediaChannel(peer) {
  if (!peer || peer.destroyed || app.role !== 'client' || app.joinRejected) return;
  try { app.hostMediaConn?.close(); } catch { /* ignore */ }
  const mConn = peer.connect(PEER_PREFIX + app.roomCode, {
    label: 'yd-media',
    reliable: true,
    metadata: { kind: 'media', playerId: app.myPlayerId }
  });
  app.hostMediaConn = mConn;
  mConn.on('data', (msg) => {
    if (app.hostMediaConn !== mConn) return;
    app.lastHostMsgAt = Date.now();
    handleHostMessage(msg);
  });
  const onMediaClose = () => {
    if (app.hostMediaConn === mConn) app.hostMediaConn = null;
  };
  mConn.on('close', onMediaClose);
  mConn.on('error', onMediaClose);
}

function clientDialHost(peer) {
  if (app.hostConn) return;
  const conn = peer.connect(PEER_PREFIX + app.roomCode, { label: 'yd-control', reliable: true });
  app.hostConn = conn;
  const dialTimer = setTimeout(() => {
    if (app.hostConn === conn && !conn.open) {
      app.hostConn = null;
      try { conn.close(); } catch { /* ignore */ }
      clientRetry('timeout');
    }
  }, 10000);

  conn.on('open', () => {
    clearTimeout(dialTimer);
    if (app.hostConn !== conn) return;
    const isReconnect = app.everConnected;
    app.everConnected = true;
    app.reconnectAttempt = 0;
    app.lastStateRev = 0;
    app.lastHostMsgAt = Date.now();
    app.requestedMedia.clear();
    app.incomingChunks.clear();
    saveNetSession({ role: 'client', code: app.roomCode });
    $('entryStatus').textContent = '';
    safeSend(conn, {
      type: 'hello',
      playerId: app.myPlayerId,
      secret: app.mySecret,
      ttsEnabled: audio.ttsEnabled,
      caps: { feedPatch: 1 }, // this client can merge feed-tail state_sync messages
      character: buildCharacterObject()
    });
    // Open a dedicated media channel so large audio/image chunks NEVER block control packets
    clientOpenMediaChannel(peer);
    if (isReconnect) {
      setConnBanner('ok', '🔌 Host\'a yeniden bağlandın.');
    } else {
      setConnBanner(null);
      enterRoomUI();
      showToast(`Odaya bağlandın: ${app.roomCode}`);
    }
  });

  conn.on('data', (msg) => {
    if (app.hostConn !== conn) return;
    app.lastHostMsgAt = Date.now();
    handleHostMessage(msg);
  });

  const onDrop = () => {
    clearTimeout(dialTimer);
    if (app.hostConn !== conn) return;
    app.hostConn = null;
    try { app.hostMediaConn?.close(); } catch { /* ignore */ }
    app.hostMediaConn = null;
    app.requestedMedia.clear();
    app.incomingChunks.clear();
    if (app.joinRejected) return;
    if (app.rollingNow) {
      finishDiceSpin({ ok: false, error: 'Bağlantı koptu. Zar atıldıysa sonucu bağlanınca görürsün; atılmadıysa tekrar dene.' });
    }
    clientRetry('close');
  };
  conn.on('close', onDrop);
  conn.on('error', onDrop);
}

function clientRetry(reason) {
  if (app.role !== 'client' || app.joinRejected || app.reconnectTimer) return;
  if (app.hostConn?.open) return;
  const attempt = ++app.reconnectAttempt;
  if (!app.everConnected && attempt > CLIENT_FIRST_JOIN_TRIES) {
    // Never got in: most likely a wrong code or the host is not up — stop and say so
    clearInterval(app.netTimer);
    try { app.peer?.destroy(); } catch { /* ignore */ }
    app.peer = null;
    app.hostConn = null;
    app.role = null;
    clearNetSession();
    setConnBanner(null);
    $('entryStatus').textContent = reason === 'peer-unavailable'
      ? `${app.roomCode} odası bulunamadı. Kodu ve Host'un odayı açtığını kontrol et.`
      : `Bağlantı kurulamadı (${reason}). Oda kodunu ve Host'un açık olduğunu kontrol et.`;
    return;
  }
  const delay = CLIENT_RETRY_DELAYS[Math.min(attempt - 1, CLIENT_RETRY_DELAYS.length - 1)];
  if (app.everConnected) {
    setConnBanner('warn', `Host bağlantısı koptu — yeniden bağlanılıyor (deneme ${attempt})…`);
  } else {
    $('entryStatus').textContent = `${app.roomCode} odasına bağlanılıyor… (deneme ${attempt + 1}/${CLIENT_FIRST_JOIN_TRIES + 1})`;
  }
  app.reconnectTimer = setTimeout(() => {
    app.reconnectTimer = null;
    clientConnect();
  }, delay);
}

// Watchdog: a host that vanished without closing (sleep, network switch, crash) goes quiet.
function clientNetTick() {
  if (app.role !== 'client' || app.joinRejected) return;
  const conn = app.hostConn;
  if (conn?.open && Date.now() - (app.lastHostMsgAt || 0) > HOST_SILENCE_MS) {
    app.hostConn = null;
    try { conn.close(); } catch { /* ignore */ }
    clientRetry('silence');
    return;
  }
  // Signaling dropped but the data channel may be fine: just re-register quietly
  const peer = app.peer;
  if (peer && !peer.destroyed && peer.disconnected) {
    try { peer.reconnect(); } catch { /* ignore */ }
  }
}

// A "Hazır" pressed while offline is delivered on the first state we get back from the host
function flushPendingReady() {
  const pending = app.pendingReady;
  if (!pending || app.role !== 'client') return;
  const action = pendingReadyAction(pending, app.state, app.myPlayerId);
  if (action === 'send') {
    if (!sendToHost({ type: 'player_ready', playerId: app.myPlayerId, ready: true, draftAction: pending.draftAction, coverIntent: pending.coverIntent }, { silent: true })) return;
    const me = app.state.players[app.myPlayerId];
    me.ready = true;
    me.draftAction = pending.draftAction;
    showToast('✅ Bağlantı geri geldi: hazır bilgin gönderildi.');
  } else if (action === 'drop') {
    showToast('Tur ilerlediği için bekleyen hazır bilgin gönderilmedi; yeni turda tekrar yaz.');
  }
  app.pendingReady = null;
  renderAll();
}

function handleHostMessage(msg) {
  if (!msg || !msg.type) return;
  if (msg.type === 'state_sync' && msg.state) {
    if (msg.feedPatch) {
      // Routine update carries only the feed tail: merge it into our feed, or ask for a full snapshot
      const merged = app.state ? applyFeedPatch(app.state.feed, msg.feedPatch) : null;
      if (!merged) {
        app.syncStats.patchMisses += 1;
        requestStateSync(); // throttled; the 5 s ping also notices the missed revision
        return;
      }
      app.syncStats.patched += 1;
      msg = { ...msg, state: { ...msg.state, feed: merged } };
    } else {
      app.syncStats.full += 1;
    }
    if (typeof msg.rev === 'number') {
      app.lastStateRev = Math.max(app.lastStateRev || 0, msg.rev);
    }
    if (!app.didInitialHydrate && msg.state.players?.[app.myPlayerId]?.locked) {
      hydrateDraftFromPlayer(msg.state.players[app.myPlayerId]);
    }
    app.didInitialHydrate = true;
    applyIncomingState(msg.state, null);
    flushPendingReady();
  } else if (msg.type === 'ping') {
    // Auto-heal: if host is ahead of our state revision/phase/turn, request a fresh snapshot immediately
    const revBehind = typeof msg.rev === 'number' && msg.rev > (app.lastStateRev || 0);
    const phaseMismatch = msg.phase && app.state && msg.phase !== app.state.phase;
    const turnMismatch = typeof msg.turn === 'number' && app.state && msg.turn !== (app.state.turnNumber ?? 0);
    if (revBehind || phaseMismatch || turnMismatch) {
      requestStateSync();
    }
  } else if (msg.type === 'whispers_sync' && Array.isArray(msg.whispers)) {
    const prevLen = app.myWhispers.length;
    app.myWhispers = msg.whispers;
    if (msg.whispers.length > prevLen) {
      app.unreadWhispers += msg.whispers.length - prevLen;
      audio.playWhisperPing();
      showToast('📡 Yeni gizli fısıltı geldi!');
    }
    renderWhispers();
  } else if (msg.type === 'roll_outcome') {
    finishDiceSpin(msg);
  } else if (msg.type === 'typing_sync' && Array.isArray(msg.typingIds)) {
    app.typingActiveIds = new Set(msg.typingIds.filter((id) => typeof id === 'string'));
    if (app.state) renderSquadAndSheet();
  } else if (msg.type === 'map_ping' && msg.ping?.targetId) {
    if (msg.ping.byId !== app.myPlayerId) applyMapPing(msg.ping);
  } else if (msg.type === 'host_notice' && msg.text) {
    showToast(String(msg.text));
  } else if (msg.type === 'join_rejected') {
    exitToEntryScreen(`Host bağlantıyı reddetti: ${msg.reason || 'bilinmeyen neden'}`);
  } else if (msg.type === 'room_closed') {
    exitToEntryScreen(msg.reason || 'Host odayı kapattı.');
  } else if (msg.type === 'polish_bio_result' && msg.requestId) {
    const resolver = app.pendingBioPolish.get(msg.requestId);
    if (resolver) {
      app.pendingBioPolish.delete(msg.requestId);
      resolver(msg);
    }
  } else if (msg.type === 'audio_cue' && msg.entryId && msg.url) {
    clearTimeout(app.clientCueFallbackTimer);
    app.clientCueFallbackTimer = null;
    const introOpen = $('introOverlay') && !$('introOverlay').classList.contains('hidden');
    if (!audio.ttsEnabled || introOpen || app.playedAudioIds.has(msg.entryId)) return;
    if (isAudioPlayable(msg.url)) {
      app.lateAudioCue = null;
      app.playedAudioIds.add(msg.entryId);
      audio.playNarrationAudio(msg.entryId, resolveMediaUrl(msg.url), msg.filter || 'clean');
    } else {
      // Our last chunk is still landing: play immediately as soon as it completes
      app.lateAudioCue = { entryId: msg.entryId, url: msg.url, filter: msg.filter || 'clean' };
    }
  } else if (msg.type === 'media_error' && msg.key) {
    app.requestedMedia.delete(msg.key);
    app.incomingChunks.delete(msg.key);
    if (app.pendingPlayAudio?.url === msg.key) app.pendingPlayAudio = null;
    renderFeed();
    if ($('recapModal') && !$('recapModal').classList.contains('hidden')) renderRecapModal();
    showToast('Ses dosyası Hosttan alınamadı.');
  } else if (msg.type === 'media_chunk' && msg.key && Number.isInteger(msg.idx) && msg.total > 0) {
    let entry = app.incomingChunks.get(msg.key);
    if (!entry || entry.total !== msg.total) {
      entry = { total: msg.total, mime: msg.mime || '', parts: new Array(msg.total), received: 0 };
      app.incomingChunks.set(msg.key, entry);
    }
    if (entry.parts[msg.idx] === undefined) {
      entry.parts[msg.idx] = msg.data;
      entry.received += 1;
    }
    if (entry.received === entry.total) {
      let resolvedSrc = '';
      if (typeof entry.parts[0] === 'string') {
        resolvedSrc = entry.parts.join('');
      } else {
        const mime = entry.mime || (isAudioMediaKey(msg.key) ? 'audio/wav' : 'application/octet-stream');
        const blob = new Blob(entry.parts, { type: mime });
        resolvedSrc = URL.createObjectURL(blob);
      }
      const prevSrc = app.mediaCache.get(msg.key);
      if (typeof prevSrc === 'string' && prevSrc.startsWith('blob:') && prevSrc !== resolvedSrc) {
        try { URL.revokeObjectURL(prevSrc); } catch { /* ignore */ }
      }
      app.mediaCache.set(msg.key, resolvedSrc);
      app.incomingChunks.delete(msg.key);
      app.requestedMedia.delete(msg.key);
      renderStage();
      renderCodex();
      renderFeed();
      if ($('recapModal') && !$('recapModal').classList.contains('hidden')) renderRecapModal();
      if (app.pendingPlayAudio?.url === msg.key) {
        const pending = app.pendingPlayAudio;
        app.pendingPlayAudio = null;
        app.playedAudioIds.add(pending.id);
        audio.playNarrationAudio(pending.id, resolvedSrc, pending.filter || 'clean');
      } else {
        if (isAudioMediaKey(msg.key)) {
          sendToHost({ type: 'media_ready', key: msg.key }, { silent: true });
        }
        tryAutoPlayLatestNarration();
      }
    }
  }
}

function exitToEntryScreen(statusMessage = '') {
  recordHostDiagnostic('host_closed');
  app.joinRejected = true;
  clearInterval(app.netTimer);
  app.netTimer = null;
  clearTimeout(app.reconnectTimer);
  app.reconnectTimer = null;
  clearTimeout(app.hostRetryTimer);
  app.hostRetryTimer = null;
  try { app.sse?.close(); } catch { /* ignore */ }
  app.sse = null;
  try { app.hostConn?.close(); } catch { /* ignore */ }
  app.hostConn = null;
  try { app.hostMediaConn?.close(); } catch { /* ignore */ }
  app.hostMediaConn = null;
  for (const conn of app.clientConns.values()) {
    try { conn.close(); } catch { /* ignore */ }
  }
  for (const conn of app.clientMediaConns.values()) {
    try { conn.close(); } catch { /* ignore */ }
  }
  app.clientConns.clear();
  app.clientMediaConns.clear();
  app.peerMediaState.clear();
  app.peerMediaReady.clear();
  app.peerPrefs.clear();
  if (app.pendingAudioCue) {
    clearTimeout(app.pendingAudioCue.timer);
    app.pendingAudioCue = null;
  }
  clearTimeout(app.clientCueFallbackTimer);
  app.clientCueFallbackTimer = null;
  app.lateAudioCue = null;
  app.playerToPeer.clear();
  app.peerToPlayer.clear();
  app.requestedMedia.clear();
  app.incomingChunks.clear();
  app.pendingPlayAudio = null;
  app.lastStateRev = 0;
  try { app.peer?.destroy(); } catch { /* ignore */ }
  app.peer = null;
  app.role = null;
  app.turnSubmission = null;
  app.hostOnline = false;
  app.everConnected = false;
  app.didInitialHydrate = false;
  app.roomCode = '';
  clearNetSession();
  setConnBanner(null);
  audio.stopNarration();
  app.playedAudioIds.clear();
  app.playedSfxIds.clear();
  app.seenCodexUnlockIds.clear();
  app.unreadCodex = false;
  if (app.activeMapPing?.timer) clearTimeout(app.activeMapPing.timer);
  app.activeMapPing = null;
  app.unreadMapPing = false;
  app.inspectedPlayerId = null;
  closeTeammateModal();
  for (const t of app.typingPeers.values()) clearTimeout(t);
  app.typingPeers.clear();
  app.typingActiveIds.clear();
  clearTimeout(app.myTypingTimer);
  app.myTypingTimer = null;
  app.givePickerFor = null;
  closePromotionModal();
  closeIntroSequence();
  $('lobbyScreen').classList.add('hidden');
  $('gameScreen').classList.add('hidden');
  $('entryScreen').classList.remove('hidden');
  try { $('entryBgVideo')?.play().catch(() => {}); } catch { /* ignore */ }
  $('entryStatus').textContent = statusMessage;
}

function leaveOrCloseRoom() {
  if (app.role === 'host') {
    const ok = window.confirm('Odayı kapatmak istediğine emin misin? Bağlı tüm oyuncuların bağlantısı kesilecek.');
    if (!ok) return;
    for (const conn of app.clientConns.values()) {
      safeSend(conn, { type: 'room_closed', reason: 'Host odayı kapattı.' });
    }
    try { localStorage.removeItem('yd_last_host_code'); } catch { /* ignore */ }
    setTimeout(() => {
      exitToEntryScreen('Oda kapatıldı. Yeni oda kurabilir veya başka bir odaya katılabilirsin.');
      showToast('🚪 Oda kapatıldı.');
    }, 120);
  } else if (app.role === 'client') {
    exitToEntryScreen('Odadan ayrıldın.');
    showToast('🚪 Odadan ayrıldın.');
  } else {
    exitToEntryScreen('');
  }
}

function startSoloPreview() {
  app.role = 'solo';
  app.roomCode = 'DEMO-01';
  app.state = defaultOfflineState();
  app.state.players[app.myPlayerId] = buildCharacterObject();
  enterRoomUI();
  showToast('Önizleme modu açıldı.');
}

function hydrateDraftFromPlayer(p) {
  if (!p) return;
  const split = splitCharacterName(p.name || '');
  app.draft.firstName = p.firstName || split.firstName || app.draft.firstName;
  app.draft.lastName = p.lastName || split.lastName || app.draft.lastName;
  app.draft.callsign = p.callsign || split.callsign || '';
  app.draft.name = p.name || formatCharacterName(app.draft.firstName, app.draft.lastName, app.draft.callsign);
  app.draft.age = p.age || app.draft.age;
  if (p.generationId) app.draft.generation = p.generationId;
  if (p.archetypeId) app.draft.archetype = p.archetypeId;
  if (p.portrait) app.draft.portrait = p.portrait;
  if (p.alloc && !validateAlloc(p.generationId, p.alloc)) app.draft.alloc = { ...p.alloc };
  app.draft.temperament = p.temperament || '';
  app.draft.bio = p.bio || '';
  app.draft.motive = p.motive || '';
  app.draft.locked = Boolean(p.locked);
}

function applyIncomingState(newState, whispersMap) {
  if (!newState) return;
  const submission = app.turnSubmission;
  if (submission && (newState.turnSubmissions?.[submission.id] || newState.phase !== submission.phase
    || (newState.turnNumber || 0) !== submission.turnNumber
    || (newState.turnSubmissionEpoch ?? null) !== submission.epoch)) {
    app.turnSubmission = null;
  }
  const isFirstSnapshot = !app.state;
  const prevPhase = app.state?.phase;
  const prevFeedLen = app.state?.feed?.length || 0;
  const prevStoryCount = isFirstSnapshot ? 0 : getStoryEntries(app.state).length;
  const prevTacticalTitle = app.state?.tacticalMap?.title || null;
  app.state = newState;
  if (!isFirstSnapshot && newState.tacticalMap && newState.tacticalMap.title !== prevTacticalTitle) {
    app.tacticalCollapsed = null;
  }

  const newStoryCount = getStoryEntries(newState).length;
  if (isFirstSnapshot || app.vnIndex < 0) {
    app.vnIndex = Math.max(0, newStoryCount - 1);
  } else if (newStoryCount > prevStoryCount) {
    // Jump cleanly to the first new narrative/NPC block of the fresh turn so the player reads in order
    app.vnIndex = prevStoryCount;
  } else if (app.vnIndex >= newStoryCount) {
    app.vnIndex = Math.max(0, newStoryCount - 1);
  }
  app.lastStoryCount = newStoryCount;

  if (isFirstSnapshot) {
    for (const e of newState.feed || []) {
      if (e.audioUrl) app.playedAudioIds.add(e.id);
    }
    if (newState.lastSfx?.id) {
      app.playedSfxIds.add(newState.lastSfx.id);
    }
    if (newState.lastCodexUnlock?.id) {
      app.seenCodexUnlockIds.add(newState.lastCodexUnlock.id);
    }
  } else {
    if (newState.lastSfx?.id && newState.lastSfx?.cue && !app.playedSfxIds.has(newState.lastSfx.id)) {
      app.playedSfxIds.add(newState.lastSfx.id);
      audio.playSceneSfx(newState.lastSfx.cue);
    }
    if (newState.lastCodexUnlock?.id && !app.seenCodexUnlockIds.has(newState.lastCodexUnlock.id)) {
      app.seenCodexUnlockIds.add(newState.lastCodexUnlock.id);
      if (app.activeTab !== 'codex') app.unreadCodex = true;
      const names = (newState.lastCodexUnlock.names || []).join(', ');
      showToast(names ? `📁 Dosya güncellendi: ${names}` : '📁 Dosya (Codex) güncellendi!');
    }
  }

  if (newState.phase !== 'playing' && app.typingActiveIds.size > 0) {
    for (const t of app.typingPeers.values()) clearTimeout(t);
    app.typingPeers.clear();
    app.typingActiveIds.clear();
  }

  if (whispersMap && app.role === 'host') {
    app.whispersByPlayer = whispersMap;
    const mine = whispersMap[app.myPlayerId] || [];
    if (mine.length > app.myWhispers.length) {
      app.unreadWhispers += mine.length - app.myWhispers.length;
      audio.playWhisperPing();
      showToast('📡 Yeni gizli fısıltı geldi!');
    }
    app.myWhispers = mine;
  }

  // Auto-transition between lobby and game when campaign starts or resets
  if (newState.phase !== 'lobby' && !$('lobbyScreen').classList.contains('hidden')) {
    showGameScreen();
    if ((newState.turnNumber || 0) <= 1 && !sessionStorage.getItem('yd_intro_played')) {
      openIntroSequence(true);
    }
  } else if (newState.phase === 'lobby' && !$('gameScreen').classList.contains('hidden')) {
    showLobbyScreen();
  }

  // Audio mood & notifications
  if (newState.sector?.ambientMood) {
    audio.setMood(newState.sector.ambientMood);
  }

  const newFeed = newState.feed || [];
  if (newFeed.length > prevFeedLen && prevPhase === 'gm_thinking' && newState.phase !== 'gm_thinking') {
    audio.playTurnNotify();
  }

  // Never let a client stay stuck spinning on a roll that the host already resolved or moved past
  if (app.rollingNow) {
    const myPending = (newState.pendingRolls || []).find((r) => r.id === app.rollingRollId);
    if (myPending?.resolved && myPending.result) {
      finishDiceSpin({ ok: true, roll: myPending.result });
    } else if (newState.phase !== 'awaiting_roll' || !myPending) {
      clearInterval(app.diceSpinTimer);
      clearTimeout(app.diceTimeout);
      app.rollingNow = false;
      app.rollingRollId = null;
    }
  }

  renderAll();
  tryAutoPlayLatestNarration();
}

// ================= SCREEN SWITCHING =================
function enterRoomUI() {
  $('entryScreen').classList.add('hidden');
  try { $('entryBgVideo')?.pause(); } catch { /* ignore */ }
  if (app.state && app.state.phase !== 'lobby') {
    showGameScreen();
  } else {
    showLobbyScreen();
  }
  renderAll();
}

function showLobbyScreen() {
  $('entryScreen').classList.add('hidden');
  $('gameScreen').classList.add('hidden');
  $('lobbyScreen').classList.remove('hidden');
}

function showGameScreen() {
  $('entryScreen').classList.add('hidden');
  $('lobbyScreen').classList.add('hidden');
  $('gameScreen').classList.remove('hidden');
}

// ================= RENDERERS =================
function renderAll() {
  if (!app.state) return;
  renderLobby();
  renderHudTop();
  renderSquadAndSheet();
  renderStage();
  renderInitiative();
  renderClocks();
  renderRollBanner();
  renderFeed();
  renderComposer();
  renderWhispers();
  renderMap();
  renderCodex();
  renderTeammateModal();
}

function renderLobby() {
  $('lobbyRoomBadge').textContent = `ODA: ${app.roomCode}`;
  $('btnEnterGameView').classList.toggle('hidden', app.state.phase === 'lobby' && app.role !== 'solo');
  if ($('btnLeaveRoomLobby')) {
    $('btnLeaveRoomLobby').textContent = app.role === 'host' ? '🚪 Odayı Kapat' : app.role === 'client' ? '🚪 Odadan Ayrıl' : '🚪 Çık';
  }
  if ($('btnLeaveRoomHud')) {
    $('btnLeaveRoomHud').title = app.role === 'host' ? 'Odayı Kapat' : 'Odadan Ayrıl';
  }

  // Form inputs
  if ($('charFirstName') && document.activeElement !== $('charFirstName')) $('charFirstName').value = app.draft.firstName || '';
  if ($('charLastName') && document.activeElement !== $('charLastName')) $('charLastName').value = app.draft.lastName || '';
  if ($('charCallsign') && document.activeElement !== $('charCallsign')) $('charCallsign').value = app.draft.callsign || '';
  if (document.activeElement !== $('charAge')) $('charAge').value = app.draft.age;
  if (document.activeElement !== $('charBio')) $('charBio').value = app.draft.bio;
  if ($('charMotive') && document.activeElement !== $('charMotive')) $('charMotive').value = app.draft.motive || '';

  const curArch = ARCHETYPES.find((a) => a.id === app.draft.archetype) || ARCHETYPES[0];
  if ($('charBio')) {
    $('charBio').placeholder = ARCH_BIO_HINTS[curArch.id] || 'Sınıfınla bağlantılı kısa geçmişin...';
  }
  if ($('charBioArchHint')) {
    $('charBioArchHint').textContent = `(${curArch.label} ile bağlantılı)`;
  }

  const isLocked = app.draft.locked;
  $('charLockBadge').textContent = isLocked ? 'KİLİTLENDİ ✓' : 'DÜZENLENİYOR';
  $('charLockBadge').className = isLocked ? 'badge green' : 'badge amber';
  $('btnLockChar').classList.toggle('hidden', isLocked);
  // A living character's build is frozen once the campaign starts (only the GM can change it)
  const meNow = app.state.players?.[app.myPlayerId];
  const buildEditable = app.state.phase === 'lobby' || app.respawning || !meNow || meNow.alive === false;
  $('btnUnlockChar').classList.toggle('hidden', !isLocked || !buildEditable);
  $('btnRandomizeChar').disabled = isLocked;
  $('lobbyScreen')?.querySelectorAll('.btn-rand-mini').forEach((b) => { b.disabled = isLocked; });
  if ($('charFirstName')) $('charFirstName').disabled = isLocked;
  if ($('charLastName')) $('charLastName').disabled = isLocked;
  if ($('charCallsign')) $('charCallsign').disabled = isLocked;
  $('charAge').disabled = isLocked;
  $('charBio').disabled = isLocked;
  if ($('charMotive')) $('charMotive').disabled = isLocked;

  if ($('temperamentChips')) {
    $('temperamentChips').innerHTML = TEMPERAMENTS.map((t) => `
      <button type="button" class="temp-chip ${app.draft.temperament === t.label ? 'selected' : ''}" data-temp="${escapeHtml(t.label)}" ${isLocked ? 'disabled' : ''}>
        ${t.icon} ${escapeHtml(t.label)}
      </button>
    `).join('');
  }

  // Portrait picker
  const activePortrait = app.draft.portrait || portraitForArchetype(app.draft.archetype);
  $('charPortraitPreview').src = resolveMediaUrl(activePortrait);
  $('portraitStrip').innerHTML = PORTRAIT_PRESETS.map((pt) => `
    <button type="button" class="portrait-opt ${activePortrait === pt.url ? 'selected' : ''}" data-portrait="${pt.url}" title="${escapeHtml(pt.label)}" ${isLocked ? 'disabled' : ''}>
      <img src="${pt.url}" alt="${escapeHtml(pt.label)}" />
    </button>
  `).join('');

  // Generation cards
  $('genCards').innerHTML = GENERATIONS.map((g) => `
    <div class="choice-card ${app.draft.generation === g.id ? 'selected' : ''}" data-gen="${g.id}">
      <div class="c-title">${escapeHtml(g.label)}</div>
      <div class="c-sub">${escapeHtml(g.desc)}</div>
      <div class="c-bonus">${escapeHtml(g.bonusText)}</div>
    </div>
  `).join('');

  // Archetype cards
  $('archCards').innerHTML = ARCHETYPES.map((a) => {
    const profKeys = ARCHETYPE_PROFICIENCIES[a.id] || [];
    const profText = profKeys.length
      ? `Basit + ${profKeys.map((k) => WEAPON_PROFICIENCIES[k] || k).join(', ')}`
      : 'Yalnızca Basit Silahlar';
    return `
    <div class="choice-card ${app.draft.archetype === a.id ? 'selected' : ''}" data-arch="${a.id}">
      <div class="c-title">${escapeHtml(a.label)}</div>
      <div class="c-sub">${escapeHtml(a.desc)}</div>
      <div class="c-bonus">${escapeHtml(a.gearText)}</div>
      ${a.hqWeaponText ? `<div class="c-hq">🏛️ HQ Cephaneliği: ${escapeHtml(a.hqWeaponText)}</div>` : ''}
      <div class="c-prof">🎖️ Yeterlilik: ${escapeHtml(profText)}</div>
    </div>
  `;
  }).join('');

  // Stats builder
  const spent = Object.values(app.draft.alloc).reduce((acc, v) => acc + v, 0);
  const left = MAX_FREE_POINTS - spent;
  $('statPointsLeft').textContent = `KALAN PUAN: ${left}`;
  const computed = computeStats(app.draft.generation, app.draft.alloc);

  $('statsBuilder').innerHTML = STATS_META.map((s) => {
    const val = computed[s.key];
    return `
      <div class="stat-box" title="${escapeHtml(s.title || '')}">
        <div class="s-label">${s.label}</div>
        <div class="s-val">${val >= 0 ? '+' : ''}${val}</div>
        <div class="stat-btns">
          <button data-stat-dec="${s.key}" ${isLocked || app.draft.alloc[s.key] <= -1 ? 'disabled' : ''}>−</button>
          <button data-stat-inc="${s.key}" ${isLocked || left <= 0 || val >= 4 ? 'disabled' : ''}>+</button>
        </div>
      </div>
    `;
  }).join('');

  // Connected roster
  const players = Object.values(app.state.players || {});
  const lockedCount = players.filter((p) => p.locked).length;
  $('lobbyCountBadge').textContent = `${lockedCount}/${players.length} KİLİTLİ`;
  $('lobbyRosterList').innerHTML = players.length === 0
    ? '<div class="mono" style="font-size:0.78rem; color:var(--text-dim);">Henüz bağlı oyuncu yok.</div>'
    : players.map((p) => {
      const pUrl = resolveMediaUrl(p.portrait || portraitForArchetype(p.archetypeId));
      return `
      <div class="roster-card ${p.locked ? 'locked' : ''}">
        <div style="display:flex; align-items:center; gap:10px; min-width:0;">
          <img class="avatar-sm" src="${escapeHtml(pUrl)}" alt="" />
          <div style="min-width:0;">
            <div style="font-weight:700; font-size:0.88rem;">
              ${escapeHtml(p.name)} ${p.id === app.myPlayerId ? '<span class="badge cyan">SEN</span>' : ''}
            </div>
            <div style="font-size:0.74rem; color:var(--text-dim);">
              ${escapeHtml(p.archetype)} · ${escapeHtml(p.generation)} (${p.age}) · HP ${p.maxHp}${p.temperament ? ` · ${escapeHtml(p.temperament)}` : ''}
            </div>
          </div>
        </div>
        <span class="badge ${p.locked ? 'green' : 'amber'}">${p.locked ? 'HAZIR ✓' : 'SEÇİYOR...'}</span>
      </div>
    `;
    }).join('');

  // Host launch button
  const canStart = app.role === 'host' || app.role === 'solo';
  $('btnStartCampaign').classList.toggle('hidden', !canStart);
  $('waitingHostNote').classList.toggle('hidden', canStart);
  $('btnSavesLobby')?.classList.toggle('hidden', !(app.role === 'host' && app.bridgeAvailable));
  $('btnDiagnosticsLobby')?.classList.toggle('hidden', app.role !== 'host');
}

function renderHudTop() {
  const sec = app.state.sector || {};
  $('hudSectorName').textContent = sec.name || 'Sektör 04';
  $('hudSectorSub').textContent = `${sec.region || ''} · ${sec.timeOfDay || ''}`;
  $('hudTurnBadge').textContent = `TUR #${app.state.turnNumber || 0}`;
  $('btnHudRoomCopy').textContent = app.roomCode || '---';
  $('btnSavesHud')?.classList.toggle('hidden', !(app.role === 'host' && app.bridgeAvailable));
  $('btnDiagnosticsHud')?.classList.toggle('hidden', app.role !== 'host');

  const lvl = Math.max(1, Math.min(5, Number(sec.threatLevel || 1)));
  $('threatLabel').textContent = sec.threatLabel || 'GÖZETİM';
  const cls = lvl >= 4 ? 'on-high' : lvl >= 3 ? 'on-mid' : 'on-low';
  $('threatPips').innerHTML = [1, 2, 3, 4, 5]
    .map((n) => `<span class="threat-pip ${n <= lvl ? cls : ''}"></span>`)
    .join('');
}

function renderSquadAndSheet() {
  const players = Object.values(app.state.players || {});
  const alivePlayers = players.filter((p) => p.alive !== false);
  const activePlayers = alivePlayers.filter((p) => !p.afk);
  const afkCount = alivePlayers.length - activePlayers.length;
  const readyCount = activePlayers.filter((p) => p.ready).length;
  $('readyCounterBadge').textContent = `${readyCount}/${activePlayers.length} HAZIR${afkCount ? ` · ${afkCount} AFK` : ''}`;

  const coverMap = { open: 'Açıkta', half: 'Yarım siper', full: 'Tam siper' };
  const coverShort = { open: 'Açık', half: 'Yarım', full: 'Tam' };

  $('hudSquadList').innerHTML = players.map((p) => {
    const hpPct = Math.round(((p.hp ?? 10) / (p.maxHp || 12)) * 100);
    const hpCls = hpPct >= 65 ? 'fill-hp-high' : hpPct >= 35 ? 'fill-hp-mid' : 'fill-hp-low';
    const maxS = maxStressOf(p);
    const stPct = Math.min(100, Math.round(((p.stress ?? 0) / maxS) * 100));
    const stCls = (p.stress ?? 0) >= 8 ? 'fill-stress-high' : 'fill-stress';
    const tier = stressTierInfo(p.stress, p);
    const tierBadge = tier ? ` <span class="stress-tier ${tier.cls}" title="${escapeHtml(tier.tip)}">${tier.label}</span>` : '';
    const effects = (p.statusEffects || []).map((e) => `<span class="badge red">${escapeHtml(e)}</span>`).join(' ');
    const pUrl = resolveMediaUrl(p.portrait || portraitForArchetype(p.archetypeId));
    const afkBtn = (app.role === 'host' && p.alive !== false)
      ? `<button type="button" class="btn-afk-mini" data-toggle-afk="${escapeHtml(p.id)}" title="${p.afk ? 'Oyuncuyu tekrar aktif yap' : 'Masadan kalkan oyuncuyu AFK işaretle (hazır kilidini bekletmez)'}">${p.afk ? '▶ Dön' : '⏸ AFK'}</button>`
      : '';
    const inspectBtn = `<button type="button" class="btn-inspect-mini" data-inspect-player="${escapeHtml(p.id)}" title="Karakter detayını ve 5 slotluk teçhizatını incele">🎒</button>`;
    return `
      <div class="squad-member ${p.id === app.myPlayerId ? 'is-me' : ''} ${p.hp <= 0 ? 'is-dying' : ''} ${p.afk ? 'is-afk' : ''}">
        <div style="display:flex; gap:9px; align-items:flex-start;">
          <img class="avatar-squad" src="${escapeHtml(pUrl)}" alt="" />
          <div style="flex:1; min-width:0;">
            <div class="sm-head">
              <span class="sm-name">${escapeHtml(p.name)}</span>
              <div style="display:flex; gap:4px; align-items:center; flex-wrap:wrap; justify-content:flex-end;">
                <span class="badge" title="${escapeHtml(COVER_EFFECT[p.cover] || COVER_EFFECT.open)}">🛡️ ${coverMap[p.cover] || 'Açıkta'}${p.coverIntent ? ` → ${coverShort[p.coverIntent]}` : ''}</span>
                ${p.pendingUse ? '<span class="badge cyan" title="Bu tur bir eşya kullanacak">🎒</span>' : ''}
                ${p.pendingPromotion ? '<span class="badge amber" title="Bölüm sonu terfisi hazır!">🎖️</span>' : ''}
                ${(app.state.phase === 'playing' && !p.ready && !p.afk && p.alive !== false && app.typingActiveIds.has(p.id)) ? '<span class="badge typing-badge">✍️ Yazıyor...</span>' : ''}
                ${p.afk ? '<span class="badge amber">⏸ AFK</span>' : (p.ready ? '<span class="badge green">HAZIR ✓</span>' : '')}
                ${inspectBtn}
                ${afkBtn}
              </div>
            </div>
            <div class="bars-row">
              <div>
                <div class="mini-bar-label"><span>HP</span><span>${p.hp}/${p.maxHp}</span></div>
                <div class="mini-bar"><div class="mini-bar-fill ${hpCls}" style="width:${hpPct}%"></div></div>
              </div>
              <div>
                <div class="mini-bar-label"><span>STRES${tierBadge}</span><span>${p.stress ?? 0}/${maxS}</span></div>
                <div class="mini-bar"><div class="mini-bar-fill ${stCls}" style="width:${stPct}%"></div></div>
              </div>
            </div>
            ${p.alive === false ? '<div class="badge red" style="margin-top:4px;">💀 ÖLDÜ (KIA)</div>' : p.hp <= 0 ? `<div class="badge red" style="margin-top:4px;">⚠ CAN ÇEKİŞİYOR (${p.dyingTurns || bleedOutTurnsOf(p)} TUR)</div>` : ''}
            ${effects ? `<div style="display:flex; flex-wrap:wrap; gap:4px; margin-top:4px;">${effects}</div>` : ''}
          </div>
        </div>
      </div>
    `;
  }).join('');

  const me = app.state.players?.[app.myPlayerId];
  if (!me) return;
  // Cover is read-only: updated dynamically by the GM/bridge based on player actions
  const myCover = me.cover || 'open';
  const coverBadgeCls = myCover === 'full' ? 'green' : myCover === 'half' ? 'cyan' : '';
  const sceneNote = app.state.scene?.coverNote ? `<span class="cover-scene">${escapeHtml(app.state.scene.coverNote)}</span>` : '';
  $('coverInfo').innerHTML = `
    <span style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
      <span>🛡️ SİPER DURUMU</span>
      <span class="badge ${coverBadgeCls}" title="${escapeHtml(COVER_EFFECT[myCover] || '')}">${COVER_LABEL[myCover]}</span>
    </span>
    ${sceneNote}
  `;

  $('myStatsRow').innerHTML = STATS_META.map((s) => {
    const val = me.stats?.[s.key] ?? 0;
    return `<div class="my-stat-chip" title="${escapeHtml(s.title || '')}"><span class="k">${s.label}</span><span class="v">${val >= 0 ? '+' : ''}${val}</span></div>`;
  }).join('');

  const perksRow = $('myPerksRow');
  if (perksRow) {
    const myPerks = (me.perks || []).map((id) => PERKS_BY_ID[id]).filter(Boolean);
    perksRow.classList.toggle('hidden', myPerks.length === 0);
    perksRow.innerHTML = myPerks.map((pk) => `<span class="perk-chip" title="${escapeHtml(pk.desc)}">${pk.icon} ${escapeHtml(pk.name)}</span>`).join('');
  }

  const promoWrap = $('promoAlertWrap');
  if (promoWrap) {
    const hasPromo = Boolean(me.pendingPromotion && me.alive !== false);
    promoWrap.classList.toggle('hidden', !hasPromo);
    promoWrap.innerHTML = hasPromo
      ? `<button type="button" id="btnOpenPromotion" class="promo-cta-btn">🎖️ TERFİ HAZIR — +1 Stat &amp; Uzmanlık Seç</button>`
      : '';
  }

  const canAct = me.alive !== false && (me.hp ?? 1) > 0;
  const canGive = canAct && app.state.phase === 'playing';
  const teammates = Object.values(app.state.players || {}).filter((p) => p.id !== me.id && p.alive !== false && (p.hp ?? 1) > 0);
  const pending = me.pendingUse || null;
  const nameOf = (id) => (id === me.id ? 'Kendim' : app.state.players?.[id]?.name || '?');
  const renderInvItemCard = (item, slotTag = '') => {
    let badge = '';
    const wTier = weaponTierOf(item);
    let tierBadge = '';
    if (wTier === 'expert') {
      const okProf = isProficientWithWeapon(me, item);
      tierBadge = okProf
        ? '<span class="badge cyan" title="Uzman silah — yeterliliğin var">★ UZMAN ✓</span>'
        : '<span class="badge red" title="Uzman silah — yeterliliğin yok! Kullanırken Dezavantaj (2d20↓) alırsın">⚠ UZMAN (YETERSİZ)</span>';
    } else if (wTier === 'simple') {
      tierBadge = '<span class="badge" title="Basit silah — herkes cezasız kullanabilir">BASİT</span>';
    }
    if (typeof item.ammo === 'number') {
      const low = item.ammo <= 4;
      badge = `<span class="badge ${low ? 'red' : 'amber'}">${item.ammo}${item.maxAmmo ? '/' + item.maxAmmo : ''} MERMİ</span>`;
    } else if (typeof item.uses === 'number') {
      badge = `<span class="badge cyan">${item.uses} KULLANIM</span>`;
    }
    const badgesHtml = [tierBadge, badge].filter(Boolean).join(' ');
    const rule = itemRule(item);
    const ruleText = describeRule(item);
    const id = escapeHtml(item.id);
    const usableNow = isUsable(item) && canAct;
    const giveableNow = canGive && teammates.length > 0 && pending?.itemId !== item.id;
    let actionRow = '';

    if (usableNow && pending?.itemId === item.id) {
      actionRow = `<div class="inv-use queued">✓ Bu tur kullanılacak → <strong>${escapeHtml(nameOf(pending.targetId))}</strong>
        <button type="button" class="inv-use-btn" data-use-cancel="1">İptal</button></div>`;
    } else if (usableNow && app.usePickerFor === item.id) {
      const targets = rule.target === 'any'
        ? Object.values(app.state.players || {}).filter((p) => p.alive !== false && ((p.hp ?? 1) > 0 || rule.revive))
        : [me];
      actionRow = `<div class="inv-use">Hedef:
        ${targets.map((p) => `<button type="button" class="inv-use-btn target" data-use-item="${id}" data-use-target="${escapeHtml(p.id)}">${escapeHtml(nameOf(p.id))}${(p.hp ?? 1) <= 0 ? ' ⚠' : ''}</button>`).join('')}
        <button type="button" class="inv-use-btn ghost" data-use-close="1">Vazgeç</button></div>`;
    } else if (giveableNow && app.givePickerFor === item.id) {
      actionRow = `<div class="inv-use">Kime ver:
        ${teammates.map((p) => `<button type="button" class="inv-use-btn target" data-give-item="${id}" data-give-target="${escapeHtml(p.id)}">${escapeHtml(p.name)}</button>`).join('')}
        <button type="button" class="inv-use-btn ghost" data-give-close="1">Vazgeç</button></div>`;
    } else if (usableNow || giveableNow) {
      const useIcon = item.type === 'med' ? '🩹' : '⚡';
      actionRow = `<div class="inv-use">
        ${usableNow ? `<button type="button" class="inv-use-btn" data-use-open="${id}">${useIcon} Kullan</button>` : ''}
        ${giveableNow ? `<button type="button" class="inv-use-btn inv-give-btn" data-give-open="${id}" title="Bu eşyayı takım arkadaşına ver">🤝 Ver</button>` : ''}
      </div>`;
    }
    return `
      <div class="inv-item" data-inv-name="${escapeHtml(item.name)}" data-inv-type="${escapeHtml(item.type || '')}" title="Aksiyona eklemek için tıkla">
        ${slotTag ? `<div class="inv-slot-tag">${slotTag}</div>` : ''}
        <div class="inv-head">
          <span>${escapeHtml(item.name)}</span>
          <div style="display:flex; gap:4px; align-items:center; flex-wrap:wrap;">${badgesHtml}</div>
        </div>
        ${item.desc ? `<div class="inv-desc">${escapeHtml(item.desc)}</div>` : ''}
        ${ruleText ? `<div class="inv-rule">⚙ ${escapeHtml(ruleText)}</div>` : ''}
        ${actionRow}
      </div>
    `;
  };

  const renderEmptySlot = (slotTag, hint) => `
    <div class="inv-slot-empty">
      <span class="inv-slot-tag">${slotTag}</span>
      <span class="inv-slot-hint">${escapeHtml(hint)}</span>
    </div>
  `;

  const slots = assignLoadoutSlots(me.inventory || []);
  const sections = [
    slots.primary ? renderInvItemCard(slots.primary, '1 · ANA SİLAH') : renderEmptySlot('1 · ANA SİLAH', 'Boş — Herhangi bir silah takılabilir'),
    slots.sidearm ? renderInvItemCard(slots.sidearm, '2 · YAN SİLAH') : renderEmptySlot('2 · YAN SİLAH', 'Boş — Tabanca veya küçük yakın dövüş'),
    ...slots.equipment.map((eq, i) => (
      eq ? renderInvItemCard(eq, `${i + 3} · EKİPMAN`) : renderEmptySlot(`${i + 3} · EKİPMAN`, 'Boş ekipman slotu')
    ))
  ];
  if (slots.armor.length) {
    sections.push(`<div class="inv-subhead">🛡️ GİYİLEN ZIRH</div>`, ...slots.armor.map((it) => renderInvItemCard(it)));
  }
  if (slots.intel.length) {
    sections.push(`<div class="inv-subhead">📄 BELGELER &amp; İSTİHBARAT</div>`, ...slots.intel.map((it) => renderInvItemCard(it)));
  }
  if (slots.overflow.length) {
    sections.push(`<div class="inv-subhead warn">⚠ FAZLA YÜK (SLOT DIŞI)</div>`, ...slots.overflow.map((it) => renderInvItemCard(it)));
  }
  $('myInventoryList').innerHTML = sections.join('');
}

function renderStage() {
  const sc = app.state.scene || {};
  $('stageTitle').textContent = sc.title || 'Sektör 04';
  $('stageSubtitle').textContent = sc.subtitle || '';
  $('stageCard').className = `stage-card vn-stage atmo-${sc.atmosphere || 'rain'}`;
  $('stageMediaPending')?.classList.toggle('hidden', !sc.mediaPending);

  const resolved = resolveMediaUrl(sc.mediaUrl || 'assets/scene_opening_convoy.jpg');
  const isVideo = sc.mediaType === 'video' || /\.(mp4|webm)(\?|$)/i.test(resolved);

  if (isVideo) {
    $('stageImage').classList.add('hidden');
    $('stageVideo').classList.remove('hidden');
    $('btnStageMute').classList.remove('hidden');
    $('btnStagePlayPause').classList.remove('hidden');
    if (app.lastMediaUrl !== resolved) {
      $('stageVideo').src = resolved;
      audio.applyVideoVolumes();
      $('stageVideo').play().catch(() => {});
      $('btnStagePlayPause').textContent = '⏸️';
      app.lastMediaUrl = resolved;
    }
  } else {
    $('stageVideo').classList.add('hidden');
    $('btnStageMute').classList.add('hidden');
    $('btnStagePlayPause').classList.add('hidden');
    try { $('stageVideo').pause(); } catch { /* ignore */ }
    $('stageImage').classList.remove('hidden');
    if (app.lastMediaUrl !== resolved) {
      $('stageImage').style.opacity = '0.2';
      $('stageImage').src = resolved;
      $('stageImage').onload = () => { $('stageImage').style.opacity = '1'; };
      app.lastMediaUrl = resolved;
    }
  }
}

// Segmented pie for a progress/danger clock
function clockSvg(clock) {
  const n = clock.segments;
  const r = 20;
  const c = 22;
  const wedges = [];
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2 - Math.PI / 2;
    const a1 = ((i + 1) / n) * Math.PI * 2 - Math.PI / 2;
    const x0 = c + r * Math.cos(a0);
    const y0 = c + r * Math.sin(a0);
    const x1 = c + r * Math.cos(a1);
    const y1 = c + r * Math.sin(a1);
    const large = a1 - a0 > Math.PI ? 1 : 0;
    wedges.push(`<path class="clock-seg ${i < clock.filled ? 'on' : ''}" d="M${c},${c} L${x0.toFixed(2)},${y0.toFixed(2)} A${r},${r} 0 ${large} 1 ${x1.toFixed(2)},${y1.toFixed(2)} Z" />`);
  }
  return `<svg class="clock-pie" viewBox="0 0 44 44" aria-hidden="true">${wedges.join('')}</svg>`;
}

function renderInitiative() {
  const strip = $('initiativeStrip');
  if (!strip) return;
  const combat = app.state?.combat;
  const order = combat?.active && Array.isArray(combat.order) ? combat.order : [];
  strip.classList.toggle('hidden', order.length === 0);
  if (!order.length) return;
  strip.innerHTML = `
    <span class="init-label mono">⚡ İNİSİYATİF · R#${combat.round || 1}</span>
    <div class="init-pills">
      ${order.map((a, idx) => {
        const isMe = a.id === app.myPlayerId;
        const tbTip = a.tiebreaks?.length ? ` · Beraberlik bozma: ${a.tiebreaks.join(', ')}` : '';
        const tip = `d20(${a.natural}) ${a.agi >= 0 ? '+' : ''}${a.agi} ÇEVİKLİK = ${a.total}${tbTip}`;
        return `<span class="init-pill ${a.side === 'enemy' ? 'enemy' : 'ally'} ${isMe ? 'is-me' : ''}" title="${escapeHtml(tip)}">
          <span class="init-rank">${idx + 1}</span>
          <span class="init-name">${escapeHtml(a.name)}</span>
          <span class="init-val mono">${a.total}${a.tiebreaks?.length ? '*' : ''}</span>
        </span>`;
      }).join('')}
    </div>
  `;
}

function renderClocks() {
  const strip = $('clockStrip');
  if (!strip) return;
  const clocks = app.state.clocks || [];
  strip.classList.toggle('hidden', clocks.length === 0);
  strip.innerHTML = clocks.map((cl) => {
    const full = cl.filled >= cl.segments;
    const kindLabel = cl.kind === 'progress' ? 'HEDEF' : 'TEHLİKE';
    return `
      <div class="clock-card ${cl.kind} ${full ? 'full' : ''}" title="${escapeHtml(cl.desc || cl.label)}">
        ${clockSvg(cl)}
        <div style="min-width:0;">
          <div class="clock-kind">${kindLabel}${full ? (cl.kind === 'progress' ? ' · TAMAM' : ' · DOLDU') : ''}</div>
          <div class="clock-label">${escapeHtml(cl.label)}</div>
          <div class="clock-count">${cl.filled}/${cl.segments}</div>
        </div>
      </div>
    `;
  }).join('');
}

function renderRollBanner() {
  if (app.rollingNow) return; // keep the live dice animation on screen until it lands
  const pending = (app.state.pendingRolls || []).filter((r) => !r.resolved);
  const banner = $('rollBanner');
  if (pending.length === 0) {
    banner.classList.add('hidden');
    return;
  }
  banner.classList.remove('hidden');

  const myRoll = pending.find((r) => r.playerId === app.myPlayerId);
  const me = app.state.players?.[app.myPlayerId];

  if (myRoll) {
    const isBreaking = myRoll.kind === 'breaking';
    const statBonus = me?.stats?.[myRoll.stat] ?? 0;
    const perkBonus = (myRoll.stat === 'wil' && hasPerk(me, 'iron_nerves')) ? 1 : 0;
    const penalty = isBreaking ? 0 : stressPenalty(me?.stress, myRoll.stat, me);
    const coverMod = coverRollMod(me?.cover, myRoll, me);
    const bonus = statBonus + perkBonus + penalty + coverMod;
    const sign = (n) => (n >= 0 ? '+' : '') + n;
    const adv = rollAdvantage(myRoll, me, app.state.squadEffects);
    const tagNames = (myRoll.tags || []).map((t) => ROLL_TAGS[t] || t);
    const weapon = myRoll.weaponId ? (me?.inventory || []).find((i) => i.id === myRoll.weaponId) : null;
    const cost = myRoll.ammoCost ?? 1;
    const empty = weapon && typeof weapon.ammo === 'number' && weapon.ammo < cost;
    const kindTag = myRoll.defense ? ' · 🛡️ SAVUNMA' : '';
    const headerText = isBreaking
      ? `💥 KIRILMA ANI · ZORLUK ${myRoll.dc}`
      : myRoll.contested
        ? '⚖️ İKNA ÇEKİŞMESİ · EN YÜKSEK KAZANIR (EŞİTLİKTE TEKRAR ZAR)'
        : `🎲 GM ZAR İSTEĞİ · ZORLUK ${myRoll.dc}`;
    const linked = !myRoll.contested && (myRoll.clockOnFail || myRoll.clockOnSuccess)
      ? (app.state.clocks || []).find((c) => c.id === (myRoll.clockOnFail || myRoll.clockOnSuccess))
      : null;
    const metaChips = [
      `${escapeHtml(myRoll.statLabel)} ${sign(statBonus)}`,
      perkBonus ? `<span style="color:#86efac;">🧠 Çelik Sinirler +${perkBonus}</span>` : '',
      penalty ? `<span style="color:#fca5a5;">Stres ${penalty}</span>` : '',
      coverMod ? `<span style="color:${coverMod > 0 ? '#86efac' : '#fca5a5'};">${COVER_LABEL[me?.cover] || ''} ${sign(coverMod)}</span>` : '',
      adv.mode ? `<span style="color:${adv.mode === 'advantage' ? '#86efac' : '#fca5a5'};">${adv.mode === 'advantage' ? '🎯 Avantaj' : '⛔ Dezavantaj'} (${escapeHtml(adv.sources.join(', '))})</span>` : (tagNames.length ? `Etiket: ${escapeHtml(tagNames.join(', '))}` : ''),
      weapon && typeof weapon.ammo === 'number' ? `<span style="color:${empty ? '#fca5a5' : 'var(--text-dim)'};">🔫 ${escapeHtml(weapon.name)} ${weapon.ammo}${empty ? ' (BOŞ)' : `→${weapon.ammo - cost}`}</span>` : '',
      linked ? `⏱️ ${myRoll.clockOnFail ? 'Hata' : 'Başarı'}→${escapeHtml(linked.label)} +${myRoll.clockTicks || 1}` : '',
      myRoll.coverOnSuccess ? `🛡️ Başarı→${COVER_LABEL[myRoll.coverOnSuccess]}` : ''
    ].filter(Boolean).join(' · ');
    const diceLabel = adv.mode ? `2d20${adv.mode === 'advantage' ? '↑' : '↓'}` : '1d20';
    const rollBtnText = empty ? '🔫 BOŞ TETİK' : `🎲 ZARI AT (${diceLabel} ${sign(bonus)})`;
    banner.classList.toggle('breaking', isBreaking);
    banner.innerHTML = `
      <div class="roll-banner-main">
        <div id="liveDiceBox" class="dice-box">d20</div>
        <div class="roll-banner-info">
          <div class="roll-banner-top">
            <span class="mono" style="font-size:0.7rem; color:var(--amber); font-weight:700;">${headerText}${kindTag}</span>
            <span class="roll-banner-reason">${escapeHtml(myRoll.reason)}</span>
          </div>
          <div class="mono roll-banner-meta">${metaChips}</div>
        </div>
      </div>
      <button id="btnRollNow" class="btn-amber btn-sm" ${app.rollingNow ? 'disabled' : ''}>${rollBtnText}</button>
    `;
    $('btnRollNow').onclick = () => requestDiceRoll(myRoll);
  } else {
    banner.classList.remove('breaking');
    const names = pending.map((r) => `${r.playerName} (${r.statLabel})`).join(', ');
    // The host can roll for someone who stepped away — the bridge still rolls, so it stays fair
    const hostButtons = app.role === 'host'
      ? `<div class="roll-for-others">${pending.map((r) => `
          <button type="button" class="btn-ghost btn-sm" data-roll-for="${escapeHtml(r.id)}" data-roll-player="${escapeHtml(r.playerId)}" title="Oyuncu masada değilse zarını köprü onun yerine atar">🎲 ${escapeHtml(r.playerName)} yerine at</button>
        `).join('')}</div>`
      : '';
    banner.innerHTML = `
      <div class="mono" style="font-size:0.82rem; color:var(--amber);">
        🎲 ZAR BEKLENİYOR: <strong>${escapeHtml(names)}</strong>
      </div>
      ${hostButtons}
    `;
    banner.querySelectorAll('[data-roll-for]').forEach((btn) => {
      btn.onclick = () => hostRollFor(btn.dataset.rollPlayer, btn.dataset.rollFor, btn);
    });
  }
}

async function hostRollFor(playerId, rollId, btn) {
  if (app.role !== 'host') return;
  if (btn) btn.disabled = true;
  const { state, ...outcome } = await hostResolveRoll(playerId, rollId);
  if (!outcome.ok) {
    showToast(outcome.error || 'Zar atılamadı.');
    if (btn) btn.disabled = false;
  } else {
    const r = outcome.roll;
    showToast(`🎲 ${r.playerName} yerine atıldı: ${r.outOfAmmo ? 'şarjör boş' : `${r.natural} → ${r.total}`}`);
  }
  if (state) {
    applyIncomingState(state, app.whispersByPlayer);
    broadcastStateToPeers();
  }
}

// Dice are never rolled in a player's browser: the client asks the host, the host asks the
// local GM bridge (crypto RNG + stats from the host's state), and the result comes back here
// only to land the animation.
function requestDiceRoll(rollReq) {
  if (app.rollingNow) return;
  app.rollingRollId = rollReq.id;
  startDiceSpin();

  if (app.role === 'host') {
    hostResolveRoll(app.myPlayerId, rollReq.id).then(({ state, ...outcome }) => {
      finishDiceSpin(outcome);
      if (state) {
        applyIncomingState(state, app.whispersByPlayer);
        broadcastStateToPeers();
      }
    });
  } else if (app.role === 'client' && app.hostConn?.open) {
    sendToHost({ type: 'roll_request', rollId: rollReq.id });
  } else if (app.role === 'solo') {
    // Offline preview only: nothing is at stake, roll locally
    const me = app.state.players?.[app.myPlayerId];
    const d20 = () => 1 + Math.floor(Math.random() * 20);
    const adv = rollAdvantage(rollReq, me, app.state.squadEffects);
    const dice = adv.mode ? [d20(), d20()] : [d20()];
    const natural = adv.mode === 'advantage' ? Math.max(...dice) : Math.min(...dice);
    const bonus = me?.stats?.[rollReq.stat] ?? 0;
    const penalty = rollReq.kind === 'breaking' ? 0 : stressPenalty(me?.stress, rollReq.stat);
    const coverMod = coverRollMod(me?.cover, rollReq);
    const total = natural + bonus + penalty + coverMod;
    const success = rollReq.contested ? true : natural === 20 ? true : natural === 1 ? false : total >= rollReq.dc;
    const result = { natural, dice, advantageMode: adv.mode, bonus, stressPenalty: penalty, coverMod, total, success, contested: rollReq.contested, dc: rollReq.dc };
    const target = app.state.pendingRolls.find((r) => r.id === rollReq.id);
    if (target) { target.resolved = true; target.result = result; }
    setTimeout(() => finishDiceSpin({ ok: true, roll: result }), 500);
  } else {
    finishDiceSpin({ ok: false, error: 'Host bağlantısı yok — zar atılamadı.' });
  }
}

function startDiceSpin() {
  app.rollingNow = true;
  audio.playDiceRoll();
  const box = $('liveDiceBox');
  if (box) box.classList.add('rolling');
  const btn = $('btnRollNow');
  if (btn) btn.disabled = true;
  clearInterval(app.diceSpinTimer);
  app.diceSpinTimer = setInterval(() => {
    const b = $('liveDiceBox');
    if (b) b.textContent = String(1 + Math.floor(Math.random() * 20));
  }, 65);
  clearTimeout(app.diceTimeout);
  app.diceTimeout = setTimeout(() => {
    requestStateSync(true);
    finishDiceSpin({ ok: false, error: 'Hosttan zar sonucu gelmedi, durum yenileniyor…' });
  }, 12000);
}

function finishDiceSpin(outcome) {
  if (!app.rollingNow) return;
  clearInterval(app.diceSpinTimer);
  clearTimeout(app.diceTimeout);
  const box = $('liveDiceBox');
  if (box) box.classList.remove('rolling');

  if (!outcome?.ok || !outcome.roll) {
    if (box) box.textContent = 'd20';
    app.rollingNow = false;
    app.rollingRollId = null;
    showToast(outcome?.error || 'Zar atılamadı.');
    renderRollBanner();
    return;
  }

  const r = outcome.roll;
  if (r.outOfAmmo) {
    if (box) box.textContent = '∅';
    audio.playRollResult(1, false);
    showToast(`🔫 Şarjör boş — ${r.ammo?.name || 'silah'} ateş almadı.`);
  } else {
    if (box) box.textContent = String(r.natural);
    audio.playRollResult(r.natural, r.success);
    const diceText = r.advantageMode && r.dice?.length === 2
      ? `2d20${r.advantageMode === 'advantage' ? '↑' : '↓'} (${r.dice.join(', ')}) → ${r.natural}`
      : `${r.natural}`;
    const math = `${diceText} ${r.bonus >= 0 ? '+' : ''}${r.bonus}${r.stressPenalty ? ` ${r.stressPenalty} stres` : ''}${r.coverMod ? ` ${r.coverMod > 0 ? '+' : ''}${r.coverMod} siper` : ''} = ${r.total}`;
    showToast(r.breakEffect
      ? `💥 ${math} → ${r.breakEffect}`
      : r.contested
        ? `🎲 ${math}`
        : `🎲 ${math} (Zorluk ${r.dc}) → ${r.success ? 'BAŞARILI' : 'BAŞARISIZ'}`);
  }
  setTimeout(() => {
    app.rollingNow = false;
    app.rollingRollId = null;
    renderRollBanner();
  }, 1200);
}

// ================= VISUAL NOVEL READER, NPC POPUPS & BIO POLISH =================
const NPC_GENERIC_TITLES = new Set(['komutan', 'subay', 'chairman', 'asayiş', 'doktor', 'sürücü', 'lider', 'memur', 'ajan', 'teğmen', 'yüzbaşı', 'başkan']);

function normalizeTr(str) {
  return String(str || '').toLocaleLowerCase('tr-TR');
}

function getNpcLookupTokens() {
  const npcs = app.state?.codex?.npcs || [];
  const entries = [];
  for (const npc of npcs) {
    if (!npc?.id || !npc?.name) continue;
    const full = npc.name.trim();
    const tokens = new Set([full]);
    const words = full.split(/[\s()"'—–-]+/).filter(Boolean);
    for (const w of words) {
      if (w.length >= 4 && !NPC_GENERIC_TITLES.has(normalizeTr(w))) {
        tokens.add(w);
      }
    }
    for (const tok of tokens) {
      entries.push({ token: tok, npc });
    }
  }
  entries.sort((a, b) => b.token.length - a.token.length);
  return entries;
}

function findCodexNpcBySpeaker(speaker) {
  const sp = normalizeTr(speaker);
  if (!sp) return null;
  for (const { token, npc } of getNpcLookupTokens()) {
    if (sp.includes(normalizeTr(token))) return npc;
  }
  return null;
}

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function linkifyNpcNames(rawText) {
  const text = String(rawText ?? '');
  const tokens = getNpcLookupTokens();
  if (!text || tokens.length === 0) return escapeHtml(text);

  const byNorm = new Map();
  const patterns = [];
  for (const { token, npc } of tokens) {
    const key = normalizeTr(token);
    if (!byNorm.has(key)) {
      byNorm.set(key, npc);
      patterns.push(escapeRegex(token));
    }
  }
  if (!patterns.length) return escapeHtml(text);

  const re = new RegExp(`(?<![\\p{L}\\p{N}_])(${patterns.join('|')})(?![\\p{L}\\p{N}_])`, 'giu');
  let out = '';
  let lastIdx = 0;
  for (const m of text.matchAll(re)) {
    const start = m.index;
    const matched = m[0];
    const npc = byNorm.get(normalizeTr(matched));
    out += escapeHtml(text.slice(lastIdx, start));
    if (npc) {
      out += `<button type="button" class="npc-link" data-npc-id="${escapeHtml(npc.id)}" title="${escapeHtml(npc.name)} dosyasını aç">${escapeHtml(matched)}</button>`;
    } else {
      out += escapeHtml(matched);
    }
    lastIdx = start + matched.length;
  }
  out += escapeHtml(text.slice(lastIdx));
  return out;
}

function renderNpcFactsHtml(npc) {
  const facts = Array.isArray(npc?.facts) ? npc.facts : [];
  const unknownSlots = Math.max(0, Math.min(6, Number(npc?.unknownSlots || 0)));
  if (facts.length === 0 && unknownSlots === 0) return '';
  const curTurn = app.state?.turnNumber || 0;

  const factsHtml = facts.map((f) => {
    const isFresh = !f.public && curTurn > 0 && Number(f.turn || 0) === curTurn;
    const tagHtml = f.public
      ? '<span class="npc-fact-tag pub">🌐 BİLİNEN</span>'
      : isFresh
        ? `<span class="npc-fact-tag fresh">🆕 YENİ · T#${f.turn}</span>`
        : `<span class="npc-fact-tag unlocked">🔓 KEŞFEDİLDİ${f.turn ? ` · T#${f.turn}` : ''}</span>`;
    return `
      <div class="npc-fact-item ${f.public ? 'is-public' : 'is-unlocked'} ${isFresh ? 'is-fresh' : ''}">
        <div class="npc-fact-head">
          ${f.label ? `<strong>${escapeHtml(f.label)}</strong>` : '<strong>Geçmiş Kaydı</strong>'}
          ${tagHtml}
        </div>
        <div class="npc-fact-text">${escapeHtml(f.text || '')}</div>
      </div>
    `;
  }).join('');

  const redactedHtml = Array.from({ length: unknownSlots }, () => `
    <div class="npc-fact-redacted" title="Bu kişi hakkında oyunda henüz öğrenilmemiş geçmiş detayları bulunuyor.">
      <span>🔒</span>
      <span class="redacted-bar" aria-hidden="true">████████████</span>
      <span class="mono">Henüz öğrenilmedi</span>
    </div>
  `).join('');

  return `
    <div class="npc-dossier-section">
      <div class="mono npc-dossier-label">GEÇMİŞ &amp; İSTİHBARAT KAYITLARI</div>
      ${factsHtml}
      ${redactedHtml}
    </div>
  `;
}

function openNpcModal(npcId) {
  const npc = (app.state?.codex?.npcs || []).find((n) => n.id === npcId);
  if (!npc) return;
  const body = $('npcModalBody');
  const titleEl = $('npcModalTitle');
  if (!body) return;
  if (titleEl) titleEl.textContent = `👤 ${npc.name}`;
  const portraitUrl = npc.portrait ? resolveMediaUrl(npc.portrait) : '';
  body.innerHTML = `
    <div class="npc-modal-hero">
      ${portraitUrl ? `<img class="npc-modal-portrait" src="${escapeHtml(portraitUrl)}" alt="${escapeHtml(npc.name)}" />` : ''}
      <div style="flex:1; min-width:0;">
        <div style="font-size:1.05rem; font-weight:700; color:var(--text);">${escapeHtml(npc.name)}</div>
        <div class="mono" style="font-size:0.74rem; color:var(--cyan); margin:4px 0 8px;">${escapeHtml(npc.role || 'Bilinmeyen Rol')}</div>
        ${npc.status ? `<span class="badge amber">${escapeHtml(npc.status)}</span>` : ''}
      </div>
    </div>
    <div class="npc-modal-notes">${escapeHtml(npc.notes || 'Bu kişi hakkında henüz ek saha notu yok.')}</div>
    ${renderNpcFactsHtml(npc)}
    ${npc.broadcastVideo ? `<div style="margin-top:12px;"><button type="button" class="btn-amber btn-sm" data-play-video="${escapeHtml(npc.broadcastVideo)}">📺 Propaganda Yayınını İzle</button></div>` : ''}
  `;
  $('npcModal')?.classList.remove('hidden');
}

function closeNpcModal() {
  $('npcModal')?.classList.add('hidden');
}

function openLogModal() {
  const modal = $('logModal');
  if (!modal) return;
  modal.classList.remove('hidden');
  renderFeed();
  const list = $('feedList');
  if (list) list.scrollTop = list.scrollHeight;
}

function closeLogModal() {
  $('logModal')?.classList.add('hidden');
}

function getStoryEntries(state = app.state) {
  const feed = state?.feed || [];
  const story = feed.filter((e) => e && (e.type === 'narration' || e.type === 'npc' || e.type === 'broadcast'));
  return story.length ? story : feed;
}

function stepVn(delta) {
  const entries = getStoryEntries();
  if (!entries.length) return;
  const cur = app.vnIndex < 0 ? entries.length - 1 : app.vnIndex;
  const next = Math.max(0, Math.min(entries.length - 1, cur + delta));
  if (next !== app.vnIndex) {
    app.vnIndex = next;
    renderVnDialogue();
  }
}

function jumpVnLatest() {
  const entries = getStoryEntries();
  if (!entries.length) return;
  app.vnIndex = entries.length - 1;
  renderVnDialogue();
}

function buildAudioButtonHtml(entry) {
  if (!entry?.audioUrl) return '';
  const playing = audio.narrationId === entry.id;
  const playable = isAudioPlayable(entry.audioUrl);
  const loading = !playable && (app.requestedMedia.has(entry.audioUrl) || app.incomingChunks.has(entry.audioUrl));
  const idleLabel = entry.audioFilter === 'radio' ? '📻 Telsiz' : entry.audioFilter === 'broadcast' ? '📢 Yayın' : '▶ Dinle';
  return playable
    ? `<button type="button" class="feed-audio-btn${playing ? ' playing' : ''}" data-play-audio="${escapeHtml(entry.id)}" title="Sesli anlatımı oynat / durdur">${playing ? '⏹ Durdur' : idleLabel}</button>`
    : loading
      ? `<button type="button" class="feed-audio-btn" disabled title="Ses indiriliyor...">⏳ İndiriliyor...</button>`
      : `<button type="button" class="feed-audio-btn" data-play-audio="${escapeHtml(entry.id)}" title="Hosttan sesi indir ve dinle">📥 Dinle</button>`;
}

function findTurnAudioEntry(entry) {
  if (!entry) return null;
  if (entry.audioUrl) return entry;
  const feed = app.state?.feed || [];
  const sameTurn = feed.filter((e) => e.turn === entry.turn && e.audioUrl);
  return sameTurn.length ? sameTurn[sameTurn.length - 1] : null;
}

function renderVnDialogue() {
  const box = $('vnDialogueBox');
  if (!box || !app.state) return;
  const entries = getStoryEntries();
  if (!entries.length) {
    $('vnSpeaker').textContent = 'SAHNE';
    $('vnText').textContent = 'Operasyon kaydı bekleniyor...';
    $('vnCounter').textContent = '0/0';
    return;
  }

  const idx = app.vnIndex < 0 ? entries.length - 1 : Math.max(0, Math.min(entries.length - 1, app.vnIndex));
  app.vnIndex = idx;
  const entry = entries[idx];
  const remaining = entries.length - 1 - idx;

  box.className = `vn-dialogue-box type-${entry.type || 'narration'}`;

  // Portrait: prefer entry.portrait, else matched codex NPC portrait
  const matchedNpc = findCodexNpcBySpeaker(entry.speaker);
  const rawPortrait = entry.portrait || (entry.type !== 'narration' ? matchedNpc?.portrait : '');
  const portraitEl = $('vnPortrait');
  if (portraitEl) {
    if (rawPortrait) {
      portraitEl.src = resolveMediaUrl(rawPortrait);
      portraitEl.classList.remove('hidden');
      portraitEl.dataset.npcId = matchedNpc?.id || '';
      portraitEl.style.cursor = matchedNpc ? 'pointer' : '';
    } else {
      portraitEl.classList.add('hidden');
      portraitEl.removeAttribute('src');
      delete portraitEl.dataset.npcId;
    }
  }

  const speakerEl = $('vnSpeaker');
  if (speakerEl) {
    const spLabel = entry.speaker || 'GM';
    speakerEl.innerHTML = matchedNpc
      ? `<button type="button" class="npc-link npc-link-speaker" data-npc-id="${escapeHtml(matchedNpc.id)}" title="${escapeHtml(matchedNpc.name)} dosyasını aç">${escapeHtml(spLabel)}</button>`
      : escapeHtml(spLabel);
  }

  const turnTag = $('vnTurnTag');
  if (turnTag) {
    turnTag.textContent = typeof entry.turn === 'number' && entry.turn > 0 ? `TUR #${entry.turn}` : '';
  }

  const audioSlot = $('vnAudioSlot');
  if (audioSlot) {
    const audioAnchor = findTurnAudioEntry(entry);
    audioSlot.innerHTML = audioAnchor ? buildAudioButtonHtml(audioAnchor) : '';
  }

  $('vnCounter').textContent = `${idx + 1}/${entries.length}`;
  $('btnVnPrev').disabled = idx <= 0;
  $('btnVnNext').disabled = remaining <= 0;
  $('btnVnLatest')?.classList.toggle('hidden', remaining <= 1);

  const textEl = $('vnText');
  textEl.innerHTML = linkifyNpcNames(entry.text || '');
  textEl.scrollTop = 0;

  const hintEl = $('vnClickHint');
  if (hintEl) {
    hintEl.classList.toggle('hidden', remaining <= 0);
    if (remaining > 0) {
      hintEl.textContent = remaining === 1 ? 'Devam için tıkla ▸' : `Devam için tıkla ▸ (+${remaining})`;
    }
  }

  // Slim multiplayer summary strip: show latest 2 dice/action/system events from current turn
  const stripEl = $('vnRecentStrip');
  if (stripEl) {
    const curTurn = app.state.turnNumber || 0;
    const recentMeta = (app.state.feed || [])
      .filter((e) => (e.type === 'roll' || e.type === 'action' || e.type === 'system') && (e.turn || 0) >= curTurn)
      .slice(-2);
    if (recentMeta.length) {
      stripEl.innerHTML = recentMeta.map((m) => {
        const icon = m.type === 'roll' ? '🎲' : m.type === 'action' ? '▸' : '⚙';
        const body = m.type === 'action'
          ? String(m.text || '').replace(/\s*\[Tarz:[^\]\n]*\]/u, '').replace(/\s*\n?💬\s*/u, ' 💬 ')
          : (m.text || '');
        const brief = `${m.speaker ? `${m.speaker}: ` : ''}${body}`;
        return `<span class="vn-recent-pill type-${escapeHtml(m.type)}" title="${escapeHtml(brief)}">${icon} ${escapeHtml(brief.length > 74 ? brief.slice(0, 72) + '…' : brief)}</span>`;
      }).join('');
    } else {
      stripEl.innerHTML = '';
    }
  }

  const logBtn = $('btnOpenLog');
  if (logBtn) {
    const total = (app.state.feed || []).length;
    logBtn.textContent = total > 0 ? `📜 Log (${total})` : '📜 Log';
  }
}

async function hostPolishBio(draft) {
  if (app.bridgeAvailable) {
    try {
      const res = await fetch(bridgeUrl('/api/polish-bio'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft)
      });
      return await res.json();
    } catch (err) {
      return { ok: false, error: 'Köprüye ulaşılamadı: ' + err.message };
    }
  }
  // Offline / solo preview fallback
  const raw = String(draft?.bio || '').trim().replace(/[.!?]+$/, '');
  if (!raw) return { ok: false, error: 'Önce birkaç kelime yaz.' };
  const name = String(draft?.name || '').trim() || 'Bu direnişçi';
  return {
    ok: true,
    bio: `${raw}. ${name}, Sektör 04'ün yağmurlu ara sokaklarında ve Solberg'in dev propaganda ekranlarının gölgesinde boyun eğmeyi reddedip direnişe katıldı.`,
    source: 'offline'
  };
}

function requestBioPolish(draft) {
  if (app.role === 'host' || app.role === 'solo' || !app.role) {
    return hostPolishBio(draft);
  }
  if (!app.hostConn?.open) {
    return Promise.resolve({ ok: false, error: 'Host bağlantısı yok.' });
  }
  const requestId = `bp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      app.pendingBioPolish.delete(requestId);
      resolve({ ok: false, error: 'Host yanıt vermedi, tekrar dene.' });
    }, 15000);
    app.pendingBioPolish.set(requestId, (msg) => {
      clearTimeout(timer);
      resolve(msg);
    });
    safeSend(app.hostConn, { type: 'polish_bio_request', requestId, draft });
  });
}

function renderFeed() {
  const feed = app.state.feed || [];
  const phaseLabels = {
    lobby: 'LOBİ',
    playing: 'OYUNCU TURU',
    awaiting_roll: '🎲 ZAR BEKLENİYOR',
    gm_thinking: '📡 GM İŞLİYOR...'
  };
  const badge = $('feedPhaseBadge');
  if (badge) {
    badge.textContent = phaseLabels[app.state.phase] || 'AKTİF';
    badge.className = `badge phase-pill ${
      app.state.phase === 'gm_thinking' ? 'cyan is-thinking'
        : app.state.phase === 'awaiting_roll' ? 'amber'
          : 'cyan'
    }`;
  }

  renderVnDialogue();

  const container = $('feedList');
  if (!container) return;
  const shouldScroll = container.scrollHeight - container.scrollTop - container.clientHeight < 90;

  let lastTurn = null;
  container.innerHTML = feed.map((e) => {
    const matchedNpc = findCodexNpcBySpeaker(e.speaker);
    const portraitUrl = e.portrait ? resolveMediaUrl(e.portrait) : '';
    const turnSep = (typeof e.turn === 'number' && e.turn > 0 && e.turn !== lastTurn)
      ? `<div class="feed-turn-sep">TUR #${e.turn}</div>`
      : '';
    if (typeof e.turn === 'number' && e.turn > 0) lastTurn = e.turn;
    const audioBtnHtml = buildAudioButtonHtml(e);
    const speakerHtml = matchedNpc
      ? `<button type="button" class="npc-link npc-link-speaker" data-npc-id="${escapeHtml(matchedNpc.id)}">${escapeHtml(e.speaker || 'GM')}</button>`
      : escapeHtml(e.speaker || 'GM');
    return `
      ${turnSep}
      <div class="feed-entry type-${escapeHtml(e.type || 'narration')}">
        <div class="feed-head">
          ${portraitUrl ? `<img class="feed-portrait" src="${escapeHtml(portraitUrl)}" alt="" />` : ''}
          <span class="feed-speaker">${speakerHtml}</span>
          ${audioBtnHtml}
          ${typeof e.turn === 'number' && e.turn > 0 ? `<span class="mono" style="font-size:0.65rem; color:var(--text-muted); margin-left:auto;">T#${e.turn}</span>` : ''}
        </div>
        <div style="white-space:pre-line;">${e.type === 'action' ? formatActionHtml(e.text) : linkifyNpcNames(e.text)}</div>
      </div>
    `;
  }).join('');

  const newestId = feed.length ? feed[feed.length - 1].id : null;
  if (shouldScroll || newestId !== app.lastFeedId) {
    container.scrollTop = container.scrollHeight;
    app.lastFeedId = newestId;
  }
}

// ================= HAMLE KUTUSU: TARZ & REPLİK =================
// Tarz ve replik düz metne işlenir (P2P protokolü değişmez); köprü bunları GM için ayrıştırır.
const ACTION_STYLE_LABELS = { 'dikkatli': '🎯 Dikkatli', 'hızlı': '⚡ Hızlı', 'sessiz': '🤫 Sessiz', 'gösterişli': '🔥 Gösterişli', 'kurnaz': '🦊 Kurnaz' };

function selectedActionStyle() {
  return document.querySelector('#styleChips .quick-chip[aria-pressed="true"]')?.dataset.style || '';
}

function setActionStyle(style) {
  document.querySelectorAll('#styleChips .quick-chip').forEach((chip) => {
    chip.setAttribute('aria-pressed', String(Boolean(style) && chip.dataset.style === style));
  });
}

function composeActionText() {
  const base = ($('actionInput')?.value || '').trim();
  if (!base) return '';
  const style = selectedActionStyle();
  const speech = ($('speechInput')?.value || '').trim().replace(/["“”]/g, "'");
  return `${base}${style ? ` [Tarz: ${style}]` : ''}${speech ? `\n💬 "${speech}"` : ''}`.slice(0, 1200);
}

// Hamle taslağı tarayıcıda saklanır: kopma, yenileme ya da yeniden bağlanmada kaybolmaz
function saveComposerDraft() {
  if (!app.myPlayerId || !app.state) return;
  try {
    localStorage.setItem(draftStorageKey(app.myPlayerId), JSON.stringify({
      turn: app.state.turnNumber ?? 0,
      text: $('actionInput')?.value || '',
      speech: $('speechInput')?.value || '',
      style: selectedActionStyle(),
      savedAt: Date.now()
    }));
  } catch { /* storage full / private mode */ }
}

function loadComposerDraft(turnNumber) {
  try {
    return draftForTurn(JSON.parse(localStorage.getItem(draftStorageKey(app.myPlayerId)) || 'null'), turnNumber);
  } catch {
    return null;
  }
}

function updateComposerNudge() {
  const hint = $('composerHint');
  if (!hint) return;
  const text = ($('actionInput')?.value || '').trim();
  const short = text.length > 0 && text.length < 18 && !selectedActionStyle() && !($('speechInput')?.value || '').trim();
  hint.classList.toggle('composer-hint-nudge', short);
  hint.textContent = short
    ? '💡 Nasıl ve neden yaptığını, ya da bir tarz/replik eklersen GM çok daha iyi yazar.'
    : 'Herkes "Hazır" dediğinde tur otomatik olarak Antigravity GM\'e iletilir.';
}

// Feed'deki hamle kaydında tarz etiketini rozet, repliği ayrı satır olarak göster
function formatActionHtml(rawText) {
  const text = String(rawText ?? '');
  const styleMatch = text.match(/\[Tarz:\s*([^\]\n]{1,24})\]/u);
  const speechMatch = text.match(/💬\s*["“]([^"”\n]{1,200})["”]/u);
  const main = text.replace(/\s*\[Tarz:\s*[^\]\n]{1,24}\]/u, '').replace(/\n?💬\s*["“][^"”\n]{1,200}["”]/u, '').trim();
  const style = styleMatch ? styleMatch[1].trim().toLocaleLowerCase('tr') : '';
  return `${linkifyNpcNames(main)}${style ? `<span class="action-style-badge">${escapeHtml(ACTION_STYLE_LABELS[style] || style)}</span>` : ''}`
    + `${speechMatch ? `<span class="action-speech">💬 “${escapeHtml(speechMatch[1].trim())}”</span>` : ''}`;
}

function renderComposer() {
  const me = app.state.players?.[app.myPlayerId];
  const isDead = me?.alive === false;
  $('deadBanner').classList.toggle('hidden', !isDead);
  $('aliveComposerWrap').classList.toggle('hidden', isDead);
  if (isDead) return;

  const disabled = app.state.phase === 'gm_thinking' || app.state.phase === 'awaiting_roll';
  const isReady = Boolean(me?.ready);

  $('actionInput').disabled = disabled || isReady;
  if ($('speechInput')) $('speechInput').disabled = disabled || isReady;
  document.querySelectorAll('#styleChips .quick-chip').forEach((chip) => { chip.disabled = disabled || isReady; });
  if (!isReady && me && !me.draftAction && app.state.phase === 'playing' && $('actionInput').dataset.lastTurn !== String(app.state.turnNumber)) {
    // New turn (or a fresh page): restore this turn's saved draft if there is one, otherwise start clean
    const saved = loadComposerDraft(app.state.turnNumber ?? 0);
    $('actionInput').value = saved?.text || '';
    if ($('speechInput')) $('speechInput').value = saved?.speech || '';
    setActionStyle(saved?.style || '');
    updateComposerNudge();
    $('actionInput').dataset.lastTurn = String(app.state.turnNumber);
    if (saved) showToast('📝 Yarım kalan hamlen geri yüklendi.');
  }

  const btn = $('btnToggleReady');
  btn.disabled = disabled;
  if (isReady) {
    btn.textContent = '↺ Hazırı Geri Al';
    btn.className = 'btn-danger';
  } else {
    btn.textContent = '✓ Hazır / Kilitle';
    btn.className = 'btn-primary';
  }

  $('btnForceSubmitTurn').classList.toggle('hidden', app.role !== 'host' || app.state.phase !== 'playing');
}

function renderWhispers() {
  $('whisperDot').classList.toggle('hidden', app.unreadWhispers === 0 || app.activeTab === 'whispers');

  // Populate P2P whisper target dropdown
  const sel = $('whisperTargetSelect');
  const prevTarget = sel.value;
  const others = Object.values(app.state?.players || {}).filter((p) => p.id !== app.myPlayerId);
  if (others.length === 0) {
    sel.innerHTML = '<option value="">Fısıldamak için başka oyuncu yok</option>';
    sel.disabled = true;
    $('whisperInput').disabled = true;
    $('btnSendWhisper').disabled = true;
  } else {
    sel.disabled = false;
    $('whisperInput').disabled = false;
    $('btnSendWhisper').disabled = false;
    sel.innerHTML = others.map((p) => `<option value="${escapeHtml(p.id)}">Kime: ${escapeHtml(p.name)}</option>`).join('');
    if (others.some((p) => p.id === prevTarget)) sel.value = prevTarget;
  }

  const list = app.myWhispers || [];
  if (list.length === 0) {
    $('whisperList').innerHTML = `
      <div class="mono" style="font-size:0.78rem; color:var(--text-dim); padding:10px; text-align:center;">
        Henüz gizli bir GM gözlemi veya oyuncu fısıltısı yok.
      </div>
    `;
    return;
  }
  const maxTurn = list.reduce((m, w) => Math.max(m, Number(w.turn || 0)), 0);
  $('whisperList').innerHTML = [...list].reverse().map((w, idx) => {
    const isFresh = idx === 0 && w.kind !== 'p2p_sent' && (Number(w.turn || 0) >= maxTurn) && maxTurn >= (app.state?.turnNumber || 0) - 1;
    const kindCls = w.kind === 'p2p' ? 'is-p2p' : w.kind === 'p2p_sent' ? 'is-p2p-sent' : '';
    return `
      <div class="whisper-card ${kindCls} ${isFresh ? 'is-fresh' : 'is-old'}">
        <div class="whisper-from" style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
          <span>${w.kind ? '' : '📡 '}${escapeHtml(w.from || 'GİZLİ KANAL')} · T#${w.turn ?? 0}</span>
          ${isFresh ? '<span class="badge amber">YENİ</span>' : ''}
        </div>
        <div style="white-space:pre-line;">${escapeHtml(w.text)}</div>
      </div>
    `;
  }).join('');
}

function localNodePos(n) {
  const x = Math.max(8, Math.min(92, Number(n.x ?? 50)));
  const y = 7 + (Math.max(0, Math.min(100, Number(n.y ?? 50))) * 0.52);
  return { x, y };
}

function buildLocalMapSvgContent(m, selectedId, large = false) {
  const nodes = m.nodes || [];
  const edges = m.edges || [];
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));

  const backdropSvg = `
    <image href="assets/map_sector04.jpg" x="0" y="0" width="100" height="66" preserveAspectRatio="xMidYMid slice" opacity="0.88" />
    <rect x="0" y="0" width="100" height="66" fill="rgba(4,9,16,0.22)" />
    <g stroke="rgba(56,189,248,0.12)" stroke-width="0.22">
      <line x1="0" y1="16.5" x2="100" y2="16.5" />
      <line x1="0" y1="33" x2="100" y2="33" />
      <line x1="0" y1="49.5" x2="100" y2="49.5" />
      <line x1="25" y1="0" x2="25" y2="66" />
      <line x1="50" y1="0" x2="50" y2="66" />
      <line x1="75" y1="0" x2="75" y2="66" />
    </g>
  `;

  const linesSvg = edges.map(([a, b]) => {
    const na = byId[a];
    const nb = byId[b];
    if (!na || !nb) return '';
    const pa = localNodePos(na);
    const pb = localNodePos(nb);
    const dashed = na.status === 'unknown' || nb.status === 'unknown' || na.status === 'rumor' || nb.status === 'rumor';
    return `
      <line x1="${pa.x.toFixed(1)}" y1="${pa.y.toFixed(1)}" x2="${pb.x.toFixed(1)}" y2="${pb.y.toFixed(1)}" stroke="rgba(4,8,14,0.85)" stroke-width="${large ? '1.8' : '2.0'}" stroke-linecap="round" />
      <line x1="${pa.x.toFixed(1)}" y1="${pa.y.toFixed(1)}" x2="${pb.x.toFixed(1)}" y2="${pb.y.toFixed(1)}" stroke="${dashed ? 'rgba(148,163,184,0.55)' : 'rgba(56,189,248,0.85)'}" stroke-width="${large ? '0.85' : '1.0'}" ${dashed ? 'stroke-dasharray="2.2 1.8"' : ''} stroke-linecap="round" />
    `;
  }).join('');

  const colorFor = (n) => {
    if (n.status === 'current') return '#f59e0b';
    if (n.type === 'danger') return '#ef4444';
    if (n.type === 'objective' || n.status === 'rumor') return '#38bdf8';
    if (n.status === 'visited' || n.type === 'safe') return '#22c55e';
    return '#94a3b8';
  };

  const fontSize = large ? 2.45 : 2.9;
  const rMain = large ? 2.1 : 2.5;
  const activePing = app.activeMapPing?.mode === 'local' ? app.activeMapPing : null;
  const nodesSvg = nodes.map((n) => {
    const col = colorFor(n);
    const p = localNodePos(n);
    const isSel = n.id === selectedId;
    const isCur = n.status === 'current';
    const isPinged = activePing?.targetId === n.id;
    const label = String(n.label || n.id);
    const pillW = Math.min(44, Math.max(14, label.length * (fontSize * 0.62) + 3.2));
    const pillH = fontSize + 2.0;
    const lx = Math.max(pillW / 2 + 1.5, Math.min(100 - pillW / 2 - 1.5, p.x));
    const ly = p.y > 54 ? p.y - rMain - pillH - 1.2 : p.y + rMain + 1.4;
    const pingTag = isPinged ? `📍 ${String(activePing.byName || '').split(/\s+/)[0].slice(0, 12)}` : '';
    const pingW = Math.min(34, Math.max(14, pingTag.length * (fontSize * 0.58) + 3.5));
    const pingY = Math.max(2, p.y - rMain - (fontSize + 3.2));
    return `
      <g class="map-node" data-node="${escapeHtml(n.id)}" data-node-label="${escapeHtml(label)}" style="cursor:pointer;">
        ${isCur ? `<circle class="map-pulse-ring" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(rMain + 2.4).toFixed(1)}" fill="none" stroke="${col}" stroke-width="0.65" />` : ''}
        ${isPinged ? `<circle class="map-ping-ring" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(rMain + 3.4).toFixed(1)}" fill="rgba(56,189,248,0.18)" stroke="#38bdf8" stroke-width="0.95" />` : ''}
        ${n.type === 'danger' ? `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(rMain + 3.8).toFixed(1)}" fill="rgba(239,68,68,0.14)" stroke="rgba(239,68,68,0.4)" stroke-width="0.35" stroke-dasharray="1.4 1.2" />` : ''}
        ${isSel ? `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(rMain + 1.4).toFixed(1)}" fill="none" stroke="#ffffff" stroke-width="0.55" />` : ''}
        <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${rMain}" fill="${col}" stroke="#04080e" stroke-width="0.7" />
        ${isPinged ? `<rect x="${(lx - pingW / 2).toFixed(1)}" y="${pingY.toFixed(1)}" width="${pingW.toFixed(1)}" height="${(fontSize + 1.6).toFixed(1)}" rx="1.1" fill="rgba(14,116,144,0.95)" stroke="#7dd3fc" stroke-width="0.35" /><text x="${lx.toFixed(1)}" y="${(pingY + fontSize + 0.55).toFixed(1)}" text-anchor="middle" fill="#f0f9ff" font-size="${(fontSize * 0.88).toFixed(2)}" font-weight="700" font-family="JetBrains Mono, monospace">${escapeHtml(pingTag)}</text>` : ''}
        <rect x="${(lx - pillW / 2).toFixed(1)}" y="${ly.toFixed(1)}" width="${pillW.toFixed(1)}" height="${pillH.toFixed(1)}" rx="1.2" fill="rgba(5,10,18,0.88)" stroke="${isSel ? 'rgba(255,255,255,0.65)' : 'rgba(56,189,248,0.32)'}" stroke-width="0.32" />
        <text x="${lx.toFixed(1)}" y="${(ly + pillH - 1.15).toFixed(1)}" text-anchor="middle" fill="${isCur ? '#fde68a' : '#e2ecf5'}" font-size="${fontSize}" font-weight="${isCur || isSel ? '700' : '500'}" font-family="JetBrains Mono, monospace">${escapeHtml(label)}</text>
      </g>
    `;
  }).join('');

  return backdropSvg + linesSvg + nodesSvg;
}

function formatLocalNodeDetailHtml(node) {
  if (!node) return 'Detay görmek için haritadaki bir noktaya tıkla.';
  const stMap = {
    current: { text: 'AKTİF KONUM', cls: 'amber' },
    visited: { text: 'KEŞFEDİLDİ', cls: 'green' },
    rumor: { text: 'SÖYLENTİ / HEDEF', cls: 'cyan' },
    unknown: { text: 'BİLİNMEYEN', cls: '' }
  };
  const tpMap = {
    danger: { text: '⚠ TEHLİKE', cls: 'red' },
    safe: { text: '🛡️ GÜVENLİ', cls: 'green' },
    objective: { text: '🎯 HEDEF', cls: 'cyan' }
  };
  const st = stMap[node.status] || stMap.unknown;
  const tp = tpMap[node.type] || null;
  return `
    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap; margin-bottom:6px;">
      <strong style="color:var(--text); font-size:0.88rem;">${escapeHtml(node.label)}</strong>
      <div style="display:flex; gap:4px; flex-wrap:wrap;">
        <span class="badge ${st.cls}">${st.text}</span>
        ${tp ? `<span class="badge ${tp.cls}">${tp.text}</span>` : ''}
      </div>
    </div>
    <div style="font-size:0.79rem; line-height:1.48; color:var(--text-dim);">${escapeHtml(node.desc || 'Henüz saha raporu yok.')}</div>
    <button type="button" class="btn-sm map-ping-btn" data-ping-mode="local" data-ping-target="${escapeHtml(node.id)}" data-ping-label="${escapeHtml(node.label)}" title="Bu noktayı tüm ekibin haritasında yanıp sönen radar piniyle işaretle (haritada sağ tıkla da yapabilirsin)">📍 Ekibe İşaretle (Ping)</button>
  `;
}

function buildWorldMapSvgContent(wm, selectedId, large = false) {
  const sectors = wm?.sectors || [];
  const links = wm?.links || [];
  const byId = Object.fromEntries(sectors.map((s) => [s.id, s]));

  const backdropSvg = `
    <image href="assets/map_world_tactical.jpg" x="0" y="0" width="100" height="62" preserveAspectRatio="xMidYMid slice" opacity="0.92" />
    <rect x="0" y="0" width="100" height="62" fill="rgba(4,8,15,0.18)" />
    <g stroke="rgba(56,189,248,0.1)" stroke-width="0.2">
      <line x1="0" y1="15.5" x2="100" y2="15.5" />
      <line x1="0" y1="31" x2="100" y2="31" />
      <line x1="0" y1="46.5" x2="100" y2="46.5" />
      <line x1="25" y1="0" x2="25" y2="62" />
      <line x1="50" y1="0" x2="50" y2="62" />
      <line x1="75" y1="0" x2="75" y2="62" />
    </g>
  `;

  const linksSvg = links.map(([a, b]) => {
    const sa = byId[a];
    const sb = byId[b];
    if (!sa || !sb) return '';
    const active = sa.status !== 'locked' && sb.status !== 'locked';
    return `<line x1="${sa.x}" y1="${sa.y}" x2="${sb.x}" y2="${sb.y}" stroke="${active ? 'rgba(56,189,248,0.72)' : 'rgba(148,163,184,0.28)'}" stroke-width="${active ? '0.65' : '0.4'}" ${active ? '' : 'stroke-dasharray="1.4 1.4"'} />`;
  }).join('');

  const colorFor = (s) => {
    if (s.status === 'current') return '#f59e0b';
    if (s.status === 'liberated') return '#22c55e';
    if (s.status === 'hostile') return '#ef4444';
    if (s.status === 'rumor' || s.status === 'unlocked') return '#38bdf8';
    return '#94a3b8';
  };

  const fs = large ? 2.2 : 2.6;
  const activePing = app.activeMapPing?.mode === 'world' ? app.activeMapPing : null;
  const nodesSvg = sectors.map((s) => {
    const col = colorFor(s);
    const isSel = s.id === selectedId;
    const isCur = s.status === 'current';
    const isPinged = activePing?.targetId === s.id;
    const shortTxt = String(s.short || s.id);
    const pw = Math.max(9.5, shortTxt.length * (fs * 0.65) + 2.6);
    const ph = fs + 1.5;
    const pingTag = isPinged ? `📍 ${String(activePing.byName || '').split(/\s+/)[0].slice(0, 10)}` : '';
    const pingW = Math.min(30, Math.max(12, pingTag.length * (fs * 0.58) + 3.2));
    const pingY = Math.max(1.5, s.y - 3.6 - (fs + 1.4));
    return `
      <g data-world-sector="${escapeHtml(s.id)}" data-sector-label="${escapeHtml(s.name || shortTxt)}" style="cursor:pointer;">
        ${isCur ? `<circle class="map-pulse-ring" cx="${s.x}" cy="${s.y}" r="3.8" fill="none" stroke="${col}" stroke-width="0.6" />` : ''}
        ${isPinged ? `<circle class="map-ping-ring" cx="${s.x}" cy="${s.y}" r="4.6" fill="rgba(56,189,248,0.2)" stroke="#38bdf8" stroke-width="0.85" />` : ''}
        ${isSel ? `<circle cx="${s.x}" cy="${s.y}" r="2.7" fill="none" stroke="#ffffff" stroke-width="0.55" />` : ''}
        <circle cx="${s.x}" cy="${s.y}" r="1.75" fill="${col}" stroke="#04080e" stroke-width="0.5" />
        ${isPinged ? `<rect x="${(s.x - pingW / 2).toFixed(1)}" y="${pingY.toFixed(1)}" width="${pingW.toFixed(1)}" height="${(fs + 1.4).toFixed(1)}" rx="0.9" fill="rgba(14,116,144,0.95)" stroke="#7dd3fc" stroke-width="0.3" /><text x="${s.x}" y="${(pingY + fs + 0.45).toFixed(1)}" text-anchor="middle" fill="#f0f9ff" font-size="${(fs * 0.85).toFixed(2)}" font-weight="700" font-family="JetBrains Mono, monospace">${escapeHtml(pingTag)}</text>` : ''}
        <rect x="${(s.x - pw / 2).toFixed(1)}" y="${(s.y + 2.3).toFixed(1)}" width="${pw.toFixed(1)}" height="${ph.toFixed(1)}" rx="0.9" fill="rgba(4,9,16,0.85)" stroke="${isSel ? 'rgba(255,255,255,0.65)' : 'rgba(56,189,248,0.25)'}" stroke-width="0.25" />
        <text x="${s.x}" y="${(s.y + 2.3 + ph - 0.9).toFixed(1)}" text-anchor="middle" fill="${s.status === 'locked' ? '#94a3b8' : '#f1f5f9'}" font-size="${fs}" font-weight="${isCur || isSel ? '700' : '500'}" font-family="JetBrains Mono, monospace">${escapeHtml(shortTxt)}</text>
      </g>
    `;
  }).join('');

  return backdropSvg + linksSvg + nodesSvg;
}

function formatWorldSectorDetailHtml(sel) {
  if (!sel) return 'Detay görmek için bir küresel sektöre tıkla.';
  const statusMap = {
    current: { text: 'AKTİF KONUM', cls: 'amber' },
    hostile: { text: 'AĞIR İŞGAL', cls: 'red' },
    rumor: { text: 'SİNYAL / KEŞİF', cls: 'cyan' },
    unlocked: { text: 'OPERASYONA AÇIK', cls: 'cyan' },
    liberated: { text: 'KURTARILDI', cls: 'green' },
    locked: { text: 'BAĞLANTI YOK', cls: '' }
  };
  const st = statusMap[sel.status] || statusMap.locked;
  const ctrl = Math.max(0, Math.min(100, Number(sel.control ?? 50)));
  const ctrlCls = ctrl >= 75 ? 'fill-hp-low' : ctrl >= 45 ? 'fill-hp-mid' : 'fill-hp-high';
  return `
    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:4px; flex-wrap:wrap;">
      <strong style="color:var(--text); font-size:0.86rem;">${escapeHtml(sel.name)}</strong>
      <span class="badge ${st.cls}">${st.text}</span>
    </div>
    <div class="mono" style="font-size:0.68rem; color:var(--cyan); margin-bottom:6px;">
      ${escapeHtml(sel.kind || '')} · Direniş: ${escapeHtml(sel.resistance || 'Bilinmiyor')}
    </div>
    <div class="control-bar-wrap">
      <div class="mini-bar-label"><span>İMPARATORLUK KONTROLÜ</span><span>%${ctrl}</span></div>
      <div class="mini-bar"><div class="mini-bar-fill ${ctrlCls}" style="width:${ctrl}%"></div></div>
    </div>
    <div style="font-size:0.78rem; line-height:1.45; margin-top:6px; color:var(--text-dim);">${escapeHtml(sel.desc || '')}</div>
    <button type="button" class="btn-sm map-ping-btn" data-ping-mode="world" data-ping-target="${escapeHtml(sel.id)}" data-ping-label="${escapeHtml(sel.name)}" title="Bu sektörü ekibin haritasında işaretle">📍 Ekibe İşaretle (Ping)</button>
  `;
}

const KNOWN_TACTICAL_PORTRAITS = {
  marek: 'assets/npc_marek.jpg',
  elena: 'assets/npc_elena.jpg',
  tarik: 'assets/npc_tarik.jpg',
  chairman_solberg: 'assets/npc_chairman_solberg.jpg',
  solberg: 'assets/npc_chairman_solberg.jpg',
  overseer: 'assets/enemy_overseer.jpg'
};

function shortTacticalLabel(label, side = 'npc') {
  const raw = String(label || '').trim();
  if (!raw) return '?';
  const low = raw.toLowerCase();
  if (low.includes('dron')) return 'Dron';
  if (low.includes('asayiş') && low.includes('devriye')) return 'Devriye';
  if (low.includes('uzaylı') && low.includes('komutan')) return 'Komutan';
  if (low.includes('gözetmen') || low.includes('overseer')) return 'Gözetmen';
  const quoted = raw.match(/["'“”]([^"'“”]+)["'“”]/);
  if (side === 'player' && quoted && quoted[1].length <= 12) return quoted[1];
  const first = raw.split(/\s+/)[0];
  return first.length <= 13 ? first : `${first.slice(0, 12)}…`;
}

function renderTacticalTokenIconSvg(a, cx, cy, tokR, col, fontSize) {
  const hint = `${a.icon || ''} ${a.id || ''} ${a.label || ''}`.toLowerCase();
  if (/dron|drone/.test(hint)) {
    const r = tokR * 0.56;
    const arm = tokR * 0.42;
    return `
      <g stroke="${col}" stroke-width="0.45" fill="none">
        <line x1="${(cx - arm).toFixed(2)}" y1="${(cy - arm).toFixed(2)}" x2="${(cx + arm).toFixed(2)}" y2="${(cy + arm).toFixed(2)}" />
        <line x1="${(cx + arm).toFixed(2)}" y1="${(cy - arm).toFixed(2)}" x2="${(cx - arm).toFixed(2)}" y2="${(cy + arm).toFixed(2)}" />
        <circle cx="${(cx - arm).toFixed(2)}" cy="${(cy - arm).toFixed(2)}" r="${(r * 0.44).toFixed(2)}" fill="rgba(239,68,68,0.22)" />
        <circle cx="${(cx + arm).toFixed(2)}" cy="${(cy - arm).toFixed(2)}" r="${(r * 0.44).toFixed(2)}" fill="rgba(239,68,68,0.22)" />
        <circle cx="${(cx - arm).toFixed(2)}" cy="${(cy + arm).toFixed(2)}" r="${(r * 0.44).toFixed(2)}" fill="rgba(239,68,68,0.22)" />
        <circle cx="${(cx + arm).toFixed(2)}" cy="${(cy + arm).toFixed(2)}" r="${(r * 0.44).toFixed(2)}" fill="rgba(239,68,68,0.22)" />
        <circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${(r * 0.46).toFixed(2)}" fill="#ef4444" stroke="#fecaca" stroke-width="0.28" />
      </g>
    `;
  }
  if (/uzayl|alien|overseer|komutan|gözetmen/.test(hint)) {
    const s = tokR * 0.55;
    return `
      <g>
        <path d="M ${cx.toFixed(2)} ${(cy - s).toFixed(2)} L ${(cx + s * 0.85).toFixed(2)} ${(cy - s * 0.2).toFixed(2)} L ${(cx + s * 0.55).toFixed(2)} ${(cy + s * 0.9).toFixed(2)} L ${(cx - s * 0.55).toFixed(2)} ${(cy + s * 0.9).toFixed(2)} L ${(cx - s * 0.85).toFixed(2)} ${(cy - s * 0.2).toFixed(2)} Z" fill="#18181b" stroke="${col}" stroke-width="0.42" />
        <path d="M ${(cx - s * 0.62).toFixed(2)} ${(cy - s * 0.1).toFixed(2)} L ${cx.toFixed(2)} ${(cy + s * 0.18).toFixed(2)} L ${(cx + s * 0.62).toFixed(2)} ${(cy - s * 0.1).toFixed(2)}" fill="none" stroke="#ff3b3b" stroke-width="0.65" stroke-linecap="round" />
      </g>
    `;
  }
  if (a.side === 'enemy' || /asayiş|devriye|guard|asker|trooper/.test(hint)) {
    const s = tokR * 0.52;
    return `
      <g>
        <circle cx="${cx.toFixed(2)}" cy="${(cy - s * 0.25).toFixed(2)}" r="${(s * 0.56).toFixed(2)}" fill="${col}" opacity="0.92" />
        <rect x="${(cx - s * 0.44).toFixed(2)}" y="${(cy - s * 0.42).toFixed(2)}" width="${(s * 0.88).toFixed(2)}" height="${(s * 0.26).toFixed(2)}" rx="0.2" fill="#0b1320" />
        <path d="M ${(cx - s * 0.85).toFixed(2)} ${(cy + s * 0.92).toFixed(2)} Q ${cx.toFixed(2)} ${(cy + s * 0.22).toFixed(2)} ${(cx + s * 0.85).toFixed(2)} ${(cy + s * 0.92).toFixed(2)}" fill="${col}" opacity="0.88" />
      </g>
    `;
  }
  const initial = String(a.label || a.id).trim().charAt(0).toUpperCase() || '?';
  return `<text x="${cx.toFixed(1)}" y="${(cy + fontSize * 0.36).toFixed(1)}" text-anchor="middle" fill="${col}" font-size="${(fontSize * 1.05).toFixed(2)}" font-weight="700" font-family="JetBrains Mono, monospace">${escapeHtml(initial)}</text>`;
}

function resolveTacticalActors(tm) {
  const players = Object.values(app.state?.players || {});
  const playersById = Object.fromEntries(players.map((p) => [p.id, p]));
  const codexNpcs = app.state?.codex?.npcs || [];
  const npcById = Object.fromEntries(codexNpcs.map((n) => [n.id, n]));
  const baseTokens = Array.isArray(tm?.tokens) ? tm.tokens : [];
  const placedPlayerIds = new Set();
  const actors = [];

  for (const t of baseTokens) {
    if (!t || !t.id) continue;
    const pl = playersById[t.id];
    if (pl) {
      placedPlayerIds.add(pl.id);
      actors.push({
        ...t,
        label: pl.name || t.label || pl.id,
        side: 'player',
        isMe: pl.id === app.myPlayerId,
        alive: pl.alive !== false,
        hp: pl.hp,
        maxHp: pl.maxHp,
        cover: pl.cover || 'open',
        portrait: resolveMediaUrl(pl.portrait || portraitForArchetype(pl.archetypeId))
      });
    } else {
      const npc = npcById[t.id];
      const knownPortrait = t.portrait || npc?.portrait || KNOWN_TACTICAL_PORTRAITS[String(t.id).toLowerCase()] || '';
      actors.push({
        ...t,
        side: t.side || 'npc',
        isMe: false,
        alive: true,
        portrait: knownPortrait ? resolveMediaUrl(knownPortrait) : ''
      });
    }
  }

  // Auto-place living players that the GM hasn't positioned yet inside/over the primary vehicle (compact 2x3 cluster)
  const unplaced = players.filter((p) => p.alive !== false && !placedPlayerIds.has(p.id));
  if (unplaced.length > 0) {
    const vehicle = (tm?.props || []).find((pr) => pr.kind === 'vehicle');
    const anchorX = vehicle ? Number(vehicle.x ?? 21) : 20;
    const anchorY = vehicle ? Number(vehicle.y ?? 52.5) : 48;
    const offsets = vehicle
      ? [[-6.8, -2.5], [-6.8, 2.5], [-1.6, -2.5], [-1.6, 2.5], [3.3, -2.8], [3.3, 2.8]]
      : [[-6.5, -2.5], [-6.5, 2.5], [0, -2.5], [0, 2.5], [6.5, -2.5], [6.5, 2.5]];
    unplaced.forEach((pl, idx) => {
      const [ox, oy] = offsets[idx % offsets.length];
      actors.push({
        id: pl.id,
        label: pl.name || pl.id,
        side: 'player',
        isMe: pl.id === app.myPlayerId,
        alive: true,
        hp: pl.hp,
        maxHp: pl.maxHp,
        cover: pl.cover || 'open',
        x: Math.max(5, Math.min(95, anchorX + ox)),
        y: Math.max(6, Math.min(60, anchorY + oy)),
        portrait: resolveMediaUrl(pl.portrait || portraitForArchetype(pl.archetypeId)),
        note: vehicle ? `${vehicle.label} içinde/yanında (otomatik konum).` : 'Ekip formasyonunda.'
      });
    });
  }

  return actors;
}

function buildTacticalMapSvgContent(tm, selectedId, large = false) {
  const clipPrefix = large ? 'tacm' : 'tacs';
  const hasBackdrop = Boolean(tm && typeof tm.backdropUrl === 'string' && tm.backdropUrl.trim());
  const gridOpacityMain = hasBackdrop ? '0.16' : '0.13';
  const gridOpacitySub = hasBackdrop ? '0.07' : '0.06';
  const gridLines = [];
  for (let x = 10; x < 100; x += 10) {
    gridLines.push(`<line x1="${x}" y1="0" x2="${x}" y2="66" stroke="rgba(56,189,248,${x % 20 === 0 ? gridOpacityMain : gridOpacitySub})" stroke-width="0.22" />`);
  }
  for (let y = 10; y < 66; y += 10) {
    gridLines.push(`<line x1="0" y1="${y}" x2="100" y2="${y}" stroke="rgba(56,189,248,${y % 20 === 0 ? gridOpacityMain : gridOpacitySub})" stroke-width="0.22" />`);
  }
  const cols = ['A', 'B', 'C', 'D', 'E'];
  const axisTicks = cols.map((c, i) =>
    `<text x="${10 + i * 20}" y="2.6" text-anchor="middle" fill="rgba(226,232,240,${hasBackdrop ? '0.52' : '0.38'})" font-size="2.0" font-family="JetBrains Mono, monospace">${c}</text>`
  ).join('') + [1, 2, 3].map((r, i) =>
    `<text x="1.6" y="${12 + i * 20}" fill="rgba(226,232,240,${hasBackdrop ? '0.52' : '0.38'})" font-size="2.0" font-family="JetBrains Mono, monospace">${r}</text>`
  ).join('');

  const bgSvg = hasBackdrop
    ? `
      <rect x="0" y="0" width="100" height="66" fill="#060c14" />
      <image href="${escapeHtml(resolveMediaUrl(tm.backdropUrl))}" x="0" y="0" width="100" height="66" preserveAspectRatio="xMidYMid slice" opacity="0.93" />
      <rect x="0" y="0" width="100" height="66" fill="rgba(4,9,16,0.22)" />
      <g>${gridLines.join('')}</g>
      <g>${axisTicks}</g>
    `
    : `
      <rect x="0" y="0" width="100" height="66" fill="#071019" />
      <g>${gridLines.join('')}</g>
      <g>${axisTicks}</g>
    `;

  if (!tm || typeof tm !== 'object') {
    return bgSvg + `
      <rect x="14" y="25" width="72" height="16" rx="2" fill="rgba(10,18,30,0.9)" stroke="rgba(56,189,248,0.35)" stroke-width="0.4" stroke-dasharray="1.8 1.4" />
      <text x="50" y="32.2" text-anchor="middle" fill="#7dd3fc" font-size="2.7" font-weight="700" font-family="JetBrains Mono, monospace">SAHA KROKİSİ BEKLENİYOR</text>
      <text x="50" y="36.8" text-anchor="middle" fill="#94a3b8" font-size="2.05" font-family="JetBrains Mono, monospace">GM yeni sahne veya konum güncellemesi gönderdiğinde burada açılır.</text>
    `;
  }

  const activePing = app.activeMapPing?.mode === 'tactical' ? app.activeMapPing : null;
  const props = Array.isArray(tm.props) ? [...tm.props] : [];
  const kindOrder = { road: 0, building: 1, exit: 2, obstacle: 3, cover: 4, vehicle: 5 };
  props.sort((a, b) => (kindOrder[a.kind] ?? 3) - (kindOrder[b.kind] ?? 3));
  const zones = Array.isArray(tm.zones) ? tm.zones : [];
  const actors = resolveTacticalActors(tm);

  const fontSize = large ? 2.05 : 2.45;
  const baseTokR = large ? 2.75 : 3.2;

  // Detect crowded clusters (e.g. 5 players + Marek inside the van) so tokens shrink & labels never collide
  const actorMeta = actors.map((a) => {
    const cx = Math.max(4, Math.min(96, Number(a.x ?? 50)));
    const cy = Math.max(5, Math.min(61, Number(a.y ?? 33)));
    let nearCount = 0;
    let hasNeighborBelow = false;
    let hasNeighborAbove = false;
    for (const other of actors) {
      if (other.id === a.id) continue;
      const ox = Math.max(4, Math.min(96, Number(other.x ?? 50)));
      const oy = Math.max(5, Math.min(61, Number(other.y ?? 33)));
      const dist = Math.hypot(cx - ox, cy - oy);
      if (dist < 9.5) {
        nearCount++;
        if (oy > cy + 1.2) hasNeighborBelow = true;
        if (oy < cy - 1.2) hasNeighborAbove = true;
      }
    }
    const crowded = nearCount >= 1;
    const tokR = crowded ? (large ? 2.05 : 2.2) : baseTokR;
    return { a, cx, cy, crowded, nearCount, hasNeighborBelow, hasNeighborAbove, tokR };
  });

  const clipDefs = actorMeta
    .filter((m) => m.a.portrait)
    .map((m) => {
      const safeId = `${clipPrefix}_${String(m.a.id).replace(/[^a-zA-Z0-9_-]/g, '_')}`;
      return `<clipPath id="${safeId}"><circle cx="${m.cx.toFixed(1)}" cy="${m.cy.toFixed(1)}" r="${(m.tokR - 0.28).toFixed(2)}" /></clipPath>`;
    })
    .join('');

  const sharedDefs = `
    <radialGradient id="${clipPrefix}_dangerGrad" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#ef4444" stop-opacity="0.34" />
      <stop offset="72%" stop-color="#ef4444" stop-opacity="0.14" />
      <stop offset="100%" stop-color="#ef4444" stop-opacity="0.02" />
    </radialGradient>
    <radialGradient id="${clipPrefix}_smokeGrad" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#cbd5e1" stop-opacity="0.46" />
      <stop offset="70%" stop-color="#94a3b8" stop-opacity="0.24" />
      <stop offset="100%" stop-color="#64748b" stop-opacity="0.04" />
    </radialGradient>
    <radialGradient id="${clipPrefix}_safeGrad" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#22c55e" stop-opacity="0.28" />
      <stop offset="100%" stop-color="#22c55e" stop-opacity="0.03" />
    </radialGradient>
    <pattern id="${clipPrefix}_hazard" width="2.4" height="2.4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="1.2" height="2.4" fill="rgba(245,158,11,0.34)" />
    </pattern>
    ${clipDefs}
  `;

  const propsSvg = props.map((pr) => {
    const cx = Number(pr.x ?? 50);
    const cy = Number(pr.y ?? 33);
    const w = Math.max(4, Number(pr.w ?? 14));
    const h = Math.max(4, Number(pr.h ?? 10));
    const x0 = cx - w / 2;
    const y0 = cy - h / 2;
    const isSel = pr.id === selectedId;
    const isPinged = activePing?.targetId === pr.id;
    const labelTxt = String(pr.label || pr.id);

    // When an AI top-down backdrop is present, draw clean tactical HUD brackets instead of opaque gray boxes
    if (hasBackdrop) {
      if (pr.kind === 'road') {
        if (!isSel && !isPinged) return '';
        return `
          <g data-tac-id="${escapeHtml(pr.id)}" data-tac-label="${escapeHtml(labelTxt)}" style="cursor:pointer;">
            <rect x="${x0.toFixed(1)}" y="${y0.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="1" fill="rgba(56,189,248,0.06)" stroke="${isSel ? '#ffffff' : 'rgba(56,189,248,0.45)'}" stroke-width="0.45" stroke-dasharray="2 1.5" />
          </g>
        `;
      }
      const accent = pr.kind === 'exit' ? '#34d399'
        : pr.kind === 'vehicle' ? '#38bdf8'
        : pr.cover === 'full' ? '#f59e0b'
        : '#cbd5e1';
      const fill = isSel
        ? 'rgba(56,189,248,0.16)'
        : pr.kind === 'exit' ? 'rgba(16,185,129,0.13)' : 'rgba(6,12,20,0.14)';
      const bLen = Math.min(3.2, w * 0.25, h * 0.28);
      const brackets = `
        <path d="M ${x0.toFixed(1)} ${(y0 + bLen).toFixed(1)} L ${x0.toFixed(1)} ${y0.toFixed(1)} L ${(x0 + bLen).toFixed(1)} ${y0.toFixed(1)}
                 M ${(x0 + w - bLen).toFixed(1)} ${y0.toFixed(1)} L ${(x0 + w).toFixed(1)} ${y0.toFixed(1)} L ${(x0 + w).toFixed(1)} ${(y0 + bLen).toFixed(1)}
                 M ${x0.toFixed(1)} ${(y0 + h - bLen).toFixed(1)} L ${x0.toFixed(1)} ${(y0 + h).toFixed(1)} L ${(x0 + bLen).toFixed(1)} ${(y0 + h).toFixed(1)}
                 M ${(x0 + w - bLen).toFixed(1)} ${(y0 + h).toFixed(1)} L ${(x0 + w).toFixed(1)} ${(y0 + h).toFixed(1)} L ${(x0 + w).toFixed(1)} ${(y0 + h - bLen).toFixed(1)}"
              fill="none" stroke="${isSel ? '#ffffff' : accent}" stroke-width="${isSel ? '0.75' : '0.52'}" stroke-linecap="round" />
      `;
      const exitChevrons = pr.kind === 'exit'
        ? `<text x="${cx.toFixed(1)}" y="${(cy + 1.2).toFixed(1)}" text-anchor="middle" fill="#6ee7b7" font-size="3.2" font-weight="700" opacity="0.85">▲</text>`
        : '';
      const pillFs = fontSize * 0.78;
      const pillW = Math.min(36, Math.max(11, labelTxt.length * (pillFs * 0.6) + 3.0));
      const pillH = pillFs + 1.4;
      const lx = Math.max(pillW / 2 + 1.2, Math.min(100 - pillW / 2 - 1.2, cx));
      const ly = y0 - pillH - 0.8 >= 3.2 ? y0 - pillH - 0.8 : Math.min(65 - pillH, y0 + h + 0.8);
      return `
        <g data-tac-id="${escapeHtml(pr.id)}" data-tac-label="${escapeHtml(labelTxt)}" style="cursor:pointer;">
          <rect x="${x0.toFixed(1)}" y="${y0.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="1.2" fill="${fill}" stroke="${isSel ? '#ffffff' : accent}" stroke-opacity="${isSel ? '0.9' : '0.32'}" stroke-width="0.35" ${pr.kind === 'exit' ? 'stroke-dasharray="1.6 1.2"' : ''} />
          ${brackets}
          ${exitChevrons}
          ${isPinged ? `<circle class="map-ping-ring" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(Math.min(w, h) / 2 + 3.2).toFixed(1)}" fill="rgba(56,189,248,0.16)" stroke="#38bdf8" stroke-width="0.85" />` : ''}
          <rect x="${(lx - pillW / 2).toFixed(1)}" y="${ly.toFixed(1)}" width="${pillW.toFixed(1)}" height="${pillH.toFixed(1)}" rx="0.9" fill="rgba(4,9,16,0.82)" stroke="${isSel ? '#ffffff' : accent}" stroke-opacity="0.55" stroke-width="0.28" />
          <text x="${lx.toFixed(1)}" y="${(ly + pillH - 0.9).toFixed(1)}" text-anchor="middle" fill="${isSel ? '#ffffff' : '#e2ecf5'}" font-size="${pillFs.toFixed(2)}" font-weight="${isSel ? '700' : '600'}" font-family="JetBrains Mono, monospace">${escapeHtml(labelTxt)}</text>
        </g>
      `;
    }

    // Pure-vector upgraded top-down silhouettes when no backdrop image is provided
    let fill = 'rgba(51,65,85,0.88)';
    let stroke = '#94a3b8';
    let dash = '';
    let strokeW = pr.cover === 'full' ? 0.65 : 0.44;
    let rx = 1.1;
    let extra = '';

    if (pr.kind === 'road') {
      fill = 'rgba(18,28,42,0.78)';
      stroke = 'rgba(71,85,105,0.45)';
      strokeW = 0.3;
      rx = 0.5;
      const horiz = w >= h;
      extra = horiz
        ? `<line x1="${(x0 + 2).toFixed(1)}" y1="${cy.toFixed(1)}" x2="${(x0 + w - 2).toFixed(1)}" y2="${cy.toFixed(1)}" stroke="rgba(148,163,184,0.28)" stroke-width="0.35" stroke-dasharray="2.6 2.2" />`
        : `<line x1="${cx.toFixed(1)}" y1="${(y0 + 2).toFixed(1)}" x2="${cx.toFixed(1)}" y2="${(y0 + h - 2).toFixed(1)}" stroke="rgba(148,163,184,0.28)" stroke-width="0.35" stroke-dasharray="2.6 2.2" />`;
    } else if (pr.kind === 'building' || pr.kind === 'wall') {
      fill = 'rgba(15,23,36,0.94)';
      stroke = '#475569';
      strokeW = 0.5;
      rx = 0.7;
      extra = `<rect x="${(x0 + 1.5).toFixed(1)}" y="${(y0 + 1.5).toFixed(1)}" width="${Math.max(2, w - 3).toFixed(1)}" height="${Math.max(2, h - 3).toFixed(1)}" fill="none" stroke="rgba(148,163,184,0.2)" stroke-width="0.25" />`;
    } else if (pr.kind === 'vehicle') {
      fill = 'rgba(18,52,74,0.94)';
      stroke = '#38bdf8';
      strokeW = 0.55;
      rx = 2.0;
      extra = `
        <path d="M ${(x0 + w).toFixed(1)} ${(y0 + 1.6).toFixed(1)} L ${(x0 + w + 9).toFixed(1)} ${(y0 - 2.2).toFixed(1)} L ${(x0 + w + 9).toFixed(1)} ${(y0 + h + 2.2).toFixed(1)} L ${(x0 + w).toFixed(1)} ${(y0 + h - 1.6).toFixed(1)} Z" fill="rgba(251,191,36,0.1)" pointer-events="none" />
        <rect x="${(x0 + 1.4).toFixed(1)}" y="${(y0 - 0.55).toFixed(1)}" width="2.8" height="0.7" rx="0.3" fill="#0f172a" stroke="#64748b" stroke-width="0.2" />
        <rect x="${(x0 + w - 4.2).toFixed(1)}" y="${(y0 - 0.55).toFixed(1)}" width="2.8" height="0.7" rx="0.3" fill="#0f172a" stroke="#64748b" stroke-width="0.2" />
        <rect x="${(x0 + 1.4).toFixed(1)}" y="${(y0 + h - 0.15).toFixed(1)}" width="2.8" height="0.7" rx="0.3" fill="#0f172a" stroke="#64748b" stroke-width="0.2" />
        <rect x="${(x0 + w - 4.2).toFixed(1)}" y="${(y0 + h - 0.15).toFixed(1)}" width="2.8" height="0.7" rx="0.3" fill="#0f172a" stroke="#64748b" stroke-width="0.2" />
        <rect x="${(x0 + w * 0.68).toFixed(1)}" y="${(y0 + 1.1).toFixed(1)}" width="${Math.max(1.8, w * 0.2).toFixed(1)}" height="${Math.max(2, h - 2.2).toFixed(1)}" rx="0.6" fill="rgba(125,211,252,0.3)" />
        <rect x="${(x0 + 1.2).toFixed(1)}" y="${(y0 + 1.4).toFixed(1)}" width="${Math.max(2, w * 0.48).toFixed(1)}" height="${Math.max(1.6, h - 2.8).toFixed(1)}" rx="0.5" fill="rgba(56,189,248,0.12)" stroke="rgba(125,211,252,0.24)" stroke-width="0.22" />
      `;
    } else if (pr.kind === 'exit') {
      fill = 'rgba(16,185,129,0.15)';
      stroke = '#34d399';
      dash = 'stroke-dasharray="1.8 1.2"';
      strokeW = 0.5;
      rx = 1.4;
      extra = `<text x="${cx.toFixed(1)}" y="${(cy + 1.1).toFixed(1)}" text-anchor="middle" fill="#6ee7b7" font-size="3.0" font-weight="700" opacity="0.85">▲</text>`;
    } else if (pr.kind === 'cover') {
      fill = pr.cover === 'full' ? `url(#${clipPrefix}_hazard)` : 'rgba(51,65,85,0.88)';
      stroke = pr.cover === 'full' ? '#f59e0b' : '#94a3b8';
      extra = pr.cover === 'full'
        ? `<rect x="${x0.toFixed(1)}" y="${y0.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${rx}" fill="rgba(30,41,59,0.72)" />`
        : `<line x1="${(x0 + 1.5).toFixed(1)}" y1="${cy.toFixed(1)}" x2="${(x0 + w - 1.5).toFixed(1)}" y2="${cy.toFixed(1)}" stroke="rgba(148,163,184,0.32)" stroke-width="0.3" stroke-dasharray="1.8 1.2" />`;
    }

    const showLabel = pr.kind !== 'road';
    const labelY = y0 - 1.1 > 4 ? y0 - 1.1 : y0 + h + 2.4;
    const labelCol = pr.kind === 'exit' ? '#6ee7b7' : pr.kind === 'vehicle' ? '#7dd3fc' : '#cbd5e1';

    return `
      <g data-tac-id="${escapeHtml(pr.id)}" data-tac-label="${escapeHtml(labelTxt)}" style="cursor:pointer;">
        ${pr.kind === 'cover' && pr.cover === 'full' ? extra : ''}
        <rect x="${x0.toFixed(1)}" y="${y0.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${rx}" fill="${fill}" stroke="${isSel ? '#ffffff' : stroke}" stroke-width="${isSel ? '0.85' : strokeW}" ${dash} />
        ${!(pr.kind === 'cover' && pr.cover === 'full') ? extra : ''}
        ${isPinged ? `<circle class="map-ping-ring" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(Math.min(w, h) / 2 + 3.2).toFixed(1)}" fill="rgba(56,189,248,0.16)" stroke="#38bdf8" stroke-width="0.85" />` : ''}
        ${showLabel ? `<text x="${cx.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" fill="${labelCol}" font-size="${(fontSize * 0.84).toFixed(2)}" font-weight="${isSel ? '700' : '500'}" font-family="JetBrains Mono, monospace">${escapeHtml(labelTxt)}</text>` : ''}
      </g>
    `;
  }).join('');

  const zonesSvg = zones.map((z) => {
    const cx = Number(z.x ?? 50);
    const cy = Number(z.y ?? 33);
    const r = Math.max(4, Number(z.r ?? 12));
    const isSel = z.id === selectedId;
    const isPinged = activePing?.targetId === z.id;
    const isSmoke = z.kind === 'smoke';
    const isSafe = z.kind === 'safe';
    const fill = isSmoke ? `url(#${clipPrefix}_smokeGrad)` : isSafe ? `url(#${clipPrefix}_safeGrad)` : `url(#${clipPrefix}_dangerGrad)`;
    const stroke = isSmoke ? '#cbd5e1' : isSafe ? '#22c55e' : '#ef4444';
    const labelTxt = String(z.label || z.id);
    const zFs = fontSize * 0.72;
    const zPillW = Math.min(34, Math.max(12, labelTxt.length * (zFs * 0.58) + 2.8));
    const zPillH = zFs + 1.2;
    const zLabelY = Math.min(64.5 - zPillH, cy + r - zPillH - 0.6);
    return `
      <g data-tac-id="${escapeHtml(z.id)}" data-tac-label="${escapeHtml(labelTxt)}" style="cursor:pointer;">
        <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${fill}" stroke="${isSel ? '#ffffff' : stroke}" stroke-opacity="${isSel ? '0.95' : '0.68'}" stroke-width="${isSel ? '0.75' : '0.42'}" stroke-dasharray="1.8 1.4" />
        ${isPinged ? `<circle class="map-ping-ring" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(r + 2.5).toFixed(1)}" fill="none" stroke="#38bdf8" stroke-width="0.9" />` : ''}
        <rect x="${(cx - zPillW / 2).toFixed(1)}" y="${zLabelY.toFixed(1)}" width="${zPillW.toFixed(1)}" height="${zPillH.toFixed(1)}" rx="0.8" fill="rgba(5,10,18,0.82)" stroke="${stroke}" stroke-opacity="0.5" stroke-width="0.24" />
        <text x="${cx.toFixed(1)}" y="${(zLabelY + zPillH - 0.78).toFixed(1)}" text-anchor="middle" fill="${isSmoke ? '#e2e8f0' : isSafe ? '#86efac' : '#fca5a5'}" font-size="${zFs.toFixed(2)}" font-weight="600" font-family="JetBrains Mono, monospace">${escapeHtml(labelTxt)}</text>
      </g>
    `;
  }).join('');

  const conesSvg = actors
    .filter((a) => Number.isFinite(Number(a.facing)) && Number.isFinite(Number(a.cone)))
    .map((a) => {
      const cx = Math.max(4, Math.min(96, Number(a.x ?? 50)));
      const cy = Math.max(5, Math.min(61, Number(a.y ?? 33)));
      const len = Number(a.cone);
      const deg = Number(a.facing);
      const halfSpread = 25;
      const rad1 = ((deg - halfSpread) * Math.PI) / 180;
      const rad2 = ((deg + halfSpread) * Math.PI) / 180;
      const x1 = cx + Math.cos(rad1) * len;
      const y1 = cy + Math.sin(rad1) * len;
      const x2 = cx + Math.cos(rad2) * len;
      const y2 = cy + Math.sin(rad2) * len;
      const fill = a.side === 'enemy' ? 'rgba(239,68,68,0.18)' : 'rgba(56,189,248,0.14)';
      const stroke = a.side === 'enemy' ? 'rgba(248,113,113,0.45)' : 'rgba(125,211,252,0.35)';
      return `<path d="M ${cx.toFixed(1)} ${cy.toFixed(1)} L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${len.toFixed(1)} ${len.toFixed(1)} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z" fill="${fill}" stroke="${stroke}" stroke-width="0.26" pointer-events="none" />`;
    }).join('');

  const tokensSvg = actorMeta.map(({ a, cx, cy, crowded, hasNeighborBelow, hasNeighborAbove, tokR }) => {
    const isSel = a.id === selectedId;
    const isPinged = activePing?.targetId === a.id;
    const col = a.isMe ? '#f59e0b'
      : a.side === 'player' ? '#38bdf8'
      : a.side === 'enemy' ? '#ef4444'
      : '#22c55e';
    const shortName = shortTacticalLabel(a.label || a.id, a.side);
    const labelFs = crowded ? fontSize * 0.72 : fontSize * 0.86;
    const pillW = Math.min(28, Math.max(7.6, shortName.length * (labelFs * 0.64) + 2.2));
    const pillH = labelFs + 1.15;
    const lx = Math.max(pillW / 2 + 0.8, Math.min(100 - pillW / 2 - 0.8, cx));
    const placeAbove = (hasNeighborBelow && !hasNeighborAbove) || cy > 57;
    const ly = placeAbove ? Math.max(2.6, cy - tokR - pillH - 0.55) : Math.min(65 - pillH, cy + tokR + 0.55);
    const showPill = large || !crowded || a.isMe || isSel || isPinged || a.side === 'enemy';
    const safeId = `${clipPrefix}_${String(a.id).replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    const pingTag = isPinged ? `📍 ${String(activePing.byName || '').split(/\s+/)[0].slice(0, 10)}` : '';
    const pingW = Math.min(30, Math.max(12, pingTag.length * (fontSize * 0.56) + 3.0));
    const pingY = Math.max(1.5, cy - tokR - (fontSize + 2.6));

    return `
      <g data-tac-id="${escapeHtml(a.id)}" data-tac-label="${escapeHtml(a.label || a.id)}" style="cursor:pointer;" opacity="${a.alive === false ? '0.45' : '1'}">
        <title>${escapeHtml(a.label || a.id)}${a.note ? ` — ${escapeHtml(a.note)}` : ''}</title>
        <circle cx="${cx.toFixed(1)}" cy="${(cy + 0.45).toFixed(1)}" r="${(tokR + 0.3).toFixed(2)}" fill="rgba(0,0,0,0.52)" pointer-events="none" />
        ${a.isMe ? `<circle class="map-pulse-ring" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(tokR + 1.7).toFixed(1)}" fill="none" stroke="${col}" stroke-width="0.58" />` : ''}
        ${isPinged ? `<circle class="map-ping-ring" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(tokR + 2.6).toFixed(1)}" fill="rgba(56,189,248,0.18)" stroke="#38bdf8" stroke-width="0.9" />` : ''}
        ${isSel ? `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(tokR + 1.05).toFixed(1)}" fill="none" stroke="#ffffff" stroke-width="0.6" />` : ''}
        <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${tokR.toFixed(2)}" fill="#0b1320" stroke="${col}" stroke-width="${crowded ? '0.68' : '0.78'}" />
        ${a.portrait
          ? `<image href="${escapeHtml(a.portrait)}" x="${(cx - tokR).toFixed(1)}" y="${(cy - tokR).toFixed(1)}" width="${(tokR * 2).toFixed(1)}" height="${(tokR * 2).toFixed(1)}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${safeId})" />`
          : renderTacticalTokenIconSvg(a, cx, cy, tokR, col, fontSize)}
        ${isPinged ? `<rect x="${(lx - pingW / 2).toFixed(1)}" y="${pingY.toFixed(1)}" width="${pingW.toFixed(1)}" height="${(fontSize + 1.4).toFixed(1)}" rx="0.9" fill="rgba(14,116,144,0.95)" stroke="#7dd3fc" stroke-width="0.3" /><text x="${lx.toFixed(1)}" y="${(pingY + fontSize + 0.45).toFixed(1)}" text-anchor="middle" fill="#f0f9ff" font-size="${(fontSize * 0.82).toFixed(2)}" font-weight="700" font-family="JetBrains Mono, monospace">${escapeHtml(pingTag)}</text>` : ''}
        ${showPill ? `<rect x="${(lx - pillW / 2).toFixed(1)}" y="${ly.toFixed(1)}" width="${pillW.toFixed(1)}" height="${pillH.toFixed(1)}" rx="0.85" fill="rgba(4,9,16,0.92)" stroke="${isSel ? '#ffffff' : col}" stroke-width="0.32" /><text x="${lx.toFixed(1)}" y="${(ly + pillH - 0.78).toFixed(1)}" text-anchor="middle" fill="${a.isMe ? '#fde68a' : '#f1f5f9'}" font-size="${labelFs.toFixed(2)}" font-weight="${a.isMe || isSel ? '700' : '600'}" font-family="JetBrains Mono, monospace">${escapeHtml(shortName)}</text>` : ''}
      </g>
    `;
  }).join('');

  return `<defs>${sharedDefs}</defs>${bgSvg}${propsSvg}${zonesSvg}${conesSvg}${tokensSvg}`;
}

function formatTacticalDetailHtml(tm, selectedId) {
  if (!tm || typeof tm !== 'object') {
    return '<span style="color:var(--text-dim);">Bu sahne için henüz anlık kroki yok — yeni sahnede veya GM güncellemesinde burada belirecek.</span>';
  }
  const actors = resolveTacticalActors(tm);
  const myActor = actors.find((a) => a.isMe) || actors.find((a) => a.side === 'player') || null;
  const props = Array.isArray(tm.props) ? tm.props : [];
  const zones = Array.isArray(tm.zones) ? tm.zones : [];

  let item = actors.find((a) => a.id === selectedId);
  let category = 'token';
  if (!item) {
    item = props.find((p) => p.id === selectedId);
    category = 'prop';
  }
  if (!item) {
    item = zones.find((z) => z.id === selectedId);
    category = 'zone';
  }
  if (!item) {
    return 'Konum, mesafe veya siper görmek için krokide bir nesneye/aktöre tıkla.';
  }

  const badges = [];
  if (category === 'token') {
    if (item.isMe) badges.push('<span class="badge amber">SEN</span>');
    else if (item.side === 'player') badges.push('<span class="badge cyan">EKİP</span>');
    else if (item.side === 'enemy') badges.push('<span class="badge red">⚠ DÜŞMAN</span>');
    else badges.push('<span class="badge green">DOST / NPC</span>');
    if (Number.isFinite(item.hp) && Number.isFinite(item.maxHp)) {
      badges.push(`<span class="badge">HP ${item.hp}/${item.maxHp}</span>`);
    }
    if (item.cover && item.cover !== 'open') {
      badges.push(`<span class="badge cyan">🛡️ ${item.cover === 'full' ? 'TAM SİPER' : 'YARIM SİPER'}</span>`);
    }
  } else if (category === 'prop') {
    const kindLabels = {
      vehicle: { text: '🚐 ARAÇ', cls: 'cyan' },
      cover: { text: '🧱 SİPER', cls: '' },
      exit: { text: '🚪 ÇIKIŞ / KAÇIŞ', cls: 'green' },
      road: { text: '🛣️ YOL', cls: '' },
      obstacle: { text: '🚧 ENGEL', cls: 'amber' }
    };
    const kl = kindLabels[item.kind] || { text: 'NESNE', cls: '' };
    badges.push(`<span class="badge ${kl.cls}">${kl.text}</span>`);
    if (item.cover === 'full') badges.push('<span class="badge green">🛡️ TAM SİPER</span>');
    else if (item.cover === 'half') badges.push('<span class="badge cyan">🛡️ YARIM SİPER</span>');
  } else {
    const zBadge = item.kind === 'smoke'
      ? '<span class="badge">💨 DUMAN</span>'
      : item.kind === 'safe'
        ? '<span class="badge green">🛡️ GÜVENLİ ALAN</span>'
        : '<span class="badge red">⚠ TEHLİKE ALANI</span>';
    badges.push(zBadge);
  }

  if (myActor && item.id !== myActor.id && Number.isFinite(Number(item.x)) && Number.isFinite(Number(item.y))) {
    const distM = Math.max(1, Math.round(Math.hypot(Number(item.x) - Number(myActor.x), Number(item.y) - Number(myActor.y)) * 0.5));
    badges.push(`<span class="badge amber">📏 ~${distM}m</span>`);
  }

  const label = item.label || item.id;
  const desc = item.note || item.desc || (category === 'token' ? 'Anlık saha konumu.' : 'Sahne detayı.');
  let actionSnippet = `${label} yönüne odaklanıyorum: `;
  if (category === 'token' && item.side === 'enemy') {
    actionSnippet = `${label} hedefine karşı hamle yapıyorum: `;
  } else if (category === 'prop' && (item.cover || item.kind === 'vehicle' || item.kind === 'cover')) {
    actionSnippet = `${label} arkasına siper alıyorum: `;
  } else if (category === 'prop' && item.kind === 'exit') {
    actionSnippet = `${label} üzerinden ilerliyorum: `;
  }

  return `
    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap; margin-bottom:5px;">
      <strong style="color:var(--text); font-size:0.86rem;">${escapeHtml(label)}</strong>
      <div style="display:flex; gap:4px; flex-wrap:wrap;">${badges.join('')}</div>
    </div>
    <div style="font-size:0.78rem; line-height:1.45; color:var(--text-dim);">${escapeHtml(desc)}</div>
    <div class="tactical-detail-actions">
      <button type="button" class="btn-sm map-ping-btn" data-ping-mode="tactical" data-ping-target="${escapeHtml(item.id)}" data-ping-label="${escapeHtml(label)}" title="Bu hedefi tüm ekibin krokisinde işaretle">📍 Ekibe İşaretle (Ping)</button>
      ${!item.isMe ? `<button type="button" class="btn-sm" data-tac-action="${escapeHtml(actionSnippet)}" title="Bu konumu/hedefi aksiyon kutuna ekle">✍️ Aksiyona Ekle</button>` : ''}
    </div>
  `;
}

function renderTacticalMap() {
  const tm = app.state?.tacticalMap || null;
  const collapsed = app.tacticalCollapsed !== null ? app.tacticalCollapsed : !tm;
  $('pinnedTacticalPanel')?.classList.toggle('is-collapsed', collapsed);
  $('pinnedTacticalBody')?.classList.toggle('hidden', collapsed);
  const toggleBtn = $('btnToggleTactical');
  if (toggleBtn) {
    toggleBtn.textContent = collapsed ? '▸' : '▾';
    toggleBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
  }
  if ($('tacticalMapTitle')) {
    $('tacticalMapTitle').textContent = tm?.title || 'Anlık Saha Krokisi · Bekleniyor';
  }
  if ($('tacticalMapScale')) {
    $('tacticalMapScale').textContent = tm ? (tm.scaleLabel || '1 kare ≈ 5m') : '';
  }
  const actors = tm ? resolveTacticalActors(tm) : [];
  const allIds = new Set([
    ...actors.map((a) => a.id),
    ...((tm?.props || []).map((p) => p.id)),
    ...((tm?.zones || []).map((z) => z.id))
  ]);
  if (app.selectedTacticalItem && !allIds.has(app.selectedTacticalItem)) {
    app.selectedTacticalItem = null;
  }
  if (!app.selectedTacticalItem && tm) {
    const defaultPick = actors.find((a) => a.side === 'enemy') || actors.find((a) => a.isMe) || (tm.props || []).find((p) => p.kind === 'vehicle') || actors[0];
    if (defaultPick) app.selectedTacticalItem = defaultPick.id;
  }
  if ($('tacticalMapSvg')) {
    $('tacticalMapSvg').innerHTML = buildTacticalMapSvgContent(tm, app.selectedTacticalItem, false);
  }
  if ($('tacticalItemInfo')) {
    $('tacticalItemInfo').innerHTML = formatTacticalDetailHtml(tm, app.selectedTacticalItem);
  }
}

function syncMapSubtabUI() {
  document.querySelectorAll('[data-map-mode]').forEach((b) => {
    b.classList.toggle('active', b.dataset.mapMode === app.mapMode);
  });
  document.querySelectorAll('[data-modal-map-mode]').forEach((b) => {
    b.classList.toggle('active', b.dataset.modalMapMode === app.modalMapMode);
  });
  $('localMapView')?.classList.toggle('hidden', app.mapMode !== 'local');
  $('worldMapView')?.classList.toggle('hidden', app.mapMode !== 'world');
}

function renderMap() {
  $('mapDot')?.classList.toggle('hidden', !app.unreadMapPing || app.activeTab === 'map');
  syncMapSubtabUI();
  renderTacticalMap();
  const m = app.state.map;
  if (m) {
    $('mapTitle').textContent = m.title || 'Sektör Haritası';
    const nodes = m.nodes || [];
    const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
    const activeNode = byId[app.selectedMapNode] || nodes.find((n) => n.status === 'current') || nodes[0];
    if (activeNode) app.selectedMapNode = activeNode.id;

    $('mapSvg').innerHTML = buildLocalMapSvgContent(m, activeNode?.id, false);
    $('mapNodeInfo').innerHTML = formatLocalNodeDetailHtml(activeNode);
  }

  renderWorldMap();
  renderMapModal();
}

function renderWorldMap() {
  const wm = app.state?.worldMap || defaultOfflineState().worldMap;
  const sectors = wm?.sectors || [];
  const byId = Object.fromEntries(sectors.map((s) => [s.id, s]));
  const unlockedCount = sectors.filter((s) => s.status === 'current' || s.status === 'unlocked' || s.status === 'liberated').length;
  $('worldOpenCount').textContent = `${unlockedCount}/${sectors.length} AKTİF`;

  const sel = byId[app.selectedWorldSector] || sectors.find((s) => s.status === 'current') || sectors[0];
  if (sel) app.selectedWorldSector = sel.id;

  $('worldMapSvg').innerHTML = buildWorldMapSvgContent(wm, sel?.id, false);
  $('worldSectorInfo').innerHTML = formatWorldSectorDetailHtml(sel);
}

function renderMapModal() {
  const modal = $('mapModal');
  if (!modal || modal.classList.contains('hidden') || !app.state) return;
  const svg = $('mapModalSvg');
  const info = $('mapModalInfo');
  const list = $('mapModalNodeList');
  const subhead = $('mapModalSubhead');
  const legend = $('mapModalLegend');
  if (!svg || !info || !list) return;

  if (app.modalMapMode === 'tactical') {
    const tm = app.state.tacticalMap || null;
    svg.setAttribute('viewBox', '0 0 100 66');
    svg.innerHTML = buildTacticalMapSvgContent(tm, app.selectedTacticalItem, true);
    if (subhead) {
      subhead.textContent = tm ? `${tm.title || 'Anlık Saha Krokisi'} · ${tm.scaleLabel || '1 kare ≈ 5m'}` : 'Anlık Saha Krokisi';
    }
    info.innerHTML = formatTacticalDetailHtml(tm, app.selectedTacticalItem);
    if (legend) {
      legend.classList.remove('hidden');
      legend.innerHTML = `
        <span><i class="leg-dot current"></i>Sen</span>
        <span><i class="leg-dot objective"></i>Ekip</span>
        <span><i class="leg-dot safe"></i>Dost / Çıkış</span>
        <span><i class="leg-dot danger"></i>Düşman / Tehlike</span>
      `;
    }
    if (!tm) {
      list.innerHTML = '';
    } else {
      const actors = resolveTacticalActors(tm);
      const props = (tm.props || []).filter((p) => p.kind !== 'road');
      const zones = tm.zones || [];
      const rows = [
        ...actors.map((a) => ({
          id: a.id,
          icon: a.isMe ? '⭐' : a.side === 'player' ? '🧭' : a.side === 'enemy' ? '⚠' : '👤',
          label: a.label || a.id,
          tag: a.isMe ? 'SEN' : a.side === 'enemy' ? 'DÜŞMAN' : a.side === 'player' ? 'EKİP' : 'NPC'
        })),
        ...props.map((p) => ({
          id: p.id,
          icon: p.kind === 'vehicle' ? '🚐' : p.kind === 'exit' ? '🚪' : '🛡️',
          label: p.label || p.id,
          tag: p.cover === 'full' ? 'TAM SİPER' : p.cover === 'half' ? 'YARIM SİPER' : ''
        })),
        ...zones.map((z) => ({
          id: z.id,
          icon: z.kind === 'smoke' ? '💨' : z.kind === 'safe' ? '🛡️' : '🎯',
          label: z.label || z.id,
          tag: z.kind === 'smoke' ? 'DUMAN' : 'ALAN'
        }))
      ];
      list.innerHTML = rows.map((r) => `
        <button type="button" class="map-list-btn ${r.id === app.selectedTacticalItem ? 'active' : ''}" data-tac-id="${escapeHtml(r.id)}" data-tac-label="${escapeHtml(r.label)}">
          <span>${r.icon} ${escapeHtml(r.label)}</span>
          ${r.tag ? `<span class="mono" style="font-size:0.64rem; color:var(--text-muted);">${escapeHtml(r.tag)}</span>` : ''}
        </button>
      `).join('');
    }
  } else if (app.modalMapMode === 'world') {
    const wm = app.state.worldMap || defaultOfflineState().worldMap;
    const sectors = wm?.sectors || [];
    const sel = sectors.find((s) => s.id === app.selectedWorldSector) || sectors.find((s) => s.status === 'current') || sectors[0];
    svg.setAttribute('viewBox', '0 0 100 62');
    svg.innerHTML = buildWorldMapSvgContent(wm, sel?.id, true);
    if (subhead) subhead.textContent = 'KÜRESEL DİRENİŞ AĞI · İŞGALİN 20. YILI';
    info.innerHTML = formatWorldSectorDetailHtml(sel);
    if (legend) legend.classList.add('hidden');
    list.innerHTML = sectors.map((s) => `
      <button type="button" class="map-list-btn ${s.id === sel?.id ? 'active' : ''}" data-world-sector="${escapeHtml(s.id)}">
        <span>${escapeHtml(s.name)}</span>
        <span class="mono" style="font-size:0.66rem; color:var(--text-muted);">%${s.control ?? 50}</span>
      </button>
    `).join('');
  } else {
    const m = app.state.map;
    if (!m) return;
    const nodes = m.nodes || [];
    const sel = nodes.find((n) => n.id === app.selectedMapNode) || nodes.find((n) => n.status === 'current') || nodes[0];
    svg.setAttribute('viewBox', '0 0 100 66');
    svg.innerHTML = buildLocalMapSvgContent(m, sel?.id, true);
    if (subhead) subhead.textContent = m.title || 'Sektör Haritası';
    info.innerHTML = formatLocalNodeDetailHtml(sel);
    if (legend) {
      legend.classList.remove('hidden');
      legend.innerHTML = `
        <span><i class="leg-dot current"></i>Aktif Konum</span>
        <span><i class="leg-dot danger"></i>Tehlike / Çatışma</span>
        <span><i class="leg-dot safe"></i>Güvenli / Ziyaret Edildi</span>
        <span><i class="leg-dot objective"></i>Hedef / Söylenti</span>
        <span><i class="leg-dot unknown"></i>Keşfedilmedi</span>
      `;
    }
    list.innerHTML = nodes.map((n) => `
      <button type="button" class="map-list-btn ${n.id === sel?.id ? 'active' : ''}" data-node="${escapeHtml(n.id)}">
        <span>${n.status === 'current' ? '📍 ' : n.type === 'danger' ? '⚠ ' : n.type === 'safe' ? '🛡️ ' : '• '}${escapeHtml(n.label)}</span>
      </button>
    `).join('');
  }
}

function openMapModal(preferredMode = null) {
  if (preferredMode && ['tactical', 'local', 'world'].includes(preferredMode)) {
    app.modalMapMode = preferredMode;
  }
  app.unreadMapPing = false;
  $('mapDot')?.classList.add('hidden');
  syncMapSubtabUI();
  $('mapModal')?.classList.remove('hidden');
  renderMapModal();
}

function closeMapModal() {
  $('mapModal')?.classList.add('hidden');
}

function renderCodex() {
  $('codexDot')?.classList.toggle('hidden', !app.unreadCodex || app.activeTab === 'codex');
  const codex = app.state.codex || { npcs: [], intel: [] };
  const curTurn = app.state.turnNumber || 0;
  const npcsHtml = (codex.npcs || []).map((n) => {
    const facts = Array.isArray(n.facts) ? n.facts : [];
    const unknown = Math.max(0, Math.min(6, Number(n.unknownSlots || 0)));
    const hasFresh = facts.some((f) => !f.public && curTurn > 0 && Number(f.turn || 0) === curTurn);
    const metaBadges = [];
    if (facts.length > 0) metaBadges.push(`<span class="badge cyan">📖 ${facts.length} Kayıt</span>`);
    if (unknown > 0) metaBadges.push(`<span class="badge">🔒 ${unknown} Gizli</span>`);
    if (hasFresh) metaBadges.push('<span class="badge amber">🆕 YENİ</span>');
    return `
      <div class="codex-npc codex-npc-clickable" data-npc-id="${escapeHtml(n.id)}" title="Tam geçmiş dosyasını aç">
        ${n.portrait ? `<img src="${escapeHtml(resolveMediaUrl(n.portrait))}" alt="${escapeHtml(n.name)}" />` : ''}
        <div style="flex:1; min-width:0;">
          <div style="font-weight:700; font-size:0.86rem;">${escapeHtml(n.name)}</div>
          <div class="mono" style="font-size:0.68rem; color:var(--cyan); margin:2px 0 4px;">${escapeHtml(n.role || '')}${n.status ? ` · ${escapeHtml(n.status)}` : ''}</div>
          <div style="font-size:0.76rem; color:var(--text-dim); line-height:1.4;">${escapeHtml(n.notes || '')}</div>
          ${metaBadges.length ? `<div style="display:flex; flex-wrap:wrap; gap:4px; margin-top:6px;">${metaBadges.join('')}</div>` : ''}
          ${n.broadcastVideo ? `<button type="button" class="btn-sm" style="margin-top:6px;" data-play-video="${escapeHtml(n.broadcastVideo)}">📺 Propaganda Yayınını İzle</button>` : ''}
        </div>
      </div>
    `;
  }).join('');

  const intelHtml = (codex.intel || []).map((i) => `
    <div class="codex-intel">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
        <strong style="font-size:0.84rem;">${escapeHtml(i.title)}</strong>
        <span class="badge cyan">${escapeHtml(i.category || 'NOT')}</span>
      </div>
      <div style="font-size:0.77rem; color:var(--text-dim); line-height:1.45;">${escapeHtml(i.body || '')}</div>
    </div>
  `).join('');

  const fallenHtml = (codex.fallen || []).map((f) => `
    <div class="codex-fallen">
      ${f.portrait ? `<img src="${escapeHtml(resolveMediaUrl(f.portrait))}" alt="${escapeHtml(f.name)}" />` : ''}
      <div>
        <div style="font-weight:700; font-size:0.84rem; color:#fca5a5;">${escapeHtml(f.name)}</div>
        <div class="mono" style="font-size:0.66rem; color:var(--text-dim);">${escapeHtml(f.archetype || '')} · Tur #${f.turnDied ?? '?'}</div>
        <div style="font-size:0.74rem; color:var(--text-dim); margin-top:2px;">${escapeHtml(f.cause || '')}</div>
      </div>
    </div>
  `).join('');

  $('tabCodex').innerHTML = `
    <div class="mono" style="font-size:0.72rem; color:var(--amber); margin-bottom:6px;">ÖNEMLİ KİŞİLER</div>
    ${npcsHtml || '<div class="mono" style="font-size:0.75rem; color:var(--text-muted); margin-bottom:10px;">Henüz kayıt yok.</div>'}
    <div class="mono" style="font-size:0.72rem; color:var(--amber); margin:10px 0 6px;">İSTİHBARAT & BELGELER</div>
    ${intelHtml || '<div class="mono" style="font-size:0.75rem; color:var(--text-muted);">Henüz belge yok.</div>'}
    ${fallenHtml ? `<div class="mono" style="font-size:0.72rem; color:#fca5a5; margin:12px 0 6px;">🕯️ KAYIPLAR (KIA)</div>${fallenHtml}` : ''}
  `;
}

// ================= SYNC MY CHARACTER / ACTIONS =================
function pushMyCharacterUpdate() {
  const charObj = buildCharacterObject();
  localStorage.setItem('yd_char_name', charObj.name);
  if (!app.state.players) app.state.players = {};

  if (app.role === 'host') {
    const result = hostApplyCharacter(app.myPlayerId, charObj);
    if (!result.ok) {
      showToast(`Karakter reddedildi: ${result.error}`);
      return false;
    }
    broadcastStateToPeers();
  } else {
    // Same rules the host enforces; the host's next state_sync is authoritative anyway
    const result = applyCharacterRules(app.myPlayerId, charObj, app.state);
    if (!result.ok) {
      showToast(`Karakter reddedildi: ${result.error}`);
      return false;
    }
    app.state.players[app.myPlayerId] = result.player;
    if (app.role === 'client') sendToHost({ type: 'update_character', character: charObj });
  }
  renderAll();
  return true;
}

function sendPlayerWhisper() {
  const toPlayerId = $('whisperTargetSelect').value;
  const text = $('whisperInput').value.trim();
  if (!toPlayerId || !text) return;
  const me = app.state?.players?.[app.myPlayerId];
  const target = app.state?.players?.[toPlayerId];
  const payload = {
    type: 'player_whisper',
    fromPlayerId: app.myPlayerId,
    fromName: me?.name || 'Direnişçi',
    toPlayerId,
    toName: target?.name || toPlayerId,
    text
  };
  $('whisperInput').value = '';
  if (app.role === 'host') {
    hostDispatchPlayerWhisper(payload);
  } else if (app.role === 'client' && !sendToHost(payload)) {
    $('whisperInput').value = text;
    return;
  }
  showToast(`🤫 ${payload.toName} kişisine gizli fısıltı gönderildi.`);
}

function toggleMyReady() {
  const me = app.state.players?.[app.myPlayerId];
  if (!me) return;
  const nextReady = !me.ready;
  const draftAction = composeActionText();
  if (nextReady && !draftAction) {
    showToast('Önce bu tur ne yapacağını kısaca yaz!');
    $('actionInput').focus();
    return;
  }
  me.ready = nextReady;
  me.draftAction = draftAction;
  if (nextReady) notifyMyTyping(false);

  if (app.role === 'host') {
    hostPersistPlayers();
    broadcastStateToPeers();
    renderAll();
    if (nextReady) checkAllPlayersReadyAndSubmit();
  } else if (app.role === 'client') {
    if (!nextReady && app.pendingReady) {
      // Undo a "Hazır" that never reached the host
      app.pendingReady = null;
      renderAll();
      showToast('Bekleyen hazır bilgin iptal edildi.');
      return;
    }
    if (!sendToHost({
      type: 'player_ready',
      playerId: app.myPlayerId,
      ready: nextReady,
      draftAction,
      coverIntent: me.coverIntent ?? null
    }, { silent: nextReady })) {
      if (nextReady) {
        // Weak connection: keep the lock locally and deliver it as soon as the host is back
        app.pendingReady = { turn: app.state.turnNumber ?? 0, draftAction, coverIntent: me.coverIntent ?? null };
        renderAll();
        showToast('📡 Host bağlantısı yok: hazır bilgin bağlantı gelince otomatik gönderilecek.');
        return;
      }
      me.ready = !nextReady;
      return;
    }
    app.pendingReady = null;
    renderAll();
  } else {
    renderAll();
    showToast('Önizleme modunda hamle yerel kaydedildi.');
  }
}

// ================= WIRE UP EVENTS =================
function bindEvents() {
  $('btnHostRoom').addEventListener('click', () => startHostMode());
  $('btnJoinRoom').addEventListener('click', () => startClientMode($('inputRoomCode').value));
  $('inputRoomCode').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') startClientMode($('inputRoomCode').value);
  });
  $('btnSoloPreview').addEventListener('click', () => startSoloPreview());

  $('btnCopyRoomCode').addEventListener('click', () => {
    navigator.clipboard?.writeText(app.roomCode);
    showToast(`Oda kodu kopyalandı: ${app.roomCode}`);
  });
  $('btnHudRoomCopy').addEventListener('click', () => {
    navigator.clipboard?.writeText(app.roomCode);
    showToast(`Oda kodu kopyalandı: ${app.roomCode}`);
  });
  $('btnCopyInviteLink').addEventListener('click', () => {
    const base = location.hostname === 'localhost' || location.hostname === '127.0.0.1'
      ? `https://aga2020.github.io/yeni-duzen-frp/?room=${app.roomCode}`
      : `${location.origin}${location.pathname}?room=${app.roomCode}`;
    navigator.clipboard?.writeText(base);
    showToast('Davet linki kopyalandı!');
  });

  $('btnEnterGameView').addEventListener('click', () => showGameScreen());
  $('btnBackToLobby').addEventListener('click', () => showLobbyScreen());
  $('btnLeaveRoomLobby')?.addEventListener('click', () => leaveOrCloseRoom());
  $('btnLeaveRoomHud')?.addEventListener('click', () => leaveOrCloseRoom());

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };
  $('btnFullscreenLobby')?.addEventListener('click', toggleFullscreen);
  $('btnFullscreenHud')?.addEventListener('click', toggleFullscreen);
  document.addEventListener('fullscreenchange', () => {
    const isFs = Boolean(document.fullscreenElement);
    const label = isFs ? '🗗' : '⛶';
    const title = isFs ? 'Tam ekrandan çık' : 'Tam ekran aç';
    for (const id of ['btnFullscreenLobby', 'btnFullscreenHud']) {
      if ($(id)) {
        $(id).textContent = label;
        $(id).title = title;
      }
    }
  });

  // Character builder delegation
  const syncDraftFullName = () => {
    app.draft.name = formatCharacterName(app.draft.firstName, app.draft.lastName, app.draft.callsign);
  };
  $('charFirstName')?.addEventListener('input', (e) => {
    app.draft.firstName = e.target.value;
    syncDraftFullName();
  });
  $('charLastName')?.addEventListener('input', (e) => {
    app.draft.lastName = e.target.value;
    syncDraftFullName();
  });
  $('charCallsign')?.addEventListener('input', (e) => {
    app.draft.callsign = e.target.value;
    syncDraftFullName();
  });
  $('charAge').addEventListener('input', (e) => {
    const age = Number(e.target.value);
    app.draft.age = age;
    if (!app.draft.locked && Number.isFinite(age) && age >= 18) {
      const matchedGen = age >= 35 ? 'old_world' : age >= 25 ? 'between' : 'occupation_child';
      if (matchedGen !== app.draft.generation) {
        app.draft.generation = matchedGen;
        renderLobby();
      }
    }
  });
  $('charBio').addEventListener('input', (e) => { app.draft.bio = e.target.value; });
  $('charMotive')?.addEventListener('input', (e) => { app.draft.motive = e.target.value; });
  $('temperamentChips')?.addEventListener('click', (e) => {
    if (app.draft.locked) return;
    const chip = e.target.closest('[data-temp]');
    if (!chip) return;
    app.draft.temperament = app.draft.temperament === chip.dataset.temp ? '' : chip.dataset.temp;
    renderLobby();
  });

  $('genCards').addEventListener('click', (e) => {
    if (app.draft.locked) return;
    const card = e.target.closest('[data-gen]');
    if (!card) return;
    app.draft.generation = card.dataset.gen;
    const g = GENERATIONS.find((x) => x.id === app.draft.generation);
    if (g) app.draft.age = g.ageDefault;
    renderLobby();
  });

  $('portraitStrip').addEventListener('click', (e) => {
    if (app.draft.locked) return;
    const btn = e.target.closest('[data-portrait]');
    if (!btn) return;
    app.draft.portrait = btn.dataset.portrait;
    app.draft.portraitManual = true;
    renderLobby();
  });

  $('archCards').addEventListener('click', (e) => {
    if (app.draft.locked) return;
    const card = e.target.closest('[data-arch]');
    if (!card) return;
    app.draft.archetype = card.dataset.arch;
    if (!app.draft.portraitManual) {
      app.draft.portrait = portraitForArchetype(app.draft.archetype);
    }
    renderLobby();
  });

  $('statsBuilder').addEventListener('click', (e) => {
    if (app.draft.locked) return;
    const inc = e.target.closest('[data-stat-inc]');
    const dec = e.target.closest('[data-stat-dec]');
    if (inc) {
      const k = inc.dataset.statInc;
      const spent = Object.values(app.draft.alloc).reduce((a, b) => a + b, 0);
      const comp = computeStats(app.draft.generation, app.draft.alloc);
      if (spent < MAX_FREE_POINTS && comp[k] < 4) {
        app.draft.alloc[k]++;
        renderLobby();
      }
    } else if (dec) {
      const k = dec.dataset.statDec;
      if (app.draft.alloc[k] > -1) {
        app.draft.alloc[k]--;
        renderLobby();
      }
    }
  });

  $('btnLockChar').addEventListener('click', () => {
    syncDraftFullName();
    if (!app.draft.firstName?.trim() && !app.draft.name?.trim()) {
      showToast('Karakterine en azından bir isim yaz!');
      $('charFirstName')?.focus();
      return;
    }
    app.draft.locked = true;
    const wasRespawn = app.respawning;
    if (!pushMyCharacterUpdate()) {
      app.draft.locked = false;
      renderLobby();
      return;
    }
    if (wasRespawn) {
      app.respawning = false;
      showGameScreen();
      showToast('Yeni direnişçi hazır — takviye olarak oyuna döndün!');
    } else {
      showToast('Karakter kilitlendi!');
    }
  });

  $('btnCreateReplacement').addEventListener('click', () => {
    app.respawning = true;
    app.draft = {
      firstName: '',
      lastName: '',
      callsign: '',
      name: '',
      age: 26,
      generation: 'between',
      archetype: 'veteran',
      portrait: portraitForArchetype('veteran'),
      portraitManual: false,
      alloc: { aim: 1, agi: 1, end: 1, int: 1, wil: 0 },
      temperament: '',
      bio: '',
      motive: '',
      locked: false
    };
    showLobbyScreen();
    renderLobby();
    showToast('Yeni çaylak direnişçini oluştur ve kilitle!');
  });

  $('btnSendWhisper').addEventListener('click', () => sendPlayerWhisper());
  $('whisperInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') sendPlayerWhisper();
  });

  $('btnUnlockChar').addEventListener('click', () => {
    app.draft.locked = false;
    pushMyCharacterUpdate();
  });

  const RAND_FIRST_NAMES = ['Kaan', 'Ece', 'Mert', 'Selin', 'Bora', 'Deniz', 'Arda', 'Zeynep', 'Emre', 'Defne', 'Tuna', 'Irmak', 'Volkan', 'Nehir', 'Ozan'];
  const RAND_CALLSIGNS = ['Pas', 'Kıvılcım', 'Gölge', 'Çekiç', 'Frekans', 'Kuzgun', 'Barut', 'Sinyal', 'Kırık', 'Vardiya', 'Kül', 'Şimşek', 'Pusu'];
  const RAND_SURNAMES = ['Demir', 'Kaya', 'Aksoy', 'Yılmaz', 'Arslan', 'Çelik', 'Kurt', 'Şahin', 'Koç', 'Aydın', 'Öztürk', 'Karaca'];
  const RAND_BIOS_BY_ARCH = {
    veteran: [
      'Eski savunma birliğinde görev yaptım; teslimiyet emrinden sonra silahımı gömüp sektörde saklandım.',
      'İşgalin ilk yıllarında barikat tuttum, yıllarca enkaz altında hayatta kalanları eğittim.'
    ],
    smuggler: [
      'Kontrol noktalarından ilaç ve eski yedek parça geçirerek yıllarca hayatta kaldım.',
      'Karaborsa kuryeliği yaparken Sektör 04\'ün bütün arka sokaklarını ve kör kameralarını öğrendim.'
    ],
    medic: [
      'Resmi kliniklerde sivillere yapılan ayrımı görünce yeraltı revirlerine geçtim.',
      'Eski bir acil servis asistanıyım; yıllardır paslı bodrumlarda mermi çıkarıp hayat kurtarıyorum.'
    ],
    techie: [
      'Eski belediye şebeke bakım ekibindeydim, Sektör 04 tünellerini ve kamera hatlarını ezbere bilirim.',
      'Hurdalıklardan topladığım devrelerle tarama dronlarını kör eden sinyal bozucular yapıyorum.'
    ],
    defector: [
      'Asayiş akademisinde iki yıl okudum, kliniklerin arkasında gördüğüm şeyden sonra kaçtım.',
      'İmparatorluk devriyesinde telsiz subayıydım; masum bir mahalleyi mühürleme emrini reddedip firar ettim.'
    ],
    infiltrator: [
      'Kilitli depolardan erzak ve arşiv kaydı çalarak büyüdüm; gölgede kalmak benim tek kuralım.',
      'Yıllarca bilgi tacirlerine çalıştım, kimin kime sattığını herkesten önce duyarım.'
    ]
  };
  const RAND_MOTIVES = [
    'Kardeşim yörünge sevkiyat listesine alındı; onu bulmadan durmayacağım.',
    'Başkan Solberg\'in dev ekranlardaki yalanlarına daha fazla seyirci kalamam.',
    'Eski dünyadan geriye kalan onurumu ve mahallemi geri almak için buradayım.',
    'İşbirlikçilerin bana açtığı borcu ödetmek istiyorum; merhamet aramıyorum.',
    'Bu şehirde özgür nefes alabilecek bir gelecek bırakmadan ölmeyeceğim.'
  ];
  const pickRand = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const makeRandomCharName = () => `${pickRand(RAND_FIRST_NAMES)} "${pickRand(RAND_CALLSIGNS)}" ${pickRand(RAND_SURNAMES)}`;

  function randomizeStatsForGen(genId) {
    const alloc = { aim: 0, agi: 0, end: 0, int: 0, wil: 0 };
    const keys = STATS_META.map((s) => s.key);
    let points = MAX_FREE_POINTS;
    if (Math.random() < 0.45) {
      const flaw = pickRand(keys);
      alloc[flaw] = -1;
      points++;
    }
    while (points > 0) {
      const k = pickRand(keys);
      const comp = computeStats(genId, alloc);
      if (comp[k] < 4) {
        alloc[k]++;
        points--;
      }
    }
    return alloc;
  }

  function randomizeCharPart(part) {
    if (app.draft.locked) return;
    if (part === 'all' || part === 'name') {
      app.draft.firstName = pickRand(RAND_FIRST_NAMES);
      app.draft.lastName = pickRand(RAND_SURNAMES);
      app.draft.callsign = Math.random() < 0.7 ? pickRand(RAND_CALLSIGNS) : '';
      syncDraftFullName();
    }
    if (part === 'all' || part === 'gen') {
      const gen = pickRand(GENERATIONS);
      const ageRange = gen.id === 'old_world' ? [36, 56] : gen.id === 'between' ? [25, 34] : [18, 24];
      app.draft.generation = gen.id;
      app.draft.age = ageRange[0] + Math.floor(Math.random() * (ageRange[1] - ageRange[0] + 1));
      // Keep stats valid if new generation pushed any stat over +4
      if (validateAlloc(app.draft.generation, app.draft.alloc)) {
        app.draft.alloc = randomizeStatsForGen(app.draft.generation);
      }
    }
    if (part === 'all' || part === 'arch') {
      const arch = pickRand(ARCHETYPES);
      app.draft.archetype = arch.id;
      if (part === 'all' || !app.draft.portraitManual) {
        app.draft.portrait = portraitForArchetype(arch.id);
        app.draft.portraitManual = false;
      }
    }
    if (part === 'portrait') {
      const others = PORTRAIT_PRESETS.filter((p) => p.url !== app.draft.portrait);
      const chosen = pickRand(others.length ? others : PORTRAIT_PRESETS);
      app.draft.portrait = chosen.url;
      app.draft.portraitManual = true;
    }
    if (part === 'all' || part === 'stats') {
      app.draft.alloc = randomizeStatsForGen(app.draft.generation);
    }
    if (part === 'all' || part === 'temperament') {
      const others = TEMPERAMENTS.filter((t) => t.label !== app.draft.temperament);
      app.draft.temperament = pickRand(others.length ? others : TEMPERAMENTS).label;
    }
    if (part === 'all' || part === 'bio') {
      const pool = RAND_BIOS_BY_ARCH[app.draft.archetype] || RAND_BIOS_BY_ARCH.veteran;
      const others = pool.filter((b) => b !== app.draft.bio);
      app.draft.bio = pickRand(others.length ? others : pool);
    }
    if (part === 'all' || part === 'motive') {
      const others = RAND_MOTIVES.filter((m) => m !== app.draft.motive);
      app.draft.motive = pickRand(others.length ? others : RAND_MOTIVES);
    }
    renderLobby();
    audio.playDiceRoll();
    if (part === 'all') showToast('🎲 Rastgele direnişçi oluşturuldu!');
  }

  $('btnRandomizeChar').addEventListener('click', () => randomizeCharPart('all'));
  $('lobbyScreen')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-rand-part]');
    if (!btn || btn.disabled) return;
    randomizeCharPart(btn.dataset.randPart);
  });

  $('btnStartCampaign').addEventListener('click', () => {
    const allPlayers = Object.values(app.state?.players || {});
    const unlockedOthers = allPlayers.filter((p) => p.id !== app.myPlayerId && !p.locked);
    const totalCount = Math.max(1, allPlayers.length);
    const confirmMsg = unlockedOthers.length > 0
      ? `⚠ ${unlockedOthers.length} oyuncu henüz karakterini kilitlemedi (${unlockedOthers.map((p) => p.name).join(', ')}).\n\nYine de operasyonu başlatmak istediğine emin misin?`
      : `Tüm ekip hazır (${totalCount}/${totalCount}). Operasyonu başlatmak istediğine emin misin?`;
    if (!window.confirm(confirmMsg)) return;

    if (!app.draft.locked) {
      app.draft.locked = true;
      pushMyCharacterUpdate();
    }
    showGameScreen();
    if ((app.state?.turnNumber || 0) <= 1 && !sessionStorage.getItem('yd_intro_played')) {
      openIntroSequence(false);
    }
    if (app.role === 'host') {
      hostSubmitTurnToBridge({
        eventType: 'start_campaign',
        actions: [{
          playerId: app.myPlayerId,
          playerName: 'HOST',
          text: 'Tüm ekip sivil örtüyle (ateşli silah yok) araçta; hedef çatışmadan kaçınarak Sektör 04 Direniş HQ\'ya sessizce ulaşmak. Açılış sekansını başlat.'
        }]
      });
    }
  });

  // HUD controls
  $('btnToggleReady').addEventListener('click', () => toggleMyReady());
  $('actionInput').addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.key === 'Enter') toggleMyReady();
  });
  $('actionInput').addEventListener('input', (e) => {
    notifyMyTyping(Boolean(e.target.value.trim()));
    updateComposerNudge();
    saveComposerDraft();
  });
  $('speechInput')?.addEventListener('keydown', (e) => {
    if ((e.ctrlKey && e.key === 'Enter') || e.key === 'Enter') {
      e.preventDefault();
      if (e.ctrlKey) toggleMyReady();
      else $('actionInput').focus();
    }
  });
  $('speechInput')?.addEventListener('input', () => {
    updateComposerNudge();
    saveComposerDraft();
  });
  $('styleChips')?.addEventListener('click', (e) => {
    const chip = e.target.closest('.quick-chip[data-style]');
    if (!chip || chip.disabled) return;
    setActionStyle(chip.getAttribute('aria-pressed') === 'true' ? '' : chip.dataset.style);
    updateComposerNudge();
    saveComposerDraft();
  });
  $('actionInput').addEventListener('blur', () => {
    notifyMyTyping(false);
  });

  $('btnForceSubmitTurn').addEventListener('click', () => {
    if (app.role !== 'host') return;
    const me = app.state.players?.[app.myPlayerId];
    if (me && $('actionInput').value.trim()) {
      me.draftAction = composeActionText();
      me.ready = true;
    }
    const players = Object.values(app.state.players || {}).filter((p) => p.alive !== false);
    const actions = players.map((p) => ({
      playerId: p.id,
      playerName: p.name,
      cover: p.cover,
      coverIntent: p.coverIntent ?? null,
      text: p.draftAction || '(Pozisyonunu koruyor / bekliyor)'
    }));
    hostSubmitTurnToBridge({ eventType: 'player_turn', actions });
  });

  // Click inventory item -> insert into action composer
  $('myInventoryList').addEventListener('click', (e) => {
    // Item use controls (Kullan → pick target → queued for this turn)
    const openBtn = e.target.closest('[data-use-open]');
    const targetBtn = e.target.closest('[data-use-target]');
    const giveOpenBtn = e.target.closest('[data-give-open]');
    const giveTargetBtn = e.target.closest('[data-give-target]');
    if (openBtn) {
      app.givePickerFor = null;
      app.usePickerFor = openBtn.dataset.useOpen;
      renderSquadAndSheet();
      return;
    }
    if (targetBtn) {
      app.usePickerFor = null;
      queueItemUse(targetBtn.dataset.useItem, targetBtn.dataset.useTarget);
      return;
    }
    if (e.target.closest('[data-use-close]')) {
      app.usePickerFor = null;
      renderSquadAndSheet();
      return;
    }
    if (e.target.closest('[data-use-cancel]')) {
      queueItemUse(null, null);
      return;
    }
    if (giveOpenBtn) {
      app.usePickerFor = null;
      app.givePickerFor = giveOpenBtn.dataset.giveOpen;
      renderSquadAndSheet();
      return;
    }
    if (giveTargetBtn) {
      app.givePickerFor = null;
      transferItemToTeammate(giveTargetBtn.dataset.giveItem, giveTargetBtn.dataset.giveTarget);
      return;
    }
    if (e.target.closest('[data-give-close]')) {
      app.givePickerFor = null;
      renderSquadAndSheet();
      return;
    }
    const card = e.target.closest('[data-inv-name]');
    if (!card) return;
    const input = $('actionInput');
    if (input.disabled) return;
    const name = card.dataset.invName;
    const type = card.dataset.invType;
    const snippet = type === 'weapon'
      ? `${name} ile ateş ediyorum: `
      : `${name} kullanıyorum: `;
    input.value = input.value.trim() ? `${input.value.trim()} ${snippet}` : snippet;
    input.focus();
  });

  // In-game Profile Editor Modal (Name, Bio, Portrait)
  function renderProfilePortraitStrip() {
    const strip = $('profilePortraitStrip');
    if (!strip) return;
    const active = app.profilePortraitDraft || PORTRAIT_PRESETS[0].url;
    strip.innerHTML = PORTRAIT_PRESETS.map((pt) => `
      <button type="button" class="portrait-opt ${active === pt.url ? 'selected' : ''}" data-profile-portrait="${pt.url}" title="${escapeHtml(pt.label)}">
        <img src="${pt.url}" alt="${escapeHtml(pt.label)}" />
      </button>
    `).join('');
  }

  function openProfileModal() {
    const me = app.state?.players?.[app.myPlayerId];
    if (!me) return;
    $('profileNameInput').value = me.name || app.draft.name || '';
    if ($('profileTemperamentInput')) $('profileTemperamentInput').value = me.temperament || app.draft.temperament || '';
    $('profileBioInput').value = me.bio || app.draft.bio || '';
    if ($('profileMotiveInput')) $('profileMotiveInput').value = me.motive || app.draft.motive || '';
    app.profilePortraitDraft = me.portrait || portraitForArchetype(me.archetypeId);
    renderProfilePortraitStrip();
    $('profileModal')?.classList.remove('hidden');
    $('profileNameInput')?.focus();
  }

  function closeProfileModal() {
    $('profileModal')?.classList.add('hidden');
  }

  function saveProfileModal() {
    const name = ($('profileNameInput')?.value || '').trim().slice(0, 64);
    if (!name) {
      showToast('Karakterine bir ad/kod adı yaz!');
      $('profileNameInput')?.focus();
      return;
    }
    const split = splitCharacterName(name);
    const bio = ($('profileBioInput')?.value || '').trim().slice(0, 600);
    const temperament = ($('profileTemperamentInput')?.value || '').trim().slice(0, 48);
    const motive = ($('profileMotiveInput')?.value || '').trim().slice(0, 220);
    app.draft.name = name;
    app.draft.firstName = split.firstName;
    app.draft.lastName = split.lastName;
    app.draft.callsign = split.callsign;
    app.draft.temperament = temperament;
    app.draft.bio = bio;
    app.draft.motive = motive;
    if (app.profilePortraitDraft) {
      app.draft.portrait = app.profilePortraitDraft;
      app.draft.portraitManual = true;
    }
    try { localStorage.setItem('yd_char_name', name); } catch { /* ignore */ }
    if (pushMyCharacterUpdate()) {
      closeProfileModal();
      showToast('✓ Karakter profili güncellendi!');
    }
  }

  $('btnEditProfile')?.addEventListener('click', openProfileModal);
  $('btnCloseProfile')?.addEventListener('click', closeProfileModal);
  $('btnCancelProfile')?.addEventListener('click', closeProfileModal);
  $('btnSaveProfile')?.addEventListener('click', saveProfileModal);
  $('btnRandProfileName')?.addEventListener('click', () => {
    $('profileNameInput').value = makeRandomCharName();
    audio.playDiceRoll();
  });
  $('profilePortraitStrip')?.addEventListener('click', (e) => {
    const opt = e.target.closest('[data-profile-portrait]');
    if (!opt) return;
    app.profilePortraitDraft = opt.dataset.profilePortrait;
    renderProfilePortraitStrip();
  });
  $('profileModal')?.addEventListener('click', (e) => {
    if (e.target === $('profileModal')) closeProfileModal();
  });
  $('profileNameInput')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') saveProfileModal();
  });

  async function handleBioPolishClick({ textareaId, btnId, undoBtnId, undoKey, onApply }) {
    const ta = $(textareaId);
    const btn = $(btnId);
    const undoBtn = $(undoBtnId);
    if (!ta || !btn) return;
    const raw = ta.value.trim();
    if (!raw) {
      showToast('Önce biyografi kutusuna en az birkaç kelime yaz!');
      ta.focus();
      return;
    }
    const prevText = btn.textContent;
    btn.disabled = true;
    btn.textContent = '✨ Yazılıyor...';
    const me = app.state?.players?.[app.myPlayerId];
    const gen = GENERATIONS.find((g) => g.id === (me?.generationId || app.draft.generation));
    const arch = ARCHETYPES.find((a) => a.id === (me?.archetypeId || app.draft.archetype));
    const isProfile = textareaId === 'profileBioInput';
    const res = await requestBioPolish({
      name: (isProfile ? $('profileNameInput')?.value : formatCharacterName($('charFirstName')?.value, $('charLastName')?.value, $('charCallsign')?.value)) || me?.name || app.draft.name,
      age: me?.age || app.draft.age,
      generation: gen?.label || me?.generation || '',
      archetype: arch?.label || me?.archetype || '',
      temperament: (isProfile ? $('profileTemperamentInput')?.value : app.draft.temperament) || me?.temperament || '',
      motive: (isProfile ? $('profileMotiveInput')?.value : $('charMotive')?.value) || me?.motive || app.draft.motive || '',
      bio: raw
    });
    btn.disabled = false;
    btn.textContent = prevText;
    if (!res?.ok || !res.bio) {
      showToast(res?.error || 'Biyografi zenginleştirilemedi.');
      return;
    }
    app[undoKey] = raw;
    undoBtn?.classList.remove('hidden');
    ta.value = res.bio;
    onApply?.(res.bio);
    showToast('✨ Biyografi evren lore\'una uyarlandı! Beğenmezsen ↺ ile geri alabilirsin.');
  }

  $('btnPolishCharBio')?.addEventListener('click', () => {
    if (app.draft.locked) return;
    handleBioPolishClick({
      textareaId: 'charBio',
      btnId: 'btnPolishCharBio',
      undoBtnId: 'btnUndoCharBio',
      undoKey: 'charBioUndo',
      onApply: (bio) => { app.draft.bio = bio; }
    });
  });
  $('btnUndoCharBio')?.addEventListener('click', () => {
    if (app.draft.locked || app.charBioUndo === null) return;
    $('charBio').value = app.charBioUndo;
    app.draft.bio = app.charBioUndo;
    app.charBioUndo = null;
    $('btnUndoCharBio')?.classList.add('hidden');
  });

  $('btnPolishProfileBio')?.addEventListener('click', () => {
    handleBioPolishClick({
      textareaId: 'profileBioInput',
      btnId: 'btnPolishProfileBio',
      undoBtnId: 'btnUndoProfileBio',
      undoKey: 'profileBioUndo'
    });
  });
  $('btnUndoProfileBio')?.addEventListener('click', () => {
    if (app.profileBioUndo === null) return;
    $('profileBioInput').value = app.profileBioUndo;
    app.profileBioUndo = null;
    $('btnUndoProfileBio')?.classList.add('hidden');
  });

  // Visual Novel Stage Controls, Log Modal & Clickable NPC Popups
  $('btnVnPrev')?.addEventListener('click', () => stepVn(-1));
  $('btnVnNext')?.addEventListener('click', () => stepVn(1));
  $('btnVnLatest')?.addEventListener('click', () => jumpVnLatest());
  $('vnText')?.addEventListener('click', (e) => {
    if (e.target.closest('[data-npc-id], button, a')) return;
    if (window.getSelection?.().toString()) return;
    const entries = getStoryEntries();
    if (app.vnIndex < entries.length - 1) stepVn(1);
  });
  $('btnOpenLog')?.addEventListener('click', openLogModal);
  $('btnCloseLog')?.addEventListener('click', closeLogModal);
  $('logModal')?.addEventListener('click', (e) => {
    if (e.target === $('logModal')) closeLogModal();
  });
  $('btnCloseNpc')?.addEventListener('click', closeNpcModal);
  $('npcModal')?.addEventListener('click', (e) => {
    if (e.target === $('npcModal')) closeNpcModal();
  });

  // Teammate Loadout Inspector Modal
  $('btnCloseTeammate')?.addEventListener('click', closeTeammateModal);
  $('teammateModal')?.addEventListener('click', (e) => {
    if (e.target === $('teammateModal')) closeTeammateModal();
  });

  // Map Tactical Ping & Battlemap Action button delegation
  document.addEventListener('click', (e) => {
    const pingBtn = e.target.closest('[data-ping-mode]');
    if (pingBtn) {
      e.stopPropagation();
      sendMapPing(pingBtn.dataset.pingMode, pingBtn.dataset.pingTarget, pingBtn.dataset.pingLabel);
      return;
    }
    const tacActionBtn = e.target.closest('[data-tac-action]');
    if (tacActionBtn) {
      e.stopPropagation();
      const input = $('actionInput');
      if (!input || input.disabled) {
        showToast('Şu an hamle yazılamıyor.');
        return;
      }
      const snippet = tacActionBtn.dataset.tacAction || '';
      input.value = input.value.trim() ? `${input.value.trim()} ${snippet}` : snippet;
      closeMapModal();
      input.focus();
      notifyMyTyping(true);
      return;
    }
  });

  // Promotion Modal
  $('promoAlertWrap')?.addEventListener('click', (e) => {
    if (e.target.closest('#btnOpenPromotion')) openPromotionModal();
  });
  $('btnClosePromotion')?.addEventListener('click', closePromotionModal);
  $('promotionModal')?.addEventListener('click', (e) => {
    if (e.target === $('promotionModal')) closePromotionModal();
  });
  $('promotionModalBody')?.addEventListener('click', (e) => {
    const statBtn = e.target.closest('[data-promo-stat]');
    if (statBtn && !statBtn.disabled) {
      app.promoSelectedStat = statBtn.dataset.promoStat;
      renderPromotionModal();
      return;
    }
    const perkBtn = e.target.closest('[data-promo-perk]');
    if (perkBtn && !perkBtn.disabled) {
      app.promoSelectedPerk = perkBtn.dataset.promoPerk;
      renderPromotionModal();
      return;
    }
    if (e.target.closest('#btnCancelPromotion')) {
      closePromotionModal();
      return;
    }
    if (e.target.closest('#btnConfirmPromotion')) {
      submitPromotionClaim();
    }
  });
  document.addEventListener('click', (e) => {
    const npcBtn = e.target.closest('[data-npc-id]');
    if (npcBtn && npcBtn.dataset.npcId && !e.target.closest('[data-play-video]')) {
      e.stopPropagation();
      openNpcModal(npcBtn.dataset.npcId);
      return;
    }
    const vidBtn = e.target.closest('#npcModal [data-play-video]');
    if (vidBtn) {
      closeNpcModal();
      const url = resolveMediaUrl(vidBtn.dataset.playVideo);
      $('lightboxImg').classList.add('hidden');
      $('lightboxVideo').classList.remove('hidden');
      $('lightboxVideo').src = url;
      $('lightboxVideo').muted = false;
      audio.applyVideoVolumes();
      $('lightboxVideo').play().catch(() => {});
      $('lightbox').classList.remove('hidden');
    }
  });
  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if ($('gameScreen')?.classList.contains('hidden')) return;
    const anyModalOpen = ['logModal', 'npcModal', 'promotionModal', 'teammateModal', 'mapModal', 'profileModal', 'recapModal', 'savesModal', 'patchNotes', 'lightbox', 'introOverlay']
      .some((id) => $(id) && !$(id).classList.contains('hidden'));
    if (anyModalOpen) return;
    if (e.key === 'ArrowRight' || e.key === ' ') {
      const entries = getStoryEntries();
      if (app.vnIndex < entries.length - 1) {
        e.preventDefault();
        stepVn(1);
      }
    } else if (e.key === 'ArrowLeft') {
      if (app.vnIndex > 0) {
        e.preventDefault();
        stepVn(-1);
      }
    }
  });

  $('btnStagePlayPause').addEventListener('click', () => {
    const vid = $('stageVideo');
    if (vid.paused) {
      vid.play().catch(() => {});
      $('btnStagePlayPause').textContent = '⏸️';
    } else {
      vid.pause();
      $('btnStagePlayPause').textContent = '▶️';
    }
  });

  $('btnStageMute').addEventListener('click', () => {
    const vid = $('stageVideo');
    vid.muted = !vid.muted;
    audio.applyVideoVolumes();
    $('btnStageMute').textContent = vid.muted ? '🔇 Klip Sesi' : '🔊 Klip Sesi';
  });

  $('tabCodex').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-play-video]');
    if (!btn) return;
    const url = resolveMediaUrl(btn.dataset.playVideo);
    $('lightboxImg').classList.add('hidden');
    $('lightboxVideo').classList.remove('hidden');
    $('lightboxVideo').src = url;
    $('lightboxVideo').muted = false;
    $('lightboxVideo').play().catch(() => {});
    $('lightbox').classList.remove('hidden');
  });

  // Tabs
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      app.activeTab = btn.dataset.tab;
      $('tabWhispers').classList.toggle('hidden', app.activeTab !== 'whispers');
      $('tabMap').classList.toggle('hidden', app.activeTab !== 'map');
      $('tabCodex').classList.toggle('hidden', app.activeTab !== 'codex');
      if (app.activeTab === 'whispers') {
        app.unreadWhispers = 0;
        renderWhispers();
      } else if (app.activeTab === 'map') {
        app.unreadMapPing = false;
        renderMap();
      } else if (app.activeTab === 'codex') {
        app.unreadCodex = false;
        renderCodex();
      }
    });
  });

  // Map click, pinned tactical controls, modal expand & local/world subtab toggle
  $('btnExpandTactical')?.addEventListener('click', () => openMapModal('tactical'));
  $('btnToggleTactical')?.addEventListener('click', () => {
    const tm = app.state?.tacticalMap || null;
    const currentlyCollapsed = app.tacticalCollapsed !== null ? app.tacticalCollapsed : !tm;
    app.tacticalCollapsed = !currentlyCollapsed;
    renderTacticalMap();
  });
  $('btnExpandMap')?.addEventListener('click', () => openMapModal(app.mapMode));
  $('btnCloseMap')?.addEventListener('click', closeMapModal);
  $('mapModal')?.addEventListener('click', (e) => {
    if (e.target === $('mapModal')) closeMapModal();
  });

  const handleTacticalItemPick = (e) => {
    const tacEl = e.target.closest('[data-tac-id]');
    if (!tacEl) return;
    app.selectedTacticalItem = tacEl.dataset.tacId;
    renderTacticalMap();
    renderMapModal();
  };
  const handleLocalNodePick = (e) => {
    const nodeEl = e.target.closest('[data-node]');
    if (!nodeEl) return;
    app.selectedMapNode = nodeEl.dataset.node;
    renderMap();
  };
  const handleWorldSectorPick = (e) => {
    const secEl = e.target.closest('[data-world-sector]');
    if (!secEl) return;
    app.selectedWorldSector = secEl.dataset.worldSector;
    renderWorldMap();
    renderMapModal();
  };
  $('tacticalMapSvg')?.addEventListener('click', handleTacticalItemPick);
  $('mapSvg').addEventListener('click', handleLocalNodePick);
  $('worldMapSvg').addEventListener('click', handleWorldSectorPick);
  $('mapModalSvg')?.addEventListener('click', (e) => {
    handleTacticalItemPick(e);
    handleLocalNodePick(e);
    handleWorldSectorPick(e);
  });
  const handleMapRightClickPing = (e) => {
    const tacEl = e.target.closest('[data-tac-id]');
    if (tacEl) {
      e.preventDefault();
      sendMapPing('tactical', tacEl.dataset.tacId, tacEl.dataset.tacLabel || tacEl.dataset.tacId);
      return;
    }
    const localEl = e.target.closest('[data-node]');
    if (localEl) {
      e.preventDefault();
      sendMapPing('local', localEl.dataset.node, localEl.dataset.nodeLabel || localEl.dataset.node);
      return;
    }
    const worldEl = e.target.closest('[data-world-sector]');
    if (worldEl) {
      e.preventDefault();
      sendMapPing('world', worldEl.dataset.worldSector, worldEl.dataset.sectorLabel || worldEl.dataset.worldSector);
    }
  };
  $('tacticalMapSvg')?.addEventListener('contextmenu', handleMapRightClickPing);
  $('mapSvg').addEventListener('contextmenu', handleMapRightClickPing);
  $('worldMapSvg').addEventListener('contextmenu', handleMapRightClickPing);
  $('mapModalSvg')?.addEventListener('contextmenu', handleMapRightClickPing);
  $('mapModalNodeList')?.addEventListener('click', (e) => {
    handleTacticalItemPick(e);
    handleLocalNodePick(e);
    handleWorldSectorPick(e);
  });

  document.querySelectorAll('[data-map-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      app.mapMode = btn.dataset.mapMode;
      syncMapSubtabUI();
      if (app.state) renderMap();
    });
  });

  document.querySelectorAll('[data-modal-map-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      app.modalMapMode = btn.dataset.modalMapMode;
      syncMapSubtabUI();
      renderMapModal();
    });
  });

  // Audio & 3-Channel Split Mixer & TTS
  const syncMixerUI = () => {
    const aSlider = $('audioVolSlider');
    const nSlider = $('narrationVolSlider');
    const vSlider = $('videoVolSlider');
    if (aSlider) aSlider.value = String(audio.ambientVolume);
    if (nSlider) nSlider.value = String(audio.narrationVolume);
    if (vSlider) vSlider.value = String(audio.videoVolume);
    if ($('ambientVolPct')) $('ambientVolPct').textContent = `${Math.round(audio.ambientVolume * 100)}%`;
    if ($('narrationVolPct')) $('narrationVolPct').textContent = `${Math.round(audio.narrationVolume * 100)}%`;
    if ($('videoVolPct')) $('videoVolPct').textContent = `${Math.round(audio.videoVolume * 100)}%`;
    audio.applyVideoVolumes();
  };
  syncMixerUI();
  $('btnAudioToggle').addEventListener('click', () => {
    const on = audio.toggle();
    $('btnAudioToggle').textContent = on ? '🔊' : '🔇';
    if (on && app.state?.sector?.ambientMood) {
      audio.setMood(app.state.sector.ambientMood);
    }
  });
  $('btnMixerToggle')?.addEventListener('click', (e) => {
    e.stopPropagation();
    $('audioMixerPop')?.classList.toggle('hidden');
  });
  $('audioMixerPop')?.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', () => $('audioMixerPop')?.classList.add('hidden'));
  $('audioVolSlider').addEventListener('input', (e) => {
    audio.setAmbientVolume(e.target.value);
    syncMixerUI();
  });
  $('narrationVolSlider')?.addEventListener('input', (e) => {
    audio.setNarrationVolume(e.target.value);
    syncMixerUI();
  });
  $('videoVolSlider')?.addEventListener('input', (e) => {
    audio.setVideoVolume(e.target.value);
    syncMixerUI();
  });
  $('btnTtsToggle').addEventListener('click', () => {
    audio.ttsEnabled = !audio.ttsEnabled;
    if (!audio.ttsEnabled) audio.stopNarration();
    $('btnTtsToggle').textContent = audio.ttsEnabled ? '🎙️ Anlatıcı: ON' : '🔇 Anlatıcı: OFF';
    if (app.role === 'client') {
      sendToHost({ type: 'client_prefs', ttsEnabled: audio.ttsEnabled }, { silent: true });
    }
  });
  $('btnStopNarration')?.addEventListener('click', () => audio.stopNarration());
  audio.onNarrationChange = (_entryId, playing) => {
    $('btnStopNarration')?.classList.toggle('hidden', !playing);
    if (app.state) renderFeed();
    if ($('recapModal') && !$('recapModal').classList.contains('hidden')) renderRecapModal();
  };
  const handleAudioPlayBtn = (e) => {
    const btn = e.target.closest('[data-play-audio]');
    if (!btn) return;
    const id = btn.dataset.playAudio;
    if (audio.narrationId === id) {
      audio.stopNarration();
      return;
    }
    const entry = (app.state?.feed || []).find((it) => it.id === id);
    if (!entry?.audioUrl) return;
    if (!isAudioPlayable(entry.audioUrl)) {
      requestMediaFromHost(entry.audioUrl, { id, filter: entry.audioFilter || 'clean' });
      return;
    }
    app.playedAudioIds.add(id);
    audio.playNarrationAudio(id, resolveMediaUrl(entry.audioUrl), entry.audioFilter || 'clean');
  };
  $('feedList')?.addEventListener('click', handleAudioPlayBtn);
  $('vnDialogueBox')?.addEventListener('click', handleAudioPlayBtn);

  // Host AFK toggle & Teammate Loadout Inspector on squad cards
  $('hudSquadList')?.addEventListener('click', (e) => {
    const inspectBtn = e.target.closest('[data-inspect-player]');
    if (inspectBtn) {
      openTeammateModal(inspectBtn.dataset.inspectPlayer);
      return;
    }
    const btn = e.target.closest('[data-toggle-afk]');
    if (!btn) return;
    togglePlayerAfk(btn.dataset.toggleAfk);
  });

  // Recap ("Önceki Bölümde...") Modal
  $('btnRecap')?.addEventListener('click', () => openRecapModal());
  $('btnCloseRecap')?.addEventListener('click', () => closeRecapModal());
  $('recapModal')?.addEventListener('click', (e) => {
    if (e.target === $('recapModal')) closeRecapModal();
  });
  $('recapModalBody')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-play-recap-audio]');
    if (!btn) return;
    const recapUrl = app.state?.recap?.audioUrl;
    if (!recapUrl) return;
    if (audio.narrationId === '__recap__') {
      audio.stopNarration();
      return;
    }
    if (!isAudioPlayable(recapUrl)) {
      requestMediaFromHost(recapUrl, { id: '__recap__', filter: 'clean' });
      return;
    }
    audio.playNarrationAudio('__recap__', resolveMediaUrl(recapUrl), 'clean');
  });

  // Saves / Reset Modal (Host only)
  $('btnSavesLobby')?.addEventListener('click', () => openSavesModal());
  $('btnSavesHud')?.addEventListener('click', () => openSavesModal());
  $('btnCloseSaves')?.addEventListener('click', () => closeSavesModal());
  $('savesModal')?.addEventListener('click', (e) => {
    if (e.target === $('savesModal')) closeSavesModal();
  });
  $('btnCreateSave')?.addEventListener('click', () => createCampaignSave());
  $('btnRefreshWriting')?.addEventListener('click', () => refreshWritingReport());
  $('btnEndSession')?.addEventListener('click', () => endSession());
  $('btnDownloadStory')?.addEventListener('click', () => downloadStoryBook());
  $('lowBandwidthToggle')?.addEventListener('change', (e) => {
    app.lowBandwidth = Boolean(e.target.checked);
    app.uploadBudget = null;
    try { localStorage.setItem('yd_low_bandwidth', app.lowBandwidth ? '1' : '0'); } catch { /* ignore */ }
    showToast(app.lowBandwidth
      ? '📶 Zayıf Bağlantı Modu açık: medya yavaş ve sınırlı gider, sesler istenince gönderilir.'
      : '📶 Zayıf Bağlantı Modu kapalı: medya tam hızla, sesler otomatik gönderilir.');
  });
  $('btnResetCampaign')?.addEventListener('click', () => resetCampaign());
  $('savesList')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-load-save]');
    if (!btn) return;
    loadCampaignSave(btn.dataset.loadSave);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      $('audioMixerPop')?.classList.add('hidden');
      if ($('recapModal') && !$('recapModal').classList.contains('hidden')) closeRecapModal();
      if ($('savesModal') && !$('savesModal').classList.contains('hidden')) closeSavesModal();
      if ($('profileModal') && !$('profileModal').classList.contains('hidden')) closeProfileModal();
      if ($('logModal') && !$('logModal').classList.contains('hidden')) closeLogModal();
      if ($('npcModal') && !$('npcModal').classList.contains('hidden')) closeNpcModal();
      if ($('promotionModal') && !$('promotionModal').classList.contains('hidden')) closePromotionModal();
      if ($('teammateModal') && !$('teammateModal').classList.contains('hidden')) closeTeammateModal();
      if ($('mapModal') && !$('mapModal').classList.contains('hidden')) closeMapModal();
    }
  });

  // Lightbox
  $('btnExpandMedia').addEventListener('click', () => {
    const sc = app.state?.scene || {};
    const resolved = resolveMediaUrl(sc.mediaUrl || 'assets/scene_opening_convoy.jpg');
    const isVideo = sc.mediaType === 'video' || /\.(mp4|webm)(\?|$)/i.test(resolved);
    $('lightboxImg').classList.toggle('hidden', isVideo);
    $('lightboxVideo').classList.toggle('hidden', !isVideo);
    if (isVideo) $('lightboxVideo').src = resolved;
    else $('lightboxImg').src = resolved;
    $('lightbox').classList.remove('hidden');
  });
  $('lightbox').addEventListener('click', () => {
    $('lightbox').classList.add('hidden');
    $('lightboxVideo').pause();
  });

  // 30s Chapter 1 Cinematic Intro + Campaign Log Export
  $('btnPlayIntro')?.addEventListener('click', () => openIntroSequence(false));
  $('btnExportLog')?.addEventListener('click', () => exportCampaignLogMarkdown());
  for (const id of ['btnDiagnosticsEntry', 'btnDiagnosticsLobby', 'btnDiagnosticsHud']) {
    $(id)?.addEventListener('click', exportHostDiagnostics);
  }
  $('btnIntroSkip')?.addEventListener('click', () => closeIntroSequence());
  $('btnIntroNext')?.addEventListener('click', () => jumpIntroNextChapter());
  $('btnIntroMute')?.addEventListener('click', () => {
    const vid = $('introVideo');
    if (!vid) return;
    vid.muted = !vid.muted;
    $('btnIntroMute').textContent = vid.muted ? '🔇 Ses Kapalı (Aç)' : '🔊 Ses Açık';
  });
  $('introVideo')?.addEventListener('timeupdate', () => syncIntroOverlays());
  $('introVideo')?.addEventListener('ended', () => closeIntroSequence());
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('introOverlay') && !$('introOverlay').classList.contains('hidden')) {
      closeIntroSequence();
    }
  });
}

// ================= 57s NARRATED CINEMATIC INTRO & LOG EXPORT =================
const INTRO_MASTER_SRC = 'assets/intro_chapter1.mp4?v=3.32';
const INTRO_CHAPTERS = [
  {
    start: 0.0,
    kicker: 'İŞGALİN 20. YILI · YÖRÜNGE',
    title: 'Gökyüzündeki Gölge',
    subtitle: 'Yirmi yıl önce gökyüzü bir daha açılmamak üzere kapandı. Gelmeleri bir gece sürdü… insanlığın diz çökmesi üç gün.'
  },
  {
    start: 13.2,
    kicker: 'SEKTÖR 04 · SOKAK DÜZENİ',
    title: 'Uzaylı Gözetmenler ve Asayiş',
    subtitle: 'Sokakları insan işbirlikçilere, gökyüzünü dronlara bıraktılar. Ama her kontrol noktasının arkasında, soğuk gözleri hâlâ üzerimizde.'
  },
  {
    start: 26.9,
    kicker: 'ZORUNLU YAYIN · MERKEZ KULE',
    title: 'Chairman Henrik Solberg',
    subtitle: 'Ekranlardaki kuklaları buna "Yeni Düzen" diyor. Güvence, barış… ve itaat.'
  },
  {
    start: 35.7,
    kicker: 'YERALTI HATTI · İSTASYON 9',
    title: 'Direniş Karargâhı',
    subtitle: 'Ama rayların altında, paslı eski dünya silahları ve kırık frekanslarla hâlâ nefes alan birileri var.'
  },
  {
    start: 46.0,
    kicker: 'SEKTÖR 04 · 3. BULVAR',
    title: 'Direniş Konvoyu — Kontrol Noktası',
    subtitle: 'Sektör Sıfır Dört. Üçüncü Bulvar. Bu gece, ilk kıvılcım sizin elinizde.'
  }
];
let introIdx = 0;

function syncIntroOverlays() {
  const vid = $('introVideo');
  if (!vid) return;
  const t = Number(vid.currentTime || 0);
  const dur = Number(vid.duration || 57);
  let idx = 0;
  for (let i = INTRO_CHAPTERS.length - 1; i >= 0; i--) {
    if (t >= INTRO_CHAPTERS[i].start) {
      idx = i;
      break;
    }
  }
  introIdx = idx;
  const ch = INTRO_CHAPTERS[idx];
  if ($('introStepBadge')) $('introStepBadge').textContent = `BÖLÜM 1 İNTRO · ${idx + 1}/${INTRO_CHAPTERS.length}`;
  if ($('introCapKicker')) $('introCapKicker').textContent = ch.kicker;
  if ($('introCapTitle')) $('introCapTitle').textContent = ch.title;
  if ($('introSubtitle')) $('introSubtitle').textContent = t >= 0.4 && t < dur - 0.8 ? ch.subtitle : '';
  if ($('btnIntroNext')) $('btnIntroNext').textContent = idx < INTRO_CHAPTERS.length - 1 ? '⏭️ Sonraki Plan' : '▶ Oyuna Geç';
  if ($('introProgressFill') && dur > 0) {
    $('introProgressFill').style.width = `${Math.min(100, Math.max(0, (t / dur) * 100)).toFixed(1)}%`;
  }
}

function jumpIntroNextChapter() {
  const vid = $('introVideo');
  if (!vid || introIdx >= INTRO_CHAPTERS.length - 1) {
    closeIntroSequence();
    return;
  }
  const next = INTRO_CHAPTERS[introIdx + 1];
  try {
    vid.currentTime = next.start + 0.05;
  } catch { /* ignore */ }
  syncIntroOverlays();
}

function openIntroSequence(autoTriggered = false) {
  const overlay = $('introOverlay');
  const vid = $('introVideo');
  if (!overlay || !vid) return;
  audio.stopNarration();
  try { sessionStorage.setItem('yd_intro_played', '1'); } catch { /* ignore */ }
  try { $('stageVideo')?.pause(); } catch { /* ignore */ }
  overlay.classList.remove('hidden');
  // Unmuted when explicitly clicked; muted on auto-start if browser blocks autoplay with audio
  vid.muted = Boolean(autoTriggered);
  $('btnIntroMute').textContent = vid.muted ? '🔇 Ses Kapalı (Aç)' : '🔊 Ses Açık';
  introIdx = 0;
  vid.src = INTRO_MASTER_SRC;
  vid.currentTime = 0;
  audio.applyVideoVolumes();
  syncIntroOverlays();
  vid.play().catch(() => {
    vid.muted = true;
    $('btnIntroMute').textContent = '🔇 Ses Kapalı (Aç)';
    vid.play().catch(() => {});
  });
}

function closeIntroSequence() {
  const overlay = $('introOverlay');
  const vid = $('introVideo');
  if (vid) {
    try { vid.pause(); } catch { /* ignore */ }
    vid.removeAttribute('src');
  }
  overlay?.classList.add('hidden');
  const stageVid = $('stageVideo');
  if (stageVid && !stageVid.classList.contains('hidden')) {
    stageVid.play().catch(() => {});
  }
  tryAutoPlayLatestNarration();
}

function togglePlayerAfk(playerId) {
  if (app.role !== 'host' || !app.state?.players?.[playerId]) return;
  const p = app.state.players[playerId];
  if (p.alive === false) return;
  p.afk = !p.afk;
  if (p.afk) p.ready = false;
  hostPersistPlayers(p.afk ? `⏸ ${p.name} geçici olarak AFK işaretlendi.` : `▶ ${p.name} tekrar masaya döndü.`);
  broadcastStateToPeers();
  renderAll();
  checkAllPlayersReadyAndSubmit();
}

function openRecapModal() {
  renderRecapModal();
  $('recapModal')?.classList.remove('hidden');
}

function closeRecapModal() {
  $('recapModal')?.classList.add('hidden');
}

function renderRecapModal() {
  const body = $('recapModalBody');
  if (!body || !app.state) return;
  const st = app.state;
  const recap = st.recap;
  const sec = st.sector || {};
  const clocks = (st.clocks || []).map((c) => `<span class="badge ${c.kind === 'danger' ? 'red' : 'cyan'}">${escapeHtml(c.label)} ${c.filled}/${c.segments}</span>`).join(' ');

  if (recap?.summary) {
    const playing = audio.narrationId === '__recap__';
    const hasAudio = Boolean(recap.audioUrl);
    const playable = hasAudio && isAudioPlayable(recap.audioUrl);
    const loading = hasAudio && !playable && (app.requestedMedia.has(recap.audioUrl) || app.incomingChunks.has(recap.audioUrl));
    const audioBtn = hasAudio
      ? `<button type="button" class="btn-amber btn-sm" data-play-recap-audio="1" ${loading ? 'disabled' : ''}>${playing ? '⏹ Özeti Durdur' : (playable ? '🎙️ Sesli Özeti Dinle' : loading ? '⏳ Ses İndiriliyor...' : '📥 Sesli Özeti İndir & Dinle')}</button>`
      : '';
    body.innerHTML = `
      <div class="recap-hero">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
          <div class="recap-headline">${escapeHtml(recap.title || 'Önceki Bölümde...')}</div>
          ${audioBtn}
        </div>
        <div class="mono" style="font-size:0.72rem; color:var(--text-dim);">
          ${escapeHtml(sec.name || 'Sektör 04')} · TUR #${st.turnNumber || 0} · ${escapeHtml(sec.threatLabel || '')}
        </div>
        <div class="recap-text">${escapeHtml(recap.summary)}</div>
        ${clocks ? `<div style="display:flex; flex-wrap:wrap; gap:6px;">${clocks}</div>` : ''}
      </div>
    `;
    return;
  }

  // Fallback auto-recap from the latest story turns
  const recentNarratives = (st.feed || [])
    .filter((e) => (e.type === 'narration' || e.type === 'npc' || e.type === 'broadcast') && e.text)
    .slice(-5);
  body.innerHTML = `
    <div class="recap-hero">
      <div class="recap-headline">Son Gelişmeler · Tur #${st.turnNumber || 0}</div>
      <div class="mono" style="font-size:0.72rem; color:var(--text-dim);">
        ${escapeHtml(sec.name || 'Sektör 04')} (${escapeHtml(sec.timeOfDay || '')}) · ${escapeHtml(st.scene?.title || '')}
      </div>
      ${clocks ? `<div style="display:flex; flex-wrap:wrap; gap:6px;">${clocks}</div>` : ''}
      ${recentNarratives.length
        ? `<div class="recap-auto-list">${recentNarratives.map((e) => `
            <div class="recap-auto-item">
              <div class="mono" style="font-size:0.68rem; color:var(--amber); margin-bottom:3px;">${escapeHtml(e.speaker || 'GM')}${e.turn ? ` · T#${e.turn}` : ''}</div>
              <div>${escapeHtml(e.text)}</div>
            </div>
          `).join('')}</div>`
        : '<div class="mono" style="color:var(--text-muted); font-size:0.8rem;">Henüz kaydedilmiş bir hikâye özeti yok. Oturum ilerledikçe GM veya sistem burayı güncelleyecek.</div>'}
    </div>
  `;
}

async function openSavesModal() {
  if (app.role !== 'host' || !app.bridgeAvailable) {
    showToast('Kayıt yönetimi yalnızca yerel köprüye bağlı Host tarafından kullanılabilir.');
    return;
  }
  $('savesModal')?.classList.remove('hidden');
  if ($('lowBandwidthToggle')) $('lowBandwidthToggle').checked = app.lowBandwidth;
  await Promise.all([refreshSavesList(), refreshWritingReport()]);
}

function writingReportMarkdown(report, save) {
  const when = new Date().toLocaleString('tr-TR');
  const lines = [
    `# GM Yazım Karnesi — ${app.state?.campaignTitle || 'YENİ DÜZEN'}`,
    '',
    `- Tarih: ${when}`,
    `- Tur: #${app.state?.turnNumber ?? 0}`,
    save?.label ? `- Yedek: ${save.label}` : null,
    '',
    '## Özet',
    ...(report?.lines || []).map((l) => `- ${l}`),
    '',
    '## Ham Sayaçlar',
    '```json',
    JSON.stringify({ stats: report?.stats, rates: report?.rates, timing: report?.timing }, null, 2),
    '```'
  ];
  return lines.filter((l) => l !== null).join('\n');
}

async function downloadStoryBook() {
  if (app.role !== 'host' || !app.bridgeAvailable) return;
  try {
    const res = await bridgeFetch('/api/story?format=html', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const html = await res.text();
    downloadFile(html, 'text/html;charset=utf-8', `yeni-duzen-hikaye-${new Date().toISOString().slice(0, 10)}-tur${app.state?.turnNumber ?? 0}.html`);
    showToast('📖 Hikâye kitabı indirildi.');
  } catch (err) {
    showToast('Hikâye kitabı indirilemedi: ' + err.message);
  }
}

async function endSession() {
  if (app.role !== 'host' || !app.bridgeAvailable) return;
  if (!window.confirm('Oturumu bitirmek istiyor musun?\n\nTarihli bir yedek alınacak ve GM kapanış sahnesiyle "Önceki Bölümde" özetini yazacak.')) return;
  try {
    const res = await bridgeFetch('/api/session/end', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadFile(writingReportMarkdown(data.report, data.save), 'text/markdown;charset=utf-8', `yeni-duzen-karne-${stamp}-tur${app.state?.turnNumber ?? 0}.md`);
    closeSavesModal();
    showToast(`🏁 Oturum kapanıyor. Yedek: ${data.save?.label || 'alındı'}. GM kapanışı yazınca 📖 Hikâye Kitabı'nı da indirebilirsin.`);
  } catch (err) {
    showToast('Oturum bitirilemedi: ' + err.message);
  }
}

async function refreshWritingReport() {
  const el = $('writingReport');
  if (!el) return;
  el.innerHTML = '<div class="mono" style="font-size:0.72rem; color:var(--text-muted);">Karne yükleniyor...</div>';
  try {
    const res = await bridgeFetch('/api/writing-stats', { cache: 'no-store' });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
    const r = data.rates || {};
    const badge = (label, value, cls = 'cyan') => (value == null ? '' : `<span class="badge ${cls}">${escapeHtml(label)}: %${value}</span>`);
    const rates = [
      badge('Karşılanan hamle', r.addressedPct, r.addressedPct >= 90 ? 'cyan' : 'amber'),
      badge('Sahneye alınan sessiz oyuncu', r.quietAnsweredPct),
      badge('NPC tepkisi', r.habitsAnsweredPct),
      badge('Kullanılan anı', r.callbacksAnsweredPct),
      data.timing ? `<span class="badge ${data.timing.avgSec <= 90 ? 'cyan' : 'amber'}">Ort. GM cevabı: ${escapeHtml(String(data.timing.avgSec))} sn</span>` : ''
    ].join('');
    el.innerHTML = `
      ${rates ? `<div class="writing-report-rates">${rates}</div>` : ''}
      <ul>${(data.lines || []).map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul>
    `;
  } catch (err) {
    el.innerHTML = `<div class="mono" style="font-size:0.72rem; color:#fca5a5;">Karne okunamadı: ${escapeHtml(err.message)}</div>`;
  }
}

function closeSavesModal() {
  $('savesModal')?.classList.add('hidden');
}

async function refreshSavesList() {
  const listEl = $('savesList');
  if (!listEl) return;
  listEl.innerHTML = '<div class="mono" style="font-size:0.76rem; color:var(--text-muted);">Kayıtlar yükleniyor...</div>';
  try {
    const res = await bridgeFetch('/api/saves', { cache: 'no-store' });
    const data = await res.json();
    const saves = data.saves || [];
    if (!saves.length) {
      listEl.innerHTML = '<div class="mono" style="font-size:0.76rem; color:var(--text-muted); padding:10px 0;">Henüz alınmış bir oturum yedeği yok. Yukarıdan ilk yedeğini alabilirsin.</div>';
      return;
    }
    listEl.innerHTML = saves.map((s) => {
      const dt = s.createdAt ? new Date(s.createdAt).toLocaleString('tr-TR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
      const playersStr = (s.playerNames || []).length ? ` · ${s.playerNames.join(', ')}` : '';
      return `
        <div class="save-item">
          <div class="save-item-meta">
            <div class="save-item-title">
              <span>${escapeHtml(s.label || s.id)}</span>
              ${s.auto ? '<span class="badge">OTO</span>' : '<span class="badge cyan">KAYIT</span>'}
              <span class="badge amber">TUR #${s.turnNumber ?? 0}</span>
            </div>
            <div class="save-item-sub">${escapeHtml(dt)} · ${escapeHtml(s.sectorName || '')}${escapeHtml(playersStr)}</div>
          </div>
          <button type="button" class="btn-sm" data-load-save="${escapeHtml(s.id)}">↺ Yükle</button>
        </div>
      `;
    }).join('');
  } catch (err) {
    listEl.innerHTML = `<div class="mono" style="font-size:0.76rem; color:#fca5a5;">Kayıtlar okunamadı: ${escapeHtml(err.message)}</div>`;
  }
}

async function createCampaignSave() {
  const input = $('saveLabelInput');
  const label = input?.value?.trim() || '';
  try {
    const res = await bridgeFetch('/api/saves/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'Kayıt alınamadı.');
    if (input) input.value = '';
    showToast(`💾 Yedek alındı: ${data.save?.label || 'OK'}`);
    await refreshSavesList();
  } catch (err) {
    showToast('Yedek hatası: ' + err.message);
  }
}

async function loadCampaignSave(saveId) {
  if (!saveId) return;
  const ok = window.confirm('Bu kaydı yüklemek istediğine emin misin? Mevcut durum önce otomatik yedeklenecek ve tüm oyuncular yüklenen kayda geçecek.');
  if (!ok) return;
  try {
    const res = await bridgeFetch('/api/saves/load', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: saveId })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'Kayıt yüklenemedi.');
    if (data.state) {
      app.playedAudioIds.clear();
      app.playedSfxIds.clear();
      app.seenCodexUnlockIds.clear();
      app.unreadCodex = false;
      applyIncomingState(data.state, app.whispersByPlayer);
      broadcastStateToPeers();
    }
    closeSavesModal();
    showToast(`↺ Kayıt yüklendi (Tur #${data.state?.turnNumber ?? 0}).`);
  } catch (err) {
    showToast('Yükleme hatası: ' + err.message);
  }
}

async function resetCampaign() {
  const ok = window.confirm('Kampanyayı tertemiz Tur #0 lobisine sıfırlamak istediğine emin misin? (Mevcut durum otomatik yedeklenir.)');
  if (!ok) return;
  try {
    const res = await bridgeFetch('/api/saves/reset', { method: 'POST' });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'Sıfırlanamadı.');
    if (data.state) {
      app.playedAudioIds.clear();
      app.playedSfxIds.clear();
      app.seenCodexUnlockIds.clear();
      app.unreadCodex = false;
      audio.stopNarration();
      data.state.players = { [app.myPlayerId]: buildCharacterObject() };
      applyIncomingState(data.state, {});
      hostPersistPlayers();
      broadcastStateToPeers();
      showLobbyScreen();
    }
    closeSavesModal();
    showToast('🔄 Yeni kampanya (Tur #0) başlatıldı; eski durum otomatik yedeklendi.');
  } catch (err) {
    showToast('Sıfırlama hatası: ' + err.message);
  }
}

async function exportHostDiagnostics() {
  if (app.role !== 'host' && (app.role || (!hostDiagnostics.length && !app.hostToken))) return;
  let bridgeStatus = 'unavailable';
  let bridgeEvents = [];
  if (app.bridgeAvailable) {
    try {
      const res = await bridgeFetch('/api/diagnostics', { cache: 'no-store', signal: AbortSignal.timeout(2500) });
      if (res.ok) {
        const result = await res.json();
        if (result.ok && Array.isArray(result.events)) {
          bridgeEvents = diagnosticHistory(result.events, 'bridge');
          bridgeStatus = 'included';
        }
      } else if (res.status === 401) {
        bridgeStatus = 'unauthorized';
      }
    } catch { /* browser history can still be exported */ }
  }

  const exportedAt = new Date().toISOString();
  const report = {
    formatVersion: 1,
    exportedAt,
    bridgeStatus,
    timeline: [...hostDiagnostics, ...bridgeEvents].sort((a, b) => a.at.localeCompare(b.at))
  };
  downloadFile(JSON.stringify(report, null, 2), 'application/json;charset=utf-8',
    `yeni-duzen-teknik-rapor-${exportedAt.replace(/[:.]/g, '-')}.json`);
  showToast(bridgeStatus === 'included' ? 'Teknik rapor indirildi.' : 'Tarayıcı raporu indirildi. Köprü kayıtları alınamadı.');
}

function downloadFile(content, mimeType, filename) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportCampaignLogMarkdown() {
  if (!app.state) return;
  const st = app.state;
  const lines = [];
  lines.push(`# ${st.campaignTitle || 'YENİ DÜZEN: İŞGALİN 20. YILI'}`);
  lines.push(`- **Sektör:** ${st.sector?.name || '-'} (${st.sector?.region || ''})`);
  lines.push(`- **Tur:** #${st.turnNumber || 0} · **Tarih:** ${new Date().toLocaleString('tr-TR')}`);
  lines.push('');
  lines.push('## Ekip');
  for (const p of Object.values(st.players || {})) {
    const status = p.alive === false ? 'KIA (ÖLDÜ)' : `HP ${p.hp}/${p.maxHp}, Stres ${p.stress ?? 0}/10`;
    lines.push(`- **${p.name}** (${p.archetype} · ${p.generation}) — ${status}`);
  }
  if (st.codex?.fallen?.length) {
    lines.push('');
    lines.push('## Kayıplar (KIA)');
    for (const f of st.codex.fallen) {
      lines.push(`- **${f.name}** (${f.archetype}, Tur #${f.turnDied ?? '?'}): ${f.cause || ''}`);
    }
  }
  lines.push('');
  lines.push('## Operasyon Günlüğü');
  for (const e of st.feed || []) {
    const t = typeof e.turn === 'number' && e.turn > 0 ? `[T#${e.turn}] ` : '';
    lines.push(`### ${t}${e.speaker || 'GM'}`);
    lines.push(e.text || '');
    lines.push('');
  }
  downloadFile(lines.join('\n'), 'text/markdown;charset=utf-8', `yeni-duzen-gunluk-tur-${st.turnNumber || 0}.md`);
  showToast('📥 Kampanya günlüğü (.md) indirildi!');
}

// ================= INIT =================
function attachSmoothLoopFade(videoEl) {
  if (!videoEl || videoEl.dataset.smoothLoopBound) return;
  videoEl.dataset.smoothLoopBound = '1';
  videoEl.addEventListener('timeupdate', () => {
    const dur = videoEl.duration;
    if (!dur || !Number.isFinite(dur) || dur < 3) return;
    const remaining = dur - videoEl.currentTime;
    if (remaining <= 0.7) {
      videoEl.classList.add('video-loop-fade');
    } else if (videoEl.currentTime >= 0.15) {
      videoEl.classList.remove('video-loop-fade');
    }
  });
}

// ================= PATCH NOTES =================

function openPatchNotes() {
  $('patchNotes').classList.remove('hidden');
  $('versionNewDot').classList.add('hidden');
  try { localStorage.setItem('yd_seen_version', app.latestVersion || ''); } catch { /* ignore */ }
  $('btnClosePatchNotes').focus();
}

function closePatchNotes() {
  $('patchNotes').classList.add('hidden');
  $('btnVersion').focus();
}

async function setupPatchNotes() {
  $('btnVersion').addEventListener('click', openPatchNotes);
  $('btnClosePatchNotes').addEventListener('click', closePatchNotes);
  $('patchNotes').addEventListener('click', (e) => {
    if (e.target === $('patchNotes')) closePatchNotes();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('patchNotes').classList.contains('hidden')) closePatchNotes();
  });

  let changelog = [];
  try {
    ({ CHANGELOG: changelog } = await import(withV('./changelog.js')));
  } catch (err) {
    console.warn('Yama notları yüklenemedi:', err);
  }
  app.latestVersion = changelog[0]?.version || null;
  if (app.latestVersion) $('versionLabel').textContent = `v${app.latestVersion}`;

  let seen = null;
  try { seen = localStorage.getItem('yd_seen_version'); } catch { /* ignore */ }
  $('versionNewDot').classList.toggle('hidden', !app.latestVersion || seen === app.latestVersion);

  const fmt = (d) => {
    const date = new Date(`${d}T00:00:00`);
    return Number.isNaN(date.getTime()) ? escapeHtml(d) : date.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
  };
  $('patchNotesBody').innerHTML = changelog.length
    ? changelog.map((entry, i) => `
      <article class="patch-entry ${i === 0 ? 'latest' : ''}">
        <header>
          <span class="patch-ver">v${escapeHtml(entry.version)}</span>
          <span class="patch-title">${escapeHtml(entry.title)}</span>
          ${i === 0 ? '<span class="badge green">GÜNCEL</span>' : ''}
          <time datetime="${escapeHtml(entry.date)}">${fmt(entry.date)}</time>
        </header>
        <ul>${(entry.items || []).map((it) => `<li>${escapeHtml(it)}</li>`).join('')}</ul>
      </article>
    `).join('')
    : '<p class="mono" style="color:var(--text-dim);">Yama notları şu an yüklenemedi.</p>';
}

async function init() {
  app.hostToken = readHostToken();
  if (hostDiagnostics.length || app.hostToken) $('btnDiagnosticsEntry')?.classList.remove('hidden');
  window.addEventListener('error', (event) => {
    if (typeof event.lineno !== 'number') return;
    const script = event.filename?.split(/[?#]/, 1)[0].split('/').at(-1);
    recordHostDiagnostic('javascript_error', {
      errorType: event.error?.name, script, line: event.lineno, column: event.colno
    });
  });
  window.addEventListener('unhandledrejection', (event) => {
    recordHostDiagnostic('unhandled_rejection', { errorType: event.reason?.name });
  });
  bindEvents();
  setupPatchNotes();
  attachSmoothLoopFade($('entryBgVideo'));
  attachSmoothLoopFade($('stageVideo'));
  await detectBridge();
  const params = new URLSearchParams(location.search);
  const urlRoom = params.get('room');
  // A refresh of a tab that was in a room drops straight back into it
  const session = loadNetSession();
  if (session?.role === 'host' && !urlRoom) {
    startHostMode();
    return;
  }
  if (session?.role === 'client' && session.code && (!urlRoom || urlRoom.toUpperCase() === session.code)) {
    $('inputRoomCode').value = session.code;
    startClientMode(session.code);
    return;
  }
  if (urlRoom) {
    $('inputRoomCode').value = urlRoom.toUpperCase();
  } else if (localStorage.getItem('yd_last_join_code')) {
    $('inputRoomCode').value = localStorage.getItem('yd_last_join_code');
  }
}

init();
