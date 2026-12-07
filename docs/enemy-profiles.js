export const TRACKER_HOUND = 'asayis_tazisi';
export const OVERSEER_ALPHA = 'gozetmen_alpha';

const PROFILES = {
  [TRACKER_HOUND]: {
    id: TRACKER_HOUND, name: 'Asayiş Tazısı', icon: 'hound', portrait: 'assets/enemy_asayis_tazisi.jpg',
    hp: 8, ctrl: 14, damage: 3,
    inspect: {
      role: 'Robot iz köpeği', threat: 'medium', weapon: 'Mekanik çene',
      traits: ['Yer seviyesinde iz sürer'],
      summary: 'Dar geçitlerde ilerleyen dört ayaklı bir takip robotu.'
    }
  },
  [OVERSEER_ALPHA]: {
    id: OVERSEER_ALPHA, name: 'Gözetmen Alpha', icon: 'overseer_alpha', portrait: 'assets/enemy_gozetmen_alpha.jpg',
    hp: 18, ctrl: 16, damage: 6,
    inspect: {
      role: 'İkinci nesil Gözetmen', threat: 'high', weapon: 'Plazma mızrağı', armor: 3,
      resistances: ['Kapalı göğüs plakası'], hiddenWeakness: true,
      summary: 'Göğsü kesintisiz zırhla kaplı. Sırtında iki soğutma kanadı var.'
    }
  }
};

export function enemyProfile(id) {
  return typeof id === 'string' && Object.hasOwn(PROFILES, id) ? PROFILES[id] : undefined;
}

export function enemyProfileForLabel(label) {
  const text = String(label || '').toLocaleLowerCase('tr-TR');
  if (/gözetmen|gozetmen|overseer/u.test(text) && /\balpha\b/u.test(text)) return PROFILES[OVERSEER_ALPHA];
  if (/\btazı|asayis_tazisi|robot köpe[ğk]|iz köpe[ğk]/u.test(text)) return PROFILES[TRACKER_HOUND];
  return undefined;
}
