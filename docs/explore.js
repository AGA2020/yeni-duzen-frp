// Keşif modu (v4.37): çatışma dışında oyuncu jetonunu krokide serbestçe yürütür.
// Konumun sahibi köprüdür (/api/explore-move); tarayıcı aynı kuralla (items.js) önizler ve
// cevabı beklemeden jetonu oynatır, köprü reddederse durum geri gelir.
import { escapeHtml, showToast } from './dom.js';
import { bridgeFetch, broadcastStateToPeers } from './host.js';
import { EXPLORE_MAX_M, INTERACT_REACH_M, exploreBudgetM, exploreRemainingM, SEARCH_TURNS, TACTICAL_M_PER_UNIT, autoPlayerSpot, distanceToTacticalTarget, doorVerb, exploreBlockReason, isDoor, fogVisionUnits, playerTacticalPos, resolveCommittedMove, tacticalHazardsAlong, teamViewers } from './items.js';
import { renderMapModal, renderTacticalMap } from './panels.js';
import { resolveTacticalActors } from './tactical-svg.js';
import { renderFeed } from './reader.js';
import { applyIncomingState, sendToHost } from './session.js';
import { soloInteract, soloThrow } from './solo-gm.js';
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
  const remainingM = exploreRemainingM(app.state, app.myPlayerId); // v4.59: gergin sahnede tur bütçesi
  const res = resolveCommittedMove({ from, to: rawTarget, budgetM: remainingM ?? EXPLORE_MAX_M, props: tm.props });
  if (!res) return null;
  // Tarayıcıda düşmanlaşan NPC'ler de (güven −2, çatışma kaydı) düşman sayılır
  const { zones, watchers } = tacticalHazardsAlong(tm, from, res, resolveTacticalActors(tm));
  return { ...res, zones, watchers };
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
  const remainingM = exploreRemainingM(app.state, app.myPlayerId);
  if (remainingM != null && remainingM < 0.5) {
    showToast(`🚶 Bu tur yürüme hakkın bitti (${exploreBudgetM(app.state)} m). Hamleni yaz; sonraki turda yeniden yürüyebilirsin.`);
    return false;
  }
  const res = previewExploreMove(rawTarget);
  if (!res || res.distanceM < 0.5) return false;
  const tm = app.state.tacticalMap;
  const prevTokens = JSON.parse(JSON.stringify(tm.tokens || []));
  applyExploreLocally(app.myPlayerId, res);
  markWalkTipDone();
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
  if (risks.length && tm.stealth) {
    showToast(`🤫 ${risks.join(', ')} — köprü gizlilik (Çeviklik) zarı atıyor…`);
  } else if (risks.length) {
    showToast(`⚠️ ${risks.join(', ')} — fark edilebilirsin; GM bu turda değerlendirecek.`);
  } else if (res.blockedBy) {
    showToast(`🚶 ${res.blockedBy} dibine vardın (~${Math.round(res.distanceM)}m).`);
  } else if (remainingM != null) {
    const left = Math.max(0, Math.round(remainingM - res.distanceM));
    showToast(res.clamped
      ? `🚶 Bu turda ancak ${Math.round(res.distanceM)} m gidebildin; yürüme hakkın bitti (gergin sahne: tur başına ${exploreBudgetM(app.state)} m).`
      : `🚶 Kalan: ${left} m (gergin sahne: tur başına ${exploreBudgetM(app.state)} m).`);
  }
  return true;
}

// ================= v4.38: ETKİLEŞİM (GM'in kurduğu nesneler) =================
function interactableOf(tm, targetId) {
  // v4.46: kapılar GM tetikleyicisi olmadan da açılıp kapanır
  const door = (Array.isArray(tm?.props) ? tm.props : []).find((p) => isDoor(p) && p.id === targetId);
  if (door) return { target: targetId, verb: doorVerb(door) };
  return (Array.isArray(tm?.interactables) ? tm.interactables : []).find((i) => i && i.target === targetId) || null;
}

/** Krokinin bilgi kutusunda seçili nesne için "✋ Fiil" düğmesi (etkileşilebilir değilse boş). */
export function interactButtonHtml(tm, targetId) {
  const it = interactableOf(tm, targetId);
  if (!it) return '';
  return `<button type="button" class="btn-xs btn-interact" data-interact-target="${escapeHtml(targetId)}" title="Yanındaysan (en fazla ${INTERACT_REACH_M} m) bu nesneyle etkileş">✋ ${escapeHtml(it.verb || 'Etkileş')}</button>`;
}

/** Etkileşilebilen nesnelerin köşesinde küçük ✋ işareti. */
export function buildInteractMarkersSvg(tm, large = false) {
  const list = Array.isArray(tm?.interactables) ? tm.interactables : [];
  const r = large ? 1.6 : 1.9;
  return list.map((it) => {
    const prop = (tm.props || []).find((p) => p.id === it.target);
    const tok = prop ? null : (tm.tokens || []).find((t) => t.id === it.target);
    const zone = prop || tok ? null : (tm.zones || []).find((z) => z.id === it.target);
    let x;
    let y;
    if (prop) { x = Number(prop.x) + Number(prop.w) / 2 - 1; y = Number(prop.y) - Number(prop.h) / 2 + 1; }
    else if (tok) { x = Number(tok.x) + 2.8; y = Number(tok.y) - 2.8; }
    else if (zone) { x = Number(zone.x); y = Number(zone.y) - Number(zone.r) + 2; }
    if (!Number.isFinite(x) || !Number.isFinite(y)) return '';
    x = Math.max(2, Math.min(98, x));
    y = Math.max(2, Math.min(64, y));
    return `<g class="interact-marker" pointer-events="none"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="rgba(6,78,59,0.92)" stroke="#6ee7b7" stroke-width="0.32" /><text x="${x.toFixed(1)}" y="${(y + r * 0.42).toFixed(1)}" text-anchor="middle" font-size="${(r * 1.15).toFixed(2)}">✋</text><title>${escapeHtml(it.verb || 'Etkileş')}</title></g>`;
  }).join('');
}

/** Host: etkileşimi köprüye işletir, yeni durumu masaya dağıtır. */
export async function hostInteract(playerId, target) {
  if (app.role !== 'host' || !app.state) return { ok: false, error: 'Host aktif değil.' };
  if (!app.bridgeAvailable) return { ok: false, error: 'Yerel GM köprüsü bağlı değil.' };
  try {
    const res = await bridgeFetch('/api/interact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId, target })
    });
    const data = await res.json();
    if (data.state) {
      applyIncomingState(data.state, app.whispersByPlayer);
      broadcastStateToPeers();
    }
    if (!res.ok || !data.ok) return { ok: false, error: data.error || 'Etkileşim uygulanamadı.' };
    return { ok: true, events: data.events };
  } catch (err) {
    return { ok: false, error: 'GM köprüsüne ulaşılamadı: ' + err.message };
  }
}

/** Seçili nesneyle etkileş (önce yanına yürümüş olmalısın). Sonuç masaya akış satırı olarak düşer. */
export function interactWith(targetId) {
  const tm = app.state?.tacticalMap;
  const block = exploreBlockReason(app.state, app.myPlayerId);
  if (block) {
    showToast(block.applies ? block.reason : 'Etkileşim yalnız çatışma dışında, keşif sırasında yapılabilir.');
    return false;
  }
  const it = interactableOf(tm, targetId);
  if (!it) return false;
  const pos = playerTacticalPos(tm, app.myPlayerId, Object.values(app.state.players || {}));
  const dist = pos ? distanceToTacticalTarget(tm, targetId, pos) : null;
  if (dist !== null && dist * TACTICAL_M_PER_UNIT > INTERACT_REACH_M) {
    showToast(`🚶 Önce yanına yürü (~${Math.round(dist * TACTICAL_M_PER_UNIT)} m uzaktasın, en fazla ${INTERACT_REACH_M} m).`);
    return false;
  }
  if (app.role === 'host') {
    hostInteract(app.myPlayerId, targetId).then((r) => { if (!r.ok) showToast(`⚠️ ${r.error}`); });
  } else if (app.role === 'client') {
    if (!sendToHost({ type: 'interact', target: targetId })) {
      showToast('Host bağlantısı yok; etkileşim gönderilmedi.');
      return false;
    }
  } else {
    const r = soloInteract(app.state, app.myPlayerId, targetId);
    if (!r.ok) {
      showToast(`⚠️ ${r.error}`);
      return false;
    }
    renderTacticalMap();
    renderMapModal();
    renderFeed();
    return true;
  }
  showToast(`✋ ${it.verb || 'Etkileş'}…`);
  return true;
}

// ================= v4.41: DEVRİYE ROTALARI =================
/** Devriyelerin rotası (kesik çizgi), bir sonraki durağa ok ve şüphelenen düşmanın üstünde ❗. */
export function buildPatrolSvg(tm, large = false) {
  const tokens = Array.isArray(tm?.tokens) ? tm.tokens : [];
  const sw = large ? 0.22 : 0.28;
  const f = (v) => Number(v).toFixed(1);
  return tokens.map((t) => {
    if (!t || t.alive === false) return '';
    const parts = [];
    const enemy = t.side === 'enemy';
    const col = enemy ? '248,113,113' : '251,191,36';
    const route = Array.isArray(t.patrol) ? t.patrol.filter((p) => Number.isFinite(Number(p?.x)) && Number.isFinite(Number(p?.y))) : [];
    if (route.length && !t.alert) {
      const loop = route.length > 1 ? `${route.map((p, i) => `${i ? 'L' : 'M'} ${f(p.x)} ${f(p.y)}`).join(' ')} Z` : '';
      if (loop) parts.push(`<path d="${loop}" fill="none" stroke="rgba(${col},0.35)" stroke-width="${sw}" stroke-dasharray="1.2 1.2" />`);
      const next = route[(Number(t.patrolNext) || 0) % route.length];
      parts.push(`<line x1="${f(t.x)}" y1="${f(t.y)}" x2="${f(next.x)}" y2="${f(next.y)}" stroke="rgba(${col},0.75)" stroke-width="${sw * 1.4}" stroke-dasharray="0.8 0.8" />`);
      parts.push(`<circle cx="${f(next.x)}" cy="${f(next.y)}" r="${large ? 0.9 : 1.1}" fill="rgba(${col},0.25)" stroke="rgba(${col},0.9)" stroke-width="${sw}" />`);
      parts.push(`<title>${escapeHtml(`${t.label || t.id} devriyede: sıradaki tur buraya yürür`)}</title>`);
    }
    const markY = f(Number(t.y) - (large ? 3.6 : 4.4));
    const markFs = large ? 2.6 : 3.2;
    const name = t.label || t.id;
    if (t.alert) {
      const searched = Number(t.alert.searched) || 0;
      parts.push(`<line x1="${f(t.x)}" y1="${f(t.y)}" x2="${f(t.alert.x)}" y2="${f(t.alert.y)}" stroke="rgba(250,204,21,0.8)" stroke-width="${sw * 1.4}" stroke-dasharray="0.6 0.9" />`);
      parts.push(`<text x="${f(t.x)}" y="${markY}" text-anchor="middle" font-size="${markFs}">${searched ? '❓' : '❗'}</text>`);
      const why = searched
        ? `${name} etrafa bakınıyor (${searched}/${SEARCH_TURNS}); kimseyi görmezse aramayı bırakıp geri döner`
        : t.alert.noise ? `${name} bir ses duydu: oraya bakıyor, sıradaki tur oraya yürür` : `${name} şüphelendi: ${t.alert.by || 'birini'} gördüğü yere bakıyor, sıradaki tur oraya yürür`;
      parts.push(`<title>${escapeHtml(why)}</title>`);
    } else if (t.post && !route.length && Number.isFinite(Number(t.post.x)) && Number.isFinite(Number(t.post.y))) {
      // v4.45: aramayı bırakmış, ilk durduğu yere dönüyor
      parts.push(`<line x1="${f(t.x)}" y1="${f(t.y)}" x2="${f(t.post.x)}" y2="${f(t.post.y)}" stroke="rgba(${col},0.6)" stroke-width="${sw * 1.2}" stroke-dasharray="0.8 0.8" />`);
      parts.push(`<circle cx="${f(t.post.x)}" cy="${f(t.post.y)}" r="${large ? 0.9 : 1.1}" fill="none" stroke="rgba(${col},0.8)" stroke-width="${sw}" />`);
      parts.push(`<text x="${f(t.x)}" y="${markY}" text-anchor="middle" font-size="${markFs}">↩️</text>`);
      parts.push(`<title>${escapeHtml(`${name} aramayı bıraktı: yerine dönüyor`)}</title>`);
    }
    return parts.length ? `<g class="patrol-route" pointer-events="none">${parts.join('')}</g>` : '';
  }).join('');
}

// ================= v4.42: SAVAŞ SİSİ =================
/**
 * Sisli sahnede ekibin görüş menzili dışını karartır (köprü görülmeyen düşmanı zaten göndermez) ve
 * görüşten çıkan düşmanların son görüldüğü yere silik "?" işareti koyar.
 */
export function buildFogSvg(tm, large = false) {
  const f = (v) => Number(v).toFixed(1);
  const parts = [];
  if (tm?.fog && !app.state?.combat?.active) {
    const r = fogVisionUnits(tm);
    const holes = teamViewers(app.state).map((v) => `<circle cx="${f(v.x)}" cy="${f(v.y)}" r="${f(r)}" fill="black" />`).join('');
    const id = `fogmask-${large ? 'l' : 's'}`;
    parts.push(`<defs><mask id="${id}"><rect x="0" y="0" width="100" height="66" fill="white" />${holes}</mask></defs>`);
    parts.push(`<rect x="0" y="0" width="100" height="66" fill="rgba(2,6,12,0.55)" mask="url(#${id})"><title>Sis: ekibin görüş menzili dışı (~${Math.round(r * TACTICAL_M_PER_UNIT)} m). Buradaki düşmanları göremezsiniz.</title></rect>`);
  }
  for (const g of Array.isArray(tm?.lastSeen) ? tm.lastSeen : []) {
    if (!Number.isFinite(Number(g?.x)) || !Number.isFinite(Number(g?.y))) continue;
    const rr = large ? 2.2 : 2.6;
    const fs = large ? 1.5 : 1.8;
    parts.push(`<g class="fog-ghost" opacity="0.6"><circle cx="${f(g.x)}" cy="${f(g.y)}" r="${rr}" fill="rgba(127,29,29,0.25)" stroke="#f87171" stroke-width="0.3" stroke-dasharray="0.7 0.6" /><text x="${f(g.x)}" y="${f(Number(g.y) + fs * 0.36)}" text-anchor="middle" fill="#fecaca" font-size="${(fs * 1.2).toFixed(2)}" font-weight="700">?</text><text x="${f(g.x)}" y="${f(Number(g.y) + rr + fs)}" text-anchor="middle" fill="#fca5a5" font-size="${fs.toFixed(2)}" font-family="JetBrains Mono, monospace">${escapeHtml(g.label || g.id)}</text><title>${escapeHtml(`${g.label || g.id}: son görüldüğü yer${g.turn ? ` (Tur ${g.turn})` : ''}. Şu an nerede olduğunu bilmiyorsunuz.`)}</title></g>`);
  }
  return parts.length ? `<g class="fog-layer" pointer-events="none">${parts.join('')}</g>` : '';
}

// ================= v4.43: GÜRÜLTÜ & DİKKAT DAĞITMA =================
export const THROW_RANGE_M = 12;

/** Bu turun ses halkaları (taş, tetikleyici, GM): oyuncular sesin nereye düştüğünü görür, kimin duyduğunu değil. */
export function buildNoiseSvg(large = false) {
  const turn = app.state?.turnNumber || 0;
  const list = (Array.isArray(app.state?.noiseEvents) ? app.state.noiseEvents : []).filter((e) => e && (e.turn ?? turn) === turn);
  const f = (v) => Number(v).toFixed(1);
  return list.map((e) => {
    if (!Number.isFinite(Number(e.x)) || !Number.isFinite(Number(e.y))) return '';
    const r = Number(e.rM || 8) / TACTICAL_M_PER_UNIT;
    return `<g class="noise-ring" pointer-events="none"><circle cx="${f(e.x)}" cy="${f(e.y)}" r="${f(r)}" fill="rgba(251,191,36,0.07)" stroke="rgba(251,191,36,0.7)" stroke-width="${large ? 0.24 : 0.3}" stroke-dasharray="1.4 1" /><text x="${f(e.x)}" y="${f(Number(e.y) + 1)}" text-anchor="middle" font-size="${large ? 2.4 : 2.9}">🔊</text><title>${escapeHtml(`${e.label || 'Bir ses'} — yakındaki düşmanlar duymuş olabilir; sıradaki tur buraya bakarlar.`)}</title></g>`;
  }).join('');
}

/** Host: taş atışını köprüye işletir, yeni durumu masaya dağıtır. */
export async function hostThrow(playerId, target) {
  if (app.role !== 'host' || !app.state) return { ok: false, error: 'Host aktif değil.' };
  if (!app.bridgeAvailable) return { ok: false, error: 'Yerel GM köprüsü bağlı değil.' };
  try {
    const res = await bridgeFetch('/api/noise', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId, x: target?.x, y: target?.y })
    });
    const data = await res.json();
    if (data.state) {
      applyIncomingState(data.state, app.whispersByPlayer);
      broadcastStateToPeers();
    }
    if (!res.ok || !data.ok) return { ok: false, error: data.error || 'Taş atılamadı.' };
    return { ok: true, noise: data.noise };
  } catch (err) {
    return { ok: false, error: 'GM köprüsüne ulaşılamadı: ' + err.message };
  }
}

/** "🪨 Taş At" modunu aç/kapat: açıkken krokiye tıklanan nokta taşın düştüğü yer olur. */
export function toggleThrowMode() {
  const block = exploreBlockReason(app.state, app.myPlayerId);
  if (block) {
    app.throwMode = false;
    showToast(block.applies ? block.reason : 'Taş yalnız çatışma dışında, keşif sırasında atılır.');
  } else {
    app.throwMode = !app.throwMode;
    if (app.throwMode) {
      app.moveIntentMode = false;
      showToast(`🪨 Taşı atacağın noktaya tıkla (en fazla ${THROW_RANGE_M} m). Yakındaki düşmanlar sese yürür. Esc iptal.`);
    }
  }
  renderTacticalMap();
  renderMapModal();
}

/** Taş at: menzil ön kontrolü, sonra host köprüye / istemci host'a gönderir. */
export function throwAt(pt) {
  app.throwMode = false;
  const block = exploreBlockReason(app.state, app.myPlayerId);
  if (block) {
    showToast(block.applies ? block.reason : 'Taş yalnız çatışma dışında, keşif sırasında atılır.');
    return false;
  }
  const tm = app.state.tacticalMap;
  const pos = playerTacticalPos(tm, app.myPlayerId, Object.values(app.state.players || {}));
  const distM = pos ? Math.hypot(pt.x - pos.x, pt.y - pos.y) * TACTICAL_M_PER_UNIT : 0;
  if (distM > THROW_RANGE_M) {
    showToast(`🪨 O kadar uzağa atamazsın (~${Math.round(distM)} m, en fazla ${THROW_RANGE_M} m).`);
    renderTacticalMap();
    renderMapModal();
    return false;
  }
  const target = { x: Math.round(pt.x * 10) / 10, y: Math.round(pt.y * 10) / 10 };
  if (app.role === 'host') {
    hostThrow(app.myPlayerId, target).then((r) => { if (!r.ok) showToast(`🪨 ${r.error}`); });
  } else if (app.role === 'client') {
    if (!sendToHost({ type: 'throw', x: target.x, y: target.y })) showToast('Host bağlantısı yok; taş atılmadı.');
  } else {
    const r = soloThrow(app.state, app.myPlayerId, target, THROW_RANGE_M);
    if (!r.ok) showToast(`🪨 ${r.error}`);
    else renderFeed();
  }
  renderTacticalMap();
  renderMapModal();
  return true;
}

/** Krokiye tıklama taş modundaysa taşı o noktaya atar ve true döner. */
export function tryThrowFromClick(e, svg) {
  if (!app.throwMode) return false;
  const ctm = svg?.getScreenCTM?.();
  if (!ctm || typeof svg.createSVGPoint !== 'function') return false;
  const p = svg.createSVGPoint();
  p.x = e.clientX;
  p.y = e.clientY;
  const local = p.matrixTransform(ctm.inverse());
  throwAt({ x: local.x, y: local.y });
  return true;
}

// ================= v4.46: KAPILAR =================
/** Krokide kapı: kapalı dolu, açık kesik çizgili (kanat yana açılmış), kilitli 🔒. İnce kapı için geniş tıklama alanı. */
export function buildDoorSvg(pr, { isSel = false, isPinged = false, large = false } = {}) {
  const f = (v) => Number(v).toFixed(1);
  const cx = Number(pr.x ?? 50);
  const cy = Number(pr.y ?? 33);
  const w = Math.max(1, Number(pr.w ?? 2));
  const h = Math.max(1, Number(pr.h ?? 8));
  const x0 = cx - w / 2;
  const y0 = cy - h / 2;
  const label = String(pr.label || pr.id);
  const col = pr.open ? '#a3e635' : pr.locked ? '#f59e0b' : '#d6a46b';
  const edge = isSel ? '#ffffff' : col;
  const state = pr.open ? 'açık kapı' : pr.locked ? 'kilitli kapı' : 'kapalı kapı';
  const vertical = h >= w;
  const long = Math.max(w, h);
  const parts = [`<rect x="${f(x0 - 1.4)}" y="${f(y0 - 1.4)}" width="${f(w + 2.8)}" height="${f(h + 2.8)}" fill="transparent" />`];
  if (pr.open) {
    parts.push(`<rect x="${f(x0)}" y="${f(y0)}" width="${f(w)}" height="${f(h)}" fill="rgba(163,230,53,0.08)" stroke="${edge}" stroke-width="0.3" stroke-dasharray="0.8 0.6" />`);
    // Menteşeden yana açılmış kanat
    const hx = vertical ? cx : x0;
    const hy = vertical ? y0 : cy;
    const ex = vertical ? cx + long * 0.62 : x0 + long * 0.45;
    const ey = vertical ? y0 + long * 0.45 : cy - long * 0.62;
    parts.push(`<line x1="${f(hx)}" y1="${f(hy)}" x2="${f(ex)}" y2="${f(ey)}" stroke="${edge}" stroke-width="0.6" stroke-linecap="round" />`);
  } else {
    parts.push(`<rect x="${f(x0)}" y="${f(y0)}" width="${f(w)}" height="${f(h)}" rx="0.25" fill="rgba(120,72,32,0.95)" stroke="${edge}" stroke-width="${isSel ? '0.55' : '0.4'}" />`);
    if (pr.locked) parts.push(`<text x="${f(cx)}" y="${f(cy + (large ? 0.7 : 0.9))}" text-anchor="middle" font-size="${large ? 2 : 2.4}">🔒</text>`);
  }
  if (isPinged) parts.push(`<circle class="map-ping-ring" cx="${f(cx)}" cy="${f(cy)}" r="${f(long / 2 + 3)}" fill="rgba(56,189,248,0.16)" stroke="#38bdf8" stroke-width="0.85" />`);
  if (isSel || isPinged) {
    const fs = large ? 1.7 : 2;
    const pw = Math.min(30, label.length * fs * 0.6 + 2.4);
    const ly = y0 - fs - 2.2 >= 2 ? y0 - fs - 2.2 : y0 + h + 0.8;
    const lx = Math.max(pw / 2 + 1, Math.min(99 - pw / 2, cx));
    parts.push(`<rect x="${f(lx - pw / 2)}" y="${f(ly)}" width="${f(pw)}" height="${f(fs + 1.2)}" rx="0.8" fill="rgba(4,9,16,0.88)" stroke="${edge}" stroke-width="0.26" /><text x="${f(lx)}" y="${f(ly + fs + 0.4)}" text-anchor="middle" fill="#f8fafc" font-size="${f(fs)}" font-weight="700" font-family="JetBrains Mono, monospace">${escapeHtml(label)}</text>`);
  }
  const tip = `${label}: ${state}. Yanına git (en fazla ${INTERACT_REACH_M} m) ve ✋ ${doorVerb(pr)}.`;
  return `<g class="tac-door${pr.open ? ' is-open' : ''}" data-tac-id="${escapeHtml(pr.id)}" data-tac-label="${escapeHtml(label)}" style="cursor:pointer;"><title>${escapeHtml(tip)}</title>${parts.join('')}</g>`;
}

// ================= v4.48: İLK YÜRÜYÜŞ İPUCU =================
// Oyuncu jetonunu bir kez yürütene kadar (bu tarayıcıda) kendi jetonunun üstünde kısa bir ipucu durur.
const WALK_TIP_KEY = 'yd_walk_tip_done';
function walkTipDone() {
  try {
    return localStorage.getItem(WALK_TIP_KEY) === '1';
  } catch {
    return true;
  }
}
export function markWalkTipDone() {
  try {
    localStorage.setItem(WALK_TIP_KEY, '1');
  } catch {
    // depolama kapalı: ipucu bu oturumda kalır
  }
}

export function buildWalkTipSvg(tm, large = false) {
  if (!tm || walkTipDone() || exploreBlockReason(app.state, app.myPlayerId) !== null) return '';
  const me = app.state?.players?.[app.myPlayerId];
  if (!me || me.ready) return '';
  const pos = playerTacticalPos(tm, app.myPlayerId, Object.values(app.state.players || {}));
  if (!pos) return '';
  const text = '👆 Sürükle: jetonun yürür';
  const fs = large ? 1.8 : 2.2;
  const w = text.length * fs * 0.64 + 4;
  const h = fs + 1.8;
  const x = Math.max(w / 2 + 1, Math.min(99 - w / 2, pos.x));
  const above = pos.y - 8 - h;
  const y = above >= 2 ? above : Math.min(64 - h, pos.y + 7);
  const f = (v) => v.toFixed(1);
  return `<g class="walk-tip" pointer-events="none"><rect x="${f(x - w / 2)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="1" fill="rgba(245,158,11,0.95)" stroke="#fde68a" stroke-width="0.3" /><text x="${f(x)}" y="${f(y + h - 0.65)}" text-anchor="middle" fill="#1c1917" font-size="${f(fs)}" font-weight="700" font-family="JetBrains Mono, monospace">${escapeHtml(text)}</text></g>`;
}
