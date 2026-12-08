// Host araçları: AFK, özet, kayıtlar, karne, hikâye kitabı, oturum sonu, dışa aktarım
// (docs/app.js'ten bölündü; ortak durum: state.js › app, DOM yardımcıları: dom.js)
import { TABLE_ROMANCE, cleanTableLimits, mediaIdleNotice, mediaQuotaNotice, playersWithPendingActions } from './client-rules.js';
import { diagnosticHistory } from './diagnostics.js';
import { $, buildCharacterObject, escapeHtml, showToast } from './dom.js';
import { bridgeFetch, broadcastStateToPeers, checkAllPlayersReadyAndSubmit, hostDiagnostics, hostPersistPlayers } from './host.js';
import { buildSessionAwards, formatSessionSummaryDiscord } from './session-awards.js';
import { isAudioPlayable, safeSend } from './p2p-media.js';
import { renderAll, showLobbyScreen } from './render.js';
import { applyIncomingState } from './session.js';
import { app, audio } from './state.js';

export function togglePlayerAfk(playerId) {
  if (app.role !== 'host' || !app.state?.players?.[playerId]) return;
  const p = app.state.players[playerId];
  if (p.alive === false) return;
  p.afk = !p.afk;
  if (p.afk) p.ready = false;
  hostPersistPlayers(p.afk ? `⏸ ${p.name} geçici olarak AFK işaretlendi.` : `▶ ${p.name} tekrar masaya döndü.`);
  broadcastStateToPeers();
  renderAll();
  checkAllPlayersReadyAndSubmit();
}

export function openRecapModal() {
  renderRecapModal();
  $('recapModal')?.classList.remove('hidden');
}

export function closeRecapModal() {
  $('recapModal')?.classList.add('hidden');
}

export function renderRecapModal() {
  const body = $('recapModalBody');
  if (!body || !app.state) return;
  const st = app.state;
  const recap = st.recap;
  const sec = st.sector || {};
  const clocks = (st.clocks || []).map((c) => `<span class="badge ${c.kind === 'danger' ? 'red' : 'cyan'}">${escapeHtml(c.label)} ${c.filled}/${c.segments}</span>`).join(' ');
  const isHost = app.role === 'host';
  const recapVideoBanner = `
    <div class="recap-video-banner">
      <div class="recap-video-meta">
        <div class="recap-video-kicker mono">🎬 BÖLÜM 2 AÇILIŞ ÖZETİ · 47 SN · SESLİ VİDEO</div>
        <div class="recap-video-title">Önceki Bölümde: Sektör 04 → Kuzey Viyadüğü → Şafak Karartması</div>
        <div class="recap-video-sub">3. Bulvar kaçışı, 16 gencin kurtarılışı, şifreli sevk tableti ve kırsaldan gelen telsiz sinyali.</div>
      </div>
      <div class="recap-video-actions">
        <button type="button" class="btn-primary btn-sm" data-play-recap-video="recap_ch2">▶ Videolu Özeti İzle</button>
        ${isHost ? '<button type="button" class="btn-amber btn-sm" data-watch-party-video="recap_ch2" title="Bağlı tüm oyuncuların ekranında Bölüm 2 özet videosunu aynı anda başlatır">📺 Tüm Masada Başlat (Watch Party)</button>' : ''}
        <button type="button" class="btn-ghost btn-sm" data-open-session-summary="1" title="Ekip zar istatistikleri, gece ödülleri ve Discord özeti">📊 Operasyon Karnesi</button>
      </div>
    </div>
  `;

  if (recap?.summary) {
    const playing = audio.narrationId === '__recap__';
    const hasAudio = Boolean(recap.audioUrl);
    const playable = hasAudio && isAudioPlayable(recap.audioUrl);
    const loading = hasAudio && !playable && (app.requestedMedia.has(recap.audioUrl) || app.incomingChunks.has(recap.audioUrl));
    const audioBtn = hasAudio
      ? `<button type="button" class="btn-amber btn-sm" data-play-recap-audio="1" ${loading ? 'disabled' : ''}>${playing ? '⏹ Özeti Durdur' : (playable ? '🎙️ Sesli Özeti Dinle' : loading ? '⏳ Ses İndiriliyor...' : '📥 Sesli Özeti İndir & Dinle')}</button>`
      : '';
    body.innerHTML = `
      ${recapVideoBanner}
      <div class="recap-hero">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
          <div class="recap-headline">${escapeHtml(recap.title || 'Önceki Bölümde...')}</div>
          ${audioBtn}
        </div>
        <div class="mono" style="font-size:0.72rem; color:var(--text-dim);">
          ${escapeHtml(sec.name || 'Sektör 04')} · TUR #${st.turnNumber || 0} · ${escapeHtml(sec.threatLabel || '')}
        </div>
        <div class="recap-text">${escapeHtml(recap.summary)}</div>
        ${clocks ? `<div style="display:flex; flex-wrap:wrap; gap:6px;">${clocks}</div>` : ''}
      </div>
    `;
    return;
  }

  // Fallback auto-recap from the latest story turns
  const recentNarratives = (st.feed || [])
    .filter((e) => (e.type === 'narration' || e.type === 'npc' || e.type === 'broadcast') && e.text)
    .slice(-5);
  body.innerHTML = `
    ${recapVideoBanner}
    <div class="recap-hero">
      <div class="recap-headline">Son Gelişmeler · Tur #${st.turnNumber || 0}</div>
      <div class="mono" style="font-size:0.72rem; color:var(--text-dim);">
        ${escapeHtml(sec.name || 'Sektör 04')} (${escapeHtml(sec.timeOfDay || '')}) · ${escapeHtml(st.scene?.title || '')}
      </div>
      ${clocks ? `<div style="display:flex; flex-wrap:wrap; gap:6px;">${clocks}</div>` : ''}
      ${recentNarratives.length
        ? `<div class="recap-auto-list">${recentNarratives.map((e) => `
            <div class="recap-auto-item">
              <div class="mono" style="font-size:0.68rem; color:var(--amber); margin-bottom:3px;">${escapeHtml(e.speaker || 'GM')}${e.turn ? ` · T#${e.turn}` : ''}</div>
              <div>${escapeHtml(e.text)}</div>
            </div>
          `).join('')}</div>`
        : '<div class="mono" style="color:var(--text-muted); font-size:0.8rem;">Henüz kaydedilmiş bir hikâye özeti yok. Oturum ilerledikçe GM veya sistem burayı güncelleyecek.</div>'}
    </div>
  `;
}

export async function openSavesModal() {
  if (app.role !== 'host' || !app.bridgeAvailable) {
    showToast('Kayıt yönetimi yalnızca yerel köprüye bağlı Host tarafından kullanılabilir.');
    return;
  }
  $('savesModal')?.classList.remove('hidden');
  if ($('lowBandwidthToggle')) $('lowBandwidthToggle').checked = app.lowBandwidth;
  fillTableLimits();
  await Promise.all([refreshSavesList(), refreshWritingReport(), loadMediaBackupPreference()]);
}

/** v4.70: Masa sınırları formunu köprüdeki değerle doldurur. */
export function fillTableLimits(limits = app.state?.tableLimits) {
  const t = cleanTableLimits(limits);
  if ($('tableRomance')) $('tableRomance').value = t.romance;
  if ($('tableLines')) $('tableLines').value = t.lines || '';
  describeTableRomance();
}

export function describeTableRomance() {
  const key = $('tableRomance')?.value;
  if ($('tableRomanceDesc')) $('tableRomanceDesc').textContent = `${TABLE_ROMANCE[key]?.desc || ''} GM her tur görür; değiştirince bir sonraki cevaptan itibaren uyar.`;
}

export async function saveTableLimits() {
  if (app.role !== 'host' || !app.bridgeAvailable) return;
  const body = cleanTableLimits({ romance: $('tableRomance')?.value, lines: $('tableLines')?.value });
  try {
    const res = await bridgeFetch('/api/table-limits', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data?.error || `HTTP ${res.status}`);
    if (data.state) applyIncomingState(data.state, app.whispersByPlayer);
    fillTableLimits(data.tableLimits);
    showToast(`🧭 Masa sınırları kaydedildi: Romantizm ${TABLE_ROMANCE[data.tableLimits.romance].label}${data.tableLimits.lines ? ' · kesin sınırlar var' : ''}.`);
  } catch (err) {
    showToast('Masa sınırları kaydedilemedi: ' + err.message);
  }
}

export async function downloadStoryBook() {
  if (app.role !== 'host' || !app.bridgeAvailable) return;
  try {
    const res = await bridgeFetch('/api/story?format=html', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const html = await res.text();
    downloadFile(html, 'text/html;charset=utf-8', `yeni-duzen-hikaye-${new Date().toISOString().slice(0, 10)}-tur${app.state?.turnNumber ?? 0}.html`);
    showToast('📖 Hikâye kitabı indirildi.');
  } catch (err) {
    showToast('Hikâye kitabı indirilemedi: ' + err.message);
  }
}

export async function endSession() {
  if (app.role !== 'host' || !app.bridgeAvailable) return;
  // v4.55: hamle yazmakta olan ya da yazıp Hazır vermiş oyuncuları adıyla söyle
  const pending = playersWithPendingActions(app.state?.players, [...(app.typingActiveIds || [])]);
  const pendingLine = pending.length
    ? `\n\n⚠ ${pending.join(', ')} şu an hamle yazıyor ya da yazıp Hazır verdi. Yazdıkları kaybolmaz: Hazır verilen hamleler ve yazı kutusunda kalan taslaklar sonraki oturumun ilk turunda geri gelir; GM kapanışta onları sonuçlandırmaz.`
    : '';
  if (!window.confirm(`Oturumu bitirmek istiyor musun?\n\nTarihli bir yedek alınacak ve GM kapanış sahnesiyle "Önceki Bölümde" özetini yazacak. Ardından oturum raporu (karne, hikâye, GM günlüğü) kendiliğinden özel rapor deposuna gider.${pendingLine}`)) return;
  try {
    const res = await bridgeFetch('/api/session/end', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
    closeSavesModal();
    // v4.61: karne hemen açılmaz; GM kapanışı yazınca herkeste jenerik oynar, sonunda karne açılır
    showToast(`🏁 Oturum kapanıyor. Yedek: ${data.save?.label || 'alındı'}. GM kapanışı yazınca jenerik ve karne herkeste açılacak.`);
  } catch (err) {
    showToast('Oturum bitirilemedi: ' + err.message);
  }
}

/**
 * v4.66: görsel kotası doldu uyarısı (yalnız Host; köprü ajan işi alınca ya da teslim edince kaldırır).
 * v4.77: kota yoksa "Görsel Ajanı bağlı değil" uyarısı (iş ~3 dk kimse almadı).
 */
let mediaBackupPreference = { bridge: null, enabled: null, pending: false };

function currentMediaBackupPreference() {
  if (mediaBackupPreference.bridge !== app.bridgeBase) {
    mediaBackupPreference = { bridge: app.bridgeBase, enabled: null, pending: false };
  }
  return mediaBackupPreference;
}

function syncMediaBackupControls(pref) {
  const toggle = $('mediaBackupToggle');
  if (toggle) {
    if (!pref.pending) toggle.checked = pref.enabled === true;
    toggle.disabled = pref.pending || pref.enabled === null;
    toggle.onchange = () => saveMediaBackupPreference(toggle.checked);
  }
  const close = $('btnDisableMediaBackup');
  if (close) {
    close.disabled = pref.pending || pref.enabled !== true;
    close.onclick = () => saveMediaBackupPreference(false);
  }
}

async function loadMediaBackupPreference() {
  if (app.role !== 'host' || !app.bridgeAvailable) return;
  const pref = currentMediaBackupPreference();
  if (pref.pending) return;
  pref.pending = true;
  syncMediaBackupControls(pref);
  try {
    const res = await bridgeFetch('/api/media-preferences');
    const data = await res.json();
    if (res.ok && typeof data.backupEnabled === 'boolean') pref.enabled = data.backupEnabled;
  } catch { /* Try again when the Host opens the settings. */ }
  finally {
    pref.pending = false;
    if (pref === mediaBackupPreference && pref.bridge === app.bridgeBase) renderMediaQuotaBanner(false);
  }
}

async function saveMediaBackupPreference(enabled) {
  if (app.role !== 'host' || !app.bridgeAvailable) return;
  const pref = currentMediaBackupPreference();
  if (pref.pending || pref.enabled === null) return;
  pref.pending = true;
  syncMediaBackupControls(pref);
  try {
    const res = await bridgeFetch('/api/media-preferences', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ backupEnabled: enabled })
    });
    const data = await res.json();
    if (!res.ok || typeof data.backupEnabled !== 'boolean') throw new Error(data.error || 'Tercih kaydedilemedi.');
    pref.enabled = data.backupEnabled;
    showToast(pref.enabled ? 'Görsel yedeği açıldı.' : 'Görsel yedeği kapatıldı. Antigravity devam ediyor.');
  } catch (err) {
    showToast(err.message);
  } finally {
    pref.pending = false;
    if (pref === mediaBackupPreference && pref.bridge === app.bridgeBase) renderMediaQuotaBanner(false);
  }
}

export function renderMediaQuotaBanner(allowLoad = true) {
  const el = $('mediaQuotaBanner');
  if (!el) return;
  const host = app.role === 'host' && app.bridgeAvailable;
  const pref = currentMediaBackupPreference();
  const notice = host ? (mediaQuotaNotice(app.state?.mediaQuota) || mediaIdleNotice(app.state?.mediaIdle)) : null;
  syncMediaBackupControls(pref);
  if (notice && pref.enabled === null && allowLoad && !pref.pending) void loadMediaBackupPreference();
  el.classList.toggle('hidden', !notice || pref.enabled !== true);
  if (!notice) return;
  $('mediaQuotaText').textContent = notice.text;
  const btn = $('btnCopyMediaAgent');
  btn.classList.toggle('hidden', !notice.copy);
  btn.title = notice.copy || '';
  btn.onclick = notice.copy ? async () => {
    try {
      await navigator.clipboard.writeText(notice.copy);
      showToast('📋 Görsel Ajanı talimatı kopyalandı.');
    } catch {
      showToast(notice.copy);
    }
  } : null;
}

export function openSessionSummaryModal() {
  renderSessionSummaryModal();
  $('sessionSummaryModal')?.classList.remove('hidden');
}

export function closeSessionSummaryModal() {
  $('sessionSummaryModal')?.classList.add('hidden');
}

export function renderSessionSummaryModal() {
  const body = $('sessionSummaryBody');
  if (!body || !app.state) return;
  const st = app.state;
  const { totals, awards, rows } = buildSessionAwards(st);
  const isHost = app.role === 'host';
  const sec = st.sector || {};

  const totalsHtml = `
    <div class="session-summary-meta mono">
      <span>📍 ${escapeHtml(sec.name || 'Sektör 04')}</span>
      <span>•</span>
      <span>🎬 ${escapeHtml(st.scene?.title || 'Operasyon')}</span>
      <span>•</span>
      <span>${totals.startTurn === null ? `KAMPANYA TOPLAMI · TUR #${totals.turns}` : `OTURUM · TUR #${totals.startTurn}–${totals.turns}`}</span>
    </div>
    <div class="session-summary-totals">
      <div class="summary-stat-pill">
        <div class="summary-stat-val mono">${totals.rolls}</div>
        <div class="summary-stat-lbl">Toplam Zar (${totals.successRate ?? 0}%)</div>
      </div>
      <div class="summary-stat-pill is-good">
        <div class="summary-stat-val mono">${totals.nat20} / ${totals.nat1}</div>
        <div class="summary-stat-lbl">Nat 20 / Nat 1</div>
      </div>
      <div class="summary-stat-pill">
        <div class="summary-stat-val mono">${totals.aliveCount}/${totals.totalPlayers}</div>
        <div class="summary-stat-lbl">Hayatta Kalan</div>
      </div>
      <div class="summary-stat-pill">
        <div class="summary-stat-val mono">${totals.assists + totals.heals}</div>
        <div class="summary-stat-lbl">Destek &amp; Tedavi</div>
      </div>
      <div class="summary-stat-pill">
        <div class="summary-stat-val mono">${totals.codexCount}</div>
        <div class="summary-stat-lbl">Toplam Dosya</div>
      </div>
    </div>
  `;

  const awardsHtml = awards.length
    ? `
      <div class="summary-section-title mono">🏆 ${totals.startTurn === null ? 'KAMPANYA ÖDÜLLERİ' : 'GECE ÖDÜLLERİ'}</div>
      <div class="summary-awards-grid">
        ${awards.map((a) => `
          <div class="summary-award-card">
            <div class="summary-award-icon">${escapeHtml(a.icon)}</div>
            <div class="summary-award-info">
              <div class="summary-award-title">${escapeHtml(a.title)}</div>
              <div class="summary-award-winner">${escapeHtml(a.playerName)}</div>
              <div class="summary-award-detail mono">${escapeHtml(a.detail)}</div>
            </div>
          </div>
        `).join('')}
      </div>
    `
    : '<div class="summary-empty mono">Henüz ödül dağıtacak kadar zar veya ekip aksiyonu kaydedilmedi. İlk çatışma ve zarlardan sonra gece ödülleri otomatik dolacak!</div>';

  const rowsHtml = rows.length
    ? `
      <div class="summary-section-title mono">🪖 EKİP DÖKÜMÜ</div>
      <div class="summary-table-wrap">
        <table class="summary-table">
          <thead>
            <tr>
              <th>Karakter</th>
              <th class="num">Zar</th>
              <th class="num">20 / 1</th>
              <th class="num">Destek</th>
              <th class="num">Hasar</th>
              <th class="num">Durum</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((r) => `
              <tr class="${r.alive ? '' : 'is-kia'}">
                <td>
                  <strong>${escapeHtml(r.name)}</strong>
                  <span class="summary-row-arch mono">${escapeHtml(r.archetype || '')}</span>
                </td>
                <td class="num mono">${r.rolls > 0 ? `${r.successes}/${r.rolls}` : '—'}</td>
                <td class="num mono">${r.nat20}/${r.nat1}</td>
                <td class="num mono">${r.assists}</td>
                <td class="num mono">${r.damageTaken}</td>
                <td class="num mono">${r.alive ? `HP ${r.hp}/${r.maxHp}` : '💀 KIA'}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `
    : '';

  body.innerHTML = `
    ${totalsHtml}
    ${awardsHtml}
    ${rowsHtml}
    <div class="summary-actions">
      <button type="button" class="btn-primary btn-sm" data-copy-summary-discord="1">📋 Discord İçin Kopyala</button>
      ${isHost ? '<button type="button" class="btn-amber btn-sm" data-broadcast-summary="1" title="Operasyon Karnesini bağlı tüm oyuncuların ekranında açar">📺 Tüm Masada Göster</button>' : ''}
      ${isHost && app.bridgeAvailable ? '<button type="button" class="btn-sm" data-download-story-summary="1">📖 Hikâye Kitabını İndir</button>' : ''}
    </div>
  `;
}

export async function copySessionSummaryDiscord() {
  if (!app.state) return;
  const md = formatSessionSummaryDiscord(app.state);
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(md);
    } else {
      const ta = document.createElement('textarea');
      ta.value = md;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    showToast('📋 Operasyon Karnesi Discord formatında kopyalandı!');
  } catch {
    showToast('Panoya kopyalanamadı.');
  }
}

export function hostBroadcastSessionSummary() {
  if (app.role !== 'host') {
    openSessionSummaryModal();
    return;
  }
  let sent = 0;
  for (const conn of app.clientConns.values()) {
    if (conn.open) {
      safeSend(conn, { type: 'watch_party_summary' });
      sent += 1;
    }
  }
  openSessionSummaryModal();
  showToast(sent > 0
    ? `📺 Operasyon Karnesi ${sent} bağlı oyuncunun ekranında açıldı!`
    : '🏁 Operasyon Karnesi açıldı (bağlı oyuncu yok).');
}

export async function refreshWritingReport() {
  const el = $('writingReport');
  if (!el) return;
  el.innerHTML = '<div class="mono" style="font-size:0.72rem; color:var(--text-muted);">Karne yükleniyor...</div>';
  try {
    const res = await bridgeFetch('/api/writing-stats', { cache: 'no-store' });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
    const r = data.rates || {};
    const badge = (label, value, cls = 'cyan') => (value == null ? '' : `<span class="badge ${cls}">${escapeHtml(label)}: %${value}</span>`);
    const rates = [
      badge('Karşılanan hamle', r.addressedPct, r.addressedPct >= 90 ? 'cyan' : 'amber'),
      badge('Sahneye alınan sessiz oyuncu', r.quietAnsweredPct),
      badge('NPC tepkisi', r.habitsAnsweredPct),
      badge('Kullanılan anı', r.callbacksAnsweredPct),
      data.timing ? `<span class="badge ${data.timing.avgSec <= 90 ? 'cyan' : 'amber'}">Ort. GM cevabı: ${escapeHtml(String(data.timing.avgSec))} sn</span>` : ''
    ].join('');
    el.innerHTML = `
      ${rates ? `<div class="writing-report-rates">${rates}</div>` : ''}
      <ul>${(data.lines || []).map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul>
    `;
  } catch (err) {
    el.innerHTML = `<div class="mono" style="font-size:0.72rem; color:#fca5a5;">Karne okunamadı: ${escapeHtml(err.message)}</div>`;
  }
}

export function closeSavesModal() {
  $('savesModal')?.classList.add('hidden');
}

export async function refreshSavesList() {
  const listEl = $('savesList');
  if (!listEl) return;
  listEl.innerHTML = '<div class="mono" style="font-size:0.76rem; color:var(--text-muted);">Kayıtlar yükleniyor...</div>';
  try {
    const res = await bridgeFetch('/api/saves', { cache: 'no-store' });
    const data = await res.json();
    const saves = data.saves || [];
    if (!saves.length) {
      listEl.innerHTML = '<div class="mono" style="font-size:0.76rem; color:var(--text-muted); padding:10px 0;">Henüz alınmış bir oturum yedeği yok. Yukarıdan ilk yedeğini alabilirsin.</div>';
      return;
    }
    listEl.innerHTML = saves.map((s) => {
      const dt = s.createdAt ? new Date(s.createdAt).toLocaleString('tr-TR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
      const playersStr = (s.playerNames || []).length ? ` · ${s.playerNames.join(', ')}` : '';
      return `
        <div class="save-item">
          <div class="save-item-meta">
            <div class="save-item-title">
              <span>${escapeHtml(s.label || s.id)}</span>
              ${s.auto ? '<span class="badge">OTO</span>' : '<span class="badge cyan">KAYIT</span>'}
              <span class="badge amber">TUR #${s.turnNumber ?? 0}</span>
            </div>
            <div class="save-item-sub">${escapeHtml(dt)} · ${escapeHtml(s.sectorName || '')}${escapeHtml(playersStr)}</div>
          </div>
          <button type="button" class="btn-sm" data-load-save="${escapeHtml(s.id)}">↺ Yükle</button>
        </div>
      `;
    }).join('');
  } catch (err) {
    listEl.innerHTML = `<div class="mono" style="font-size:0.76rem; color:#fca5a5;">Kayıtlar okunamadı: ${escapeHtml(err.message)}</div>`;
  }
}

export async function createCampaignSave() {
  const input = $('saveLabelInput');
  const label = input?.value?.trim() || '';
  try {
    const res = await bridgeFetch('/api/saves/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'Kayıt alınamadı.');
    if (input) input.value = '';
    showToast(`💾 Yedek alındı: ${data.save?.label || 'OK'}`);
    await refreshSavesList();
  } catch (err) {
    showToast('Yedek hatası: ' + err.message);
  }
}

export async function loadCampaignSave(saveId) {
  if (!saveId) return;
  const ok = window.confirm('Bu kaydı yüklemek istediğine emin misin? Mevcut durum önce otomatik yedeklenecek ve tüm oyuncular yüklenen kayda geçecek.');
  if (!ok) return;
  try {
    const res = await bridgeFetch('/api/saves/load', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: saveId })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'Kayıt yüklenemedi.');
    if (data.state) {
      app.playedAudioIds.clear();
      app.playedSfxIds.clear();
      app.seenCodexUnlockIds.clear();
      app.unreadCodex = false;
      applyIncomingState(data.state, app.whispersByPlayer);
      broadcastStateToPeers();
    }
    closeSavesModal();
    showToast(`↺ Kayıt yüklendi (Tur #${data.state?.turnNumber ?? 0}).`);
  } catch (err) {
    showToast('Yükleme hatası: ' + err.message);
  }
}

export async function resetCampaign() {
  const ok = window.confirm('Kampanyayı tertemiz Tur #0 lobisine sıfırlamak istediğine emin misin? (Mevcut durum otomatik yedeklenir.)');
  if (!ok) return;
  try {
    const res = await bridgeFetch('/api/saves/reset', { method: 'POST' });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'Sıfırlanamadı.');
    if (data.state) {
      app.playedAudioIds.clear();
      app.playedSfxIds.clear();
      app.seenCodexUnlockIds.clear();
      app.unreadCodex = false;
      try { sessionStorage.removeItem('yd_intro_played'); } catch { /* ignore */ }
      audio.stopNarration();
      data.state.players = { [app.myPlayerId]: buildCharacterObject() };
      applyIncomingState(data.state, {});
      hostPersistPlayers();
      broadcastStateToPeers();
      showLobbyScreen();
    }
    closeSavesModal();
    showToast('🔄 Yeni kampanya (Tur #0) başlatıldı; eski durum otomatik yedeklendi.');
  } catch (err) {
    showToast('Sıfırlama hatası: ' + err.message);
  }
}

export async function exportHostDiagnostics() {
  if (app.role !== 'host' && (app.role || (!hostDiagnostics.length && !app.hostToken))) return;
  let bridgeStatus = 'unavailable';
  let bridgeEvents = [];
  if (app.bridgeAvailable) {
    try {
      const res = await bridgeFetch('/api/diagnostics', { cache: 'no-store', signal: AbortSignal.timeout(2500) });
      if (res.ok) {
        const result = await res.json();
        if (result.ok && Array.isArray(result.events)) {
          bridgeEvents = diagnosticHistory(result.events, 'bridge');
          bridgeStatus = 'included';
        }
      } else if (res.status === 401) {
        bridgeStatus = 'unauthorized';
      }
    } catch { /* browser history can still be exported */ }
  }

  const exportedAt = new Date().toISOString();
  const report = {
    formatVersion: 1,
    exportedAt,
    bridgeStatus,
    timeline: [...hostDiagnostics, ...bridgeEvents].sort((a, b) => a.at.localeCompare(b.at))
  };
  downloadFile(JSON.stringify(report, null, 2), 'application/json;charset=utf-8',
    `yeni-duzen-teknik-rapor-${exportedAt.replace(/[:.]/g, '-')}.json`);
  showToast(bridgeStatus === 'included' ? 'Teknik rapor indirildi.' : 'Tarayıcı raporu indirildi. Köprü kayıtları alınamadı.');
}

export function downloadFile(content, mimeType, filename) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportCampaignLogMarkdown() {
  if (!app.state) return;
  const st = app.state;
  const lines = [];
  lines.push(`# ${st.campaignTitle || 'YENİ DÜZEN: İŞGALİN 20. YILI'}`);
  lines.push(`- **Sektör:** ${st.sector?.name || '-'} (${st.sector?.region || ''})`);
  lines.push(`- **Tur:** #${st.turnNumber || 0} · **Tarih:** ${new Date().toLocaleString('tr-TR')}`);
  lines.push('');
  lines.push('## Ekip');
  for (const p of Object.values(st.players || {})) {
    const status = p.alive === false ? 'KIA (ÖLDÜ)' : `HP ${p.hp}/${p.maxHp}, Stres ${p.stress ?? 0}/10`;
    lines.push(`- **${p.name}** (${p.archetype} · ${p.generation}) — ${status}`);
  }
  if (st.codex?.fallen?.length) {
    lines.push('');
    lines.push('## Kayıplar (KIA)');
    for (const f of st.codex.fallen) {
      lines.push(`- **${f.name}** (${f.archetype}, Tur #${f.turnDied ?? '?'}): ${f.cause || ''}`);
    }
  }
  lines.push('');
  lines.push('## Operasyon Günlüğü');
  for (const e of st.feed || []) {
    const t = typeof e.turn === 'number' && e.turn > 0 ? `[T#${e.turn}] ` : '';
    lines.push(`### ${t}${e.speaker || 'GM'}`);
    lines.push(e.text || '');
    lines.push('');
  }
  downloadFile(lines.join('\n'), 'text/markdown;charset=utf-8', `yeni-duzen-gunluk-tur-${st.turnNumber || 0}.md`);
  showToast('📥 Kampanya günlüğü (.md) indirildi!');
}
