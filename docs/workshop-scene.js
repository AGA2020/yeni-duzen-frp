import { ELEVATED_FLOOR_HEIGHT, elevatedViewBox, projectElevatedPosition } from './elevated-map.js';
import { mapPropsAtLevel } from './map-height.js';
import { mapKitPiece } from './map-kit.js';
import { brickWall, rollingDoor, yardBox, yardMaterial, yardPropMeshes, yardStairTrim } from './workshop-yard.js';

const toRadians = Math.PI / 180;
const neutral = [.70, .70, .65];
const charcoal = [.29, .34, .35];
const metal = [.36, .42, .43];
const floorHeight = ELEVATED_FLOOR_HEIGHT;
const eye = [.14, .5814, .88];

function extent(center, w, h) {
  return [center.x - w / 2, center.y - h / 2, center.x + w / 2, center.y + h / 2];
}

function subtract([x0, y0, x1, y1], [left, top, right, bottom]) {
  if (left >= x1 || right <= x0 || top >= y1 || bottom <= y0) return [[x0, y0, x1, y1]];
  const u = Math.max(x0, left), v = Math.min(x1, right);
  return [[x0, y0, u, y1], [v, y0, x1, y1], [u, y0, v, Math.max(y0, top)], [u, Math.min(y1, bottom), v, y1]]
    .filter(([a, b, c, d]) => c - a > .06 && d - b > .06);
}

function floorParts(bounds, base, thickness, tint, surface, opening, material) {
  return (opening ? subtract(bounds, opening) : [bounds]).map(([x0, y0, x1, y1]) =>
    yardMaterial(yardBox((x0 + x1) / 2, (y0 + y1) / 2, base, x1 - x0, y1 - y0, thickness, tint, surface), material, .125));
}

function wall(x, y, base, width, depth, height, rotate = false, industrial = false) {
  const yaw = rotate ? Math.PI / 2 : 0;
  const trim = {
    model: 'wall', at: [x, base, y], size: [width, height, depth],
    tint: [.82, .87, .91], surface: 5, yaw
  };
  const meshes = industrial ? brickWall(x, y, base, width, depth, height, yaw)
    : [{...yardBox(x, y, base, width, depth * .91, height * .991, [.46, .52, .50]), yaw}, trim];
  return {
    bounds: [extent({x, y}, rotate ? depth : width, rotate ? width : depth), base, base + height],
    meshes
  };
}

function door(prop, level, width, depth, yaw) {
  const base = level * floorHeight;
  const height = level ? 3.6 : 7.0;
  const d = prop.open ? width * .67 : width;
  const turn = prop.open ? yaw - Math.PI / 2 : yaw;
  const hingeX = prop.x - Math.cos(yaw) * width * .45;
  const hingeY = prop.y + Math.sin(yaw) * width * .45;
  const x = prop.open ? hingeX + Math.cos(turn) * d / 2 : prop.x;
  const y = prop.open ? hingeY - Math.sin(turn) * d / 2 : prop.y;
  const leaf = { model: 'door', at: [x, base, y], size: [d, height, depth], yaw: turn, tint: [.82, .76, .66] };
  return {
    meshes: [leaf],
    bounds: prop.open ? null : [extent(prop, prop.w, prop.h), base, base + height]
  };
}

function stairs(roof) {
  const { ground, landing } = roof.stairs;
  return {
    model: 'stairs',
    at: [(ground.x + landing.x) / 2, 0, (ground.y + landing.y) / 2],
    size: [Math.max(.1, Math.hypot(landing.x - ground.x, landing.y - ground.y)), floorHeight, 3.8],
    yaw: -Math.atan2(landing.y - ground.y, landing.x - ground.x),
    tint: [.84, .87, .86], surface: 5
  };
}

export function buildWorkshopScene(tm, level) {
  const { roof } = tm;
  const [left, top, right, bottom] = extent(roof, roof.w, roof.h);
  const baseProps = mapPropsAtLevel(tm, 0);
  const entrance = baseProps.find(prop => prop.kitPiece === 'loading_door');
  const streetLight = baseProps.find(prop => prop.kitPiece === 'street_lamp');
  const industrial = Boolean(entrance);
  const lights = {
    entry: entrance ? [entrance.x, 4.6, entrance.y + 1.3] : [-100, -100, -100],
    yard: streetLight ? [streetLight.x, 6.4, streetLight.y + 1.9] : [-100, -100, -100]
  };
  const opaque = [
    yardMaterial(yardBox(50, 33, -.63, 182, 141, .30, [.34, .42, .44]), 'asphalt', .023),
    yardMaterial(yardBox(50, 32, -.32, 101, 65.5, .06, [.49, .53, .52]), 'concrete', .061),
    yardMaterial(yardBox(roof.x, roof.y, -.27, roof.w, roof.h, .29, [.75, .71, .64]), 'concrete', .121),
    stairs(roof)
  ];
  const walls = [];
  const { ground, landing } = roof.stairs;
  const span = Math.hypot(landing.x - ground.x, landing.y - ground.y) || 1;
  const marginX = Math.abs(landing.y - ground.y) / span * 1.97 + .15;
  const marginY = Math.abs(landing.x - ground.x) / span * 1.97 + .15;
  const opening = [Math.min(ground.x, landing.x) - marginX, Math.min(ground.y, landing.y) - marginY,
    Math.max(ground.x, landing.x) + marginX, Math.max(ground.y, landing.y) + marginY];
  if (industrial) opaque.push(...yardStairTrim(ground, landing, floorHeight));

  if (level) opaque.push(...floorParts([left, top, right, bottom], floorHeight - .90, .90, [.72, .80, .80], 0, opening, 'roof'));
  if (level && !industrial) {
    for (const offset of [-1, 1]) {
      const y = roof.y + offset * (roof.h / 2 - .60);
      for (let x = left + 3; x < right; x += 6) {
        const width = Math.min(6, right - x + 3);
        if (width > 1) walls.push(wall(x - (6 - width) / 2, y, .05, width, .95, floorHeight - .65));
      }
    }
    const east = right - .6;
    for (let y = top + 3; y < bottom; y += 6) {
      const width = Math.min(6, bottom - y + 3);
      if (width > 1) walls.push(wall(east, y - (6 - width) / 2, .05, width, .90, floorHeight - .65, true));
    }
  }

  for (const floor of level ? [0, 1] : [0]) {
    for (const prop of mapPropsAtLevel(tm, floor)) {
      const piece = mapKitPiece(prop.kitPiece);
      const angle = prop.rotation || (prop.kind === 'door' && prop.h > prop.w ? 90 : 0);
      const rotate = angle % 180 !== 0;
      const width = rotate ? prop.h : prop.w;
      const depth = rotate ? prop.w : prop.h;
      const yaw = -angle * toRadians;
      const base = floor * floorHeight;
      if (!Number.isFinite(width) || !Number.isFinite(depth) || width <= 0 || depth <= 0) continue;
      const yardParts = yardPropMeshes(prop, width, depth, base, yaw);
      if (yardParts) {
        opaque.push(...yardParts);
        continue;
      }

      switch (prop.kind) {
        case 'floor': {
          const surface = prop.kitPiece === 'floor_metal' ? 2 : 1;
          const tint = surface === 2 ? [.43, .51, .52] : [.40, .44, .44];
          opaque.push(...floorParts(extent(prop, prop.w - .10, prop.h - .10), base - .13, .20,
            floor && industrial ? [.91, .96, .93] : tint, industrial ? 0 : surface, floor ? opening : null, floor ? 'roof' : 'concrete'));
          break;
        }
        case 'door':
          walls.push(prop.kitPiece === 'loading_door' ? {
            meshes: rollingDoor(prop, width, base, yaw),
            bounds: prop.open ? null : [extent(prop, prop.w, prop.h), base, base + 7.35]
          } : door(prop, floor, width, Math.max(.3, depth * .40), yaw));
          break;
        case 'wall':
          if (floor || !level || industrial) {
            const height = floor ? 1.83 : industrial ? floorHeight - .72 : 7;
            walls.push(wall(prop.x, prop.y, base, width, Math.min(1.4, depth), height, rotate, industrial));
          }
          break;
        case 'cover': {
          if (piece && prop.kitPiece === 'concrete_block' && floor) {
            opaque.push(yardBox(prop.x, prop.y, base, prop.w, prop.h, 1.3, charcoal, 2));
            opaque.push({ model: 'vent', at: [prop.x, base + 1.27, prop.y], size: [width, .24, depth], yaw, tint: neutral });
          } else {
            const crate = prop.cover === 'half' || prop.kitPiece === 'supply_crate';
            opaque.push({
              model: crate ? 'crate' : 'barrier', at: [prop.x, base, prop.y],
              size: [width * .93, crate ? 3.0 : 3.9, depth * .90], yaw,
              tint: crate ? [.72, .78, .73] : [.92, .85, .71]
            });
          }
          break;
        }
        case 'building':
        case 'obstacle':
          opaque.push(yardMaterial(yardBox(prop.x, prop.y, base, prop.w, prop.h, prop.kind === 'building' ? 7 : 2,
            industrial ? [.58, .62, .60] : metal, 1), 'concrete', .15));
          if (industrial && prop.kind === 'building' && prop.w > 5 && prop.h > 5) {
            opaque.push(yardMaterial(yardBox(prop.x, prop.y, base + 7, prop.w + .45, prop.h + .45, .38,
              [.64, .68, .60]), 'metal', .18));
          }
          break;
      }
    }
  }
  return { opaque, walls, lights };
}

// The orthographic camera ray through the actor's torso intersects the actual wall volume.
export function workshopWallBlocks(bounds, position) {
  if (!bounds || !position) return false;
  const [[left, top, right, bottom], base, cap] = bounds;
  const origin = [position.x, position.height + 2.75, position.y];
  const ranges = [[left, right], [base, cap], [top, bottom]];
  let enters = .05, exits = Infinity;
  for (const [axis, [low, high]] of ranges.entries()) {
    enters = Math.max(enters, (low - origin[axis]) / eye[axis]);
    exits = Math.min(exits, (high - origin[axis]) / eye[axis]);
  }
  return enters <= exits;
}

export function workshopActors(poses) {
  const opaque = [];
  const translucent = [];
  for (const actor of poses) {
    const { position, isMe, opacity, asset, heading } = actor;
    const h = position.height;
    const model = {
      model: asset, at: [position.x, h + .05, position.y],
      size: [1.49, 1.30, 1.36], yaw: Math.PI / 2 - heading * toRadians,
      pose: actor, opacity, surface: 6
    };
    if (opacity === 1) opaque.push(model);
    else translucent.push(model);
    const ring = {
      model: 'ground', at: [position.x, h + .11, position.y], size: [5, 1, 3.1],
      tint: isMe ? [.08, .08, .07] : [.06, .08, .09], opacity: opacity * .61, surface: 4
    };
    translucent.push(ring);
  }
  return { opaque, translucent };
}

const fieldBox = [0, 12, 100, 61];
const groundWidth = 70;
const aspect = fieldBox[3] / fieldBox[2];
const groundHeight = groundWidth * aspect;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

export function followWorkshopGround(roof, position, last) {
  const center = projectElevatedPosition(roof, 0);
  const width = groundWidth, height = groundHeight;
  const defaultX = center.x - width / 2 - 9;
  const defaultY = center.y - height / 2 - 4;
  const x = last?.[0] ?? clamp(defaultX, fieldBox[0], fieldBox[2] - width);
  const y = last?.[1] ?? clamp(defaultY, fieldBox[1], fieldBox[1] + fieldBox[3] - height);
  if (!position) return [x, y, width, height];
  const target = projectElevatedPosition(position, position.height);
  const targetX = clamp(clamp(x, target.x - width * .77, target.x - width * .23), fieldBox[0], fieldBox[2] - width);
  const targetY = clamp(clamp(y, target.y - height * .78, target.y - height * .24), fieldBox[1], fieldBox[1] + fieldBox[3] - height);
  return [targetX, targetY, width, height];
}

export function workshopRoofBox(roof) {
  const [left, top, width, height] = elevatedViewBox(roof, 1).split(' ').map(Number);
  const fit = height / aspect;
  return [left + (width - fit) / 2, top, fit, height];
}

