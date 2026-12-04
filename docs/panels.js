// Yan paneller: fısıltılar, haritalar, saha krokisi, dosya (codex)
// (docs/app.js'ten bölündü; ortak durum: state.js › app, DOM yardımcıları: dom.js)
import { $, escapeHtml, showToast } from './dom.js';
import { KNOWN_TACTICAL_PORTRAITS as SHARED_TACTICAL_PORTRAITS, portraitForArchetype, resolveKnownTacticalPortrait } from './game-data.js';
import { defaultOfflineState } from './host.js';
import { TACTICAL_M_PER_UNIT, autoPlayerSpot, buildTacticalInspectData, cleanMoveIntent, moveBudgetM, npcTrustInfo, visionConeOutline } from './items.js';
import { resolveMediaUrl } from './p2p-media.js';
import { isCommittedMoveActive, syncStageLayout } from './stage-layout.js';
import { buildDoorSvg, buildFogSvg, buildInteractMarkersSvg, buildWalkTipSvg, buildNoiseSvg, buildPatrolSvg, interactButtonHtml } from './explore.js';
import { paintTacticalSvg, resetTokenMotion } from './token-motion.js';
import { app, audio } from './state.js';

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
  $('whisperDot').classList.toggle('hidden', app.unreadWhispers === 0 || app.activeTab === 'whispers');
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

export function formatLocalNodeDetailHtml(node) {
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
  return `
    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap; margin-bottom:6px;">
      <strong style="color:var(--text); font-size:0.88rem;">${escapeHtml(node.label)}</strong>
      <div style="display:flex; gap:4px; flex-wrap:wrap;">
        <span class="badge ${st.cls}">${st.text}</span>
        ${tp ? `<span class="badge ${tp.cls}">${tp.text}</span>` : ''}
      </div>
    </div>
    <div style="font-size:0.79rem; line-height:1.48; color:var(--text-dim);">${escapeHtml(node.desc || 'Henüz saha raporu yok.')}</div>
    <button type="button" class="btn-sm map-ping-btn" data-ping-mode="local" data-ping-target="${escapeHtml(node.id)}" data-ping-label="${escapeHtml(node.label)}" title="Bu noktayı tüm ekibin haritasında yanıp sönen radar piniyle işaretle (haritada sağ tıkla da yapabilirsin)">📍 Ekibe İşaretle (Ping)</button>
  `;
}

export function buildWorldMapSvgContent(wm, selectedId, large = false) {
  const sectors = wm?.sectors || [];
  const links = wm?.links || [];
  const byId = Object.fromEntries(sectors.map((s) => [s.id, s]));

  const backdropSvg = `
    <image href="assets/map_world_tactical.jpg" x="0" y="0" width="100" height="62" preserveAspectRatio="xMidYMid slice" opacity="0.92" />
    <rect x="0" y="0" width="100" height="62" fill="rgba(4,8,15,0.18)" />
    <g stroke="rgba(56,189,248,0.1)" stroke-width="0.2">
      <line x1="0" y1="15.5" x2="100" y2="15.5" />
      <line x1="0" y1="31" x2="100" y2="31" />
      <line x1="0" y1="46.5" x2="100" y2="46.5" />
      <line x1="25" y1="0" x2="25" y2="62" />
      <line x1="50" y1="0" x2="50" y2="62" />
      <line x1="75" y1="0" x2="75" y2="62" />
    </g>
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
    const pingY = Math.max(1.5, s.y - 3.6 - (fs + 1.4));
    return `
      <g data-world-sector="${escapeHtml(s.id)}" data-sector-label="${escapeHtml(s.name || shortTxt)}" style="cursor:pointer;">
        ${isCur ? `<circle class="map-pulse-ring" cx="${s.x}" cy="${s.y}" r="3.8" fill="none" stroke="${col}" stroke-width="0.6" />` : ''}
        ${isPinged ? `<circle class="map-ping-ring" cx="${s.x}" cy="${s.y}" r="4.6" fill="rgba(56,189,248,0.2)" stroke="#38bdf8" stroke-width="0.85" />` : ''}
        ${isSel ? `<circle cx="${s.x}" cy="${s.y}" r="2.7" fill="none" stroke="#ffffff" stroke-width="0.55" />` : ''}
        <circle cx="${s.x}" cy="${s.y}" r="1.75" fill="${col}" stroke="#04080e" stroke-width="0.5" />
        ${isPinged ? `<rect x="${(s.x - pingW / 2).toFixed(1)}" y="${pingY.toFixed(1)}" width="${pingW.toFixed(1)}" height="${(fs + 1.4).toFixed(1)}" rx="0.9" fill="rgba(14,116,144,0.95)" stroke="#7dd3fc" stroke-width="0.3" /><text x="${s.x}" y="${(pingY + fs + 0.45).toFixed(1)}" text-anchor="middle" fill="#f0f9ff" font-size="${(fs * 0.85).toFixed(2)}" font-weight="700" font-family="JetBrains Mono, monospace">${escapeHtml(pingTag)}</text>` : ''}
        <rect x="${(s.x - pw / 2).toFixed(1)}" y="${(s.y + 2.3).toFixed(1)}" width="${pw.toFixed(1)}" height="${ph.toFixed(1)}" rx="0.9" fill="rgba(4,9,16,0.85)" stroke="${isSel ? 'rgba(255,255,255,0.65)' : 'rgba(56,189,248,0.25)'}" stroke-width="0.25" />
        <text x="${s.x}" y="${(s.y + 2.3 + ph - 0.9).toFixed(1)}" text-anchor="middle" fill="${s.status === 'locked' ? '#94a3b8' : '#f1f5f9'}" font-size="${fs}" font-weight="${isCur || isSel ? '700' : '500'}" font-family="JetBrains Mono, monospace">${escapeHtml(shortTxt)}</text>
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
    <div class="control-bar-wrap">
      <div class="mini-bar-label"><span>İMPARATORLUK KONTROLÜ</span><span>%${ctrl}</span></div>
      <div class="mini-bar"><div class="mini-bar-fill ${ctrlCls}" style="width:${ctrl}%"></div></div>
    </div>
    <div style="font-size:0.78rem; line-height:1.45; margin-top:6px; color:var(--text-dim);">${escapeHtml(sel.desc || '')}</div>
    <button type="button" class="btn-sm map-ping-btn" data-ping-mode="world" data-ping-target="${escapeHtml(sel.id)}" data-ping-label="${escapeHtml(sel.name)}" title="Bu sektörü ekibin haritasında işaretle">📍 Ekibe İşaretle (Ping)</button>
  `;
}

export const KNOWN_TACTICAL_PORTRAITS = SHARED_TACTICAL_PORTRAITS;

export function shortTacticalLabel(label, side = 'npc') {
  const raw = String(label || '').trim();
  if (!raw) return '?';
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
      const effectiveSide = (combatEnemy && combatEnemy.alive !== false) || (trustNum !== null && trustNum <= -2)
        ? 'enemy'
        : (t.side || 'npc');
      const suspicious = effectiveSide !== 'enemy' && trustNum === -1;
      const knownPortrait = resolveKnownTacticalPortrait({ ...t, side: effectiveSide }, npc);
      actors.push({
        ...t,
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
    const spot = autoPlayerSpot(tm?.props, idx);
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
  const hasBackdrop = Boolean(tm && typeof tm.backdropUrl === 'string' && tm.backdropUrl.trim());
  const gridOpacityMain = hasBackdrop ? '0.16' : '0.13';
  const gridOpacitySub = hasBackdrop ? '0.07' : '0.06';
  const gridLines = [];
  for (let x = 10; x < 100; x += 10) {
    gridLines.push(`<line x1="${x}" y1="0" x2="${x}" y2="66" stroke="rgba(56,189,248,${x % 20 === 0 ? gridOpacityMain : gridOpacitySub})" stroke-width="0.22" />`);
  }
  for (let y = 10; y < 66; y += 10) {
    gridLines.push(`<line x1="0" y1="${y}" x2="100" y2="${y}" stroke="rgba(56,189,248,${y % 20 === 0 ? gridOpacityMain : gridOpacitySub})" stroke-width="0.22" />`);
  }
  const cols = ['A', 'B', 'C', 'D', 'E'];
  const axisTicks = cols.map((c, i) =>
    `<text x="${10 + i * 20}" y="2.6" text-anchor="middle" fill="rgba(226,232,240,${hasBackdrop ? '0.52' : '0.38'})" font-size="2.0" font-family="JetBrains Mono, monospace">${c}</text>`
  ).join('') + [1, 2, 3].map((r, i) =>
    `<text x="1.6" y="${12 + i * 20}" fill="rgba(226,232,240,${hasBackdrop ? '0.52' : '0.38'})" font-size="2.0" font-family="JetBrains Mono, monospace">${r}</text>`
  ).join('');

  const bgSvg = hasBackdrop
    ? `
      <rect x="0" y="0" width="100" height="66" fill="#060c14" />
      <image href="${escapeHtml(resolveMediaUrl(tm.backdropUrl))}" x="0" y="0" width="100" height="66" preserveAspectRatio="xMidYMid slice" opacity="0.93" />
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
      <text x="50" y="32.2" text-anchor="middle" fill="#7dd3fc" font-size="2.7" font-weight="700" font-family="JetBrains Mono, monospace">SAHA KROKİSİ BEKLENİYOR</text>
      <text x="50" y="36.8" text-anchor="middle" fill="#94a3b8" font-size="2.05" font-family="JetBrains Mono, monospace">GM yeni sahne veya konum güncellemesi gönderdiğinde burada açılır.</text>
    `;
  }

  const activePing = app.activeMapPing?.mode === 'tactical' ? app.activeMapPing : null;
  const props = Array.isArray(tm.props) ? [...tm.props] : [];
  const kindOrder = { road: 0, building: 1, exit: 2, obstacle: 3, cover: 4, vehicle: 5, door: 6 };
  props.sort((a, b) => (kindOrder[a.kind] ?? 3) - (kindOrder[b.kind] ?? 3));
  const zones = Array.isArray(tm.zones) ? tm.zones : [];
  const actors = resolveTacticalActors(tm);

  const fontSize = large ? 2.05 : 2.45;
  const baseTokR = large ? 2.75 : 3.2;

  // Detect crowded clusters (e.g. 5 players + Marek inside the van) so tokens shrink & labels never collide
  const actorMeta = actors.map((a) => {
    const cx = Math.max(4, Math.min(96, Number(a.x ?? 50)));
    const cy = Math.max(5, Math.min(61, Number(a.y ?? 33)));
    let nearCount = 0;
    let hasNeighborBelow = false;
    let hasNeighborAbove = false;
    for (const other of actors) {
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
    const tokR = crowded ? (large ? 2.05 : 2.2) : baseTokR;
    return { a, cx, cy, crowded, nearCount, hasNeighborBelow, hasNeighborAbove, tokR };
  });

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
    if (pr.kind === 'door') return buildDoorSvg(pr, { isSel, isPinged, large });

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
      const fill = a.side === 'enemy' ? 'rgba(239,68,68,0.18)' : 'rgba(56,189,248,0.14)';
      const stroke = a.side === 'enemy' ? 'rgba(248,113,113,0.45)' : 'rgba(125,211,252,0.35)';
      const cut = visionConeOutline(tm, cx, cy, deg, len);
      if (cut) return `<path d="M ${cx.toFixed(1)} ${cy.toFixed(1)} ${cut.map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')} Z" fill="${fill}" stroke="${stroke}" stroke-width="0.26" pointer-events="none" data-cone-of="${escapeHtml(a.id)}" />`;
      return `<path d="M ${cx.toFixed(1)} ${cy.toFixed(1)} L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${len.toFixed(1)} ${len.toFixed(1)} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z" fill="${fill}" stroke="${stroke}" stroke-width="0.26" pointer-events="none" data-cone-of="${escapeHtml(a.id)}" />`;
    }).join('');

  const placedPills = [];
  const pillOverlaps = (box) => placedPills.some((p) => (
    box.x < p.x + p.w + 0.6 && box.x + box.w + 0.6 > p.x
    && box.y < p.y + p.h + 0.4 && box.y + box.h + 0.4 > p.y
  ));
  const tokensSvg = actorMeta.map(({ a, cx, cy, crowded, hasNeighborBelow, hasNeighborAbove, tokR }) => {
    const isSel = a.id === selectedId;
    const isPinged = activePing?.targetId === a.id;
    const col = a.isMe ? '#f59e0b'
      : a.side === 'player' ? '#38bdf8'
      : a.side === 'enemy' ? '#ef4444'
      : a.suspicious ? '#f59e0b'
      : '#22c55e';
    const shortName = shortTacticalLabel(a.label || a.id, a.side);
    const labelFs = crowded ? fontSize * 0.72 : fontSize * 0.86;
    const pillW = Math.min(28, Math.max(7.6, shortName.length * (labelFs * 0.64) + 2.2));
    const pillH = labelFs + 1.15;
    const clampLx = (x) => Math.max(pillW / 2 + 0.8, Math.min(100 - pillW / 2 - 0.8, x));
    const clampLy = (y) => Math.max(2.6, Math.min(65 - pillH, y));
    const placeAbove = (hasNeighborBelow && !hasNeighborAbove) || cy > 57;
    const yBelow = clampLy(cy + tokR + 0.55);
    const yAbove = clampLy(cy - tokR - pillH - 0.55);
    const showPill = large || !crowded || a.isMe || isSel || isPinged || a.side === 'enemy';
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

    return `
      <g class="tac-token" data-tac-id="${escapeHtml(a.id)}" data-tac-label="${escapeHtml(a.label || a.id)}" data-tac-x="${cx.toFixed(1)}" data-tac-y="${cy.toFixed(1)}" style="cursor:${a.isMe ? 'grab' : 'pointer'};" opacity="${a.alive === false ? '0.45' : '1'}">
        <title>${escapeHtml(a.label || a.id)}${a.note ? ` — ${escapeHtml(a.note)}` : ''}</title>
        <circle cx="${cx.toFixed(1)}" cy="${(cy + 0.45).toFixed(1)}" r="${(tokR + 0.3).toFixed(2)}" fill="rgba(0,0,0,0.52)" pointer-events="none" />
        ${a.isMe ? `<circle class="map-pulse-ring" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(tokR + 1.7).toFixed(1)}" fill="none" stroke="${col}" stroke-width="0.58" />` : ''}
        ${isPinged ? `<circle class="map-ping-ring" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(tokR + 2.6).toFixed(1)}" fill="rgba(56,189,248,0.18)" stroke="#38bdf8" stroke-width="0.9" />` : ''}
        ${isSel ? `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(tokR + 1.05).toFixed(1)}" fill="none" stroke="#ffffff" stroke-width="0.6" />` : ''}
        <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${tokR.toFixed(2)}" fill="#0b1320" stroke="${col}" stroke-width="${crowded ? '0.68' : '0.78'}" />
        ${a.portrait
          ? `<image href="${escapeHtml(a.portrait)}" x="${(cx - tokR).toFixed(1)}" y="${(cy - tokR).toFixed(1)}" width="${(tokR * 2).toFixed(1)}" height="${(tokR * 2).toFixed(1)}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${safeId})" />`
          : renderTacticalTokenIconSvg(a, cx, cy, tokR, col, fontSize)}
        ${isPinged ? `<rect x="${(lx - pingW / 2).toFixed(1)}" y="${pingY.toFixed(1)}" width="${pingW.toFixed(1)}" height="${(fontSize + 1.4).toFixed(1)}" rx="0.9" fill="rgba(14,116,144,0.95)" stroke="#7dd3fc" stroke-width="0.3" /><text x="${lx.toFixed(1)}" y="${(pingY + fontSize + 0.45).toFixed(1)}" text-anchor="middle" fill="#f0f9ff" font-size="${(fontSize * 0.82).toFixed(2)}" font-weight="700" font-family="JetBrains Mono, monospace">${escapeHtml(pingTag)}</text>` : ''}
        ${showPill ? `<rect x="${(lx - pillW / 2).toFixed(1)}" y="${ly.toFixed(1)}" width="${pillW.toFixed(1)}" height="${pillH.toFixed(1)}" rx="0.85" fill="rgba(4,9,16,0.92)" stroke="${isSel ? '#ffffff' : col}" stroke-width="0.32" /><text x="${lx.toFixed(1)}" y="${(ly + pillH - 0.78).toFixed(1)}" text-anchor="middle" fill="${a.isMe ? '#fde68a' : '#f1f5f9'}" font-size="${labelFs.toFixed(2)}" font-weight="${a.isMe || isSel ? '700' : '600'}" font-family="JetBrains Mono, monospace">${escapeHtml(shortName)}</text>` : ''}
      </g>
    `;
  }).join('');

  // v4.36 BG3-style move range: in combat my token shows how far I can commit to move this turn
  const myMeta = actorMeta.find(({ a }) => a.isMe && a.alive !== false);
  const myBudgetM = isCommittedMoveActive() ? moveBudgetM(app.state?.players?.[app.myPlayerId]) : 0;
  const moveRangeSvg = myMeta && myBudgetM > 0
    ? `<g class="move-range-ring" pointer-events="none">
        <circle cx="${myMeta.cx.toFixed(1)}" cy="${myMeta.cy.toFixed(1)}" r="${(myBudgetM / TACTICAL_M_PER_UNIT).toFixed(1)}" fill="rgba(245,158,11,0.06)" stroke="#f59e0b" stroke-opacity="0.55" stroke-width="0.4" stroke-dasharray="1.4 1" />
      </g>`
    : '';

  // XCOM-style live dashed movement intent arrows (me = amber, teammates = cyan)
  const moveArrowsSvg = actorMeta
    .filter(({ a }) => a.side === 'player' && a.alive !== false)
    .map(({ a, cx, cy, tokR }) => {
      const mi = cleanMoveIntent(app.state?.players?.[a.id]?.moveIntent);
      if (!mi) return '';
      const tx = mi.x;
      const ty = mi.y;
      const dx = tx - cx;
      const dy = ty - cy;
      const dist = Math.hypot(dx, dy);
      const col = a.isMe ? '#f59e0b' : '#38bdf8';
      const markerId = `${clipPrefix}_${a.isMe ? 'arrowMe' : 'arrowAlly'}`;
      const distM = Math.max(1, Math.round(dist * 0.5));
      const shortName = shortTacticalLabel(a.label || a.id, 'player');
      const tagText = a.isMe ? `~${distM}m` : `${shortName} ~${distM}m`;
      const tagFs = fontSize * 0.7;
      const tagW = Math.min(28, Math.max(8, tagText.length * (tagFs * 0.62) + 2.4));
      const tagH = tagFs + 1.1;
      const mx = Math.max(tagW / 2 + 1, Math.min(100 - tagW / 2 - 1, (cx + tx) / 2));
      const my = Math.max(2.5, Math.min(64 - tagH, (cy + ty) / 2 - tagH / 2));

      let lineSvg = '';
      if (dist > tokR + 2.2) {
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

  return `<defs>${sharedDefs}</defs>${bgSvg}${propsSvg}${zonesSvg}${buildFogSvg(tm, large)}${buildNoiseSvg(large)}${conesSvg}${buildPatrolSvg(tm, large)}${moveRangeSvg}${moveArrowsSvg}${tokensSvg}${buildWalkTipSvg(tm, large)}${buildInteractMarkersSvg(tm, large)}<g class="tac-hover-ruler" pointer-events="none"></g><g class="tac-drag-preview" pointer-events="none"></g>`;
}

export function formatTacticalDetailHtml(tm, selectedId) {
  if (!tm || typeof tm !== 'object') {
    return '<span style="color:var(--text-dim);">Bu sahne için henüz anlık kroki yok — yeni sahnede veya GM güncellemesinde burada belirecek.</span>';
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
    $('tacticalMapTitle').textContent = tm?.title || 'Anlık Saha Krokisi · Bekleniyor';
  }
  if ($('tacticalMapScale')) {
    $('tacticalMapScale').textContent = tm ? (tm.scaleLabel || '1 kare ≈ 5m') : '';
  }
  $('tacticalBackdropPending')?.classList.toggle('hidden', !(tm?.backdropPending && !tm?.backdropUrl));
  const actors = tm ? resolveTacticalActors(tm) : [];
  const allIds = new Set([
    ...actors.map((a) => a.id),
    ...((tm?.props || []).map((p) => p.id)),
    ...((tm?.zones || []).map((z) => z.id))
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
  const m = app.state.map;
  if (m) {
    $('mapTitle').textContent = m.title || 'Sektör Haritası';
    const nodes = m.nodes || [];
    const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
    const activeNode = byId[app.selectedMapNode] || nodes.find((n) => n.status === 'current') || nodes[0];
    if (activeNode) app.selectedMapNode = activeNode.id;

    $('mapSvg').innerHTML = buildLocalMapSvgContent(m, activeNode?.id, false);
    $('mapNodeInfo').innerHTML = formatLocalNodeDetailHtml(activeNode);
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
  const svg = $('mapModalSvg');
  const info = $('mapModalInfo');
  const list = $('mapModalNodeList');
  const subhead = $('mapModalSubhead');
  const legend = $('mapModalLegend');
  if (!svg || !info || !list) return;
  syncMoveIntentControls();

  if (app.modalMapMode === 'tactical') {
    const tm = app.state.tacticalMap || null;
    $('mapModalBackdropPending')?.classList.toggle('hidden', !(tm?.backdropPending && !tm?.backdropUrl));
    svg.setAttribute('viewBox', '0 0 100 66');
    paintTacticalSvg(svg, buildTacticalMapSvgContent(tm, app.selectedTacticalItem, true), tm, tm ? `${tm.title || ''}|modal` : null);
    if (subhead) {
      subhead.textContent = tm ? `${tm.title || 'Anlık Saha Krokisi'} · ${tm.scaleLabel || '1 kare ≈ 5m'}` : 'Anlık Saha Krokisi';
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
      const actors = resolveTacticalActors(tm);
      const props = (tm.props || []).filter((p) => p.kind !== 'road');
      const zones = tm.zones || [];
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
    svg.setAttribute('viewBox', '0 0 100 62');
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
    const m = app.state.map;
    if (!m) return;
    const nodes = m.nodes || [];
    const sel = nodes.find((n) => n.id === app.selectedMapNode) || nodes.find((n) => n.status === 'current') || nodes[0];
    svg.setAttribute('viewBox', '0 0 100 66');
    svg.innerHTML = buildLocalMapSvgContent(m, sel?.id, true);
    if (subhead) subhead.textContent = m.title || 'Sektör Haritası';
    info.innerHTML = formatLocalNodeDetailHtml(sel);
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
    const trustInfo = npcTrustInfo(n.trust);
    if (trustInfo) {
      metaBadges.push(`<span class="badge ${trustInfo.cls}" title="${escapeHtml(trustInfo.tip)}">${trustInfo.icon} ${trustInfo.label}</span>`);
    }
    if (facts.length > 0) metaBadges.push(`<span class="badge cyan">📖 ${facts.length} Kayıt</span>`);
    if (unknown > 0) metaBadges.push(`<span class="badge">🔒 ${unknown} Gizli</span>`);
    if (hasFresh) metaBadges.push('<span class="badge amber">🆕 YENİ</span>');
    return `
      <div class="codex-npc codex-npc-clickable" data-npc-id="${escapeHtml(n.id)}" title="Tam geçmiş dosyasını aç">
        ${n.portrait ? `<img src="${escapeHtml(resolveMediaUrl(n.portrait))}" alt="${escapeHtml(n.name)}" />` : ''}
        <div style="flex:1; min-width:0;">
          <div style="font-weight:700; font-size:0.86rem;">${escapeHtml(n.name)}</div>
          <div class="mono" style="font-size:0.68rem; color:var(--cyan); margin:2px 0 4px;">${escapeHtml(n.role || '')}${n.status ? ` · ${escapeHtml(n.status)}` : ''}</div>
          <div style="font-size:0.76rem; color:var(--text-dim); line-height:1.4;">${escapeHtml(n.notes || '')}</div>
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

  const codexTarget = $('codexContent') || $('tabCodex');
  if (codexTarget) {
    codexTarget.innerHTML = `
      <div class="mono" style="font-size:0.72rem; color:var(--amber); margin-bottom:6px;">ÖNEMLİ KİŞİLER</div>
      ${npcsHtml || '<div class="mono" style="font-size:0.75rem; color:var(--text-muted); margin-bottom:10px;">Henüz kayıt yok.</div>'}
      <div class="mono" style="font-size:0.72rem; color:var(--amber); margin:10px 0 6px;">İSTİHBARAT & BELGELER</div>
      ${intelHtml || '<div class="mono" style="font-size:0.75rem; color:var(--text-muted);">Henüz belge yok.</div>'}
      ${fallenHtml ? `<div class="mono" style="font-size:0.72rem; color:#fca5a5; margin:12px 0 6px;">🕯️ KAYIPLAR (KIA)</div>${fallenHtml}` : ''}
    `;
  }
}
