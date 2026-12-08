// Saha krokisinin çizimi (v4.49'da panels.js'ten bölündü): jetonlar, nesneler, alanlar, koniler,
// hareket okları ve keşif katmanları tek bir SVG içeriği olarak üretilir. Ekrana yazan ve olayları
// bağlayan panels.js / events.js'tir; burası yalnız çizer.
import { $, escapeHtml } from './dom.js';
import { KNOWN_TACTICAL_PORTRAITS as SHARED_TACTICAL_PORTRAITS, portraitForArchetype, resolveKnownTacticalPortrait } from './game-data.js';
import { autoPlayerSpot, cleanMoveIntent, moveBudgetM, npcIsHeld, playerTacticalPos, visionConeOutline } from './items.js';
import { resolveMediaUrl } from './p2p-media.js';
import { isCommittedMoveActive } from './stage-layout.js';
import { buildDoorSvg, buildFogSvg, buildInteractMarkersSvg, buildNoiseSvg, buildPatrolSvg } from './explore.js';
import { fanOutStacked, vehicleCrews } from './token-layout.js';
import { app } from './state.js';
import { buildTacticalAssetSprite, buildTacticalReliefGround, railReliefPreset, tacticalAssetForProp, tacticalReliefEnabled } from './tactical-assets.js';
import { drawInclinedTacticalView, uprightTacticalMark } from './tactical-view.js';
import { mapKitPiece, modularMapEnabled } from './map-kit.js';
import { buildMapKitGround, buildMapKitPiece } from './map-kit-svg.js';
import { tacticalCombatTiles, tacticalMoveDraft, viewedTacticalLevel } from './keyboard-movement.js';
import { COMBAT_TILE_SIZE } from './map-movement.js';
import { mapLevel, mapPropsAtLevel, sameMapLevel } from './map-height.js';
import { resolveTacticalMove } from './level-movement.js';
import { drawElevatedRoute, drawElevatedTacticalView, drawPlayerOnOtherLevel } from './elevated-map.js';
import { buildTacticalRouteSvg } from './squad.js';
import { enemyProfileForLabel, TRACKER_HOUND } from './enemy-profiles.js';
import { drawCharacterModel } from './character-model.js';

export const KNOWN_TACTICAL_PORTRAITS = SHARED_TACTICAL_PORTRAITS;

export function shortTacticalLabel(label, side = 'npc') {
  const raw = String(label || '').trim();
  if (!raw) return '?';
  const profile = side === 'enemy' && enemyProfileForLabel(raw);
  if (profile) return profile.id === TRACKER_HOUND ? 'Tazı' : profile.name;
  const low = raw.toLowerCase();
  if (low.includes('dron')) return 'Dron';
  if (low.includes('asayiş') && low.includes('devriye')) return 'Devriye';
  if (low.includes('uzaylı') && low.includes('komutan')) return 'Komutan';
  if (low.includes('gözetmen') || low.includes('overseer')) return 'Gözetmen';
  const quoted = raw.match(/["'“”]([^"'“”]+)["'“”]/);
  if (side === 'player' && quoted && quoted[1].length <= 12) return quoted[1];
  const first = raw.split(/\s+/)[0];
  return first.length <= 13 ? first : `${first.slice(0, 12)}…`;
}

export function renderTacticalTokenIconSvg(a, cx, cy, tokR, col, fontSize) {
  const hint = `${a.icon || ''} ${a.id || ''} ${a.label || ''}`.toLowerCase();
  if (a.profile === TRACKER_HOUND || a.icon === 'hound') {
    const s = (tokR * 0.55).toFixed(2);
    return `<g transform="translate(${cx.toFixed(2)} ${cy.toFixed(2)}) scale(${s})" stroke="${col}" stroke-width="0.18" stroke-linecap="round" stroke-linejoin="round">
      <path d="M -1 -0.20 L -0.72 -0.59 L 0.36 -0.59 L 0.67 -0.31 L 1.02 -0.16 L 0.98 0.09 L 0.56 0.22 L -0.71 0.11 Z" fill="#18181b" />
      <path d="M -0.64 0.09 L -0.88 0.73 M -0.28 0.12 L -0.37 0.67 M 0.27 0.16 L 0.44 0.72 M 0.61 0.19 L 0.80 0.68" fill="none" />
      <circle cx="0.77" cy="-0.05" r="0.12" fill="#fbbf24" stroke="none" />
    </g>`;
  }
  if (/dron|drone/.test(hint)) {
    const r = tokR * 0.56;
    const arm = tokR * 0.42;
    return `
      <g stroke="${col}" stroke-width="0.45" fill="none">
        <line x1="${(cx - arm).toFixed(2)}" y1="${(cy - arm).toFixed(2)}" x2="${(cx + arm).toFixed(2)}" y2="${(cy + arm).toFixed(2)}" />
        <line x1="${(cx + arm).toFixed(2)}" y1="${(cy - arm).toFixed(2)}" x2="${(cx - arm).toFixed(2)}" y2="${(cy + arm).toFixed(2)}" />
        <circle cx="${(cx - arm).toFixed(2)}" cy="${(cy - arm).toFixed(2)}" r="${(r * 0.44).toFixed(2)}" fill="rgba(239,68,68,0.22)" />
        <circle cx="${(cx + arm).toFixed(2)}" cy="${(cy - arm).toFixed(2)}" r="${(r * 0.44).toFixed(2)}" fill="rgba(239,68,68,0.22)" />
        <circle cx="${(cx - arm).toFixed(2)}" cy="${(cy + arm).toFixed(2)}" r="${(r * 0.44).toFixed(2)}" fill="rgba(239,68,68,0.22)" />
        <circle cx="${(cx + arm).toFixed(2)}" cy="${(cy + arm).toFixed(2)}" r="${(r * 0.44).toFixed(2)}" fill="rgba(239,68,68,0.22)" />
        <circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${(r * 0.46).toFixed(2)}" fill="#ef4444" stroke="#fecaca" stroke-width="0.28" />
      </g>
    `;
  }
  if (/uzayl|alien|overseer|komutan|gözetmen/.test(hint)) {
    const s = tokR * 0.55;
    return `
      <g>
        <path d="M ${cx.toFixed(2)} ${(cy - s).toFixed(2)} L ${(cx + s * 0.85).toFixed(2)} ${(cy - s * 0.2).toFixed(2)} L ${(cx + s * 0.55).toFixed(2)} ${(cy + s * 0.9).toFixed(2)} L ${(cx - s * 0.55).toFixed(2)} ${(cy + s * 0.9).toFixed(2)} L ${(cx - s * 0.85).toFixed(2)} ${(cy - s * 0.2).toFixed(2)} Z" fill="#18181b" stroke="${col}" stroke-width="0.42" />
        <path d="M ${(cx - s * 0.62).toFixed(2)} ${(cy - s * 0.1).toFixed(2)} L ${cx.toFixed(2)} ${(cy + s * 0.18).toFixed(2)} L ${(cx + s * 0.62).toFixed(2)} ${(cy - s * 0.1).toFixed(2)}" fill="none" stroke="#ff3b3b" stroke-width="0.65" stroke-linecap="round" />
      </g>
    `;
  }
  if (a.side === 'enemy' || /asayiş|devriye|guard|asker|trooper/.test(hint)) {
    const s = tokR * 0.52;
    return `
      <g>
        <circle cx="${cx.toFixed(2)}" cy="${(cy - s * 0.25).toFixed(2)}" r="${(s * 0.56).toFixed(2)}" fill="${col}" opacity="0.92" />
        <rect x="${(cx - s * 0.44).toFixed(2)}" y="${(cy - s * 0.42).toFixed(2)}" width="${(s * 0.88).toFixed(2)}" height="${(s * 0.26).toFixed(2)}" rx="0.2" fill="#0b1320" />
        <path d="M ${(cx - s * 0.85).toFixed(2)} ${(cy + s * 0.92).toFixed(2)} Q ${cx.toFixed(2)} ${(cy + s * 0.22).toFixed(2)} ${(cx + s * 0.85).toFixed(2)} ${(cy + s * 0.92).toFixed(2)}" fill="${col}" opacity="0.88" />
      </g>
    `;
  }
  const initial = String(a.label || a.id).trim().charAt(0).toUpperCase() || '?';
  return `<text x="${cx.toFixed(1)}" y="${(cy + fontSize * 0.36).toFixed(1)}" text-anchor="middle" fill="${col}" font-size="${(fontSize * 1.05).toFixed(2)}" font-weight="700" font-family="JetBrains Mono, monospace">${escapeHtml(initial)}</text>`;
}

export function findCombatEnemyForToken(token) {
  const enemies = app.state?.combat?.enemies;
  if (!Array.isArray(enemies) || !enemies.length || !token) return null;
  const byId = enemies.find((e) => e && e.id === token.id);
  if (byId) return byId;
  const labelKey = String(token.label || '').trim().toLocaleLowerCase('tr-TR');
  if (!labelKey) return null;
  return enemies.find((e) => e && String(e.name || '').trim().toLocaleLowerCase('tr-TR') === labelKey) || null;
}

export function resolveTacticalActors(tm) {
  const players = Object.values(app.state?.players || {});
  const playersById = Object.fromEntries(players.map((p) => [p.id, p]));
  const codexNpcs = app.state?.codex?.npcs || [];
  const npcById = Object.fromEntries(codexNpcs.map((n) => [n.id, n]));
  const baseTokens = Array.isArray(tm?.tokens) ? tm.tokens : [];
  const placedPlayerIds = new Set();
  const actors = [];

  for (const t of baseTokens) {
    if (!t || !t.id) continue;
    const pl = playersById[t.id];
    if (pl) {
      placedPlayerIds.add(pl.id);
      actors.push({
        ...t,
        label: pl.name || t.label || pl.id,
        side: 'player',
        isMe: pl.id === app.myPlayerId,
        alive: pl.alive !== false,
        hp: pl.hp,
        maxHp: pl.maxHp,
        cover: pl.cover || 'open',
        portrait: resolveMediaUrl(pl.portrait || portraitForArchetype(pl.archetypeId))
      });
    } else {
      const npc = npcById[t.id] || codexNpcs.find((n) => n?.name && t.label && n.name.toLocaleLowerCase('tr-TR') === t.label.toLocaleLowerCase('tr-TR')) || null;
      const combatEnemy = findCombatEnemyForToken(t);
      const hp = Number.isFinite(Number(combatEnemy?.hp))
        ? Number(combatEnemy.hp)
        : (Number.isFinite(Number(t.hp)) ? Number(t.hp) : undefined);
      const maxHp = Number.isFinite(Number(combatEnemy?.maxHp))
        ? Number(combatEnemy.maxHp)
        : (Number.isFinite(Number(t.maxHp)) ? Number(t.maxHp) : undefined);
      const alive = combatEnemy ? combatEnemy.alive !== false : (t.alive !== false);
      const trustNum = npc && Number.isFinite(Number(npc.trust)) ? Number(npc.trust) : null;
      const effectiveSide = (combatEnemy && combatEnemy.alive !== false) || (trustNum !== null && trustNum <= -2 && !npcIsHeld(npc))
        ? 'enemy'
        : (t.side || 'npc');
      const suspicious = effectiveSide !== 'enemy' && trustNum === -1;
      const profile = combatEnemy?.profile || t.profile;
      const label = combatEnemy?.profile ? combatEnemy.name : t.label;
      const knownPortrait = resolveKnownTacticalPortrait({ ...t, profile, label, side: effectiveSide }, npc);
      actors.push({
        ...t,
        label,
        ...(profile ? { profile, icon: combatEnemy?.icon || t.icon } : {}),
        side: effectiveSide,
        suspicious,
        isMe: false,
        alive,
        ...(hp !== undefined ? { hp } : {}),
        ...(maxHp !== undefined ? { maxHp } : {}),
        cover: combatEnemy?.cover || t.cover || 'open',
        portrait: knownPortrait ? resolveMediaUrl(knownPortrait) : '',
        _combatEnemy: combatEnemy,
        _npc: npc
      });
    }
  }

  // Auto-place living players that the GM hasn't positioned yet inside/over the primary vehicle (compact 2x3 cluster)
  // (aynı yerleşim köprüde de kullanılır: items.js › autoPlayerSpot / playerTacticalPos)
  const unplaced = players.filter((p) => p.alive !== false && !placedPlayerIds.has(p.id));
  unplaced.forEach((pl, idx) => {
    const spot = autoPlayerSpot(mapPropsAtLevel(tm), idx);
    actors.push({
      id: pl.id,
      label: pl.name || pl.id,
      side: 'player',
      isMe: pl.id === app.myPlayerId,
      alive: true,
      hp: pl.hp,
      maxHp: pl.maxHp,
      cover: pl.cover || 'open',
      x: spot.x,
      y: spot.y,
      portrait: resolveMediaUrl(pl.portrait || portraitForArchetype(pl.archetypeId)),
      note: spot.vehicleLabel ? `${spot.vehicleLabel} içinde/yanında (otomatik konum).` : 'Ekip formasyonunda.'
    });
  });

  return actors;
}

export function buildTacticalMapSvgContent(tm, selectedId, large = false, idPrefix = null) {
  const clipPrefix = idPrefix || (large ? 'tacm' : 'tacs');
  const elevated = Boolean(tm?.roof);
  const level = viewedTacticalLevel(tm);
  const roofFocus = elevated && level === 1;
  const modular = modularMapEnabled(tm);
  const relief = tacticalReliefEnabled(tm);
  const railPreset = relief && !modular && !elevated && railReliefPreset(tm);
  const camera = elevated ? 'elevated' : railPreset;
  const modelScale = roofFocus ? 1.02 : 1.27;
  const compact = modular || railPreset;
  const ground = relief && !modular ? buildTacticalReliefGround(tm, clipPrefix) : null;
  const hasBackdrop = !relief && Boolean(tm && typeof tm.backdropUrl === 'string' && tm.backdropUrl.trim());
  const gridOpacityMain = compact ? '0.17' : hasBackdrop ? '0.16' : '0.13';
  const gridOpacitySub = compact ? '0.09' : hasBackdrop ? '0.07' : '0.06';
  const gridColor = compact ? '174,192,177' : '56,189,248';
  const gridLines = [];
  for (let x = 10; x < 100; x += 10) {
    gridLines.push(`<line x1="${x}" y1="0" x2="${x}" y2="66" stroke="rgba(${gridColor},${x % 20 === 0 ? gridOpacityMain : gridOpacitySub})" stroke-width="0.22" />`);
  }
  for (let y = 10; y < 66; y += 10) {
    gridLines.push(`<line x1="0" y1="${y}" x2="100" y2="${y}" stroke="rgba(${gridColor},${y % 20 === 0 ? gridOpacityMain : gridOpacitySub})" stroke-width="0.22" />`);
  }
  const cols = ['A', 'B', 'C', 'D', 'E'];
  const axisTicks = cols.map((c, i) =>
    `<text x="${10 + i * 20}" y="2.6" text-anchor="middle" fill="rgba(226,232,240,${hasBackdrop ? '0.52' : '0.38'})" font-size="2.0" font-family="JetBrains Mono, monospace">${c}</text>`
  ).join('') + [1, 2, 3].map((r, i) =>
    `<text x="1.6" y="${12 + i * 20}" fill="rgba(226,232,240,${hasBackdrop ? '0.52' : '0.38'})" font-size="2.0" font-family="JetBrains Mono, monospace">${r}</text>`
  ).join('');

  const floors = modular
    ? mapPropsAtLevel(tm).filter((prop) => prop.kind === 'floor').map((prop) => buildMapKitPiece(prop, elevated)).join('')
    : '';
  const bgSvg = modular ? `${buildMapKitGround(clipPrefix, elevated)}${floors}${elevated ? '' : `<g>${gridLines.join('')}</g><g>${axisTicks}</g>`}`
    : ground ? `${ground.floor}<g>${gridLines.join('')}</g><g>${axisTicks}</g>` : hasBackdrop
    ? `
      <rect x="0" y="0" width="100" height="66" fill="#060c14" />
      <image href="${escapeHtml(resolveMediaUrl(tm.backdropUrl))}" x="0" y="0" width="100" height="66" preserveAspectRatio="none" opacity="0.93" />
      <rect x="0" y="0" width="100" height="66" fill="rgba(4,9,16,0.22)" />
      <g>${gridLines.join('')}</g>
      <g>${axisTicks}</g>
    `
    : `
      <rect x="0" y="0" width="100" height="66" fill="#071019" />
      <g>${gridLines.join('')}</g>
      <g>${axisTicks}</g>
    `;

  if (!tm || typeof tm !== 'object') {
    return bgSvg + `
      <rect x="14" y="25" width="72" height="16" rx="2" fill="rgba(10,18,30,0.9)" stroke="rgba(56,189,248,0.35)" stroke-width="0.4" stroke-dasharray="1.8 1.4" />
      <text x="50" y="34" text-anchor="middle" fill="#7dd3fc" font-size="2.7" font-weight="700" font-family="JetBrains Mono, monospace">BU SAHNEDE KROKİ YOK</text>
    `;
  }

  const activePing = app.activeMapPing?.mode === 'tactical' ? app.activeMapPing : null;
  const props = [...mapPropsAtLevel(tm, level)];
  const liveProp = (prop) => elevated && ['building', 'obstacle', 'wall', 'cover'].includes(prop.kind);
  const kindOrder = { road: 0, building: 1, exit: 2, obstacle: 3, cover: 4, vehicle: 5, door: 6 };
  props.sort((a, b) => (kindOrder[a.kind] ?? 3) - (kindOrder[b.kind] ?? 3));
  const spritesSvg = relief ? props.map((prop, i) => {
    if (modular && mapKitPiece(prop.kitPiece)) return prop.kind === 'floor' ? '' : buildMapKitPiece(prop, elevated);
    const sprite = buildTacticalAssetSprite(prop, tacticalAssetForProp(prop, railPreset), i, clipPrefix, railPreset);
    return liveProp(prop) ? `<g class="tac-elevated-art">${sprite}</g>` : sprite;
  }).join('') : '';
  const zones = (Array.isArray(tm.zones) ? tm.zones : []).filter((zone) => sameMapLevel(tm, zone, { level }));
  const allActors = resolveTacticalActors(tm);
  const actors = elevated ? allActors.filter((actor) => mapLevel(actor) === level) : allActors;
  const levelView = elevated ? {
    ...tm, props, zones,
    tokens: (tm.tokens || []).filter((token) => mapLevel(token) === level),
    lastSeen: (tm.lastSeen || []).filter((token) => mapLevel(token) === level)
  } : tm;

  const fontSize = roofFocus ? 1.6 : large ? 2.05 : 2.45;
  const baseTokR = roofFocus ? 1.4 : compact ? 1.85 : large ? 2.75 : 3.2;

  // v4.60: araçtaki ekip tek "🚐 N" rozetine toplanır (ben ve seçili jeton görünür kalır)
  const crews = vehicleCrews(actors, props, [selectedId, activePing?.targetId]);
  const crewHidden = new Set(crews.flatMap((c) => c.hiddenIds));
  const shownActors = actors.filter((a) => !crewHidden.has(a.id));

  // Detect crowded clusters (e.g. 5 players + Marek inside the van) so tokens shrink & labels never collide
  const actorMeta = shownActors.map((a) => {
    const cx = Math.max(4, Math.min(96, Number(a.x ?? 50)));
    const cy = Math.max(5, Math.min(61, Number(a.y ?? 33)));
    let nearCount = 0;
    let hasNeighborBelow = false;
    let hasNeighborAbove = false;
    for (const other of shownActors) {
      if (other.id === a.id) continue;
      const ox = Math.max(4, Math.min(96, Number(other.x ?? 50)));
      const oy = Math.max(5, Math.min(61, Number(other.y ?? 33)));
      const dist = Math.hypot(cx - ox, cy - oy);
      if (dist < 9.5) {
        nearCount++;
        if (oy > cy + 1.2) hasNeighborBelow = true;
        if (oy < cy - 1.2) hasNeighborAbove = true;
      }
    }
    const crowded = nearCount >= 1;
    const tokR = crowded ? (roofFocus ? 1.2 : compact ? 1.55 : large ? 2.05 : 2.2) : baseTokR;
    return { a, cx, cy, crowded, nearCount, hasNeighborBelow, hasNeighborAbove, tokR };
  });
  // v4.60: aynı noktaya düşen jetonlar yelpaze açar (yalnız çizim; gerçek konum köprüde)
  const fanned = fanOutStacked(actorMeta.map((m) => ({ id: m.a.id, x: m.cx, y: m.cy, r: m.tokR })));
  for (const m of actorMeta) {
    const pos = fanned.get(m.a.id);
    if (pos) { m.cx = pos.x; m.cy = pos.y; }
  }

  const clipDefs = actorMeta
    .filter((m) => m.a.portrait)
    .map((m) => {
      const safeId = `${clipPrefix}_${String(m.a.id).replace(/[^a-zA-Z0-9_-]/g, '_')}`;
      return `<clipPath id="${safeId}"><circle cx="${m.cx.toFixed(1)}" cy="${m.cy.toFixed(1)}" r="${(m.tokR - 0.28).toFixed(2)}" /></clipPath>`;
    })
    .join('');

  const sharedDefs = `
    <radialGradient id="${clipPrefix}_dangerGrad" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#ef4444" stop-opacity="0.34" />
      <stop offset="72%" stop-color="#ef4444" stop-opacity="0.14" />
      <stop offset="100%" stop-color="#ef4444" stop-opacity="0.02" />
    </radialGradient>
    <radialGradient id="${clipPrefix}_smokeGrad" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#cbd5e1" stop-opacity="0.46" />
      <stop offset="70%" stop-color="#94a3b8" stop-opacity="0.24" />
      <stop offset="100%" stop-color="#64748b" stop-opacity="0.04" />
    </radialGradient>
    <radialGradient id="${clipPrefix}_safeGrad" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#22c55e" stop-opacity="0.28" />
      <stop offset="100%" stop-color="#22c55e" stop-opacity="0.03" />
    </radialGradient>
    <pattern id="${clipPrefix}_hazard" width="2.4" height="2.4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="1.2" height="2.4" fill="rgba(245,158,11,0.34)" />
    </pattern>
    <marker id="${clipPrefix}_arrowMe" viewBox="0 0 10 10" refX="7.5" refY="5" markerWidth="4.2" markerHeight="4.2" orient="auto-start-reverse">
      <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="#f59e0b" />
    </marker>
    <marker id="${clipPrefix}_arrowAlly" viewBox="0 0 10 10" refX="7.5" refY="5" markerWidth="4.2" markerHeight="4.2" orient="auto-start-reverse">
      <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="#38bdf8" />
    </marker>
    ${clipDefs}
  `;

  const propsSvg = props.map((pr) => {
    const cx = Number(pr.x ?? 50);
    const cy = Number(pr.y ?? 33);
    const w = Math.max(4, Number(pr.w ?? 14));
    const h = Math.max(4, Number(pr.h ?? 10));
    const x0 = cx - w / 2;
    const y0 = cy - h / 2;
    const isSel = pr.id === selectedId;
    const isPinged = activePing?.targetId === pr.id;
    const labelTxt = String(pr.label || pr.id);
    if (pr.kind === 'floor') return '';
    if (pr.kind === 'door') return buildDoorSvg(pr, { isSel, isPinged, large });
    const reliefAsset = tacticalAssetForProp(pr, railPreset);
    const kit = modular && mapKitPiece(pr.kitPiece);
    if (relief && (kit || reliefAsset || liveProp(pr))) {
      const mark = isSel ? '#ffffff' : isPinged ? '#38bdf8' : 'none';
      const ly = Math.max(5, Math.min(63, y0 - 1));
      return `<g class="tac-relief-hit" data-tac-id="${escapeHtml(pr.id)}" data-tac-label="${escapeHtml(labelTxt)}" data-tac-x="${cx.toFixed(1)}" data-tac-y="${cy.toFixed(1)}" style="cursor:pointer">
        <title>${escapeHtml(labelTxt)}</title>
        ${!kit && !reliefAsset && liveProp(pr) ? `<rect class="tac-elevated-art" x="${x0.toFixed(1)}" y="${y0.toFixed(1)}"
          width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx=".3" fill="#4d5654" stroke="#858984" stroke-width=".25" />` : ''}
        <rect x="${x0.toFixed(1)}" y="${y0.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="1" fill="#000000" fill-opacity="0" pointer-events="all" stroke="${mark}" stroke-width=".5" stroke-dasharray="1.5 1" />
        ${isPinged ? `<circle class="map-ping-ring" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="4.2" fill="rgba(56,189,248,.14)" stroke="#38bdf8" stroke-width=".7" pointer-events="none"/>` : ''}
        ${isSel || isPinged ? `<text x="${cx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" fill="#eef7fb" stroke="#0c1720" stroke-width=".55" paint-order="stroke" font-size="${(fontSize * .83).toFixed(2)}" font-family="JetBrains Mono,monospace" pointer-events="none">${escapeHtml(labelTxt)}</text>` : ''}
      </g>`;
    }

    // When an AI top-down backdrop is present:
    // - Movable vehicles STILL render as crisp top-down tactical SVG silhouettes so they move with the squad
    // - Exits render with dashed emerald brackets
    // - Static cover/obstacle/building props render as clean POI pins (full bounding box only when selected/pinged)
    if (hasBackdrop) {
      if (pr.kind === 'road') {
        if (!isSel && !isPinged) return '';
        return `
          <g data-tac-id="${escapeHtml(pr.id)}" data-tac-label="${escapeHtml(labelTxt)}" style="cursor:pointer;">
            <rect x="${x0.toFixed(1)}" y="${y0.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="1" fill="rgba(56,189,248,0.06)" stroke="${isSel ? '#ffffff' : 'rgba(56,189,248,0.45)'}" stroke-width="0.45" stroke-dasharray="2 1.5" />
          </g>
        `;
      }
      const pillFs = fontSize * 0.76;
      const pillW = Math.min(34, Math.max(10.5, labelTxt.length * (pillFs * 0.59) + 2.8));
      const pillH = pillFs + 1.35;
      const lx = Math.max(pillW / 2 + 1.4, Math.min(100 - pillW / 2 - 1.4, cx));

      if (pr.kind === 'vehicle') {
        const ly = y0 - pillH - 1.0 >= 3.0 ? y0 - pillH - 1.0 : Math.min(64.8 - pillH, y0 + h + 1.0);
        return `
          <g data-tac-id="${escapeHtml(pr.id)}" data-tac-label="${escapeHtml(labelTxt)}" style="cursor:pointer;">
            <path d="M ${(x0 + w).toFixed(1)} ${(y0 + 1.5).toFixed(1)} L ${(x0 + w + 8.5).toFixed(1)} ${(y0 - 2.0).toFixed(1)} L ${(x0 + w + 8.5).toFixed(1)} ${(y0 + h + 2.0).toFixed(1)} L ${(x0 + w).toFixed(1)} ${(y0 + h - 1.5).toFixed(1)} Z" fill="rgba(251,191,36,0.12)" pointer-events="none" />
            <rect x="${(x0 + 1.4).toFixed(1)}" y="${(y0 - 0.55).toFixed(1)}" width="2.6" height="0.65" rx="0.28" fill="#0f172a" stroke="#7dd3fc" stroke-width="0.2" />
            <rect x="${(x0 + w - 4.0).toFixed(1)}" y="${(y0 - 0.55).toFixed(1)}" width="2.6" height="0.65" rx="0.28" fill="#0f172a" stroke="#7dd3fc" stroke-width="0.2" />
            <rect x="${(x0 + 1.4).toFixed(1)}" y="${(y0 + h - 0.1).toFixed(1)}" width="2.6" height="0.65" rx="0.28" fill="#0f172a" stroke="#7dd3fc" stroke-width="0.2" />
            <rect x="${(x0 + w - 4.0).toFixed(1)}" y="${(y0 + h - 0.1).toFixed(1)}" width="2.6" height="0.65" rx="0.28" fill="#0f172a" stroke="#7dd3fc" stroke-width="0.2" />
            <rect x="${x0.toFixed(1)}" y="${y0.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="2.0" fill="rgba(14,44,66,0.88)" stroke="${isSel ? '#ffffff' : '#38bdf8'}" stroke-width="${isSel ? '0.85' : '0.58'}" />
            <rect x="${(x0 + w * 0.67).toFixed(1)}" y="${(y0 + 1.0).toFixed(1)}" width="${Math.max(1.8, w * 0.21).toFixed(1)}" height="${Math.max(2, h - 2.0).toFixed(1)}" rx="0.55" fill="rgba(125,211,252,0.34)" />
            <rect x="${(x0 + 1.2).toFixed(1)}" y="${(y0 + 1.3).toFixed(1)}" width="${Math.max(2, w * 0.46).toFixed(1)}" height="${Math.max(1.6, h - 2.6).toFixed(1)}" rx="0.45" fill="rgba(56,189,248,0.14)" stroke="rgba(125,211,252,0.28)" stroke-width="0.22" />
            <circle cx="${(x0 + w - 0.35).toFixed(1)}" cy="${(y0 + 1.5).toFixed(1)}" r="0.42" fill="#fef08a" />
            <circle cx="${(x0 + w - 0.35).toFixed(1)}" cy="${(y0 + h - 1.5).toFixed(1)}" r="0.42" fill="#fef08a" />
            <circle cx="${(x0 + 0.35).toFixed(1)}" cy="${(y0 + 1.5).toFixed(1)}" r="0.35" fill="#f87171" />
            <circle cx="${(x0 + 0.35).toFixed(1)}" cy="${(y0 + h - 1.5).toFixed(1)}" r="0.35" fill="#f87171" />
            ${isPinged ? `<circle class="map-ping-ring" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(Math.min(w, h) / 2 + 3.2).toFixed(1)}" fill="rgba(56,189,248,0.16)" stroke="#38bdf8" stroke-width="0.85" />` : ''}
            <rect x="${(lx - pillW / 2).toFixed(1)}" y="${ly.toFixed(1)}" width="${pillW.toFixed(1)}" height="${pillH.toFixed(1)}" rx="0.85" fill="rgba(4,9,16,0.86)" stroke="${isSel ? '#ffffff' : '#38bdf8'}" stroke-opacity="0.7" stroke-width="0.28" />
            <text x="${lx.toFixed(1)}" y="${(ly + pillH - 0.85).toFixed(1)}" text-anchor="middle" fill="${isSel ? '#ffffff' : '#bae6fd'}" font-size="${pillFs.toFixed(2)}" font-weight="700" font-family="JetBrains Mono, monospace">${escapeHtml(labelTxt)}</text>
          </g>
        `;
      }

      const accent = pr.kind === 'exit' ? '#34d399'
        : pr.cover === 'full' ? '#f59e0b'
        : '#cbd5e1';

      if (pr.kind === 'exit') {
        const bLen = Math.min(3.2, w * 0.25, h * 0.28);
        const brackets = `
          <path d="M ${x0.toFixed(1)} ${(y0 + bLen).toFixed(1)} L ${x0.toFixed(1)} ${y0.toFixed(1)} L ${(x0 + bLen).toFixed(1)} ${y0.toFixed(1)}
                   M ${(x0 + w - bLen).toFixed(1)} ${y0.toFixed(1)} L ${(x0 + w).toFixed(1)} ${y0.toFixed(1)} L ${(x0 + w).toFixed(1)} ${(y0 + bLen).toFixed(1)}
                   M ${x0.toFixed(1)} ${(y0 + h - bLen).toFixed(1)} L ${x0.toFixed(1)} ${(y0 + h).toFixed(1)} L ${(x0 + bLen).toFixed(1)} ${(y0 + h).toFixed(1)}
                   M ${(x0 + w - bLen).toFixed(1)} ${(y0 + h).toFixed(1)} L ${(x0 + w).toFixed(1)} ${(y0 + h).toFixed(1)} L ${(x0 + w).toFixed(1)} ${(y0 + h - bLen).toFixed(1)}"
                fill="none" stroke="${isSel ? '#ffffff' : accent}" stroke-width="${isSel ? '0.75' : '0.52'}" stroke-linecap="round" />
        `;
        const ly = y0 - pillH - 0.8 >= 3.2 ? y0 - pillH - 0.8 : Math.min(64.8 - pillH, y0 + h + 0.8);
        return `
          <g data-tac-id="${escapeHtml(pr.id)}" data-tac-label="${escapeHtml(labelTxt)}" style="cursor:pointer;">
            <rect x="${x0.toFixed(1)}" y="${y0.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="1.2" fill="${isSel ? 'rgba(56,189,248,0.16)' : 'rgba(16,185,129,0.13)'}" stroke="${isSel ? '#ffffff' : accent}" stroke-opacity="${isSel ? '0.9' : '0.36'}" stroke-width="0.35" stroke-dasharray="1.6 1.2" />
            ${brackets}
            <text x="${cx.toFixed(1)}" y="${(cy + 1.2).toFixed(1)}" text-anchor="middle" fill="#6ee7b7" font-size="3.2" font-weight="700" opacity="0.88">▲</text>
            ${isPinged ? `<circle class="map-ping-ring" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(Math.min(w, h) / 2 + 3.2).toFixed(1)}" fill="rgba(56,189,248,0.16)" stroke="#38bdf8" stroke-width="0.85" />` : ''}
            <rect x="${(lx - pillW / 2).toFixed(1)}" y="${ly.toFixed(1)}" width="${pillW.toFixed(1)}" height="${pillH.toFixed(1)}" rx="0.9" fill="rgba(4,9,16,0.84)" stroke="${isSel ? '#ffffff' : accent}" stroke-opacity="0.6" stroke-width="0.28" />
            <text x="${lx.toFixed(1)}" y="${(ly + pillH - 0.88).toFixed(1)}" text-anchor="middle" fill="${isSel ? '#ffffff' : '#a7f3d0'}" font-size="${pillFs.toFixed(2)}" font-weight="${isSel ? '700' : '600'}" font-family="JetBrains Mono, monospace">${escapeHtml(labelTxt)}</text>
          </g>
        `;
      }

      // Static cover / obstacle / building on painted backdrop: clean tactical POI pin + pill (show full outline only on select/ping)
      const ly = cy - pillH - 1.9 >= 3.2 ? cy - pillH - 1.9 : Math.min(64.8 - pillH, cy + 2.1);
      return `
        <g data-tac-id="${escapeHtml(pr.id)}" data-tac-label="${escapeHtml(labelTxt)}" style="cursor:pointer;">
          <rect x="${x0.toFixed(1)}" y="${y0.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="1.2" fill="${isSel ? 'rgba(56,189,248,0.14)' : 'transparent'}" stroke="${isSel ? '#ffffff' : accent}" stroke-opacity="${isSel || isPinged ? '0.82' : '0'}" stroke-width="${isSel ? '0.6' : '0.4'}" stroke-dasharray="1.8 1.2" />
          <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${isSel ? '1.35' : '1.05'}" fill="rgba(4,9,16,0.82)" stroke="${isSel ? '#ffffff' : accent}" stroke-width="0.42" />
          <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="0.38" fill="${isSel ? '#ffffff' : accent}" />
          ${isPinged ? `<circle class="map-ping-ring" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="4.6" fill="rgba(56,189,248,0.16)" stroke="#38bdf8" stroke-width="0.85" />` : ''}
          <rect x="${(lx - pillW / 2).toFixed(1)}" y="${ly.toFixed(1)}" width="${pillW.toFixed(1)}" height="${pillH.toFixed(1)}" rx="0.85" fill="rgba(4,9,16,0.78)" stroke="${isSel ? '#ffffff' : accent}" stroke-opacity="${isSel ? '0.85' : '0.42'}" stroke-width="0.26" />
          <text x="${lx.toFixed(1)}" y="${(ly + pillH - 0.85).toFixed(1)}" text-anchor="middle" fill="${isSel ? '#ffffff' : '#e2ecf5'}" font-size="${pillFs.toFixed(2)}" font-weight="${isSel ? '700' : '600'}" font-family="JetBrains Mono, monospace">${escapeHtml(labelTxt)}</text>
        </g>
      `;
    }

    // Pure-vector upgraded top-down silhouettes when no backdrop image is provided
    let fill = 'rgba(51,65,85,0.88)';
    let stroke = '#94a3b8';
    let dash = '';
    let strokeW = pr.cover === 'full' ? 0.65 : 0.44;
    let rx = 1.1;
    let extra = '';

    if (pr.kind === 'road') {
      fill = 'rgba(18,28,42,0.78)';
      stroke = 'rgba(71,85,105,0.45)';
      strokeW = 0.3;
      rx = 0.5;
      const horiz = w >= h;
      extra = horiz
        ? `<line x1="${(x0 + 2).toFixed(1)}" y1="${cy.toFixed(1)}" x2="${(x0 + w - 2).toFixed(1)}" y2="${cy.toFixed(1)}" stroke="rgba(148,163,184,0.28)" stroke-width="0.35" stroke-dasharray="2.6 2.2" />`
        : `<line x1="${cx.toFixed(1)}" y1="${(y0 + 2).toFixed(1)}" x2="${cx.toFixed(1)}" y2="${(y0 + h - 2).toFixed(1)}" stroke="rgba(148,163,184,0.28)" stroke-width="0.35" stroke-dasharray="2.6 2.2" />`;
    } else if (pr.kind === 'building' || pr.kind === 'wall') {
      fill = 'rgba(15,23,36,0.94)';
      stroke = '#475569';
      strokeW = 0.5;
      rx = 0.7;
      extra = `<rect x="${(x0 + 1.5).toFixed(1)}" y="${(y0 + 1.5).toFixed(1)}" width="${Math.max(2, w - 3).toFixed(1)}" height="${Math.max(2, h - 3).toFixed(1)}" fill="none" stroke="rgba(148,163,184,0.2)" stroke-width="0.25" />`;
    } else if (pr.kind === 'vehicle') {
      fill = 'rgba(18,52,74,0.94)';
      stroke = '#38bdf8';
      strokeW = 0.55;
      rx = 2.0;
      extra = `
        <path d="M ${(x0 + w).toFixed(1)} ${(y0 + 1.6).toFixed(1)} L ${(x0 + w + 9).toFixed(1)} ${(y0 - 2.2).toFixed(1)} L ${(x0 + w + 9).toFixed(1)} ${(y0 + h + 2.2).toFixed(1)} L ${(x0 + w).toFixed(1)} ${(y0 + h - 1.6).toFixed(1)} Z" fill="rgba(251,191,36,0.1)" pointer-events="none" />
        <rect x="${(x0 + 1.4).toFixed(1)}" y="${(y0 - 0.55).toFixed(1)}" width="2.8" height="0.7" rx="0.3" fill="#0f172a" stroke="#64748b" stroke-width="0.2" />
        <rect x="${(x0 + w - 4.2).toFixed(1)}" y="${(y0 - 0.55).toFixed(1)}" width="2.8" height="0.7" rx="0.3" fill="#0f172a" stroke="#64748b" stroke-width="0.2" />
        <rect x="${(x0 + 1.4).toFixed(1)}" y="${(y0 + h - 0.15).toFixed(1)}" width="2.8" height="0.7" rx="0.3" fill="#0f172a" stroke="#64748b" stroke-width="0.2" />
        <rect x="${(x0 + w - 4.2).toFixed(1)}" y="${(y0 + h - 0.15).toFixed(1)}" width="2.8" height="0.7" rx="0.3" fill="#0f172a" stroke="#64748b" stroke-width="0.2" />
        <rect x="${(x0 + w * 0.68).toFixed(1)}" y="${(y0 + 1.1).toFixed(1)}" width="${Math.max(1.8, w * 0.2).toFixed(1)}" height="${Math.max(2, h - 2.2).toFixed(1)}" rx="0.6" fill="rgba(125,211,252,0.3)" />
        <rect x="${(x0 + 1.2).toFixed(1)}" y="${(y0 + 1.4).toFixed(1)}" width="${Math.max(2, w * 0.48).toFixed(1)}" height="${Math.max(1.6, h - 2.8).toFixed(1)}" rx="0.5" fill="rgba(56,189,248,0.12)" stroke="rgba(125,211,252,0.24)" stroke-width="0.22" />
      `;
    } else if (pr.kind === 'exit') {
      fill = 'rgba(16,185,129,0.15)';
      stroke = '#34d399';
      dash = 'stroke-dasharray="1.8 1.2"';
      strokeW = 0.5;
      rx = 1.4;
      extra = `<text x="${cx.toFixed(1)}" y="${(cy + 1.1).toFixed(1)}" text-anchor="middle" fill="#6ee7b7" font-size="3.0" font-weight="700" opacity="0.85">▲</text>`;
    } else if (pr.kind === 'cover') {
      fill = pr.cover === 'full' ? `url(#${clipPrefix}_hazard)` : 'rgba(51,65,85,0.88)';
      stroke = pr.cover === 'full' ? '#f59e0b' : '#94a3b8';
      extra = pr.cover === 'full'
        ? `<rect x="${x0.toFixed(1)}" y="${y0.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${rx}" fill="rgba(30,41,59,0.72)" />`
        : `<line x1="${(x0 + 1.5).toFixed(1)}" y1="${cy.toFixed(1)}" x2="${(x0 + w - 1.5).toFixed(1)}" y2="${cy.toFixed(1)}" stroke="rgba(148,163,184,0.32)" stroke-width="0.3" stroke-dasharray="1.8 1.2" />`;
    }

    const showLabel = pr.kind !== 'road';
    const labelY = y0 - 1.1 > 4 ? y0 - 1.1 : y0 + h + 2.4;
    const estW = Math.min(34, labelTxt.length * (fontSize * 0.5) + 2);
    const labelX = Math.max(estW / 2 + 1.2, Math.min(100 - estW / 2 - 1.2, cx));
    const labelCol = pr.kind === 'exit' ? '#6ee7b7' : pr.kind === 'vehicle' ? '#7dd3fc' : '#cbd5e1';

    return `
      <g data-tac-id="${escapeHtml(pr.id)}" data-tac-label="${escapeHtml(labelTxt)}" data-tac-x="${cx.toFixed(1)}" data-tac-y="${cy.toFixed(1)}" style="cursor:pointer;">
        ${pr.kind === 'cover' && pr.cover === 'full' ? extra : ''}
        <rect x="${x0.toFixed(1)}" y="${y0.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${rx}" fill="${fill}" stroke="${isSel ? '#ffffff' : stroke}" stroke-width="${isSel ? '0.85' : strokeW}" ${dash} />
        ${!(pr.kind === 'cover' && pr.cover === 'full') ? extra : ''}
        ${isPinged ? `<circle class="map-ping-ring" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(Math.min(w, h) / 2 + 3.2).toFixed(1)}" fill="rgba(56,189,248,0.16)" stroke="#38bdf8" stroke-width="0.85" />` : ''}
        ${showLabel ? `<text x="${labelX.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" fill="${labelCol}" font-size="${(fontSize * 0.84).toFixed(2)}" font-weight="${isSel ? '700' : '500'}" font-family="JetBrains Mono, monospace">${escapeHtml(labelTxt)}</text>` : ''}
      </g>
    `;
  }).join('');

  const zonesSvg = zones.map((z) => {
    const cx = Number(z.x ?? 50);
    const cy = Number(z.y ?? 33);
    const r = Math.max(4, Number(z.r ?? 12));
    const isSel = z.id === selectedId;
    const isPinged = activePing?.targetId === z.id;
    const isSmoke = z.kind === 'smoke';
    const isSafe = z.kind === 'safe';
    const fill = isSmoke ? `url(#${clipPrefix}_smokeGrad)` : isSafe ? `url(#${clipPrefix}_safeGrad)` : `url(#${clipPrefix}_dangerGrad)`;
    const stroke = isSmoke ? '#cbd5e1' : isSafe ? '#22c55e' : '#ef4444';
    const labelTxt = String(z.label || z.id);
    const zFs = fontSize * 0.72;
    const zPillW = Math.min(34, Math.max(12, labelTxt.length * (zFs * 0.58) + 2.8));
    const zPillH = zFs + 1.2;
    const zLabelY = Math.min(64.5 - zPillH, cy + r - zPillH - 0.6);
    return `
      <g data-tac-id="${escapeHtml(z.id)}" data-tac-label="${escapeHtml(labelTxt)}" data-tac-x="${cx.toFixed(1)}" data-tac-y="${cy.toFixed(1)}" style="cursor:pointer;">
        <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${fill}" stroke="${isSel ? '#ffffff' : stroke}" stroke-opacity="${isSel ? '0.95' : '0.68'}" stroke-width="${isSel ? '0.75' : '0.42'}" stroke-dasharray="1.8 1.4" />
        ${isPinged ? `<circle class="map-ping-ring" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(r + 2.5).toFixed(1)}" fill="none" stroke="#38bdf8" stroke-width="0.9" />` : ''}
        <rect x="${(cx - zPillW / 2).toFixed(1)}" y="${zLabelY.toFixed(1)}" width="${zPillW.toFixed(1)}" height="${zPillH.toFixed(1)}" rx="0.8" fill="rgba(5,10,18,0.82)" stroke="${stroke}" stroke-opacity="0.5" stroke-width="0.24" />
        <text x="${cx.toFixed(1)}" y="${(zLabelY + zPillH - 0.78).toFixed(1)}" text-anchor="middle" fill="${isSmoke ? '#e2e8f0' : isSafe ? '#86efac' : '#fca5a5'}" font-size="${zFs.toFixed(2)}" font-weight="600" font-family="JetBrains Mono, monospace">${escapeHtml(labelTxt)}</text>
      </g>
    `;
  }).join('');

  const conesSvg = actors
    .filter((a) => Number.isFinite(Number(a.facing)) && Number.isFinite(Number(a.cone)))
    .map((a) => {
      const cx = Math.max(4, Math.min(96, Number(a.x ?? 50)));
      const cy = Math.max(5, Math.min(61, Number(a.y ?? 33)));
      const len = Number(a.cone);
      const deg = Number(a.facing);
      const halfSpread = 25;
      const rad1 = ((deg - halfSpread) * Math.PI) / 180;
      const rad2 = ((deg + halfSpread) * Math.PI) / 180;
      const x1 = cx + Math.cos(rad1) * len;
      const y1 = cy + Math.sin(rad1) * len;
      const x2 = cx + Math.cos(rad2) * len;
      const y2 = cy + Math.sin(rad2) * len;
      const fill = a.side === 'enemy' ? 'rgba(239,68,68,0.11)' : 'rgba(56,189,248,0.08)'; // v4.60: koniler soluk, jetonlar öne çıksın
      const stroke = a.side === 'enemy' ? 'rgba(248,113,113,0.32)' : 'rgba(125,211,252,0.24)';
      const cut = visionConeOutline(levelView, cx, cy, deg, len);
      if (cut) return `<path d="M ${cx.toFixed(1)} ${cy.toFixed(1)} ${cut.map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')} Z" fill="${fill}" stroke="${stroke}" stroke-width="0.26" pointer-events="none" data-cone-of="${escapeHtml(a.id)}" />`;
      return `<path d="M ${cx.toFixed(1)} ${cy.toFixed(1)} L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${len.toFixed(1)} ${len.toFixed(1)} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z" fill="${fill}" stroke="${stroke}" stroke-width="0.26" pointer-events="none" data-cone-of="${escapeHtml(a.id)}" />`;
    }).join('');

  const placedPills = [];
  const pillOverlaps = (box) => placedPills.some((p) => (
    box.x < p.x + p.w + 0.6 && box.x + box.w + 0.6 > p.x
    && box.y < p.y + p.h + 0.4 && box.y + box.h + 0.4 > p.y
  ));
  const labelsSvg = [];
  const drawOrder = elevated ? [...actorMeta].sort((a, b) => .14 * (a.cx - b.cx) + .88 * (a.cy - b.cy)) : actorMeta;
  const tokensSvg = drawOrder.map(({ a, cx, cy, crowded, hasNeighborBelow, hasNeighborAbove, tokR }) => {
    const isSel = a.id === selectedId;
    const isPinged = activePing?.targetId === a.id;
    const col = a.isMe ? '#f59e0b'
      : a.side === 'player' ? '#38bdf8'
      : a.side === 'enemy' ? '#ef4444'
      : a.suspicious ? '#f59e0b'
      : '#22c55e';
    const shortName = shortTacticalLabel(a.label || a.id, a.side);
    const labelFs = elevated ? fontSize * .61 : crowded ? fontSize * 0.72 : fontSize * 0.86;
    const pillW = Math.min(28, Math.max(roofFocus ? 5.5 : 7.6, shortName.length * (labelFs * 0.64) + 2.2));
    const pillH = labelFs + 1.15;
    const clampLx = (x) => Math.max(pillW / 2 + 0.8, Math.min(100 - pillW / 2 - 0.8, x));
    const clampLy = (y) => Math.max(2.6, Math.min(65 - pillH, y));
    const placeAbove = !elevated && ((hasNeighborBelow && !hasNeighborAbove) || cy > 57);
    const yBelow = clampLy(cy + (elevated ? .65 : tokR + .55));
    const yAbove = clampLy(cy - tokR - pillH - 0.55);
    // v4.60: kalabalıkta (3+ jeton) yalnız sen, seçili, işaretli ve düşman adı açık; diğerleri üstüne gelince görünür
    const nearCount = actorMeta.find((m) => m.a === a)?.nearCount || 0;
    const showPill = (large ? nearCount < 2 : !crowded) || a.isMe || isSel || isPinged || a.side === 'enemy';
    let lx = clampLx(cx);
    let ly = placeAbove ? yAbove : yBelow;
    if (showPill) {
      const candidates = [
        { x: clampLx(cx), y: placeAbove ? yAbove : yBelow },
        { x: clampLx(cx), y: placeAbove ? yBelow : yAbove },
        { x: clampLx(cx + tokR + pillW / 2 + 0.6), y: clampLy(cy - pillH / 2) },
        { x: clampLx(cx - tokR - pillW / 2 - 0.6), y: clampLy(cy - pillH / 2) },
        { x: clampLx(cx), y: clampLy(yBelow + pillH + 0.5) },
        { x: clampLx(cx), y: clampLy(yAbove - pillH - 0.5) }
      ];
      const chosen = candidates.find((c) => !pillOverlaps({ x: c.x - pillW / 2, y: c.y, w: pillW, h: pillH })) || candidates[0];
      lx = chosen.x;
      ly = chosen.y;
      placedPills.push({ x: lx - pillW / 2, y: ly, w: pillW, h: pillH });
    }
    const safeId = `${clipPrefix}_${String(a.id).replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    const pingTag = isPinged ? `📍 ${String(activePing.byName || '').split(/\s+/)[0].slice(0, 10)}` : '';
    const pingW = Math.min(30, Math.max(12, pingTag.length * (fontSize * 0.56) + 3.0));
    const pingY = Math.max(1.5, cy - tokR - (fontSize + 2.6));

    // v4.73: ad etiketi ve işaret rozeti jetonların ÜSTÜNDE ayrı katmanda (komşu jeton etiketi örtmez);
    // token-motion etiketi data-label-of ile jetonla birlikte kaydırır
    if (isPinged) {
      const badge = `<rect x="${(lx - pingW / 2).toFixed(1)}" y="${pingY.toFixed(1)}" width="${pingW.toFixed(1)}" height="${(fontSize + 1.4).toFixed(1)}" rx="0.9" fill="rgba(14,116,144,0.95)" stroke="#7dd3fc" stroke-width="0.3" />
        <text x="${lx.toFixed(1)}" y="${(pingY + fontSize + 0.45).toFixed(1)}" text-anchor="middle" fill="#f0f9ff" font-size="${(fontSize * 0.82).toFixed(2)}" font-weight="700" font-family="JetBrains Mono, monospace">${escapeHtml(pingTag)}</text>`;
      labelsSvg.push(`<g class="tac-ping-tag" data-label-of="${escapeHtml(a.id)}" pointer-events="none">${uprightTacticalMark(badge, cx, cy, camera)}</g>`);
    }
    const nameBadge = elevated ? `<text class="tac-actor-name" x="${lx.toFixed(1)}" y="${(ly + labelFs).toFixed(1)}" text-anchor="middle"
        fill="${a.isMe ? '#f5d89e' : '#e4edec'}" stroke="#162227" stroke-width=".26" paint-order="stroke" stroke-linejoin="round"
        font-size="${labelFs.toFixed(2)}" font-weight="700" font-family="JetBrains Mono, monospace">${escapeHtml(shortName)}</text>`
      : `<rect x="${(lx - pillW / 2).toFixed(1)}" y="${ly.toFixed(1)}" width="${pillW.toFixed(1)}" height="${pillH.toFixed(2)}" rx="0.85" fill="rgba(4,9,16,0.92)" stroke="${isSel ? '#ffffff' : col}" stroke-width="0.32" />
      <text x="${lx.toFixed(1)}" y="${(ly + pillH - 0.78).toFixed(1)}" text-anchor="middle" fill="${a.isMe ? '#fde68a' : '#f1f5f9'}" font-size="${labelFs.toFixed(2)}" font-weight="${a.isMe || isSel ? '700' : '600'}" font-family="JetBrains Mono, monospace">${escapeHtml(shortName)}</text>`;
    labelsSvg.push(`<g class="${showPill ? 'tac-pill' : 'tac-pill pill-hover-only'}" data-label-of="${escapeHtml(a.id)}"${a.alive === false ? ' opacity="0.45"' : ''} pointer-events="none">${uprightTacticalMark(nameBadge, cx, cy, camera)}</g>`);
    return `
      <g class="tac-token" data-tac-id="${escapeHtml(a.id)}" data-tac-label="${escapeHtml(a.label || a.id)}" data-tac-x="${cx.toFixed(1)}" data-tac-y="${cy.toFixed(1)}" style="cursor:${a.isMe ? 'grab' : 'pointer'};" opacity="${a.alive === false ? '0.45' : '1'}">
        <title>${escapeHtml(a.label || a.id)}${a.note ? ` — ${escapeHtml(a.note)}` : ''}</title>
        ${elevated ? uprightTacticalMark(`
          <g transform="translate(${cx} ${cy})">
            <rect class="tac-character-hit" x="${-1.65 * modelScale}" y="${-5.4 * modelScale}" width="${3.3 * modelScale}" height="${5.4 * modelScale + .5}" fill="transparent" />
            ${isPinged ? '<circle class="map-ping-ring" r="1.85" fill="none" stroke="#6edbed" stroke-width=".24" pointer-events="none" />' : ''}
            ${drawCharacterModel(a, { scale: modelScale, selected: isSel })}
          </g>`, cx, cy, camera) : uprightTacticalMark(`
        <circle cx="${cx.toFixed(1)}" cy="${(cy + 0.45).toFixed(1)}" r="${(tokR + 0.3).toFixed(2)}" fill="rgba(0,0,0,0.52)" pointer-events="none" />
        ${a.isMe && !compact ? `<circle class="map-pulse-ring" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(tokR + 1.7).toFixed(1)}" fill="none" stroke="${col}" stroke-width="0.58" />` : ''}
        ${isPinged ? `<circle class="map-ping-ring" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(tokR + 2.6).toFixed(1)}" fill="rgba(56,189,248,0.18)" stroke="#38bdf8" stroke-width="0.9" />` : ''}
        ${isSel ? `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(tokR + (compact ? 0.6 : 1.05)).toFixed(1)}" fill="none" stroke="#ffffff" stroke-width="${compact ? '0.25' : '0.6'}" />` : ''}
        <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${tokR.toFixed(2)}" fill="#0b1320" stroke="${col}" stroke-width="${compact ? '0.38' : crowded ? '0.68' : '0.78'}" />
        ${a.portrait
          ? `<image href="${escapeHtml(a.portrait)}" x="${(cx - tokR).toFixed(1)}" y="${(cy - tokR).toFixed(1)}" width="${(tokR * 2).toFixed(1)}" height="${(tokR * 2).toFixed(1)}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${safeId})" />`
          : renderTacticalTokenIconSvg(a, cx, cy, tokR, col, fontSize)}
        `, cx, cy, camera)}
      </g>
    `;
  }).join('');

  // v4.60: araç rozetleri — tıklayınca aracı seçer; takım kartının üstüne gelince ilgili rozet parlar
  const crewBadgesSvg = crews.map(({ vehicle: v, ids, names }) => {
    const fs = large ? 1.9 : 2.3;
    const text = `🚐 ${ids.length}`;
    const w = text.length * fs * 0.62 + 2.6;
    const h = fs + 1.3;
    const vx = Number(v.x ?? 50) + Math.max(4, Number(v.w ?? 14)) / 2;
    const vy = Number(v.y ?? 33) - Math.max(4, Number(v.h ?? 10)) / 2;
    const x = Math.max(1, Math.min(99 - w, vx - w * 0.6));
    const y = Math.max(1, Math.min(65 - h, vy - h * 0.6));
    return `<g class="vehicle-crew-badge" data-tac-id="${escapeHtml(v.id)}" data-tac-label="${escapeHtml(v.label || v.id)}" data-crew-ids="${escapeHtml(ids.join(' '))}"><title>${escapeHtml(`Araçta: ${names.join(', ')}`)}</title><rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${(h / 2).toFixed(2)}" fill="rgba(8,47,73,0.95)" stroke="#38bdf8" stroke-width="0.35" /><text x="${(x + w / 2).toFixed(1)}" y="${(y + h - 0.7).toFixed(1)}" text-anchor="middle" fill="#e0f2fe" font-size="${fs.toFixed(2)}" font-weight="700" font-family="JetBrains Mono, monospace">${escapeHtml(text)}</text></g>`;
  }).join('');

  const draft = tacticalMoveDraft();
  const combatTiles = tacticalCombatTiles();
  const tileLayer = combatTiles.length ? `<g class="tac-combat-tiles">
    ${combatTiles.map(({ x, y, cover }) => {
      const selected = draft?.target.x === x && draft.target.y === y;
      const size = COMBAT_TILE_SIZE - .32;
      const coverLabel = cover === 'full' ? 'Tam siper yanı' : cover === 'half' ? 'Yarım siper yanı' : 'Erişilebilir kare';
      return `<rect class="tac-combat-tile${selected ? ' is-selected' : ''}" data-tile-x="${x}" data-tile-y="${y}"${elevated ? ` data-tile-level="${level}"` : ''}${cover ? ` data-tile-cover="${cover}"` : ''}
        x="${x - size / 2}" y="${y - size / 2}" width="${size}" height="${size}" rx=".22"><title>${coverLabel}</title></rect>`;
    }).join('')}
  </g>` : '';

  // XCOM-style live dashed movement intent arrows (me = amber, teammates = cyan)
  const moveArrowsSvg = actorMeta
    .filter(({ a }) => a.side === 'player' && a.alive !== false)
    .map(({ a, cx, cy, tokR }) => {
      const mi = cleanMoveIntent(app.state?.players?.[a.id]?.moveIntent);
      if (!mi) return '';
      const players = app.state?.players || {};
      const plan = isCommittedMoveActive() ? resolveTacticalMove({
        tm,
        from: playerTacticalPos(tm, a.id, Object.values(players)),
        to: mi, budgetM: moveBudgetM(players[a.id])
      }) : null;
      if (plan?.stairs) return '';
      const tx = plan?.x ?? mi.x;
      const ty = plan?.y ?? mi.y;
      const dx = tx - cx;
      const dy = ty - cy;
      const dist = Math.hypot(dx, dy);
      const col = a.isMe ? '#f59e0b' : '#38bdf8';
      const markerId = `${clipPrefix}_${a.isMe ? 'arrowMe' : 'arrowAlly'}`;
      const distM = Math.max(1, Math.round(plan?.distanceM ?? dist * 0.5));
      const shortName = shortTacticalLabel(a.label || a.id, 'player');
      const tagText = a.isMe ? `~${distM}m` : `${shortName} ~${distM}m`;
      const tagFs = fontSize * 0.7;
      const tagW = Math.min(28, Math.max(8, tagText.length * (tagFs * 0.62) + 2.4));
      const tagH = tagFs + 1.1;
      const mx = Math.max(tagW / 2 + 1, Math.min(100 - tagW / 2 - 1, (cx + tx) / 2));
      const my = Math.max(2.5, Math.min(64 - tagH, (cy + ty) / 2 - tagH / 2));

      let lineSvg = '';
      if (plan?.path?.length > 2) {
        const points = plan.path.map((point) => `${point.x},${point.y}`).join(' ');
        lineSvg = `<polyline class="move-intent-line" points="${points}" fill="none" stroke="${col}" stroke-width="0.62" stroke-linejoin="round" stroke-dasharray="2.1 1.3" marker-end="url(#${markerId})" />`;
      } else if (dist > tokR + 2.2) {
        const ux = dx / dist;
        const uy = dy / dist;
        const sx = cx + ux * (tokR + 0.55);
        const sy = cy + uy * (tokR + 0.55);
        const ex = tx - ux * 1.4;
        const ey = ty - uy * 1.4;
        lineSvg = `
          <line x1="${sx.toFixed(1)}" y1="${sy.toFixed(1)}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}" stroke="${col}" stroke-width="1.35" stroke-linecap="round" opacity="0.22" />
          <line class="move-intent-line" x1="${sx.toFixed(1)}" y1="${sy.toFixed(1)}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}" stroke="${col}" stroke-width="0.62" stroke-dasharray="2.1 1.3" stroke-linecap="round" marker-end="url(#${markerId})" />
        `;
      }
      return `
        <g class="move-intent-group" pointer-events="none">
          ${lineSvg}
          <circle cx="${tx.toFixed(1)}" cy="${ty.toFixed(1)}" r="2.15" fill="${a.isMe ? 'rgba(245,158,11,0.16)' : 'rgba(56,189,248,0.14)'}" stroke="${col}" stroke-width="0.45" stroke-dasharray="1.1 0.85" />
          <path d="M ${(tx - 1.15).toFixed(1)} ${ty.toFixed(1)} L ${(tx + 1.15).toFixed(1)} ${ty.toFixed(1)} M ${tx.toFixed(1)} ${(ty - 1.15).toFixed(1)} L ${tx.toFixed(1)} ${(ty + 1.15).toFixed(1)}" stroke="${col}" stroke-width="0.38" stroke-linecap="round" />
          <circle cx="${tx.toFixed(1)}" cy="${ty.toFixed(1)}" r="0.52" fill="${col}" />
          ${dist >= 5 ? `<rect x="${(mx - tagW / 2).toFixed(1)}" y="${my.toFixed(1)}" width="${tagW.toFixed(1)}" height="${tagH.toFixed(1)}" rx="0.75" fill="rgba(4,9,16,0.9)" stroke="${col}" stroke-opacity="0.7" stroke-width="0.28" /><text x="${mx.toFixed(1)}" y="${(my + tagH - 0.72).toFixed(1)}" text-anchor="middle" fill="${a.isMe ? '#fde68a' : '#bae6fd'}" font-size="${tagFs.toFixed(2)}" font-weight="700" font-family="JetBrains Mono, monospace">${escapeHtml(tagText)}</text>` : ''}
        </g>
      `;
    }).join('');

  const draftSvg = draft && !draft.preview.stairs && (!elevated || mapLevel(draft.target) === level) ? `<g class="tac-combat-draft" pointer-events="none">${buildTacticalRouteSvg(
    draft.from, draft.preview, '', large, draft.preview.budgetM, draft.preview.path, false
  )}</g>` : '';
  const foreground = `${tileLayer}${spritesSvg}${propsSvg}${ground?.labels || ''}${zonesSvg}${buildFogSvg(levelView, large, level)}${buildNoiseSvg(large)}${conesSvg}${buildPatrolSvg(levelView, large)}${moveArrowsSvg}${draftSvg}${tokensSvg}${crewBadgesSvg}${buildInteractMarkersSvg(levelView, large)}<g class="tac-labels">${labelsSvg.join('')}</g><g class="tac-hover-ruler" pointer-events="none"></g><g class="tac-drag-preview" pointer-events="none"></g>`;
  if (elevated) {
    const roofFloors = level ? props.filter((prop) => prop.kind === 'floor').map((prop) => buildMapKitPiece(prop)).join('') : '';
    const otherLevelPlayer = allActors.find((actor) => actor.isMe && mapLevel(actor) !== level);
    const playerMarker = otherLevelPlayer ? drawPlayerOnOtherLevel(
      otherLevelPlayer, escapeHtml(`${shortTacticalLabel(otherLevelPlayer.label, 'player')} · ${mapLevel(otherLevelPlayer) ? 'Çatı' : 'Zemin'}`),
      drawCharacterModel(otherLevelPlayer, { scale: modelScale })
    ) : '';
    const previewRoute = draft?.preview.stairs ? `<g class="tac-combat-draft">${drawElevatedRoute(draft.preview.path)}</g>` : '';
    const committedRoutes = isCommittedMoveActive() ? allActors.map((actor) => {
      const player = app.state.players[actor.id];
      const target = cleanMoveIntent(player?.moveIntent);
      if (!target || target.level === undefined || mapLevel(actor) === target.level) return '';
      const path = resolveTacticalMove({ tm, from: actor, to: target, budgetM: moveBudgetM(player) })?.path;
      return drawElevatedRoute(path, actor.isMe ? '#f2bd71' : '#79cbd5');
    }).join('') : '';
    return `<defs>${sharedDefs}</defs>${drawElevatedTacticalView(tm.roof, level, bgSvg, `<g class="tac-elevated-art">${roofFloors}</g>` + foreground)}${committedRoutes}${previewRoute}${playerMarker}`;
  }
  const content = bgSvg + foreground;
  return `<defs>${sharedDefs}</defs>${railPreset ? drawInclinedTacticalView(content, clipPrefix) : content}`;
}
