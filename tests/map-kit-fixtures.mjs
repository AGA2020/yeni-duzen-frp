// Yayındaki kampanyadan bağımsız, aynı kataloğu kullanan iki prova yerleşimi.
const row = (prefix, piece, count, x, y, rotation = 0, pitch = 10) => Array.from({ length: count }, (_, index) => ({
  id: `${prefix}_${index + 1}`,
  kitPiece: piece,
  x: x + (rotation % 180 === 0 ? pitch * index : 0),
  y: y + (rotation % 180 === 0 ? 0 : pitch * index),
  rotation
}));

const platform = [
  ...row('platform_north', 'floor_concrete', 8, 15, 26),
  ...row('platform_south', 'floor_concrete', 8, 15, 36)
];

export const stationKitMap = {
  title: 'İstasyon · Peron',
  visualStyle: 'kit',
  replace: true,
  props: [
    ...row('rail', 'rail_straight', 8, 15, 16),
    ...platform,
    ...row('station_north', 'wall_panel', 2, 65, 45),
    ...row('station_south', 'wall_panel', 3, 65, 61),
    ...row('station_west', 'wall_panel', 2, 58, 51, 90),
    ...row('station_east', 'wall_panel', 2, 89, 51, 90),
    { id: 'station_door', kitPiece: 'door_panel', x: 85, y: 45, label: 'Bilet Gişesi Kapısı' },
    { id: 'west_corner', kitPiece: 'wall_corner', x: 58, y: 45 },
    { id: 'east_corner', kitPiece: 'wall_corner', x: 90, y: 45 },
    { id: 'platform_cover', kitPiece: 'concrete_block', x: 40, y: 29, label: 'Peron Bariyeri' },
    { id: 'station_box_a', kitPiece: 'supply_crate', x: 37, y: 44, label: 'Yük Sandığı' },
    { id: 'station_box_b', kitPiece: 'supply_crate', x: 51, y: 35, label: 'Bakım Sandığı', rotation: 90 },
    { id: 'station_box_c', kitPiece: 'supply_crate', x: 75, y: 54, label: 'Gişe Sandığı' }
  ]
};

export const depotKitMap = {
  title: 'Depo · Yükleme Salonu',
  visualStyle: 'kit',
  replace: true,
  props: [
    ...row('depot_floor_a', 'floor_concrete', 6, 25, 21),
    ...row('depot_floor_b', 'floor_concrete', 6, 25, 31),
    ...row('depot_floor_c', 'floor_metal', 6, 25, 41),
    ...row('depot_floor_d', 'floor_concrete', 6, 25, 51),
    ...row('depot_north', 'wall_panel', 6, 25, 15),
    ...row('depot_west', 'wall_panel', 4, 19, 21, 90),
    ...row('depot_east', 'wall_panel', 4, 81, 21, 90),
    ...row('depot_south_a', 'wall_panel', 2, 25, 57),
    ...row('depot_south_b', 'wall_panel', 3, 55, 57),
    { id: 'depot_door', kitPiece: 'door_panel', x: 45, y: 57, open: true, label: 'Yükleme Kapısı' },
    ...row('depot_partition', 'concrete_block', 3, 56, 30, 90),
    { id: 'depot_box_a', kitPiece: 'supply_crate', x: 31, y: 27, label: 'Yük Sandığı' },
    { id: 'depot_box_b', kitPiece: 'supply_crate', x: 38, y: 28, label: 'Yük Sandığı', rotation: 90 },
    { id: 'depot_box_c', kitPiece: 'supply_crate', x: 70, y: 35, label: 'Bakım Sandığı' }
  ]
};

export const roofKitMap = {
  title: 'Prova · Atölye Çatısı',
  visualStyle: 'kit',
  replace: true,
  roof: {
    x: 68, y: 35, w: 32, h: 25,
    stairs: { ground: { x: 47.5, y: 42.5 }, landing: { x: 57.5, y: 42.5 }, costM: 3 }
  },
  props: [
    ...row('workshop_court_north', 'floor_concrete', 8, 15, 29),
    ...row('workshop_court_south', 'floor_concrete', 8, 15, 49),
    ...row('workshop_ground_north', 'wall_panel', 3, 58, 24),
    ...row('workshop_ground_east', 'wall_panel', 2, 83, 30, 90),
    ...row('workshop_ground_south', 'wall_panel', 2, 68, 47),
    { id: 'workshop_west', kitPiece: 'wall_panel', x: 53, y: 29, rotation: 90 },
    { id: 'workshop_door', kitPiece: 'door_panel', x: 53, y: 39, rotation: 90, open: true },
    { id: 'yard_crate', kitPiece: 'supply_crate', x: 38, y: 32 },
    { id: 'ground_crate', kitPiece: 'supply_crate', x: 73, y: 34 },
    ...[
      ...row('roof_floor_north', 'floor_metal', 3, 58, 29),
      ...row('roof_floor_south', 'floor_metal', 3, 58, 39),
      ...row('roof_parapet', 'wall_panel', 2, 58, 24),
      { id: 'roof_crate', kitPiece: 'supply_crate', x: 74, y: 40, label: 'Çatı Sandığı' },
      { id: 'roof_duct', kitPiece: 'concrete_block', x: 77, y: 31, rotation: 90, label: 'Havalandırma Bloğu' }
    ].map((piece) => ({ ...piece, level: 1 }))
  ]
};

export const workshopYardMap = {
  title: 'Atölye 07',
  visualStyle: 'kit',
  replace: true,
  roof: {
    x: 62, y: 32, w: 44, h: 28,
    stairs: { ground: { x: 79, y: 56 }, landing: { x: 79, y: 42 }, costM: 3 }
  },
  props: [
    ...row('service_street', 'street_asphalt', 5, 10, 55.5, 0, 20),
    ...row('service_curb', 'sidewalk', 10, 5, 47.5),
    ...row('workshop_back', 'wall_panel', 4, 47, 19),
    ...row('workshop_east', 'wall_panel', 3, 83, 24, 90),
    ...row('workshop_west', 'wall_panel', 3, 41, 24, 90),
    ...row('workshop_front', 'wall_panel', 2, 62.5, 45.5),
    { id: 'workshop_west_corner', kind: 'wall', x: 44.4, y: 45.5, w: 6.7, h: 1.6 },
    { id: 'workshop_shutter', kitPiece: 'loading_door', x: 52.5, y: 45.5, open: true },
    { id: 'maintenance_pickup', kitPiece: 'parked_pickup', x: 28, y: 55, label: 'Bakım Kamyoneti' },
    { id: 'west_streetlamp', kitPiece: 'street_lamp', x: 36, y: 48 },
    { id: 'east_streetlamp', kitPiece: 'street_lamp', x: 90, y: 48 },
    { id: 'street_bags', kitPiece: 'bin_bags', x: 32, y: 47 },
    { id: 'yard_loading_stack', kitPiece: 'pallet_load', x: 30, y: 37, rotation: 90 },
    { id: 'yard_loading_spare', kitPiece: 'pallet_load', x: 34, y: 26, rotation: 90 },
    { id: 'yard_drums', kitPiece: 'oil_drums', x: 36.8, y: 32 },
    { id: 'western_store', kind: 'building', x: 22, y: 26, w: 13, h: 11, label: 'Malzeme Deposu' },
    { id: 'bay_repair_bench', kitPiece: 'workbench', x: 52, y: 25, label: 'Tamir Tezgâhı' },
    { id: 'bay_parts', kitPiece: 'pallet_load', x: 66, y: 27 },
    { id: 'bay_oil', kitPiece: 'oil_drums', x: 63, y: 42 },
    { id: 'bay_spare_bench', kitPiece: 'workbench', x: 78, y: 28, rotation: 90 },
    { id: 'bay_corner', kitPiece: 'bin_bags', x: 78.5, y: 23 },
    ...[
      ...row('roof_edge', 'wall_panel', 4, 47, 19.6),
      { id: 'roof_vent', kitPiece: 'concrete_block', x: 54, y: 28, label: 'Havalandırma Ünitesi' },
      { id: 'roof_maintenance_pallet', kitPiece: 'pallet_load', x: 66, y: 32 },
      { id: 'roof_service_drums', kitPiece: 'oil_drums', x: 75, y: 24 },
      { id: 'roof_edge_return', kitPiece: 'wall_panel', x: 82.5, y: 26, rotation: 90 }
    ].map(prop => ({ ...prop, level: 1 }))
  ]
};
