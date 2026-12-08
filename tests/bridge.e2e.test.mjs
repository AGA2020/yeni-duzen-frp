// End-to-end: the real bridge process, a fake host (HTTP) and a fake GM (outbox files).
// Dice are fixed with YD_TEST_DICE so every rule can be checked to the exact number.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { startBridge, startTable, makePlayer, GEAR, baseState, waitFor, WAIT_FOR_TURN } from './helpers.mjs';

async function withTable(players, opts, fn) {
  const b = await startTable(players, opts);
  try {
    await fn(b);
  } catch (err) {
    err.message += `\n--- bridge output ---\n${b.output}`;
    throw err;
  } finally {
    await b.stop();
  }
}

const ali = (extra) => makePlayer('p_ali', 'Ali', extra);
const ayse = (extra) => makePlayer('p_ayse', 'Ayşe', extra);
const can = (extra) => makePlayer('p_can', 'Can', extra);
const roll = (id, playerId, extra = {}) => ({ id, playerId, stat: 'aim', dc: 10, reason: `test ${id}`, ...extra });
const feedText = (s) => s.feed.map((f) => f.text).join('\n');
const noteTexts = (packet) => (packet?.gmNotes || []).map((n) => `${n.level}: ${n.text}`).join('\n');

// Submits an (empty) player turn so the bridge writes a fresh inbox packet carrying the GM notes
async function nextPacket(b) {
  const s = await b.state();
  await b.post('/api/turn', { eventType: 'player_turn', actions: [], players: s.players });
  return b.latestInbox();
}

describe('tam tur döngüsü', () => {
  test('lobi → kampanya başlangıcı → GM cevabı → zar → GM\'e sonuç', async () => {
    const b = await startBridge({ state: baseState(), dice: [15] });
    try {
      const players = {
        p_ali: ali({ locked: true, inventory: [GEAR.ak47(), GEAR.bandage()] }),
        p_ayse: ayse({ locked: true, inventory: [GEAR.m4(), GEAR.vest()] })
      };
      const sync = await b.post('/api/sync-players', { players, announcement: 'Ekip toplandı.' });
      assert.equal(sync.status, 200);
      let s = await b.state();
      assert.deepEqual(Object.keys(s.players).sort(), ['p_ali', 'p_ayse']);
      assert.match(feedText(s), /Ekip toplandı/);

      // Host starts the campaign → packet for the GM
      const start = await b.post('/api/turn', { eventType: 'start_campaign', players });
      assert.equal(start.status, 200);
      assert.equal(start.json.state.phase, 'lobby');
      assert.equal(start.json.state.profileReview.pending, true);
      const packet = b.latestInbox();
      assert.equal(packet.eventType, 'start_campaign');
      assert.ok(Array.isArray(packet.gmBrief) && packet.gmBrief.length > 3);
      assert.ok(packet.protocolVersion);
      const snapAli = packet.rosterSnapshot.find((p) => p.id === 'p_ali');
      assert.deepEqual(snapAli.loadout.weapons, [{ id: 'ak47', name: 'Yıpranmış AK-47', ammo: 24, tier: 'expert', proficient: true }]);
      assert.deepEqual(snapAli.loadout.usableItems.map((i) => i.id), ['bandage_1']);
      assert.equal(packet.rosterSnapshot.find((p) => p.id === 'p_ayse').loadout.armor, 1);

      // GM answers: new scene + an AIM roll without weaponId (Ali has exactly one gun)
      s = await b.gmApproveProfiles({
        turnNumber: 1,
        scenePatch: { title: 'Kontrol Noktası', coverAvailable: 'half', coverNote: 'Beton bariyerler' },
        feedEntries: [{ speaker: 'GM', text: 'Yağmur projektörlerin altında parlıyor.' }],
        pendingRolls: [roll('r1', 'p_ali', { dc: 12, reason: 'Drona ateş' })]
      });
      assert.equal(s.turnNumber, 1);
      assert.equal(s.phase, 'awaiting_roll');
      assert.match(feedText(s), /projektörlerin/);
      assert.equal(s.pendingRolls[0].weaponId, 'ak47');
      assert.equal(s.pendingRolls[0].autoWeapon, true);
      assert.equal(b.files('inbox').length, 1, 'önceki paket arşivlenir ve zar sonuçları hemen sıraya girer');
      assert.equal(b.latestInbox().eventType, 'roll_result');
      assert.equal(b.latestInbox().resolvedRolls[0].result.total, 17);
      assert.ok(b.files('logs/processed').length >= 2);

      // Ali rolls: d20(15) + NİŞAN 2 = 17 ≥ 12, one round spent
      const r = await b.roll('r1', 'p_ali');
      assert.equal(r.status, 200);
      assert.equal(r.json.roll.natural, 15);
      assert.equal(r.json.roll.total, 17);
      assert.equal(r.json.roll.success, true);
      assert.equal(r.json.roll.ammo.left, 23);
      s = await b.state();
      assert.equal(s.players.p_ali.inventory.find((i) => i.id === 'ak47').ammo, 23);
      assert.equal(s.phase, 'gm_thinking');

      const resultPacket = b.latestInbox();
      assert.equal(resultPacket.eventType, 'roll_result');
      assert.equal(resultPacket.resolvedRolls[0].result.total, 17);
      assert.match(noteTexts(resultPacket), /tek silahı "ak47" otomatik bağlandı/);

      // The same roll can't be rolled twice
      assert.equal((await b.roll('r1', 'p_ali')).status, 409);

      // GM narrates, back to free play, players act
      s = await b.gmReply({ feedEntries: [{ text: 'Dron düştü.' }] });
      assert.equal(s.phase, 'playing');
      assert.equal(s.turnNumber, 2);
      const turn = await b.post('/api/turn', {
        eventType: 'player_turn',
        actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Bariyere koşuyorum.' }],
        players: s.players
      });
      assert.equal(turn.status, 200);
      const actPacket = b.latestInbox();
      assert.equal(actPacket.actions[0].text, 'Bariyere koşuyorum.');
      assert.equal(actPacket.actions[0].cover, 'open');
      assert.equal(actPacket.coverAvailable, 'half');
    } catch (err) {
      err.message += `\n--- bridge output ---\n${b.output}`;
      throw err;
    } finally {
      await b.stop();
    }
  });

  test('zar sonucu istemciden kabul edilmez, başkasının zarı atılamaz', async () => {
    await withTable([ali(), ayse()], { dice: [10] }, async (b) => {
      await b.gmReply({ pendingRolls: [roll('r1', 'p_ali', { weaponId: null })] });
      const forged = await b.post('/api/turn', { eventType: 'roll_result', rollId: 'r1', playerId: 'p_ali', natural: 20 });
      assert.equal(forged.status, 400);
      assert.equal((await b.roll('r1', 'p_ayse')).status, 409);
      assert.equal((await b.roll('yok', 'p_ali')).status, 409);
      assert.equal((await b.roll('r1', 'p_ali')).status, 200);
    });
  });

  test('wait-for-turn GM\'e bekleyen paketi basar', async () => {
    await withTable([ali()], {}, async (b) => {
      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', text: 'Bekliyorum' }] });
      const child = spawn(process.execPath, [WAIT_FOR_TURN], { env: { ...process.env, YD_CAMPAIGN_DIR: b.dir } });
      let out = '';
      child.stdout.on('data', (d) => { out += d; });
      const code = await new Promise((r) => child.once('exit', r));
      assert.equal(code, 0);
      assert.match(out, /GM_TURN_ARRIVED/);
      assert.match(out, /Bekliyorum/);
    });
  });
});

describe('hasar, siper ve zırh', () => {
  test('yarım siper + yelek hasarı emer; ignoreCover / ignoreArmor deler', async () => {
    await withTable([ayse({ cover: 'half', inventory: [GEAR.vest()] })], {}, async (b) => {
      let s = await b.gmReply({ playerPatches: { p_ayse: { hpDelta: -5 } } });
      assert.equal(s.players.p_ayse.hp, 9, '5 − 1 siper − 1 yelek = 3 hasar');
      assert.match(feedText(s), /Yarım siper \+ zırh/);

      s = await b.gmReply({ playerPatches: { p_ayse: { hpDelta: -5, ignoreCover: true } } });
      assert.equal(s.players.p_ayse.hp, 5, 'yalnız yelek: 4 hasar');

      s = await b.gmReply({ playerPatches: { p_ayse: { hpDelta: -5, ignoreCover: true, ignoreArmor: true } } });
      assert.equal(s.players.p_ayse.hp, 0);

      s = await b.gmReply({ playerPatches: { p_ayse: { hpDelta: 50 } } });
      assert.equal(s.players.p_ayse.hp, 12, 'iyileşme maxHp ile sınırlı ve siperden etkilenmez');
    });
  });

  test('küçük hasar siperle sıfırlanır ama iyileşmeye dönmez', async () => {
    await withTable([ayse({ cover: 'full', hp: 10, inventory: [GEAR.vest()] })], {}, async (b) => {
      const s = await b.gmReply({ playerPatches: { p_ayse: { hpDelta: -2 } } });
      assert.equal(s.players.p_ayse.hp, 10);
    });
  });

  test('siper hedefi sahneyle sınırlanır, yeni sahne siperi taşımaz, ölü açıkta kalır', async () => {
    const players = [ali({ coverIntent: 'full' }), ayse({ cover: 'full' }), can({ cover: 'half' })];
    await withTable(players, { scene: { coverAvailable: 'half' } }, async (b) => {
      let s = await b.gmReply({ playerPatches: { p_can: { alive: false } } });
      assert.equal(s.players.p_ali.cover, 'half');
      assert.equal(s.players.p_ali.coverIntent, null);
      assert.equal(s.players.p_ayse.cover, 'half', 'sahne tam siper vermiyorsa tam siper düşer');
      assert.equal(s.players.p_can.cover, 'open');

      assert.match(noteTexts(await nextPacket(b)), /yarım siper hedefledi|tam siper hedefledi/);
      s = await b.gmReply({ scenePatch: { title: 'Açık Meydan' } });
      assert.equal(s.scene.coverAvailable, undefined);
      assert.match(noteTexts(await nextPacket(b)), /Açık Meydan.*coverAvailable yazılmadı/);

      s = await b.gmReply({ scenePatch: { coverAvailable: 'none' } });
      assert.equal(s.players.p_ali.cover, 'open');
      assert.equal(s.players.p_ayse.cover, 'open');

      s = await b.gmReply({ playerPatches: { p_ali: { cover: 'full' } } });
      assert.equal(s.players.p_ali.cover, 'full', 'GM\'in kararı son sözdür');
    });
  });

  test('tam siper: savunma zarı +4, NİŞAN zarı −2; sipere koşma başarıyla siper verir', async () => {
    await withTable([ali({ cover: 'full' }), ayse()], { dice: [10, 10, 12, 3] }, async (b) => {
      await b.gmReply({
        pendingRolls: [
          roll('def', 'p_ali', { stat: 'agi', defense: true }),
          roll('aim', 'p_ali', { weaponId: null }),
          roll('dash', 'p_ayse', { stat: 'agi', dc: 12, coverOnSuccess: 'full' }),
        ]
      });
      const def = (await b.roll('def', 'p_ali')).json.roll;
      assert.equal(def.coverMod, 4);
      assert.equal(def.total, 15);
      const aim = (await b.roll('aim', 'p_ali')).json.roll;
      assert.equal(aim.coverMod, -2);
      assert.equal(aim.total, 10);
      assert.equal(aim.ammo, null);
      const dash = (await b.roll('dash', 'p_ayse')).json.roll;
      assert.equal(dash.total, 13);
      const s = await b.state();
      assert.equal(s.players.p_ayse.cover, 'full');
      assert.match(feedText(s), /Ayşe siper aldı: Tam siper/);
    });
  });
});

describe('stres ve kırılma', () => {
  test('stres cezası: Gergin −1 (İRADE hariç), Panik −2', async () => {
    await withTable([ali({ stress: 6 }), ayse({ stress: 8 })], { dice: [10, 10, 10] }, async (b) => {
      await b.gmReply({
        pendingRolls: [
          roll('a1', 'p_ali', { weaponId: null }),
          roll('a2', 'p_ali', { stat: 'wil' }),
          roll('b1', 'p_ayse', { stat: 'wil' })
        ]
      });
      assert.equal((await b.roll('a1', 'p_ali')).json.roll.stressPenalty, -1);
      assert.equal((await b.roll('a2', 'p_ali')).json.roll.stressPenalty, 0);
      const b1 = (await b.roll('b1', 'p_ayse')).json.roll;
      assert.equal(b1.stressPenalty, -2);
      assert.equal(b1.total, 9);
    });
  });

  test('doğal 1 her zaman başarısız ve +1 stres, doğal 20 her zaman başarılı', async () => {
    await withTable([ali()], { dice: [1, 20] }, async (b) => {
      await b.gmReply({ pendingRolls: [roll('lo', 'p_ali', { dc: 2, weaponId: null }), roll('hi', 'p_ali', { dc: 40, weaponId: null })] });
      assert.equal((await b.roll('lo', 'p_ali')).json.roll.success, false);
      assert.equal((await b.roll('hi', 'p_ali')).json.roll.success, true);
      const s = await b.state();
      assert.equal(s.players.p_ali.stress, 1);
    });
  });

  test('10 strese çıkan oyuncu kırılma zarı atar: başarı → 8, başarısızlık → 6 + etki', async () => {
    await withTable([ali(), ayse()], { dice: [20, 1, 2] }, async (b) => {
      let s = await b.gmReply({ playerPatches: { p_ali: { stressDelta: 12 }, p_ayse: { stress: 10 } } });
      assert.equal(s.phase, 'awaiting_roll');
      const breaks = s.pendingRolls.filter((r) => r.kind === 'breaking');
      assert.equal(breaks.length, 2);
      assert.ok(breaks.every((r) => r.stat === 'wil' && r.dc === 12));

      const idAli = breaks.find((r) => r.playerId === 'p_ali').id;
      const idAyse = breaks.find((r) => r.playerId === 'p_ayse').id;
      assert.equal((await b.roll(idAli, 'p_ali')).json.roll.success, true);
      const fail = (await b.roll(idAyse, 'p_ayse')).json.roll;
      assert.equal(fail.success, false);
      assert.equal(fail.breakEffect, 'KIRILMA: Kaçış');
      s = await b.state();
      assert.equal(s.players.p_ali.stress, 8);
      assert.equal(s.players.p_ayse.stress, 6);
      assert.ok(s.players.p_ayse.statusEffects.includes('KIRILMA: Kaçış'));
    });
  });

  test('kritik hata 10 strese iterse aynı zar turunda kırılma zarı açılır', async () => {
    await withTable([ali({ stress: 9 })], { dice: [1] }, async (b) => {
      await b.gmReply({ pendingRolls: [roll('r1', 'p_ali', { weaponId: null })] });
      const r = await b.roll('r1', 'p_ali');
      assert.equal(r.json.waitingMoreRolls, true);
      const s = await b.state();
      assert.equal(s.phase, 'awaiting_roll');
      assert.ok(s.pendingRolls.some((p) => p.kind === 'breaking' && !p.resolved));
    });
  });

  test('ölen oyuncu: anma kaydı, diğerlerine +2 stres, ona istenen zarlar atlanır', async () => {
    await withTable([ali(), ayse({ stress: 3 }), can()], {}, async (b) => {
      const s = await b.gmReply({
        playerPatches: { p_ali: { alive: false, deathCause: 'Dron füzesi' } },
        pendingRolls: [roll('dead', 'p_ali'), roll('ghost', 'p_kimse')]
      });
      assert.equal(s.pendingRolls.length, 0);
      assert.equal(s.phase, 'playing', 'atılamayacak zar masayı kilitlememeli');
      assert.equal(s.players.p_ayse.stress, 5);
      assert.equal(s.players.p_can.stress, 2);
      assert.equal(s.players.p_ali.stress, 0);
      assert.equal(s.codex.fallen.at(-1).cause, 'Dron füzesi');
      const notes = noteTexts(await nextPacket(b));
      assert.match(notes, /ölü \(KIA\) oyuncu Ali/);
      assert.match(notes, /bilinmeyen oyuncu id'si "p_kimse"/);
    });
  });
});

describe('mermi ve avantaj', () => {
  test('seri atış mermi harcar, şarjör yetmezse tetik boşa düşer', async () => {
    const gun = { ...GEAR.ak47(), ammo: 4 };
    await withTable([ali({ inventory: [gun] })], { dice: [12] }, async (b) => {
      await b.gmReply({
        pendingRolls: [roll('burst', 'p_ali', { weaponId: 'ak47', ammoCost: 3 }), roll('click', 'p_ali', { weaponId: 'ak47', ammoCost: 3 })]
      });
      const burst = (await b.roll('burst', 'p_ali')).json.roll;
      assert.equal(burst.ammo.left, 1);
      const click = (await b.roll('click', 'p_ali')).json.roll;
      assert.equal(click.outOfAmmo, true);
      assert.equal(click.success, false);
      assert.equal(click.natural, null);
      const s = await b.state();
      assert.equal(s.players.p_ali.inventory[0].ammo, 1);
      assert.match(feedText(s), /ŞARJÖR BOŞ/);
    });
  });

  test('birden fazla silah + weaponId yok → mermi düşmez, GM uyarılır; olmayan silah da uyarılır', async () => {
    await withTable([ayse({ inventory: [GEAR.m4(), GEAR.makarov()] })], { dice: [10, 10] }, async (b) => {
      const s = await b.gmReply({ pendingRolls: [roll('r1', 'p_ayse'), roll('r2', 'p_ayse', { weaponId: 'rpg' })] });
      assert.equal(s.pendingRolls[0].weaponId, null);
      assert.equal(s.pendingRolls[1].weaponId, null);
      await b.roll('r1', 'p_ayse');
      await b.roll('r2', 'p_ayse');
      const after = await b.state();
      assert.deepEqual(after.players.p_ayse.inventory.map((i) => i.ammo), [20, 12]);
      const notes = noteTexts(b.latestInbox());
      assert.match(notes, /birden fazla silahı var/);
      assert.match(notes, /"rpg" Ayşe'in envanterinde yok/);
    });
  });

  test('avantaj yükseği, dezavantaj düşüğü alır; ikisi birden iptal olur', async () => {
    await withTable([ayse({ inventory: [GEAR.fakeId()] })], { dice: [3, 17, 3, 17, 9] }, async (b) => {
      await b.gmReply({
        pendingRolls: [
          roll('adv', 'p_ayse', { stat: 'int', tags: ['bluff', 'uçmak'] }),
          roll('dis', 'p_ayse', { stat: 'int', disadvantage: true }),
          roll('both', 'p_ayse', { stat: 'int', tags: ['bluff'], disadvantage: true })
        ]
      });
      const adv = (await b.roll('adv', 'p_ayse')).json.roll;
      assert.equal(adv.advantageMode, 'advantage');
      assert.deepEqual(adv.dice, [3, 17]);
      assert.equal(adv.natural, 17);
      assert.ok(adv.advantageSources.includes('Sahte Asayiş Geçiş Kartı'));
      const dis = (await b.roll('dis', 'p_ayse')).json.roll;
      assert.equal(dis.natural, 3);
      const both = (await b.roll('both', 'p_ayse')).json.roll;
      assert.equal(both.advantageMode, null);
      assert.deepEqual(both.dice, [9]);
      assert.match(noteTexts(b.latestInbox()), /bilinmeyen etiket\(ler\) uçmak/);
    });
  });
});

describe('eşya kullanımı', () => {
  test('travma çantası can çekişeni kaldırır, duman ekibe o tur avantaj verir, ölüye eşya işlemez', async () => {
    const players = [
      ali({ inventory: [GEAR.medkit()], pendingUse: { itemId: 'medkit', targetId: 'p_ayse' } }),
      ayse({ hp: 0, dyingTurns: 2, statusEffects: ['Kanama'] }),
      can({ inventory: [GEAR.smoke(), GEAR.bandage()], pendingUse: { itemId: 'bandage_1', targetId: 'p_olu' } }),
      makePlayer('p_olu', 'Ölü', { alive: false, hp: 0 })
    ];
    await withTable(players, { dice: [4, 16] }, async (b) => {
      const s0 = await b.state();
      const res = await b.post('/api/turn', {
        eventType: 'player_turn',
        actions: [
          { playerId: 'p_ali', text: 'Ayşe\'yi topluyorum' },
          { playerId: 'p_can', text: 'Sargıyı deniyorum' }
        ],
        players: s0.players
      });
      assert.equal(res.status, 200);
      let s = await b.state();
      assert.equal(s.players.p_ayse.hp, 4);
      assert.equal(s.players.p_ayse.dyingTurns, 0);
      assert.deepEqual(s.players.p_ayse.statusEffects, []);
      assert.equal(s.players.p_ali.inventory[0].uses, 1);
      assert.equal(s.players.p_ali.pendingUse, null);
      assert.equal(s.players.p_can.inventory.find((i) => i.id === 'bandage_1').uses, 1, 'başarısız kullanım hak harcamaz');
      const packet = b.latestInbox();
      assert.equal(packet.actions[0].itemUse.ok, true);
      assert.equal(packet.actions[1].itemUse.ok, false);

      // Smoke next turn → squad advantage on stealth rolls that turn only
      await b.gmReply({});
      s = await b.state();
      s.players.p_can.pendingUse = { itemId: 'smoke', targetId: 'p_can' };
      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_can', text: 'Duman!' }], players: s.players });
      s = await b.state();
      assert.deepEqual(s.squadEffects.map((e) => e.tag).sort(), ['escape', 'stealth']);
      assert.equal(s.players.p_can.inventory.some((i) => i.id === 'smoke'), false, 'tükenen eşya envanterden düşer');
      await b.gmReply({ pendingRolls: [roll('sneak', 'p_ali', { stat: 'agi', tags: ['stealth'] })] });
      const sneak = (await b.roll('sneak', 'p_ali')).json.roll;
      assert.equal(sneak.natural, 16);
      assert.ok(sneak.advantageSources.includes('El Yapımı Duman Bombası'));

      await b.gmReply({});
      s = await b.state();
      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', text: 'İlerliyoruz' }], players: s.players });
      assert.deepEqual((await b.state()).squadEffects, []);
    });
  });
});

describe('sayaçlar', () => {
  test('ekle, zara bağla, dolunca duyur, set/remove; olmayan sayaçlar GM\'e bildirilir', async () => {
    await withTable([ali()], { dice: [2, 14] }, async (b) => {
      let s = await b.gmReply({
        clockPatch: { add: [{ id: 'alarm', label: 'Alarm', segments: 4, kind: 'danger' }], tick: { hayalet: 1 } },
        pendingRolls: [
          roll('r1', 'p_ali', { dc: 15, weaponId: null, clockOnFail: 'alarm', clockTicks: 4 }),
          roll('r2', 'p_ali', { weaponId: null, clockOnSuccess: 'yok' })
        ]
      });
      assert.equal(s.clocks.length, 1);
      assert.equal(s.pendingRolls.find((r) => r.id === 'r2').clockOnSuccess, null);

      await b.roll('r1', 'p_ali');
      s = await b.state();
      const alarm = s.clocks.find((c) => c.id === 'alarm');
      assert.equal(alarm.filled, 4);
      assert.equal(alarm.completedTurn, s.turnNumber);
      assert.match(feedText(s), /SAYAÇ DOLDU: Alarm/);

      const lastRoll = await b.roll('r2', 'p_ali');
      assert.equal(lastRoll.status, 200);
      const notes = noteTexts(b.latestInbox());
      assert.match(notes, /"hayalet" adında sayaç yok/);
      assert.match(notes, /clockOnSuccess "yok"/);

      s = await b.gmReply({ clockPatch: { set: { alarm: 1 } } });
      assert.equal(s.clocks[0].filled, 1);
      assert.equal(s.clocks[0].completedTurn, null);
      s = await b.gmReply({ clockPatch: { remove: ['alarm'] } });
      assert.equal(s.clocks.length, 0);
    });
  });
});

describe('ikna çekişmesi', () => {
  test('beraberlikte yalnız berabere kalanlar tekrar atar, sonra kazanan ilan edilir', async () => {
    await withTable([ali(), ayse(), can({ stats: { aim: 0, agi: 0, end: 0, int: 0, wil: 0 } })], { dice: [10, 10, 5, 15, 4] }, async (b) => {
      await b.gmReply({
        pendingRolls: ['p_ali', 'p_ayse', 'p_can'].map((pid) => roll(`c_${pid}`, pid, { stat: 'wil', contested: true }))
      });
      await b.roll('c_p_ali', 'p_ali');
      await b.roll('c_p_ayse', 'p_ayse');
      const last = await b.roll('c_p_can', 'p_can');
      assert.equal(last.json.tiebreaker, true);
      let s = await b.state();
      assert.equal(s.phase, 'awaiting_roll');
      assert.deepEqual(s.pendingRolls.map((r) => r.playerId).sort(), ['p_ali', 'p_ayse']);
      assert.ok(s.pendingRolls.every((r) => /^BERABERLİK BOZMA: test c_p_/.test(r.reason)));

      const [tA, tB] = s.pendingRolls;
      await b.roll(tA.id, tA.playerId);
      await b.roll(tB.id, tB.playerId);
      s = await b.state();
      assert.match(feedText(s), /(Ali|Ayşe) \(16\) İkna çekişmesini kazandı/);
      assert.equal(s.phase, 'gm_thinking');
    });
  });
});

describe('dayanıklılık', () => {
  test('host\'un eski oyuncu kopyası, köprünün zar sırasında uyguladığı mermi ve stresi silmez', async () => {
    const players = [ali({ stress: 0, inventory: [GEAR.ak47()] }), ayse({ inventory: [GEAR.m4()] })];
    await withTable(players, { dice: [1, 10] }, async (b) => {
      await b.gmReply({ pendingRolls: [roll('ra', 'p_ali'), roll('rb', 'p_ayse')] });
      // Two players click at once: the host sends the second request before the first answer came back,
      // so both carry the same pre-roll roster
      const stale = (await b.state()).players;
      await b.roll('ra', 'p_ali', stale);
      await b.roll('rb', 'p_ayse', stale);
      const s = await b.state();
      assert.equal(s.players.p_ali.inventory[0].ammo, 23, 'Ali\'nin mermisi geri gelmemeli');
      assert.equal(s.players.p_ayse.inventory[0].ammo, 19);
      assert.equal(s.players.p_ali.stress, 1, 'kritik hata stresi kaybolmamalı');
      assert.ok(s.pendingRolls.every((r) => r.resolved));
    });
  });

  test('sync-players eski kopyası da köprü alanlarını ezmez; yalnız ad/biyografi/hazır bilgisi alınır', async () => {
    await withTable([ali({ inventory: [GEAR.ak47()] })], { dice: [10] }, async (b) => {
      const stale = (await b.state()).players;
      await b.gmReply({ playerPatches: { p_ali: { hpDelta: -4, stressDelta: 3 } }, pendingRolls: [roll('r', 'p_ali')] });
      await b.roll('r', 'p_ali');
      stale.p_ali = { ...stale.p_ali, name: 'Ali Usta', ready: true, draftAction: 'Pusu', hp: 12, stress: 0 };
      await b.post('/api/sync-players', { players: stale });
      const p = (await b.state()).players.p_ali;
      assert.equal(p.name, 'Ali Usta');
      assert.equal(p.ready, true);
      assert.equal(p.draftAction, 'Pusu');
      assert.equal(p.hp, 8);
      assert.equal(p.stress, 3);
      assert.equal(p.inventory[0].ammo, 23);
    });
  });

  test('ölen karakterin eski kopyası onu diriltmez, ama yeni takviye karakter kabul edilir', async () => {
    await withTable([ali({ charId: 'c_eski' }), ayse()], {}, async (b) => {
      const stale = (await b.state()).players;
      await b.gmReply({ playerPatches: { p_ali: { alive: false } } });
      await b.post('/api/sync-players', { players: stale });
      let s = await b.state();
      assert.equal(s.players.p_ali.alive, false, 'eski kopya ölüyü diriltmemeli');

      const recruit = makePlayer('p_ali', 'Takviye Zeynep', { charId: 'c_yeni', hp: 11, maxHp: 11, locked: true });
      await b.post('/api/sync-players', { players: { ...s.players, p_ali: recruit } });
      s = await b.state();
      assert.equal(s.players.p_ali.name, 'Takviye Zeynep');
      assert.equal(s.players.p_ali.alive, true);
      assert.equal(s.players.p_ali.maxHp, 11);
    });
  });

  test('lobide host oyuncuları tamamen belirler', async () => {
    const b = await startBridge({ state: baseState({ players: { p_ali: ali({ hp: 3 }) } }) });
    try {
      await b.post('/api/sync-players', { players: { p_ali: ali({ hp: 12, archetype: 'medic' }) } });
      const p = (await b.state()).players.p_ali;
      assert.equal(p.hp, 12);
      assert.equal(p.archetype, 'medic');
    } finally {
      await b.stop();
    }
  });

  test('bozuk GM cevabı köprüyü kilitlemez: reddedilir, tur GM\'e hata notuyla yeniden gönderilir', async () => {
    await withTable([ali()], {}, async (b) => {
      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', text: 'Kapıyı tekmeliyorum' }] });
      const before = await b.state();
      const s = await b.gmReply({ feedEntries: [{ text: 'Geçerli satır' }, null], turnNumber: 99 });
      assert.equal((await b.get('/api/health')).status, 200);
      assert.equal(s.turnNumber, before.turnNumber, 'reddedilen cevaptan hiçbir şey uygulanmamalı');
      assert.doesNotMatch(feedText(s), /Geçerli satır/);
      assert.equal(b.files('outbox').length, 0);
      assert.ok(b.files('logs/processed').some((f) => f.includes('_rejected_')));

      assert.equal(b.files('inbox').length, 1, 'GM\'in uyanması için tek bir yeni paket');
      const packet = b.latestInbox();
      assert.equal(packet.actions[0].text, 'Kapıyı tekmeliyorum', 'aynı tur yeniden gönderilir');
      assert.ok(packet.rejectedReply);
      assert.match(noteTexts(packet), /^hata: .*uygulanamadı/m);

      // Not an object at all
      await b.gmReply('[1, 2, 3]');
      assert.match(noteTexts(b.latestInbox()), /JSON nesnesi olmalı/);

      // The GM fixes it and play continues
      const fixed = await b.gmReply({ feedEntries: [{ text: 'Kapı yerinden fırladı.' }] });
      assert.equal(fixed.phase, 'playing');
      assert.match(feedText(fixed), /Kapı yerinden fırladı/);
    });
  });

  test('geçersiz JSON outbox\'ta yazılması bitene kadar bekletilir, sonra uygulanır', async () => {
    await withTable([ali()], {}, async (b) => {
      const fs = await import('node:fs');
      const path = await import('node:path');
      const packet = await nextPacket(b);
      const file = path.join(b.dir, 'outbox', 'reply_partial.json');
      fs.writeFileSync(file, '{"feedEntries": [{"text": "yar');
      await new Promise((r) => setTimeout(r, 600));
      assert.ok(fs.existsSync(file), 'yarım dosya tüketilmemeli');
      fs.writeFileSync(file, JSON.stringify({
        sessionId: packet.sessionId, requestId: packet.requestId, feedEntries: [{ text: 'yarım kalmıştı' }]
      }));
      await waitFor(() => !fs.existsSync(file), { what: 'partial reply consumed' });
      assert.match(feedText(await b.state()), /yarım kalmıştı/);
    });
  });
});

describe('gizlilik', () => {
  test('gizli GM dosyaları ve köprü kodu tarayıcıya kapalı', async () => {
    await withTable([ali()], {}, async (b) => {
      for (const p of [
        '/..%2fcampaign%2fgm_secret%2fworld_bible.md',
        '/..%2f..%2fcampaign%2fgm_secret%2fnpcs.json',
        '/..%2fbridge%2fgm-bridge.mjs',
        '/%2e%2e/campaign/gm_secret/story_ledger.md',
        '/media/..%2fpublic_state.json',
        '/media/..%2fwhispers.json',
        '/media/..%2flogs%2fgm_notes.json'
      ]) {
        const res = await b.get(p);
        assert.notEqual(res.status, 200, `${p} sızdı`);
      }
      assert.equal((await b.get('/')).status, 200);
    });
  });

  test('fısıltılar yalnızca relay isteğinde ve yalnız iki tarafa gider', async () => {
    await withTable([ali(), ayse(), can()], {}, async (b) => {
      assert.equal((await b.post('/api/whisper', { fromPlayerId: 'p_ali', toPlayerId: 'p_ayse', text: ' ' })).status, 400);
      const res = await b.post('/api/whisper', { fromPlayerId: 'p_ali', fromName: 'Ali', toPlayerId: 'p_ayse', toName: 'Ayşe', text: 'Can\'a güvenme' });
      assert.equal(res.status, 200);
      const w = res.json.whispersByPlayer;
      assert.equal(w.p_ayse[0].kind, 'p2p');
      assert.equal(w.p_ali[0].kind, 'p2p_sent');
      assert.equal(w.p_can, undefined);
      assert.equal((await b.get('/api/state')).json.whispersByPlayer, undefined);
      assert.ok((await b.get('/api/state?relay=1')).json.whispersByPlayer.p_ayse);
    });
  });
});
