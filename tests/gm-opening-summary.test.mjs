import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { baseState, makePlayer, WAIT_FOR_TURN } from './helpers.mjs';

function runSummary(t, state, { npcFile, ledger } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yd-gm-opening-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  if (state) fs.writeFileSync(path.join(dir, 'public_state.json'), JSON.stringify(state));
  const npcPath = path.join(dir, 'gm_secret', 'npcs.json');
  const ledgerPath = path.join(dir, 'gm_secret', 'story_ledger.md');
  const hasSecretFiles = npcFile !== undefined || ledger !== undefined;
  if (hasSecretFiles) fs.mkdirSync(path.dirname(npcPath));
  if (npcFile !== undefined) fs.writeFileSync(npcPath, JSON.stringify(npcFile));
  if (ledger !== undefined) fs.writeFileSync(ledgerPath, ledger);
  const result = spawnSync(process.execPath, [WAIT_FOR_TURN, '--summary'], {
    env: { ...process.env, YD_CAMPAIGN_DIR: dir }, encoding: 'utf8', timeout: 5_000
  });
  const expectedFiles = [hasSecretFiles ? 'gm_secret' : null, state ? 'public_state.json' : null].filter(Boolean);
  assert.deepEqual(fs.readdirSync(dir).sort(), expectedFiles);
  if (npcFile !== undefined) assert.equal(fs.readFileSync(npcPath, 'utf8'), JSON.stringify(npcFile));
  if (ledger !== undefined) assert.equal(fs.readFileSync(ledgerPath, 'utf8'), ledger);
  return result;
}

test('Açılış özeti son sahneyi, ekibi ve yalnız açık hedefleri kısa biçimde gösterir', (t) => {
  const campaign = baseState({
    turnNumber: 51, phase: 'playing', sessionClosed: { turn: 51 },
    scene: { title: 'Röle kulesi', location: 'Kuzey sırtı', summary: 'Sahne açıklaması '.repeat(100), mediaUrl: '/media/fixture.jpg' },
    feed: [
      { turn: 38, type: 'narration', text: 'ESKİ SAHNE' },
      { turn: 51, type: 'narration', text: 'Ekip kuleye ulaştı.' },
      { turn: 51, type: 'whisper', text: 'GİZLİ FISILTI' }
    ],
    players: { p_ali: makePlayer('p_ali', 'Ali', { hp: 8, stress: 4, willpower: 5, draftAction: 'TASLAK HAMLE' }),
      p_ada: makePlayer('p_ada', 'Ada', { hp: 0, dyingTurns: 2, afk: true, bio: 'UZUN BİYOGRAFİ' }) },
    clocks: [
      { id: 'link', kind: 'progress', label: 'Bağlantıyı aç', filled: 2, segments: 4 },
      { id: 'gate', kind: 'progress', label: 'TAMAMLANMIŞ HEDEF', filled: 4, segments: 4, completedTurn: 50 },
      { id: 'alarm', kind: 'danger', label: 'Alarm', filled: 1, segments: 6 }
    ],
    departure: { label: 'Minibüs', destination: 'Sığınak', boarded: ['p_ali'] },
    writingMemory: { sceneNotes: [
      { id: 'call', scope: 'campaign', scene: 'Depo', npcIds: [], text: 'Ekip telsiz yanıtını bekliyor.' },
      { id: 'old', scope: 'scene', scene: 'Depo', npcIds: [], text: 'ESKİ SAHNE NOTU' }
    ] },
    gmTriggers: [{ id: 'trap', note: 'GİZLİ TETİKLEYİCİ' }]
  });
  const result = runSummary(t, campaign);
  assert.equal(result.status, 0);
  const summary = JSON.parse(result.stdout);
  assert.equal(summary.turnNumber, 51);
  assert.equal(summary.sessionStatus, 'closed');
  assert.equal(summary.scene.title, 'Röle kulesi');
  assert.equal(summary.scene.latestBeat, 'Ekip kuleye ulaştı.');
  assert.ok(summary.scene.summary.length <= 320);
  assert.deepEqual(summary.team.map(({ name, hp, willpower, dyingTurns }) => ({ name, hp, willpower, dyingTurns })), [
    { name: 'Ali', hp: '8/12', willpower: 5, dyingTurns: undefined },
    { name: 'Ada', hp: '0/12', willpower: 10, dyingTurns: 2 }
  ]);
  assert.deepEqual(summary.openObjectives, [{ label: 'Bağlantıyı aç', progress: '2/4' }]);
  assert.deepEqual(summary.openDangers, [{ label: 'Alarm', progress: '1/6' }]);
  assert.equal(summary.departure.destination, 'Sığınak');
  assert.deepEqual(summary.openNotes, ['Ekip telsiz yanıtını bekliyor.']);
  assert.doesNotMatch(result.stdout, /ESKİ SAHNE|GİZLİ|TAMAMLANMIŞ|UZUN BİYOGRAFİ|TASLAK HAMLE|fixture\.jpg/);
  assert.ok(Buffer.byteLength(result.stdout) < 2000);
});

test('Özet yeni kampanyayı gösterir ve eksik kayıtta beklemeye girmez', (t) => {
  const opening = runSummary(t, baseState());
  assert.equal(opening.status, 0);
  const summary = JSON.parse(opening.stdout);
  assert.equal(summary.turnNumber, 0);
  assert.equal(summary.phase, 'lobby');
  assert.deepEqual(summary.team, []);
  assert.deepEqual(summary.sceneNpcs, []);
  assert.deepEqual(summary.openObjectives, []);
  const missing = runSummary(t);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /public_state\.json okunamadı/);
  assert.equal(missing.stdout, '');
});

test('Açılış yalnız güncel sahnedeki NPC’lerin kısa kartlarını gösterir', (t) => {
  const campaign = baseState({
    scene: { title: 'Röle' },
    sceneCast: { title: 'Röle', ids: ['guide', 'guard', 'escaped'] },
    codex: { npcs: [
      { id: 'guide', name: 'Deniz', role: 'Rehber', status: 'Ekiple', notes: 'ESKİ GEÇMİŞ' },
      { id: 'guard', name: 'Sarp', role: 'Nöbetçi' },
      { id: 'elsewhere', name: 'SAHNE DIŞINDA' },
      { id: 'escaped', name: 'KAÇMIŞ NPC', custody: 'held' }
    ] },
    pendingNpcEscapes: { escaped: {} }
  });
  const source = { npcs: [
    { id: 'old_guide', name: 'Deniz', secretMotive: 'GİZLİ GEÇMİŞ', card: {
      temperament: 'Sakin', voice: 'Kısa konuşur', want: 'Geçidi açmak', fear: 'Gürültü '.repeat(30), quirk: 'KART AYRINTISI'
    } },
    { id: 'elsewhere', card: { temperament: 'SAHNE DIŞI KART' } }
  ] };
  const result = runSummary(t, campaign, { npcFile: source });
  assert.equal(result.status, 0, result.stderr);
  const { sceneNpcs } = JSON.parse(result.stdout);
  assert.deepEqual(sceneNpcs.map(({ id }) => id), ['guide', 'guard']);
  assert.equal(sceneNpcs[0].status, 'Ekiple');
  assert.equal(sceneNpcs[0].card.temperament, 'Sakin');
  assert.equal(sceneNpcs[0].card.voice, 'Kısa konuşur');
  assert.equal(sceneNpcs[0].card.want, 'Geçidi açmak');
  assert.ok(sceneNpcs[0].card.fear.endsWith('…'));
  assert.deepEqual(sceneNpcs[1], { id: 'guard', name: 'Sarp', role: 'Nöbetçi' });
  assert.doesNotMatch(result.stdout, /ESKİ GEÇMİŞ|GİZLİ GEÇMİŞ|SAHNE DIŞI|KAÇMIŞ NPC|KART AYRINTISI/);

  const staleCast = runSummary(t, { ...campaign, scene: { title: 'Depo' } }, { npcFile: source });
  assert.deepEqual(JSON.parse(staleCast.stdout).sceneNpcs, []);
  const missingFile = runSummary(t, campaign);
  assert.deepEqual(JSON.parse(missingFile.stdout).sceneNpcs.map(({ id, card }) => ({ id, card })), [
    { id: 'guide', card: undefined }, { id: 'guard', card: undefined }
  ]);
});

test('Açılış özeti kapanış özetini ve Kampanya Omurgası’ndaki güncel kayıtları alır', (t) => {
  const ledger = [
    '# Hikâye Defteri',
    '## Oturum Notları',
    `- ${'ESKİ KRONOLOJİ '.repeat(1000)}`,
    '## Kampanya Omurgası',
    '- **Kalıcı Kazanımlar & Bedeller**:',
    '  - **Tur 49** Ekip ortak kanal kurmayı seçti.',
    '  - Geçiş hakkı karşılığında iki erzak kasası bırakıldı.',
    '- **Dünya ve Aktörler**:',
    '  - BAŞKA GM AYRINTISI',
    '- **Açık İplikler (Etkin):**',
    '  1. Kuzey hattının yanıtı bekleniyor.',
    '  2. [x] KAPATILMIŞ İPLİK',
    '  3. [ ] Ekip geçidin bedelini görüşecek.',
    `  4. ${'Açık konu '.repeat(100)}`,
    '- **Fırsatlar**:',
    '  - OLASI ROTA',
    '## Eski Bölüm',
    '- **Kalıcı Kararlar**:',
    '  - ESKİ KARAR'
  ].join('\r\n');
  const state = baseState({ turnNumber: 51, phase: 'playing', recap: {
    turnNumber: 51, title: 'Önceki Bölümde', summary: 'Ekip röleye ulaştı.', audioUrl: '/media/recap.wav'
  } });
  const result = runSummary(t, state, { ledger });
  assert.equal(result.status, 0, result.stderr);
  const { story } = JSON.parse(result.stdout);
  assert.deepEqual(story.lastSession, { turnNumber: 51, title: 'Önceki Bölümde', summary: 'Ekip röleye ulaştı.' });
  assert.deepEqual(story.decisions, ['Tur 49 Ekip ortak kanal kurmayı seçti.', 'Geçiş hakkı karşılığında iki erzak kasası bırakıldı.']);
  assert.deepEqual(story.openThreads.slice(0, 2), ['Kuzey hattının yanıtı bekleniyor.', 'Ekip geçidin bedelini görüşecek.']);
  assert.equal(story.openThreads[2].endsWith('…'), true);
  assert.ok(story.openThreads[2].length <= 240);
  assert.doesNotMatch(result.stdout, /ESKİ KRONOLOJİ|BAŞKA GM AYRINTISI|KAPATILMIŞ İPLİK|OLASI ROTA|ESKİ KARAR|recap\.wav/);

  const noLedger = runSummary(t, state);
  assert.deepEqual(JSON.parse(noLedger.stdout).story, { lastSession: story.lastSession });
  const fresh = runSummary(t, baseState(), { ledger });
  assert.equal(JSON.parse(fresh.stdout).story, undefined);
});
