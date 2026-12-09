import { enemyProfile, enemyProfileForLabel, OVERSEER_ALPHA, TRACKER_HOUND } from '../../docs/enemy-profiles.js';
import { cleanTokenInspect } from '../../docs/items.js';
import { enemyDamageOf } from './combat-pressure.mjs';

const CLOSED_VENTS = 'Soğutma kanatları kapalı';
const OPEN_VENTS = 'Soğutma kanatları açık';
const VENT_WEAKNESS = 'Mızrak savuruşunda açılan sırt kanatları';

export function resolveEnemyProfile(raw, previous, token) {
  return enemyProfile(previous?.profile) || enemyProfile(raw.profile) || enemyProfile(token?.profile)
    || enemyProfileForLabel(raw.name || previous?.name);
}

export function defenseCriticalHitZone(combat, roll) {
  if (!combat?.active || combat.houndCriticalBiteUsed || !roll.defense) return undefined;
  const evades = roll.defenseReaction === 'evade' || (roll.defenseReaction == null && roll.stat === 'agi');
  if (!evades) return undefined;
  const reason = String(roll.reason || '').toLocaleLowerCase('tr-TR');
  if (!/çene|ısır/u.test(reason) || enemyProfileForLabel(reason)?.id !== TRACKER_HOUND) return undefined;
  const activeHound = (combat.enemies || []).some((enemy) => enemy && enemy.alive !== false
    && enemy.hp !== 0 && resolveEnemyProfile(enemy)?.id === TRACKER_HOUND);
  return activeHound ? 'groin' : undefined;
}

export function enemyHitWarning(raw, previous, profile) {
  if (!previous || profile?.id !== OVERSEER_ALPHA) return undefined;
  const loweringHp = raw.hp !== undefined && Number(raw.hp) < Number(previous.hp);
  const defeating = raw.alive === false && previous.alive !== false;
  if (!loweringHp && !defeating) return undefined;
  if (!['chest', 'vents', 'other'].includes(raw.hitZone)) {
    return `${profile.name}: hasar veya saf dışı bırakma uygulanmadı. Vuruş bölgesini hitZone: "chest", "vents" veya "other" olarak belirt.`;
  }
  if (raw.hitZone === 'chest') return `${profile.name} göğüs plakası kapalı. Göğse yazılan hasar uygulanmadı.`;
  if (raw.hitZone === 'vents' && previous.ventsOpen !== true && raw.ventsOpen !== true) {
    return `${profile.name} soğutma kanatları kapalı. Kanatlara yazılan hasar uygulanmadı.`;
  }
  return undefined;
}

export function normalizeCombatEnemy(raw, id, { previous, profile, blocked = false } = {}) {
  const rawInspect = raw.inspect && typeof raw.inspect === 'object' ? { ...raw.inspect } : {};
  for (const key of ['role', 'threat', 'armor', 'weapon', 'traits', 'resistances', 'weaknesses', 'effects', 'hiddenWeakness', 'summary']) {
    if (raw[key] !== undefined && rawInspect[key] === undefined) rawInspect[key] = raw[key];
  }
  let inspect = cleanTokenInspect(rawInspect, previous?.inspect || profile?.inspect);
  const alive = blocked ? previous.alive !== false : raw.alive !== undefined ? raw.alive !== false : previous?.alive !== false;
  const ctrl = raw.ctrl !== undefined ? Number(raw.ctrl) || 0 : previous?.ctrl ?? profile?.ctrl;
  const out = {
    id, name: profile?.name || String(raw.name || previous?.name || id).slice(0, 48),
    ...(profile ? { profile: profile.id, icon: profile.icon } : {}),
    ...(ctrl !== undefined ? { ctrl } : {}),
    agi: raw.agi !== undefined ? (Number(raw.agi) || 0) : (previous?.agi || 0),
    alive,
    damage: enemyDamageOf(raw, previous, profile?.damage)
  };
  if (!blocked && Number.isFinite(Number(raw.hp))) out.hp = Math.max(0, Math.round(Number(raw.hp)));
  else if (previous?.hp !== undefined) out.hp = previous.hp;
  else if (profile) out.hp = profile.hp;
  if (Number.isFinite(Number(raw.maxHp))) out.maxHp = Math.max(1, Math.round(Number(raw.maxHp)));
  else if (previous?.maxHp !== undefined) out.maxHp = previous.maxHp;
  else if (profile) out.maxHp = Math.max(profile.hp, out.hp);
  if (profile && out.hp === 0) out.alive = false;
  if (['open', 'half', 'full'].includes(raw.cover)) out.cover = raw.cover;
  else if (previous?.cover) out.cover = previous.cover;
  if (typeof raw.status === 'string' && raw.status.trim()) out.status = raw.status.trim().slice(0, 48);
  else if (previous?.status) out.status = previous.status;

  if (profile?.id === OVERSEER_ALPHA) {
    out.ventsOpen = typeof raw.ventsOpen === 'boolean' ? raw.ventsOpen : previous?.ventsOpen === true;
    const effects = (inspect?.effects || []).filter((effect) => effect !== OPEN_VENTS && effect !== CLOSED_VENTS);
    inspect = cleanTokenInspect({
      effects: [out.ventsOpen ? OPEN_VENTS : CLOSED_VENTS, ...effects],
      ...(out.ventsOpen ? { weaknessesAdd: [VENT_WEAKNESS], hiddenWeakness: false } : {})
    }, inspect);
  }
  if (inspect) out.inspect = inspect;
  return out;
}
