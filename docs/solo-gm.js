// Tek Başına Önizleme (role === 'solo') için reaktif Dummy GM & Dummy Takım Üyeleri:
// Doğal Türkçe hamlelere sahne/NPC/devriye/zar/çatışma tepkisi verir; /yardim komutlarını da destekler.
// Köprüye veya gerçek kampanya dosyalarına hiç dokunmaz.
import {
  ALL_STAT_KEYS, INTERACT_REACH_M,
  STAT_LABELS, TACTICAL_M_PER_UNIT, WILLPOWER_MAX, armorOf, autoPlayerSpot,
  canFitInLoadout, distanceToTacticalTarget, exploreBlockReason, itemRule,
  maxStressOf, moveBudgetM, playerTacticalPos, resolveCommittedMove, statModOf, statModifier
} from './items.js';

export const SOLO_HELP_TEXT = [
  '🤖 [Tek Başına Önizleme — Dummy GM Komutları]',
  '• Normal hamle yaz (ör. "arabayı yaklaştır", "gizlice süzül", "ateş et", "nöbetçiyle konuş", "etrafı incele") → GM sahneyi, NPC\'leri ve devriyeyi ilerletir.',
  '• /ekip [0-4]       — Dummy takım üyesi sayısını değiştirir (varsayılan 2, toplam 5 için /ekip 4)',
  '• /zar [stat] [dc]  — Örn: /zar agi 14 veya /zar guc 12 (zar açar)',
  '• /catisma          — Çatışma & inisiyatif sırasını başlatır',
  '• /bitir-catisma    — Aktif çatışmayı bitirir',
  '• /hasar [miktar]   — Test hasarı verir (siper & zırh emilimini dener)',
  '• /stres [miktar]   — Stres ekler',
  '• /iyiles           — +5 HP verir, -3 stres düşürür',
  '• /kapi             — Yanına kilitli test kapısı ekler',
  '• /gizlilik [kapat] — Krokide gizlilik (🤫) modunu açar/kapatır',
  '• /sis [kapat]      — Krokide savaş sisini (🌫️) açar/kapatır',
  '• /fisilti [metin]  — Gizli fısıltı yollar',
  '• /sayac            — Test sayacı ekler veya ilerletir'
].join('\n');

const SOLO_COVERS = new Set(['open', 'half', 'full']);
const SOLO_COVER_RANK = { open: 0, half: 1, full: 2 };
const SOLO_COVER_SOAK = { open: 0, half: 1, full: 2 };
const SOLO_DOOR_LOCK_DC = 14;
const SOLO_DOOR_FAIL_NOISE_M = 10;
const SOLO_DOOR_CREAK_NOISE_M = 6;
const isSoloDoor = (p) => Boolean(p) && p.kind === 'door';
const clamp = (v, min, max) => Math.max(min, Math.min(max, Math.round(v * 10) / 10));
const d20 = () => 1 + Math.floor(Math.random() * 20);
const uid = (prefix) => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

const SOLO_BOT_POOL = [
  {
    id: 'solo_bot_elif',
    name: 'Elif "Gölge" Yalın',
    firstName: 'Elif',
    callsign: 'Gölge',
    age: 22,
    generation: 'İşgal Çocuğu (18–24)',
    generationId: 'occupation_child',
    archetype: 'Yeraltı Casusu',
    archetypeId: 'infiltrator',
    portrait: 'assets/portrait_infiltrator.jpg',
    stats: { str: 10, agi: 16, end: 10, int: 14, cha: 12, ctrl: 12 },
    hpBonus: 0,
    temperament: 'Soğukkanlı, şüpheci',
    motive: 'İşgal düzeninin kör noktalarını bulup ekibe yol açmak.',
    inventory: [
      { id: 'lockpick', name: 'Maymuncuk Takımı', type: 'tool', desc: 'Kilitli kapı ve terminallerde avantaj sağlar.' },
      { id: 'smoke', name: 'El Yapımı Duman Bombası', type: 'tool', uses: 1, desc: 'Ekibe o tur savunma avantajı sağlar.' }
    ],
    exploreLines: [
      'Gölgelerden yan hattı kolaçan edip görüş açısını kontrol ediyorum.',
      'Duvar dibinden ilerleyip devriyenin kör noktasını kolluyorum.'
    ],
    combatLines: [
      'Yan açıdan mevzi alıp hedefe baskı ateşi açıyorum.',
      'Kısa koşuyla siper değiştirip düşmanın yanını tutuyorum.'
    ]
  },
  {
    id: 'solo_bot_cem',
    name: 'Cem Arslan',
    firstName: 'Cem',
    callsign: '',
    age: 41,
    generation: 'Eski Dünya (35+)',
    generationId: 'old_world',
    archetype: 'Saha Doktoru',
    archetypeId: 'medic',
    portrait: 'assets/portrait_medic.jpg',
    stats: { str: 10, agi: 10, end: 12, int: 14, cha: 12, ctrl: 16 },
    hpBonus: 0,
    temperament: 'İyicil, sabırlı',
    motive: 'Ekibi hayatta tutmak ve yaralıları taşımak.',
    inventory: [
      { id: 'medkit', name: 'Travma Çantası', type: 'med', uses: 2, desc: 'Yaralıyı toparlar ve +4 HP verir.' },
      { id: 'stim', name: 'Acil Ağrı Kesici', type: 'med', uses: 1, desc: '+2 HP ve stres rahatlaması sağlar.' }
    ],
    exploreLines: [
      'Ekibin arkasını kolluyor, ilk yardım çantamı hazır tutuyorum.',
      'Çevredeki sivilleri ve kaçış koridorunu gözlüyorum.'
    ],
    combatLines: [
      'Siperin arkasında ekibi kollayıp yaralanan olursa yetişmeye hazırım.',
      'Kısa siperden başımı uzatıp ekibe örtü ateşi veriyorum.'
    ]
  },
  {
    id: 'solo_bot_kaan',
    name: 'Kaan "Kartal" Demir',
    firstName: 'Kaan',
    callsign: 'Kartal',
    age: 29,
    generation: 'Ara Kuşak (25–34)',
    generationId: 'between',
    archetype: 'Eski Asker / Nişancı',
    archetypeId: 'veteran',
    portrait: 'assets/portrait_veteran.jpg',
    stats: { str: 14, agi: 16, end: 12, int: 10, cha: 10, ctrl: 12 },
    hpBonus: 2,
    temperament: 'Fevri, korumacı',
    motive: 'Asayiş hattını yarıp ekibe alan açmak.',
    inventory: [
      { id: 'ak47', name: 'Yıpranmış AK-47', type: 'weapon', ammo: 18, maxAmmo: 30, desc: '7.62mm eski direniş tüfeği.' },
      { id: 'bayonet', name: 'Eski Kasatura', type: 'melee', desc: 'Yakın mesafe sessiz bıçak.' },
      { id: 'bandage_1', name: 'Saha Sargı Bezi', type: 'med', uses: 1, desc: '+2 HP verir.' }
    ],
    exploreLines: [
      'Ön hattı tutuyor, barikat arkasındaki nöbetçilerin hareketini izliyorum.',
      'Silahımı düşük profilde tutup köşeden yolu kesiyorum.'
    ],
    combatLines: [
      'En yakın düşmana nişan alıp kısa seri ateş açıyorum!',
      'Siperden çıkıp önümdeki hedefi baskı altına alıyorum.'
    ]
  },
  {
    id: 'solo_bot_nora',
    name: 'Nora "Röle" Aksoy',
    firstName: 'Nora',
    callsign: 'Röle',
    age: 24,
    generation: 'İşgal Çocuğu (18–24)',
    generationId: 'occupation_child',
    archetype: 'Teknisyen / Hacker',
    archetypeId: 'techie',
    portrait: 'assets/portrait_techie.jpg',
    stats: { str: 10, agi: 14, end: 10, int: 16, cha: 12, ctrl: 12 },
    hpBonus: 0,
    temperament: 'Meraklı, aceleci',
    motive: 'Dronları kör edip güvenlik ağını çözmek.',
    inventory: [
      { id: 'jammer', name: 'El Yapımı Sinyal Bozucu', type: 'tool', uses: 2, desc: 'Dron ve telsizlere karşı sinyal keser.' },
      { id: 'toolkit', name: 'Bypass & Lehim Kiti', type: 'tool', desc: 'Elektronik kilit ve panelleri açar.' }
    ],
    exploreLines: [
      'Telsiz frekanslarını dinliyor, dronun tarama döngüsünü ölçüyorum.',
      'Yakındaki kablo hattını ve terminal girişini inceliyorum.'
    ],
    combatLines: [
      'Sinyal bozucuyu ateşleyip düşman telsizini karıştırmaya çalışıyorum.',
      'Siper arkasından dronun kontrol frekansına sızıyorum.'
    ]
  }
];

const DRONE_PATROL = [
  { x: 61.5, y: 49, facing: 195 },
  { x: 54, y: 36, facing: 215 },
  { x: 66, y: 35, facing: 165 }
];

function makeBotPlayer(tpl) {
  const maxHp = 10 + statModifier(tpl.stats.end) + (tpl.hpBonus || 0);
  return {
    id: tpl.id,
    name: tpl.name,
    firstName: tpl.firstName,
    lastName: '',
    callsign: tpl.callsign || '',
    age: tpl.age,
    generation: tpl.generation,
    generationId: tpl.generationId,
    archetype: tpl.archetype,
    archetypeId: tpl.archetypeId,
    portrait: tpl.portrait,
    stats: { ...tpl.stats },
    hp: maxHp,
    maxHp,
    stress: 0,
    willpower: WILLPOWER_MAX,
    cover: 'open',
    coverIntent: null,
    pendingUse: null,
    statusEffects: [],
    inventory: tpl.inventory.map((i) => ({ ...i })),
    temperament: tpl.temperament,
    motive: tpl.motive,
    bio: `[ÖNİZLEME TAKIM ÜYESİ] ${tpl.motive}`,
    locked: true,
    ready: false,
    draftAction: '',
    alive: true,
    dyingTurns: 0,
    isHost: false,
    isDummyBot: true
  };
}

function pushFeed(state, entry) {
  if (!Array.isArray(state.feed)) state.feed = [];
  state.feed.push({
    id: uid('solo'),
    turn: state.turnNumber || 0,
    timestamp: new Date().toISOString(),
    ...entry
  });
  if (state.feed.length > 90) state.feed = state.feed.slice(-90);
}

function ensureClock(state, id, label, kind, segments = 4, filled = 0) {
  if (!Array.isArray(state.clocks)) state.clocks = [];
  let c = state.clocks.find((x) => x && x.id === id);
  if (!c) {
    c = { id, label, kind, segments, filled };
    state.clocks.push(c);
  }
  return c;
}

function tickSoloClock(state, id, delta = 1) {
  if (!Array.isArray(state.clocks)) return null;
  const c = state.clocks.find((x) => x && x.id === id);
  if (!c) return null;
  c.filled = Math.max(0, Math.min(c.segments || 4, (c.filled || 0) + delta));
  return c;
}

function ensurePlayerToken(state, playerId) {
  const tm = state?.tacticalMap;
  const player = state?.players?.[playerId];
  if (!tm || !player) return null;
  if (!Array.isArray(tm.tokens)) tm.tokens = [];
  let tok = tm.tokens.find((t) => t?.id === playerId);
  if (!tok) {
    const idx = Object.keys(state.players || {}).indexOf(playerId);
    const spot = autoPlayerSpot(tm.props, Math.max(0, idx));
    tok = {
      id: playerId,
      label: player.name || playerId,
      side: 'player',
      portrait: player.portrait || null,
      x: spot.x,
      y: spot.y
    };
    tm.tokens.push(tok);
  }
  return tok;
}

/**
 * Tek Başına Önizleme ekibine `count` (0–4) kadar Dummy takım üyesi yerleştirir.
 */
export function soloEnsureTeammates(state, myPlayerId, count = 2) {
  if (!state) return state;
  if (!state.players || typeof state.players !== 'object') state.players = {};
  const n = Math.max(0, Math.min(SOLO_BOT_POOL.length, Math.round(Number(count) || 0)));
  const wanted = SOLO_BOT_POOL.slice(0, n);
  const wantedIds = new Set(wanted.map((b) => b.id));

  for (const id of Object.keys(state.players)) {
    if (id !== myPlayerId && state.players[id]?.isDummyBot && !wantedIds.has(id)) {
      delete state.players[id];
      if (Array.isArray(state.tacticalMap?.tokens)) {
        state.tacticalMap.tokens = state.tacticalMap.tokens.filter((t) => t?.id !== id);
      }
    }
  }
  for (const tpl of wanted) {
    if (tpl.id === myPlayerId) continue;
    if (!state.players[tpl.id]) {
      state.players[tpl.id] = makeBotPlayer(tpl);
    }
    if (state.phase && state.phase !== 'lobby') {
      ensurePlayerToken(state, tpl.id);
    }
  }
  return state;
}

function parseStatToken(token) {
  if (!token) return 'agi';
  const low = String(token).toLocaleLowerCase('tr-TR');
  const aliases = {
    guc: 'str', güç: 'str', str: 'str',
    ceviklik: 'agi', çeviklik: 'agi', agi: 'agi', nisan: 'aim', nişan: 'aim', aim: 'aim',
    dayaniklilik: 'end', dayanıklılık: 'end', day: 'end', end: 'end',
    zeka: 'int', zekâ: 'int', int: 'int',
    karizma: 'cha', cha: 'cha',
    kontrol: 'ctrl', ctrl: 'ctrl', irade: 'wil', wil: 'wil'
  };
  const mapped = aliases[low] || low;
  return ALL_STAT_KEYS.includes(mapped) ? mapped : 'agi';
}

function buildSoloEnemies(state) {
  const tokens = Array.isArray(state?.tacticalMap?.tokens) ? state.tacticalMap.tokens : [];
  const enemies = tokens.filter((t) => t && t.side === 'enemy' && t.alive !== false && !state?.players?.[t.id]);
  if (enemies.length) {
    return enemies.map((t) => ({
      id: t.id,
      name: t.label || t.id,
      agi: 1,
      hp: Number.isFinite(Number(t.hp)) ? Number(t.hp) : 10,
      maxHp: Number.isFinite(Number(t.maxHp)) ? Number(t.maxHp) : 10,
      cover: t.cover || 'open',
      alive: true
    }));
  }
  return [{ id: 'solo_guard', name: 'Test Asayiş Nöbetçisi', agi: 1, hp: 10, maxHp: 10, cover: 'half', alive: true }];
}

function updateSoloInitiative(state) {
  const combat = state.combat;
  const previous = combat.initiativeRolls ?? combat.order ?? [];
  const rolledIds = new Set(previous.map(({ id }) => id));
  const participants = new Set();
  const arrivals = [];
  const enter = (id, name, side, agi) => {
    participants.add(id);
    if (rolledIds.has(id)) return;
    const natural = d20();
    arrivals.push({ id, name, side, natural, agi, total: natural + agi });
  };
  for (const p of Object.values(state.players || {})) {
    if (!p || p.alive === false || p.afk) continue;
    enter(p.id, p.name || p.id, 'ally', statModOf(p, 'agi'));
  }
  for (const e of combat.enemies) {
    if (!e || e.alive === false) continue;
    enter(e.id, e.name, 'enemy', Number(e.agi) || 0);
  }
  arrivals.sort((a, b) => b.total - a.total || b.agi - a.agi);
  combat.initiativeRolls = [...previous, ...arrivals].sort((a, b) => b.total - a.total);
  combat.order = combat.initiativeRolls.filter(({ id }) => participants.has(id));
}

function startSoloCombat(state) {
  state.combat = { active: true, round: 1, enemies: buildSoloEnemies(state) };
  updateSoloInitiative(state);
}

function advanceSoloPatrols(state) {
  const tm = state?.tacticalMap;
  if (!tm || !Array.isArray(tm.tokens) || state.combat?.active) return;
  for (const t of tm.tokens) {
    if (!t || t.side !== 'enemy' || t.alive === false || !Array.isArray(t.patrol) || !t.patrol.length) continue;
    const idx = (Number(t.patrolNext) || 0) % t.patrol.length;
    const stop = t.patrol[idx];
    t.x = stop.x;
    t.y = stop.y;
    if (Number.isFinite(Number(stop.facing))) t.facing = Number(stop.facing);
    t.patrolNext = (idx + 1) % t.patrol.length;
    if (t.id === 'pk_drone') {
      const zone = (tm.zones || []).find((z) => z?.id === 'drone_scan');
      if (zone) {
        zone.x = clamp(stop.x - 6, 8, 92);
        zone.y = clamp(stop.y, 8, 58);
      }
    }
  }
}

function advanceConvoyCloser(state, stepX = 11) {
  const tm = state?.tacticalMap;
  if (!tm) return false;
  const van = (tm.props || []).find((p) => p?.id === 'van');
  if (!van || Number(van.x) >= 44) return false;
  const dx = Math.min(stepX, 44 - Number(van.x));
  van.x = clamp(Number(van.x) + dx, 10, 88);
  for (const tok of tm.tokens || []) {
    if (!tok) continue;
    if (tok.id === 'marek' || tok.side === 'player' || state.players?.[tok.id]) {
      tok.x = clamp(Number(tok.x) + dx, 6, 62);
    }
  }
  return true;
}

function applyNaturalAction(state, playerId, rawText, me, notes) {
  const low = rawText.toLocaleLowerCase('tr-TR');
  const queueRoll = (stat, dc, reason, soloMeta) => {
    if (!Array.isArray(state.pendingRolls)) state.pendingRolls = [];
    state.pendingRolls.push({
      id: uid('sroll'),
      playerId,
      playerName: me?.name || playerId,
      stat,
      statLabel: STAT_LABELS[stat] || stat.toUpperCase(),
      dc,
      contested: false,
      reason,
      tags: [],
      resolved: false,
      result: null,
      soloMeta
    });
  };

  // 1) Saldırı / Çatışma niyeti
  if (/(?:ateş|ates|vur|saldır|saldir|sık|sik|nişan|nisan|tüfek|tufek|tabanca|kasatura|bıçak|bicak|bomba)/i.test(low)) {
    const started = !state.combat?.active;
    if (started) {
      startSoloCombat(state);
      if (state.scene) state.scene.title = '3. Bulvar — Çatışma Başladı!';
    }
    const target = (state.combat?.enemies || []).find((e) => e && e.alive !== false) || null;
    const isMelee = /kasatura|bıçak|bicak|yumruk|yakın/i.test(low);
    const stat = isMelee ? 'str' : 'agi';
    queueRoll(stat, 12, target ? `${target.name} hedefine saldırı` : 'Saldırı', { kind: 'attack', targetId: target?.id });
    return {
      narration: started
        ? `Silah sesleri yağmuru yarıyor! Barikatın ardındaki ${target?.name || 'Asayiş devriyesi'} siper alıp karşılık vermeye hazırlanıyor.`
        : `${me?.firstName || 'Ekip'} ateşe karşılık veriyor; hedefteki ${target?.name || 'düşman'} siper değiştirmeye çalışıyor.`,
      npc: { speaker: 'ASAYİŞ DEVRİYESİ', text: '"Ateş açtılar! Birimler 3. Bulvara destek gönderin!"' }
    };
  }

  // 2) Araç / Yaklaşma / İlerleme
  if (/(?:araba|minibüs|minibus|kamyonet|yaklaş|yaklas|sür|sur|ilerle|geç|gec|koş|kos|yürü|yuru|git)/i.test(low)) {
    const moved = advanceConvoyCloser(state, 12);
    const prog = tickSoloClock(state, 'pass_checkpoint', 1);
    if (moved && state.scene) {
      state.scene.title = '3. Bulvar — Barikat Hattına Yaklaşma';
      state.scene.subtitle = 'Sektör 04 · Projektör Menzili · Yarım Siper';
    }
    if (prog && prog.filled >= prog.segments) {
      if (state.scene) state.scene.title = 'Kuzey Viyadüğü — Kontrol Noktası Aşıldı!';
      return {
        narration: 'Minibüs projektörlerin arasından sıyrılıp barikatın yan boşluğundan Kuzey Viyadüğüne doğru hızlanıyor!',
        npc: { speaker: 'Marek', portrait: 'assets/npc_marek.jpg', text: '"Güzel, geçtik! Şimdi nefes alın, viyadükten sonra HQ girişine ineceğiz."' }
      };
    }
    return {
      narration: moved
        ? 'Marek vitesi ikiye atıp minibüsü ıslak asfaltta barikata doğru kaydırıyor. Tarama dronu hemen önünüzde kırmızı ışığını gezdiriyor.'
        : 'Barikatın dibindesiniz; beton blokların ardındaki nöbetçi el fenerini aracın camına tutuyor.',
      npc: { speaker: 'Marek', portrait: 'assets/npc_marek.jpg', text: '"Elleri görünür yerde tutun, kırk metre kaldı. Sürüp geçelim mi yoksa biriniz oyalasın mı?"' }
    };
  }

  // 3) Gizlilik / Ara sokak / Süzülme
  if (/(?:gizlen|saklan|süzül|suzul|sessiz|çaktırmadan|caktirmadan|sürün|surun|ara sokak|kaç|kac)/i.test(low)) {
    if (me) me.cover = 'half';
    const tok = ensurePlayerToken(state, playerId);
    if (tok) {
      tok.x = clamp(Number(tok.x) + 4, 8, 90);
      tok.y = clamp(Number(tok.y) - 6, 8, 58);
    }
    queueRoll('agi', 12, 'Gölgelerden sessizce süzülme', { kind: 'stealth' });
    return {
      narration: 'Yağmurun ve devrik otobüsün gölgesini kullanarak yan hatta kayıyorsun. Dronun tarama konisi tam üzerinden geçmek üzere.'
    };
  }

  // 4) Konuşma / İkna / Blöf / Kimlik
  if (/(?:konuş|konus|ikna|blöf|blof|sor|seslen|bağır|bagir|pazarlık|pazarlik|kimlik|belge|selam)/i.test(low)) {
    queueRoll('cha', 12, 'Asayiş devriyesini oyalama / ikna', { kind: 'social' });
    return {
      narration: 'Barikatın önündeki piyade tüfeğini hafifçe indirip şüphecilikle yaklaşıyor.',
      npc: { speaker: 'ASAYİŞ DEVRİYESİ', text: '"Sokağa çıkma kısıtlamasına on dakika kaldı. Kimlikler ve taşıma izni?"' }
    };
  }

  // 5) İnceleme / Hack / Dinleme
  if (/(?:incele|bak|tara|ara|dinle|hack|terminal|kablo|frekans|gözetle|gozetle)/i.test(low)) {
    queueRoll('int', 12, 'Çevreyi / tarama frekansını inceleme', { kind: 'intel' });
    return {
      narration: 'Yağmur altında projektörlerin kör noktalarını ve dronun dönüş ritmini dikkatle ölçüyorsun.'
    };
  }

  // 6) Genel eylem — sahne yine de canlı tepki verir
  const turn = state.turnNumber || 1;
  if (notes.length) {
    return { narration: `Tur #${turn} işlendi.` };
  }
  const reactions = [
    {
      narration: 'Şiddetli yağmur aracın tavanını dövüyor. Tarama dronu caddenin ortasında yön değiştirirken barikatın arkasındaki nöbetçi telsizine bir şeyler mırıldanıyor.',
      npc: { speaker: 'Marek', portrait: 'assets/npc_marek.jpg', text: '"Zaman daralıyor, devriye devir teslimi başlamadan bir hamle yapalım."' }
    },
    {
      narration: 'Dev ekrandaki Chairman Solberg yayını cızırtıyla kesilip geri geliyor. Sokaktaki kalabalık barikatın önüne doğru sıkışırken görüş hattında kısa bir boşluk açılıyor.'
    }
  ];
  return reactions[turn % reactions.length];
}

function runSoloEnemyCombatTurn(state, me) {
  if (!state.combat?.active || !me || me.alive === false) return null;
  const living = (state.combat.enemies || []).filter((e) => e && e.alive !== false);
  if (!living.length) return null;
  const shooter = living[0];
  const nat = d20();
  if (nat < 10) {
    return `🔫 ${shooter.name} ateş açtı ama mermiler siperin üstünden geçti.`;
  }
  const soak = (SOLO_COVER_SOAK[me.cover || 'open'] || 0) + armorOf(me);
  const net = Math.max(0, 3 - soak);
  me.hp = Math.max(0, (me.hp ?? 10) - net);
  return net > 0
    ? `💥 ${shooter.name} ateşi isabet etti (${soak} emildi) → −${net} HP (${me.hp}/${me.maxHp}).`
    : `🛡️ ${shooter.name} ateş etti ama ${me.cover === 'full' ? 'tam siper' : 'siper + zırh'} hasarı sıfırladı!`;
}

/**
 * Tek kişilik önizlemede kampanyayı Tur #1 olarak başlatır.
 */
export function soloStartCampaign(state, playerId) {
  if (!state) return state;
  state.turnNumber = Math.max(1, Number(state.turnNumber) || 0);
  state.phase = 'playing';
  if (state.scene) {
    state.scene.title = '3. Bulvar Kontrol Noktası — Yaklaşma';
    state.scene.subtitle = 'Sektör 04 · Asayiş Barikatı · Yağmurlu Gece';
  }
  if (state.tacticalMap) {
    const drone = (state.tacticalMap.tokens || []).find((t) => t?.id === 'pk_drone');
    if (drone && !Array.isArray(drone.patrol)) {
      drone.patrol = DRONE_PATROL.map((s) => ({ ...s }));
      drone.patrolNext = 1;
    }
  }
  ensureClock(state, 'pass_checkpoint', 'Kontrol Noktasını Geç', 'progress', 4, 0);
  ensureClock(state, 'checkpoint_alert', 'Asayiş Şüphesi', 'danger', 4, 0);
  ensurePlayerToken(state, playerId);
  for (const p of Object.values(state.players || {})) {
    if (!p) continue;
    p.ready = false;
    p.draftAction = '';
    if (p.id !== playerId) ensurePlayerToken(state, p.id);
  }
  const mates = Object.values(state.players || {}).filter((p) => p && p.id !== playerId && p.alive !== false);
  const mateNote = mates.length ? ` Ekip (${mates.map((m) => m.firstName || m.name).join(', ')}) araçta hazır.` : '';
  pushFeed(state, {
    type: 'narration',
    speaker: 'DUMMY GM (ÖNİZLEME)',
    text: `Minibüs ıslak asfaltta ilerliyor.${mateNote} İleride 3. Bulvar barikatı ve tarama dronu var — hamleni yaz ("arabayı yaklaştır", "gizlice süzül", "ateş et", "konuş"...) ya da komutlar için /yardim yaz.`
  });
  pushFeed(state, {
    type: 'npc',
    speaker: 'Marek',
    portrait: 'assets/npc_marek.jpg',
    text: '"İleride barikat var. Dron caddeyi tarıyor — ne yapıyoruz?"'
  });
  pushFeed(state, {
    type: 'system',
    speaker: 'ÖNİZLEME REHBERİ',
    text: SOLO_HELP_TEXT
  });
  return state;
}

/**
 * Tek kişilik önizlemede oyuncunun turunu ve dummy takım üyelerinin hamlelerini yerel işler.
 */
export function soloSubmitTurn(state, playerId, { text = '', coverIntent = null, whispersByPlayer = null } = {}) {
  if (!state) return { ok: false };
  const me = state.players?.[playerId];
  const rawText = String(text || me?.draftAction || '').trim();
  const nextTurn = (Number(state.turnNumber) || 0) + 1;
  state.turnNumber = nextTurn;
  state.noiseEvents = [];
  state.squadEffects = [];

  if (me) {
    if (rawText) {
      pushFeed(state, {
        type: 'action',
        speaker: me.name || 'Direnişçi',
        portrait: me.portrait || null,
        text: rawText
      });
    }

    const sceneMax = state.scene?.coverAvailable === 'none' ? 'open' : (SOLO_COVERS.has(state.scene?.coverAvailable) ? state.scene.coverAvailable : 'half');
    const wantCover = SOLO_COVERS.has(coverIntent) ? coverIntent : (SOLO_COVERS.has(me.coverIntent) ? me.coverIntent : null);
    if (wantCover) {
      me.cover = SOLO_COVER_RANK[wantCover] <= SOLO_COVER_RANK[sceneMax] ? wantCover : sceneMax;
    }

    if (state.combat?.active && me.moveIntent) {
      const tm = state.tacticalMap;
      const tok = ensurePlayerToken(state, playerId);
      if (tm && tok) {
        const res = resolveCommittedMove({
          from: { x: tok.x, y: tok.y },
          to: me.moveIntent,
          budgetM: moveBudgetM(me),
          props: tm.props || []
        });
        if (res) {
          tok.x = res.x;
          tok.y = res.y;
        }
      }
    }

    if (me.pendingUse?.itemId) {
      const idx = (me.inventory || []).findIndex((i) => i && i.id === me.pendingUse.itemId);
      const target = state.players?.[me.pendingUse.targetId || playerId] || me;
      if (idx >= 0) {
        const it = me.inventory[idx];
        const rule = itemRule(it);
        if (typeof it.uses === 'number') {
          it.uses = Math.max(0, it.uses - 1);
          if (it.uses <= 0) me.inventory.splice(idx, 1);
        }
        if (rule?.heal) target.hp = Math.min(target.maxHp || 12, (target.hp || 0) + rule.heal);
        if (rule?.stress) target.stress = Math.max(0, (target.stress || 0) + rule.stress);
        const targetNote = target.id !== me.id ? ` → ${target.name}` : '';
        pushFeed(state, { type: 'system', speaker: 'EŞYA', text: `🎒 ${me.name}: ${it.name}${targetNote} kullanıldı.` });
      }
      me.pendingUse = null;
    }

    me.ready = false;
    me.draftAction = '';
    me.coverIntent = null;
    me.moveIntent = null;
    me.assistTarget = null;
  }

  let whispered = false;
  const combatBefore = state.combat;
  let usedSlashCommand = false;
  const notes = [];

  if (rawText) {
    if (/(?:^|\s)\/(?:yardim|yardım|help)\b/i.test(rawText)) {
      usedSlashCommand = true;
      pushFeed(state, { type: 'system', speaker: 'DUMMY GM YARDIM', text: SOLO_HELP_TEXT });
    }

    const squadMatch = rawText.match(/(?:^|\s)\/(?:ekip|squad)(?:\s+(\d+))?/i);
    if (squadMatch) {
      usedSlashCommand = true;
      const want = Math.max(0, Math.min(SOLO_BOT_POOL.length, Number(squadMatch[1] ?? 2)));
      soloEnsureTeammates(state, playerId, want);
      notes.push(`👥 Önizleme ekibi güncellendi: ${want} dummy üye (toplam ${Object.keys(state.players || {}).length} kişi).`);
    }

    const rollMatch = rawText.match(/(?:^|\s)\/(?:zar|roll)(?:\s+([a-zçğıöşü]+))?(?:\s+(\d+))?/i);
    if (rollMatch && me) {
      usedSlashCommand = true;
      const stat = parseStatToken(rollMatch[1]);
      const dc = Math.max(5, Math.min(30, Number(rollMatch[2]) || 13));
      const rollObj = {
        id: uid('sroll'),
        playerId,
        playerName: me.name || playerId,
        stat,
        statLabel: STAT_LABELS[stat] || stat.toUpperCase(),
        dc,
        contested: false,
        reason: `Dummy GM test zarı (${STAT_LABELS[stat] || stat})`,
        tags: [],
        resolved: false,
        result: null
      };
      if (!Array.isArray(state.pendingRolls)) state.pendingRolls = [];
      state.pendingRolls.push(rollObj);
      notes.push(`🎲 ${STAT_LABELS[stat] || stat} zarı açıldı (DC ${dc}).`);
    }

    if (/(?:^|\s)\/(?:catisma|çatışma|combat)\b/i.test(rawText)) {
      usedSlashCommand = true;
      if (!state.combat?.active) {
        startSoloCombat(state);
        notes.push('⚔️ Çatışma ve inisiyatif sırası başlatıldı.');
      }
    }

    if (/(?:^|\s)\/(?:bitir-catisma|bitir-çatışma|baris|barış|endcombat)\b/i.test(rawText)) {
      usedSlashCommand = true;
      state.combat = null;
      notes.push('🏁 Çatışma sonlandırıldı.');
    }

    const dmgMatch = rawText.match(/(?:^|\s)\/(?:hasar|damage)(?:\s+(\d+))?/i);
    if (dmgMatch && me) {
      usedSlashCommand = true;
      const raw = Math.max(1, Math.min(20, Number(dmgMatch[1]) || 3));
      const soak = (SOLO_COVER_SOAK[me.cover || 'open'] || 0) + armorOf(me);
      const net = Math.max(0, raw - soak);
      me.hp = Math.max(0, (me.hp ?? 10) - net);
      notes.push(`💥 ${raw} ham hasar (${soak} emildi) → −${net} HP (${me.hp}/${me.maxHp}).`);
    }

    const stressMatch = rawText.match(/(?:^|\s)\/(?:stres|stress)(?:\s+(\d+))?/i);
    if (stressMatch && me) {
      usedSlashCommand = true;
      const amt = Math.max(1, Math.min(10, Number(stressMatch[1]) || 2));
      me.stress = Math.min(maxStressOf(me), (me.stress || 0) + amt);
      notes.push(`😰 +${amt} Stres (${me.stress}/${maxStressOf(me)}).`);
    }

    if (/(?:^|\s)\/(?:iyiles|iyileş|heal)\b/i.test(rawText) && me) {
      usedSlashCommand = true;
      me.hp = Math.min(me.maxHp || 12, (me.hp ?? 0) + 5);
      me.stress = Math.max(0, (me.stress || 0) - 3);
      notes.push(`🩹 İyileşme uygulandı (HP ${me.hp}/${me.maxHp}, Stres ${me.stress}).`);
    }

    if (/(?:^|\s)\/(?:kapi|kapı|door)\b/i.test(rawText) && state.tacticalMap) {
      usedSlashCommand = true;
      if (!Array.isArray(state.tacticalMap.props)) state.tacticalMap.props = [];
      const pos = playerTacticalPos(state.tacticalMap, playerId, Object.values(state.players || {}));
      const x = clamp((pos?.x ?? 30) + 4.5, 8, 92);
      const y = clamp(pos?.y ?? 35, 8, 58);
      state.tacticalMap.props.push({
        id: `solo_door_${nextTurn}`,
        label: `Test Kapısı #${nextTurn}`,
        kind: 'door',
        locked: true,
        creaky: true,
        x,
        y,
        w: 6,
        h: 2.2,
        desc: 'Önizleme modunda Dummy GM tarafından eklenen kilitli test kapısı.'
      });
      notes.push('🚪 Yanına kilitli bir test kapısı eklendi.');
    }

    const stealthMatch = rawText.match(/(?:^|\s)\/(?:gizlilik|stealth)(?:\s+(kapat|off|ac|aç|on))?/i);
    if (stealthMatch && state.tacticalMap) {
      usedSlashCommand = true;
      const arg = (stealthMatch[1] || '').toLocaleLowerCase('tr-TR');
      state.tacticalMap.stealth = !(arg === 'kapat' || arg === 'off');
      notes.push(state.tacticalMap.stealth ? '🤫 Gizlilik modu açıldı.' : '🤫 Gizlilik modu kapatıldı.');
    }

    const fogMatch = rawText.match(/(?:^|\s)\/(?:sis|fog)(?:\s+(kapat|off|ac|aç|on))?/i);
    if (fogMatch && state.tacticalMap) {
      usedSlashCommand = true;
      const arg = (fogMatch[1] || '').toLocaleLowerCase('tr-TR');
      state.tacticalMap.fog = !(arg === 'kapat' || arg === 'off');
      notes.push(state.tacticalMap.fog ? '🌫️ Savaş sisi açıldı.' : '🌫️ Savaş sisi kapatıldı.');
    }

    const whisperMatch = rawText.match(/(?:^|\s)\/(?:fisilti|fısıltı|whisper)(?:\s+(?!\/)((?:(?!\s+\/[a-zçğıöşü])[^\n])+))?/i);
    if (whisperMatch && whispersByPlayer) {
      usedSlashCommand = true;
      const wText = (whisperMatch[1] || 'Telsizden sana özel bir test fısıltısı geldi.').trim().slice(0, 400);
      if (!Array.isArray(whispersByPlayer[playerId])) whispersByPlayer[playerId] = [];
      whispersByPlayer[playerId].push({
        id: uid('swh'),
        turn: nextTurn,
        timestamp: new Date().toISOString(),
        from: '🤖 DUMMY GM',
        text: wText
      });
      whispered = true;
      notes.push('🤫 Gizli fısıltı gönderildi.');
    }

    if (/(?:^|\s)\/(?:sayac|sayaç|clock)\b/i.test(rawText)) {
      usedSlashCommand = true;
      if (!Array.isArray(state.clocks)) state.clocks = [];
      const open = state.clocks.find((c) => c.filled < c.segments);
      if (open) {
        open.filled = Math.min(open.segments, open.filled + 1);
        notes.push(`⏱️ Sayaç ilerledi: ${open.label} (${open.filled}/${open.segments}).`);
      } else {
        state.clocks.push({ id: `solo_clock_${nextTurn}`, label: 'Test Alarm Sayacı', kind: 'danger', segments: 4, filled: 1 });
        notes.push('⏱️ Test sayacı eklendi (1/4).');
      }
    }
  }

  // Dummy takım üyeleri bu tur için kısa hamle yazar; gerekirse yaralı oyuncuya destek verir
  let assistedMe = false;
  for (const p of Object.values(state.players || {})) {
    if (!p || p.id === playerId || !p.isDummyBot || p.alive === false || p.afk) continue;
    p.ready = false;
    p.draftAction = '';
    p.cover = state.combat?.active ? (state.scene?.coverAvailable === 'none' ? 'open' : 'half') : p.cover;
    const tpl = SOLO_BOT_POOL.find((b) => b.id === p.id);
    if (tpl) {
      const pool = state.combat?.active ? tpl.combatLines : tpl.exploreLines;
      let botText = pool[(nextTurn + tpl.name.length) % pool.length];
      if (!assistedMe && me && (me.hp ?? 12) <= Math.floor((me.maxHp || 12) * 0.6)) {
        assistedMe = true;
        state.squadEffects.push({ kind: 'assist', targetPlayerId: playerId, byPlayerId: p.id, by: p.name, source: `Destek (${p.firstName || p.name})`, turn: nextTurn });
        botText = `${me.firstName || me.name} için açı kapatıp destek veriyorum!  [🤝 Destek: ${me.name}]`;
      }
      pushFeed(state, { type: 'action', speaker: p.name, portrait: p.portrait || null, text: botText });
    }
  }

  // Devriyeleri ilerlet (çatışma yoksa)
  advanceSoloPatrols(state);

  // Doğal hamlelere GM tepkisi üret (sadece slash komutu yazılmadıysa veya ek bağlam varsa)
  let reaction = null;
  if (!usedSlashCommand) {
    reaction = applyNaturalAction(state, playerId, rawText, me, notes);
  }

  if (state.combat?.active && state.combat === combatBefore) {
    state.combat.round = (state.combat.round || 1) + 1;
    updateSoloInitiative(state);
    const hasPendingNow = (state.pendingRolls || []).some((r) => !r.resolved);
    if (!hasPendingNow) {
      const enemyLine = runSoloEnemyCombatTurn(state, me);
      if (enemyLine) notes.push(enemyLine);
    }
  }

  const narrText = reaction?.narration
    ? [reaction.narration, ...notes].join('\n')
    : [`🤖 [Tur #${nextTurn}] ${rawText ? `"${rawText.slice(0, 120)}"` : 'Tur ilerletildi.'}`, ...notes].join('\n');

  pushFeed(state, {
    type: 'narration',
    speaker: 'DUMMY GM (ÖNİZLEME)',
    text: narrText
  });
  if (reaction?.npc) {
    pushFeed(state, {
      type: 'npc',
      speaker: reaction.npc.speaker,
      portrait: reaction.npc.portrait || null,
      text: reaction.npc.text
    });
  }

  const hasPending = (state.pendingRolls || []).some((r) => !r.resolved);
  state.phase = hasPending ? 'awaiting_roll' : 'playing';
  return { ok: true, whispered };
}

/**
 * Tek kişilik önizlemede yerel zar atışı tamamlanınca sonucu akışa ve oyun durumuna işler.
 */
export function soloAfterRoll(state, rollId) {
  if (!state) return state;
  const rolls = Array.isArray(state.pendingRolls) ? state.pendingRolls : [];
  const target = rolls.find((r) => r && r.id === rollId) || rolls.find((r) => r?.resolved);
  const me = target?.playerId ? state.players?.[target.playerId] : null;
  if (target?.result) {
    const res = target.result;
    const ok = Boolean(res.success);
    const meta = target.soloMeta || {};
    const extras = [];

    if (meta.kind === 'attack' && state.combat?.active) {
      const enemy = (state.combat.enemies || []).find((e) => e && e.id === meta.targetId && e.alive !== false)
        || (state.combat.enemies || []).find((e) => e && e.alive !== false);
      if (ok && enemy) {
        const dmg = res.natural === 20 ? 8 : 5;
        enemy.hp = Math.max(0, (enemy.hp ?? 10) - dmg);
        if (enemy.hp <= 0) {
          enemy.alive = false;
          const tok = (state.tacticalMap?.tokens || []).find((t) => t?.id === enemy.id);
          if (tok) tok.alive = false;
          extras.push(`💥 ${enemy.name} −${dmg} HP alarak devre dışı kaldı!`);
        } else {
          extras.push(`🎯 ${enemy.name} −${dmg} HP aldı (kalan ${enemy.hp}/${enemy.maxHp || 10}).`);
        }
        const remaining = (state.combat.enemies || []).filter((e) => e && e.alive !== false);
        if (remaining.length === 0) {
          state.combat = null;
          tickSoloClock(state, 'pass_checkpoint', 2);
          if (state.scene) state.scene.title = '3. Bulvar — Tehdit Temizlendi!';
          extras.push('🏁 Tüm düşmanlar saf dışı — çatışma bitti!');
        } else if (enemy.alive === false) {
          updateSoloInitiative(state);
        }
      } else if (!ok) {
        const enemyLine = runSoloEnemyCombatTurn(state, me);
        if (enemyLine) extras.push(enemyLine);
      }
    } else if (meta.kind === 'stealth') {
      if (ok) {
        tickSoloClock(state, 'pass_checkpoint', 1);
        extras.push('🤫 Gölgede kalarak ilerledin; kimse fark etmedi.');
      } else {
        const alert = tickSoloClock(state, 'checkpoint_alert', 1);
        if (me) me.stress = Math.min(maxStressOf(me), (me.stress || 0) + 1);
        extras.push('🚨 Tarama ışığı üstünden geçti! +1 Stres ve Asayiş Şüphesi arttı.');
        if (alert && alert.filled >= alert.segments && !state.combat?.active) {
          startSoloCombat(state);
          extras.push('⚔️ Şüphe doldu — çatışma başladı!');
        }
      }
    } else if (meta.kind === 'social') {
      if (ok) {
        tickSoloClock(state, 'pass_checkpoint', 1);
        extras.push('🗣️ Nöbetçi ikna olup yolu kısmen açtı.');
      } else {
        tickSoloClock(state, 'checkpoint_alert', 1);
        extras.push('⚠️ Nöbetçi ikna olmadı, telsizine uzandı (+1 Asayiş Şüphesi).');
      }
    } else if (meta.kind === 'intel') {
      if (ok) {
        tickSoloClock(state, 'pass_checkpoint', 1);
        extras.push('🔍 Dronun 4 saniyelik kör noktasını tespit ettin!');
      } else {
        if (me) me.stress = Math.min(maxStressOf(me), (me.stress || 0) + 1);
        extras.push('📡 Yağmur ve parazit yüzünden net veri alamadın (+1 Stres).');
      }
    }

    const verdict = res.natural === 20 ? 'KRİTİK BAŞARI 🌟' : res.natural === 1 ? 'KRİTİK HATA 💀' : ok ? 'BAŞARILI ✓' : 'BAŞARISIZ ✗';
    pushFeed(state, {
      type: 'narration',
      speaker: 'DUMMY GM (ÖNİZLEME)',
      text: [`🎲 Zar (${target.reason || target.statLabel || target.stat}): ${res.natural} → toplam ${res.total}${target.dc ? ` / DC ${target.dc}` : ''} — ${verdict}`, ...extras].join('\n')
    });
  }
  state.pendingRolls = rolls.filter((r) => r && !r.resolved);
  state.phase = state.pendingRolls.length > 0 ? 'awaiting_roll' : 'playing';
  return state;
}

/**
 * Tek kişilik önizlemede kapı açma/kapama/kilit kurcalama ve nesne etkileşimi.
 */
export function soloInteract(state, playerId, targetId) {
  const block = exploreBlockReason(state, playerId);
  if (block) return { ok: false, error: block.applies ? block.reason : 'Etkileşim yalnız çatışma dışında, keşif sırasında yapılabilir.' };
  const tm = state?.tacticalMap;
  const player = state?.players?.[playerId];
  if (!tm || !player) return { ok: false, error: 'Kroki hazır değil.' };
  const pos = playerTacticalPos(tm, playerId, Object.values(state.players || {}));
  const dist = pos ? distanceToTacticalTarget(tm, targetId, pos) : null;
  if (dist !== null && dist * TACTICAL_M_PER_UNIT > INTERACT_REACH_M) {
    return { ok: false, error: `Önce yanına yürü (~${Math.round(dist * TACTICAL_M_PER_UNIT)} m uzaktasın, en fazla ${INTERACT_REACH_M} m).` };
  }

  const door = (Array.isArray(tm.props) ? tm.props : []).find((p) => isSoloDoor(p) && p.id === targetId);
  if (door) {
    const label = door.label || door.id;
    const name = player.name || player.id;
    if (door.open) {
      delete door.open;
      pushFeed(state, { type: 'system', speaker: '🚪 KAPI', text: `${name} kapattı: ${label}.` });
      return { ok: true, action: 'close' };
    }
    if (door.locked) {
      const nat = d20();
      const mod = statModOf(player, door.lockStat || 'agi');
      const dc = door.lockDc || SOLO_DOOR_LOCK_DC;
      const total = nat + mod;
      const ok = nat === 20 || (nat !== 1 && total >= dc);
      pushFeed(state, {
        type: 'system',
        speaker: '🔒 KİLİT',
        text: `${name} kilidi kurcalıyor (${label}): ${nat}${mod >= 0 ? `+${mod}` : mod}=${total} (DC ${dc}) — ${ok ? 'kilit açıldı!' : 'direndi, ses çıktı!'}`
      });
      if (!ok) {
        if (!Array.isArray(state.noiseEvents)) state.noiseEvents = [];
        state.noiseEvents.push({ x: Number(door.x), y: Number(door.y), rM: SOLO_DOOR_FAIL_NOISE_M, label: `${label}: kilit tıkırdadı.`, turn: state.turnNumber || 0 });
        return { ok: true, action: 'pick_failed' };
      }
      delete door.locked;
    }
    door.open = true;
    pushFeed(state, { type: 'system', speaker: '🚪 KAPI', text: `${name} açtı: ${label}.` });
    if (door.creaky) {
      if (!Array.isArray(state.noiseEvents)) state.noiseEvents = [];
      state.noiseEvents.push({ x: Number(door.x), y: Number(door.y), rM: SOLO_DOOR_CREAK_NOISE_M, label: `${label} gıcırdadı.`, turn: state.turnNumber || 0 });
    }
    return { ok: true, action: 'open' };
  }

  const inter = (Array.isArray(tm.interactables) ? tm.interactables : []).find((i) => i && i.target === targetId);
  if (!inter) return { ok: false, error: 'Etkileşilebilir nesne bulunamadı.' };
  pushFeed(state, { type: 'system', speaker: '✋ ETKİLEŞİM', text: `${player.name || player.id}: ${inter.verb || 'Etkileşti'} (${targetId}).` });
  return { ok: true, action: 'interact' };
}

/**
 * Tek kişilik önizlemede taş atma (krokide ses halkası çizer).
 */
export function soloThrow(state, playerId, pt, maxRangeM = 12) {
  const block = exploreBlockReason(state, playerId);
  if (block) return { ok: false, error: block.applies ? block.reason : 'Taş yalnız çatışma dışında, keşif sırasında atılır.' };
  const tm = state?.tacticalMap;
  const player = state?.players?.[playerId];
  const pos = tm ? playerTacticalPos(tm, playerId, Object.values(state.players || {})) : null;
  const distM = pos ? Math.hypot(pt.x - pos.x, pt.y - pos.y) * TACTICAL_M_PER_UNIT : 0;
  if (distM > maxRangeM) return { ok: false, error: `O kadar uzağa atamazsın (~${Math.round(distM)} m, en fazla ${maxRangeM} m).` };
  if (!Array.isArray(state.noiseEvents)) state.noiseEvents = [];
  state.noiseEvents.push({
    x: clamp(pt.x, 1, 99),
    y: clamp(pt.y, 1, 65),
    rM: 8,
    label: 'Taş sesi',
    by: playerId,
    kind: 'stone',
    turn: state.turnNumber || 0
  });
  pushFeed(state, { type: 'system', speaker: '🪨 TAŞ', text: `${player?.name || playerId} bir taş fırlattı (~${Math.round(distM)} m).` });
  return { ok: true };
}

/** Tek kişilik önizlemede takım arkadaşına eşya devri. */
export function soloTransferItem(state, fromId, toId, itemId) {
  if (state?.phase !== 'playing') return { ok: false, error: 'Eşya paylaşımı yalnızca Oyuncu Turu aşamasında yapılabilir.' };
  const fromP = state.players?.[fromId];
  const toP = state.players?.[toId];
  if (!fromP || !toP || fromP.alive === false || toP.alive === false) return { ok: false, error: 'Yalnızca hayattaki oyuncular arasında eşya aktarılabilir.' };
  if ((fromP.hp ?? 1) <= 0) return { ok: false, error: 'Can çekişen bir oyuncu eşya aktaramaz.' };
  if (!Array.isArray(fromP.inventory)) fromP.inventory = [];
  if (!Array.isArray(toP.inventory)) toP.inventory = [];
  const idx = fromP.inventory.findIndex((i) => i && i.id === itemId);
  if (idx < 0) return { ok: false, error: 'Bu eşya envanterinde bulunamadı.' };
  const candidate = fromP.inventory[idx];
  const fit = canFitInLoadout(toP.inventory, candidate);
  if (!fit.ok) return { ok: false, error: fit.reason };
  const [item] = fromP.inventory.splice(idx, 1);
  if (fromP.pendingUse?.itemId === item.id) fromP.pendingUse = null;
  const same = typeof item.uses === 'number' ? toP.inventory.find((i) => i && i.id === item.id && typeof i.uses === 'number') : null;
  if (same) same.uses += item.uses;
  else toP.inventory.push(item);
  pushFeed(state, { type: 'system', speaker: 'EKİP PAYLAŞIMI', text: `🤝 ${fromP.name} → ${toP.name}: ${item.name}` });
  return { ok: true, itemName: item.name };
}

/** Tek kişilik önizlemede envanterden eşya bırakma. */
export function soloDropItem(state, playerId, itemId) {
  if (state?.phase !== 'playing') return { ok: false, error: 'Eşya bırakma yalnızca Oyuncu Turu aşamasında yapılabilir.' };
  const p = state.players?.[playerId];
  if (!p || p.alive === false) return { ok: false, error: 'Oyuncu bulunamadı.' };
  const idx = (p.inventory || []).findIndex((i) => i && i.id === itemId);
  if (idx < 0) return { ok: false, error: 'Bu eşya envanterinde bulunamadı.' };
  if (p.inventory[idx].type === 'intel') return { ok: false, error: 'Belgeler & istihbarat bırakılmaz.' };
  const [item] = p.inventory.splice(idx, 1);
  if (p.pendingUse?.itemId === item.id) p.pendingUse = null;
  pushFeed(state, { type: 'system', speaker: 'TEÇHİZAT', text: `📦 ${p.name} bıraktı: ${item.name}` });
  return { ok: true, itemName: item.name };
}

/** Tek kişilik önizlemede ortak kasaya eşya koyma. */
export function soloStashPut(state, playerId, itemId) {
  if (state?.phase !== 'playing') return { ok: false, error: 'Kasa yalnızca Oyuncu Turu aşamasında kullanılabilir.' };
  if (!state.stash?.accessible) return { ok: false, error: 'Ortak kasa şu an erişilebilir değil.' };
  const p = state.players?.[playerId];
  if (!p || p.alive === false) return { ok: false, error: 'Oyuncu bulunamadı.' };
  const idx = (p.inventory || []).findIndex((i) => i && i.id === itemId);
  if (idx < 0) return { ok: false, error: 'Bu eşya envanterinde bulunamadı.' };
  if (p.inventory[idx].type === 'intel') return { ok: false, error: 'Belgeler kasaya konmaz.' };
  const [item] = p.inventory.splice(idx, 1);
  if (p.pendingUse?.itemId === item.id) p.pendingUse = null;
  if (!Array.isArray(state.stash.items)) state.stash.items = [];
  const same = typeof item.uses === 'number' ? state.stash.items.find((i) => i && i.id === item.id && typeof i.uses === 'number') : null;
  if (same) same.uses += item.uses;
  else state.stash.items.push(item);
  pushFeed(state, { type: 'system', speaker: 'ORTAK KASA', text: `🚐 ${p.name} kasaya koydu: ${item.name}` });
  return { ok: true, itemName: item.name };
}

/** Tek kişilik önizlemede ortak kasadan eşya alma. */
export function soloStashTake(state, playerId, itemId) {
  if (state?.phase !== 'playing') return { ok: false, error: 'Kasa yalnızca Oyuncu Turu aşamasında kullanılabilir.' };
  if (!state.stash?.accessible) return { ok: false, error: 'Ortak kasa şu an erişilebilir değil.' };
  const p = state.players?.[playerId];
  if (!p || p.alive === false) return { ok: false, error: 'Oyuncu bulunamadı.' };
  if (!Array.isArray(state.stash.items)) state.stash.items = [];
  const idx = state.stash.items.findIndex((i) => i && i.id === itemId);
  if (idx < 0) return { ok: false, error: 'Bu eşya kasada bulunamadı.' };
  const candidate = state.stash.items[idx];
  const fit = canFitInLoadout(p.inventory || [], candidate);
  if (!fit.ok) return { ok: false, error: fit.reason };
  const [item] = state.stash.items.splice(idx, 1);
  if (!Array.isArray(p.inventory)) p.inventory = [];
  const same = typeof item.uses === 'number' ? p.inventory.find((i) => i && i.id === item.id && typeof i.uses === 'number') : null;
  if (same) same.uses += item.uses;
  else p.inventory.push(item);
  pushFeed(state, { type: 'system', speaker: 'ORTAK KASA', text: `📤 ${p.name} kasadan aldı: ${item.name}` });
  return { ok: true, itemName: item.name };
}
