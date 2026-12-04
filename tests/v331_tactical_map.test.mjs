import test from 'node:test';
import assert from 'node:assert/strict';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

async function submitTurn(b, actions = []) {
  const res = await b.post('/api/turn', { eventType: 'player_turn', actions });
  assert.equal(res.status, 200);
  return b.latestInbox();
}

function replyTo(packet, fields = {}) {
  return { sessionId: packet.sessionId, requestId: packet.requestId, ...fields };
}

test('Turn 0 kampanya sıfırlama varsayılan 3. Bulvar Anlık Saha Krokisi ile gelir', async () => {
  const b = await startBridge({ state: baseState({ phase: 'playing', turnNumber: 2 }) });
  try {
    const reset = await b.post('/api/saves/reset', {});
    assert.equal(reset.status, 200);
    const tm = reset.json?.state?.tacticalMap;
    assert.ok(tm, 'tacticalMap oluşturuldu');
    assert.match(tm.title, /3\. Bulvar/);
    assert.equal(tm.backdropUrl, 'assets/battlemap_3rd_avenue.jpg');
    assert.ok(tm.props.some((p) => p.id === 'van' && p.kind === 'vehicle'));
    assert.ok(tm.props.some((p) => p.id === 'barricade' && p.cover === 'full'));
    assert.ok(tm.zones.some((z) => z.id === 'drone_scan' && z.kind === 'danger'));
    assert.ok(tm.tokens.some((t) => t.id === 'marek' && t.portrait === 'assets/npc_marek.jpg'));
    assert.ok(tm.tokens.some((t) => t.id === 'pk_drone' && t.icon === 'drone'));
    assert.ok(tm.tokens.some((t) => t.id === 'pk_guard' && t.side === 'enemy'));
  } finally {
    await b.stop();
  }
});

test('tacticalMapPatch replace, artımlı tokenMoves, ekleme/kaldırma ve GM inbox snapshot çalışır', async () => {
  const p1 = makePlayer('p_kaan', 'Kaan');
  const p2 = makePlayer('p_ece', 'Ece');
  const b = await startBridge({
    state: baseState({ phase: 'playing', turnNumber: 1, players: { p_kaan: p1, p_ece: p2 } })
  });
  try {
    // 1. Yeni sahne: replace: true ile sıfırdan kroki kur
    const pkt1 = await submitTurn(b, [{ playerId: 'p_kaan', text: 'Minibüsten barikata bakıyorum.' }]);
    const st1 = await b.gmReply(replyTo(pkt1, {
      tacticalMapPatch: {
        replace: true,
        title: 'Kuzey Viyadüğü — Pusu Krokisi',
        scaleLabel: '1 kare ≈ 5m',
        backdropUrl: '/media/viaduct_map.jpg',
        props: [
          { id: 'van', label: 'Direniş Minibüsü', kind: 'vehicle', cover: 'half', x: 18, y: 50, w: 16, h: 9 },
          { id: 'pillar', label: 'Beton Kolon', kind: 'cover', cover: 'full', x: 52, y: 34, w: 7, h: 12 }
        ],
        zones: [
          { id: 'searchlight', label: 'Projektör', kind: 'danger', x: 64, y: 48, r: 11 }
        ],
        tokens: [
          { id: 'p_kaan', label: 'Kaan', side: 'player', x: 20, y: 50 },
          { id: 'alien_cmdr', label: 'Uzaylı Komutan', side: 'enemy', x: 78, y: 44, facing: 180, cone: 20 }
        ]
      }
    }));

    assert.equal(st1.tacticalMap.title, 'Kuzey Viyadüğü — Pusu Krokisi');
    assert.equal(st1.tacticalMap.backdropUrl, '/media/viaduct_map.jpg');
    assert.equal(st1.tacticalMap.props.length, 2);
    assert.equal(st1.tacticalMap.tokens.length, 2);

    // 2. Sonraki turda GM paketinde güncel tacticalMap gider; artımlı tokenMoves + zones + remove uygulanır
    const pkt2 = await submitTurn(b, [{ playerId: 'p_kaan', text: 'Beton kolona kayıyorum, Ece duman atıyor.' }]);
    assert.equal(pkt2.tacticalMap?.title, 'Kuzey Viyadüğü — Pusu Krokisi');

    const st2 = await b.gmReply(replyTo(pkt2, {
      tacticalMapPatch: {
        tokenMoves: {
          p_kaan: [49, 34],
          p_ece: { x: 26, y: 46, note: 'Duman bombasını fırlattı.' },
          alien_cmdr: { x: 72, y: 40, facing: 195 }
        },
        zones: [
          { id: 'smoke_1', label: 'Duman Perdesi', kind: 'smoke', x: 42, y: 44, r: 12 }
        ],
        zonesRemove: ['searchlight'],
        propsRemove: ['van']
      }
    }));

    assert.equal(st2.tacticalMap.props.length, 1);
    assert.equal(st2.tacticalMap.props[0].id, 'pillar');
    assert.deepEqual(st2.tacticalMap.zones.map((z) => z.id), ['smoke_1']);
    const kaanTok = st2.tacticalMap.tokens.find((t) => t.id === 'p_kaan');
    const eceTok = st2.tacticalMap.tokens.find((t) => t.id === 'p_ece');
    const cmdrTok = st2.tacticalMap.tokens.find((t) => t.id === 'alien_cmdr');
    // v4.50: (49, 34) tam siper kolonun içinde kalıyordu; köprü jetonu kolonun dibine çeker
    assert.ok(kaanTok.x < 48.5 && kaanTok.x > 46, `kolonun dibinde (${kaanTok.x})`);
    assert.equal(kaanTok.y, 34);
    assert.equal(eceTok.side, 'player');
    assert.equal(eceTok.x, 26);
    assert.equal(cmdrTok.facing, 195);

    // 3. clear: true krokiyi temizler
    const pkt3 = await submitTurn(b);
    const st3 = await b.gmReply(replyTo(pkt3, { tacticalMapPatch: { clear: true } }));
    assert.equal(st3.tacticalMap, null);
  } finally {
    await b.stop();
  }
});
