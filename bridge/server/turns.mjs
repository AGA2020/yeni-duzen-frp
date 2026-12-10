// Tur paketleri: inbox kuyruğu, outbox taraması, red & yeniden gönderim
// (bridge/gm-bridge.mjs'ten bölündü; giriş noktası ve zamanlayıcılar gm-bridge.mjs'te)
import { CURRENT_VERSION } from '../../docs/changelog.js';
import { cleanCharacterGender } from '../../docs/game-data.js';
import { STAT_KEYS, WILLPOWER_MAX, archetypePassiveOf, bleedOutTurnsOf, cleanMoveIntent, maxStressOf, statModOf, willpowerOf, willpowerTierInfo } from '../../docs/items.js';
import { migrateWorldMap } from '../../docs/world-map.js';
import { mediaBackupEnabled, pendingSummary } from '../media-jobs.mjs';
import { castAid, offSceneCustodyAid, readNpcProfiles } from '../npc-cast.mjs';
import { aliasNote, bindCardsToCodex } from '../npc-presence.mjs';
import { buildWritingAid, bumpStat, findPlanLeak, prepHint } from '../writing-aid.mjs';
import { willpowerAid } from '../willpower-aid.mjs';
import { chapterNumberOf, tableLimitsForGm } from '../../docs/client-rules.js';
import { departureStatus } from '../../docs/departure.js';
import { campChatTargets, campInterrogationTargets } from '../../docs/camp.js';
import { applyOutboxReply } from './apply-reply.mjs';
import { prepareGmContext } from './gm-context.mjs';
import { allyInventoryForPacket } from './ally-inventory.mjs';
import { npcEscapesForGm } from './npc-custody.mjs';
import { preparePlayerRolls, previewRollConsequences, rollsAwaitingReveal } from './player-rolls.mjs';
import { GM_BRIEF, GM_BRIEF_SHORT, briefForPacket, compactWritingAid, dedupeNpcLines, loadoutOf, noteGm, takeGmNotes } from './gm-feedback.mjs';
import { sceneCoverMax, stressTier, validCover } from './rules.mjs';
import { INBOX_DIR, MEDIA_JOBS_DIR, NPCS_SECRET_PATH, OUTBOX_DIR, PROCESSED_DIR, PUBLIC_STATE_PATH, STAGED_TURN_PATH, appendLog, prepStatus, readJsonSafe, recordBridgeDiagnostic, writeJsonAtomic } from './store.mjs';
import { triggersForPacket } from './triggers.mjs';
import { dropOfferedLiveScene, tableLiveScenes } from './live-scene.mjs';
import { endTableLiveScenes } from './live-npc-routes.mjs';
import { recoveredThisMission, willpowerMissionId } from '../willpower-rules.mjs';
import { characterPrinciples } from '../../docs/principles.js';
import { sceneContinuity } from '../scene-continuity.mjs';
import { activeDecisionTraces } from '../decision-traces.mjs';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const CHAPTER_FOUR_OPENING = {
  objective: 'Sektör 04’ü işgalden kurtarmak.',
  purpose: 'İnsanlığın kendi geleceğini belirleyebilmesi için.',
  firstDecision: 'Sektör 04 ile bağlantıyı nasıl açık tutacağız?',
  directive: 'Bölüm 4’te Yayla Sığınağı’ndaki aynı harita masasından devam et. İstasyon 9 tehdidini ve eldeki iki plazma kasasını kısaca an; yayını veya intro brifingini baştan oynatma. Ekip ilk hamleyi henüz seçmediyse Kuzgun bağlantıyı açık tutmak için ilk ne yapacaklarını sorsun. Oyuncular bir plan söylemişse soruyu tekrarlama, o planı ele al. Cevabı, yöntemi ve ilk hamleyi onlar belirler.'
};

// Brief + notes go first: wait-for-turn prints this packet to the GM agent every turn
export function buildInboxPacket(state, { eventType, actions = [], resolvedRolls = [], rollPreview = state,
  habits = [], callbacks = [], tempo = null, recap = null, prepTurn = false, voices = [], balance = null, extra = {} }) {
  const { mode: briefMode, protocolChanges } = briefForPacket(state);
  const prep = prepTurn ? prepHint(state, prepStatus(), { tempo, briefFull: briefMode === 'full' }) : null;
  const missionId = willpowerMissionId(state);
  const playerTurn = eventType === 'player_turn';
  const resolvingAction = playerTurn || eventType === 'roll_result';
  const chapterFourStarted = Number.isInteger(state.chapterFourStartedTurn);
  const chapterFourOpening = resolvingAction && state.chapterFourStartedTurn === (state.turnNumber || 0);
  let npcCast;
  if (playerTurn || state.sceneCast?.ids?.length) {
    const { cards, list } = readNpcProfiles(NPCS_SECRET_PATH);
    const bound = bindCardsToCodex(cards, list, state.codex?.npcs);
    const cardAlias = aliasNote(state, bound.aliases);
    if (cardAlias) noteGm('bilgi', cardAlias);
    npcCast = castAid(state, playerTurn ? actions : [], bound.cards);
  }
  const allyInventories = allyInventoryForPacket(state);
  const backupEnabled = mediaBackupEnabled(MEDIA_JOBS_DIR);
  return {
    protocolVersion: CURRENT_VERSION,
    gmNotes: takeGmNotes(state),
    briefMode,
    protocolChanges,
    gmBrief: briefMode === 'full' ? GM_BRIEF : protocolChanges ? undefined : GM_BRIEF_SHORT(),
    eventType,
    ...extra,
    turnNumber: state.turnNumber || 0,
    submittedAt: new Date().toISOString(),
    actions,
    resolvedRolls,
    missionId,
    ...(state.chapterThreeOpening?.startedAt || chapterFourStarted ? { chapter: chapterNumberOf(state) } : {}),
    ...(chapterFourOpening ? { chapterOpening: CHAPTER_FOUR_OPENING } : {}),
    clocks: rollPreview.clocks || [],
    combat: state.combat || null,
    tacticalMap: state.tacticalMap || null,
    ...(Object.keys(allyInventories).length ? { allyInventories } : {}),
    // v4.37: çatışma dışında bu tur krokide yürüyenler (konumlar tacticalMap'te zaten güncel)
    ...(Array.isArray(state.exploreMoves) && state.exploreMoves.length ? { exploreMoves: state.exploreMoves } : {}),
    ...(Array.isArray(state.patrolEvents) && state.patrolEvents.length ? { patrolEvents: state.patrolEvents } : {}),
    ...(Array.isArray(state.noiseEvents) && state.noiseEvents.length ? { noiseEvents: state.noiseEvents } : {}),
    // v4.46: oyuncuların açtığı/kapattığı/kurcaladığı kapılar
    ...(Array.isArray(state.doorEvents) && state.doorEvents.length ? { doorEvents: state.doorEvents } : {}),
    // v4.38: bu tur ateşlenen tetikleyiciler (GM notu ve zar sonucuyla), kurulu tetikleyiciler, keşif durdurması
    ...(Array.isArray(state.gmTriggerEvents) && state.gmTriggerEvents.length ? { triggerEvents: state.gmTriggerEvents } : {}),
    ...(Array.isArray(state.gmTriggers) && state.gmTriggers.length ? { triggers: triggersForPacket(state) } : {}),
    ...(state.exploreHalt ? { exploreHalt: state.exploreHalt } : {}),
    // v4.72: kamp aşaması: sayaçlar durdu; etkinlikler actions[].campActivity'de
    ...(state.camp ? { camp: campForGm(state) } : {}),
    // v4.71: açık kalkış noktası: kim bindi, kim bekleniyor
    ...(state.departure ? { departure: departureForGm(state) } : {}),
    // v4.81: bu tur biten canlı NPC konuşmaları (döküm + NPC'nin GM'e özeti)
    ...(Array.isArray(state.liveSceneResults) && state.liveSceneResults.length ? { liveSceneResults: state.liveSceneResults } : {}),
    // v4.70: Host'un masa sınırları (romantizm, kesin sınırlar)
    tableLimits: tableLimitsForGm(state.tableLimits),
    coverAvailable: sceneCoverMax(state),
    squadEffects: rollPreview.squadEffects || [],
    ...(state.stash ? {
      stash: {
        label: state.stash.label || 'Ekip Kasası',
        accessible: Boolean(state.stash.accessible),
        items: (state.stash.items || []).map((i) => ({
          id: i.id,
          name: i.name,
          type: i.type,
          ...(typeof i.ammo === 'number' ? { ammo: i.ammo } : {}),
          ...(typeof i.uses === 'number' ? { uses: i.uses } : {})
        }))
      }
    } : {}),
    mediaJobs: pendingSummary(MEDIA_JOBS_DIR),
    mediaBackupEnabled: backupEnabled,
    // v4.66: görsel kotası doluyken: hangi ajanlar, kaç iş bekliyor → yeni görsel isteme
    ...(state.mediaQuota ? { mediaQuota: { ...state.mediaQuota, hint: backupEnabled
      ? 'Görsel kotası dolu: yeni mediaRequests yazma; Antigravity kotası doluysa yedek üretici devralabilir. Sahneyi eldeki görsellerle sür.'
      : 'Görsel kotası dolu ve Host yedeği kapattı. Codex isteme; yeni mediaRequests yazma. Oyun eldeki görsellerle sürer.' } } : {}),
    // v4.68: iradesi sarsılanlar (her tur bir an; kademe inince iç ses fısıltısı)
    writingAid: compactWritingAid({
      ...buildWritingAid(state, { habits, callbacks, tempo, recap, prep, voices, balance }),
      continuity: resolvingAction ? sceneContinuity(state, { actions, cast: npcCast?.cast }) : undefined,
      traces: resolvingAction ? activeDecisionTraces(state) : undefined,
      offSceneCaptives: resolvingAction ? offSceneCustodyAid(state, npcCast?.cast) : undefined,
      hiddenNpcEscapes: npcEscapesForGm(state),
      willpower: willpowerAid(state), cast: npcCast?.cast, npcThreads: npcCast?.threads
    }),
    rosterSnapshot: Object.values(rollPreview.players || {}).map((p) => ({
      id: p.id,
      name: p.name,
      age: p.age,
      gender: cleanCharacterGender(p.gender),
      generation: p.generation,
      archetypeId: p.archetypeId || p.archetype,
      archetype: p.archetype,
      ...(archetypePassiveOf(p) ? { classPassive: `${archetypePassiveOf(p).name}: ${archetypePassiveOf(p).desc}` } : {}),
      hp: p.hp,
      maxHp: p.maxHp,
      bleedOutTurns: bleedOutTurnsOf(p),
      stress: p.stress,
      maxStress: maxStressOf(p),
      stressTier: stressTier(p.stress, p),
      willpower: willpowerOf(p),
      willpowerMax: WILLPOWER_MAX,
      willpowerTier: willpowerTierInfo(willpowerOf(p)).tier,
      ...(recoveredThisMission(state, p, missionId) ? { willpowerRecovered: true } : {}),
      cover: p.cover,
      coverIntent: validCover(p.coverIntent),
      ...(cleanMoveIntent(p.moveIntent) ? { moveIntent: cleanMoveIntent(p.moveIntent) } : {}),
      afk: Boolean(p.afk),
      stats: p.stats,
      statMods: Object.fromEntries(STAT_KEYS.map((k) => [k, statModOf(p, k)])),
      perks: p.perks || [],
      statusEffects: p.statusEffects || [],
      inventory: p.inventory || [],
      temperament: p.temperament || '',
      motive: p.motive || '',
      principles: characterPrinciples(p),
      bio: p.bio || '',
      loadout: loadoutOf(p)
    }))
  };
}

function campForGm(state) {
  const c = state.camp;
  const rounds = Number(c.rounds) || 0;
  return {
    label: c.label, openedTurn: c.openedTurn, rounds,
    chatTargets: campChatTargets(state).map(({ id, name }) => ({ id, name })),
    interrogationTargets: campInterrogationTargets(state).map(({ id, name }) => ({ id, name })),
    hint: rounds >= 3
      ? `Kamp ${rounds} turdur sürüyor: toparla. Son bir kamp anı ver ve departurePatch ile kalkış aç (ya da campPatch.close).`
      : 'Kamp: tehlike sayaçları durdu. Her oyuncunun actions[].campActivity etkinliğine kısa bir sahne ver (sohbette NPC kartını kullan, iyi geçerse trustDelta +1; tamirde somut bir kazanç: mermi, kullanım, siper). Kamp boyunca 1–2 tehlikesiz kamp olayı (eski bir anı, bir itiraf, telsizde bir ses). Kamptan çıkış kalkış noktasıyla.'
  };
}

function departureForGm(state) {
  const d = state.departure;
  const st = departureStatus(d, state.players);
  return {
    label: d.label, destination: d.destination, propId: d.propId, openedTurn: d.openedTurn,
    boarded: st.boarded.map((b) => b.name), missing: st.missing.map((m) => m.name), ready: st.ready,
    hint: st.ready
      ? 'Herkes bindi: bu cevapta yola çık (scenePatch.title + istersen scenePatch.transition, ör. "20 dakika sonra").'
      : `Bekleniyor: ${st.missing.map((m) => m.name).join(', ')}. Sahneyi değiştirme; binmeyenlerin hamlesini oynat. Gerçekten zorunluysa departurePatch.forced: true.`
  };
}

export function inboxFileName(state, suffix = '') {
  return `turn_${Date.now()}_${String(state.turnNumber || 0).padStart(3, '0')}${suffix}.json`;
}

export function writeInboxPacket(state, inboxPacket, inboxFile = inboxFileName(state), rollDetails) {
  writeJsonAtomic(path.join(INBOX_DIR, inboxFile), inboxPacket);
  appendLog({ kind: 'player_inbox', fileName: inboxFile, packet: inboxPacket, ...(rollDetails?.length ? { rollDetails } : {}) });
  return inboxFile;
}

export function archiveInboxPacket(inboxFile) {
  if (!inboxFile) return;
  try { fs.renameSync(path.join(INBOX_DIR, inboxFile), path.join(PROCESSED_DIR, inboxFile)); } catch { /* already archived */ }
}

export function publishStagedTurn(state) {
  if (!fs.existsSync(STAGED_TURN_PATH)) return;
  const staged = JSON.parse(fs.readFileSync(STAGED_TURN_PATH, 'utf8'));
  const current = state ?? (fs.existsSync(PUBLIC_STATE_PATH)
    ? JSON.parse(fs.readFileSync(PUBLIC_STATE_PATH, 'utf8'))
    : {});
  const request = current.pendingGmRequest;
  const matchesRequest = request?.inboxFile === staged.inboxFile && request?.requestId === staged.packet?.requestId;
  const matchesLegacy = !staged.packet?.requestId && typeof staged.id === 'string'
    && current.turnSubmissions?.[staged.id] === staged.inboxFile;
  if (typeof staged.inboxFile === 'string' && (matchesRequest || matchesLegacy)
    && (current.turnSubmissionEpoch ?? null) === staged.epoch) {
    if (staged.replace || !fs.existsSync(path.join(INBOX_DIR, staged.inboxFile))) {
      writeInboxPacket(current, staged.packet, staged.inboxFile, staged.rollDetails);
      recordBridgeDiagnostic('turn_queued', current, { submissionId: staged.id });
    }
  }
  fs.unlinkSync(STAGED_TURN_PATH);
}

export function queueInboxPacket(state, opts, submissionId, profilePlayerIds) {
  const previous = state.pendingGmRequest;
  if (!opts.waitForRolls && ['player_turn', 'roll_result', 'session_end'].includes(opts.eventType)) {
    closeLiveScenesForTurn(state, opts.eventType === 'session_end' ? 'oturum kapanıyor' : 'tur gönderildi');
  }
  migrateWorldMap(state.worldMap); // v4.55: GM dünya haritasını hep görselle aynı çerçevede görür
  const sessionId = state.gmSessionId ??= crypto.randomUUID();
  const requestId = crypto.randomUUID();
  const inboxFile = inboxFileName(state, `_${requestId}`);
  const inboxPacket = { ...buildInboxPacket(state, opts), sessionId, requestId };
  prepareGmContext(state, inboxPacket);
  inboxPacket.writingAid = dedupeNpcLines(inboxPacket.writingAid, state.codex?.npcs);
  state.pendingGmRequest = { requestId, inboxFile, submissionId, queuedAt: Date.now(),
    ...(profilePlayerIds ? { profilePlayerIds } : {}), ...(opts.waitForRolls ? { waitForRolls: true } : {}) };
  // Publish after committing the state so the GM only sees a request the bridge can accept.
  writeJsonAtomic(STAGED_TURN_PATH, {
    id: submissionId, epoch: state.turnSubmissionEpoch ?? null, inboxFile, packet: inboxPacket,
    ...(opts.resolvedRolls?.length ? { rollDetails: opts.resolvedRolls } : {})
  });
  if (submissionId) {
    state.turnSubmissions = { ...state.turnSubmissions, [submissionId]: inboxFile };
  }
  writeJsonAtomic(PUBLIC_STATE_PATH, state);
  publishStagedTurn(state);
  archiveInboxPacket(previous?.inboxFile);
  return { inboxFile, inboxPacket };
}

export function closeLiveScenesForTurn(state, reason = 'tur gönderildi') {
  endTableLiveScenes(reason, state);
  for (const scene of tableLiveScenes(state)) dropOfferedLiveScene(state, scene);
}

export function queueOpeningMap(state, resumeRollReply = state.pendingGmRequest?.waitForRolls) {
  const phase = state.phase === 'awaiting_roll' ? 'awaiting_roll' : resumeRollReply ? 'gm_thinking' : 'playing';
  state.openingMapPending = { phase, ...(resumeRollReply ? { resumeRollReply: true } : {}) };
  state.phase = 'gm_thinking';
  return queueInboxPacket(state, {
    eventType: 'opening_map',
    extra: { openingMap: {
      scene: state.scene,
      directive: 'Oyun açılmadan kayıtlı sahnenin oynanabilir yerleşimini kur. Cevapta yalnız tacticalMapPatch ve eşleşen istek kimliklerini gönder. Sahneyi, turu ve hamleleri ilerletme. Zemin görselini bekleme.'
    } }
  });
}

export function queuePreparedRolls(state, { reissue = false } = {}) {
  const prepared = preparePlayerRolls(state);
  if ((!prepared && !reissue) || (state.pendingRolls || []).some((roll) => roll.awaitingDecision)) return false;
  const pending = (state.pendingRolls || []).map((roll) => roll.resolved ? roll : {
    ...roll, resolved: true, result: state.preparedRolls[roll.id].result
  });
  if (!pending.length) return false;
  const resolvedRolls = [...(state.previousRollBatches || []), ...pending];
  queueInboxPacket(state, {
    eventType: 'roll_result', resolvedRolls, rollPreview: previewRollConsequences(state), waitForRolls: true,
    extra: { rollReveal: {
      directive: 'resolvedRolls, GM cevabında kullanacağın kesin sonuçlardır. Cevabı şimdi check-reply.mjs <taslak> --send ile gönder. Son zarın masada açılmasını köprü bekler. Bir sonraki isteği yalnız gönderimden sonra wait-for-turn.mjs --after <requestId> ile bekle. Ek kırılma veya beraberlik zarı bu isteğin yerini alır. Tam hesap: node bridge/wait-for-turn.mjs --rolls.'
    } }
  });
  return true;
}

export function migrateLegacyInbox() {
  publishStagedTurn();
  const state = readJsonSafe(PUBLIC_STATE_PATH, {});
  if (state.gmSessionId || state.phase !== 'gm_thinking') return;
  const inboxFile = fs.readdirSync(INBOX_DIR).filter((file) => file.endsWith('.json')).sort().at(-1);
  if (!inboxFile) return;
  const packet = readJsonSafe(path.join(INBOX_DIR, inboxFile), null);
  if (!packet) return;
  const sessionId = state.gmSessionId = crypto.randomUUID();
  const requestId = crypto.randomUUID();
  state.pendingGmRequest = { requestId, inboxFile };
  // Upgrade an already queued request in place after a bridge update.
  writeJsonAtomic(STAGED_TURN_PATH, {
    epoch: state.turnSubmissionEpoch ?? null, inboxFile,
    packet: { ...packet, protocolVersion: CURRENT_VERSION, sessionId, requestId }, replace: true
  });
  writeJsonAtomic(PUBLIC_STATE_PATH, state);
  publishStagedTurn(state);
}

// A reply the bridge can't apply is rejected as a whole (state is only written at the very end of
// applyOutboxReply, so nothing half-applies). Retrying it would loop forever, so it is archived and
// the GM gets the same turn again with an error note — otherwise the table would sit in gm_thinking.
export function archiveOutboxReply(file, label = '') {
  fs.renameSync(path.join(OUTBOX_DIR, file), path.join(PROCESSED_DIR, `${Date.now()}_${label}${file}`));
}

export function rejectOutboxReply(file, err, state) {
  archiveOutboxReply(file, 'rejected_');
  const request = state.pendingGmRequest;
  if (!request) return;
  if (err?.planLeak) {
    bumpStat(state, 'planLeak');
    writeJsonAtomic(PUBLIC_STATE_PATH, state);
  }
  noteGm('hata', `${file} uygulanamadı (${err.message}). Bu cevaptaki HİÇBİR değişiklik işlenmedi; şemaya uygun düzeltip yeni bir dosya adıyla tekrar yaz.`);

  const original = readJsonSafe(path.join(INBOX_DIR, request.inboxFile), null);
  recordBridgeDiagnostic('gm_reply_rejected', state, { errorType: err?.name, submissionId: request.submissionId });
  if (original) {
    const packet = { ...original, gmNotes: takeGmNotes(state), rejectedReply: file, reissuedAt: new Date().toISOString() };
    writeInboxPacket(state, packet, request.inboxFile);
  }
  appendLog({ kind: 'gm_reply_rejected', fileName: file, error: err.message });
  console.error(`[bridge] Rejected GM reply ${file}: ${err.message} — turn re-issued to the GM`);
}

export function pollOutbox() {
  try {
    publishStagedTurn();
    const files = fs.readdirSync(OUTBOX_DIR).filter((f) => f.endsWith('.json')).sort();
    for (const file of files) {
      const fullPath = path.join(OUTBOX_DIR, file);
      let raw;
      try {
        raw = fs.readFileSync(fullPath, 'utf8');
      } catch {
        continue;
      }
      if (!raw.trim()) continue;
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        // File may still be flushing; retry next tick
        continue;
      }
      const state = readJsonSafe(PUBLIC_STATE_PATH, {});
      const request = state.pendingGmRequest;
      if (!request || (typeof parsed?.requestId === 'string' && typeof parsed?.sessionId === 'string'
        && (parsed.requestId !== request.requestId || parsed.sessionId !== state.gmSessionId))) {
        archiveOutboxReply(file, 'stale_');
        recordBridgeDiagnostic('gm_reply_stale', state);
        continue;
      }
      try {
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('cevap bir JSON nesnesi olmalı');
        }
        if (parsed.requestId !== request.requestId || parsed.sessionId !== state.gmSessionId) {
          throw new Error('Cevapta bekleyen paketin sessionId ve requestId alanları gerekli.');
        }
        const leak = findPlanLeak(parsed);
        if (leak) throw Object.assign(new Error(leak), { planLeak: true });
        if (request.waitForRolls && rollsAwaitingReveal(state)) continue;
        applyOutboxReply(parsed, file, state);
      } catch (err) {
        const current = readJsonSafe(PUBLIC_STATE_PATH, {});
        if (current.pendingGmRequest?.requestId === request.requestId) {
          rejectOutboxReply(file, err, current);
          continue;
        }
        throw err;
      }
      archiveOutboxReply(file);
    }
  } catch (err) {
    recordBridgeDiagnostic('outbox_failed', null, { errorType: err?.name });
    console.error('[bridge] Outbox poll error:', err.message);
  }
}
