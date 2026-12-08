// Oyun verisi: kuşaklar, arketipler, statlar
// (docs/app.js'ten bölündü; ortak durum: state.js › app, DOM yardımcıları: dom.js)
import { STAT_BASE, STAT_MAX_LOBBY, STAT_MIN_LOBBY } from './items.js';
import { characterPrinciples } from './principles.js';
import { enemyProfile, enemyProfileForLabel, OVERSEER_ALPHA, TRACKER_HOUND } from './enemy-profiles.js';
// ================= GAME DATA DEFINITIONS =================
export const GENERATIONS = [
  {
    id: 'old_world',
    label: 'Eski Dünya (35+)',
    ageDefault: 42,
    desc: 'İşgali ve özgür dünyayı bizzat gördün. Eski mekanikleri ve soğukkanlı direniş taktiklerini bilirsin.',
    bonusText: '+2 DAYAN., +2 KONTROL',
    bonuses: { end: 2, ctrl: 2 }
  },
  {
    id: 'between',
    label: 'Ara Kuşak (25–34)',
    ageDefault: 29,
    desc: 'Çocukluğun enkazda geçti. Sokaklarda fiziksel hayatta kalma ve doğaçlama refleksi yüksek.',
    bonusText: '+2 GÜÇ, +2 ÇEVİKLİK',
    bonuses: { str: 2, agi: 2 }
  },
  {
    id: 'occupation_child',
    label: 'İşgal Çocuğu (18–24)',
    ageDefault: 21,
    desc: 'İmparatorluk düzeninde büyüdün. Asayiş protokollerini, dronları ve insanları içeriden tanırsın.',
    bonusText: '+2 ZEKÂ, +2 KARİZMA',
    bonuses: { int: 2, cha: 2 }
  }
];

export const ARCHETYPES = [
  {
    id: 'veteran',
    label: 'Gazi / Eski Asker',
    desc: 'Çatışma tecrübesi yüksek. Eski dünya tüfeklerine ve siper disiplinine hâkim.',
    gearText: 'Kasatura · Sargı Bezi (Ateşli silah yok)',
    hqWeaponText: 'AK-47 (24 mermi)',
    primaryStats: ['agi', 'ctrl'],
    statPriority: ['agi', 'ctrl', 'end', 'str', 'int', 'cha'],
    hpBonus: 2,
    hqWeapon: { id: 'ak47', name: 'Yıpranmış AK-47', type: 'weapon', ammo: 24, maxAmmo: 30, desc: '7.62mm eski dünya tüfeği. İnsan asayişe ölümcül, ağır uzaylı zırhına karşı zayıf.' },
    inventory: [
      { id: 'bayonet', name: 'Eski Kasatura', type: 'melee', desc: 'Sessiz yakın dövüş ve acil alet.' },
      { id: 'bandage_1', name: 'Saha Sargı Bezi', type: 'med', uses: 1, desc: 'Kanamayı durdurur ve +2 HP verir.' }
    ]
  },
  {
    id: 'outlaw',
    label: 'Eşkıya / Kabadayı',
    desc: 'Yeraltı sokaklarının sert yüzü. Yakın kavgada yıkıcı, gözdağında acımasız.',
    gearText: 'Demir Muşta · Sargı Bezi (Ateşli silah yok)',
    hqWeaponText: 'Kesik Namlu Çifte (8 fişek)',
    primaryStats: ['str', 'cha'],
    statPriority: ['str', 'cha', 'end', 'agi', 'ctrl', 'int'],
    hpBonus: 2,
    hqWeapon: { id: 'sawed_off', name: 'Kesik Namlu Çifte', type: 'weapon', ammo: 8, maxAmmo: 10, desc: 'Basit ama yakın mesafede korkutucu, kaba eski dünya av tüfeği.' },
    inventory: [
      { id: 'knuckles', name: 'Demir Muşta', type: 'melee', desc: 'Yakın kavgada kemik kıran ağır pirinç/demir muşta.' },
      { id: 'bandage_1', name: 'Saha Sargı Bezi', type: 'med', uses: 1, desc: 'Kanamayı durdurur ve +2 HP verir.' }
    ]
  },
  {
    id: 'smuggler',
    label: 'Kaçakçı / Sürücü',
    desc: 'Kontrol noktalarını, ara sokakları ve karaborsayı avucunun içi gibi bilir.',
    gearText: 'Sahte Kimlik · Levye (Ateşli silah yok)',
    hqWeaponText: 'Makarov (12 mermi)',
    primaryStats: ['cha', 'agi'],
    statPriority: ['cha', 'agi', 'ctrl', 'end', 'int', 'str'],
    hpBonus: 1,
    hqWeapon: { id: 'makarov', name: 'Makarov Tabanca', type: 'weapon', ammo: 12, maxAmmo: 16, desc: 'Gizlemesi kolay, eski 9mm tabanca.' },
    inventory: [
      { id: 'fake_id', name: 'Sahte Asayiş Geçiş Kartı', type: 'tool', desc: 'Rutin kontrol noktalarında blöf zarına avantaj sağlar.' },
      { id: 'crowbar', name: 'Çelik Levye', type: 'melee', desc: 'Kapı zorlama ve yakın savunma.' }
    ]
  },
  {
    id: 'medic',
    label: 'Sıhhiye / Saha Doktoru',
    desc: 'Ağır yaraları ve uzaylı silahı yanıklarını panik altında bile hayatta tutabilen nadir insanlardan.',
    gearText: 'Travma Çantası (2) · Ağrı Kesici (Ateşli silah yok)',
    hqWeaponText: '9mm Tabanca (10 mermi)',
    primaryStats: ['int', 'ctrl'],
    statPriority: ['int', 'ctrl', 'end', 'agi', 'cha', 'str'],
    hpBonus: 0,
    hqWeapon: { id: 'pistol9', name: 'Eski 9mm Tabanca', type: 'weapon', ammo: 10, maxAmmo: 15, desc: 'Öz savunma için hafif tabanca.' },
    inventory: [
      { id: 'medkit', name: 'Travma Çantası', type: 'med', uses: 2, desc: 'Can çekişen arkadaşı kurtarır, +4 HP ve kanama tedavisi.' },
      { id: 'stim', name: 'Acil Ağrı Kesici', type: 'med', uses: 1, desc: 'Stresi 2 azaltır, şok etkisini giderir.' }
    ]
  },
  {
    id: 'techie',
    label: 'Hacker / Teknisyen',
    desc: 'Tarama dronlarını kör edebilir, eski elektronikler ve sistemlerle harikalar yaratır.',
    gearText: 'Sinyal Bozucu (2) · Bypass Kiti (Ateşli silah yok)',
    hqWeaponText: 'Kısa Av Tüfeği (6 fişek)',
    primaryStats: ['int', 'ctrl'],
    statPriority: ['int', 'ctrl', 'agi', 'end', 'cha', 'str'],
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
    primaryStats: ['end', 'ctrl'],
    statPriority: ['end', 'ctrl', 'agi', 'str', 'cha', 'int'],
    hpBonus: 2,
    hqWeapon: { id: 'm4', name: 'Eski Stok M4 Karabina', type: 'weapon', ammo: 20, maxAmmo: 30, desc: '5.56mm hassas tüfek. İnsan hedeflere etkili.' },
    inventory: [
      { id: 'vest', name: 'Çatlak Asayiş Yeleği', type: 'armor', desc: 'Her isabette gelen hasarı 1 azaltır.' },
      { id: 'radio', name: 'Eski Devriye Telsizi', type: 'tool', desc: 'Yakındaki asayiş frekanslarını dinleyebilir.' }
    ]
  },
  {
    id: 'infiltrator',
    label: 'Sokak Çocuğu / Yeraltı Casusu',
    desc: 'Gölgelerde ilerler, anahtarlı kilitleri sessizce açar ve el çabukluğuyla işini bitirir.',
    gearText: 'Maymuncuk · Duman Bombası (Ateşli silah yok)',
    hqWeaponText: 'Susturuculu .22 (14 mermi)',
    primaryStats: ['agi', 'cha'],
    statPriority: ['agi', 'cha', 'ctrl', 'int', 'end', 'str'],
    hpBonus: 0,
    hqWeapon: { id: 'silenced22', name: 'Susturuculu .22 Tabanca', type: 'weapon', ammo: 14, maxAmmo: 20, desc: 'Sessiz atış, düşük hasar, kafa/zayıf nokta odaklı.' },
    inventory: [
      { id: 'lockpick', name: 'Maymuncuk Takımı', type: 'tool', desc: 'Mekanik kilitleri sessizce açar.' },
      { id: 'smoke', name: 'El Yapımı Duman Bombası', type: 'tool', uses: 1, desc: 'Görüş hattını keser, kaçış veya siper sağlar.' }
    ]
  }
];

export const STATS_META = [
  { key: 'str', label: 'GÜÇ', title: 'Yakın dövüş, ağır yük/kapı zorlama, fiziksel mücadele' },
  { key: 'agi', label: 'ÇEVİKLİK', title: 'Gizlilik, hızlı atış, çevik yakın dövüş ve kaçınma' },
  { key: 'end', label: 'DAYAN.', title: 'Şok ve acıya direnme, azami can ve stres. 16+/18+/20\'de maks stres 11/12/13 ve 3–4 tur can çekişme' },
  { key: 'int', label: 'ZEKÂ', title: 'Hack, ilk yardım, teknoloji, araştırma' },
  { key: 'cha', label: 'KARİZMA', title: 'Konuşma, ikna, blöf, tehdit/gözdağı' },
  { key: 'ctrl', label: 'KONTROL', title: 'Bastırma ateşi, baskıda konumu koruma, inisiyatif, kırılma ve çevreyi gözetleme' }
];

export const PORTRAIT_PRESETS = [
  { id: 'veteran', label: 'Gazi', url: 'assets/portrait_veteran.jpg' },
  { id: 'outlaw', label: 'Eşkıya', url: 'assets/portrait_outlaw.jpg' },
  { id: 'smuggler', label: 'Kaçakçı', url: 'assets/portrait_smuggler.jpg' },
  { id: 'medic', label: 'Sıhhiye', url: 'assets/portrait_medic.jpg' },
  { id: 'techie', label: 'Hacker', url: 'assets/portrait_techie.jpg' },
  { id: 'defector', label: 'Firari Asayiş', url: 'assets/portrait_defector.jpg' },
  { id: 'infiltrator', label: 'Sokak Çocuğu', url: 'assets/portrait_infiltrator.jpg' }
];

/** Cinsiyet değeri: 'kadın' | 'erkek' | '' (tanınmayan ya da boş). */
export function cleanCharacterGender(raw) {
  if (typeof raw !== 'string') return '';
  const v = raw.trim().toLocaleLowerCase('tr-TR');
  if (['kadın', 'kadin', 'k', 'female', 'f'].includes(v)) return 'kadın';
  if (['erkek', 'e', 'male', 'm'].includes(v)) return 'erkek';
  return '';
}

export const TEMPERAMENTS = [
  { id: 'iyicil', label: 'İyicil / Koruyucu', icon: '🛡️' },
  { id: 'pragmatik', label: 'Pragmatik / Soğukkanlı', icon: '⚖️' },
  { id: 'idealist', label: 'İdealist / Kararlı', icon: '🔥' },
  { id: 'intikamci', label: 'İntikamcı / Acımasız', icon: '🗡️' },
  { id: 'alayci', label: 'Alaycı / Kurnaz', icon: '😏' },
  { id: 'kotucul', label: 'Kötücül / Çıkarcı', icon: '🌑' }
];

export const ARCH_BIO_HINTS = {
  veteran: 'Örn: Eski savunma birliğinde keskin nişancıydım; teslimiyet emrinden sonra silahımı gömüp yeraltına indim.',
  outlaw: 'Örn: Yıllarca Sektör 04 arka sokaklarında haraççılara ve işbirlikçi muhbirlere karşı yumruğumla düzen tuttum.',
  smuggler: 'Örn: Yıllarca kontrol noktalarından ilaç ve parça geçirdim; Sektör 04\'ün kör noktalarını ezbere bilirim.',
  medic: 'Örn: Resmi kliniklerden atılınca yeraltı revirlerinde yaralı sivilleri gizlice tedavi etmeye başladım.',
  techie: 'Örn: Eski şebeke teknisyeniyim; tarama dronlarının kör frekanslarını söküp yeniden programlamayı öğrendim.',
  defector: 'Örn: İki yıl Asayiş devriyesinde görev yaptım; sevkiyat listelerinin gerçek yüzünü görünce üniformamı yaktım.',
  infiltrator: 'Örn: Şehir arşivlerinden ve kilitli depolardan veri çalarak hayatta kaldım; kimse yüzümü iki kez görmedi.'
};

export function formatCharacterName(first, last, callsign) {
  const f = String(first || '').trim();
  const l = String(last || '').trim();
  const c = String(callsign || '').trim().replace(/^["'“”]+|["'“”]+$/g, '');
  if (!f && !l && !c) return '';
  return [f, c ? `"${c}"` : '', l].filter(Boolean).join(' ').slice(0, 64);
}

export function splitCharacterName(full) {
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

export function portraitForArchetype(archId) {
  const found = PORTRAIT_PRESETS.find((p) => p.id === archId);
  return found ? found.url : PORTRAIT_PRESETS[0].url;
}

export const PEER_PREFIX = 'yeniduzen20-';
export const MAX_FREE_POINTS = 10;

/**
 * Builds an even-aligned (zero wasted odd-point) v4.0 lobby stat allocation
 * tailored to the chosen archetype and generation. Always spends exactly MAX_FREE_POINTS.
 */
export function recommendedAllocFor(archId, genId) {
  const arch = ARCHETYPES.find((a) => a.id === archId) || ARCHETYPES[0];
  const gen = GENERATIONS.find((g) => g.id === genId) || GENERATIONS[0];
  const alloc = { str: 0, agi: 0, end: 0, int: 0, cha: 0, ctrl: 0 };
  const scoreOf = (k) => STAT_BASE + (gen.bonuses[k] || 0) + alloc[k];
  let left = MAX_FREE_POINTS;
  const order = arch.statPriority || STATS_META.map((s) => s.key);

  const raiseTo = (k, target) => {
    const capped = Math.min(STAT_MAX_LOBBY, target);
    while (left >= 2 && scoreOf(k) + 2 <= capped) {
      alloc[k] += 2;
      left -= 2;
    }
  };

  if (order[0]) raiseTo(order[0], 16);
  if (order[1]) raiseTo(order[1], 14);
  if (order[1] && left >= 4) raiseTo(order[1], 16);

  // Spend any remaining +2 steps on the next stats in priority order (prefer raising 10→12 before stacking higher)
  for (const k of order.slice(2)) {
    if (left < 2) break;
    if (scoreOf(k) < 12) raiseTo(k, 12);
  }
  for (const k of order) {
    if (left < 2) break;
    raiseTo(k, STAT_MAX_LOBBY);
  }
  return alloc;
}

export const STORAGE_KEY_PROFILES = 'yd_saved_profiles_v1';
export const MAX_SAVED_PROFILES = 12;

export function normalizeSavedProfile(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const split = splitCharacterName(raw.name || '');
  const firstName = String(raw.firstName ?? split.firstName ?? '').trim().slice(0, 24);
  const lastName = String(raw.lastName ?? split.lastName ?? '').trim().slice(0, 24);
  const callsign = String(raw.callsign ?? split.callsign ?? '').trim().slice(0, 20);
  const name = formatCharacterName(firstName, lastName, callsign) || String(raw.name || '').trim().slice(0, 64);
  if (!name) return null;

  const gen = GENERATIONS.find((g) => g.id === raw.generation) || GENERATIONS[1];
  const arch = ARCHETYPES.find((a) => a.id === raw.archetype) || ARCHETYPES[0];
  const ageNum = Number(raw.age);
  const age = Number.isFinite(ageNum) ? Math.max(18, Math.min(75, Math.round(ageNum))) : gen.ageDefault;

  // Validate stat allocation against v4.0 lobby rules; fall back to clean preset if invalid/legacy
  const rawAlloc = raw.alloc && typeof raw.alloc === 'object' ? raw.alloc : null;
  let alloc = null;
  if (rawAlloc) {
    const clean = {};
    let spent = 0;
    let valid = true;
    for (const st of STATS_META) {
      const v = Math.round(Number(rawAlloc[st.key] || 0));
      if (!Number.isFinite(v)) { valid = false; break; }
      const score = STAT_BASE + (gen.bonuses[st.key] || 0) + v;
      if (score < STAT_MIN_LOBBY || score > STAT_MAX_LOBBY) { valid = false; break; }
      clean[st.key] = v;
      spent += v;
    }
    if (valid && spent <= MAX_FREE_POINTS && spent >= 0) alloc = clean;
  }
  if (!alloc) alloc = recommendedAllocFor(arch.id, gen.id);

  const portrait = typeof raw.portrait === 'string' && raw.portrait.trim()
    ? raw.portrait.trim().slice(0, 220)
    : portraitForArchetype(arch.id);

  return {
    id: String(raw.id || `prof_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`).slice(0, 48),
    firstName,
    lastName,
    callsign,
    name,
    age,
    generation: gen.id,
    archetype: arch.id,
    portrait,
    portraitManual: Boolean(raw.portraitManual),
    alloc,
    gender: cleanCharacterGender(raw.gender),
    temperament: String(raw.temperament || '').trim().slice(0, 48),
    bio: String(raw.bio || '').trim().slice(0, 600),
    motive: String(raw.motive || '').trim().slice(0, 220),
    principles: characterPrinciples(raw),
    savedAt: typeof raw.savedAt === 'string' && raw.savedAt ? raw.savedAt : new Date().toISOString()
  };
}

export function parseSavedProfiles(rawJson) {
  if (!rawJson) return [];
  try {
    const arr = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
    if (!Array.isArray(arr)) return [];
    const out = [];
    const seen = new Set();
    for (const item of arr) {
      const clean = normalizeSavedProfile(item);
      if (!clean || seen.has(clean.id)) continue;
      seen.add(clean.id);
      out.push(clean);
      if (out.length >= MAX_SAVED_PROFILES) break;
    }
    return out;
  } catch {
    return [];
  }
}

export function upsertSavedProfile(list = [], draft = {}) {
  const existingList = Array.isArray(list) ? list.map((p) => normalizeSavedProfile(p)).filter(Boolean) : [];
  const candidate = normalizeSavedProfile({ ...draft, savedAt: new Date().toISOString() });
  if (!candidate) return { profiles: existingList, saved: null, updated: false };

  const key = candidate.name.toLocaleLowerCase('tr-TR');
  const dupIdx = existingList.findIndex((p) => p.name.toLocaleLowerCase('tr-TR') === key);
  let updated = false;
  let saved = candidate;
  let next;
  if (dupIdx >= 0) {
    updated = true;
    saved = { ...candidate, id: existingList[dupIdx].id };
    next = [saved, ...existingList.filter((_, i) => i !== dupIdx)];
  } else {
    next = [saved, ...existingList];
  }
  return { profiles: next.slice(0, MAX_SAVED_PROFILES), saved, updated };
}

export function deleteSavedProfile(list = [], id) {
  if (!id) return Array.isArray(list) ? list : [];
  return (Array.isArray(list) ? list : []).filter((p) => p && p.id !== id);
}

export function draftFromSavedProfile(profile) {
  const clean = normalizeSavedProfile(profile);
  if (!clean) return null;
  return {
    firstName: clean.firstName,
    lastName: clean.lastName,
    callsign: clean.callsign,
    name: clean.name,
    age: clean.age,
    generation: clean.generation,
    archetype: clean.archetype,
    portrait: clean.portrait,
    portraitManual: clean.portraitManual,
    alloc: { ...clean.alloc },
    gender: clean.gender,
    temperament: clean.temperament,
    bio: clean.bio,
    motive: clean.motive,
    principles: clean.principles,
    locked: false
  };
}

export const ENEMY_PORTRAITS = {
  peacekeeper: 'assets/enemy_peacekeeper.jpg',
  drone: 'assets/enemy_drone.jpg',
  heavy: 'assets/enemy_heavy.jpg',
  sniper: 'assets/enemy_sniper.jpg',
  thug: 'assets/enemy_thug.jpg',
  overseer: 'assets/enemy_overseer.jpg',
  hound: enemyProfile(TRACKER_HOUND).portrait,
  overseerAlpha: enemyProfile(OVERSEER_ALPHA).portrait
};

export const KNOWN_TACTICAL_PORTRAITS = {
  marek: 'assets/npc_marek.jpg',
  elena: 'assets/npc_elena.jpg',
  tarik: 'assets/npc_tarik.jpg',
  chairman_solberg: 'assets/npc_chairman_solberg.jpg',
  solberg: 'assets/npc_chairman_solberg.jpg',
  overseer: ENEMY_PORTRAITS.overseer,
  gözetmen: ENEMY_PORTRAITS.overseer,
  uzaylı: ENEMY_PORTRAITS.overseer,
  dron: ENEMY_PORTRAITS.drone,
  drone: ENEMY_PORTRAITS.drone,
  keskin: ENEMY_PORTRAITS.sniper,
  nişancı: ENEMY_PORTRAITS.sniper,
  sniper: ENEMY_PORTRAITS.sniper,
  komando: ENEMY_PORTRAITS.heavy,
  baskın: ENEMY_PORTRAITS.heavy,
  heavy: ENEMY_PORTRAITS.heavy,
  çete: ENEMY_PORTRAITS.thug,
  haydut: ENEMY_PORTRAITS.thug,
  muhbir: ENEMY_PORTRAITS.thug,
  thug: ENEMY_PORTRAITS.thug,
  devriye: ENEMY_PORTRAITS.peacekeeper,
  asayiş: ENEMY_PORTRAITS.peacekeeper,
  peacekeeper: ENEMY_PORTRAITS.peacekeeper
};

/**
 * Resolves the best static portrait URL for a tactical battlemap token (and BG3 inspect card).
 * Explicit token/NPC portraits always win; otherwise matches known NPCs or common enemy archetypes.
 */
export function resolveKnownTacticalPortrait(token, npc = null) {
  if (!token) return '';
  if (token.portrait) return token.portrait;
  if (npc?.portrait) return npc.portrait;
  const profile = enemyProfile(token.profile) || (token.side === 'enemy' && enemyProfileForLabel(token.label));
  if (profile) return profile.portrait;
  const idKey = String(token.id || '').trim().toLocaleLowerCase('tr-TR');
  if (idKey && KNOWN_TACTICAL_PORTRAITS[idKey]) return KNOWN_TACTICAL_PORTRAITS[idKey];

  const iconKey = String(token.icon || '').trim().toLowerCase();
  if (iconKey === 'hound') return ENEMY_PORTRAITS.hound;
  if (iconKey === 'overseer_alpha') return ENEMY_PORTRAITS.overseerAlpha;
  if (iconKey === 'drone') return ENEMY_PORTRAITS.drone;
  if (iconKey === 'alien' || iconKey === 'overseer') return ENEMY_PORTRAITS.overseer;
  if (iconKey === 'heavy' || iconKey === 'commando' || iconKey === 'breach') return ENEMY_PORTRAITS.heavy;
  if (iconKey === 'sniper' || iconKey === 'scout' || iconKey === 'marksman') return ENEMY_PORTRAITS.sniper;
  if (iconKey === 'thug' || iconKey === 'raider' || iconKey === 'gang' || iconKey === 'bandit') return ENEMY_PORTRAITS.thug;
  if (iconKey === 'guard' || iconKey === 'peacekeeper' || iconKey === 'patrol' || iconKey === 'trooper') return ENEMY_PORTRAITS.peacekeeper;

  const hint = `${token.id || ''} ${token.label || ''} ${token.inspect?.role || ''}`.toLocaleLowerCase('tr-TR');
  if (/dron|drone|tarama|mk-?iv|insansız/.test(hint)) return ENEMY_PORTRAITS.drone;
  if (/gözetmen|overseer|uzaylı|alien|yörünge/.test(hint) || (token.side === 'enemy' && /komutan/.test(hint))) {
    return ENEMY_PORTRAITS.overseer;
  }
  if (/keskin|nişancı|sniper|gözcü/.test(hint)) return ENEMY_PORTRAITS.sniper;
  if (/ağır|komando|baskın|zırhlı|heavy|breach|trooper/.test(hint)) return ENEMY_PORTRAITS.heavy;
  if (/çete|haydut|eşkıya|muhbir|kabadayı|thug|raider|bandit|haraç/.test(hint)) return ENEMY_PORTRAITS.thug;
  if (/asayiş|devriye|memur|subay|nöbetçi|pikap|asker|guard|peacekeeper/.test(hint)) return ENEMY_PORTRAITS.peacekeeper;

  // Generic enemy fallback ONLY when not a named civilian codex NPC without a portrait
  if (token.side === 'enemy' && !npc) return ENEMY_PORTRAITS.peacekeeper;
  return '';
}
