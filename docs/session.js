// Bağlantı durumu & oturum (Host/oyuncu bağlanma, durum eşitleme)
// (docs/app.js'ten bölündü; ortak durum: state.js › app, DOM yardımcıları: dom.js)
import { validateAlloc } from './character.js';
import { $, buildCharacterObject, escapeHtml, generateRoomCode, showToast } from './dom.js';
import { PEER_PREFIX, cleanCharacterGender, formatCharacterName, splitCharacterName } from './game-data.js';
import { closeSessionSummaryModal, openSessionSummaryModal, renderRecapModal } from './host-tools.js';
import { playCredits } from './credits.js';
import { bridgeFetch, broadcastStateToPeers, bumpHostStateRev, defaultOfflineState, handleClientMessage, hostGatheringPayload, hostPersistPlayers, readHostToken, recordHostDiagnostic, syncHostGatheringState } from './host.js';
import { findExistingHostPlayer, gatheringLaunchSummary, isResumedCampaign } from './host-rules.js';
import { closeIntroSequence, openChapterThreeSequence, openIntroSequence, openSessionIntro } from './intro.js';
import { settleKeyboardExploreStep } from './keyboard-movement.js';
import { mapLevel } from './map-height.js';
import { canStartChapterThree, chapterThreePending, characterPrinciples } from './principles.js';
import { hostMaybeCompleteAudioCue, isAudioMediaKey, isAudioPlayable, isNarrationBlocked, playRequestedAudio, resolveMediaUrl, safeSend, tryAutoPlayLatestNarration } from './p2p-media.js';
import { clearWhisperAlert, renderCodex, renderWhispers, syncMyWhispers } from './panels.js';
import { closePromotionModal, connectHostSSE } from './promotion.js';
import { getStoryEntries, renderFeed } from './reader.js';
import { clearDiceSpin, enterRoomUI, finishDiceSpin, receiveDiceOutcome, renderAll, renderSquadAndSheet, renderStage, showGameScreen, showLobbyScreen, triggerCritRollOverlay } from './render.js';
import { soloEnsureTeammates } from './solo-gm.js';
import { clientHandleLiveCall, clientLiveEvent, hostDropLivePeer, hostHandleLiveCall, onLiveNarrationStateChange, resetLiveScene } from './live-scene.js';
import { applyMapPing, closeStashModal, closeTeammateModal, hostSetTyping } from './squad.js';
import { app, audio, loadHostPlayerSecrets } from './state.js';
import { isStaleState, pendingReadyAction } from './sync.js';
import {
  CLIENT_FIRST_JOIN_TRIES, addMediaChunk, alreadyHeardAudioIds, audioCueDecision, cleanGatheringPayload, cleanTypingIds, creditsPlan, freshOneShots, hostSilent, isValidMediaChunk, nextVnIndex,
  openingMapReady, pingNeedsResync, planStateSync, resumedIntroMode, retryPlan, rollSpinResolution, shouldNotifyTurn, turnSubmissionStillPending
} from './client-rules.js';

// ================= CONNECTION STATUS / SESSION =================
// sessionStorage survives a refresh of the SAME tab only, so a reload drops you back into your
// room automatically while a brand-new tab still shows the entry screen.
export const SESSION_KEY = 'yd_session';
export function saveNetSession(data) {
  try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(data)); } catch { /* ignore */ }
}
export function loadNetSession() {
  try { return JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null'); } catch { return null; }
}
export function clearNetSession() {
  try { sessionStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
}

// kind: 'warn' (reconnecting) | 'ok' (brief "back online") | null (hide)
export function setConnBanner(kind, text = '', action = null) {
  const el = $('connBanner');
  if (!el) return;
  clearTimeout(app.connBannerTimer);
  delete el.dataset.report; // rapor uyarısı mı? (promotion.js › showReportStatus işaretler)
  if (!kind) {
    el.classList.add('hidden');
    return;
  }
  el.className = `conn-banner ${kind}`;
  $('connBannerText').textContent = text;
  const btn = $('connBannerAction');
  if (action) {
    btn.textContent = action.label;
    btn.onclick = action.fn;
    btn.classList.remove('hidden');
  } else {
    btn.onclick = null;
    btn.classList.add('hidden');
  }
  if (kind === 'ok') app.connBannerTimer = setTimeout(() => el.classList.add('hidden'), 3500);
}

// Clients: send to the host, or say plainly that it did not go through.
export function sendToHost(msg, { silent = false } = {}) {
  if (safeSend(app.hostConn, msg)) {
    return true;
  }
  if (!silent && app.role === 'client') showToast('Host bağlantısı yok — yeniden bağlanınca tekrar dene.');
  return false;
}

export function requestStateSync(force = false) {
  if (app.role !== 'client' || !app.hostConn?.open) return;
  const now = Date.now();
  if (!force && now - (app.lastSyncRequestAt || 0) < 2000) return;
  app.lastSyncRequestAt = now;
  sendToHost({ type: 'sync_request' }, { silent: true });
}

export const HOST_PING_MS = 5000;
export const HOST_ID_RETRIES = 20; // ~60s to win back our room code after a host refresh

export function closeHostLaunchModal() {
  $('hostLaunchModal')?.classList.add('hidden');
}

export async function hostStartFreshFromLaunchModal() {
  const btnCont = $('btnHostContinueSession');
  const btnFresh = $('btnHostFreshSession');
  if (btnCont) btnCont.disabled = true;
  if (btnFresh) {
    btnFresh.disabled = true;
    btnFresh.textContent = '💾 Eski kayıt yedekleniyor…';
  }
  try {
    const res = await bridgeFetch('/api/saves/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      showToast(data.error || 'Yeni oturum başlatılamadı; mevcut kayıt korundu.');
      return;
    }
    const backupNote = data.autoBackupId ? ` (${data.autoBackupId})` : '';
    showToast(`💾 Eski oturum yedeklendi${backupNote} — temiz Tur #0 açılıyor!`);
    closeHostLaunchModal();
    await startHostMode({ forceMode: 'continue' });
  } catch (err) {
    showToast('Köprüye ulaşılamadı: ' + err.message);
  } finally {
    if (btnCont) btnCont.disabled = false;
    if (btnFresh) {
      btnFresh.disabled = false;
      btnFresh.textContent = '🆕 Yeni Oturum Başlat (Tur #0)';
    }
  }
}

export async function startHostMode(opts = {}) {
  $('entryStatus').textContent = 'Oda oluşturuluyor...';
  app.role = 'host';
  recordHostDiagnostic('host_start');
  app.playerSecrets = loadHostPlayerSecrets();
  app.roomCode = localStorage.getItem('yd_last_host_code') || generateRoomCode();
  localStorage.setItem('yd_last_host_code', app.roomCode);
  saveNetSession({ role: 'host' });

  if (app.bridgeAvailable) {
    app.hostToken = readHostToken();
    if (!app.hostToken) {
      const entered = window.prompt('Yerel GM köprüsü için Host Yetki Anahtarını gir (köprü terminalinde yazar; terminaldeki #host_token linkiyle tek tıkla da açabilirsin):');
      if (entered && entered.trim()) {
        app.hostToken = entered.trim();
        try { sessionStorage.setItem('yd_host_token', app.hostToken); } catch { /* ignore */ }
      }
    }
    try {
      const res = await bridgeFetch('/api/state?relay=1', { cache: 'no-store' });
      const data = await res.json();
      if (res.status === 401) {
        recordHostDiagnostic('host_auth_rejected');
        try { sessionStorage.removeItem('yd_host_token'); } catch { /* ignore */ }
        app.hostToken = '';
        app.role = null;
        clearNetSession();
        $('entryStatus').textContent = 'Host yetki anahtarı geçersiz veya girilmedi. Köprü terminalindeki Host Yetkili Adresi veya anahtarı kullan.';
        showToast('Host yetki anahtarı doğrulanamadı.');
        return;
      }
      if (!data.state) recordHostDiagnostic('host_state_unavailable');
      const fetchedState = data.state || defaultOfflineState();
      const hasExistingSession = Boolean(
        data.state
        && ((fetchedState.turnNumber || 0) > 0 || (fetchedState.phase && fetchedState.phase !== 'lobby'))
      );
      if (!opts.forceMode && hasExistingSession && $('hostLaunchModal')) {
        app.role = null;
        clearNetSession();
        $('entryStatus').textContent = '';
        const plList = Object.values(fetchedState.players || {});
        const plNames = plList.map((p) => p.name || p.id).slice(0, 6).join(', ');
        const sceneTitle = fetchedState.scene?.title || 'Aktif Sahne';
        const turnNum = fetchedState.turnNumber || 0;
        const summaryEl = $('hostLaunchSummary');
        if (summaryEl) {
          summaryEl.innerHTML = `
            <div style="font-weight:700; color:var(--amber); margin-bottom:4px;">📍 ${escapeHtml(sceneTitle)} · Tur #${turnNum}</div>
            <div style="color:var(--text-dim); font-size:0.78rem;">
              ${plList.length > 0 ? `👥 ${plList.length} kayıtlı oyuncu: ${escapeHtml(plNames)}` : 'Aktif oturum kaydı hazır.'}
            </div>
          `;
        }
        $('hostLaunchModal').classList.remove('hidden');
        return;
      }
      app.state = fetchedState;
      for (const id of alreadyHeardAudioIds(app.state.feed)) app.playedAudioIds.add(id);
      app.whispersByPlayer = data.whispersByPlayer || {};
      syncMyWhispers(app.whispersByPlayer[app.myPlayerId] || [], { initial: true });
    } catch (err) {
      recordHostDiagnostic('host_state_unavailable', { errorType: err?.name });
      app.state = defaultOfflineState();
    }
  } else {
    recordHostDiagnostic('host_state_unavailable');
    app.state = defaultOfflineState();
  }

  // Ensure Host's own character slot exists — on a resumed session, reclaim the existing host character
  // instead of spawning a duplicate ghost slot when opening from a different origin/browser.
  const resumed = isResumedCampaign(app.state);
  if (app.state.players?.[app.myPlayerId]) {
    hydrateDraftFromPlayer(app.state.players[app.myPlayerId]);
  } else {
    const existingHost = resumed ? findExistingHostPlayer(app.state.players) : null;
    if (existingHost) {
      app.myPlayerId = existingHost.id;
      try { localStorage.setItem('yd_player_id', existingHost.id); } catch { /* ignore */ }
      hydrateDraftFromPlayer(existingHost);
    } else {
      app.state.players[app.myPlayerId] = buildCharacterObject();
      await hostPersistPlayers();
    }
  }
  const prepareOnReconnect = resumed && opts.gathering === false && app.bridgeAvailable
    && (!openingMapReady(app.state) || app.state.sessionClosed || app.state.sessionClosing);
  const wantGathering = chapterThreePending(app.state) || prepareOnReconnect || (resumed && opts.gathering !== false);
  app.gathering = {
    active: wantGathering,
    onlineIds: new Set(app.state.players?.[app.myPlayerId] ? [app.myPlayerId] : []),
    readyIds: new Set()
  };
  saveNetSession({ role: 'host', gathering: wantGathering });
  connectHostSSE();
  if (prepareOnReconnect) hostLaunchResumedSession({ withIntro: false });

  if (typeof window.Peer === 'undefined') {
    recordHostDiagnostic('p2p_signaling_error');
    $('entryStatus').textContent = 'PeerJS yüklenemedi; yerel modda devam ediliyor.';
    enterRoomUI();
    return;
  }

  app.hostIdRetries = 0;
  hostStartPeer(app.roomCode);

  // Heartbeat: keeps clients' watchdogs quiet and heals a lost signaling link
  clearInterval(app.netTimer);
  app.netTimer = setInterval(hostNetTick, HOST_PING_MS);
}

export function hostInRoomUI() {
  if ($('lobbyScreen').classList.contains('hidden') && $('gameScreen').classList.contains('hidden')) {
    enterRoomUI();
  }
}

export function hostStartPeer(code) {
  const peer = new window.Peer(PEER_PREFIX + code);
  app.peer = peer;

  peer.on('open', () => {
    if (app.peer !== peer) return;
    const firstOpen = !app.hostOnline;
    app.hostOnline = true;
    recordHostDiagnostic('host_ready');
    app.hostIdRetries = 0;
    app.roomCode = code;
    localStorage.setItem('yd_last_host_code', code);
    $('entryStatus').textContent = '';
    hostInRoomUI();
    renderAll();
    if (firstOpen) {
      setConnBanner(null);
      showToast(`Oda açıldı: ${code}`);
    } else {
      setConnBanner('ok', `🔌 Oda ${code} yeniden yayında.`);
    }
  });

  // v4.81: canlı NPC konuşması: oyuncuların bas-konuş mikrofon çağrıları
  peer.on('call', (call) => { if (app.peer === peer) hostHandleLiveCall(call); });

  peer.on('connection', (conn) => {
    const isMediaChannel = conn.label === 'yd-media' || conn.metadata?.kind === 'media';
    if (isMediaChannel) {
      conn.on('open', () => {
        const prev = app.clientMediaConns.get(conn.peer);
        if (prev && prev !== conn) {
          try { prev.close(); } catch { /* ignore */ }
        }
        app.clientMediaConns.set(conn.peer, conn);
      });
      const cleanupMedia = () => {
        if (app.clientMediaConns.get(conn.peer) === conn) app.clientMediaConns.delete(conn.peer);
      };
      conn.on('close', cleanupMedia);
      conn.on('error', cleanupMedia);
      return;
    }

    conn.on('open', () => {
      app.clientConns.set(conn.peer, conn);
      recordHostDiagnostic('p2p_open');
      bumpHostStateRev();
      safeSend(conn, { type: 'gathering_sync', ...hostGatheringPayload() });
      safeSend(conn, { type: 'state_sync', rev: app.stateRev, state: app.state });
    });
    conn.on('data', (msg) => handleClientMessage(conn, msg));
    const cleanupCtrl = (error) => {
      if (app.clientConns.get(conn.peer) === conn) {
        hostDropLivePeer(conn.peer);
        app.clientConns.delete(conn.peer);
        recordHostDiagnostic('p2p_closed', { errorType: error?.type || error?.name });
      }
      const pid = app.peerToPlayer.get(conn.peer);
      app.peerToPlayer.delete(conn.peer);
      app.peerSecrets.delete(conn.peer);
      if (pid && app.playerToPeer.get(pid) === conn.peer) app.playerToPeer.delete(pid);
      if (pid) {
        hostSetTyping(pid, false);
        app.gathering?.readyIds?.delete(pid);
      }
      app.peerMediaState.delete(conn.peer);
      app.peerMediaReady.delete(conn.peer);
      app.peerPrefs.delete(conn.peer);
      hostMaybeCompleteAudioCue();
      const mediaConn = app.clientMediaConns.get(conn.peer);
      if (mediaConn) {
        app.clientMediaConns.delete(conn.peer);
        try { mediaConn.close(); } catch { /* ignore */ }
      }
      syncHostGatheringState();
      if (app.state) renderAll();
    };
    conn.on('close', cleanupCtrl);
    conn.on('error', cleanupCtrl);
  });

  peer.on('disconnected', () => {
    if (app.peer !== peer || peer.destroyed) return;
    recordHostDiagnostic('p2p_signaling_disconnected');
    // Open games keep running over the existing data channels; only new joins wait for this
    setConnBanner('warn', 'Sinyal sunucusuyla bağlantı koptu — yeniden deneniyor. Masadakiler oynamaya devam edebilir.');
  });

  peer.on('error', (err) => {
    if (app.peer !== peer) return;
    recordHostDiagnostic('p2p_signaling_error', { errorType: err?.type });
    if (err.type === 'unavailable-id') {
      // After a refresh the server can hold our old id for a while: wait it out so players
      // that are auto-reconnecting find us again under the SAME code.
      try { peer.destroy(); } catch { /* ignore */ }
      app.hostIdRetries = (app.hostIdRetries || 0) + 1;
      hostInRoomUI();
      $('entryStatus').textContent = '';
      if (app.hostIdRetries <= HOST_ID_RETRIES) {
        setConnBanner('warn', `Oda kodu ${code} geri alınıyor… (deneme ${app.hostIdRetries}/${HOST_ID_RETRIES})`, {
          label: 'Yeni kod al',
          fn: () => hostSwitchToFreshCode()
        });
        clearTimeout(app.hostRetryTimer);
        app.hostRetryTimer = setTimeout(() => {
          app.hostRetryTimer = null;
          if (app.peer === peer) hostStartPeer(code);
        }, 3000);
      } else {
        hostSwitchToFreshCode();
      }
      return;
    }
    if (err.type === 'peer-unavailable') return;
    $('entryStatus').textContent = `Ağ uyarısı (${err.type}) — yerel host aktif.`;
    hostInRoomUI();
  });
}

export async function hostLaunchResumedSession({ withIntro = true } = {}) {
  if (app.role !== 'host' || !app.state || app.resumedLaunch) return;
  if (chapterThreePending(app.state)) return;
  if (canStartChapterThree(app.state)) {
    const { total, readyCount } = gatheringLaunchSummary(app.state.players, app.gathering);
    if (!total || total !== readyCount) return;
    requestChapterThree({ action: 'begin' }).then((error) => { if (error) showToast(error); });
    return;
  }
  const requiresMap = app.bridgeAvailable;
  const launch = { withIntro, introMode: resumedIntroMode(app.state), requiresMap, waitingForBridge: requiresMap };
  app.resumedLaunch = launch;
  if (launch.waitingForBridge) {
    renderAll();
    try {
      const res = await bridgeFetch('/api/session/open', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const data = await res.json();
      if (app.resumedLaunch !== launch) return;
      if (!res.ok || !data.ok) throw new Error(data.error || 'Yeni oturum açılamadı.');
      if (data.state) applyIncomingState(data.state, app.whispersByPlayer);
      broadcastStateToPeers();
    } catch (err) {
      if (app.resumedLaunch !== launch) return;
      app.resumedLaunch = null;
      renderAll();
      showToast(err.message);
      return;
    }
    launch.waitingForBridge = false;
  }
  finishResumedLaunch();
}

function finishResumedLaunch() {
  const launch = app.resumedLaunch;
  if (app.role !== 'host' || !launch || launch.waitingForBridge) return;
  if (launch.requiresMap && !openingMapReady(app.state)) return;
  const { withIntro, introMode, requiresMap } = launch;
  app.resumedLaunch = null;
  app.tacticalCollapsed = null;
  // Send the prepared scene while peers are still in the lobby, then launch on the same channel.
  broadcastStateToPeers();
  app.gathering.active = false;
  app.gathering.readyIds.clear();
  saveNetSession({ role: 'host', gathering: false });
  syncHostGatheringState();
  let sentCount = 0;
  for (const conn of app.clientConns.values()) {
    if (conn?.open && safeSend(conn, { type: 'session_launch', withIntro: Boolean(withIntro), introMode, requiresMap, startedAt: Date.now() })) {
      sentCount += 1;
    }
  }
  showGameScreen();
  renderAll();
  if (withIntro) {
    const startLocal = () => openSessionIntro(introMode);
    if (sentCount > 0) {
      showToast(`🎬 Oturum başladı — ${sentCount + 1} ekranda özet intro eşzamanlı oynuyor!`);
      setTimeout(startLocal, 140);
    } else {
      startLocal();
    }
  } else {
    showToast('▶ Oturuma devam ediliyor.');
  }
}

async function requestChapterThree(body) {
  if (!app.bridgeAvailable) return 'GM köprüsüne bağlanınca tekrar dene.';
  try {
    const res = await bridgeFetch('/api/session/chapter-three', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    const data = await res.json();
    if (data.state) {
      applyIncomingState(data.state, app.whispersByPlayer);
      broadcastStateToPeers();
    }
    return res.ok && data.ok ? '' : (data.error || 'Bölüm 3 açılışı kaydedilemedi.');
  } catch {
    return 'Köprüye ulaşılamadı. Tekrar dene.';
  }
}

export async function submitChapterThreePrinciples(principles, playerId = app.myPlayerId) {
  if (!chapterThreePending(app.state)) return '';
  if (app.role === 'host' && playerId !== app.myPlayerId) {
    return requestChapterThree({ action: 'submit', playerId, principles });
  }
  const button = $('btnSaveChapterThreePrinciples');
  if (button.disabled) return '';
  if (app.role === 'client') {
    if (sendToHost({ type: 'chapter_three_principles', principles })) {
      button.disabled = true;
      $('chapterThreeStatus').textContent = 'Kaydediliyor…';
      setTimeout(() => { if (chapterThreePending(app.state) && !app.state.chapterThreeOpening.submittedIds.includes(app.myPlayerId)) button.disabled = false; }, 6000);
    }
  } else if (app.role === 'host') {
    button.disabled = true;
    const error = await requestChapterThree({ action: 'submit', playerId, principles });
    if (error) {
      $('chapterThreeStatus').textContent = error;
      button.disabled = false;
    }
  }
  return '';
}

export function syncChapterThreeOpening() {
  const screen = $('chapterThreeScreen');
  if (!screen) return;
  const opening = app.state?.chapterThreeOpening;
  const active = app.role && app.role !== 'solo' && chapterThreePending(app.state);
  const timeUntilIntro = Number(opening?.startedAt) - Date.now();
  const introKey = `yd_chapter_three_${opening?.startedAt}`;
  let introSeen = app.chapterThreeSeen === opening?.startedAt;
  try { introSeen ||= sessionStorage.getItem(introKey) === '1'; } catch { /* storage unavailable */ }
  const showIntro = app.role && app.role !== 'solo' && timeUntilIntro > -120000 && !introSeen;
  const firstView = screen.classList.contains('hidden');
  screen.classList.toggle('hidden', !(active || showIntro));
  for (const id of ['entryScreen', 'lobbyScreen']) $(id).inert = Boolean(active || showIntro);
  if (!active && !showIntro) return;
  $('gameScreen').inert = true;

  const me = app.state.players?.[app.myPlayerId];
  const isParticipant = active && opening.playerIds.includes(app.myPlayerId);
  const needsPrinciples = isParticipant && !opening.submittedIds.includes(app.myPlayerId);
  const motive = typeof me?.motive === 'string' ? me.motive.trim() : '';
  const bio = typeof me?.bio === 'string' ? me.bio.trim() : '';
  $('chapterThreeProfile').classList.toggle('hidden', !needsPrinciples || !(motive || bio));
  $('chapterThreeMotive').classList.toggle('hidden', !motive);
  $('chapterThreeMotiveText').textContent = motive;
  $('chapterThreeBio').classList.toggle('hidden', !bio);
  $('chapterThreeBioText').textContent = bio;
  const form = $('chapterThreePrinciplesForm');
  form.classList.toggle('hidden', !needsPrinciples);
  const newForm = needsPrinciples && form.dataset.player !== app.myPlayerId;
  if (newForm) {
    form.dataset.player = app.myPlayerId;
    $('chapterThreeBio').open = false;
    const existing = characterPrinciples(me);
    [...form.querySelectorAll('input')].forEach((input, index) => { input.value = existing[index] || ''; });
    $('btnSaveChapterThreePrinciples').disabled = false;
  }
  const claimList = $('chapterThreeClaimList');
  const canClaim = active && !isParticipant && app.role === 'client';
  claimList.classList.toggle('hidden', !canClaim);
  if (canClaim) {
    claimList.innerHTML = opening.playerIds.filter((id) => !app.gathering.onlineIds.has(id) && app.state.players[id] && !app.state.players[id].isHost)
      .map((id) => `<button type="button" class="btn-sm" data-claim-three="${escapeHtml(id)}">${escapeHtml(app.state.players[id].name || id)} · Bu Benim</button>`).join('');
  }
  $('chapterThreeCharacter').textContent = me ? [me.name, me.temperament].filter(Boolean).join(' · ') : '';
  $('chapterThreeStatus').textContent = active
    ? (app.state.openingMapPending ? 'Açılış krokisi hazırlanıyor…' : `${opening.submittedIds.length}/${opening.playerIds.length} oyuncu kaydetti.${needsPrinciples ? '' : ' Ekip bekleniyor.'}`)
    : 'Bölüm 3 başlıyor…';
  if (firstView || newForm) (needsPrinciples ? form.querySelector('input') : screen).focus();
  if (!showIntro || timeUntilIntro > 0) {
    if (showIntro && !app.chapterThreeTimer) {
      app.chapterThreeTimer = setTimeout(() => { app.chapterThreeTimer = null; syncChapterThreeOpening(); }, timeUntilIntro + 10);
    }
    return;
  }

  app.chapterThreeSeen = opening.startedAt;
  try { sessionStorage.setItem(introKey, '1'); } catch { /* storage unavailable */ }
  app.draft.principles = characterPrinciples(me);
  app.tacticalCollapsed = null;
  app.gathering.active = false;
  app.gathering.readyIds.clear();
  if (app.role === 'host') {
    saveNetSession({ role: 'host', gathering: false });
    syncHostGatheringState();
  }
  screen.classList.add('hidden');
  $('entryScreen').inert = false;
  $('lobbyScreen').inert = false;
  showGameScreen();
  openChapterThreeSequence(opening.startedAt);
}

export function hostSwitchToFreshCode() {
  clearTimeout(app.hostRetryTimer);
  app.hostRetryTimer = null;
  try { app.peer?.destroy(); } catch { /* ignore */ }
  const fresh = generateRoomCode();
  app.hostIdRetries = 0;
  app.hostOnline = false;
  showToast(`Eski oda kodu alınamadı — yeni kod: ${fresh}. Oyunculara bu kodu ilet.`);
  hostStartPeer(fresh);
}

export function hostNetTick() {
  if (app.role !== 'host') return;
  const pingMsg = {
    type: 'ping',
    rev: app.stateRev,
    phase: app.state?.phase || 'lobby',
    turn: app.state?.turnNumber ?? 0
  };
  for (const conn of app.clientConns.values()) {
    if (conn.open) safeSend(conn, pingMsg);
  }
  const peer = app.peer;
  if (!peer || app.hostRetryTimer) return;
  if (peer.destroyed) {
    if (app.hostOnline) hostStartPeer(app.roomCode);
  } else if (peer.disconnected) {
    try { peer.reconnect(); } catch { /* ignore */ }
  }
}

export function startClientMode(rawCode) {
  const code = rawCode.trim().toUpperCase();
  if (!code) {
    $('entryStatus').textContent = 'Lütfen geçerli bir oda kodu gir (ör. DZN-4821).';
    return;
  }
  if (typeof window.Peer === 'undefined') {
    $('entryStatus').textContent = 'PeerJS kütüphanesi yüklenemedi. İnternet bağlantısını kontrol et.';
    return;
  }

  app.role = 'client';
  app.roomCode = code;
  app.joinRejected = false;
  app.everConnected = false;
  app.reconnectAttempt = 0;
  localStorage.setItem('yd_last_join_code', code);
  $('entryStatus').textContent = `${code} odasına bağlanılıyor...`;

  clientConnect();
  clearInterval(app.netTimer);
  app.netTimer = setInterval(clientNetTick, 3000);
}

// Opens (or reuses) our signaling peer, then dials the host.
export function clientConnect() {
  if (app.role !== 'client' || app.joinRejected) return;
  const old = app.peer;
  if (old && !old.destroyed && old.open) {
    clientDialHost(old);
    return;
  }
  try { old?.destroy(); } catch { /* ignore */ }
  const peer = new window.Peer();
  app.peer = peer;
  // v4.81: canlı NPC konuşması: Host'tan NPC sesi
  peer.on('call', (call) => { if (app.peer === peer) clientHandleLiveCall(call); });
  peer.on('open', () => {
    // 'open' fires again after peer.reconnect(); dial only if we are not already talking
    if (app.peer === peer && !app.hostConn) clientDialHost(peer);
  });
  peer.on('error', (err) => {
    if (app.peer !== peer) return;
    if (err.type === 'peer-unavailable') {
      // The host's id is not registered (yet): drop the half-open dial and retry
      if (app.hostConn && !app.hostConn.open) {
        try { app.hostConn.close(); } catch { /* ignore */ }
        app.hostConn = null;
      }
    }
    clientRetry(err.type);
  });
}

export function clientOpenMediaChannel(peer) {
  if (!peer || peer.destroyed || app.role !== 'client' || app.joinRejected) return;
  try { app.hostMediaConn?.close(); } catch { /* ignore */ }
  const mConn = peer.connect(PEER_PREFIX + app.roomCode, {
    label: 'yd-media',
    reliable: true,
    metadata: { kind: 'media', playerId: app.myPlayerId }
  });
  app.hostMediaConn = mConn;
  mConn.on('data', (msg) => {
    if (app.hostMediaConn !== mConn) return;
    app.lastHostMsgAt = Date.now();
    handleHostMessage(msg);
  });
  const onMediaClose = () => {
    if (app.hostMediaConn === mConn) app.hostMediaConn = null;
  };
  mConn.on('close', onMediaClose);
  mConn.on('error', onMediaClose);
}

export function clientDialHost(peer) {
  if (app.hostConn) return;
  const conn = peer.connect(PEER_PREFIX + app.roomCode, { label: 'yd-control', reliable: true });
  app.hostConn = conn;
  const dialTimer = setTimeout(() => {
    if (app.hostConn === conn && !conn.open) {
      app.hostConn = null;
      try { conn.close(); } catch { /* ignore */ }
      clientRetry('timeout');
    }
  }, 10000);

  conn.on('open', () => {
    clearTimeout(dialTimer);
    if (app.hostConn !== conn) return;
    const isReconnect = app.everConnected;
    app.everConnected = true;
    app.reconnectAttempt = 0;
    app.lastStateRev = 0;
    app.lastHostMsgAt = Date.now();
    app.requestedMedia.clear();
    app.incomingChunks.clear();
    saveNetSession({ role: 'client', code: app.roomCode });
    $('entryStatus').textContent = '';
    safeSend(conn, {
      type: 'hello',
      playerId: app.myPlayerId,
      secret: app.mySecret,
      ttsEnabled: audio.ttsEnabled,
      caps: { feedPatch: 1 }, // this client can merge feed-tail state_sync messages
      character: buildCharacterObject()
    });
    // Open a dedicated media channel so large audio/image chunks NEVER block control packets
    clientOpenMediaChannel(peer);
    if (isReconnect) {
      setConnBanner('ok', '🔌 Host\'a yeniden bağlandın.');
    } else {
      setConnBanner(null);
      enterRoomUI();
      showToast(`Odaya bağlandın: ${app.roomCode}`);
    }
  });

  conn.on('data', (msg) => {
    if (app.hostConn !== conn) return;
    app.lastHostMsgAt = Date.now();
    handleHostMessage(msg);
  });

  const onDrop = () => {
    clearTimeout(dialTimer);
    if (app.hostConn !== conn) return;
    app.hostConn = null;
    try { app.hostMediaConn?.close(); } catch { /* ignore */ }
    app.hostMediaConn = null;
    app.requestedMedia.clear();
    app.incomingChunks.clear();
    if (app.joinRejected) return;
    if (app.rollingNow) {
      finishDiceSpin({ ok: false, error: 'Bağlantı koptu. Zar atıldıysa sonucu bağlanınca görürsün; atılmadıysa tekrar dene.' });
    }
    clientRetry('close');
  };
  conn.on('close', onDrop);
  conn.on('error', onDrop);
}

export function clientRetry(reason) {
  if (app.role !== 'client' || app.joinRejected || app.reconnectTimer) return;
  if (app.hostConn?.open) return;
  const attempt = ++app.reconnectAttempt;
  const plan = retryPlan(attempt, app.everConnected);
  if (plan.giveUp) {
    // Never got in: most likely a wrong code or the host is not up — stop and say so
    clearInterval(app.netTimer);
    try { app.peer?.destroy(); } catch { /* ignore */ }
    app.peer = null;
    app.hostConn = null;
    app.role = null;
    clearNetSession();
    setConnBanner(null);
    $('entryStatus').textContent = reason === 'peer-unavailable'
      ? `${app.roomCode} odası bulunamadı. Kodu ve Host'un odayı açtığını kontrol et.`
      : `Bağlantı kurulamadı (${reason}). Oda kodunu ve Host'un açık olduğunu kontrol et.`;
    return;
  }
  const delay = plan.delay;
  if (app.everConnected) {
    setConnBanner('warn', `Host bağlantısı koptu — yeniden bağlanılıyor (deneme ${attempt})…`);
  } else {
    $('entryStatus').textContent = `${app.roomCode} odasına bağlanılıyor… (deneme ${attempt + 1}/${CLIENT_FIRST_JOIN_TRIES + 1})`;
  }
  app.reconnectTimer = setTimeout(() => {
    app.reconnectTimer = null;
    clientConnect();
  }, delay);
}

// Watchdog: a host that vanished without closing (sleep, network switch, crash) goes quiet.
export function clientNetTick() {
  if (app.role !== 'client' || app.joinRejected) return;
  const conn = app.hostConn;
  if (conn?.open && hostSilent(Date.now(), app.lastHostMsgAt)) {
    app.hostConn = null;
    try { conn.close(); } catch { /* ignore */ }
    clientRetry('silence');
    return;
  }
  // Signaling dropped but the data channel may be fine: just re-register quietly
  const peer = app.peer;
  if (peer && !peer.destroyed && peer.disconnected) {
    try { peer.reconnect(); } catch { /* ignore */ }
  }
}

// A "Hazır" pressed while offline is delivered on the first state we get back from the host
export function flushPendingReady() {
  const pending = app.pendingReady;
  if (!pending || app.role !== 'client') return;
  const action = pendingReadyAction(pending, app.state, app.myPlayerId);
  if (action === 'send') {
    if (!sendToHost({
      type: 'player_ready',
      playerId: app.myPlayerId,
      ready: true,
      draftAction: pending.draftAction,
      coverIntent: pending.coverIntent,
      moveIntent: pending.moveIntent ?? null,
      assistTarget: pending.assistTarget ?? null
    }, { silent: true })) return;
    const me = app.state.players[app.myPlayerId];
    me.ready = true;
    me.draftAction = pending.draftAction;
    me.assistTarget = pending.assistTarget ?? null;
    showToast('✅ Bağlantı geri geldi: hazır bilgin gönderildi.');
  } else if (action === 'drop') {
    showToast('Tur ilerlediği için bekleyen hazır bilgin gönderilmedi; yeni turda tekrar yaz.');
  }
  app.pendingReady = null;
  renderAll();
}

export function handleHostMessage(msg) {
  if (!msg || !msg.type) return;
  if (msg.type === 'state_sync' && msg.state) {
    // Routine update carries only the feed tail: merge it into our feed, or ask for a full snapshot
    const sync = planStateSync(msg, app.state, app.lastStateRev);
    if (sync.resync) {
      app.syncStats.patchMisses += 1;
      requestStateSync(); // throttled; the 5 s ping also notices the missed revision
      return;
    }
    app.syncStats[sync.kind] += 1;
    app.lastStateRev = sync.rev;
    const player = sync.state.players?.[app.myPlayerId];
    if (!app.didInitialHydrate && player?.locked) hydrateDraftFromPlayer(player);
    app.didInitialHydrate = true;
    applyIncomingState(sync.state, null);
    flushPendingReady();
  } else if (msg.type === 'ping') {
    // Auto-heal: if host is ahead of our state revision/phase/turn, request a fresh snapshot immediately
    if (pingNeedsResync(msg, app.state, app.lastStateRev)) requestStateSync();
  } else if (msg.type === 'whispers_sync' && Array.isArray(msg.whispers)) {
    syncMyWhispers(msg.whispers, { initial: !app.didInitialWhispers });
    renderWhispers();
  } else if (msg.type === 'roll_outcome') {
    receiveDiceOutcome(msg);
  } else if (msg.type === 'typing_sync' && Array.isArray(msg.typingIds)) {
    app.typingActiveIds = new Set(cleanTypingIds(msg.typingIds));
    if (app.state) renderSquadAndSheet();
  } else if (msg.type === 'map_ping' && msg.ping?.targetId) {
    if (msg.ping.byId !== app.myPlayerId) applyMapPing(msg.ping);
  } else if (msg.type === 'host_notice' && msg.text) {
    showToast(String(msg.text));
  } else if (msg.type === 'explore_step_result') {
    settleKeyboardExploreStep(msg);
  } else if (msg.type === 'live_event') {
    clientLiveEvent(msg.sceneId, msg.e);
  } else if (msg.type === 'gathering_sync') {
    const g = cleanGatheringPayload(msg);
    app.gathering = { active: g.active, onlineIds: new Set(g.onlineIds), readyIds: new Set(g.readyIds) };
    if (g.active && $('gameScreen') && !$('gameScreen').classList.contains('hidden')) {
      showLobbyScreen();
    }
    if (app.state) renderAll();
  } else if (msg.type === 'chapter_three_error') {
    $('chapterThreeStatus').textContent = String(msg.error || 'İlkeler kaydedilemedi.');
    $('btnSaveChapterThreePrinciples').disabled = false;
  } else if (msg.type === 'identity_assigned' && typeof msg.playerId === 'string' && msg.playerId) {
    app.myPlayerId = msg.playerId;
    try { localStorage.setItem('yd_player_id', msg.playerId); } catch { /* ignore */ }
    const claimed = app.state?.players?.[msg.playerId];
    if (claimed) hydrateDraftFromPlayer(claimed);
    showToast(`🎭 ${claimed?.name || 'Karakterin'} devralındı! Şimdi "Oturuma Hazırım" diyebilirsin.`);
    if (app.state) renderAll();
  } else if (msg.type === 'session_launch') {
    app.clientLaunch = msg;
    if (!finishClientLaunch()) requestStateSync();
  } else if (msg.type === 'watch_party_video') {
    $('recapModal')?.classList.add('hidden');
    showToast('📺 Host "Önceki Bölümde…" özet videosunu tüm masada başlattı!');
    openSessionIntro(msg.mode);
  } else if (msg.type === 'watch_party_summary') {
    $('recapModal')?.classList.add('hidden');
    showToast('🏁 Host Operasyon Karnesini tüm masada açtı!');
    openSessionSummaryModal();
  } else if (msg.type === 'join_rejected') {
    exitToEntryScreen(`Host bağlantıyı reddetti: ${msg.reason || 'bilinmeyen neden'}`);
  } else if (msg.type === 'room_closed') {
    exitToEntryScreen(msg.reason || 'Host odayı kapattı.');
  } else if (msg.type === 'polish_bio_result' && msg.requestId) {
    const resolver = app.pendingBioPolish.get(msg.requestId);
    if (resolver) {
      app.pendingBioPolish.delete(msg.requestId);
      resolver(msg);
    }
  } else if (msg.type === 'audio_cue' && msg.entryId && msg.url) {
    clearTimeout(app.clientCueFallbackTimer);
    app.clientCueFallbackTimer = null;
    const decision = audioCueDecision(msg, {
      ttsEnabled: audio.ttsEnabled,
      introOpen: isNarrationBlocked(),
      alreadyPlayed: app.playedAudioIds.has(msg.entryId),
      playable: isAudioPlayable(msg.url)
    });
    if (decision === 'skip') return;
    if (decision === 'play') {
      app.lateAudioCue = null;
      app.playedAudioIds.add(msg.entryId);
      audio.enqueueNarration(msg.entryId, resolveMediaUrl(msg.url), msg.filter || 'clean');
    } else {
      // Our last chunk is still landing: play immediately as soon as it completes
      app.lateAudioCue = { entryId: msg.entryId, url: msg.url, filter: msg.filter || 'clean' };
    }
  } else if (msg.type === 'media_error' && msg.key) {
    app.requestedMedia.delete(msg.key);
    app.incomingChunks.delete(msg.key);
    if (app.pendingPlayAudio?.url === msg.key) app.pendingPlayAudio = null;
    for (const e of app.state?.feed || []) {
      if (e?.id && e.audioUrl === msg.key) app.playedAudioIds.add(e.id);
    }
    renderFeed();
    onLiveNarrationStateChange();
    if ($('recapModal') && !$('recapModal').classList.contains('hidden')) renderRecapModal();
    showToast('Ses dosyası Hosttan alınamadı.');
  } else if (msg.type === 'media_chunk' && isValidMediaChunk(msg)) {
    const entry = addMediaChunk(app.incomingChunks, msg);
    if (entry.complete) {
      let resolvedSrc = '';
      if (typeof entry.parts[0] === 'string') {
        resolvedSrc = entry.parts.join('');
      } else {
        const mime = entry.mime || (isAudioMediaKey(msg.key) ? 'audio/wav' : 'application/octet-stream');
        const blob = new Blob(entry.parts, { type: mime });
        resolvedSrc = URL.createObjectURL(blob);
      }
      const prevSrc = app.mediaCache.get(msg.key);
      if (typeof prevSrc === 'string' && prevSrc.startsWith('blob:') && prevSrc !== resolvedSrc) {
        try { URL.revokeObjectURL(prevSrc); } catch { /* ignore */ }
      }
      app.mediaCache.set(msg.key, resolvedSrc);
      app.requestedMedia.delete(msg.key);
      renderStage();
      renderCodex();
      renderFeed();
      if ($('recapModal') && !$('recapModal').classList.contains('hidden')) renderRecapModal();
      if (app.pendingPlayAudio?.url === msg.key) {
        const pending = app.pendingPlayAudio;
        app.pendingPlayAudio = null;
        playRequestedAudio(pending, msg.key, resolvedSrc);
      } else {
        if (isAudioMediaKey(msg.key)) {
          sendToHost({ type: 'media_ready', key: msg.key }, { silent: true });
        }
        tryAutoPlayLatestNarration();
        onLiveNarrationStateChange();
      }
    }
  }
}

export function exitToEntryScreen(statusMessage = '') {
  resetLiveScene();
  recordHostDiagnostic('host_closed');
  app.joinRejected = true;
  clearInterval(app.netTimer);
  app.netTimer = null;
  clearTimeout(app.reconnectTimer);
  app.reconnectTimer = null;
  clearTimeout(app.hostRetryTimer);
  app.hostRetryTimer = null;
  try { app.sse?.close(); } catch { /* ignore */ }
  app.sse = null;
  try { app.hostConn?.close(); } catch { /* ignore */ }
  app.hostConn = null;
  try { app.hostMediaConn?.close(); } catch { /* ignore */ }
  app.hostMediaConn = null;
  for (const conn of app.clientConns.values()) {
    try { conn.close(); } catch { /* ignore */ }
  }
  for (const conn of app.clientMediaConns.values()) {
    try { conn.close(); } catch { /* ignore */ }
  }
  app.clientConns.clear();
  app.clientMediaConns.clear();
  app.peerMediaState.clear();
  app.peerMediaReady.clear();
  app.peerPrefs.clear();
  if (app.pendingAudioCue) {
    clearTimeout(app.pendingAudioCue.timer);
    app.pendingAudioCue = null;
  }
  clearTimeout(app.clientCueFallbackTimer);
  app.clientCueFallbackTimer = null;
  app.lateAudioCue = null;
  app.playerToPeer.clear();
  app.peerToPlayer.clear();
  app.peerSecrets.clear();
  app.gathering = { active: false, onlineIds: new Set(), readyIds: new Set() };
  app.resumedLaunch = null;
  app.clientLaunch = null;
  clearDiceSpin();
  app.proxyDiceOutcomes.length = 0;
  clearTimeout(app.chapterThreeTimer);
  app.chapterThreeTimer = null;
  app.chapterThreeSeen = null;
  $('chapterThreeScreen')?.classList.add('hidden');
  delete $('chapterThreePrinciplesForm').dataset.player;
  for (const id of ['entryScreen', 'lobbyScreen', 'gameScreen']) $(id).inert = false;
  app.requestedMedia.clear();
  app.incomingChunks.clear();
  app.pendingPlayAudio = null;
  app.lastStateRev = 0;
  try { app.peer?.destroy(); } catch { /* ignore */ }
  app.peer = null;
  app.role = null;
  app.turnSubmission = null;
  app.hostOnline = false;
  app.everConnected = false;
  app.didInitialHydrate = false;
  app.roomCode = '';
  clearNetSession();
  setConnBanner(null);
  audio.stopNarration();
  app.playedAudioIds.clear();
  app.playedSfxIds.clear();
  app.seenCodexUnlockIds.clear();
  app.seenCritRollIds.clear();
  app.lastUnreadyAlertKey = '';
  const vig = $('hudVignette');
  if (vig) vig.dataset.state = 'none';
  clearTimeout(app.critOverlayTimer);
  app.critOverlayTimer = null;
  $('critRollOverlay')?.classList.add('hidden');
  app.unreadCodex = false;
  app.seenWhisperIds.clear();
  app.didInitialWhispers = false;
  app.unreadWhispers = 0;
  clearWhisperAlert();
  if (app.activeMapPing?.timer) clearTimeout(app.activeMapPing.timer);
  app.activeMapPing = null;
  app.unreadMapPing = false;
  app.inspectedPlayerId = null;
  closeTeammateModal();
  closeStashModal();
  closeSessionSummaryModal();
  for (const t of app.typingPeers.values()) clearTimeout(t);
  app.typingPeers.clear();
  app.typingActiveIds.clear();
  clearTimeout(app.myTypingTimer);
  app.myTypingTimer = null;
  app.givePickerFor = null;
  closePromotionModal();
  closeIntroSequence();
  try { sessionStorage.removeItem('yd_intro_played'); } catch { /* ignore */ }
  $('lobbyScreen').classList.add('hidden');
  $('gameScreen').classList.add('hidden');
  $('entryScreen').classList.remove('hidden');
  try { $('entryBgVideo')?.play().catch(() => {}); } catch { /* ignore */ }
  $('entryStatus').textContent = statusMessage;
}

export function leaveOrCloseRoom() {
  if (app.role === 'host') {
    const ok = window.confirm('Odayı kapatmak istediğine emin misin? Bağlı tüm oyuncuların bağlantısı kesilecek.');
    if (!ok) return;
    for (const conn of app.clientConns.values()) {
      safeSend(conn, { type: 'room_closed', reason: 'Host odayı kapattı.' });
    }
    try { localStorage.removeItem('yd_last_host_code'); } catch { /* ignore */ }
    setTimeout(() => {
      exitToEntryScreen('Oda kapatıldı. Yeni oda kurabilir veya başka bir odaya katılabilirsin.');
      showToast('🚪 Oda kapatıldı.');
    }, 120);
  } else if (app.role === 'client') {
    exitToEntryScreen('Odadan ayrıldın.');
    showToast('🚪 Odadan ayrıldın.');
  } else {
    exitToEntryScreen('');
  }
}

export function startSoloPreview() {
  app.role = 'solo';
  app.roomCode = 'DEMO-01';
  app.state = defaultOfflineState();
  app.state.players[app.myPlayerId] = buildCharacterObject();
  soloEnsureTeammates(app.state, app.myPlayerId, 2);
  enterRoomUI();
  showToast('Önizleme modu açıldı (2 dummy takım üyesi eklendi).');
}

export function hydrateDraftFromPlayer(p) {
  if (!p) return;
  const split = splitCharacterName(p.name || '');
  app.draft.firstName = p.firstName || split.firstName || app.draft.firstName;
  app.draft.lastName = p.lastName || split.lastName || app.draft.lastName;
  app.draft.callsign = p.callsign || split.callsign || '';
  app.draft.name = p.name || formatCharacterName(app.draft.firstName, app.draft.lastName, app.draft.callsign);
  app.draft.age = p.age || app.draft.age;
  app.draft.gender = cleanCharacterGender(p.gender);
  if (p.generationId) app.draft.generation = p.generationId;
  if (p.archetypeId) app.draft.archetype = p.archetypeId;
  if (p.portrait) app.draft.portrait = p.portrait;
  if (p.alloc && !validateAlloc(p.generationId, p.alloc)) app.draft.alloc = { ...p.alloc };
  app.draft.temperament = p.temperament || '';
  app.draft.bio = p.bio || '';
  app.draft.motive = p.motive || '';
  app.draft.principles = characterPrinciples(p);
  app.draft.locked = Boolean(p.locked);
}

function finishClientLaunch() {
  const launch = app.clientLaunch;
  if (!launch || (launch.requiresMap && !openingMapReady(app.state))) return false;
  app.clientLaunch = null;
  app.tacticalCollapsed = null;
  app.gathering = { active: false, onlineIds: app.gathering?.onlineIds || new Set(), readyIds: new Set() };
  $('recapModal')?.classList.add('hidden');
  showGameScreen();
  if (app.state) renderAll();
  if (launch.withIntro) openSessionIntro(launch.introMode);
  return true;
}

export function applyIncomingState(newState, whispersMap) {
  if (!newState) return;
  if (isStaleState(newState, app.state)) return;
  if (app.turnSubmission && !turnSubmissionStillPending(app.turnSubmission, newState)) {
    app.turnSubmission = null;
  }
  const isFirstSnapshot = !app.state;
  const prevPhase = app.state?.phase;
  const wasReviewingProfiles = app.state?.profileReview?.pending;
  const prevFeedLen = app.state?.feed?.length || 0;
  const prevStoryCount = isFirstSnapshot ? 0 : getStoryEntries(app.state).length;
  const prevTacticalTitle = app.state?.tacticalMap?.title || null;
  const prevCampId = app.state?.camp?.id;
  const wasOn = mapLevel(app.state?.tacticalMap?.tokens?.find((token) => token?.id === app.myPlayerId));
  const credits = creditsPlan(app.state, newState);
  const review = newState.profileReview;
  if (review?.requestId && review.requestId !== app.state?.profileReview?.requestId
    && review.corrections?.some((entry) => entry.playerId === app.myPlayerId)) {
    hydrateDraftFromPlayer(newState.players[app.myPlayerId]);
  }
  const prevRecap = app.state?.recap;
  app.state = newState;
  const nextRecap = newState.recap;
  if (prevRecap?.audioUrl !== nextRecap?.audioUrl) {
    if (audio.narrationId === '__recap__') audio.stopNarration();
  }
  if (prevRecap?.audioUrl !== nextRecap?.audioUrl || prevRecap?.summary !== nextRecap?.summary ||
      prevRecap?.title !== nextRecap?.title) {
    if ($('recapModal') && !$('recapModal').classList.contains('hidden')) renderRecapModal();
  }
  const nowOn = mapLevel(newState.tacticalMap?.tokens?.find((token) => token?.id === app.myPlayerId));
  if (wasOn !== nowOn || newState.tacticalMap?.title !== prevTacticalTitle || !newState.tacticalMap?.roof) app.tacticalLevel = null;
  if (!isFirstSnapshot && newState.tacticalMap && (newState.tacticalMap.title !== prevTacticalTitle
    || (newState.camp && newState.camp.id !== prevCampId))) {
    app.tacticalCollapsed = null;
  }

  const newStoryCount = getStoryEntries(newState).length;
  // A fresh turn jumps to its first new narrative/NPC block so the player reads in order
  app.vnIndex = nextVnIndex({ isFirstSnapshot, vnIndex: app.vnIndex, prevStoryCount, newStoryCount });
  app.lastStoryCount = newStoryCount;

  if (isFirstSnapshot) {
    for (const e of newState.feed || []) {
      if (e.audioUrl) app.playedAudioIds.add(e.id);
    }
  }
  // Sound effects, file updates and critical rolls play once; a refresh only marks them seen
  const oneShots = freshOneShots(newState, { sfx: app.playedSfxIds, codex: app.seenCodexUnlockIds, crit: app.seenCritRollIds }, isFirstSnapshot);
  if (oneShots.markSeen.sfx) app.playedSfxIds.add(oneShots.markSeen.sfx);
  if (oneShots.markSeen.codex) app.seenCodexUnlockIds.add(oneShots.markSeen.codex);
  if (oneShots.markSeen.crit) app.seenCritRollIds.add(oneShots.markSeen.crit);
  if (oneShots.fire.sfx) audio.playSceneSfx(oneShots.fire.sfx.cue);
  if (oneShots.fire.codex) {
    if (app.activeTab !== 'codex') app.unreadCodex = true;
    const names = (oneShots.fire.codex.names || []).join(', ');
    showToast(names ? `📁 Dosya güncellendi: ${names}` : '📁 Dosya (Codex) güncellendi!');
  }
  if (oneShots.fire.crit) triggerCritRollOverlay(oneShots.fire.crit);

  if (newState.phase !== 'playing' && app.typingActiveIds.size > 0) {
    for (const t of app.typingPeers.values()) clearTimeout(t);
    app.typingPeers.clear();
    app.typingActiveIds.clear();
  }

  if (whispersMap && app.role === 'host') {
    app.whispersByPlayer = whispersMap;
    syncMyWhispers(whispersMap[app.myPlayerId] || [], { initial: isFirstSnapshot });
  }

  // Auto-transition between lobby and game when campaign starts or resets
  if (newState.phase !== 'lobby' && !app.gathering?.active && !app.clientLaunch && !$('lobbyScreen').classList.contains('hidden')) {
    showGameScreen();
    if (wasReviewingProfiles && app.role === 'host') openIntroSequence(false);
    else if ((newState.turnNumber || 0) <= 1 && !sessionStorage.getItem('yd_intro_played')) openIntroSequence(true);
  } else if (newState.phase === 'lobby' && !$('gameScreen').classList.contains('hidden')) {
    showLobbyScreen();
  }

  // Audio mood & notifications
  if (newState.sector?.ambientMood) {
    audio.setMood(newState.sector.ambientMood);
  }

  if (shouldNotifyTurn(prevPhase, prevFeedLen, newState)) audio.playTurnNotify();

  // Never let a client stay stuck spinning on a roll that the host already resolved or moved past
  if (app.rollingNow) {
    const spin = rollSpinResolution(newState, app.rollingRollId);
    if (spin?.action === 'finish') {
      finishDiceSpin({ ok: true, roll: spin.roll });
    } else if (spin?.action === 'stop' && !app.diceLandingTimer) {
      clearDiceSpin();
    }
  }

  renderAll();
  if (app.resumedLaunch) finishResumedLaunch();
  if (app.clientLaunch) finishClientLaunch();
  tryAutoPlayLatestNarration();
  onLiveNarrationStateChange();
  // v4.61: kapanış cevabı geldi → herkeste jenerik (sayfa yeni açıldıysa oynamaz)
  if (credits) playCredits(credits);
}
