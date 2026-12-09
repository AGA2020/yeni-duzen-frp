// Hamle kutusu: tarz, replik, destek, eşya ipucu, taslak
// (docs/app.js'ten bölündü; ortak durum: state.js › app, DOM yardımcıları: dom.js)
import { $, escapeHtml, showToast } from './dom.js';
import { carriedDraftFor } from './client-rules.js';
import { ASSIST_RANGE_M, ASSIST_TEAM, assistReach, cleanAssistTarget } from './assist.js';
import { detectMentionedUsableItem, itemRule, lastUnreadyStatus } from './items.js';
import { mapActionTargetFor, withMapActionTarget } from './map-action.js';
import { linkifyNpcNames } from './reader.js';
import { app, audio } from './state.js';
import { carryDraftAtClose, draftForTurn, draftStorageKey, draftText, insertSpeechMarker } from './sync.js';
import { resolveTacticalActors } from './tactical-svg.js';
import { renderWalkHint } from './walk-hint.js';
import { CAMP_ACTIVITIES, campChatTargets, campInterrogationTargets, campTag, stripCampTag } from './camp.js';
import { STAT_KEYS, STAT_LABELS } from './items.js';

// ================= HAMLE KUTUSU: TARZ, DESTEK & REPLİK =================
// Tarz ve replik düz metne işlenir (P2P protokolü değişmez); köprü bunları GM için ayrıştırır.
// Replik ayrı bir kutuda değil, ana metinde tırnak içinde durur: 💬 Replik çipi işareti ekler (sahne görseli küçülmez).
export const ACTION_STYLE_LABELS = { 'dikkatli': '🎯 Dikkatli', 'hızlı': '⚡ Hızlı', 'sessiz': '🤫 Sessiz', 'gösterişli': '🔥 Gösterişli', 'kurnaz': '🦊 Kurnaz' };

export function selectedActionStyle() {
  return document.querySelector('#styleChips .quick-chip[aria-pressed="true"]')?.dataset.style || '';
}

export function setActionStyle(style) {
  document.querySelectorAll('#styleChips .quick-chip[data-style]').forEach((chip) => {
    chip.setAttribute('aria-pressed', String(Boolean(style) && chip.dataset.style === style));
  });
}

export function selectedAssistTarget() {
  const raw = $('assistTargetSelect')?.value || '';
  return cleanAssistTarget(raw, app.myPlayerId, app.state?.players) || '';
}

export function setAssistTarget(targetId) {
  const sel = $('assistTargetSelect');
  if (!sel) return;
  const clean = cleanAssistTarget(targetId, app.myPlayerId, app.state?.players) || '';
  sel.value = clean;
  sel.classList.toggle('is-active', Boolean(clean));
}

export function composeActionText() {
  const rawBase = withMapActionTarget(($('actionInput')?.value || '').trim(), selectedMapActionTarget());
  const assistId = selectedAssistTarget();
  const assistName = assistId ? (app.state?.players?.[assistId]?.name || '') : '';
  const base = rawBase || (assistId === ASSIST_TEAM ? 'Takıma destek oluyorum, kime gerekirse.' : (assistName ? `${assistName} kişisine destek oluyorum.` : ''));
  const camp = selectedCampActivity();
  const withCamp = base || (camp ? campDefaultText(camp) : '');
  if (!withCamp) return '';
  const style = selectedActionStyle();
  return `${withCamp}${style ? ` [Tarz: ${style}]` : ''}${camp ? ` ${campTag(camp.kind, camp.target)}` : ''}`.slice(0, 1200);
}

let mapActionPick = null;

function rememberMapActionTarget(id) {
  mapActionPick = id ? { id, turn: app.state.turnNumber, playerId: app.myPlayerId, room: app.roomCode } : null;
}

function composerMapTargetById(id) {
  const tm = app.state?.tacticalMap;
  return id && tm ? mapActionTargetFor(id, resolveTacticalActors(tm), tm.props || []) : null;
}

function selectedMapActionTarget() {
  if (!mapActionPick || mapActionPick.turn !== app.state?.turnNumber ||
      mapActionPick.playerId !== app.myPlayerId || mapActionPick.room !== app.roomCode) return null;
  return composerMapTargetById(mapActionPick.id);
}

function canEditMapAction() {
  const me = app.state?.players?.[app.myPlayerId];
  return app.state?.phase === 'playing' && !app.state.sessionClosed &&
    me && me.alive !== false && (me.hp ?? 1) > 0 && !me.ready && !$('actionInput')?.disabled;
}

export function setComposerMapTarget(id) {
  if (!canEditMapAction() || (id && !composerMapTargetById(id))) return;
  rememberMapActionTarget(id);
  renderComposerMapTarget();
  saveComposerDraft();
}

export function insertMapActionExample(index) {
  const example = canEditMapAction() && selectedMapActionTarget()?.examples[index];
  if (!example) return false;
  const input = $('actionInput');
  const draft = input.value;
  if (!draft.split('\n').includes(example)) {
    input.value = draft.trim() ? `${draft}${draft.endsWith('\n') ? '' : '\n'}${example}` : example;
  }
  input.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}

export function renderComposerMapTarget() {
  const target = canEditMapAction() ? selectedMapActionTarget() : null;
  for (const id of ['composerMapTarget', 'mapModalComposerTarget']) {
    const box = $(id);
    if (!box) continue;
    box.classList.toggle('hidden', !target || (id === 'mapModalComposerTarget' && app.modalMapMode !== 'tactical'));
    if (!target) continue;
    const name = box.querySelector('[data-map-action-name]');
    if (name.textContent !== target.label) name.textContent = target.label;
    box.querySelectorAll('[data-map-action-example]').forEach((button, index) => {
      if (button.textContent !== target.examples[index]) button.textContent = target.examples[index];
    });
  }
}

/** 💬 Replik çipi: hamle kutusuna, imlecin olduğu yere 💬 "" koyar ve imleci tırnakların arasına alır. */
export function insertSpeechIntoAction() {
  const input = $('actionInput');
  if (!input || input.disabled) return;
  const { text, caret } = insertSpeechMarker(input.value, input.selectionStart ?? input.value.length, input.selectionEnd ?? input.value.length);
  input.value = text;
  input.focus();
  input.setSelectionRange(caret, caret);
  updateComposerNudge();
  saveComposerDraft();
}

// Hamle taslağı tarayıcıda saklanır: kopma, yenileme ya da yeniden bağlanmada kaybolmaz
export function saveComposerDraft() {
  if (!app.myPlayerId || !app.state) return;
  try {
    localStorage.setItem(draftStorageKey(app.myPlayerId), JSON.stringify({
      turn: app.state.turnNumber ?? 0,
      text: $('actionInput')?.value || '',
      style: selectedActionStyle(),
      assistTarget: selectedAssistTarget(),
      mapTargetId: selectedMapActionTarget()?.id,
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

/** v4.62: bölüm kapanırken (Hazır verilmemiş) taslağı sonraki oturuma taşınacak diye işaretle. */
function carryComposerDraftAtClose() {
  const closing = app.state?.sessionClosing || app.state?.sessionClosed;
  if (!closing || !app.myPlayerId) return;
  try {
    const key = draftStorageKey(app.myPlayerId);
    const marked = carryDraftAtClose(JSON.parse(localStorage.getItem(key) || 'null'), Number(closing.turn) || 0);
    if (marked) localStorage.setItem(key, JSON.stringify(marked));
  } catch { /* storage full / private mode */ }
}

export function updateComposerNudge() {
  const hint = $('composerHint');
  const itemHint = $('composerItemHint');
  const text = ($('actionInput')?.value || '').trim();
  const assistId = selectedAssistTarget();
  const assistName = assistId ? (app.state?.players?.[assistId]?.name || '') : '';

  const lastSt = lastUnreadyStatus(app.state, app.myPlayerId);
  if (hint) {
    const short = !assistId && text.length > 0 && text.length < 18 && !selectedActionStyle() && !/["“”]/.test(text);
    hint.classList.toggle('composer-hint-nudge', lastSt.isLast || short || Boolean(assistId));
    if (lastSt.isLast) {
      hint.textContent = `⏳ Ekip seni bekliyor (${lastSt.readyCount}/${lastSt.activeCount} hazır) — hazırsan hamleni kilitle!`;
    } else if (assistId === ASSIST_TEAM) {
      hint.textContent = `🤝 Takıma destek veriyorsun: GM zar isteyince ${ASSIST_RANGE_M} m içindeki ilk arkadaşın zarına +2 gider.`;
    } else if (assistId && assistName) {
      hint.textContent = `🤝 ${assistName} kişisine destek veriyorsun: bu tur ilk zarına +2 (en çok ${ASSIST_RANGE_M} m uzaktan).`;
    } else if (short) {
      hint.textContent = '💡 Nasıl ve neden yaptığını yaz, bir tarz seç ya da 💬 Replik ile karakterine söz söylet: GM çok daha iyi yazar.';
    } else if (app.role === 'solo') {
      hint.textContent = '🧪 Tek Başına Önizleme: Üstteki çiplere tıkla veya kendi hamleni yazıp "Hazır"a bas.';
    } else {
      hint.textContent = 'Herkes "Hazır" dediğinde tur otomatik olarak Antigravity GM\'e iletilir.';
    }
  }

  // v4.48: yazıda krokideki bir yer geçiyor ama jeton uzaktaysa tek tıkla yürüt
  renderWalkHint(text);

  if (itemHint) {
    const me = app.state?.players?.[app.myPlayerId];
    const canSuggest = Boolean(
      app.state?.phase === 'playing'
      && me
      && me.alive !== false
      && (me.hp ?? 1) > 0
      && !me.ready
      && !me.pendingUse
    );
    const mentioned = canSuggest ? detectMentionedUsableItem(text, me.inventory) : null;
    if (!mentioned) {
      itemHint.classList.add('hidden');
      itemHint.innerHTML = '';
    } else {
      const rule = itemRule(mentioned);
      const id = escapeHtml(mentioned.id);
      const myId = escapeHtml(me.id);
      const anyTarget = rule?.target === 'any';
      itemHint.classList.remove('hidden');
      itemHint.innerHTML = `
        <span class="composer-item-hint-text">🎒 <strong>${escapeHtml(mentioned.name)}</strong> envanterinde (${mentioned.uses} kullanım) — mekanik etki için sıraya al:</span>
        <span class="composer-item-hint-btns">
          <button type="button" class="btn-xs btn-cyan" data-quick-use-item="${id}" data-quick-use-target="${myId}">${anyTarget ? '🩹 Kendime Kullan' : '⚡ Kullan'}</button>
          ${anyTarget ? `<button type="button" class="btn-xs btn-ghost" data-quick-use-pick="${id}">👥 Hedef Seç</button>` : ''}
        </span>
      `;
    }
  }
}

// ================= KAMP ETKİNLİĞİ (v4.72) =================
/** Seçili kamp etkinliği: { kind, target } ya da null (kamp yoksa hep null). */
export function selectedCampActivity() {
  if (!app.state?.camp) return null;
  const [kind, target = ''] = String($('campActivitySelect')?.value || '').split('|');
  return CAMP_ACTIVITIES[kind] ? { kind, target } : null;
}

function campDefaultText({ kind, target }) {
  return {
    dinlen: 'Kampta dinleniyorum.',
    sohbet: `${target} ile baş başa konuşuyorum.`,
    sorgula: `Sorgu için ${target} ile görüşmek istiyorum.`,
    tamir: 'Teçhizatı elden geçiriyorum.',
    antrenman: `${target} üzerine çalışıyorum.`,
    ikili: `${target} ile biraz vakit geçiriyorum.`
  }[kind] || '';
}

export function renderCampSelect(disabled = false, isReady = false) {
  const wrap = $('campPickerWrap');
  const sel = $('campActivitySelect');
  if (!wrap || !sel) return;
  const camp = app.state?.camp;
  wrap.classList.toggle('hidden', !camp);
  if (!camp) { sel.value = ''; return; }
  const prev = sel.value;
  const npcs = campChatTargets(app.state);
  const captives = campInterrogationTargets(app.state);
  const mates = Object.values(app.state.players || {}).filter((p) => p && p.id !== app.myPlayerId && p.alive !== false);
  const opt = (value, label) => `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`;
  const A = CAMP_ACTIVITIES;
  sel.innerHTML = opt('', 'Bu tur etkinlik seç')
    + opt('dinlen', `${A.dinlen.icon} ${A.dinlen.label} (${A.dinlen.desc})`)
    + (npcs.length ? `<optgroup label="${A.sohbet.icon} Sohbet">${npcs.map((n) => opt(`sohbet|${n.name}`, n.name)).join('')}</optgroup>` : '')
    + (captives.length ? `<optgroup label="${A.sorgula.icon} Sorgula">${captives.map((n) => opt(`sorgula|${n.name}`, n.name)).join('')}</optgroup>` : '')
    + opt('tamir', `${A.tamir.icon} ${A.tamir.label}`)
    + `<optgroup label="${A.antrenman.icon} Antrenman (sonraki zara +1)">${STAT_KEYS.map((k) => opt(`antrenman|${STAT_LABELS[k]}`, STAT_LABELS[k])).join('')}</optgroup>`
    + (mates.length ? `<optgroup label="${A.ikili.icon} İkili sahne">${mates.map((p) => opt(`ikili|${p.name}`, p.name)).join('')}</optgroup>` : '');
  sel.value = [...sel.options].some((o) => o.value === prev) ? prev : '';
  sel.disabled = disabled || isReady;
  sel.classList.toggle('is-active', Boolean(sel.value));
}

// Feed'deki hamle kaydında tarz/destek etiketini rozet, repliği ayrı satır olarak göster
export function formatActionHtml(rawText) {
  const text = String(rawText ?? '');
  const styleMatch = text.match(/\[Tarz:\s*([^\]\n]{1,24})\]/u);
  const assistMatch = text.match(/\[🤝\s*Destek:\s*([^\]\n]{1,64})\]/u);
  const speechMatch = text.match(/💬\s*["“]([^"”\n]{1,200})["”]/u);
  const campMatch = text.match(/\[Kamp:\s*([^\]\n]{1,64})\]/u);
  const main = stripCampTag(text)
    .replace(/\s*\[Tarz:\s*[^\]\n]{1,24}\]/u, '')
    .replace(/\s*\[🤝\s*Destek:\s*[^\]\n]{1,64}\]/u, '')
    .replace(/\n?💬\s*["“][^"”\n]{1,200}["”]/u, '')
    .trim();
  const style = styleMatch ? styleMatch[1].trim().toLocaleLowerCase('tr') : '';
  const assist = assistMatch ? assistMatch[1].trim() : '';
  return `${linkifyNpcNames(main)}${style ? `<span class="action-style-badge">${escapeHtml(ACTION_STYLE_LABELS[style] || style)}</span>` : ''}`
    + `${assist ? `<span class="action-assist-badge">🤝 Destek: ${escapeHtml(assist)}</span>` : ''}`
    + `${campMatch ? `<span class="action-assist-badge">⛺ ${escapeHtml(campMatch[1].trim())}</span>` : ''}`
    + `${speechMatch ? `<span class="action-speech">💬 “${escapeHtml(speechMatch[1].trim())}”</span>` : ''}`;
}

export function renderAssistSelect(disabled = false, isReady = false) {
  const wrap = $('assistPickerWrap');
  const sel = $('assistTargetSelect');
  if (!wrap || !sel) return;
  const me = app.state?.players?.[app.myPlayerId];
  const teammates = Object.values(app.state?.players || {}).filter((p) => p && p.id !== app.myPlayerId && p.alive !== false);
  wrap.classList.toggle('hidden', teammates.length === 0);
  if (teammates.length === 0) {
    sel.value = '';
    sel.classList.remove('is-active');
    return;
  }
  const prevVal = isReady
    ? (cleanAssistTarget(me?.assistTarget, app.myPlayerId, app.state?.players) || '')
    : (cleanAssistTarget(sel.value || me?.assistTarget, app.myPlayerId, app.state?.players) || '');
  // v4.65: "Takım" (kime gerekirse) + kişiler uzaklıklarıyla; ~10 m'den uzaktaki arkadaş seçilemez
  const reach = new Map(teammates.map((p) => [p.id, assistReach(app.state, app.myPlayerId, p.id)]));
  sel.innerHTML = `<option value="">Yok</option><option value="${ASSIST_TEAM}" title="Kime gerekirse: GM zar isteyince yakındaki ilk arkadaşın zarına +2">👥 Takım</option>`
    + teammates.map((p) => {
      const r = reach.get(p.id);
      const dist = r.distM == null ? '' : ` · ${r.distM} m${r.inRange ? '' : ' (uzak)'}`;
      return `<option value="${escapeHtml(p.id)}"${r.inRange ? '' : ' disabled'}>${escapeHtml(p.name)}${dist}</option>`;
    }).join('');
  const keep = prevVal === ASSIST_TEAM || teammates.some((p) => p.id === prevVal && (isReady || reach.get(p.id).inRange));
  sel.value = keep ? prevVal : '';
  sel.disabled = disabled || isReady;
  sel.classList.toggle('is-active', Boolean(sel.value));
}

export function renderComposer() {
  const me = app.state.players?.[app.myPlayerId];
  const isDead = me?.alive === false;
  const deadBanner = $('deadBanner');
  deadBanner.classList.toggle('hidden', !isDead);
  $('aliveComposerWrap').classList.toggle('hidden', isDead);

  const campStatus = $('campStatusLabel');
  const statusParent = isDead ? deadBanner.firstElementChild : $('campPickerWrap');
  if (campStatus && statusParent) {
    if (campStatus.parentElement !== statusParent) statusParent.append(campStatus);
    const camp = app.state.camp;
    const text = camp && app.state.phase !== 'lobby' ? `${camp.label || 'Kamp'} · Tehlike sayaçları durdu` : '';
    campStatus.classList.toggle('hidden', !text);
    if (campStatus.textContent !== text) campStatus.textContent = text;
  }
  if (isDead) {
    renderComposerMapTarget();
    return;
  }

  const closed = Boolean(app.state.sessionClosed);
  const disabled = closed || app.state.phase === 'gm_thinking' || app.state.phase === 'awaiting_roll';
  const isReady = Boolean(me?.ready);
  // v4.55: bölüm kapandıysa yazı kutusu kilitli ve bunu söylüyor; açılınca eski ipucu geri gelir
  const input = $('actionInput');
  if (input) {
    if (input.dataset.basePlaceholder === undefined) input.dataset.basePlaceholder = input.placeholder || '';
    input.placeholder = closed
      ? '🏁 Bölüm kapandı. Yazdıkların saklanıyor; Host yeni oturumu başlatınca kaldığın yerden devam edersin.'
      : input.dataset.basePlaceholder;
  }

  $('actionInput').disabled = disabled || isReady;
  document.querySelectorAll('#styleChips .quick-chip').forEach((chip) => { chip.disabled = disabled || isReady; });
  const soloBar = $('soloQuickChips');
  if (soloBar) {
    soloBar.classList.toggle('hidden', app.role !== 'solo');
    soloBar.querySelectorAll('.quick-chip').forEach((chip) => { chip.disabled = disabled || isReady; });
  }
  renderAssistSelect(disabled, isReady);
  renderCampSelect(disabled, isReady);
  carryComposerDraftAtClose();
  // v4.62: bölüm kapalıyken yazı kutusuna dokunulmaz; taslak yeni oturum açılınca geri gelir
  if (!closed && !isReady && me && !me.draftAction && app.state.phase === 'playing' && $('actionInput').dataset.lastTurn !== String(app.state.turnNumber)) {
    // New turn (or a fresh page): restore this turn's saved draft if there is one, otherwise start clean
    const saved = loadComposerDraft(app.state.turnNumber ?? 0);
    $('actionInput').value = draftText(saved);
    setActionStyle(saved?.style || '');
    setAssistTarget(saved?.assistTarget || '');
    rememberMapActionTarget(saved?.mapTargetId);
    $('actionInput').dataset.lastTurn = String(app.state.turnNumber);
    if (saved?.carried) {
      saveComposerDraft(); // bu turun taslağı olur; bir sonraki turda yeniden gelmez
      showToast('📝 Geçen oturumda yazdığın hamle geri geldi; istersen düzenleyip Hazır de.');
    } else if (saved) showToast('📝 Yarım kalan hamlen geri yüklendi.');
  }
  // v4.55: geçen oturumun son hamlesi (Bitir'e basıldığında yazılmıştı) yeni oturumda geri gelir
  const carried = carriedDraftFor(app.state, app.myPlayerId, { inputValue: $('actionInput').value, appliedKey: app.carriedDraftKey || '' });
  if (carried) {
    app.carriedDraftKey = `${app.state.turnNumber ?? 0}:${carried}`;
    $('actionInput').value = carried;
    showToast('📝 Geçen oturumda yazdığın hamle geri geldi; istersen düzenleyip Hazır de.');
  }
  updateComposerNudge();
  renderComposerMapTarget();

  const lastSt = lastUnreadyStatus(app.state, app.myPlayerId);
  const btn = $('btnToggleReady');
  btn.disabled = disabled;
  if (isReady) {
    btn.textContent = '↺ Hazırı Geri Al';
    btn.className = 'btn-danger';
  } else {
    btn.textContent = lastSt.isLast ? '⏳ Hazır / Kilitle' : '✓ Hazır / Kilitle';
    btn.className = lastSt.isLast ? 'btn-primary is-last-unready' : 'btn-primary';
  }
  if (lastSt.isLast) {
    const key = `${app.state.turnNumber ?? 0}:${lastSt.activeCount}`;
    if (app.lastUnreadyAlertKey !== key) {
      app.lastUnreadyAlertKey = key;
      audio.playReadyNudge();
    }
  } else {
    app.lastUnreadyAlertKey = '';
  }

  $('btnForceSubmitTurn').classList.toggle('hidden', app.role !== 'host' || app.state.phase !== 'playing' || closed);
}
