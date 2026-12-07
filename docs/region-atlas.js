// Bölge atlası: onaylı arazi görseline yerleştirilen konumlar, oyunun mevcut bölge kimliklerini korur.
export const REGION_ATLAS_VIEWBOX = '0 0 1053 1494';
export const REGION_ATLAS_IMAGE = 'assets/map_region_relief.webp';
export const REGION_ATLAS_ANCHORS = {
  avenue: { x: 348, y: 584, label: [226, 509, 148, 45] },
  viaduct: { x: 185, y: 367, label: [118, 277, 174, 48] },
  hq_metro: { x: 744, y: 573, label: [751, 494, 131, 44] },
  comm_tower: { x: 953, y: 220, label: [790, 120, 158, 70] },
  stone_tunnel: { x: 561, y: 216, label: [465, 138, 150, 44] },
  atlas_tunnel_exit: { x: 116, y: 965, label: [128, 888, 161, 43] },
  yayla_siginagi: { x: 546, y: 926, label: [529, 839, 161, 44] },
  eski_bag_koyu: { x: 275, y: 1219, label: [128, 1128, 152, 43] },
  kuzey_demiryolu_aktaricisi: { x: 779, y: 1191, label: [784, 1096, 187, 64] }
};

const ANADOLU = [
  { id: 'atlas_tunnel_exit', label: 'Eski Taş Tünel · Anadolu çıkışı', desc: 'Tünelin kuzey ağzı. Yayla Sığınağı’na dağ yolu bağlanır.' },
  { id: 'yayla_siginagi', label: 'Yayla Sığınağı', type: 'safe', desc: 'Kuzgun’un yayladaki sığınağı. Tren baskınından dönen ekip burada toplandı.' },
  { id: 'eski_bag_koyu', label: 'Eski Bağ Köyü', desc: 'Yaylanın güney inişinde bağlar ve taş mahzen.' },
  { id: 'kuzey_demiryolu_aktaricisi', label: 'Kuzey Demiryolu Aktarıcısı', desc: 'Vadi köprüsü ve kuru dere yatağı. Ekip tren baskınında bu yaklaşımı kullandı.' }
];

const normalize = (s) => String(s ?? '').toLocaleLowerCase('tr').normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i');
const nodeForScene = (title) => {
  const t = normalize(title);
  if (t.includes('yayla siginagi')) return 'yayla_siginagi';
  if (t.includes('eski bag koyu')) return 'eski_bag_koyu';
  if (t.includes('kuzey demiryolu aktaricisi')) return 'kuzey_demiryolu_aktaricisi';
  if (t.includes('eski tas tunel') && t.includes('kuzey cikisi')) return 'atlas_tunnel_exit';
  return null;
};

/** Eski oyuncu kaydını yalnızca görünümde genişletir. Gizli veya henüz oynanmamış yerleri açmaz. */
export function regionalMapView(state) {
  const map = state?.map;
  if (!Array.isArray(map?.nodes)) return map;
  const old = map.nodes;
  const current = old.find(n => n.status === 'current');
  const at = nodeForScene(state.scene?.title);
  const completedAnadolu =
    Number.isInteger(state.chapterFourStartedTurn) ||
    /bolum\s+3\b/.test(normalize(state.recap?.title)) ||
    (/bolum\s+(?:[4-9]|\d{2,})\b/.test(normalize(state.recap?.title)) && old.some(n => n.id === 'yayla_siginagi'));
  // Fotoğraf bütün bölgeyi ve yer adlarını gösterdiğinden 3. bölüm kapanmadan eski haritayı koru.
  if (!completedAnadolu || !old.some(n => n.id === 'stone_tunnel') || !old.some(n => n.id === 'hq_metro')) return map;

  const nodes = old.map(n => ({ ...n }));
  for (const n of ANADOLU) if (!nodes.some(x => x.id === n.id)) nodes.push({ ...n, status: 'visited' });
  // Yalnız eski kaydın sığınakta kalmış tünel imlecini düzelt; GM’in diğer aktif konumuna karışma.
  if (at && (!current || (current.id === 'stone_tunnel' && at !== 'atlas_tunnel_exit'))) {
    for (const n of nodes) {
      if (n.id === at) n.status = 'current';
      else if (n.status === 'current') n.status = 'visited';
    }
  }

  const edges = (map.edges || []).map(e => [...e]);
  const addEdge = (a, b) => {
    if (!edges.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) edges.push([a, b]);
  };
  addEdge('hq_metro', 'stone_tunnel');
  addEdge('stone_tunnel', 'atlas_tunnel_exit');
  addEdge('atlas_tunnel_exit', 'yayla_siginagi');
  addEdge('yayla_siginagi', 'eski_bag_koyu');
  addEdge('yayla_siginagi', 'kuzey_demiryolu_aktaricisi');
  return { ...map, title: 'Bölge Haritası · Sektör 04 ve Anadolu', nodes, edges, atlas: true };
}
