// Yazıyor göstergesi, harita pingi, takım envanteri, eşya devri
// (docs/app.js'ten bölündü; ortak durum: state.js › app, DOM yardımcıları: dom.js)
import { COVER_LABEL } from './character.js';
import { $, escapeHtml, showToast } from './dom.js';
import { STATS_META, portraitForArchetype } from './game-data.js';
import { bridgeFetch, broadcastStateToPeers } from './host.js';
import { PERKS_BY_ID, WEAPON_PROFICIENCIES, WILLPOWER_MAX, assignLoadoutSlots, describeRule, formatMod, isProficientWithWeapon, maxStressOf, playerProficiencies, statModOf, statScoreOf, weaponTierOf, willpowerOf, willpowerTierInfo } from './items.js';
import { resolveMediaUrl, safeSend } from './p2p-media.js';
import { renderMap } from './panels.js';
import { renderSquadAndSheet } from './render.js';
import { applyIncomingState, sendToHost } from './session.js';
import { app, audio } from './state.js';

// ================= EPHEMERAL TYPING INDICATOR =================
export function broadcastTypingSync() {
  if (app.role !== 'host') return;
  const typingIds = [...app.typingActiveIds];
  const msg = { type: 'typing_sync', typingIds };
  for (const conn of app.clientConns.values()) {
    if (conn.open) safeSend(conn, msg);
  }
}

export function hostSetTyping(playerId, active) {
  if (app.role !== 'host' || !playerId) return;
  const prevTimer = app.typingPeers.get(playerId);
  if (prevTimer) {
    clearTimeout(prevTimer);
    app.typingPeers.delete(playerId);
  }
  const had = app.typingActiveIds.has(playerId);
  if (active) {
    app.typingActiveIds.add(playerId);
    const t = setTimeout(() => {
      app.typingPeers.delete(playerId);
      if (app.typingActiveIds.delete(playerId)) {
        broadcastTypingSync();
        renderSquadAndSheet();
      }
    }, 4500);
    app.typingPeers.set(playerId, t);
  } else {
    app.typingActiveIds.delete(playerId);
  }
  if (had !== app.typingActiveIds.has(playerId)) {
    broadcastTypingSync();
    renderSquadAndSheet();
  }
}

export function notifyMyTyping(active) {
  if (app.role === 'solo' || !app.state || app.state.phase !== 'playing') return;
  const me = app.state.players?.[app.myPlayerId];
  if (!me || me.alive === false || me.ready) active = false;
  clearTimeout(app.myTypingTimer);
  app.myTypingTimer = null;

  if (active) {
    app.myTypingTimer = setTimeout(() => notifyMyTyping(false), 3500);
    const now = Date.now();
    if (now - app.myTypingSentAt < 1800) return;
    app.myTypingSentAt = now;
    if (app.role === 'host') {
      hostSetTyping(app.myPlayerId, true);
    } else if (app.role === 'client') {
      sendToHost({ type: 'typing_state', typing: true }, { silent: true });
    }
  } else {
    app.myTypingSentAt = 0;
    if (app.role === 'host') {
      hostSetTyping(app.myPlayerId, false);
    } else if (app.role === 'client') {
      sendToHost({ type: 'typing_state', typing: false }, { silent: true });
    }
  }
}

// ================= EPHEMERAL MAP TACTICAL PING =================
export function applyMapPing(ping) {
  if (!ping?.targetId) return;
  if (app.activeMapPing?.timer) clearTimeout(app.activeMapPing.timer);
  const timer = setTimeout(() => {
    if (app.activeMapPing?.id === ping.id) {
      app.activeMapPing = null;
      if (app.state) renderMap();
    }
  }, 6500);
  app.activeMapPing = { ...ping, timer };
  audio.playMapPing();
  const modalOpen = $('mapModal') && !$('mapModal').classList.contains('hidden');
  if (ping.mode === 'tactical') {
    if (app.tacticalCollapsed === true) app.tacticalCollapsed = false;
  } else if (app.activeTab !== 'map' && !modalOpen) {
    app.unreadMapPing = true;
    $('mapDot')?.classList.remove('hidden');
  }
  const byMe = ping.byId === app.myPlayerId;
  showToast(byMe
    ? `📍 Ekibe işaretlendi: ${ping.label}`
    : `📍 ${ping.byName} haritada işaretledi: ${ping.label}`);
  if (app.state) renderMap();
}

export function sendMapPing(mode, targetId, label) {
  if (!targetId) return;
  const me = app.state?.players?.[app.myPlayerId];
  const ping = {
    id: `mp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    mode: ['tactical', 'local', 'world'].includes(mode) ? mode : 'local',
    targetId: String(targetId),
    label: String(label || targetId).slice(0, 80),
    byId: app.myPlayerId,
    byName: me?.name || 'Direnişçi'
  };
  if (app.role === 'client') {
    if (!sendToHost({ type: 'map_ping', mode: ping.mode, targetId: ping.targetId, label: ping.label })) {
      return;
    }
    applyMapPing(ping);
    return;
  }
  applyMapPing(ping);
  if (app.role === 'host') {
    for (const conn of app.clientConns.values()) {
      if (conn.open) safeSend(conn, { type: 'map_ping', ping });
    }
  }
}

// ================= TEAMMATE LOADOUT INSPECTOR =================
export function openTeammateModal(playerId) {
  if (!app.state?.players?.[playerId]) return;
  app.inspectedPlayerId = playerId;
  $('teammateModal')?.classList.remove('hidden');
  renderTeammateModal();
}

export function closeTeammateModal() {
  app.inspectedPlayerId = null;
  $('teammateModal')?.classList.add('hidden');
}

export function renderTeammateModal() {
  const modal = $('teammateModal');
  if (!modal || modal.classList.contains('hidden') || !app.inspectedPlayerId) return;
  const p = app.state?.players?.[app.inspectedPlayerId];
  const body = $('teammateModalBody');
  const titleEl = $('teammateModalTitle');
  if (!p || !body) {
    closeTeammateModal();
    return;
  }
  const isMe = p.id === app.myPlayerId;
  if (titleEl) titleEl.textContent = `🎒 ${p.name}${isMe ? ' (SEN)' : ''}`;

  const pUrl = resolveMediaUrl(p.portrait || portraitForArchetype(p.archetypeId));
  const maxS = maxStressOf(p);
  const wp = willpowerOf(p);
  const wpInfo = willpowerTierInfo(wp);
  const myPerks = (p.perks || []).map((id) => PERKS_BY_ID[id]).filter(Boolean);
  const profKeys = playerProficiencies(p);
  const profText = profKeys.length
    ? `Basit + ${profKeys.map((k) => WEAPON_PROFICIENCIES[k] || k).join(', ')}`
    : 'Yalnızca Basit Silahlar';

  const renderSlotReadOnly = (item, slotTag, emptyHint) => {
    if (!item) {
      return `<div class="inv-slot-empty"><span class="inv-slot-tag">${slotTag}</span><span class="inv-slot-hint">${escapeHtml(emptyHint)}</span></div>`;
    }
    const wTier = weaponTierOf(item);
    const tierBadge = wTier === 'expert'
      ? (isProficientWithWeapon(p, item) ? '<span class="badge cyan">★ UZMAN ✓</span>' : '<span class="badge red">⚠ YETERSİZ</span>')
      : wTier === 'simple' ? '<span class="badge">BASİT</span>' : '';
    const qtyBadge = typeof item.ammo === 'number'
      ? `<span class="badge ${item.ammo <= 4 ? 'red' : 'amber'}">${item.ammo}${item.maxAmmo ? '/' + item.maxAmmo : ''} MERMİ</span>`
      : typeof item.uses === 'number'
        ? `<span class="badge cyan">${item.uses} KULLANIM</span>`
        : '';
    const ruleText = describeRule(item);
    return `
      <div class="inv-item" style="cursor:default;">
        ${slotTag ? `<div class="inv-slot-tag">${slotTag}</div>` : ''}
        <div class="inv-head">
          <span>${escapeHtml(item.name)}</span>
          <div style="display:flex; gap:4px; align-items:center; flex-wrap:wrap;">${[tierBadge, qtyBadge].filter(Boolean).join(' ')}</div>
        </div>
        ${item.desc ? `<div class="inv-desc">${escapeHtml(item.desc)}</div>` : ''}
        ${ruleText ? `<div class="inv-rule">⚙ ${escapeHtml(ruleText)}</div>` : ''}
      </div>
    `;
  };

  const slots = assignLoadoutSlots(p.inventory || []);
  const freeLabels = [];
  if (!slots.primary) freeLabels.push('Ana Silah');
  if (!slots.sidearm) freeLabels.push('Yan Silah');
  const eqFree = slots.equipment.filter((x) => !x).length;
  if (eqFree > 0) freeLabels.push(`${eqFree} Ekipman`);

  const extraSections = [];
  if (slots.armor.length) {
    extraSections.push('<div class="inv-subhead">🛡️ GİYİLEN ZIRH</div>', ...slots.armor.map((it) => renderSlotReadOnly(it, '', '')));
  }
  if (slots.intel.length) {
    extraSections.push('<div class="inv-subhead">📄 BELGELER &amp; İSTİHBARAT</div>', ...slots.intel.map((it) => renderSlotReadOnly(it, '', '')));
  }
  if (slots.overflow.length) {
    extraSections.push('<div class="inv-subhead warn">⚠ FAZLA YÜK</div>', ...slots.overflow.map((it) => renderSlotReadOnly(it, '', '')));
  }

  body.innerHTML = `
    <div class="tm-hero">
      <img class="tm-portrait" src="${escapeHtml(pUrl)}" alt="${escapeHtml(p.name)}" />
      <div style="flex:1; min-width:0;">
        <div style="font-size:1.02rem; font-weight:700; color:var(--text);">${escapeHtml(p.name)}</div>
        <div class="mono tm-meta-line">${escapeHtml(p.archetype || '')} · ${escapeHtml(p.generation || '')}${p.age ? ` (${p.age})` : ''}</div>
        <div style="display:flex; flex-wrap:wrap; gap:5px;">
          <span class="badge ${p.hp <= 0 ? 'red' : 'green'}">HP ${p.hp}/${p.maxHp}</span>
          <span class="badge ${(p.stress ?? 0) >= 8 ? 'red' : 'amber'}">STRES ${p.stress ?? 0}/${maxS}</span>
          <span class="badge ${wp <= 4 ? 'red' : wp <= 6 ? 'amber' : 'cyan'}" title="${escapeHtml(wpInfo.tip)}">İRADE ${wp}/${WILLPOWER_MAX}</span>
          <span class="badge">🛡️ ${COVER_LABEL[p.cover] || 'Açıkta'}</span>
          ${p.temperament ? `<span class="badge cyan">${escapeHtml(p.temperament)}</span>` : ''}
        </div>
      </div>
    </div>
    ${(p.bio || p.motive) ? `<div class="tm-bio">
      ${p.bio ? `<div>${escapeHtml(p.bio)}</div>` : ''}
      ${p.motive ? `<div style="margin-top:4px; color:var(--amber);"><strong>Amaç:</strong> ${escapeHtml(p.motive)}</div>` : ''}
    </div>` : ''}
    <div class="my-stats-row" style="margin-bottom:8px;">
      ${STATS_META.map((s) => {
        const score = statScoreOf(p, s.key);
        const mod = statModOf(p, s.key);
        return `<div class="my-stat-chip" title="${escapeHtml(s.title || '')}"><span class="k">${s.label}</span><span class="v">${score} <span class="m">(${formatMod(mod)})</span></span></div>`;
      }).join('')}
    </div>
    <div class="mono" style="font-size:0.68rem; color:var(--cyan); margin-bottom:8px;">🎖️ Silah Yeterliliği: ${escapeHtml(profText)}</div>
    ${myPerks.length ? `<div class="my-perks-row">${myPerks.map((pk) => `<span class="perk-chip" title="${escapeHtml(pk.desc)}">${pk.icon} ${escapeHtml(pk.name)}</span>`).join('')}</div>` : ''}
    <div class="mono" style="font-size:0.7rem; color:var(--amber); margin:8px 0 6px;">5 SLOTLU TAKTİK TEÇHİZAT</div>
    ${renderSlotReadOnly(slots.primary, '1 · ANA SİLAH', 'Boş')}
    ${renderSlotReadOnly(slots.sidearm, '2 · YAN SİLAH', 'Boş')}
    ${slots.equipment.map((eq, i) => renderSlotReadOnly(eq, `${i + 3} · EKİPMAN`, 'Boş')).join('')}
    ${extraSections.join('')}
    ${!isMe && p.alive !== false ? `<div class="mono tm-slot-summary">
      ${freeLabels.length
        ? `🤝 Boş slotlar: <strong>${escapeHtml(freeLabels.join(', '))}</strong> — kendi envanterinden "🤝 Ver" ile paylaşabilirsin.`
        : '⚠ Tüm 5 taktik slotu dolu (yalnızca mevcut sarf eşyalarının üstüne eklenebilir).'}
    </div>` : ''}
  `;
}

// ================= SQUAD ITEM TRANSFER =================
export async function hostTransferItem(fromPlayerId, itemId, toPlayerId) {
  if (app.role !== 'host' || !app.state) return { ok: false, error: 'Host aktif değil.' };
  if (!app.bridgeAvailable) {
    return { ok: false, error: 'Yerel GM köprüsü bağlı değil.' };
  }
  try {
    const res = await bridgeFetch('/api/transfer-item', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fromPlayerId, toPlayerId, itemId })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || 'Eşya devredilemedi.' };
    }
    if (data.state) {
      applyIncomingState(data.state, app.whispersByPlayer);
      broadcastStateToPeers();
    }
    return { ok: true, state: data.state };
  } catch (err) {
    return { ok: false, error: 'GM köprüsüne ulaşılamadı: ' + err.message };
  }
}

export async function transferItemToTeammate(itemId, toPlayerId) {
  if (!itemId || !toPlayerId) return;
  const targetName = app.state?.players?.[toPlayerId]?.name || 'Takım arkadaşı';
  if (app.role === 'host') {
    const res = await hostTransferItem(app.myPlayerId, itemId, toPlayerId);
    if (!res.ok) showToast(res.error || 'Eşya devredilemedi.');
    else showToast(`🤝 Eşya ${targetName} kişisine verildi!`);
  } else if (app.role === 'client') {
    if (sendToHost({ type: 'transfer_item', itemId, toPlayerId })) {
      showToast(`🤝 ${targetName} kişisine devir isteği gönderildi...`);
    }
  } else {
    showToast('Önizleme modunda eşya devri kapalı.');
  }
}

export async function hostDropItem(playerId, itemId) {
  if (app.role !== 'host' || !app.state) return { ok: false, error: 'Host aktif değil.' };
  if (!app.bridgeAvailable) {
    return { ok: false, error: 'Yerel GM köprüsü bağlı değil.' };
  }
  try {
    const res = await bridgeFetch('/api/drop-item', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId, itemId })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || 'Eşya bırakılamadı.' };
    }
    if (data.state) {
      applyIncomingState(data.state, app.whispersByPlayer);
      broadcastStateToPeers();
    }
    return { ok: true, state: data.state, itemName: data.itemName };
  } catch (err) {
    return { ok: false, error: 'GM köprüsüne ulaşılamadı: ' + err.message };
  }
}

export async function dropInventoryItem(itemId, itemName = '') {
  if (!itemId) return;
  const label = itemName || itemId;
  if (!window.confirm(`"${label}" eşyasını bırakmak / üsse zulalamak istediğine emin misin?\n(Envanter slotunu boşaltır.)`)) {
    return;
  }
  if (app.role === 'host') {
    const res = await hostDropItem(app.myPlayerId, itemId);
    if (!res.ok) showToast(res.error || 'Eşya bırakılamadı.');
    else showToast(`📦 ${res.itemName || label} bırakıldı/zulalandı.`);
  } else if (app.role === 'client') {
    if (sendToHost({ type: 'drop_item', itemId })) {
      showToast(`📦 ${label} bırakma isteği gönderildi...`);
    }
  } else {
    showToast('Önizleme modunda eşya bırakma kapalı.');
  }
}
