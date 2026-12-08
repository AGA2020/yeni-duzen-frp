// Kroki jetonlarının hareketi (v4.44): yeni durum gelince jetonlar eski yerinden yenisine kayar,
// arkalarında kısa süre silik bir iz kalır. Yalnız tarayıcıda çalışır; köprüye ve protokole dokunmaz.
// Sise giren jeton son görüldüğü yerde solar, sisten çıkan yeni yerinde belirir: gizli rota ele verilmez.
// Duvar/bina arkasına ya da çok uzağa sıçrayan jeton kaymaz, eski yerinde solup yenisinde belirir.
// v4.50: düz çizgi duvardan geçiyorsa jeton köprünün kullandığı yol bulmayla etrafından dolaşarak kayar;
// yol yoksa ya da çok uzunsa yine solup belirir.
import { resolveCommittedMove, segmentWalkable, sightBetween } from './items.js';
import { RAIL_VIEW_BOX, TACTICAL_VIEW_BOX, tacticalDrawingPlane } from './tactical-view.js';
import { modularMapEnabled } from './map-kit.js';
import { animateTacticalCharacters, paintKeyboardCharacter } from './character-animation.js';
import { mapPropsAtLevel } from './map-height.js';
import { updateWorkshopView, workshopViewBox } from './workshop-view.js';

export const MOTION_SPEED_UPS = 55; // kroki birimi / saniye (10 birim ≈ 5 m)
export const MOTION_MIN_MS = 260;
export const MOTION_MAX_MS = 1000;
export const MOTION_JUMP_UNITS = 45; // bundan uzun sıçrama kaydırılmaz
const FADE_MS = 450;
const CONE_FADE_MS = 260;
const TRAIL_MS = 1800;
const EPS = 0.3;
const ROUTE_MAX_UNITS = MOTION_JUMP_UNITS * 1.6; // dolanan yol bundan uzunsa kaydırılmaz

const pathLength = (pts) => pts.slice(1).reduce((sum, q, k) => sum + Math.hypot(q.x - pts[k].x, q.y - pts[k].y), 0);

/** Duvarın etrafından dolaşan kayma yolu ([from, …köşeler, to]); düz gidilebiliyorsa ya da yol yoksa null. */
function detourOf(tm, from, to) {
  const props = mapPropsAtLevel(tm, from.level ?? 0);
  if (!props.length || segmentWalkable(props, from, to)) return null;
  const res = resolveCommittedMove({ from, to, budgetM: 9999, props });
  if (!res || !Array.isArray(res.path) || Math.hypot(res.x - to.x, res.y - to.y) > 1) return null;
  const pts = [from, ...res.path.slice(1, -1), to];
  return pathLength(pts) <= ROUTE_MAX_UNITS ? pts : null;
}

/** Mesafeye göre kayma süresi: kısa adım hızlı, uzun yürüyüş en fazla ~1 sn. */
export function slideDurationMs(dist) {
  const ms = (Math.max(0, Number(dist) || 0) / MOTION_SPEED_UPS) * 1000;
  return Math.round(Math.max(MOTION_MIN_MS, Math.min(MOTION_MAX_MS, ms)));
}

/**
 * prev / next: Map(id → {x, y}) — jetonun önceki (görünen) ve yeni çizilen yeri.
 * Kayacakları, belirecekleri ve solacakları döndürür. Kaymayan sıçrama hem `fadeOut` hem `fadeIn` olur.
 */
export function planTokenMotion(prev, next, tm) {
  const slides = [];
  const fadeIn = [];
  const fadeOut = [];
  for (const [id, to] of next) {
    const from = prev.get(id);
    if (!from) {
      fadeIn.push(id);
      continue;
    }
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    if (dist < EPS) continue;
    const path = dist <= MOTION_JUMP_UNITS ? detourOf(tm, from, to) : null;
    if (path) {
      const len = pathLength(path);
      slides.push({ id, from, to, dist: len, path, ms: slideDurationMs(len) });
      continue;
    }
    if (dist > MOTION_JUMP_UNITS || sightBetween(tm, from, to)?.block === 'full') {
      fadeOut.push(id);
      fadeIn.push(id);
      continue;
    }
    slides.push({ id, from, to, dist, ms: slideDurationMs(dist) });
  }
  for (const id of prev.keys()) if (!next.has(id)) fadeOut.push(id);
  return { slides, fadeIn, fadeOut };
}

// ================= DOM =================
const runs = new WeakMap();
let keyboardPose = null;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < EPS;

function reducedMotion() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function runOf(svg) {
  let run = runs.get(svg);
  if (!run) {
    run = { key: undefined, last: new Map(), anims: new Map(), overlays: [], raf: 0 };
    runs.set(svg, run);
  }
  return run;
}

function tokenEls(svg) {
  const out = new Map();
  svg.querySelectorAll('g.tac-token[data-tac-id]').forEach((g) => out.set(g.getAttribute('data-tac-id'), g));
  return out;
}

// Keep the local drawing between verified coordinates without changing game state.
function paintKeyboardPose(svg, run, pose, clear = false) {
  const { id, position, heading, phase } = pose;
  const anchor = run.last.get(id);
  const actor = run.els?.get(id);
  if (!actor || !anchor || (anchor.level != null && anchor.level !== position.level)) return;
  run.anims.delete(id);
  if (run.keyboardActor !== actor) {
    run.keyboardActor = actor;
    run.keyboardLabels = [...svg.querySelectorAll('[data-label-of]')].filter((label) => label.dataset.labelOf === id);
  }
  const dx = position.x - anchor.x;
  const dy = position.y - anchor.y;
  for (const node of [actor, ...run.keyboardLabels]) {
    if (clear) node.removeAttribute('transform');
    else node.setAttribute('transform', `translate(${dx.toFixed(3)} ${dy.toFixed(3)})`);
  }
  paintKeyboardCharacter(svg, id, heading, clear ? null : phase, clear ? undefined : position);
}

export function setKeyboardPose(pose) {
  const previous = keyboardPose;
  keyboardPose = pose;
  if (!previous && !pose) return;
  for (const id of ['tacticalMapSvg', 'mapModalSvg']) {
    const svg = document.getElementById(id);
    const run = svg && runs.get(svg);
    if (run) paintKeyboardPose(svg, run, pose ?? previous, !pose);
  }
}

function posOf(g) {
  const x = Number(g.getAttribute('data-tac-x'));
  const y = Number(g.getAttribute('data-tac-y'));
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

function slidePos(an, t) {
  const p = ease(clamp01((t - an.start) / an.ms));
  if (!an.path) return { x: an.from.x + (an.to.x - an.from.x) * p, y: an.from.y + (an.to.y - an.from.y) * p };
  return pointAlong(an.path, p);
}

/** Kırık yolun p (0–1) oranındaki noktası (uzunluğa göre). */
export function pointAlong(pts, p) {
  let left = pathLength(pts) * clamp01(p);
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1];
    const b = pts[k];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= seg || k === pts.length - 1) {
      const f = seg ? Math.min(1, left / seg) : 1;
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    }
    left -= seg;
  }
  return { ...pts[pts.length - 1] };
}

function baseOpacity(g) {
  const v = Number(g.getAttribute('opacity'));
  return Number.isFinite(v) ? v : 1;
}

/** Bu SVG'nin hafızasını unutur: sıradaki çizim hiçbir şeyi oynatmaz (ör. kroki penceresi yeniden açılınca). */
export function resetTokenMotion(svg) {
  const run = svg && runs.get(svg);
  if (!run) return;
  run.key = undefined;
  run.last = new Map();
  run.anims.clear();
  run.overlays = [];
}

function addOverlay(svg, run, node, start, ms, from) {
  node.setAttribute('pointer-events', 'none');
  run.overlays.push({ node, start, ms, from });
}

function mountOverlays(svg, run) {
  const plane = tacticalDrawingPlane(svg);
  const anchor = plane.querySelector('g.tac-token');
  for (const o of run.overlays) {
    if (anchor) anchor.parentNode.insertBefore(o.node, anchor);
    else plane.appendChild(o.node);
  }
}

function trailNode(svg, pts) {
  const line = svg.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'polyline');
  line.setAttribute('class', 'tac-move-trail');
  line.setAttribute('points', pts.map((q) => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(' '));
  line.setAttribute('fill', 'none');
  line.setAttribute('stroke-linejoin', 'round');
  line.setAttribute('stroke', '#e2e8f0');
  line.setAttribute('stroke-width', '0.55');
  line.setAttribute('stroke-linecap', 'round');
  line.setAttribute('stroke-dasharray', '1.2 0.9');
  return line;
}

function ghostNode(g) {
  const ghost = g.cloneNode(true);
  ghost.removeAttribute('data-tac-id');
  ghost.removeAttribute('data-tac-label');
  ghost.setAttribute('class', 'tac-token-ghost');
  ghost.style.removeProperty('opacity');
  return ghost;
}

/**
 * Krokinin içeriğini yazar ve jeton hareketlerini canlandırır.
 * key: sahne kimliği (başlık + çizim türü); değişince ya da ilk çizimde hiçbir şey oynatılmaz.
 */
export function paintTacticalSvg(svg, html, tm, key) {
  if (!svg) return;
  const run = runOf(svg);
  const t = now();
  const previousPlane = tacticalDrawingPlane(svg);
  const wasInclined = previousPlane !== svg;
  const previousLevel = previousPlane.getAttribute('data-view-level');
  const oldEls = tokenEls(svg);
  // Başkası (dünya/yerel harita) bu SVG'yi boyadıysa hafıza bayattır
  const stale = run.last.size > 0 && oldEls.size === 0;
  const visual = new Map();
  for (const [id, pos] of run.last) {
    const an = run.anims.get(id);
    visual.set(id, an?.kind === 'slide' ? slidePos(an, t) : pos);
  }
  svg.innerHTML = html;
  const plane = tacticalDrawingPlane(svg);
  const isInclined = plane !== svg;
  const level = Number(plane.getAttribute('data-view-level'));
  svg.setAttribute('viewBox', tm?.roof ? workshopViewBox(svg, tm.roof, level, key) : isInclined ? RAIL_VIEW_BOX : TACTICAL_VIEW_BOX);
  svg.classList.toggle('tac-rail-view', isInclined && !tm?.roof);
  svg.classList.toggle('tac-kit-view', modularMapEnabled(tm));
  animateTacticalCharacters(svg, tm, key, keyboardPose?.id);
  const els = tokenEls(svg);
  const next = new Map();
  for (const [id, g] of els) {
    const p = posOf(g);
    if (p && tm?.roof) p.level = level;
    if (p) next.set(id, p);
  }
  const changedView = wasInclined !== isInclined || previousLevel !== plane.getAttribute('data-view-level');
  const animate = key != null && key === run.key && !stale && !changedView && !reducedMotion();
  run.key = key;
  run.last = next;
  run.els = els;
  if (keyboardPose) paintKeyboardPose(svg, run, keyboardPose);
  updateWorkshopView(svg, tm, level, key);
  if (!animate) {
    run.anims.clear();
    run.overlays = [];
    return;
  }
  run.overlays = run.overlays.filter((o) => t - o.start < o.ms);

  const plan = planTokenMotion(visual, next, tm);
  const sliding = new Set();
  for (const s of plan.slides) {
    if (s.id === keyboardPose?.id) continue;
    sliding.add(s.id);
    const prevAn = run.anims.get(s.id);
    if (prevAn?.kind === 'slide' && near(prevAn.to, s.to)) continue; // aynı hedefe süren kayma: devam
    run.anims.set(s.id, { kind: 'slide', from: s.from, to: s.to, path: s.path || null, start: t, ms: s.ms });
    addOverlay(svg, run, trailNode(svg, s.path || [s.from, s.to]), t, s.ms + TRAIL_MS, 0.5);
  }
  const fadingIn = new Set(plan.fadeIn);
  for (const id of plan.fadeIn) run.anims.set(id, { kind: 'in', start: t, ms: FADE_MS });
  for (const id of plan.fadeOut) {
    const g = oldEls.get(id);
    if (g) addOverlay(svg, run, ghostNode(g), t, FADE_MS, baseOpacity(g) * Number(g.style.opacity || 1));
  }
  for (const [id, an] of run.anims) {
    if (!next.has(id)) run.anims.delete(id);
    else if (an.kind === 'slide' && !sliding.has(id)) run.anims.delete(id);
    else if (an.kind === 'in' && !fadingIn.has(id) && t - an.start >= an.ms) run.anims.delete(id);
  }
  mountOverlays(svg, run);
  for (const [id, an] of run.anims) {
    an.el = els.get(id);
    an.cones = [...svg.querySelectorAll('[data-cone-of]')].filter((c) => c.getAttribute('data-cone-of') === id);
    // v4.73: ad etiketi ayrı katmanda; jetonla birlikte kayar / belirir
    an.labels = [...svg.querySelectorAll('[data-label-of]')].filter((l) => l.getAttribute('data-label-of') === id);
  }
  frame(svg, run);
}

function frame(svg, run) {
  const t = now();
  for (const [id, an] of run.anims) {
    const g = an.el;
    if (an.kind === 'slide') {
      const p = slidePos(an, t);
      const dx = p.x - an.to.x;
      const dy = p.y - an.to.y;
      const moving = t - an.start < an.ms;
      for (const el of [g, ...(an.labels || [])]) {
        if (!el) continue;
        if (moving) el.setAttribute('transform', `translate(${dx.toFixed(2)} ${dy.toFixed(2)})`);
        else el.removeAttribute('transform');
      }
      // Görüş konisi jetonla kaymaz: kayma bitene kadar gizli, sonra belirir
      const coneP = clamp01((t - an.start - an.ms) / CONE_FADE_MS);
      for (const c of an.cones || []) {
        if (coneP >= 1) c.style.removeProperty('opacity');
        else c.style.opacity = String(coneP);
      }
      if (t - an.start >= an.ms + CONE_FADE_MS) run.anims.delete(id);
    } else {
      const p = clamp01((t - an.start) / an.ms);
      // gizli (üstüne gelince açılan) etikete satır içi opaklık yazılmaz: CSS gizliliğini ezerdi
      for (const el of [g, ...(an.labels || []).filter((l) => !l.classList?.contains('pill-hover-only'))]) {
        if (!el) continue;
        if (p >= 1) el.style.removeProperty('opacity');
        else el.style.opacity = String(baseOpacity(el) * p);
      }
      if (p >= 1) run.anims.delete(id);
    }
  }
  run.overlays = run.overlays.filter((o) => {
    const age = t - o.start;
    if (age >= o.ms) {
      o.node.remove();
      return false;
    }
    if (o.node.tagName.toLowerCase() === 'polyline') {
      // İz: kayma sürerken sabit, sonra yavaşça söner
      const fade = clamp01((age - (o.ms - TRAIL_MS)) / TRAIL_MS);
      o.node.setAttribute('opacity', (o.from * (1 - fade)).toFixed(3));
    } else {
      o.node.setAttribute('opacity', (o.from * (1 - age / o.ms)).toFixed(3));
    }
    return true;
  });
  if (run.raf) cancelAnimationFrame(run.raf);
  run.raf = 0;
  if (run.anims.size || run.overlays.length) run.raf = requestAnimationFrame(() => frame(svg, run));
}
