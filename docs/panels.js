// Yan paneller: fısıltılar, haritalar, saha krokisi, dosya (codex)
// (docs/app.js'ten bölündü; ortak durum: state.js › app, DOM yardımcıları: dom.js)
import { $, escapeHtml, showToast } from './dom.js';
import { defaultOfflineState } from './host.js';
import { TACTICAL_M_PER_UNIT, buildTacticalInspectData, cleanMoveIntent, npcBackgroundNotes, npcProfileInfo, npcSeenInfo } from './items.js';
import { COMBAT_TILE_SIZE } from './map-movement.js';
import { syncTacticalKeyboardUi, viewedTacticalLevel } from './keyboard-movement.js';
import { sameMapLevel } from './map-height.js';
import { renderComposerMapTarget } from './composer.js';
import { resolveMediaUrl } from './p2p-media.js';
import { isCommittedMoveActive, syncStageLayout } from './stage-layout.js';
import { interactButtonHtml } from './explore.js';
import { WORLD_MAP_H, WORLD_MAP_W, placeSectorLabels, worldMapView } from './world-map.js';
import { buildTacticalMapSvgContent, renderTacticalTokenIconSvg, resolveTacticalActors } from './tactical-svg.js';
import { paintTacticalSvg, resetTokenMotion } from './token-motion.js';
import { hideWorkshopView } from './workshop-view.js';
import { renderUnitsPanel } from './units-panel.js';
import { app, audio } from './state.js';
import { REGION_ATLAS_ANCHORS, REGION_ATLAS_IMAGE, REGION_ATLAS_VIEWBOX, regionalMapView } from './region-atlas.js';

function whisperKey(w) {
  return w?.id || `${w?.turn ?? 0}:${w?.kind || 'gm'}:${w?.from || ''}:${String(w?.text || '').slice(0, 64)}`;
}

export function renderWhisperAlert() {
  const banner = $('whisperAlertBanner');
  if (!banner) return;
  const count = Number(app.whisperAlertCount || 0);
  banner.classList.toggle('hidden', count <= 0);
  if (count <= 0) return;
  const textEl = $('whisperAlertText');
  if (!textEl) return;
  const suffix = count > 1 ? ` (${count})` : '';
  if (app.whisperAlertIsGm) {
    textEl.textContent = `Sana özel yeni bir GM gözlemi geldi${suffix} — okumak için tıkla`;
  } else {
    const sender = app.whisperAlertFrom || 'Bir takım arkadaşın';
    textEl.textContent = `${sender} sana gizli fısıltı gönderdi${suffix} — okumak için tıkla`;
  }
}

export function clearWhisperAlert() {
  app.whisperAlertCount = 0;
  app.whisperAlertFrom = '';
  renderWhisperAlert();
}

export function syncMyWhispers(nextList, { initial = false } = {}) {
  const list = Array.isArray(nextList) ? nextList : [];
  if (initial || !app.didInitialWhispers) {
    for (const w of list) app.seenWhisperIds.add(whisperKey(w));
    app.myWhispers = list;
    app.didInitialWhispers = true;
    renderWhisperAlert();
    return 0;
  }
  const freshIncoming = [];
  for (const w of list) {
    const key = whisperKey(w);
    if (!app.seenWhisperIds.has(key)) {
      app.seenWhisperIds.add(key);
      if (w?.kind !== 'p2p_sent') freshIncoming.push(w);
    }
  }
  app.myWhispers = list;
  if (freshIncoming.length > 0) {
    const latest = freshIncoming[freshIncoming.length - 1];
    const isGm = latest.kind !== 'p2p';
    app.unreadWhispers += freshIncoming.length;
    app.whisperAlertCount = (app.whisperAlertCount || 0) + freshIncoming.length;
    app.whisperAlertIsGm = isGm;
    app.whisperAlertFrom = isGm
      ? ''
      : String(latest.from || '').replace(/^🤫\s*/, '').replace(/\s*\(SADECE SANA\)$/i, '').trim();
    audio.playWhisperPing();
    showToast(isGm
      ? '🤫 Sana özel yeni bir GM gözlemi geldi!'
      : `🤫 ${app.whisperAlertFrom || 'Takım arkadaşın'} sana gizli fısıltı gönderdi!`);
    renderWhisperAlert();
  }
  return freshIncoming.length;
}

export function renderWhispers() {
  // v4.60: nokta yerine okunmamış sayısı (kroki modunda fısıltı şeridi gizli; haber bu rozetle gelir)
  const dot = $('whisperDot');
  const unread = Number(app.unreadWhispers || 0);
  dot.classList.toggle('hidden', unread === 0 || app.activeTab === 'whispers');
  dot.classList.add('tab-count');
  dot.textContent = unread > 9 ? '9+' : String(unread);
  renderWhisperAlert();

  // Populate P2P whisper target dropdown
  const sel = $('whisperTargetSelect');
  const prevTarget = sel.value;
  const others = Object.values(app.state?.players || {}).filter((p) => p.id !== app.myPlayerId);
  if (others.length === 0) {
    sel.innerHTML = '<option value="">Fısıldamak için başka oyuncu yok</option>';
    sel.disabled = true;
    $('whisperInput').disabled = true;
    $('btnSendWhisper').disabled = true;
  } else {
    sel.disabled = false;
    $('whisperInput').disabled = false;
    $('btnSendWhisper').disabled = false;
    sel.innerHTML = others.map((p) => `<option value="${escapeHtml(p.id)}">Kime: ${escapeHtml(p.name)}</option>`).join('');
    if (others.some((p) => p.id === prevTarget)) sel.value = prevTarget;
  }

  const list = app.myWhispers || [];
  if (list.length === 0) {
    $('whisperList').innerHTML = `
      <div class="mono" style="font-size:0.78rem; color:var(--text-dim); padding:10px; text-align:center;">
        Henüz gizli bir GM gözlemi veya oyuncu fısıltısı yok.
      </div>
    `;
    return;
  }
  const maxTurn = list.reduce((m, w) => Math.max(m, Number(w.turn || 0)), 0);
  $('whisperList').innerHTML = [...list].reverse().map((w, idx) => {
    const isFresh = idx === 0 && w.kind !== 'p2p_sent' && (Number(w.turn || 0) >= maxTurn) && maxTurn >= (app.state?.turnNumber || 0) - 1;
    const kindCls = w.kind === 'p2p' ? 'is-p2p' : w.kind === 'p2p_sent' ? 'is-p2p-sent' : '';
    return `
      <div class="whisper-card ${kindCls} ${isFresh ? 'is-fresh' : 'is-old'}">
        <div class="whisper-from" style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
          <span>${w.kind ? '' : '📡 '}${escapeHtml(w.from || 'GİZLİ KANAL')} · T#${w.turn ?? 0}</span>
          ${isFresh ? '<span class="badge amber">YENİ</span>' : ''}
        </div>
        <div style="white-space:pre-line;">${escapeHtml(w.text)}</div>
      </div>
    `;
  }).join('');
}

export function localNodePos(n) {
  const x = Math.max(8, Math.min(92, Number(n.x ?? 50)));
  const y = 7 + (Math.max(0, Math.min(100, Number(n.y ?? 50))) * 0.52);
  return { x, y };
}

export function buildLocalMapSvgContent(m, selectedId, large = false) {
  const nodes = m.nodes || [];
  const edges = m.edges || [];
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));

  const backdropSvg = `
    <image href="assets/map_sector04.jpg" x="0" y="0" width="100" height="66" preserveAspectRatio="xMidYMid slice" opacity="0.88" />
    <rect x="0" y="0" width="100" height="66" fill="rgba(4,9,16,0.22)" />
    <g stroke="rgba(56,189,248,0.12)" stroke-width="0.22">
      <line x1="0" y1="16.5" x2="100" y2="16.5" />
      <line x1="0" y1="33" x2="100" y2="33" />
      <line x1="0" y1="49.5" x2="100" y2="49.5" />
      <line x1="25" y1="0" x2="25" y2="66" />
      <line x1="50" y1="0" x2="50" y2="66" />
      <line x1="75" y1="0" x2="75" y2="66" />
    </g>
  `;

  const linesSvg = edges.map(([a, b]) => {
    const na = byId[a];
    const nb = byId[b];
    if (!na || !nb) return '';
    const pa = localNodePos(na);
    const pb = localNodePos(nb);
    const dashed = na.status === 'unknown' || nb.status === 'unknown' || na.status === 'rumor' || nb.status === 'rumor';
    return `
      <line x1="${pa.x.toFixed(1)}" y1="${pa.y.toFixed(1)}" x2="${pb.x.toFixed(1)}" y2="${pb.y.toFixed(1)}" stroke="rgba(4,8,14,0.85)" stroke-width="${large ? '1.8' : '2.0'}" stroke-linecap="round" />
      <line x1="${pa.x.toFixed(1)}" y1="${pa.y.toFixed(1)}" x2="${pb.x.toFixed(1)}" y2="${pb.y.toFixed(1)}" stroke="${dashed ? 'rgba(148,163,184,0.55)' : 'rgba(56,189,248,0.85)'}" stroke-width="${large ? '0.85' : '1.0'}" ${dashed ? 'stroke-dasharray="2.2 1.8"' : ''} stroke-linecap="round" />
    `;
  }).join('');

  const colorFor = (n) => {
    if (n.status === 'current') return '#f59e0b';
    if (n.type === 'danger') return '#ef4444';
    if (n.type === 'objective' || n.status === 'rumor') return '#38bdf8';
    if (n.status === 'visited' || n.type === 'safe') return '#22c55e';
    return '#94a3b8';
  };

  const fontSize = large ? 2.45 : 2.9;
  const rMain = large ? 2.1 : 2.5;
  const activePing = app.activeMapPing?.mode === 'local' ? app.activeMapPing : null;
  const nodesSvg = nodes.map((n) => {
    const col = colorFor(n);
    const p = localNodePos(n);
    const isSel = n.id === selectedId;
    const isCur = n.status === 'current';
    const isPinged = activePing?.targetId === n.id;
    const label = String(n.label || n.id);
    const pillW = Math.min(44, Math.max(14, label.length * (fontSize * 0.62) + 3.2));
    const pillH = fontSize + 2.0;
    const lx = Math.max(pillW / 2 + 1.5, Math.min(100 - pillW / 2 - 1.5, p.x));
    const ly = p.y > 54 ? p.y - rMain - pillH - 1.2 : p.y + rMain + 1.4;
    const pingTag = isPinged ? `📍 ${String(activePing.byName || '').split(/\s+/)[0].slice(0, 12)}` : '';
    const pingW = Math.min(34, Math.max(14, pingTag.length * (fontSize * 0.58) + 3.5));
    const pingY = Math.max(2, p.y - rMain - (fontSize + 3.2));
    return `
      <g class="map-node" data-node="${escapeHtml(n.id)}" data-node-label="${escapeHtml(label)}" style="cursor:pointer;">
        ${isCur ? `<circle class="map-pulse-ring" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(rMain + 2.4).toFixed(1)}" fill="none" stroke="${col}" stroke-width="0.65" />` : ''}
        ${isPinged ? `<circle class="map-ping-ring" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(rMain + 3.4).toFixed(1)}" fill="rgba(56,189,248,0.18)" stroke="#38bdf8" stroke-width="0.95" />` : ''}
        ${n.type === 'danger' ? `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(rMain + 3.8).toFixed(1)}" fill="rgba(239,68,68,0.14)" stroke="rgba(239,68,68,0.4)" stroke-width="0.35" stroke-dasharray="1.4 1.2" />` : ''}
        ${isSel ? `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(rMain + 1.4).toFixed(1)}" fill="none" stroke="#ffffff" stroke-width="0.55" />` : ''}
        <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${rMain}" fill="${col}" stroke="#04080e" stroke-width="0.7" />
        ${isPinged ? `<rect x="${(lx - pingW / 2).toFixed(1)}" y="${pingY.toFixed(1)}" width="${pingW.toFixed(1)}" height="${(fontSize + 1.6).toFixed(1)}" rx="1.1" fill="rgba(14,116,144,0.95)" stroke="#7dd3fc" stroke-width="0.35" /><text x="${lx.toFixed(1)}" y="${(pingY + fontSize + 0.55).toFixed(1)}" text-anchor="middle" fill="#f0f9ff" font-size="${(fontSize * 0.88).toFixed(2)}" font-weight="700" font-family="JetBrains Mono, monospace">${escapeHtml(pingTag)}</text>` : ''}
        <rect x="${(lx - pillW / 2).toFixed(1)}" y="${ly.toFixed(1)}" width="${pillW.toFixed(1)}" height="${pillH.toFixed(1)}" rx="1.2" fill="rgba(5,10,18,0.88)" stroke="${isSel ? 'rgba(255,255,255,0.65)' : 'rgba(56,189,248,0.32)'}" stroke-width="0.32" />
        <text x="${lx.toFixed(1)}" y="${(ly + pillH - 1.15).toFixed(1)}" text-anchor="middle" fill="${isCur ? '#fde68a' : '#e2ecf5'}" font-size="${fontSize}" font-weight="${isCur || isSel ? '700' : '500'}" font-family="JetBrains Mono, monospace">${escapeHtml(label)}</text>
      </g>
    `;
  }).join('');

  return backdropSvg + linesSvg + nodesSvg;
}

export function buildRegionalAtlasSvgContent(map, selectedId, ping = null) {
  const art = `<image href="${REGION_ATLAS_IMAGE}" width="1053" height="1494" />`;
  const markers = map.nodes.map(n => {
    const anchor = Object.hasOwn(REGION_ATLAS_ANCHORS, n.id) ? REGION_ATLAS_ANCHORS[n.id] : null;
    if (!anchor) return '';
    const { x, y, label: [lx, ly, w, h] } = anchor;
    const sel = n.id === selectedId;
    const current = n.status === 'current';
    const isPinged = ping?.targetId === n.id;
    const ink = current ? '#fbbf69' : n.type === 'danger' ? '#f38b77' : '#d7edf1';
    return `
      <g class="map-node atlas-node" role="button" tabindex="0" aria-label="${escapeHtml(n.label || n.id)}"
          data-node="${escapeHtml(n.id)}" data-node-label="${escapeHtml(n.label || n.id)}" style="cursor:pointer">
        <title>${escapeHtml(n.label || n.id)}</title>
        <rect x="${lx}" y="${ly}" width="${w}" height="${h}" rx="5" fill="transparent" pointer-events="all" />
        <circle cx="${x}" cy="${y}" r="27" fill="transparent" pointer-events="all" />
        ${current ? `<circle class="map-pulse-ring" cx="${x}" cy="${y}" r="19" stroke="${ink}" fill="none" stroke-width="2.7" pointer-events="none" />` : ''}
        ${isPinged ? `<circle class="map-ping-ring" cx="${x}" cy="${y}" r="24" stroke="#38bdf8" fill="rgba(56,189,248,0.16)" stroke-width="4" pointer-events="none" />` : ''}
        ${sel ? `<circle cx="${x}" cy="${y}" r="11" stroke="#edf8fb" fill="none" stroke-width="2.5" pointer-events="none" />` : ''}
        <circle cx="${x}" cy="${y}" r="${current ? 6 : 4}" fill="${ink}" stroke="#0c161d" stroke-width="2" pointer-events="none" />
      </g>
    `;
  }).join('');
  return art + markers;
}

function setRegionalMapFrame(svg, atlas) {
  svg.classList.toggle('map-atlas-svg', Boolean(atlas));
  svg.setAttribute('viewBox', atlas ? REGION_ATLAS_VIEWBOX : '0 0 100 66');
}

function paintRegionalMap(svg, map, selection, large) {
  setRegionalMapFrame(svg, map.atlas);
  const ping = app.activeMapPing?.mode === 'local' ? app.activeMapPing : null;
  svg.innerHTML = map.atlas
    ? buildRegionalAtlasSvgContent(map, selection, ping)
    : buildLocalMapSvgContent(map, selection, large);
}

function atlasOtherLocations(map) {
  const other = map.atlas ? map.nodes.filter(n => !Object.hasOwn(REGION_ATLAS_ANCHORS, n.id)) : [];
  if (!other.length) return '';
  return `<div class="atlas-extra-locations"><span>Diğer konumlar</span>${other.map(n =>
    `<button type="button" class="btn-sm" data-node="${escapeHtml(n.id)}" data-node-label="${escapeHtml(n.label || n.id)}">${escapeHtml(n.label || n.id)}</button>`
  ).join('')}</div>`;
}

export function formatLocalNodeDetailHtml(node, map = null) {
  if (!node) return 'Detay görmek için haritadaki bir noktaya tıkla.';
  const stMap = {
    current: { text: 'AKTİF KONUM', cls: 'amber' },
    visited: { text: 'KEŞFEDİLDİ', cls: 'green' },
    rumor: { text: 'SÖYLENTİ / HEDEF', cls: 'cyan' },
    unknown: { text: 'BİLİNMEYEN', cls: '' }
  };
  const tpMap = {
    danger: { text: '⚠ TEHLİKE', cls: 'red' },
    safe: { text: '🛡️ GÜVENLİ', cls: 'green' },
    objective: { text: '🎯 HEDEF', cls: 'cyan' }
  };
  const st = stMap[node.status] || stMap.unknown;
  const tp = tpMap[node.type] || null;
  const adjacent = map?.atlas ? (map.edges || []).flatMap(([a, b]) => a === node.id ? [b] : b === node.id ? [a] : []) : [];
  const names = [...new Set(adjacent)].map(id => map.nodes.find(n => n.id === id)?.label).filter(Boolean);
  return `
    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap; margin-bottom:6px;">
      <strong style="color:var(--text); font-size:0.88rem;">${escapeHtml(node.label)}</strong>
      <div style="display:flex; gap:4px; flex-wrap:wrap;">
        <span class="badge ${st.cls}">${st.text}</span>
        ${tp ? `<span class="badge ${tp.cls}">${tp.text}</span>` : ''}
      </div>
    </div>
    <div style="font-size:0.79rem; line-height:1.48; color:var(--text-dim);">${escapeHtml(node.desc || 'Henüz saha raporu yok.')}</div>
    ${names.length ? `<div class="atlas-adjacent">Bilinen bağlantılar: ${escapeHtml(names.join(' · '))}</div>` : ''}
    <button type="button" class="btn-sm map-ping-btn" data-ping-mode="local" data-ping-target="${escapeHtml(node.id)}" data-ping-label="${escapeHtml(node.label)}" title="Bu noktayı tüm ekibin haritasında yanıp sönen radar piniyle işaretle (haritada sağ tıkla da yapabilirsin)">📍 Ekibe İşaretle (Ping)</button>
  `;
}

export function buildWorldMapSvgContent(rawWm, selectedId, large = false) {
  const wm = worldMapView(rawWm); // v4.55: eski çerçevedeki koordinatlar görsele oturtulur
  const sectors = wm?.sectors || [];
  const links = wm?.links || [];
  const byId = Object.fromEntries(sectors.map((s) => [s.id, s]));

  const backdropSvg = `
    <image href="assets/map_world_tactical.jpg" x="0" y="0" width="${WORLD_MAP_W}" height="${WORLD_MAP_H}" preserveAspectRatio="none" opacity="0.92" />
    <rect x="0" y="0" width="${WORLD_MAP_W}" height="${WORLD_MAP_H}" fill="rgba(4,8,15,0.18)" />
  `;

  const linksSvg = links.map(([a, b]) => {
    const sa = byId[a];
    const sb = byId[b];
    if (!sa || !sb) return '';
    const active = sa.status !== 'locked' && sb.status !== 'locked';
    return `<line x1="${sa.x}" y1="${sa.y}" x2="${sb.x}" y2="${sb.y}" stroke="${active ? 'rgba(56,189,248,0.72)' : 'rgba(148,163,184,0.28)'}" stroke-width="${active ? '0.65' : '0.4'}" ${active ? '' : 'stroke-dasharray="1.4 1.4"'} />`;
  }).join('');

  const colorFor = (s) => {
    if (s.status === 'current') return '#f59e0b';
    if (s.status === 'liberated') return '#22c55e';
    if (s.status === 'hostile') return '#ef4444';
    if (s.status === 'rumor' || s.status === 'unlocked') return '#38bdf8';
    return '#94a3b8';
  };

  const fs = large ? 2.2 : 2.6;
  const activePing = app.activeMapPing?.mode === 'world' ? app.activeMapPing : null;
  // v4.55: komşu sektörlerin etiketleri birbirini ve noktaları örtmesin (S-04, KULE, KIRSAL yan yana)
  const labelWidth = (s) => Math.max(9.5, String(s.short || s.id).length * (fs * 0.65) + 2.6);
  const labelBoxes = placeSectorLabels(sectors, (s) => ({ w: labelWidth(s), h: fs + 1.5 }));
  const nodesSvg = sectors.map((s) => {
    const col = colorFor(s);
    const isSel = s.id === selectedId;
    const isCur = s.status === 'current';
    const isPinged = activePing?.targetId === s.id;
    const shortTxt = String(s.short || s.id);
    const pw = Math.max(9.5, shortTxt.length * (fs * 0.65) + 2.6);
    const ph = fs + 1.5;
    const pingTag = isPinged ? `📍 ${String(activePing.byName || '').split(/\s+/)[0].slice(0, 10)}` : '';
    const pingW = Math.min(30, Math.max(12, pingTag.length * (fs * 0.58) + 3.2));
    const labelBox = labelBoxes.get(s.id) || { x: s.x - pw / 2, y: s.y + 2.3, w: pw, h: ph };
    const pingY = Math.max(1.5, s.y - 3.6 - (fs + 1.4));
    return `
      <g data-world-sector="${escapeHtml(s.id)}" data-sector-label="${escapeHtml(s.name || shortTxt)}" style="cursor:pointer;">
        ${isCur ? `<circle class="map-pulse-ring" cx="${s.x}" cy="${s.y}" r="3.8" fill="none" stroke="${col}" stroke-width="0.6" />` : ''}
        ${isPinged ? `<circle class="map-ping-ring" cx="${s.x}" cy="${s.y}" r="4.6" fill="rgba(56,189,248,0.2)" stroke="#38bdf8" stroke-width="0.85" />` : ''}
        ${isSel ? `<circle cx="${s.x}" cy="${s.y}" r="2.7" fill="none" stroke="#ffffff" stroke-width="0.55" />` : ''}
        <circle cx="${s.x}" cy="${s.y}" r="1.75" fill="${col}" stroke="#04080e" stroke-width="0.5" />
        ${isPinged ? `<rect x="${(s.x - pingW / 2).toFixed(1)}" y="${pingY.toFixed(1)}" width="${pingW.toFixed(1)}" height="${(fs + 1.4).toFixed(1)}" rx="0.9" fill="rgba(14,116,144,0.95)" stroke="#7dd3fc" stroke-width="0.3" /><text x="${s.x}" y="${(pingY + fs + 0.45).toFixed(1)}" text-anchor="middle" fill="#f0f9ff" font-size="${(fs * 0.85).toFixed(2)}" font-weight="700" font-family="JetBrains Mono, monospace">${escapeHtml(pingTag)}</text>` : ''}
        <rect x="${labelBox.x.toFixed(1)}" y="${labelBox.y.toFixed(1)}" width="${pw.toFixed(1)}" height="${ph.toFixed(1)}" rx="0.9" fill="rgba(4,9,16,0.85)" stroke="${isSel ? 'rgba(255,255,255,0.65)' : 'rgba(56,189,248,0.25)'}" stroke-width="0.25" />
        <text x="${(labelBox.x + pw / 2).toFixed(1)}" y="${(labelBox.y + ph - 0.9).toFixed(1)}" text-anchor="middle" fill="${s.status === 'locked' ? '#94a3b8' : '#f1f5f9'}" font-size="${fs}" font-weight="${isCur || isSel ? '700' : '500'}" font-family="JetBrains Mono, monospace">${escapeHtml(shortTxt)}</text>
      </g>
    `;
  }).join('');

  return backdropSvg + linksSvg + nodesSvg;
}

export function formatWorldSectorDetailHtml(sel) {
  if (!sel) return 'Detay görmek için bir küresel sektöre tıkla.';
  const statusMap = {
    current: { text: 'AKTİF KONUM', cls: 'amber' },
    hostile: { text: 'AĞIR İŞGAL', cls: 'red' },
    rumor: { text: 'SİNYAL / KEŞİF', cls: 'cyan' },
    unlocked: { text: 'OPERASYONA AÇIK', cls: 'cyan' },
    liberated: { text: 'KURTARILDI', cls: 'green' },
    locked: { text: 'BAĞLANTI YOK', cls: '' }
  };
  const st = statusMap[sel.status] || statusMap.locked;
  const ctrl = Math.max(0, Math.min(100, Number(sel.control ?? 50)));
  const ctrlCls = ctrl >= 75 ? 'fill-hp-low' : ctrl >= 45 ? 'fill-hp-mid' : 'fill-hp-high';
  return `
    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:4px; flex-wrap:wrap;">
      <strong style="color:var(--text); font-size:0.86rem;">${escapeHtml(sel.name)}</strong>
      <span class="badge ${st.cls}">${st.text}</span>
    </div>
    <div class="mono" style="font-size:0.68rem; color:var(--cyan); margin-bottom:6px;">
      ${escapeHtml(sel.kind || '')} · Direniş: ${escapeHtml(sel.resistance || 'Bilinmiyor')}
    </div>
    ${sel.place ? `<div class="mono sector-place">📍 ${escapeHtml(sel.place)}</div>` : ''}
    <div class="control-bar-wrap">
      <div class="mini-bar-label"><span>İMPARATORLUK KONTROLÜ</span><span>%${ctrl}</span></div>
      <div class="mini-bar"><div class="mini-bar-fill ${ctrlCls}" style="width:${ctrl}%"></div></div>
    </div>
    <div style="font-size:0.78rem; line-height:1.45; margin-top:6px; color:var(--text-dim);">${escapeHtml(sel.desc || '')}</div>
    <button type="button" class="btn-sm map-ping-btn" data-ping-mode="world" data-ping-target="${escapeHtml(sel.id)}" data-ping-label="${escapeHtml(sel.name)}" title="Bu sektörü ekibin haritasında işaretle">📍 Ekibe İşaretle (Ping)</button>
  `;
}

export function formatTacticalDetailHtml(tm, selectedId) {
  if (!tm || typeof tm !== 'object') {
    return '<span style="color:var(--text-dim);">Kroki eklendiğinde burada görünür.</span>';
  }
  const actors = resolveTacticalActors(tm);
  const myActor = actors.find((a) => a.isMe) || actors.find((a) => a.side === 'player') || null;
  const props = Array.isArray(tm.props) ? tm.props : [];
  const zones = Array.isArray(tm.zones) ? tm.zones : [];

  let item = actors.find((a) => a.id === selectedId);
  let category = 'token';
  if (!item) {
    item = props.find((p) => p.id === selectedId);
    category = 'prop';
  }
  if (!item) {
    item = zones.find((z) => z.id === selectedId);
    category = 'zone';
  }
  if (!item) {
    return 'Konum, mesafe veya siper görmek için krokide bir nesneye/aktöre tıkla.';
  }

  const badges = [];
  let inspectPreview = null;
  if (category === 'token') {
    const player = item.side === 'player' ? app.state?.players?.[item.id] : null;
    inspectPreview = buildTacticalInspectData({
      token: item,
      combatEnemy: item._combatEnemy || null,
      npc: item._npc || null,
      player,
      myActor
    });
    if (item.isMe) badges.push('<span class="badge amber">SEN</span>');
    else if (item.side === 'player') badges.push('<span class="badge cyan">EKİP</span>');
    else if (item.side === 'enemy') badges.push('<span class="badge red">⚠ DÜŞMAN</span>');
    else if (item.suspicious) badges.push('<span class="badge amber">⚠ ŞÜPHELİ / GERGİN</span>');
    else badges.push('<span class="badge green">DOST / NPC</span>');
    if (Number.isFinite(item.hp) && Number.isFinite(item.maxHp)) {
      badges.push(`<span class="badge">HP ${item.hp}/${item.maxHp}</span>`);
    }
    if (inspectPreview?.armor !== null && inspectPreview?.armor !== undefined && inspectPreview.armor !== 0) {
      badges.push(`<span class="badge">🛡️ Zırh ${escapeHtml(String(inspectPreview.armor))}</span>`);
    }
    if (item.cover && item.cover !== 'open') {
      badges.push(`<span class="badge cyan">🧱 ${item.cover === 'full' ? 'TAM SİPER' : 'YARIM SİPER'}</span>`);
    }
    if (inspectPreview?.weaknesses?.length) {
      badges.push(`<span class="badge amber" title="${escapeHtml(inspectPreview.weaknesses.join(', '))}">⚡ ${inspectPreview.weaknesses.length} Zayıflık</span>`);
    } else if (inspectPreview?.hiddenWeakness) {
      badges.push('<span class="badge" title="İncele → Zayıf Nokta Ara ile açılabilir">🔒 Gizli Zayıflık</span>');
    }
  } else if (category === 'prop') {
    const kindLabels = {
      vehicle: { text: '🚐 ARAÇ', cls: 'cyan' },
      cover: { text: '🧱 SİPER', cls: '' },
      exit: { text: '🚪 ÇIKIŞ / KAÇIŞ', cls: 'green' },
      road: { text: '🛣️ YOL', cls: '' },
      obstacle: { text: '🚧 ENGEL', cls: 'amber' },
      door: item.open ? { text: '🚪 AÇIK KAPI', cls: 'green' } : item.locked ? { text: '🔒 KİLİTLİ KAPI', cls: 'amber' } : { text: '🚪 KAPALI KAPI', cls: '' }
    };
    const kl = kindLabels[item.kind] || { text: 'NESNE', cls: '' };
    badges.push(`<span class="badge ${kl.cls}">${kl.text}</span>`);
    if (item.cover === 'full') badges.push('<span class="badge green">🛡️ TAM SİPER</span>');
    else if (item.cover === 'half') badges.push('<span class="badge cyan">🛡️ YARIM SİPER</span>');
  } else {
    const zBadge = item.kind === 'smoke'
      ? '<span class="badge">💨 DUMAN</span>'
      : item.kind === 'safe'
        ? '<span class="badge green">🛡️ GÜVENLİ ALAN</span>'
        : '<span class="badge red">⚠ TEHLİKE ALANI</span>';
    badges.push(zBadge);
  }

  if (myActor && item.id !== myActor.id && Number.isFinite(Number(item.x)) && Number.isFinite(Number(item.y))) {
    const distM = Math.max(1, Math.round(Math.hypot(Number(item.x) - Number(myActor.x), Number(item.y) - Number(myActor.y)) * 0.5));
    badges.push(`<span class="badge amber">📏 ~${distM}m</span>`);
  }

  const label = item.label || item.id;
  const desc = item.note || item.desc || (category === 'token' ? 'Anlık saha konumu.' : 'Sahne detayı.');
  let actionSnippet = `${label} yönüne odaklanıyorum: `;
  if (category === 'token' && item.side === 'enemy') {
    actionSnippet = `${label} hedefine karşı hamle yapıyorum: `;
  } else if (category === 'prop' && (item.cover || item.kind === 'vehicle' || item.kind === 'cover')) {
    actionSnippet = `${label} arkasına siper alıyorum: `;
  } else if (category === 'prop' && item.kind === 'exit') {
    actionSnippet = `${label} üzerinden ilerliyorum: `;
  }

  const canMoveToItem = !item.isMe && app.state?.phase === 'playing' && app.state?.players?.[app.myPlayerId]?.alive !== false
    && Number.isFinite(Number(item.x)) && Number.isFinite(Number(item.y));
  const actionBtnLabel = category === 'token' && item.side === 'enemy' ? '✍️ Hedef Al' : '✍️ Aksiyon';

  return `
    <div class="tac-detail-head">
      <strong class="tac-detail-name">${escapeHtml(label)}</strong>
      ${category === 'token' ? `<button type="button" class="btn-xs btn-inspect-tactical" data-inspect-tactical="${escapeHtml(item.id)}" title="Taktiksel inceleme kartını aç (krokide çift tıkla)">🔍 İncele</button>` : ''}
    </div>
    ${badges.length ? `<div class="tac-detail-badges">${badges.join('')}</div>` : ''}
    <div class="tac-detail-desc">${escapeHtml(desc)}</div>
    <div class="tactical-detail-actions">
      ${interactButtonHtml(tm, item.id)}
      ${canMoveToItem ? `<button type="button" class="btn-xs btn-move-here" data-move-x="${Number(item.x)}" data-move-y="${Number(item.y)}" data-move-label="${escapeHtml(label)}" title="Krokide buraya kesikli hareket oku bırak (takım ve GM görür)">🎯 İlerle</button>` : ''}
      <button type="button" class="btn-xs map-ping-btn" data-ping-mode="tactical" data-ping-target="${escapeHtml(item.id)}" data-ping-label="${escapeHtml(label)}" title="Bu hedefi tüm ekibin krokisinde işaretle">📍 Ping</button>
      ${!item.isMe ? `<button type="button" class="btn-xs" data-tac-action="${escapeHtml(actionSnippet)}" title="Bu konumu/hedefi aksiyon kutuna ekle">${actionBtnLabel}</button>` : ''}
    </div>
  `;
}

export function renderTacticalInspectModal() {
  const modal = $('tacticalInspectModal');
  const body = $('tacticalInspectBody');
  if (!modal || !body || modal.classList.contains('hidden')) return;
  const targetId = app.inspectedTacticalId;
  const tm = app.state?.tacticalMap || null;
  if (!tm || !targetId) {
    closeTacticalInspectModal();
    return;
  }
  const actors = resolveTacticalActors(tm);
  const myActor = actors.find((a) => a.isMe) || actors.find((a) => a.side === 'player') || null;
  const token = actors.find((a) => a.id === targetId);
  if (!token) {
    closeTacticalInspectModal();
    return;
  }
  const player = token.side === 'player' ? app.state?.players?.[token.id] : null;
  const info = buildTacticalInspectData({
    token,
    combatEnemy: token._combatEnemy || null,
    npc: token._npc || null,
    player,
    myActor
  });
  if (!info) {
    closeTacticalInspectModal();
    return;
  }

  const titleEl = $('tacticalInspectTitle');
  if (titleEl) {
    titleEl.textContent = info.side === 'enemy'
      ? `🔍 DÜŞMAN İNCELEMESİ — ${info.label}`
      : `🔍 TAKTİKSEL İNCELEME — ${info.label}`;
  }

  const sideColor = info.isMe ? '#f59e0b' : info.side === 'player' ? '#38bdf8' : info.side === 'enemy' ? '#ef4444' : '#22c55e';
  const coverLabel = info.cover === 'full' ? 'Tam Siper (−2 hasar)' : info.cover === 'half' ? 'Yarım Siper (−1 hasar)' : 'Açıkta';
  const armorLabel = info.armor === null || info.armor === undefined
    ? 'Bilinmiyor'
    : (typeof info.armor === 'number' ? (info.armor > 0 ? `${info.armor} (−${info.armor} hasar)` : 'Yok (0)') : info.armor);

  const heroBadges = [];
  if (info.isMe) heroBadges.push('<span class="badge amber">SEN</span>');
  else if (info.side === 'player') heroBadges.push('<span class="badge cyan">EKİP</span>');
  else if (info.side === 'enemy') heroBadges.push('<span class="badge red">⚠ DÜŞMAN</span>');
  else heroBadges.push('<span class="badge green">DOST / NPC</span>');
  if (info.threat) heroBadges.push(`<span class="badge ${info.threat.cls}">${info.threat.icon} ${info.threat.label}</span>`);
  if (info.condition) heroBadges.push(`<span class="badge ${info.condition.cls}">${info.condition.label}</span>`);
  if (info.statusText) heroBadges.push(`<span class="badge">${escapeHtml(info.statusText)}</span>`);
  if (info.trust) heroBadges.push(`<span class="badge ${info.trust.cls}" title="${escapeHtml(info.trust.tip)}">${info.trust.icon} ${info.trust.label}</span>`);

  const emblemHtml = info.portrait
    ? `<img class="inspect-portrait" src="${escapeHtml(info.portrait)}" alt="${escapeHtml(info.label)}" />`
    : `<div class="inspect-emblem" style="border-color:${sideColor};">
         <svg viewBox="0 0 24 24" aria-hidden="true">${renderTacticalTokenIconSvg(info, 12, 12, 8.2, sideColor, 6.2)}</svg>
       </div>`;

  const hpBarHtml = info.hpPct !== null
    ? `<div class="inspect-hp-wrap">
         <div class="inspect-hp-meta mono">
           <span>CANLI SAĞLIK</span>
           <strong>${info.hp} / ${info.maxHp} HP (%${info.hpPct})</strong>
         </div>
         <div class="inspect-hp-track">
           <div class="inspect-hp-fill ${info.hpPct <= 30 ? 'low' : info.hpPct <= 60 ? 'mid' : ''}" style="width:${info.hpPct}%;"></div>
         </div>
       </div>`
    : '';

  const chipGroup = (title, items, cls, emptyHtml = '') => {
    if (!items.length && !emptyHtml) return '';
    return `
      <div class="inspect-section">
        <div class="inspect-section-title mono">${title}</div>
        <div class="inspect-chips">
          ${items.map((x) => `<span class="inspect-chip ${cls}">${escapeHtml(x)}</span>`).join('')}
          ${emptyHtml}
        </div>
      </div>
    `;
  };

  const hiddenWeakHtml = info.hiddenWeakness
    ? '<span class="inspect-chip locked" title="Aksiyon olarak Zayıf Nokta Ara gönder — GM algı/ZEK sonucuna göre açar">🔒 Bilinmeyen Zayıflık · Derin inceleme gerekir</span>'
    : '';

  const canAct = app.state?.phase === 'playing' && app.state?.players?.[app.myPlayerId]?.alive !== false;
  const canMove = !info.isMe && canAct && info.x !== null && info.y !== null;
  const deepInspectSnippet = `${info.label} hedefini dikkatlice inceliyorum — zırh boşluğu, donanım veya zayıf nokta arıyorum.`;
  const engageSnippet = info.side === 'enemy'
    ? `${info.label} hedefine karşı hamle yapıyorum: `
    : `${info.label} ile etkileşime geçiyorum: `;
  const me = app.state?.players?.[app.myPlayerId];
  const canSuppress = canAct && info.side === 'enemy' && (info.hp ?? 1) > 0 && app.state.combat?.active
    && (me?.hp ?? 0) > 0 && me.inventory?.some((item) => Number.isFinite(item.ammo) && item.ammo > 0)
    && Object.values(app.state.players).some((player) => player && player.id !== me.id && player.alive !== false && (player.hp ?? 1) > 0);
  const suppressSnippet = `${info.label} üzerine bastırma ateşi açıyorum. Geçişine alan açtığım takım arkadaşım: `;

  body.innerHTML = `
    <div class="inspect-hero side-${escapeHtml(info.side)}">
      ${emblemHtml}
      <div class="inspect-hero-meta">
        <div class="inspect-name">${escapeHtml(info.label)}</div>
        <div class="inspect-role mono">${escapeHtml(info.role)}</div>
        <div class="inspect-badges">${heroBadges.join('')}</div>
      </div>
    </div>
    ${hpBarHtml}
    <div class="inspect-telemetry">
      <div class="inspect-stat-box">
        <span class="mono">🛡️ ZIRH</span>
        <strong>${escapeHtml(armorLabel)}</strong>
      </div>
      <div class="inspect-stat-box">
        <span class="mono">📏 MESAFE</span>
        <strong>${info.distanceM !== null ? `~${info.distanceM}m` : (info.isMe ? 'Sen' : '—')}</strong>
      </div>
      <div class="inspect-stat-box">
        <span class="mono">🧱 SİPER</span>
        <strong>${escapeHtml(coverLabel)}</strong>
      </div>
      ${info.coneRangeM ? `<div class="inspect-stat-box">
        <span class="mono">👁️ GÖRÜŞ KONİSİ</span>
        <strong>~${info.coneRangeM}m</strong>
      </div>` : ''}
    </div>
    ${info.weapon ? `
      <div class="inspect-weapon-row">
        <span class="mono">🔫 GÖRÜNEN SİLAH / TEÇHİZAT</span>
        <strong>${escapeHtml(info.weapon)}</strong>
      </div>
    ` : ''}
    ${info.inventory ? chipGroup('🎒 ENVANTER', info.inventory.map(({ name, uses }) => `${name} ×${uses}`), 'trait',
      info.inventory.length ? '' : '<span class="inspect-chip">Kayıtlı eşya yok</span>') : ''}
    ${chipGroup('⚡ ZAYIF NOKTALAR', info.weaknesses, 'weak', hiddenWeakHtml)}
    ${chipGroup('🛡️ DİRENÇLER', info.resistances, 'resist')}
    ${chipGroup('✦ ÖZELLİKLER & DONANIM', info.traits, 'trait')}
    ${chipGroup('🩸 AKTİF DURUM ETKİLERİ', info.effects, 'effect')}
    <div class="inspect-summary">
      <div class="inspect-section-title mono">👁️ SAHA GÖZLEMİ</div>
      <p>${escapeHtml(info.summary)}</p>
    </div>
    <div class="inspect-actions">
      ${info.canDeepInspect && canAct ? `<button type="button" class="btn-sm btn-inspect-deep" data-tac-action="${escapeHtml(deepInspectSnippet)}" title="Hamle kutusuna detaylı inceleme / zayıf nokta arama aksiyonu yazar">🔎 Zayıf Nokta Ara (ZEK)</button>` : ''}
      ${!info.isMe && canAct ? `<button type="button" class="btn-sm" data-tac-action="${escapeHtml(engageSnippet)}">✍️ ${info.side === 'enemy' ? 'Hedef Al' : 'Etkileşime Geç'}</button>` : ''}
      ${canSuppress ? `<button type="button" class="btn-sm" data-tac-action="${escapeHtml(suppressSnippet)}" title="Geçişine yardım edeceğin oyuncuyu hamlede belirt">Bastır (Kontrol)</button>` : ''}
      ${info.npcId ? `<button type="button" class="btn-sm" data-npc-id="${escapeHtml(info.npcId)}">📁 NPC Dosyası</button>` : ''}
      ${info.side === 'player' && !info.isMe ? `<button type="button" class="btn-sm" data-inspect-player="${escapeHtml(info.id)}">🎒 Tam Teçhizat</button>` : ''}
      ${canMove ? `<button type="button" class="btn-sm btn-move-here" data-move-x="${info.x}" data-move-y="${info.y}" data-move-label="${escapeHtml(info.label)}">🎯 Buraya İlerle</button>` : ''}
      <button type="button" class="btn-sm map-ping-btn" data-ping-mode="tactical" data-ping-target="${escapeHtml(info.id)}" data-ping-label="${escapeHtml(info.label)}">📍 Ping</button>
    </div>
  `;
}

export function openTacticalInspectModal(targetId) {
  if (!targetId || !app.state?.tacticalMap) return;
  app.inspectedTacticalId = targetId;
  app.selectedTacticalItem = targetId;
  $('tacticalInspectModal')?.classList.remove('hidden');
  renderTacticalMap();
  renderMapModal();
  renderTacticalInspectModal();
}

export function closeTacticalInspectModal() {
  app.inspectedTacticalId = null;
  $('tacticalInspectModal')?.classList.add('hidden');
}

export function syncMoveIntentControls() {
  syncTacticalKeyboardUi();
  const tm = app.state?.tacticalMap || null;
  const me = app.state?.players?.[app.myPlayerId];
  const canMove = Boolean(tm && app.state?.phase === 'playing' && me && me.alive !== false);
  if (!canMove && app.moveIntentMode) app.moveIntentMode = false;
  const hasMove = Boolean(cleanMoveIntent(me?.moveIntent));

  for (const id of ['btnToggleMoveMode', 'btnToggleMoveModeModal']) {
    const btn = $(id);
    if (!btn) continue;
    const modalHidden = id === 'btnToggleMoveModeModal' && app.modalMapMode !== 'tactical';
    btn.classList.toggle('hidden', !canMove || modalHidden);
    btn.classList.toggle('is-active', Boolean(app.moveIntentMode));
    btn.setAttribute('aria-pressed', app.moveIntentMode ? 'true' : 'false');
    btn.textContent = app.moveIntentMode ? '🎯 Hedef Tıkla...' : (id === 'btnToggleMoveModeModal' ? '🎯 Hareket Oku' : '🎯');
  }
  for (const id of ['btnClearMoveIntent', 'btnClearMoveIntentModal']) {
    const btn = $(id);
    if (!btn) continue;
    const modalHidden = id === 'btnClearMoveIntentModal' && app.modalMapMode !== 'tactical';
    btn.classList.toggle('hidden', !canMove || !hasMove || modalHidden);
  }
  $('tacticalMapSvg')?.classList.toggle('move-mode-active', Boolean(app.moveIntentMode && canMove));
  $('mapModalSvg')?.classList.toggle('move-mode-active', Boolean(app.moveIntentMode && canMove && app.modalMapMode === 'tactical'));
}

function tacticalScaleLabel(tm) {
  if (!tm) return '';
  if (!isCommittedMoveActive()) return tm.scaleLabel || '1 kare ≈ 5m';
  return `1 kare ≈ ${(COMBAT_TILE_SIZE * TACTICAL_M_PER_UNIT).toLocaleString('tr-TR')} m`;
}

export function renderTacticalMap() {
  const tm = app.state?.tacticalMap || null;
  const onStage = syncStageLayout();
  const collapsed = onStage ? false : (app.tacticalCollapsed !== null ? app.tacticalCollapsed : !tm);
  $('pinnedTacticalPanel')?.classList.toggle('is-collapsed', collapsed);
  $('pinnedTacticalBody')?.classList.toggle('hidden', collapsed);
  const toggleBtn = $('btnToggleTactical');
  if (toggleBtn) {
    toggleBtn.textContent = collapsed ? '▸' : '▾';
    toggleBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
  }
  if ($('tacticalMapTitle')) {
    $('tacticalMapTitle').textContent = tm ? (tm.title || 'Anlık Saha Krokisi') : 'Bu sahnede kroki yok';
  }
  if ($('tacticalMapScale')) {
    $('tacticalMapScale').textContent = tacticalScaleLabel(tm);
  }
  $('tacticalBackdropPending')?.classList.toggle('hidden', !(tm?.backdropPending && !tm?.backdropUrl));
  const view = { level: viewedTacticalLevel(tm) };
  const actors = tm ? resolveTacticalActors(tm).filter((actor) => sameMapLevel(tm, view, actor)) : [];
  const allIds = new Set([
    ...actors.map((a) => a.id),
    ...((tm?.props || []).filter((p) => p.kind !== 'floor' && sameMapLevel(tm, view, p)).map((p) => p.id)),
    ...((tm?.zones || []).filter((z) => sameMapLevel(tm, view, z)).map((z) => z.id))
  ]);
  if (app.selectedTacticalItem && !allIds.has(app.selectedTacticalItem)) {
    app.selectedTacticalItem = null;
  }
  if (!app.selectedTacticalItem && tm) {
    const defaultPick = actors.find((a) => a.side === 'enemy') || actors.find((a) => a.isMe) || (tm.props || []).find((p) => p.kind === 'vehicle') || actors[0];
    if (defaultPick) app.selectedTacticalItem = defaultPick.id;
  }
  if ($('tacticalMapSvg')) {
    const html = onStage
      ? buildTacticalMapSvgContent(tm, app.selectedTacticalItem, true, 'tacp')
      : buildTacticalMapSvgContent(tm, app.selectedTacticalItem, false);
    paintTacticalSvg($('tacticalMapSvg'), html, tm, tm ? `${tm.title || ''}|${onStage ? 'stage' : 'pin'}` : null);
  }
  if ($('tacticalItemInfo')) {
    $('tacticalItemInfo').innerHTML = formatTacticalDetailHtml(tm, app.selectedTacticalItem);
  }
  syncMoveIntentControls();
  renderTacticalInspectModal();
  renderUnitsPanel();
}

export function syncMapSubtabUI() {
  document.querySelectorAll('[data-map-mode]').forEach((b) => {
    b.classList.toggle('active', b.dataset.mapMode === app.mapMode);
  });
  document.querySelectorAll('[data-modal-map-mode]').forEach((b) => {
    b.classList.toggle('active', b.dataset.modalMapMode === app.modalMapMode);
  });
  $('localMapView')?.classList.toggle('hidden', app.mapMode !== 'local');
  $('worldMapView')?.classList.toggle('hidden', app.mapMode !== 'world');
}

export function renderMap() {
  $('mapDot')?.classList.toggle('hidden', !app.unreadMapPing || app.activeTab === 'map');
  syncMapSubtabUI();
  renderTacticalMap();
  const m = regionalMapView(app.state);
  if (m) {
    $('mapTitle').textContent = m.title || 'Sektör Haritası';
    const nodes = m.nodes || [];
    const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
    const activeNode = byId[app.selectedMapNode] || nodes.find((n) => n.status === 'current') || nodes[0];
    if (activeNode) app.selectedMapNode = activeNode.id;

    paintRegionalMap($('mapSvg'), m, activeNode?.id, false);
    $('mapNodeInfo').innerHTML = formatLocalNodeDetailHtml(activeNode, m) + atlasOtherLocations(m);
  }

  renderWorldMap();
  renderMapModal();
}

export function renderWorldMap() {
  const wm = app.state?.worldMap || defaultOfflineState().worldMap;
  const sectors = wm?.sectors || [];
  const byId = Object.fromEntries(sectors.map((s) => [s.id, s]));
  const unlockedCount = sectors.filter((s) => s.status === 'current' || s.status === 'unlocked' || s.status === 'liberated').length;
  $('worldOpenCount').textContent = `${unlockedCount}/${sectors.length} AKTİF`;

  const sel = byId[app.selectedWorldSector] || sectors.find((s) => s.status === 'current') || sectors[0];
  if (sel) app.selectedWorldSector = sel.id;

  $('worldMapSvg').innerHTML = buildWorldMapSvgContent(wm, sel?.id, false);
  $('worldSectorInfo').innerHTML = formatWorldSectorDetailHtml(sel);
}

export function renderMapModal() {
  const modal = $('mapModal');
  if (!modal || modal.classList.contains('hidden') || !app.state) return;
  renderComposerMapTarget();
  const svg = $('mapModalSvg');
  const info = $('mapModalInfo');
  const list = $('mapModalNodeList');
  const subhead = $('mapModalSubhead');
  const legend = $('mapModalLegend');
  if (!svg || !info || !list) return;
  syncMoveIntentControls();
  svg.classList.remove('map-atlas-svg', 'tac-rail-view', 'tac-kit-view');
  if (app.modalMapMode !== 'tactical') hideWorkshopView(svg);

  if (app.modalMapMode === 'tactical') {
    const tm = app.state.tacticalMap || null;
    $('mapModalBackdropPending')?.classList.toggle('hidden', !(tm?.backdropPending && !tm?.backdropUrl));
    paintTacticalSvg(svg, buildTacticalMapSvgContent(tm, app.selectedTacticalItem, true), tm, tm ? `${tm.title || ''}|modal` : null);
    if (subhead) {
      subhead.textContent = tm ? `${tm.title || 'Anlık Saha Krokisi'} · ${tacticalScaleLabel(tm)}` : 'Anlık Saha Krokisi';
    }
    info.innerHTML = formatTacticalDetailHtml(tm, app.selectedTacticalItem);
    if (legend) {
      legend.classList.remove('hidden');
      legend.innerHTML = `
        <span><i class="leg-dot current"></i>Sen</span>
        <span><i class="leg-dot objective"></i>Ekip</span>
        <span><i class="leg-dot safe"></i>Dost / Çıkış</span>
        <span><i class="leg-dot danger"></i>Düşman / Tehlike</span>
      `;
    }
    if (!tm) {
      list.innerHTML = '';
    } else {
      const view = { level: viewedTacticalLevel(tm) };
      const actors = resolveTacticalActors(tm).filter((actor) => sameMapLevel(tm, view, actor));
      const props = (tm.props || []).filter((p) => !['road', 'floor'].includes(p.kind) && sameMapLevel(tm, view, p) &&
        (!tm.roof || p.kind !== 'wall' || p.id === app.selectedTacticalItem || p.label !== 'Duvar'));
      const zones = (tm.zones || []).filter((z) => sameMapLevel(tm, view, z));
      const rows = [
        ...actors.map((a) => ({
          id: a.id,
          icon: a.isMe ? '⭐' : a.side === 'player' ? '🧭' : a.side === 'enemy' ? '⚠' : '👤',
          label: a.label || a.id,
          tag: a.isMe ? 'SEN' : a.side === 'enemy' ? 'DÜŞMAN' : a.side === 'player' ? 'EKİP' : a.suspicious ? 'ŞÜPHELİ' : 'NPC'
        })),
        ...props.map((p) => ({
          id: p.id,
          icon: p.kind === 'vehicle' ? '🚐' : p.kind === 'exit' ? '🚪' : '🛡️',
          label: p.label || p.id,
          tag: p.cover === 'full' ? 'TAM SİPER' : p.cover === 'half' ? 'YARIM SİPER' : ''
        })),
        ...zones.map((z) => ({
          id: z.id,
          icon: z.kind === 'smoke' ? '💨' : z.kind === 'safe' ? '🛡️' : '🎯',
          label: z.label || z.id,
          tag: z.kind === 'smoke' ? 'DUMAN' : 'ALAN'
        }))
      ];
      list.innerHTML = rows.map((r) => `
        <button type="button" class="map-list-btn ${r.id === app.selectedTacticalItem ? 'active' : ''}" data-tac-id="${escapeHtml(r.id)}" data-tac-label="${escapeHtml(r.label)}">
          <span>${r.icon} ${escapeHtml(r.label)}</span>
          ${r.tag ? `<span class="mono" style="font-size:0.64rem; color:var(--text-muted);">${escapeHtml(r.tag)}</span>` : ''}
        </button>
      `).join('');
    }
  } else if (app.modalMapMode === 'world') {
    $('mapModalBackdropPending')?.classList.add('hidden');
    const wm = app.state.worldMap || defaultOfflineState().worldMap;
    const sectors = wm?.sectors || [];
    const sel = sectors.find((s) => s.id === app.selectedWorldSector) || sectors.find((s) => s.status === 'current') || sectors[0];
    svg.setAttribute('viewBox', `0 0 ${WORLD_MAP_W} ${WORLD_MAP_H}`);
    svg.innerHTML = buildWorldMapSvgContent(wm, sel?.id, true);
    if (subhead) subhead.textContent = 'KÜRESEL DİRENİŞ AĞI · İŞGALİN 20. YILI';
    info.innerHTML = formatWorldSectorDetailHtml(sel);
    if (legend) legend.classList.add('hidden');
    list.innerHTML = sectors.map((s) => `
      <button type="button" class="map-list-btn ${s.id === sel?.id ? 'active' : ''}" data-world-sector="${escapeHtml(s.id)}">
        <span>${escapeHtml(s.name)}</span>
        <span class="mono" style="font-size:0.66rem; color:var(--text-muted);">%${s.control ?? 50}</span>
      </button>
    `).join('');
  } else {
    $('mapModalBackdropPending')?.classList.add('hidden');
    const m = regionalMapView(app.state);
    if (!m) return;
    const nodes = m.nodes || [];
    const sel = nodes.find((n) => n.id === app.selectedMapNode) || nodes.find((n) => n.status === 'current') || nodes[0];
    paintRegionalMap(svg, m, sel?.id, true);
    if (subhead) subhead.textContent = m.title || 'Sektör Haritası';
    info.innerHTML = formatLocalNodeDetailHtml(sel, m);
    if (legend) {
      legend.classList.remove('hidden');
      legend.innerHTML = `
        <span><i class="leg-dot current"></i>Aktif Konum</span>
        <span><i class="leg-dot danger"></i>Tehlike / Çatışma</span>
        <span><i class="leg-dot safe"></i>Güvenli / Ziyaret Edildi</span>
        <span><i class="leg-dot objective"></i>Hedef / Söylenti</span>
        <span><i class="leg-dot unknown"></i>Keşfedilmedi</span>
      `;
    }
    list.innerHTML = nodes.map((n) => `
      <button type="button" class="map-list-btn ${n.id === sel?.id ? 'active' : ''}" data-node="${escapeHtml(n.id)}">
        <span>${n.status === 'current' ? '📍 ' : n.type === 'danger' ? '⚠ ' : n.type === 'safe' ? '🛡️ ' : '• '}${escapeHtml(n.label)}</span>
      </button>
    `).join('');
  }
}

export function openMapModal(preferredMode = null) {
  if (preferredMode && ['tactical', 'local', 'world'].includes(preferredMode)) {
    app.modalMapMode = preferredMode;
  }
  app.unreadMapPing = false;
  $('mapDot')?.classList.add('hidden');
  syncMapSubtabUI();
  $('mapModal')?.classList.remove('hidden');
  resetTokenMotion($('mapModalSvg'));
  renderMapModal();
}

export function closeMapModal() {
  $('mapModal')?.classList.add('hidden');
}

export const FIELD_NOTES_STORAGE_KEY = 'yd_personal_field_notes_v1';
export const FIELD_NOTES_COLLAPSED_KEY = 'yd_field_notes_collapsed';

export function loadPersonalFieldNotes() {
  try {
    return String(localStorage.getItem(FIELD_NOTES_STORAGE_KEY) || '').slice(0, 4000);
  } catch {
    return '';
  }
}

export function savePersonalFieldNotes(raw) {
  const clean = String(raw ?? '').slice(0, 4000);
  try {
    localStorage.setItem(FIELD_NOTES_STORAGE_KEY, clean);
  } catch { /* storage full / private mode */ }
  return clean;
}

export function renderCodex() {
  $('codexDot')?.classList.toggle('hidden', !app.unreadCodex || app.activeTab === 'codex');
  const codex = app.state.codex || { npcs: [], intel: [] };
  const curTurn = app.state.turnNumber || 0;
  const npcsHtml = (codex.npcs || []).map((n) => {
    const facts = Array.isArray(n.facts) ? n.facts : [];
    const unknown = Math.max(0, Math.min(6, Number(n.unknownSlots || 0)));
    const hasFresh = facts.some((f) => !f.public && curTurn > 0 && Number(f.turn || 0) === curTurn);
    const metaBadges = [];
    const { held, escaped, status, cooperation, trust, currentNotes } = npcProfileInfo(n);
    const seen = npcSeenInfo(n, curTurn);
    if (held) metaBadges.push('<span class="badge amber">TUTSAK</span>');
    if (escaped) metaBadges.push('<span class="badge amber">KAÇTI</span>');
    if (cooperation) metaBadges.push(`<span class="badge ${cooperation.cls}">İŞBİRLİĞİ · ${cooperation.label}</span>`);
    if (trust) metaBadges.push(`<span class="badge ${trust.cls}" title="${escapeHtml(trust.tip)}">GÜVEN · ${trust.label}</span>`);
    const recordCount = facts.length + npcBackgroundNotes(n).length;
    if (recordCount > 0) metaBadges.push(`<span class="badge cyan">📖 ${recordCount} Kayıt</span>`);
    if (unknown > 0) metaBadges.push(`<span class="badge">🔒 ${unknown} Gizli</span>`);
    if (hasFresh) metaBadges.push('<span class="badge amber">🆕 YENİ</span>');
    return `
      <div class="codex-npc codex-npc-clickable" data-npc-id="${escapeHtml(n.id)}" title="Tam geçmiş dosyasını aç">
        ${n.portrait ? `<img src="${escapeHtml(resolveMediaUrl(n.portrait))}" alt="${escapeHtml(n.name)}" />` : ''}
        <div style="flex:1; min-width:0;">
          <div style="font-weight:700; font-size:0.86rem;">${escapeHtml(n.name)}</div>
          <div class="mono" style="font-size:0.68rem; color:var(--cyan); margin:2px 0 4px;">${escapeHtml(n.role || '')}${status ? ` · ${escapeHtml(status)}` : ''}</div>
          ${currentNotes ? `<div style="font-size:0.76rem; color:var(--text-dim); line-height:1.4;">${escapeHtml(currentNotes)}</div>` : ''}
          ${seen ? `<div class="npc-seen${seen.stale ? ' stale' : ''}" title="${escapeHtml(seen.tip)}">${escapeHtml(seen.text)}</div>` : ''}
          ${metaBadges.length ? `<div style="display:flex; flex-wrap:wrap; gap:4px; margin-top:6px;">${metaBadges.join('')}</div>` : ''}
          ${n.broadcastVideo ? `<button type="button" class="btn-sm" style="margin-top:6px;" data-play-video="${escapeHtml(n.broadcastVideo)}">📺 Propaganda Yayınını İzle</button>` : ''}
        </div>
      </div>
    `;
  }).join('');

  const intelHtml = (codex.intel || []).map((i) => `
    <div class="codex-intel">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
        <strong style="font-size:0.84rem;">${escapeHtml(i.title)}</strong>
        <span class="badge cyan">${escapeHtml(i.category || 'NOT')}</span>
      </div>
      <div style="font-size:0.77rem; color:var(--text-dim); line-height:1.45;">${escapeHtml(i.body || '')}</div>
    </div>
  `).join('');

  const fallenHtml = (codex.fallen || []).map((f) => `
    <div class="codex-fallen">
      ${f.portrait ? `<img src="${escapeHtml(resolveMediaUrl(f.portrait))}" alt="${escapeHtml(f.name)}" />` : ''}
      <div>
        <div style="font-weight:700; font-size:0.84rem; color:#fca5a5;">${escapeHtml(f.name)}</div>
        <div class="mono" style="font-size:0.66rem; color:var(--text-dim);">${escapeHtml(f.archetype || '')} · Tur #${f.turnDied ?? '?'}</div>
        <div style="font-size:0.74rem; color:var(--text-dim); margin-top:2px;">${escapeHtml(f.cause || '')}</div>
      </div>
    </div>
  `).join('');

  const traces = Array.isArray(codex.traces) ? codex.traces : [];
  const traceHtml = traces.map((trace) => {
    const isClosed = trace.closedTurn != null;
    const row = (label, value) => `<div><strong>${label}:</strong> ${escapeHtml(value || '')}</div>`;
    return `<article class="codex-intel" data-decision-trace>
      <div style="display:flex; flex-wrap:wrap; align-items:center; gap:6px; margin-bottom:4px;">
        <strong>${escapeHtml(trace.title)}</strong>
        <span class="badge ${isClosed ? 'green' : 'amber'}">${isClosed ? 'Kapandı' : 'Açık'}</span>
      </div>
      <div style="font-size:0.77rem; color:var(--text-dim); line-height:1.45; overflow-wrap:anywhere;">
        ${row('Neden', trace.cause)}
        ${row('Nerede', trace.scope)}
        ${row(isClosed ? 'Önceki sonuç' : 'Etkisi', trace.effect)}
        ${row(isClosed ? 'Nasıl kapandı' : 'Nasıl kapanır', isClosed ? trace.outcome : trace.repair)}
      </div>
    </article>`;
  }).join('');
  const codexTarget = $('codexContent') || $('tabCodex');
  if (codexTarget) {
    codexTarget.innerHTML = `
      ${traceHtml ? `<section aria-label="İzler"><div class="mono" style="font-size:0.72rem; color:var(--amber); margin-bottom:6px;">İZLER</div>${traceHtml}</section>` : ''}
      <div class="mono" style="font-size:0.72rem; color:var(--amber); margin-bottom:6px;">ÖNEMLİ KİŞİLER</div>
      ${npcsHtml || '<div class="mono" style="font-size:0.75rem; color:var(--text-muted); margin-bottom:10px;">Henüz kayıt yok.</div>'}
      <div class="mono" style="font-size:0.72rem; color:var(--amber); margin:10px 0 6px;">İSTİHBARAT & BELGELER</div>
      ${intelHtml || '<div class="mono" style="font-size:0.75rem; color:var(--text-muted);">Henüz belge yok.</div>'}
      ${fallenHtml ? `<div class="mono" style="font-size:0.72rem; color:#fca5a5; margin:12px 0 6px;">🕯️ KAYIPLAR (KIA)</div>${fallenHtml}` : ''}
    `;
  }
}
