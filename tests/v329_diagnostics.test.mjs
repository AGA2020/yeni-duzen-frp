import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DIAGNOSTIC_LIMIT, diagnosticHistory, normalizeDiagnosticEvent } from '../docs/diagnostics.js';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

test('teknik rapor yalnızca tanımlı alanları alır ve geçmişi sınırlar', () => {
  const at = '2026-12-02T10:00:00.000Z';
  const entry = {
    at, source: 'host', event: 'javascript_error', version: '3.29', turn: 3, phase: 'playing',
    errorType: 'TypeError', script: 'app.js', line: 125, column: 8
  };
  assert.deepEqual(normalizeDiagnosticEvent({
    ...entry, message: 'özel metin', token: 'gizli anahtar', stack: 'tam dosya yolu', url: 'özel URL'
  }), entry);
  assert.deepEqual(normalizeDiagnosticEvent({
    ...entry, errorType: 'özel hata metni', script: '/özel/klasör/app.js', submissionId: 'oyuncu adı'
  }), { at, source: 'host', event: 'javascript_error', version: '3.29', turn: 3, phase: 'playing' });
  assert.equal(normalizeDiagnosticEvent({ ...entry, event: 'özel olay metni' }), null);
  const events = Array.from({ length: DIAGNOSTIC_LIMIT + 1 }, (_, turn) => ({ ...entry, turn }));
  assert.deepEqual(diagnosticHistory(events, 'host'), events.slice(1));
  assert.deepEqual(diagnosticHistory(events, 'bridge'), []);
});

test('TTS teşhisi yalnızca güvenli hata nedeni, hedefi ve HTTP durumunu raporlar', () => {
  const base = { at: '2026-12-08T20:16:15.546Z', source: 'bridge', event: 'tts_failed', turn: 69 };
  const valid = { ...base, ttsTarget: 'recap', ttsReason: 'http', status: 429 };
  assert.deepEqual(diagnosticHistory([{
    ...valid, error: 'sağlayıcı metni veya API anahtarı', message: 'özel anlatı metni'
  }], 'bridge'), [valid]);
  assert.deepEqual(normalizeDiagnosticEvent({
    ...base, ttsTarget: 'özel başlık', ttsReason: 'özel hata metni'
  }), base);
  assert.deepEqual(normalizeDiagnosticEvent({
    ...valid, event: 'gm_reply_applied', status: undefined
  }), { ...base, event: 'gm_reply_applied' });
});

test('Host yetkili köprü raporu turu ve GM yanıtını eşler, oyun metnini saklamaz', async () => {
  const player = makePlayer('p_ali', 'test-oyuncu-adi');
  const b = await startBridge({
    state: baseState({ turnNumber: 3, phase: 'playing', players: { [player.id]: player } })
  });
  try {
    assert.equal((await b.rawGet('/api/diagnostics')).status, 401);
    const id = randomUUID();
    const turn = {
      eventType: 'player_turn', submission: { id, turnNumber: 3, epoch: null },
      actions: [{ playerId: player.id, text: 'test-oyuncu-hamlesi' }]
    };
    assert.equal((await b.post('/api/turn', turn)).status, 200);
    assert.equal((await b.post('/api/turn', turn)).status, 200);
    await b.gmReply({ feedEntries: [{ type: 'narration', text: 'test-GM-metni' }] });

    const report = await b.get('/api/diagnostics');
    assert.equal(report.status, 200);
    const { events } = report.json;
    const related = events.filter((entry) => entry.submissionId === id);
    assert.deepEqual(related.map((entry) => entry.event), [
      'turn_queued', 'api_response', 'turn_replayed', 'api_response', 'gm_reply_applied'
    ]);
    assert.equal(related[0].turn, 3);
    assert.equal(related[0].phase, 'gm_thinking');
    assert.equal(related[1].status, 200);
    assert.equal(related.at(-1).turn, 4);
    for (const excluded of [b.hostToken, player.name, 'test-oyuncu-hamlesi', 'test-GM-metni']) {
      assert.equal(report.text.includes(excluded), false);
    }
    const stored = fs.readFileSync(path.join(b.dir, 'logs', 'host_diagnostics.json'), 'utf8');
    assert.deepEqual(JSON.parse(stored), events);
  } finally {
    await b.stop();
  }
});
