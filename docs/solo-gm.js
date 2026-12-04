// Tek Başına Önizleme (role === 'solo') için tarayıcı-içi Dummy GM & Dummy Takım Üyeleri:
// Köprüye veya gerçek kampanya dosyalarına dokunmadan yerel durumu ilerletir.
import {
  ALL_STAT_KEYS, INTERACT_REACH_M,
  STAT_LABELS, TACTICAL_M_PER_UNIT, WILLPOWER_MAX, armorOf, autoPlayerSpot,
  canFitInLoadout, distanceToTacticalTarget, exploreBlockReason, itemRule,
  maxStressOf, moveBudgetM, playerTacticalPos, resolveCommittedMove, statModOf, statModifier
} from './items.js';

export const SOLO_HELP_TEXT = [
  '🤖 [Tek Başına Önizleme — Dummy GM Komutları]',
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
 * Kampanya başlamışsa (`phase !== 'lobby'`) kroki jetonlarını da senkronlar.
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
      cover: t.cover || 'open'
    }));
  }
  return [{ id: 'solo_guard', name: 'Test Asayiş Nöbetçisi', agi: 1, hp: 10, maxHp: 10, cover: 'half' }];
}

function rollSoloInitiative(state, enemies) {
  const order = [];
  for (const p of Object.values(state.players || {})) {
    if (!p || p.alive === false) continue;
    const nat = d20();
    const agi = statModOf(p, 'agi');
    order.push({ id: p.id, name: p.name || p.id, side: 'ally', natural: nat, agi, total: nat + agi });
  }
  for (const e of enemies) {
    if (!e || e.alive === false) continue;
    const nat = d20();
    const agi = Number(e.agi) || 0;
    order.push({ id: e.id, name: e.name, side: 'enemy', natural: nat, agi, total: nat + agi });
  }
  order.sort((a, b) => b.total - a.total || b.agi - a.agi);
  return order;
}

/**
 * Tek kişilik önizlemede kampanyayı Tur #1 olarak başlatır.
 */
export function soloStartCampaign(state, playerId) {
  if (!state) return state;
  state.turnNumber = Math.max(1, Number(state.turnNumber) || 0);
  state.phase = 'playing';
  ensurePlayerToken(state, playerId);
  for (const p of Object.values(state.players || {})) {
    if (!p) continue;
    p.ready = false;
    p.draftAction = '';
    if (p.id !== playerId) ensurePlayerToken(state, p.id);
  }
  const mates = Object.values(state.players || {}).filter((p) => p && p.id !== playerId && p.alive !== false);
  const mateNote = mates.length ? ` Ekip arkadaşların (${mates.map((m) => m.firstName || m.name).join(', ')}) hazır.` : '';
  pushFeed(state, {
    type: 'narration',
    speaker: 'DUMMY GM (ÖNİZLEME)',
    text: `🤖 [Tek Kişilik Önizleme] Oyun başladı.${mateNote} Haritada yürüyebilir, eşya verebilir, kapıları ve taş atmayı deneyebilir, hamle yazıp turu ilerletebilirsin. Test komutları için /yardim yaz.`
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
  let combatJustChanged = false;
  const notes = [];

  if (rawText) {
    if (/(?:^|\s)\/(?:yardim|yardım|help)\b/i.test(rawText)) {
      pushFeed(state, { type: 'system', speaker: 'DUMMY GM YARDIM', text: SOLO_HELP_TEXT });
    }

    const squadMatch = rawText.match(/(?:^|\s)\/(?:ekip|squad)(?:\s+(\d+))?/i);
    if (squadMatch) {
      const want = Math.max(0, Math.min(SOLO_BOT_POOL.length, Number(squadMatch[1] ?? 2)));
      soloEnsureTeammates(state, playerId, want);
      notes.push(`👥 Önizleme ekibi güncellendi: ${want} dummy üye (toplam ${Object.keys(state.players || {}).length} kişi).`);
    }

    const rollMatch = rawText.match(/(?:^|\s)\/(?:zar|roll)(?:\s+([a-zçğıöşü]+))?(?:\s+(\d+))?/i);
    if (rollMatch && me) {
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
      const enemies = buildSoloEnemies(state);
      state.combat = { active: true, round: 1, rerollEachRound: true, enemies, order: rollSoloInitiative(state, enemies) };
      combatJustChanged = true;
      notes.push('⚔️ Çatışma ve inisiyatif sırası başlatıldı.');
    }

    if (/(?:^|\s)\/(?:bitir-catisma|bitir-çatışma|baris|barış|endcombat)\b/i.test(rawText)) {
      state.combat = null;
      combatJustChanged = true;
      notes.push('🏁 Çatışma sonlandırıldı.');
    }

    const dmgMatch = rawText.match(/(?:^|\s)\/(?:hasar|damage)(?:\s+(\d+))?/i);
    if (dmgMatch && me) {
      const raw = Math.max(1, Math.min(20, Number(dmgMatch[1]) || 3));
      const soak = (SOLO_COVER_SOAK[me.cover || 'open'] || 0) + armorOf(me);
      const net = Math.max(0, raw - soak);
      me.hp = Math.max(0, (me.hp ?? 10) - net);
      notes.push(`💥 ${raw} ham hasar (${soak} emildi) → −${net} HP (${me.hp}/${me.maxHp}).`);
    }

    const stressMatch = rawText.match(/(?:^|\s)\/(?:stres|stress)(?:\s+(\d+))?/i);
    if (stressMatch && me) {
      const amt = Math.max(1, Math.min(10, Number(stressMatch[1]) || 2));
      me.stress = Math.min(maxStressOf(me), (me.stress || 0) + amt);
      notes.push(`😰 +${amt} Stres (${me.stress}/${maxStressOf(me)}).`);
    }

    if (/(?:^|\s)\/(?:iyiles|iyileş|heal)\b/i.test(rawText) && me) {
      me.hp = Math.min(me.maxHp || 12, (me.hp ?? 0) + 5);
      me.stress = Math.max(0, (me.stress || 0) - 3);
      notes.push(`🩹 İyileşme uygulandı (HP ${me.hp}/${me.maxHp}, Stres ${me.stress}).`);
    }

    if (/(?:^|\s)\/(?:kapi|kapı|door)\b/i.test(rawText) && state.tacticalMap) {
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
      const arg = (stealthMatch[1] || '').toLocaleLowerCase('tr-TR');
      state.tacticalMap.stealth = !(arg === 'kapat' || arg === 'off');
      notes.push(state.tacticalMap.stealth ? '🤫 Gizlilik modu açıldı.' : '🤫 Gizlilik modu kapatıldı.');
    }

    const fogMatch = rawText.match(/(?:^|\s)\/(?:sis|fog)(?:\s+(kapat|off|ac|aç|on))?/i);
    if (fogMatch && state.tacticalMap) {
      const arg = (fogMatch[1] || '').toLocaleLowerCase('tr-TR');
      state.tacticalMap.fog = !(arg === 'kapat' || arg === 'off');
      notes.push(state.tacticalMap.fog ? '🌫️ Savaş sisi açıldı.' : '🌫️ Savaş sisi kapatıldı.');
    }

    const whisperMatch = rawText.match(/(?:^|\s)\/(?:fisilti|fısıltı|whisper)(?:\s+(?!\/)((?:(?!\s+\/[a-zçğıöşü])[^\n])+))?/i);
    if (whisperMatch && whispersByPlayer) {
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

  if (state.combat?.active && !combatJustChanged) {
    state.combat.round = (state.combat.round || 1) + 1;
    state.combat.order = rollSoloInitiative(state, state.combat.enemies || []);
  }

  const line = rawText ? `"${rawText.slice(0, 120)}"` : 'Tur ilerletildi.';
  pushFeed(state, {
    type: 'narration',
    speaker: 'DUMMY GM (ÖNİZLEME)',
    text: [`🤖 [Tur #${nextTurn}] ${line}`, ...notes].join('\n')
  });

  const hasPending = (state.pendingRolls || []).some((r) => !r.resolved);
  state.phase = hasPending ? 'awaiting_roll' : 'playing';
  return { ok: true, whispered };
}

/**
 * Tek kişilik önizlemede yerel zar atışı tamamlanınca sonucu akışa işler ve turu playing'e döndürür.
 */
export function soloAfterRoll(state, rollId) {
  if (!state) return state;
  const rolls = Array.isArray(state.pendingRolls) ? state.pendingRolls : [];
  const target = rolls.find((r) => r && r.id === rollId) || rolls.find((r) => r?.resolved);
  if (target?.result) {
    const res = target.result;
    const verdict = res.natural === 20 ? 'KRİTİK BAŞARI 🌟' : res.natural === 1 ? 'KRİTİK HATA 💀' : res.success ? 'BAŞARILI ✓' : 'BAŞARISIZ ✗';
    pushFeed(state, {
      type: 'narration',
      speaker: 'DUMMY GM (ÖNİZLEME)',
      text: `🤖 Zar sonucu (${target.reason || target.statLabel || target.stat}): ${res.natural} → toplam ${res.total}${target.dc ? ` / DC ${target.dc}` : ''} — ${verdict}`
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
