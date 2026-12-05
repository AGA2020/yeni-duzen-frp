// Oturum raporu: oyun bitince karne/hikâye/GM günlüğü kullanıcının özel deposuna gider.
// Gerçek depoya dokunmaz: geçici bir yerel "bare" git deposu uzak depo yerine kullanılır.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { baseState, makePlayer, startBridge, waitFor } from './helpers.mjs';
import { sanitizeLogEntry, buildSessionReport, reportConfig } from '../bridge/session-report.mjs';

const git = (...args) => spawnSync('git', args, { encoding: 'utf8' });

describe('oturum raporu — saf parçalar', () => {
  test('fısıltı metinleri ayıklanır, kim-kime ve uzunluk kalır', () => {
    const p2p = sanitizeLogEntry({ kind: 'p2p_whisper', fromPlayerId: 'a', toPlayerId: 'b', text: 'GİZLİ_P2P' });
    assert.equal(p2p.text, '[fısıltı metni rapora alınmaz]');
    assert.equal(p2p.textLength, 9);
    assert.equal(p2p.fromPlayerId, 'a');
    const gm = sanitizeLogEntry({ kind: 'gm_reply', reply: { feedEntries: [{ text: 'Açık anlatı' }], whispers: [{ playerId: 'a', from: 'GM', text: 'GİZLİ_GM' }] } });
    assert.deepEqual(gm.reply.whispers, [{ playerId: 'a', from: 'GM', textLength: 8 }]);
    assert.equal(gm.reply.feedEntries[0].text, 'Açık anlatı');
    assert.doesNotMatch(JSON.stringify([p2p, gm]), /GİZLİ/);
  });

  test('her rapor yalnız son rapordan bu yanaki GM günlüğünü taşır; gizli dosyalar varsayılan olarak girmez', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yd-report-'));
    try {
      fs.mkdirSync(path.join(dir, 'logs'));
      fs.mkdirSync(path.join(dir, 'gm_secret'));
      fs.writeFileSync(path.join(dir, 'gm_secret', 'world_bible.md'), 'DÜNYA_SIRRI');
      fs.writeFileSync(path.join(dir, 'public_state.json'), JSON.stringify(baseState({ turnNumber: 5, players: { p: makePlayer('p', 'Ali') } })));
      fs.writeFileSync(path.join(dir, 'logs', 'session_01.jsonl'), '{"kind":"gm_reply","n":1}\n');
      const config = { ...reportConfig(dir), repoUrl: '', includeSecrets: false };
      const r1 = buildSessionReport({ config, now: new Date('2026-12-02T22:00:00Z') });
      assert.equal(r1.name, '2026-12-02-tur5');
      assert.deepEqual([...r1.files].sort(), ['README.md', 'durum.json', 'gm-gunlugu.jsonl', 'hikaye.md', 'karne.md', 'teknik.json']);
      assert.match(fs.readFileSync(path.join(r1.dir, 'gm-gunlugu.jsonl'), 'utf8'), /"n":1/);
      fs.appendFileSync(path.join(dir, 'logs', 'session_01.jsonl'), '{"kind":"gm_reply","n":2}\n');
      const r2 = buildSessionReport({ config, now: new Date('2026-12-02T23:00:00Z') });
      assert.equal(r2.name, '2026-12-02-tur5-2', 'aynı gün aynı tur: yeni klasör');
      const log2 = fs.readFileSync(path.join(r2.dir, 'gm-gunlugu.jsonl'), 'utf8');
      assert.match(log2, /"n":2/);
      assert.doesNotMatch(log2, /"n":1/, 'önceki raporun günlüğü tekrar girmez');
      for (const r of [r1, r2]) assert.ok(!fs.existsSync(path.join(r.dir, 'gm-gizli')));
      fs.appendFileSync(path.join(dir, 'logs', 'session_01.jsonl'),
        JSON.stringify({ kind: 'gm_reply', turnNumber: 5, reply: { feedEntries: [], whispers: [{ playerId: 'p', from: 'GM', text: 'GM_OZEL' }] } }) + '\n'
        + JSON.stringify({ kind: 'p2p_whisper', fromPlayerId: 'p', toPlayerId: 'q', text: 'ARKADAS_OZEL' }) + '\n');
      const r3 = buildSessionReport({ config: { ...config, includeSecrets: true } });
      assert.equal(fs.readFileSync(path.join(r3.dir, 'gm-gizli', 'world_bible.md'), 'utf8'), 'DÜNYA_SIRRI', 'açıkça istenirse girer');
      const gmW = fs.readFileSync(path.join(r3.dir, 'gm-gizli', 'gm-fisiltilari.jsonl'), 'utf8');
      assert.match(gmW, /GM_OZEL/, "GM'in kişiye özel fısıltıları gm-gizli/ altına girer");
      const outside = r3.files.filter((f) => !f.startsWith('gm-gizli')).map((f) => fs.readFileSync(path.join(r3.dir, f), 'utf8')).join('\n');
      assert.doesNotMatch(outside, /GM_OZEL/, 'gm-gizli/ dışında fısıltı metni yok');
      assert.doesNotMatch(outside + gmW, /ARKADAS_OZEL/, 'oyuncular arası fısıltı hiçbir yere girmez');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('test/özel kampanya klasöründe açık adres verilmedikçe gerçek depoya gönderilmez', () => {
    const saved = { dir: process.env.YD_CAMPAIGN_DIR, repo: process.env.YD_REPORT_REPO };
    try {
      delete process.env.YD_REPORT_REPO;
      process.env.YD_CAMPAIGN_DIR = '/tmp/yd-test-campaign';
      assert.equal(reportConfig().repoUrl, '', 'ayrı kampanya klasörü (test) → gönderim yok');
      assert.equal(reportConfig().includeSecrets, false, 'testlerde gizli dosyalar package.json ayarıyla girmez');
      delete process.env.YD_CAMPAIGN_DIR;
      assert.equal(reportConfig().repoUrl, 'https://github.com/AGA2020/yeni-duzen-oturumlar.git', 'normal kullanım → package.json adresi');
      assert.equal(reportConfig().includeSecrets, true, 'normal kullanım → gizli GM dosyaları da özel depoya gider');
      process.env.YD_REPORT_REPO = '/yerel/depo.git';
      assert.equal(reportConfig().repoUrl, '/yerel/depo.git', 'ortam değişkeni önceliklidir');
    } finally {
      for (const [k, v] of [['YD_CAMPAIGN_DIR', saved.dir], ['YD_REPORT_REPO', saved.repo]]) {
        if (v === undefined) delete process.env[k]; else process.env[k] = v;
      }
    }
  });
});

describe('oturum raporu — köprü uçtan uca', () => {
  test('Oturumu Bitir → GM kapanışı → rapor özel depoya gider (fısıltı metni ve gizli dosya olmadan)', async (t) => {
    if (git('--version').status !== 0) return t.skip('git yok');
    const remoteRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yd-report-remote-'));
    const remote = path.join(remoteRoot, 'oturumlar.git');
    const unrelated = path.join(remoteRoot, 'oyun-deposu');
    assert.equal(git('init', '--bare', '-q', remote).status, 0);
    assert.equal(git('init', '-q', unrelated).status, 0);
    const ali = makePlayer('p_ali', 'Ali');
    const ayse = makePlayer('p_ayse', 'Ayşe');
    const b = await startBridge({
      state: baseState({ phase: 'playing', turnNumber: 3, scene: { title: 'Depo', coverAvailable: 'half' }, players: { p_ali: ali, p_ayse: ayse } }),
      env: {
        YD_REPORT_REPO: remote,
        GIT_DIR: path.join(unrelated, '.git'),
        GIT_WORK_TREE: unrelated
      }
    });
    try {
      fs.mkdirSync(path.join(b.dir, 'gm_secret'), { recursive: true });
      fs.writeFileSync(path.join(b.dir, 'gm_secret', 'npcs.json'), '{"sir":"NPC_SIRRI_99"}');
      await b.post('/api/whisper', { fromPlayerId: 'p_ali', fromName: 'Ali', toPlayerId: 'p_ayse', toName: 'Ayşe', text: 'ARKADAS_FISILTISI' });
      await b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text: 'Kapıyı açıyorum' }] });
      await b.gmReply({
        feedEntries: [{ type: 'narration', text: 'Ali kapıyı açıyor; içerisi karanlık.' }],
        whispers: [{ playerId: 'p_ayse', text: 'GM_OZEL_FISILTI' }]
      });
      const end = await b.post('/api/session/end', {});
      assert.equal(end.status, 200);
      await b.gmReply({
        feedEntries: [{ type: 'narration', text: 'Gece çöküyor; ekip depoda nefesleniyor.' }],
        recapPatch: { title: 'Önceki Bölümde', summary: 'Ekip depoya girdi.', speak: true }
      });

      const log = await waitFor(() => {
        const r = git('--git-dir', remote, 'log', '--oneline', '--all');
        return r.status === 0 && r.stdout.trim() && r.stdout;
      }, { timeout: 20000, what: 'raporun özel depoya gönderilmesi' });
      const unrelatedRefs = git('-C', unrelated, 'for-each-ref', '--format=%(refname)', 'refs/heads');
      assert.equal(unrelatedRefs.status, 0);
      assert.equal(unrelatedRefs.stdout, '', 'Git ortamındaki oyun deposunda commit oluşmaz');
      assert.match(log, /Oturum raporu: \d{4}-\d{2}-\d{2}-tur\d+/);
      const files = git('--git-dir', remote, 'ls-tree', '-r', '--name-only', 'HEAD').stdout.trim().split('\n');
      const folder = files.find((f) => f.endsWith('/karne.md')).replace(/\/karne\.md$/, '');
      assert.match(folder, /^oturumlar\/\d{4}-\d{2}-\d{2}-tur\d+$/);
      for (const f of ['README.md', 'karne.md', 'hikaye.md', 'gm-gunlugu.jsonl', 'teknik.json', 'durum.json']) {
        assert.ok(files.includes(`${folder}/${f}`), `${f} depoda olmalı`);
      }
      const show = (f) => git('--git-dir', remote, 'show', `HEAD:${folder}/${f}`).stdout;
      assert.match(show('hikaye.md'), /içerisi karanlık/);
      assert.match(show('hikaye.md'), /Ekip depoya girdi/);
      assert.match(show('gm-gunlugu.jsonl'), /"kind":"gm_reply"/);
      assert.match(show('karne.md'), /# GM Yazım Karnesi/);
      const everything = files.map(show).join('\n');
      assert.doesNotMatch(everything, /ARKADAS_FISILTISI|GM_OZEL_FISILTI/, 'fısıltı metinleri rapora girmez');
      assert.doesNotMatch(everything, /NPC_SIRRI_99/, 'gizli GM dosyaları varsayılan olarak girmez');
      assert.ok(!files.some((f) => f.includes('gm-gizli')));
      const rs = JSON.parse(fs.readFileSync(path.join(b.dir, 'logs', 'report-state.json'), 'utf8'));
      assert.equal(rs.lastResult.ok, true);
    } catch (err) {
      err.message += `\n--- bridge output ---\n${b.output}`;
      throw err;
    } finally {
      await b.stop();
      fs.rmSync(remoteRoot, { recursive: true, force: true });
    }
  });
});
