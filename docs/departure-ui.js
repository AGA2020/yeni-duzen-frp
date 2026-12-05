// v4.71: Kalkış bandı (🚐 Bin / İn, Host: Herkesi bindir) ve geçiş kartı (⏩ 10 dakika sonra — …).
// Biniş köprüde tutulur: oyuncu Host'a iletir, Host köprüye yazar, köprü herkese yayınlar.
import { departureBanner } from './departure.js';
import { $, showToast } from './dom.js';
import { bridgeFetch } from './host.js';
import { applyIncomingState, sendToHost } from './session.js';
import { app } from './state.js';

const TRANSITION_MS = 3600;

/** Host: köprüye bin/in yaz. → { ok, error? } */
export async function hostBoard(playerId, board, { all = false } = {}) {
  if (app.role !== 'host' || !app.bridgeAvailable) return { ok: false, error: 'Kalkış için yerel GM köprüsü gerekli.' };
  try {
    const res = await bridgeFetch('/api/departure/board', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(all ? { all: true } : { playerId, board })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) return { ok: false, error: data?.error || `HTTP ${res.status}` };
    if (data.state) applyIncomingState(data.state, app.whispersByPlayer);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

export async function boardMe(board) {
  if (app.role === 'host') {
    const r = await hostBoard(app.myPlayerId, board);
    if (!r.ok) showToast(r.error);
  } else if (app.role === 'client') {
    sendToHost({ type: 'departure_board', board });
  }
}

export function renderDepartureBanner() {
  const el = $('departureBanner');
  if (!el) return;
  const me = app.state?.players?.[app.myPlayerId];
  const b = app.state?.phase === 'playing' || app.state?.phase === 'awaiting_roll' || app.state?.phase === 'gm_thinking'
    ? departureBanner(app.state?.departure, app.state?.players, app.myPlayerId)
    : null;
  el.classList.toggle('hidden', !b);
  if (!b) return;
  el.classList.toggle('is-ready', b.ready);
  $('departureText').textContent = b.text;
  const btn = $('btnBoard');
  const canBoard = Boolean(me) && me.alive !== false;
  btn.classList.toggle('hidden', !canBoard || b.ready);
  btn.textContent = b.isBoarded ? '↩ İn' : '🚐 Bin';
  btn.title = b.isBoarded ? 'Araçtan in (henüz hazır değilim)' : 'Araca bin / çıkışa geç: herkes binince GM yola çıkarır';
  btn.onclick = () => boardMe(!b.isBoarded);
  const all = $('btnBoardAll');
  all.classList.toggle('hidden', app.role !== 'host' || b.ready);
  all.onclick = async () => {
    const r = await hostBoard(null, true, { all: true });
    showToast(r.ok ? '🚐 Herkes bindirildi.' : r.error);
  };
}

/** v4.72: Kamp bandı: sayaçlar durdu, etkinlik seç. */
export function renderCampBanner() {
  const el = $('campBanner');
  if (!el) return;
  const camp = app.state?.camp;
  const show = Boolean(camp) && app.state?.phase !== 'lobby';
  el.classList.toggle('hidden', !show);
  if (!show) return;
  el.textContent = `⛺ KAMP: ${camp.label} · tehlike sayaçları durdu · yazı kutusunun üstündeki ⛺ Kamp listesinden bu turun etkinliğini seç`;
}

/** Yeni geçiş kartı gelince bir kez göster (sayfa ilk açıldığında eskisini tekrar oynatmaz). */
export function maybeShowTransition() {
  const t = app.state?.sceneTransition;
  if (!t?.id) return;
  if (app.seenTransitionId === undefined) {
    app.seenTransitionId = t.id;
    return;
  }
  if (t.id === app.seenTransitionId) return;
  app.seenTransitionId = t.id;
  const card = $('sceneTransitionCard');
  if (!card) return;
  $('sceneTransitionText').textContent = `⏩ ${t.text}`;
  $('sceneTransitionTitle').textContent = t.title || '';
  card.classList.remove('hidden', 'is-on');
  void card.offsetWidth;
  card.classList.add('is-on');
  clearTimeout(app.transitionTimer);
  app.transitionTimer = setTimeout(() => card.classList.add('hidden'), TRANSITION_MS);
}
