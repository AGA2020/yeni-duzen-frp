import { workshopCharacterPoses } from './character-animation.js';
import { elevatedViewBox } from './elevated-map.js';
import { buildWorkshopScene, followWorkshopGround, workshopActors, workshopRoofBox, workshopWallBlocks } from './workshop-scene.js';
import { createWorkshopGl, loadWorkshopModels } from './workshop-gl.js';

const views = new WeakMap();
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function setLive(view, live) {
  view.canvas.hidden = !live;
  view.svg.classList.toggle('tac-live-3d', live);
  if (!live && view.roof) view.svg.setAttribute('viewBox', elevatedViewBox(view.roof, view.level));
}

function start(view) {
  if (view.frame || !view.render || !view.scene || !view.inViewport || document.hidden) return;
  if (view.timer) {
    clearTimeout(view.timer);
    view.timer = 0;
  }
  view.scheduledAt = performance.now();
  view.frame = requestAnimationFrame((time) => draw(view, time));
}

function scheduleNext(view, delay) {
  if (!view.render || !view.scene || !view.inViewport || document.hidden) return;
  if (delay <= 16) {
    start(view);
    return;
  }
  if (view.timer) clearTimeout(view.timer);
  view.timer = setTimeout(() => {
    view.timer = 0;
    start(view);
  }, delay);
}

function canvasSize(view) {
  const rect = view.svg.getBoundingClientRect();
  if (!rect.width || !rect.height) return false;
  const parent = view.svg.parentElement;
  const container = parent.getBoundingClientRect();
  const left = rect.left - container.left - parent.clientLeft;
  const top = rect.top - container.top - parent.clientTop;
  const metrics = [left, top, rect.width, rect.height].join(',');
  if (view.metrics !== metrics) {
    view.metrics = metrics;
    const style = view.canvas.style;
    Object.assign(style, { left: `${left}px`, top: `${top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
  }
  const density = Math.min(1.65, devicePixelRatio || 1);
  const width = Math.max(1, Math.round(rect.width * density));
  const height = Math.max(1, Math.round(rect.height * density));
  if (view.canvas.width !== width) view.canvas.width = width;
  if (view.canvas.height !== height) view.canvas.height = height;
  return true;
}

function draw(view, time) {
  view.frame = 0;
  if (!view.scene || !view.render || !view.inViewport || document.hidden) return;
  const { opaque, walls, lights } = view.scene;
  const poses = workshopCharacterPoses(view.svg);
  const moving = poses.some(actor => ['walk', 'climb'].includes(actor.action));
  const refresh = view.drawnScene !== view.scene;
  const lag = view.scheduledAt ? Math.max(0, performance.now() - view.scheduledAt) : 16;
  view.frameLag = view.frameLag == null ? lag : view.frameLag * .6 + lag * .4;
  if (!refresh && time - view.lastDraw < (moving ? 29 : 47)) {
    scheduleNext(view, moving ? 29 : 47);
    return;
  }
  if (!canvasSize(view)) return;
  const elapsed = view.lastDraw ? Math.max(16, time - view.lastDraw) : 47;
  view.drawnScene = view.scene;
  view.lastDraw = time;
  const focus = poses.find(actor => actor.isMe)?.position;
  const reduce = reducedMotion();
  if (!view.level) view.groundBox = followWorkshopGround(view.roof, focus, view.groundBox);
  const targetBox = view.level ? view.roofBox : view.groundBox;
  const camera = view.box;
  const blend = reduce ? 1 : Math.min(1, 1 - Math.exp(-elapsed / 120));
  const settled = !camera || targetBox.every((value, i) => Math.abs(camera[i] - value) < .05);
  const nextBox = settled || reduce ? targetBox : camera.map((value, i) => value + (targetBox[i] - value) * blend);
  view.box = targetBox.every((value, i) => Math.abs(nextBox[i] - value) < .05) ? targetBox : nextBox;
  const cameraActive = view.box !== targetBox;
  const serialized = view.box.join(' ');
  if (view.svg.getAttribute('viewBox') !== serialized) view.svg.setAttribute('viewBox', serialized);
  const { x, y, width, height } = view.svg.viewBox.baseVal;
  const actors = workshopActors(poses);
  const solid = [...opaque, ...actors.opaque];
  const blended = [...actors.translucent];
  let cutaways = 0;
  let wallActive = false;
  const wallBlend = reduce ? 1 : Math.min(1, 1 - Math.exp(-elapsed / 110));
  for (const wall of walls) {
    const target = workshopWallBlocks(wall.bounds, focus) ? .16 : 1;
    const prev = wall.opacity ?? 1;
    wall.opacity = Math.abs(target - prev) < .02 ? target : prev + (target - prev) * wallBlend;
    if (wall.opacity !== target) wallActive = true;
    if (wall.opacity > .99) solid.push(...wall.meshes);
    else {
      cutaways++;
      for (const model of wall.meshes) blended.push({ ...model, opacity: wall.opacity });
    }
  }
  const active = moving || cameraActive || wallActive;
  const renderStart = performance.now();
  view.render([x, y, width, height], solid, blended, reduce ? 0 : time, lights, refresh || cutaways !== view.cutaways, moving || wallActive);
  const renderMs = performance.now() - renderStart;
  view.frameLag = Math.max(view.frameLag, renderMs);
  if (view.cutaways !== cutaways) {
    view.cutaways = cutaways;
    view.canvas.dataset.cutaways = String(cutaways);
  }
  if (view.canvas.hidden) setLive(view, true);
  if (reduce && !active) return;
  const delay = active
    ? Math.min(120, Math.max(29, Math.round(view.frameLag * .5)))
    : Math.min(900, Math.max(110, Math.round(view.frameLag * 2.5)));
  scheduleNext(view, delay);
}

function initRenderer(view) {
  if (view.loading || view.render || view.unsupported) return;
  view.loading = true;
  loadWorkshopModels().then((pack) => {
    view.render = createWorkshopGl(view.canvas, pack);
    view.unsupported = !view.render;
    start(view);
  }).catch((error) => {
    console.debug('Atölye 3B görünümü yüklenemedi.', error);
    setLive(view, false);
  }).finally(() => { view.loading = false; });
}

function createView(svg) {
  const canvas = svg.ownerDocument.createElement('canvas');
  canvas.className = 'tac-workshop-canvas';
  canvas.hidden = true;
  canvas.setAttribute('aria-hidden', 'true');
  svg.before(canvas);
  const view = { canvas, svg, inViewport: true };
  const visible = new IntersectionObserver(([entry]) => {
    view.inViewport = entry.isIntersecting;
    start(view);
  });
  visible.observe(svg);
  svg.ownerDocument.addEventListener('visibilitychange', () => start(view));
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    view.render = null;
    setLive(view, false);
  });
  canvas.addEventListener('webglcontextrestored', () => initRenderer(view));
  return view;
}

export function workshopViewBox(svg, roof, level, key) {
  const view = views.get(svg);
  return view?.key === key && view.box && !view.canvas.hidden
    ? view.box.join(' ') : elevatedViewBox(roof, level);
}

export function updateWorkshopView(svg, tm, level, key) {
  if (!tm?.roof) {
    hideWorkshopView(svg);
    return;
  }
  let view = views.get(svg);
  if (!view) {
    view = createView(svg);
    views.set(svg, view);
  }
  const roofKey = JSON.stringify(tm.roof);
  if (view.key !== key || view.roofKey !== roofKey) {
    view.groundBox = null;
    view.box = null;
    view.roofBox = workshopRoofBox(tm.roof);
  }
  view.roofKey = roofKey;
  view.key = key;
  view.roof = tm.roof;
  view.level = level;
  // The bridge can resend a new state after every step. Reuse unchanged scene geometry.
  const sceneKey = JSON.stringify([level, tm.roof, tm.props]);
  if (sceneKey !== view.sceneKey) {
    view.scene = buildWorkshopScene(tm, level);
    view.sceneKey = sceneKey;
  }
  initRenderer(view);
  start(view);
}

export function hideWorkshopView(svg) {
  const view = svg && views.get(svg);
  if (!view) return;
  cancelAnimationFrame(view.frame);
  view.frame = 0;
  if (view.timer) {
    clearTimeout(view.timer);
    view.timer = 0;
  }
  view.scene = null;
  view.sceneKey = null;
  view.roof = null;
  view.groundBox = null;
  view.box = null;
  view.roofKey = null;
  setLive(view, false);
}

