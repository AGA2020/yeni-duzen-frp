import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { assistBonusFor, cleanAssistTarget } from '../docs/assist.js';
import { detectMentionedUsableItem, assignLoadoutSlots, rollAdvantage } from '../docs/items.js';
import { draftForTurn } from '../docs/sync.js';
import { startBridge, baseState, makePlayer, GEAR } from './helpers.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');

describe('v4.21 Destek Ver (Assist), Eşya Bırakma & Akıllı Eşya İpucu', () => {
  test('cleanAssistTarget ve rollAdvantage hedef oyuncuya avantaj verir, diğerlerine ve contested/breaking zarlara vermez', () => {
    const players = {
      p_ali: makePlayer('p_ali', 'Ali'),
      p_ayse: makePlayer('p_ayse', 'Ayşe'),
      p_dead: makePlayer('p_dead', 'Veli', { alive: false, hp: 0 })
    };

    assert.equal(cleanAssistTarget('p_ayse', 'p_ali', players), 'p_ayse');
    assert.equal(cleanAssistTarget('p_ali', 'p_ali', players), null, 'kendine destek verilemez');
    assert.equal(cleanAssistTarget('p_dead', 'p_ali', players), null, 'ölü oyuncuya destek verilemez');
    assert.equal(cleanAssistTarget('p_yok', 'p_ali', players), null);

    const squadEffects = [
      { kind: 'assist', targetPlayerId: 'p_ayse', byPlayerId: 'p_ali', by: 'Ali', source: 'Destek (Ali)', turn: 3 }
    ];

    // v4.57: destek avantaj değil, +2 bonus
    assert.equal(rollAdvantage({ stat: 'int', dc: 14 }, players.p_ayse, squadEffects).mode, null, 'destek artık avantaj vermez');
    const ayseRoll = assistBonusFor({ id: 'r1', stat: 'int', dc: 14 }, players.p_ayse, squadEffects);
    assert.equal(ayseRoll.bonus, 2);
    assert.ok(ayseRoll.sources.includes('Destek (Ali)'));

    assert.equal(assistBonusFor({ stat: 'int', dc: 14 }, players.p_ali, squadEffects).bonus, 0, 'destek yalnız hedef oyuncuya işler');
    assert.equal(assistBonusFor({ stat: 'cha', contested: true }, players.p_ayse, squadEffects).bonus, 0, 'ikna çekişmesinde destek işlemez');
    assert.equal(assistBonusFor({ kind: 'breaking', stat: 'ctrl', dc: 12 }, players.p_ayse, squadEffects).bonus, 0, 'kırılma zarında destek işlemez');

    const cancelled = rollAdvantage({ stat: 'int', dc: 14, advantage: true, disadvantage: true }, players.p_ayse, squadEffects);
    assert.equal(cancelled.mode, null, 'avantaj + dezavantaj birbirini götürür');
    assert.equal(rollAdvantage({ stat: 'int', dc: 14, disadvantage: true }, players.p_ayse, squadEffects).mode, 'disadvantage', 'destek dezavantajı silmez; +2 ayrıca eklenir');
  });

  test('detectMentionedUsableItem Türkçe sarf eşyalarını yakalar, boş/kullanılamaz veya yanlış eşleşmeleri eler', () => {
    const inv = [
      GEAR.ak47(),
      GEAR.bandage(),
      { id: 'smoke', name: 'Duman Bombası', type: 'tool', uses: 1 },
      { id: 'medkit', name: 'Travma Çantası', type: 'med', uses: 0 },
      { id: 'adrenalin', name: 'Adrenalin İğnesi', type: 'med', uses: 1, rules: { use: { stress: -3 }, target: 'self' } }
    ];

    assert.equal(detectMentionedUsableItem('Koluma sargı bezini sıkıca sarıyorum.', inv)?.id, 'bandage_1');
    assert.equal(detectMentionedUsableItem('Duman bombasını sokağa fırlatıp geri çekiliyorum.', inv)?.id, 'smoke');
    assert.equal(detectMentionedUsableItem('Etraftan duman yükseliyor, siper alıyorum.', inv), null, 'yalnızca "duman" kelimesi yanlış tetiklenmemeli');
    assert.equal(detectMentionedUsableItem('Travma çantasını açıyorum.', inv), null, 'tükenmiş (uses: 0) eşya önerilmemeli');
    assert.equal(detectMentionedUsableItem('Adrenalin iğnesini koluma vuruyorum.', inv)?.id, 'adrenalin');
    assert.equal(detectMentionedUsableItem('AK-47 ile ateş ediyorum.', inv), null, 'silahlar sarf eşyası değildir');
  });

  test('draftForTurn isteğe bağlı assistTarget alanını korur ve yoksa eklemez', () => {
    assert.deepEqual(
      draftForTurn({ turn: 5, text: 'Feneri tutuyorum', speech: '', style: 'dikkatli', assistTarget: 'p_ayse' }, 5),
      { text: 'Feneri tutuyorum', speech: '', style: 'dikkatli', assistTarget: 'p_ayse' }
    );
    assert.deepEqual(
      draftForTurn({ turn: 5, text: '', speech: '', style: '', assistTarget: 'p_ayse' }, 5),
      { text: '', speech: '', style: '', assistTarget: 'p_ayse' }
    );
    assert.deepEqual(
      draftForTurn({ turn: 5, text: 'Siper alıyorum', speech: '', style: '' }, 5),
      { text: 'Siper alıyorum', speech: '', style: '' }
    );
  });

  test('Köprü E2E: player_turn assistTarget inbox paketine gider ve hedef oyuncunun zarına 2d20↑ avantaj uygular', async () => {
    const p1 = makePlayer('p_ali', 'Ali', { stats: { str: 10, agi: 12, end: 10, int: 10, cha: 10, ctrl: 10 } });
    const p2 = makePlayer('p_ayse', 'Ayşe', { stats: { str: 10, agi: 10, end: 10, int: 12, cha: 10, ctrl: 10 } });
    const b = await startBridge({
      dice: [4, 18],
      state: baseState({
        turnNumber: 3,
        phase: 'playing',
        players: { p_ali: p1, p_ayse: p2 }
      })
    });
    try {
      const turnRes = await b.post('/api/turn', {
        eventType: 'player_turn',
        players: {
          p_ali: { ...p1, ready: true, assistTarget: 'p_ayse', draftAction: 'Kapı paneline fener tutarak Ayşe\'ye destek oluyorum.' },
          p_ayse: { ...p2, ready: true, draftAction: 'Elektronik kilidi söküyorum.' }
        },
        actions: [
          { playerId: 'p_ali', playerName: 'Ali', assistTarget: 'p_ayse', text: 'Kapı paneline fener tutarak Ayşe\'ye destek oluyorum.' },
          { playerId: 'p_ayse', playerName: 'Ayşe', text: 'Elektronik kilidi söküyorum.' }
        ]
      });
      assert.equal(turnRes.status, 200);
      assert.equal(turnRes.json.ok, true);
      assert.ok(turnRes.json.state.squadEffects.some((e) => e.kind === 'assist' && e.targetPlayerId === 'p_ayse'));
      assert.ok(turnRes.json.state.feed.some((e) => e.type === 'system' && e.text.includes('Ayşe') && e.text.includes('+2')));

      const inbox = b.latestInbox();
      const aliAct = inbox.actions.find((a) => a.playerId === 'p_ali');
      assert.equal(aliAct.assistTarget, 'p_ayse');
      assert.equal(aliAct.assistTargetName, 'Ayşe');

      const stAfterGm = await b.gmReply({
        turnNumber: 4,
        phase: 'awaiting_roll',
        feedEntries: [{ type: 'narration', speaker: 'SAHNE', text: 'Ali feneri devre kartına sabitliyor; Ayşe telleri ayırıyor.' }],
        pendingRolls: [
          { id: 'r_assist_1', playerId: 'p_ayse', stat: 'int', statLabel: 'ZEKÂ', dc: 15, reason: 'Elektronik kilidi aşma' }
        ]
      });
      assert.equal(stAfterGm.players.p_ali.assistTarget, null, 'GM cevabı uygulanınca assistTarget temizlenmeli');

      const rollRes = await b.roll('r_assist_1', 'p_ayse');
      assert.equal(rollRes.status, 200);
      assert.equal(rollRes.json.roll.advantageMode, null, 'v4.57: destek avantaj değil');
      assert.equal(rollRes.json.roll.assistBonus, 2);
      assert.ok(rollRes.json.roll.assistSources.some((s) => s.includes('Destek (Ali)')));
    } finally {
      await b.stop();
    }
  });

  test('Köprü E2E: POST /api/drop-item fazla yükü boşaltır, intel eşyalarını korur ve geçersiz istekleri reddeder', async () => {
    const p1 = makePlayer('p_ali', 'Ali', {
      inventory: [
        GEAR.ak47(),
        GEAR.m4(),
        { id: 'keycard_01', name: 'Asayiş Kartı', type: 'intel', desc: 'Görev kartı' }
      ],
      pendingUse: { itemId: 'm4', targetId: 'p_ali' }
    });
    const pDead = makePlayer('p_dead', 'Veli', { alive: false, hp: 0, inventory: [GEAR.bandage()] });
    assert.equal(assignLoadoutSlots(p1.inventory).overflow.length, 1, 'başlangıçta 2. ana silah overflow olmalı');

    const b = await startBridge({
      state: baseState({
        turnNumber: 4,
        phase: 'playing',
        players: { p_ali: p1, p_dead: pDead }
      })
    });
    try {
      // Drop overflow rifle
      const d1 = await b.post('/api/drop-item', { playerId: 'p_ali', itemId: 'm4' });
      assert.equal(d1.status, 200);
      assert.equal(d1.json.ok, true);
      assert.equal(assignLoadoutSlots(d1.json.state.players.p_ali.inventory).overflow.length, 0);
      assert.equal(d1.json.state.players.p_ali.pendingUse, null);
      assert.ok(d1.json.state.feed.some((e) => e.type === 'system' && e.text.includes('M4')));

      // Cannot drop intel
      const dIntel = await b.post('/api/drop-item', { playerId: 'p_ali', itemId: 'keycard_01' });
      assert.equal(dIntel.status, 400);
      assert.equal(dIntel.json.ok, false);

      // Missing item -> 404
      const dMissing = await b.post('/api/drop-item', { playerId: 'p_ali', itemId: 'yok_esya' });
      assert.equal(dMissing.status, 404);

      // Dead player -> 400
      const dDead = await b.post('/api/drop-item', { playerId: 'p_dead', itemId: 'bandage_1' });
      assert.equal(dDead.status, 400);
    } finally {
      await b.stop();
    }
  });

  test('UI ve protokol dosyaları v4.21 kablolamasını içerir', () => {
    const html = fs.readFileSync(path.join(ROOT, 'docs/index.html'), 'utf8');
    const panels = fs.readFileSync(path.join(ROOT, 'docs/panels.js'), 'utf8');
    const render = fs.readFileSync(path.join(ROOT, 'docs/render.js'), 'utf8');
    const protocol = fs.readFileSync(path.join(ROOT, 'GM_PROTOCOL.md'), 'utf8');

    assert.ok(html.includes('id="whisperAlertBanner"'));
    assert.ok(html.includes('id="assistTargetSelect"'));
    assert.ok(html.includes('id="composerItemHint"'));
    assert.ok(panels.includes('export function syncMyWhispers('));
    assert.ok(render.includes('data-drop-item='));
    assert.ok(protocol.includes('actions[].assistTarget'));
  });
});
