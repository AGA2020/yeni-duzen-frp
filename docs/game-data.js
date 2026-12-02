// Oyun verisi: kuşaklar, arketipler, statlar
// (docs/app.js'ten bölündü; ortak durum: state.js › app, DOM yardımcıları: dom.js)
// ================= GAME DATA DEFINITIONS =================
export const GENERATIONS = [
  {
    id: 'old_world',
    label: 'Eski Dünya (35+)',
    ageDefault: 42,
    desc: 'İşgali ve özgür dünyayı bizzat gördün. Eski mekanikleri ve soğukkanlı direniş taktiklerini bilirsin.',
    bonusText: '+2 DAYAN., +2 KONTROL',
    bonuses: { end: 2, ctrl: 2 }
  },
  {
    id: 'between',
    label: 'Ara Kuşak (25–34)',
    ageDefault: 29,
    desc: 'Çocukluğun enkazda geçti. Sokaklarda fiziksel hayatta kalma ve doğaçlama refleksi yüksek.',
    bonusText: '+2 GÜÇ, +2 ÇEVİKLİK',
    bonuses: { str: 2, agi: 2 }
  },
  {
    id: 'occupation_child',
    label: 'İşgal Çocuğu (18–24)',
    ageDefault: 21,
    desc: 'İmparatorluk düzeninde büyüdün. Asayiş protokollerini, dronları ve insanları içeriden tanırsın.',
    bonusText: '+2 ZEKÂ, +2 KARİZMA',
    bonuses: { int: 2, cha: 2 }
  }
];

export const ARCHETYPES = [
  {
    id: 'veteran',
    label: 'Eski Asker / Nişancı',
    desc: 'Çatışma tecrübesi yüksek. Eski dünya tüfeklerine hâkim.',
    gearText: 'Kasatura · Sargı Bezi (Ateşli silah yok)',
    hqWeaponText: 'AK-47 (24 mermi)',
    hpBonus: 2,
    hqWeapon: { id: 'ak47', name: 'Yıpranmış AK-47', type: 'weapon', ammo: 24, maxAmmo: 30, desc: '7.62mm eski dünya tüfeği. İnsan asayişe ölümcül, ağır uzaylı zırhına karşı zayıf.' },
    inventory: [
      { id: 'bayonet', name: 'Eski Kasatura', type: 'melee', desc: 'Sessiz yakın dövüş ve acil alet.' },
      { id: 'bandage_1', name: 'Saha Sargı Bezi', type: 'med', uses: 1, desc: 'Kanamayı durdurur ve +2 HP verir.' }
    ]
  },
  {
    id: 'smuggler',
    label: 'Kaçakçı / Sürücü',
    desc: 'Kontrol noktalarını, ara sokakları ve karaborsayı avucunun içi gibi bilir.',
    gearText: 'Sahte Kimlik · Levye (Ateşli silah yok)',
    hqWeaponText: 'Makarov (12 mermi)',
    hpBonus: 1,
    hqWeapon: { id: 'makarov', name: 'Makarov Tabanca', type: 'weapon', ammo: 12, maxAmmo: 16, desc: 'Gizlemesi kolay, eski 9mm tabanca.' },
    inventory: [
      { id: 'fake_id', name: 'Sahte Asayiş Geçiş Kartı', type: 'tool', desc: 'Rutin kontrol noktalarında blöf zarına avantaj sağlar.' },
      { id: 'crowbar', name: 'Çelik Levye', type: 'melee', desc: 'Kapı zorlama ve yakın savunma.' }
    ]
  },
  {
    id: 'medic',
    label: 'Saha Doktoru',
    desc: 'Ağır yaraları ve uzaylı silahı yanıklarını hayatta tutabilen nadir insanlardan.',
    gearText: 'Travma Çantası (2) · Ağrı Kesici (Ateşli silah yok)',
    hqWeaponText: '9mm Tabanca (10 mermi)',
    hpBonus: 0,
    hqWeapon: { id: 'pistol9', name: 'Eski 9mm Tabanca', type: 'weapon', ammo: 10, maxAmmo: 15, desc: 'Öz savunma için hafif tabanca.' },
    inventory: [
      { id: 'medkit', name: 'Travma Çantası', type: 'med', uses: 2, desc: 'Can çekişen arkadaşı kurtarır, +4 HP ve kanama tedavisi.' },
      { id: 'stim', name: 'Acil Ağrı Kesici', type: 'med', uses: 1, desc: 'Stresi 2 azaltır, şok etkisini giderir.' }
    ]
  },
  {
    id: 'techie',
    label: 'Teknisyen / Hacker',
    desc: 'Tarama dronlarını kör edebilir, eski elektroniklerle harikalar yaratır.',
    gearText: 'Sinyal Bozucu (2) · Bypass Kiti (Ateşli silah yok)',
    hqWeaponText: 'Kısa Av Tüfeği (6 fişek)',
    hpBonus: 0,
    hqWeapon: { id: 'shotgun', name: 'Kısa Namlu Av Tüfeği', type: 'weapon', ammo: 6, maxAmmo: 8, desc: 'Yakın mesafede yıkıcı, çok gürültülü.' },
    inventory: [
      { id: 'jammer', name: 'El Yapımı Sinyal Bozucu', type: 'tool', uses: 2, desc: 'Dron/kamera taramasını 1 tur kör eder.' },
      { id: 'toolkit', name: 'Bypass & Lehim Kiti', type: 'tool', desc: 'Kilit kırma, telsiz dinleme ve tamir.' }
    ]
  },
  {
    id: 'defector',
    label: 'Firari Asayiş Memuru',
    desc: 'İmparatorluk düzeninin içinden kaçtı. Telsiz kodlarını ve devriye düzenini bilir.',
    gearText: 'Çatlak Yelek · Devriye Telsizi (Ateşli silah yok)',
    hqWeaponText: 'M4 Karabina (20 mermi)',
    hpBonus: 2,
    hqWeapon: { id: 'm4', name: 'Eski Stok M4 Karabina', type: 'weapon', ammo: 20, maxAmmo: 30, desc: '5.56mm hassas tüfek. İnsan hedeflere etkili.' },
    inventory: [
      { id: 'vest', name: 'Çatlak Asayiş Yeleği', type: 'armor', desc: 'Her isabette gelen hasarı 1 azaltır.' },
      { id: 'radio', name: 'Eski Devriye Telsizi', type: 'tool', desc: 'Yakındaki asayiş frekanslarını dinleyebilir.' }
    ]
  },
  {
    id: 'infiltrator',
    label: 'Yeraltı Casusu',
    desc: 'Gölgelerde ilerler, kilit açar ve çatışmaya girmeden hedefi etkisizleştirir.',
    gearText: 'Maymuncuk · Duman Bombası (Ateşli silah yok)',
    hqWeaponText: 'Susturuculu .22 (14 mermi)',
    hpBonus: 0,
    hqWeapon: { id: 'silenced22', name: 'Susturuculu .22 Tabanca', type: 'weapon', ammo: 14, maxAmmo: 20, desc: 'Sessiz atış, düşük hasar, kafa/zayıf nokta odaklı.' },
    inventory: [
      { id: 'lockpick', name: 'Maymuncuk Takımı', type: 'tool', desc: 'Mekanik kilitleri sessizce açar.' },
      { id: 'smoke', name: 'El Yapımı Duman Bombası', type: 'tool', uses: 1, desc: 'Görüş hattını keser, kaçış veya siper sağlar.' }
    ]
  }
];

export const STATS_META = [
  { key: 'str', label: 'GÜÇ', title: 'Yakın dövüş, ağır yük/kapı zorlama, fiziksel mücadele' },
  { key: 'agi', label: 'ÇEVİKLİK', title: 'Gizlilik, siper, nişan alma, çevik yakın dövüş, kaçınma' },
  { key: 'end', label: 'DAYAN.', title: 'Maks HP, strese direnç; 16+/18+/20\'de maks stres 11/12/13 ve 3–4 tur can çekişme' },
  { key: 'int', label: 'ZEKÂ', title: 'Hack, ilk yardım, teknoloji, araştırma' },
  { key: 'cha', label: 'KARİZMA', title: 'Konuşma, ikna, blöf, tehdit/gözdağı' },
  { key: 'ctrl', label: 'KONTROL', title: 'Stres/panik direnci (kırılma zarı), inisiyatif, etrafı gözetleme & gizli şeyleri bulma' }
];

export const PORTRAIT_PRESETS = [
  { id: 'veteran', label: 'Eski Asker', url: 'assets/portrait_veteran.jpg' },
  { id: 'smuggler', label: 'Kaçakçı', url: 'assets/portrait_smuggler.jpg' },
  { id: 'medic', label: 'Saha Doktoru', url: 'assets/portrait_medic.jpg' },
  { id: 'techie', label: 'Teknisyen', url: 'assets/portrait_techie.jpg' },
  { id: 'defector', label: 'Firari Asayiş', url: 'assets/portrait_defector.jpg' },
  { id: 'infiltrator', label: 'Yeraltı Casusu', url: 'assets/portrait_infiltrator.jpg' }
];

export const TEMPERAMENTS = [
  { id: 'iyicil', label: 'İyicil / Koruyucu', icon: '🛡️' },
  { id: 'pragmatik', label: 'Pragmatik / Soğukkanlı', icon: '⚖️' },
  { id: 'idealist', label: 'İdealist / Kararlı', icon: '🔥' },
  { id: 'intikamci', label: 'İntikamcı / Acımasız', icon: '🗡️' },
  { id: 'alayci', label: 'Alaycı / Kurnaz', icon: '😏' },
  { id: 'kotucul', label: 'Kötücül / Çıkarcı', icon: '🌑' }
];

export const ARCH_BIO_HINTS = {
  veteran: 'Örn: Eski savunma birliğinde keskin nişancıydım; teslimiyet emrinden sonra silahımı gömüp yeraltına indim.',
  smuggler: 'Örn: Yıllarca kontrol noktalarından ilaç ve parça geçirdim; Sektör 04\'ün kör noktalarını ezbere bilirim.',
  medic: 'Örn: Resmi kliniklerden atılınca yeraltı revirlerinde yaralı sivilleri gizlice tedavi etmeye başladım.',
  techie: 'Örn: Eski şebeke teknisyeniyim; tarama dronlarının kör frekanslarını söküp yeniden programlamayı öğrendim.',
  defector: 'Örn: İki yıl Asayiş devriyesinde görev yaptım; sevkiyat listelerinin gerçek yüzünü görünce üniformamı yaktım.',
  infiltrator: 'Örn: Şehir arşivlerinden ve kilitli depolardan veri çalarak hayatta kaldım; kimse yüzümü iki kez görmedi.'
};

export function formatCharacterName(first, last, callsign) {
  const f = String(first || '').trim();
  const l = String(last || '').trim();
  const c = String(callsign || '').trim().replace(/^["'“”]+|["'“”]+$/g, '');
  if (!f && !l && !c) return '';
  return [f, c ? `"${c}"` : '', l].filter(Boolean).join(' ').slice(0, 64);
}

export function splitCharacterName(full) {
  const raw = String(full || '').trim();
  if (!raw) return { firstName: '', lastName: '', callsign: '' };
  const quoted = raw.match(/^(.*?)\s*["'“”]([^"'“”]+)["'“”]\s*(.*)$/);
  if (quoted) {
    return {
      firstName: quoted[1].trim(),
      callsign: quoted[2].trim(),
      lastName: quoted[3].trim()
    };
  }
  const parts = raw.split(/\s+/);
  if (parts.length === 1) return { firstName: parts[0], lastName: '', callsign: '' };
  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(' '),
    callsign: ''
  };
}

export function portraitForArchetype(archId) {
  const found = PORTRAIT_PRESETS.find((p) => p.id === archId);
  return found ? found.url : PORTRAIT_PRESETS[0].url;
}

export const PEER_PREFIX = 'yeniduzen20-';
export const MAX_FREE_POINTS = 10;
