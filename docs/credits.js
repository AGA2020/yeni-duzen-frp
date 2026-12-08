// v4.61: Bölüm sonu — herkeste "Bölüm kapanıyor" şeridi, kapanış gelince jenerik:
// kararan ekran → "BÖLÜM N SONU" → altyazılı kapanış sahnesi → "Önceki Bölümde" → Operasyon Karnesi.
// İçerik saf kurallardan gelir (client-rules.js › creditsPlan); burası yalnız ekran.
// v4.92: kapanış sahnesi sesli okunurken altyazı satırları sesle ilerler (client-rules.js › creditsLineAction).
import { $, escapeHtml } from './dom.js';
import { creditLineMs, creditsLineAction } from './client-rules.js';
import { closeSavesModal, openSessionSummaryModal } from './host-tools.js';
import { app, audio } from './state.js';

const TITLE_MS = 3200;
const TICK_MS = 400;
let timer = null;
let steps = [];
let index = -1;
let startedAt = 0;
let stepAt = 0;
let heard = false; // kapanışın sesi bu jenerikte çaldı mı

/** Şu an çalan anlatı sesi (kimlik, saniye, zaman damgaları) ya da null. */
function currentNarration() {
  const entryId = audio.narrationId;
  if (!entryId) return null;
  const anchor = (app.state?.feed || []).find((e) => e?.id === entryId);
  const cues = Array.isArray(anchor?.audioCues) ? anchor.audioCues : [];
  return { entryId, curSec: audio.getNarrationCurrentTime(), cues };
}

function lineTick() {
  clearTimeout(timer);
  const step = steps[index];
  if (!step || step.kind !== 'line') return;
  const { lines } = app.creditsPlan;
  const narration = currentNarration();
  if (!heard && narration) {
    heard = lines.some(({ parentId }) => parentId != null
      && (parentId === narration.entryId || narration.cues.some((cue) => cue?.entryId === parentId)));
  }
  const now = Date.now();
  const act = creditsLineAction({
    lines,
    lineIndex: step.lineIndex,
    narration,
    heard,
    ttsOn: audio.ttsEnabled,
    stepElapsedMs: now - stepAt,
    stepMs: step.ms,
    waitedMs: now - startedAt
  });
  if (act.action === 'advance') nextCreditStep();
  else if (act.action === 'jump') {
    index = steps.findIndex((s) => s.kind === 'line' && s.lineIndex === act.index);
    showStep();
  } else timer = setTimeout(lineTick, TICK_MS);
}

/** Kapanış GM'deyken herkeste üstte duran şerit (jenerik başlayınca ya da bölüm açılınca kalkar). */
export function renderClosingBanner() {
  const el = $('sessionClosingBanner');
  if (!el) return;
  el.classList.toggle('hidden', !app.state?.sessionClosing || Boolean(app.state?.sessionClosed));
}

function buildSteps(plan) {
  const out = [{ kind: 'title', ms: TITLE_MS }];
  plan.lines.forEach((line, lineIndex) => out.push({ kind: 'line', line, lineIndex, ms: creditLineMs(line.text) }));
  if (plan.recap) out.push({ kind: 'recap', ms: creditLineMs(plan.recap.summary) + 2000 });
  out.push({ kind: 'end', ms: 0 });
  return out;
}

function showStep() {
  clearTimeout(timer);
  const step = steps[index];
  const body = $('creditsBody');
  if (!step || !body) return;
  const plan = app.creditsPlan;
  const chapter = plan.chapter ? `BÖLÜM ${plan.chapter} SONU` : 'BÖLÜM SONU';
  if (step.kind === 'title') {
    body.innerHTML = `<div class="credits-title">${escapeHtml(chapter)}</div><div class="credits-sub mono">${escapeHtml(app.state?.campaignTitle || 'YENİ DÜZEN')}</div>`;
  } else if (step.kind === 'line') {
    body.innerHTML = `${step.line.speaker ? `<div class="credits-speaker mono">${escapeHtml(step.line.speaker)}</div>` : ''}<p class="credits-line">${escapeHtml(step.line.text)}</p>`;
  } else if (step.kind === 'recap') {
    body.innerHTML = `<div class="credits-kicker mono">📺 ${escapeHtml(plan.recap.title)}</div><p class="credits-recap">${escapeHtml(plan.recap.summary)}</p>`;
  } else {
    body.innerHTML = `<div class="credits-title small">${escapeHtml(chapter)}</div><button type="button" id="btnCreditsSummary" class="btn-primary">📋 Operasyon Karnesi</button>`;
  }
  body.classList.remove('credits-fade');
  void body.offsetWidth;
  body.classList.add('credits-fade');
  $('btnCreditsNext')?.classList.toggle('hidden', step.kind === 'end');
  stepAt = Date.now();
  if (step.kind === 'line') timer = setTimeout(lineTick, TICK_MS);
  else if (step.ms > 0) timer = setTimeout(nextCreditStep, step.ms);
}

export function nextCreditStep() {
  if (index < 0 || index >= steps.length - 1) return;
  index += 1;
  showStep();
}

/** Jeneriği bitirip karneyi açar ("Atla" ve sondaki düğme). */
export function finishCredits() {
  clearTimeout(timer);
  index = -1;
  $('creditsOverlay')?.classList.add('hidden');
  closeSavesModal(); // v4.63: Host'ta açık kalan Kayıtlar penceresi karnenin üstünde kalmasın
  openSessionSummaryModal();
}

export function playCredits(plan) {
  if (!plan || app.creditsKey === plan.key) return;
  app.creditsKey = plan.key;
  app.creditsPlan = plan;
  steps = buildSteps(plan);
  index = 0;
  startedAt = Date.now();
  heard = false;
  $('creditsOverlay')?.classList.remove('hidden');
  renderClosingBanner();
  showStep();
}
