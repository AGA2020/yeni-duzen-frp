// Bölüm terfisi & perkler
// (docs/app.js'ten bölündü; ortak durum: state.js › app, DOM yardımcıları: dom.js)
import { $, escapeHtml, showToast } from './dom.js';
import { STATS_META } from './game-data.js';
import { bridgeFetch, bridgeUrl, broadcastStateToPeers, readHostToken, recordHostDiagnostic } from './host.js';
import { PERKS, STAT_MAX, formatMod, isLegacyStats, statModOf, statModifier, statScoreOf } from './items.js';
import { applyIncomingState, sendToHost, setConnBanner } from './session.js';
import { app, audio } from './state.js';
import { hostLiveEvent } from './live-scene.js';

// ================= CHAPTER PROMOTION & PERKS =================
export async function hostClaimPromotion(playerId, { stat, perkId }) {
  if (app.role !== 'host' || !app.state) return { ok: false, error: 'Host aktif değil.' };
  if (!app.bridgeAvailable) {
    return { ok: false, error: 'Yerel GM köprüsü bağlı değil.' };
  }
  try {
    const res = await bridgeFetch('/api/claim-promotion', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId, stat, perkId })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || 'Terfi onaylanamadı.' };
    }
    if (data.state) {
      applyIncomingState(data.state, app.whispersByPlayer);
      broadcastStateToPeers();
    }
    return { ok: true, state: data.state, gainedNotes: data.gainedNotes };
  } catch (err) {
    return { ok: false, error: 'GM köprüsüne ulaşılamadı: ' + err.message };
  }
}

export function openPromotionModal() {
  const me = app.state?.players?.[app.myPlayerId];
  if (!me?.pendingPromotion) return;
  app.promoSelectedStat = null;
  app.promoSelectedPerk = null;
  renderPromotionModal();
  $('promotionModal')?.classList.remove('hidden');
}

export function closePromotionModal() {
  $('promotionModal')?.classList.add('hidden');
}

export function renderPromotionModal() {
  const body = $('promotionModalBody');
  const me = app.state?.players?.[app.myPlayerId];
  const promo = me?.pendingPromotion;
  if (!body) return;
  if (!promo) {
    closePromotionModal();
    return;
  }
  const ownedPerks = new Set(me.perks || []);
  const legacy = isLegacyStats(me.stats);
  const statCap = legacy ? 4 : STAT_MAX;
  const statStep = legacy ? 1 : 2;
  const needStat = promo.grantStat !== false && STATS_META.some((s) => (legacy ? (me.stats?.[s.key] ?? 0) : statScoreOf(me, s.key)) < statCap);
  const needPerk = promo.grantPerk !== false && PERKS.some((pk) => !ownedPerks.has(pk.id));

  const statSection = needStat ? `
    <div class="promo-section">
      <div class="mono promo-section-title">1. STAT ARTIR (+${statStep} · MAKS ${legacy ? '+4' : STAT_MAX})</div>
      <div class="promo-stat-grid">
        ${STATS_META.map((s) => {
          const cur = legacy ? (me.stats?.[s.key] ?? 0) : statScoreOf(me, s.key);
          const maxed = cur >= statCap;
          const sel = app.promoSelectedStat === s.key;
          let valueText;
          if (legacy) {
            valueText = `${cur >= 0 ? '+' : ''}${cur}${maxed ? ' (MAKS)' : ` → ${cur + 1 >= 0 ? '+' : ''}${cur + 1}`}`;
          } else {
            const curMod = statModOf(me, s.key);
            const next = Math.min(STAT_MAX, cur + 2);
            const nextMod = statModifier(next);
            valueText = `${cur} (${formatMod(curMod)})${maxed ? ' MAKS' : ` → ${next} (${formatMod(nextMod)})`}`;
          }
          return `
            <button type="button" class="promo-stat-card ${sel ? 'selected' : ''}" data-promo-stat="${s.key}" ${maxed ? 'disabled' : ''}>
              <span class="k">${s.label}</span>
              <span class="v">${valueText}</span>
            </button>
          `;
        }).join('')}
      </div>
    </div>
  ` : '';

  const perkSection = needPerk ? `
    <div class="promo-section">
      <div class="mono promo-section-title">${needStat ? '2. ' : ''}SAHA UZMANLIĞI (KALICI PERK) SEÇ</div>
      <div class="promo-perk-grid">
        ${PERKS.map((pk) => {
          const owned = ownedPerks.has(pk.id);
          const sel = app.promoSelectedPerk === pk.id;
          return `
            <button type="button" class="promo-perk-card ${sel ? 'selected' : ''} ${owned ? 'owned' : ''}" data-promo-perk="${pk.id}" ${owned ? 'disabled' : ''}>
              <div class="promo-perk-head">
                <span>${pk.icon} <strong>${escapeHtml(pk.name)}</strong></span>
                ${owned ? '<span class="badge green">SAHİPSİN</span>' : ''}
              </div>
              <div class="promo-perk-desc">${escapeHtml(pk.desc)}</div>
            </button>
          `;
        }).join('')}
      </div>
    </div>
  ` : '';

  const exhausted = !needStat && !needPerk;
  const readyToConfirm = (!needStat || Boolean(app.promoSelectedStat)) && (!needPerk || Boolean(app.promoSelectedPerk));
  body.innerHTML = `
    <div class="promo-reason-box">
      <div class="mono" style="font-size:0.7rem; color:var(--amber); margin-bottom:4px;">OPERASYON ÖDÜLÜ</div>
      <div style="font-size:0.88rem; color:var(--text); line-height:1.45;">${escapeHtml(promo.reason || 'Bölüm sonu terfisi kazandın!')}</div>
    </div>
    ${statSection}
    ${perkSection}
    ${exhausted ? '<p>Alınabilir terfi ödülü kalmadı.</p>' : ''}
    <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:14px;">
      <button type="button" id="btnCancelPromotion" class="btn-ghost btn-sm">Sonra Seç</button>
      <button type="button" id="btnConfirmPromotion" class="btn-amber" ${readyToConfirm ? '' : 'disabled'}>🎖️ Terfiyi Onayla</button>
    </div>
  `;
}

export async function submitPromotionClaim() {
  const me = app.state?.players?.[app.myPlayerId];
  const promo = me?.pendingPromotion;
  if (!promo) return;
  const payload = {
    stat: app.promoSelectedStat || null,
    perkId: app.promoSelectedPerk || null
  };
  if (app.role === 'host') {
    const res = await hostClaimPromotion(app.myPlayerId, payload);
    if (!res.ok) {
      showToast(res.error || 'Terfi uygulanamadı.');
      return;
    }
    closePromotionModal();
    if (res.gainedNotes?.length === 0) {
      showToast('Alınabilir terfi ödülü kalmadı.');
    } else {
      audio.playRollResult(20, true);
      showToast('🎖️ Terfi onaylandı! Yeni gücün aktif.');
    }
  } else if (app.role === 'client') {
    if (sendToHost({ type: 'claim_promotion', ...payload })) {
      audio.playRollResult(20, true);
      closePromotionModal();
      showToast('🎖️ Terfi seçimin gönderildi...');
    }
  } else {
    showToast('Önizleme modunda terfi kaydı kapalı.');
  }
}

// Reveal the result that the bridge prepared for this pending roll.
export async function hostResolveRoll(playerId, rollId) {
  const roll = (app.state.pendingRolls || []).find((r) => r.id === rollId);
  if (!roll || roll.resolved || roll.playerId !== playerId) {
    return { ok: false, error: 'Bu zar sana ait değil ya da zaten atıldı.' };
  }
  if (app.rollsInFlight.has(rollId)) return { ok: false, error: 'Bu zar zaten atılıyor.' };
  if (!app.bridgeAvailable) return { ok: false, error: 'Yerel GM köprüsü algılanmadı (Host).' };
  app.rollsInFlight.add(rollId);
  try {
    const res = await bridgeFetch('/api/turn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventType: 'roll_request', rollId, playerId, players: app.state.players })
    });
    const data = await res.json();
    if (!res.ok || !data.ok || !data.roll) {
      return { ok: false, error: data.error || 'Zar köprüde reddedildi.', state: data.state };
    }
    return { ok: true, roll: data.roll, state: data.state };
  } catch (err) {
    return { ok: false, error: 'GM köprüsüne ulaşılamadı: ' + err.message };
  } finally {
    app.rollsInFlight.delete(rollId);
  }
}

// Eski kayıtlarda karar bekleyen kıl payı zarı tamamla.
export async function hostDecideRoll(playerId, rollId) {
  const roll = (app.state.pendingRolls || []).find((r) => r.id === rollId);
  if (!roll?.awaitingDecision || roll.playerId !== playerId) {
    return { ok: false, error: 'Bu zarda bekleyen bir kıl payı kararı yok.' };
  }
  if (!app.bridgeAvailable) return { ok: false, error: 'Yerel GM köprüsü algılanmadı (Host).' };
  try {
    const res = await bridgeFetch('/api/turn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventType: 'roll_decision', rollId, playerId, players: app.state.players })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) return { ok: false, error: data.error || 'Karar köprüde reddedildi.', state: data.state };
    return { ok: true, roll: data.roll, state: data.state };
  } catch (err) {
    return { ok: false, error: 'GM köprüsüne ulaşılamadı: ' + err.message };
  }
}

// Oturum raporu (oyun sonu → özel depo) gidip gitmediğini yalnız Host görür
export function showReportStatus(info) {
  if (!info || app.role !== 'host') return;
  if (info.status === 'sending') {
    showToast('📦 Oturum raporu özel depoya gönderiliyor…');
  } else if (info.status === 'sent') {
    showToast('📦 Oturum raporu özel depoya gönderildi.');
    if ($('connBanner')?.dataset.report === '1') setConnBanner(null);
  } else if (info.status === 'failed') {
    setConnBanner('warn', '⚠️ Oturum raporu gönderilemedi; bilgisayarında duruyor, bir sonraki oturum sonunda yeniden denenecek.', {
      label: 'Tekrar Dene',
      fn: async () => {
        setConnBanner(null);
        try {
          const res = await bridgeFetch('/api/report/retry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
        } catch (err) {
          showReportStatus({ status: 'failed', reason: err.message });
        }
      }
    });
    const banner = $('connBanner');
    if (banner) banner.dataset.report = '1';
    if (info.reason) console.warn('[rapor]', info.reason);
  }
}

export function connectHostSSE() {
  if (!app.bridgeAvailable) return;
  if (app.sse) app.sse.close();
  const token = app.hostToken || readHostToken();
  const qs = token ? `?token=${encodeURIComponent(token)}` : '';
  const stream = app.sse = new EventSource(bridgeUrl(`/api/events${qs}`));
  let streamFailed = false;
  let authPromptShown = false;
  stream.addEventListener('open', () => {
    if (app.sse !== stream) return;
    streamFailed = false;
    recordHostDiagnostic('sse_connected');
  });
  stream.addEventListener('error', () => {
    if (app.sse !== stream) return;
    if (!streamFailed) {
      streamFailed = true;
      recordHostDiagnostic('sse_disconnected');
    }
    if (stream.readyState !== EventSource.CLOSED || authPromptShown) return;
    authPromptShown = true;
    setConnBanner('warn', 'GM köprüsüne yeniden bağlanılamadı. Köprü yeniden başladıysa terminaldeki güncel anahtarı kullan.', {
      label: 'Köprüye Bağlan',
      fn: () => {
        const token = window.prompt('Köprü terminalindeki Host Yetki Anahtarını gir.')?.trim();
        if (!token) return;
        app.hostToken = token;
        try { sessionStorage.setItem('yd_host_token', token); } catch { /* ignore */ }
        setConnBanner(null);
        connectHostSSE();
      }
    });
  });
  // v4.81: canlı NPC konuşması: NPC sesi + altyazı (Host çalar ve oyunculara aktarır)
  stream.addEventListener('live_npc', (ev) => {
    if (app.sse !== stream) return;
    try { hostLiveEvent(JSON.parse(ev.data)); } catch { /* bozuk olay atlanır */ }
  });
  stream.addEventListener('report_status', (ev) => {
    if (app.sse !== stream) return;
    try { showReportStatus(JSON.parse(ev.data)); } catch { /* bildirim isteğe bağlı */ }
  });
  stream.addEventListener('state_update', (ev) => {
    if (app.sse !== stream) return;
    try {
      const data = JSON.parse(ev.data);
      applyIncomingState(data.state, data.whispersByPlayer || app.whispersByPlayer);
      broadcastStateToPeers();
    } catch (err) {
      recordHostDiagnostic('sse_invalid_event', { errorType: err?.name });
      console.warn('SSE parse error:', err);
    }
  });
}
