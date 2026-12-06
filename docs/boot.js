// Açılış (init) & yama notları
// (docs/app.js'ten bölündü; ortak durum: state.js › app, DOM yardımcıları: dom.js)
import { $, escapeHtml } from './dom.js';
import { bindEvents } from './events.js';
import { detectBridge, hostDiagnostics, readHostToken, recordHostDiagnostic } from './host.js';
import { initLiveScene } from './live-scene.js';
import { loadNetSession, startClientMode, startHostMode } from './session.js';
import { app } from './state.js';

// ================= INIT =================
export function attachSmoothLoopFade(videoEl) {
  if (!videoEl || videoEl.dataset.smoothLoopBound) return;
  videoEl.dataset.smoothLoopBound = '1';
  videoEl.addEventListener('timeupdate', () => {
    const dur = videoEl.duration;
    if (!dur || !Number.isFinite(dur) || dur < 3) return;
    const remaining = dur - videoEl.currentTime;
    if (remaining <= 0.7) {
      videoEl.classList.add('video-loop-fade');
    } else if (videoEl.currentTime >= 0.15) {
      videoEl.classList.remove('video-loop-fade');
    }
  });
}

// ================= PATCH NOTES =================

export function openPatchNotes() {
  $('patchNotes').classList.remove('hidden');
  $('versionNewDot').classList.add('hidden');
  try { localStorage.setItem('yd_seen_version', app.latestVersion || ''); } catch { /* ignore */ }
  $('btnClosePatchNotes').focus();
}

export function closePatchNotes() {
  $('patchNotes').classList.add('hidden');
  $('btnVersion').focus();
}

export async function setupPatchNotes() {
  $('btnVersion').addEventListener('click', openPatchNotes);
  $('btnClosePatchNotes').addEventListener('click', closePatchNotes);
  $('patchNotes').addEventListener('click', (e) => {
    if (e.target === $('patchNotes')) closePatchNotes();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('patchNotes').classList.contains('hidden')) closePatchNotes();
  });

  let changelog = [];
  try {
    ({ CHANGELOG: changelog } = await import('./changelog.js'));
  } catch (err) {
    console.warn('Yama notları yüklenemedi:', err);
  }
  app.latestVersion = changelog[0]?.version || null;
  if (app.latestVersion) $('versionLabel').textContent = `v${app.latestVersion}`;

  let seen = null;
  try { seen = localStorage.getItem('yd_seen_version'); } catch { /* ignore */ }
  $('versionNewDot').classList.toggle('hidden', !app.latestVersion || seen === app.latestVersion);

  const fmt = (d) => {
    const date = new Date(`${d}T00:00:00`);
    return Number.isNaN(date.getTime()) ? escapeHtml(d) : date.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
  };
  $('patchNotesBody').innerHTML = changelog.length
    ? changelog.map((entry, i) => `
      <article class="patch-entry ${i === 0 ? 'latest' : ''}">
        <header>
          <span class="patch-ver">v${escapeHtml(entry.version)}</span>
          <span class="patch-title">${escapeHtml(entry.title)}</span>
          ${i === 0 ? '<span class="badge green">GÜNCEL</span>' : ''}
          <time datetime="${escapeHtml(entry.date)}">${fmt(entry.date)}</time>
        </header>
        <ul>${(entry.items || []).map((it) => `<li>${escapeHtml(it)}</li>`).join('')}</ul>
      </article>
    `).join('')
    : '<p class="mono" style="color:var(--text-dim);">Yama notları şu an yüklenemedi.</p>';
}

export async function init() {
  app.hostToken = readHostToken();
  if (hostDiagnostics.length || app.hostToken) $('btnDiagnosticsEntry')?.classList.remove('hidden');
  window.addEventListener('error', (event) => {
    if (typeof event.lineno !== 'number') return;
    const script = event.filename?.split(/[?#]/, 1)[0].split('/').at(-1);
    recordHostDiagnostic('javascript_error', {
      errorType: event.error?.name, script, line: event.lineno, column: event.colno
    });
  });
  window.addEventListener('unhandledrejection', (event) => {
    recordHostDiagnostic('unhandled_rejection', { errorType: event.reason?.name });
  });
  bindEvents();
  initLiveScene();
  setupPatchNotes();
  attachSmoothLoopFade($('entryBgVideo'));
  attachSmoothLoopFade($('stageVideo'));
  await detectBridge();
  const params = new URLSearchParams(location.search);
  const urlRoom = params.get('room');
  // A refresh of a tab that was in a room drops straight back into it
  const session = loadNetSession();
  if (session?.role === 'host' && !urlRoom) {
    startHostMode({ forceMode: 'continue', gathering: session.gathering !== false });
    return;
  }
  if (session?.role === 'client' && session.code && (!urlRoom || urlRoom.toUpperCase() === session.code)) {
    $('inputRoomCode').value = session.code;
    startClientMode(session.code);
    return;
  }
  if (urlRoom) {
    $('inputRoomCode').value = urlRoom.toUpperCase();
  } else if (localStorage.getItem('yd_last_join_code')) {
    $('inputRoomCode').value = localStorage.getItem('yd_last_join_code');
  }
}
