// Eşya kuralları — hem tarayıcı (gösterim) hem GM köprüsü (uygulama) bu dosyayı kullanır.
// Bir eşyanın kuralı önce kendi `rules` alanından (GM'in inventoryAdd ile verdiği), yoksa id'sine göre bu katalogdan okunur.
//
// rules şeması:
//   use:          { heal, removeStatus: [...], stress, squadAdvantage: [tag...] }  → "Kullan" düğmesi, 1 kullanım hakkı harcar
//   target:       'self' (yalnız kendine) | 'any' (kendine ya da bir takım arkadaşına)
//   revive:       true → can çekişen (HP 0) arkadaşa da uygulanabilir
//   armor:        n    → her isabette gelen hasarı n azaltır (pasif)
//   advantageTags:[tag] → bu etiketli zarlarda avantaj (pasif)
//   weaponTier:   'simple' | 'expert' → uzman silahlar yeterlilik ister (yoksa Dezavantaj 2d20↓)
//   proficiency:  'expert_military' | 'expert_alien' → gereken uzmanlık dalı

export const ROLL_TAGS = {
  bluff: 'Blöf',
  stealth: 'Gizlilik',
  escape: 'Kaçış',
  lockpick: 'Kilit',
  hack: 'Hack',
  repair: 'Tamir',
  intimidate: 'Gözdağı',
  sleight: 'El Çabukluğu',
  first_aid: 'İlk Yardım'
};

export const WEAPON_PROFICIENCIES = {
  expert_military: 'Uzman Ateşli Silahlar',
  expert_alien: 'Uzaylı / Enerji Silahları'
};

export const MAX_EQUIPMENT_SLOTS = 3;
const SIDEARM_IDS = new Set(['makarov', 'pistol9', 'silenced22', 'bayonet', 'crowbar', 'knuckles']);

/**
 * Classifies an item into its tactical loadout slot category:
 *  - 'sidearm': pistols or small melee weapons (fits Slot 2 Yan Silah OR Slot 1 Ana Silah)
 *  - 'primary': rifles/shotguns/heavy weapons (fits Slot 1 Ana Silah only)
 *  - 'equipment': med / tool / explosives (fits Slots 3–5 Ekipman)
 *  - 'armor': worn armor (does not consume a weapon/equipment slot)
 *  - 'intel': documents / keycards / story items (does not consume a tactical slot)
 */
export function itemSlotCategory(item) {
  if (!item) return 'equipment';
  const explicit = item.slot || itemRule(item)?.slot;
  if (explicit && ['primary', 'sidearm', 'equipment', 'armor', 'intel'].includes(explicit)) return explicit;
  if (item.type === 'armor' || (itemRule(item)?.armor && item.type !== 'weapon')) return 'armor';
  if (item.type === 'intel') return 'intel';
  if (item.type === 'melee' || SIDEARM_IDS.has(item.id)) return 'sidearm';
  if (item.type === 'weapon') return 'primary';
  return 'equipment';
}

export function assignLoadoutSlots(inventory = []) {
  const list = Array.isArray(inventory) ? inventory : [];
  let primary = null;
  let sidearm = null;
  const equipment = [];
  const armor = [];
  const intel = [];
  const overflow = [];

  // Pass 1: primary-only weapons first so they always claim Slot 1
  const sidearms = [];
  for (const item of list) {
    if (!item) continue;
    const cat = itemSlotCategory(item);
    if (cat === 'armor') armor.push(item);
    else if (cat === 'intel') intel.push(item);
    else if (cat === 'primary') {
      if (!primary) primary = item;
      else overflow.push(item);
    } else if (cat === 'sidearm') {
      sidearms.push(item);
    } else {
      if (equipment.length < MAX_EQUIPMENT_SLOTS) equipment.push(item);
      else overflow.push(item);
    }
  }

  // Pass 2: sidearms fill Slot 2 first, then Slot 1 (Primary accepts any weapon)
  for (const s of sidearms) {
    if (!sidearm) sidearm = s;
    else if (!primary) primary = s;
    else overflow.push(s);
  }

  while (equipment.length < MAX_EQUIPMENT_SLOTS) equipment.push(null);
  return { primary, sidearm, equipment, armor, intel, overflow };
}

export function canFitInLoadout(inventory = [], item) {
  if (!item) return { ok: false, reason: 'Geçersiz eşya.' };
  const list = Array.isArray(inventory) ? inventory : [];
  // Consumables with the exact same id stack cleanly without using a new slot
  if (typeof item.uses === 'number' && list.some((i) => i.id === item.id && typeof i.uses === 'number')) {
    return { ok: true };
  }
  const cat = itemSlotCategory(item);
  if (cat === 'armor' || cat === 'intel') return { ok: true };
  const slots = assignLoadoutSlots(list);
  if (cat === 'primary') {
    if (!slots.primary) return { ok: true };
    return { ok: false, reason: 'Alıcının Ana Silah slotu (1) dolu.' };
  }
  if (cat === 'sidearm') {
    if (!slots.sidearm || !slots.primary) return { ok: true };
    return { ok: false, reason: 'Alıcının hem Ana Silah (1) hem Yan Silah (2) slotu dolu.' };
  }
  const eqUsed = slots.equipment.filter(Boolean).length;
  if (eqUsed < MAX_EQUIPMENT_SLOTS) return { ok: true };
  return { ok: false, reason: `Alıcının ${MAX_EQUIPMENT_SLOTS} ekipman slotu (3–5) dolu.` };
}

/**
 * v4.55: "Kime ver" menüsü. Her takım arkadaşı için eşyanın sığıp sığmadığı ve sığmıyorsa kısa gerekçe.
 * 4 Aralık Tur 15: alıcının slotu doluydu, menü bunu göstermediği için devir sessizce reddedildi.
 * → [{ id, name, ok, reason }]
 */
export function giveTargetOptions(item, teammates = []) {
  return (Array.isArray(teammates) ? teammates : []).map((p) => {
    const fit = canFitInLoadout(p?.inventory || [], item);
    return { id: p.id, name: p.name || p.id, ok: fit.ok, reason: fit.ok ? '' : String(fit.reason || '').replace(/^Alıcının /, '') };
  });
}

export const ARCHETYPE_PROFICIENCIES = {
  veteran: ['expert_military', 'expert_alien'],
  outlaw: [],
  defector: ['expert_military'],
  infiltrator: ['expert_military'],
  techie: ['expert_alien'],
  smuggler: [],
  medic: []
};

export const ARCHETYPE_PASSIVES = {
  veteran: {
    id: 'veteran',
    name: 'Silah Ustası',
    icon: '🎖️',
    desc: 'Basit, Uzman Ateşli ve Uzaylı/Enerji silahları dahil tüm silahlara tam yeterlilik (hiçbir silahta dezavantaj almaz).'
  },
  outlaw: {
    id: 'outlaw',
    name: 'Sokak Gözdağı',
    icon: '👊',
    desc: 'Sivillere ve düşük seviye düşmanlara (mekanik/robot/uzaylı hariç) gözdağı/tehdit zarlarında otomatik Avantaj (2d20↑).',
    advantageTags: ['intimidate']
  },
  infiltrator: {
    id: 'infiltrator',
    name: 'Usta Parmaklar',
    icon: '🗝️',
    desc: 'Anahtarlı kilit açmada doğuştan Avantaj (2d20↑) · El çabukluğu ve gizlilik zarlarında +1 bonus.',
    advantageTags: ['lockpick'],
    bonusTags: ['sleight', 'stealth'],
    tagBonus: 1
  },
  techie: {
    id: 'techie',
    name: 'Sistem Korsanı',
    icon: '💻',
    desc: 'Hackleme ve elektronik/tamir zarlarında eşyasız bile doğuştan Avantaj (2d20↑) · Uzaylı silahlarına yeterlilik.',
    advantageTags: ['hack', 'repair']
  },
  medic: {
    id: 'medic',
    name: 'Soğukkanlı Müdahale',
    icon: '🩺',
    desc: 'Stres ne kadar yüksek olursa olsun ilk yardım zarları stres cezasından etkilenmez ve +1 bonus alır.',
    ignoreStressTags: ['first_aid'],
    bonusTags: ['first_aid'],
    tagBonus: 1
  },
  smuggler: {
    id: 'smuggler',
    name: 'Kontrol Noktası Kurdu',
    icon: '🚐',
    desc: 'Blöf ve kaçış/sürüş zarlarında +1 bonus.',
    bonusTags: ['bluff', 'escape'],
    tagBonus: 1
  },
  defector: {
    id: 'defector',
    name: 'Asayiş Protokolü',
    icon: '📡',
    desc: 'Basit ve Uzman Ateşli Silahlara tam yeterlilik · Asayişe karşı blöf zarlarında +1 bonus.',
    bonusTags: ['bluff'],
    tagBonus: 1
  }
};

export function archetypePassiveOf(playerOrId) {
  if (!playerOrId) return null;
  const key = typeof playerOrId === 'string'
    ? playerOrId
    : (playerOrId.archetypeId || playerOrId.archetype || '');
  return ARCHETYPE_PASSIVES[key] || null;
}

/**
 * Evaluates deterministic archetype passive effects for a pending roll:
 * innate advantage tags, flat +1 tag/defense bonuses, and stress immunity (e.g. Medic first aid).
 */
export function archetypeRollEffects(roll, player) {
  const empty = { advantageSources: [], bonus: 0, bonusSources: [], ignoreStress: false, passive: null };
  if (!roll || roll.kind === 'breaking' || !player) return empty;
  const passive = archetypePassiveOf(player);
  if (!passive) return empty;

  const rawTags = Array.isArray(roll.tags) ? roll.tags : [];
  const tags = new Set(rawTags);
  const reason = String(roll.reason || '');

  // Safe fallback detection if GM omitted explicit tags on obvious first-aid / intimidation / sleight rolls
  if (!tags.has('first_aid') && roll.stat === 'int' && /(ilk yard[ıi]m|kanama|sarg[ıi]|tedavi|canland[ıi]r|yara)/i.test(reason)) {
    tags.add('first_aid');
  }
  if (!tags.has('intimidate') && roll.stat === 'cha'
    && /(tehdit|g[öo]zda[ğg][ıi]|korkut|sindir)/i.test(reason)
    && !/(dron|drone|robot|mekanik|uzayl[ıi]|g[öo]zetmen)/i.test(reason)) {
    tags.add('intimidate');
  }
  if (!tags.has('sleight') && roll.stat === 'agi' && /(el [çc]abuklu[ğg]u|yankesici|a[şs][ıi]r|gizlice al)/i.test(reason)) {
    tags.add('sleight');
  }

  const advantageSources = [];
  if (passive.advantageTags?.some((t) => tags.has(t))) {
    advantageSources.push(`${passive.name} (Sınıf)`);
  }

  let bonus = 0;
  const bonusSources = [];
  if (passive.bonusTags?.some((t) => tags.has(t)) && passive.tagBonus) {
    bonus += passive.tagBonus;
    bonusSources.push(`${passive.name} +${passive.tagBonus}`);
  }
  if (passive.defenseBonus && roll.defense === true) {
    bonus += passive.defenseBonus;
    bonusSources.push(`${passive.name} +${passive.defenseBonus}`);
  }

  const ignoreStress = Boolean(passive.ignoreStressTags?.some((t) => tags.has(t)));
  return { advantageSources, bonus, bonusSources, ignoreStress, passive };
}

export const ITEM_RULES = {
  bandage_1: { use: { heal: 2, removeStatus: ['Kanama'] }, target: 'any' },
  medkit: { use: { heal: 4, removeStatus: ['Kanama'] }, target: 'any', revive: true },
  stim: { use: { stress: -2, removeStatus: ['Şok'] }, target: 'any' },
  jammer: { use: { squadAdvantage: ['stealth'] }, target: 'self' },
  smoke: { use: { squadAdvantage: ['stealth', 'escape'] }, target: 'self' },
  vest: { armor: 1 },
  fake_id: { advantageTags: ['bluff'] },
  lockpick: { advantageTags: ['lockpick'] },
  toolkit: { advantageTags: ['lockpick', 'repair', 'hack'] },
  ak47: { weaponTier: 'expert', proficiency: 'expert_military' },
  m4: { weaponTier: 'expert', proficiency: 'expert_military' },
  silenced22: { weaponTier: 'expert', proficiency: 'expert_military' }
};

export function itemRule(item) {
  if (!item) return null;
  if (item.rules && typeof item.rules === 'object') return item.rules;
  return ITEM_RULES[item.id] || null;
}

export function isUsable(item) {
  const rule = itemRule(item);
  return Boolean(rule?.use) && typeof item.uses === 'number' && item.uses > 0;
}

export const PERKS = [
  {
    id: 'iron_nerves',
    name: 'Soğukkanlı',
    icon: '🧠',
    desc: 'KONTROL zarlarına +1 ve GERGİN (5–7 stres) cezasını yok sayar.'
  },
  {
    id: 'sharpshooter',
    name: 'Keskin Nişancı',
    icon: '🎯',
    desc: 'Tam siperde ateşli silah −2 cezasını yok sayar ve Uzman Ateşli Silahlarda yeterlilik kazandırır.'
  },
  {
    id: 'field_medic',
    name: 'Saha Sıhhiyecisi',
    icon: '🩹',
    desc: 'İlk yardım eşyalarını kullandığında hedefe fazladan +2 HP verir.'
  },
  {
    id: 'ghost_step',
    name: 'Gölge Adım',
    icon: '👤',
    desc: 'Gizlilik (stealth) ve Kaçış (escape) zarlarında doğal avantaj (2d20↑) sağlar.',
    advantageTags: ['stealth', 'escape']
  },
  {
    id: 'hardened',
    name: 'Zırhlı İrade',
    icon: '🛡️',
    desc: 'Maksimum HP +2 (hemen +2 HP) ve her isabette ek −1 hasar azaltma.'
  }
];

export const PERKS_BY_ID = Object.fromEntries(PERKS.map((p) => [p.id, p]));

export function hasPerk(player, perkId) {
  return Array.isArray(player?.perks) && player.perks.includes(perkId);
}

function resolveArchetypeId(player) {
  if (!player) return '';
  if (player.archetypeId && ARCHETYPE_PROFICIENCIES[player.archetypeId]) return player.archetypeId;
  const raw = String(player.archetype || '').toLowerCase();
  if (raw === 'veteran' || raw.includes('asker') || raw.includes('nişancı')) return 'veteran';
  if (raw === 'defector' || raw.includes('firari') || raw.includes('asayiş')) return 'defector';
  if (raw === 'infiltrator' || raw.includes('casus')) return 'infiltrator';
  if (raw === 'techie' || raw.includes('teknisyen') || raw.includes('hacker')) return 'techie';
  if (raw === 'smuggler' || raw.includes('kaçakçı') || raw.includes('sürücü')) return 'smuggler';
  if (raw === 'medic' || raw.includes('doktor')) return 'medic';
  return '';
}

export function weaponTierOf(item) {
  if (!item) return null;
  const rule = itemRule(item);
  if (item.tier === 'expert' || rule?.weaponTier === 'expert') return 'expert';
  if (item.tier === 'simple' || rule?.weaponTier === 'simple') return 'simple';
  if (item.type === 'weapon' || item.type === 'melee') return 'simple';
  return null;
}

export function weaponProficiencyKey(item) {
  if (weaponTierOf(item) !== 'expert') return null;
  const rule = itemRule(item);
  return item.proficiency || rule?.proficiency || 'expert_military';
}

export function playerProficiencies(player) {
  const out = new Set();
  const archId = resolveArchetypeId(player);
  for (const p of ARCHETYPE_PROFICIENCIES[archId] || []) out.add(p);
  if (Array.isArray(player?.proficiencies)) {
    for (const p of player.proficiencies) {
      if (typeof p === 'string' && p.trim()) out.add(p.trim());
    }
  }
  if (hasPerk(player, 'sharpshooter')) out.add('expert_military');
  return [...out];
}

export function isProficientWithWeapon(player, item) {
  const tier = weaponTierOf(item);
  if (tier !== 'expert') return true;
  const req = weaponProficiencyKey(item);
  return playerProficiencies(player).includes(req);
}

export function armorOf(player) {
  const gearArmor = (player?.inventory || []).reduce((sum, it) => sum + (Number(itemRule(it)?.armor) || 0), 0);
  return gearArmor + (hasPerk(player, 'hardened') ? 1 : 0);
}

// ================= v4.0 STAT SCALE (0–20 D&D) & DYNAMIC WILLPOWER (0–10) =================
export const STAT_KEYS = ['str', 'agi', 'end', 'int', 'cha', 'ctrl'];
export const LEGACY_STAT_KEYS = ['aim', 'wil'];
export const ALL_STAT_KEYS = [...STAT_KEYS, ...LEGACY_STAT_KEYS];
export const STAT_LABELS = {
  str: 'GÜÇ',
  agi: 'ÇEVİKLİK',
  end: 'DAYANIKLILIK',
  int: 'ZEKÂ',
  cha: 'KARİZMA',
  ctrl: 'KONTROL',
  aim: 'NİŞAN',
  wil: 'İRADE'
};
export const STAT_BASE = 10;
export const STAT_MIN_LOBBY = 6;
export const STAT_MAX_LOBBY = 18;
export const STAT_MAX = 20;
export const WILLPOWER_MAX = 10;
export const PUSH_WILLPOWER_COST = 2;
export const PUSH_ROLL_BONUS = 2;

/**
 * Converts a 0–20 stat score to its D&D-style roll modifier:
 *   10/11 → 0 · 12/13 → +1 · 14/15 → +2 · 16/17 → +3 · 18/19 → +4 · 20 → +5
 *   8/9 → -1 · 6/7 → -2 · 4/5 → -3 · 2/3 → -4 · 0/1 → -5
 */
export function statModifier(score) {
  const n = Number(score);
  if (!Number.isFinite(n)) return 0;
  return Math.max(-5, Math.min(5, Math.floor((n - 10) / 2)));
}

export function formatMod(mod) {
  const n = Number(mod) || 0;
  return `${n >= 0 ? '+' : ''}${n}`;
}

/** Detects a v3.x 5-stat (-1..+4 modifier) stats object so legacy saves/tests stay compatible. */
export function isLegacyStats(stats) {
  if (!stats || typeof stats !== 'object') return false;
  const hasV4 = ['str', 'cha', 'ctrl'].some((k) => typeof stats[k] === 'number');
  if (hasV4) return false;
  const hasLegacy = typeof stats.aim === 'number' || typeof stats.wil === 'number';
  if (hasLegacy) return true;
  const vals = Object.values(stats).filter((v) => typeof v === 'number');
  return vals.length > 0 && vals.every((v) => v <= 5);
}

/** Returns the 0–20 score for a stat (migrating on the fly if stats is legacy). */
export function statScoreOf(player, key) {
  const stats = player?.stats;
  if (!stats || typeof stats !== 'object') return STAT_BASE;
  if (isLegacyStats(stats)) {
    const migrated = migrateLegacyStats(stats);
    const mapped = key === 'aim' ? 'agi' : key === 'wil' ? 'ctrl' : key;
    return migrated[mapped] ?? STAT_BASE;
  }
  const mapped = key === 'aim' ? 'agi' : key === 'wil' ? 'ctrl' : key;
  const v = Number(stats[mapped]);
  return Number.isFinite(v) ? v : STAT_BASE;
}

/** Returns the roll modifier for a player's stat (handles both v4.0 0–20 scores and legacy v3.x mods). */
export function statModOf(player, key) {
  const stats = player?.stats;
  if (!stats || typeof stats !== 'object') return 0;
  if (isLegacyStats(stats)) {
    if (typeof stats[key] === 'number') return Number(stats[key]) || 0;
    if (key === 'str') return Number(stats.end) || 0;
    if (key === 'cha' || key === 'ctrl') return Number(stats.wil) || 0;
    return 0;
  }
  const mapped = key === 'aim' ? 'agi' : key === 'wil' ? 'ctrl' : key;
  const raw = stats[mapped];
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
  return statModifier(raw);
}

export function migrateLegacyStats(stats = {}) {
  if (!isLegacyStats(stats)) {
    const out = {};
    for (const k of STAT_KEYS) {
      const v = Number(stats?.[k]);
      out[k] = Number.isFinite(v) ? Math.max(0, Math.min(STAT_MAX, Math.round(v))) : STAT_BASE;
    }
    return out;
  }
  const clamp = (v) => Math.max(STAT_MIN_LOBBY, Math.min(STAT_MAX, Math.round(v)));
  const aim = Number(stats.aim) || 0;
  const agi = Number(stats.agi) || 0;
  const end = Number(stats.end) || 0;
  const int = Number(stats.int) || 0;
  const wil = Number(stats.wil) || 0;
  return {
    str: clamp(10 + Math.max(0, end) * 2),
    agi: clamp(10 + Math.max(aim, agi) * 2),
    end: clamp(10 + end * 2),
    int: clamp(10 + int * 2),
    cha: clamp(10 + wil * 2),
    ctrl: clamp(10 + wil * 2)
  };
}

/** Upgrades a legacy v3.x player object in-place to v4.0 6-stat (0–20) + dynamic willpower (0–10). */
export function migrateLegacyPlayer(player) {
  if (!player || typeof player !== 'object') return false;
  let changed = false;
  if (isLegacyStats(player.stats)) {
    player.stats = migrateLegacyStats(player.stats);
    changed = true;
  }
  if (typeof player.willpower !== 'number' || !Number.isFinite(player.willpower)) {
    player.willpower = WILLPOWER_MAX;
    changed = true;
  }
  return changed;
}

export function willpowerOf(player) {
  const v = Number(player?.willpower);
  if (!Number.isFinite(v)) return WILLPOWER_MAX;
  return Math.max(0, Math.min(WILLPOWER_MAX, Math.round(v)));
}

/** Whether a player can actively spend 2 Willpower ("Kendini Zorla") for +2 on this roll. */
export function canPushRoll(roll, player) {
  if (!roll || roll.kind === 'breaking' || roll.contested) return false;
  if (!player || player.alive === false) return false;
  return willpowerOf(player) >= PUSH_WILLPOWER_COST;
}

// v4.58: Zorluk kademeleri. 4 Aralık gecesi 27 zarın neredeyse hepsi DC 12–14 bandındaydı ve başarı %70'ti.
// GM zara `tier` yazabilir; köprü DC'yi kademeden doldurur, ikisi çelişirse GM'e not yazar.
export const DIFFICULTY_TIERS = {
  kolay: { label: 'Kolay', min: 8, max: 11, dc: 10 },
  orta: { label: 'Orta', min: 12, max: 14, dc: 13 },
  zor: { label: 'Zor', min: 15, max: 17, dc: 16 },
  olumcul: { label: 'Ölümcül', min: 18, max: 20, dc: 19 }
};
const TIER_ALIASES = {
  kolay: 'kolay', easy: 'kolay', orta: 'orta', medium: 'orta', normal: 'orta', zor: 'zor', hard: 'zor',
  olumcul: 'olumcul', deadly: 'olumcul', lethal: 'olumcul'
};
const foldTr = (s) => String(s || '').trim().toLocaleLowerCase('tr-TR')
  .replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g');

/** "Zor", "hard", "ÖLÜMCÜL" → kademe anahtarı; tanınmazsa null. */
export function difficultyTierOf(value) {
  return TIER_ALIASES[foldTr(value)] || null;
}

/** DC hangi kademeye düşer (8'in altı kolay, 20'nin üstü ölümcül sayılır). */
export function tierForDc(dc) {
  const n = Number(dc);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n <= DIFFICULTY_TIERS.kolay.max) return 'kolay';
  if (n <= DIFFICULTY_TIERS.orta.max) return 'orta';
  if (n <= DIFFICULTY_TIERS.zor.max) return 'zor';
  return 'olumcul';
}

// v4.58: Kademeli sonuç. Iskalama ile başarı arasında ton farkı GM'e gider:
// kıl payı (1–2 eksik) yumuşak ıskalamadır, güçlü başarı (5+ fazla) ekstra kazanç getirir.
export const NEAR_MISS_MARGIN = 2;
export const STRONG_SUCCESS_MARGIN = 5;
/** Zardan sonra Kendini Zorla: aynı 2 irade ve +2, ama son anda toparlanmanın bedeli +1 stres. */
export const LATE_PUSH_STRESS = 1;
export const OUTCOME_LABELS = {
  critical: 'KRİTİK BAŞARI',
  strong: 'GÜÇLÜ BAŞARI',
  success: 'BAŞARILI',
  near_miss: 'KIL PAYI',
  fail: 'BAŞARISIZ',
  critical_fail: 'KRİTİK HATA'
};

/** Çözülmüş zarın sonucu: critical|strong|success|near_miss|fail|critical_fail; ikna, kırılma ve boş şarjörde null. */
export function rollOutcomeTier(r) {
  if (!r || r.contested || r.kind === 'breaking' || r.outOfAmmo) return null;
  if (r.natural === 20) return 'critical';
  if (r.natural === 1) return 'critical_fail';
  const margin = Number(r.total) - Number(r.dc);
  if (!Number.isFinite(margin)) return null;
  if (r.success) return margin >= STRONG_SUCCESS_MARGIN ? 'strong' : 'success';
  return -margin <= NEAR_MISS_MARGIN ? 'near_miss' : 'fail';
}

/** Kıl payı ıskalanan zarda oyuncu son anda kendini zorlayabilir mi (zardan önce zorlamadıysa ve 2 iradesi varsa). */
export function canLatePush(roll, player) {
  const r = roll?.result || roll;
  if (!r || rollOutcomeTier(r) !== 'near_miss' || r.pushWillpower) return false;
  return canPushRoll(roll, player);
}

/** Detects whether `myPlayerId` is the single remaining unready active player in a 2+ squad. */
export function lastUnreadyStatus(state, myPlayerId) {
  if (!state || state.phase !== 'playing' || !myPlayerId) {
    return { isLast: false, readyCount: 0, activeCount: 0 };
  }
  const active = Object.values(state.players || {}).filter((p) => p && p.alive !== false && !p.afk);
  const activeCount = active.length;
  const readyCount = active.filter((p) => p.ready).length;
  if (activeCount < 2) return { isLast: false, readyCount, activeCount };
  const me = state.players?.[myPlayerId];
  const isLast = Boolean(me && me.alive !== false && !me.afk && !me.ready && readyCount === activeCount - 1);
  return { isLast, readyCount, activeCount };
}

/** Computes subtle peripheral HUD atmosphere ('none' | 'wounded' | 'panic' | 'critical') for the local player. */
export function playerHudAtmosphere(player) {
  if (!player || player.alive === false) return 'none';
  const maxHp = Math.max(1, Number(player.maxHp) || 12);
  const hp = Number(player.hp ?? maxHp);
  const statuses = Array.isArray(player.statusEffects) ? player.statusEffects : [];
  const bleeding = statuses.some((s) => /kanama/i.test(String(s)));
  const wounded = hp <= 0 || (hp / maxHp) <= 0.35 || bleeding;
  const panic = (Number(player.stress) || 0) >= 8 || willpowerOf(player) <= 4;
  if (wounded && panic) return 'critical';
  if (wounded) return 'wounded';
  if (panic) return 'panic';
  return 'none';
}

export function willpowerTierInfo(wp) {
  const w = Math.max(0, Math.min(WILLPOWER_MAX, Math.round(Number(wp ?? WILLPOWER_MAX))));
  if (w <= 0) {
    return { tier: 'ÇÖKÜŞ', cls: 'red', tip: 'İrade tükendi! Bu sahnede karakter içsel dürtüsüyle ters tepki verir, ardından 3\'e toparlanır.' };
  }
  if (w <= 4) {
    return { tier: 'SARSILMIŞ', cls: 'red', tip: 'Mizacınla çelişen hamlede zor KONTROL zarı — başarısızlıkta donma, geri çekilme veya ters tepki.' };
  }
  if (w <= 6) {
    return { tier: 'TEREDDÜT', cls: 'amber', tip: 'Mizacınla çelişen hamlelerde dezavantaj veya ek stres riski.' };
  }
  return { tier: 'KARARLI', cls: 'cyan', tip: 'İraden sağlam; karakterin tam kontrolünde.' };
}

/**
 * v4.55: İrade bir kademe aşağı indi mi? İndiyse GM'e anlatı ipucu ve akış satırı.
 * 4 Aralık: bir karakter "Kendini Zorla" ile 10'dan 4'e indi, anlatıda hiç hissedilmedi.
 * → null | { from, to, willpower, title, feed, cue }
 */
export const WILLPOWER_TIER_CUES = {
  'TEREDDÜT': 'Elleri titriyor, sesi çatallanıyor, kararlarından önce bir an duraksıyor. Bu turun anlatısında bunu en az bir cümleyle göster.',
  'SARSILMIŞ': 'Sınırda: nefesi kesik, gözleri dolabilir, ağlamaklı ya da öfkeli patlayabilir. Bunu bir anlatı anıyla göster; mizacıyla çelişen ağır bir hamlede zor KONTROL zarı iste.',
  'ÇÖKÜŞ': 'Kontrol kırıldı: içsel dürtüsüyle istemsiz bir tepki veriyor (donma, kaçma, ağlama krizi, öfke). Bunu oynat; ardından İrade 3’e toparlanır.'
};

export function willpowerTierShift(before, after) {
  const a = willpowerTierInfo(before).tier;
  const b = willpowerTierInfo(after).tier;
  if (a === b || Number(after) >= Number(before) || !WILLPOWER_TIER_CUES[b]) return null;
  const feed = {
    'TEREDDÜT': 'iradesi sarsılmaya başladı',
    'SARSILMIŞ': 'sınırda; iradesi çatırdıyor',
    'ÇÖKÜŞ': 'iradesini tüketti'
  }[b];
  return { from: a, to: b, willpower: Math.max(0, Math.round(Number(after))), title: `İRADE · ${b}`, feed, cue: WILLPOWER_TIER_CUES[b] };
}

/**
 * High Endurance modifier (+3/+4/+5) raises maximum stress capacity and bleed-out grace turns at 0 HP.
 *  - END mod <= +2 (score <= 15) -> maxStress 10, bleedOut 2 turns
 *  - END mod == +3 (score 16–17) -> maxStress 11, bleedOut 3 turns
 *  - END mod == +4 (score 18–19) -> maxStress 12, bleedOut 3 turns
 *  - END mod >= +5 (score 20)    -> maxStress 13, bleedOut 4 turns
 */
export function maxStressOf(player) {
  const endMod = statModOf(player, 'end');
  if (endMod >= 5) return 13;
  if (endMod >= 4) return 12;
  if (endMod >= 3) return 11;
  return 10;
}

export function bleedOutTurnsOf(player) {
  const endMod = statModOf(player, 'end');
  if (endMod >= 5) return 4;
  return endMod >= 3 ? 3 : 2;
}

/**
 * Sanitizes a tactical battlemap movement intent (`moveIntent`).
 * Accepts `{ x, y, label? }` or `[x, y]`; clamps to battlemap bounds (x: 4..96, y: 5..61).
 */
export function cleanMoveIntent(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const rx = Array.isArray(raw) ? Number(raw[0]) : Number(raw.x);
  const ry = Array.isArray(raw) ? Number(raw[1]) : Number(raw.y);
  if (!Number.isFinite(rx) || !Number.isFinite(ry)) return null;
  const x = Math.round(Math.max(4, Math.min(96, rx)) * 10) / 10;
  const y = Math.round(Math.max(5, Math.min(61, ry)) * 10) / 10;
  const out = { x, y };
  if (!Array.isArray(raw) && typeof raw.label === 'string') {
    const lbl = raw.label.trim().slice(0, 48);
    if (lbl) out.label = lbl;
  }
  return out;
}

// ================= COMMITTED MOVEMENT (v4.36 — BG3-style combat move) =================
// Krokide 10 birim ≈ 5 m. Çatışmada oyuncunun hareket oku "taahhütlü" harekettir:
// köprü tur gönderilirken menzili ve engelleri bu fonksiyonlarla doğrular, jetonu taşır;
// tarayıcı aynı fonksiyonla önizler (oyuncu köprünün koyacağı yeri birebir görür).
export const TACTICAL_M_PER_UNIT = 0.5;
export const MOVE_BASE_M = 9;
export const BLOCKING_PROP_KINDS = ['cover', 'obstacle', 'building', 'wall'];

/** Metre cinsinden tur başına hareket bütçesi: 9 m + ÇEV değiştiricisi (−2..+3); yerdeki/ölü karakter 0. */
export function moveBudgetM(player) {
  if (!player || player.alive === false) return 0;
  if (Number.isFinite(Number(player.hp)) && Number(player.hp) <= 0) return 0;
  const agi = Math.max(-2, Math.min(3, statModOf(player, 'agi')));
  return MOVE_BASE_M + agi;
}

/** GM'in henüz konumlamadığı oyuncunun otomatik yeri (ana aracın içinde/yanında 2×3 küme). */
export function autoPlayerSpot(props, idx) {
  const vehicle = (Array.isArray(props) ? props : []).find((pr) => pr && pr.kind === 'vehicle');
  const anchorX = vehicle ? Number(vehicle.x ?? 21) : 20;
  const anchorY = vehicle ? Number(vehicle.y ?? 52.5) : 48;
  const offsets = vehicle
    ? [[-6.8, -2.5], [-6.8, 2.5], [-1.6, -2.5], [-1.6, 2.5], [3.3, -2.8], [3.3, 2.8]]
    : [[-6.5, -2.5], [-6.5, 2.5], [0, -2.5], [0, 2.5], [6.5, -2.5], [6.5, 2.5]];
  const [ox, oy] = offsets[Math.max(0, idx) % offsets.length];
  return {
    x: Math.max(5, Math.min(95, anchorX + ox)),
    y: Math.max(6, Math.min(60, anchorY + oy)),
    vehicleLabel: vehicle?.label || null
  };
}

/**
 * Oyuncunun krokideki güncel konumu: GM jetonu varsa o, yoksa tarayıcının da kullandığı otomatik yer.
 * `players` durumdaki sırayla verilmeli (otomatik yer, konumsuz canlı oyuncular arasındaki sıraya göre).
 */
export function playerTacticalPos(tm, playerId, players = []) {
  if (!tm || !playerId) return null;
  const tokens = Array.isArray(tm.tokens) ? tm.tokens : [];
  const tok = tokens.find((t) => t && t.id === playerId);
  if (tok && Number.isFinite(Number(tok.x)) && Number.isFinite(Number(tok.y))) {
    return { x: Number(tok.x), y: Number(tok.y) };
  }
  const placed = new Set(tokens.map((t) => t?.id));
  const unplaced = (Array.isArray(players) ? players : []).filter((p) => p && p.alive !== false && !placed.has(p.id));
  const idx = unplaced.findIndex((p) => p.id === playerId);
  if (idx < 0) return null;
  const spot = autoPlayerSpot(tm.props, idx);
  return { x: spot.x, y: spot.y };
}

function insideProp(pt, p, margin = 0) {
  const w = Number(p.w) / 2 + margin;
  const h = Number(p.h) / 2 + margin;
  return Math.abs(pt.x - Number(p.x)) < w && Math.abs(pt.y - Number(p.y)) < h;
}

/**
 * Taahhütlü hareketi çözer: hedefi bütçe çemberine kırpar, siper/engel kutusunun içine düşen
 * noktayı en yakın kenarın hemen dışına (siperin dibine) iter. Sonuç `{ x, y, distanceM, budgetM,
 * clamped, blockedBy?, coverNear?, label? }`; geçersiz girişte null.
 */
export function resolveCommittedMove({ from, to, budgetM, props = [] } = {}) {
  const fx = Number(from?.x);
  const fy = Number(from?.y);
  const target = cleanMoveIntent(to);
  if (!Number.isFinite(fx) || !Number.isFinite(fy) || !target) return null;
  const origin = { x: fx, y: fy };
  const budget = Math.max(0, Number(budgetM) || 0);
  const maxU = budget / TACTICAL_M_PER_UNIT;
  const blocking = (Array.isArray(props) ? props : []).filter((p) => p && BLOCKING_PROP_KINDS.includes(p.kind)
    && [p.x, p.y, p.w, p.h].every((v) => Number.isFinite(Number(v))));
  // Düz çizgide: hedef bütçe çemberine kırpılır, siper/engel kutusuna düşen nokta dibine itilir
  let { pt, clamped, blockedBy, blockedCover } = pushOutOfBlocking(blocking, { x: target.x, y: target.y }, origin, maxU);
  let path = null;
  let lengthU = Math.hypot(pt.x - fx, pt.y - fy);
  // v4.49: düz yol duvar/bina/tam siper/kapalı kapıdan geçiyorsa etrafından dolaşan yolu bul
  if (!segmentWalkable(props, origin, pt)) {
    const goal = pushOutOfBlocking(blocking, { x: target.x, y: target.y }, origin, Infinity);
    let route = findRoute(props, origin, goal.pt);
    let doorStop = null;
    if (!route.reached) {
      doorStop = routeToClosedDoor(props, origin, goal.pt);
      if (doorStop) route = doorStop.route;
    }
    const cut = cutRoute(route.points, maxU);
    pt = cut.end;
    path = cut.points;
    lengthU = cut.length;
    clamped = cut.cut;
    blockedBy = goal.blockedBy;
    blockedCover = goal.blockedCover;
    if (doorStop && !cut.cut) {
      blockedBy = String(doorStop.door.label || doorStop.door.id || '').slice(0, 48) || blockedBy;
      blockedCover = null;
    } else if (!route.reached && !cut.cut) {
      const wall = firstSolidAlong(props, origin, pt, goal.pt);
      if (wall) {
        blockedBy = String(wall.label || wall.id || '').slice(0, 48) || blockedBy;
        blockedCover = null;
      }
    }
  }
  const x = Math.round(Math.max(4, Math.min(96, pt.x)) * 10) / 10;
  const y = Math.round(Math.max(5, Math.min(61, pt.y)) * 10) / 10;
  const out = {
    x,
    y,
    distanceM: Math.round(lengthU * TACTICAL_M_PER_UNIT * 10) / 10,
    budgetM: budget,
    clamped
  };
  if (path && path.length > 2) {
    out.path = path.map((q) => ({ x: Math.round(q.x * 10) / 10, y: Math.round(q.y * 10) / 10 }));
    out.path[out.path.length - 1] = { x, y };
  }
  if (blockedBy) out.blockedBy = blockedBy;
  if (blockedCover) out.coverNear = blockedCover;
  if (target.label) out.label = target.label;
  return out;
}

// Hedefi bütçeye kırpar ve siper/engel kutusunun içine düşen noktayı en yakın kenarın dışına iter
function pushOutOfBlocking(blocking, raw, origin, maxU) {
  const clampToBudget = (q) => {
    const d = Math.hypot(q.x - origin.x, q.y - origin.y);
    if (d <= maxU + 1e-6) return { q, cut: false };
    const k = d > 0 ? maxU / d : 0;
    return { q: { x: origin.x + (q.x - origin.x) * k, y: origin.y + (q.y - origin.y) * k }, cut: true };
  };
  let { q: pt, cut: clamped } = clampToBudget(raw);
  let blockedBy = null;
  let blockedCover = null;
  for (let pass = 0; pass < 2; pass++) {
    const hit = blocking.find((p) => insideProp(pt, p));
    if (!hit) break;
    if (!blockedBy) {
      blockedBy = String(hit.label || hit.id || '').slice(0, 48) || null;
      if (['half', 'full'].includes(hit.cover)) blockedCover = hit.cover;
    }
    const cx = Number(hit.x);
    const cy = Number(hit.y);
    const hw = Number(hit.w) / 2 + 1.2;
    const hh = Number(hit.h) / 2 + 1.2;
    const cands = [
      { x: cx - hw, y: pt.y },
      { x: cx + hw, y: pt.y },
      { x: pt.x, y: cy - hh },
      { x: pt.x, y: cy + hh }
    ].filter((c) => c.x >= 4 && c.x <= 96 && c.y >= 5 && c.y <= 61);
    if (!cands.length) break;
    // Önce bütçeye sığan kenarlar, sonra hedefe en yakın olan (oyuncunun gösterdiği yer)
    cands.sort((a, b) => {
      const ia = Math.hypot(a.x - origin.x, a.y - origin.y) <= maxU + 1e-6 ? 0 : 1;
      const ib = Math.hypot(b.x - origin.x, b.y - origin.y) <= maxU + 1e-6 ? 0 : 1;
      if (ia !== ib) return ia - ib;
      return Math.hypot(a.x - pt.x, a.y - pt.y) - Math.hypot(b.x - pt.x, b.y - pt.y);
    });
    const r = clampToBudget(cands[0]);
    pt = r.q;
    if (r.cut) clamped = true;
  }
  return { pt, clamped, blockedBy, blockedCover };
}

// ================= EXPLORATION (v4.37 — çatışma dışında serbest gezme) =================
// Çatışma yokken oyuncu jetonunu krokide serbestçe yürütür; köprü konumu hemen uygular.
// Menzil sınırı yok (yürüyerek gider), yalnız siper/engel kutusunun içine bırakılan nokta dibine iner.
export const EXPLORE_MAX_M = 999;
// v4.59: gergin sahnede (gizlilik, açık tehlike sayacı) tur başına yürüme bütçesi. 4 Aralık'ta tek hamlede 117 m yüründü.
// GM tacticalMapPatch.exploreBudgetM ile sayı verir; false her sahnede sınırsız yapar, null otomatiğe döner.
export const EXPLORE_TENSE_BUDGET_M = 20;

/** Bu sahnede keşif yürüyüşünün tur başına bütçesi (m); null = sınırsız. */
export function exploreBudgetM(state) {
  const tm = state?.tacticalMap;
  if (!tm || tm.exploreBudgetM === false) return null;
  const set = Number(tm.exploreBudgetM);
  if (tm.exploreBudgetM != null && Number.isFinite(set) && set > 0) return Math.round(set);
  return tm.stealth || isTenseScene(state) ? EXPLORE_TENSE_BUDGET_M : null;
}

/** Oyuncunun bu turda kalan yürüme mesafesi (m); bütçe yoksa null. */
export function exploreRemainingM(state, playerId) {
  const budget = exploreBudgetM(state);
  if (budget == null) return null;
  const turn = state.turnNumber || 0;
  const used = (state.exploreMoves || []).find((m) => m && m.playerId === playerId && m.turn === turn)?.distanceM || 0;
  return Math.max(0, Math.round((budget - used) * 10) / 10);
}
export const ENEMY_CONE_HALF_DEG = 25;

/**
 * Bir noktadaki tehlike kaynakları, kimlikleriyle: `{ kind: 'zone' | 'watcher', id, label, src }`.
 * Tehlike alanı (`zones[].kind === 'danger'`) ya da noktayı görüş konisinde (`facing` ± 25°, `cone` boyu) tutan düşman.
 */
export function hazardSourcesAt(tm, pt, tokens = null) {
  const out = [];
  const x = Number(pt?.x);
  const y = Number(pt?.y);
  if (!tm || !Number.isFinite(x) || !Number.isFinite(y)) return out;
  for (const z of Array.isArray(tm.zones) ? tm.zones : []) {
    if (!z || z.kind !== 'danger') continue;
    if (Math.hypot(x - Number(z.x), y - Number(z.y)) <= Number(z.r)) {
      out.push({ kind: 'zone', id: String(z.id), label: String(z.label || z.id).slice(0, 48), src: z });
    }
  }
  const list = Array.isArray(tokens) ? tokens : (Array.isArray(tm.tokens) ? tm.tokens : []);
  for (const t of list) {
    if (!t || t.side !== 'enemy' || t.alive === false) continue;
    const len = Number(t.cone);
    const facing = Number(t.facing);
    if (!Number.isFinite(len) || !Number.isFinite(facing)) continue;
    const dx = x - Number(t.x);
    const dy = y - Number(t.y);
    const dist = Math.hypot(dx, dy);
    if (dist > len || dist < 0.01) continue;
    const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
    const diff = Math.abs((((ang - facing) % 360) + 540) % 360 - 180);
    if (diff > ENEMY_CONE_HALF_DEG) continue;
    const sight = sightBetween(tm, { x: Number(t.x), y: Number(t.y) }, { x, y });
    if (sight?.block === 'full') continue;
    const h = { kind: 'watcher', id: String(t.id), label: String(t.label || t.id).slice(0, 40), src: t };
    if (sight) h.cover = sight.label;
    out.push(h);
  }
  return out;
}

// ================= LINE OF SIGHT (v4.39 — siper görüşü keser) =================
/** Yarım siper arkasından görülen oyuncunun gizlilik zarına eklenen bonus (savunmadaki yarım siper +2 ile aynı). */
export const HALF_COVER_STEALTH_BONUS = 2;

/** Nesnenin görüşe etkisi: 'full' (bina, duvar, tam siper), 'half' (yarım siper, araç, engel) ya da null. `sight` alanı GM'in elle ayarıdır. */
export function sightBlockOf(prop) {
  if (!prop) return null;
  // v4.46: kapalı kapı görüşü tamamen keser, açık kapı hiç kesmez
  if (prop.kind === 'door') return prop.open ? null : 'full';
  if (prop.sight === 'full' || prop.sight === 'half') return prop.sight;
  if (prop.sight === 'none') return null;
  if (prop.kind === 'building' || prop.kind === 'wall' || prop.cover === 'full') return 'full';
  if (prop.cover === 'half' || ['cover', 'obstacle', 'vehicle'].includes(prop.kind)) return 'half';
  return null;
}

function propRect(p) {
  const cx = Number(p.x);
  const cy = Number(p.y);
  const hw = Number(p.w) / 2;
  const hh = Number(p.h) / 2;
  if (![cx, cy, hw, hh].every(Number.isFinite)) return null;
  return { x0: cx - hw, y0: cy - hh, x1: cx + hw, y1: cy + hh };
}

const insideRect = (r, pt) => pt.x > r.x0 && pt.x < r.x1 && pt.y > r.y0 && pt.y < r.y1;

/**
 * Hedef kapalı bir kapının ardındaysa (kapı açık olsa varılırdı) yol o kapının önünde biter: oyuncu
 * odanın arka duvarına değil kapıya yürür. Kapı yoksa ya da kapı açılsa da varılamıyorsa null.
 */
function routeToClosedDoor(props, from, to) {
  const list = Array.isArray(props) ? props : [];
  if (!list.some((p) => doorClosed(p))) return null;
  const ghost = list.map((p) => (doorClosed(p) ? { ...p, open: true } : p));
  const via = findRoute(ghost, from, to);
  if (!via.reached) return null;
  const pts = [via.points[0]];
  for (let k = 1; k < via.points.length; k++) {
    const a = via.points[k - 1];
    const b = via.points[k];
    const hit = closedDoorsAlong(list, a, b)[0];
    if (!hit) {
      pts.push(b);
      continue;
    }
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const back = Math.max(0, hit.t - 1.6 / len);
    if (back * len > 0.3) pts.push({ x: a.x + (b.x - a.x) * back, y: a.y + (b.y - a.y) * back });
    return { route: { points: pts, reached: false }, door: hit.prop };
  }
  return null;
}

/** a→b doğru parçasının kutuya ilk girdiği oran (0–1); değmiyorsa null (Liang–Barsky). */
function segmentEntry(a, b, r) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  const edges = [[-dx, a.x - r.x0], [dx, r.x1 - a.x], [-dy, a.y - r.y0], [dy, r.y1 - a.y]];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const t = q / p;
    if (p < 0) { if (t > t1) return null; if (t > t0) t0 = t; }
    else { if (t < t0) return null; if (t < t1) t1 = t; }
  }
  return t0 <= t1 ? t0 : null;
}

/**
 * İki nokta arasındaki görüş: null = açık, `{ block: 'full' | 'half', label }` = arada siper var.
 * Uçlardan birini içine alan nesne sayılmaz (kulübedeki nöbetçi dışarıyı görür).
 */
export function sightBetween(tm, from, to) {
  let half = null;
  for (const p of Array.isArray(tm?.props) ? tm.props : []) {
    const block = sightBlockOf(p);
    if (!block) continue;
    const r = propRect(p);
    if (!r || insideRect(r, from) || insideRect(r, to) || segmentEntry(from, to, r) === null) continue;
    const label = String(p.label || p.id).slice(0, 48);
    if (block === 'full') return { block, label };
    half = half || { block, label };
  }
  return half;
}

/**
 * Engellerle kesilmiş görüş konisinin köşeleri (tam siper ışını keser). Hiçbir ışın kesilmiyorsa null:
 * çizim düz yay olarak kalır.
 */
export function visionConeOutline(tm, cx, cy, facing, len, halfDeg = ENEMY_CONE_HALF_DEG) {
  const origin = { x: cx, y: cy };
  const rects = (Array.isArray(tm?.props) ? tm.props : [])
    .filter((p) => sightBlockOf(p) === 'full')
    .map(propRect)
    .filter((r) => r && !insideRect(r, origin));
  if (!rects.length) return null;
  const steps = 24;
  const pts = [];
  let cut = false;
  for (let i = 0; i <= steps; i++) {
    const rad = ((facing - halfDeg + (2 * halfDeg * i) / steps) * Math.PI) / 180;
    const end = { x: cx + Math.cos(rad) * len, y: cy + Math.sin(rad) * len };
    let t = 1;
    for (const r of rects) {
      const e = segmentEntry(origin, end, r);
      if (e !== null && e < t) t = e;
    }
    if (t < 1) cut = true;
    pts.push({ x: cx + (end.x - cx) * t, y: cy + (end.y - cy) * t });
  }
  return cut ? pts : null;
}

/** Bir noktadaki tehlikeler, adlarıyla: tehlike alanları ve noktayı gören düşmanlar. */
export function tacticalHazardsAt(tm, pt, tokens = null) {
  const out = { zones: [], watchers: [] };
  for (const h of hazardSourcesAt(tm, pt, tokens)) (h.kind === 'zone' ? out.zones : out.watchers).push(h.label);
  return out;
}

/** Yol üzerindeki örnek noktalar (yaklaşık her 3 birimde bir, varış dahil); hızlı koşu da yoldaki tehlikeden geçer. */
export function pathPoints(from, to, step = 3) {
  const fx = Number(from?.x);
  const fy = Number(from?.y);
  const tx = Number(to?.x);
  const ty = Number(to?.y);
  if (![fx, fy, tx, ty].every(Number.isFinite)) return [];
  const n = Math.max(1, Math.ceil(Math.hypot(tx - fx, ty - fy) / step));
  const pts = [];
  for (let i = 1; i <= n; i++) pts.push({ x: fx + ((tx - fx) * i) / n, y: fy + ((ty - fy) * i) / n });
  return pts;
}

/** Yol boyunca girilen tehlike alanları ve görülen düşman konileri (ilk karşılaşma sırasıyla, tekrarsız). */
export function tacticalHazardsAlong(tm, from, to, tokens = null) {
  return tacticalHazardsOnPoints(tm, movePoints(from, to), tokens);
}

/** Verilen yol noktalarında girilen tehlike alanları ve görülen düşman konileri (tekrarsız). */
export function tacticalHazardsOnPoints(tm, pts, tokens = null) {
  const zones = new Set();
  const watchers = new Set();
  for (const pt of pts) {
    const h = tacticalHazardsAt(tm, pt, tokens);
    h.zones.forEach((z) => zones.add(z));
    h.watchers.forEach((w) => watchers.add(w));
  }
  return { zones: [...zones], watchers: [...watchers] };
}

// ================= FOG OF WAR (v4.42 — ekip yalnız gördüğünü görür) =================
// ================= v4.46: KAPILAR =================
/** Kilit kurcalama zorluğu (GM `lockDc` yazmadıysa), başarısız kurcalamanın ve gıcırtının sesi (m). */
export const DOOR_LOCK_DC = 14;
export const DOOR_FAIL_NOISE_M = 10;
export const DOOR_CREAK_NOISE_M = 6;

export const isDoor = (p) => Boolean(p) && p.kind === 'door';
export const doorClosed = (p) => isDoor(p) && !p.open;

/** Kapının şu anki fiili: Aç / Kapat / Kilidi Kurcala. */
export function doorVerb(p) {
  if (p?.open) return 'Kapat';
  return p?.locked ? 'Kilidi Kurcala' : 'Aç';
}

/** from→to yolunun değdiği kapalı kapılar, yol sırasıyla (`t`: 0–1). İçinde durulan kapı sayılmaz. */
export function closedDoorsAlong(props, from, to) {
  const out = [];
  for (const p of Array.isArray(props) ? props : []) {
    if (!doorClosed(p)) continue;
    const r = propRect(p);
    if (!r || insideRect(r, from)) continue;
    const t = segmentEntry(from, to, r);
    if (t !== null) out.push({ prop: p, t });
  }
  return out.sort((a, b) => a.t - b.t);
}

// ================= v4.49: YOL BULMA =================
// Duvar, bina, tam siper ve kapalı kapı yürünemez; yol bunların etrafından dolaşır (A*, 1 birimlik ızgara,
// jeton payı 1 birim). Yarım siper ve araçlar yol boyunca geçilebilir (yalnız varış noktası dibine itilir).
const ROUTE_CLEAR = 1;
const GRID_X0 = 4;
const GRID_X1 = 96;
const GRID_Y0 = 5;
const GRID_Y1 = 61;

/** Yürünemez nesne mi (duvar, bina, tam siper, kapalı kapı)? */
export function isSolidProp(p) {
  if (!p) return false;
  if (isDoor(p)) return !p.open;
  return BLOCKING_PROP_KINDS.includes(p.kind) && sightBlockOf(p) === 'full';
}

// Başlangıcı içine alan nesne sayılmaz (kulübedeki nöbetçi dışarı çıkabilir)
function solidBoxes(props, from) {
  const out = [];
  for (const p of Array.isArray(props) ? props : []) {
    if (!isSolidProp(p)) continue;
    const r = propRect(p);
    if (!r || insideRect(r, from)) continue;
    out.push({ p, r, m: { x0: r.x0 - ROUTE_CLEAR, y0: r.y0 - ROUTE_CLEAR, x1: r.x1 + ROUTE_CLEAR, y1: r.y1 + ROUTE_CLEAR } });
  }
  return out;
}

// Doğru parçası yürünebilir mi: nesnenin kendisine hiç değmez, payına ise uçlardan biri zaten payın içinde değilse değmez
function segmentClear(boxes, a, b) {
  for (const o of boxes) {
    if (segmentEntry(a, b, o.r) !== null && !(insideRect(o.r, a) && insideRect(o.r, b))) return false;
    if (!insideRect(o.m, a) && !insideRect(o.m, b) && segmentEntry(a, b, o.m) !== null) return false;
  }
  return true;
}

/** from→to düz yürüyüşü bir duvar/bina/tam siper/kapalı kapıdan geçmiyor mu? */
export function segmentWalkable(props, from, to) {
  return segmentClear(solidBoxes(props, from), from, to);
}

/** from→to düz çizgisinde ilk değilen yürünemez nesne (yol bulunamayınca "neye takıldı"). */
function firstSolidAlong(props, origin, from, to) {
  let best = null;
  for (const o of solidBoxes(props, origin)) {
    const t = segmentEntry(from, to, o.r);
    if (t !== null && (!best || t < best.t)) best = { t, p: o.p };
  }
  return best?.p || null;
}

/**
 * A* yol bulma. `{ points: [from, ..., varış], reached }`; hedefe yol yoksa ulaşılabilen en yakın noktaya gider.
 * Yol köşelerden kısaltılır (görüşü açık noktalar arası düz çizgi).
 */
// 1 birimlik yürüme ızgarası: nesne + jeton payı dolu; uçların yakınında yalnız nesnenin kendisi
// (duvar dibinde duran jeton sıkışmasın)
function routeGrid(props, from, ends) {
  const boxes = solidBoxes(props, from);
  const W = GRID_X1 - GRID_X0;
  const H = GRID_Y1 - GRID_Y0;
  const ci = (x) => Math.max(0, Math.min(W - 1, Math.floor(x - GRID_X0)));
  const cj = (y) => Math.max(0, Math.min(H - 1, Math.floor(y - GRID_Y0)));
  const center = (i, j) => ({ x: GRID_X0 + i + 0.5, y: GRID_Y0 + j + 0.5 });
  const blocked = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const c = center(i, j);
      const nearEnd = ends.some((e) => Math.hypot(c.x - e.x, c.y - e.y) < 2);
      if (boxes.some((o) => insideRect(nearEnd ? o.r : o.m, c))) blocked[j * W + i] = 1;
    }
  }
  return { W, H, ci, cj, center, blocked, boxes };
}

export function findRoute(props, from, to) {
  const { W, H, ci, cj, center, blocked, boxes } = routeGrid(props, from, [from, to]);
  const si = ci(from.x);
  const sj = cj(from.y);
  const gi = ci(to.x);
  const gj = cj(to.y);
  const start = sj * W + si;
  const goal = gj * W + gi;
  blocked[start] = 0;
  const g = new Float64Array(W * H).fill(Infinity);
  const prev = new Int32Array(W * H).fill(-1);
  const closed = new Uint8Array(W * H);
  const hOf = (i, j) => {
    const dx = Math.abs(i - gi);
    const dy = Math.abs(j - gj);
    return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
  };
  const heap = [];
  const push = (f, n) => {
    heap.push([f, n]);
    let k = heap.length - 1;
    while (k > 0) {
      const up = (k - 1) >> 1;
      if (heap[up][0] <= heap[k][0]) break;
      [heap[up], heap[k]] = [heap[k], heap[up]];
      k = up;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1;
        const r = l + 1;
        let m = k;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]];
        k = m;
      }
    }
    return top;
  };
  g[start] = 0;
  push(hOf(si, sj), start);
  let best = start;
  let bestH = hOf(si, sj);
  let reached = false;
  while (heap.length) {
    const [, n] = pop();
    if (closed[n]) continue;
    closed[n] = 1;
    if (n === goal) {
      reached = true;
      break;
    }
    const i = n % W;
    const j = (n - i) / W;
    // Ulaşılamazsa: hedefe yakın ama oraya varmak için uzun dolanmayı gerektirmeyen hücre (kapının önü,
    // odanın arka duvarı değil)
    const hn = hOf(i, j) + 0.25 * g[n];
    if (hn < bestH) {
      bestH = hn;
      best = n;
    }
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = i + di;
        const nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
        const m = nj * W + ni;
        if (blocked[m] || closed[m]) continue;
        // Köşeden kesme yok: çapraz adımda iki yan hücre de açık olmalı
        if (di && dj && (blocked[j * W + ni] || blocked[nj * W + i])) continue;
        const cost = g[n] + (di && dj ? Math.SQRT2 : 1);
        if (cost < g[m]) {
          g[m] = cost;
          prev[m] = n;
          push(cost + hOf(ni, nj), m);
        }
      }
    }
  }
  const endNode = reached ? goal : best;
  const cells = [];
  for (let n = endNode; n !== -1 && n !== start; n = prev[n]) cells.push(n);
  cells.reverse();
  const raw = [{ x: from.x, y: from.y }, ...cells.map((n) => center(n % W, Math.floor(n / W)))];
  if (reached) raw[raw.length - 1] = { x: to.x, y: to.y };
  // Köşelerden kısalt: bir sonraki görünen en uzak noktaya düz git
  const points = [raw[0]];
  let k = 0;
  while (k < raw.length - 1) {
    let far = k + 1;
    for (let t = raw.length - 1; t > k + 1; t--) {
      if (segmentClear(boxes, raw[k], raw[t])) {
        far = t;
        break;
      }
    }
    points.push(raw[far]);
    k = far;
  }
  return { points, reached };
}

/** Yolu bütçe uzunluğunda keser. `{ points, end, length, cut }`. */
export function cutRoute(points, maxU) {
  const out = [points[0]];
  let length = 0;
  for (let k = 1; k < points.length; k++) {
    const a = points[k - 1];
    const b = points[k];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    if (length + d > maxU + 1e-6) {
      const f = d > 0 ? (maxU - length) / d : 0;
      const end = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
      out.push(end);
      return { points: out, end, length: maxU, cut: true };
    }
    length += d;
    out.push(b);
  }
  return { points: out, end: out[out.length - 1], length, cut: false };
}

/** Bir hareketin yol boyunca örnek noktaları: dolaşan yolda (`res.path`) köşeleri izler, yoksa düz çizgi. */
export function movePoints(from, res, step = 3) {
  const path = Array.isArray(res?.path) && res.path.length > 1 ? res.path : null;
  if (!path) return pathPoints(from, res, step);
  const pts = [];
  for (let k = 1; k < path.length; k++) pts.push(...pathPoints(path[k - 1], path[k], step));
  return pts;
}

// ================= v4.50: KROKİ DENETİMİ =================
// GM krokiyi yanlışlıkla kapalı kutu çizerse ya da bir jetonu duvarın içine koyarsa oyuncular sıkışır.
// Köprü kroki her değiştiğinde bunlara bakar (bridge/server/map-check.mjs), GM'e not düşer.

/** Kapalı kapılar açıkmış gibi: from'dan yürüyerek varılabilen hücreler (8 yön, köşe kesmeden). */
export function reachMap(props, from) {
  const list = (Array.isArray(props) ? props : []).map((p) => (doorClosed(p) ? { ...p, open: true } : p));
  const { W, H, ci, cj, center, blocked } = routeGrid(list, from, [from]);
  const seen = new Uint8Array(W * H);
  const start = cj(from.y) * W + ci(from.x);
  seen[start] = 1;
  const queue = [start];
  let edge = false;
  for (let q = 0; q < queue.length; q++) {
    const n = queue[q];
    const i = n % W;
    const j = (n - i) / W;
    if (i === 0 || j === 0 || i === W - 1 || j === H - 1) edge = true;
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        const ni = i + di;
        const nj = j + dj;
        if ((!di && !dj) || ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
        const m = nj * W + ni;
        if (seen[m] || blocked[m]) continue;
        if (di && dj && (blocked[j * W + ni] || blocked[nj * W + i])) continue;
        seen[m] = 1;
        queue.push(m);
      }
    }
  }
  return {
    size: queue.length,
    edge,
    /** pt'ye (ya da 2 birim yakınına) varılabiliyor mu */
    has(pt) {
      const x = Number(pt?.x);
      const y = Number(pt?.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
      for (let j = cj(y - 2); j <= cj(y + 2); j++) {
        for (let i = ci(x - 2); i <= ci(x + 2); i++) {
          const c = center(i, j);
          if (seen[j * W + i] && Math.hypot(c.x - x, c.y - y) <= 2.2) return true;
        }
      }
      return false;
    }
  };
}

// Jetonun içinde duramayacağı nesneler: duvar ve tam siper. Bina sayılmaz (kulübedeki nöbetçi), kapı da.
const isHardProp = (p) => isSolidProp(p) && !isDoor(p) && p.kind !== 'building';

/** Jetonun içine gömüldüğü duvar / tam siper (yoksa null). */
export function tokenStuckIn(props, pt) {
  for (const p of Array.isArray(props) ? props : []) {
    if (!isHardProp(p)) continue;
    const r = propRect(p);
    if (r && insideRect(r, pt)) return p;
  }
  return null;
}

/** pt'ye en yakın, hiçbir duvarın / tam siperin içinde (ve 1,2 birim dibinde) olmayan nokta. */
export function freeSpotNear(props, pt) {
  const rects = (Array.isArray(props) ? props : []).filter(isHardProp).map(propRect).filter(Boolean)
    .map((r) => ({ x0: r.x0 - 1.2, y0: r.y0 - 1.2, x1: r.x1 + 1.2, y1: r.y1 + 1.2 }));
  const free = (q) => q.x >= 4 && q.x <= 96 && q.y >= 5 && q.y <= 61 && !rects.some((r) => insideRect(r, q));
  // Önce gömüldüğü nesnenin en yakın kenarından dik çıkış (kolonun içindeki jeton kolonun dibine)
  const r1 = (v) => Math.round(v * 10) / 10;
  const exits = rects.filter((r) => insideRect(r, pt)).flatMap((r) => [
    { x: r1(r.x0 - 0.1), y: pt.y }, { x: r1(r.x1 + 0.1), y: pt.y }, { x: pt.x, y: r1(r.y0 - 0.1) }, { x: pt.x, y: r1(r.y1 + 0.1) }
  ]).sort((a, b) => Math.hypot(a.x - pt.x, a.y - pt.y) - Math.hypot(b.x - pt.x, b.y - pt.y));
  const direct = exits.find(free);
  if (direct) return direct;
  for (let rad = 0.5; rad <= 40; rad += 0.5) {
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      const q = { x: Math.round((pt.x + Math.cos(a) * rad) * 10) / 10, y: Math.round((pt.y + Math.sin(a) * rad) * 10) / 10 };
      if (free(q)) return q;
    }
  }
  return null;
}

// ================= v4.48: HAMLEDE ADI GEÇEN YER =================
const trLower = (v) => String(v || '').toLocaleLowerCase('tr-TR');
const trWords = (v) => trLower(v).split(/[^a-zçğıöşüâîû0-9]+/).filter(Boolean);

/**
 * Adın ana kelimesinin (Türkçede son kelime: "Depo Kapısı" → kapı) kökü. Ekler ve k→ğ yumuşaması
 * için uzun kelimenin sonu kırpılır: "kapıyı", "kapıya", "sokağa" eşleşir.
 */
export function labelStem(label) {
  const head = trWords(label).filter((w) => w.length >= 3).at(-1);
  if (!head) return null;
  return head.length <= 4 ? head : head.slice(0, Math.max(4, head.length - 2));
}

/** Hamle metninde adı geçen kroki nesneleri ve dost/NPC jetonları (düşman, yol ve kendin hariç). */
export function mentionedTacticalTargets(tm, text, myId = null) {
  const words = trWords(text);
  if (!tm || !words.length) return [];
  const cands = [
    ...(Array.isArray(tm.props) ? tm.props : []).filter((p) => p && p.id && p.kind !== 'road').map((p) => ({ id: p.id, label: p.label || p.id, kind: 'prop' })),
    ...(Array.isArray(tm.tokens) ? tm.tokens : []).filter((t) => t && t.id && t.side !== 'enemy' && t.id !== myId && t.alive !== false).map((t) => ({ id: t.id, label: t.label || t.id, kind: 'token' }))
  ];
  return cands.filter((c) => {
    const stem = labelStem(c.label);
    return Boolean(stem) && words.some((w) => w.startsWith(stem));
  });
}

/** Hedefin oyuncuya bakan kenarında, `gap` birim dışarıda bir nokta (nesnenin dibi, kişinin yanı). */
export function approachPoint(tm, targetId, from, gap = 2) {
  const fx = Number(from?.x);
  const fy = Number(from?.y);
  if (!Number.isFinite(fx) || !Number.isFinite(fy)) return null;
  const clampPt = (x, y) => ({ x: Math.round(Math.max(4, Math.min(96, x)) * 10) / 10, y: Math.round(Math.max(5, Math.min(61, y)) * 10) / 10 });
  const prop = (Array.isArray(tm?.props) ? tm.props : []).find((p) => p && p.id === targetId);
  if (prop) {
    const r = propRect(prop);
    if (!r) return null;
    const qx = Math.max(r.x0, Math.min(r.x1, fx));
    const qy = Math.max(r.y0, Math.min(r.y1, fy));
    let dx = fx - qx;
    let dy = fy - qy;
    let len = Math.hypot(dx, dy);
    if (len < 1e-6) {
      dx = fx - Number(prop.x);
      dy = fy - Number(prop.y);
      len = Math.hypot(dx, dy) || 1;
    }
    return clampPt(qx + (dx / len) * gap, qy + (dy / len) * gap);
  }
  const tok = (Array.isArray(tm?.tokens) ? tm.tokens : []).find((t) => t && t.id === targetId);
  if (tok) {
    const tx = Number(tok.x);
    const ty = Number(tok.y);
    const len = Math.hypot(fx - tx, fy - ty) || 1;
    return clampPt(tx + ((fx - tx) / len) * gap * 1.5, ty + ((fy - ty) / len) * gap * 1.5);
  }
  return null;
}

/** v4.45: şüpheli yere varan düşman bu kadar tur etrafa bakınır, kimseyi görmezse geri döner. */
export const SEARCH_TURNS = 2;
export const FOG_VISION_M = 15;

/** Ekibin görüş menzili (birim): `tacticalMap.visionM` (4–50 m), yoksa 15 m. */
export function fogVisionUnits(tm) {
  const m = Number(tm?.visionM);
  return (Number.isFinite(m) && m > 0 ? Math.max(4, Math.min(50, m)) : FOG_VISION_M) / TACTICAL_M_PER_UNIT;
}

/** Jeton sis kuralına tabi mi: sisli sahnede (`fog`) düşmanlar, her sahnede `hidden: true` olanlar. Çatışmada sis kalkar. */
export function fogApplies(state, token) {
  if (!token || state?.combat?.active || token.side === 'player') return false;
  if (token.hidden === true) return true;
  return Boolean(state?.tacticalMap?.fog) && token.side === 'enemy';
}

/** Ekibin gözleri: yaşayan oyuncular (krokideki ya da otomatik yerleştiği yer) ve dost jetonlar. */
export function teamViewers(state) {
  const tm = state?.tacticalMap;
  if (!tm) return [];
  const players = Object.values(state.players || {}).filter((p) => p && p.alive !== false);
  const out = [];
  for (const p of players) {
    const pos = playerTacticalPos(tm, p.id, players);
    if (pos) out.push(pos);
  }
  for (const t of Array.isArray(tm.tokens) ? tm.tokens : []) {
    if (t?.side === 'ally' && t.alive !== false && !t.hidden) out.push({ x: Number(t.x), y: Number(t.y) });
  }
  return out;
}

/** Ekipten biri bu noktayı görüyor mu (menzil içinde ve araya tam siper girmiyor)? */
export function seenByTeam(tm, pt, viewers, range = fogVisionUnits(tm)) {
  return viewers.some((v) => Math.hypot(v.x - pt.x, v.y - pt.y) <= range && sightBetween(tm, v, pt)?.block !== 'full');
}

/** Şu an ekibin görmediği, sis kuralına tabi jetonların kimlikleri. */
export function fogHiddenIds(state) {
  const tm = state?.tacticalMap;
  const out = new Set();
  if (!tm || !Array.isArray(tm.tokens) || state?.combat?.active) return out;
  const subject = tm.tokens.filter((t) => fogApplies(state, t));
  if (!subject.length) return out;
  const viewers = teamViewers(state);
  const range = fogVisionUnits(tm);
  for (const t of subject) {
    if (!seenByTeam(tm, { x: Number(t.x), y: Number(t.y) }, viewers, range)) out.add(t.id);
  }
  return out;
}

// ================= TRIGGERS & INTERACTION (v4.38) =================
export const INTERACT_REACH_M = 3;

/** Bir noktanın krokideki nesneye/aktöre uzaklığı (birim): sahne nesnesinde kutunun kenarına, jetonda merkezine. */
export function distanceToTacticalTarget(tm, targetId, pt) {
  const x = Number(pt?.x);
  const y = Number(pt?.y);
  if (!tm || !targetId || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  const prop = (Array.isArray(tm.props) ? tm.props : []).find((p) => p && p.id === targetId);
  if (prop) {
    const dx = Math.max(0, Math.abs(x - Number(prop.x)) - Number(prop.w) / 2);
    const dy = Math.max(0, Math.abs(y - Number(prop.y)) - Number(prop.h) / 2);
    return Math.hypot(dx, dy);
  }
  const tok = (Array.isArray(tm.tokens) ? tm.tokens : []).find((t) => t && t.id === targetId);
  if (tok) return Math.hypot(x - Number(tok.x), y - Number(tok.y));
  const zone = (Array.isArray(tm.zones) ? tm.zones : []).find((z) => z && z.id === targetId);
  if (zone) return Math.max(0, Math.hypot(x - Number(zone.x), y - Number(zone.y)) - Number(zone.r));
  return null;
}

/** Keşif hareketi açık mı? null = açık; aksi hâlde oyuncuya gösterilecek sebep. `applies` false ise keşif kuralı hiç devrede değil. */
export function exploreBlockReason(state, playerId) {
  const tm = state?.tacticalMap;
  if (!tm || typeof tm !== 'object' || state?.combat?.active) return { applies: false, reason: 'Keşif hareketi yalnız çatışma dışında, krokisi olan sahnede açık.' };
  if (tm.explore === false) return { applies: false, reason: tm.exploreNote ? `Şu an serbest hareket kapalı: ${tm.exploreNote}` : 'GM bu sahnede serbest hareketi kapattı.' };
  const p = state?.players?.[playerId];
  if (state.phase !== 'playing') return { applies: true, reason: 'Krokide yalnız Oyuncu Turu sırasında yürüyebilirsin.' };
  if (!p || p.alive === false || p.afk) return { applies: true, reason: 'Bu karakter şu an hareket edemez.' };
  if (Number.isFinite(Number(p.hp)) && Number(p.hp) <= 0) return { applies: true, reason: 'Yerdeyken yürüyemezsin.' };
  if (p.ready) return { applies: true, reason: 'Hamleni kilitledin; yürümek için önce "Hazır"ı kaldır.' };
  if (state.exploreHalt) return { applies: true, reason: `⏸️ Keşif durdu: ${state.exploreHalt.reason || 'GM tepkisini bekleyin'}. Hamleni yazıp turu gönderin.` };
  return null;
}

/**
 * Validates a D&D-style Assist (Help / Destek Ver) target playerId.
 * Must be another living teammate (never self, never KIA).
 */
export function cleanAssistTarget(rawId, selfId, players = null) {
  if (typeof rawId !== 'string') return null;
  const id = rawId.trim();
  if (!id || id === selfId) return null;
  if (players && typeof players === 'object') {
    const target = players[id];
    if (!target || target.alive === false) return null;
  }
  return id;
}

const USABLE_ITEM_KEYWORDS = {
  bandage_1: ['sargı bez', 'sargi bez', 'bandaj'],
  medkit: ['travma çanta', 'travma canta', 'ilk yardım çanta', 'ilk yardim canta', 'medkit'],
  stim: ['ağrı kesici', 'agri kesici', 'stim'],
  jammer: ['sinyal bozucu', 'jammer'],
  smoke: ['duman bomba', 'sis bomba']
};

/**
 * Detects if a player's draft action text mentions a usable/consumable item they currently own,
 * so the UI can offer a 1-click mechanical "Kullan" shortcut without forcing anything.
 */
export function detectMentionedUsableItem(text, inventory = []) {
  const normText = String(text || '').trim().toLocaleLowerCase('tr-TR');
  if (normText.length < 4 || !Array.isArray(inventory) || inventory.length === 0) return null;
  const usable = inventory.filter((it) => isUsable(it));
  if (usable.length === 0) return null;

  for (const item of usable) {
    const known = USABLE_ITEM_KEYWORDS[item.id];
    if (known && known.some((kw) => normText.includes(kw))) {
      return item;
    }
    const rawName = String(item.name || '').replace(/\([^)]*\)/g, ' ');
    const segments = rawName.split('/').map((s) => s.trim().toLocaleLowerCase('tr-TR')).filter((s) => s.length >= 5);
    for (const seg of segments) {
      const stem = seg.length >= 7 && /[aeıioöuü]$/.test(seg) ? seg.slice(0, -1) : seg;
      if (normText.includes(seg) || (stem.length >= 6 && normText.includes(stem))) {
        return item;
      }
    }
  }
  return null;
}

export const NPC_TRUST_MIN = -2;
export const NPC_TRUST_MAX = 2;

export function normalizeNpcTrust(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return Math.max(NPC_TRUST_MIN, Math.min(NPC_TRUST_MAX, Math.round(n)));
}

export function npcTrustInfo(rawTrust) {
  const level = normalizeNpcTrust(rawTrust);
  if (level === null) return null;
  const map = {
    '-2': { level: -2, label: 'DÜŞMAN', cls: 'red', icon: '🗡️', tip: 'Ekibe açıkça düşman veya ihanet etmiş durumda.' },
    '-1': { level: -1, label: 'ŞÜPHELİ', cls: 'amber', icon: '🤨', tip: 'Ekibe şüpheyle ve mesafeli yaklaşıyor.' },
    '0': { level: 0, label: 'TEMKİNLİ', cls: '', icon: '⚖️', tip: 'Nötr · bekle-gör tavrında.' },
    '1': { level: 1, label: 'GÜVENİYOR', cls: 'cyan', icon: '🤝', tip: 'Ekiple iş birliği yapmaya açık ve güven duyuyor.' },
    '2': { level: 2, label: 'SADIK', cls: 'green', icon: '🛡️', tip: 'Ekibin arkasında sağlam duruyor; kritik anlarda riske girebilir.' }
  };
  return map[String(level)] || null;
}

export const NPC_MOODS = {
  gergin: { id: 'gergin', label: 'GERGİN', icon: '⚡', cls: 'amber', ttsHint: 'tense, guarded, speaking through clenched teeth' },
  öfkeli: { id: 'öfkeli', label: 'ÖFKELİ', icon: '🔥', cls: 'red', ttsHint: 'angry, sharp, intense raised voice' },
  korkmuş: { id: 'korkmuş', label: 'KORKMUŞ', icon: '😰', cls: 'cyan', ttsHint: 'frightened, breathless, trembling urgent tone' },
  alaycı: { id: 'alaycı', label: 'ALAYCI', icon: '😏', cls: 'purple', ttsHint: 'sarcastic, dry, mocking amused edge' },
  sıcak: { id: 'sıcak', label: 'SICAK', icon: '🤝', cls: 'green', ttsHint: 'warm, reassuring, gentle sincere tone' },
  kararlı: { id: 'kararlı', label: 'KARARLI', icon: '🛡️', cls: 'cyan', ttsHint: 'resolute, steady, commanding conviction' },
  yaralı: { id: 'yaralı', label: 'YARALI', icon: '🩸', cls: 'red', ttsHint: 'wounded, strained, pained breathy voice' }
};

const NPC_MOOD_ALIASES = {
  ofkeli: 'öfkeli',
  korkmus: 'korkmuş',
  alayci: 'alaycı',
  sicak: 'sıcak',
  kararli: 'kararlı',
  yarali: 'yaralı'
};

export function npcMoodInfo(rawMood) {
  if (!rawMood || typeof rawMood !== 'string') return null;
  const key = rawMood.trim().toLocaleLowerCase('tr-TR');
  const canon = NPC_MOOD_ALIASES[key] || key;
  return NPC_MOODS[canon] || null;
}

export const THREAT_LEVELS = {
  low: { id: 'low', label: 'DÜŞÜK TEHDİT', cls: 'green', icon: '▫️' },
  medium: { id: 'medium', label: 'ORTA TEHDİT', cls: 'amber', icon: '⚠️' },
  high: { id: 'high', label: 'YÜKSEK TEHDİT', cls: 'red', icon: '🔺' },
  boss: { id: 'boss', label: 'KRİTİK TEHDİT', cls: 'red', icon: '☠️' }
};

const THREAT_ALIASES = {
  düşük: 'low',
  dusuk: 'low',
  orta: 'medium',
  yüksek: 'high',
  yuksek: 'high',
  kritik: 'boss',
  patron: 'boss'
};

export function threatLevelInfo(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const key = raw.trim().toLocaleLowerCase('tr-TR');
  const canon = THREAT_ALIASES[key] || key;
  return THREAT_LEVELS[canon] || null;
}

function cleanStringList(list, maxItems = 6, maxLen = 48) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const raw of list) {
    if (typeof raw !== 'string') continue;
    const s = raw.trim().slice(0, maxLen);
    if (!s) continue;
    const key = s.toLocaleLowerCase('tr-TR');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
    if (out.length >= maxItems) break;
  }
  return out;
}

/**
 * Normalizes and optionally merges BG3-style tactical token inspection metadata.
 * Preserves existing fields when a later patch only reveals a weakness or updates effects.
 */
export function cleanTokenInspect(raw, prev = null) {
  const base = prev && typeof prev === 'object' ? { ...prev } : {};
  const src = raw && typeof raw === 'object' ? raw : null;
  if (!src && Object.keys(base).length === 0) return undefined;

  const out = { ...base };
  if (src) {
    if (typeof src.role === 'string' && src.role.trim()) out.role = src.role.trim().slice(0, 48);
    if (src.threat !== undefined) {
      const ti = threatLevelInfo(src.threat);
      if (ti) out.threat = ti.id;
      else if (src.threat === null || src.threat === '') delete out.threat;
    }
    if (src.armor !== undefined && src.armor !== null && src.armor !== '') {
      if (typeof src.armor === 'number' && Number.isFinite(src.armor)) {
        out.armor = Math.max(0, Math.min(10, Math.round(src.armor)));
      } else if (typeof src.armor === 'string' && src.armor.trim()) {
        const num = Number(src.armor.trim());
        out.armor = Number.isFinite(num) && /^\d+$/.test(src.armor.trim())
          ? Math.max(0, Math.min(10, Math.round(num)))
          : src.armor.trim().slice(0, 32);
      }
    }
    if (typeof src.weapon === 'string' && src.weapon.trim()) out.weapon = src.weapon.trim().slice(0, 72);
    if (typeof src.summary === 'string' && src.summary.trim()) out.summary = src.summary.trim().slice(0, 240);

    const mergeListField = (field, addField, maxItems) => {
      if (Array.isArray(src[field])) {
        const cleaned = cleanStringList(src[field], maxItems);
        if (cleaned.length) out[field] = cleaned;
        else delete out[field];
      }
      if (Array.isArray(src[addField]) && src[addField].length) {
        const merged = cleanStringList([...(out[field] || []), ...src[addField]], maxItems);
        if (merged.length) out[field] = merged;
      }
    };

    mergeListField('traits', 'traitsAdd', 6);
    mergeListField('resistances', 'resistancesAdd', 4);
    mergeListField('weaknesses', 'weaknessesAdd', 4);
    mergeListField('effects', 'effectsAdd', 6);

    const revealedWeakness = (Array.isArray(src.weaknesses) && src.weaknesses.length > 0)
      || (Array.isArray(src.weaknessesAdd) && src.weaknessesAdd.length > 0);
    if (typeof src.hiddenWeakness === 'boolean') {
      out.hiddenWeakness = src.hiddenWeakness;
    } else if (revealedWeakness && out.hiddenWeakness === true) {
      out.hiddenWeakness = false;
    }
  }

  for (const key of ['traits', 'resistances', 'weaknesses', 'effects']) {
    if (Array.isArray(out[key]) && out[key].length === 0) delete out[key];
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function conditionFromHp(hp, maxHp, alive = true) {
  if (alive === false || (Number.isFinite(hp) && hp <= 0)) {
    return { label: 'ETKİSİZ', cls: 'red' };
  }
  if (!Number.isFinite(hp) || !Number.isFinite(maxHp) || maxHp <= 0) return null;
  const ratio = hp / maxHp;
  if (ratio >= 0.9) return { label: 'SAĞLIKLI', cls: 'green' };
  if (ratio >= 0.6) return { label: 'HAFİF YARALI', cls: 'cyan' };
  if (ratio >= 0.3) return { label: 'YARALI', cls: 'amber' };
  return { label: 'AĞIR YARALI', cls: 'red' };
}

/**
 * Pure helper that merges tacticalMap token, combat.enemies entry, codex NPC, and player state
 * into a unified BG3-style tactical inspection view model.
 */
export function buildTacticalInspectData({ token, combatEnemy = null, npc = null, player = null, myActor = null } = {}) {
  if (!token || typeof token !== 'object') return null;
  const side = player ? 'player' : (token.side || 'npc');
  const isMe = Boolean(token.isMe);
  const alive = player ? player.alive !== false : (combatEnemy ? combatEnemy.alive !== false : token.alive !== false);

  const inspect = cleanTokenInspect(
    combatEnemy?.inspect || (combatEnemy ? {
      armor: combatEnemy.armor,
      weapon: combatEnemy.weapon,
      traits: combatEnemy.traits,
      resistances: combatEnemy.resistances,
      weaknesses: combatEnemy.weaknesses,
      effects: combatEnemy.effects,
      threat: combatEnemy.threat,
      role: combatEnemy.role,
      hiddenWeakness: combatEnemy.hiddenWeakness
    } : null),
    token.inspect
  ) || {};

  const hp = player && Number.isFinite(Number(player.hp))
    ? Number(player.hp)
    : (Number.isFinite(Number(combatEnemy?.hp))
      ? Number(combatEnemy.hp)
      : (Number.isFinite(Number(token.hp)) ? Number(token.hp) : null));
  const maxHp = player && Number.isFinite(Number(player.maxHp))
    ? Number(player.maxHp)
    : (Number.isFinite(Number(combatEnemy?.maxHp))
      ? Number(combatEnemy.maxHp)
      : (Number.isFinite(Number(token.maxHp)) ? Number(token.maxHp) : null));
  const hpPct = (hp !== null && maxHp !== null && maxHp > 0)
    ? Math.max(0, Math.min(100, Math.round((hp / maxHp) * 100)))
    : null;

  const condition = conditionFromHp(hp, maxHp, alive);
  const armorVal = player
    ? armorOf(player)
    : (inspect.armor !== undefined ? inspect.armor : (token.armor !== undefined ? token.armor : null));

  let weapon = inspect.weapon || '';
  if (!weapon && player) {
    const loadout = assignLoadoutSlots(player.inventory || []);
    const weapons = [loadout.primary?.name, loadout.sidearm?.name].filter(Boolean);
    weapon = weapons.join(' · ');
  }

  const effects = cleanStringList([
    ...(Array.isArray(player?.statusEffects) ? player.statusEffects : []),
    ...(Array.isArray(inspect.effects) ? inspect.effects : []),
    ...(Array.isArray(token.effects) ? token.effects : [])
  ], 6);

  const cover = player?.cover || token.cover || combatEnemy?.cover || 'open';
  const distanceM = (myActor && token.id !== myActor.id && Number.isFinite(Number(token.x)) && Number.isFinite(Number(token.y)) && Number.isFinite(Number(myActor.x)) && Number.isFinite(Number(myActor.y)))
    ? Math.max(1, Math.round(Math.hypot(Number(token.x) - Number(myActor.x), Number(token.y) - Number(myActor.y)) * 0.5))
    : null;

  const coneRangeM = Number.isFinite(Number(token.cone)) ? Math.max(2, Math.round(Number(token.cone) * 0.5)) : null;

  return {
    id: token.id,
    label: player?.name || token.label || npc?.name || token.id,
    side,
    isMe,
    alive,
    portrait: token.portrait || npc?.portrait || player?.portrait || '',
    icon: token.icon || '',
    role: inspect.role || player?.archetype || npc?.role || (side === 'enemy' ? 'Düşman Birimi' : side === 'player' ? 'Direnişçi' : 'Saha Aktörü'),
    threat: threatLevelInfo(inspect.threat),
    hp,
    maxHp,
    hpPct,
    condition,
    statusText: combatEnemy?.status || token.status || npc?.status || '',
    armor: armorVal,
    cover,
    distanceM,
    facing: Number.isFinite(Number(token.facing)) ? Number(token.facing) : null,
    coneRangeM,
    weapon,
    traits: inspect.traits || [],
    resistances: inspect.resistances || [],
    weaknesses: inspect.weaknesses || [],
    hiddenWeakness: Boolean(inspect.hiddenWeakness),
    effects,
    summary: inspect.summary || token.note || npc?.notes || 'Çıplak gözle ek bir taktiksel detay seçilemiyor.',
    trust: npc ? npcTrustInfo(npc.trust) : null,
    npcId: npc?.id || null,
    x: Number.isFinite(Number(token.x)) ? Number(token.x) : null,
    y: Number.isFinite(Number(token.y)) ? Number(token.y) : null,
    canDeepInspect: side === 'enemy' && alive !== false
  };
}

// Short human-readable summary of what an item mechanically does
export function describeRule(item) {
  const rule = itemRule(item);
  if (!rule) return '';
  const parts = [];
  const u = rule.use;
  if (u?.heal) parts.push(`+${u.heal} HP`);
  if (u?.stress) parts.push(`Stres ${u.stress > 0 ? '+' : ''}${u.stress}`);
  if (u?.removeStatus?.length) parts.push(`${u.removeStatus.join('/')} giderir`);
  if (u?.squadAdvantage?.length) parts.push(`Bu tur ekibe avantaj: ${u.squadAdvantage.map((t) => ROLL_TAGS[t] || t).join(', ')}`);
  if (u && rule.target === 'any') parts.push(rule.revive ? 'Can çekişene ve arkadaşa uygulanır' : 'Kendine veya arkadaşa');
  if (rule.armor) parts.push(`Zırh: her isabette −${rule.armor} hasar`);
  if (rule.advantageTags?.length) parts.push(`Avantaj: ${rule.advantageTags.map((t) => ROLL_TAGS[t] || t).join(', ')}`);
  if (rule.weaponTier === 'expert') {
    const reqLabel = WEAPON_PROFICIENCIES[rule.proficiency || 'expert_military'] || 'Uzman Yeterliliği';
    parts.push(`Uzman Silah (${reqLabel} · yoksa Dezavantaj)`);
  }
  return parts.join(' · ');
}

/**
 * Decides whether a roll is made with advantage (2d20 keep high), disadvantage (keep low) or normally.
 * Sources: GM flags on the roll, roll tags matched by the player's items, squad-wide effects
 * (jammer/smoke) active this turn, and lack of proficiency with an expert weapon.
 * Advantage and disadvantage cancel out.
 */
/**
 * v4.57: Destek bonusu. Avantaj yerine düz bonus: ilk destekçi +2, her ek destekçi +1 (en fazla +3).
 * Destek, desteklenen oyuncunun o turki İLK zarına işler (efekt usedRollId ile tüketilir); ikna
 * çekişmesi ve kırılma zarında işlemez. 4 Aralık: 27 zarın 16'sı avantajlıydı, 8 başarı yalnız
 * avantaj sayesindeydi. → { bonus, sources, effects }
 */
export const ASSIST_BONUS = 2;
export const ASSIST_BONUS_MAX = 3;
export function assistBonusFor(roll, player, squadEffects = []) {
  const none = { bonus: 0, sources: [], effects: [] };
  if (!roll || roll.contested || roll.kind === 'breaking' || !player?.id) return none;
  const effects = (Array.isArray(squadEffects) ? squadEffects : []).filter((eff) => eff?.kind === 'assist'
    && eff.targetPlayerId === player.id
    && (!eff.usedRollId || eff.usedRollId === roll.id));
  if (!effects.length) return none;
  return {
    bonus: Math.min(ASSIST_BONUS_MAX, ASSIST_BONUS + (effects.length - 1)),
    sources: effects.map((eff) => eff.source || (eff.by ? `Destek (${eff.by})` : 'Destek')),
    effects
  };
}

/**
 * v4.57: Gergin sahne mi? Çatışma sürüyor ya da dolmamış bir tehlike sayacı var. Gergin sahnede destek
 * veren oyuncu +1 stres öder (açıkta kalıp dikkatini bölüyor).
 */
export function isTenseScene(state) {
  if (state?.combat?.active) return true;
  return (Array.isArray(state?.clocks) ? state.clocks : [])
    .some((c) => c && c.kind === 'danger' && c.completedTurn == null && (Number(c.filled) || 0) < (Number(c.segments) || 0));
}
export const ASSIST_STRESS_COST = 1;

export function rollAdvantage(roll, player, squadEffects = []) {
  if (!roll || roll.kind === 'breaking') return { mode: null, sources: [] };
  const tags = Array.isArray(roll.tags) ? roll.tags : [];
  const adv = [];
  const dis = [];
  if (roll.advantage) adv.push('GM');
  if (roll.disadvantage) dis.push('GM');
  if (roll.weaponId) {
    const weapon = (player?.inventory || []).find((i) => i.id === roll.weaponId);
    if (weapon && weaponTierOf(weapon) === 'expert' && !isProficientWithWeapon(player, weapon)) {
      dis.push(`Uzman Silah Yeterliliği Yok (${weapon.name})`);
    }
  }
  for (const it of player?.inventory || []) {
    const t = itemRule(it)?.advantageTags || [];
    if (t.some((x) => tags.includes(x))) adv.push(it.name);
  }
  for (const pid of player?.perks || []) {
    const perk = PERKS_BY_ID[pid];
    if (perk?.advantageTags?.some((x) => tags.includes(x))) adv.push(perk.name);
  }
  const archFx = archetypeRollEffects(roll, player);
  for (const src of archFx.advantageSources) adv.push(src);
  for (const eff of squadEffects || []) {
    if (eff?.tag && tags.includes(eff.tag)) adv.push(eff.source || 'Ekip');
    // v4.57: Destek artık avantaj değil, assistBonusFor ile +2 (4 Aralık: 16/27 zar avantajlıydı)
  }
  const uniq = (a) => [...new Set(a)];
  if (adv.length && !dis.length) return { mode: 'advantage', sources: uniq(adv) };
  if (dis.length && !adv.length) return { mode: 'disadvantage', sources: uniq(dis) };
  return { mode: null, sources: uniq([...adv, ...dis]) };
}

// ================= v4.29 SESSION AWARDS & TACTICAL RANGE =================
export function ensurePlayerSessionStats(state, playerId) {
  if (!state || !playerId) return null;
  if (!state.sessionStats || typeof state.sessionStats !== 'object') {
    state.sessionStats = { players: {} };
  }
  if (!state.sessionStats.players || typeof state.sessionStats.players !== 'object') {
    state.sessionStats.players = {};
  }
  const cur = state.sessionStats.players[playerId];
  if (!cur || typeof cur !== 'object') {
    state.sessionStats.players[playerId] = {
      rolls: 0,
      successes: 0,
      nat20: 0,
      nat1: 0,
      assists: 0,
      itemsGiven: 0,
      heals: 0,
      damageTaken: 0,
      maxStress: 0
    };
  }
  return state.sessionStats.players[playerId];
}

export function buildSessionAwards(state) {
  const players = Object.values(state?.players || {});
  const statsById = state?.sessionStats?.players || {};
  const rows = players.map((p) => {
    const s = statsById[p.id] || {};
    const rolls = Number(s.rolls || 0);
    const successes = Number(s.successes || 0);
    const nat20 = Number(s.nat20 || 0);
    const nat1 = Number(s.nat1 || 0);
    const assists = Number(s.assists || 0);
    const itemsGiven = Number(s.itemsGiven || 0);
    const heals = Number(s.heals || 0);
    const damageTaken = Number(s.damageTaken || 0);
    const maxStress = Math.max(Number(s.maxStress || 0), Number(p.stress || 0));
    const successRate = rolls > 0 ? Math.round((successes / rolls) * 100) : null;
    return {
      id: p.id,
      name: p.name || p.id,
      archetype: p.archetype || '',
      portrait: p.portrait || '',
      alive: p.alive !== false,
      hp: p.hp ?? 0,
      maxHp: p.maxHp ?? 12,
      rolls,
      successes,
      successRate,
      nat20,
      nat1,
      assists,
      itemsGiven,
      heals,
      damageTaken,
      maxStress
    };
  });

  const totals = {
    turns: Number(state?.turnNumber || 0),
    rolls: rows.reduce((a, r) => a + r.rolls, 0),
    successes: rows.reduce((a, r) => a + r.successes, 0),
    nat20: rows.reduce((a, r) => a + r.nat20, 0),
    nat1: rows.reduce((a, r) => a + r.nat1, 0),
    assists: rows.reduce((a, r) => a + r.assists, 0),
    heals: rows.reduce((a, r) => a + r.heals, 0),
    aliveCount: rows.filter((r) => r.alive).length,
    totalPlayers: rows.length,
    codexCount: (state?.codex?.npcs?.length || 0) + (state?.codex?.intel?.length || 0)
  };
  totals.successRate = totals.rolls > 0 ? Math.round((totals.successes / totals.rolls) * 100) : null;

  const pickBest = (list, scoreFn, minScore = 1) => {
    let best = null;
    let bestVal = minScore - 0.001;
    for (const r of list) {
      const v = scoreFn(r);
      if (v > bestVal) {
        bestVal = v;
        best = r;
      }
    }
    return best;
  };

  const awards = [];
  const sharp = pickBest(rows, (r) => r.nat20 * 100 + (r.rolls >= 3 ? (r.successRate || 0) : 0), 1);
  if (sharp && (sharp.nat20 > 0 || (sharp.rolls >= 3 && sharp.successRate >= 50))) {
    awards.push({
      id: 'sharp_hand',
      icon: '🎯',
      title: 'Keskin El',
      cls: 'amber',
      playerId: sharp.id,
      playerName: sharp.name,
      detail: sharp.nat20 > 0
        ? `${sharp.nat20} Doğal 20 · ${sharp.successes}/${sharp.rolls} başarı (%${sharp.successRate ?? 0})`
        : `${sharp.successes}/${sharp.rolls} başarılı zar (%${sharp.successRate})`
    });
  }

  const cursed = pickBest(rows, (r) => r.nat1, 1);
  if (cursed) {
    awards.push({
      id: 'cursed_dice',
      icon: '💀',
      title: 'Lanetli Zar',
      cls: 'red',
      playerId: cursed.id,
      playerName: cursed.name,
      detail: `${cursed.nat1} Doğal 1 (Kritik Hata) ile masaya soğuk ter döktürdü`
    });
  }

  const teamSpirit = pickBest(rows, (r) => r.assists * 2 + r.itemsGiven, 1);
  if (teamSpirit) {
    const parts = [];
    if (teamSpirit.assists) parts.push(`${teamSpirit.assists} destek`);
    if (teamSpirit.itemsGiven) parts.push(`${teamSpirit.itemsGiven} eşya paylaşımı`);
    awards.push({
      id: 'team_spirit',
      icon: '🤝',
      title: 'Takım Ruhu',
      cls: 'cyan',
      playerId: teamSpirit.id,
      playerName: teamSpirit.name,
      detail: parts.join(' · ')
    });
  }

  const ironNerve = pickBest(rows.filter((r) => r.alive), (r) => r.damageTaken * 2 + r.maxStress, 4);
  if (ironNerve) {
    awards.push({
      id: 'iron_nerve',
      icon: '🛡️',
      title: 'Demir Sinir',
      cls: 'green',
      playerId: ironNerve.id,
      playerName: ironNerve.name,
      detail: `${ironNerve.damageTaken} hasar · tepe ${ironNerve.maxStress} stresle ayakta kaldı`
    });
  }

  const lifesaver = pickBest(rows, (r) => r.heals, 1);
  if (lifesaver) {
    awards.push({
      id: 'lifesaver',
      icon: '🩹',
      title: 'Hayat Kurtaran',
      cls: 'green',
      playerId: lifesaver.id,
      playerName: lifesaver.name,
      detail: `${lifesaver.heals} tıbbi müdahale ile ekibi ayakta tuttu`
    });
  }

  return { totals, awards, rows };
}

export function formatSessionSummaryDiscord(state) {
  const { totals, awards, rows } = buildSessionAwards(state);
  const title = state?.campaignTitle || 'YENİ DÜZEN: İŞGALİN 20. YILI';
  const scene = state?.scene?.title || 'Sektör 04';
  const lines = [
    `🏁 **${title} — OTURUM KARNESİ**`,
    `📍 Sahne: **${scene}** · Tur #${totals.turns} · Hayatta: **${totals.aliveCount}/${totals.totalPlayers}**`,
    `🎲 Zarlar: **${totals.rolls}** (Başarı: **%${totals.successRate ?? 0}** · 🌟 ${totals.nat20} Doğal 20 · 💀 ${totals.nat1} Doğal 1)`
  ];
  if (awards.length) {
    lines.push('', '🏆 **GECE ÖDÜLLERİ**');
    for (const a of awards) {
      lines.push(`${a.icon} **${a.title}** — ${a.playerName} (${a.detail})`);
    }
  }
  if (rows.length) {
    lines.push('', '🪖 **EKİP DÖKÜMÜ**');
    for (const r of rows) {
      const rateStr = r.rolls > 0 ? `${r.successes}/${r.rolls} (%${r.successRate})` : 'zar yok';
      lines.push(`• **${r.name}** — ${r.alive ? `HP ${r.hp}/${r.maxHp}` : '💀 KIA'} · Zar: ${rateStr}${r.assists ? ` · 🤝 ${r.assists}` : ''}`);
    }
  }
  return lines.join('\n');
}

export function classifyTacticalRange(distM) {
  const d = Math.max(0, Math.round(Number(distM) || 0));
  if (d <= 6) return { band: 'close', label: 'Yakın', color: '#22c55e' };
  if (d <= 18) return { band: 'mid', label: 'Orta', color: '#f59e0b' };
  return { band: 'far', label: 'Uzak', color: '#f87171' };
}
