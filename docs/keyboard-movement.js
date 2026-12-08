import { setMyMoveIntent } from './actions.js';
import { $, showToast } from './dom.js';
import { exploreMyMove, hostExploreMove } from './explore.js';
import { exploreBlockReason, exploreRemainingM, moveBudgetM, playerTacticalPos } from './items.js';
import { levelPoint, mapLevel } from './map-height.js';
import { cameraRelativeDirection, combatTileAt, exploreStepTarget, KEYBOARD_STEP_UNITS, matchesTacticalMovementScope, reachableCombatTiles, tacticalMovementScope } from './map-movement.js';
import { renderMapModal, renderTacticalMap } from './panels.js';
import { sendToHost } from './session.js';
import { isCommittedMoveActive, previewMyCommittedMove } from './stage-layout.js';
import { app } from './state.js';
import { resolveTacticalActors } from './tactical-svg.js';

import { characterHeading } from './character-model.js';
import { tacticalDrawingPlane } from './tactical-view.js';
import { setKeyboardPose } from './token-motion.js';

const DIRECTIONS = { KeyW: [0, -1], KeyA: [-1, 0], KeyS: [0, 1], KeyD: [1, 0] };
const STEP_INTERVAL_MS = 270; // Köprünün keşif istek aralığı 250 ms.
const WALK_SPEED = KEYBOARD_STEP_UNITS / STEP_INTERVAL_MS;
let pendingStep = null;
let stepId = 0;
let tileCache;

function myPosition(tm = app.state?.tacticalMap) {
  return playerTacticalPos(tm, app.myPlayerId, Object.values(app.state?.players || {}));
}

export function viewedTacticalLevel(tm = app.state?.tacticalMap) {
  return tm?.roof ? app.tacticalLevel ?? mapLevel(myPosition(tm)) : 0;
}

function mayPlanMove() {
  const player = app.state?.players?.[app.myPlayerId];
  return isCommittedMoveActive() && player && !player.afk && !player.ready && moveBudgetM(player) > 0;
}

export function tacticalCombatTiles() {
  if (!mayPlanMove()) return [];
  const tm = app.state.tacticalMap;
  const from = myPosition();
  const budget = moveBudgetM(app.state.players[app.myPlayerId]);
  const occupied = resolveTacticalActors(tm).filter((actor) => !actor.isMe && actor.alive !== false)
    .map((actor) => levelPoint(tm, actor));
  const level = viewedTacticalLevel(tm);
  const key = JSON.stringify([from, budget, tm.roof, tm.props, occupied, level]);
  if (tileCache?.key !== key) tileCache = { key, tiles: reachableCombatTiles(tm, from, budget, occupied, level) };
  return tileCache.tiles;
}

export function tacticalMoveDraft() {
  const draft = app.keyboardMoveDraft;
  if (!draft || !mayPlanMove() || draft.playerId !== app.myPlayerId || !matchesTacticalMovementScope(app.state, draft.scope)) return null;
  const from = myPosition();
  if (!from || mapLevel(from) !== mapLevel(draft.from) || Math.hypot(from.x - draft.from.x, from.y - draft.from.y) > .15) return null;
  const preview = previewMyCommittedMove(draft.target);
  if (!preview || preview.distanceM < .5 || Math.hypot(preview.x - draft.target.x, preview.y - draft.target.y) > .15) return null;
  return { ...draft, from, preview: { ...preview, coverNear: draft.cover } };
}

function refreshTacticalDraft() {
  renderTacticalMap();
  renderMapModal();
}

export function previewTacticalMove(target, { approach = false } = {}) {
  if (!target || !mayPlanMove()) return false;
  const from = myPosition();
  const tm = app.state.tacticalMap;
  const snapped = combatTileAt(levelPoint(tm, target, viewedTacticalLevel(tm)));
  const tiles = tacticalCombatTiles();
  let square = snapped && tiles.find((point) => point.x === snapped.x && point.y === snapped.y);
  if (!square && approach) {
    const end = previewMyCommittedMove(target);
    if (end?.distanceM >= .5) {
      const distance = (point) => Math.hypot(point.x - end.x, point.y - end.y);
      square = tiles.reduce((best, point) => !best || distance(point) < distance(best) ? point : best, null);
    }
  }
  if (!from || !square) return false;
  app.keyboardMoveDraft = {
    playerId: app.myPlayerId, from, target: { ...levelPoint(tm, square), label: target.label },
    cover: square.cover, scope: tacticalMovementScope(app.state)
  };
  if (!tacticalMoveDraft()) app.keyboardMoveDraft = null;
  refreshTacticalDraft();
  return true;
}

export function cancelTacticalMoveDraft() {
  if (!tacticalMoveDraft()) return false;
  app.keyboardMoveDraft = null;
  refreshTacticalDraft();
  return true;
}

function confirmTacticalMove() {
  const draft = tacticalMoveDraft();
  if (!draft) return false;
  return setMyMoveIntent(draft.target);
}

export function syncTacticalKeyboardUi() {
  const planning = mayPlanMove();
  const walking = exploreBlockReason(app.state, app.myPlayerId) === null;
  const draft = tacticalMoveDraft();
  const cover = draft?.preview.coverNear;
  const coverText = cover === 'full' ? ' · Tam siper yanı' : cover === 'half' ? ' · Yarım siper yanı' : '';
  const hint = draft ? `${Math.round(draft.preview.distanceM)}/${draft.preview.budgetM} m${draft.preview.stairs ? ' · Merdiven' : ''}${coverText}`
    : planning ? 'Hedef karesini seç' : walking ? 'WASD · Yürü' : '';
  for (const id of ['tacticalKeyboardHint', 'tacticalKeyboardHintModal']) {
    const el = $(id);
    if (!el) continue;
    el.textContent = hint;
    el.classList.toggle('hidden', !hint || (id.endsWith('Modal') && app.modalMapMode !== 'tactical'));
  }
  const hasDraft = Boolean(draft);
  for (const id of ['btnConfirmTacticalMove', 'btnConfirmTacticalMoveModal']) {
    $(id)?.classList.toggle('hidden', !hasDraft || (id.endsWith('Modal') && app.modalMapMode !== 'tactical'));
  }
  const tm = app.state?.tacticalMap;
  for (const bar of document.querySelectorAll('[data-tactical-level-bar]')) {
    const visible = Boolean(tm?.roof) && (!bar.closest('#mapModal') || app.modalMapMode === 'tactical');
    bar.classList.toggle('hidden', !visible);
    if (!visible) continue;
    for (const button of bar.querySelectorAll('[data-tactical-level]')) {
      button.setAttribute('aria-pressed', String(Number(button.dataset.tacticalLevel) === viewedTacticalLevel(tm)));
    }
    const stairButton = bar.querySelector('[data-use-tactical-stairs]');
    stairButton?.classList.toggle('hidden', !walking);
    if (stairButton) stairButton.textContent = mapLevel(myPosition(tm)) ? 'Merdivenden in' : 'Çatıya çık';
  }
}

export function settleKeyboardExploreStep(message) {
  if (!pendingStep || pendingStep.requestId !== message.requestId) return;
  const step = pendingStep;
  pendingStep = null;
  clearTimeout(step.timeout);
  step.resolve(message);
}

async function requestExploreStep(target, scope) {
  if (app.role === 'host') {
    const outcome = await hostExploreMove(app.myPlayerId, { ...target, step: scope });
    return { ...outcome, moved: Boolean(outcome.move) };
  }
  if (app.role === 'solo') {
    const moved = exploreMyMove(target);
    return { ok: moved, moved };
  }
  if (app.role !== 'client') return { ok: false, moved: false };
  return new Promise((resolve) => {
    const requestId = ++stepId;
    const fail = () => settleKeyboardExploreStep({ requestId, ok: false, error: 'Host hareketi doğrulamadı.' });
    pendingStep = { requestId, resolve, timeout: setTimeout(fail, 1800) };
    if (!sendToHost({ type: 'explore_move', ...target, requestId, step: scope }, { silent: true })) fail();
  });
}

function visibleTacticalBoard() {
  const game = $('gameScreen');
  if (!game || game.classList.contains('hidden')) return null;
  for (const dialog of document.querySelectorAll('[aria-modal="true"]:not(.hidden), .patch-notes:not(.hidden), #lightbox:not(.hidden)')) {
    if (dialog.id !== 'mapModal' || app.modalMapMode !== 'tactical') return null;
  }
  const modal = $('mapModal');
  const svg = modal && !modal.classList.contains('hidden') ? $('mapModalSvg') : $('tacticalMapSvg');
  return svg?.getClientRects().length ? svg : null;
}

function typingInControl(el) {
  return Boolean(el?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])'));
}

export function bindKeyboardMovement() {
  const held = new Set();
  let scope;
  let stride;
  let frame = 0;
  let pending;
  let usingStairs = false;
  let nextSendAt = 0;
  let phase = 0;

  const stop = () => {
    held.clear();
    stride = null;
    cancelAnimationFrame(frame);
    frame = 0;
    setKeyboardPose(null);
  };

  const eligible = () => !usingStairs && Boolean(visibleTacticalBoard()) &&
    !typingInControl(document.activeElement) && matchesTacticalMovementScope(app.state, scope) &&
    !exploreBlockReason(app.state, app.myPlayerId) && viewedTacticalLevel() === mapLevel(myPosition());

  const directionIn = (svg, keys = held) => {
    const direction = { x: 0, y: 0 };
    for (const key of keys) {
      const [x, y] = DIRECTIONS[key];
      direction.x += x;
      direction.y += y;
    }
    const matrix = tacticalDrawingPlane(svg).getScreenCTM();
    return matrix ? cameraRelativeDirection(matrix, direction) : direction;
  };

  function schedule() {
    if (!frame && !pending && (held.size || stride)) frame = requestAnimationFrame(paint);
  }

  function finishStride(tapKey) {
    const now = performance.now();
    const from = stride?.from ?? myPosition();
    const started = stride?.started ?? now;
    const distance = (now - started) * WALK_SPEED;
    if (!tapKey && distance < 1) {
      stride = null;
      return;
    }
    const direction = stride?.direction ?? directionIn(visibleTacticalBoard(), [tapKey]);
    const budget = exploreRemainingM(app.state, app.myPlayerId);
    // A tap takes one legal step. On release, commit only the distance already covered.
    const target = exploreStepTarget(from, direction, app.state.tacticalMap, budget, Math.max(1.13, distance));
    if (target) stride = { from, target, direction, started };
  }

  async function send(target) {
    nextSendAt = performance.now() + STEP_INTERVAL_MS;
    const outcome = await requestExploreStep(target, scope);
    pending = null;
    setKeyboardPose(null);
    if (!outcome.ok || !outcome.moved) {
      if (outcome.error && held.size) showToast(outcome.error);
      return stop();
    }
    schedule();
  }

  function paint(now) {
    frame = 0;
    if (!eligible()) return stop();
    if (!stride) {
      const from = myPosition();
      const direction = directionIn(visibleTacticalBoard());
      const budget = exploreRemainingM(app.state, app.myPlayerId);
      const target = exploreStepTarget(from, direction, app.state.tacticalMap, budget);
      if (!target) return;
      stride = { from, target, direction, started: now };
    }

    const { from, target, started } = stride;
    const length = Math.hypot(target.x - from.x, target.y - from.y);
    const progress = Math.min(1, Math.max(0, (now - started) * WALK_SPEED / length));
    const position = {
      ...from,
      x: from.x + (target.x - from.x) * progress,
      y: from.y + (target.y - from.y) * progress
    };
    setKeyboardPose({
      id: app.myPlayerId, position, heading: characterHeading(from, target, 0),
      phase: progress < 1 || held.size ? phase + progress * length * 2.58 : null
    });
    if (progress < 1 || now < nextSendAt) return schedule();
    stride = null;
    phase = (phase + length * 2.58) % (Math.PI * 2);
    pending = send(target);
  }

  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey ||
        typingInControl(event.target) || !visibleTacticalBoard()) return;
    if (event.key === 'Enter' && !event.target?.closest?.('button, a') && confirmTacticalMove()) {
      event.preventDefault();
      stop();
      return;
    }
    if (usingStairs || !Object.hasOwn(DIRECTIONS, event.code) || event.repeat) return;
    if (!held.size && !stride && !pending) {
      if (exploreBlockReason(app.state, app.myPlayerId)) return;
      scope = tacticalMovementScope(app.state);
    }
    event.preventDefault();
    if (stride && eligible()) finishStride();
    held.add(event.code);
    schedule();
  });
  document.addEventListener('keyup', (event) => {
    if (!held.delete(event.code)) return;
    if (!pending && eligible()) finishStride(held.size ? undefined : event.code);
    if (!held.size && !stride && !pending) return stop();
    schedule();
  });

  document.addEventListener('focusin', (event) => {
    if (typingInControl(event.target)) stop();
  });
  window.addEventListener('blur', stop);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
  });
  for (const id of ['btnConfirmTacticalMove', 'btnConfirmTacticalMoveModal']) {
    $(id)?.addEventListener('click', () => {
      stop();
      confirmTacticalMove();
    });
  }
  document.addEventListener('click', async (event) => {
    const levelButton = event.target.closest?.('[data-tactical-level]');
    const stairsButton = event.target.closest?.('[data-use-tactical-stairs]');
    const tm = app.state?.tacticalMap;
    if (!tm?.roof || (!levelButton && !stairsButton)) return;
    stop();
    if (levelButton) {
      app.tacticalLevel = Number(levelButton.dataset.tacticalLevel);
      app.selectedTacticalItem = null;
      refreshTacticalDraft();
      return;
    }
    if (usingStairs || exploreBlockReason(app.state, app.myPlayerId)) return;
    const stairScope = tacticalMovementScope(app.state);
    if (pending || performance.now() < nextSendAt) {
      usingStairs = true;
      await pending;
      const delay = nextSendAt - performance.now();
      if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
      usingStairs = false;
    }
    const pos = myPosition();
    if (!pos || !matchesTacticalMovementScope(app.state, stairScope) ||
        exploreBlockReason(app.state, app.myPlayerId)) return;
    app.tacticalLevel = null;
    const target = mapLevel(pos) ? tm.roof.stairs.ground : tm.roof.stairs.landing;
    if (!exploreMyMove({ ...target, label: 'Merdiven' })) showToast('Merdivene bu tur ulaşılamıyor.');
  });
}
