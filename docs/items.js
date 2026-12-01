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
  repair: 'Tamir'
};

export const WEAPON_PROFICIENCIES = {
  expert_military: 'Uzman Ateşli Silahlar',
  expert_alien: 'Uzaylı / Enerji Silahları'
};

export const MAX_EQUIPMENT_SLOTS = 3;
const SIDEARM_IDS = new Set(['makarov', 'pistol9', 'silenced22', 'bayonet', 'crowbar']);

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

export const ARCHETYPE_PROFICIENCIES = {
  veteran: ['expert_military'],
  defector: ['expert_military'],
  infiltrator: ['expert_military'],
  techie: ['expert_alien'],
  smuggler: [],
  medic: []
};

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
    desc: 'İRADE zarlarına +1 ve GERGİN (5–7 stres) cezasını yok sayar.'
  },
  {
    id: 'sharpshooter',
    name: 'Keskin Nişancı',
    icon: '🎯',
    desc: 'Tam siperde NİŞAN −2 cezasını yok sayar ve Uzman Ateşli Silahlarda yeterlilik kazandırır.'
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

/**
 * High Endurance (+3/+4) raises maximum stress capacity and bleed-out grace turns at 0 HP.
 *  - END <= 2 -> maxStress 10, bleedOut 2 turns
 *  - END == 3 -> maxStress 11, bleedOut 3 turns
 *  - END >= 4 -> maxStress 12, bleedOut 3 turns
 */
export function maxStressOf(player) {
  const end = Number(player?.stats?.end) || 0;
  if (end >= 4) return 12;
  if (end >= 3) return 11;
  return 10;
}

export function bleedOutTurnsOf(player) {
  const end = Number(player?.stats?.end) || 0;
  return end >= 3 ? 3 : 2;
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
  for (const eff of squadEffects || []) {
    if (eff?.tag && tags.includes(eff.tag)) adv.push(eff.source || 'Ekip');
  }
  const uniq = (a) => [...new Set(a)];
  if (adv.length && !dis.length) return { mode: 'advantage', sources: uniq(adv) };
  if (dis.length && !adv.length) return { mode: 'disadvantage', sources: uniq(dis) };
  return { mode: null, sources: uniq([...adv, ...dis]) };
}
