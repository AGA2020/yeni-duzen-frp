// Ortam koşulları (v4.59): sahnenin sisi, karanlığı, yağmuru zara köprüde eklenir.
// Saf modül: köprü (zar çözümü, GM cevabı) ve tarayıcı (zar şeridi, sahne rozetleri) aynı kuralı kullanır.
import { isFirearmRoll } from './combat-rolls.js';

const foldTr = (s) => String(s || '').trim().toLocaleLowerCase('tr-TR')
  .replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g');

// v4.59: Ortam koşulları (scene.conditions). Köprü sabit etkileri zara kendisi ekler; GM aynı sebeple DC'yi
// ayrıca yükseltmez. Etkiler iki yönlüdür: sis ateşi zorlaştırır ama gizlenmeyi kolaylaştırır.
// Zar türleri: shoot (ateşli silah), stealth (gizlilik etiketi), fine (kilit, hack, tamir, ilk yardım, el çabukluğu),
// athletics (silahsız ÇEV / GÜÇ: koşma, tırmanma, kaçış), defense (düşman saldırısına karşı savunma zarı).
export const SCENE_CONDITIONS = {
  sis: { label: 'Sis', icon: '🌫️', shoot: -2, stealth: 2, defense: 1 },
  karanlik: { label: 'Karanlık', icon: '🌑', shoot: -2, stealth: 2, fine: -1, defense: 1 },
  yagmur: { label: 'Yağmur', icon: '🌧️', shoot: -1, stealth: 1 },
  firtina: { label: 'Fırtına', icon: '⛈️', shoot: -2, stealth: 1, athletics: -1 },
  duman: { label: 'Duman', icon: '💨', shoot: -2, stealth: 2, defense: 1 },
  kalabalik: { label: 'Kalabalık', icon: '👥', shoot: -2, stealth: 2 },
  kar: { label: 'Kar / Buz', icon: '❄️', athletics: -2, stealth: -1 }
};
const CONDITION_ALIASES = {
  sis: 'sis', sisli: 'sis', fog: 'sis', pus: 'sis',
  karanlik: 'karanlik', gece: 'karanlik', dark: 'karanlik', darkness: 'karanlik', zifiri: 'karanlik',
  yagmur: 'yagmur', yagmurlu: 'yagmur', rain: 'yagmur', saganak: 'yagmur',
  firtina: 'firtina', storm: 'firtina',
  duman: 'duman', smoke: 'duman',
  kalabalik: 'kalabalik', crowd: 'kalabalik',
  kar: 'kar', karli: 'kar', buz: 'kar', buzlu: 'kar', snow: 'kar', ice: 'kar'
};
export const CONDITION_MOD_CAP = 3;
export const MAX_SCENE_CONDITIONS = 3;

/** GM'in yazdığı koşul listesi → { conditions: anahtarlar (en çok 3, tekrarsız), unknown: tanınmayanlar }. */
export function cleanSceneConditions(raw) {
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(/[,;]/) : [];
  const conditions = [];
  const unknown = [];
  for (const item of list) {
    const text = String(item ?? '').trim();
    if (!text) continue;
    const key = CONDITION_ALIASES[foldTr(text)];
    if (!key) unknown.push(text.slice(0, 24));
    else if (!conditions.includes(key) && conditions.length < MAX_SCENE_CONDITIONS) conditions.push(key);
  }
  return { conditions, unknown };
}

/** Zar hangi türlere girer (ortam koşulları için). */
export function rollConditionKinds(roll) {
  if (!roll || roll.kind === 'breaking' || roll.contested) return [];
  const tags = Array.isArray(roll.tags) ? roll.tags : [];
  if (roll.defense) return roll.defenseReaction === 'endure' ? [] : ['defense'];
  if (isFirearmRoll(roll)) return ['shoot'];
  const kinds = [];
  if (tags.includes('stealth')) kinds.push('stealth');
  if (tags.some((t) => ['lockpick', 'hack', 'repair', 'first_aid', 'sleight'].includes(t))) kinds.push('fine');
  if (!kinds.length && (roll.stat === 'agi' || roll.stat === 'str')) kinds.push('athletics');
  return kinds;
}

/**
 * Sahne koşullarının bu zara etkisi: { mod, sources: ['🌫️ Sis −2', …] }. Toplam ±3 ile sınırlı.
 */
export function conditionRollMod(roll, conditions) {
  const kinds = rollConditionKinds(roll);
  const keys = Array.isArray(conditions) ? conditions : [];
  if (!kinds.length || !keys.length) return { mod: 0, sources: [] };
  let mod = 0;
  const sources = [];
  for (const key of keys) {
    const c = SCENE_CONDITIONS[key];
    if (!c || (key === 'sis' && roll.visibleAdjacentTarget === true && kinds.includes('shoot'))) continue;
    const v = kinds.reduce((a, k) => a + (Number(c[k]) || 0), 0);
    if (!v) continue;
    mod += v;
    sources.push(`${c.icon} ${c.label} ${v > 0 ? '+' : '−'}${Math.abs(v)}`);
  }
  return { mod: Math.max(-CONDITION_MOD_CAP, Math.min(CONDITION_MOD_CAP, mod)), sources };
}
