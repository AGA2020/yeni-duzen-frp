// Oturum Raporu: oyun bitince karne, hikâye, GM günlüğü ve teknik raporu kullanıcının ÖZEL rapor deposuna
// gönderir; böylece kimse dosya indirip taşımadan (Claude dahil) oturum incelenebilir.
//
//   Otomatik: GM oturum sonu (session_end) cevabını yazınca köprü raporu hazırlayıp gönderir.
//   Elle:     node bridge/session-report.mjs            → yalnız hazırla (campaign/logs/reports/)
//             node bridge/session-report.mjs --push     → hazırla + özel depoya gönder
//             node bridge/session-report.mjs --push --etiket "Bölüm 2 sonu"
//
// Depo adresi: ortam değişkeni YD_REPORT_REPO, yoksa package.json › ydReportRepo.
// Mahremiyet: oyuncular arası fısıltıların ve GM'in kişiye özel fısıltılarının METNİ rapora girmez.
// Gizli GM dosyaları (campaign/gm_secret/) varsayılan olarak girmez: YD_REPORT_INCLUDE_SECRETS=1 ile açılır.
// Herkese açık oyun deposuna hiçbir şey yazılmaz; çalışma kopyası campaign/logs/report-repo (git-ignored).
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writingReport } from './writing-aid.mjs';
import { readStory, renderStoryMarkdown } from './story-book.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

export function reportConfig(campaignDir = process.env.YD_CAMPAIGN_DIR ? path.resolve(process.env.YD_CAMPAIGN_DIR) : path.join(ROOT, 'campaign')) {
  let pkg = {};
  try { pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')); } catch { /* yok */ }
  // Testler/özel kampanya klasörü: açıkça adres verilmedikçe gerçek depoya gönderme
  const isolated = Boolean(process.env.YD_CAMPAIGN_DIR);
  const repoUrl = process.env.YD_REPORT_REPO || (isolated ? '' : (pkg.ydReportRepo || ''));
  return {
    campaignDir,
    logsDir: path.join(campaignDir, 'logs'),
    repoUrl,
    disabled: process.env.YD_DISABLE_REPORT === '1',
    // Gizli GM dosyaları: package.json › ydReportIncludeSecrets (testlerde yalnız ortam değişkeniyle)
    includeSecrets: process.env.YD_REPORT_INCLUDE_SECRETS === '1' || (!isolated && pkg.ydReportIncludeSecrets === true)
  };
}

const readJson = (file, fallback) => {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
};

/** Günlük satırından fısıltı METİNLERİNİ çıkarır (kim kime, kaç tane kalır). */
export function sanitizeLogEntry(entry) {
  if (!entry || typeof entry !== 'object') return entry;
  if (entry.kind === 'p2p_whisper') {
    const { text, ...rest } = entry;
    return { ...rest, textLength: typeof text === 'string' ? text.length : 0, text: '[fısıltı metni rapora alınmaz]' };
  }
  if (entry.reply && Array.isArray(entry.reply.whispers)) {
    const { whispers, ...reply } = entry.reply;
    return { ...entry, reply: { ...reply, whispers: whispers.map((w) => ({ playerId: w?.playerId, from: w?.from, textLength: String(w?.text || '').length })) } };
  }
  return entry;
}

function sessionLogSince(file, offset) {
  let buf;
  try { buf = fs.readFileSync(file); } catch { return { lines: [], gmWhispers: [], end: offset }; }
  const start = offset > buf.length ? 0 : offset; // günlük sıfırlandıysa baştan
  const lines = buf.subarray(start).toString('utf8').split('\n').filter((l) => l.trim());
  const out = [];
  const gmWhispers = []; // GM'in kişiye özel fısıltıları (yalnız gm-gizli/ altına)
  for (const l of lines) {
    let entry;
    try { entry = JSON.parse(l); } catch { continue; /* yarım satır */ }
    if (entry?.kind === 'gm_reply' && Array.isArray(entry.reply?.whispers)) {
      for (const w of entry.reply.whispers) {
        if (w?.text) gmWhispers.push({ loggedAt: entry.loggedAt, turnNumber: entry.turnNumber, playerId: w.playerId, from: w.from, text: w.text });
      }
    }
    out.push(JSON.stringify(sanitizeLogEntry(entry)));
  }
  return { lines: out, gmWhispers, end: buf.length };
}

const stamp = (d = new Date()) => d.toISOString().slice(0, 10);

/**
 * v4.55: Son rapordan bu yana köprü teşhis olayları (oturumun başı dahil). Sona eklenen günlük yoksa
 * (eski kurulum) kayan penceredeki son kayıtlar kullanılır.
 */
export function diagnosticsSince(logsDir, offset = 0) {
  const file = path.join(logsDir, 'host_diagnostics.jsonl');
  if (!fs.existsSync(file)) return { events: readJson(path.join(logsDir, 'host_diagnostics.json'), []), end: 0 };
  const buf = fs.readFileSync(file);
  const start = offset > buf.length ? 0 : offset;
  const events = [];
  for (const l of buf.subarray(start).toString('utf8').split('\n')) {
    if (!l.trim()) continue;
    try { events.push(JSON.parse(l)); } catch { /* yarım satır */ }
  }
  return { events, end: buf.length };
}

/**
 * Raporu campaign/logs/reports/<tarih>-tur<N>/ altında hazırlar.
 * @returns {{ dir: string, name: string, files: string[] }}
 */
export function buildSessionReport({ label = '', now = new Date(), config = reportConfig() } = {}) {
  const { campaignDir, logsDir } = config;
  const state = readJson(path.join(campaignDir, 'public_state.json'), {});
  const reportsDir = path.join(logsDir, 'reports');
  fs.mkdirSync(reportsDir, { recursive: true });
  let name = `${stamp(now)}-tur${state.turnNumber || 0}`;
  for (let i = 2; fs.existsSync(path.join(reportsDir, name)); i++) name = `${stamp(now)}-tur${state.turnNumber || 0}-${i}`;
  const dir = path.join(reportsDir, name);
  fs.mkdirSync(dir, { recursive: true });
  const files = [];
  const write = (rel, content) => {
    const target = path.join(dir, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
    files.push(rel);
  };

  // Karne: v4.88 yalnız son rapordan bu yana (sayaçlar kampanya boyunca birikir)
  const reportStatePath = path.join(logsDir, 'report-state.json');
  const rstate = readJson(reportStatePath, {});
  const report = writingReport(JSON.parse(JSON.stringify(state)), { baseline: rstate.writingBaseline || null });
  write('karne.md', [
    `# GM Yazım Karnesi — ${state.campaignTitle || 'YENİ DÜZEN'}`,
    '', `- Tarih: ${now.toLocaleString('tr-TR')}`, `- Tur: #${state.turnNumber || 0}`, label ? `- Etiket: ${label}` : null,
    '', '## Özet', ...report.lines.map((l) => `- ${l}`),
    '', '## Ham Sayaçlar', '```json', JSON.stringify({ stats: report.stats, rates: report.rates, timing: report.timing, sessionBalance: report.sessionBalance, balance: report.balance }, null, 2), '```', ''
  ].filter((l) => l !== null).join('\n'));

  // Hikâye kitabı (tüm kampanya)
  const story = readStory(path.join(logsDir, 'story.jsonl'));
  write('hikaye.md', renderStoryMarkdown(story, { title: state.campaignTitle || 'YENİ DÜZEN: İŞGALİN 20. YILI' }));

  // GM günlüğü: son rapordan bu yana (fısıltı metinleri ayıklanmış)
  const log = sessionLogSince(path.join(logsDir, 'session_01.jsonl'), Number(rstate.logOffset) || 0);
  write('gm-gunlugu.jsonl', log.lines.join('\n') + (log.lines.length ? '\n' : ''));

  // Teknik rapor & oyun durumu
  const diag = diagnosticsSince(logsDir, Number(rstate.diagOffset) || 0);
  write('teknik.json', JSON.stringify({
    gmNotesWaiting: readJson(path.join(logsDir, 'gm_notes.json'), []),
    bridgeDiagnostics: diag.events,
    timing: report.timing,
    gmLogEntries: log.lines.length
  }, null, 2));
  // GM'in gizli tetikleyicileri (tuzak, sonuç metni, not) yalnız gizli dosyalara izin verildiyse rapora girer
  const reportState = config.includeSecrets ? state : { ...state, gmTriggers: undefined, gmTriggerEvents: undefined };
  write('durum.json', JSON.stringify(reportState, null, 2));

  // Gizli GM dosyaları + GM'in kişiye özel fısıltıları (oyuncular arası fısıltılar asla)
  if (config.includeSecrets) {
    if (log.gmWhispers.length) write(path.join('gm-gizli', 'gm-fisiltilari.jsonl'), log.gmWhispers.map((w) => JSON.stringify(w)).join('\n') + '\n');
    const secretDir = path.join(campaignDir, 'gm_secret');
    if (fs.existsSync(secretDir)) {
      for (const f of fs.readdirSync(secretDir)) {
        const src = path.join(secretDir, f);
        if (fs.statSync(src).isFile()) write(path.join('gm-gizli', f), fs.readFileSync(src));
      }
    }
  }

  const players = Object.values(state.players || {}).map((p) => p?.name).filter(Boolean);
  write('README.md', [
    `# Oturum Raporu — ${name}`, '',
    `- Kampanya: ${state.campaignTitle || 'YENİ DÜZEN'}`,
    `- Tur: #${state.turnNumber || 0} · Sahne: ${state.scene?.title || '—'}`,
    `- Oyuncular: ${players.join(', ') || '—'}`,
    label ? `- Etiket: ${label}` : null,
    `- Hikâye kitabı: ${story.length} kayıt · GM günlüğü: ${log.lines.length} kayıt (son rapordan bu yana)`,
    '', '| Dosya | İçerik |', '|---|---|',
    '| `karne.md` | GM yazım karnesi: üslup notları, karşılık bulan hamleler, cevap süreleri, zar dengesi |',
    '| `hikaye.md` | Kampanyanın oyuncuların gördüğü tüm anlatısı |',
    '| `gm-gunlugu.jsonl` | GM\'e giden tur paketleri ve GM cevapları (fısıltı metinleri çıkarılmış) |',
    '| `teknik.json` | Köprü teşhis olayları, bekleyen GM notları, süreler |',
    '| `durum.json` | Oturum sonundaki oyun durumu |',
    config.includeSecrets ? '| `gm-gizli/` | ⚠️ Gizli GM dosyaları ve GM\'in kişiye özel fısıltıları — oyuncuysan açma |' : null,
    ''
  ].filter((l) => l !== null).join('\n'));

  const writingBaseline = { stats: report.totals, at: now.toISOString() };
  fs.writeFileSync(reportStatePath, JSON.stringify({ ...rstate, logOffset: log.end, diagOffset: diag.end, writingBaseline, lastReport: name, lastBuiltAt: now.toISOString() }, null, 2));
  return { dir, name, files };
}

// Git'in depo kapsamındaki ortam değişkenleri -C ile seçilen özel kopyayı geçersiz kılabilir.
const GIT_LOCAL_ENV = new Set([
  'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_CONFIG', 'GIT_CONFIG_PARAMETERS', 'GIT_CONFIG_COUNT',
  'GIT_OBJECT_DIRECTORY', 'GIT_DIR', 'GIT_WORK_TREE', 'GIT_IMPLICIT_WORK_TREE', 'GIT_GRAFT_FILE',
  'GIT_INDEX_FILE', 'GIT_NO_REPLACE_OBJECTS', 'GIT_REPLACE_REF_BASE', 'GIT_PREFIX',
  'GIT_SHALLOW_FILE', 'GIT_COMMON_DIR'
]);

function runGit(args, { timeoutMs = 120000 } = {}) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !GIT_LOCAL_ENV.has(name.toUpperCase()))
  );
  env.GIT_TERMINAL_PROMPT = '0';
  return new Promise((resolve) => {
    const child = spawn('git', args, {
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.on('error', (err) => { clearTimeout(timer); resolve({ code: -1, out: String(err.message) }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, out }); });
  });
}

const GIT_ID = ['-c', 'user.name=YENİ DÜZEN köprüsü', '-c', 'user.email=kopru@yeni-duzen.local'];

/** Hazır raporu özel depoya gönderir. Başarısızsa rapor yerelde kalır, sonraki gönderimde tekrar denenir. */
export async function publishReport(report, { config = reportConfig() } = {}) {
  if (!config.repoUrl) return { ok: false, skipped: true, reason: 'rapor deposu ayarlı değil (YD_REPORT_REPO / package.json ydReportRepo)' };
  const clone = path.join(config.logsDir, 'report-repo');
  if (!fs.existsSync(path.join(clone, '.git'))) {
    fs.mkdirSync(config.logsDir, { recursive: true });
    const c = await runGit(['clone', '--depth', '20', config.repoUrl, clone]);
    if (c.code !== 0) return { ok: false, reason: `clone başarısız: ${c.out.trim().slice(-300)}` };
  } else {
    await runGit(['-C', clone, 'pull', '--rebase', '--autostash'], { timeoutMs: 60000 });
  }
  // Bu rapor ve daha önce gönderilememiş olanlar
  const reportsDir = path.join(config.logsDir, 'reports');
  const names = report ? [report.name] : [];
  for (const n of fs.existsSync(reportsDir) ? fs.readdirSync(reportsDir) : []) {
    if (!fs.existsSync(path.join(clone, 'oturumlar', n)) && !names.includes(n)) names.push(n);
  }
  for (const n of names) fs.cpSync(path.join(reportsDir, n), path.join(clone, 'oturumlar', n), { recursive: true });
  await runGit(['-C', clone, 'add', '-A']);
  const status = await runGit(['-C', clone, 'status', '--porcelain']);
  if (status.out.trim()) {
    const commit = await runGit(['-C', clone, ...GIT_ID, 'commit', '-m', `Oturum raporu: ${names.join(', ')}`]);
    if (commit.code !== 0) return { ok: false, reason: `commit başarısız: ${commit.out.trim().slice(-300)}` };
  }
  const push = await runGit(['-C', clone, 'push', 'origin', 'HEAD'], { timeoutMs: 180000 });
  if (push.code !== 0) return { ok: false, reason: `push başarısız (rapor yerelde duruyor, sonra tekrar denenir): ${push.out.trim().slice(-300)}` };
  return { ok: true, pushed: names };
}

let chain = Promise.resolve();

/** Host ekranındaki bildirim için kısa durum: sending | sent | failed | skipped */
export function reportStatusOf(result) {
  if (!result) return null;
  if (result.ok) return { status: 'sent', reports: result.pushed || [] };
  if (result.skipped) return { status: 'skipped', report: result.report || null, reason: result.reason };
  return { status: 'failed', report: result.report || null, reason: String(result.reason || 'bilinmeyen hata').slice(0, 300) };
}

function queueReportJob(job, { config, onStatus }) {
  if (config.disabled) return Promise.resolve(null);
  chain = chain.then(async () => {
    if (config.repoUrl) onStatus?.({ status: 'sending' });
    let result;
    try {
      result = await job();
    } catch (err) {
      result = { ok: false, reason: err.message };
    }
    const statePath = path.join(config.logsDir, 'report-state.json');
    const rs = readJson(statePath, {});
    fs.writeFileSync(statePath, JSON.stringify({ ...rs, lastResult: { ...result, at: new Date().toISOString() } }, null, 2));
    if (result.ok) console.log(`[rapor] Oturum raporu özel depoya gönderildi: ${result.pushed.join(', ')}`);
    else if (result.skipped) console.log(`[rapor] Rapor hazırlandı (${result.report}); gönderilmedi: ${result.reason}`);
    else console.warn(`[rapor] Rapor hazırlandı ama gönderilemedi: ${result.reason}`);
    try { onStatus?.(reportStatusOf(result)); } catch { /* bildirim isteğe bağlı */ }
    return result;
  });
  return chain;
}

/** Köprü için: oyunu bekletmeden arka planda hazırla + gönder. Sonucu logs/report-state.json'a yazar. */
export function runSessionReportInBackground({ label = '', onStatus } = {}) {
  const config = reportConfig();
  return queueReportJob(async () => {
    const report = buildSessionReport({ label, config });
    const result = await publishReport(report, { config });
    result.report = report.name;
    return result;
  }, { config, onStatus });
}

/** Host'un "Tekrar Dene" düğmesi: yeni rapor hazırlamadan, gönderilememiş raporları yeniden gönderir. */
export function retryReportPublishInBackground({ onStatus } = {}) {
  const config = reportConfig();
  return queueReportJob(() => publishReport(null, { config }), { config, onStatus });
}

// ---------------- CLI ----------------
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const i = args.indexOf('--etiket');
  const label = i >= 0 ? args[i + 1] || '' : '';
  const config = reportConfig();
  const report = buildSessionReport({ label, config });
  console.log(`📦 Rapor hazır: ${path.relative(process.cwd(), report.dir)} (${report.files.length} dosya)`);
  if (args.includes('--push')) {
    const res = await publishReport(report, { config });
    if (res.ok) console.log(`✅ Özel depoya gönderildi: ${res.pushed.join(', ')}`);
    else { console.error(`❌ Gönderilemedi: ${res.reason}`); process.exitCode = 1; }
  }
}
