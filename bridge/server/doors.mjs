// Kapılar (v4.46): krokideki `kind: "door"` nesnesi. Kapalı kapı görüşü ve geçişi keser (items.js).
// Oyuncu yanındaysa GM'e sormadan açar/kapatır; kilitliyse anahtarı varsa açar, yoksa kilidi kurcalar
// (pasif zar, tur başına kapı başına bir deneme; başarısızsa ses). Gıcırdayan kapı açılınca ses çıkarır.
// Nöbetçiler yollarındaki kapalı kapıyı açıp geçer ve açık bırakır (patrol.mjs › openDoorsOnPath).
import {
  DOOR_CREAK_NOISE_M, DOOR_FAIL_NOISE_M, DOOR_LOCK_DC, INTERACT_REACH_M, TACTICAL_M_PER_UNIT, closedDoorsAlong,
  distanceToTacticalTarget, doorClosed, exploreBlockReason, isDoor, playerTacticalPos, resolveCommittedMove
} from '../../docs/items.js';
import { sameMapLevel } from '../../docs/map-height.js';
import { makeNoise } from './noise.mjs';
import { pushSystemFeed } from './rules.mjs';
import { formatCheck, passiveCheck, runExploreChecks } from './triggers.mjs';

const EXPLORE_MAX_UNITS = 1e6;
const inside = (p, pt) => Math.abs(pt.x - Number(p.x)) < Number(p.w) / 2 && Math.abs(pt.y - Number(p.y)) < Number(p.h) / 2;

export function doorOf(tm, id) {
  return (Array.isArray(tm?.props) ? tm.props : []).find((p) => isDoor(p) && p.id === id) || null;
}

function keyHolder(player, door) {
  if (!door.key) return null;
  const want = String(door.key).toLocaleLowerCase('tr-TR');
  return (Array.isArray(player?.inventory) ? player.inventory : [])
    .find((it) => it && [it.id, it.name].some((v) => typeof v === 'string' && v.toLocaleLowerCase('tr-TR') === want)) || null;
}

function pushDoorEvent(state, ev) {
  if (!Array.isArray(state.doorEvents)) state.doorEvents = [];
  state.doorEvents.push({ ...ev, turn: state.turnNumber || 0 });
  if (state.doorEvents.length > 20) state.doorEvents.splice(0, state.doorEvents.length - 20);
}

/**
 * Oyuncu yanındaki kapıyı açar/kapatır ya da kilidini kurcalar. Sonuç: `{ ok, action, roll?, noise? }`
 * ya da `{ ok: false, error }`. Kapı açılınca gizlilik sahnesinde yeni görünen düşmanlara zar atılır.
 */
export function applyDoor(state, playerId, doorId) {
  const block = exploreBlockReason(state, playerId);
  if (block) return { ok: false, error: block.reason };
  const tm = state.tacticalMap;
  const door = doorOf(tm, doorId);
  if (!door) return { ok: false, error: 'Burada kapı yok.' };
  const player = state.players?.[playerId];
  const pos = playerTacticalPos(tm, playerId, Object.values(state.players || {}));
  const dist = pos ? distanceToTacticalTarget(tm, door.id, pos) : null;
  if (!player || dist === null) return { ok: false, error: 'Kapı krokide bulunamadı.' };
  const distM = dist * TACTICAL_M_PER_UNIT;
  if (distM > INTERACT_REACH_M) return { ok: false, error: `Önce kapıya yürü (~${Math.round(distM)} m uzaktasın, en fazla ${INTERACT_REACH_M} m).` };
  const name = player.name || player.id;
  const label = door.label || door.id;

  if (door.open) {
    const blocker = (tm.tokens || []).find((t) => t && t.alive !== false && t.id !== playerId &&
      sameMapLevel(tm, t, door) && inside(door, { x: Number(t.x), y: Number(t.y) }));
    if (blocker) return { ok: false, error: `Kapı aralığında ${blocker.label || 'biri'} var; kapanmaz.` };
    delete door.open;
    pushSystemFeed(state, '🚪 KAPI', `${name} kapattı: ${label}.`);
    pushDoorEvent(state, { id: door.id, label, action: 'close', playerId, name });
    return { ok: true, action: 'close' };
  }

  const out = { ok: true, action: 'open' };
  if (door.locked) {
    const key = keyHolder(player, door);
    if (key) {
      out.action = 'unlock';
      pushSystemFeed(state, '🔑 KAPI', `${name} ${key.name || key.id} ile kilidi açtı: ${label}.`);
    } else {
      const turn = state.turnNumber || 0;
      if (!state.doorPicks || state.doorPicks.turn !== turn) state.doorPicks = { turn, tried: [] };
      const tryKey = `${playerId}:${door.id}`;
      if (state.doorPicks.tried.includes(tryKey)) return { ok: false, error: 'Bu kilidi bu tur zaten denedin; başka bir yol bul ya da sıradaki turu bekle.' };
      state.doorPicks.tried.push(tryKey);
      const c = passiveCheck(player, door.lockStat || 'agi', door.lockDc || DOOR_LOCK_DC);
      out.roll = c;
      out.action = c.success ? 'pick' : 'pick_failed';
      pushSystemFeed(state, '🔒 KİLİT', `${name} kilidi kurcalıyor (${label}): ${formatCheck(c)}${c.success ? ' — kilit açıldı.' : ' — kilit direndi, ses çıktı!'}`);
      pushDoorEvent(state, { id: door.id, label, action: out.action, playerId, name, roll: c });
      if (!c.success) {
        makeNoise(state, { x: Number(door.x), y: Number(door.y), rM: DOOR_FAIL_NOISE_M, label: `${label}: kilit tıkırdadı.`, by: playerId, kind: 'door' });
        out.noise = DOOR_FAIL_NOISE_M;
        return out;
      }
    }
    delete door.locked;
  }
  door.open = true;
  if (out.action === 'open') pushSystemFeed(state, '🚪 KAPI', `${name} açtı: ${label}.`);
  if (out.action !== 'pick') pushDoorEvent(state, { id: door.id, label, action: out.action, playerId, name });
  if (door.creaky) {
    makeNoise(state, { x: Number(door.x), y: Number(door.y), rM: DOOR_CREAK_NOISE_M, label: `${label} gıcırdadı.`, by: playerId, kind: 'door' });
    out.noise = DOOR_CREAK_NOISE_M;
  }
  // Açılan kapının ardındaki düşman artık görebilir: gizlilik sahnesinde yerinde zar
  if (tm.stealth && pos) {
    const checks = runExploreChecks(state, playerId, pos, pos).checks;
    if (checks.length) out.checks = checks;
  }
  return out;
}

/**
 * Nöbetçinin bu turdaki yolu (from → hedef, bütçeyle kırpılmış) kapalı kapılardan geçiyorsa onları açar
 * (kilitliyse de: anahtarı onda). v4.49: yol kapılar açıkmış gibi bulunur (duvarın etrafından dolaşmak
 * yerine kapıdan geçer); yalnız bu yolun değdiği kapılar açılır. Açılanların adları döner; kapı açık kalır.
 */
export function openDoorsOnPath(tm, from, to, budgetM = EXPLORE_MAX_UNITS * TACTICAL_M_PER_UNIT) {
  const props = Array.isArray(tm?.props) ? tm.props : [];
  if (!props.some(doorClosed)) return [];
  const ghost = props.map((p) => (doorClosed(p) ? { ...p, open: true } : p));
  const res = resolveCommittedMove({ from, to, budgetM, props: ghost });
  if (!res) return [];
  const pts = Array.isArray(res.path) && res.path.length > 1 ? res.path : [from, { x: res.x, y: res.y }];
  const opened = [];
  for (let k = 1; k < pts.length; k++) {
    for (const { prop } of closedDoorsAlong(props, pts[k - 1], pts[k])) {
      if (!doorClosed(prop)) continue;
      prop.open = true;
      delete prop.locked;
      opened.push(prop.label || prop.id);
    }
  }
  return opened;
}
