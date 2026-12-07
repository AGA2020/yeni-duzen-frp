// v4.55: Anlatı kaydındaki konuşmacı portresi gerçekten var mı? Yoksa konuşmacının bilinen portresine dön.
// 4 Aralık Tur 25: GM "assets/npc_solberg.jpg" yazdı (doğrusu npc_chairman_solberg.jpg); oyuncular kırık resim gördü.
import fs from 'node:fs';
import path from 'node:path';
import { KNOWN_TACTICAL_PORTRAITS } from '../../docs/game-data.js';
import { enemyProfileForLabel } from '../../docs/enemy-profiles.js';

// "TARIK", "TARİK", "Tarik" aynı kişi (4 Aralık: GM üç yazımı da kullandı) → ı da i sayılır
const lower = (s) => String(s || '').toLocaleLowerCase('tr-TR').replace(/ı/g, 'i');

const KNOWN_FOLDED = Object.fromEntries(Object.entries(KNOWN_TACTICAL_PORTRAITS).map(([k, v]) => [lower(k), v]));

/** Konuşmacı adındaki anlamlı kelimeler ("BAŞKAN SOLBERG (ACİL YAYIN)" → ["başkan", "solberg"]). */
export function speakerWords(speaker) {
  return lower(String(speaker || '').replace(/\([^)]*\)/g, ' '))
    .split(/[^\p{L}\p{N}_]+/u)
    .filter((w) => w.length >= 3);
}

/**
 * Konuşmacıya uyan portre: önce kodeksteki NPC (adındaki bir kelime eşleşir ve portresi varsa),
 * sonra bilinen NPC/düşman portreleri. Bulamazsa null.
 */
export function portraitForSpeaker(speaker, codexNpcs = []) {
  const words = speakerWords(speaker);
  if (!words.length) return null;
  for (const npc of Array.isArray(codexNpcs) ? codexNpcs : []) {
    if (!npc?.portrait) continue;
    const nameWords = new Set(speakerWords(`${npc.name || ''} ${npc.id || ''}`));
    if (words.some((w) => w.length >= 4 && nameWords.has(w))) return npc.portrait;
  }
  const profile = enemyProfileForLabel(speaker);
  if (profile) return profile.portrait;
  for (const w of words) {
    if (KNOWN_FOLDED[w]) return KNOWN_FOLDED[w];
  }
  return null;
}

/** Yerel medya yolu diskte var mı? Uzak adresler ve tanınmayan biçimler "var" sayılır. */
export function localMediaExists(url, { docsDir, mediaDir, exists = fs.existsSync } = {}) {
  const u = String(url || '').trim().split('?')[0];
  if (!u) return false;
  if (/^(https?:|data:|blob:)/i.test(u)) return true;
  const rel = u.replace(/^\.?\//, '');
  if (rel.startsWith('assets/') && docsDir) return exists(path.join(docsDir, rel));
  if (rel.startsWith('media/') && mediaDir) return exists(path.join(mediaDir, rel.slice('media/'.length)));
  return true;
}

/**
 * GM'in yazdığı portreyi denetler. Döner: `{ portrait, note }`; note yalnız değiştirildiyse dolu.
 */
export function checkFeedPortrait(entry, { codexNpcs, docsDir, mediaDir, exists } = {}) {
  const given = typeof entry?.portrait === 'string' ? entry.portrait.trim() : '';
  if (!given) return { portrait: null, note: null };
  if (localMediaExists(given, { docsDir, mediaDir, exists })) return { portrait: given, note: null };
  const fallback = portraitForSpeaker(entry.speaker, codexNpcs);
  const usable = fallback && localMediaExists(fallback, { docsDir, mediaDir, exists }) ? fallback : null;
  return {
    portrait: usable,
    note: usable
      ? `Portre "${given}" bulunamadı; ${entry.speaker || 'konuşmacı'} için "${usable}" kullanıldı. Var olan yolları kodeksteki NPC portrelerinden al.`
      : `Portre "${given}" bulunamadı; kayıt portresiz gösterildi. Yeni yüz gerekiyorsa mediaRequests ile portrait iste.`
  };
}
