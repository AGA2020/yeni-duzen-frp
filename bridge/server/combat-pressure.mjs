// v4.57: Çatışma baskısı. 4 Aralık gecesi iki çatışmada toplam 7 hasar alındı, kimsenin canı yarıya inmedi:
// düşmanların hasar değeri yoktu (GM her isabette 2–3 uydurdu), düşmanlar her turda saldırmadı ve 5 oyuncuya
// karşı 2 düşman 2 turda düştü. Bu modül düşmana hasar değeri verir ve GM'e üç durumda not yazar:
// zayıf kurulmuş çatışma, düşman baskısı olmadan geçen tur ve hasarsız tamamlanan çatışma.
// Saf fonksiyonlar; durumu yalnız dönüş değeriyle değiştirir (apply-reply.mjs uygular).

/** Düşman türüne göre isabet başına hasar (siper ve yelekten önce). İlk eşleşen kazanır. */
export const ENEMY_DAMAGE_TABLE = [
  { damage: 6, words: ['gözetmen', 'overseer', 'uzaylı', 'alien', 'plazma', 'plasma', 'keskin', 'sniper', 'nişancı'] },
  { damage: 5, words: ['ağır', 'heavy', 'komando', 'şok', 'shock', 'çifte', 'pompalı', 'shotgun', 'mech'] },
  { damage: 3, words: ['dron', 'drone', 'tabanca', 'pistol', 'çete', 'thug', 'muhbir', 'bıçak', 'knife'] },
  { damage: 4, words: ['tüfek', 'rifle', 'asayiş', 'devriye', 'guard', 'peacekeeper', 'nöbetçi', 'asker', 'trooper'] }
];
export const DEFAULT_ENEMY_DAMAGE = 4;

const fold = (s) => String(s || '').toLocaleLowerCase('tr-TR').replace(/ı/g, 'i');
const FOLDED_TABLE = ENEMY_DAMAGE_TABLE.map((row) => ({ damage: row.damage, words: row.words.map(fold) }));

/**
 * İsabet başına hasar: GM'in yazdığı (1–12) > önceki değer > türüne göre tablo > 4.
 */
export function enemyDamageOf(enemy, prev = null, profileDamage) {
  const given = Math.round(Number(enemy?.damage));
  if (Number.isFinite(given) && given >= 1 && given <= 12) return given;
  if (Number.isFinite(prev?.damage)) return prev.damage;
  if (Number.isFinite(profileDamage)) return profileDamage;
  const text = fold([enemy?.name, enemy?.id, enemy?.icon, enemy?.weapon, enemy?.inspect?.weapon].filter(Boolean).join(' '));
  for (const row of FOLDED_TABLE) {
    if (row.words.some((w) => text.includes(w))) return row.damage;
  }
  return DEFAULT_ENEMY_DAMAGE;
}

/** Masaya göre çatışma en az ne kadar olmalı: oyuncu sayısının yarısı kadar düşman, oyuncu başına 6 can. */
export function combatScaleTarget(livingPlayers) {
  const n = Math.max(1, Math.round(Number(livingPlayers) || 1));
  return { minEnemies: Math.ceil(n / 2), minTotalHp: 6 * n };
}

/** Çatışma açılırken düşman tarafı masaya göre zayıfsa GM notu, değilse null. */
export function scaleAdvice(enemies, livingPlayers) {
  const alive = (Array.isArray(enemies) ? enemies : []).filter((e) => e && e.alive !== false);
  const totalHp = alive.reduce((a, e) => a + (Number(e.hp ?? e.maxHp) || 0), 0);
  const { minEnemies, minTotalHp } = combatScaleTarget(livingPlayers);
  const fewEnemies = alive.length < minEnemies;
  const lowHp = totalHp < minTotalHp;
  if (!fewEnemies && !lowHp) return null;
  return `Çatışma ${livingPlayers} oyuncuya karşı zayıf kuruldu: ${alive.length} düşman, toplam ${totalHp} can. Böyle çatışma 1–2 turda biter ve düşmanlar vuramadan düşer. Bu masa için en az ${minEnemies} düşman ve toplam ${minTotalHp} can hedefle: combatPatch.enemiesAdd ile takviye getir (ikinci dalga, keskin nişancı, dron) ya da canları yükselt.`;
}

const hitsInReply = (reply) => Object.values(reply?.playerPatches || {})
  .reduce((sum, p) => sum + (typeof p?.hpDelta === 'number' && p.hpDelta < 0 ? -p.hpDelta : 0), 0);
const defenseRequested = (reply) => (Array.isArray(reply?.pendingRolls) ? reply.pendingRolls : []).some((r) => r?.defense === true);
const pressureDeclared = (reply) => typeof reply?.combatPatch?.pressureAction === 'string' && Boolean(reply.combatPatch.pressureAction.trim());

/**
 * Bir GM cevabı uygulandıktan sonra çatışma baskısını izler.
 * before: cevaptan önceki state.combat · after: sonraki state.combat (bitti ise null)
 * Çatışma turu, GM'in yeni zar istemediği cevapla kapanır (oyuncu turu → zarlar → sonuç).
 * → { carry: after'a yazılacak izleme alanları | null, notes: string[] }
 */
export function trackCombatPressure({ before = null, after = null, reply = {}, livingPlayers = 1 } = {}) {
  const notes = [];
  const wasActive = Boolean(before?.active);
  const isActive = Boolean(after?.active);
  if (!wasActive && !isActive) return { carry: null, notes };

  const damage = hitsInReply(reply);
  const attacked = damage > 0 || defenseRequested(reply) || pressureDeclared(reply);
  const prev = wasActive ? (before.pressure || {}) : {};
  const pressure = {
    attackSeen: Boolean(prev.attackSeen) || attacked,
    damageTaken: (Number(prev.damageTaken) || 0) + damage,
    roundsWithoutAttack: Number(prev.roundsWithoutAttack) || 0
  };

  if (!wasActive && isActive) {
    const advice = scaleAdvice(after.enemies, livingPlayers);
    if (advice) notes.push(advice);
  }

  const roundClosed = !(Array.isArray(reply?.pendingRolls) && reply.pendingRolls.length);
  if (isActive && roundClosed) {
    const standing = (after.enemies || []).filter((e) => e && e.alive !== false && (e.hp == null || e.hp > 0));
    if (!pressure.attackSeen && standing.length) {
      pressure.roundsWithoutAttack += 1;
      const dmg = standing.map((e) => `${e.name} ${e.damage ?? DEFAULT_ENEMY_DAMAGE}`).join(', ');
      notes.push(`Bu turda ayakta ${standing.length} düşman vardı ama düşman baskısı görünmedi. İnisiyatifte sırası gelen düşman somut bir tehdit oluştursun: ateş, alarm, yol kesme veya hedefe ilerleme. Belirsiz bir tepki varsa defenseReaction ile zar iste; diğer görünür baskıyı combatPatch.pressureAction ve ilgili durum yamasıyla göster. İsabet hasarları: ${dmg}.`);
    }
    pressure.attackSeen = false;
  }

  if (wasActive && !isActive && pressure.damageTaken === 0) {
    notes.push('Çatışma ekibe hiç hasar vermeden bitti. Ekip tehdidi iyi yönettiyse sonucu koru. Baskı zayıf kaldıysa sonraki çatışmada mevzi kaybı, zaman, ekipman veya diğer somut bedelleri de kullan.');
  }

  return { carry: isActive ? pressure : null, notes };
}
