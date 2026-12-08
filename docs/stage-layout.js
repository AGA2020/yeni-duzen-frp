// Çatışmada kroki ana sahnede (v4.36): düzen değişimi, sahne küçük kartı ve taahhütlü hareket önizlemesi
// (panels.js'ten bölündü; ortak durum: state.js › app, kurallar: items.js)
import { $ } from './dom.js';
import { exploreBlockReason, exploreBudgetM, exploreRemainingM, moveBudgetM, playerTacticalPos } from './items.js';
import { resolveTacticalMove } from './level-movement.js';
import { walkTipVisible } from './explore.js';
import { resolveMediaUrl } from './p2p-media.js';
import { app } from './state.js';

/** v4.36: Çatışmada krokideki hareket oku taahhütlü harekettir (menzil + engel, köprü uygular). */
export function isCommittedMoveActive() {
  return Boolean(app.state?.combat?.active && app.state?.tacticalMap && app.state?.phase === 'playing');
}

/** Çatışmada hareket okunu köprünün uygulayacağı yere çözer (menzil çemberi + siper kenarı); çatışma yoksa null. */
export function previewMyCommittedMove(rawTarget) {
  const tm = app.state?.tacticalMap;
  const me = app.state?.players?.[app.myPlayerId];
  if (!isCommittedMoveActive() || !me) return null;
  const from = playerTacticalPos(tm, app.myPlayerId, Object.values(app.state?.players || {}));
  if (!from) return null;
  return resolveTacticalMove({ tm, from, to: rawTarget, budgetM: moveBudgetM(me) });
}

// ================= v4.36: KROKİ ANA SAHNEDE (kroki varsa varsayılan) =================
/** Kroki ortada mı? Kroki varsa varsayılan olarak ortadadır; oyuncu 🖼️/⤢ ile her an değiştirebilir (çatışma açılıp kapanınca otomatiğe döner). */
export function isTacticalStage() {
  const tm = app.state?.tacticalMap || null;
  if (!tm || !app.state || app.state.phase === 'lobby') return false;
  const inCombat = Boolean(app.state.combat?.active);
  if (app.stageLayoutCombat !== inCombat) {
    app.stageLayoutCombat = inCombat;
    app.stageLayoutPref = null;
  }
  if (app.stageLayoutPref === 'map') return true;
  if (app.stageLayoutPref === 'scene') return false;
  return true;
}

export function syncStageLayout() {
  const grid = document.querySelector('.hud-grid');
  const center = document.querySelector('.hud-col-center');
  const right = document.querySelector('.hud-col-right');
  const panel = $('pinnedTacticalPanel');
  const thumb = $('sceneThumbCard');
  if (!grid || !center || !right || !panel) return false;
  const onStage = isTacticalStage();
  grid.classList.toggle('tactical-stage', onStage);
  if (onStage && panel.parentElement !== center) {
    center.insertBefore(panel, $('stageCard'));
  } else if (!onStage && panel.parentElement !== right) {
    right.insertBefore(panel, thumb ? thumb.nextSibling : right.firstElementChild);
  }
  // v4.60: kroki ortadayken saatler kroki başlığında küçük kartlar olur (orta sütunda ayrı şerit kaplamaz)
  const clocks = $('clockStrip');
  const head = panel.querySelector('.pinned-tactical-head');
  const btns = head?.querySelector('.pinned-tactical-btns');
  if (clocks && head && btns) {
    if (onStage && clocks.parentElement !== head) head.insertBefore(clocks, btns);
    else if (!onStage && clocks.parentElement !== center) center.insertBefore(clocks, $('rollBanner'));
  }
  // Renk açıklaması da kroki başlığına çıkar (kroki alanından yer yemez)
  const legend = panel.querySelector('.pinned-map-legend');
  const body = $('pinnedTacticalBody');
  if (legend && head && btns && body) {
    if (onStage && legend.parentElement !== head) head.insertBefore(legend, clocks?.parentElement === head ? clocks : btns);
    else if (!onStage && legend.parentElement !== body) body.insertBefore(legend, $('tacticalItemInfo'));
  }
  // v4.38: gizlilik sahnesi ve keşif durdurması göstergeleri
  const tm = app.state?.tacticalMap || null;
  $('tacticalStealthPill')?.classList.toggle('hidden', !(tm?.stealth && !app.state?.combat?.active));
  $('tacticalFogPill')?.classList.toggle('hidden', !(tm?.fog && !app.state?.combat?.active));
  // v4.43: taş at düğmesi keşifte görünür; kilitliyken basınca sebebini söyler
  const throwBlock = tm ? exploreBlockReason(app.state, app.myPlayerId) : { applies: false };
  const canThrow = Boolean(tm) && (throwBlock === null || throwBlock.applies);
  if (!canThrow) app.throwMode = false;
  for (const id of ['btnThrowStone', 'btnThrowStoneModal']) {
    const btn = $(id);
    if (!btn) continue;
    btn.classList.toggle('hidden', !canThrow);
    btn.classList.toggle('is-active', Boolean(app.throwMode));
    btn.setAttribute('aria-pressed', app.throwMode ? 'true' : 'false');
  }
  $('tacticalMapSvg')?.classList.toggle('throw-mode-active', Boolean(app.throwMode));
  $('mapModalSvg')?.classList.toggle('throw-mode-active', Boolean(app.throwMode));
  $('tacticalWalkTip')?.classList.toggle('hidden', !walkTipVisible(tm));
  // v4.60: kalıcı "🚶 Kalan" göstergesi — gergin/gizli sahnede bu tur kalan yürüme hakkı (çatışmada hareket menzili ayrı)
  const budgetPill = $('tacticalWalkBudget');
  if (budgetPill) {
    const budget = tm && !app.state?.combat?.active && app.state?.phase === 'playing' ? exploreBudgetM(app.state) : null;
    const left = budget == null ? null : exploreRemainingM(app.state, app.myPlayerId);
    budgetPill.classList.toggle('hidden', left == null);
    if (left != null) {
      budgetPill.textContent = `🚶 Kalan: ${Math.round(left)} m`;
      budgetPill.classList.toggle('red', left < 1);
      budgetPill.classList.toggle('cyan', left >= 1);
      budgetPill.title = `Bu tur yürüme hakkı ${budget} m; ${Math.round(left)} m kaldı. Yeni turda yenilenir.`;
    }
  }
  const haltPill = $('tacticalHaltPill');
  if (haltPill) {
    const halt = app.state?.exploreHalt;
    haltPill.classList.toggle('hidden', !halt);
    haltPill.title = halt ? `${halt.reason || 'Keşif durdu'} — hamleni yazıp turu gönder; GM anlatacak.` : '';
  }
  const layoutBtn = $('btnToggleStageLayout');
  if (layoutBtn) {
    layoutBtn.classList.toggle('hidden', !app.state?.tacticalMap);
    layoutBtn.textContent = onStage ? '🖼️' : '⤢';
    layoutBtn.title = onStage ? 'Sahne görselini ortaya geri al (kroki sağ panele döner)' : 'Krokiyi ana ekrana al (sahne görseli sağ panele geçer)';
    layoutBtn.setAttribute('aria-pressed', onStage ? 'true' : 'false');
  }
  if (thumb) {
    thumb.classList.toggle('hidden', !onStage);
    if (onStage) {
      try { $('stageVideo')?.pause(); } catch { /* ignore */ }
      const sc = app.state?.scene || {};
      const resolved = resolveMediaUrl(sc.mediaUrl || 'assets/scene_opening_convoy.jpg');
      const isVideo = sc.mediaType === 'video' || /\.(mp4|webm)(\?|$)/i.test(resolved);
      const img = $('sceneThumbImg');
      const vid = $('sceneThumbVideo');
      img?.classList.toggle('hidden', isVideo);
      vid?.classList.toggle('hidden', !isVideo);
      if (isVideo && vid && vid.dataset.src !== resolved) {
        vid.dataset.src = resolved;
        vid.src = resolved;
        vid.play?.()?.catch?.(() => {});
      } else if (!isVideo && img && img.dataset.src !== resolved) {
        img.dataset.src = resolved;
        img.src = resolved;
      }
      if (!isVideo && vid && vid.dataset.src) {
        try { vid.pause(); } catch { /* ignore */ }
        vid.removeAttribute('src');
        delete vid.dataset.src;
      }
      if ($('sceneThumbTitle')) $('sceneThumbTitle').textContent = sc.title || 'Sahne';
    } else {
      const sv = $('stageVideo');
      if (sv && !sv.classList.contains('hidden') && sv.paused) {
        sv.play?.()?.catch?.(() => {});
      }
      if (sv && $('btnStagePlayPause')) $('btnStagePlayPause').textContent = sv.paused ? '▶️' : '⏸️';
      const vid = $('sceneThumbVideo');
      if (vid?.dataset.src) {
        try { vid.pause(); } catch { /* ignore */ }
        vid.removeAttribute('src');
        delete vid.dataset.src;
      }
    }
  }
  return onStage;
}
