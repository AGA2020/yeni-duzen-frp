// Karakter eşitleme & hamle/hazır
// (docs/app.js'ten bölündü; ortak durum: state.js › app, DOM yardımcıları: dom.js)
import { cleanAssistTarget } from './assist.js';
import { applyCharacterRules } from './character.js';
import { composeActionText, selectedAssistTarget } from './composer.js';
import { hasBoarded } from './departure.js';
import { $, buildCharacterObject, showToast } from './dom.js';
import { broadcastStateToPeers, checkAllPlayersReadyAndSubmit, hostApplyCharacter, hostDispatchPlayerWhisper, hostPersistPlayers, hostSubmitTurnToBridge } from './host.js';
import { cleanMoveIntent, exploreBlockReason } from './items.js';
import { exploreMyMove } from './explore.js';
import { renderMap, renderMapModal, renderWhispers, syncMyWhispers } from './panels.js';
import { isCommittedMoveActive, previewMyCommittedMove } from './stage-layout.js';
import { renderAll, renderSquadAndSheet } from './render.js';
import { sendToHost } from './session.js';
import { notifyMyTyping } from './squad.js';
import { app } from './state.js';

// ================= SYNC MY CHARACTER / ACTIONS =================
export function pushMyCharacterUpdate({ silent = false } = {}) {
  const charObj = buildCharacterObject();
  if (charObj.name) {
    try { localStorage.setItem('yd_char_name', charObj.name); } catch { /* ignore */ }
  }
  if (!app.state) return false;
  if (!app.state.players) app.state.players = {};

  if (app.role === 'host') {
    const result = hostApplyCharacter(app.myPlayerId, charObj);
    if (!result.ok) {
      if (!silent) showToast(`Karakter reddedildi: ${result.error}`);
      return false;
    }
    broadcastStateToPeers();
  } else {
    // Same rules the host enforces; the host's next state_sync is authoritative anyway
    const result = applyCharacterRules(app.myPlayerId, charObj, app.state);
    if (!result.ok) {
      if (!silent) showToast(`Karakter reddedildi: ${result.error}`);
      return false;
    }
    app.state.players[app.myPlayerId] = result.player;
    if (app.role === 'client') sendToHost({ type: 'update_character', character: charObj }, { silent });
  }
  renderAll();
  return true;
}

export function sendPlayerWhisper() {
  const toPlayerId = $('whisperTargetSelect').value;
  const text = $('whisperInput').value.trim();
  if (!toPlayerId || !text) return;
  const me = app.state?.players?.[app.myPlayerId];
  const target = app.state?.players?.[toPlayerId];
  const payload = {
    type: 'player_whisper',
    fromPlayerId: app.myPlayerId,
    fromName: me?.name || 'Direnişçi',
    toPlayerId,
    toName: target?.name || toPlayerId,
    text
  };
  $('whisperInput').value = '';
  if (app.role === 'host') {
    hostDispatchPlayerWhisper(payload);
  } else if (app.role === 'client' && !sendToHost(payload)) {
    $('whisperInput').value = text;
    return;
  } else if (app.role === 'solo') {
    if (!Array.isArray(app.whispersByPlayer[app.myPlayerId])) app.whispersByPlayer[app.myPlayerId] = [];
    app.whispersByPlayer[app.myPlayerId].push({
      id: `solo_wh_${Date.now()}`,
      turn: app.state?.turnNumber || 0,
      kind: 'p2p_sent',
      from: `🤫 SEN → ${payload.toName}`,
      text: payload.text
    });
    syncMyWhispers(app.whispersByPlayer[app.myPlayerId]);
    renderWhispers();
  }
  showToast(`🤫 ${payload.toName} kişisine gizli fısıltı gönderildi.`);
}

export function toggleMyReady() {
  const me = app.state.players?.[app.myPlayerId];
  if (!me) return;
  const nextReady = !me.ready;
  const assistTarget = cleanAssistTarget(selectedAssistTarget(), app.myPlayerId, app.state.players);
  const draftAction = composeActionText()
    || (nextReady && hasBoarded(app.state.departure, app.myPlayerId) ? 'Kalkış için hazır bekliyorum.' : '');
  if (nextReady && !draftAction) {
    showToast('Önce bu tur ne yapacağını kısaca yaz!');
    $('actionInput').focus();
    return;
  }
  me.ready = nextReady;
  me.draftAction = draftAction;
  me.assistTarget = assistTarget;
  if (nextReady) notifyMyTyping(false);

  if (app.role === 'host') {
    hostPersistPlayers();
    broadcastStateToPeers();
    renderAll();
    if (nextReady) checkAllPlayersReadyAndSubmit();
  } else if (app.role === 'client') {
    if (!nextReady && app.pendingReady) {
      // Undo a "Hazır" that never reached the host
      app.pendingReady = null;
      renderAll();
      showToast('Bekleyen hazır bilgin iptal edildi.');
      return;
    }
    if (!sendToHost({
      type: 'player_ready',
      playerId: app.myPlayerId,
      ready: nextReady,
      draftAction,
      coverIntent: me.coverIntent ?? null,
      moveIntent: cleanMoveIntent(me.moveIntent),
      assistTarget
    }, { silent: nextReady })) {
      if (nextReady) {
        // Weak connection: keep the lock locally and deliver it as soon as the host is back
        app.pendingReady = {
          turn: app.state.turnNumber ?? 0,
          draftAction,
          coverIntent: me.coverIntent ?? null,
          moveIntent: cleanMoveIntent(me.moveIntent),
          assistTarget
        };
        renderAll();
        showToast('📡 Host bağlantısı yok: hazır bilgin bağlantı gelince otomatik gönderilecek.');
        return;
      }
      me.ready = !nextReady;
      return;
    }
    app.pendingReady = null;
    renderAll();
  } else {
    renderAll();
    if (nextReady) {
      hostSubmitTurnToBridge({
        eventType: 'player_turn',
        actions: [{
          playerId: app.myPlayerId,
          playerName: me.name,
          cover: me.cover,
          coverIntent: me.coverIntent ?? null,
          text: draftAction
        }]
      });
    }
  }
}

export function setMyMoveIntent(rawIntent) {
  const me = app.state?.players?.[app.myPlayerId];
  if (!me || me.alive === false) return false;
  if (app.state?.phase !== 'playing') {
    showToast('Hareket oku yalnızca Oyuncu Turu sırasında belirlenebilir.');
    return false;
  }
  // v4.37 keşif: çatışma dışında ok değil gerçek yürüyüş (GM kapatmadıysa)
  if (rawIntent && !isCommittedMoveActive()) {
    const block = exploreBlockReason(app.state, app.myPlayerId);
    if (block === null) return exploreMyMove(rawIntent);
    if (block.applies) {
      showToast(block.reason);
      return false;
    }
  }
  // Çatışmada köprünün uygulayacağı yeri birebir göster (menzil çemberi + siper kenarı)
  const committed = rawIntent ? previewMyCommittedMove(rawIntent) : null;
  const clean = cleanMoveIntent(committed ? { x: committed.x, y: committed.y, level: committed.level, label: rawIntent?.label } : rawIntent);
  me.moveIntent = clean;
  app.keyboardMoveDraft = null;
  app.moveIntentMode = false;

  if (app.role === 'host') {
    hostPersistPlayers();
    broadcastStateToPeers();
  } else if (app.role === 'client') {
    sendToHost({ type: 'set_move_intent', moveIntent: clean });
  }
  renderMap();
  renderMapModal();
  renderSquadAndSheet();
  if (clean && committed) {
    const why = committed.blockedBy ? ` · ${committed.blockedBy} dibine` : (committed.clamped ? ' · menzilin sınırına' : '');
    showToast(`🏃 Hareket: ~${Math.round(committed.distanceM)}/${committed.budgetM}m${why}. Tur gidince jetonun oraya geçer.`);
  } else if (clean) {
    showToast(`🎯 Hareket oku: ${clean.label ? `${clean.label} ` : ''}(${clean.x}, ${clean.y})`);
  } else {
    showToast('Hareket oku temizlendi.');
  }
  return true;
}
