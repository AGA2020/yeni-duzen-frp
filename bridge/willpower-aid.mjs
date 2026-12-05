// v4.68: İradenin yüzü (4 Aralık incelemesi 21).
// 4 Aralık: bir karakter 10'dan 4'e indi, anlatıda hiç hissedilmedi; sayı düştü, karakter aynı kaldı.
// Köprü her tur iradesi sarsılan oyuncuları GM'e verir (writingAid.willpower):
//   - SARSILMIŞ (1–4) ve ÇÖKÜŞ (0): HER tur, mizacına göre bir anla göster.
//   - TEREDDÜT (5–6): yalnız o kademeye indiği tur.
//   - Kademe indiği tur (Kendini Zorla ya da GM'in willpowerDelta'sı): oyuncuya kısa bir iç ses fısıltısı iste.
// Cevaptan sonra istenen fısıltı yazılmadıysa GM'e bilgi notu. Hafıza: state.willpowerAid (tarayıcıya gitmez).
import { willpowerOf, willpowerTierInfo } from '../docs/items.js';

const TIER_RANK = { 'KARARLI': 0, 'TEREDDÜT': 1, 'SARSILMIŞ': 2, 'ÇÖKÜŞ': 3 };

/** Mizaca göre zorlanmanın dışa vurumu (GM için örnek; mizaç yoksa genel). */
export const TEMPERAMENT_STRAIN = {
  iyicil: 'başkasını korumak için aşırıya kaçar, kendini suçlar; sesi titrer, gözleri dolar',
  pragmatik: 'soğuk bir kopukluk: donar, sayılara/plana tutunur, duyguyu bastırırken eli titrer',
  idealist: 'öfkeyle patlar, geri adım atmayı reddeder; inadı pervasızlığa döner',
  intikamci: 'öfkesi taşar: gereksiz sertlik, yumruklanan duvar, düşmanı bitirme dürtüsü',
  alayci: 'şakaları sertleşir ve yersizleşir; gülüşü çatlar, sonra susar',
  kotucul: 'paranoya: herkesi düşman sayar, kaçış yolu kollar, kendi derisini düşünür'
};
const GENERIC_STRAIN = 'nefesi kesik, elleri titriyor; ağlama, öfke ya da donma eşiğinde';

export function temperamentKey(temperament) {
  const t = String(temperament || '').toLocaleLowerCase('tr');
  if (t.startsWith('iyicil') || t.includes('koruyucu')) return 'iyicil';
  if (t.startsWith('pragmatik') || t.includes('soğukkanlı')) return 'pragmatik';
  if (t.startsWith('idealist')) return 'idealist';
  if (t.startsWith('intikam') || t.includes('acımasız')) return 'intikamci';
  if (t.startsWith('alaycı') || t.includes('kurnaz')) return 'alayci';
  if (t.startsWith('kötücül') || t.includes('çıkarcı')) return 'kotucul';
  return null;
}

const strainOf = (p) => TEMPERAMENT_STRAIN[temperamentKey(p.temperament)] || GENERIC_STRAIN;

function memOf(state) {
  const m = state.willpowerAid && typeof state.willpowerAid === 'object' ? state.willpowerAid : {};
  if (!m.seen || typeof m.seen !== 'object') m.seen = {};
  if (!Array.isArray(m.pendingWhisper)) m.pendingWhisper = [];
  state.willpowerAid = m;
  return m;
}

/**
 * Tur paketi için iradesi sarsılan oyuncular. Hafızayı günceller (kademe indiyse fısıltı ister).
 * → [{ playerId, name, willpower, tier, sign, ask, whisper? }]
 */
export function willpowerAid(state) {
  const mem = memOf(state);
  const out = [];
  const whisperFor = [];
  for (const p of Object.values(state.players || {})) {
    if (!p?.id || p.alive === false) continue;
    const wp = willpowerOf(p);
    const { tier } = willpowerTierInfo(wp);
    const rank = TIER_RANK[tier] ?? 0;
    const prev = Number.isFinite(mem.seen[p.id]) ? mem.seen[p.id] : 0;
    mem.seen[p.id] = rank;
    const dropped = rank > prev;
    if (rank === 0 || p.afk || (rank === 1 && !dropped)) continue;
    const ask = rank === 3
      ? 'Kontrol kırıldı: bu cevapta istemsiz tepkisini oynat (donma, kaçma, ağlama krizi, öfke); sonra İrade 3’e toparlanır.'
      : rank === 2
        ? 'SARSILMIŞ: bu turun anlatısında onu bir anla göster (bir cümle yeter); mizacıyla çelişen ağır hamlede zor KONTROL zarı iste.'
        : 'TEREDDÜT’e indi: bu turda bir duraksama, titreme ya da çatallanan sesle göster.';
    const entry = { playerId: p.id, name: p.name, willpower: wp, tier, sign: strainOf(p), ask };
    if (dropped) {
      entry.whisper = `Kademe düştü: whispers ile ${p.name} için 1–2 cümlelik iç ses yaz (from: "İÇ SES"; ikinci tekil, mizacına uygun, sırsız).`;
      whisperFor.push(p.id);
    }
    out.push(entry);
  }
  mem.pendingWhisper = whisperFor;
  return out;
}

/** Cevaptan sonra: iç ses istenen oyuncuya fısıltı gitmediyse GM'e not metni (yoksa null). Bekleyeni temizler. */
export function reviewWillpowerWhispers(state, reply) {
  const mem = memOf(state);
  const asked = mem.pendingWhisper;
  mem.pendingWhisper = [];
  if (!asked.length) return null;
  const got = new Set((Array.isArray(reply?.whispers) ? reply.whispers : []).map((w) => w?.playerId).filter(Boolean));
  const missing = asked.filter((pid) => !got.has(pid) && state.players?.[pid]);
  if (!missing.length) return null;
  const names = missing.map((pid) => state.players[pid].name || pid).join(', ');
  return `${names} iradesinde kademe düştü ama iç ses fısıltısı yazılmadı. Oyuncu sayının düştüğünü görüyor, karakterin içini görmüyor; bir sonraki cevapta whispers ile kısa bir iç ses yaz (from: "İÇ SES").`;
}
