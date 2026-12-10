// v4.73: Battlemap hizalama ve otomatik battlemap (4 Aralık incelemesi 16c).
// 4 Aralık: görsel geldiğinde konteyner ve rampa krokide başka yerdeydi; jetonlar duvarın içinde kaldı.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { alignPropsToBackdrop, applyMediaResult, battlemapLayout, cleanPropPositions, normalizeMediaRequests, parsePlainProps, propsTemplate } from '../bridge/media-jobs.mjs';
import { areaOf, autoMediaRequests, battlemapPrompt, rememberAutoMedia } from '../bridge/server/auto-media.mjs';
import { baseState, makePlayer, startBridge, waitFor } from './helpers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const JOB_CLI = path.join(ROOT, 'bridge', 'media-job.mjs');
const WAIT = path.join(ROOT, 'bridge', 'wait-for-media-job.mjs');
const JPG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==', 'base64');

const map = () => ({
  title: 'Liman Deposu',
  environment: 'depo',
  props: [
    { id: 'konteyner', label: 'Konteyner', kind: 'cover', x: 50, y: 30, w: 14, h: 10 },
    { id: 'rampa', label: 'Rampa', kind: 'exit', x: 10, y: 55, w: 10, h: 8 },
    { id: 'van', label: 'Minibüs', kind: 'vehicle', x: 80, y: 10 },
    { id: 'sis', label: 'Duman', kind: 'smoke', x: 30, y: 30 }
  ],
  tokens: [
    { id: 'p_ali', side: 'player', x: 52, y: 33 },
    { id: 'guard', side: 'enemy', x: 90, y: 50 }
  ]
});

test('yerleşim: hareketli/geçici nesneler hariç, merkez + boyut', () => {
  assert.deepEqual(battlemapLayout(map()), [
    { id: 'konteyner', label: 'Konteyner', kind: 'cover', x: 50, y: 30, w: 14, h: 10 },
    { id: 'rampa', label: 'Rampa', kind: 'exit', x: 10, y: 55, w: 10, h: 8 }
  ]);
  assert.deepEqual(battlemapLayout(null), []);
  const { jobs } = normalizeMediaRequests([{ id: 'depo', kind: 'battlemap', prompt: 'Liman deposu iç mekânı, ortada konteyner.' }], { turnNumber: 3, tacticalMap: map() });
  assert.equal(jobs[0].layout.length, 2, 'iş yerleşimi taşır');
  const { jobs: noMap } = normalizeMediaRequests([{ id: 'x', kind: 'battlemap', prompt: 'Liman deposu iç mekânı, ortada konteyner.' }], {});
  assert.equal(noMap[0].layout, undefined);
});

test('konumlar: üç biçim kabul edilir, ızgaraya kırpılır, geçersizler atılır', () => {
  assert.deepEqual(cleanPropPositions({ a: { x: 10, y: 20, w: 6 }, b: [120, -5], c: { x: 'yok' }, '': [1, 1] }), {
    a: { x: 10, y: 20, w: 6 }, b: { x: 98, y: 4 }
  });
  assert.deepEqual(cleanPropPositions([{ id: 'a', x: 33.33, y: 44.44 }, { x: 1, y: 1 }]), { a: { x: 33.3, y: 44.4 } });
  assert.deepEqual(cleanPropPositions('x'), {});
});

test('hizalama: nesne kayar, üstündeki jeton da kayar; uzaktaki kalmaz; bilinmeyen raporlanır', () => {
  const tm = map();
  const r = alignPropsToBackdrop(tm, { konteyner: { x: 60, y: 36 }, rampa: { x: 10.2, y: 55 }, yok: { x: 1, y: 1 } });
  assert.deepEqual(r.moved.map((m) => m.id), ['konteyner'], 'yarım birimden küçük kayma yok sayılır');
  assert.deepEqual(r.unknown, ['yok']);
  assert.deepEqual(r.shiftedTokens, ['p_ali']);
  assert.deepEqual([tm.props[0].x, tm.props[0].y], [60, 36]);
  assert.deepEqual([tm.tokens[0].x, tm.tokens[0].y], [62, 39], 'siperdeki oyuncu siperle gelir');
  assert.deepEqual([tm.tokens[1].x, tm.tokens[1].y], [90, 50]);
  const r2 = alignPropsToBackdrop(tm, { rampa: { x: 10, y: 55, w: 16 } });
  assert.equal(r2.moved.length, 1, 'boyut değişikliği de sayılır');
  assert.equal(tm.props[1].w, 16);
});

test('teslim: konum bildirildiyse köprü hizalar ve GM\'e ne kaydığını söyler', () => {
  const state = { tacticalMap: map() };
  const job = { id: 'battlemap_t003_depo', kind: 'battlemap', target: { mapTitle: 'Liman Deposu' }, result: { props: { konteyner: [44, 28], hayalet: [5, 5] } } };
  const r = applyMediaResult(state, job, '/media/battlemap_t003_depo.jpg');
  assert.equal(r.applied, true);
  assert.equal(r.aligned, 1);
  assert.match(r.note, /köprü hizaladı: Konteyner \(50,30→44,28\); üstlerindeki 1 jeton da kaydırıldı\. Krokide olmayan: hayalet\./);
  assert.equal(state.tacticalMap.backdropUrl, '/media/battlemap_t003_depo.jpg');
  const plain = applyMediaResult({ tacticalMap: map() }, { ...job, result: {} }, '/media/x.jpg');
  assert.match(plain.note, /HİZALAMA: campaign\/media\/x\.jpg/);
});

test('otomatik battlemap: arka plansız yeni kroki → yerleşimli prompt; bir kez; isteyen/kapatan/kota durumunda yok', () => {
  assert.deepEqual(['sol üstte', 'solda', 'sağ altta', 'ortada', 'üstte'], [areaOf(10, 10), areaOf(10, 33), areaOf(80, 50), areaOf(50, 33), areaOf(50, 10)]);
  assert.equal(battlemapPrompt(map()), 'Liman Deposu (depo). Yerleşim: ortada Konteyner; sol altta Rampa.');
  assert.equal(battlemapPrompt({ title: 'Boş', props: [{ id: 'a', x: 1, y: 1 }] }), '', 'tek nesneyle yetersiz');

  const reply = { tacticalMapPatch: { replace: true } };
  const st = { tacticalMap: map() };
  let reqs = autoMediaRequests(st, reply);
  assert.deepEqual(reqs.map((r) => [r.kind, r.auto, r.title]), [['battlemap', 'battlemap', 'Liman Deposu']]);
  rememberAutoMedia(st, reqs);
  assert.deepEqual(st.autoMedia.battlemaps, ['Liman Deposu']);
  assert.equal(autoMediaRequests(st, reply).length, 0, 'aynı kroki için ikinci kez yok');

  const fresh = () => ({ tacticalMap: map() });
  assert.equal(autoMediaRequests(fresh(), {}).length, 0, 'kroki bu cevapta değişmediyse yok');
  assert.equal(autoMediaRequests({ tacticalMap: { ...map(), backdropUrl: '/x.jpg' } }, reply).length, 0);
  assert.equal(autoMediaRequests({ tacticalMap: { ...map(), backdropPending: 'j' } }, reply).length, 0);
  assert.equal(autoMediaRequests(fresh(), { ...reply, mediaRequests: [{ kind: 'battlemap', prompt: 'x' }] }).length, 0);
  assert.equal(autoMediaRequests(fresh(), { ...reply, autoMedia: false }).length, 0);
  assert.equal(autoMediaRequests(fresh(), reply, { pending: [{ kind: 'battlemap', target: { mapTitle: 'Liman Deposu' } }] }).length, 0);
});

test('köprü: kroki kurulur → battlemap kendiliğinden ısmarlanır (yerleşimli); ajan konumları bildirir → kroki hizalanır', async () => {
  const b = await startBridge({ state: baseState({ phase: 'playing', turnNumber: 1, players: { p_ali: makePlayer('p_ali', 'Ali') } }) });
  const env = { ...process.env, YD_CAMPAIGN_DIR: b.dir };
  const turn = (text) => b.post('/api/turn', { eventType: 'player_turn', actions: [{ playerId: 'p_ali', playerName: 'Ali', text }] });
  try {
    await turn('Depoya giriyorum.');
    let s = await b.gmReply({
      feedEntries: [{ type: 'narration', text: 'Depo karanlık.' }],
      tacticalMapPatch: { replace: true, title: 'Liman Deposu', props: map().props, tokens: [{ id: 'p_ali', side: 'player', x: 52, y: 33 }] }
    });
    const jobId = s.tacticalMap.backdropPending;
    assert.match(jobId, /^battlemap_t002_auto/);
    const job = JSON.parse(fs.readFileSync(path.join(b.dir, 'media_jobs', `${jobId}.json`), 'utf8'));
    assert.match(job.prompt, /Yerleşim: ortada Konteyner; sol altta Rampa/);
    assert.deepEqual(job.layout.map((p) => p.id), ['konteyner', 'rampa']);

    await turn('Etrafa bakıyorum.');
    assert.match(b.latestInbox().gmNotes.map((n) => n.text).join('\n'), /Liman Deposu" battlemap'i \(yeni kroki/);

    // v4.75: ajan protokolü yeniden okumasa da iş çıktısında hazır --props şablonunu görür
    const waited = spawnSync(process.execPath, [WAIT, '--once', '--agent', 'antigravity'], { env, encoding: 'utf8', timeout: 5000 });
    assert.equal(waited.status, 0, waited.stderr);
    assert.match(waited.stdout, /her nesnenin görseldeki MERKEZİNİ ölç/);
    assert.ok(waited.stdout.includes(`done ${jobId} campaign/media/${jobId}.jpg --agent antigravity --props konteyner:50:30/rampa:10:55`), waited.stdout);

    // Hatalı --props reddedilir
    fs.writeFileSync(path.join(b.dir, 'media', `${jobId}.jpg`), JPG);
    let res = spawnSync(process.execPath, [JOB_CLI, 'done', jobId, `campaign/media/${jobId}.jpg`, '--props', '{bozuk'], { env, encoding: 'utf8' });
    assert.equal(res.status, 1);
    assert.match(res.stderr, /--props okunamadı.*konteyner:42:30/);
    res = spawnSync(process.execPath, [JOB_CLI, 'done', jobId, `campaign/media/${jobId}.jpg`, '--props', 'konteyner:60:36', '--agent', 'antigravity'], { env, encoding: 'utf8' });
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /1 nesne konumu bildirildi/);

    s = await waitFor(async () => { const st = await b.state(); return st.tacticalMap?.backdropUrl && st; }, { what: 'battlemap yerleşmesi' });
    const k = s.tacticalMap.props.find((p) => p.id === 'konteyner');
    assert.deepEqual([k.x, k.y], [60, 36]);
    const ali = s.tacticalMap.tokens.find((t) => t.id === 'p_ali');
    assert.deepEqual([ali.x, ali.y], [62, 39]);

    await b.gmReply({ feedEntries: [{ type: 'narration', text: 'Işık yanıyor.' }] });
    await turn('Bekliyorum.');
    assert.match(b.latestInbox().gmNotes.map((n) => n.text).join('\n'), /köprü hizaladı: Konteyner \(50,30→60,36\)/);
  } catch (err) {
    err.message += `\n--- bridge output ---\n${b.output}`;
    throw err;
  } finally {
    await b.stop();
  }
});

test('etiket katmanı: ad etiketleri jetonların üstünde ayrı katmanda, kayma ve hover etiketi de taşır', () => {
  const read = (f) => fs.readFileSync(path.join(ROOT, 'docs', f), 'utf8');
  const svg = read('tactical-svg.js');
  assert.match(svg, /labelsSvg\.push\(/);
  assert.match(svg, /\$\{tokensSvg\}\$\{crewBadgesSvg\}\$\{buildInteractMarkersSvg\(levelView, large\)\}<g class="tac-labels">\$\{labelsSvg\.join\(''\)\}<\/g>/, 'etiketler en üstte');
  const tokenTpl = svg.slice(svg.indexOf('<g class="tac-token"'), svg.indexOf('}).join(\'\');', svg.indexOf('<g class="tac-token"')));
  assert.doesNotMatch(tokenTpl, /tac-pill/, 'jeton grubunda etiket kalmadı');
  assert.match(read('token-motion.js'), /an\.labels = \[\.\.\.svg\.querySelectorAll\('\[data-label-of\]'\)\]/);
  assert.match(read('events.js'), /hoverLabel\(e\.target\.closest\?\.\('\.tac-token\[data-tac-id\]'\)/);
  assert.match(read('style.css'), /\.tac-pill\.pill-hover-only\.is-hover/);
});

test('tırnaksız --props biçimi: şablon yerleşimden, ayrıştırma ve geçersiz biçim', () => {
  assert.equal(propsTemplate({ kind: 'battlemap', layout: battlemapLayout(map()) }), 'konteyner:50:30/rampa:10:55');
  assert.equal(propsTemplate({ kind: 'scene', layout: battlemapLayout(map()) }), '');
  assert.equal(propsTemplate({ kind: 'battlemap' }), '');
  assert.equal(propsTemplate({ kind: 'battlemap', layout: [{ id: "o'x", x: 1, y: 2 }] }), '', 'kabukta tırnak isteyen id için şablon yok');
  assert.deepEqual(parsePlainProps('konteyner:44:28/rampa_ç:12.5:-3/'), { konteyner: [44, 28], rampa_ç: [12.5, -3] });
  assert.equal(parsePlainProps('{"a":[1,2]}'), null);
  assert.equal(parsePlainProps('a:1'), null);
  assert.equal(parsePlainProps(''), null);
  assert.deepEqual(cleanPropPositions(parsePlainProps('rampa:12.5:-3')), { rampa: { x: 12.5, y: 4 } });
});

test('köprü: hazır eski krokinin hizalama notu yeni sahneye taşınmaz', async (t) => {
  const ali = makePlayer('p_ali', 'Ali');
  const b = await startBridge({ state: baseState({ phase: 'playing', players: { [ali.id]: ali } }) });
  t.after(() => b.stop());
  const turn = () => b.post('/api/turn', { eventType: 'gm_test_fixture' });
  await turn();
  const old = await b.gmReply({
    scenePatch: { title: 'Liman Deposu' },
    tacticalMapPatch: { replace: true, title: 'Liman Deposu', props: map().props },
    autoMedia: false,
    mediaRequests: [{ id: 'eskidepo', kind: 'battlemap', prompt: 'Konteynerleri ve rampayı gösteren eski depo krokisi.' }]
  });
  const id = old.tacticalMap.backdropPending;
  assert.ok(id);
  await turn(); // Neon already has the transition packet before the media result arrives.
  fs.writeFileSync(path.join(b.dir, 'media', `${id}.jpg`), JPG);
  const delivery = spawnSync(process.execPath, [JOB_CLI, 'done', id, `campaign/media/${id}.jpg`, '--props', 'konteyner:60:36'], {
    env: { ...process.env, YD_CAMPAIGN_DIR: b.dir }, encoding: 'utf8', timeout: 5000
  });
  assert.equal(delivery.status, 0, delivery.stderr);
  const placed = await waitFor(async () => (await b.state()).tacticalMap?.backdropUrl, { what: 'old map delivery' });
  assert.equal(placed, `/media/${id}.jpg`);
  const next = await b.gmReply({
    scenePatch: { title: 'Yayla' }, autoMedia: false,
    tacticalMapPatch: { replace: true, title: 'Yayla', backdropUrl: '/media/yayla.jpg', props: [] }
  });
  assert.equal(next.tacticalMap.backdropUrl, '/media/yayla.jpg');
  await turn();
  const notes = b.latestInbox().gmNotes.map((n) => n.text).join('\n');
  assert.doesNotMatch(notes, /Yeni konumlara göre anlat|HİZALAMA:/);
  assert.ok(fs.existsSync(path.join(b.dir, 'media', `${id}.jpg`)), 'old art remains reusable');
});
