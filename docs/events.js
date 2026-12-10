// Olay bağlama (bindEvents)
// (docs/app.js'ten bölündü; ortak durum: state.js › app, DOM yardımcıları: dom.js)
import { cleanAssistTarget } from './assist.js';
import { formatNarrationRate } from './audio.js';
import { pushMyCharacterUpdate, sendPlayerWhisper, setMyMoveIntent, toggleMyReady } from './actions.js';
import { validateAlloc } from './character.js';
import { composeActionText, insertMapActionExample, insertSpeechIntoAction, saveComposerDraft, selectedAssistTarget, setActionStyle, setAssistTarget, setComposerMapTarget, updateComposerNudge } from './composer.js';
import { $, computeStats, escapeHtml, showToast } from './dom.js';
import { ARCHETYPES, GENERATIONS, MAX_FREE_POINTS, PORTRAIT_PRESETS, STATS_META, TEMPERAMENTS, cleanCharacterGender, deleteSavedProfile, draftFromSavedProfile, formatCharacterName, portraitForArchetype, recommendedAllocFor, splitCharacterName, upsertSavedProfile } from './game-data.js';
import { closeRecapModal, closeSavesModal, closeSessionSummaryModal, copySessionSummaryDiscord, createCampaignSave, downloadStoryBook, endSession, exportCampaignLogMarkdown, exportHostDiagnostics, hostBroadcastSessionSummary, loadCampaignSave, openRecapModal, openSavesModal, openSessionSummaryModal, refreshWritingReport, renderRecapModal, resetCampaign, describeTableRomance, saveTableLimits, togglePlayerAfk } from './host-tools.js';
import { hostSubmitTurnToBridge, queueItemUse, syncHostGatheringState } from './host.js';
import { gatheringLaunchSummary } from './host-rules.js';
import { canStartChapterThree, characterPrinciples, submittedPrinciples } from './principles.js';
import { closeIntroSequence, hostStartWatchPartyVideo, jumpIntroNextChapter, openIntroSequence, openRecapVideoSequence, syncIntroOverlays } from './intro.js';
import { STAT_MAX_LOBBY, STAT_MIN_LOBBY, cleanMoveIntent } from './items.js';
import { bindKeyboardMovement, cancelTacticalMoveDraft, previewTacticalMove } from './keyboard-movement.js';
import { onLiveNarrationStateChange, syncLiveNarrationVolume } from './live-scene.js';
import { cancelPendingNarrationCues, isAudioPlayable, requestMediaFromHost, resolveMediaUrl } from './p2p-media.js';
import { FIELD_NOTES_COLLAPSED_KEY, clearWhisperAlert, closeMapModal, closeTacticalInspectModal, loadPersonalFieldNotes, openMapModal, openTacticalInspectModal, renderCodex, renderMap, renderMapModal, renderTacticalMap, renderWhispers, renderWorldMap, savePersonalFieldNotes, syncMapSubtabUI, syncMoveIntentControls } from './panels.js';
import { resolveTacticalActors } from './tactical-svg.js';
import { tacticalPointFromEvent } from './tactical-view.js';
import { closePromotionModal, openPromotionModal, renderPromotionModal, submitPromotionClaim } from './promotion.js';
import { closeLogModal, closeNpcModal, getStoryEntries, jumpVnLatest, openLogModal, openNpcModal, renderFeed, renderSpeakingBanner, renderVnDialogue, requestBioPolish, stepVn, syncVnToNarrationProgress } from './reader.js';
import { renderAll, renderLobby, renderSavedProfilesModal, renderSquadAndSheet, showGameScreen, showLobbyScreen } from './render.js';
import { closeHostLaunchModal, hostLaunchResumedSession, hostStartFreshFromLaunchModal, leaveOrCloseRoom, sendToHost, startClientMode, startHostMode, startSoloPreview, submitChapterThreePrinciples } from './session.js';
import { soloStartCampaign } from './solo-gm.js';
import { buildDragMovePreviewSvg, buildRangeRulerSvg, closeStashModal, closeTeammateModal, dropInventoryItem, notifyMyTyping, openStashModal, openTeammateModal, putItemInStash, sendMapPing, takeItemFromStash, transferItemToTeammate } from './squad.js';
import { isCommittedMoveActive, isTacticalStage, previewMyCommittedMove } from './stage-layout.js';
import { renderUnitsPanel } from './units-panel.js';
import { finishCredits, nextCreditStep } from './credits.js';
import { interactWith, toggleThrowMode, tryThrowFromClick, previewExploreMove } from './explore.js';
import { app, audio, persistSavedProfiles } from './state.js';

// ================= WIRE UP EVENTS =================
export function bindEvents() {
  // v4.55: Kırık portre görseli kırık simge göstermesin: önce yedek (kodeks) portreye, o da yoksa gizle
  document.addEventListener('error', (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement)) return;
    if (!img.matches('.vn-portrait, .sp-avatar, .feed-portrait')) return;
    if (img.dataset.fallback) {
      const next = img.dataset.fallback;
      delete img.dataset.fallback;
      img.src = next;
      return;
    }
    img.classList.add('hidden');
  }, true);
  $('btnHostRoom').addEventListener('click', () => startHostMode());
  $('btnHostContinueSession')?.addEventListener('click', () => {
    closeHostLaunchModal();
    startHostMode({ forceMode: 'continue' });
  });
  $('btnHostFreshSession')?.addEventListener('click', () => hostStartFreshFromLaunchModal());
  $('btnCloseHostLaunch')?.addEventListener('click', closeHostLaunchModal);
  $('btnCancelHostLaunch')?.addEventListener('click', closeHostLaunchModal);
  $('hostLaunchModal')?.addEventListener('click', (e) => {
    if (e.target === $('hostLaunchModal')) closeHostLaunchModal();
  });
  $('btnJoinRoom').addEventListener('click', () => startClientMode($('inputRoomCode').value));
  $('inputRoomCode').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') startClientMode($('inputRoomCode').value);
  });
  $('btnSoloPreview').addEventListener('click', () => startSoloPreview());

  $('btnCopyRoomCode').addEventListener('click', () => {
    navigator.clipboard?.writeText(app.roomCode);
    showToast(`Oda kodu kopyalandı: ${app.roomCode}`);
  });
  $('btnHudRoomCopy').addEventListener('click', () => {
    navigator.clipboard?.writeText(app.roomCode);
    showToast(`Oda kodu kopyalandı: ${app.roomCode}`);
  });
  $('btnCopyInviteLink').addEventListener('click', () => {
    const base = location.hostname === 'localhost' || location.hostname === '127.0.0.1'
      ? `https://aga2020.github.io/yeni-duzen-frp/?room=${app.roomCode}`
      : `${location.origin}${location.pathname}?room=${app.roomCode}`;
    navigator.clipboard?.writeText(base);
    showToast('Davet linki kopyalandı!');
  });

  $('btnEnterGameView').addEventListener('click', () => showGameScreen());
  $('btnBackToLobby').addEventListener('click', () => showLobbyScreen());
  $('btnLeaveRoomLobby')?.addEventListener('click', () => leaveOrCloseRoom());
  $('btnLeaveRoomHud')?.addEventListener('click', () => leaveOrCloseRoom());

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };
  $('btnFullscreenLobby')?.addEventListener('click', toggleFullscreen);
  $('btnFullscreenHud')?.addEventListener('click', toggleFullscreen);
  document.addEventListener('fullscreenchange', () => {
    const isFs = Boolean(document.fullscreenElement);
    const label = isFs ? '🗗' : '⛶';
    const title = isFs ? 'Tam ekrandan çık' : 'Tam ekran aç';
    for (const id of ['btnFullscreenLobby', 'btnFullscreenHud']) {
      if ($(id)) {
        $(id).textContent = label;
        $(id).title = title;
      }
    }
  });

  // Character builder delegation — live-sync lobby class/name drafts so teammates see what everyone is picking before locking
  let liveDraftTimer = null;
  const syncLobbyDraftLive = (immediate = false) => {
    if (app.draft.locked || app.state?.phase !== 'lobby') return;
    if (immediate) {
      clearTimeout(liveDraftTimer);
      liveDraftTimer = null;
      pushMyCharacterUpdate({ silent: true });
      return;
    }
    clearTimeout(liveDraftTimer);
    liveDraftTimer = setTimeout(() => {
      liveDraftTimer = null;
      if (!app.draft.locked && app.state?.phase === 'lobby') {
        pushMyCharacterUpdate({ silent: true });
      }
    }, 350);
  };
  const syncDraftFullName = () => {
    app.draft.name = formatCharacterName(app.draft.firstName, app.draft.lastName, app.draft.callsign);
  };
  $('charFirstName')?.addEventListener('input', (e) => {
    app.draft.firstName = e.target.value;
    syncDraftFullName();
    syncLobbyDraftLive(false);
  });
  $('charLastName')?.addEventListener('input', (e) => {
    app.draft.lastName = e.target.value;
    syncDraftFullName();
    syncLobbyDraftLive(false);
  });
  $('charCallsign')?.addEventListener('input', (e) => {
    app.draft.callsign = e.target.value;
    syncDraftFullName();
    syncLobbyDraftLive(false);
  });
  $('charAge').addEventListener('input', (e) => {
    const age = Number(e.target.value);
    app.draft.age = age;
    if (!app.draft.locked && Number.isFinite(age) && age >= 18) {
      const matchedGen = age >= 35 ? 'old_world' : age >= 25 ? 'between' : 'occupation_child';
      if (matchedGen !== app.draft.generation) {
        app.draft.generation = matchedGen;
        renderLobby();
      }
    }
  });
  $('charGender').addEventListener('change', (e) => {
    app.draft.gender = cleanCharacterGender(e.target.value);
    syncLobbyDraftLive(true);
  });
  $('charBio').addEventListener('input', (e) => { app.draft.bio = e.target.value; });
  $('charMotive')?.addEventListener('input', (e) => { app.draft.motive = e.target.value; });
  $('charPrinciple')?.addEventListener('input', (e) => { app.draft.principles[0] = e.target.value; });
  $('temperamentChips')?.addEventListener('click', (e) => {
    if (app.draft.locked) return;
    const chip = e.target.closest('[data-temp]');
    if (!chip) return;
    app.draft.temperament = app.draft.temperament === chip.dataset.temp ? '' : chip.dataset.temp;
    renderLobby();
  });

  $('genCards').addEventListener('click', (e) => {
    if (app.draft.locked) return;
    const card = e.target.closest('[data-gen]');
    if (!card) return;
    app.draft.generation = card.dataset.gen;
    const g = GENERATIONS.find((x) => x.id === app.draft.generation);
    if (g) app.draft.age = g.ageDefault;
    renderLobby();
    syncLobbyDraftLive(true);
  });

  $('portraitStrip').addEventListener('click', (e) => {
    if (app.draft.locked) return;
    const btn = e.target.closest('[data-portrait]');
    if (!btn) return;
    app.draft.portrait = btn.dataset.portrait;
    app.draft.portraitManual = true;
    renderLobby();
    syncLobbyDraftLive(true);
  });

  $('archCards').addEventListener('click', (e) => {
    if (app.draft.locked) return;
    const card = e.target.closest('[data-arch]');
    if (!card) return;
    app.draft.archetype = card.dataset.arch;
    if (!app.draft.portraitManual) {
      app.draft.portrait = portraitForArchetype(app.draft.archetype);
    }
    renderLobby();
    syncLobbyDraftLive(true);
  });

  $('btnApplyRecommendedStats')?.addEventListener('click', () => {
    if (app.draft.locked) return;
    app.draft.alloc = recommendedAllocFor(app.draft.archetype, app.draft.generation);
    renderLobby();
    const arch = ARCHETYPES.find((a) => a.id === app.draft.archetype);
    showToast(`✨ ${arch?.label || 'Sınıf'} için dengeli stat dağılımı uygulandı!`);
  });

  $('statsBuilder').addEventListener('click', (e) => {
    if (app.draft.locked) return;
    const inc = e.target.closest('[data-stat-inc]');
    const dec = e.target.closest('[data-stat-dec]');
    if (inc) {
      const k = inc.dataset.statInc;
      const spent = Object.values(app.draft.alloc).reduce((a, b) => a + b, 0);
      const comp = computeStats(app.draft.generation, app.draft.alloc);
      if (spent < MAX_FREE_POINTS && comp[k] < STAT_MAX_LOBBY) {
        app.draft.alloc[k] = (app.draft.alloc[k] || 0) + 1;
        renderLobby();
      }
    } else if (dec) {
      const k = dec.dataset.statDec;
      const comp = computeStats(app.draft.generation, app.draft.alloc);
      if (comp[k] > STAT_MIN_LOBBY) {
        app.draft.alloc[k] = (app.draft.alloc[k] || 0) - 1;
        renderLobby();
      }
    }
  });

  const nudgeMissingTemperament = () => {
    showToast('🎭 Karakterini kilitlemeden önce bir Mizaç seç (Dinamik İrade buna göre çalışır)!');
    const chips = $('temperamentChips');
    if (chips) {
      chips.scrollIntoView({ behavior: 'smooth', block: 'center' });
      chips.classList.remove('is-missing-pulse');
      void chips.offsetWidth;
      chips.classList.add('is-missing-pulse');
      setTimeout(() => chips.classList.remove('is-missing-pulse'), 1500);
    }
  };

  $('btnLockChar').addEventListener('click', () => {
    if (app.state?.profileReview?.pending || app.startingProfileReview) return;
    syncDraftFullName();
    if (!app.draft.firstName?.trim() && !app.draft.name?.trim()) {
      showToast('Karakterine en azından bir isim yaz!');
      $('charFirstName')?.focus();
      return;
    }
    if (!app.draft.temperament?.trim()) {
      nudgeMissingTemperament();
      return;
    }
    app.draft.locked = true;
    const wasRespawn = app.respawning;
    if (!pushMyCharacterUpdate()) {
      app.draft.locked = false;
      renderLobby();
      return;
    }
    if (wasRespawn) {
      app.respawning = false;
      showGameScreen();
      showToast('Yeni direnişçi hazır — takviye olarak oyuna döndün!');
    } else {
      showToast('Karakter kilitlendi!');
    }
  });

  $('btnCreateReplacement').addEventListener('click', () => {
    app.respawning = true;
    app.draft = {
      firstName: '',
      lastName: '',
      callsign: '',
      name: '',
      age: 26,
      gender: '',
      generation: 'between',
      archetype: 'veteran',
      portrait: portraitForArchetype('veteran'),
      portraitManual: false,
      alloc: { str: 0, agi: 4, end: 4, int: 0, cha: 0, ctrl: 2 },
      temperament: '',
      bio: '',
      motive: '',
      principles: [],
      locked: false
    };
    showLobbyScreen();
    renderLobby();
    showToast('Yeni çaylak direnişçini oluştur ve kilitle!');
  });

  $('btnSendWhisper').addEventListener('click', () => sendPlayerWhisper());
  $('whisperInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') sendPlayerWhisper();
  });

  $('btnUnlockChar').addEventListener('click', () => {
    if (app.state?.profileReview?.pending || app.startingProfileReview) return;
    app.draft.locked = false;
    pushMyCharacterUpdate();
  });

  const RAND_FIRST_NAMES = ['Kaan', 'Ece', 'Mert', 'Selin', 'Bora', 'Deniz', 'Arda', 'Zeynep', 'Emre', 'Defne', 'Tuna', 'Irmak', 'Volkan', 'Nehir', 'Ozan'];
  const RAND_CALLSIGNS = ['Pas', 'Kıvılcım', 'Gölge', 'Çekiç', 'Frekans', 'Kuzgun', 'Barut', 'Sinyal', 'Kırık', 'Vardiya', 'Kül', 'Şimşek', 'Pusu'];
  const RAND_SURNAMES = ['Demir', 'Kaya', 'Aksoy', 'Yılmaz', 'Arslan', 'Çelik', 'Kurt', 'Şahin', 'Koç', 'Aydın', 'Öztürk', 'Karaca'];
  const RAND_BIOS_BY_ARCH = {
    veteran: [
      'Eski savunma birliğinde görev yaptım; teslimiyet emrinden sonra silahımı gömüp sektörde saklandım.',
      'İşgalin ilk yıllarında barikat tuttum, yıllarca enkaz altında hayatta kalanları eğittim.'
    ],
    outlaw: [
      'Sektör 04\'ün arka sokaklarında işbirlikçi muhbirlere ve haraç çetelerine karşı yumruğumla düzen tuttum.',
      'Karanlık depolarda yıllarca koruma ve tahsilat yaptım; korkutulacak son adam benim.'
    ],
    smuggler: [
      'Kontrol noktalarından ilaç ve eski yedek parça geçirerek yıllarca hayatta kaldım.',
      'Karaborsa kuryeliği yaparken Sektör 04\'ün bütün arka sokaklarını ve kör kameralarını öğrendim.'
    ],
    medic: [
      'Resmi kliniklerde sivillere yapılan ayrımı görünce yeraltı revirlerine geçtim.',
      'Eski bir acil servis asistanıyım; yıllardır paslı bodrumlarda mermi çıkarıp hayat kurtarıyorum.'
    ],
    techie: [
      'Eski belediye şebeke bakım ekibindeydim, Sektör 04 tünellerini ve kamera hatlarını ezbere bilirim.',
      'Hurdalıklardan topladığım devrelerle tarama dronlarını kör eden sinyal bozucular yapıyorum.'
    ],
    defector: [
      'Asayiş akademisinde iki yıl okudum, kliniklerin arkasında gördüğüm şeyden sonra kaçtım.',
      'İmparatorluk devriyesinde telsiz subayıydım; masum bir mahalleyi mühürleme emrini reddedip firar ettim.'
    ],
    infiltrator: [
      'Kilitli depolardan erzak ve arşiv kaydı çalarak büyüdüm; gölgede kalmak benim tek kuralım.',
      'Yıllarca bilgi tacirlerine çalıştım, kimin kime sattığını herkesten önce duyarım.'
    ]
  };
  const RAND_MOTIVES = [
    'Kardeşim yörünge sevkiyat listesine alındı; onu bulmadan durmayacağım.',
    'Başkan Solberg\'in dev ekranlardaki yalanlarına daha fazla seyirci kalamam.',
    'Eski dünyadan geriye kalan onurumu ve mahallemi geri almak için buradayım.',
    'İşbirlikçilerin bana açtığı borcu ödetmek istiyorum; merhamet aramıyorum.',
    'Bu şehirde özgür nefes alabilecek bir gelecek bırakmadan ölmeyeceğim.'
  ];
  const pickRand = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const makeRandomCharName = () => `${pickRand(RAND_FIRST_NAMES)} "${pickRand(RAND_CALLSIGNS)}" ${pickRand(RAND_SURNAMES)}`;

  function randomizeStatsForGen(genId) {
    const alloc = { str: 0, agi: 0, end: 0, int: 0, cha: 0, ctrl: 0 };
    const keys = STATS_META.map((s) => s.key);
    let points = MAX_FREE_POINTS;
    if (Math.random() < 0.5) {
      const flaw = pickRand(keys);
      const comp = computeStats(genId, alloc);
      const drop = comp[flaw] - 2 >= STAT_MIN_LOBBY ? 2 : 0;
      if (drop > 0) {
        alloc[flaw] -= drop;
        points += drop;
      }
    }
    let guard = 0;
    while (points > 0 && guard++ < 200) {
      const k = pickRand(keys);
      const comp = computeStats(genId, alloc);
      if (comp[k] < STAT_MAX_LOBBY) {
        alloc[k]++;
        points--;
      }
    }
    return alloc;
  }

  function randomizeCharPart(part) {
    if (app.draft.locked) return;
    if (part === 'all' || part === 'name') {
      app.draft.firstName = pickRand(RAND_FIRST_NAMES);
      app.draft.lastName = pickRand(RAND_SURNAMES);
      app.draft.callsign = Math.random() < 0.7 ? pickRand(RAND_CALLSIGNS) : '';
      syncDraftFullName();
    }
    if (part === 'all' || part === 'gen') {
      const gen = pickRand(GENERATIONS);
      const ageRange = gen.id === 'old_world' ? [36, 56] : gen.id === 'between' ? [25, 34] : [18, 24];
      app.draft.generation = gen.id;
      app.draft.age = ageRange[0] + Math.floor(Math.random() * (ageRange[1] - ageRange[0] + 1));
      // Keep stats valid if new generation pushed any stat over +4
      if (validateAlloc(app.draft.generation, app.draft.alloc)) {
        app.draft.alloc = randomizeStatsForGen(app.draft.generation);
      }
    }
    if (part === 'all' || part === 'arch') {
      const arch = pickRand(ARCHETYPES);
      app.draft.archetype = arch.id;
      if (part === 'all' || !app.draft.portraitManual) {
        app.draft.portrait = portraitForArchetype(arch.id);
        app.draft.portraitManual = false;
      }
    }
    if (part === 'portrait') {
      const others = PORTRAIT_PRESETS.filter((p) => p.url !== app.draft.portrait);
      const chosen = pickRand(others.length ? others : PORTRAIT_PRESETS);
      app.draft.portrait = chosen.url;
      app.draft.portraitManual = true;
    }
    if (part === 'all' || part === 'stats') {
      app.draft.alloc = randomizeStatsForGen(app.draft.generation);
    }
    if (part === 'all' || part === 'temperament') {
      const others = TEMPERAMENTS.filter((t) => t.label !== app.draft.temperament);
      app.draft.temperament = pickRand(others.length ? others : TEMPERAMENTS).label;
    }
    if (part === 'all' || part === 'bio') {
      const pool = RAND_BIOS_BY_ARCH[app.draft.archetype] || RAND_BIOS_BY_ARCH.veteran;
      const others = pool.filter((b) => b !== app.draft.bio);
      app.draft.bio = pickRand(others.length ? others : pool);
    }
    if (part === 'all' || part === 'motive') {
      const others = RAND_MOTIVES.filter((m) => m !== app.draft.motive);
      app.draft.motive = pickRand(others.length ? others : RAND_MOTIVES);
    }
    renderLobby();
    syncLobbyDraftLive(true);
    audio.playDiceRoll();
    if (part === 'all') showToast('🎲 Rastgele direnişçi oluşturuldu!');
  }

  $('btnRandomizeChar').addEventListener('click', () => randomizeCharPart('all'));
  const openSavedProfilesModal = () => {
    syncDraftFullName();
    renderSavedProfilesModal();
    $('savedProfilesModal')?.classList.remove('hidden');
  };
  const closeSavedProfilesModal = () => $('savedProfilesModal')?.classList.add('hidden');
  $('btnSavedProfilesLobby')?.addEventListener('click', openSavedProfilesModal);
  $('btnCloseSavedProfiles')?.addEventListener('click', closeSavedProfilesModal);
  $('savedProfilesModal')?.addEventListener('click', (e) => {
    if (e.target === $('savedProfilesModal')) closeSavedProfilesModal();
  });
  $('btnSaveCharProfile')?.addEventListener('click', () => {
    syncDraftFullName();
    if (!app.draft.firstName?.trim() && !app.draft.name?.trim()) {
      showToast('Profili kaydetmek için önce karakterine bir isim yaz!');
      closeSavedProfilesModal();
      $('charFirstName')?.focus();
      return;
    }
    const { profiles, saved, updated } = upsertSavedProfile(app.savedProfiles, app.draft);
    if (!saved) {
      showToast('Profil kaydedilemedi.');
      return;
    }
    app.savedProfiles = profiles;
    persistSavedProfiles();
    renderLobby();
    showToast(updated
      ? `💾 "${saved.name}" profili güncellendi!`
      : `💾 "${saved.name}" profili tarayıcıya kaydedildi!`);
  });
  $('savedProfilesList')?.addEventListener('click', (e) => {
    const delBtn = e.target.closest('[data-delete-profile]');
    if (delBtn) {
      const id = delBtn.dataset.deleteProfile;
      const target = (app.savedProfiles || []).find((p) => p.id === id);
      app.savedProfiles = deleteSavedProfile(app.savedProfiles, id);
      persistSavedProfiles();
      renderLobby();
      if (target) showToast(`🗑️ "${target.name}" profili silindi.`);
      return;
    }
    const loadBtn = e.target.closest('[data-load-profile]');
    if (!loadBtn) return;
    if (app.draft.locked) {
      showToast('Başka profil yüklemek için önce karakter kilidini aç.');
      return;
    }
    const id = loadBtn.dataset.loadProfile;
    const found = (app.savedProfiles || []).find((p) => p.id === id);
    const nextDraft = draftFromSavedProfile(found);
    if (!nextDraft) return;
    app.draft = nextDraft;
    try { localStorage.setItem('yd_char_name', nextDraft.name); } catch { /* ignore */ }
    renderLobby();
    syncLobbyDraftLive(true);
    closeSavedProfilesModal();
    audio.playDiceRoll();
    showToast(`📂 "${nextDraft.name}" profili yüklendi!`);
  });
  $('lobbyScreen')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-rand-part]');
    if (!btn || btn.disabled) return;
    randomizeCharPart(btn.dataset.randPart);
  });

  $('lobbyRosterList')?.addEventListener('click', (e) => {
    const claimBtn = e.target.closest('[data-claim-char]');
    if (!claimBtn || app.role !== 'client') return;
    sendToHost({ type: 'claim_character', targetPlayerId: claimBtn.dataset.claimChar });
  });

  $('btnGatheringReady')?.addEventListener('click', () => {
    if (!app.gathering?.active) return;
    const isReady = app.gathering.readyIds.has(app.myPlayerId);
    if (app.role === 'host') {
      if (isReady) app.gathering.readyIds.delete(app.myPlayerId);
      else app.gathering.readyIds.add(app.myPlayerId);
      syncHostGatheringState();
      renderLobby();
    } else if (app.role === 'client') {
      sendToHost({ type: 'gathering_ready', ready: !isReady });
    }
  });

  const confirmAndLaunchResumed = (withIntro) => {
    if (app.role !== 'host' || !app.state) return;
    const sum = gatheringLaunchSummary(app.state.players, app.gathering);
    if (canStartChapterThree(app.state)) {
      hostLaunchResumedSession();
      return;
    }
    const notes = [];
    if (sum.missingNames.length > 0) notes.push(`⏳ Henüz bağlanmayan (${sum.missingNames.length}): ${sum.missingNames.join(', ')}`);
    if (sum.unreadyNames.length > 0) notes.push(`⌛ Bağlı ama hazır demeyen (${sum.unreadyNames.length}): ${sum.unreadyNames.join(', ')}`);
    const actionLabel = withIntro ? 'özet introyu başlatıp oyuna devam etmek' : 'introsuz direkt oyuna geçmek';
    const msg = notes.length > 0
      ? `${notes.join('\n')}\n\nYine de ${actionLabel} istediğine emin misin?`
      : `Tüm ekip bağlı ve hazır (${sum.readyCount}/${sum.total}). ${withIntro ? 'Özet introyu tüm masada başlatıp oyuna devam etmek' : 'Direkt oyuna devam etmek'} istiyor musun?`;
    if (!window.confirm(msg)) return;
    hostLaunchResumedSession({ withIntro });
  };
  $('btnLaunchWithIntro')?.addEventListener('click', () => confirmAndLaunchResumed(true));
  $('btnLaunchDirect')?.addEventListener('click', () => confirmAndLaunchResumed(false));
  $('chapterThreePrinciplesForm')?.addEventListener('submit', (event) => {
    event.preventDefault();
    const values = [...event.currentTarget.querySelectorAll('input')].map((input) => input.value);
    const principles = submittedPrinciples(values);
    if (!principles) {
      $('chapterThreeStatus').textContent = 'Birbirinden farklı üç ilke yaz.';
      return;
    }
    submitChapterThreePrinciples(principles);
  });
  $('chapterThreeClaimList')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-claim-three]');
    if (button) sendToHost({ type: 'claim_character', targetPlayerId: button.dataset.claimThree });
  });

  $('btnStartCampaign').addEventListener('click', () => {
    if (app.role === 'host') {
      if (!window.confirm('Kilitli profilleri GM denetimine gönderip operasyonu başlatmak istiyor musun?')) return;
      hostSubmitTurnToBridge({
        eventType: 'start_campaign',
        actions: [{
          playerId: app.myPlayerId,
          playerName: 'HOST',
          text: 'Tüm ekip sivil örtüyle (ateşli silah yok) araçta; hedef çatışmadan kaçınarak Sektör 04 Direniş HQ\'ya sessizce ulaşmak. Açılış sekansını başlat.'
        }]
      });
      return;
    }
    const allPlayers = Object.values(app.state?.players || {});
    const unlockedOthers = allPlayers.filter((p) => p.id !== app.myPlayerId && !p.locked);
    const totalCount = Math.max(1, allPlayers.length);
    const confirmMsg = unlockedOthers.length > 0
      ? `⚠ ${unlockedOthers.length} oyuncu henüz karakterini kilitlemedi (${unlockedOthers.map((p) => p.name).join(', ')}).\n\nYine de operasyonu başlatmak istediğine emin misin?`
      : `Tüm ekip hazır (${totalCount}/${totalCount}). Operasyonu başlatmak istediğine emin misin?`;
    if (!window.confirm(confirmMsg)) return;

    if (!app.draft.locked) {
      if (!app.draft.temperament?.trim()) {
        nudgeMissingTemperament();
        return;
      }
      app.draft.locked = true;
      pushMyCharacterUpdate();
    }
    if (app.role === 'solo' && app.state) {
      soloStartCampaign(app.state, app.myPlayerId);
      app.vnIndex = -1;
      renderAll();
    }
    showGameScreen();
    if ((app.state?.turnNumber || 0) <= 1) {
      openIntroSequence(false);
    }
  });

  // HUD controls
  $('btnToggleReady').addEventListener('click', () => toggleMyReady());
  $('actionInput').addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.key === 'Enter') toggleMyReady();
  });
  $('actionInput').addEventListener('input', (e) => {
    notifyMyTyping(Boolean(e.target.value.trim()));
    updateComposerNudge();
    saveComposerDraft();
  });
  $('styleChips')?.addEventListener('click', (e) => {
    if (e.target.closest('#btnInsertSpeech')) {
      insertSpeechIntoAction();
      return;
    }
    const chip = e.target.closest('.quick-chip[data-style]');
    if (!chip || chip.disabled) return;
    setActionStyle(chip.getAttribute('aria-pressed') === 'true' ? '' : chip.dataset.style);
    updateComposerNudge();
    saveComposerDraft();
  });
  $('soloQuickChips')?.addEventListener('click', (e) => {
    if (app.role !== 'solo') return;
    const chip = e.target.closest('.quick-chip[data-solo-fill]');
    if (!chip || chip.disabled) return;
    const input = $('actionInput');
    if (!input || input.disabled) return;
    const snippet = chip.dataset.soloFill || '';
    if (!snippet) return;
    const cur = input.value.trim();
    input.value = snippet.startsWith('/') && cur && !cur.startsWith('/') ? `${cur} ${snippet}` : snippet;
    input.focus();
    updateComposerNudge();
    saveComposerDraft();
  });
  $('campActivitySelect')?.addEventListener('change', (e) => {
    e.target.classList.toggle('is-active', Boolean(e.target.value));
    updateComposerNudge();
  });
  $('assistTargetSelect')?.addEventListener('change', (e) => {
    setAssistTarget(e.target.value);
    updateComposerNudge();
    saveComposerDraft();
  });
  $('composerItemHint')?.addEventListener('click', (e) => {
    const quickBtn = e.target.closest('[data-quick-use-item]');
    if (quickBtn) {
      queueItemUse(quickBtn.dataset.quickUseItem, quickBtn.dataset.quickUseTarget || app.myPlayerId);
      updateComposerNudge();
      return;
    }
    const pickBtn = e.target.closest('[data-quick-use-pick]');
    if (pickBtn) {
      app.givePickerFor = null;
      app.usePickerFor = pickBtn.dataset.quickUsePick;
      renderSquadAndSheet();
      $('myInventoryList')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  });
  // v4.48: "Oraya yürü" — yazıda geçen yere jetonu yürüt (çatışmada hareket oku koyar)
  $('composerWalkHint')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-walk-x]');
    if (!btn) return;
    const target = { x: Number(btn.dataset.walkX), y: Number(btn.dataset.walkY), label: btn.dataset.walkLabel || '' };
    if (isCommittedMoveActive()) previewTacticalMove(target, { approach: true });
    else setMyMoveIntent(target);
    updateComposerNudge();
  });
  $('actionInput').addEventListener('blur', () => {
    notifyMyTyping(false);
  });

  $('btnForceSubmitTurn').addEventListener('click', () => {
    if (app.role !== 'host') return;
    const me = app.state.players?.[app.myPlayerId];
    if (me) {
      const assistId = cleanAssistTarget(selectedAssistTarget(), app.myPlayerId, app.state.players);
      const composed = composeActionText();
      if (composed) {
        me.draftAction = composed;
        me.assistTarget = assistId;
        me.ready = true;
      }
    }
    const players = Object.values(app.state.players || {}).filter((p) => p.alive !== false);
    const actions = players.map((p) => ({
      playerId: p.id,
      playerName: p.name,
      cover: p.cover,
      coverIntent: p.afk ? null : (p.coverIntent ?? null),
      ...(p.afk || !cleanMoveIntent(p.moveIntent) ? {} : { moveIntent: cleanMoveIntent(p.moveIntent) }),
      ...(p.afk || !cleanAssistTarget(p.assistTarget, p.id, app.state.players) ? {} : { assistTarget: cleanAssistTarget(p.assistTarget, p.id, app.state.players) }),
      text: p.afk
        ? '(AFK — geçici olarak pasif, grubu takip ediyor)'
        : (p.draftAction || '(Pozisyonunu koruyor / bekliyor)')
    }));
    hostSubmitTurnToBridge({ eventType: 'player_turn', actions });
  });

  // Click inventory item -> insert into action composer
  $('myInventoryList').addEventListener('click', (e) => {
    // Item use controls (Kullan → pick target → queued for this turn)
    const openBtn = e.target.closest('[data-use-open]');
    const targetBtn = e.target.closest('[data-use-target]');
    const giveOpenBtn = e.target.closest('[data-give-open]');
    const giveTargetBtn = e.target.closest('[data-give-target]');
    const dropBtn = e.target.closest('[data-drop-item]');
    const stashPutBtn = e.target.closest('[data-stash-put]');
    if (stashPutBtn) {
      app.usePickerFor = null;
      app.givePickerFor = null;
      putItemInStash(stashPutBtn.dataset.stashPut, stashPutBtn.dataset.stashName || '');
      return;
    }
    if (dropBtn) {
      app.usePickerFor = null;
      app.givePickerFor = null;
      dropInventoryItem(dropBtn.dataset.dropItem, dropBtn.dataset.dropName || '');
      return;
    }
    if (openBtn) {
      app.givePickerFor = null;
      app.usePickerFor = openBtn.dataset.useOpen;
      renderSquadAndSheet();
      return;
    }
    if (targetBtn) {
      app.usePickerFor = null;
      queueItemUse(targetBtn.dataset.useItem, targetBtn.dataset.useTarget);
      return;
    }
    if (e.target.closest('[data-use-close]')) {
      app.usePickerFor = null;
      renderSquadAndSheet();
      return;
    }
    if (e.target.closest('[data-use-cancel]')) {
      queueItemUse(null, null);
      return;
    }
    if (giveOpenBtn) {
      app.usePickerFor = null;
      app.givePickerFor = giveOpenBtn.dataset.giveOpen;
      renderSquadAndSheet();
      return;
    }
    if (giveTargetBtn) {
      app.givePickerFor = null;
      transferItemToTeammate(giveTargetBtn.dataset.giveItem, giveTargetBtn.dataset.giveTarget);
      return;
    }
    if (e.target.closest('[data-give-close]')) {
      app.givePickerFor = null;
      renderSquadAndSheet();
      return;
    }
    const card = e.target.closest('[data-inv-name]');
    if (!card) return;
    const input = $('actionInput');
    if (input.disabled) return;
    const name = card.dataset.invName;
    const type = card.dataset.invType;
    const snippet = type === 'weapon'
      ? `${name} ile ateş ediyorum: `
      : `${name} kullanıyorum: `;
    input.value = input.value.trim() ? `${input.value.trim()} ${snippet}` : snippet;
    input.focus();
    updateComposerNudge();
    saveComposerDraft();
  });

  // In-game Profile Editor Modal (Name, Bio, Portrait)
  function renderProfilePortraitStrip() {
    const strip = $('profilePortraitStrip');
    if (!strip) return;
    const active = app.profilePortraitDraft || PORTRAIT_PRESETS[0].url;
    strip.innerHTML = PORTRAIT_PRESETS.map((pt) => `
      <button type="button" class="portrait-opt ${active === pt.url ? 'selected' : ''}" data-profile-portrait="${pt.url}" title="${escapeHtml(pt.label)}">
        <img src="${pt.url}" alt="${escapeHtml(pt.label)}" />
      </button>
    `).join('');
  }

  function openProfileModal() {
    const me = app.state?.players?.[app.myPlayerId];
    if (!me) return;
    $('profileNameInput').value = me.name || app.draft.name || '';
    if ($('profileTemperamentInput')) $('profileTemperamentInput').value = me.temperament || app.draft.temperament || '';
    $('profileGenderInput').value = cleanCharacterGender(me.gender);
    $('profileBioInput').value = me.bio || app.draft.bio || '';
    if ($('profileMotiveInput')) $('profileMotiveInput').value = me.motive || app.draft.motive || '';
    const principles = characterPrinciples(me);
    ['profilePrincipleInput', 'profilePrinciple2', 'profilePrinciple3'].forEach((id, i) => { $(id).value = principles[i] || ''; });
    app.profilePortraitDraft = me.portrait || portraitForArchetype(me.archetypeId);
    renderProfilePortraitStrip();
    $('profileModal')?.classList.remove('hidden');
    $('profileNameInput')?.focus();
  }

  function closeProfileModal() {
    $('profileModal')?.classList.add('hidden');
  }

  function saveProfileModal() {
    const name = ($('profileNameInput')?.value || '').trim().slice(0, 64);
    if (!name) {
      showToast('Karakterine bir ad/kod adı yaz!');
      $('profileNameInput')?.focus();
      return;
    }
    const split = splitCharacterName(name);
    const bio = ($('profileBioInput')?.value || '').trim().slice(0, 600);
    const temperament = ($('profileTemperamentInput')?.value || '').trim().slice(0, 48);
    const motive = ($('profileMotiveInput')?.value || '').trim().slice(0, 220);
    const principles = characterPrinciples({ principles: ['profilePrincipleInput', 'profilePrinciple2', 'profilePrinciple3'].map((id) => $(id).value) });
    app.draft.name = name;
    app.draft.firstName = split.firstName;
    app.draft.lastName = split.lastName;
    app.draft.callsign = split.callsign;
    app.draft.temperament = temperament;
    app.draft.gender = cleanCharacterGender($('profileGenderInput').value);
    app.draft.bio = bio;
    app.draft.motive = motive;
    app.draft.principles = principles;
    if (app.profilePortraitDraft) {
      app.draft.portrait = app.profilePortraitDraft;
      app.draft.portraitManual = true;
    }
    try { localStorage.setItem('yd_char_name', name); } catch { /* ignore */ }
    if (pushMyCharacterUpdate()) {
      closeProfileModal();
      showToast('✓ Karakter profili güncellendi!');
    }
  }

  $('btnToggleStats')?.addEventListener('click', () => {
    app.statsCollapsed = !app.statsCollapsed;
    try { localStorage.setItem('yd_stats_collapsed', app.statsCollapsed ? '1' : '0'); } catch { /* ignore */ }
    renderSquadAndSheet();
  });
  $('btnEditProfile')?.addEventListener('click', openProfileModal);
  $('btnCloseProfile')?.addEventListener('click', closeProfileModal);
  $('btnCancelProfile')?.addEventListener('click', closeProfileModal);
  $('btnSaveProfile')?.addEventListener('click', saveProfileModal);
  $('btnRandProfileName')?.addEventListener('click', () => {
    $('profileNameInput').value = makeRandomCharName();
    audio.playDiceRoll();
  });
  $('profilePortraitStrip')?.addEventListener('click', (e) => {
    const opt = e.target.closest('[data-profile-portrait]');
    if (!opt) return;
    app.profilePortraitDraft = opt.dataset.profilePortrait;
    renderProfilePortraitStrip();
  });
  $('profileModal')?.addEventListener('click', (e) => {
    if (e.target === $('profileModal')) closeProfileModal();
  });
  $('profileNameInput')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') saveProfileModal();
  });

  async function handleBioPolishClick({ textareaId, motiveId, btnId, undoBtnId, undoKey, onApply }) {
    const ta = $(textareaId);
    const motiveEl = motiveId ? $(motiveId) : null;
    const btn = $(btnId);
    const undoBtn = $(undoBtnId);
    if (!ta || !btn) return;
    const rawBio = ta.value.trim();
    const rawMotive = motiveEl ? motiveEl.value.trim() : '';
    if (!rawBio && !rawMotive) {
      showToast('Önce Hikâye veya Direnişe Katılma Amacı kutusuna en az birkaç kelime yaz!');
      ta.focus();
      return;
    }
    const prevText = btn.textContent;
    btn.disabled = true;
    btn.textContent = '✨ Yazılıyor...';
    const me = app.state?.players?.[app.myPlayerId];
    const gen = GENERATIONS.find((g) => g.id === (me?.generationId || app.draft.generation));
    const arch = ARCHETYPES.find((a) => a.id === (me?.archetypeId || app.draft.archetype));
    const isProfile = textareaId === 'profileBioInput';
    const res = await requestBioPolish({
      name: (isProfile ? $('profileNameInput')?.value : formatCharacterName($('charFirstName')?.value, $('charLastName')?.value, $('charCallsign')?.value)) || me?.name || app.draft.name,
      age: me?.age || app.draft.age,
      generation: gen?.label || me?.generation || '',
      archetype: arch?.label || me?.archetype || '',
      temperament: (isProfile ? $('profileTemperamentInput')?.value : app.draft.temperament) || me?.temperament || '',
      motive: rawMotive,
      bio: rawBio
    });
    btn.disabled = false;
    btn.textContent = prevText;
    if (!res?.ok || !res.bio) {
      showToast(res?.error || 'Hikâye ve amaç zenginleştirilemedi.');
      return;
    }
    app[undoKey] = { bio: ta.value, motive: motiveEl ? motiveEl.value : null };
    undoBtn?.classList.remove('hidden');
    ta.value = res.bio;
    if (motiveEl && typeof res.motive === 'string' && res.motive.trim()) {
      motiveEl.value = res.motive;
    }
    onApply?.(res.bio, motiveEl ? motiveEl.value : undefined);
    showToast('✨ Hikâye ve amaç evren lore\'una uyarlandı! Beğenmezsen ↺ ile geri alabilirsin.');
  }

  $('btnPolishCharBio')?.addEventListener('click', () => {
    if (app.draft.locked) return;
    handleBioPolishClick({
      textareaId: 'charBio',
      motiveId: 'charMotive',
      btnId: 'btnPolishCharBio',
      undoBtnId: 'btnUndoCharBio',
      undoKey: 'charBioUndo',
      onApply: (bio, motive) => {
        app.draft.bio = bio;
        if (typeof motive === 'string') app.draft.motive = motive;
      }
    });
  });
  $('btnUndoCharBio')?.addEventListener('click', () => {
    if (app.draft.locked || app.charBioUndo === null) return;
    const prev = typeof app.charBioUndo === 'string' ? { bio: app.charBioUndo, motive: null } : app.charBioUndo;
    $('charBio').value = prev.bio;
    app.draft.bio = prev.bio;
    if (prev.motive !== null && $('charMotive')) {
      $('charMotive').value = prev.motive;
      app.draft.motive = prev.motive;
    }
    app.charBioUndo = null;
    $('btnUndoCharBio')?.classList.add('hidden');
  });

  $('btnPolishProfileBio')?.addEventListener('click', () => {
    handleBioPolishClick({
      textareaId: 'profileBioInput',
      motiveId: 'profileMotiveInput',
      btnId: 'btnPolishProfileBio',
      undoBtnId: 'btnUndoProfileBio',
      undoKey: 'profileBioUndo'
    });
  });
  $('btnUndoProfileBio')?.addEventListener('click', () => {
    if (app.profileBioUndo === null) return;
    const prev = typeof app.profileBioUndo === 'string' ? { bio: app.profileBioUndo, motive: null } : app.profileBioUndo;
    $('profileBioInput').value = prev.bio;
    if (prev.motive !== null && $('profileMotiveInput')) {
      $('profileMotiveInput').value = prev.motive;
    }
    app.profileBioUndo = null;
    $('btnUndoProfileBio')?.classList.add('hidden');
  });

  // Visual Novel Stage Controls, Log Modal & Clickable NPC Popups
  $('btnVnPrev')?.addEventListener('click', () => stepVn(-1));
  $('btnVnNext')?.addEventListener('click', () => stepVn(1));
  $('btnVnLatest')?.addEventListener('click', () => jumpVnLatest());
  $('btnToggleVnCollapse')?.addEventListener('click', () => {
    app.vnCollapsed = !app.vnCollapsed;
    renderVnDialogue();
  });
  $('vnText')?.addEventListener('click', (e) => {
    if (e.target.closest('[data-npc-id], button, a')) return;
    if (window.getSelection?.().toString()) return;
    const entries = getStoryEntries();
    if (app.vnIndex < entries.length - 1) stepVn(1);
  });
  $('btnOpenLog')?.addEventListener('click', openLogModal);
  $('btnCloseLog')?.addEventListener('click', closeLogModal);
  $('logModal')?.addEventListener('click', (e) => {
    if (e.target === $('logModal')) closeLogModal();
  });
  $('btnCloseNpc')?.addEventListener('click', closeNpcModal);
  $('npcModal')?.addEventListener('click', (e) => {
    if (e.target === $('npcModal')) closeNpcModal();
  });

  // Teammate Loadout Inspector & Shared Team Stash Modals
  $('btnCloseTeammate')?.addEventListener('click', closeTeammateModal);
  $('teammateModal')?.addEventListener('click', (e) => {
    if (e.target === $('teammateModal')) closeTeammateModal();
  });
  $('btnOpenStash')?.addEventListener('click', openStashModal);
  $('btnCloseStash')?.addEventListener('click', closeStashModal);
  $('stashModal')?.addEventListener('click', (e) => {
    if (e.target === $('stashModal')) closeStashModal();
  });
  $('stashModalBody')?.addEventListener('click', (e) => {
    const takeBtn = e.target.closest('[data-stash-take]');
    if (takeBtn && !takeBtn.disabled) {
      takeItemFromStash(takeBtn.dataset.stashTake, takeBtn.dataset.stashName || '');
      return;
    }
    const putBtn = e.target.closest('[data-stash-put]');
    if (putBtn && !putBtn.disabled) {
      putItemInStash(putBtn.dataset.stashPut, putBtn.dataset.stashName || '');
    }
  });

  // Map Tactical Ping & Battlemap Action button delegation
  document.addEventListener('click', (e) => {
    const mapExampleBtn = e.target.closest('[data-map-action-example]');
    if (mapExampleBtn) {
      if (insertMapActionExample(Number(mapExampleBtn.dataset.mapActionExample))) {
        closeMapModal();
        const input = $('actionInput');
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      }
      return;
    }
    if (e.target.closest('[data-clear-map-action]')) {
      setComposerMapTarget(null);
      return;
    }
    const interactBtn = e.target.closest('[data-interact-target]');
    if (interactBtn) {
      e.stopPropagation();
      interactWith(interactBtn.dataset.interactTarget);
      return;
    }
    const moveBtn = e.target.closest('[data-move-x]');
    if (moveBtn) {
      e.stopPropagation();
      const target = {
        x: Number(moveBtn.dataset.moveX),
        y: Number(moveBtn.dataset.moveY),
        label: moveBtn.dataset.moveLabel || ''
      };
      if (isCommittedMoveActive()) {
        if (previewTacticalMove(target, { approach: true })) closeTacticalInspectModal();
        else showToast('Erişilebilir bir hedef karesi yok.');
      } else setMyMoveIntent(target);
      return;
    }
    const pingBtn = e.target.closest('[data-ping-mode]');
    if (pingBtn) {
      e.stopPropagation();
      sendMapPing(pingBtn.dataset.pingMode, pingBtn.dataset.pingTarget, pingBtn.dataset.pingLabel);
      return;
    }
    const inspectTacBtn = e.target.closest('[data-inspect-tactical]');
    if (inspectTacBtn) {
      e.stopPropagation();
      openTacticalInspectModal(inspectTacBtn.dataset.inspectTactical);
      return;
    }
    const tacActionBtn = e.target.closest('[data-tac-action]');
    if (tacActionBtn) {
      e.stopPropagation();
      const input = $('actionInput');
      if (!input || input.disabled) {
        showToast('Şu an hamle yazılamıyor.');
        return;
      }
      const snippet = tacActionBtn.dataset.tacAction || '';
      input.value = input.value.trim() ? `${input.value.trim()} ${snippet}` : snippet;
      setComposerMapTarget(null);
      closeTacticalInspectModal();
      closeMapModal();
      input.focus();
      notifyMyTyping(true);
      return;
    }
  });

  // Promotion Modal
  $('promoAlertWrap')?.addEventListener('click', (e) => {
    if (e.target.closest('#btnOpenPromotion')) openPromotionModal();
  });
  $('btnClosePromotion')?.addEventListener('click', closePromotionModal);
  $('promotionModal')?.addEventListener('click', (e) => {
    if (e.target === $('promotionModal')) closePromotionModal();
  });
  $('promotionModalBody')?.addEventListener('click', (e) => {
    const statBtn = e.target.closest('[data-promo-stat]');
    if (statBtn && !statBtn.disabled) {
      app.promoSelectedStat = statBtn.dataset.promoStat;
      renderPromotionModal();
      return;
    }
    const perkBtn = e.target.closest('[data-promo-perk]');
    if (perkBtn && !perkBtn.disabled) {
      app.promoSelectedPerk = perkBtn.dataset.promoPerk;
      renderPromotionModal();
      return;
    }
    if (e.target.closest('#btnCancelPromotion')) {
      closePromotionModal();
      return;
    }
    if (e.target.closest('#btnConfirmPromotion')) {
      submitPromotionClaim();
    }
  });
  document.addEventListener('click', (e) => {
    const npcBtn = e.target.closest('[data-npc-id]');
    if (npcBtn && npcBtn.dataset.npcId && !e.target.closest('[data-play-video]')) {
      e.stopPropagation();
      closeTacticalInspectModal();
      openNpcModal(npcBtn.dataset.npcId);
      return;
    }
    const vidBtn = e.target.closest('#npcModal [data-play-video]');
    if (vidBtn) {
      closeNpcModal();
      const url = resolveMediaUrl(vidBtn.dataset.playVideo);
      $('lightboxImg').classList.add('hidden');
      const lv = $('lightboxVideo');
      lv.classList.remove('hidden');
      lv.controls = true;
      lv.src = url;
      lv.muted = false;
      audio.applyVideoVolumes();
      lv.play().catch(() => {});
      $('lightbox').classList.remove('hidden');
    }
  });
  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (document.activeElement === $('vnRecentStrip')) return;
    if ($('gameScreen')?.classList.contains('hidden')) return;
    const anyModalOpen = ['logModal', 'npcModal', 'tacticalInspectModal', 'promotionModal', 'teammateModal', 'stashModal', 'mapModal', 'profileModal', 'recapModal', 'sessionSummaryModal', 'savesModal', 'savedProfilesModal', 'hostLaunchModal', 'patchNotes', 'rulesModal', 'lightbox', 'introOverlay', 'creditsOverlay', 'chapterThreeScreen']
      .some((id) => $(id) && !$(id).classList.contains('hidden'));
    if (anyModalOpen) return;
    if (e.key === 'ArrowRight' || e.key === ' ') {
      const entries = getStoryEntries();
      if (app.vnIndex < entries.length - 1) {
        e.preventDefault();
        stepVn(1);
      }
    } else if (e.key === 'ArrowLeft') {
      if (app.vnIndex > 0) {
        e.preventDefault();
        stepVn(-1);
      }
    }
  });

  $('btnStagePlayPause').addEventListener('click', () => {
    const vid = $('stageVideo');
    if (vid.paused) {
      vid.play().catch(() => {});
      $('btnStagePlayPause').textContent = '⏸️';
    } else {
      vid.pause();
      $('btnStagePlayPause').textContent = '▶️';
    }
  });

  $('btnStageMute').addEventListener('click', () => {
    const vid = $('stageVideo');
    vid.muted = !vid.muted;
    audio.applyVideoVolumes();
    $('btnStageMute').textContent = vid.muted ? '🔇 Klip Sesi' : '🔊 Klip Sesi';
  });

  $('tabCodex').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-play-video]');
    if (!btn) return;
    const url = resolveMediaUrl(btn.dataset.playVideo);
    $('lightboxImg').classList.add('hidden');
    const lv = $('lightboxVideo');
    lv.classList.remove('hidden');
    lv.controls = true;
    lv.src = url;
    lv.muted = false;
    lv.play().catch(() => {});
    $('lightbox').classList.remove('hidden');
  });

  // Personal local-only Field Notes inside Codex tab
  const notesInput = $('personalFieldNotes');
  const notesStatus = $('fieldNotesStatus');
  const notesBody = $('fieldNotesBody');
  const notesToggle = $('btnToggleFieldNotes');
  if (notesInput) {
    notesInput.value = loadPersonalFieldNotes();
    let notesSaveTimer = null;
    notesInput.addEventListener('input', () => {
      savePersonalFieldNotes(notesInput.value);
      if (notesStatus) {
        notesStatus.textContent = '✓ Kaydedildi';
        notesStatus.classList.add('is-saved');
        clearTimeout(notesSaveTimer);
        notesSaveTimer = setTimeout(() => {
          notesStatus.textContent = '🔒 Yerel';
          notesStatus.classList.remove('is-saved');
        }, 1200);
      }
    });
  }
  if (notesToggle && notesBody) {
    let collapsed = false;
    try { collapsed = localStorage.getItem(FIELD_NOTES_COLLAPSED_KEY) === '1'; } catch { /* ignore */ }
    const syncNotesCollapse = () => {
      notesBody.classList.toggle('hidden', collapsed);
      notesToggle.textContent = collapsed ? '📝 KİŞİSEL SAHA NOTLARIM ▸' : '📝 KİŞİSEL SAHA NOTLARIM ▾';
      notesToggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    };
    syncNotesCollapse();
    notesToggle.addEventListener('click', () => {
      collapsed = !collapsed;
      try { localStorage.setItem(FIELD_NOTES_COLLAPSED_KEY, collapsed ? '1' : '0'); } catch { /* ignore */ }
      syncNotesCollapse();
    });
  }

  // Tabs + Private Whisper Alert Banner
  const activateRightTab = (tabName) => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
    app.activeTab = tabName;
    $('tabWhispers').classList.toggle('hidden', app.activeTab !== 'whispers');
    $('tabMap').classList.toggle('hidden', app.activeTab !== 'map');
    $('tabCodex').classList.toggle('hidden', app.activeTab !== 'codex');
    $('tabUnits')?.classList.toggle('hidden', app.activeTab !== 'units');
    $('tabInitiative')?.classList.toggle('hidden', app.activeTab !== 'initiative');
    if (app.activeTab === 'whispers') {
      app.unreadWhispers = 0;
      clearWhisperAlert();
      renderWhispers();
    } else if (app.activeTab === 'map') {
      app.unreadMapPing = false;
      renderMap();
    } else if (app.activeTab === 'codex') {
      app.unreadCodex = false;
      renderCodex();
    } else if (app.activeTab === 'units') {
      renderUnitsPanel();
    }
  };
  // v4.60: takım kartının üstüne gelince krokideki jetonu (araçtaysa araç rozetini) parlat
  const linkSquadToken = (id) => {
    document.querySelectorAll('.tac-token.is-linked, .vehicle-crew-badge.is-linked, .tac-pill.is-linked').forEach((el) => el.classList.remove('is-linked'));
    if (!id) return;
    document.querySelectorAll('.tac-token[data-tac-id], .vehicle-crew-badge[data-crew-ids]').forEach((el) => {
      const ids = el.dataset.crewIds ? el.dataset.crewIds.split(' ') : [el.dataset.tacId];
      if (ids.includes(id)) el.classList.add('is-linked');
    });
    document.querySelectorAll('.tac-pill[data-label-of]').forEach((el) => {
      if (el.dataset.labelOf === id) el.classList.add('is-linked');
    });
  };
  $('hudSquadList')?.addEventListener('mouseover', (e) => linkSquadToken(e.target.closest('[data-squad-id]')?.dataset.squadId || null));
  $('hudSquadList')?.addEventListener('mouseleave', () => linkSquadToken(null));
  // v4.60: Birlikler listesinde satıra tıklamak jetonu krokide seçer (küçük kart açılır, sekme değişmez)
  $('unitsList')?.addEventListener('click', (e) => {
    const row = e.target.closest('[data-unit-id]');
    if (!row) return;
    app.selectedTacticalItem = row.dataset.unitId;
    renderTacticalMap();
    renderMapModal();
  });
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => activateRightTab(btn.dataset.tab));
  });
  $('btnOpenWhisperAlert')?.addEventListener('click', () => {
    activateRightTab('whispers');
    const list = $('whisperList');
    if (list) list.scrollTop = 0;
    const pane = $('tabWhispers');
    if (pane) {
      pane.classList.remove('whisper-flash');
      void pane.offsetWidth;
      pane.classList.add('whisper-flash');
    }
  });
  $('btnDismissWhisperAlert')?.addEventListener('click', () => clearWhisperAlert());
  $('whisperList')?.addEventListener('click', () => {
    if (app.whisperAlertCount > 0) clearWhisperAlert();
  });

  // Map click, pinned tactical controls, modal expand & local/world subtab toggle
  $('btnExpandTactical')?.addEventListener('click', () => openMapModal('tactical'));
  $('btnToggleStageLayout')?.addEventListener('click', () => {
    app.stageLayoutPref = isTacticalStage() ? 'scene' : 'map';
    renderTacticalMap();
  });
  $('btnToggleTactical')?.addEventListener('click', () => {
    const tm = app.state?.tacticalMap || null;
    const currentlyCollapsed = app.tacticalCollapsed !== null ? app.tacticalCollapsed : !tm;
    app.tacticalCollapsed = !currentlyCollapsed;
    renderTacticalMap();
  });
  $('btnExpandMap')?.addEventListener('click', () => openMapModal(app.mapMode));
  $('btnCloseMap')?.addEventListener('click', closeMapModal);
  $('mapModal')?.addEventListener('click', (e) => {
    if (e.target === $('mapModal')) closeMapModal();
  });
  $('btnCloseTacticalInspect')?.addEventListener('click', closeTacticalInspectModal);
  $('tacticalInspectModal')?.addEventListener('click', (e) => {
    if (e.target === $('tacticalInspectModal')) closeTacticalInspectModal();
    const plBtn = e.target.closest('[data-inspect-player]');
    if (plBtn && plBtn.dataset.inspectPlayer) {
      closeTacticalInspectModal();
      openTeammateModal(plBtn.dataset.inspectPlayer);
    }
  });

  const toggleMoveMode = () => {
    if (!app.state?.tacticalMap || app.state.phase !== 'playing') {
      showToast('Hareket oku yalnızca Oyuncu Turu ve aktif saha krokisi varken kullanılabilir.');
      return;
    }
    app.moveIntentMode = !app.moveIntentMode;
    syncMoveIntentControls();
    if (app.moveIntentMode) showToast('🎯 Krokide ilerlemek istediğin noktaya tıkla (veya Shift+Tıkla).');
  };
  $('btnToggleMoveMode')?.addEventListener('click', toggleMoveMode);
  $('btnThrowStone')?.addEventListener('click', toggleThrowMode);
  $('btnThrowStoneModal')?.addEventListener('click', toggleThrowMode);
  $('btnToggleMoveModeModal')?.addEventListener('click', toggleMoveMode);
  $('btnClearMoveIntent')?.addEventListener('click', () => setMyMoveIntent(null));
  $('btnClearMoveIntentModal')?.addEventListener('click', () => setMyMoveIntent(null));

  const tryPlaceMoveIntentFromClick = (e, svg) => {
    if (!app.state?.tacticalMap || app.state.phase !== 'playing') return false;
    if (!app.moveIntentMode && !e.shiftKey) return false;
    const local = tacticalPointFromEvent(svg, e);
    if (!local) return false;
    const tacEl = e.target.closest('[data-tac-id]');
    const label = tacEl && tacEl.dataset.tacId !== app.myPlayerId ? (tacEl.dataset.tacLabel || '') : '';
    const target = { x: local.x, y: local.y, label };
    if (isCommittedMoveActive()) previewTacticalMove(target);
    else setMyMoveIntent(target);
    return true;
  };

  const handleTacticalItemPick = (e) => {
    const tacEl = e.target.closest('[data-tac-id]');
    if (!tacEl) return;
    app.selectedTacticalItem = tacEl.dataset.tacId;
    setComposerMapTarget(tacEl.dataset.tacId);
    renderTacticalMap();
    renderMapModal();
  };
  const handleLocalNodePick = (e) => {
    const nodeEl = e.target.closest('[data-node]');
    if (!nodeEl) return;
    app.selectedMapNode = nodeEl.dataset.node;
    renderMap();
  };
  const handleWorldSectorPick = (e) => {
    const secEl = e.target.closest('[data-world-sector]');
    if (!secEl) return;
    app.selectedWorldSector = secEl.dataset.worldSector;
    renderWorldMap();
    renderMapModal();
  };
  let suppressNextTacClick = false;
  let tacDrag = null;

  const svgPointFromEvent = (svg, e) => {
    const local = tacticalPointFromEvent(svg, e, { allowOutside: true });
    if (!local) return null;
    return {
      x: Math.max(3, Math.min(97, local.x)),
      y: Math.max(4, Math.min(62, local.y))
    };
  };

  const getMyTacticalCoords = () => {
    const tm = app.state?.tacticalMap;
    if (!tm) return null;
    const myActor = resolveTacticalActors(tm).find((a) => a.isMe);
    if (!myActor || !Number.isFinite(Number(myActor.x)) || !Number.isFinite(Number(myActor.y))) return null;
    return { x: Number(myActor.x), y: Number(myActor.y) };
  };

  const bindTacticalPointerTools = (svg, isLarge) => {
    if (!svg) return;
    const clearHover = () => {
      const g = svg.querySelector('.tac-hover-ruler');
      if (g) g.innerHTML = '';
    };
    const clearDragPreview = () => {
      const g = svg.querySelector('.tac-drag-preview');
      if (g) g.innerHTML = '';
    };

    // v4.73: etiket ayrı katmanda: üstüne gelinen jetonun gizli etiketini aç
    const hoverLabel = (id) => {
      svg.querySelectorAll('.tac-pill.is-hover').forEach((el) => el.classList.remove('is-hover'));
      if (id) svg.querySelectorAll('.tac-pill[data-label-of]').forEach((el) => { if (el.dataset.labelOf === id) el.classList.add('is-hover'); });
    };
    svg.addEventListener('pointerover', (e) => {
      hoverLabel(e.target.closest?.('.tac-token[data-tac-id]')?.dataset.tacId || null);
      if (tacDrag) return;
      if (isLarge && app.modalMapMode !== 'tactical') return;
      const el = e.target.closest?.('[data-tac-id]');
      if (!el || el.dataset.tacId === app.myPlayerId) {
        clearHover();
        return;
      }
      const tx = Number(el.dataset.tacX);
      const ty = Number(el.dataset.tacY);
      const myPt = getMyTacticalCoords();
      const g = svg.querySelector('.tac-hover-ruler');
      if (!g || !myPt || !Number.isFinite(tx) || !Number.isFinite(ty)) {
        clearHover();
        return;
      }
      g.innerHTML = buildRangeRulerSvg(myPt, { x: tx, y: ty }, el.dataset.tacLabel || '', isLarge || isTacticalStage());
    });

    svg.addEventListener('pointerleave', () => {
      hoverLabel(null);
      clearHover();
    });

    svg.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      if (isLarge && app.modalMapMode !== 'tactical') return;
      if (!app.state?.tacticalMap || app.state.phase !== 'playing') return;
      if (app.state.players?.[app.myPlayerId]?.alive === false) return;
      const el = e.target.closest?.('[data-tac-id]');
      if (!el || el.dataset.tacId !== app.myPlayerId) return;
      const fromPt = getMyTacticalCoords();
      if (!fromPt) return;
      clearHover();
      try { svg.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
      tacDrag = {
        svg,
        pointerId: e.pointerId,
        fromPt,
        moved: false,
        lastPt: fromPt,
        lastLabel: '',
        isLarge
      };
    });

    svg.addEventListener('pointermove', (e) => {
      if (!tacDrag || tacDrag.svg !== svg || tacDrag.pointerId !== e.pointerId) return;
      const pt = svgPointFromEvent(svg, e);
      if (!pt) return;
      if (Math.hypot(pt.x - tacDrag.fromPt.x, pt.y - tacDrag.fromPt.y) > 3) {
        tacDrag.moved = true;
      }
      if (!tacDrag.moved) return;
      let targetLabel = '';
      if (typeof document.elementsFromPoint === 'function') {
        const stack = document.elementsFromPoint(e.clientX, e.clientY);
        for (const node of stack) {
          const hit = node?.closest?.('[data-tac-id]');
          if (hit && hit.dataset.tacId !== app.myPlayerId) {
            targetLabel = hit.dataset.tacLabel || '';
            break;
          }
        }
      }
      tacDrag.lastPt = pt;
      tacDrag.lastLabel = targetLabel;
      // Çatışmada önizleme köprünün koyacağı yeri gösterir (menzil çemberi + siper kenarı)
      const committed = previewMyCommittedMove(pt);
      // v4.37 keşif: çatışma dışında da varış noktası + yoldaki tehlike uyarısı
      const explore = committed ? null : previewExploreMove(pt);
      const resolved = committed || explore;
      const shown = resolved ? { x: resolved.x, y: resolved.y } : pt;
      const risk = explore ? [...explore.zones, ...explore.watchers][0] : '';
      const shownLabel = risk ? `⚠ ${risk}` : (resolved?.blockedBy && !targetLabel ? resolved.blockedBy : targetLabel);
      const g = svg.querySelector('.tac-drag-preview');
      if (g) g.innerHTML = buildDragMovePreviewSvg(tacDrag.fromPt, shown, shownLabel, isLarge || isTacticalStage(), committed ? committed.budgetM : null, resolved?.path || null);
    });

    const finishDrag = (e) => {
      if (!tacDrag || tacDrag.svg !== svg || tacDrag.pointerId !== e.pointerId) return;
      const finished = tacDrag;
      tacDrag = null;
      try { svg.releasePointerCapture?.(e.pointerId); } catch { /* ignore */ }
      clearDragPreview();
      if (e.type === 'pointerup' && finished.moved) {
        suppressNextTacClick = true;
        setTimeout(() => { suppressNextTacClick = false; }, 120);
        const target = { x: finished.lastPt.x, y: finished.lastPt.y, label: finished.lastLabel };
        if (isCommittedMoveActive()) previewTacticalMove(target);
        else setMyMoveIntent(target);
      }
    };
    svg.addEventListener('pointerup', finishDrag);
    svg.addEventListener('pointercancel', finishDrag);
  };

  bindTacticalPointerTools($('tacticalMapSvg'), false);
  bindTacticalPointerTools($('mapModalSvg'), true);
  bindKeyboardMovement();

  const previewEmptyMapPoint = (event, svg) => {
    if (event.target.closest('[data-tac-id]')) return false;
    return previewTacticalMove(tacticalPointFromEvent(svg, event));
  };

  $('tacticalMapSvg')?.addEventListener('click', (e) => {
    if (suppressNextTacClick) return;
    if (tryThrowFromClick(e, $('tacticalMapSvg'))) return;
    if (tryPlaceMoveIntentFromClick(e, $('tacticalMapSvg'))) return;
    if (previewEmptyMapPoint(e, $('tacticalMapSvg'))) return;
    handleTacticalItemPick(e);
  });
  $('mapSvg').addEventListener('click', handleLocalNodePick);
  $('mapNodeInfo')?.addEventListener('click', handleLocalNodePick);
  const activateAtlasNode = (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('.atlas-node')) {
      e.preventDefault();
      handleLocalNodePick(e);
      const nodeId = app.selectedMapNode;
      [...e.currentTarget.querySelectorAll('.atlas-node')].find(el => el.dataset.node === nodeId)?.focus();
    }
  };
  $('mapSvg').addEventListener('keydown', activateAtlasNode);
  $('mapModalSvg')?.addEventListener('keydown', activateAtlasNode);
  $('worldMapSvg').addEventListener('click', handleWorldSectorPick);
  $('mapModalSvg')?.addEventListener('click', (e) => {
    if (suppressNextTacClick) return;
    if (app.modalMapMode === 'tactical' && tryThrowFromClick(e, $('mapModalSvg'))) return;
    if (app.modalMapMode === 'tactical' && tryPlaceMoveIntentFromClick(e, $('mapModalSvg'))) return;
    if (app.modalMapMode === 'tactical' && previewEmptyMapPoint(e, $('mapModalSvg'))) return;
    handleTacticalItemPick(e);
    handleLocalNodePick(e);
    handleWorldSectorPick(e);
  });
  const handleMapRightClickPing = (e) => {
    const tacEl = e.target.closest('[data-tac-id]');
    if (tacEl) {
      e.preventDefault();
      sendMapPing('tactical', tacEl.dataset.tacId, tacEl.dataset.tacLabel || tacEl.dataset.tacId);
      return;
    }
    const localEl = e.target.closest('[data-node]');
    if (localEl) {
      e.preventDefault();
      sendMapPing('local', localEl.dataset.node, localEl.dataset.nodeLabel || localEl.dataset.node);
      return;
    }
    const worldEl = e.target.closest('[data-world-sector]');
    if (worldEl) {
      e.preventDefault();
      sendMapPing('world', worldEl.dataset.worldSector, worldEl.dataset.sectorLabel || worldEl.dataset.worldSector);
    }
  };
  const handleTacticalDblClickInspect = (e) => {
    const tacEl = e.target.closest('[data-tac-id]');
    if (!tacEl || !app.state?.tacticalMap) return;
    const actors = resolveTacticalActors(app.state.tacticalMap);
    if (!actors.some((a) => a.id === tacEl.dataset.tacId)) return;
    e.preventDefault();
    openTacticalInspectModal(tacEl.dataset.tacId);
  };
  $('tacticalMapSvg')?.addEventListener('dblclick', handleTacticalDblClickInspect);
  $('mapModalSvg')?.addEventListener('dblclick', (e) => {
    if (app.modalMapMode === 'tactical') handleTacticalDblClickInspect(e);
  });
  $('tacticalMapSvg')?.addEventListener('contextmenu', handleMapRightClickPing);
  $('mapSvg').addEventListener('contextmenu', handleMapRightClickPing);
  $('worldMapSvg').addEventListener('contextmenu', handleMapRightClickPing);
  $('mapModalSvg')?.addEventListener('contextmenu', handleMapRightClickPing);
  $('mapModalNodeList')?.addEventListener('click', (e) => {
    handleTacticalItemPick(e);
    handleLocalNodePick(e);
    handleWorldSectorPick(e);
  });

  document.querySelectorAll('[data-map-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      app.mapMode = btn.dataset.mapMode;
      syncMapSubtabUI();
      if (app.state) renderMap();
    });
  });

  document.querySelectorAll('[data-modal-map-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      app.modalMapMode = btn.dataset.modalMapMode;
      syncMapSubtabUI();
      renderMapModal();
    });
  });

  // Audio & 3-Channel Split Mixer & TTS
  const syncMixerUI = () => {
    const aSlider = $('audioVolSlider');
    const nSlider = $('narrationVolSlider');
    const vSlider = $('videoVolSlider');
    if (aSlider) aSlider.value = String(audio.ambientVolume);
    if (nSlider) nSlider.value = String(audio.narrationVolume);
    if (vSlider) vSlider.value = String(audio.videoVolume);
    if ($('ambientVolPct')) $('ambientVolPct').textContent = `${Math.round(audio.ambientVolume * 100)}%`;
    if ($('narrationVolPct')) $('narrationVolPct').textContent = `${Math.round(audio.narrationVolume * 100)}%`;
    if ($('videoVolPct')) $('videoVolPct').textContent = `${Math.round(audio.videoVolume * 100)}%`;
    const rateLabel = formatNarrationRate(audio.narrationRate);
    if ($('narrationRateVal')) $('narrationRateVal').textContent = rateLabel;
    if ($('btnNarrationSpeed')) {
      $('btnNarrationSpeed').textContent = rateLabel;
      $('btnNarrationSpeed').classList.toggle('is-fast', audio.narrationRate !== 1);
    }
    document.querySelectorAll('[data-narration-rate]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.narrationRate) === audio.narrationRate);
    });
    if ($('combatMusicToggle')) $('combatMusicToggle').checked = audio.combatMusicEnabled;
    audio.applyVideoVolumes();
  };
  syncMixerUI();
  document.querySelectorAll('[data-narration-rate]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const r = audio.setNarrationRate(btn.dataset.narrationRate);
      syncMixerUI();
      renderSpeakingBanner();
      showToast(`⚡ Anlatım hızı: ${formatNarrationRate(r)}`);
    });
  });
  $('btnNarrationSpeed')?.addEventListener('click', () => {
    const r = audio.cycleNarrationRate();
    syncMixerUI();
    renderSpeakingBanner();
    showToast(`⚡ Anlatım hızı: ${formatNarrationRate(r)}`);
  });
  $('stageSpeakerBanner')?.addEventListener('click', () => {
    const npcId = $('stageSpeakerBanner')?.dataset.npcId;
    if (npcId) openNpcModal(npcId);
  });
  $('btnAudioToggle').addEventListener('click', () => {
    const on = audio.toggle();
    $('btnAudioToggle').textContent = on ? '🔊' : '🔇';
    if (on && app.state?.sector?.ambientMood) {
      audio.setMood(app.state.sector.ambientMood);
    }
  });
  $('btnMixerToggle')?.addEventListener('click', (e) => {
    e.stopPropagation();
    $('audioMixerPop')?.classList.toggle('hidden');
  });
  $('audioMixerPop')?.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', () => $('audioMixerPop')?.classList.add('hidden'));
  $('audioVolSlider').addEventListener('input', (e) => {
    audio.setAmbientVolume(e.target.value);
    syncMixerUI();
  });
  $('narrationVolSlider')?.addEventListener('input', (e) => {
    audio.setNarrationVolume(e.target.value);
    syncLiveNarrationVolume();
    syncMixerUI();
  });
  $('videoVolSlider')?.addEventListener('input', (e) => {
    audio.setVideoVolume(e.target.value);
    syncMixerUI();
  });
  $('combatMusicToggle')?.addEventListener('change', (e) => {
    const on = audio.setCombatMusicEnabled(e.target.checked);
    showToast(on ? '🎵 Çatışma / gerilim müziği açıldı.' : '🔇 Çatışma / gerilim müziği kapatıldı.');
  });
  $('btnTtsToggle').addEventListener('click', () => {
    audio.ttsEnabled = !audio.ttsEnabled;
    if (!audio.ttsEnabled) {
      cancelPendingNarrationCues();
      audio.stopNarration();
    }
    $('btnTtsToggle').textContent = audio.ttsEnabled ? '🎙️ Anlatıcı: ON' : '🔇 Anlatıcı: OFF';
    if (app.role === 'client') {
      sendToHost({ type: 'client_prefs', ttsEnabled: audio.ttsEnabled }, { silent: true });
    }
    onLiveNarrationStateChange();
  });
  $('btnStopNarration')?.addEventListener('click', () => {
    cancelPendingNarrationCues();
    audio.stopNarration();
    onLiveNarrationStateChange();
  });
  audio.onNarrationChange = (entryId, playing) => {
    $('btnStopNarration')?.classList.toggle('hidden', !playing);
    if (playing && entryId) {
      app.vnManualBrowse = false;
      syncVnToNarrationProgress(entryId, 0, audio.getNarrationDuration());
    }
    if (app.state) renderFeed();
    renderSpeakingBanner();
    onLiveNarrationStateChange();
    if ($('recapModal') && !$('recapModal').classList.contains('hidden')) renderRecapModal();
  };
  audio.onNarrationProgress = (entryId, curSec, durSec) => {
    syncVnToNarrationProgress(entryId, curSec, durSec);
  };
  const handleAudioPlayBtn = (e) => {
    const btn = e.target.closest('[data-play-audio]');
    if (!btn) return;
    const id = btn.dataset.playAudio;
    const seekSec = Math.max(0, Number(btn.dataset.seekSec || 0) || 0);
    if (audio.narrationId === id) {
      audio.stopNarration();
      return;
    }
    const entry = (app.state?.feed || []).find((it) => it.id === id);
    if (!entry?.audioUrl) return;
    if (!isAudioPlayable(entry.audioUrl)) {
      requestMediaFromHost(entry.audioUrl, { id, filter: entry.audioFilter || 'clean', startSec: seekSec });
      return;
    }
    app.playedAudioIds.add(id);
    audio.playNarrationAudio(id, resolveMediaUrl(entry.audioUrl), entry.audioFilter || 'clean', { startSec: seekSec });
  };
  $('feedList')?.addEventListener('click', handleAudioPlayBtn);
  $('vnDialogueBox')?.addEventListener('click', handleAudioPlayBtn);

  // Host AFK toggle & Teammate Loadout Inspector on squad cards
  $('hudSquadList')?.addEventListener('click', (e) => {
    const inspectBtn = e.target.closest('[data-inspect-player]');
    if (inspectBtn) {
      openTeammateModal(inspectBtn.dataset.inspectPlayer);
      return;
    }
    const btn = e.target.closest('[data-toggle-afk]');
    if (!btn) return;
    togglePlayerAfk(btn.dataset.toggleAfk);
  });

  // Recap ("Önceki Bölümde...") Modal
  $('btnRecap')?.addEventListener('click', () => openRecapModal());
  $('btnCloseRecap')?.addEventListener('click', () => closeRecapModal());
  $('recapModal')?.addEventListener('click', (e) => {
    if (e.target === $('recapModal')) closeRecapModal();
  });
  $('recapModalBody')?.addEventListener('click', (e) => {
    if (e.target.closest('[data-open-session-summary]')) {
      closeRecapModal();
      openSessionSummaryModal();
      return;
    }
    const wpBtn = e.target.closest('[data-watch-party-video]');
    if (wpBtn) {
      closeRecapModal();
      hostStartWatchPartyVideo(wpBtn.dataset.watchPartyVideo || 'recap_ch2');
      return;
    }
    const vidBtn = e.target.closest('[data-play-recap-video]');
    if (vidBtn) {
      closeRecapModal();
      openRecapVideoSequence({ autoTriggered: false });
      return;
    }
    const btn = e.target.closest('[data-play-recap-audio]');
    if (!btn) return;
    const recapUrl = app.state?.recap?.audioUrl;
    if (!recapUrl) return;
    if (audio.narrationId === '__recap__') {
      audio.stopNarration();
      return;
    }
    if (!isAudioPlayable(recapUrl)) {
      requestMediaFromHost(recapUrl, { id: '__recap__', filter: 'clean' });
      return;
    }
    audio.playNarrationAudio('__recap__', resolveMediaUrl(recapUrl), 'clean');
  });

  // Session Summary & Awards Modal
  $('btnCloseSessionSummary')?.addEventListener('click', () => closeSessionSummaryModal());
  // v4.61: bölüm sonu jeneriği — ekrana tıklamak ya da ▶ sonraki satıra geçer; Atla/karne düğmesi karneyi açar
  $('creditsOverlay')?.addEventListener('click', (e) => {
    if (e.target.closest('#btnCreditsSkip, #btnCreditsSummary')) finishCredits();
    else nextCreditStep();
  });
  $('sessionSummaryModal')?.addEventListener('click', (e) => {
    if (e.target === $('sessionSummaryModal')) closeSessionSummaryModal();
  });
  $('sessionSummaryBody')?.addEventListener('click', (e) => {
    if (e.target.closest('[data-copy-summary-discord]')) {
      copySessionSummaryDiscord();
      return;
    }
    if (e.target.closest('[data-broadcast-summary]')) {
      hostBroadcastSessionSummary();
      return;
    }
    if (e.target.closest('[data-download-story-summary]')) {
      downloadStoryBook();
    }
  });

  // Saves / Reset Modal (Host only)
  $('btnSavesLobby')?.addEventListener('click', () => openSavesModal());
  $('btnSavesHud')?.addEventListener('click', () => openSavesModal());
  $('btnCloseSaves')?.addEventListener('click', () => closeSavesModal());
  $('savesModal')?.addEventListener('click', (e) => {
    if (e.target === $('savesModal')) closeSavesModal();
  });
  $('btnCreateSave')?.addEventListener('click', () => createCampaignSave());
  $('btnRefreshWriting')?.addEventListener('click', () => refreshWritingReport());
  $('btnEndSession')?.addEventListener('click', () => endSession());
  $('btnDownloadStory')?.addEventListener('click', () => downloadStoryBook());
  $('tableRomance')?.addEventListener('change', () => describeTableRomance());
  $('btnSaveTableLimits')?.addEventListener('click', () => saveTableLimits());
  $('lowBandwidthToggle')?.addEventListener('change', (e) => {
    app.lowBandwidth = Boolean(e.target.checked);
    app.uploadBudget = null;
    try { localStorage.setItem('yd_low_bandwidth', app.lowBandwidth ? '1' : '0'); } catch { /* ignore */ }
    showToast(app.lowBandwidth
      ? '📶 Zayıf Bağlantı Modu açık: medya yavaş ve sınırlı gider, sesler istenince gönderilir.'
      : '📶 Zayıf Bağlantı Modu kapalı: medya tam hızla, sesler otomatik gönderilir.');
  });
  $('btnResetCampaign')?.addEventListener('click', () => resetCampaign());
  $('savesList')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-load-save]');
    if (!btn) return;
    loadCampaignSave(btn.dataset.loadSave);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (cancelTacticalMoveDraft()) return;
      if (app.moveIntentMode) {
        app.moveIntentMode = false;
        syncMoveIntentControls();
      }
      if (app.throwMode) {
        app.throwMode = false;
        renderTacticalMap();
      }
      $('audioMixerPop')?.classList.add('hidden');
      if ($('recapModal') && !$('recapModal').classList.contains('hidden')) closeRecapModal();
      if ($('sessionSummaryModal') && !$('sessionSummaryModal').classList.contains('hidden')) closeSessionSummaryModal();
      if ($('savesModal') && !$('savesModal').classList.contains('hidden')) closeSavesModal();
      if ($('profileModal') && !$('profileModal').classList.contains('hidden')) closeProfileModal();
      if ($('logModal') && !$('logModal').classList.contains('hidden')) closeLogModal();
      if ($('npcModal') && !$('npcModal').classList.contains('hidden')) closeNpcModal();
      if ($('tacticalInspectModal') && !$('tacticalInspectModal').classList.contains('hidden')) closeTacticalInspectModal();
      if ($('promotionModal') && !$('promotionModal').classList.contains('hidden')) closePromotionModal();
      if ($('teammateModal') && !$('teammateModal').classList.contains('hidden')) closeTeammateModal();
      if ($('mapModal') && !$('mapModal').classList.contains('hidden')) closeMapModal();
      if ($('rulesModal') && !$('rulesModal').classList.contains('hidden')) $('rulesModal').classList.add('hidden');
      if ($('savedProfilesModal') && !$('savedProfilesModal').classList.contains('hidden')) closeSavedProfilesModal();
      if ($('hostLaunchModal') && !$('hostLaunchModal').classList.contains('hidden')) closeHostLaunchModal();
      if ($('lightbox') && !$('lightbox').classList.contains('hidden')) {
        $('lightbox').classList.add('hidden');
        $('lightboxVideo')?.pause();
      }
    }
  });

  // One-click Rules Quick-Reference Modal
  const openRulesModal = () => $('rulesModal')?.classList.remove('hidden');
  const closeRulesModal = () => $('rulesModal')?.classList.add('hidden');
  for (const id of ['btnRulesLobby', 'btnRulesHud', 'btnOpenRulesFromCard']) {
    $(id)?.addEventListener('click', openRulesModal);
  }
  $('btnCloseRulesModal')?.addEventListener('click', closeRulesModal);
  $('rulesModal')?.addEventListener('click', (e) => {
    if (e.target === $('rulesModal')) closeRulesModal();
  });

  // Lightbox
  // v4.60: 🔍 düğmesi kalktı — ortadaki sahne görseline (ya da kroki modunda sağdaki küçük karta) tıklamak büyütür
  const openSceneLightbox = () => {
    const sc = app.state?.scene || {};
    const resolved = resolveMediaUrl(sc.mediaUrl || 'assets/scene_opening_convoy.jpg');
    const isVideo = sc.mediaType === 'video' || /\.(mp4|webm)(\?|$)/i.test(resolved);
    $('lightboxImg').classList.toggle('hidden', isVideo);
    const lv = $('lightboxVideo');
    lv.classList.toggle('hidden', !isVideo);
    if (isVideo) {
      const stageVid = $('stageVideo');
      const thumbVid = $('sceneThumbVideo');
      const refVid = stageVid && !stageVid.paused ? stageVid : thumbVid;
      lv.controls = false;
      lv.muted = stageVid ? stageVid.muted : true;
      if (lv.getAttribute('src') !== resolved) lv.src = resolved;
      const syncTime = refVid?.currentTime || 0;
      const playFromStage = () => {
        if (syncTime > 0 && Number.isFinite(lv.duration) && syncTime < lv.duration) lv.currentTime = syncTime;
        lv.play().catch(() => {});
      };
      if (lv.readyState >= 1) playFromStage();
      else lv.addEventListener('loadedmetadata', playFromStage, { once: true });
    } else {
      $('lightboxImg').src = resolved;
    }
    $('lightbox').classList.remove('hidden');
  };
  $('stageCard')?.addEventListener('click', (e) => {
    if (isTacticalStage()) return;
    if (e.target !== $('stageImage') && e.target !== $('stageVideo') && e.target !== $('stageCard')) return;
    openSceneLightbox();
  });
  $('sceneThumbCard')?.addEventListener('click', openSceneLightbox);
  $('lightbox').addEventListener('click', (e) => {
    if ($('lightboxVideo')?.controls && e.target === $('lightboxVideo')) return;
    $('lightbox').classList.add('hidden');
    $('lightboxVideo').pause();
  });

  // 30s Chapter 1 Cinematic Intro + Campaign Log Export
  $('btnPlayIntro')?.addEventListener('click', () => openIntroSequence(false));
  $('btnExportLog')?.addEventListener('click', () => exportCampaignLogMarkdown());
  for (const id of ['btnDiagnosticsEntry', 'btnDiagnosticsLobby', 'btnDiagnosticsHud']) {
    $(id)?.addEventListener('click', exportHostDiagnostics);
  }
  $('btnIntroSkip')?.addEventListener('click', () => closeIntroSequence());
  $('btnIntroNext')?.addEventListener('click', () => jumpIntroNextChapter());
  $('btnIntroMute')?.addEventListener('click', () => {
    const vid = $('introVideo');
    if (!vid) return;
    vid.muted = !vid.muted;
    $('btnIntroMute').textContent = vid.muted ? '🔇 Ses Kapalı (Aç)' : '🔊 Ses Açık';
  });
  $('introVideo')?.addEventListener('timeupdate', () => syncIntroOverlays());
  $('introVideo')?.addEventListener('ended', () => closeIntroSequence());
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('introOverlay') && !$('introOverlay').classList.contains('hidden')) {
      closeIntroSequence();
    }
    if (e.key === 'Escape' && $('creditsOverlay') && !$('creditsOverlay').classList.contains('hidden')) {
      finishCredits();
    }
  });
}
