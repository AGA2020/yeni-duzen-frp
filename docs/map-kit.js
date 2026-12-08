// Parça ölçüleri kroki birimidir. Köprü ve tarayıcı aynı ayak izini kullanır.
export const MAP_KIT_PIECES = Object.freeze({
  floor_concrete: { label: 'Beton Zemin', kind: 'floor', w: 10, h: 10 },
  floor_metal: { label: 'Metal Zemin', kind: 'floor', w: 10, h: 10 },
  wall_panel: { label: 'Duvar', kind: 'wall', w: 10, h: 4 },
  wall_corner: { label: 'Duvar Köşesi', kind: 'wall', w: 4, h: 4 },
  door_panel: { label: 'Kapı', kind: 'door', w: 10, h: 2 },
  supply_crate: { label: 'Sandık', kind: 'cover', cover: 'half', w: 6, h: 5 },
  concrete_block: { label: 'Beton Siper', kind: 'cover', cover: 'full', w: 10, h: 4 },
  rail_straight: { label: 'Ray', kind: 'road', w: 10, h: 6 },
  rail_curve: { label: 'Ray Dönemeci', kind: 'road', w: 10, h: 10 },
  street_asphalt: { label: 'Asfalt Sokak', kind: 'road', w: 20, h: 15 },
  sidewalk: { label: 'Kaldırım', kind: 'floor', w: 10, h: 4 },
  loading_door: { label: 'Atölye Kepengi', kind: 'door', w: 10, h: 2 },
  parked_pickup: { label: 'Bakım Kamyoneti', kind: 'cover', cover: 'half', w: 11, h: 5.5 },
  workbench: { label: 'Tamir Tezgâhı', kind: 'cover', cover: 'half', w: 7, h: 3.5 },
  pallet_load: { label: 'Paletli Yük', kind: 'cover', cover: 'half', w: 6, h: 4.5 },
  oil_drums: { label: 'Yağ Varilleri', kind: 'cover', cover: 'half', w: 4, h: 4 },
  street_lamp: { label: 'Sokak Lambası', kind: 'obstacle', w: 1.8, h: 1.8 },
  bin_bags: { label: 'Atık Torbaları', kind: 'floor', w: 3, h: 3 }
});

export function mapKitPiece(id) {
  return typeof id === 'string' && Object.hasOwn(MAP_KIT_PIECES, id) ? MAP_KIT_PIECES[id] : null;
}

export function mapKitFootprint(id, degrees = 0) {
  const piece = mapKitPiece(id);
  if (!piece) return null;
  const rotation = [0, 90, 180, 270].includes(degrees) ? degrees : 0;
  const swap = rotation % 180 !== 0;
  return { rotation, w: swap ? piece.h : piece.w, h: swap ? piece.w : piece.h };
}

export function modularMapEnabled(tm) {
  if (!tm || tm.visualStyle === 'flat') return false;
  return Boolean(tm.roof) || tm.visualStyle === 'kit' || (Array.isArray(tm.props) && tm.props.some((prop) => mapKitPiece(prop?.kitPiece)));
}
