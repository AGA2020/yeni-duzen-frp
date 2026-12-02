// Hamle kutusu: tarz, replik, taslak
// (docs/app.js'ten bölündü; ortak durum: state.js › app, DOM yardımcıları: dom.js)
import { $, escapeHtml, showToast } from './dom.js';
import { linkifyNpcNames } from './reader.js';
import { app } from './state.js';
import { draftForTurn, draftStorageKey } from './sync.js';

// ================= HAMLE KUTUSU: TARZ & REPLİK =================
// Tarz ve replik düz metne işlenir (P2P protokolü değişmez); köprü bunları GM için ayrıştırır.
export const ACTION_STYLE_LABELS = { 'dikkatli': '🎯 Dikkatli', 'hızlı': '⚡ Hızlı', 'sessiz': '🤫 Sessiz', 'gösterişli': '🔥 Gösterişli', 'kurnaz': '🦊 Kurnaz' };

export function selectedActionStyle() {
  return document.querySelector('#styleChips .quick-chip[aria-pressed="true"]')?.dataset.style || '';
}

export function setActionStyle(style) {
  document.querySelectorAll('#styleChips .quick-chip').forEach((chip) => {
    chip.setAttribute('aria-pressed', String(Boolean(style) && chip.dataset.style === style));
  });
}

export function composeActionText() {
  const base = ($('actionInput')?.value || '').trim();
  if (!base) return '';
  const style = selectedActionStyle();
  const speech = ($('speechInput')?.value || '').trim().replace(/["“”]/g, "'");
  return `${base}${style ? ` [Tarz: ${style}]` : ''}${speech ? `\n💬 "${speech}"` : ''}`.slice(0, 1200);
}

// Hamle taslağı tarayıcıda saklanır: kopma, yenileme ya da yeniden bağlanmada kaybolmaz
export function saveComposerDraft() {
  if (!app.myPlayerId || !app.state) return;
  try {
    localStorage.setItem(draftStorageKey(app.myPlayerId), JSON.stringify({
      turn: app.state.turnNumber ?? 0,
      text: $('actionInput')?.value || '',
      speech: $('speechInput')?.value || '',
      style: selectedActionStyle(),
      savedAt: Date.now()
    }));
  } catch { /* storage full / private mode */ }
}

export function loadComposerDraft(turnNumber) {
  try {
    return draftForTurn(JSON.parse(localStorage.getItem(draftStorageKey(app.myPlayerId)) || 'null'), turnNumber);
  } catch {
    return null;
  }
}

export function updateComposerNudge() {
  const hint = $('composerHint');
  if (!hint) return;
  const text = ($('actionInput')?.value || '').trim();
  const short = text.length > 0 && text.length < 18 && !selectedActionStyle() && !($('speechInput')?.value || '').trim();
  hint.classList.toggle('composer-hint-nudge', short);
  hint.textContent = short
    ? '💡 Nasıl ve neden yaptığını, ya da bir tarz/replik eklersen GM çok daha iyi yazar.'
    : 'Herkes "Hazır" dediğinde tur otomatik olarak Antigravity GM\'e iletilir.';
}

// Feed'deki hamle kaydında tarz etiketini rozet, repliği ayrı satır olarak göster
export function formatActionHtml(rawText) {
  const text = String(rawText ?? '');
  const styleMatch = text.match(/\[Tarz:\s*([^\]\n]{1,24})\]/u);
  const speechMatch = text.match(/💬\s*["“]([^"”\n]{1,200})["”]/u);
  const main = text.replace(/\s*\[Tarz:\s*[^\]\n]{1,24}\]/u, '').replace(/\n?💬\s*["“][^"”\n]{1,200}["”]/u, '').trim();
  const style = styleMatch ? styleMatch[1].trim().toLocaleLowerCase('tr') : '';
  return `${linkifyNpcNames(main)}${style ? `<span class="action-style-badge">${escapeHtml(ACTION_STYLE_LABELS[style] || style)}</span>` : ''}`
    + `${speechMatch ? `<span class="action-speech">💬 “${escapeHtml(speechMatch[1].trim())}”</span>` : ''}`;
}

export function renderComposer() {
  const me = app.state.players?.[app.myPlayerId];
  const isDead = me?.alive === false;
  $('deadBanner').classList.toggle('hidden', !isDead);
  $('aliveComposerWrap').classList.toggle('hidden', isDead);
  if (isDead) return;

  const disabled = app.state.phase === 'gm_thinking' || app.state.phase === 'awaiting_roll';
  const isReady = Boolean(me?.ready);

  $('actionInput').disabled = disabled || isReady;
  if ($('speechInput')) $('speechInput').disabled = disabled || isReady;
  document.querySelectorAll('#styleChips .quick-chip').forEach((chip) => { chip.disabled = disabled || isReady; });
  if (!isReady && me && !me.draftAction && app.state.phase === 'playing' && $('actionInput').dataset.lastTurn !== String(app.state.turnNumber)) {
    // New turn (or a fresh page): restore this turn's saved draft if there is one, otherwise start clean
    const saved = loadComposerDraft(app.state.turnNumber ?? 0);
    $('actionInput').value = saved?.text || '';
    if ($('speechInput')) $('speechInput').value = saved?.speech || '';
    setActionStyle(saved?.style || '');
    updateComposerNudge();
    $('actionInput').dataset.lastTurn = String(app.state.turnNumber);
    if (saved) showToast('📝 Yarım kalan hamlen geri yüklendi.');
  }

  const btn = $('btnToggleReady');
  btn.disabled = disabled;
  if (isReady) {
    btn.textContent = '↺ Hazırı Geri Al';
    btn.className = 'btn-danger';
  } else {
    btn.textContent = '✓ Hazır / Kilitle';
    btn.className = 'btn-primary';
  }

  $('btnForceSubmitTurn').classList.toggle('hidden', app.role !== 'host' || app.state.phase !== 'playing');
}
