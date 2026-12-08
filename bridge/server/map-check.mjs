// Kroki denetimi (v4.50): v4.49'dan beri duvar, bina, tam siper ve kapalı kapı yürünemez. GM krokiyi
// yanlışlıkla kapalı kutu çizerse ya da bir jetonu duvarın içine koyarsa oyuncular sıkışır ve bunu ancak
// biri yürümeye kalkınca fark ederiz. Köprü GM'in her kroki yamasından sonra bakar:
// - duvarın / tam siperin içine gömülü jetonu en yakın boş yere çeker (kesin hata),
// - hiçbir çıkışa ve kroki kenarına yolu olmayan oyuncuları, ulaşılamayan çıkışları, yolu olmayan devriye
//   duraklarını GM'e not olarak yazar (bilerek kurulmuş bir hücre olabilir; karar GM'in).
// Kapalı (kilitli dahil) kapılar açılabilir sayılır. Notlar yalnız GM'e gider.
import { freeSpotNear, isSolidProp, reachMap, tokenStuckIn } from '../../docs/items.js';
import { mapLevel, sameMapLevel } from '../../docs/map-height.js';
import { levelBlockingProps } from '../../docs/level-movement.js';

const MAX_PROBLEMS = 4;
const nameOf = (t) => String(t?.label || t?.id || '?').slice(0, 40);
const hasPos = (t) => t && Number.isFinite(Number(t.x)) && Number.isFinite(Number(t.y));
const pt = (o) => ({ x: Number(o.x), y: Number(o.y) });

/** Duvarın / tam siperin içine gömülü jetonları en yakın boş yere çeker; GM notlarını döndürür. */
export function unstickTokens(tm) {
  const notes = [];
  for (const t of Array.isArray(tm?.tokens) ? tm.tokens : []) {
    if (!hasPos(t)) continue;
    const props = levelBlockingProps(tm, mapLevel(t));
    const wall = tokenStuckIn(props, pt(t));
    if (!wall) continue;
    const spot = freeSpotNear(props, pt(t));
    if (!spot) continue;
    notes.push(`${nameOf(t)} jetonu "${nameOf(wall)}" içindeydi; köprü onu en yakın boş yere (${spot.x}, ${spot.y}) çekti. Jetonu duvarın dibine koy, içine değil.`);
    t.x = spot.x;
    t.y = spot.y;
  }
  return notes;
}

/** Kapalı alanda kalan oyuncular, ulaşılamayan çıkışlar, yolu olmayan devriye durakları (en fazla 4 not). */
export function mapReachProblems(tm) {
  if (tm?.roof) {
    return [tm.roof.stairs.ground, tm.roof.stairs.landing].flatMap((stair) => mapReachProblems({
      props: [...levelBlockingProps(tm, stair.level), { ...stair, id: 'stairs', kind: 'exit', label: 'Merdiven' }],
      tokens: (tm.tokens || []).filter((token) => sameMapLevel(tm, token, stair))
    })).slice(0, MAX_PROBLEMS);
  }
  const props = Array.isArray(tm?.props) ? tm.props : [];
  if (!props.some(isSolidProp)) return [];
  const tokens = (Array.isArray(tm?.tokens) ? tm.tokens : []).filter(hasPos);
  const players = tokens.filter((t) => t.side === 'player' && t.alive !== false);
  const exits = props.filter((p) => p?.kind === 'exit' && hasPos(p));
  const problems = [];

  // Oyuncuları vardıkları bölgeye göre grupla (aynı odadakiler tek not)
  const regions = [];
  for (const t of players) {
    let reg = regions.find((r) => r.map.has(pt(t)));
    if (!reg) {
      reg = { map: reachMap(props, pt(t)), names: [] };
      regions.push(reg);
    }
    reg.names.push(nameOf(t));
  }
  for (const reg of regions) {
    if (reg.map.edge || exits.some((e) => reg.map.has(pt(e)))) continue;
    problems.push(`${reg.names.join(', ')} kapalı bir alanda: hiçbir çıkışa ya da kroki kenarına yürüyerek yol yok (kapalı kapılar açılabilir sayıldı). Bilerek kurduğun bir hücre değilse duvara kapı ya da boşluk aç.`);
  }
  if (regions.length) {
    for (const e of exits) {
      if (!regions.some((r) => r.map.has(pt(e)))) problems.push(`"${nameOf(e)}" çıkışına hiçbir oyuncunun yürüyerek yolu yok; duvarlar onu kapatıyor.`);
    }
  }
  for (const t of tokens) {
    if (t.side !== 'enemy' || t.alive === false || !Array.isArray(t.patrol) || !t.patrol.length) continue;
    const map = reachMap(props, pt(t));
    t.patrol.forEach((stop, i) => {
      if (hasPos(stop) && !map.has(pt(stop))) problems.push(`${nameOf(t)} devriyesinin ${i + 1}. durağına (${stop.x}, ${stop.y}) yol yok; nöbetçi oraya varamaz, ulaşabildiği en yakın yerde durur.`);
    });
  }
  return problems.slice(0, MAX_PROBLEMS);
}

/**
 * GM'in kroki yamasından sonra çağrılır. Jeton çekme her zaman; yol denetimi yalnız kroki kurulduğunda,
 * nesneler ya da jetonlar değiştiğinde (her turun tokenMoves'unda aynı notu tekrarlamamak için).
 */
export function checkTacticalMap(tm, patch = {}) {
  if (!tm) return { fixed: [], problems: [] };
  const fixed = unstickTokens(tm);
  const layoutChanged = Boolean(patch.replace || patch.props || patch.tokens);
  return { fixed, problems: layoutChanged ? mapReachProblems(tm) : [] };
}
