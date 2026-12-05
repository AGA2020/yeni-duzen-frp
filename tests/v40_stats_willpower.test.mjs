// v4.0 testleri: 6 stat (0-20 D&D ölçeği), dinamik İrade (0-10), KONTROL kırılma & inisiyatif,
// +2 terfi ve eski v3.x yedeklerinin otomatik v4.0 göçü.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  STAT_BASE,
  STAT_KEYS,
  STAT_MAX_LOBBY,
  STAT_MIN_LOBBY,
  WILLPOWER_MAX,
  bleedOutTurnsOf,
  cleanMoveIntent,
  formatMod,
  isLegacyStats,
  maxStressOf,
  migrateLegacyPlayer,
  migrateLegacyStats,
  normalizeNpcTrust,
  npcMoodInfo,
  npcTrustInfo,
  statModOf,
  statModifier,
  statScoreOf,
  willpowerOf,
  willpowerTierInfo
} from '../docs/items.js';
import { ARCHETYPES, GENERATIONS, MAX_FREE_POINTS, recommendedAllocFor } from '../docs/game-data.js';
import { AudioEngine, NARRATION_RATES, formatNarrationRate, normalizeNarrationRate, resolveActiveSpeakerInfo } from '../docs/audio.js';
import { pickVoiceForEntry } from '../bridge/tts.mjs';
import { baseState, GEAR, makePlayer, startBridge } from './helpers.mjs';

function makeV4Player(id, name, extra = {}) {
  return makePlayer(id, name, {
    archetypeId: 'veteran',
    stats: { str: 14, agi: 16, end: 12, int: 10, cha: 8, ctrl: 14 },
    hp: 13,
    maxHp: 13,
    willpower: 10,
    ...extra
  });
}

describe('v4.0 statModifier & yüksek DAYAN. kuralları', () => {
  test('1..20 arası tüm D&D mod tablosu doğru', () => {
    const expected = {
      1: -5, 2: -4, 3: -4, 4: -3, 5: -3,
      6: -2, 7: -2, 8: -1, 9: -1,
      10: 0, 11: 0, 12: 1, 13: 1,
      14: 2, 15: 2, 16: 3, 17: 3,
      18: 4, 19: 4, 20: 5
    };
    for (const [score, mod] of Object.entries(expected)) {
      assert.equal(statModifier(Number(score)), mod, `skor ${score} → ${mod}`);
    }
    assert.equal(formatMod(3), '+3');
    assert.equal(formatMod(0), '+0');
    assert.equal(formatMod(-2), '-2');
    assert.deepEqual(STAT_KEYS, ['str', 'agi', 'end', 'int', 'cha', 'ctrl']);
  });

  test('yüksek DAYAN. (end) maksimum stres ve can çekişme süresini artırır', () => {
    assert.equal(maxStressOf({ stats: { end: 14 } }), 10);
    assert.equal(bleedOutTurnsOf({ stats: { end: 14 } }), 2);
    assert.equal(maxStressOf({ stats: { end: 16 } }), 11);
    assert.equal(bleedOutTurnsOf({ stats: { end: 16 } }), 3);
    assert.equal(maxStressOf({ stats: { end: 18 } }), 12);
    assert.equal(bleedOutTurnsOf({ stats: { end: 18 } }), 3);
    assert.equal(maxStressOf({ stats: { end: 20 } }), 13);
    assert.equal(bleedOutTurnsOf({ stats: { end: 20 } }), 4);
  });

  test('eski v3.x karakterler algılanır ve v4.0 ölçeğine dönüştürülür', () => {
    const legacy = makePlayer('p1', 'Eski Ali', {
      stats: { aim: 3, agi: 2, end: 1, int: -1, wil: 2 }
    });
    assert.equal(isLegacyStats(legacy.stats), true);
    assert.equal(statModOf(legacy, 'aim'), 3);
    assert.equal(statModOf(legacy, 'ctrl'), 2);
    assert.equal(statScoreOf(legacy, 'end'), 12);

    const migStats = migrateLegacyStats(legacy.stats);
    assert.equal(isLegacyStats(migStats), false);
    assert.equal(migStats.agi, 16); // max(aim=3, agi=2) => 10 + 3*2 = 16
    assert.equal(migStats.end, 12);
    assert.equal(migStats.int, 8);
    assert.equal(migStats.ctrl, 14);
    assert.equal(migStats.str, 12);
    assert.equal(migStats.cha, 14);

    const migrated = migrateLegacyPlayer(legacy);
    assert.equal(isLegacyStats(migrated.stats), false);
    assert.equal(willpowerOf(migrated), WILLPOWER_MAX);
    assert.equal(willpowerTierInfo(10).tier, 'KARARLI');
    assert.equal(willpowerTierInfo(5).tier, 'TEREDDÜT');
    assert.equal(willpowerTierInfo(3).tier, 'SARSILMIŞ');
    assert.equal(willpowerTierInfo(0).tier, 'ÇÖKÜŞ');
  });

  test('recommendedAllocFor tüm 18 sınıf × kuşak birleşiminde çift sayılı ve geçerli dağılım üretir', () => {
    for (const arch of ARCHETYPES) {
      assert.equal(arch.primaryStats.length, 2, `${arch.id} 2 ana stata sahip olmalı`);
      for (const gen of GENERATIONS) {
        const alloc = recommendedAllocFor(arch.id, gen.id);
        const spent = STAT_KEYS.reduce((s, k) => s + alloc[k], 0);
        assert.equal(spent, MAX_FREE_POINTS, `${arch.id}+${gen.id}: tam ${MAX_FREE_POINTS} puan harcamalı`);
        for (const k of STAT_KEYS) {
          const score = STAT_BASE + (gen.bonuses[k] || 0) + alloc[k];
          assert.ok(score >= STAT_MIN_LOBBY && score <= STAT_MAX_LOBBY, `${arch.id}+${gen.id} ${k}=${score} sınırda`);
          assert.equal(score % 2, 0, `${arch.id}+${gen.id} ${k}=${score} çift sayı olmalı (puan israfı yok)`);
        }
        const topKey = arch.primaryStats[0];
        const topScore = STAT_BASE + (gen.bonuses[topKey] || 0) + alloc[topKey];
        assert.ok(topScore >= 16, `${arch.id}+${gen.id} ana statı (${topKey}=${topScore}) en az 16 olmalı`);
      }
    }
  });
});

describe('v4.0 köprü mekaniği (zar, siper, kırılma, inisiyatif, irade, terfi, göç)', () => {
  test('v4.0 zar bonusu D&D modundan hesaplanır; tam siper yalnız ateşli agi+weaponId zarına -2 verir', async () => {
    const p1 = makeV4Player('p1', 'Kaan', {
      cover: 'full',
      inventory: [GEAR.ak47()]
    });
    const b = await startBridge({
      state: baseState({ phase: 'playing', turnNumber: 1, scene: { title: 'Barikat', coverAvailable: 'full' }, players: { p1 } }),
      dice: [12, 12]
    });
    try {
      await b.post('/api/turn', {
        eventType: 'player_turn',
        actions: [{ playerId: 'p1', playerName: 'Kaan', text: 'Ateş ve kaçınma.' }]
      });
      await b.gmReply({
        phase: 'awaiting_roll',
        feedEntries: [{ type: 'narration', text: 'Kaan nişan alıyor.' }],
        pendingRolls: [
          { id: 'r_fire', playerId: 'p1', stat: 'agi', statLabel: 'ÇEVİKLİK', dc: 14, reason: 'AK-47 atışı', weaponId: 'ak47' },
          { id: 'r_stealth', playerId: 'p1', stat: 'agi', statLabel: 'ÇEVİKLİK', dc: 14, reason: 'Sessiz sürünme' }
        ]
      });

      const r1 = await b.roll('r_fire', 'p1');
      assert.equal(r1.json.roll.bonus, 3, 'agi 16 → +3 mod');
      assert.equal(r1.json.roll.coverMod, -2, 'tam siper + weaponId → -2');
      assert.equal(r1.json.roll.total, 12 + 3 - 2);

      const r2 = await b.roll('r_stealth', 'p1');
      assert.equal(r2.json.roll.bonus, 3, 'agi 16 → +3 mod');
      assert.equal(r2.json.roll.coverMod, 0, 'silahsız agi tam siperde ceza almaz');
      assert.equal(r2.json.roll.total, 12 + 3);
    } finally {
      await b.stop();
    }
  });

  test('kırılma zarı ctrl (KONTROL) kullanır ve inisiyatif ctrl modundan atılır', async () => {
    const p1 = makeV4Player('p1', 'Kaan', {
      stats: { str: 10, agi: 8, end: 12, int: 10, cha: 10, ctrl: 18 }, // ctrl +4, agi -1
      stress: 8
    });
    const b = await startBridge({
      state: baseState({ phase: 'playing', turnNumber: 1, players: { p1 } }),
      dice: [10, 10, 11] // init p1 (10+4=14), init enemy (10+1=11), breaking roll
    });
    try {
      await b.post('/api/turn', {
        eventType: 'player_turn',
        actions: [{ playerId: 'p1', playerName: 'Kaan', text: 'Baskı altında direniyorum.' }]
      });
      await b.gmReply({
        phase: 'playing',
        feedEntries: [{ type: 'narration', text: 'Patlama yakında patlıyor!' }],
        playerPatches: { p1: { stressDelta: 2 } },
        combatPatch: {
          active: true,
          enemies: [{ id: 'e1', name: 'Asayiş Çavuşu', ctrl: 12 }] // +1 mod
        }
      });

      const st = await b.state();
      assert.equal(st.combat.order[0].id, 'p1');
      assert.equal(st.combat.order[0].ctrl, 4, 'v4.0 inisiyatif ctrl modunu (+4) kullanmalı');
      assert.equal(st.combat.order[1].ctrl, 1, 'düşman ctrl: 12 → +1 mod');

      const br = st.pendingRolls.find((r) => r.kind === 'breaking');
      assert.ok(br, 'maks streste kırılma zarı açılmalı');
      assert.equal(br.stat, 'ctrl');
      assert.equal(br.statLabel, 'KONTROL');
    } finally {
      await b.stop();
    }
  });

  test('dinamik İrade willpowerDelta ile düşer, eşik bildirimi yazar ve 0\'da ÇÖKÜŞ tetikler', async () => {
    const p1 = makeV4Player('p1', 'Cem', { willpower: 10 });
    const b = await startBridge({
      state: baseState({ phase: 'playing', turnNumber: 1, players: { p1 } })
    });
    try {
      await b.post('/api/turn', {
        eventType: 'player_turn',
        actions: [{ playerId: 'p1', playerName: 'Cem', text: 'Sivili geride bırakıyorum.' }]
      });
      await b.gmReply({
        phase: 'playing',
        feedEntries: [{ type: 'narration', text: 'Cem kapıyı arkadan kilitliyor.' }],
        playerPatches: { p1: { willpowerDelta: -6 } } // 10 -> 4 (SARSILMIŞ)
      });
      let st = await b.state();
      assert.equal(st.players.p1.willpower, 4);
      assert.ok(st.feed.some((e) => e.text.includes('SARSILMIŞ') && e.text.includes('4/10')));

      await b.post('/api/turn', {
        eventType: 'player_turn',
        actions: [{ playerId: 'p1', playerName: 'Cem', text: 'İkinci ağır karar.' }]
      });
      const pkt = b.latestInbox();
      assert.equal(pkt.rosterSnapshot[0].willpower, 4);
      assert.equal(pkt.rosterSnapshot[0].willpowerTier, 'SARSILMIŞ');

      await b.gmReply({
        phase: 'playing',
        feedEntries: [{ type: 'narration', text: 'Cem dizlerinin üstüne çöküyor.' }],
        playerPatches: { p1: { willpowerDelta: -4 } } // 4 -> 0 (ÇÖKÜŞ)
      });
      st = await b.state();
      assert.equal(st.players.p1.willpower, 0);
      assert.ok(st.feed.some((e) => e.speaker === 'İRADE · ÇÖKÜŞ' && e.text.includes('0/10')));
    } finally {
      await b.stop();
    }
  });

  test('v4.0 terfisi statı +2 artırır (maks 20) ve DAYAN. modu artınca HP yükselir', async () => {
    const p1 = makeV4Player('p1', 'Kaan', {
      stats: { str: 14, agi: 16, end: 14, int: 10, cha: 10, ctrl: 12 },
      hp: 12,
      maxHp: 14,
      pendingPromotion: { reason: 'Bölüm 1 Tamamlandı', statPoints: 1, perks: 1 }
    });
    const b = await startBridge({
      state: baseState({ phase: 'playing', turnNumber: 4, players: { p1 } })
    });
    try {
      const res = await b.post('/api/claim-promotion', {
        playerId: 'p1',
        stat: 'end',
        perkId: 'iron_nerves'
      });
      assert.equal(res.status, 200);
      assert.equal(res.json.ok, true);
      const p = res.json.state.players.p1;
      assert.equal(p.stats.end, 16, '14 → 16 (+2)');
      assert.equal(p.maxHp, 15, 'DAYAN. modu +2 → +3 olunca maxHp +1');
      assert.equal(p.hp, 13, 'mevcut HP de +1');
      assert.ok(p.perks.includes('iron_nerves'));
      assert.equal(p.pendingPromotion, null);
    } finally {
      await b.stop();
    }
  });

  test('eski v3.x oturum yedeği yüklendiğinde v4.0 ölçeğine otomatik göçer', async () => {
    const legacyPlayer = makePlayer('p_old', 'Eski Marek', {
      stats: { aim: 3, agi: 1, end: 2, int: 0, wil: 2 }
    });
    const b = await startBridge({
      state: baseState({ phase: 'playing', turnNumber: 2, players: { p_old: legacyPlayer } })
    });
    try {
      const saved = await b.post('/api/saves/create', { label: 'Eski v3.55 kaydı' });
      assert.equal(saved.status, 200);
      const saveId = saved.json.save.id;

      const loaded = await b.post('/api/saves/load', { id: saveId });
      assert.equal(loaded.status, 200);
      const migrated = loaded.json.state.players.p_old;
      assert.equal(isLegacyStats(migrated.stats), false, 'yüklenince v4.0 statlara göçmeli');
      assert.equal(migrated.stats.agi, 16);
      assert.equal(migrated.stats.end, 14);
      assert.equal(migrated.stats.ctrl, 14);
      assert.equal(migrated.willpower, 10);
      assert.ok(loaded.json.state.feed.some((e) => e.text.includes('v4.0')));
    } finally {
      await b.stop();
    }
  });

  test('moveIntent (XCOM hareket oku): koordinat sınırlar, GM paketine gider ve cevap sonrası temizlenir', async () => {
    assert.deepEqual(cleanMoveIntent({ x: 120, y: -5, label: '  Beton Bariyer  ' }), { x: 96, y: 5, label: 'Beton Bariyer' });
    assert.deepEqual(cleanMoveIntent([42.36, 31.84]), { x: 42.4, y: 31.8 });
    assert.equal(cleanMoveIntent(null), null);
    assert.equal(cleanMoveIntent({ x: 'bad', y: 10 }), null);

    const p1 = makeV4Player('p1', 'Bora', {
      moveIntent: { x: 64.5, y: 28, label: 'Beton Bariyer' }
    });
    const b = await startBridge({
      state: baseState({ phase: 'playing', turnNumber: 1, players: { p1 } })
    });
    try {
      await b.post('/api/sync-players', {
        players: {
          p1: { ...p1, moveIntent: { x: 64.5, y: 28, label: 'Beton Bariyer' } }
        }
      });
      await b.post('/api/turn', {
        eventType: 'player_turn',
        actions: [{ playerId: 'p1', playerName: 'Bora', text: 'Bariyerin arkasına koşuyorum.' }]
      });
      const pkt = b.latestInbox();
      assert.deepEqual(pkt.actions[0].moveIntent, { x: 64.5, y: 28, label: 'Beton Bariyer' });
      assert.deepEqual(pkt.rosterSnapshot[0].moveIntent, { x: 64.5, y: 28, label: 'Beton Bariyer' });
      const stBefore = await b.state();
      assert.ok(stBefore.feed.some((e) => e.text.includes('Beton Bariyer (64.5, 28)')));

      await b.gmReply({
        phase: 'playing',
        feedEntries: [{ type: 'narration', text: 'Bora beton bariyerin arkasına kaydı.' }],
        tacticalMapPatch: { tokenMoves: { p1: [64.5, 28] } }
      });
      const stAfter = await b.state();
      assert.equal(stAfter.players.p1.moveIntent, null, 'GM cevabından sonra eski hareket oku temizlenmeli');
    } finally {
      await b.stop();
    }
  });

  test('v4.3 yerel anlatım hızı (1.0x / 1.15x / 1.3x) ve konuşan NPC portre çözümü', () => {
    assert.deepEqual(NARRATION_RATES, [1, 1.15, 1.3]);
    assert.equal(normalizeNarrationRate(1), 1);
    assert.equal(normalizeNarrationRate(1.16), 1.15);
    assert.equal(normalizeNarrationRate(2), 1.3);
    assert.equal(normalizeNarrationRate('bad'), 1);
    assert.equal(formatNarrationRate(1), '1.0x');
    assert.equal(formatNarrationRate(1.15), '1.15x');
    assert.equal(formatNarrationRate(1.3), '1.3x');

    const eng = new AudioEngine();
    assert.equal(eng.narrationRate, 1);
    assert.equal(eng.cycleNarrationRate(), 1.15);
    assert.equal(eng.cycleNarrationRate(), 1.3);
    assert.equal(eng.cycleNarrationRate(), 1);

    const mockState = {
      codex: { npcs: [{ id: 'marek', name: 'Marek (Sürücü)', portrait: 'assets/npc_marek.jpg' }] },
      feed: [
        { id: 'e1', turn: 1, type: 'narration', speaker: 'SAHNE', text: 'Yağmur yağıyor.', audioUrl: '/media/t1.wav' },
        { id: 'e2', turn: 1, type: 'npc', speaker: 'MAREK (SÜRÜCÜ)', text: '"Eğilin!"', audioFilter: 'radio' },
        { id: 'e3', turn: 2, type: 'narration', speaker: 'SAHNE', text: 'Sessizlik.', audioUrl: '/media/t2.wav' }
      ]
    };
    const spNpc = resolveActiveSpeakerInfo(mockState, 'e1');
    assert.equal(spNpc.kind, 'npc');
    assert.equal(spNpc.speaker, 'MAREK (SÜRÜCÜ)');
    assert.equal(spNpc.portrait, 'assets/npc_marek.jpg');
    assert.equal(spNpc.npcId, 'marek');
    assert.equal(spNpc.filter, 'radio');

    const spNar = resolveActiveSpeakerInfo(mockState, 'e3');
    assert.equal(spNar.kind, 'narrator');
    assert.equal(spNar.speaker, 'ANLATICI');

    assert.equal(resolveActiveSpeakerInfo(mockState, null), null);
  });

  test('v4.7 NPC güven derecesi (trust/trustDelta) ve otomatik roleplay anısı (memoryAdd)', async () => {
    assert.equal(normalizeNpcTrust(undefined), null);
    assert.equal(normalizeNpcTrust(-5), -2);
    assert.equal(normalizeNpcTrust(5), 2);
    assert.equal(npcTrustInfo(-2).label, 'DÜŞMAN');
    assert.equal(npcTrustInfo(0).label, 'TEMKİNLİ');
    assert.equal(npcTrustInfo(1).label, 'GÜVENİYOR');
    assert.equal(npcTrustInfo(2).label, 'SADIK');

    const p1 = makeV4Player('p1', 'Bora');
    const b = await startBridge({
      state: baseState({
        phase: 'playing',
        turnNumber: 1,
        players: { p1 },
        codex: {
          npcs: [{ id: 'marek', name: 'Marek (Sürücü)', role: 'Kaçakçı', trust: 0 }],
          intel: [],
          fallen: []
        }
      })
    });
    try {
      await b.post('/api/turn', {
        eventType: 'player_turn',
        actions: [{ playerId: 'p1', playerName: 'Bora', text: 'Marek\'i kurtarıp ona söz veriyorum.' }]
      });
      await b.gmReply({
        phase: 'playing',
        turnNumber: 2,
        feedEntries: [{ type: 'narration', text: 'Marek derin bir nefes alıp Bora\'nın omzuna vurdu.' }],
        codexAdd: {
          npcs: [{ id: 'marek', trustDelta: 1 }]
        },
        memoryAdd: [
          { text: 'Bora, Marek\'e kardeşini bulacağına yemin etti', kind: 'vow', playerIds: ['p1'] }
        ]
      });

      const st = await b.state();
      const marek = st.codex.npcs.find((n) => n.id === 'marek');
      assert.equal(marek.trust, 1, '0 + trustDelta(+1) → 1 (GÜVENİYOR)');
      assert.ok(st.feed.some((e) => e.speaker === 'İLİŞKİ & GÜVEN' && e.text.includes('TEMKİNLİ → GÜVENİYOR')));

      const disk = b.diskState();
      const moments = disk.writingMemory?.moments || [];
      assert.ok(moments.some((m) => m.kind === 'vow' && m.text.includes('yemin etti')), 'memoryAdd anı bankasına kaydedilmeli');
      assert.ok(moments.some((m) => m.kind === 'trust_shift'), 'güven değişimi anı bankasına kaydedilmeli');
    } finally {
      await b.stop();
    }
  });

  test('v4.8 NPC ruh hali (mood): normalize edilir, TTS tonuna işlenir ve konuşmacı bandına aktarılır', async () => {
    assert.equal(npcMoodInfo('ofkeli').id, 'öfkeli');
    assert.equal(npcMoodInfo('ÖFKELİ').cls, 'red');
    assert.equal(npcMoodInfo('korkmus').id, 'korkmuş');
    assert.equal(npcMoodInfo('bilinmeyen'), null);

    const angryMarek = pickVoiceForEntry({ type: 'npc', speaker: 'MAREK (SÜRÜCÜ)', mood: 'öfkeli' });
    assert.equal(angryMarek.voiceName, 'Fenrir');
    assert.match(angryMarek.style, /angry/i, 'mood TTS speechMetadata style alanına eklenmeli');

    const p1 = makeV4Player('p1', 'Bora');
    const b = await startBridge({
      state: baseState({ phase: 'playing', turnNumber: 1, players: { p1 } })
    });
    try {
      await b.post('/api/turn', {
        eventType: 'player_turn',
        actions: [{ playerId: 'p1', playerName: 'Bora', text: 'Marek\'le konuşuyorum.' }]
      });
      await b.gmReply({
        phase: 'playing',
        feedEntries: [
          { type: 'npc', speaker: 'MAREK (SÜRÜCÜ)', mood: 'ofkeli', text: '"Bizi öldürteceksin!"' }
        ]
      });
      const st = await b.state();
      const npcEntry = st.feed.find((e) => e.type === 'npc');
      assert.equal(npcEntry.mood, 'öfkeli');
      const sp = resolveActiveSpeakerInfo(st, npcEntry.id);
      assert.equal(sp.mood, 'öfkeli');
    } finally {
      await b.stop();
    }
  });
});
