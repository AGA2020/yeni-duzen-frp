// Oturum raporu bildirimi: köprü gönderim durumunu Host'a SSE ile bildirir; başarısızsa "Tekrar Dene" yeni rapor hazırlamadan yeniden gönderir.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { baseState, makePlayer, startBridge, waitFor } from './helpers.mjs';
import { reportStatusOf } from '../bridge/session-report.mjs';

const git = (...args) => spawnSync('git', args, { encoding: 'utf8' });

/** Host SSE akışındaki report_status olaylarını toplar. */
async function collectReportEvents(b) {
  const events = [];
  const ctrl = new AbortController();
  const res = await fetch(`${b.base}/api/events`, { headers: { 'X-Host-Token': b.hostToken }, signal: ctrl.signal });
  assert.equal(res.status, 200);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i);
          buf = buf.slice(i + 2);
          if (!/^event: report_status$/m.test(block)) continue;
          const data = block.split('\n').filter((l) => l.startsWith('data: ')).map((l) => l.slice(6)).join('\n');
          events.push(JSON.parse(data));
        }
      }
    } catch { /* kapatıldı */ }
  })();
  return { events, close: () => ctrl.abort() };
}

test('rapor durumu özeti: gönderildi / başarısız / gönderilmedi', () => {
  assert.deepEqual(reportStatusOf({ ok: true, pushed: ['a'] }), { status: 'sent', reports: ['a'] });
  assert.equal(reportStatusOf({ ok: false, reason: 'x'.repeat(500), report: 'r' }).reason.length, 300);
  assert.equal(reportStatusOf({ ok: false, skipped: true, reason: 'yok' }).status, 'skipped');
  assert.equal(reportStatusOf(null), null);
});

test('gönderim başarısız → Host\'a uyarı; Tekrar Dene → aynı rapor gönderilir', async (t) => {
  if (git('--version').status !== 0) return t.skip('git yok');
  const remoteRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yd-report-status-'));
  const remote = path.join(remoteRoot, 'oturumlar.git'); // henüz yok → ilk gönderim başarısız
  const ali = makePlayer('p_ali', 'Ali');
  const b = await startBridge({
    state: baseState({ phase: 'playing', turnNumber: 7, players: { p_ali: ali } }),
    env: { YD_REPORT_REPO: remote }
  });
  const sse = await collectReportEvents(b);
  try {
    await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Bekliyorum' }] });
    await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Sessizlik.' }] });
    assert.equal((await b.post('/api/session/end', {})).status, 200);
    await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Gece çöktü.' }], recapPatch: { title: 'Önceki Bölümde', summary: 'Bekleyiş.' } });

    await waitFor(() => sse.events.some((e) => e.status === 'failed'), { timeout: 20000, what: 'başarısız rapor bildirimi' });
    assert.equal(sse.events[0].status, 'sending', 'önce "gönderiliyor" bildirimi');
    const failed = sse.events.find((e) => e.status === 'failed');
    assert.match(failed.report, /^\d{4}-\d{2}-\d{2}-tur\d+$/);
    assert.ok(failed.reason);

    // Uç yalnız Host'a açık
    assert.equal((await b.rawPost('/api/report/retry', {})).status, 401);

    assert.equal(git('init', '--bare', '-q', remote).status, 0);
    sse.events.length = 0;
    assert.equal((await b.post('/api/report/retry', {})).status, 202);
    await waitFor(() => sse.events.some((e) => e.status === 'sent'), { timeout: 20000, what: 'gönderildi bildirimi' });
    const sent = sse.events.find((e) => e.status === 'sent');
    assert.deepEqual(sent.reports, [failed.report], 'yeni rapor hazırlanmadan bekleyen rapor gönderilir');
    const files = git('--git-dir', remote, 'ls-tree', '-r', '--name-only', 'HEAD').stdout;
    assert.match(files, new RegExp(`oturumlar/${failed.report}/karne\\.md`));
    const reports = fs.readdirSync(path.join(b.dir, 'logs', 'reports'));
    assert.deepEqual(reports, [failed.report], 'Tekrar Dene ikinci bir rapor klasörü açmaz');
  } catch (err) {
    err.message += `\n--- bridge output ---\n${b.output}`;
    throw err;
  } finally {
    sse.close();
    await b.stop();
    fs.rmSync(remoteRoot, { recursive: true, force: true });
  }
});
