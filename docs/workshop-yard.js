const trim = [.53, .58, .56];
const steel = [.22, .29, .29];
const amber = [.90, .57, .24];

export function yardBox(x, y, base, w, d, h, tint, surface = 0) {
  return { model: 'box', at: [x, base, y], size: [w, h, d], tint, surface };
}

export function yardMaterial(object, material, repeat) {
  return { ...object, material, repeat };
}

function place(owner, x, y) {
  const {yaw, at} = owner;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  return [at[0] + cos * x + sin * y, at[2] - sin * x + cos * y];
}

function detail(owner, x, y, base, w, d, height, tint, surface = 0) {
  const [px, py] = place(owner, x, y);
  return { ...yardBox(px, py, owner.at[1] + base, w, d, height, tint, surface), yaw: owner.yaw };
}

export function brickWall(x, y, base, width, depth, height, yaw) {
  const owner = { at: [x, base, y], yaw };
  const meshes = [
    yardMaterial(detail(owner, 0, 0, 0, width, depth, height, [.76, .74, .69]), 'brick', .13),
    yardMaterial(detail(owner, 0, 0, .02, width, depth + .12, Math.min(.47, height / 3), trim), 'concrete', .17),
    yardMaterial(detail(owner, 0, 0, height - .16, width + .09, depth + .3, .24, [.62, .62, .56]), 'concrete', .19)
  ];
  if (height < 5 || width < 7) return meshes;
  for (const side of [-1, 1]) {
    const face = side * (depth / 2 + .03);
    const windowWidth = width * .48;
    meshes.push(
      detail(owner, width * .08, face, height * .42, windowWidth, .16, height * .34, [.26, .29, .25]),
      detail(owner, width * .08, face + side * .09, height * .45, windowWidth - .38, .09, height * .28, [.24, .38, .40]),
      detail(owner, width * .08, face + side * .14, height * .44, .09, .08, height * .30, [.54, .56, .48]),
      detail(owner, width * .08, face + side * .15, height * .58, windowWidth - .18, .11, .09, [.54, .56, .48]),
      detail(owner, width * .08, face + side * .10, height * .40, windowWidth + .18, .26, .12, trim)
    );
  }
  return meshes;
}

export function rollingDoor(prop, width, base, yaw) {
  const owner = { at: [prop.x, base, prop.y], yaw };
  const height = 7.35;
  const post = offset => detail(owner, offset, 0, 0, .41, .80, height, trim);
  const threshold = yardMaterial(detail(owner, 0, 0, -.02, width + .4, 2.2, .19, [.67, .63, .54]), 'concrete', .25);
  const shutterHeight = prop.open ? .82 : 6.58;
  const sign = detail(owner, 0, .53, height + .42, width * .96, .07, 1.42, [1, 1, 1], 7);
  const meshes = [
    threshold,
    post(-width / 2), post(width / 2),
    yardMaterial(detail(owner, 0, 0, height - shutterHeight, width, .38, shutterHeight, [.64, .68, .62]), 'metal', .22),
    detail(owner, 0, .11, height, width + .65, 1.04, .43, [.23, .27, .28]),
    detail(owner, 0, .45, height + .29, width * .99, .15, 1.67, [.16, .20, .20]),
    yardMaterial(sign, 'entry-sign', 0),
    detail(owner, 0, .70, height - .55, width * .59, .17, .18, [.86, .61, .31], 7)
  ];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      meshes.push(detail(owner, side*(width / 2 - .27), 0, .185, .35, .23, .012, i % 2 ? steel : amber));
      meshes.at(-1).at[2] += (i - 1.5) * .36;
    }
  }
  return meshes;
}

export function yardStairTrim(start, end, height) {
  const yaw = -Math.atan2(end.y - start.y, end.x - start.x);
  const owner = { at: [(start.x + end.x) / 2, 0, (start.y + end.y) / 2], yaw };
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  const meshes = [];
  // A post on each side of the treads leaves the whole run open to the player mesh.
  for (const side of [-1, 1]) {
    for (const offset of [.05, .28, .53, .77, .98]) {
      const x = (offset - .5) * length;
      const y = side * 1.72;
      meshes.push(detail(owner, x, y, offset * height, .12, .14, 1.47, amber));
    }
  }
  return meshes;
}

export function yardPropMeshes(prop, width, depth, base, yaw) {
  const owner = { at: [prop.x, base, prop.y], yaw };
  const mount = (model, x, y, lift, w, height, d, tint, surface = 0) => {
    const [px, py] = place(owner, x, y);
    return { model, at: [px, base + lift, py], size: [w, height, d], yaw, tint, surface };
  };
  switch (prop.kitPiece) {
    case 'street_asphalt': {
      const asphalt = yardMaterial(detail(owner, 0, 0, -.25, width + .012, depth, .24, [.73, .78, .77]), 'asphalt', .025);
      const lines = [
        detail(owner, 0, -depth / 2 + .67, .008, width, .105, .009, [.55, .52, .39]),
        detail(owner, 0, depth / 2 - .68, .008, width, .10, .009, [.52, .50, .37]),
        detail(owner, 0, 0, .009, width * .35, .15, .010, [.60, .58, .49])
      ];
      return [asphalt, ...lines];
    }
    case 'sidewalk':
      return [yardMaterial(detail(owner, 0, 0, -.14, width - .045, depth, .26, [.86, .83, .75]), 'concrete', .17)];
    case 'parked_pickup':
      return [mount('pickup', 0, 0, .025, width, 3.9, depth, [.74, .77, .74])];
    case 'workbench':
      return [
        mount('bench', 0, 0, .02, width, 3.1, depth, [.64, .71, .71]),
        mount('supply', -width*.27, .21, 3.06, 1.51, .72, 1.18, [.88, .74, .52]),
        mount('drum', width*.32, -.48, 3.07, .61, .82, .60, [.83, .77, .54])
      ];
    case 'pallet_load':
      return [
        mount('pallet', 0, 0, .03, width, .49, depth, [.83, .76, .61]),
        mount('supply', -width*.24, 0, .51, width*.45, 2.05, depth*.80, [.86, .86, .71]),
        mount('supply', width*.22, .22, .51, width*.43, 1.62, depth*.75, [.77, .82, .75])
      ];
    case 'oil_drums':
      return [
        mount('drum', -width*.24, -.45, .03, width*.48, 2.74, depth*.51, [.71, .80, .83]),
        mount('drum', width*.23, .55, .03, width*.44, 2.60, depth*.48, [.94, .76, .53])
      ];
    case 'street_lamp':
      return [mount('lamp', 0, .98, .09, .75, 8.5, 3.1, [.78, .82, .79])];
    case 'bin_bags':
      return [
        mount('bag', -width*.23, .13, .03, width*.52, 1.31, depth*.64, [.79, .82, .74]),
        mount('bag', width*.16, -.54, .03, width*.56, .93, depth*.48, [.61, .69, .67])
      ];
    default:
      return null;
  }
}

