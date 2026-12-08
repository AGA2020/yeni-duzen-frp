// GM cevabını oyun durumuna uygulama
// (bridge/gm-bridge.mjs'ten bölündü; giriş noktası ve zamanlayıcılar gm-bridge.mjs'te)
import { trackCombatPressure } from './combat-pressure.mjs';
import { directTargetRoll, visibleAdjacentTarget } from './roll-visibility.mjs';
import { enemyHitWarning, normalizeCombatEnemy, resolveEnemyProfile } from './enemy-units.mjs';
import { trackIdleAllies } from './ally-idle.mjs';
import { planAllyInventory } from './ally-inventory.mjs';
import { planNpcCustody, preserveKnownCustody } from './npc-custody.mjs';
import { planOpeningMap } from './opening-map.mjs';
import { trackFailureCost } from './failure-cost.mjs';
import { WORLD_MAP_FRAME, placeWorldSector } from '../../docs/world-map.js';
import { SCENE_CONDITIONS, cleanSceneConditions } from '../../docs/conditions.js';
import { combatRollFields } from '../../docs/combat-rolls.js';
import { DIFFICULTY_TIERS, ROLL_TAGS, STAT_LABELS, WILLPOWER_MAX, armorOf, bleedOutTurnsOf, cleanNpcProfilePatch, difficultyTierOf, ensurePlayerSessionStats, maxStressOf, npcIsHeld, npcMoodInfo, npcTrustInfo, planNpcTrust, recordSessionStress, tierForDc, willpowerTierShift } from '../../docs/items.js';
import { listJobs, normalizeMediaRequests, writeJobs } from '../media-jobs.mjs';
import { autoMediaRequests, rememberAutoMedia } from './auto-media.mjs';
import { reviewWillpowerWhispers } from '../willpower-aid.mjs';
import { checkProfileReview } from '../profile-review.mjs';
import { planWillpowerChange, validMissionId, willpowerMissionId } from '../willpower-rules.mjs';
import { updateSceneCast } from '../npc-cast.mjs';
import { PRESENCE_FIELDS, markNpcsSeen } from '../npc-presence.mjs';
import { VALID_STATS, nextTurnNumber, secretNpcFields } from '../reply-check.mjs';
import { appendStory, storyRecordFromFeed } from '../story-book.mjs';
import { getTtsConfig, synthesizeTurnAudio } from '../tts.mjs';
import { bindNpcVoices, parseGender, voiceProfileFor } from './npc-identity.mjs';
import { bindTeamAssists } from '../../docs/assist.js';
import { cleanTransition, departureStatus, openDeparture } from '../../docs/departure.js';
import { campChatTargets, campInterrogationTargets, freezeDangerTicks, openCamp } from '../../docs/camp.js';
import { chapterThreePending } from '../../docs/principles.js';
import { bumpStat, recordMoment, recordTiming, reviewReply } from '../writing-aid.mjs';
import { planContinuityPatch } from '../scene-continuity.mjs';
import { planDecisionTraces } from '../decision-traces.mjs';
import { applySurpriseOrder, applyTacticalMapPatch, gmPlacedTokenIds, resolveSurprise, rollCombatInitiative, stealthOutcome } from './battle.mjs';
import { checkTacticalMap } from './map-check.mjs';
import { advancePatrols } from './patrol.mjs';
import { refreshFog } from './fog.mjs';
import { applyGmNoises } from './noise.mjs';
import { acknowledgeGmBrief, noteGm } from './gm-feedback.mjs';
import { normalizeReplyAliases } from './reply-aliases.mjs';
import { acknowledgeGmContext } from './gm-context.mjs';
import { checkFeedPortrait } from './portraits.mjs';
import { applyTriggersPatch, resetTurnTriggers, syncInteractables } from './triggers.mjs';
import { applyLiveSceneReply } from './live-scene.mjs';
import { broadcastSSE } from './http.mjs';
import { COVER_DAMAGE_REDUCTION, COVER_LABEL, COVER_RANK, addStress, applyClockPatch, applyStashPatch, capCover, droppedDangerClocks, isOpenDangerClock, pushSystemFeed, queueBreakingRolls, sceneCoverMax, validCover } from './rules.mjs';
import { DOCS_DIR, INBOX_DIR, MEDIA_DIR, MEDIA_JOBS_DIR, PUBLIC_STATE_PATH, STORY_PATH, WHISPERS_PATH, appendLog, readJsonSafe, recordBridgeDiagnostic, writeJsonAtomic } from './store.mjs';
import { archiveInboxPacket, queuePreparedRolls } from './turns.mjs';
import { rollsAwaitingReveal } from './player-rolls.mjs';
import crypto from 'node:crypto';
import path from 'node:path';
import { runSessionReportInBackground } from '../session-report.mjs';

export function applyOutboxReply(reply, fileName, state) {
  const whispersMap = readJsonSafe(WHISPERS_PATH, {});
  const request = state.pendingGmRequest;
  const profiles = checkProfileReview(reply, request?.profilePlayerIds);
  if (profiles.error) throw new Error(profiles.error);
  const requestPacket = request?.inboxFile ? readJsonSafe(path.join(INBOX_DIR, request.inboxFile), null) : null;
  acknowledgeGmContext(state, reply);
  acknowledgeGmBrief(state, requestPacket, reply);
  if (profiles.corrections?.length) {
    for (const { playerId } of profiles.corrections) state.players[playerId].locked = false;
    state.profileReview = { requestId: request.requestId, corrections: profiles.corrections };
    delete state.pendingGmRequest;
    writeJsonAtomic(PUBLIC_STATE_PATH, state);
    appendLog({ kind: 'profile_review', fileName, turnNumber: state.turnNumber, reply });
    archiveInboxPacket(request.inboxFile);
    broadcastSSE('state_update', { state, whispersByPlayer: whispersMap });
    return;
  }
  const openingMap = planOpeningMap(state, reply);
  if (openingMap.error) throw new Error(openingMap.error);
  if (openingMap.map) {
    const sceneTitle = state.scene?.title || null;
    if (reply.tacticalMapPatch.replace || (state.tacticalMapScene !== undefined && state.tacticalMapScene !== sceneTitle)) {
      state.gmTriggers = [];
    }
    state.tacticalMap = openingMap.map;
    state.tacticalMapScene = sceneTitle;
    syncInteractables(state);
    const mapCheck = checkTacticalMap(state.tacticalMap, reply.tacticalMapPatch);
    for (const note of mapCheck.fixed) noteGm('bilgi', note);
    for (const problem of mapCheck.problems) noteGm('uyarı', problem);
    refreshFog(state);
    const { phase, resumeRollReply } = state.openingMapPending;
    state.phase = phase;
    if (chapterThreePending(state)) {
      state.chapterThreeOpening.startedAt = Date.now() + 900;
      delete state.sessionClosed;
      delete state.sessionClosing;
    }
    delete state.openingMapPending;
    delete state.pendingGmRequest;
    if (!(phase === 'awaiting_roll' || resumeRollReply) || !queuePreparedRolls(state, { reissue: true })) {
      writeJsonAtomic(PUBLIC_STATE_PATH, state);
    }
    archiveInboxPacket(request.inboxFile);
    appendLog({ kind: 'opening_map', turnNumber: state.turnNumber, fileName });
    broadcastSSE('state_update', { state, whispersByPlayer: whispersMap });
    return;
  }
  const allyInventory = planAllyInventory(state, reply);
  if (allyInventory.error) throw new Error(allyInventory.error);
  const custody = planNpcCustody(state, reply);
  if (custody.error) throw new Error(custody.error);
  if (allyInventory.inventories) state.allyInventories = allyInventory.inventories;
  if (custody.pending) {
    if (Object.keys(custody.pending).length) state.pendingNpcEscapes = custody.pending;
    else delete state.pendingNpcEscapes;
  }
  if (profiles.corrections) delete state.profileReview;
  const now = new Date().toISOString();
  const prevSceneTitle = state.scene?.title;
  if (state.tacticalMap && state.tacticalMapScene === undefined) state.tacticalMapScene = prevSceneTitle || null;
  // v4.58: bu cevabın yanıtladığı zarlar (aşağıda yeni zarlarla değişmeden önce)
  const answeredRolls = [...(state.previousRollBatches || []), ...(state.pendingRolls || [])].filter((r) => r?.resolved && r.result);
  delete state.previousRollBatches;
  delete state.preparedRolls;

  const planKeys = ['plan', 'gmPlan', 'writingPlan', 'draft', 'checklist'].filter((k) => Object.hasOwn(reply, k));
  if (planKeys.length) {
    bumpStat(state, 'planField');
    noteGm('bilgi', `Cevaptaki ${planKeys.join(', ')} alanı yok sayıldı. Planı outbox'a hiç yazma; yalnızca düşünme adımında tut.`);
  }

  // v4.55: yanlış alan adlarını doğru alana çevir (video → mediaUrl, clockPatches → clockPatch …), bilinmeyenleri bildir
  const aliasReport = normalizeReplyAliases(reply);
  for (const fix of aliasReport.fixes) noteGm('uyarı', fix);
  if (aliasReport.unknown.length) {
    noteGm('uyarı', `Köprünün tanımadığı alan(lar) yok sayıldı: ${aliasReport.unknown.join(', ')}. Alan adlarını GM_PROTOCOL.md şemasından kontrol et.`);
  }

  const missionId = willpowerMissionId(state, reply.missionId);
  if (Object.hasOwn(reply, 'missionId')) {
    if (validMissionId(reply.missionId)) {
      state.willpowerProgress = { ...state.willpowerProgress, missionId };
    } else {
      noteGm('uyarı', 'missionId 1–48 küçük harf, rakam, kısa çizgi veya alt çizgi içermeli.');
    }
  }
  let willpowerLost = false;

  // v4.55: kapanış cevabı yeni tur açmaz (oyuncunun o turun taslağı sonraki oturumda geri gelsin)
  const closingRequest = requestPacket?.eventType === 'session_end';
  if (closingRequest) {
    // tur numarası olduğu gibi kalır
  } else if (typeof reply.turnNumber === 'number') {
    const nextTurn = nextTurnNumber(state, reply);
    state.turnNumber = nextTurn.turn;
    if (nextTurn.bumped) {
      bumpStat(state, 'turnBumped');
      noteGm('uyarı', `Zarları çözen cevapta turnNumber ${reply.turnNumber} yazdın ama tur #${nextTurn.from} zaten oynandı; köprü turu #${nextTurn.turn} yaptı. Zarları çözen ya da yeni hamle isteyen cevapta turnNumber'ı bir artır (zar isterken aynı kalır).`);
    }
  } else {
    state.turnNumber = (state.turnNumber || 0) + 1;
  }

  if (reply.sectorPatch && typeof reply.sectorPatch === 'object') {
    state.sector = { ...(state.sector || {}), ...reply.sectorPatch };
  }

  if (reply.scenePatch && typeof reply.scenePatch === 'object') {
    const sp = reply.scenePatch;
    const newScene = typeof sp.title === 'string' && sp.title !== state.scene?.title;
    const hasCover = Object.prototype.hasOwnProperty.call(sp, 'coverAvailable');
    state.scene = { ...(state.scene || {}), ...sp };
    delete state.scene.cast; // v4.69: sahnedekiler köprüde kalır (state.sceneCast)
    delete state.scene.transition; // v4.71: geçiş kartı state.sceneTransition'da
    // A new location must not silently inherit the previous scene's cover
    if (newScene && !hasCover) {
      delete state.scene.coverAvailable;
      delete state.scene.coverNote;
      noteGm('uyarı', `Yeni sahne "${sp.title}" için scenePatch.coverAvailable yazılmadı; "half" (yarım siper) varsayıldı. Sahnede siper yoksa "none", sağlam siper varsa "full" yaz.`);
    }
    if (hasCover && sp.coverAvailable !== 'none' && !validCover(sp.coverAvailable)) {
      noteGm('uyarı', `scenePatch.coverAvailable "${sp.coverAvailable}" geçersiz (none | half | full olmalı); "half" varsayıldı.`);
    }
    // v4.59: ortam koşulları köprüde zara eklenir; yeni sahne öncekinin koşullarını sessizce taşımasın
    if (Object.hasOwn(sp, 'conditions')) {
      const { conditions, unknown } = cleanSceneConditions(sp.conditions);
      if (conditions.length) state.scene.conditions = conditions;
      else delete state.scene.conditions;
      if (unknown.length) {
        noteGm('uyarı', `scenePatch.conditions: ${unknown.join(', ')} tanınmadı ve yok sayıldı. Geçerli koşullar: ${Object.values(SCENE_CONDITIONS).map((c) => c.label.toLowerCase()).join(', ')}.`);
      }
    } else if (newScene && state.scene.conditions?.length) {
      noteGm('bilgi', `Yeni sahne "${sp.title}" önceki sahnenin koşullarını sürdürüyor: ${state.scene.conditions.map((k) => SCENE_CONDITIONS[k]?.label || k).join(', ')}. Değiştiyse scenePatch.conditions yaz ([] temizler).`);
    }
  }

  const addedFeedEntries = [];
  if (!Array.isArray(state.feed)) state.feed = [];
  const feedEntries = [...(Array.isArray(reply.feedEntries) ? reply.feedEntries : []), ...custody.reports];
  if (feedEntries.length) {
    const portraitNotes = new Set();
    for (const item of feedEntries) {
      const moodInfo = npcMoodInfo(item.mood);
      const portraitCheck = checkFeedPortrait(item, { codexNpcs: state.codex?.npcs, docsDir: DOCS_DIR, mediaDir: MEDIA_DIR });
      if (portraitCheck.note) portraitNotes.add(portraitCheck.note);
      const entry = {
        id: item.id || `gm_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        turn: state.turnNumber,
        timestamp: item.timestamp || now,
        type: item.type || 'narration',
        speaker: item.speaker || 'GM',
        portrait: portraitCheck.portrait,
        ...(moodInfo ? { mood: moodInfo.id } : {}),
        ...((item.type || 'narration') === 'narration' && item.pauseBefore === true ? { pauseBefore: true } : {}),
        text: item.text || ''
      };
      state.feed.push(entry);
      addedFeedEntries.push(entry);
    }
    for (const note of portraitNotes) noteGm('uyarı', note);
    if (state.feed.length > 90) {
      state.feed = state.feed.slice(-90);
    }
  }

  // Reset ready flags on all players for next turn unless explicitly kept
  if (state.players && typeof state.players === 'object') {
    for (const pid of Object.keys(state.players)) {
      if (reply.keepReady !== true) {
        state.players[pid].ready = false;
        state.players[pid].draftAction = '';
      }
    }
  }

  const coverDecidedByGm = new Set();
  if (reply.playerPatches && typeof reply.playerPatches === 'object' && state.players) {
    for (const [pid, patch] of Object.entries(reply.playerPatches)) {
      const p = state.players[pid];
      if (!p) {
        noteGm('uyarı', `playerPatches içinde bilinmeyen oyuncu id'si "${pid}" — yama uygulanmadı. Geçerli id'ler rosterSnapshot'ta.`);
        continue;
      }
      if (!patch) continue;

      if (typeof patch.hpDelta === 'number') {
        const maxHp = p.maxHp || 12;
        let delta = patch.hpDelta;
        // Damage is soaked by the cover the player held while the enemy fired (before this reply moves them).
        // GM bypasses it with ignoreCover for flanking, explosions, gas, etc.
        // Armor (e.g. the vest) soaks on top of cover; GM bypasses it with ignoreArmor (armor-piercing, gas...)
        const heldCover = validCover(p.cover) || 'open';
        const coverSoak = patch.ignoreCover ? 0 : COVER_DAMAGE_REDUCTION[heldCover];
        const armorSoak = patch.ignoreArmor ? 0 : armorOf(p);
        if (delta < 0 && coverSoak + armorSoak > 0) {
          const reduced = Math.min(0, delta + coverSoak + armorSoak);
          if (reduced !== delta) {
            const sources = [];
            if (coverSoak) sources.push(COVER_LABEL[heldCover]);
            if (armorSoak) sources.push(`zırh (−${armorSoak})`);
            pushSystemFeed(state, 'SİPER', `🛡️ ${sources.join(' + ')} ${p.name} üzerindeki hasarın ${reduced - delta} puanını emdi (${-delta} → ${-reduced}).`);
          }
          delta = reduced;
        }
        const beforeHp = p.hp ?? maxHp;
        p.hp = Math.max(0, Math.min(maxHp, beforeHp + delta));
        if (beforeHp > p.hp) {
          const pStats = ensurePlayerSessionStats(state, pid);
          if (pStats) pStats.damageTaken += (beforeHp - p.hp);
        }
        if (beforeHp > 0 && p.hp === 0 && typeof patch.dyingTurns !== 'number' && p.alive !== false) {
          p.dyingTurns = bleedOutTurnsOf(p);
        }
      }
      if (typeof patch.hp === 'number') {
        const beforeHp = p.hp ?? (p.maxHp || 12);
        p.hp = Math.max(0, Math.min(p.maxHp || 12, patch.hp));
        if (beforeHp > p.hp) {
          const pStats = ensurePlayerSessionStats(state, pid);
          if (pStats) pStats.damageTaken += (beforeHp - p.hp);
        }
        if (beforeHp > 0 && p.hp === 0 && typeof patch.dyingTurns !== 'number' && p.alive !== false) {
          p.dyingTurns = bleedOutTurnsOf(p);
        }
      }
      const maxS = maxStressOf(p);
      if (typeof patch.stressDelta === 'number') {
        p.stress = Math.max(0, Math.min(maxS, (p.stress ?? 0) + patch.stressDelta));
      }
      if (typeof patch.stress === 'number') {
        p.stress = Math.max(0, Math.min(maxS, patch.stress));
      }
      if (typeof patch.stressDelta === 'number' || typeof patch.stress === 'number') {
        recordSessionStress(state, pid, p.stress || 0);
      }
      const wp = planWillpowerChange(state, p, patch, missionId);
      if (wp.warning) {
        noteGm('uyarı', `${p.name}: ${wp.warning}`);
      } else if (wp.after !== wp.before) {
        p.willpower = wp.after;
        if (wp.after > wp.before) {
          state.willpowerProgress ??= {};
          const recovered = state.willpowerProgress.recovered ??= {};
          const roster = recovered[`mission:${missionId}`] ??= [];
          roster.push(p.charId || p.id);
          pushSystemFeed(state, 'İRADE', `🧠 ${p.name} iradesini toparladı (${wp.before} → ${wp.after}/${WILLPOWER_MAX}).`);
        } else {
          willpowerLost = true;
          const shift = willpowerTierShift(wp.before, wp.after);
          pushSystemFeed(state, shift?.title || 'İRADE', `🧠 ${p.name} ${shift?.feed || 'İrade kaybetti'} (${wp.before} → ${wp.after}/${WILLPOWER_MAX}).`);
          if (wp.after === 0) {
            recordMoment(state, { kind: 'breaking', playerIds: [p.id], text: `${p.name} irade çöküşü yaşadı (0/10)` });
          }
        }
      }
      if (validCover(patch.cover)) {
        p.cover = patch.cover; // GM's word is final (flanked → open, reached the wall → full)
        coverDecidedByGm.add(pid);
      }
      if (typeof patch.alive === 'boolean') {
        const wasAlive = p.alive !== false;
        p.alive = patch.alive;
        if (wasAlive && patch.alive === false) {
          if (!state.codex) state.codex = { npcs: [], intel: [], fallen: [] };
          if (!Array.isArray(state.codex.fallen)) state.codex.fallen = [];
          state.codex.fallen.push({
            id: `kia_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
            name: p.name,
            archetype: p.archetype || '',
            generation: p.generation || '',
            portrait: p.portrait || null,
            turnDied: state.turnNumber,
            cause: patch.deathCause || 'Saha operasyonunda hayatını kaybetti.'
          });
          // Losing a squadmate weighs on everyone still standing
          for (const other of Object.values(state.players)) {
            if (other.id !== pid && other.alive !== false) addStress(other, 2);
          }
          pushSystemFeed(state, 'STRES', `🕯️ ${p.name} düştü. Ayakta kalan herkes +2 stres aldı.`);
          recordMoment(state, { kind: 'death', playerIds: [p.id], text: `${p.name} düştü — ${patch.deathCause || 'saha operasyonunda'}` });
        }
      }
      if (typeof patch.dyingTurns === 'number') {
        p.dyingTurns = patch.dyingTurns;
      }
      if (!Array.isArray(p.statusEffects)) p.statusEffects = [];
      if (Array.isArray(patch.statusEffectsAdd)) {
        for (const eff of patch.statusEffectsAdd) {
          if (!p.statusEffects.includes(eff)) p.statusEffects.push(eff);
        }
      }
      if (Array.isArray(patch.statusEffectsRemove)) {
        p.statusEffects = p.statusEffects.filter((e) => !patch.statusEffectsRemove.includes(e));
      }
      if (!Array.isArray(p.inventory)) p.inventory = [];
      if (patch.ammoDelta && patch.ammoDelta.itemId) {
        const item = p.inventory.find((i) => i.id === patch.ammoDelta.itemId);
        if (item && typeof item.ammo === 'number') {
          item.ammo = Math.max(0, item.ammo + (patch.ammoDelta.delta || 0));
        }
      }
      if (Array.isArray(patch.inventoryAdd)) {
        for (const newItem of patch.inventoryAdd) {
          p.inventory.push({
            id: newItem.id || `item_${crypto.randomBytes(3).toString('hex')}`,
            ...newItem
          });
        }
      }
      if (Array.isArray(patch.inventoryRemove)) {
        p.inventory = p.inventory.filter((i) => !patch.inventoryRemove.includes(i.id));
      }
      if (Array.isArray(patch.proficienciesAdd)) {
        if (!Array.isArray(p.proficiencies)) p.proficiencies = [];
        for (const prof of patch.proficienciesAdd) {
          if (typeof prof === 'string' && prof.trim() && !p.proficiencies.includes(prof.trim())) {
            p.proficiencies.push(prof.trim());
          }
        }
      }
    }
  }

  // Pending rolls
  const rollTargets = new Map();
  if (Array.isArray(reply.pendingRolls)) {
    state.pendingRolls = [];
    const rollIds = new Set();
    const inCombat = reply.combatPatch?.active ?? state.combat?.active;
    for (const r of reply.pendingRolls) {
      const target = state.players?.[r?.playerId];
      const label = `Zar "${r?.id || r?.reason || '?'}"`;
      // A roll nobody can make would freeze the table forever — drop it and tell the GM
      if (!target) {
        noteGm('uyarı', `${label} bilinmeyen oyuncu id'si "${r?.playerId}" için istendi ve atlandı. Geçerli id'ler rosterSnapshot'ta.`);
        continue;
      }
      if (target.alive === false) {
        noteGm('uyarı', `${label} ölü (KIA) oyuncu ${target.name} için istendi ve atlandı.`);
        continue;
      }
      const combatRoll = combatRollFields(r, target, state.players, inCombat);
      if (combatRoll.error) {
        noteGm('uyarı', `${label}: ${combatRoll.error} Zar atlandı.`);
        continue;
      }
      const rollStat = combatRoll.fields?.stat || r.stat || 'agi';
      if (!VALID_STATS.includes(rollStat)) {
        noteGm('uyarı', `${label}: stat "${rollStat}" geçersiz (${VALID_STATS.join(', ')}); stat bonusu 0 sayılacak.`);
      }
      if (!(typeof r.reason === 'string' && r.reason.trim())) {
        noteGm('uyarı', `${label}: "reason" yazılmadı; oyuncu zarı "Kritik kontrol" diye gördü. Her zara neye atıldığını anlatan kısa bir reason yaz.`);
      }
      // v4.58: zorluk kademesi; DC yoksa kademeden dolar, ikisi çelişirse GM'in DC'si kalır ve not düşülür
      const tierKey = r.contested ? null : difficultyTierOf(r.tier);
      if (!r.contested && r.tier != null && !tierKey) {
        noteGm('uyarı', `${label}: tier "${r.tier}" tanınmadı (kolay, orta, zor, ölümcül); DC'ye göre kademe seçildi.`);
      }
      let rollDc = r.contested ? 0 : Number(r.dc) > 0 ? Number(r.dc) : tierKey ? DIFFICULTY_TIERS[tierKey].dc : 13;
      if (!r.contested && !(Number(r.dc) > 0) && !tierKey) {
        noteGm('uyarı', `${label}: "dc" (zorluk) yazılmadı; 13 varsayıldı. Ya DC ya da tier (kolay, orta, zor, ölümcül) yaz.`);
      }
      if (tierKey && Number(r.dc) > 0 && tierForDc(rollDc) !== tierKey) {
        const t = DIFFICULTY_TIERS[tierKey];
        noteGm('uyarı', `${label}: tier "${t.label}" ama DC ${rollDc} (${t.label} = DC ${t.min}–${t.max}). DC ${rollDc} kullanıldı; kademeyi ya da DC'yi tutarlı yaz.`);
      }
      rollDc = Math.max(0, Math.min(30, Math.round(rollDc)));
      let tags = Array.isArray(r.tags) ? r.tags.filter((t) => typeof t === 'string').slice(0, 6) : [];
      const badTags = tags.filter((t) => !ROLL_TAGS[t]);
      if (badTags.length) {
        noteGm('uyarı', `${label}: bilinmeyen etiket(ler) ${badTags.join(', ')} yok sayıldı. Geçerli etiketler: ${Object.keys(ROLL_TAGS).join(', ')}.`);
        tags = tags.filter((t) => ROLL_TAGS[t]);
      }

      // Weapon: explicit id > explicit null (no weapon) > auto-pick the only loaded firearm on AIM rolls
      const firearms = (target.inventory || []).filter((i) => typeof i.ammo === 'number');
      let weaponId = null;
      if (typeof r.weaponId === 'string') {
        if ((target.inventory || []).some((i) => i.id === r.weaponId)) {
          weaponId = r.weaponId;
        } else {
          noteGm('uyarı', `${label}: "${r.weaponId}" ${target.name}'in envanterinde yok; mermi düşülmeyecek. Silahları: ${firearms.map((f) => f.id).join(', ') || 'yok'}.`);
        }
      } else if (r.weaponId === undefined && r.stat === 'aim' && !r.contested) {
        if (firearms.length === 1) {
          weaponId = firearms[0].id;
          noteGm('bilgi', `${label}: weaponId yazılmadı; ${target.name}'in tek silahı "${firearms[0].id}" otomatik bağlandı. Silahsız NİŞAN zarı için "weaponId": null yaz.`);
        } else if (firearms.length > 1) {
          noteGm('uyarı', `${label}: ${target.name}'in birden fazla silahı var (${firearms.map((f) => f.id).join(', ')}) ama weaponId yazılmadı; mermi düşülmeyecek.`);
        }
      }

      const requestedId = typeof r.id === 'string' ? r.id.trim() : '';
      const id = requestedId && !rollIds.has(requestedId) ? requestedId : `roll_${crypto.randomUUID()}`;
      if (requestedId && requestedId !== id) noteGm('uyarı', `${label}: tekrar eden zar kimliği ${id} olarak değiştirildi.`);
      rollIds.add(id);
      if (typeof r.targetTokenId === 'string') rollTargets.set(id, r.targetTokenId);
      state.pendingRolls.push({
        id,
        playerId: r.playerId,
        playerName: r.playerName || target.name || r.playerId,
        stat: rollStat,
        statLabel: (combatRoll.fields ? STAT_LABELS[rollStat] : r.statLabel) || STAT_LABELS[rollStat] || String(rollStat).toUpperCase(),
        dc: rollDc,
        tier: r.contested ? null : tierForDc(rollDc),
        contested: Boolean(r.contested),
        reason: r.reason || 'Kritik kontrol',
        clockOnFail: typeof r.clockOnFail === 'string' ? r.clockOnFail : null,
        clockOnSuccess: typeof r.clockOnSuccess === 'string' ? r.clockOnSuccess : null,
        clockTicks: Math.max(1, Math.min(4, Math.round(Number(r.clockTicks) || 1))),
        defense: Boolean(r.defense),
        ...combatRoll.fields,
        coverOnSuccess: validCover(r.coverOnSuccess),
        tags,
        advantage: Boolean(r.advantage),
        disadvantage: Boolean(r.disadvantage),
        weaponId,
        autoWeapon: weaponId !== null && r.weaponId === undefined,
        ammoCost: Math.max(1, Math.min(10, Math.round(Number(r.ammoCost) || 1))),
        resolved: false,
        result: null
      });
    }
  } else if (reply.clearPendingRolls !== false) {
    state.pendingRolls = [];
  }
  if (!Array.isArray(state.pendingRolls)) state.pendingRolls = [];

  // Cover resolution: GM patch > roll-decided (coverOnSuccess) > player's intent; always capped by the scene
  const maxCover = sceneCoverMax(state);
  for (const p of Object.values(state.players || {})) {
    if (p.alive === false) {
      p.cover = 'open';
    } else if (!coverDecidedByGm.has(p.id)) {
      const rollDecides = state.pendingRolls.some((r) => r.playerId === p.id && r.coverOnSuccess && !r.resolved);
      const intent = rollDecides ? null : validCover(p.coverIntent);
      if (intent && COVER_RANK[intent] > COVER_RANK[maxCover]) {
        noteGm('bilgi', `${p.name} ${COVER_LABEL[intent].toLowerCase()} hedefledi ama sahne en fazla "${maxCover}" veriyor; ${COVER_LABEL[maxCover].toLowerCase()} uygulandı. Sahnede daha iyi siper varsa scenePatch.coverAvailable'ı güncelle.`);
      }
      p.cover = capCover(intent || p.cover, maxCover);
    }
    p.coverIntent = null;
    p.moveIntent = null;
    p.assistTarget = null;
  }
  // v4.40: who was spotted while sneaking decides surprise if this reply starts combat
  const turnStealth = stealthOutcome(state);
  // v4.42: remember where the team saw enemies during the turn before this reply moves anyone
  refreshFog(state);
  // v4.37: this turn's exploration walks were handed to the GM; start the next turn fresh
  const exploreTrails = state.exploreMoves;
  state.exploreMoves = [];
  state.patrolEvents = [];
  state.noiseEvents = [];
  state.doorEvents = [];
  // v4.38: trigger events / stealth checks / halt were in the packet; spent one-shot triggers go
  resetTurnTriggers(state);

  // Clocks & Shared Team Stash (HQ / Vehicle Chest)
  const clocksBefore = (state.clocks || []).map((c) => ({ ...c }));
  // v4.72: kamp açıkken tehlike sayaçları durur (kamp olayı tehlike getiriyorsa önce kampı kapat)
  let clockPatch = reply.clockPatch;
  const campLeaving = Boolean(reply.campPatch?.close) || (typeof reply.scenePatch?.title === 'string' && reply.scenePatch.title.trim() && reply.scenePatch.title.trim() !== prevSceneTitle);
  if (state.camp && clockPatch && !campLeaving) {
    const fz = freezeDangerTicks(state.clocks, clockPatch);
    clockPatch = fz.patch;
    if (fz.frozen.length) noteGm('uyarı', `Kamptayken tehlike sayacı ilerlemez: ${fz.frozen.join(', ')} ilerlemedi. Kampı bozan bir tehlike geliyorsa önce campPatch: { "close": true } yaz, sonra sayacı ilerlet.`);
  }
  applyClockPatch(state, clockPatch);
  // v4.59: tehlike sayacı sonuçlanmadan kaldırılmasın; sahne değişirken açık tehlike unutulmasın
  for (const c of droppedDangerClocks(clocksBefore, reply.clockPatch, state.clocks)) {
    noteGm('uyarı', `"${c.label}" tehlike sayacı ${c.filled}/${c.segments} doluyken çözülmeden kaldırıldı. Tehlike sayacı bir sonuca bağlanır: ya dolar (tehlike gerçekleşir) ya da oyuncular onu durdurur (zar, karşı hamle). Sahneyi atlayacaksan önce sayacın sonucunu anlat.`);
  }
  const newSceneTitle = typeof reply.scenePatch?.title === 'string' ? reply.scenePatch.title.trim() : '';
  if (newSceneTitle && prevSceneTitle && newSceneTitle !== prevSceneTitle) {
    const open = (state.clocks || []).filter(isOpenDangerClock);
    if (open.length) {
      noteGm('bilgi', `Sahne "${newSceneTitle}" oldu ama tehlike sayacı açık: ${open.map((c) => `${c.label} ${c.filled}/${c.segments}`).join(', ')}. Tehlike ekiple geliyorsa (takip, alarm) sürdür; geride kaldıysa sonucunu anlatıp kapat.`);
    }
  }
  // v4.71: kalkış noktası (departurePatch) ve geçiş kartı (scenePatch.transition)
  {
    const depBefore = state.departure || null;
    const dp = reply.departurePatch && typeof reply.departurePatch === 'object' ? reply.departurePatch : {};
    const sceneJump = Boolean(newSceneTitle && prevSceneTitle && newSceneTitle !== prevSceneTitle);
    if (sceneJump && depBefore) {
      const st = departureStatus(depBefore, state.players);
      if (!st.ready && !dp.forced) {
        noteGm('uyarı', `Kalkış noktası "${depBefore.label}" açıkken herkes binmeden sahne değişti (binen ${st.boarded.length}/${st.total}; binmeyen: ${st.missing.map((m) => m.name).join(', ')}). Masanın çoğunluğu hazır değilken atlama: herkesin binmesini bekle ya da geride kalanların ne yaptığını anlat. Pusu/çöküş gibi gerçekten zorunlu bir geçişse departurePatch.forced: true yaz.`);
      }
      pushSystemFeed(state, '🚐 YOLA ÇIKILDI', `${depBefore.label}${depBefore.destination ? ` → ${depBefore.destination}` : ''}${st.boarded.length ? ` · ${st.boarded.map((b) => b.name).join(', ')}` : ''}`);
      delete state.departure;
    }
    if (dp.close && state.departure) {
      delete state.departure;
      pushSystemFeed(state, '🚐 KALKIŞ', 'Kalkış şimdilik ertelendi.');
    }
    if (dp.open) {
      const d = openDeparture(dp.open, state.turnNumber || 0, state.tacticalMap?.props);
      if (d) {
        state.departure = d;
        pushSystemFeed(state, '🚐 KALKIŞ NOKTASI', `${d.label}${d.destination ? ` → ${d.destination}` : ''}. Hazır olan "🚐 Bin" desin; herkes binince yola çıkılır.`);
      } else {
        noteGm('uyarı', 'departurePatch.open için label gerekli (ör. { "label": "Minibüs", "destination": "Kuzey Viyadüğü", "propId": "van" }).');
      }
    }
    // v4.72: kamp aşaması (sayaçlar durur, etkinlikler); sahne değişince kamp toplanır
    const cp = reply.campPatch && typeof reply.campPatch === 'object' ? reply.campPatch : {};
    if (state.camp && (cp.close || sceneJump)) {
      pushSystemFeed(state, '⛺ KAMP', `Kamp toplandı (${state.camp.label}). Sayaçlar yeniden işliyor.`);
      delete state.camp;
    }
    if (cp.open) {
      const c = openCamp(cp.open, state.turnNumber || 0);
      if (c) {
        state.camp = c;
        pushSystemFeed(state, '⛺ KAMP', `${c.label}: kamp kuruldu. Tehlike sayaçları durdu; her tur bir kamp etkinliği seç (yazı kutusunun üstünde ⛺ Kamp).`);
      } else {
        noteGm('uyarı', 'campPatch.open için label gerekli (ör. { "label": "Terk edilmiş metro deposu" }).');
      }
    }
    const tr = cleanTransition(reply.scenePatch?.transition, newSceneTitle);
    if (tr && sceneJump) {
      state.sceneTransition = { id: `tr_${Date.now().toString(36)}`, ...tr, turn: state.turnNumber || 0 };
      pushSystemFeed(state, '⏩ GEÇİŞ', `${tr.text} — ${tr.title}`);
    } else if (tr) {
      noteGm('bilgi', 'scenePatch.transition yalnız sahne başlığı değiştiğinde gösterilir; bu cevapta yok sayıldı.');
    }
  }
  applyStashPatch(state, reply.stashPatch);
  if (reply.clockPatch?.tick && typeof reply.clockPatch.tick === 'object') {
    for (const id of Object.keys(reply.clockPatch.tick)) {
      if (!(state.clocks || []).some((c) => c.id === id)) {
        noteGm('uyarı', `clockPatch.tick: "${id}" adında sayaç yok; önce clockPatch.add ile ekle.`);
      }
    }
  }
  // Rolls linked to clocks that don't exist would tick nothing
  for (const r of state.pendingRolls) {
    for (const key of ['clockOnFail', 'clockOnSuccess']) {
      if (r[key] && !(state.clocks || []).some((c) => c.id === r[key])) {
        noteGm('uyarı', `Zar "${r.id}": ${key} "${r[key]}" adında sayaç yok; bağlantı kaldırıldı.`);
        r[key] = null;
      }
    }
  }

  // Anyone pushed to 10 stress this turn must face a Breaking roll before play continues
  const breakingAdded = queueBreakingRolls(state);

  // Determine next phase
  if (breakingAdded > 0 || rollsAwaitingReveal(state)) {
    state.phase = 'awaiting_roll';
  } else if (reply.phase) {
    state.phase = reply.phase;
  } else {
    state.phase = state.pendingRolls.length > 0 ? 'awaiting_roll' : 'playing';
  }

  // Map patch
  if (reply.mapPatch && state.map) {
    if (reply.mapPatch.title) state.map.title = reply.mapPatch.title;
    if (Array.isArray(reply.mapPatch.nodes)) {
      state.map.nodes = reply.mapPatch.nodes;
    }
    if (Array.isArray(reply.mapPatch.edges)) {
      state.map.edges = reply.mapPatch.edges;
    }
    if (Array.isArray(reply.mapPatch.nodeUpdates)) {
      for (const upd of reply.mapPatch.nodeUpdates) {
        const existing = state.map.nodes.find((n) => n.id === upd.id);
        if (existing) {
          Object.assign(existing, upd);
        } else {
          state.map.nodes.push(upd);
        }
      }
    }
  }

  // Live Scene Tactical Sketch (battlemap props, zones, tokens & quick tokenMoves)
  if (reply.tacticalMapPatch && typeof reply.tacticalMapPatch === 'object') {
    applyTacticalMapPatch(state, reply.tacticalMapPatch);
    if (!state.tacticalMap) delete state.tacticalMapScene;
    else if (reply.tacticalMapPatch.replace || !state.tacticalMapScene || ['props', 'zones', 'tokens', 'tokenMoves', 'roof'].some((field) => reply.tacticalMapPatch[field])) {
      state.tacticalMapScene = state.scene?.title || null;
    }
    // v4.38: a brand-new map means a new place — the old map's triggers no longer fit it
    if ((reply.tacticalMapPatch.replace || reply.tacticalMapPatch.clear) && state.gmTriggers?.length && !reply.triggersPatch) {
      noteGm('bilgi', `Kroki yenilendi; eski ${state.gmTriggers.length} tetikleyici kaldırıldı. Yeni mekâna tetikleyici gerekiyorsa triggersPatch.add ile kur.`);
    }
    if (reply.tacticalMapPatch.replace || reply.tacticalMapPatch.clear) state.gmTriggers = [];
    syncInteractables(state);
    // v4.50: duvara gömülü jeton çekilir; kapalı alan / ulaşılamayan çıkış GM'e not düşer
    const mapCheck = checkTacticalMap(state.tacticalMap, reply.tacticalMapPatch);
    for (const note of mapCheck.fixed) noteGm('bilgi', note);
    for (const problem of mapCheck.problems) noteGm('uyarı', problem);
  }
  if (state.pendingGmRequest?.profilePlayerIds?.length) state.tacticalMapScene = state.scene?.title || null;
  // v4.38: GM-defined zone / interaction triggers (secret: kept off the browser state)
  if (reply.triggersPatch && typeof reply.triggersPatch === 'object') {
    for (const problem of applyTriggersPatch(state, reply.triggersPatch)) noteGm('uyarı', problem);
  }

  // Global World Map patch
  if (reply.worldMapPatch) {
    if (!state.worldMap) state.worldMap = { sectors: [], links: [] };
    // v4.74: sektör lat/lon ile yazılırsa köprü x/y'yi hesaplar; konumsuz sektör haritaya düşmez
    const unplaced = [];
    if (Array.isArray(reply.worldMapPatch.sectors)) {
      const list = reply.worldMapPatch.sectors.filter((x) => x && typeof x === 'object');
      for (const sec of list) if (!placeWorldSector(sec)) unplaced.push(sec.id || sec.name || '?');
      state.worldMap.sectors = list;
      state.worldMap.frame = WORLD_MAP_FRAME; // GM paketteki (taşınmış) çerçeveyle yazar
    }
    if (Array.isArray(reply.worldMapPatch.links)) {
      state.worldMap.links = reply.worldMapPatch.links;
    }
    if (Array.isArray(reply.worldMapPatch.sectorUpdates)) {
      for (const upd of reply.worldMapPatch.sectorUpdates) {
        if (!upd || typeof upd !== 'object') continue;
        const existing = (state.worldMap.sectors || []).find((s) => s.id === upd.id);
        if (existing) {
          Object.assign(existing, upd);
          if (upd.lat != null || upd.lon != null) placeWorldSector(existing);
        } else {
          if (!placeWorldSector(upd)) unplaced.push(upd.id || upd.name || '?');
          state.worldMap.sectors.push(upd);
        }
      }
    }
    if (unplaced.length) noteGm('uyarı', `worldMapPatch: ${unplaced.join(', ')} için konum yok; haritada görünmez. Sektörü gerçek yerinin enlem/boylamıyla yaz: { "lat": 41.0, "lon": 29.0 } (köprü x/y'yi hesaplar).`);
  }

  // Codex additions (incremental NPC dossier merging — preserves discovered facts & redacted slots)
  if (reply.codexAdd) {
    if (!state.codex) state.codex = { npcs: [], intel: [] };
    if (!Array.isArray(state.codex.npcs)) state.codex.npcs = [];
    if (!Array.isArray(state.codex.intel)) state.codex.intel = [];
    const unlockedNpcNames = [];
    let totalNewFacts = 0;

    if (Array.isArray(reply.codexAdd.npcs)) {
      for (const update of reply.codexAdd.npcs) {
        if (!update || typeof update !== 'object' || !update.id) continue;
        const rawNpc = preserveKnownCustody(update, custody.locked);
        if (rawNpc !== update) noteGm('uyarı', `${update.id} için tutsaklık dosyası son bilinen durumda kaldı. Nöbetçi kaçışı durdurduysa tutsaklığı sürdür. Oyuncular başarılı kaçışı fark ettiğinde npcCustodyPatch.reveal kullan.`);
        const idx = state.codex.npcs.findIndex((n) => n.id === rawNpc.id);
        const existing = idx >= 0 ? state.codex.npcs[idx] : null;
        const { factsAdd, facts: incomingFacts, unknownSlots: rawSlots, trust: rawTrust, trustDelta: rawTrustDelta, ...rest } = rawNpc;

        const mergedFacts = Array.isArray(existing?.facts) ? existing.facts.map((f) => ({ ...f })) : [];
        const addList = [
          ...(Array.isArray(incomingFacts) ? incomingFacts : []),
          ...(Array.isArray(factsAdd) ? factsAdd : [])
        ];
        let newForThisNpc = 0;
        let newSecretForThisNpc = 0;
        for (const f of addList) {
          if (!f || typeof f !== 'object') continue;
          const text = String(f.text || '').trim();
          if (!text) continue;
          const fid = String(f.id || `fact_${mergedFacts.length + 1}`).trim();
          const isPublic = Boolean(f.public);
          const cleanFact = {
            id: fid,
            label: f.label ? String(f.label).trim().slice(0, 48) : undefined,
            text: text.slice(0, 420),
            public: isPublic,
            turn: Number.isFinite(Number(f.turn)) ? Number(f.turn) : (isPublic ? 0 : (state.turnNumber || 0))
          };
          if (!cleanFact.label) delete cleanFact.label;
          const dupIdx = mergedFacts.findIndex((x) => x.id === fid || x.text === cleanFact.text);
          if (dupIdx >= 0) {
            mergedFacts[dupIdx] = { ...mergedFacts[dupIdx], ...cleanFact };
          } else {
            mergedFacts.push(cleanFact);
            newForThisNpc++;
            if (!isPublic) newSecretForThisNpc++;
          }
        }

        let unknownSlots = existing?.unknownSlots;
        if (rawSlots !== undefined && rawSlots !== null) {
          unknownSlots = Math.max(0, Math.min(6, Math.round(Number(rawSlots) || 0)));
        } else if (typeof unknownSlots === 'number' && newSecretForThisNpc > 0) {
          unknownSlots = Math.max(0, unknownSlots - newSecretForThisNpc);
        }

        // Oyunculara giden dosyaya adı gizli bilgiye işaret eden alan girmez (secret, gizli, agenda, plan…)
        // v4.91: son görülme/durum turu köprünündür
        for (const k of PRESENCE_FIELDS) delete rest[k];
        // v4.93: cinsiyet sesi belirler; "kadın"/"erkek" olarak saklanır
        if (Object.prototype.hasOwnProperty.call(rest, 'gender')) {
          const g = parseGender(rest.gender);
          if (g) rest.gender = g === 'f' ? 'kadın' : 'erkek';
          else delete rest.gender;
        }
        const leaked = secretNpcFields(rest);
        for (const k of leaked) delete rest[k];
        // v4.70: NPC kartı (istek, korku, ilişkiler) gm_secret/npcs.json'a yazılır; kodeks oyunculara gider
        if (Object.prototype.hasOwnProperty.call(rest, 'card')) {
          delete rest.card;
          noteGm('uyarı', `codexAdd.npcs "${rawNpc.id}": card oyunculara gideceği için atıldı. NPC kartını yalnız gm_secret/npcs.json › npcs[].card içine yaz (arşivci alt ajanı).`);
        }
        // v4.70: İlk izlenim sabittir: ekibin ilk karşılaşmadaki gözlemi (yoksa ilk notlar); sonradan değişmez
        if (existing?.firstImpression) {
          delete rest.firstImpression;
        } else {
          const fi = String(rest.firstImpression || (!existing ? rest.notes : '') || '').replace(/\s+/g, ' ').trim().slice(0, 220);
          if (fi) { rest.firstImpression = fi; rest.firstImpressionTurn = state.turnNumber || 0; } else delete rest.firstImpression;
        }
        if (leaked.length) {
          noteGm('uyarı', `codexAdd.npcs "${rawNpc.id}": ${leaked.join(', ')} alanı oyunculara gideceği için atıldı. Gizli katmanı gm_secret/npcs.json'da tut; oyuncular öğrenince factsAdd ile aç.`);
        }
        const profile = cleanNpcProfilePatch(rawNpc);
        for (const key of profile.invalid) delete rest[key];
        if (profile.invalid.length) noteGm('uyarı', `codexAdd.npcs "${rawNpc.id}": ${profile.invalid.join(', ')} geçersiz. KAMPANYA ekindeki NPC alanlarına bak.`);
        Object.assign(rest, profile.fields);
        const mergedNpc = {
          ...(existing || {}),
          ...rest
        };
        if (mergedFacts.length > 0) mergedNpc.facts = mergedFacts;
        // v4.91: GM durumu/yeri yazdı → "unutulan NPC" notu susar
        if (typeof rest.status === 'string' && rest.status.trim() && rest.status !== existing?.status) mergedNpc.statusTurn = state.turnNumber || 0;
        if (typeof unknownSlots === 'number') mergedNpc.unknownSlots = unknownSlots;

        const { before: prevTrust, after: nextTrust, needsReason } = planNpcTrust(existing, mergedNpc, rawNpc, profile.fields.trustReason);
        let trustChanged = false;
        if (needsReason) noteGm('uyarı', `${mergedNpc.name || rawNpc.id}: tutsak NPC’nin güven artışı için oyuncuların gözlemlediği trustReason yaz.`);
        if (!Object.hasOwn(profile.fields, 'trustReason') && (nextTrust !== prevTrust || (npcIsHeld(mergedNpc) && !npcIsHeld(existing)))) {
          delete mergedNpc.trustReason;
        }
        if (!needsReason && (rawTrust !== undefined || rawTrustDelta !== undefined)) {
          if (nextTrust !== null) {
            mergedNpc.trust = nextTrust;
            if (existing && nextTrust !== prevTrust) {
              trustChanged = true;
              const beforeInfo = npcTrustInfo(prevTrust ?? 0);
              const afterInfo = npcTrustInfo(nextTrust);
              const improved = nextTrust > (prevTrust ?? 0);
              const npcTitle = mergedNpc.name || mergedNpc.id;
              pushSystemFeed(
                state,
                'İLİŞKİ & GÜVEN',
                `${improved ? afterInfo.icon : '⚠️'} ${npcTitle} ekibe bakışı değişti: ${beforeInfo.label} → ${afterInfo.label}.`
              );
              recordMoment(state, {
                kind: 'trust_shift',
                text: `${npcTitle} ekibe karşı artık ${afterInfo.label.toLowerCase()} (${beforeInfo.label} → ${afterInfo.label})`
              });
            }
          }
        }

        if (idx >= 0) state.codex.npcs[idx] = mergedNpc;
        else state.codex.npcs.push(mergedNpc);

        // If an NPC's trust reaches -2 (DÜŞMAN), automatically flip their tacticalMap token to enemy (red)
        if (mergedNpc.trust === -2 && !npcIsHeld(mergedNpc) && Array.isArray(state.tacticalMap?.tokens)) {
          const npcNameKey = String(mergedNpc.name || '').trim().toLocaleLowerCase('tr-TR');
          for (const tok of state.tacticalMap.tokens) {
            if (!tok || tok.side === 'player') continue;
            const tokKey = String(tok.label || '').trim().toLocaleLowerCase('tr-TR');
            if (tok.id === mergedNpc.id || (npcNameKey && tokKey === npcNameKey)) {
              tok.side = 'enemy';
            }
          }
        }

        if (!existing || newForThisNpc > 0 || trustChanged) {
          unlockedNpcNames.push(mergedNpc.name || mergedNpc.id);
          totalNewFacts += Math.max(1, newForThisNpc);
        }
      }
    }
    if (Array.isArray(reply.codexAdd.intel)) {
      for (const entry of reply.codexAdd.intel) {
        if (!entry || typeof entry !== 'object' || !entry.id) continue;
        const idx = state.codex.intel.findIndex((i) => i.id === entry.id);
        if (idx >= 0) state.codex.intel[idx] = { ...state.codex.intel[idx], ...entry };
        else {
          state.codex.intel.push(entry);
          totalNewFacts++;
        }
      }
    }
    if (unlockedNpcNames.length > 0 || totalNewFacts > 0) {
      state.lastCodexUnlock = {
        id: `codex_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
        names: [...new Set(unlockedNpcNames)].slice(0, 4),
        count: totalNewFacts,
        turn: state.turnNumber || 0
      };
    }
  }

  for (const reveal of custody.reveals) {
    const npc = state.codex.npcs.find((record) => record?.id === reveal.npcId);
    npc.custody = 'escaped';
    npc.status = reveal.status;
    npc.currentNotes = reveal.currentNotes;
    npc.statusTurn = state.turnNumber || 0;
  }

  // Scene procedural SFX trigger (zero download cost on clients)
  const VALID_SFX = new Set(['gunfire', 'explosion', 'alarm', 'plasma', 'heartbeat', 'door_breach', 'radio_burst']);
  const sfxCue = String(reply.sfx || reply.scenePatch?.sfx || '').trim().toLowerCase();
  if (sfxCue && VALID_SFX.has(sfxCue)) {
    state.lastSfx = {
      id: `sfx_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      cue: sfxCue,
      turn: state.turnNumber
    };
  }

  // Automatic GM roleplay memory / vow recording (feeds writingAid.callbacks later; zero player bookkeeping)
  if (Array.isArray(reply.memoryAdd)) {
    const allowedKinds = new Set(['vow', 'bond', 'breaking', 'rallied', 'trust_shift']);
    for (const rawMem of reply.memoryAdd.slice(0, 3)) {
      const item = typeof rawMem === 'string' ? { text: rawMem } : rawMem;
      if (!item || typeof item !== 'object') continue;
      const text = String(item.text || '').trim();
      if (!text) continue;
      const kind = allowedKinds.has(item.kind) ? item.kind : 'vow';
      const playerIds = Array.isArray(item.playerIds)
        ? item.playerIds.filter((id) => typeof id === 'string' && state.players?.[id])
        : [];
      recordMoment(state, { kind, playerIds, text });
    }
  }

  // Chapter-end Promotion / Perk grant (bridge-authoritative)
  if (reply.promotionPatch && typeof reply.promotionPatch === 'object') {
    const promo = reply.promotionPatch;
    const rawStatPts = promo.statPoints !== undefined ? promo.statPoints : (promo.grantStat === false ? 0 : 1);
    const rawPerks = promo.perks !== undefined ? promo.perks : (promo.grantPerk === false ? 0 : 1);
    const statPoints = Math.max(0, Math.min(2, Math.round(Number(rawStatPts))));
    const perks = Math.max(0, Math.min(1, Math.round(Number(rawPerks))));
    const reason = String(promo.reason || `Bölüm Terfisi (Tur #${state.turnNumber})`).slice(0, 120);
    const allIds = Object.keys(state.players || {});
    const targetIds = (Array.isArray(promo.playerIds) && promo.playerIds.length && !promo.playerIds.includes('all'))
      ? promo.playerIds
      : allIds;
    let granted = 0;
    for (const pid of targetIds) {
      const p = state.players?.[pid];
      if (!p || p.alive === false) continue;
      if (statPoints === 0 && perks === 0) continue;
      p.pendingPromotion = {
        id: `promo_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
        reason,
        statPoints,
        perks,
        grantStat: statPoints > 0,
        grantPerk: perks > 0
      };
      granted++;
    }
    if (granted > 0) {
      pushSystemFeed(state, 'TERFİ & UZMANLIK', `🎖️ ${reason} — ${granted} direnişçi için terfi seçimi açıldı!`);
    }
  }

  // v4.57: çatışma baskısı için cevaptan önceki çatışma
  const combatBefore = state.combat ? { ...state.combat } : null;
  // Combat initiative is rolled by the bridge, including allied NPCs on the map.
  const cp = reply.combatPatch && typeof reply.combatPatch === 'object' ? reply.combatPatch : null;
  if (cp && cp.active === false) {
    if (state.combat?.active) {
      pushSystemFeed(state, 'ÇATIŞMA SONU', '🏁 Çatışma sona erdi; inisiyatif sırası kapatıldı.');
    }
    state.combat = null;
  } else {
    const startingCombat = Boolean(cp && cp.active === true && !state.combat?.active);
    const ongoingCombat = Boolean(state.combat?.active || (cp && cp.active === true));
    if (ongoingCombat) {
      let enemies = Array.isArray(state.combat?.enemies) ? state.combat.enemies.map((e) => ({ ...e })) : [];
      const readEnemy = (raw, id, previous) => {
        if (!raw || typeof raw !== 'object') return null;
        const token = state.tacticalMap?.tokens?.find((t) => t.id === id);
        const profile = resolveEnemyProfile(raw, previous, token);
        if (!profile && !raw.name) return null;
        const warning = enemyHitWarning(raw, previous, profile);
        if (warning) noteGm('uyarı', warning);
        return normalizeCombatEnemy(raw, id, { previous, profile, blocked: Boolean(warning) });
      };
      if (cp) {
        if (Array.isArray(cp.enemies)) {
          const prevById = new Map(enemies.map((enemy) => [enemy.id, enemy]));
          enemies = cp.enemies.map((e, i) => {
            const id = String(e?.id || `enemy_${i + 1}`);
            return readEnemy(e, id, prevById.get(String(e?.id || '')));
          }).filter(Boolean);
        }
        if (Array.isArray(cp.enemiesAdd)) {
          for (const e of cp.enemiesAdd) {
            const eid = String(e?.id || `enemy_${enemies.length + 1}`);
            const idx = enemies.findIndex((x) => x.id === eid);
            const clean = readEnemy(e, eid, enemies[idx]);
            if (!clean) continue;
            if (idx >= 0) enemies[idx] = clean;
            else enemies.push(clean);
          }
        }
        if (Array.isArray(cp.enemiesRemove)) {
          const rm = new Set(cp.enemiesRemove.map(String));
          enemies = enemies.filter((e) => !rm.has(e.id));
        }
      }

      // Resolve hostility before choosing allied participants.
      if (Array.isArray(state.tacticalMap?.tokens)) {
        const enemyIdSet = new Set(enemies.map((e) => e.id));
        const enemyNameSet = new Set(enemies.map((e) => String(e.name || '').trim().toLocaleLowerCase('tr-TR')).filter(Boolean));
        for (const tok of state.tacticalMap.tokens) {
          if (!tok || tok.side === 'player') continue;
          const lbl = String(tok.label || '').trim().toLocaleLowerCase('tr-TR');
          if (enemyIdSet.has(tok.id) || (lbl && enemyNameSet.has(lbl))) {
            tok.side = 'enemy';
          }
        }
      }

      const rerollEachRound = cp && typeof cp.rerollEachRound === 'boolean'
        ? cp.rerollEachRound
        : (state.combat?.rerollEachRound ?? true);
      const shouldRoll = startingCombat
        || Boolean(cp?.reroll)
        || (rerollEachRound && state.phase === 'playing' && (!cp || cp.reroll !== false));

      const round = startingCombat ? 1 : (shouldRoll ? (state.combat?.round || 1) + 1 : (state.combat?.round || 1));
      // v4.40: surprise shapes round 1 only; once the GM resolves that round the natural order returns
      const prevCombat = state.combat;
      const surprise = startingCombat ? resolveSurprise(cp, turnStealth) : null;
      // An interim reply (roll results, not a new player turn) keeps round 1's surprise order
      const keepSurprise = Boolean(!startingCombat && !shouldRoll && prevCombat?.surprise && state.phase !== 'playing');
      const previousOrder = shouldRoll ? null : (prevCombat?.baseOrder || prevCombat?.order);
      const baseOrder = rollCombatInitiative(state, enemies, previousOrder);
      const activeSurprise = keepSurprise ? prevCombat.surprise : surprise;
      const order = activeSurprise ? applySurpriseOrder(baseOrder, activeSurprise.side) : baseOrder;

      state.combat = {
        active: true,
        round,
        rerollEachRound,
        enemies,
        order
      };
      if (surprise) {
        state.combat.surprise = { side: surprise.side, round, ...(surprise.reason ? { reason: surprise.reason } : {}) };
        state.combat.baseOrder = baseOrder;
      } else if (keepSurprise) {
        state.combat.surprise = prevCombat.surprise;
        state.combat.baseOrder = baseOrder;
      }

      if (shouldRoll && order.length > 0) {
        const line = order.map((a, i) => {
          const tb = a.tiebreaks?.length ? ` [TB:${a.tiebreaks.join('/')}]` : '';
          const icon = a.side === 'enemy' ? '🔴' : '🟢';
          return `${i + 1}. ${icon} ${a.name} (${a.total}${tb})${a.surprised ? ' 💤' : ''}`;
        }).join(' → ');
        pushSystemFeed(state, `İNİSİYATİF · RAUNT #${round}`, `⚡ ${line}`);
      }
      if (surprise) {
        const why = surprise.reason ? ` (${surprise.reason})` : '';
        if (surprise.side === 'players') {
          pushSystemFeed(state, '🗡️ PUSU', `Düşmanlar gafil avlandı${why}: bu rauntta yalnız ekip hareket eder, 💤 işaretli düşmanlar karşılık veremez.`);
        } else {
          pushSystemFeed(state, '⚠️ İLK HAMLE DÜŞMANDA', `Düşman hazırlıklı${why}: bu rauntta önce düşmanlar hareket eder, ekip ardından.`);
        }
        if (surprise.auto) {
          noteGm('bilgi', `Çatışma gizlilik sahnesinde başladı; köprü sürprizi "${surprise.side}" saydı (${surprise.reason}). Bu raundu combat.surprise'a göre çöz. Farklı olmalıysa çatışmayı açarken combatPatch.surprise yaz ("players" | "enemies" | "none").`);
        }
      }
    }
  }

  if ((!state.combat?.active || prevSceneTitle !== state.scene?.title || reply.tacticalMapPatch?.replace || reply.tacticalMapPatch?.clear)
    && Array.isArray(state.squadEffects)) {
    state.squadEffects = state.squadEffects.filter((effect) => effect?.kind !== 'suppression');
  }

  const checkedReply = Array.isArray(reply.pendingRolls) ? { ...reply, pendingRolls: state.pendingRolls } : reply;
  // v4.57: düşman baskısı, çatışma ölçeği ve ekibin ödediği bedel
  {
    const livingPlayers = Object.values(state.players || {}).filter((p) => p && p.alive !== false).length;
    const pressure = trackCombatPressure({ before: combatBefore, after: state.combat, reply: checkedReply, livingPlayers });
    if (state.combat && pressure.carry) state.combat.pressure = pressure.carry;
    for (const note of pressure.notes) noteGm('uyarı', note);
    // v4.89: müttefik NPC çatışmada yalnız emir verip beklemesin
    const allies = trackIdleAllies({ before: combatBefore, after: state.combat, reply, tacticalMap: state.tacticalMap, codexNpcs: state.codex?.npcs });
    if (state.combat) {
      if (allies.carry) state.combat.allyIdle = allies.carry;
      else delete state.combat.allyIdle;
    }
    for (const note of allies.notes) noteGm('uyarı', note);
  }
  // v4.58: başarısız zarlar bir bedel getiriyor mu
  {
    const fc = trackFailureCost({ memory: state.failureCost, answeredRolls, reply: checkedReply, willpowerLost, turn: state.turnNumber || 0 });
    if (fc.memory?.recent) state.failureCost = fc.memory;
    if (fc.note) noteGm('uyarı', fc.note);
  }

  // v4.41: a new player turn begins outside combat; patrols take their next step (GM-placed tokens stay put)
  const sameMap = prevSceneTitle === state.scene?.title && !reply.tacticalMapPatch?.replace && !reply.tacticalMapPatch?.clear;
  advancePatrols(state, gmPlacedTokenIds(reply.tacticalMapPatch), sameMap ? exploreTrails : []);
  // v4.43: noises the GM narrated this reply; guards that hear them walk there next turn
  for (const problem of applyGmNoises(state, reply.noises)) noteGm('uyarı', problem);
  // v4.42: fog of war remembers where the team last saw each enemy
  refreshFog(state);
  if (Array.isArray(reply.pendingRolls) && state.scene?.conditions?.includes('sis')) {
    for (const roll of state.pendingRolls) {
      if (!directTargetRoll(roll)) continue;
      const targetId = rollTargets.get(roll.id);
      if (visibleAdjacentTarget(state, roll, targetId)) roll.visibleAdjacentTarget = true;
      else if (!targetId && state.tacticalMap?.tokens?.some((token) => token?.side === 'enemy')) {
        noteGm('bilgi', 'Sisli sahnede belirli hedefe atış için targetTokenId yaz. Köprü bitişik ve görünür hedefin sis cezasını kaldırır.');
      }
    }
  }

  // Session Recap ("Önceki Bölümde...") patch
  if (reply.recapPatch && typeof reply.recapPatch === 'object') {
    state.recap = {
      ...(state.recap || {}),
      title: reply.recapPatch.title || state.recap?.title || `Önceki Bölümde (Tur #${state.turnNumber})`,
      summary: typeof reply.recapPatch.summary === 'string' ? reply.recapPatch.summary : (state.recap?.summary || ''),
      audioUrl: reply.recapPatch.audioUrl ?? state.recap?.audioUrl ?? null,
      turnNumber: state.turnNumber,
      updatedAt: now
    };
  }

  // Private whispers (strictly keyed per playerId)
  const dispatchedWhispers = [];
  if (Array.isArray(reply.whispers)) {
    for (const w of reply.whispers) {
      if (!w.playerId || !w.text) continue;
      if (!Array.isArray(whispersMap[w.playerId])) whispersMap[w.playerId] = [];
      const whisperObj = {
        id: w.id || `wh_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        turn: state.turnNumber,
        timestamp: now,
        from: w.from || 'GİZLİ KANAL',
        text: w.text
      };
      whispersMap[w.playerId].push(whisperObj);
      dispatchedWhispers.push({ playerId: w.playerId, whisper: whisperObj });
    }
  }

  // v4.65: "Takım" desteği GM'in istediği zarlardan yakındaki ilk arkadaşınkine bağlanır
  for (const b of bindTeamAssists(state)) {
    pushSystemFeed(state, 'DESTEK', `🤝 ${b.by} takım desteğini ${b.targetName} kişisinin zarına verdi (+2).`);
  }

  // Writing review: style notes for the GM's next packet + spotlight/opening memory
  if (Array.isArray(state.liveSceneResults) && Array.isArray(requestPacket?.liveSceneResults)) {
    const seen = new Set(requestPacket.liveSceneResults.map((result) => result.id));
    state.liveSceneResults = state.liveSceneResults.filter((result) => !seen.has(result.id));
    if (!state.liveSceneResults.length) delete state.liveSceneResults;
  }
  // v4.61: NPC repliğini kodeks kimliğine bağla, sesini sabitle (etiket değişse de aynı ses).
  // codexAdd'den sonra: aynı cevapta eklenen NPC'nin ilk repliği de bağlanır.
  for (const note of bindNpcVoices(state, addedFeedEntries, Array.isArray(reply.feedEntries) ? reply.feedEntries : [])) noteGm('uyarı', note);
  // Eşlik iznini bu cevapta tamamlanan kamp ve kroki üzerinden doğrula.
  if (!closingRequest) {
    const group = reply.liveScenes !== undefined;
    if (group && reply.liveScene !== undefined) {
      noteGm('uyarı', 'Canlı konuşma teklifi için liveScene veya liveScenes alanlarından birini kullan.');
    } else {
      for (const [level, text] of applyLiveSceneReply(state, group ? reply.liveScenes : reply.liveScene, { group })) noteGm(level, text);
    }
  }
  // v4.69: sahnedekiler (mekân değişince sıfırlanır; scenePatch.cast + bu cevapta konuşanlar)
  if (state.camp && Array.isArray(reply.campPatch?.chatNpcIds)) {
    const chatNpcIds = reply.campPatch.chatNpcIds;
    const projected = { ...state, camp: { chatNpcIds } };
    state.camp.chatNpcIds = campChatTargets(projected).map((npc) => npc.id).filter((id) => chatNpcIds.includes(id));
  }
  const declaredInterrogations = reply.campPatch?.interrogationNpcIds;
  if (state.camp && (Array.isArray(declaredInterrogations) || Array.isArray(state.camp.interrogationNpcIds))) {
    const previous = new Set(state.camp.interrogationNpcIds);
    const access = new Set(Array.isArray(declaredInterrogations) ? declaredInterrogations : previous);
    // Keep the last known access until the table learns about a successful escape.
    for (const npcId of Object.keys(state.pendingNpcEscapes || {})) {
      if (previous.has(npcId)) access.add(npcId);
      else access.delete(npcId);
    }
    state.camp.interrogationNpcIds = campInterrogationTargets(state, [...access]).map((npc) => npc.id);
  }
  const unknownCast = updateSceneCast(state, reply, addedFeedEntries);
  // v4.91: NPC'nin son görüldüğü tur ve sahne (dosyada "📍 Son görülme"; uzun süre görünmeyen dost NPC için GM notu)
  const unseenCaptives = new Set(custody.locked);
  for (const { npcId, name, witness } of custody.stopped) {
    unseenCaptives.delete(npcId);
    noteGm('bilgi', `${witness}, ${name} için kaçış girişimini durdurdu. NPC tutsak kalıyor.`);
  }
  markNpcsSeen(state, addedFeedEntries, state.turnNumber || 0, state.scene?.title, unseenCaptives);
  if (unknownCast.length) noteGm('uyarı', `scenePatch.cast: ${unknownCast.join(', ')} kodekste yok; sahnedekilere eklenmedi. Önce codexAdd.npcs ile ekle ya da kodeks id'sini yaz.`);
  // GM'in ve köprünün görsel isteklerini birlikte kuyruğa al. Aynı cevabın sahnesi krokiyi bekler.
  const { jobs: requestedJobs, problems } = normalizeMediaRequests(reply.mediaRequests, state);
  for (const msg of problems) noteGm('uyarı', msg);
  const autoReqs = autoMediaRequests(state, reply, { pending: listJobs(MEDIA_JOBS_DIR), prevSceneTitle });
  const { jobs: autoJobs } = normalizeMediaRequests(autoReqs, state);
  const jobs = [...requestedJobs, ...autoJobs];
  const battlemapJobs = jobs.filter((job) => job.kind === 'battlemap');
  const battlemapIds = battlemapJobs.map((job) => job.id);
  for (const job of jobs) {
    if (job.kind === 'scene') {
      if (battlemapIds.length) job.waitForBattlemaps = battlemapIds;
      if (state.scene) state.scene.mediaPending = job.id;
    }
    if (job.kind === 'battlemap' && state.tacticalMap) state.tacticalMap.backdropPending = job.id;
  }
  // Ajanlar dosyaları ayrı süreçten alır. Beklenen battlemap dosyalarını önce görünür yap.
  if (jobs.length) writeJobs(MEDIA_JOBS_DIR, [...battlemapJobs, ...jobs.filter((job) => job.kind !== 'battlemap')]);
  if (requestedJobs.length && state.mediaQuota) {
    noteGm('uyarı', `Görsel kotası dolu (${state.mediaQuota.agents.join(', ')}): ${requestedJobs.map((j) => j.id).join(', ')} kuyrukta bekleyecek, başka ajan gelince üretilecek. Kota açılana kadar yeni görsel isteme.`);
  }
  if (autoReqs.length) {
    rememberAutoMedia(state, autoReqs);
    const what = autoReqs.map((r) => (r.auto === 'portrait'
      ? `${(state.codex?.npcs || []).find((n) => n.id === r.npcId)?.name || r.npcId} portresi (${r.lines} repliği var, portresi yoktu)`
      : r.auto === 'battlemap'
        ? `"${r.title}" battlemap'i (yeni kroki, arka plan seçilmemişti; nesne yerleşimi işe eklendi)`
        : `"${r.title}" sahne görseli (yeni mekân, görsel seçilmemişti)`)).join(' · ');
    noteGm('bilgi', `🤖 Köprü otomatik görsel ısmarladı: ${what}. Prompt yalnız kodeks/sahne bilgisinden; daha iyisini istersen mediaRequests ile kendin iste, istemediğin cevapta "autoMedia": false yaz.`);
  }
  const continuity = planContinuityPatch(state, reply.continuityPatch);
  if (continuity.notes) state.writingMemory = { ...state.writingMemory, sceneNotes: continuity.notes };
  for (const warning of continuity.warnings) noteGm('uyarı', warning);

  const tracePlan = planDecisionTraces(state, reply.tracePatch);
  if (tracePlan.traces) (state.codex ??= {}).traces = tracePlan.traces;
  for (const warning of tracePlan.warnings) noteGm('uyarı', warning);
  for (const event of tracePlan.events) pushSystemFeed(state, event.speaker, event.text);

  for (const note of reviewReply(state, reply, addedFeedEntries, {
    actions: Array.isArray(requestPacket?.actions) ? requestPacket.actions : [],
    eventType: requestPacket?.eventType
  })) noteGm(note.level, note.text);
  const wpWhisperNote = reviewWillpowerWhispers(state, reply);
  if (wpWhisperNote) noteGm('bilgi', wpWhisperNote);
  if (typeof request?.queuedAt === 'number') {
    recordTiming(state, {
      ms: Date.now() - request.queuedAt,
      eventType: requestPacket?.eventType,
      media: Array.isArray(reply.mediaRequests) && reply.mediaRequests.length > 0,
      rejected: Boolean(requestPacket?.rejectedReply)
    });
  }
  delete state.pendingGmRequest;
  // v4.55: kapanış cevabı uygulandı → bölüm kapandı (Host yeni oturumu başlatana dek tur gönderilmez)
  if (closingRequest) {
    // v4.61: jenerik kapanış sahnesini altyazı olarak gösterir (yalnız anlatı ve NPC satırları)
    const feedIds = addedFeedEntries.filter((e) => e.type === 'narration' || e.type === 'npc').map((e) => e.id).slice(0, 12);
    state.sessionClosed = { turn: state.turnNumber || 0, at: now, ...(feedIds.length ? { feedIds } : {}) };
    delete state.sessionClosing;
  }
  // Non-blocking Gemini TTS narration: mark pending before initial state_update so liveScene waits for narrator first
  const speakable = addedFeedEntries.filter((e) =>
    (e.type === 'narration' || e.type === 'npc' || e.type === 'broadcast') && e.text?.trim()
  );
  const willSynthesizeTts = speakable.length > 0 && reply.tts !== false && getTtsConfig().enabled;
  if (willSynthesizeTts) {
    state.ttsPending = { turn: state.turnNumber || 0, entryId: speakable[0].id };
  } else {
    delete state.ttsPending;
  }
  if (state.phase !== 'awaiting_roll' || !queuePreparedRolls(state)) writeJsonAtomic(PUBLIC_STATE_PATH, state);
  writeJsonAtomic(WHISPERS_PATH, whispersMap);

  // Hikâye Kitabı: cevap başarıyla uygulandıktan sonra (reddedilen cevap kitaba girmez)
  try {
    const story = [];
    const sp = reply.scenePatch;
    if (sp && typeof sp.title === 'string' && sp.title.trim() && sp.title !== prevSceneTitle) {
      story.push({ turn: state.turnNumber, kind: 'scene', title: sp.title.trim().slice(0, 120), subtitle: typeof sp.subtitle === 'string' ? sp.subtitle.slice(0, 160) : undefined });
    }
    if (reply.recapPatch && typeof reply.recapPatch.summary === 'string' && reply.recapPatch.summary.trim()) {
      story.push({ turn: state.turnNumber, kind: 'recap', title: state.recap?.title, text: reply.recapPatch.summary.trim().slice(0, 4000) });
    }
    for (const e of addedFeedEntries) {
      const r = storyRecordFromFeed(e, state.turnNumber);
      if (r) story.push(r);
    }
    appendStory(STORY_PATH, story);
    // Oturum sonu cevabı yazıldı: raporu arka planda hazırla ve özel depoya gönder (oyunu bekletmez)
    if (requestPacket?.eventType === 'session_end') {
      runSessionReportInBackground({ label: state.recap?.title || '', onStatus: (s) => broadcastSSE('report_status', s) });
    }
  } catch (err) {
    console.warn('[story] Hikâye kitabına yazılamadı:', err.message);
  }
  appendLog({ kind: 'gm_reply', fileName, turnNumber: state.turnNumber, reply });

  recordBridgeDiagnostic('gm_reply_applied', state, { submissionId: request.submissionId });
  archiveInboxPacket(request.inboxFile);

  broadcastSSE('state_update', { state, whispersByPlayer: whispersMap, dispatchedWhispers });
  console.log(`[bridge] Applied GM reply (${fileName}) -> Turn #${state.turnNumber} (${state.phase})`);

  // Non-blocking Gemini TTS narration (text appears immediately; BG3 narrator audio streams ~2-4s later)
  if (willSynthesizeTts) {
    const anchorId = speakable[0].id;
    const stem = `tts_t${String(state.turnNumber || 0).padStart(3, '0')}_${Date.now()}`;
    const clearPendingTts = () => {
      const freshState = readJsonSafe(PUBLIC_STATE_PATH, null);
      if (!freshState || freshState.gmSessionId !== state.gmSessionId) return;
      if (freshState.ttsPending?.entryId !== anchorId) return;
      delete freshState.ttsPending;
      writeJsonAtomic(PUBLIC_STATE_PATH, freshState);
      broadcastSSE('state_update', { state: freshState, whispersByPlayer: readJsonSafe(WHISPERS_PATH, {}) });
    };
    synthesizeTurnAudio(speakable.map((e) => {
      const voiceProfile = voiceProfileFor(state, e);
      return voiceProfile ? { ...e, voiceProfile } : e;
    }), MEDIA_DIR, stem, { separateEntries: closingRequest })
      .then((res) => {
        if (!res) { clearPendingTts(); return; }
        const freshState = readJsonSafe(PUBLIC_STATE_PATH, null);
        if (!freshState || freshState.gmSessionId !== state.gmSessionId || !Array.isArray(freshState.feed)) return;
        const target = freshState.feed.find((e) => e.id === anchorId);
        if (!target) { if (freshState.ttsPending?.entryId === anchorId) clearPendingTts(); return; }
        if (freshState.ttsPending?.entryId === anchorId) delete freshState.ttsPending;
        target.audioUrl = res.url;
        target.audioFilter = res.filter;
        if (Array.isArray(res.cues) && res.cues.length) target.audioCues = res.cues;
        if (Number.isFinite(res.durationSec)) target.audioDurationSec = res.durationSec;
        writeJsonAtomic(PUBLIC_STATE_PATH, freshState);
        broadcastSSE('state_update', {
          state: freshState,
          whispersByPlayer: readJsonSafe(WHISPERS_PATH, {}),
          audioReady: { entryId: anchorId, url: res.url, filter: res.filter, cues: res.cues, durationSec: res.durationSec }
        });
        console.log(`[tts] Ready (${res.model}, ${Math.round(res.bytes / 1024)} KB) -> ${res.url}`);
      })
      .catch((err) => {
        clearPendingTts();
        recordBridgeDiagnostic('tts_failed', state, { errorType: err?.name });
        console.warn(`[tts] Skipped for Turn #${state.turnNumber}:`, err.message);
      });
  }

  // Optional Gemini TTS for "Önceki Bölümde..." recap when GM sets recapPatch.speak = true
  if (reply.recapPatch?.speak && reply.recapPatch?.summary?.trim() && getTtsConfig().enabled) {
    const recapStem = `tts_recap_t${String(state.turnNumber || 0).padStart(3, '0')}_${Date.now()}`;
    synthesizeTurnAudio(
      [{ type: 'narration', speaker: 'ANLATICI', text: reply.recapPatch.summary.trim() }],
      MEDIA_DIR,
      recapStem
    )
      .then((res) => {
        if (!res) return;
        const freshState = readJsonSafe(PUBLIC_STATE_PATH, null);
        if (freshState?.gmSessionId !== state.gmSessionId || freshState?.recap?.updatedAt !== state.recap.updatedAt) return;
        freshState.recap.audioUrl = res.url;
        writeJsonAtomic(PUBLIC_STATE_PATH, freshState);
        broadcastSSE('state_update', {
          state: freshState,
          whispersByPlayer: readJsonSafe(WHISPERS_PATH, {}),
          recapAudioReady: { url: res.url }
        });
        console.log(`[tts] Recap ready (${Math.round(res.bytes / 1024)} KB) -> ${res.url}`);
      })
      .catch((err) => {
        recordBridgeDiagnostic('tts_failed', state, { errorType: err?.name });
        console.warn('[tts] Recap skipped:', err.message);
      });
  }
}
