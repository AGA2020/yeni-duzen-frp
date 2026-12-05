import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { buildAudioCuesFromDurations } from '../bridge/tts.mjs';
import { applyMediaResult, normalizeMediaRequests } from '../bridge/media-jobs.mjs';
import { checkReply } from '../bridge/reply-check.mjs';
import { balanceHint, balanceSummary, recordRoll, visualSceneHint } from '../bridge/writing-aid.mjs';
import {
  findSyncedVnPageIndex,
  formatCompactRollPill,
  paginateStoryEntries,
  splitTextIntoVnPages
} from '../docs/audio.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('v4.18 #1: balanceHint detects flat_low_dc clustering when all DCs stay <= 12', () => {
  const flatState = { turnNumber: 8 };
  for (let i = 0; i < 8; i++) {
    recordRoll(flatState, { dc: i % 2 === 0 ? 11 : 12, success: i < 5, stat: 'agi' }, i + 1);
  }
  const sum = balanceSummary(flatState);
  assert.equal(sum.maxDc, 12);
  const hint = balanceHint(flatState, 8);
  assert.ok(hint, 'should emit a flat_low_dc balance hint');
  assert.equal(hint.level, 'flat_low_dc');
  assert.match(hint.hint, /15–17/); // v4.58: kademe bantları (zor 15–17)

  const variedState = { turnNumber: 8 };
  for (let i = 0; i < 6; i++) {
    recordRoll(variedState, { dc: 11, success: i < 4, stat: ['agi', 'str', 'agi', 'end', 'agi', 'ctrl'][i] }, i + 1); // v4.59: statlar da çeşitli
  }
  recordRoll(variedState, { dc: 15, success: false, stat: 'int' }, 7);
  recordRoll(variedState, { dc: 16, success: true, stat: 'cha' }, 8);
  assert.equal(balanceHint(variedState, 8), null);
});

test('v4.18 #4: visualSceneHint & checkReply nudge GM to request kind:"scene" custom art', () => {
  const staleState = {
    turnNumber: 8,
    scene: { title: 'Eski Depo', mediaType: 'video', mediaUrl: 'assets/scene_opening_convoy.mp4' }
  };
  const vHint = visualSceneHint(staleState, 8);
  assert.ok(vHint, 'should remind GM when stuck on stock video');
  assert.match(vHint.hint, /kind: "scene"/);

  const freshState = {
    turnNumber: 8,
    scene: { title: 'Eski Depo', mediaType: 'image', mediaUrl: '/media/scene_t007.jpg' }
  };
  assert.equal(visualSceneHint(freshState, 8), null);

  const checkWarn = checkReply({
    sessionId: 's1',
    requestId: 'r1',
    scenePatch: { title: 'Kuzey Viyadüğü Altı', coverAvailable: 'half', mediaType: 'video', mediaUrl: 'assets/scene_opening_convoy.mp4' },
    feedEntries: [{ type: 'narration', text: 'Ekip yağmurun altında viyadüğün beton ayaklarına sığınıyor.' }]
  }, {
    gmSessionId: 's1',
    pendingGmRequest: { requestId: 'r1' },
    turnNumber: 5,
    scene: { title: '3. Bulvar', mediaUrl: 'assets/scene_opening_convoy.mp4' },
    players: {}
  });
  assert.ok(
    checkWarn.warnings.some((w) => /kind: "scene"/.test(w)),
    'checkReply should warn when new scene stays on non-crisis stock video without scene mediaRequest'
  );

  const checkCrisisOk = checkReply({
    sessionId: 's1',
    requestId: 'r1',
    scenePatch: { title: 'Kuzey Viyadüğü Altı', coverAvailable: 'half', mediaType: 'video', mediaUrl: 'assets/crisis_drone_swarm.mp4' },
    feedEntries: [{ type: 'narration', text: 'Projektörler karanlığı yarıp geçiyor.' }]
  }, {
    gmSessionId: 's1',
    pendingGmRequest: { requestId: 'r1' },
    turnNumber: 5,
    scene: { title: '3. Bulvar', mediaUrl: 'assets/scene_opening_convoy.mp4' },
    players: {}
  });
  assert.equal(
    checkCrisisOk.warnings.some((w) => /kind: "scene"/.test(w)),
    false,
    'crisis stock clips should NOT trigger the stale stock video warning'
  );
});

test('v4.18 #9 & #11: battlemap media jobs carry no-movable-vehicles constraints and alignment note', () => {
  const state = {
    turnNumber: 4,
    tacticalMap: { title: '3. Bulvar Kontrol Noktası', props: [], tokens: [], backdropPending: 'bm_1' }
  };
  const { jobs, problems } = normalizeMediaRequests([
    { id: 'bm_1', kind: 'battlemap', prompt: 'Yağmurlu asfalt yol, kuzeyde çöp konteyneri, doğuda servis rampası.' }
  ], state, { turn: 4, sessionId: 'sess1' });
  assert.equal(problems.length, 0);
  assert.equal(jobs.length, 1);
  assert.match(jobs[0].constraints || '', /minibüsü.*ASLA/i);
  state.tacticalMap.backdropPending = jobs[0].id;

  const res = applyMediaResult(state, jobs[0], '/media/bm_1.jpg');
  assert.equal(res.applied, true);
  assert.equal(state.tacticalMap.backdropUrl, '/media/bm_1.jpg');
  assert.equal(state.tacticalMap.backdropPending, undefined);
  assert.match(res.note, /HİZALAMA: campaign\/media\/bm_1\.jpg/);
  assert.match(res.note, /read_file/);
});

test('v4.18 #5: buildAudioCuesFromDurations computes exact entry timelines with pauses', () => {
  const segments = [
    { entryId: 'e1', text: 'Sahne metni 1' },
    { entryId: 'e1', text: 'Sahne metni 2' },
    { entryId: 'e2', text: 'Lukas repliği' }
  ];
  const { cues, durationSec } = buildAudioCuesFromDurations(segments, [3.0, 2.0, 4.5], 0.25);
  assert.equal(cues.length, 2);
  assert.equal(cues[0].entryId, 'e1');
  assert.equal(cues[0].startSec, 0);
  assert.equal(cues[0].endSec, 5.25);
  assert.equal(cues[1].entryId, 'e2');
  assert.equal(cues[1].startSec, 5.5);
  assert.equal(cues[1].endSec, 10.0);
  assert.equal(durationSec, 10.0);
});

test('v4.18 #5 & #6: VN pagination and TTS cue sync advance cleanly across pages and speakers', () => {
  const longText = [
    'Yağmur asfaltın üstünde gümüş bir tabaka gibi parlıyor ve uzaklardan siren sesi geliyor.',
    'Rüzgar telsiz mandalına basıp soğuk bir sesle eski devriye frekansına giriyor.',
    'Marek debriyajı bırakıp minibüsü paslı zincirin dibine kadar sessizce yaklaştırıyor.',
    'Doğukan kaputun gölgesine süzülüp maymuncuk takımını kalın asma kilide yerleştiriyor.'
  ].join(' ');
  const parts = splitTextIntoVnPages(longText, 190);
  assert.ok(parts.length >= 2, 'long narration should paginate into 2+ chunks');
  assert.equal(
    parts.map((p) => p.text).join(' ').replace(/\s+/g, ' ').trim(),
    longText.replace(/\s+/g, ' ').trim()
  );

  const pages = paginateStoryEntries([
    { id: 'e1', type: 'narration', text: longText, turn: 7 },
    { id: 'e2', type: 'npc', speaker: 'Lukas', text: 'Vurmayın! İstasyon 9 yerini vermedim!', turn: 7 }
  ], 190);
  assert.equal(pages.length, parts.length + 1);
  assert.equal(pages[0].pageIndex, 0);
  assert.equal(pages[0].pageCount, parts.length);
  assert.equal(pages.at(-1).id, 'e2');
  assert.equal(pages.at(-1).pageCount, 1);

  const anchor = {
    id: 'e1',
    turn: 7,
    audioCues: [
      { entryId: 'e1', startSec: 0, endSec: 10 },
      { entryId: 'e2', startSec: 10.3, endSec: 15 }
    ]
  };
  assert.equal(findSyncedVnPageIndex(pages, anchor, 0.5, 15), 0);
  assert.equal(findSyncedVnPageIndex(pages, anchor, 8.5, 15), parts.length - 1);
  assert.equal(findSyncedVnPageIndex(pages, anchor, 11.2, 15), parts.length);
});

test('v4.18 #10: formatCompactRollPill formats clear non-truncated outcome pills', () => {
  const fail = formatCompactRollPill({
    speaker: 'Rüzgar "Derbeder" Köktaş · ZAR (KARİZMA)',
    text: '🎲 d20(5) +1 = 6 (Zorluk 12) → BAŞARISIZ'
  });
  assert.equal(fail.cls, 'roll-fail');
  assert.match(fail.text, /^❌ .*KAR.*6\/12/);
  assert.doesNotMatch(fail.text, /\.\.\./);

  const ok = formatCompactRollPill({
    speaker: 'Berkay · ZAR (ÇEVİKLİK)',
    text: '🎲 d20(14) +2 = 16 (Zorluk 12) → BAŞARILI'
  });
  assert.equal(ok.cls, 'roll-ok');
  assert.match(ok.text, /^✅ .*16\/12/);

  const crit = formatCompactRollPill({
    speaker: 'Atakan · ZAR (GÜÇ)',
    text: '🎲 d20(20) +3 = 23 (Zorluk 15) → KRİTİK BAŞARI'
  });
  assert.equal(crit.cls, 'roll-crit');
  assert.match(crit.text, /KRİTİK 20!/);
});

test('v4.18 #8, #9, #12, #13, #14: UI and bridge wiring hooks are present', () => {
  const html = fs.readFileSync(path.join(ROOT, 'docs/index.html'), 'utf8');
  const eventsJs = fs.readFileSync(path.join(ROOT, 'docs/events.js'), 'utf8');
  const renderJs = fs.readFileSync(path.join(ROOT, 'docs/render.js'), 'utf8');
  const sessionJs = fs.readFileSync(path.join(ROOT, 'docs/session.js'), 'utf8');
  // v4.49: kroki çizimi panels.js'ten tactical-svg.js'e taşındı; ikisi birlikte aranır
  const panelsJs = fs.readFileSync(path.join(ROOT, 'docs/panels.js'), 'utf8') + fs.readFileSync(path.join(ROOT, 'docs/tactical-svg.js'), 'utf8');
  const applyReplyMjs = fs.readFileSync(path.join(ROOT, 'bridge/server/apply-reply.mjs'), 'utf8');

  assert.match(html, /id="btnToggleVnCollapse"/);
  assert.match(html, /id="btnToggleStats"/);
  assert.match(html, /id="tacticalBackdropPending"/);
  assert.match(html, /id="mapModalBackdropPending"/);
  assert.match(html, /id="hostLaunchModal"/);
  assert.match(html, /id="btnHostContinueSession"/);
  assert.match(html, /id="btnHostFreshSession"/);

  assert.match(eventsJs, /onNarrationProgress/);
  assert.match(eventsJs, /syncLobbyDraftLive/);
  assert.match(eventsJs, /yd_stats_collapsed/);
  assert.match(renderJs, /c-picked-by/);
  assert.match(renderJs, /app\.statsCollapsed/);
  assert.match(sessionJs, /\/api\/saves\/reset/);
  assert.match(sessionJs, /hostLaunchModal/);
  assert.match(panelsJs, /trustNum <= -2/);
  assert.match(panelsJs, /pr\.kind === 'vehicle'/);
  assert.match(applyReplyMjs, /tok\.side = 'enemy'/);
});

test('v4.19: mission transition & approach rule (no-teleport) is documented in core, YAZIM, and GM_BRIEF', () => {
  const core = fs.readFileSync(path.join(ROOT, 'GM_PROTOCOL.md'), 'utf8');
  const yazim = fs.readFileSync(path.join(ROOT, 'protokol/YAZIM.md'), 'utf8');
  const feedback = fs.readFileSync(path.join(ROOT, 'bridge/server/gm-feedback.mjs'), 'utf8');
  assert.match(core, /Işınlama Yasağı/);
  assert.match(yazim, /## Göreve Geçiş, Rota & Yaklaşma/);
  assert.match(feedback, /Işınlama Yasağı/);
});
