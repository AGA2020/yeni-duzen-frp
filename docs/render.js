// Ekran geçişleri & ana çizimler
// (docs/app.js'ten bölündü; ortak durum: state.js › app, DOM yardımcıları: dom.js)
import { assistBonusFor } from './assist.js';
import { COVER_EFFECT, COVER_LABEL, coverRollMod, stressPenalty, stressTierInfo } from './character.js';
import { DEFENSE_REACTIONS, FIRE_MODES } from './combat-rolls.js';
import { renderComposer } from './composer.js';
import { $, computeStats, escapeHtml, showToast } from './dom.js';
import { ARCHETYPES, ARCH_BIO_HINTS, GENERATIONS, MAX_FREE_POINTS, PORTRAIT_PRESETS, STATS_META, TEMPERAMENTS, portraitForArchetype } from './game-data.js';
import { broadcastStateToPeers } from './host.js';
import { ARCHETYPE_PASSIVES, ARCHETYPE_PROFICIENCIES, DIFFICULTY_TIERS, OUTCOME_LABELS, PERKS_BY_ID, ROLL_TAGS, STAT_MAX_LOBBY, STAT_MIN_LOBBY, WEAPON_PROFICIENCIES, WILLPOWER_MAX, archetypePassiveOf, archetypeRollEffects, assignLoadoutSlots, bleedOutTurnsOf, describeRule, formatMod, giveTargetOptions, hasPerk, isLegacyStats, isProficientWithWeapon, isUsable, itemRule, maxStressOf, playerHudAtmosphere, rollAdvantage, statModOf, statModifier, statScoreOf, tierForDc, weaponTierOf, willpowerOf, willpowerTierInfo } from './items.js';
import { resolveMediaUrl, safeSend } from './p2p-media.js';
import { renderCodex, renderMap, renderWhispers } from './panels.js';
import { hostDecideRoll, hostResolveRoll } from './promotion.js';
import { SCENE_CONDITIONS, conditionRollMod } from './conditions.js';
import { renderFeed, renderNpcModal } from './reader.js';
import { nextTabForInitiative, resumedIntroMode, shouldCueTurnSent, willpowerPortraitTrace } from './client-rules.js';
import { renderClosingBanner } from './credits.js';
import { renderMediaQuotaBanner } from './host-tools.js';
import { applyIncomingState, requestStateSync, sendToHost, syncChapterThreeOpening } from './session.js';
import { canStartChapterThree } from './principles.js';
import { gatheringLaunchSummary } from './host-rules.js';
import { soloAfterRoll } from './solo-gm.js';
import { renderStashModal, renderTeammateModal } from './squad.js';
import { app, audio } from './state.js';
import { maybeShowTransition, renderDepartureBanner } from './departure-ui.js';
import { renderLiveSceneBand } from './live-scene.js';
import { trainBonusFor } from './camp.js';

// ================= SCREEN SWITCHING =================
export function enterRoomUI() {
  $('entryScreen').classList.add('hidden');
  try { $('entryBgVideo')?.pause(); } catch { /* ignore */ }
  if (app.state && app.state.phase !== 'lobby' && !app.gathering?.active) {
    showGameScreen();
  } else {
    showLobbyScreen();
  }
  renderAll();
}

export function showLobbyScreen() {
  audio.stopNarration();
  $('entryScreen').classList.add('hidden');
  $('gameScreen').classList.add('hidden');
  $('lobbyScreen').classList.remove('hidden');
}

export function showGameScreen() {
  $('entryScreen').classList.add('hidden');
  $('lobbyScreen').classList.add('hidden');
  $('gameScreen').classList.remove('hidden');
}

// ================= RENDERERS =================
export function renderAll() {
  if (!app.state) return;
  cueTurnSent();
  renderClosingBanner();
  renderMediaQuotaBanner();
  renderLobby();
  renderHudTop();
  renderSquadAndSheet();
  renderStage();
  renderInitiative();
  renderClocks();
  renderRollBanner();
  renderDepartureBanner();
  renderLiveSceneBand();
  maybeShowTransition();
  renderFeed();
  renderComposer();
  renderWhispers();
  renderMap();
  renderCodex();
  renderNpcModal();
  renderTeammateModal();
  renderStashModal();
  syncChapterThreeOpening();
}

/** v4.60: herkes hazır olup tur GM'e gidince "📡 GM'e iletildi" — tur başına bir kez, ses ayarına bağlı. */
function cueTurnSent() {
  const phase = app.state?.phase;
  if (shouldCueTurnSent(app.cuePrevPhase, app.state, app.cuedTurn)) {
    app.cuedTurn = Number(app.state.turnNumber) || 0;
    audio.playTurnSent?.();
    const el = $('turnSentFlash');
    if (el) {
      el.classList.remove('hidden', 'is-on');
      void el.offsetWidth;
      el.classList.add('is-on');
      clearTimeout(cueTurnSent._t);
      cueTurnSent._t = setTimeout(() => el.classList.add('hidden'), 2400);
    }
  }
  app.cuePrevPhase = phase;
}

export function renderLobby() {
  const isGathering = Boolean(app.gathering?.active && app.state?.phase !== 'lobby');
  $('lobbyRoomBadge').textContent = `ODA: ${app.roomCode}`;
  $('btnEnterGameView').classList.toggle('hidden', isGathering || (app.state.phase === 'lobby' && app.role !== 'solo'));
  if ($('btnLeaveRoomLobby')) {
    $('btnLeaveRoomLobby').textContent = app.role === 'host' ? '🚪 Odayı Kapat' : app.role === 'client' ? '🚪 Odadan Ayrıl' : '🚪 Çık';
  }
  if ($('btnLeaveRoomHud')) {
    $('btnLeaveRoomHud').title = app.role === 'host' ? 'Odayı Kapat' : 'Odadan Ayrıl';
  }

  // Form inputs
  if ($('charFirstName') && document.activeElement !== $('charFirstName')) $('charFirstName').value = app.draft.firstName || '';
  if ($('charLastName') && document.activeElement !== $('charLastName')) $('charLastName').value = app.draft.lastName || '';
  if ($('charCallsign') && document.activeElement !== $('charCallsign')) $('charCallsign').value = app.draft.callsign || '';
  if (document.activeElement !== $('charAge')) $('charAge').value = app.draft.age;
  $('charGender').value = app.draft.gender;
  if (document.activeElement !== $('charBio')) $('charBio').value = app.draft.bio;
  if ($('charMotive') && document.activeElement !== $('charMotive')) $('charMotive').value = app.draft.motive || '';
  if ($('charPrinciple') && document.activeElement !== $('charPrinciple')) $('charPrinciple').value = app.draft.principles?.[0] || '';

  const curArch = ARCHETYPES.find((a) => a.id === app.draft.archetype) || ARCHETYPES[0];
  if ($('charBio')) {
    $('charBio').placeholder = ARCH_BIO_HINTS[curArch.id] || 'Sınıfınla bağlantılı kısa geçmişin...';
  }
  if ($('charBioArchHint')) {
    $('charBioArchHint').textContent = `(${curArch.label} ile bağlantılı)`;
  }

  const isLocked = app.draft.locked;
  const reviewingProfiles = Boolean(app.state.profileReview?.pending || app.startingProfileReview);
  $('charLockBadge').textContent = isLocked ? 'KİLİTLENDİ ✓' : 'DÜZENLENİYOR';
  $('charLockBadge').className = isLocked ? 'badge green' : 'badge amber';
  $('btnLockChar').classList.toggle('hidden', isLocked);
  $('btnLockChar').disabled = reviewingProfiles;
  // A living character's build is frozen once the campaign starts (only the GM can change it)
  const meNow = app.state.players?.[app.myPlayerId];
  const buildEditable = app.state.phase === 'lobby' || app.respawning || !meNow || meNow.alive === false;
  $('btnUnlockChar').classList.toggle('hidden', !isLocked || !buildEditable || reviewingProfiles);
  $('btnRandomizeChar').disabled = isLocked;
  $('lobbyScreen')?.querySelectorAll('.btn-rand-mini').forEach((b) => { b.disabled = isLocked; });
  if ($('charFirstName')) $('charFirstName').disabled = isLocked;
  if ($('charLastName')) $('charLastName').disabled = isLocked;
  if ($('charCallsign')) $('charCallsign').disabled = isLocked;
  $('charAge').disabled = isLocked;
  $('charGender').disabled = isLocked;
  $('charBio').disabled = isLocked;
  if ($('charMotive')) $('charMotive').disabled = isLocked;
  if ($('charPrinciple')) $('charPrinciple').disabled = isLocked;
  const feedback = $('profileReviewFeedback');
  const corrections = app.state.profileReview?.corrections?.find((entry) => entry.playerId === app.myPlayerId)?.issues || [];
  const fieldLabels = { name: 'Karakter adı', bio: 'Hikâye', motive: 'Direnişe katılma amacı', principles: 'Karakter ilkesi' };
  feedback.classList.toggle('hidden', !corrections.length);
  feedback.innerHTML = corrections.map(({ field, reason }) => `<p><strong>${fieldLabels[field]}</strong> · ${escapeHtml(reason)}</p>`).join('');
  renderSavedProfilesModal();

  if ($('temperamentChips')) {
    $('temperamentChips').innerHTML = TEMPERAMENTS.map((t) => `
      <button type="button" class="temp-chip ${app.draft.temperament === t.label ? 'selected' : ''}" data-temp="${escapeHtml(t.label)}" ${isLocked ? 'disabled' : ''}>
        ${t.icon} ${escapeHtml(t.label)}
      </button>
    `).join('');
  }

  // Portrait picker
  const activePortrait = app.draft.portrait || portraitForArchetype(app.draft.archetype);
  $('charPortraitPreview').src = resolveMediaUrl(activePortrait);
  $('portraitStrip').innerHTML = PORTRAIT_PRESETS.map((pt) => `
    <button type="button" class="portrait-opt ${activePortrait === pt.url ? 'selected' : ''}" data-portrait="${pt.url}" title="${escapeHtml(pt.label)}" ${isLocked ? 'disabled' : ''}>
      <img src="${pt.url}" alt="${escapeHtml(pt.label)}" />
    </button>
  `).join('');

  // Generation cards
  $('genCards').innerHTML = GENERATIONS.map((g) => `
    <div class="choice-card ${app.draft.generation === g.id ? 'selected' : ''}" data-gen="${g.id}">
      <div class="c-title">${escapeHtml(g.label)}</div>
      <div class="c-sub">${escapeHtml(g.desc)}</div>
      <div class="c-bonus">${escapeHtml(g.bonusText)}</div>
    </div>
  `).join('');

  // Archetype cards — show live teammate selections (locked OR still browsing) so the squad avoids accidental duplicates
  const otherPicksByArch = {};
  for (const p of Object.values(app.state?.players || {})) {
    if (!p || p.id === app.myPlayerId || !p.archetypeId) continue;
    (otherPicksByArch[p.archetypeId] ||= []).push(p);
  }
  $('archCards').innerHTML = ARCHETYPES.map((a) => {
    const profKeys = ARCHETYPE_PROFICIENCIES[a.id] || [];
    const profText = profKeys.length
      ? `Basit + ${profKeys.map((k) => WEAPON_PROFICIENCIES[k] || k).join(', ')}`
      : 'Yalnızca Basit Silahlar';
    const passive = ARCHETYPE_PASSIVES[a.id] || null;
    const pickers = otherPicksByArch[a.id] || [];
    const pickedHtml = pickers.length
      ? `<div class="c-picked-by">${pickers.map((p) => {
        const shortN = String(p.name || 'Oyuncu').trim().split(/\s+/)[0].slice(0, 14);
        const cls = p.locked ? 'is-locked' : 'is-browsing';
        const icon = p.locked ? '🔒' : '👥';
        const tip = p.locked ? `${p.name} bu sınıfı kilitledi` : `${p.name} şu an bu sınıfa bakıyor`;
        return `<span class="c-pick-pill ${cls}" title="${escapeHtml(tip)}">${icon} ${escapeHtml(shortN)}</span>`;
      }).join('')}</div>`
      : '';
    return `
    <div class="choice-card ${app.draft.archetype === a.id ? 'selected' : ''}" data-arch="${a.id}">
      <div class="c-title-row">
        <div class="c-title">${escapeHtml(a.label)}</div>
        ${pickedHtml}
      </div>
      <div class="c-sub">${escapeHtml(a.desc)}</div>
      ${passive ? `<div class="c-passive">✦ ${passive.icon} <strong>${escapeHtml(passive.name)}:</strong> ${escapeHtml(passive.desc)}</div>` : ''}
      <div class="c-bonus">${escapeHtml(a.gearText)}</div>
      ${a.hqWeaponText ? `<div class="c-hq">🏛️ HQ Cephaneliği: ${escapeHtml(a.hqWeaponText)}</div>` : ''}
      <div class="c-prof">🎖️ Yeterlilik: ${escapeHtml(profText)}</div>
    </div>
  `;
  }).join('');

  // Stats builder (v4.0: 0–20 D&D scale, 10 neutral, mod = floor((score-10)/2))
  const spent = Object.values(app.draft.alloc).reduce((acc, v) => acc + v, 0);
  const left = MAX_FREE_POINTS - spent;
  $('statPointsLeft').textContent = `KALAN PUAN: ${left}`;
  const computed = computeStats(app.draft.generation, app.draft.alloc);
  const selectedArch = ARCHETYPES.find((a) => a.id === app.draft.archetype) || ARCHETYPES[0];
  const primarySet = new Set(selectedArch?.primaryStats || []);
  const btnRec = $('btnApplyRecommendedStats');
  if (btnRec) btnRec.disabled = isLocked;

  $('statsBuilder').innerHTML = STATS_META.map((s) => {
    const val = computed[s.key];
    const mod = statModifier(val);
    const isPrimary = primarySet.has(s.key);
    const isOdd = val % 2 !== 0;
    const modTip = isOdd ? `Tek sayı (${val}) — +1 eklersen mod ${formatMod(mod + 1)} olur` : `Zar modu ${formatMod(mod)}`;
    return `
      <div class="stat-box ${isPrimary ? 'is-primary' : ''}" title="${escapeHtml(s.title || '')}">
        <div class="s-label">${s.label}${isPrimary ? ' <span class="s-primary-tag" title="Seçili sınıfın ana statı">★ ANA</span>' : ''}</div>
        <div class="s-val">${val}</div>
        <div class="s-mod ${mod > 0 ? 'pos' : mod < 0 ? 'neg' : ''}" title="${escapeHtml(modTip)}">${formatMod(mod)}</div>
        <div class="stat-btns">
          <button data-stat-dec="${s.key}" ${isLocked || val <= STAT_MIN_LOBBY ? 'disabled' : ''}>−</button>
          <button data-stat-inc="${s.key}" ${isLocked || left <= 0 || val >= STAT_MAX_LOBBY ? 'disabled' : ''}>+</button>
        </div>
      </div>
    `;
  }).join('');

  const summaryEl = $('lobbyStatSummary');
  if (summaryEl) {
    const previewMaxHp = Math.max(6, 10 + statModifier(computed.end) + (selectedArch?.hpBonus || 0));
    const previewPlayer = { stats: computed };
    const previewMaxStress = maxStressOf(previewPlayer);
    const previewBleed = bleedOutTurnsOf(previewPlayer);
    const hasOdd = STATS_META.some((s) => computed[s.key] % 2 !== 0);
    summaryEl.innerHTML = `
      <div class="lss-items mono">
        <span title="10 + DAYAN. modu + sınıf bonusu">❤️ HP: <strong>${previewMaxHp}</strong></span>
        <span title="DAYAN. 16+/18+/20'de 11/12/13 stres ve 3–4 tur can çekişme">😰 Maks Stres: <strong>${previewMaxStress}</strong> (${previewBleed}t)</span>
        <span title="Ateşli silahlar ve kaçınma (ÇEVİKLİK modu)">🔫 Ateşli: <strong>${formatMod(statModifier(computed.agi))}</strong></span>
        <span title="Yakın dövüş ve güç işleri (GÜÇ modu)">🥊 Yakın: <strong>${formatMod(statModifier(computed.str))}</strong></span>
        <span title="İkna, blöf ve pazarlık (KARİZMA modu)">💬 İkna: <strong>${formatMod(statModifier(computed.cha))}</strong></span>
        <span title="Çatışma inisiyatifi ve kırılma zarı (KONTROL modu)">⚡ İnisiyatif: <strong>${formatMod(statModifier(computed.ctrl))}</strong></span>
      </div>
      ${hasOdd && left === 0 ? '<div class="lss-tip mono">💡 Tek sayılı statlar mod artırmaz — çift sayılar eşiktir (12→+1, 14→+2, 16→+3, 18→+4).</div>' : ''}
    `;
  }

  // Connected roster
  const players = Object.values(app.state.players || {});
  const onlineSet = app.gathering?.onlineIds || new Set();
  const readySet = app.gathering?.readyIds || new Set();
  if (isGathering) {
    const living = players.filter((p) => p.alive !== false);
    const onlineCount = living.filter((p) => onlineSet.has(p.id)).length;
    const readyCount = living.filter((p) => readySet.has(p.id)).length;
    const needsClaim = app.role === 'client' && !app.state.players?.[app.myPlayerId];
    $('lobbyCountBadge').textContent = `${onlineCount}/${living.length} BAĞLI · ${readyCount}/${living.length} HAZIR`;
    $('lobbyRosterList').innerHTML = players.length === 0
      ? '<div class="mono" style="font-size:0.78rem; color:var(--text-dim);">Kayıtlı oyuncu yok.</div>'
      : players.map((p) => {
        const pUrl = resolveMediaUrl(p.portrait || portraitForArchetype(p.archetypeId));
        const isDead = p.alive === false;
        const isOnline = onlineSet.has(p.id);
        const isReady = isOnline && readySet.has(p.id);
        const cardCls = isDead ? 'offline' : (isReady ? 'locked' : (isOnline ? 'online' : 'offline'));
        const badgeHtml = isDead
          ? '<span class="badge red">💀 KIA</span>'
          : (isReady
            ? '<span class="badge green">HAZIR ✓</span>'
            : (isOnline
              ? '<span class="badge cyan">BAĞLANDI</span>'
              : '<span class="badge">⏳ BAĞLANMADI</span>'));
        const claimHtml = (needsClaim && !isOnline && !p.isHost && !isDead)
          ? `<button type="button" class="btn-amber btn-xs" data-claim-char="${escapeHtml(p.id)}" title="Bu kayıtlı karakteri kendi tarayıcına devral">🎭 Bu Benim</button>`
          : '';
        return `
        <div class="roster-card ${cardCls}">
          <div style="display:flex; align-items:center; gap:10px; min-width:0;">
            <img class="avatar-sm" src="${escapeHtml(pUrl)}" alt="" />
            <div style="min-width:0;">
              <div style="font-weight:700; font-size:0.88rem;">
                ${escapeHtml(p.name)} ${p.id === app.myPlayerId ? '<span class="badge cyan">SEN</span>' : ''}
              </div>
              <div style="font-size:0.74rem; color:var(--text-dim);">
                ${escapeHtml(p.archetype)} · ${escapeHtml(p.generation)} (${p.age}) · HP ${p.hp ?? p.maxHp}/${p.maxHp}${p.temperament ? ` · ${escapeHtml(p.temperament)}` : ''}
              </div>
            </div>
          </div>
          <div class="roster-card-actions">${claimHtml}${badgeHtml}</div>
        </div>
      `;
      }).join('');
  } else {
    const lockedCount = players.filter((p) => p.locked).length;
    $('lobbyCountBadge').textContent = `${lockedCount}/${players.length} KİLİTLİ`;
    $('lobbyRosterList').innerHTML = players.length === 0
      ? '<div class="mono" style="font-size:0.78rem; color:var(--text-dim);">Henüz bağlı oyuncu yok.</div>'
      : players.map((p) => {
        const pUrl = resolveMediaUrl(p.portrait || portraitForArchetype(p.archetypeId));
        return `
        <div class="roster-card ${p.locked ? 'locked' : ''}">
          <div style="display:flex; align-items:center; gap:10px; min-width:0;">
            <img class="avatar-sm" src="${escapeHtml(pUrl)}" alt="" />
            <div style="min-width:0;">
              <div style="font-weight:700; font-size:0.88rem;">
                ${escapeHtml(p.name)} ${p.id === app.myPlayerId ? '<span class="badge cyan">SEN</span>' : ''}
              </div>
              <div style="font-size:0.74rem; color:var(--text-dim);">
                ${escapeHtml(p.archetype)} · ${escapeHtml(p.generation)} (${p.age}) · HP ${p.maxHp}${p.temperament ? ` · ${escapeHtml(p.temperament)}` : ''}
              </div>
            </div>
          </div>
          <span class="badge ${p.locked ? 'green' : 'amber'}">${p.locked ? 'HAZIR ✓' : 'SEÇİYOR...'}</span>
        </div>
      `;
      }).join('');
  }

  // Right-side launch panel: new campaign vs resumed session gathering lobby
  $('lobbyNewCampaignBox')?.classList.toggle('hidden', isGathering);
  $('lobbyGatheringBox')?.classList.toggle('hidden', !isGathering);
  if (isGathering) {
    const turnNum = app.state.turnNumber || 0;
    if ($('lobbyGatheringTurnBadge')) $('lobbyGatheringTurnBadge').textContent = `TUR #${turnNum}`;
    const sumEl = $('lobbyGatheringSummary');
    if (sumEl) {
      const scTitle = app.state.scene?.title || 'Devam Eden Oturum';
      const recapShort = (app.state.recap?.summary || app.state.scene?.summary || '').trim();
      const preview = recapShort.length > 220 ? `${recapShort.slice(0, 217)}…` : recapShort;
      sumEl.innerHTML = `<strong>📍 ${escapeHtml(scTitle)}</strong>${preview ? `<span>${escapeHtml(preview)}</span>` : ''}`;
    }
    const needsClaim = app.role === 'client' && !meNow;
    $('lobbyClaimNotice')?.classList.toggle('hidden', !needsClaim);
    const readyBtn = $('btnGatheringReady');
    const canToggleReady = Boolean(meNow && meNow.alive !== false);
    if (readyBtn) {
      readyBtn.classList.toggle('hidden', !canToggleReady);
      const amReady = readySet.has(app.myPlayerId);
      readyBtn.textContent = amReady ? '✅ OTURUMA HAZIRSIN (Geri Al)' : '✋ OTURUMA HAZIRIM';
      readyBtn.classList.toggle('btn-primary', !amReady);
      readyBtn.classList.toggle('btn-ghost', amReady);
    }
    const isHost = app.role === 'host';
    $('lobbyGatheringHostActions')?.classList.toggle('hidden', !isHost);
    const preparingMap = Boolean(app.state.openingMapPending);
    $('lobbyOpeningMapStatus')?.classList.toggle('hidden', !preparingMap);
    $('lobbyGatheringWaitNote')?.classList.toggle('hidden', isHost || preparingMap);
    const chapterThree = canStartChapterThree(app.state);
    const launch = $('btnLaunchWithIntro');
    const { total, readyCount } = gatheringLaunchSummary(app.state.players, app.gathering);
    launch.disabled = Boolean(app.resumedLaunch) || (chapterThree && (!total || readyCount !== total));
    if (chapterThree) launch.textContent = 'Bölüm 3’ü Başlat';
    else if (resumedIntroMode(app.state) === 'intro_ch4') launch.textContent = '🎬 Bölüm 4 İntrosuyla Devam Et';
    else launch.textContent = '🎬 Özet İntroyu Başlat & Oyuna Devam Et';
    $('btnLaunchDirect').classList.toggle('hidden', chapterThree);
    $('btnLaunchDirect').disabled = Boolean(app.resumedLaunch);
  }

  // Host launch button (Tur 0)
  const canStart = app.role === 'host' || app.role === 'solo';
  const launchButton = $('btnStartCampaign');
  const profileStatus = $('profileReviewStatus');
  const needsLocks = app.role === 'host' && (!players.length || players.some((p) => !p.locked));
  launchButton.classList.toggle('hidden', !canStart);
  launchButton.disabled = reviewingProfiles || needsLocks;
  $('waitingHostNote').classList.toggle('hidden', canStart || reviewingProfiles);
  profileStatus.classList.toggle('hidden', !reviewingProfiles && !needsLocks);
  profileStatus.textContent = reviewingProfiles ? 'Neon karakter profillerini inceliyor…' : 'Operasyondan önce tüm oyuncular profillerini kilitlemeli.';
  $('btnSavesLobby')?.classList.toggle('hidden', !(app.role === 'host' && app.bridgeAvailable));
  $('btnDiagnosticsLobby')?.classList.toggle('hidden', app.role !== 'host');
}

export function renderSavedProfilesModal() {
  const profiles = Array.isArray(app.savedProfiles) ? app.savedProfiles : [];
  const topBtn = $('btnSavedProfilesLobby');
  if (topBtn) {
    topBtn.textContent = profiles.length > 0 ? `💾 Profiller (${profiles.length})` : '💾 Profiller';
  }
  const curNameEl = $('savedProfilesCurrentName');
  if (curNameEl) {
    const curArch = ARCHETYPES.find((a) => a.id === app.draft.archetype);
    const label = app.draft.name?.trim() || 'İsimsiz Taslak';
    curNameEl.textContent = `${label} · ${curArch?.label || app.draft.archetype}`;
  }
  const listEl = $('savedProfilesList');
  if (!listEl) return;
  const isLocked = Boolean(app.draft.locked);
  const curNameKey = String(app.draft.name || '').trim().toLocaleLowerCase('tr-TR');
  if (profiles.length === 0) {
    listEl.innerHTML = '<div class="saved-profiles-empty-box">Henüz kayıtlı profil yok. Lobide karakterini hazırlayıp yukarıdaki <strong>💾 Mevcut Karakteri Kaydet</strong> butonuna basabilirsin.</div>';
    return;
  }
  listEl.innerHTML = profiles.map((p) => {
    const arch = ARCHETYPES.find((a) => a.id === p.archetype);
    const gen = GENERATIONS.find((g) => g.id === p.generation);
    const isCurrent = curNameKey && p.name.toLocaleLowerCase('tr-TR') === curNameKey;
    const bioPreview = (p.bio || p.motive || '').trim();
    return `
      <div class="saved-profile-row ${isCurrent ? 'is-active' : ''}">
        <img class="saved-profile-row-avatar" src="${escapeHtml(resolveMediaUrl(p.portrait || portraitForArchetype(p.archetype)))}" alt="" />
        <div class="saved-profile-row-info">
          <div class="saved-profile-row-name">${escapeHtml(p.name)}${isCurrent ? ' <span class="badge amber">AKTİF</span>' : ''}</div>
          <div class="saved-profile-row-sub mono">${escapeHtml(arch?.label || p.archetype)} · ${escapeHtml(gen?.label || p.generation)} · ${p.age} yaş${p.temperament ? ` · ${escapeHtml(p.temperament)}` : ''}</div>
          ${bioPreview ? `<div class="saved-profile-row-bio">${escapeHtml(bioPreview)}</div>` : ''}
        </div>
        <div class="saved-profile-row-actions">
          <button type="button" class="btn-sm btn-primary" data-load-profile="${escapeHtml(p.id)}" ${isLocked ? 'disabled' : ''} title="${isLocked ? 'Yüklemek için önce karakter kilidini aç' : 'Bu profili forma yükle'}">📂 Yükle</button>
          <button type="button" class="btn-ghost btn-sm saved-profile-row-del" data-delete-profile="${escapeHtml(p.id)}" title="Kayıtlı profili sil" aria-label="${escapeHtml(p.name)} profilini sil">🗑️</button>
        </div>
      </div>
    `;
  }).join('');
}

export function renderHudTop() {
  const sec = app.state.sector || {};
  $('hudSectorName').textContent = sec.name || 'Sektör 04';
  $('hudSectorSub').textContent = `${sec.region || ''} · ${sec.timeOfDay || ''}`;
  $('hudTurnBadge').textContent = `TUR #${app.state.turnNumber || 0}`;
  $('btnHudRoomCopy').textContent = app.roomCode || '---';
  $('btnSavesHud')?.classList.toggle('hidden', !(app.role === 'host' && app.bridgeAvailable));
  $('btnDiagnosticsHud')?.classList.toggle('hidden', app.role !== 'host');

  const lvl = Math.max(1, Math.min(5, Number(sec.threatLevel || 1)));
  $('threatLabel').textContent = sec.threatLabel || 'GÖZETİM';
  const cls = lvl >= 4 ? 'on-high' : lvl >= 3 ? 'on-mid' : 'on-low';
  $('threatPips').innerHTML = [1, 2, 3, 4, 5]
    .map((n) => `<span class="threat-pip ${n <= lvl ? cls : ''}"></span>`)
    .join('');

  const tension = app.state.combat?.active ? 2 : (lvl >= 4 ? 1 : 0);
  audio.setTensionLevel(tension);
}

export function renderSquadAndSheet() {
  const players = Object.values(app.state.players || {});
  const alivePlayers = players.filter((p) => p.alive !== false);
  const activePlayers = alivePlayers.filter((p) => !p.afk);
  const afkCount = alivePlayers.length - activePlayers.length;
  const readyCount = activePlayers.filter((p) => p.ready).length;
  $('readyCounterBadge').textContent = `${readyCount}/${activePlayers.length} HAZIR${afkCount ? ` · ${afkCount} AFK` : ''}`;

  const coverMap = { open: 'Açıkta', half: 'Yarım siper', full: 'Tam siper' };
  const coverShort = { open: 'Açık', half: 'Yarım', full: 'Tam' };

  $('hudSquadList').innerHTML = players.map((p) => {
    const hpPct = Math.round(((p.hp ?? 10) / (p.maxHp || 12)) * 100);
    const hpCls = hpPct >= 65 ? 'fill-hp-high' : hpPct >= 35 ? 'fill-hp-mid' : 'fill-hp-low';
    const maxS = maxStressOf(p);
    const stPct = Math.min(100, Math.round(((p.stress ?? 0) / maxS) * 100));
    const stCls = (p.stress ?? 0) >= 8 ? 'fill-stress-high' : 'fill-stress';
    const tier = stressTierInfo(p.stress, p);
    const tierBadge = tier ? ` <span class="stress-tier ${tier.cls}" title="${escapeHtml(tier.tip)}">${tier.label}</span>` : '';
    const wp = willpowerOf(p);
    const wpPct = Math.round((wp / WILLPOWER_MAX) * 100);
    const wpInfo = willpowerTierInfo(wp);
    const wpCls = wp <= 4 ? 'fill-hp-low' : wp <= 6 ? 'fill-hp-mid' : 'fill-wp';
    const wpBadge = wp <= 6 ? ` <span class="stress-tier ${wpInfo.cls}" title="${escapeHtml(wpInfo.tip)}">${wpInfo.tier}</span>` : '';
    const effects = (p.statusEffects || []).map((e) => `<span class="badge red">${escapeHtml(e)}</span>`).join(' ');
    const pUrl = resolveMediaUrl(p.portrait || portraitForArchetype(p.archetypeId));
    const wpTrace = willpowerPortraitTrace(p);
    const afkBtn = (app.role === 'host' && p.alive !== false)
      ? `<button type="button" class="btn-afk-mini" data-toggle-afk="${escapeHtml(p.id)}" title="${p.afk ? 'Oyuncuyu tekrar aktif yap' : 'Masadan kalkan oyuncuyu AFK işaretle (hazır kilidini bekletmez)'}">${p.afk ? '▶ Dön' : '⏸ AFK'}</button>`
      : '';
    const inspectBtn = `<button type="button" class="btn-inspect-mini" data-inspect-player="${escapeHtml(p.id)}" title="Karakter detayını ve 5 slotluk teçhizatını incele">🎒</button>`;
    // "Yazıyor" portre köşesinde; siper, niyet, çanta ve AFK tek satırda.
    const isTyping = app.state.phase === 'playing' && !p.ready && !p.afk && p.alive !== false && app.typingActiveIds.has(p.id);
    const coverIcon = { open: '🏃', half: '🧱', full: '🛡️' }[p.cover] || '🏃';
    const icons = [
      `<span class="sm-icon cover-${escapeHtml(p.cover || 'open')}" title="${escapeHtml(`${coverMap[p.cover] || 'Açıkta'}${p.coverIntent ? ` → ${coverMap[p.coverIntent]}` : ''} · ${COVER_EFFECT[p.cover] || COVER_EFFECT.open}`)}">${coverIcon}<small>${coverShort[p.cover] || 'Açık'}${p.coverIntent ? `→${coverShort[p.coverIntent]}` : ''}</small></span>`,
      p.moveIntent ? `<span class="sm-icon" title="Krokide hareket oku: ${escapeHtml(p.moveIntent.label || `(${p.moveIntent.x}, ${p.moveIntent.y})`)}">🎯</span>` : '',
      p.assistTarget === 'team' ? '<span class="sm-icon" title="Bu tur takıma destek oluyor (GM zar isteyince yakındaki ilk arkadaşın zarına +2)">🤝</span>' : '',
      p.assistTarget && app.state.players?.[p.assistTarget] ? `<span class="sm-icon" title="Bu tur ${escapeHtml(app.state.players[p.assistTarget].name)} kişisine destek oluyor">🤝</span>` : '',
      p.pendingUse ? '<span class="sm-icon" title="Bu tur bir eşya kullanacak">🧪</span>' : '',
      p.pendingPromotion ? '<span class="sm-icon" title="Bölüm sonu terfisi hazır!">🎖️</span>' : ''
    ].filter(Boolean).join('');
    const statusChip = p.afk ? '<span class="badge amber sm-status">⏸ AFK</span>' : (p.ready ? '<span class="badge green sm-status">HAZIR ✓</span>' : '');
    return `
      <div class="squad-member ${p.id === app.myPlayerId ? 'is-me' : ''} ${p.hp <= 0 ? 'is-dying' : ''} ${p.afk ? 'is-afk' : ''}" data-squad-id="${escapeHtml(p.id)}">
        <div style="display:flex; gap:9px; align-items:flex-start;">
          <span class="avatar-squad-wrap">
            <img class="avatar-squad ${wpTrace.cls}" src="${escapeHtml(pUrl)}" alt=""${wpTrace.title ? ` title="${escapeHtml(wpTrace.title)}"` : ''} />
            ${isTyping ? '<span class="typing-bubble" title="Yazıyor…">✍️</span>' : ''}
          </span>
          <div style="flex:1; min-width:0;">
            <div class="sm-head">
              <span class="sm-name">${escapeHtml(p.name)}</span>
              ${statusChip}
            </div>
            <div class="sm-icons">
              ${icons}
              <span class="sm-icons-actions">${inspectBtn}${afkBtn}</span>
            </div>
            <div class="bars-row">
              <div title="Sağlık Puanı: ${p.hp}/${p.maxHp}">
                <div class="mini-bar-label"><span>HP</span><span>${p.hp}/${p.maxHp}</span></div>
                <div class="mini-bar"><div class="mini-bar-fill ${hpCls}" style="width:${hpPct}%"></div></div>
              </div>
              <div title="Stres: ${p.stress ?? 0}/${maxS}${tier ? ` · ${tier.tip}` : ''}">
                <div class="mini-bar-label"><span>STR</span><span>${p.stress ?? 0}/${maxS}</span></div>
                <div class="mini-bar"><div class="mini-bar-fill ${stCls}" style="width:${stPct}%"></div></div>
              </div>
              <div title="İrade: ${wp}/${WILLPOWER_MAX} · ${escapeHtml(wpInfo.tip)}">
                <div class="mini-bar-label"><span>İRD</span><span>${wp}/${WILLPOWER_MAX}</span></div>
                <div class="mini-bar"><div class="mini-bar-fill ${wpCls}" style="width:${wpPct}%"></div></div>
              </div>
            </div>
            ${(() => {
              const dying = p.alive === false ? '<span class="badge red">💀 ÖLDÜ (KIA)</span>' : p.hp <= 0 ? `<span class="badge red">⚠ CAN ÇEKİŞİYOR (${p.dyingTurns || bleedOutTurnsOf(p)} TUR)</span>` : '';
              const line = [dying, tierBadge, wpBadge, effects].filter(Boolean).join(' ');
              const tip = [dying ? (p.alive === false ? 'Öldü' : 'Can çekişiyor') : '', tier?.label, wp <= 6 ? wpInfo.tier : '', ...(p.statusEffects || [])].filter(Boolean).join(' · ');
              return `<div class="sm-effects" title="${escapeHtml(tip)}">${line}</div>`;
            })()}
          </div>
        </div>
      </div>
    `;
  }).join('');

  const me = app.state.players?.[app.myPlayerId];
  const vig = $('hudVignette');
  if (vig) vig.dataset.state = playerHudAtmosphere(me);
  if (!me) return;
  // Cover is read-only: updated dynamically by the GM/bridge based on player actions
  const myCover = me.cover || 'open';
  const coverBadgeCls = myCover === 'full' ? 'green' : myCover === 'half' ? 'cyan' : '';
  const sceneNote = app.state.scene?.coverNote ? `<span class="cover-scene">${escapeHtml(app.state.scene.coverNote)}</span>` : '';
  $('coverInfo').innerHTML = `
    <span style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
      <span>🛡️ SİPER DURUMU</span>
      <span class="badge ${coverBadgeCls}" title="${escapeHtml(COVER_EFFECT[myCover] || '')}">${COVER_LABEL[myCover]}</span>
    </span>
    ${sceneNote}
  `;

  const statsCollapsed = Boolean(app.statsCollapsed);
  $('myStatsRow')?.classList.toggle('hidden', statsCollapsed);
  const toggleStatsBtn = $('btnToggleStats');
  if (toggleStatsBtn) {
    toggleStatsBtn.textContent = statsCollapsed ? '📊 Stat ▸' : '📊 Stat ▾';
    toggleStatsBtn.setAttribute('aria-expanded', statsCollapsed ? 'false' : 'true');
  }
  $('myStatsRow').innerHTML = STATS_META.map((s) => {
    const score = statScoreOf(me, s.key);
    const mod = statModOf(me, s.key);
    return `<div class="my-stat-chip" title="${escapeHtml(s.title || '')} · Skor ${score} (${formatMod(mod)})"><span class="k">${s.label}</span><span class="v">${score} <small>(${formatMod(mod)})</small></span></div>`;
  }).join('');

  const perksRow = $('myPerksRow');
  if (perksRow) {
    const myPassive = archetypePassiveOf(me);
    const traits = [myPassive, ...(me.perks || []).map((id) => PERKS_BY_ID[id])].filter(Boolean);
    const traitIds = traits.map((trait) => trait.id).join(' ');
    perksRow.classList.toggle('hidden', traits.length === 0);
    if (perksRow.dataset.traits !== traitIds) {
      perksRow.innerHTML = traits.map((trait, index) => {
        const effectId = `perk-effect-${index}`;
        const name = escapeHtml(trait.name);
        const passiveClass = trait === myPassive ? ' is-class-passive' : '';
        return `<button type="button" class="perk-chip${passiveClass}" aria-label="${name}" aria-describedby="${effectId}">${trait.icon}</button>
          <span class="perk-tooltip" role="tooltip"><strong>${name}</strong><span id="${effectId}">${escapeHtml(trait.desc)}</span></span>`;
      }).join('');
      perksRow.dataset.traits = traitIds;
    }
  }

  const promoWrap = $('promoAlertWrap');
  if (promoWrap) {
    const hasPromo = Boolean(me.pendingPromotion && me.alive !== false);
    promoWrap.classList.toggle('hidden', !hasPromo);
    promoWrap.innerHTML = hasPromo
      ? `<button type="button" id="btnOpenPromotion" class="promo-cta-btn">🎖️ TERFİ HAZIR — +2 Stat &amp; Uzmanlık Seç</button>`
      : '';
  }

  const stash = app.state.stash || null;
  const stashAccessible = Boolean(stash?.accessible);
  const stashBtn = $('btnOpenStash');
  if (stashBtn) {
    stashBtn.classList.toggle('hidden', !stash);
    if (stash) {
      const count = Array.isArray(stash.items) ? stash.items.length : 0;
      stashBtn.textContent = `${stashAccessible ? '🚐' : '🔒'} Kasa (${count})`;
      stashBtn.classList.toggle('is-open', stashAccessible);
      stashBtn.classList.toggle('is-locked', !stashAccessible);
      stashBtn.title = stashAccessible
        ? `${stash.label || 'Ortak Kasa'} — Erişilebilir (tıkla, teçhizat değiştir)`
        : `${stash.label || 'Ortak Kasa'} — Uzakta (yalnızca görüntüleme)`;
    }
  }

  const canAct = me.alive !== false && (me.hp ?? 1) > 0;
  const canGive = canAct && app.state.phase === 'playing';
  const teammates = Object.values(app.state.players || {}).filter((p) => p.id !== me.id && p.alive !== false && (p.hp ?? 1) > 0);
  const pending = me.pendingUse || null;
  const nameOf = (id) => (id === me.id ? 'Kendim' : app.state.players?.[id]?.name || '?');
  const renderInvItemCard = (item, slotTag = '') => {
    let badge = '';
    const wTier = weaponTierOf(item);
    let tierBadge = '';
    if (wTier === 'expert') {
      const okProf = isProficientWithWeapon(me, item);
      tierBadge = okProf
        ? '<span class="badge cyan" title="Uzman silah — yeterliliğin var">★ UZMAN ✓</span>'
        : '<span class="badge red" title="Uzman silah — yeterliliğin yok! Kullanırken Dezavantaj (2d20↓) alırsın">⚠ UZMAN (YETERSİZ)</span>';
    } else if (wTier === 'simple') {
      tierBadge = '<span class="badge" title="Basit silah — herkes cezasız kullanabilir">BASİT</span>';
    }
    if (typeof item.ammo === 'number') {
      const low = item.ammo <= 4;
      badge = `<span class="badge ${low ? 'red' : 'amber'}">${item.ammo}${item.maxAmmo ? '/' + item.maxAmmo : ''} MERMİ</span>`;
    } else if (typeof item.uses === 'number') {
      badge = `<span class="badge cyan">${item.uses} KULLANIM</span>`;
    }
    const badgesHtml = [tierBadge, badge].filter(Boolean).join(' ');
    const rule = itemRule(item);
    const ruleText = describeRule(item);
    const id = escapeHtml(item.id);
    const usableNow = isUsable(item) && canAct;
    const giveableNow = canGive && teammates.length > 0 && pending?.itemId !== item.id;
    const droppableNow = canGive && item.type !== 'intel' && pending?.itemId !== item.id;
    const stashableNow = droppableNow && stashAccessible;
    let actionRow = '';

    if (usableNow && pending?.itemId === item.id) {
      actionRow = `<div class="inv-use queued">✓ Bu tur kullanılacak → <strong>${escapeHtml(nameOf(pending.targetId))}</strong>
        <button type="button" class="inv-use-btn" data-use-cancel="1">İptal</button></div>`;
    } else if (usableNow && app.usePickerFor === item.id) {
      const targets = rule.target === 'any'
        ? Object.values(app.state.players || {}).filter((p) => p.alive !== false && ((p.hp ?? 1) > 0 || rule.revive))
        : [me];
      actionRow = `<div class="inv-use">Hedef:
        ${targets.map((p) => `<button type="button" class="inv-use-btn target" data-use-item="${id}" data-use-target="${escapeHtml(p.id)}">${escapeHtml(nameOf(p.id))}${(p.hp ?? 1) <= 0 ? ' ⚠' : ''}</button>`).join('')}
        <button type="button" class="inv-use-btn ghost" data-use-close="1">Vazgeç</button></div>`;
    } else if (giveableNow && app.givePickerFor === item.id) {
      // v4.55: sığmayan alıcı gri ve gerekçeli; yanında ortak kasa seçeneği
      const options = giveTargetOptions(item, teammates);
      actionRow = `<div class="inv-use">Kime ver:
        ${options.map((o) => o.ok
          ? `<button type="button" class="inv-use-btn target" data-give-item="${id}" data-give-target="${escapeHtml(o.id)}">${escapeHtml(o.name)}</button>`
          : `<button type="button" class="inv-use-btn target" disabled title="${escapeHtml(o.reason)}">${escapeHtml(o.name)} <span class="inv-give-why">· ${escapeHtml(o.reason)}</span></button>`).join('')}
        ${stashableNow ? `<button type="button" class="inv-use-btn inv-stash-btn" data-stash-put="${id}" data-stash-name="${escapeHtml(item.name)}" title="Kimseye sığmıyorsa ortak kasaya koy; isteyen oradan alır">🚐 Ortak kasaya koy</button>` : ''}
        <button type="button" class="inv-use-btn ghost" data-give-close="1">Vazgeç</button></div>`;
    } else if (usableNow || giveableNow || droppableNow) {
      const useIcon = item.type === 'med' ? '🩹' : '⚡';
      actionRow = `<div class="inv-use">
        ${usableNow ? `<button type="button" class="inv-use-btn" data-use-open="${id}">${useIcon} Kullan</button>` : ''}
        ${giveableNow ? `<button type="button" class="inv-use-btn inv-give-btn" data-give-open="${id}" title="Bu eşyayı takım arkadaşına ver">🤝 Ver</button>` : ''}
        ${stashableNow
          ? `<button type="button" class="inv-use-btn inv-stash-btn" data-stash-put="${id}" data-stash-name="${escapeHtml(item.name)}" title="Eşyayı ortak kasaya koy (sonra geri alınabilir)">🚐 Kasaya</button>`
          : (droppableNow ? `<button type="button" class="inv-use-btn inv-drop-btn" data-drop-item="${id}" data-drop-name="${escapeHtml(item.name)}" title="Eşyayı bırak / üsse zulala (slot açar)">📦 Bırak</button>` : '')}
      </div>`;
    }
    return `
      <div class="inv-item" data-inv-name="${escapeHtml(item.name)}" data-inv-type="${escapeHtml(item.type || '')}" title="Aksiyona eklemek için tıkla">
        ${slotTag ? `<div class="inv-slot-tag">${slotTag}</div>` : ''}
        <div class="inv-head">
          <span>${escapeHtml(item.name)}</span>
          <div style="display:flex; gap:4px; align-items:center; flex-wrap:wrap;">${badgesHtml}</div>
        </div>
        ${item.desc ? `<div class="inv-desc">${escapeHtml(item.desc)}</div>` : ''}
        ${ruleText ? `<div class="inv-rule">⚙ ${escapeHtml(ruleText)}</div>` : ''}
        ${actionRow}
      </div>
    `;
  };

  const renderEmptySlot = (slotTag, hint) => `
    <div class="inv-slot-empty">
      <span class="inv-slot-tag">${slotTag}</span>
      <span class="inv-slot-hint">${escapeHtml(hint)}</span>
    </div>
  `;

  const slots = assignLoadoutSlots(me.inventory || []);
  const sections = [
    slots.primary ? renderInvItemCard(slots.primary, '1 · ANA SİLAH') : renderEmptySlot('1 · ANA SİLAH', 'Boş — Herhangi bir silah takılabilir'),
    slots.sidearm ? renderInvItemCard(slots.sidearm, '2 · YAN SİLAH') : renderEmptySlot('2 · YAN SİLAH', 'Boş — Tabanca veya küçük yakın dövüş'),
    ...slots.equipment.map((eq, i) => (
      eq ? renderInvItemCard(eq, `${i + 3} · EKİPMAN`) : renderEmptySlot(`${i + 3} · EKİPMAN`, 'Boş ekipman slotu')
    ))
  ];
  if (slots.armor.length) {
    sections.push(`<div class="inv-subhead">🛡️ GİYİLEN ZIRH</div>`, ...slots.armor.map((it) => renderInvItemCard(it)));
  }
  if (slots.intel.length) {
    sections.push(`<div class="inv-subhead">📄 BELGELER &amp; İSTİHBARAT</div>`, ...slots.intel.map((it) => renderInvItemCard(it)));
  }
  if (slots.overflow.length) {
    sections.push(`<div class="inv-subhead warn">⚠ FAZLA YÜK (SLOT DIŞI) — Ver veya ${stashAccessible ? '🚐 Kasaya koy' : '📦 Bırak'} ile yer aç</div>`, ...slots.overflow.map((it) => renderInvItemCard(it)));
  }
  $('myInventoryList').innerHTML = sections.join('');
}

export function triggerCritRollOverlay(crit) {
  if (!crit || (crit.natural !== 20 && crit.natural !== 1)) return;
  const el = $('critRollOverlay');
  if (el) {
    const isNat20 = crit.natural === 20;
    const who = escapeHtml(crit.playerName || 'Oyuncu');
    const stat = crit.statLabel ? ` · ${escapeHtml(crit.statLabel)}` : '';
    const reason = crit.reason ? `<div class="crit-roll-reason">${escapeHtml(crit.reason)}</div>` : '';
    el.className = `crit-roll-overlay ${isNat20 ? 'is-nat20' : 'is-nat1'}`;
    el.innerHTML = `
      <div class="crit-roll-card">
        <div class="crit-roll-badge mono">${isNat20 ? '🌟 DOĞAL 20! · KRİTİK BAŞARI' : '💀 DOĞAL 1! · KRİTİK HATA'}</div>
        <div class="crit-roll-who">${who}<span class="mono">${stat}</span></div>
        ${reason}
      </div>
    `;
    clearTimeout(app.critOverlayTimer);
    app.critOverlayTimer = setTimeout(() => {
      el.classList.add('is-fading');
      app.critOverlayTimer = setTimeout(() => {
        el.className = 'crit-roll-overlay hidden';
        el.innerHTML = '';
        app.critOverlayTimer = null;
      }, 320);
    }, 1800);
  }
  if (!(crit.playerId === app.myPlayerId && audio.enabled)) {
    audio.playCritBurst(crit.natural);
  }
}

// v4.59: ortam koşulları sahne başlığında; üstüne gelince zara etkileri
const CONDITION_KIND_LABELS = { shoot: 'Ateş', stealth: 'Gizlilik', fine: 'İnce iş', athletics: 'Koşu/Tırmanma', defense: 'Savunma' };
function renderStageConditions(conditions) {
  const el = $('stageConditions');
  if (!el) return;
  const list = (Array.isArray(conditions) ? conditions : []).map((k) => SCENE_CONDITIONS[k]).filter(Boolean);
  el.classList.toggle('hidden', !list.length);
  el.textContent = list.map((c) => `${c.icon} ${c.label}`).join(' · ');
  const effects = list.map((c) => `${c.label}: ${Object.entries(CONDITION_KIND_LABELS)
    .filter(([k]) => c[k]).map(([k, name]) => `${name} ${c[k] > 0 ? '+' : '−'}${Math.abs(c[k])}`).join(', ')}`);
  el.title = list.length ? [...effects, 'Zarlara otomatik eklenir (toplam en çok ±3).'].join('\n') : '';
}

export function renderStage() {
  const sc = app.state.scene || {};
  $('stageTitle').textContent = sc.title || 'Sektör 04';
  $('stageSubtitle').textContent = sc.subtitle || '';
  $('stageCard').className = `stage-card vn-stage atmo-${sc.atmosphere || 'rain'}`;
  $('stageMediaPending')?.classList.toggle('hidden', !sc.mediaPending);
  $('sceneThumbPending')?.classList.toggle('hidden', !sc.mediaPending);
  renderStageConditions(sc.conditions);

  const resolved = resolveMediaUrl(sc.mediaUrl || 'assets/scene_opening_convoy.jpg');
  const isVideo = sc.mediaType === 'video' || /\.(mp4|webm)(\?|$)/i.test(resolved);

  if (isVideo) {
    $('stageImage').classList.add('hidden');
    $('stageVideo').classList.remove('hidden');
    $('btnStageMute').classList.remove('hidden');
    $('btnStagePlayPause').classList.remove('hidden');
    if (app.lastMediaUrl !== resolved) {
      $('stageVideo').src = resolved;
      audio.applyVideoVolumes();
      $('stageVideo').play().catch(() => {});
      $('btnStagePlayPause').textContent = '⏸️';
      app.lastMediaUrl = resolved;
    }
  } else {
    $('stageVideo').classList.add('hidden');
    $('btnStageMute').classList.add('hidden');
    $('btnStagePlayPause').classList.add('hidden');
    try { $('stageVideo').pause(); } catch { /* ignore */ }
    $('stageImage').classList.remove('hidden');
    if (app.lastMediaUrl !== resolved) {
      $('stageImage').style.opacity = '0.2';
      $('stageImage').src = resolved;
      $('stageImage').onload = () => { $('stageImage').style.opacity = '1'; };
      app.lastMediaUrl = resolved;
    }
  }
}

// Segmented pie for a progress/danger clock
export function clockSvg(clock) {
  const n = clock.segments;
  const r = 20;
  const c = 22;
  const wedges = [];
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2 - Math.PI / 2;
    const a1 = ((i + 1) / n) * Math.PI * 2 - Math.PI / 2;
    const x0 = c + r * Math.cos(a0);
    const y0 = c + r * Math.sin(a0);
    const x1 = c + r * Math.cos(a1);
    const y1 = c + r * Math.sin(a1);
    const large = a1 - a0 > Math.PI ? 1 : 0;
    wedges.push(`<path class="clock-seg ${i < clock.filled ? 'on' : ''}" d="M${c},${c} L${x0.toFixed(2)},${y0.toFixed(2)} A${r},${r} 0 ${large} 1 ${x1.toFixed(2)},${y1.toFixed(2)} Z" />`);
  }
  return `<svg class="clock-pie" viewBox="0 0 44 44" aria-hidden="true">${wedges.join('')}</svg>`;
}

export function renderInitiative() {
  const strip = $('initiativeStrip');
  if (!strip) return;
  const combat = app.state?.combat;
  const order = combat?.active && Array.isArray(combat.order) ? combat.order : [];
  const hasInitiative = order.length > 0;
  strip.classList.toggle('hidden', !hasInitiative);
  const tabBtn = document.querySelector('.tab-btn[data-tab="initiative"]');
  tabBtn?.classList.toggle('hidden', !hasInitiative);
  document.querySelector('.tabs-bar')?.classList.toggle('has-initiative', hasInitiative);

  const plan = nextTabForInitiative({
    hasInitiative,
    wasActive: app.initiativeActive,
    activeTab: app.activeTab,
    savedTab: app.tabBeforeInitiative,
    hasUnits: Boolean(app.state?.tacticalMap)
  });
  app.initiativeActive = hasInitiative;
  app.tabBeforeInitiative = plan.savedTab;
  if (plan.switchTo) {
    const targetBtn = document.querySelector(`.tab-btn[data-tab="${plan.switchTo}"]`);
    if (targetBtn) {
      targetBtn.click();
      // bindEvents henüz bağlanmadıysa sekmeyi doğrudan güncelle
      if (app.activeTab !== plan.switchTo) {
        app.activeTab = plan.switchTo;
        document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === plan.switchTo));
        $('tabWhispers')?.classList.toggle('hidden', plan.switchTo !== 'whispers');
        $('tabMap')?.classList.toggle('hidden', plan.switchTo !== 'map');
        $('tabCodex')?.classList.toggle('hidden', plan.switchTo !== 'codex');
        $('tabUnits')?.classList.toggle('hidden', plan.switchTo !== 'units');
        $('tabInitiative')?.classList.toggle('hidden', plan.switchTo !== 'initiative');
      }
    }
  }
  if (!hasInitiative) {
    strip.innerHTML = '';
    return;
  }
  const sp = combat.surprise;
  const spReason = sp?.reason ? ` (${sp.reason})` : '';
  const spBadge = sp?.side === 'players'
    ? `<span class="init-surprise ambush" title="${escapeHtml(`Düşmanlar gafil avlandı${spReason}: bu rauntta yalnız ekip hareket eder.`)}">🗡️ PUSU</span>`
    : sp?.side === 'enemies'
      ? `<span class="init-surprise caught" title="${escapeHtml(`Düşman hazırlıklı${spReason}: bu rauntta önce düşmanlar hareket eder.`)}">⚠️ İLK HAMLE DÜŞMANDA</span>`
      : '';
  strip.innerHTML = `
    <span class="init-label mono">⚡ İNİSİYATİF · R#${combat.round || 1}</span>
    ${spBadge}
    <div class="init-pills">
      ${order.map((a, idx) => {
        const isMe = a.id === app.myPlayerId;
        const tbTip = a.tiebreaks?.length ? ` · Beraberlik bozma: ${a.tiebreaks.join(', ')}` : '';
        const stat = a.ctrl == null || isLegacyStats(app.state.players?.[a.id]?.stats) ? 'ÇEVİKLİK' : 'KONTROL';
        const tip = `d20(${a.natural}) ${formatMod(a.ctrl ?? a.agi)} ${stat} = ${a.total}${tbTip}${a.surprised ? ' · Gafil avlandı: bu raunt hareket etmez' : ''}`;
        return `<span class="init-pill ${a.side === 'enemy' ? 'enemy' : 'ally'} ${isMe ? 'is-me' : ''} ${a.surprised ? 'surprised' : ''}" title="${escapeHtml(tip)}">
          <span class="init-rank">${idx + 1}</span>
          <span class="init-name">${a.surprised ? '💤 ' : ''}${escapeHtml(a.name)}</span>
          ${a.npc ? '<span class="init-npc mono" aria-label="Müttefik NPC">NPC</span>' : ''}
          <span class="init-val mono">${a.total}${a.tiebreaks?.length ? '*' : ''}</span>
        </span>`;
      }).join('')}
    </div>
  `;
}

export function renderClocks() {
  const strip = $('clockStrip');
  if (!strip) return;
  const clocks = app.state.clocks || [];
  strip.classList.toggle('hidden', clocks.length === 0);
  strip.innerHTML = clocks.map((cl) => {
    const full = cl.filled >= cl.segments;
    const kindLabel = cl.kind === 'progress' ? 'HEDEF' : 'TEHLİKE';
    return `
      <div class="clock-card ${cl.kind} ${full ? 'full' : ''}" title="${escapeHtml(cl.desc || cl.label)}">
        ${clockSvg(cl)}
        <div style="min-width:0;">
          <div class="clock-kind">${kindLabel}${full ? (cl.kind === 'progress' ? ' · TAMAM' : ' · DOLDU') : ''}</div>
          <div class="clock-label">${escapeHtml(cl.label)}</div>
          <div class="clock-count">${cl.filled}/${cl.segments}</div>
        </div>
      </div>
    `;
  }).join('');
}

export function renderRollBanner() {
  if (app.rollingNow) return; // keep the live dice animation on screen until it lands
  // Eski bir kayıtta kıl payı kararı bekleyen zar hâlâ tamamlanabilir.
  const pending = (app.state.pendingRolls || []).filter((r) => !r.resolved || r.awaitingDecision);
  if (app.decidingRollId && !pending.some((r) => r.id === app.decidingRollId && r.awaitingDecision)) app.decidingRollId = null;
  const banner = $('rollBanner');
  const grid = document.querySelector('.hud-grid');
  if (pending.length === 0) {
    banner.classList.add('hidden');
    grid?.classList.remove('roll-in-composer');
    return;
  }
  banner.classList.remove('hidden');
  grid?.classList.toggle('roll-in-composer', app.state.phase === 'awaiting_roll');

  const myRoll = pending.find((r) => r.playerId === app.myPlayerId);
  const me = app.state.players?.[app.myPlayerId];
  const proxyRolls = app.role === 'host' ? pending.filter((roll) => roll.playerId !== app.myPlayerId) : [];
  const hostButtons = proxyRolls.length ? `<div class="roll-for-others">${proxyRolls.map((r) => (r.awaitingDecision ? `
    <button type="button" class="btn-ghost btn-sm" data-let-go-for="${escapeHtml(r.id)}" data-roll-player="${escapeHtml(r.playerId)}">🍃 ${escapeHtml(r.playerName)} yerine bırak</button>
  ` : `
    <button type="button" class="btn-ghost btn-sm" data-roll-for="${escapeHtml(r.id)}" data-roll-player="${escapeHtml(r.playerId)}" title="Zarı oyuncu adına aç">🎲 ${escapeHtml(r.playerName)} yerine at</button>
  `)).join('')}</div>` : '';

  if (myRoll?.awaitingDecision && myRoll.result) {
    const r = myRoll.result;
    const busy = app.decidingRollId ? 'disabled' : '';
    banner.classList.remove('breaking');
    banner.innerHTML = `
      <div class="roll-banner-main">
        <div id="liveDiceBox" class="dice-box">${escapeHtml(String(r.natural))}</div>
        <div class="roll-banner-info">
          <div class="roll-banner-top">
            <span class="mono" style="font-size:0.7rem; color:var(--amber); font-weight:700;">🎯 ${OUTCOME_LABELS.near_miss} · ${escapeHtml(String(r.total))} / ZORLUK ${escapeHtml(String(r.dc))}</span>
            <span class="roll-banner-reason">${escapeHtml(myRoll.reason)}</span>
          </div>
          <div class="mono roll-banner-meta">Kıl payı ıskalama hafif bir bedelle sonuçlanır.</div>
        </div>
      </div>
      <div class="roll-banner-actions">
        <button id="btnLetGo" class="btn-ghost btn-sm" ${busy} title="Yumuşak ıskalama: başarısız, ama bedeli hafif">🍃 Bırak</button>
      </div>
    `;
    $('btnLetGo').onclick = () => requestRollDecision(myRoll);
  } else if (myRoll) {
    const isBreaking = myRoll.kind === 'breaking';
    const statBonus = statModOf(me, myRoll.stat);
    const perkBonus = (!isBreaking && (myRoll.stat === 'ctrl' || myRoll.stat === 'wil') && hasPerk(me, 'iron_nerves')) ? 1 : 0;
    const passFx = archetypeRollEffects(myRoll, me);
    const rawPenalty = isBreaking ? 0 : stressPenalty(me?.stress, myRoll.stat, me);
    const stressIgnored = Boolean(passFx.ignoreStress && rawPenalty !== 0);
    const penalty = passFx.ignoreStress ? 0 : rawPenalty;
    const coverMod = coverRollMod(me?.cover, myRoll, me);
    const assist = assistBonusFor(myRoll, me, app.state.squadEffects);
    const cond = conditionRollMod(myRoll, app.state.scene?.conditions); // v4.59: ortam koşulları
    const train = trainBonusFor(myRoll, me); // v4.72: kamptaki antrenman
    const bonus = statBonus + perkBonus + passFx.bonus + penalty + coverMod + assist.bonus + train + cond.mod;
    const sign = (n) => (n >= 0 ? '+' : '') + n;
    const adv = rollAdvantage(myRoll, me, app.state.squadEffects);
    const tagNames = (myRoll.tags || []).map((t) => ROLL_TAGS[t] || t);
    const weapon = myRoll.weaponId ? (me?.inventory || []).find((i) => i.id === myRoll.weaponId) : null;
    const cost = myRoll.ammoCost ?? 1;
    const empty = (weapon && Number.isFinite(weapon.ammo) && weapon.ammo < cost)
      || (myRoll.fireMode && !Number.isFinite(weapon?.ammo));
    const combatLabel = DEFENSE_REACTIONS[myRoll.defenseReaction]?.label
      || FIRE_MODES[myRoll.fireMode]?.label || (myRoll.defense ? 'Savunma' : '');
    const kindTag = combatLabel ? ` · ${combatLabel.toLocaleUpperCase('tr-TR')}` : '';
    const tierLabel = DIFFICULTY_TIERS[tierForDc(myRoll.dc)]?.label;
    const difficulty = `ZORLUK ${escapeHtml(myRoll.dc)}${tierLabel ? ` · ${tierLabel.toLocaleUpperCase('tr-TR')}` : ''}`;
    const headerText = isBreaking
      ? `💥 KIRILMA ANI · ZORLUK ${escapeHtml(myRoll.dc)}`
      : myRoll.contested
        ? '⚖️ İKNA ÇEKİŞMESİ · EN YÜKSEK KAZANIR (EŞİTLİKTE TEKRAR ZAR)'
        : `🎲 GM ZAR İSTEĞİ · ${difficulty}`;
    const linked = !myRoll.contested && (myRoll.clockOnFail || myRoll.clockOnSuccess)
      ? (app.state.clocks || []).find((c) => c.id === (myRoll.clockOnFail || myRoll.clockOnSuccess))
      : null;
    const metaChips = [
      `${escapeHtml(myRoll.statLabel)} ${sign(statBonus)}`,
      perkBonus ? `<span style="color:#86efac;">🧠 Çelik Sinirler +${perkBonus}</span>` : '',
      passFx.bonus ? `<span style="color:#fde68a;">✦ ${escapeHtml(passFx.bonusSources.join(', '))}</span>` : '',
      stressIgnored ? `<span style="color:#86efac;">🩺 ${escapeHtml(passFx.passive?.name || 'Sıhhiye')} (Stres Yoksayıldı)</span>` : (penalty ? `<span style="color:#fca5a5;">Stres ${penalty}</span>` : ''),
      coverMod ? `<span style="color:${coverMod > 0 ? '#86efac' : '#fca5a5'};">${COVER_LABEL[me?.cover] || ''} ${sign(coverMod)}</span>` : '',
      cond.sources.length ? `<span style="color:${cond.mod >= 0 ? '#86efac' : '#fca5a5'};">${escapeHtml(cond.sources.join(' · '))}</span>` : '',
      assist.bonus ? `<span style="color:#86efac;">🤝 ${escapeHtml(assist.sources.join(', '))} +${assist.bonus}</span>` : '',
      train ? `<span style="color:#86efac;">🎯 Antrenman +${train}</span>` : '',
      adv.mode ? `<span style="color:${adv.mode === 'advantage' ? '#86efac' : '#fca5a5'};">${adv.mode === 'advantage' ? '🎯 Avantaj' : '⛔ Dezavantaj'} (${escapeHtml(adv.sources.join(', '))})</span>` : (tagNames.length ? `Etiket: ${escapeHtml(tagNames.join(', '))}` : ''),
      weapon && typeof weapon.ammo === 'number' ? `<span style="color:${empty ? '#fca5a5' : 'var(--text-dim)'};">🔫 ${escapeHtml(weapon.name)} ${weapon.ammo}${empty ? ' (BOŞ)' : `→${weapon.ammo - cost}`}</span>` : '',
      linked ? `⏱️ ${myRoll.clockOnFail ? 'Hata' : 'Başarı'}→${escapeHtml(linked.label)} +${myRoll.clockTicks || 1}` : '',
      myRoll.coverOnSuccess ? `🛡️ Başarı→${COVER_LABEL[myRoll.coverOnSuccess]}` : ''
    ].filter(Boolean).join(' · ');
    const diceLabel = adv.mode ? `2d20${adv.mode === 'advantage' ? '↑' : '↓'}` : '1d20';
    const rollBtnText = empty ? '🔫 BOŞ TETİK' : `🎲 ZARI AT (${diceLabel} ${sign(bonus)})`;
    banner.classList.toggle('breaking', isBreaking);
    banner.innerHTML = `
      <div class="roll-banner-main">
        <div id="liveDiceBox" class="dice-box">d20</div>
        <div class="roll-banner-info">
          <div class="roll-banner-top">
            <span class="mono" style="font-size:0.7rem; color:var(--amber); font-weight:700;">${headerText}${kindTag}</span>
            <span class="roll-banner-reason">${escapeHtml(myRoll.reason)}</span>
          </div>
          <div class="mono roll-banner-meta">${metaChips}</div>
        </div>
      </div>
      <div class="roll-banner-actions">
        <button id="btnRollNow" class="btn-amber btn-sm" ${app.rollingNow ? 'disabled' : ''}>${rollBtnText}</button>
      </div>
    `;
    $('btnRollNow').onclick = () => requestDiceRoll(myRoll);
  } else {
    banner.classList.remove('breaking');
    const names = pending.map((r) => `${r.playerName} (${r.awaitingDecision ? 'kıl payı kararı' : r.statLabel})`).join(', ');
    banner.innerHTML = `
      <div class="mono" style="font-size:0.82rem; color:var(--amber);">
        🎲 ZAR BEKLENİYOR: <strong>${escapeHtml(names)}</strong>
      </div>
    `;
  }
  if (hostButtons) banner.insertAdjacentHTML('beforeend', hostButtons);
  banner.querySelectorAll('[data-roll-for]').forEach((btn) => {
    btn.onclick = () => hostRollFor(btn.dataset.rollPlayer, btn.dataset.rollFor);
  });
  banner.querySelectorAll('[data-let-go-for]').forEach((btn) => {
    btn.onclick = async () => {
      btn.disabled = true;
      const { state, ...outcome } = await hostDecideRoll(btn.dataset.rollPlayer, btn.dataset.letGoFor);
      if (!outcome.ok) { showToast(outcome.error || 'Karar gönderilemedi.'); btn.disabled = false; }
      if (state) {
        applyIncomingState(state, app.whispersByPlayer);
        broadcastStateToPeers();
      }
    };
  });
}

export async function hostRollFor(playerId, rollId) {
  if (app.role !== 'host' || app.rollingNow) return;
  startDiceSpin(rollId, app.state.players?.[playerId]?.name || 'Oyuncu');
  const { state, ...outcome } = await hostResolveRoll(playerId, rollId);
  if (outcome.ok) {
    const conn = app.clientConns.get(app.playerToPeer.get(playerId));
    if (conn?.open) safeSend(conn, { type: 'roll_outcome', rollId, byHost: true, ...outcome });
  }
  if (app.rollingRollId === rollId) finishDiceSpin(outcome);
  if (state) {
    applyIncomingState(state, app.whispersByPlayer);
    broadcastStateToPeers();
  }
}

// The bridge has already decided the result. The browser only requests its reveal.
export function requestDiceRoll(rollReq) {
  if (app.rollingNow) return;
  startDiceSpin(rollReq.id);

  if (app.role === 'host') {
    hostResolveRoll(app.myPlayerId, rollReq.id).then(({ state, ...outcome }) => {
      if (app.rollingRollId === rollReq.id) finishDiceSpin(outcome);
      if (state) {
        applyIncomingState(state, app.whispersByPlayer);
        broadcastStateToPeers();
      }
    });
  } else if (app.role === 'client' && app.hostConn?.open) {
    sendToHost({ type: 'roll_request', rollId: rollReq.id });
  } else if (app.role === 'solo') {
    // Offline preview only: nothing is at stake, roll locally
    const me = app.state.players?.[app.myPlayerId];
    const d20 = () => 1 + Math.floor(Math.random() * 20);
    const adv = rollAdvantage(rollReq, me, app.state.squadEffects);
    const assist = assistBonusFor(rollReq, me, app.state.squadEffects);
    const dice = adv.mode ? [d20(), d20()] : [d20()];
    const natural = adv.mode === 'advantage' ? Math.max(...dice) : Math.min(...dice);
    const passFx = archetypeRollEffects(rollReq, me);
    const bonus = statModOf(me, rollReq.stat) + passFx.bonus;
    const penalty = (rollReq.kind === 'breaking' || passFx.ignoreStress) ? 0 : stressPenalty(me?.stress, rollReq.stat, me);
    const coverMod = coverRollMod(me?.cover, rollReq, me);
    const total = natural + bonus + assist.bonus + penalty + coverMod + conditionRollMod(rollReq, app.state.scene?.conditions).mod;
    const success = rollReq.contested ? true : natural === 20 ? true : natural === 1 ? false : total >= rollReq.dc;
    const result = { natural, dice, advantageMode: adv.mode, bonus, stressPenalty: penalty, coverMod, total, success, contested: rollReq.contested, dc: rollReq.dc };
    const target = app.state.pendingRolls.find((r) => r.id === rollReq.id);
    if (target) { target.resolved = true; target.result = result; }
    setTimeout(() => {
      finishDiceSpin({ ok: true, roll: result });
      setTimeout(() => {
        if (app.role !== 'solo' || !app.state) return;
        soloAfterRoll(app.state, rollReq.id);
        app.vnIndex = -1;
        renderAll();
      }, 1250);
    }, 500);
  } else {
    finishDiceSpin({ ok: false, error: 'Host bağlantısı yok — zar atılamadı.' });
  }
}

// Eski kayıttaki bekleyen kararı köprüye ilet.
function requestRollDecision(roll) {
  if (app.decidingRollId) return;
  app.decidingRollId = roll.id;
  renderRollBanner();
  const done = (outcome) => {
    app.decidingRollId = null;
    if (outcome && !outcome.ok) showToast(outcome.error || 'Karar gönderilemedi.');
    renderRollBanner();
  };
  if (app.role === 'host') {
    hostDecideRoll(app.myPlayerId, roll.id).then(({ state, ...outcome }) => {
      if (state) {
        applyIncomingState(state, app.whispersByPlayer);
        broadcastStateToPeers();
      }
      done(outcome);
    });
  } else if (app.role === 'client' && app.hostConn?.open) {
    sendToHost({ type: 'roll_decision', rollId: roll.id });
    setTimeout(() => { if (app.decidingRollId === roll.id) done(); }, 8000);
  } else {
    done({ ok: false, error: 'Host bağlantısı yok — karar gönderilemedi.' });
  }
}

export function startDiceSpin(rollId, playerName = '') {
  app.rollingNow = true;
  app.rollingRollId = rollId;
  app.diceSpinStartedAt = Date.now();
  audio.playDiceRoll();
  if (playerName || !$('liveDiceBox')) {
    const banner = $('rollBanner');
    banner.classList.remove('hidden', 'breaking');
    document.querySelector('.hud-grid')?.classList.add('roll-in-composer');
    banner.innerHTML = `<div class="roll-banner-main"><div id="liveDiceBox" class="dice-box">d20</div>
      <span class="roll-banner-reason">${playerName ? `${escapeHtml(playerName)} adına zar açılıyor…` : 'Zar açılıyor…'}</span></div>`;
  }
  const box = $('liveDiceBox');
  if (box) box.classList.add('rolling');
  const btn = $('btnRollNow');
  if (btn) btn.disabled = true;
  clearInterval(app.diceSpinTimer);
  app.diceSpinTimer = setInterval(() => {
    const b = $('liveDiceBox');
    if (b) b.textContent = String(1 + Math.floor(Math.random() * 20));
  }, 65);
  clearTimeout(app.diceTimeout);
  app.diceTimeout = setTimeout(() => {
    requestStateSync(true);
    finishDiceSpin({ ok: false, error: 'Hosttan zar sonucu gelmedi, durum yenileniyor…' });
  }, 12000);
}

export function clearDiceSpin() {
  clearInterval(app.diceSpinTimer);
  clearTimeout(app.diceTimeout);
  clearTimeout(app.diceLandingTimer);
  app.diceLandingTimer = null;
  app.rollingNow = false;
  app.rollingRollId = null;
}

export function receiveDiceOutcome(outcome) {
  if (outcome.byHost && outcome.roll?.playerId === app.myPlayerId && outcome.rollId !== app.rollingRollId) {
    if (app.rollingNow) {
      app.proxyDiceOutcomes.push(outcome);
      return;
    }
    startDiceSpin(outcome.rollId);
  }
  if (app.rollingRollId === outcome.rollId) finishDiceSpin(outcome);
}

function endDiceSpin() {
  clearDiceSpin();
  renderRollBanner();
  const proxy = app.proxyDiceOutcomes.shift();
  if (proxy) receiveDiceOutcome(proxy);
}

export function finishDiceSpin(outcome) {
  if (!app.rollingNow || app.diceLandingTimer) return;
  clearTimeout(app.diceTimeout);
  if (outcome?.ok && outcome.roll) {
    app.diceLandingTimer = setTimeout(() => {
      showDiceResult(outcome.roll);
      app.diceLandingTimer = setTimeout(endDiceSpin, 950);
    }, Math.max(0, 420 - (Date.now() - app.diceSpinStartedAt)));
  } else {
    showToast(outcome?.error || 'Zar atılamadı.');
    endDiceSpin();
  }
}

function showDiceResult(r) {
  clearInterval(app.diceSpinTimer);
  const box = $('liveDiceBox');
  if (box) box.classList.remove('rolling');
  if (r.outOfAmmo) {
    if (box) box.textContent = '∅';
    audio.playRollResult(1, false);
    showToast(`🔫 Şarjör boş — ${r.ammo?.name || 'silah'} ateş almadı.`);
  } else {
    if (box) box.textContent = String(r.natural);
    audio.playRollResult(r.natural, r.success);
    const diceText = r.advantageMode && r.dice?.length === 2
      ? `2d20${r.advantageMode === 'advantage' ? '↑' : '↓'} (${r.dice.join(', ')}) → ${r.natural}`
      : `${r.natural}`;
    const math = `${diceText} ${r.bonus >= 0 ? '+' : ''}${r.bonus}${r.assistBonus ? ` +${r.assistBonus} destek` : ''}${r.trainBonus ? ` +${r.trainBonus} antrenman` : ''}${r.stressPenalty ? ` ${r.stressPenalty} stres` : ''}${r.coverMod ? ` ${r.coverMod > 0 ? '+' : ''}${r.coverMod} siper` : ''} = ${r.total}`;
    showToast(r.breakEffect
      ? `💥 ${math} → ${r.breakEffect}`
      : r.contested
        ? `🎲 ${math}`
        : `🎲 ${math} (Zorluk ${r.dc}) → ${OUTCOME_LABELS[r.outcome] || (r.success ? 'BAŞARILI' : 'BAŞARISIZ')}`);
  }
}
