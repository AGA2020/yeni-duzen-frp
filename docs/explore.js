// Keşif modu (v4.37): çatışma dışında oyuncu jetonunu krokide serbestçe yürütür.
// Konumun sahibi köprüdür (/api/explore-move); tarayıcı aynı kuralla (items.js) önizler ve
// cevabı beklemeden jetonu oynatır, köprü reddederse durum geri gelir.
import { showToast } from './dom.js';
import { bridgeFetch, broadcastStateToPeers } from './host.js';
import { EXPLORE_MAX_M, autoPlayerSpot, exploreBlockReason, playerTacticalPos, resolveCommittedMove, tacticalHazardsAt } from './items.js';
import { renderMapModal, renderTacticalMap, resolveTacticalActors } from './panels.js';
import { applyIncomingState, sendToHost } from './session.js';
import { app } from './state.js';

/** Keşif kuralı bu sahnede devrede mi (çatışma yok, kroki var, GM kapatmadı)? Kilitliyken de true döner. */
export function exploreApplies() {
  const block = exploreBlockReason(app.state, app.myPlayerId);
  return block === null || block.applies;
}

/** Bırakılan noktayı köprünün koyacağı yere çözer ve yolda/varışta girilen tehlikeleri ekler. */
export function previewExploreMove(rawTarget) {
  if (!exploreApplies()) return null;
  const tm = app.state.tacticalMap;
  const from = playerTacticalPos(tm, app.myPlayerId, Object.values(app.state.players || {}));
  if (!from) return null;
  const res = resolveCommittedMove({ from, to: rawTarget, budgetM: EXPLORE_MAX_M, props: tm.props });
  if (!res) return null;
  // Tarayıcıda düşmanlaşan NPC'ler de (güven −2, çatışma kaydı) düşman sayılır
  const actors = resolveTacticalActors(tm);
  const mid = { x: (from.x + res.x) / 2, y: (from.y + res.y) / 2 };
  const atEnd = tacticalHazardsAt(tm, res, actors);
  const onWay = tacticalHazardsAt(tm, mid, actors);
  return {
    ...res,
    zones: [...new Set([...atEnd.zones, ...onWay.zones])],
    watchers: [...new Set([...atEnd.watchers, ...onWay.watchers])]
  };
}

// Cevabı beklemeden jetonu oynat (köprüdeki freezeAutoPlacedPlayers ile aynı yerleşim)
function applyExploreLocally(playerId, pt) {
  const tm = app.state?.tacticalMap;
  if (!tm) return;
  if (!Array.isArray(tm.tokens)) tm.tokens = [];
  const placed = new Set(tm.tokens.map((t) => t?.id));
  Object.values(app.state.players || {})
    .filter((p) => p && p.alive !== false && !placed.has(p.id))
    .forEach((p, idx) => {
      const spot = autoPlayerSpot(tm.props, idx);
      tm.tokens.push({ id: p.id, label: p.name || p.id, side: 'player', x: spot.x, y: spot.y });
    });
  const tok = tm.tokens.find((t) => t.id === playerId);
  if (tok) {
    tok.x = pt.x;
    tok.y = pt.y;
  }
}

/** Host: oyuncunun keşif hareketini köprüye işletir ve yeni durumu masaya dağıtır. */
export async function hostExploreMove(playerId, target) {
  if (app.role !== 'host' || !app.state) return { ok: false, error: 'Host aktif değil.' };
  if (!app.bridgeAvailable) return { ok: false, error: 'Yerel GM köprüsü bağlı değil.' };
  try {
    const res = await bridgeFetch('/api/explore-move', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId, x: target?.x, y: target?.y, label: target?.label || '' })
    });
    const data = await res.json();
    if (data.state) {
      applyIncomingState(data.state, app.whispersByPlayer);
      broadcastStateToPeers();
    }
    if (!res.ok || !data.ok) return { ok: false, error: data.error || 'Hareket uygulanamadı.', stateApplied: Boolean(data.state) };
    return { ok: true, move: data.move };
  } catch (err) {
    return { ok: false, error: 'GM köprüsüne ulaşılamadı: ' + err.message };
  }
}

/** Kendi jetonunu krokide yürüt. Keşif kapalıysa ya da kilitliysen sebebini söyler. */
export function exploreMyMove(rawTarget) {
  const block = exploreBlockReason(app.state, app.myPlayerId);
  if (block) {
    showToast(block.reason);
    return false;
  }
  const res = previewExploreMove(rawTarget);
  if (!res || res.distanceM < 0.5) return false;
  const tm = app.state.tacticalMap;
  const prevTokens = JSON.parse(JSON.stringify(tm.tokens || []));
  applyExploreLocally(app.myPlayerId, res);
  app.moveIntentMode = false;
  renderTacticalMap();
  renderMapModal();

  const target = { x: res.x, y: res.y, label: rawTarget?.label || '' };
  const revert = (error) => {
    if (app.state?.tacticalMap === tm) tm.tokens = prevTokens;
    renderTacticalMap();
    renderMapModal();
    if (error) showToast(`⚠️ ${error}`);
  };
  if (app.role === 'host') {
    hostExploreMove(app.myPlayerId, target).then((r) => {
      if (r.ok) return;
      // Köprü durum döndürdüyse jeton zaten doğru yerde; yoksa iyimser hareketi geri al
      if (r.stateApplied) showToast(`⚠️ ${r.error}`);
      else revert(r.error);
    });
  } else if (app.role === 'client') {
    if (!sendToHost({ type: 'explore_move', x: target.x, y: target.y, label: target.label })) revert('Host\'a ulaşılamadı; hareket gönderilmedi.');
  }
  const risks = [...res.zones, ...res.watchers];
  if (risks.length) {
    showToast(`⚠️ ${risks.join(', ')} — fark edilebilirsin; GM bu turda değerlendirecek.`);
  } else if (res.blockedBy) {
    showToast(`🚶 ${res.blockedBy} dibine vardın (~${Math.round(res.distanceM)}m).`);
  }
  return true;
}
