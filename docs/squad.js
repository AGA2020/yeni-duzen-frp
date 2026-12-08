// Yazıyor göstergesi, harita pingi, takım envanteri, eşya devri
// (docs/app.js'ten bölündü; ortak durum: state.js › app, DOM yardımcıları: dom.js)
import { COVER_LABEL } from './character.js';
import { $, escapeHtml, showToast } from './dom.js';
import { STATS_META, portraitForArchetype } from './game-data.js';
import { bridgeFetch, broadcastStateToPeers } from './host.js';
import { PERKS_BY_ID, WEAPON_PROFICIENCIES, WILLPOWER_MAX, assignLoadoutSlots, canFitInLoadout, classifyTacticalRange, describeRule, formatMod, isProficientWithWeapon, maxStressOf, playerProficiencies, statModOf, statScoreOf, weaponTierOf, willpowerOf, willpowerTierInfo } from './items.js';
import { resolveMediaUrl, safeSend } from './p2p-media.js';
import { renderMap } from './panels.js';
import { renderAll, renderSquadAndSheet } from './render.js';
import { applyIncomingState, sendToHost } from './session.js';
import { soloDropItem, soloStashPut, soloStashTake, soloTransferItem } from './solo-gm.js';
import { app, audio } from './state.js';
import { willpowerPortraitTrace } from './client-rules.js';
import { characterPrinciples } from './principles.js';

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
      <img class="tm-portrait ${willpowerPortraitTrace(p).cls}" src="${escapeHtml(pUrl)}" alt="${escapeHtml(p.name)}" />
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
    ${(p.bio || p.motive || characterPrinciples(p).length) ? `<div class="tm-bio">
      ${p.bio ? `<div>${escapeHtml(p.bio)}</div>` : ''}
      ${p.motive ? `<div style="margin-top:4px; color:var(--amber);"><strong>Amaç:</strong> ${escapeHtml(p.motive)}</div>` : ''}
      ${characterPrinciples(p).map((principle) => `<div style="margin-top:4px;"><strong>İlke</strong> · ${escapeHtml(principle)}</div>`).join('')}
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
    const res = soloTransferItem(app.state, app.myPlayerId, toPlayerId, itemId);
    if (!res.ok) showToast(res.error || 'Eşya devredilemedi.');
    else {
      renderAll();
      showToast(`🤝 ${res.itemName} → ${targetName} kişisine verildi!`);
    }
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
    const res = soloDropItem(app.state, app.myPlayerId, itemId);
    if (!res.ok) showToast(res.error || 'Eşya bırakılamadı.');
    else {
      renderAll();
      showToast(`📦 ${res.itemName || label} bırakıldı.`);
    }
  }
}

// ================= SHARED TEAM STASH (HQ / VEHICLE CHEST) =================
export function openStashModal() {
  if (!app.state?.stash) return;
  $('stashModal')?.classList.remove('hidden');
  renderStashModal();
}

export function closeStashModal() {
  $('stashModal')?.classList.add('hidden');
}

export function renderStashModal() {
  const modal = $('stashModal');
  if (!modal || modal.classList.contains('hidden')) return;
  const stash = app.state?.stash;
  const body = $('stashModalBody');
  const titleEl = $('stashModalTitle');
  if (!stash || !body) {
    closeStashModal();
    return;
  }
  const label = stash.label || 'Ortak Ekip Kasası';
  if (titleEl) titleEl.textContent = `🚐 ${label}`;

  const me = app.state?.players?.[app.myPlayerId];
  const accessible = Boolean(stash.accessible);
  const canUseNow = Boolean(
    accessible
    && app.state?.phase === 'playing'
    && me
    && me.alive !== false
    && (me.hp ?? 1) > 0
  );
  const items = Array.isArray(stash.items) ? stash.items : [];

  const renderStashCard = (item) => {
    const wTier = weaponTierOf(item);
    const tierBadge = wTier === 'expert'
      ? (isProficientWithWeapon(me, item) ? '<span class="badge cyan">★ UZMAN ✓</span>' : '<span class="badge red">⚠ YETERSİZ</span>')
      : wTier === 'simple' ? '<span class="badge">BASİT</span>' : '';
    const qtyBadge = typeof item.ammo === 'number'
      ? `<span class="badge ${item.ammo <= 4 ? 'red' : 'amber'}">${item.ammo}${item.maxAmmo ? '/' + item.maxAmmo : ''} MERMİ</span>`
      : typeof item.uses === 'number'
        ? `<span class="badge cyan">${item.uses} ADET</span>`
        : '';
    const ruleText = describeRule(item);
    const candidate = typeof item.uses === 'number' && item.uses > 1 ? { ...item, uses: 1 } : item;
    const fit = me ? canFitInLoadout(me.inventory || [], candidate) : { ok: false, reason: '' };
    const takeLabel = typeof item.uses === 'number' && item.uses > 1 ? '📤 1 Adet Al' : '📤 Al';
    const actionBtn = canUseNow
      ? (fit.ok
        ? `<button type="button" class="inv-use-btn inv-stash-btn" data-stash-take="${escapeHtml(item.id)}" data-stash-name="${escapeHtml(item.name)}">${takeLabel}</button>`
        : `<button type="button" class="inv-use-btn" disabled title="${escapeHtml(fit.reason.replace(/^Alıcının /, 'Senin '))}">⚠ Slot Dolu</button>`)
      : '';
    return `
      <div class="inv-item" style="cursor:default;">
        <div class="inv-head">
          <span>${escapeHtml(item.name)}</span>
          <div style="display:flex; gap:4px; align-items:center; flex-wrap:wrap;">${[tierBadge, qtyBadge].filter(Boolean).join(' ')}</div>
        </div>
        ${item.desc ? `<div class="inv-desc">${escapeHtml(item.desc)}</div>` : ''}
        ${ruleText ? `<div class="inv-rule">⚙ ${escapeHtml(ruleText)}</div>` : ''}
        ${actionBtn ? `<div class="inv-use">${actionBtn}</div>` : ''}
      </div>
    `;
  };

  const myPuttable = canUseNow
    ? (me.inventory || []).filter((it) => it && it.type !== 'intel' && me.pendingUse?.itemId !== it.id)
    : [];

  body.innerHTML = `
    <div class="stash-status-bar ${accessible ? 'is-open' : 'is-locked'}">
      <span class="badge ${accessible ? 'green' : 'amber'}">${accessible ? '🟢 ERİŞİLEBİLİR' : '🔒 UZAKTA'}</span>
      <span>${accessible
        ? 'Göreve çıkmadan önce 5 slotluk teçhizatını buradan değiştirebilirsin.'
        : 'Şu an kasadan uzaktasın — yalnızca içeride neler kaldığını görebilirsin.'}</span>
    </div>
    <div class="stash-section-head mono">📦 KASADAKİ TEÇHİZAT (${items.length})</div>
    ${items.length === 0
      ? '<div class="mono" style="font-size:0.76rem; color:var(--text-dim); padding:10px; text-align:center;">Kasa şu an boş.</div>'
      : items.map(renderStashCard).join('')}
    ${canUseNow ? `
      <div class="stash-section-head mono" style="margin-top:12px;">🎒 ÇANTANDAN KASAYA KOY (${myPuttable.length})</div>
      ${myPuttable.length === 0
        ? '<div class="mono" style="font-size:0.74rem; color:var(--text-dim); padding:6px 4px;">Kasaya bırakılabilecek eşyan yok.</div>'
        : `<div class="stash-put-list">${myPuttable.map((it) => `
          <div class="stash-put-row">
            <span class="stash-put-name">${escapeHtml(it.name)}${typeof it.uses === 'number' ? ` <small class="mono">(${it.uses})</small>` : typeof it.ammo === 'number' ? ` <small class="mono">(${it.ammo} mermi)</small>` : ''}</span>
            <button type="button" class="inv-use-btn inv-stash-btn" data-stash-put="${escapeHtml(it.id)}" data-stash-name="${escapeHtml(it.name)}">📥 Kasaya Koy</button>
          </div>
        `).join('')}</div>`}
    ` : ''}
  `;
}

export async function hostStashPut(playerId, itemId) {
  if (app.role !== 'host' || !app.state) return { ok: false, error: 'Host aktif değil.' };
  if (!app.bridgeAvailable) return { ok: false, error: 'Yerel GM köprüsü bağlı değil.' };
  try {
    const res = await bridgeFetch('/api/stash-put', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId, itemId })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) return { ok: false, error: data.error || 'Eşya kasaya konulamadı.' };
    if (data.state) {
      applyIncomingState(data.state, app.whispersByPlayer);
      broadcastStateToPeers();
    }
    return { ok: true, state: data.state, itemName: data.itemName };
  } catch (err) {
    return { ok: false, error: 'GM köprüsüne ulaşılamadı: ' + err.message };
  }
}

export async function hostStashTake(playerId, itemId) {
  if (app.role !== 'host' || !app.state) return { ok: false, error: 'Host aktif değil.' };
  if (!app.bridgeAvailable) return { ok: false, error: 'Yerel GM köprüsü bağlı değil.' };
  try {
    const res = await bridgeFetch('/api/stash-take', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId, itemId })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) return { ok: false, error: data.error || 'Eşya kasadan alınamadı.' };
    if (data.state) {
      applyIncomingState(data.state, app.whispersByPlayer);
      broadcastStateToPeers();
    }
    return { ok: true, state: data.state, itemName: data.itemName };
  } catch (err) {
    return { ok: false, error: 'GM köprüsüne ulaşılamadı: ' + err.message };
  }
}

export async function putItemInStash(itemId, itemName = '') {
  if (!itemId) return;
  const label = itemName || itemId;
  if (app.role === 'host') {
    const res = await hostStashPut(app.myPlayerId, itemId);
    if (!res.ok) showToast(res.error || 'Eşya kasaya konulamadı.');
    else showToast(`🚐 ${res.itemName || label} ortak kasaya konuldu.`);
  } else if (app.role === 'client') {
    if (sendToHost({ type: 'stash_put', itemId })) {
      showToast(`🚐 ${label} kasaya konuluyor...`);
    }
  } else {
    const res = soloStashPut(app.state, app.myPlayerId, itemId);
    if (!res.ok) showToast(res.error || 'Eşya kasaya konulamadı.');
    else {
      renderAll();
      showToast(`🚐 ${res.itemName || label} ortak kasaya konuldu.`);
    }
  }
}

export async function takeItemFromStash(itemId, itemName = '') {
  if (!itemId) return;
  const label = itemName || itemId;
  if (app.role === 'host') {
    const res = await hostStashTake(app.myPlayerId, itemId);
    if (!res.ok) showToast(res.error || 'Eşya kasadan alınamadı.');
    else showToast(`📤 ${res.itemName || label} çantana alındı.`);
  } else if (app.role === 'client') {
    if (sendToHost({ type: 'stash_take', itemId })) {
      showToast(`📤 ${label} kasadan alınıyor...`);
    }
  } else {
    const res = soloStashTake(app.state, app.myPlayerId, itemId);
    if (!res.ok) showToast(res.error || 'Eşya kasadan alınamadı.');
    else {
      renderAll();
      showToast(`📤 ${res.itemName || label} çantana alındı.`);
    }
  }
}

// ================= TACTICAL HOVER RULER & DRAG-TO-MOVE SVG OVERLAYS =================
export function buildRangeRulerSvg(fromPt, toPt, targetLabel = '', large = false) {
  if (!fromPt || !toPt) return '';
  const x1 = Number(fromPt.x);
  const y1 = Number(fromPt.y);
  const x2 = Number(toPt.x);
  const y2 = Number(toPt.y);
  if (!Number.isFinite(x1) || !Number.isFinite(y1) || !Number.isFinite(x2) || !Number.isFinite(y2)) return '';
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 1.5) return '';
  const distM = Math.max(1, Math.round(dist * 0.5));
  const band = classifyTacticalRange(distM);
  const fs = large ? 2.15 : 2.55;
  const txt = `📏 ~${distM}m · ${band.label}`;
  const pillW = Math.min(34, Math.max(12, txt.length * (fs * 0.58) + 3.0));
  const pillH = fs + 1.4;
  const mx = Math.max(pillW / 2 + 1.2, Math.min(100 - pillW / 2 - 1.2, (x1 + x2) / 2));
  const my = Math.max(2.2, Math.min(64.5 - pillH, (y1 + y2) / 2 - pillH - 0.8));
  return `
    <line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${band.color}" stroke-width="1.3" stroke-linecap="round" opacity="0.2" />
    <line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${band.color}" stroke-width="0.52" stroke-dasharray="1.6 1.1" stroke-linecap="round" opacity="0.92" />
    <circle cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="1.2" fill="none" stroke="${band.color}" stroke-width="0.48" />
    <rect x="${(mx - pillW / 2).toFixed(1)}" y="${my.toFixed(1)}" width="${pillW.toFixed(1)}" height="${pillH.toFixed(1)}" rx="0.9" fill="rgba(4,9,16,0.94)" stroke="${band.color}" stroke-width="0.34" />
    <text x="${mx.toFixed(1)}" y="${(my + pillH - 0.85).toFixed(1)}" text-anchor="middle" fill="${band.color}" font-size="${fs.toFixed(2)}" font-weight="700" font-family="JetBrains Mono, monospace">${escapeHtml(txt)}</text>
    ${targetLabel ? `<title>${escapeHtml(targetLabel)}: ~${distM}m (${escapeHtml(band.label)})</title>` : ''}
  `;
}

export function buildDragMovePreviewSvg(fromPt, toPt, targetLabel = '', large = false, budgetM = null, route = null) {
  return buildTacticalRouteSvg(fromPt, toPt, targetLabel, large, budgetM, route, true);
}

export function buildTacticalRouteSvg(fromPt, toPt, targetLabel, large, budgetM, route, showLabel) {
  if (!fromPt || !toPt) return '';
  const x1 = Number(fromPt.x);
  const y1 = Number(fromPt.y);
  const x2 = Number(toPt.x);
  const y2 = Number(toPt.y);
  if (!Number.isFinite(x1) || !Number.isFinite(y1) || !Number.isFinite(x2) || !Number.isFinite(y2)) return '';
  // v4.49: duvarın etrafından dolaşan yol kırık çizgiyle; mesafe yol boyunca
  const pts = [{ x: x1, y: y1 }];
  if (Array.isArray(route) && route.length > 2) {
    route.slice(1, -1).forEach((q) => {
      if (Number.isFinite(Number(q?.x)) && Number.isFinite(Number(q?.y))) pts.push({ x: Number(q.x), y: Number(q.y) });
    });
  }
  pts.push({ x: x2, y: y2 });
  for (let k = pts.length - 2; k >= 1; k--) {
    if (Math.hypot(pts[k].x - pts[k + 1].x, pts[k].y - pts[k + 1].y) < 0.3) pts.splice(k, 1);
  }
  let dist = 0;
  for (let k = 1; k < pts.length; k++) dist += Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y);
  if (dist < 2.2) return '';
  const distM = Math.max(1, Math.round(dist * 0.5));
  const last = pts[pts.length - 2];
  const dx = x2 - last.x;
  const dy = y2 - last.y;
  const segLen = Math.hypot(dx, dy) || 1;
  const ux = dx / segLen;
  const uy = dy / segLen;
  const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const ex = x2 - ux * Math.min(1.4, segLen * 0.5);
  const ey = y2 - uy * Math.min(1.4, segLen * 0.5);
  const linePts = [...pts.slice(0, -1), { x: ex, y: ey }].map((q) => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(' ');
  const mid = pts[Math.floor(pts.length / 2)];
  const midX = pts.length > 2 ? mid.x : (x1 + x2) / 2;
  const midY = pts.length > 2 ? mid.y : (y1 + y2) / 2;
  const col = '#f59e0b';
  const fs = large ? 2.15 : 2.55;
  const shortLbl = targetLabel ? String(targetLabel).trim().slice(0, 14) : '';
  const distTxt = Number(budgetM) > 0 ? `🏃 ~${distM}/${budgetM}m` : `🎯 ~${distM}m`;
  const txt = shortLbl ? `${distTxt} → ${shortLbl}` : distTxt;
  const pillW = Math.min(42, Math.max(12, txt.length * (fs * 0.56) + 3.0));
  const pillH = fs + 1.4;
  const mx = Math.max(pillW / 2 + 1.2, Math.min(100 - pillW / 2 - 1.2, midX));
  const my = Math.max(2.2, Math.min(64.5 - pillH, midY - pillH - 1.0));
  return `
    <polyline points="${linePts}" fill="none" stroke="${col}" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" opacity="0.28" />
    <polyline class="move-intent-line" points="${linePts}" fill="none" stroke="${col}" stroke-width="0.72" stroke-dasharray="2.1 1.2" stroke-linecap="round" stroke-linejoin="round" />
    <polygon points="0,-1.25 2.4,0 0,1.25" fill="${col}" transform="translate(${ex.toFixed(1)},${ey.toFixed(1)}) rotate(${angleDeg.toFixed(1)})" />
    <circle cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="2.4" fill="rgba(245,158,11,0.18)" stroke="${col}" stroke-width="0.52" stroke-dasharray="1.1 0.85" />
    <circle cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="0.58" fill="${col}" />
    ${showLabel ? `<rect x="${(mx - pillW / 2).toFixed(1)}" y="${my.toFixed(1)}" width="${pillW.toFixed(1)}" height="${pillH.toFixed(1)}" rx="0.9" fill="rgba(4,9,16,0.95)" stroke="${col}" stroke-width="0.38" />
    <text x="${mx.toFixed(1)}" y="${(my + pillH - 0.85).toFixed(1)}" text-anchor="middle" fill="#fde68a" font-size="${fs.toFixed(2)}" font-weight="700" font-family="JetBrains Mono, monospace">${escapeHtml(txt)}</text>` : ''}
  `;
}
