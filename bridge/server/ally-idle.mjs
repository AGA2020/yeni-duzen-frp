// v4.89: Çatışmada boşta kalan müttefik NPC. 6 Aralık tren baskınında (Tur 42–44, 13 raunt) Kuzgun krokide
// "Köprü Altı" jetonuyla durdu, yalnız emir verdi ("Doğukan şalteri indirsin"), kendisi hiçbir şey yapmadı;
// oyuncular "aşağıda bekliyor, yardım etmiyor" dedi. Köprü müttefiki zar/hasar olarak yönetmiyor; bu modül
// kodekste kayıtlı müttefik jetonların eylemi anlatıda geçiyor mu diye bakar ve 2 raunt boşta kalana GM notu yazar.
// Saf fonksiyonlar; durumu yalnız dönüş değeriyle değiştirir (apply-reply.mjs uygular).

/** Kaç kapanan raunt boşta kalınca not düşülür. */
export const ALLY_IDLE_ROUNDS = 2;

const fold = (s) => String(s || '').toLocaleLowerCase('tr-TR').replace(/ı/g, 'i');

/** Jetonun anlatıda geçen kısa adı: "Kuzgun (Köprü Altı)" → "Kuzgun". */
export function allyShortName(token) {
  return String(token?.label || token?.id || '').split(/[(·,—–-]/)[0].trim();
}

/** Krokideki, kodekste kayıtlı, ayakta ve görünür müttefik NPC jetonları. */
export function trackedAllies(tacticalMap, codexNpcs = []) {
  const npcs = Array.isArray(codexNpcs) ? codexNpcs : [];
  const ids = new Set(npcs.map((n) => n?.id).filter(Boolean));
  const names = npcs.map((n) => fold(n?.name)).filter(Boolean);
  const tokens = Array.isArray(tacticalMap?.tokens) ? tacticalMap.tokens : [];
  return tokens.filter((t) => {
    if (!t || t.side !== 'ally' || t.alive === false || t.hidden || !t.id) return false;
    if (ids.has(t.id)) return true;
    const short = fold(allyShortName(t));
    return short.length >= 3 && names.some((n) => n.includes(short));
  });
}

/**
 * Çift tırnak içini (replikleri, telsiz çağrılarını) atar: "Kuzgun, sinyal ver!" diye seslenmek Kuzgun'un
 * eylemi değildir. Tek tırnak atılmaz: Türkçede eki ayırır (Kuzgun'un).
 */
export function withoutQuotes(text) {
  return String(text || '').replace(/"[^"]*"|“[^”]*”|«[^»]*»/g, ' ');
}

/** Bu cevabın anlatısında (replik dışı) bu müttefiğin adı geçiyor mu? */
export function allyNarrated(token, reply) {
  const short = fold(allyShortName(token));
  if (short.length < 3) return false;
  const entries = Array.isArray(reply?.feedEntries) ? reply.feedEntries : [];
  return entries.some((e) => e && (e.type || 'narration') === 'narration' && fold(withoutQuotes(e.text)).includes(short));
}

/**
 * Bir GM cevabı uygulandıktan sonra müttefiklerin çatışmadaki payını izler.
 * before/after: cevaptan önceki/sonraki state.combat · tacticalMap: güncel kroki · codexNpcs: state.codex.npcs
 * Çatışma raundu, GM'in yeni zar istemediği cevapla kapanır (oyuncu turu → zarlar → sonuç).
 * → { carry: after.allyIdle'a yazılacak izleme | null, notes: string[] }
 */
export function trackIdleAllies({ before = null, after = null, reply = {}, tacticalMap = null, codexNpcs = [] } = {}) {
  const notes = [];
  if (!after?.active) return { carry: null, notes };
  const prev = before?.active && before.allyIdle && typeof before.allyIdle === 'object' ? before.allyIdle : {};
  const carry = {};
  const roundClosed = !(Array.isArray(reply?.pendingRolls) && reply.pendingRolls.length);
  const idle = [];
  for (const token of trackedAllies(tacticalMap, codexNpcs)) {
    const was = prev[token.id] || {};
    const acted = Boolean(was.acted) || allyNarrated(token, reply);
    let rounds = Number(was.rounds) || 0;
    if (roundClosed) {
      rounds = acted ? 0 : rounds + 1;
      if (rounds >= ALLY_IDLE_ROUNDS) {
        idle.push({ name: allyShortName(token), rounds });
        rounds = 0;
      }
      carry[token.id] = { rounds, acted: false };
    } else {
      carry[token.id] = { rounds, acted };
    }
  }
  if (idle.length) {
    const who = idle.map((a) => a.name).join(', ');
    notes.push(`${who} ${ALLY_IDLE_ROUNDS} raunttur çatışmada kendisi bir şey yapmıyor; anlatıda yalnız konuşuyor ya da hiç yok. Oyuncular bunu "yardım etmiyor, arkada bekliyor" diye okur. Bu raunt somut bir iş yapsın: bastırma ateşiyle bir oyuncuya avantaj (o zara advantage: true), bir düşmana hasar (combatPatch ile hp düşür), bir görevi kendisi üstlensin ya da yaralıyı çeksin. Yapamıyorsa nedenini anlatıda göster (yaralı, sıkıştı, başka cepheyi tutuyor).`);
  }
  return { carry: Object.keys(carry).length ? carry : null, notes };
}
