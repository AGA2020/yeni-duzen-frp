import { characterHeading, characterModelMesh, sampleModelTravel } from './character-model.js';
import { ELEVATED_FLOOR_HEIGHT, projectElevatedPosition } from './elevated-map.js';
import { mapLevel } from './map-height.js';
import { resolveTacticalMove } from './level-movement.js';

const runs = new WeakMap();
const ns = 'http://www.w3.org/2000/svg';
const ease = (p) => p * p * (3 - 2 * p);
const close = (a, b) => a && b && mapLevel(a) === mapLevel(b) && Math.hypot(a.x - b.x, a.y - b.y) < .24;

function modelNodes(svg, tm) {
  const positions = new Map((tm.tokens || []).filter(Boolean).map((token) => [token.id, { ...token }]));
  const models = new Map();
  for (const actor of svg.querySelectorAll('.tac-token[data-tac-id]')) {
    const rig = actor.querySelector('.tac-character');
    if (!rig) continue;
    const id = actor.dataset.tacId;
    const position = positions.get(id) || { x: Number(actor.dataset.tacX), y: Number(actor.dataset.tacY) };
    models.set(id, {
      position,
      isMe: rig.dataset.modelSelf === 'true',
      opacity: Number(actor.getAttribute('opacity')) || 1,
      heading: Number(rig.dataset.modelHeading),
      stance: Number(rig.dataset.modelStance),
      asset: rig.dataset.modelAsset,
      scale: Number(rig.dataset.modelScale),
      mesh: rig.querySelector('.tac-character-mesh'),
      rig
    });
  }
  return { models, positions };
}

function visualPose(model, { heading, phase = 0, action = 'idle', stance = model.stance, position = model.position }) {
  const height = position.height ?? mapLevel(position) * ELEVATED_FLOOR_HEIGHT;
  const name = action === 'idle' && stance >= .35 ? 'crouch' : action;
  return { asset: model.asset, isMe: model.isMe, opacity: model.opacity, position: {...position, height}, heading, phase, action: name };
}

function setPose(model, { heading, phase = 0, action = 'idle', stance = model.stance, position = model.position }) {
  model.visual = visualPose(model, { heading, phase, action, stance, position });
  const markup = characterModelMesh({ asset: model.asset, scale: model.scale, heading, phase, action, stance });
  if (model.markup !== markup) {
    model.mesh.innerHTML = markup;
    model.markup = markup;
  }
  model.rig.dataset.modelPose = action === 'idle' && stance >= .35 ? 'crouch' : action;
  model.rig.dataset.modelFacing = heading.toFixed(1);
}

function stairOverlay(svg, model) {
  const group = svg.ownerDocument.createElementNS(ns, 'g');
  const mesh = svg.ownerDocument.createElementNS(ns, 'g');
  group.setAttribute('class', 'tac-character-travel');
  group.setAttribute('pointer-events', 'none');
  group.append(mesh);
  svg.append(group);
  return { group, mesh, rig: group, asset: model.asset, scale: model.scale, stance: 0 };
}

function animationOf(tm, position, model, previousModel, previousPosition, at) {
  if (!previousPosition) return null;
  const { modelStairPath } = position;
  if (Array.isArray(modelStairPath) && close(modelStairPath[0], previousPosition) && close(modelStairPath.at(-1), position)
      && mapLevel(previousPosition) !== mapLevel(position)) {
    return { at, duration: 1250, path: modelStairPath, stairs: true, oldStance: 0, heading: previousModel?.heading ?? model.heading };
  }
  if (!previousModel || mapLevel(previousPosition) !== mapLevel(position)) return null;
  if (!close(position, previousPosition) && Math.hypot(position.x - previousPosition.x, position.y - previousPosition.y) <= 45) {
    const move = resolveTacticalMove({ tm, from: previousPosition, to: position, budgetM: 99 });
    if (move && close(move, position)) {
      const duration = Math.min(1000, Math.max(260, move.distanceM * 1000 / 27.5));
      return { at, duration, path: move.path || [previousPosition, position], oldStance: previousModel.stance, heading: previousModel.heading };
    }
  }
  if (model.stance !== previousModel.stance) return { at, duration: 240, oldStance: previousModel.stance, heading: model.heading };
  return null;
}

/** Render geometry is transient. The bridge still determines the location and cover of each actor. */
export function animateTacticalCharacters(svg, tm, key, keyboardActorId) {
  const previous = runs.get(svg);
  if (previous?.frame) cancelAnimationFrame(previous.frame);
  if (!tm?.roof || key == null) {
    runs.delete(svg);
    return;
  }
  const { models, positions } = modelNodes(svg, tm);
  const matching = previous?.key === key;
  const rest = matching ? previous.rest : new Map();
  const active = new Map();
  const at = performance.now();
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  for (const id of rest.keys()) if (!positions.has(id) && !models.has(id)) rest.delete(id);
  for (const [id, model] of models) {
    const last = matching ? previous.models.get(id) : null;
    const oldPosition = matching ? previous.positions.get(id) ?? last?.position : null;
    const existing = matching && previous.active.get(id);
    const current = id !== keyboardActorId && !reduce && ((existing && close(existing.end, model.position) && (existing.elapsed || 0) < existing.duration)
      ? { ...existing, lastT: at } : animationOf(tm, model.position, model, last, oldPosition, at));
    if (current) {
      if (current.path) {
        const lastStep = current.path.at(-2);
        const heading = characterHeading(lastStep, model.position, current.heading);
        rest.set(id, { heading, source: model.heading });
      }
      active.set(id, { ...current, end: model.position, overlay: current.stairs ? stairOverlay(svg, model) : null });
    }
    const facing = rest.get(id);
    if (facing && facing.source === model.heading) {
      model.heading = facing.heading;
    } else if (facing) rest.delete(id);
    if (!current) setPose(model, { heading: model.heading });
  }

  const run = { key, models, positions, active, rest, frame: 0 };
  runs.set(svg, run);
  const labels = [...svg.querySelectorAll('[data-label-of]')];
  function paint(t) {
    for (const [id, animation] of active) {
      const model = models.get(id);
      const step = animation.lastT == null ? 0 : Math.min(140, Math.max(0, t - animation.lastT));
      animation.elapsed = (animation.elapsed || 0) + step;
      animation.lastT = t;
      const p = Math.max(0, Math.min(1, animation.elapsed / animation.duration));
      const actorLabels = labels.filter((label) => label.getAttribute('data-label-of') === id);
      if (p >= 1) {
        animation.overlay?.group.remove();
        model.rig.style.removeProperty('visibility');
        for (const label of actorLabels) label.style.removeProperty('visibility');
        setPose(model, { heading: model.heading });
        active.delete(id);
        continue;
      }
      const walkProgress = p < .5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2;
      const sample = animation.path ? sampleModelTravel(animation.path, animation.stairs ? ease(p) : walkProgress, animation.heading) : null;
      const stance = sample ? model.stance * Math.max(0, (p - .76) / .24)
        : animation.oldStance + (model.stance - animation.oldStance) * ease(p);
      if (animation.overlay && sample) {
        model.rig.style.visibility = 'hidden';
        for (const label of actorLabels) label.style.visibility = 'hidden';
        const pos = projectElevatedPosition(sample, sample.height);
        animation.overlay.group.setAttribute('transform', `translate(${pos.x.toFixed(2)} ${pos.y.toFixed(2)})`);
        setPose(animation.overlay, { ...sample, position: sample, stance });
        model.visual = visualPose(model, { ...sample, position: sample, stance });
      } else setPose(model, { heading: animation.heading, ...sample, position: sample ?? model.position, stance });
    }
    run.frame = active.size ? requestAnimationFrame(paint) : 0;
  }
  if (active.size) paint(at);
}

export function paintKeyboardCharacter(svg, id, heading, phase, position) {
  const run = runs.get(svg);
  const model = run?.models.get(id);
  if (!model) return;
  const interrupted = run.active.get(id)?.overlay;
  if (interrupted) {
    interrupted.group.remove();
    model.rig.style.removeProperty('visibility');
    for (const label of svg.querySelectorAll('[data-label-of]')) {
      if (label.dataset.labelOf === id) label.style.removeProperty('visibility');
    }
  }
  run.active.delete(id);
  run.rest.set(id, { heading, source: model.heading });
  setPose(model, { heading, phase: phase ?? 0, action: phase == null ? 'idle' : 'walk', position });
}

export function workshopCharacterPoses(svg) {
  const run = runs.get(svg);
  return run ? Array.from(run.models.values(), model => model.visual).filter(Boolean) : [];
}
