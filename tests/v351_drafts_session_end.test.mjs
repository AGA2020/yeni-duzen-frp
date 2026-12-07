import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { baseState, makePlayer, startBridge } from './helpers.mjs';
import { draftForTurn, pendingReadyAction, draftStorageKey } from '../docs/sync.js';
import { checkReply } from '../bridge/reply-check.mjs';

describe('hamle taslağı & çevrimdışı hazır', () => {
  test('taslak yalnız kendi turunda ve doluysa geri gelir', () => {
    assert.equal(draftStorageKey('p_ali'), 'yd_draft_p_ali');
    const saved = { turn: 7, text: 'Kapıyı zorluyorum', speech: 'Çabuk!', style: 'hızlı' };
    assert.deepEqual(draftForTurn(saved, 7), { text: 'Kapıyı zorluyorum', speech: 'Çabuk!', style: 'hızlı' });
    assert.equal(draftForTurn(saved, 8), null, 'eski turun taslağı yeni tura taşınmaz');
    assert.equal(draftForTurn({ turn: 7, text: '   ', speech: '' }, 7), null);
    assert.deepEqual(draftForTurn({ turn: 7, speech: 'Sadece replik' }, 7), { text: '', speech: 'Sadece replik', style: '' });
    assert.equal(draftForTurn(null, 7), null);
    assert.equal(draftForTurn('bozuk', 7), null);
  });

  test('bağlantı dönünce bekleyen hazır: gönder / zaten hazır / iptal', () => {
    const pending = { turn: 5, draftAction: 'Siper alıyorum' };
    const state = (over = {}) => ({ turnNumber: 5, phase: 'playing', players: { p1: { id: 'p1', ready: false } }, ...over });
    assert.equal(pendingReadyAction(pending, state(), 'p1'), 'send');
    assert.equal(pendingReadyAction(pending, state({ players: { p1: { id: 'p1', ready: true } } }), 'p1'), 'done');
    assert.equal(pendingReadyAction(pending, state({ turnNumber: 6 }), 'p1'), 'drop', 'tur ilerledi');
    assert.equal(pendingReadyAction(pending, state({ phase: 'gm_thinking' }), 'p1'), 'drop', 'tur zaten gönderildi');
    assert.equal(pendingReadyAction(pending, state({ players: { p1: { id: 'p1', alive: false } } }), 'p1'), 'drop');
    assert.equal(pendingReadyAction(null, state(), 'p1'), 'drop');
  });
});

describe('oturum sonu', () => {
  test('yalnız oynanırken: tarihli yedek, GM\'e session_end paketi, karne döner; GM özeti yazar', async () => {
    const ali = makePlayer('p_ali', 'Ali', { locked: true });
    const b = await startBridge({ state: baseState({ phase: 'lobby', players: { p_ali: ali } }) });
    try {
      let res = await b.post('/api/session/end', {});
      assert.equal(res.status, 409);
      assert.match(res.json.error, /başlamadı/);
      assert.equal((await b.rawPost('/api/session/end', {})).status, 401, 'yalnız host');

      await b.post('/api/turn', { eventType: 'start_campaign', actions: [{ playerId: 'p_ali', playerName: 'HOST', text: 'Başla' }] });
      res = await b.post('/api/session/end', {});
      assert.equal(res.status, 409, 'GM profilleri incelerken bitirilemez');
      assert.match(res.json.error, /bekleyen/);
      await b.gmApproveProfiles({ turnNumber: 4, feedEntries: [{ type: 'narration', text: 'Ali minibüste.' }] });

      res = await b.post('/api/session/end', {});
      assert.equal(res.status, 200);
      assert.match(res.json.save.label, /^Oturum sonu — .* · Tur #4$/);
      assert.ok(Array.isArray(res.json.report.lines));
      assert.equal(res.json.state.phase, 'gm_thinking');
      assert.equal(res.json.state.writingMemory, undefined);
      assert.ok(fs.existsSync(path.join(b.dir, 'saves', res.json.save.id, 'meta.json')));

      const pkt = b.latestInbox();
      assert.equal(pkt.eventType, 'session_end');
      assert.match(pkt.sessionEnd.directive, /recapPatch/);
      assert.ok(Array.isArray(pkt.sessionEnd.beats));
      assert.match(JSON.stringify((await b.state()).feed), /OTURUM SONU/);

      // Prova aracı eksik özeti ve zar isteğini uyarır
      const st = b.diskState();
      const r = checkReply({ sessionId: pkt.sessionId, requestId: pkt.requestId, feedEntries: [{ type: 'narration', text: 'Gece çöktü, Ali gözlerini kapattı.' }], pendingRolls: [{ id: 'x', playerId: 'p_ali', stat: 'wil', dc: 10 }] }, st, pkt);
      assert.match(r.warnings.join('\n'), /recapPatch\.summary/);
      assert.match(r.warnings.join('\n'), /pendingRolls isteme/);

      const s = await b.gmReply({
        feedEntries: [{ type: 'narration', text: 'Uzakta bir siren susuyor; Ali gözlerini kapatıyor.' }],
        recapPatch: { title: 'Önceki Bölümde', summary: 'Ekip minibüsle kontrol noktasını geçti.', speak: true }
      });
      assert.equal(s.phase, 'playing');
      assert.equal(s.recap.summary, 'Ekip minibüsle kontrol noktasını geçti.');
    } catch (err) {
      err.message += `\n--- bridge output ---\n${b.output}`;
      throw err;
    } finally {
      await b.stop();
    }
  });
});
