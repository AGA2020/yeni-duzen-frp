// Görsel roman okuyucu, NPC pencereleri, biyografi cilası
// (docs/app.js'ten bölündü; ortak durum: state.js › app, DOM yardımcıları: dom.js)
import { findSyncedVnPageIndex, formatCompactRollPill, formatNarrationRate, paginateStoryEntries, resolveActiveSpeakerInfo } from './audio.js';
import { formatActionHtml } from './composer.js';
import { $, escapeHtml } from './dom.js';
import { bridgeUrl } from './host.js';
import { npcBackgroundNotes, npcMoodInfo, npcProfileInfo, npcSeenInfo } from './items.js';
import { isAudioPlayable, resolveMediaUrl, safeSend } from './p2p-media.js';
import { KNOWN_TACTICAL_PORTRAITS } from './tactical-svg.js';
import { app, audio } from './state.js';

// ================= VISUAL NOVEL READER, NPC POPUPS & BIO POLISH =================
export const NPC_GENERIC_TITLES = new Set(['komutan', 'subay', 'chairman', 'asayiş', 'doktor', 'sürücü', 'lider', 'memur', 'ajan', 'teğmen', 'yüzbaşı', 'başkan']);

export function normalizeTr(str) {
  return String(str || '').toLocaleLowerCase('tr-TR');
}

export function getNpcLookupTokens() {
  const npcs = app.state?.codex?.npcs || [];
  const entries = [];
  for (const npc of npcs) {
    if (!npc?.id || !npc?.name) continue;
    const full = npc.name.trim();
    const tokens = new Set([full]);
    const words = full.split(/[\s()"'—–-]+/).filter(Boolean);
    for (const w of words) {
      if (w.length >= 4 && !NPC_GENERIC_TITLES.has(normalizeTr(w))) {
        tokens.add(w);
      }
    }
    for (const tok of tokens) {
      entries.push({ token: tok, npc });
    }
  }
  entries.sort((a, b) => b.token.length - a.token.length);
  return entries;
}

/** v4.61: Kaydın NPC'si — köprü kodeks kimliği bağladıysa (`npcId`) o, yoksa etiketteki addan. */
export function findCodexNpcForEntry(entry) {
  if (entry?.npcId) {
    const byId = (app.state?.codex?.npcs || []).find((n) => n?.id === entry.npcId);
    if (byId) return byId;
  }
  return findCodexNpcBySpeaker(entry?.speaker);
}

export function findCodexNpcBySpeaker(speaker) {
  const sp = normalizeTr(speaker);
  if (!sp) return null;
  for (const { token, npc } of getNpcLookupTokens()) {
    if (sp.includes(normalizeTr(token))) return npc;
  }
  return null;
}

export function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function linkifyNpcNames(rawText) {
  const text = String(rawText ?? '');
  const tokens = getNpcLookupTokens();
  if (!text || tokens.length === 0) return escapeHtml(text);

  const byNorm = new Map();
  const patterns = [];
  for (const { token, npc } of tokens) {
    const key = normalizeTr(token);
    if (!byNorm.has(key)) {
      byNorm.set(key, npc);
      patterns.push(escapeRegex(token));
    }
  }
  if (!patterns.length) return escapeHtml(text);

  const re = new RegExp(`(?<![\\p{L}\\p{N}_])(${patterns.join('|')})(?![\\p{L}\\p{N}_])`, 'giu');
  let out = '';
  let lastIdx = 0;
  for (const m of text.matchAll(re)) {
    const start = m.index;
    const matched = m[0];
    const npc = byNorm.get(normalizeTr(matched));
    out += escapeHtml(text.slice(lastIdx, start));
    if (npc) {
      out += `<button type="button" class="npc-link" data-npc-id="${escapeHtml(npc.id)}" title="${escapeHtml(npc.name)} dosyasını aç">${escapeHtml(matched)}</button>`;
    } else {
      out += escapeHtml(matched);
    }
    lastIdx = start + matched.length;
  }
  out += escapeHtml(text.slice(lastIdx));
  return out;
}

export function renderNpcFactsHtml(npc) {
  const facts = Array.isArray(npc?.facts) ? npc.facts : [];
  const unknownSlots = Math.max(0, Math.min(6, Number(npc?.unknownSlots || 0)));
  const background = npcBackgroundNotes(npc);
  if (facts.length === 0 && unknownSlots === 0 && !background.length) return '';
  const curTurn = app.state?.turnNumber || 0;

  const factsHtml = facts.map((f) => {
    const isFresh = !f.public && curTurn > 0 && Number(f.turn || 0) === curTurn;
    const tagHtml = f.public
      ? '<span class="npc-fact-tag pub">🌐 BİLİNEN</span>'
      : isFresh
        ? `<span class="npc-fact-tag fresh">🆕 YENİ · T#${f.turn}</span>`
        : `<span class="npc-fact-tag unlocked">🔓 KEŞFEDİLDİ${f.turn ? ` · T#${f.turn}` : ''}</span>`;
    return `
      <div class="npc-fact-item ${f.public ? 'is-public' : 'is-unlocked'} ${isFresh ? 'is-fresh' : ''}">
        <div class="npc-fact-head">
          ${f.label ? `<strong>${escapeHtml(f.label)}</strong>` : '<strong>Geçmiş Kaydı</strong>'}
          ${tagHtml}
        </div>
        <div class="npc-fact-text">${escapeHtml(f.text || '')}</div>
      </div>
    `;
  }).join('');
  const backgroundHtml = background.map(({ label, text }) => `
    <div class="npc-fact-item">
      <div class="npc-fact-head"><strong>${escapeHtml(label)}</strong></div>
      <div class="npc-fact-text">${escapeHtml(text)}</div>
    </div>
  `).join('');

  const redactedHtml = Array.from({ length: unknownSlots }, () => `
    <div class="npc-fact-redacted" title="Bu kişi hakkında oyunda henüz öğrenilmemiş geçmiş detayları bulunuyor.">
      <span>🔒</span>
      <span class="redacted-bar" aria-hidden="true">████████████</span>
      <span class="mono">Henüz öğrenilmedi</span>
    </div>
  `).join('');

  return `
    <div class="npc-dossier-section">
      <div class="mono npc-dossier-label">GEÇMİŞ &amp; İSTİHBARAT KAYITLARI</div>
      ${factsHtml}
      ${backgroundHtml}
      ${redactedHtml}
    </div>
  `;
}

export function renderNpcModal() {
  const modal = $('npcModal');
  if (!modal || modal.classList.contains('hidden')) return;
  const npc = (app.state?.codex?.npcs || []).find((n) => n.id === modal.dataset.npcId);
  if (!npc) {
    closeNpcModal();
    return;
  }
  const body = $('npcModalBody');
  const titleEl = $('npcModalTitle');
  if (!body) return;
  if (titleEl) titleEl.textContent = `👤 ${npc.name}`;
  const portraitUrl = npc.portrait ? resolveMediaUrl(npc.portrait) : '';
  const { held, escaped, status, cooperation, trust: trustInfo, currentNotes } = npcProfileInfo(npc);
  const seen = npcSeenInfo(npc, app.state?.turnNumber || 0);
  const trustPipsHtml = Number.isInteger(trustInfo?.level)
    ? `<span class="npc-trust-pips" title="${escapeHtml(trustInfo.tip)}">${[-2, -1, 0, 1, 2].map((lvl) => `<i class="tp ${lvl <= trustInfo.level ? `on cls-${trustInfo.cls || 'mid'}` : ''}"></i>`).join('')}</span>`
    : '';
  body.innerHTML = `
    <div class="npc-modal-hero">
      ${portraitUrl ? `<img class="npc-modal-portrait" src="${escapeHtml(portraitUrl)}" alt="${escapeHtml(npc.name)}" />` : ''}
      <div style="flex:1; min-width:0;">
        <div style="font-size:1.05rem; font-weight:700; color:var(--text);">${escapeHtml(npc.name)}</div>
        <div class="mono" style="font-size:0.74rem; color:var(--cyan); margin:4px 0 8px;">${escapeHtml(npc.role || 'Bilinmeyen Rol')}</div>
        <div style="display:flex; flex-wrap:wrap; align-items:center; gap:6px;">
          ${held ? '<span class="badge amber">TUTSAK</span>' : ''}
          ${escaped ? '<span class="badge amber">KAÇTI</span>' : ''}
          ${status ? `<span class="badge">${escapeHtml(status)}</span>` : ''}
          ${cooperation ? `<span class="badge ${cooperation.cls}">İŞBİRLİĞİ · ${cooperation.label}</span>` : ''}
          ${trustInfo ? `<span class="badge ${trustInfo.cls}" title="${escapeHtml(trustInfo.tip)}">GÜVEN · ${trustInfo.label}</span>${trustPipsHtml}` : ''}
        </div>
      </div>
    </div>
    ${seen ? `<div class="npc-seen${seen.stale ? ' stale' : ''}" title="${escapeHtml(seen.tip)}">${escapeHtml(seen.text)}</div>` : ''}
    ${currentNotes ? `<div class="npc-modal-notes">${escapeHtml(currentNotes)}</div>` : ''}
    ${renderNpcFactsHtml(npc)}
    ${npc.broadcastVideo ? `<div style="margin-top:12px;"><button type="button" class="btn-amber btn-sm" data-play-video="${escapeHtml(npc.broadcastVideo)}">📺 Propaganda Yayınını İzle</button></div>` : ''}
  `;
}

export function openNpcModal(npcId) {
  const modal = $('npcModal');
  if (!modal || !(app.state?.codex?.npcs || []).some((npc) => npc.id === npcId)) return;
  modal.dataset.npcId = npcId;
  modal.classList.remove('hidden');
  renderNpcModal();
}

export function closeNpcModal() {
  $('npcModal')?.classList.add('hidden');
}

export function openLogModal() {
  const modal = $('logModal');
  if (!modal) return;
  modal.classList.remove('hidden');
  renderFeed();
  const list = $('feedList');
  if (list) list.scrollTop = list.scrollHeight;
}

export function closeLogModal() {
  $('logModal')?.classList.add('hidden');
}

export function getStoryEntries(state = app.state) {
  const feed = state?.feed || [];
  const story = feed.filter((e) => e && (e.type === 'narration' || e.type === 'npc' || e.type === 'broadcast'));
  return paginateStoryEntries(story.length ? story : feed, 250);
}

export function stepVn(delta) {
  const entries = getStoryEntries();
  if (!entries.length) return;
  const cur = app.vnIndex < 0 ? entries.length - 1 : app.vnIndex;
  const next = Math.max(0, Math.min(entries.length - 1, cur + delta));
  if (delta < 0 && audio.narrationId) {
    app.vnManualBrowse = true;
  } else if (next >= entries.length - 1) {
    app.vnManualBrowse = false;
  }
  if (next !== app.vnIndex) {
    app.vnIndex = next;
    renderVnDialogue();
  }
}

export function jumpVnLatest() {
  const entries = getStoryEntries();
  if (!entries.length) return;
  app.vnManualBrowse = false;
  app.vnIndex = entries.length - 1;
  renderVnDialogue();
}

export function findSeekSecForPage(anchorEntry, pageEntry) {
  if (!anchorEntry || !pageEntry) return 0;
  const targetId = pageEntry.parentId || pageEntry.id;
  const cues = Array.isArray(anchorEntry.audioCues) ? anchorEntry.audioCues : null;
  if (!cues || !cues.length) return 0;
  const cue = cues.find((c) => c.entryId === targetId);
  if (!cue) return 0;
  const base = Math.max(0, Number(cue.startSec) || 0);
  if ((pageEntry.pageCount || 1) > 1 && Number(pageEntry.startFrac) > 0) {
    const dur = Math.max(0, (Number(cue.endSec) || base) - base);
    return Math.round((base + dur * pageEntry.startFrac) * 100) / 100;
  }
  return base;
}

export function buildAudioButtonHtml(entry, seekSec = 0) {
  if (!entry?.audioUrl) return '';
  const playing = audio.narrationId === entry.id;
  const playable = isAudioPlayable(entry.audioUrl);
  const loading = !playable && (app.requestedMedia.has(entry.audioUrl) || app.incomingChunks.has(entry.audioUrl));
  const idleLabel = entry.audioFilter === 'radio' ? '📻 Telsiz' : entry.audioFilter === 'broadcast' ? '📢 Yayın' : '▶ Dinle';
  const seekAttr = seekSec > 0.1 ? ` data-seek-sec="${seekSec.toFixed(2)}"` : '';
  return playable
    ? `<button type="button" class="feed-audio-btn${playing ? ' playing' : ''}" data-play-audio="${escapeHtml(entry.id)}"${seekAttr} title="Sesli anlatımı oynat / durdur">${playing ? '⏹ Durdur' : idleLabel}</button>`
    : loading
      ? `<button type="button" class="feed-audio-btn" disabled title="Ses indiriliyor...">⏳ İndiriliyor...</button>`
      : `<button type="button" class="feed-audio-btn" data-play-audio="${escapeHtml(entry.id)}"${seekAttr} title="Hosttan sesi indir ve dinle">📥 Dinle</button>`;
}

export function findTurnAudioEntry(entry) {
  if (!entry) return null;
  if (entry.audioUrl) return entry;
  const feed = app.state?.feed || [];
  const targetId = entry.parentId || entry.id;
  const idx = feed.findIndex((e) => e && e.id === targetId);
  if (idx >= 0) {
    // Walk backwards within the same GM reply block (stops at turn boundary or non-story player/roll break)
    for (let i = idx; i >= 0; i--) {
      const cur = feed[i];
      if (!cur || cur.turn !== entry.turn) break;
      if (cur.audioUrl) return cur;
      if (i < idx && (cur.type === 'action' || cur.type === 'roll')) break;
    }
  }
  const sameTurn = feed.filter((e) => e.turn === entry.turn && e.audioUrl);
  return sameTurn.length ? sameTurn[sameTurn.length - 1] : null;
}

export function syncVnToNarrationProgress(anchorId, currentSec, durationSec = 0) {
  if (!anchorId || app.vnManualBrowse || !app.state) return;
  const anchor = (app.state.feed || []).find((e) => e && e.id === anchorId);
  if (!anchor) return;
  const pages = getStoryEntries();
  const targetIdx = findSyncedVnPageIndex(pages, anchor, currentSec, durationSec);
  if (targetIdx >= 0 && targetIdx !== app.vnIndex) {
    app.vnIndex = targetIdx;
    renderVnDialogue();
  }
}

export function renderSpeakingBanner(currentEntry = null) {
  const banner = $('stageSpeakerBanner');
  if (!banner) return;
  const info = resolveActiveSpeakerInfo(app.state, audio.narrationId, currentEntry, KNOWN_TACTICAL_PORTRAITS);
  // v4.95: metin kutusu açık ve okunan turu gösteriyorsa konuşan zaten orada (portre, ad, ses çubuğu);
  // başlıktaki ikinci şerit hem tekrar hem sahne adını örtüyordu. Kutu küçültülünce ya da eski tura bakılırken görünür.
  const vnBox = $('vnDialogueBox');
  const vnShowsSpeaker = Boolean(vnBox && !app.vnCollapsed && vnBox.classList.contains('is-speaking') && vnBox.getClientRects().length);
  if (!info || vnShowsSpeaker) {
    banner.classList.add('hidden');
    banner.innerHTML = '';
    return;
  }
  const filterPrefix = info.filter === 'radio' ? '📻 TELSİZ · ' : info.filter === 'broadcast' ? '📢 YAYIN · ' : '';
  const moodInfo = npcMoodInfo(info.mood);
  const moodPart = moodInfo ? `${moodInfo.icon} ${moodInfo.label} · ` : '';
  const roleWord = info.kind === 'recap' ? 'ÖZET' : 'KONUŞUYOR';
  const rateChip = audio.narrationRate && audio.narrationRate !== 1
    ? `<span class="sp-rate mono">${escapeHtml(formatNarrationRate(audio.narrationRate))}</span>`
    : '';
  const extraChip = info.extraSpeakers > 0
    ? `<span class="sp-extra mono">+${info.extraSpeakers}</span>`
    : '';
  const portraitHtml = info.portrait
    ? `<img class="sp-avatar" src="${escapeHtml(resolveMediaUrl(info.portrait))}" alt="${escapeHtml(info.speaker)}" />`
    : `<span class="sp-avatar sp-avatar-icon">${info.kind === 'broadcast' ? '📢' : info.kind === 'recap' ? '📜' : '🎙️'}</span>`;
  const inner = `
    ${portraitHtml}
    <div class="sp-meta">
      <div class="sp-name">${escapeHtml(info.speaker)}${extraChip}</div>
      <div class="sp-status mono">${filterPrefix}${moodPart}${roleWord}</div>
    </div>
    <span class="sp-eq" aria-hidden="true"><i></i><i></i><i></i></span>
    ${rateChip}
  `;
  banner.className = `stage-speaker-banner kind-${info.kind}${moodInfo ? ` mood-${moodInfo.cls}` : ''}${info.npcId ? ' clickable' : ''}`;
  banner.dataset.npcId = info.npcId || '';
  banner.title = info.npcId ? `${info.speaker} dosyasını aç` : `${info.speaker} konuşuyor`;
  banner.innerHTML = inner;
}

export function renderVnDialogue() {
  const box = $('vnDialogueBox');
  if (!box || !app.state) return;
  const entries = getStoryEntries();
  if (!entries.length) {
    $('vnSpeaker').textContent = 'SAHNE';
    $('vnText').textContent = 'Operasyon kaydı bekleniyor...';
    $('vnCounter').textContent = '0/0';
    return;
  }

  const idx = app.vnIndex < 0 ? entries.length - 1 : Math.max(0, Math.min(entries.length - 1, app.vnIndex));
  app.vnIndex = idx;
  const entry = entries[idx];
  const remaining = entries.length - 1 - idx;
  const pageId = `${entry.id ?? idx}:${entry.pageIndex}`;
  const readingPosition = box.dataset.pageId === pageId ? box.scrollTop : 0;

  const audioAnchor = findTurnAudioEntry(entry);
  const isTurnSpeaking = Boolean(audio.narrationId && audioAnchor && audioAnchor.id === audio.narrationId);
  const moodInfo = npcMoodInfo(entry.mood);
  const moodClass = moodInfo ? ` mood-${moodInfo.cls}` : '';
  const collapsedClass = app.vnCollapsed ? ' is-collapsed' : '';
  box.className = `vn-dialogue-box type-${entry.type || 'narration'}${isTurnSpeaking ? ' is-speaking' : ''}${moodClass}${collapsedClass}`;
  const colBtn = $('btnToggleVnCollapse');
  if (colBtn) {
    colBtn.textContent = app.vnCollapsed ? '▸' : '▾';
    colBtn.title = app.vnCollapsed ? 'Metin kutusunu aç' : 'Metin kutusunu küçült (sahne görselini tam gör)';
  }

  // Portrait: prefer entry.portrait, else matched codex NPC portrait
  const matchedNpc = findCodexNpcForEntry(entry);
  const rawPortrait = entry.portrait || (entry.type !== 'narration' ? matchedNpc?.portrait : '');
  const portraitEl = $('vnPortrait');
  if (portraitEl) {
    if (rawPortrait) {
      // v4.55: GM'in yazdığı yol bozuksa kodeksteki portreye düş (bkz. events.js › portre hata dinleyicisi)
      const npcFallback = matchedNpc?.portrait && matchedNpc.portrait !== rawPortrait ? resolveMediaUrl(matchedNpc.portrait) : '';
      if (npcFallback) portraitEl.dataset.fallback = npcFallback;
      else delete portraitEl.dataset.fallback;
      portraitEl.src = resolveMediaUrl(rawPortrait);
      portraitEl.className = `vn-portrait${isTurnSpeaking ? ' is-speaking' : ''}${moodClass}`;
      portraitEl.dataset.npcId = matchedNpc?.id || '';
      portraitEl.style.cursor = matchedNpc ? 'pointer' : '';
    } else {
      portraitEl.className = 'vn-portrait hidden';
      portraitEl.removeAttribute('src');
      delete portraitEl.dataset.npcId;
    }
  }

  const speakerEl = $('vnSpeaker');
  if (speakerEl) {
    const spLabel = entry.speaker || 'GM';
    const moodPill = moodInfo ? ` <span class="vn-mood-pill mood-${moodInfo.cls}">${moodInfo.icon} ${moodInfo.label}</span>` : '';
    const eqMini = isTurnSpeaking ? ' <span class="sp-eq sp-eq-mini" aria-hidden="true"><i></i><i></i><i></i></span>' : '';
    speakerEl.innerHTML = (matchedNpc
      ? `<button type="button" class="npc-link npc-link-speaker" data-npc-id="${escapeHtml(matchedNpc.id)}" title="${escapeHtml(matchedNpc.name)} dosyasını aç">${escapeHtml(spLabel)}</button>`
      : escapeHtml(spLabel)) + moodPill + eqMini;
  }

  const turnTag = $('vnTurnTag');
  if (turnTag) {
    turnTag.textContent = typeof entry.turn === 'number' && entry.turn > 0 ? `TUR #${entry.turn}` : '';
  }

  const audioSlot = $('vnAudioSlot');
  if (audioSlot) {
    const seekSec = audioAnchor ? findSeekSecForPage(audioAnchor, entry) : 0;
    audioSlot.innerHTML = audioAnchor ? buildAudioButtonHtml(audioAnchor, seekSec) : '';
  }
  renderSpeakingBanner(entry);

  $('vnCounter').textContent = `${idx + 1}/${entries.length}`;
  $('btnVnPrev').disabled = idx <= 0;
  $('btnVnNext').disabled = remaining <= 0;
  $('btnVnLatest')?.classList.toggle('hidden', remaining <= 1);

  const textEl = $('vnText');
  const textHtml = linkifyNpcNames(entry.text || '');
  if (textEl.innerHTML !== textHtml) textEl.innerHTML = textHtml;

  const hintEl = $('vnClickHint');
  if (hintEl) {
    hintEl.classList.toggle('hidden', remaining <= 0);
    if (remaining > 0) {
      hintEl.textContent = remaining === 1 ? 'Devam için tıkla ▸' : `Devam için tıkla ▸ (+${remaining})`;
    }
  }

  // Slim multiplayer summary strip: show latest dice/action/system events from current turn
  const stripEl = $('vnRecentStrip');
  if (stripEl) {
    const curTurn = app.state.turnNumber || 0;
    const recentMeta = (app.state.feed || [])
      .filter((e) => (e.type === 'roll' || e.type === 'action' || e.type === 'system') && (e.turn || 0) >= curTurn)
      .slice(-3);
    stripEl.tabIndex = recentMeta.length ? 0 : -1;
    const stripHtml = recentMeta.map((m) => {
      if (m.type === 'roll') {
        const pill = formatCompactRollPill(m);
        return `<span class="vn-recent-pill type-roll ${pill.cls}" title="${escapeHtml(pill.title)}">${escapeHtml(pill.text)}</span>`;
      }
      const icon = m.type === 'action' ? '▸' : '⚙';
      const body = m.type === 'action'
        ? String(m.text || '').replace(/\s*\[Tarz:[^\]\n]*\]/u, '').replace(/\s*\n?💬\s*/u, ' 💬 ')
        : (m.text || '');
      const brief = `${m.speaker ? `${m.speaker}: ` : ''}${body}`;
      return `<span class="vn-recent-pill type-${escapeHtml(m.type)}" title="${escapeHtml(brief)}">${icon} ${escapeHtml(brief.length > 64 ? brief.slice(0, 62) + '…' : brief)}</span>`;
    }).join('');
    if (stripEl.innerHTML !== stripHtml) stripEl.innerHTML = stripHtml;
  }

  box.dataset.pageId = pageId;
  box.scrollTop = readingPosition;

  const logBtn = $('btnOpenLog');
  if (logBtn) {
    const total = (app.state.feed || []).length;
    logBtn.textContent = total > 0 ? `📜 Log (${total})` : '📜 Log';
  }
}

export async function hostPolishBio(draft) {
  if (app.bridgeAvailable) {
    try {
      const res = await fetch(bridgeUrl('/api/polish-bio'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft)
      });
      return await res.json();
    } catch (err) {
      return { ok: false, error: 'Köprüye ulaşılamadı: ' + err.message };
    }
  }
  // Offline / solo preview fallback
  const raw = String(draft?.bio || '').trim().replace(/[.!?]+$/, '');
  const rawMotive = String(draft?.motive || '').trim().replace(/[.!?]+$/, '');
  if (!raw && !rawMotive) return { ok: false, error: 'Önce Hikâye veya Amaç kutusuna en az birkaç kelime yaz.' };
  const name = String(draft?.name || '').trim() || 'Bu direnişçi';
  const bioOut = raw
    ? `${raw}. ${name}, Sektör 04'ün yağmurlu ara sokaklarında ve Solberg'in dev propaganda ekranlarının gölgesinde boyun eğmeyi reddedip direnişe katıldı.`
    : `${name}, Sektör 04'ün yağmurlu ara sokaklarında Asayiş devriyelerinden sıyrılıp yeraltı direnişine katıldı: ${rawMotive}.`;
  const motiveOut = rawMotive
    ? `${rawMotive} — Solberg düzeninin gölgesinde bundan vazgeçmeyecek.`
    : `Sektör 04'te işgale boyun eğmeyi reddedip direnişin saflarında hayatta kalmak.`;
  return {
    ok: true,
    bio: bioOut,
    motive: motiveOut,
    source: 'offline'
  };
}

export function requestBioPolish(draft) {
  if (app.role === 'host' || app.role === 'solo' || !app.role) {
    return hostPolishBio(draft);
  }
  if (!app.hostConn?.open) {
    return Promise.resolve({ ok: false, error: 'Host bağlantısı yok.' });
  }
  const requestId = `bp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      app.pendingBioPolish.delete(requestId);
      resolve({ ok: false, error: 'Host yanıt vermedi, tekrar dene.' });
    }, 15000);
    app.pendingBioPolish.set(requestId, (msg) => {
      clearTimeout(timer);
      resolve(msg);
    });
    safeSend(app.hostConn, { type: 'polish_bio_request', requestId, draft });
  });
}

export function renderFeed() {
  const feed = app.state.feed || [];
  const phaseLabels = {
    lobby: 'LOBİ',
    playing: 'OYUNCU TURU',
    awaiting_roll: '🎲 ZAR BEKLENİYOR',
    gm_thinking: '📡 GM İŞLİYOR...'
  };
  const badge = $('feedPhaseBadge');
  if (badge) {
    badge.textContent = phaseLabels[app.state.phase] || 'AKTİF';
    badge.className = `badge phase-pill ${
      app.state.phase === 'gm_thinking' ? 'cyan is-thinking'
        : app.state.phase === 'awaiting_roll' ? 'amber'
          : 'cyan'
    }`;
  }

  renderVnDialogue();

  const container = $('feedList');
  if (!container) return;
  const shouldScroll = container.scrollHeight - container.scrollTop - container.clientHeight < 90;

  let lastTurn = null;
  container.innerHTML = feed.map((e) => {
    const matchedNpc = findCodexNpcForEntry(e);
    const portraitUrl = e.portrait ? resolveMediaUrl(e.portrait) : '';
    const turnSep = (typeof e.turn === 'number' && e.turn > 0 && e.turn !== lastTurn)
      ? `<div class="feed-turn-sep">TUR #${e.turn}</div>`
      : '';
    if (typeof e.turn === 'number' && e.turn > 0) lastTurn = e.turn;
    const audioBtnHtml = buildAudioButtonHtml(e);
    const moodInfo = npcMoodInfo(e.mood);
    const moodHtml = moodInfo ? `<span class="vn-mood-pill mood-${moodInfo.cls}">${moodInfo.icon} ${moodInfo.label}</span>` : '';
    const speakerHtml = matchedNpc
      ? `<button type="button" class="npc-link npc-link-speaker" data-npc-id="${escapeHtml(matchedNpc.id)}">${escapeHtml(e.speaker || 'GM')}</button>`
      : escapeHtml(e.speaker || 'GM');
    return `
      ${turnSep}
      <div class="feed-entry type-${escapeHtml(e.type || 'narration')}">
        <div class="feed-head">
          ${portraitUrl ? `<img class="feed-portrait" src="${escapeHtml(portraitUrl)}"${matchedNpc?.portrait && matchedNpc.portrait !== e.portrait ? ` data-fallback="${escapeHtml(resolveMediaUrl(matchedNpc.portrait))}"` : ''} alt="" />` : ''}
          <span class="feed-speaker">${speakerHtml}</span>
          ${moodHtml}
          ${audioBtnHtml}
          ${typeof e.turn === 'number' && e.turn > 0 ? `<span class="mono" style="font-size:0.65rem; color:var(--text-muted); margin-left:auto;">T#${e.turn}</span>` : ''}
        </div>
        <div style="white-space:pre-line;">${e.type === 'action' ? formatActionHtml(e.text) : linkifyNpcNames(e.text)}</div>
      </div>
    `;
  }).join('');

  const newestId = feed.length ? feed[feed.length - 1].id : null;
  if (shouldScroll || newestId !== app.lastFeedId) {
    container.scrollTop = container.scrollHeight;
    app.lastFeedId = newestId;
  }
}
