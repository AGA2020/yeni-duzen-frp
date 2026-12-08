// Anlık saha krokisi (tacticalMapPatch) & çatışma inisiyatifi
// (bridge/gm-bridge.mjs'ten bölündü; giriş noktası ve zamanlayıcılar gm-bridge.mjs'te)
import { EXPLORE_MAX_M, STAT_KEYS, STAT_MAX, exploreBudgetM, exploreRemainingM, TACTICAL_M_PER_UNIT, autoPlayerSpot, cleanMoveIntent, cleanTokenInspect, exploreBlockReason, isLegacyStats, moveBudgetM, playerTacticalPos, segmentWalkable, statModOf, statModifier, tacticalHazardsOnPoints } from '../../docs/items.js';
import { rollDie } from './rules.mjs';
import { enemyProfile, enemyProfileForLabel, TRACKER_HOUND } from '../../docs/enemy-profiles.js';
import { refreshFog } from './fog.mjs';
import { validTacticalAsset } from '../../docs/tactical-assets.js';
import { mapKitFootprint, mapKitPiece } from '../../docs/map-kit.js';
import { combatCoverNear, keptDirectStep, matchesTacticalMovementScope } from '../../docs/map-movement.js';
import { insideRoof, levelPoint, mapLevel, mapPropsAtLevel, normalizeMapRoof, sameMapLevel } from '../../docs/map-height.js';
import { levelBlockingProps, resolveTacticalMove } from '../../docs/level-movement.js';
import { runExploreChecks } from './triggers.mjs';
import { trackedAllies } from './ally-idle.mjs';

export function defaultOpeningTacticalMap() {
  return {
    title: '3. Bulvar Kontrol Noktası — Anlık Saha Krokisi',
    scaleLabel: '1 kare ≈ 5m',
    environment: 'street',
    backdropUrl: 'assets/battlemap_3rd_avenue.jpg',
    props: [
      { id: 'road', label: '3. Bulvar Asfaltı', kind: 'road', x: 50, y: 46.5, w: 98, h: 27, desc: 'Yağmur altında ıslak ana cadde.' },
      { id: 'van', label: 'Direniş Minibüsü', kind: 'vehicle', cover: 'half', x: 21, y: 52.5, w: 17.5, h: 8.2, desc: 'Paslı bakım minibüsü · Yarım siper.' },
      { id: 'bus', label: 'Devrik Otobüs', kind: 'cover', cover: 'half', x: 49, y: 30.2, w: 24.5, h: 9.2, desc: 'Yol kenarındaki paslı otobüs enkazı · Yarım siper.' },
      { id: 'barricade', label: 'Beton Barikat', kind: 'cover', cover: 'full', x: 74, y: 46, w: 7.2, h: 27.5, desc: 'Asayiş kontrol barikatı · Tam siper.' },
      { id: 'alley', label: 'Karanlık Ara Sokak', kind: 'exit', x: 24.5, y: 12.5, w: 11, h: 22, desc: 'Kuzey yönüne sessiz kaçış geçidi.' }
    ],
    zones: [
      { id: 'drone_scan', label: 'Dron Tarama Işığı', kind: 'danger', x: 52, y: 49, r: 10.5, desc: 'Kırmızı lazer tarama alanı — içine girenler fark edilir.' }
    ],
    tokens: [
      {
        id: 'marek',
        label: 'Marek',
        side: 'npc',
        portrait: 'assets/npc_marek.jpg',
        x: 27.5,
        y: 52.5,
        note: 'Direksiyonda, motor rölantide.',
        inspect: {
          role: 'Direniş Kuryesi & Sürücü',
          weapon: 'Kısa Namlu Tabanca (torpidoda)',
          traits: ['Sektör 04 Yollarını Ezbere Bilir', 'Soğukkanlı Sürücü']
        }
      },
      {
        id: 'pk_guard',
        label: 'Asayiş Devriyesi',
        side: 'enemy',
        icon: 'guard',
        cover: 'full',
        x: 82.5,
        y: 44,
        facing: 180,
        cone: 20,
        note: 'Barikat arkasında geçişleri denetliyor.',
        inspect: {
          role: 'Asayiş Piyadesi',
          threat: 'medium',
          armor: 1,
          weapon: 'Darbe Tüfeği & Şok Copu',
          traits: ['Kask Telsizi', 'Beton Barikat Arkası'],
          hiddenWeakness: true
        }
      },
      {
        id: 'pk_drone',
        label: 'Tarama Dronu',
        side: 'enemy',
        icon: 'drone',
        x: 61.5,
        y: 49,
        facing: 195,
        cone: 18,
        note: 'Alçaktan süzülerek araçları tarıyor.',
        inspect: {
          role: 'Otonom Keşif Dronu',
          threat: 'medium',
          armor: 0,
          weapon: 'Lazer Tarayıcı & Şok Atıcı',
          traits: ['Havada Asılı', 'Kırmızı Lazer Tarama'],
          weaknesses: ['EMP / Sinyal Bozucu']
        }
      }
    ]
  };
}

export function clampCoord(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n * 10) / 10));
}

export function applyTacticalMapPatch(state, patch) {
  if (!patch || typeof patch !== 'object') return;
  if (patch.clear === true) {
    state.tacticalMap = null;
    return;
  }
  const base = (!patch.replace && state.tacticalMap && typeof state.tacticalMap === 'object')
    ? {
        title: state.tacticalMap.title || 'Anlık Saha Krokisi',
        scaleLabel: state.tacticalMap.scaleLabel || '1 kare ≈ 5m',
        environment: state.tacticalMap.environment || 'street',
        backdropUrl: state.tacticalMap.backdropUrl || undefined,
        ...(state.tacticalMap.roof ? { roof: state.tacticalMap.roof } : {}),
        ...(['flat', 'kit'].includes(state.tacticalMap.visualStyle) ? { visualStyle: state.tacticalMap.visualStyle } : {}),
        ...(state.tacticalMap.explore === false ? { explore: false } : {}),
        ...(state.tacticalMap.exploreNote ? { exploreNote: state.tacticalMap.exploreNote } : {}),
        ...(state.tacticalMap.stealth ? { stealth: true } : {}),
        ...(state.tacticalMap.exploreBudgetM != null ? { exploreBudgetM: state.tacticalMap.exploreBudgetM } : {}),
        ...(state.tacticalMap.fog ? { fog: true } : {}),
        ...(state.tacticalMap.visionM ? { visionM: state.tacticalMap.visionM } : {}),
        ...(state.tacticalMap.fogSeen ? { fogSeen: { ...state.tacticalMap.fogSeen } } : {}),
        ...(Array.isArray(state.tacticalMap.interactables) ? { interactables: state.tacticalMap.interactables.map((i) => ({ ...i })) } : {}),
        props: Array.isArray(state.tacticalMap.props) ? state.tacticalMap.props.map((p) => ({ ...p })) : [],
        zones: Array.isArray(state.tacticalMap.zones) ? state.tacticalMap.zones.map((z) => ({ ...z })) : [],
        tokens: Array.isArray(state.tacticalMap.tokens) ? state.tacticalMap.tokens.map((t) => ({ ...t })) : []
      }
    : {
        title: String(patch.title || state.scene?.title || 'Anlık Saha Krokisi').slice(0, 96),
        scaleLabel: String(patch.scaleLabel || '1 kare ≈ 5m').slice(0, 32),
        environment: String(patch.environment || 'street').slice(0, 24),
        backdropUrl: undefined,
        props: [],
        zones: [],
        tokens: []
      };

  if (typeof patch.title === 'string' && patch.title.trim()) base.title = patch.title.trim().slice(0, 96);
  if (typeof patch.scaleLabel === 'string' && patch.scaleLabel.trim()) base.scaleLabel = patch.scaleLabel.trim().slice(0, 32);
  if (typeof patch.environment === 'string' && patch.environment.trim()) base.environment = patch.environment.trim().slice(0, 24);
  if (patch.roof === null && base.roof) {
    delete base.roof;
    base.props = base.props.filter((prop) => mapLevel(prop) === 0);
    base.zones = base.zones.filter((zone) => mapLevel(zone) === 0);
    for (const token of base.tokens) {
      delete token.level;
      delete token.modelStairPath;
    }
  } else {
    const roof = normalizeMapRoof(patch.roof);
    if (roof) base.roof = roof;
  }
  if (['flat', 'kit'].includes(patch.visualStyle)) base.visualStyle = patch.visualStyle;
  else if (patch.visualStyle === 'auto' || patch.visualStyle === 'relief') delete base.visualStyle;
  // v4.37: GM serbest gezmeyi kapatabilir (hareketli araç, ara sahne, esaret): explore: false + exploreNote
  if (patch.explore === false) {
    base.explore = false;
    if (typeof patch.exploreNote === 'string' && patch.exploreNote.trim()) base.exploreNote = patch.exploreNote.trim().slice(0, 120);
  } else if (patch.explore === true) {
    delete base.explore;
    delete base.exploreNote;
  }
  // v4.38: gizlilik sahnesi — tehlike alanına/düşman görüşüne giren oyuncuya köprü pasif ÇEVİKLİK zarı atar
  if (patch.stealth === true) base.stealth = true;
  else if (patch.stealth === false) delete base.stealth;
  // v4.59: tur başına yürüme bütçesi: sayı (5–200 m), false = hep sınırsız, null = otomatik (gergin sahnede 20 m)
  if (patch.exploreBudgetM === null) delete base.exploreBudgetM;
  else if (patch.exploreBudgetM === false) base.exploreBudgetM = false;
  else if (Number.isFinite(Number(patch.exploreBudgetM)) && Number(patch.exploreBudgetM) > 0) base.exploreBudgetM = Math.round(clampCoord(patch.exploreBudgetM, 5, 200, 20));
  // v4.42: savaş sisi — ekip yalnız görüş menzilindeki (visionM, 4–50 m) ve görüş hattındaki düşmanları görür
  if (patch.fog === true) base.fog = true;
  else if (patch.fog === false) delete base.fog;
  if (patch.visionM === null) delete base.visionM;
  else if (Number.isFinite(Number(patch.visionM)) && Number(patch.visionM) > 0) base.visionM = clampCoord(patch.visionM, 4, 50, 15);
  if (patch.backdropUrl === null || patch.backdropUrl === '') {
    delete base.backdropUrl;
  } else if (typeof patch.backdropUrl === 'string' && patch.backdropUrl.trim()) {
    base.backdropUrl = patch.backdropUrl.trim().slice(0, 220);
  }

  const upsertById = (arr, item, normalize) => {
    if (!item || typeof item !== 'object' || !item.id) return;
    const id = String(item.id).slice(0, 48);
    const idx = arr.findIndex((x) => x.id === id);
    const prev = idx >= 0 ? arr[idx] : null;
    const clean = normalize(item, prev);
    if (!clean) return;
    if (idx >= 0) arr[idx] = { ...prev, ...clean };
    else arr.push(clean);
  };

  if (Array.isArray(patch.props)) {
    for (const p of patch.props) {
      upsertById(base.props, p, (it, prev) => {
        const kitId = mapKitPiece(it.kitPiece) ? it.kitPiece : prev?.kitPiece;
        const piece = mapKitPiece(kitId);
        if (piece) {
          const out = {
            id: String(it.id).slice(0, 48),
            kitPiece: kitId,
            label: String(it.label || prev?.label || piece.label).slice(0, 48),
            kind: piece.kind,
            cover: piece.cover,
            x: clampCoord(it.x ?? prev?.x, 2, 98, 50),
            y: clampCoord(it.y ?? prev?.y, 4, 62, 33),
            ...(base.roof ? { level: mapLevel({ level: it.level ?? prev?.level }) } : {}),
            ...mapKitFootprint(kitId, it.rotation ?? prev?.rotation),
            ...(it.desc !== undefined ? { desc: it.desc ? String(it.desc).slice(0, 220) : undefined } : {})
          };
          if (piece.kind === 'door') Object.assign(out, normalizeDoor(it, prev));
          return out;
        }
        if (it.kitPiece !== undefined && !prev && !it.kind) return null;
        const asset = it.visualAsset === null ? undefined
          : validTacticalAsset(it.visualAsset) ? it.visualAsset
          : prev?.visualAsset;
        if (prev && Object.keys(it).every(k => ['id', 'visualAsset', 'level'].includes(k))) {
          return {
            ...(Object.hasOwn(it, 'visualAsset') ? { visualAsset: asset } : {}),
            ...(base.roof && it.level !== undefined ? { level: mapLevel(it) } : {})
          };
        }
        const kind = String(it.kind || prev?.kind || 'cover').slice(0, 20);
        const out = {
          id: String(it.id).slice(0, 48),
          label: String(it.label || it.id).slice(0, 48),
          kind,
          ...(asset ? { visualAsset: asset } : Object.hasOwn(it, 'visualAsset') ? { visualAsset: undefined } : {}),
          cover: it.cover || undefined,
          sight: ['full', 'half', 'none'].includes(it.sight) ? it.sight : undefined,
          x: clampCoord(it.x, 2, 98, 50),
          y: clampCoord(it.y, 4, 62, 33),
          ...(base.roof ? { level: mapLevel({ level: it.level ?? prev?.level }) } : {}),
          // v4.46: kapı ince olabilir (duvardaki boşluk)
          w: clampCoord(it.w, kind === 'door' ? 1 : 4, 96, kind === 'door' ? 2 : 14),
          h: clampCoord(it.h, kind === 'door' ? 1 : 4, 58, kind === 'door' ? 8 : 10),
          desc: it.desc ? String(it.desc).slice(0, 220) : undefined
        };
        if (kind === 'door') Object.assign(out, normalizeDoor(it, prev));
        return out;
      });
    }
  }
  if (Array.isArray(patch.propsRemove)) {
    const rm = new Set(patch.propsRemove.map(String));
    base.props = base.props.filter((p) => !rm.has(p.id));
  }

  if (Array.isArray(patch.zones)) {
    for (const z of patch.zones) {
      upsertById(base.zones, z, (it, prev) => {
        const out = {
          id: String(it.id).slice(0, 48),
          label: String(it.label || it.id).slice(0, 48),
          kind: String(it.kind || 'danger').slice(0, 20),
          x: clampCoord(it.x, 4, 96, 50),
          y: clampCoord(it.y, 4, 62, 33),
          ...(base.roof ? { level: mapLevel({ level: it.level ?? prev?.level }) } : {}),
          r: clampCoord(it.r, 4, 34, 12),
          desc: it.desc ? String(it.desc).slice(0, 220) : undefined
        };
        // v4.38 gizlilik: alanın fark etme zorluğu ve "bu alan kimseyi fark etmez" bayrağı
        const dc = Number.isFinite(Number(it.dc)) ? clampCoord(it.dc, 5, 30, 12) : prev?.dc;
        if (dc !== undefined) out.dc = dc;
        const detect = typeof it.detect === 'boolean' ? it.detect : prev?.detect;
        if (detect !== undefined) out.detect = detect;
        return out;
      });
    }
  }
  if (Array.isArray(patch.zonesRemove)) {
    const rm = new Set(patch.zonesRemove.map(String));
    base.zones = base.zones.filter((z) => !rm.has(z.id));
  }

  if (Array.isArray(patch.tokens)) {
    for (const t of patch.tokens) {
      upsertById(base.tokens, t, (it, prev) => {
        const profile = enemyProfile(prev?.profile) || enemyProfile(it.profile)
          || ((it.side || prev?.side) === 'enemy' ? enemyProfileForLabel(it.label) : undefined);
        const mergedInspect = cleanTokenInspect(it.inspect, prev?.inspect || profile?.inspect);
        const out = {
          id: String(it.id).slice(0, 48),
          label: profile?.name || String(it.label || prev?.label || it.id).slice(0, 40),
          side: ['player', 'ally', 'npc', 'enemy'].includes(it.side) ? it.side : (prev?.side || (profile ? 'enemy' : 'npc')),
          ...(profile ? { profile: profile.id } : {}),
          x: it.x !== undefined ? clampCoord(it.x, 4, 96, prev?.x ?? 50) : (prev?.x ?? 50),
          y: it.y !== undefined ? clampCoord(it.y, 5, 61, prev?.y ?? 33) : (prev?.y ?? 33),
          ...(base.roof ? { level: mapLevel({ level: it.level ?? prev?.level }) } : {}),
          facing: Number.isFinite(Number(it.facing)) ? Number(it.facing) : prev?.facing,
          cone: Number.isFinite(Number(it.cone)) ? clampCoord(it.cone, 6, 40, 18) : prev?.cone,
          portrait: it.portrait ? String(it.portrait).slice(0, 220) : prev?.portrait,
          icon: profile?.icon || (it.icon ? String(it.icon).slice(0, 20) : prev?.icon),
          note: it.note ? String(it.note).slice(0, 200) : prev?.note
        };
        if (it.cover && ['open', 'half', 'full'].includes(it.cover)) out.cover = it.cover;
        else if (prev?.cover) out.cover = prev.cover;
        if (Number.isFinite(Number(it.hp))) out.hp = Math.max(0, Math.round(Number(it.hp)));
        else if (prev?.hp !== undefined) out.hp = prev.hp;
        if (Number.isFinite(Number(it.maxHp))) out.maxHp = Math.max(1, Math.round(Number(it.maxHp)));
        else if (prev?.maxHp !== undefined) out.maxHp = prev.maxHp;
        if (typeof it.alive === 'boolean') out.alive = it.alive;
        else if (prev?.alive !== undefined) out.alive = prev.alive;
        if (typeof it.combatant === 'boolean') out.combatant = it.combatant;
        else if (prev?.combatant !== undefined) out.combatant = prev.combatant;
        if (Number.isInteger(it.ctrl) && it.ctrl >= 0 && it.ctrl <= STAT_MAX) out.ctrl = it.ctrl;
        else if (prev?.ctrl !== undefined) out.ctrl = prev.ctrl;
        if (typeof it.status === 'string' && it.status.trim()) out.status = it.status.trim().slice(0, 48);
        else if (prev?.status) out.status = prev.status;
        if (mergedInspect) out.inspect = mergedInspect;
        // v4.38 gizlilik: düşmanın fark etme zorluğu ve "bu birim kimseyi fark etmez" bayrağı
        if (Number.isFinite(Number(it.detectDc))) out.detectDc = clampCoord(it.detectDc, 5, 30, 12);
        else if (prev?.detectDc !== undefined) out.detectDc = prev.detectDc;
        if (typeof it.detect === 'boolean') out.detect = it.detect;
        else if (prev?.detect !== undefined) out.detect = prev.detect;
        // v4.41 devriye: yeni rota baştan başlar ve şüpheyi siler; null/[] rotayı kaldırır; alert: false şüpheyi siler
        if (Array.isArray(it.patrol) || it.patrol === null) {
          const route = normalizePatrol(it.patrol);
          out.patrol = route.length ? route : undefined;
          out.patrolNext = route.length ? 0 : undefined;
          out.alert = undefined;
          out.post = undefined;
        }
        if (it.alert === false) out.alert = undefined;
        // v4.45: GM jetonu elle konumladıysa aramadan dönülecek eski yer unutulur
        if (it.x !== undefined || it.y !== undefined) out.post = undefined;
        if (it.x !== undefined || it.y !== undefined || it.level !== undefined) out.modelStairPath = undefined;
        // v4.42: hidden: true jeton her sahnede sis kuralına tabidir (pusucu, keskin nişancı); false kaldırır
        if (it.hidden === true) out.hidden = true;
        else if (it.hidden === false) out.hidden = undefined;
        return out;
      });
    }
  }

  if (patch.tokenMoves && typeof patch.tokenMoves === 'object') {
    for (const [tid, dest] of Object.entries(patch.tokenMoves)) {
      if (!dest) continue;
      const x = Array.isArray(dest) ? dest[0] : dest.x;
      const y = Array.isArray(dest) ? dest[1] : dest.y;
      if (!Number.isFinite(Number(x)) || !Number.isFinite(Number(y))) continue;
      const existing = base.tokens.find((t) => t.id === tid);
      const requestedLevel = Array.isArray(dest) ? dest[2] : dest.level;
      const level = mapLevel({ level: requestedLevel ?? existing?.level });
      if (base.roof && level === 1 && !insideRoof(base.roof, { x: Number(x), y: Number(y) })) continue;
      if (existing) {
        existing.x = clampCoord(x, 4, 96, existing.x);
        existing.y = clampCoord(y, 5, 61, existing.y);
        if (base.roof) existing.level = level;
        delete existing.modelStairPath;
        delete existing.post;
        if (!Array.isArray(dest) && dest.note) existing.note = String(dest.note).slice(0, 200);
        if (!Array.isArray(dest) && Number.isFinite(Number(dest.facing))) existing.facing = Number(dest.facing);
        if (!Array.isArray(dest) && dest.inspect) {
          const merged = cleanTokenInspect(dest.inspect, existing.inspect);
          if (merged) existing.inspect = merged;
        }
      } else {
        const player = state.players?.[tid];
        const nextTok = {
          id: tid,
          label: player?.name || (!Array.isArray(dest) && dest.label) || tid,
          side: player ? 'player' : ((!Array.isArray(dest) && dest.side) || 'npc'),
          x: clampCoord(x, 4, 96, 50),
          y: clampCoord(y, 5, 61, 33),
          ...(base.roof ? { level } : {}),
          note: !Array.isArray(dest) && dest.note ? String(dest.note).slice(0, 200) : undefined
        };
        if (!Array.isArray(dest) && dest.inspect) {
          const merged = cleanTokenInspect(dest.inspect);
          if (merged) nextTok.inspect = merged;
        }
        base.tokens.push(nextTok);
      }
    }
  }

  if (Array.isArray(patch.tokensRemove)) {
    const rm = new Set(patch.tokensRemove.map(String));
    base.tokens = base.tokens.filter((t) => !rm.has(t.id));
  }

  if (base.roof) {
    for (const token of base.tokens) {
      if (mapLevel(token) === 1 && !insideRoof(base.roof, token)) Object.assign(token, base.roof.stairs.landing);
    }
  }
  state.tacticalMap = base;
}

// ================= COMMITTED MOVEMENT (v4.36 — BG3-style combat move) =================
// Konumu olmayan canlı oyuncuları otomatik yerlerine sabitler: biri hareket edince kalanların
// otomatik sırası kaymasın (ekranda kimse kendiliğinden zıplamasın).
export function freezeAutoPlacedPlayers(state) {
  const tm = state.tacticalMap;
  if (!tm || typeof tm !== 'object') return;
  if (!Array.isArray(tm.tokens)) tm.tokens = [];
  const placed = new Set(tm.tokens.map((t) => t?.id));
  const unplaced = Object.values(state.players || {}).filter((p) => p && p.alive !== false && !placed.has(p.id));
  unplaced.forEach((p, idx) => {
    const spot = autoPlayerSpot(mapPropsAtLevel(tm), idx);
    tm.tokens.push({ id: p.id, label: String(p.name || p.id).slice(0, 40), side: 'player', x: spot.x, y: spot.y });
  });
}

/**
 * Çatışmada oyuncunun hareket okunu taahhütlü harekete çevirir: menzile (moveBudgetM) kırpar,
 * siper/engel kutusunun içine düşeni dibine iter ve jetonu HEMEN taşır. GM bunu olmuş bir olgu
 * olarak alır (`actions[].move`); yalnız gerekçeyle `tacticalMapPatch.tokenMoves` ile geri alabilir.
 * Çatışma yoksa, kroki yoksa veya oyuncu hareket edemiyorsa null döner (eski moveIntent davranışı).
 */
export function commitCombatMove(state, playerId, rawIntent) {
  const tm = state?.tacticalMap;
  const player = state?.players?.[playerId];
  if (!state?.combat?.active || !tm || typeof tm !== 'object' || !player || player.afk) return null;
  const intent = cleanMoveIntent(rawIntent);
  const budgetM = moveBudgetM(player);
  if (!intent || budgetM <= 0) return null;
  const from = playerTacticalPos(tm, playerId, Object.values(state.players || {}));
  if (!from) return null;
  const res = resolveTacticalMove({ tm, from, to: intent, budgetM });
  if (!res || res.distanceM < 0.5) return null;
  if (tm.roof && (tm.tokens || []).some((token) => token && token.id !== playerId && token.alive !== false &&
      sameMapLevel(tm, token, res) && Math.hypot(token.x - res.x, token.y - res.y) < 1.4)) return null;
  freezeAutoPlacedPlayers(state);
  const tok = tm.tokens.find((t) => t.id === playerId);
  if (!tok) return null;
  tok.x = res.x;
  tok.y = res.y;
  if (tm.roof) tok.level = res.level;
  if (res.stairs) tok.modelStairPath = res.path;
  else delete tok.modelStairPath;
  const move = {
    committed: true,
    from: levelPoint(tm, { ...from, x: Math.round(from.x * 10) / 10, y: Math.round(from.y * 10) / 10 }),
    to: levelPoint(tm, res),
    distanceM: res.distanceM,
    budgetM: res.budgetM,
    clamped: res.clamped
  };
  if (res.stairs) move.stairs = true;
  if (res.blockedBy) move.blockedBy = res.blockedBy;
  const coverNear = res.coverNear || combatCoverNear(tm, res);
  if (coverNear) move.coverNear = coverNear;
  if (res.label) move.label = res.label;
  if (Array.isArray(res.path)) move.via = res.path.slice(1, -1);
  return move;
}

/** v4.60: jetonlar arası en az uzaklık (kroki birimi; 3 ≈ 1,5 m). */
export const TOKEN_SPACING_U = 3;

/**
 * Yürüyüşün bittiği nokta başka bir ekip/NPC jetonunun üstündeyse geri çekilip ya da yanına kayarak boş yer bulur.
 * Düşman jetonları sayılmaz (sisteki düşmanın yeri ele verilmesin; düşmanla çakışma GM'in işi). Boş yer yoksa nokta aynen kalır.
 */
export function settleBesideOthers(tm, playerId, end, from) {
  const others = (Array.isArray(tm?.tokens) ? tm.tokens : []).filter((t) => t && t.id !== playerId && t.side !== 'enemy'
    && t.alive !== false && sameMapLevel(tm, t, end) && Number.isFinite(Number(t.x)) && Number.isFinite(Number(t.y)));
  const clear = (p) => others.every((t) => Math.hypot(Number(t.x) - p.x, Number(t.y) - p.y) >= TOKEN_SPACING_U);
  if (clear(end)) return end;
  const dx = from.x - end.x;
  const dy = from.y - end.y;
  const len = Math.hypot(dx, dy);
  const ux = len > 0 ? dx / len : -1;
  const uy = len > 0 ? dy / len : 0;
  const cands = [];
  for (const d of [1, 1.5, 2]) {
    if (TOKEN_SPACING_U * d <= len + 0.01) cands.push({ x: end.x + ux * TOKEN_SPACING_U * d, y: end.y + uy * TOKEN_SPACING_U * d });
  }
  for (const r of [TOKEN_SPACING_U, TOKEN_SPACING_U * 1.6]) {
    for (const deg of [90, -90, 45, -45, 135, -135, 180]) {
      const a = (deg * Math.PI) / 180;
      cands.push({ x: end.x + (ux * Math.cos(a) - uy * Math.sin(a)) * r, y: end.y + (ux * Math.sin(a) + uy * Math.cos(a)) * r });
    }
  }
  const round = (v) => Math.round(v * 10) / 10;
  for (const c of cands) {
    const p = { x: round(c.x), y: round(c.y) };
    if (p.x < 2 || p.x > 98 || p.y < 2 || p.y > 64) continue;
    if (tm?.roof && mapLevel(end) === 1 && !insideRoof(tm.roof, p)) continue;
    if (!clear(p) || !segmentWalkable(levelBlockingProps(tm, mapLevel(end)), end, p)) continue;
    return levelPoint(tm, p, mapLevel(end));
  }
  return end;
}

// ================= EXPLORATION MOVE (v4.37 — çatışma dışında serbest gezme) =================
/**
 * Çatışma dışında oyuncuyu krokide hemen yürütür. Siper/engel içine bırakılan nokta dibine iner.
 * Bu turdaki hareketler `state.exploreMoves` içinde oyuncu başına birleşir (ilk `from`, son `to`,
 * toplam mesafe, yolda/varışta girilen tehlike alanları ve görüş konileri); GM bunları tur paketinde görür.
 * Sonuç `{ ok, move }` ya da `{ ok: false, error }`.
 */
export function applyExploreMove(state, playerId, rawTarget) {
  if (rawTarget?.step && !matchesTacticalMovementScope(state, rawTarget.step)) {
    return { ok: false, error: 'Kroki veya tur değişti; yürüyüş durdu.' };
  }
  const block = exploreBlockReason(state, playerId);
  if (block) return { ok: false, error: block.reason };
  const tm = state.tacticalMap;
  const player = state.players[playerId];
  const target = cleanMoveIntent(rawTarget);
  if (!target) return { ok: false, error: 'Geçersiz hedef nokta.' };
  const from = playerTacticalPos(tm, playerId, Object.values(state.players || {}));
  if (!from) return { ok: false, error: 'Krokide konumun bulunamadı.' };
  // v4.59: gergin sahnede tur başına yürüme bütçesi
  const remainingM = exploreRemainingM(state, playerId);
  if (remainingM != null && remainingM < 0.5) {
    return { ok: false, error: `Bu tur yürüme hakkın bitti (${exploreBudgetM(state)} m). Hamleni yaz; sonraki turda yeniden yürüyebilirsin.` };
  }
  const res = resolveTacticalMove({ tm, from, to: target, budgetM: remainingM ?? EXPLORE_MAX_M });
  if (!res) return { ok: false, error: 'Geçersiz hedef nokta.' };
  if (res.distanceM < 0.5 || (rawTarget.step && !keptDirectStep(from, target, res))) return { ok: true, move: null };
  freezeAutoPlacedPlayers(state);
  const tok = tm.tokens.find((t) => t.id === playerId);
  if (!tok) return { ok: false, error: 'Krokide konumun bulunamadı.' };
  // v4.42: yürümeden önce görülenleri de hatırla (görüşten çıkanın son yeri kalsın)
  refreshFog(state);
  // v4.38: gizlilik zarı ve bölge tetikleyicileri yol boyunca; fark edilen oyuncu o noktada durur
  const run = runExploreChecks(state, playerId, from, res);
  const end = run.stopAt || levelPoint(tm, res);
  // v4.49: fark edilip durduysa mesafe yol boyunca durduğu yere kadar
  let walkedM = 0;
  run.walked.reduce((a, b) => {
    walkedM += sameMapLevel(tm, a, b) ? Math.hypot(b.x - a.x, b.y - a.y) * TACTICAL_M_PER_UNIT : tm.roof.stairs.costM;
    return b;
  }, from);
  const stepM = run.stopAt ? Math.round(walkedM * 10) / 10 : res.distanceM;
  // v4.60: dolu noktaya yürüyen (ekip arkadaşı/NPC'nin üstü) yanına bırakılır — jetonlar üst üste binmez
  const settled = settleBesideOthers(tm, playerId, end, from);
  tok.x = settled.x;
  tok.y = settled.y;
  if (tm.roof) tok.level = mapLevel(settled);
  if (!sameMapLevel(tm, from, settled)) {
    // Yalnız yürünmüş rota: bir gizlilik kontrolü hareketi yarıda kesebilir.
    const path = run.stopAt ? [from, ...run.walked] : res.path;
    tok.modelStairPath = [...path.slice(0, -1), levelPoint(tm, settled)];
  } else delete tok.modelStairPath;
  // Yol boyunca girilen tehlike alanları ve görüş konileri (hızlı koşu da yoldakinden geçer)
  const { zones, watchers } = tacticalHazardsOnPoints(tm, run.walked);
  const turn = state.turnNumber || 0;
  if (!Array.isArray(state.exploreMoves)) state.exploreMoves = [];
  let entry = state.exploreMoves.find((m) => m.playerId === playerId && m.turn === turn);
  if (!entry) {
    entry = {
      playerId,
      name: String(player.name || playerId).slice(0, 48),
      turn,
      from: levelPoint(tm, { ...from, x: Math.round(from.x * 10) / 10, y: Math.round(from.y * 10) / 10 }),
      to: null,
      distanceM: 0,
      steps: 0
    };
    state.exploreMoves.push(entry);
    if (state.exploreMoves.length > 12) state.exploreMoves.splice(0, state.exploreMoves.length - 12);
  }
  entry.to = levelPoint(tm, settled);
  if (tm.tokens.some((t) => t?.profile === TRACKER_HOUND && t.side === 'enemy' && t.alive !== false)) {
    const points = [...(entry.trail || [entry.from]), ...run.walked];
    if (points.at(-1)?.x !== settled.x || points.at(-1)?.y !== settled.y) points.push(entry.to);
    entry.trail = points.slice(-32);
  }
  entry.distanceM = Math.round((entry.distanceM + stepM) * 10) / 10;
  entry.steps += 1;
  if (run.stopAt) {
    entry.endsAt = 'Fark edildiği yerde durdu';
    delete entry.coverNear;
  } else {
    if (res.blockedBy) entry.endsAt = res.blockedBy;
    else if (target.label) entry.endsAt = target.label;
    else delete entry.endsAt;
    if (res.coverNear) entry.coverNear = res.coverNear;
    else delete entry.coverNear;
    if (remainingM != null && res.clamped) entry.endsAt = `Tur başına ${exploreBudgetM(state)} m yürüme hakkı bitti`;
  }
  if (run.checks.length) {
    entry.checks = [...(entry.checks || []), ...run.checks.map((c) => ({ source: c.source, stat: c.stat, dc: c.dc, natural: c.natural, total: c.total, success: c.success, ...(c.cover ? { cover: c.cover } : {}) }))];
  }
  if (run.stopAt) entry.spotted = true;
  // v4.49: düz gidilemeyen yürüyüşte dönülen köşeler (GM nereden dolaştığını görür)
  if (Array.isArray(res.path) && !run.stopAt) entry.via = res.path.slice(1, -1);
  else delete entry.via;
  if (zones.length) entry.zones = [...new Set([...(entry.zones || []), ...zones])];
  if (watchers.length) entry.watchers = [...new Set([...(entry.watchers || []), ...watchers])];
  // v4.42: yeni konumdan görülen düşmanların yeri sis hafızasına
  refreshFog(state);
  return {
    ok: true,
    move: {
      x: settled.x,
      y: settled.y,
      ...(tm.roof ? { level: mapLevel(settled) } : {}),
      distanceM: stepM,
      blockedBy: run.stopAt ? null : (res.blockedBy || null),
      zones,
      watchers,
      spotted: Boolean(run.stopAt),
      checks: run.checks,
      events: run.events
    }
  };
}

// ================= PATROL ROUTES (v4.41) =================
export const PATROL_MAX_STOPS = 8;

/**
 * v4.46 kapı alanları: open / locked (bool), lockDc (5–30), lockStat, key (anahtar eşyasının adı ya da id'si),
 * creaky (açılınca ses). Yazılmayan alan önceki değerini korur (oyuncunun açtığı kapı GM yamasıyla kapanmaz).
 */
export function normalizeDoor(it, prev = null) {
  const pick = (k, ok) => (ok(it[k]) ? it[k] : prev?.[k]);
  const bool = (v) => typeof v === 'boolean';
  const out = {
    open: pick('open', bool) || undefined,
    locked: pick('locked', bool) || undefined,
    creaky: pick('creaky', bool) || undefined,
    lockStat: pick('lockStat', (v) => STAT_KEYS.includes(v)),
    key: typeof it.key === 'string' && it.key.trim() ? it.key.trim().slice(0, 48) : (it.key === null ? undefined : prev?.key)
  };
  const dc = Number(it.lockDc);
  out.lockDc = Number.isFinite(dc) ? Math.max(5, Math.min(30, Math.round(dc))) : prev?.lockDc;
  return out;
}

/** Devriye durakları: `[{ x, y, facing? }]` (en fazla 8). Geçersiz duraklar atlanır. */
export function normalizePatrol(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const p of raw) {
    const x = Array.isArray(p) ? p[0] : p?.x;
    const y = Array.isArray(p) ? p[1] : p?.y;
    if (!Number.isFinite(Number(x)) || !Number.isFinite(Number(y))) continue;
    const stop = { x: clampCoord(x, 4, 96, 50), y: clampCoord(y, 5, 61, 33) };
    if (!Array.isArray(p) && Number.isFinite(Number(p.facing))) stop.facing = ((Number(p.facing) % 360) + 360) % 360;
    out.push(stop);
    if (out.length >= PATROL_MAX_STOPS) break;
  }
  return out;
}

/** GM'in bu cevapta elle konumladığı/rota verdiği jetonlar: köprü onları bu tur yürütmez. */
export function gmPlacedTokenIds(patch) {
  const ids = new Set();
  if (!patch || typeof patch !== 'object') return ids;
  for (const t of Array.isArray(patch.tokens) ? patch.tokens : []) {
    if (t?.id && (t.x !== undefined || t.y !== undefined || t.patrol !== undefined)) ids.add(String(t.id));
  }
  if (patch.tokenMoves && typeof patch.tokenMoves === 'object') for (const id of Object.keys(patch.tokenMoves)) ids.add(id);
  return ids;
}

// ================= SURPRISE (v4.40 — keşiften çatışmaya geçiş) =================
export const SURPRISE_SIDES = ['players', 'enemies', 'none'];

/** Turun gizlilik sonucu, GM cevabı uygulanmadan önce: gizlilik sahnesi miydi, kim fark edildi. */
export function stealthOutcome(state) {
  const moves = Array.isArray(state.exploreMoves) ? state.exploreMoves : [];
  const patrolSpotted = (Array.isArray(state.patrolEvents) ? state.patrolEvents : []).flatMap((e) => e?.spotted || []);
  const spotted = [...new Set([...moves.filter((m) => m?.spotted).map((m) => m.name || m.playerId), ...patrolSpotted])];
  return { stealth: Boolean(state.tacticalMap?.stealth), spotted };
}

/**
 * Çatışma başlarken sürpriz: GM `combatPatch.surprise` yazdıysa o; yazmadıysa gizlilik sahnesinde
 * kimse fark edilmediyse ekip pusu kurmuştur ("players"), biri fark edildiyse ilk hamle düşmandadır ("enemies").
 */
export function resolveSurprise(cp, outcome) {
  const given = SURPRISE_SIDES.includes(cp?.surprise) ? cp.surprise : null;
  if (given === 'none') return null;
  if (given) return { side: given, auto: false };
  if (!outcome?.stealth) return null;
  if (outcome.spotted.length) return { side: 'enemies', auto: true, reason: `${outcome.spotted.join(', ')} fark edildi` };
  return { side: 'players', auto: true, reason: 'kimse fark edilmeden saldırdınız' };
}

/** 1. raunt sırası: sürprizi yapan taraf önce. Pusuya düşen düşmanlar `surprised` olur (o raunt hareket etmez). */
export function applySurpriseOrder(order, side) {
  const first = side === 'players' ? 'ally' : 'enemy';
  const lead = order.filter((a) => a.side === first);
  const rest = order.filter((a) => a.side !== first).map((a) => (side === 'players' ? { ...a, surprised: true } : a));
  return [...lead, ...rest];
}

function initiativeActor(id, name, side, mod) {
  const natural = rollDie(20);
  return { id, name, side, agi: mod, ctrl: mod, natural, total: natural + mod, tiebreaks: [] };
}

function rankInitiative(actors) {
  // Beraberliği yalnız aynı anda inisiyatif atan katılımcılar kendi aralarında çözer.
  for (let depth = 0; depth < 10; depth++) {
    const groups = new Map();
    for (const a of actors) {
      const key = `${a.total}|${a.tiebreaks.slice(0, depth).join(',')}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(a);
    }
    let anyTied = false;
    for (const grp of groups.values()) {
      if (grp.length > 1) {
        anyTied = true;
        for (const a of grp) {
          if (a.tiebreaks.length === depth) a.tiebreaks.push(rollDie(20));
        }
      }
    }
    if (!anyTied) break;
  }

  actors.sort((a, b) => {
    if (b.total !== a.total) return b.total - a.total;
    const maxLen = Math.max(a.tiebreaks.length, b.tiebreaks.length);
    for (let i = 0; i < maxLen; i++) {
      const av = a.tiebreaks[i] ?? 0;
      const bv = b.tiebreaks[i] ?? 0;
      if (bv !== av) return bv - av;
    }
    return a.name.localeCompare(b.name, 'tr');
  });

  return actors;
}

export function updateCombatInitiative(state, enemies, previousRolls = []) {
  const players = state.players || {};
  const participants = new Map();
  for (const player of Object.values(players)) {
    if (!player || player.alive === false || player.afk) continue;
    const stat = isLegacyStats(player.stats) ? 'agi' : 'ctrl';
    participants.set(player.id, { id: player.id, name: player.name, side: 'ally', mod: statModOf(player, stat) });
  }
  for (const enemy of enemies) {
    if (!enemy || enemy.alive === false || (enemy.hp ?? 1) <= 0 || !enemy.name) continue;
    const rawStat = Number(enemy.ctrl ?? enemy.agi);
    const mod = Number.isFinite(rawStat) ? (rawStat >= 6 ? statModifier(rawStat) : rawStat) : 0;
    const id = String(enemy.id || `enemy_${participants.size + 1}`);
    participants.set(id, { id, name: String(enemy.name).slice(0, 48), side: 'enemy', mod });
  }
  for (const token of trackedAllies(state.tacticalMap, state.codex?.npcs)) {
    if (Object.hasOwn(players, token.id) || participants.has(token.id)) continue;
    participants.set(token.id, { id: token.id, name: token.label || token.id, side: 'ally', mod: statModifier(token.ctrl ?? 10), npc: true });
  }

  const rolledIds = new Set(previousRolls.map((actor) => actor.id));
  const arrivals = [...participants.values()].filter(({ id }) => !rolledIds.has(id))
    .map(({ id, name, side, mod }) => initiativeActor(id, name, side, mod));
  // Aynı toplamda mevcut katılımcılar kendi sıralarını korur ve yeni gelenlerden önce gelirler.
  const rolls = [...previousRolls, ...rankInitiative(arrivals)].sort((a, b) => b.total - a.total);
  const order = rolls.filter(({ id }) => participants.has(id)).map(({ surprised, npc, ...actor }) => {
    const participant = participants.get(actor.id);
    return { ...actor, name: participant.name, side: participant.side, ...(participant.npc ? { npc: true } : {}) };
  });
  return { order, rolls };
}
