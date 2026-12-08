// Tek Başına Önizleme (role === 'solo') için tarayıcı-içi Dummy GM & Takım Üyeleri testleri
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  soloAfterRoll, soloDropItem, soloEnsureTeammates, soloInteract,
  soloStartCampaign, soloStashPut, soloStashTake, soloSubmitTurn,
  soloThrow, soloTransferItem
} from '../docs/solo-gm.js';
import { baseState, makePlayer } from './helpers.mjs';

function makeSoloState(botCount = 2) {
  const s = baseState();
  s.players = {
    p_solo: makePlayer('p_solo', 'Test Direnişçisi', {
      stats: { str: 12, agi: 14, end: 12, int: 10, cha: 10, ctrl: 12 },
      hp: 12,
      maxHp: 12,
      stress: 0,
      inventory: [
        { id: 'vest', name: 'Yelek', type: 'armor' },
        { id: 'medkit', name: 'Travma Çantası', type: 'med', uses: 2 },
        { id: 'doc_1', name: 'Gizli Dosya', type: 'intel' }
      ]
    })
  };
  s.stash = { label: 'Minibüs Bagajı', accessible: true, items: [] };
  s.tacticalMap = {
    title: 'Test Kroki',
    props: [
      { id: 'van', label: 'Direniş Minibüsü', kind: 'vehicle', cover: 'half', x: 21, y: 52.5, w: 17.5, h: 8.2 },
      { id: 'door_1', label: 'Depo Kapısı', kind: 'door', x: 24, y: 30, w: 2, h: 6 }
    ],
    zones: [{ id: 'drone_scan', label: 'Dron Tarama', kind: 'danger', x: 52, y: 49, r: 10 }],
    tokens: [
      { id: 'marek', label: 'Marek', side: 'npc', x: 27.5, y: 52.5 },
      { id: 'pk_drone', label: 'Tarama Dronu', side: 'enemy', x: 61.5, y: 49 },
      { id: 'pk_1', label: 'Nöbetçi', side: 'enemy', x: 60, y: 30 }
    ]
  };
  soloEnsureTeammates(s, 'p_solo', botCount);
  return s;
}

describe('Tek Başına Önizleme Dummy GM (docs/solo-gm.js)', () => {
  test('kampanyayı 2 dummy takım üyesiyle Tur #1 olarak başlatır, sayaçları ve Marek diyaloğunu açar', () => {
    const s = makeSoloState(2);
    assert.equal(Object.keys(s.players).length, 3);
    soloStartCampaign(s, 'p_solo');
    assert.equal(s.turnNumber, 1);
    assert.equal(s.phase, 'playing');
    assert.equal(s.clocks.length, 2);
    assert.ok(s.tacticalMap.tokens.some((t) => t.id === 'p_solo'));
    assert.ok(s.tacticalMap.tokens.some((t) => t.id === 'solo_bot_elif'));
    assert.ok(s.tacticalMap.tokens.some((t) => t.id === 'solo_bot_cem'));
    assert.ok(s.feed.some((f) => f.type === 'npc' && f.speaker === 'Marek'));
  });

  test('doğal hamleler ("arabayı yaklaştır", "ateş ediyorum") sahneyi, krokiyi, devriyeyi ve çatışmayı ilerletir', () => {
    const s = makeSoloState(2);
    soloStartCampaign(s, 'p_solo');
    const vanBefore = s.tacticalMap.props.find((p) => p.id === 'van').x;
    const droneBefore = s.tacticalMap.tokens.find((t) => t.id === 'pk_drone').x;

    soloSubmitTurn(s, 'p_solo', { text: 'arabayı yaklaştır' });
    const vanAfter = s.tacticalMap.props.find((p) => p.id === 'van').x;
    const droneAfter = s.tacticalMap.tokens.find((t) => t.id === 'pk_drone').x;
    assert.ok(vanAfter > vanBefore, 'minibüs haritada ileri gitmeli');
    assert.notEqual(droneAfter, droneBefore, 'devriye dronu hareket etmeli');
    assert.equal(s.clocks.find((c) => c.id === 'pass_checkpoint').filled, 1);
    assert.match(s.scene.title, /Barikat/);

    // Saldırı hamlesi çatışma başlatır ve saldırı zarı açar
    soloSubmitTurn(s, 'p_solo', { text: 'Nöbetçiye ateş ediyorum!' });
    assert.equal(s.combat?.active, true);
    assert.equal(s.combat.round, 1);
    assert.equal(s.phase, 'awaiting_roll');
    const atkRoll = s.pendingRolls[0];
    assert.equal(atkRoll.soloMeta?.kind, 'attack');
    const targetEnemy = s.combat.enemies.find((e) => e.id === atkRoll.soloMeta.targetId);
    const hpBefore = targetEnemy.hp;
    atkRoll.resolved = true;
    atkRoll.result = { natural: 17, total: 19, success: true };
    soloAfterRoll(s, atkRoll.id);
    assert.equal(s.phase, 'playing');
    assert.ok(targetEnemy.hp < hpBefore, 'başarılı saldırı zarı düşman HP düşürmeli');
  });

  test('/ekip 4 ile 5 kişilik masa kurulur, botlar hamle ve yaralıya destek üretir', () => {
    const s = makeSoloState(2);
    soloStartCampaign(s, 'p_solo');

    soloSubmitTurn(s, 'p_solo', { text: '/ekip 4 /hasar 7' });
    assert.equal(Object.keys(s.players).length, 5);
    assert.equal(s.tacticalMap.tokens.filter((t) => t.side === 'player').length, 5);
    assert.ok(s.players.p_solo.hp <= 6);

    // Sonraki turda yaralı oyuncuya bir bot destek (assist) vermeli
    soloSubmitTurn(s, 'p_solo', { text: 'Siperde bekliyorum.' });
    assert.ok(s.squadEffects.some((e) => e.kind === 'assist' && e.targetPlayerId === 'p_solo'));
    assert.ok(s.feed.some((f) => f.type === 'action' && f.speaker.includes('Elif')));

    soloSubmitTurn(s, 'p_solo', { text: '/ekip 0' });
    assert.equal(Object.keys(s.players).length, 1);
  });

  test('tur gönderince turnNumber artar, siper güncellenir ve komutlar çalışır', () => {
    const s = makeSoloState(2);
    const whispersByPlayer = {};
    soloStartCampaign(s, 'p_solo');

    const res = soloSubmitTurn(s, 'p_solo', {
      text: '/yardim /catisma /hasar 4 /stres 2 /kapi /gizlilik /sis /fisilti Gizli test /sayac',
      coverIntent: 'half',
      whispersByPlayer
    });
    assert.equal(res.ok, true);
    assert.equal(res.whispered, true);
    assert.equal(s.turnNumber, 2);
    assert.equal(s.phase, 'playing');
    assert.equal(s.players.p_solo.cover, 'half');
    assert.equal(s.combat?.active, true);
    assert.equal(s.combat.order.filter((o) => o.side === 'ally').length, 3);
    // 4 ham hasar - (yarım siper 1 + yelek 1) = 2 net hasar -> 10 HP
    assert.equal(s.players.p_solo.hp, 10);
    assert.equal(s.players.p_solo.stress, 2);
    assert.equal(s.tacticalMap.stealth, true);
    assert.equal(s.tacticalMap.fog, true);
    assert.ok(s.tacticalMap.props.some((p) => p.kind === 'door' && p.locked));
    assert.equal(whispersByPlayer.p_solo[0].text, 'Gizli test');
    assert.equal(s.clocks.length, 2);
    assert.equal(s.clocks[0].filled, 1);

    soloSubmitTurn(s, 'p_solo', { text: '/bitir-catisma /iyiles' });
    assert.equal(s.combat, null);
    assert.equal(s.players.p_solo.hp, 12);
    assert.equal(s.players.p_solo.stress, 0);
  });

  test('önizlemede sonraki raunt ve tekrar /catisma mevcut inisiyatifi korur', (t) => {
    const s = makeSoloState(1);
    soloStartCampaign(s, 'p_solo');
    let random = 0.2;
    t.mock.method(Math, 'random', () => random);
    soloSubmitTurn(s, 'p_solo', { text: '/catisma' });
    const firstOrder = structuredClone(s.combat.order);
    random = 0.8;
    soloSubmitTurn(s, 'p_solo', { text: '/catisma' });
    assert.equal(s.combat.round, 2);
    assert.deepEqual(s.combat.order, firstOrder);
  });

  test('/zar awaiting_roll açar ve soloAfterRoll sonucu işleyip playing\'e döner', () => {
    const s = makeSoloState(1);
    soloStartCampaign(s, 'p_solo');
    soloSubmitTurn(s, 'p_solo', { text: '/zar guc 14' });
    assert.equal(s.phase, 'awaiting_roll');
    assert.equal(s.pendingRolls.length, 1);
    const r = s.pendingRolls[0];
    assert.equal(r.stat, 'str');
    assert.equal(r.dc, 14);

    r.resolved = true;
    r.result = { natural: 16, total: 17, success: true };
    soloAfterRoll(s, r.id);
    assert.equal(s.phase, 'playing');
    assert.equal(s.pendingRolls.length, 0);
    assert.ok(s.feed.some((f) => /16 → toplam 17/.test(f.text)));
  });

  test('soloInteract kapıyı açar/kapatır, soloThrow ses halkası ekler', () => {
    const s = makeSoloState(1);
    soloStartCampaign(s, 'p_solo');
    const tok = s.tacticalMap.tokens.find((t) => t.id === 'p_solo');
    tok.x = 22;
    tok.y = 30;

    const door = s.tacticalMap.props.find((p) => p.id === 'door_1');
    const openRes = soloInteract(s, 'p_solo', 'door_1');
    assert.equal(openRes.ok, true);
    assert.equal(openRes.action, 'open');
    assert.equal(door.open, true);

    const closeRes = soloInteract(s, 'p_solo', 'door_1');
    assert.equal(closeRes.ok, true);
    assert.equal(closeRes.action, 'close');
    assert.equal(Boolean(door.open), false);

    const throwRes = soloThrow(s, 'p_solo', { x: 26, y: 30 }, 12);
    assert.equal(throwRes.ok, true);
    assert.equal(s.noiseEvents.length, 1);

    const farThrow = soloThrow(s, 'p_solo', { x: 80, y: 30 }, 12);
    assert.equal(farThrow.ok, false);
  });

  test('eşya devri, bırakma ve ortak kasa solo modda çalışır', () => {
    const s = makeSoloState(2);
    soloStartCampaign(s, 'p_solo');

    // Travma çantasını Elif'e ver
    const tr = soloTransferItem(s, 'p_solo', 'solo_bot_elif', 'medkit');
    assert.equal(tr.ok, true);
    assert.equal(s.players.p_solo.inventory.some((i) => i.id === 'medkit'), false);
    assert.equal(s.players.solo_bot_elif.inventory.some((i) => i.id === 'medkit'), true);

    // Gizli dosya bırakılamaz
    assert.equal(soloDropItem(s, 'p_solo', 'doc_1').ok, false);

    // Elif'ten kasaya koy ve geri al
    assert.equal(soloStashPut(s, 'solo_bot_elif', 'medkit').ok, true);
    assert.equal(s.stash.items.some((i) => i.id === 'medkit'), true);
    assert.equal(soloStashTake(s, 'p_solo', 'medkit').ok, true);
    assert.equal(s.players.p_solo.inventory.some((i) => i.id === 'medkit'), true);
  });
});
