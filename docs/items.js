// Eşya kuralları — hem tarayıcı (gösterim) hem GM köprüsü (uygulama) bu dosyayı kullanır.
// Bir eşyanın kuralı önce kendi `rules` alanından (GM'in inventoryAdd ile verdiği), yoksa id'sine göre bu katalogdan okunur.
//
// rules şeması:
//   use:          { heal, removeStatus: [...], stress, squadAdvantage: [tag...] }  → "Kullan" düğmesi, 1 kullanım hakkı harcar
//   target:       'self' (yalnız kendine) | 'any' (kendine ya da bir takım arkadaşına)
//   revive:       true → can çekişen (HP 0) arkadaşa da uygulanabilir
//   armor:        n    → her isabette gelen hasarı n azaltır (pasif)
//   advantageTags:[tag] → bu etiketli zarlarda avantaj (pasif)

export const ROLL_TAGS = {
  bluff: 'Blöf',
  stealth: 'Gizlilik',
  escape: 'Kaçış',
  lockpick: 'Kilit',
  hack: 'Hack',
  repair: 'Tamir'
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
  toolkit: { advantageTags: ['lockpick', 'repair', 'hack'] }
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
    desc: 'Tam siperden ateş ederken NİŞAN −2 kısıtlı görüş cezasını almaz.'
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

export function armorOf(player) {
  const gearArmor = (player?.inventory || []).reduce((sum, it) => sum + (Number(itemRule(it)?.armor) || 0), 0);
  return gearArmor + (hasPerk(player, 'hardened') ? 1 : 0);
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
  return parts.join(' · ');
}

/**
 * Decides whether a roll is made with advantage (2d20 keep high), disadvantage (keep low) or normally.
 * Sources: GM flags on the roll, roll tags matched by the player's items, and squad-wide effects
 * (jammer/smoke) active this turn. Advantage and disadvantage cancel out.
 */
export function rollAdvantage(roll, player, squadEffects = []) {
  if (!roll || roll.kind === 'breaking') return { mode: null, sources: [] };
  const tags = Array.isArray(roll.tags) ? roll.tags : [];
  const adv = [];
  const dis = [];
  if (roll.advantage) adv.push('GM');
  if (roll.disadvantage) dis.push('GM');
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
