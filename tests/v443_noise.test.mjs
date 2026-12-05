// v4.43 — Gürültü & dikkat dağıtma: ses halkasındaki düşmanlar şüphelenir ve sıradaki tur oraya yürür.
// Kaynaklar: oyuncunun taşı (/api/noise), tetikleyici noise/failNoise, GM cevabındaki noises.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { applyThrow, makeNoise } from '../bridge/server/noise.mjs';
import { normalizeTrigger } from '../bridge/server/triggers.mjs';
import { browserState } from '../bridge/server/http.mjs';
import { checkReply } from '../bridge/reply-check.mjs';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

const GUARD = { id: 'guard', label: 'Kapı Nöbetçisi', side: 'enemy', x: 60, y: 30, facing: 180, cone: 10 };
const LOCK = { id: 'door', label: 'Arka Kapı', kind: 'obstacle', x: 50, y: 30, w: 4, h: 8 };

function scene({ tokens = [GUARD], extra = {}, map = {} } = {}) {
  const stats = { str: 12, agi: 12, end: 12, int: 12, cha: 10, ctrl: 12 };
  return baseState({
    phase: 'playing',
    turnNumber: 9,
    players: {
      p1: makePlayer('p1', 'Bora', { archetypeId: 'veteran', stats, hp: 12, maxHp: 12, willpower: 10 }),
      p2: makePlayer('p2', 'Deniz', { archetypeId: 'veteran', stats, hp: 12, maxHp: 12, willpower: 10 })
    },
    tacticalMap: {
      title: 'Arka Avlu',
      props: [LOCK],
      zones: [],
      tokens: [{ id: 'p1', label: 'Bora', side: 'player', x: 24, y: 30 }, { id: 'p2', label: 'Deniz', side: 'player', x: 20, y: 50 }, ...tokens.map((t) => ({ ...t }))],
      ...map
    },
    ...extra
  });
}
const guardOf = (st) => st.tacticalMap.tokens.find((t) => t.id === 'guard');

describe('v4.43 gürültü kuralları', () => {
  test('halkadaki düşman şüphelenir; oyuncu, NPC, detect: false ve halka dışı etkilenmez; masaya 🔊 satırı', () => {
    const s = scene({ tokens: [GUARD, { id: 'far', label: 'Uzak', side: 'enemy', x: 95, y: 60 }, { id: 'deaf', label: 'Dron', side: 'enemy', x: 62, y: 30, detect: false }, { id: 'npc', label: 'Satıcı', side: 'npc', x: 58, y: 30 }] });
    const ev = makeNoise(s, { x: 55, y: 30, rM: 10, label: 'Bir kasa devrildi.' });
    assert.deepEqual(ev.heard, ['guard']);
    assert.deepEqual(guardOf(s).alert, { x: 55, y: 30, by: 'Bir kasa devrildi.', noise: true });
    assert.ok(s.tacticalMap.tokens.filter((t) => t.id !== 'guard').every((t) => !t.alert));
    assert.equal(s.feed.at(-1).speaker, '🔊 SES');
    assert.equal(s.noiseEvents.length, 1);
  });

  test('çatışmada ses kimseyi yürütmez', () => {
    const s = scene({ extra: { combat: { active: true, order: [] } } });
    assert.deepEqual(makeNoise(s, { x: 60, y: 30, label: 'Patlama' }).heard, []);
    assert.equal(guardOf(s).alert, undefined);
  });

  test('taş: en fazla 12 m, tur başına bir; keşif kapalıyken atılmaz', () => {
    const s = scene();
    assert.match(applyThrow(s, 'p1', { x: 60, y: 30 }).error, /En fazla 12 m/);
    const ok = applyThrow(s, 'p1', { x: 46, y: 30 });
    assert.equal(ok.ok, true);
    assert.equal(ok.noise.rM, 8);
    const al = guardOf(s).alert;
    assert.deepEqual([al.x, al.y, al.noise], [46, 30, true]);
    assert.match(al.by, /^Bora bir taş fırlattı/);
    assert.match(applyThrow(s, 'p1', { x: 30, y: 30 }).error, /zaten bir taş/);
    assert.equal(applyThrow(s, 'p2', { x: 30, y: 50 }).ok, true, 'diğer oyuncu da atabilir');
    s.combat = { active: true };
    assert.match(applyThrow(s, 'p2', { x: 30, y: 50 }).error, /çatışma dışında/);
  });

  test('tetikleyici noise / failNoise metre olarak saklanır (2–40)', () => {
    const t = normalizeTrigger({ id: 'k', kind: 'interact', target: 'door', failNoise: 100, noise: 'x' });
    assert.equal(t.failNoise, 40);
    assert.equal(t.noise, undefined);
  });

  test('tarayıcı sesi görür, kimin duyduğunu görmez', () => {
    const s = scene();
    makeNoise(s, { x: 55, y: 30, label: 'Tıkırtı' });
    const out = browserState(s);
    assert.equal(out.noiseEvents[0].label, 'Tıkırtı');
    assert.equal(out.noiseEvents[0].heard, undefined);
    assert.deepEqual(s.noiseEvents[0].heard, ['guard'], 'köprüde kalır');
  });

  test('reply-check: geçersiz noises uyarılır', () => {
    const s = scene();
    assert.ok(checkReply({ noises: { x: 1 } }, s, null).warnings.some((w) => w.includes('bir dizi')));
    assert.ok(checkReply({ noises: [{ x: 'a', y: 2 }] }, s, null).warnings.some((w) => w.includes('x/y sayı')));
    assert.ok(!checkReply({ noises: [{ x: 5, y: 2, label: 'Silah sesi' }] }, s, null).warnings.some((w) => w.includes('noises')));
  });
});

describe('v4.43 köprüde gürültü', () => {
  test('taş atışı: nöbetçi sese döner, sıradaki tur oraya yürür; ikinci taş ve uzak atış reddedilir', async () => {
    const b = await startBridge({ state: scene() });
    try {
      const far = await b.post('/api/noise', { playerId: 'p1', x: 70, y: 30 });
      assert.equal(far.status, 409);
      await new Promise((r) => setTimeout(r, 450));
      const res = await b.post('/api/noise', { playerId: 'p1', x: 46, y: 30 });
      assert.equal(res.status, 200);
      assert.deepEqual(res.json.noise, { x: 46, y: 30, rM: 8 });
      assert.equal(res.json.state.noiseEvents[0].heard, undefined);
      assert.ok(res.json.state.feed.some((e) => e.speaker === '🔊 SES' && /taş fırlattı/.test(e.text)));
      await new Promise((r) => setTimeout(r, 450));
      const again = await b.post('/api/noise', { playerId: 'p1', x: 30, y: 30 });
      assert.match(again.json.error, /zaten bir taş/);

      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p1', playerName: 'Bora', text: 'Kapıya süzülüyorum.' }] });
      assert.deepEqual(b.latestInbox().noiseEvents[0].heard, ['guard'], 'GM kimin duyduğunu bilir');
      const st = await b.gmReply({ phase: 'playing', feedEntries: [{ type: 'narration', text: 'Nöbetçi başını çevirdi.' }] });
      const g = guardOf(st);
      assert.ok(g.x < 60 && g.x > 46, `sese doğru yürüdü, kapının önünde durdu (${g.x},${g.y})`);
      assert.equal(g.facing, 180);
      assert.deepEqual(st.noiseEvents, [], 'yeni turda ses halkaları temizlenir');
    } finally {
      await b.stop();
    }
  });

  test('başarısız kilit kurcalama ses çıkarır: nesnenin yanındaki nöbetçi duyar', async () => {
    // zar 1: ZEK +1 = 2 < 14 → başarısız → failNoise
    const b = await startBridge({ state: scene({ tokens: [{ ...GUARD, x: 62 }] }), env: { YD_TEST_DICE: '1' } });
    try {
      await b.gmReply({ phase: 'playing', feedEntries: [{ type: 'narration', text: 'Kapı kilitli.' }], triggersPatch: { add: [{ id: 'lock', kind: 'interact', target: 'door', verb: 'Kilidi Kurcala', roll: { stat: 'int', dc: 14 }, failText: 'Maymuncuk kırıldı!', failNoise: 10 }] } });
      await b.post('/api/explore-move', { playerId: 'p1', x: 46, y: 30 });
      await new Promise((r) => setTimeout(r, 450));
      const res = await b.post('/api/interact', { playerId: 'p1', target: 'door' });
      assert.equal(res.status, 200);
      assert.equal(res.json.events[0].roll.success, false);
      const disk = b.diskState();
      assert.deepEqual(disk.tacticalMap.tokens.find((t) => t.id === 'guard').alert, { x: 50, y: 30, by: 'Kilidi Kurcala: ses yankılandı.', noise: true });
      assert.equal(disk.noiseEvents[0].kind, 'trigger');
    } finally {
      await b.stop();
    }
  });

  test('GM sesi: nöbetçi o tur yerinde, sıradaki tur sese yürür', async () => {
    const b = await startBridge({ state: scene() });
    try {
      let st = await b.gmReply({ phase: 'playing', feedEntries: [{ type: 'narration', text: 'Yan sokakta bir cam kırıldı.' }], noises: [{ x: 80, y: 50, rM: 20, label: 'Yan sokakta bir cam kırıldı.' }] });
      assert.deepEqual([guardOf(st).x, guardOf(st).y], [60, 30], 'aynı cevapta yürümez');
      assert.ok(st.feed.some((e) => e.speaker === '🔊 SES'));
      st = await b.gmReply({ phase: 'playing', feedEntries: [{ type: 'narration', text: 'Sessizlik.' }] });
      assert.ok(guardOf(st).x > 60, 'sese doğru yürüdü');
    } finally {
      await b.stop();
    }
  });

  test('sisli sahnede görülmeyen biri fark ederse gizlilik satırı adını vermez', async () => {
    // Görüş 5 m (10 birim); nöbetçi (60,30) 10 birimlik konisiyle batıya bakıyor. Bora (52,30)'a yürür → nöbetçi 8 birimde,
    // ama aradaki kapı (obstacle = yarım siper) görüşü kesmez; görüş menzili 10 birim, nöbetçi 8'de: görünür olur.
    // Bu yüzden menzili 4 m'ye (8 birim) indirip Bora'yı 51'e yürütüyoruz: nöbetçi 9 birimde, ekip görmez, o Bora'yı görür.
    const b = await startBridge({ state: scene({ map: { fog: true, stealth: true, visionM: 4, props: [] } }), env: { YD_TEST_DICE: '1' } });
    try {
      const walk = await b.post('/api/explore-move', { playerId: 'p1', x: 51, y: 30 });
      assert.equal(walk.json.move.spotted, true);
      const st = walk.json.state;
      const line = st.feed.find((e) => e.speaker === '🤫 GİZLİLİK');
      assert.match(line.text, /Bora görmediğin birinin görüş alanına girdi/);
      assert.doesNotMatch(JSON.stringify(st), /Kapı Nöbetçisi/, 'adı hiçbir yerde yok');
      assert.match(st.exploreHalt.reason, /görülmeyen biri/);
      assert.equal(st.exploreMoves[0].checks[0].source, 'görülmeyen biri');
      assert.equal(b.diskState().exploreMoves[0].checks[0].source, 'Kapı Nöbetçisi', 'GM gerçek adı görür');
    } finally {
      await b.stop();
    }
  });
});
