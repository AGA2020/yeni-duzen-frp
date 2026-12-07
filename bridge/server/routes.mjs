// HTTP uçları (/api/*) ve statik sunum
// (bridge/gm-bridge.mjs'ten bölündü; giriş noktası ve zamanlayıcılar gm-bridge.mjs'te)
import { DIAGNOSTIC_OPERATIONS } from '../../docs/diagnostics.js';
import { ASSIST_RANGE_M, ASSIST_STRESS_COST, ASSIST_TEAM, assistBonusFor, assistReach, cleanAssistTarget } from '../../docs/assist.js';
import { PERKS_BY_ID, STAT_KEYS, STAT_LABELS, STAT_MAX, archetypeRollEffects, canFitInLoadout, cleanMoveIntent, ensurePlayerSessionStats, hasPerk, isLegacyStats, rollAdvantage, statModOf, statModifier, isTenseScene, OUTCOME_LABELS, rollOutcomeTier } from '../../docs/items.js';
import { conditionRollMod } from '../../docs/conditions.js';
import { polishCharacterBio } from '../bio-polish.mjs';
import { retryReportPublishInBackground } from '../session-report.mjs';
import { PROFILE_REVIEW_DIRECTIVE } from '../profile-review.mjs';
import { VALID_STATS } from '../reply-check.mjs';
import { appendStory, readStory, renderStoryHtml, renderStoryMarkdown } from '../story-book.mjs';
import { audioCodecInfo } from '../tts.mjs';
import { balanceHint, detectHabits, npcVoices, parseActionExtras, pickCallbacks, recordActions, recordMoment, recordRoll, sessionBeats, tempoHint, writingReport } from '../writing-aid.mjs';
import { applyExploreMove, commitCombatMove } from './battle.mjs';
import { applyInteract } from './triggers.mjs';
import { endTableLiveScenes, handleLiveNpcRoute } from './live-npc-routes.mjs';
import { applyThrow } from './noise.mjs';
import { broadcastSSE, corsHeaders, isAuthorizedHost, isOriginAllowed, parseBody, sendJson, serveStaticFile, sseClients, sseEvent } from './http.mjs';
import { COVER_LABEL, addItemToStash, carriedDraftsOf, addStress, applyItemUse, capCover, coverRollMod, ensureStash, mergeHostRoster, pushSystemFeed, queueBreakingRolls, resolveBreakingRoll, rollDie, sceneCoverMax, stressPenalty, tickClock, validCover } from './rules.mjs';
import { createSnapshot, listSnapshots, loadSnapshot, resetCampaignToTurn0 } from './snapshots.mjs';
import { backfillNpcSeen, forgottenNote, forgottenNpcs } from '../npc-presence.mjs';
import { noteGm } from './gm-feedback.mjs';
import { TABLE_ROMANCE, cleanTableLimits, resumedIntroMode } from '../../docs/client-rules.js';
import { canStartChapterThree, chapterThreePending, submittedPrinciples } from '../../docs/principles.js';
import { departureEligible, departureStatus, setBoarded } from '../../docs/departure.js';
import { applyCampActivities, trainBonusFor } from '../../docs/camp.js';
import { DOCS_DIR, MEDIA_DIR, PUBLIC_STATE_PATH, STORY_PATH, WHISPERS_PATH, appendLog, bridgeDiagnostics, readJsonSafe, recordBridgeDiagnostic, writeJsonAtomic } from './store.mjs';
import { publishStagedTurn, queueInboxPacket } from './turns.mjs';
import crypto from 'node:crypto';
import http from 'node:http';

// v4.37: per-player throttle for live exploration moves
const exploreLastAt = new Map();

export const server = http.createServer(async (req, res) => {
  res._req = req;
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(url.pathname);

  if (req.method === 'OPTIONS') {
    if (!isOriginAllowed(req)) {
      res.writeHead(403);
      res.end();
      return;
    }
    res.writeHead(204, corsHeaders(req));
    res.end();
    return;
  }

  if (pathname.startsWith('/api/') && !isOriginAllowed(req)) {
    return sendJson(res, 403, { ok: false, error: 'İzin verilmeyen kaynak (CORS).' }, req);
  }

  const requireHostAuth = () => {
    if (isAuthorizedHost(req, url)) {
      req.diagnosticOperation = DIAGNOSTIC_OPERATIONS[pathname];
      return true;
    }
    sendJson(res, 401, { ok: false, error: 'Host yetkisi (X-Host-Token) gerekli.' }, req);
    return false;
  };

  // v4.80–4.81: canlı NPC konuşması (Gemini 4 Live) — /live-npc, /api/live-npc/*, /api/live-scene/*
  if (await handleLiveNpcRoute(req, res, url, pathname, requireHostAuth)) return;

  // Health
  if (req.method === 'GET' && pathname === '/api/health') {
    const state = readJsonSafe(PUBLIC_STATE_PATH, {});
    return sendJson(res, 200, {
      ok: true,
      mode: 'gm-bridge',
      campaignTitle: state.campaignTitle || 'YENİ DÜZEN',
      turnNumber: state.turnNumber || 0,
      phase: state.phase || 'lobby',
      audio: audioCodecInfo().codec
    }, req);
  }

  // Oturum sonu: tarihli yedek + GM'e kapanış paketi (özet, kapanış sahnesi, arşiv, sonraki oturum hazırlığı)
  if (req.method === 'POST' && pathname === '/api/session/end') {
    if (!requireHostAuth()) return;
    const state = readJsonSafe(PUBLIC_STATE_PATH, {});
    if (state.profileReview?.pending) {
      return sendJson(res, 409, { ok: false, error: 'Önce bekleyen profil denetimi bitsin.' }, req);
    }
    if (state.sessionClosed) {
      return sendJson(res, 409, { ok: false, error: 'Bu bölüm zaten kapandı; yeni oturumu başlat.' }, req);
    }
    if (state.phase !== 'playing') {
      const why = state.phase === 'lobby' ? 'Kampanya henüz başlamadı.' : 'Önce bekleyen tur/zar bitsin (GM cevap verince tekrar dene).';
      return sendJson(res, 409, { ok: false, error: why }, req);
    }
    const dateLabel = new Date().toLocaleDateString('tr-TR', { day: '2-digit', month: 'long', year: 'numeric' });
    const save = createSnapshot(`Oturum sonu — ${dateLabel} · Tur #${state.turnNumber || 0}`);
    const report = writingReport(state);
    // v4.55: o an yazılmış/hazır hamleler kaybolmasın; sonraki oturumun ilk turuna taşınır
    const carried = carriedDraftsOf(state.players);
    if (Object.keys(carried).length) state.carriedDrafts = carried;
    else delete state.carriedDrafts;
    pushSystemFeed(state, 'OTURUM SONU', '🏁 Oturum kapanıyor: GM son sahneyi ve "Önceki Bölümde" özetini yazıyor.');
    state.phase = 'gm_thinking';
    // v4.61: herkeste "Bölüm kapanıyor" ekranı; kapanış cevabı uygulanınca sessionClosed olur, jenerik başlar
    state.sessionClosing = { turn: state.turnNumber || 0, at: new Date().toISOString() };
    const { inboxFile } = queueInboxPacket(state, {
      eventType: 'session_end',
      actions: [],
      extra: {
        sessionEnd: {
          savedAs: save.label,
          beats: sessionBeats(state),
          ...(Object.keys(carried).length ? {
            carriedActions: Object.entries(carried).map(([pid, text]) => ({ playerId: pid, name: state.players?.[pid]?.name || pid, text })),
            carriedNote: 'Bu hamleler oyuncuların yazıp henüz oynanmamış son hamleleri; sonraki oturumun ilk turuna taşınıyor. Kapanış sahnesinde bunları sonuçlandırma ya da yarıda kesme; sahneyi onlara açık bırak.'
          } : {}),
          directive: 'OTURUM BİTİYOR. Bu cevapta: (1) feedEntries ile kısa ve akılda kalan bir kapanış sahnesi yaz, mümkünse merak uyandıran bir son; (2) recapPatch yaz: "Önceki Bölümde" için 4–6 cümle, sırsız, anlatıcı üslubunda (beats listesindeki anlardan yararlan, olduğu gibi kopyalama); speak: true; (3) pendingRolls İSTEME, yeni çatışma açma. Gönderimden sonra: arşivci alt ajanıyla story_ledger.md ve npcs.json\'u güncelle, hazırlık alt ajanını "tam" modda çalıştırıp sonraki oturumun defterini hazırla.'
        }
      }
    });
    try {
      appendStory(STORY_PATH, [{ turn: state.turnNumber || 0, kind: 'session', text: `Oturum sonu — ${dateLabel} · Tur #${state.turnNumber || 0}` }]);
    } catch { /* kitap isteğe bağlı */ }
    broadcastSSE('state_update', { state, whispersByPlayer: readJsonSafe(WHISPERS_PATH, {}) });
    console.log(`[bridge] Session end queued (${inboxFile}); snapshot ${save.id}`);
    return sendJson(res, 200, { ok: true, save, report, state }, req);
  }

  // Host yeni oturumu başlatınca kilit kalkar; taşınan hamleler ilk tura kadar durur.
  if (req.method === 'POST' && pathname === '/api/session/open') {
    if (!requireHostAuth()) return;
    const state = readJsonSafe(PUBLIC_STATE_PATH, {});
    if (chapterThreePending(state)) return sendJson(res, 409, { ok: false, error: 'Karakter ilkeleri bekleniyor.', state }, req);
    if (!state.sessionClosed && !state.sessionClosing) return sendJson(res, 200, { ok: true, state }, req);
    if (resumedIntroMode(state) === 'intro_ch4') state.chapterFourStartedTurn = state.turnNumber || 0;
    delete state.sessionClosed;
    delete state.sessionClosing;
    writeJsonAtomic(PUBLIC_STATE_PATH, state);
    broadcastSSE('state_update', { state, whispersByPlayer: readJsonSafe(WHISPERS_PATH, {}) });
    return sendJson(res, 200, { ok: true, state }, req);
  }

  if (req.method === 'POST' && pathname === '/api/session/chapter-three') {
    if (!requireHostAuth()) return;
    const body = await parseBody(req).catch(() => null);
    if (!body) return sendJson(res, 400, { ok: false, error: 'Geçersiz istek.' }, req);
    const state = readJsonSafe(PUBLIC_STATE_PATH, {});
    const opening = state.chapterThreeOpening;
    if (body.action === 'begin') {
      if (opening) return sendJson(res, 200, { ok: true, state }, req);
      const playerIds = Object.values(state.players || {}).filter((p) => p?.alive !== false && p?.id).map((p) => p.id);
      if (!canStartChapterThree(state) || !playerIds.length) {
        return sendJson(res, 409, { ok: false, error: 'Bölüm 3 açılışı şu anda başlayamaz.', state }, req);
      }
      state.chapterThreeOpening = { playerIds, submittedIds: [] };
    } else if (body.action === 'submit') {
      const playerId = body.playerId;
      const player = state.players?.[playerId];
      if (!opening?.playerIds.includes(playerId) || !player || player.alive === false) {
        return sendJson(res, 409, { ok: false, error: 'Bu karakter açılış listesinde yok.', state }, req);
      }
      if (opening.submittedIds.includes(playerId)) return sendJson(res, 200, { ok: true, state }, req);
      const principles = submittedPrinciples(body.principles);
      if (!principles) return sendJson(res, 400, { ok: false, error: 'Birbirinden farklı üç ilke yaz.' }, req);
      player.principles = principles;
      delete player.principle;
      opening.submittedIds.push(playerId);
      if (opening.submittedIds.length === opening.playerIds.length) {
        opening.startedAt = Date.now() + 900;
        delete state.sessionClosed;
        delete state.sessionClosing;
      }
    } else {
      return sendJson(res, 400, { ok: false, error: 'Geçersiz açılış işlemi.' }, req);
    }
    writeJsonAtomic(PUBLIC_STATE_PATH, state);
    broadcastSSE('state_update', { state, whispersByPlayer: readJsonSafe(WHISPERS_PATH, {}) });
    return sendJson(res, 200, { ok: true, state }, req);
  }

  // v4.71: Kalkış noktasına bin/in (Host tarayıcısı oyuncu adına iletir); { all: true } = Host herkesi bindirir
  if (req.method === 'POST' && pathname === '/api/departure/board') {
    if (!requireHostAuth()) return;
    const body = await parseBody(req).catch(() => null);
    if (!body || typeof body !== 'object') return sendJson(res, 400, { ok: false, error: 'Geçersiz istek.' }, req);
    const state = readJsonSafe(PUBLIC_STATE_PATH, {});
    const dep = state.departure;
    if (!dep) return sendJson(res, 409, { ok: false, error: 'Açık bir kalkış noktası yok.' }, req);
    const wasReady = departureStatus(dep, state.players).ready;
    if (body.all === true) {
      const missing = departureStatus(dep, state.players).missing;
      for (const p of departureEligible(state.players)) setBoarded(dep, state.players, p.id, true);
      if (missing.length) pushSystemFeed(state, '🚐 KALKIŞ', `Host herkesi bindirdi (${missing.map((m) => m.name).join(', ')} de araçta).`);
    } else {
      const r = setBoarded(dep, state.players, String(body.playerId || ''), body.board !== false);
      if (!r.ok) return sendJson(res, 409, { ok: false, error: r.error }, req);
    }
    const st = departureStatus(dep, state.players);
    if (st.ready && !wasReady) pushSystemFeed(state, '🚐 KALKIŞ', `Herkes bindi (${st.boarded.length}/${st.total}): ${dep.label}${dep.destination ? ` → ${dep.destination}` : ''}. GM yola çıkarıyor.`);
    writeJsonAtomic(PUBLIC_STATE_PATH, state);
    broadcastSSE('state_update', { state, whispersByPlayer: readJsonSafe(WHISPERS_PATH, {}) });
    return sendJson(res, 200, { ok: true, departure: dep, status: st, state }, req);
  }

  // v4.70: Masa sınırları (romantizm, kesin sınırlar) — Host belirler, GM'e her tur gider
  if (req.method === 'POST' && pathname === '/api/table-limits') {
    if (!requireHostAuth()) return;
    const body = await parseBody(req).catch(() => null);
    if (!body || typeof body !== 'object') return sendJson(res, 400, { ok: false, error: 'Geçersiz istek.' }, req);
    const state = readJsonSafe(PUBLIC_STATE_PATH, {});
    const next = cleanTableLimits(body);
    const prev = cleanTableLimits(state.tableLimits);
    state.tableLimits = next;
    writeJsonAtomic(PUBLIC_STATE_PATH, state);
    if (prev.romance !== next.romance || (prev.lines || '') !== (next.lines || '')) {
      noteGm('uyarı', `Host masa sınırlarını değiştirdi → Romantizm: ${TABLE_ROMANCE[next.romance].label}${next.lines ? ` · Kesin sınırlar: ${next.lines}` : ''}. Bu cevaptan itibaren uy (tableLimits).`);
    }
    broadcastSSE('state_update', { state, whispersByPlayer: readJsonSafe(WHISPERS_PATH, {}) });
    return sendJson(res, 200, { ok: true, tableLimits: next, state }, req);
  }

  // Oturum raporu gönderilemediyse Host'un "Tekrar Dene" düğmesi (yeni rapor hazırlamaz)
  if (req.method === 'POST' && pathname === '/api/report/retry') {
    if (!requireHostAuth()) return;
    retryReportPublishInBackground({ onStatus: (s) => broadcastSSE('report_status', s) });
    return sendJson(res, 202, { ok: true }, req);
  }

  // Hikâye Kitabı (yalnız oyuncuların gördüğü anlatı): ?format=html | md | json
  if (req.method === 'GET' && pathname === '/api/story') {
    if (!requireHostAuth()) return;
    const state = readJsonSafe(PUBLIC_STATE_PATH, {});
    const records = readStory(STORY_PATH);
    const format = url.searchParams.get('format') || 'html';
    const title = state.campaignTitle || 'YENİ DÜZEN: İŞGALİN 20. YILI';
    if (format === 'json') return sendJson(res, 200, { ok: true, count: records.length, records }, req);
    const isMd = format === 'md';
    res.writeHead(200, {
      'Content-Type': isMd ? 'text/markdown; charset=utf-8' : 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsHeaders(req)
    });
    return res.end(isMd ? renderStoryMarkdown(records, { title }) : renderStoryHtml(records, { title }));
  }

  // GM yazım karnesi (oturum boyunca biriken üslup ve öneri sayaçları)
  if (req.method === 'GET' && pathname === '/api/writing-stats') {
    if (!requireHostAuth()) return;
    const state = readJsonSafe(PUBLIC_STATE_PATH, {});
    return sendJson(res, 200, { ok: true, turnNumber: state.turnNumber || 0, ...writingReport(state) }, req);
  }

  if (req.method === 'GET' && pathname === '/api/diagnostics') {
    if (!requireHostAuth()) return;
    return sendJson(res, 200, { ok: true, events: bridgeDiagnostics }, req);
  }

  // Session Saves: list / create / load / reset (strictly Host-authenticated; never exposes gm_secret)
  if (req.method === 'GET' && pathname === '/api/saves') {
    if (!requireHostAuth()) return;
    return sendJson(res, 200, { ok: true, saves: listSnapshots() }, req);
  }
  if (req.method === 'POST' && pathname === '/api/saves/create') {
    if (!requireHostAuth()) return;
    try {
      const body = await parseBody(req);
      const meta = createSnapshot(body?.label || '', { auto: false });
      return sendJson(res, 200, { ok: true, save: meta, saves: listSnapshots() }, req);
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message }, req);
    }
  }
  if (req.method === 'POST' && pathname === '/api/saves/load') {
    if (!requireHostAuth()) return;
    try {
      const body = await parseBody(req);
      const state = loadSnapshot(body?.id);
      endTableLiveScenes('kayıt yüklendi');
      return sendJson(res, 200, { ok: true, state, saves: listSnapshots() }, req);
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message }, req);
    }
  }
  if (req.method === 'POST' && pathname === '/api/saves/reset') {
    if (!requireHostAuth()) return;
    try {
      const { state, backup } = resetCampaignToTurn0();
      endTableLiveScenes('kampanya sıfırlandı');
      return sendJson(res, 200, { ok: true, state, backup, saves: listSnapshots() }, req);
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message }, req);
    }
  }

  // Get state (+ relay whispers strictly for authorized Host peer routing)
  if (req.method === 'GET' && pathname === '/api/state') {
    const state = readJsonSafe(PUBLIC_STATE_PATH, {});
    const includeWhispers = url.searchParams.get('relay') === '1';
    if (includeWhispers && !requireHostAuth()) return;
    if (state.profileReview?.corrections && !isAuthorizedHost(req, url)) delete state.profileReview;
    const whispersByPlayer = includeWhispers ? readJsonSafe(WHISPERS_PATH, {}) : undefined;
    return sendJson(res, 200, { state, whispersByPlayer }, req);
  }

  // SSE stream for authorized Host Relay
  if (req.method === 'GET' && pathname === '/api/events') {
    if (!requireHostAuth()) return;
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      ...corsHeaders(req)
    });
    res.write(': connected\n\n');
    const state = readJsonSafe(PUBLIC_STATE_PATH, {});
    const whispersByPlayer = readJsonSafe(WHISPERS_PATH, {});
    res.write(sseEvent('state_update', { state, whispersByPlayer }));
    sseClients.add(res);
    res.on('close', () => sseClients.delete(res));
    return;
  }

  // Sync players (join / character create / lock / cover / ready / replacement recruit)
  if (req.method === 'POST' && pathname === '/api/sync-players') {
    if (!requireHostAuth()) return;
    try {
      const body = await parseBody(req);
      const state = readJsonSafe(PUBLIC_STATE_PATH, {});
      if (state.profileReview?.pending) {
        return sendJson(res, 409, { ok: false, error: 'GM profilleri inceliyor.', state }, req);
      }
      if (body.players && typeof body.players === 'object') {
        state.players = mergeHostRoster(state, body.players, { principlePlayerId: body.principlePlayerId });
      }
      if (body.announcement && typeof body.announcement === 'string') {
        if (!Array.isArray(state.feed)) state.feed = [];
        state.feed.push({
          id: `sys_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
          turn: state.turnNumber || 0,
          timestamp: new Date().toISOString(),
          type: 'system',
          speaker: 'DİRENİŞ TERMİNALİ',
          text: body.announcement
        });
      }
      writeJsonAtomic(PUBLIC_STATE_PATH, state);
      if (body.announcement) {
        broadcastSSE('state_update', { state, whispersByPlayer: readJsonSafe(WHISPERS_PATH, {}) });
      }
      return sendJson(res, 200, { ok: true, state });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // Player-to-player private whisper (strictly routed to sender & target only)
  if (req.method === 'POST' && pathname === '/api/whisper') {
    if (!requireHostAuth()) return;
    try {
      const body = await parseBody(req);
      const { fromPlayerId, fromName, toPlayerId, toName, text } = body || {};
      if (!fromPlayerId || !toPlayerId || !text?.trim()) {
        return sendJson(res, 400, { ok: false, error: 'Missing whisper fields' });
      }
      const state = readJsonSafe(PUBLIC_STATE_PATH, {});
      const whispersMap = readJsonSafe(WHISPERS_PATH, {});
      const now = new Date().toISOString();
      const turn = state.turnNumber || 0;
      const cleanText = text.trim().slice(0, 600);

      if (!Array.isArray(whispersMap[toPlayerId])) whispersMap[toPlayerId] = [];
      if (!Array.isArray(whispersMap[fromPlayerId])) whispersMap[fromPlayerId] = [];

      whispersMap[toPlayerId].push({
        id: `p2p_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
        turn,
        timestamp: now,
        kind: 'p2p',
        from: `🤫 ${fromName || fromPlayerId} (SADECE SANA)`,
        text: cleanText
      });

      whispersMap[fromPlayerId].push({
        id: `p2p_s_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
        turn,
        timestamp: now,
        kind: 'p2p_sent',
        from: `🤫 SEN → ${toName || toPlayerId}`,
        text: cleanText
      });

      writeJsonAtomic(WHISPERS_PATH, whispersMap);
      appendLog({ kind: 'p2p_whisper', fromPlayerId, toPlayerId, text: cleanText });
      broadcastSSE('state_update', { state, whispersByPlayer: whispersMap });
      return sendJson(res, 200, { ok: true, whispersByPlayer: whispersMap });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // Enrich a player's short draft biography into public setting lore (zero GM secrets)
  if (req.method === 'POST' && pathname === '/api/polish-bio') {
    try {
      const body = await parseBody(req);
      const result = await polishCharacterBio(body || {});
      return sendJson(res, result.ok ? 200 : 400, result);
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // Transfer an inventory item from one living player to another (bridge-authoritative)
  if (req.method === 'POST' && pathname === '/api/transfer-item') {
    if (!requireHostAuth()) return;
    try {
      const body = await parseBody(req);
      const { fromPlayerId, toPlayerId, itemId } = body || {};
      const state = readJsonSafe(PUBLIC_STATE_PATH, {});
      if (state.phase !== 'playing') {
        return sendJson(res, 409, { ok: false, error: 'Eşya paylaşımı yalnızca Oyuncu Turu aşamasında yapılabilir.', state });
      }
      if (!fromPlayerId || !toPlayerId || !itemId || fromPlayerId === toPlayerId) {
        return sendJson(res, 400, { ok: false, error: 'Geçersiz eşya aktarım isteği.' });
      }
      const fromP = state.players?.[fromPlayerId];
      const toP = state.players?.[toPlayerId];
      if (!fromP || !toP || fromP.alive === false || toP.alive === false) {
        return sendJson(res, 400, { ok: false, error: 'Yalnızca hayattaki oyuncular arasında eşya aktarılabilir.' });
      }
      if ((fromP.hp ?? 1) <= 0) {
        return sendJson(res, 400, { ok: false, error: 'Can çekişen bir oyuncu eşya aktaramaz.' });
      }
      if (!Array.isArray(fromP.inventory)) fromP.inventory = [];
      if (!Array.isArray(toP.inventory)) toP.inventory = [];
      const idx = fromP.inventory.findIndex((i) => i.id === itemId);
      if (idx < 0) {
        return sendJson(res, 404, { ok: false, error: 'Bu eşya envanterinde bulunamadı.', state });
      }
      const candidate = fromP.inventory[idx];
      const fit = canFitInLoadout(toP.inventory, candidate);
      if (!fit.ok) {
        // v4.55: istek geçerli, kural reddetti (alıcının slotu dolu) → 409
        return sendJson(res, 409, { ok: false, error: fit.reason, state });
      }
      const [item] = fromP.inventory.splice(idx, 1);
      if (fromP.pendingUse?.itemId === item.id) fromP.pendingUse = null;

      // Stack consumable uses cleanly if recipient already carries the exact same consumable
      const existingSame = typeof item.uses === 'number'
        ? toP.inventory.find((i) => i.id === item.id && typeof i.uses === 'number')
        : null;
      if (existingSame) {
        existingSame.uses += item.uses;
      } else {
        toP.inventory.push(item);
      }

      const giverStats = ensurePlayerSessionStats(state, fromPlayerId);
      if (giverStats) giverStats.itemsGiven += 1;
      pushSystemFeed(state, 'EKİP PAYLAŞIMI', `🤝 ${fromP.name} → ${toP.name}: ${item.name}`);
      writeJsonAtomic(PUBLIC_STATE_PATH, state);
      appendLog({ kind: 'transfer_item', fromPlayerId, toPlayerId, itemId: item.id, itemName: item.name });
      broadcastSSE('state_update', { state, whispersByPlayer: readJsonSafe(WHISPERS_PATH, {}) });
      return sendJson(res, 200, { ok: true, state, itemName: item.name });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // Drop or stash an inventory item to free up a loadout slot (bridge-authoritative)
  if (req.method === 'POST' && pathname === '/api/drop-item') {
    if (!requireHostAuth()) return;
    try {
      const body = await parseBody(req);
      const { playerId, itemId } = body || {};
      const state = readJsonSafe(PUBLIC_STATE_PATH, {});
      if (state.phase !== 'playing') {
        return sendJson(res, 409, { ok: false, error: 'Eşya bırakma/zulalama yalnızca Oyuncu Turu aşamasında yapılabilir.', state });
      }
      if (!playerId || !itemId) {
        return sendJson(res, 400, { ok: false, error: 'Geçersiz eşya bırakma isteği.' });
      }
      const player = state.players?.[playerId];
      if (!player || player.alive === false) {
        return sendJson(res, 400, { ok: false, error: 'Yalnızca hayattaki oyuncular eşya bırakabilir.' });
      }
      if ((player.hp ?? 1) <= 0) {
        return sendJson(res, 400, { ok: false, error: 'Can çekişen bir oyuncu eşya bırakamaz.' });
      }
      if (!Array.isArray(player.inventory)) player.inventory = [];
      const idx = player.inventory.findIndex((i) => i.id === itemId);
      if (idx < 0) {
        return sendJson(res, 404, { ok: false, error: 'Bu eşya envanterinde bulunamadı.', state });
      }
      const candidate = player.inventory[idx];
      if (candidate.type === 'intel') {
        return sendJson(res, 400, { ok: false, error: 'Görev/istihbarat belgeleri slottan yemez ve bırakılamaz.', state });
      }
      const [item] = player.inventory.splice(idx, 1);
      if (player.pendingUse?.itemId === item.id) player.pendingUse = null;

      pushSystemFeed(state, 'ENVANTER', `📦 ${player.name} eşyayı bıraktı/zulaladı: ${item.name}`);
      writeJsonAtomic(PUBLIC_STATE_PATH, state);
      appendLog({ kind: 'drop_item', playerId, itemId: item.id, itemName: item.name });
      broadcastSSE('state_update', { state, whispersByPlayer: readJsonSafe(WHISPERS_PATH, {}) });
      return sendJson(res, 200, { ok: true, state, itemName: item.name });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // v4.37: Exploration — out of combat a player walks their token freely; applied at once (bridge-authoritative)
  if (req.method === 'POST' && pathname === '/api/explore-move') {
    if (!requireHostAuth()) return;
    try {
      const body = await parseBody(req);
      const playerId = typeof body?.playerId === 'string' ? body.playerId : '';
      const nowMs = Date.now();
      if (!playerId) return sendJson(res, 400, { ok: false, error: 'Geçersiz hareket isteği.' });
      if (nowMs - (exploreLastAt.get(playerId) || 0) < 250) {
        return sendJson(res, 429, { ok: false, error: 'Biraz yavaş: hareketler arasında kısa bir an bekle.' });
      }
      exploreLastAt.set(playerId, nowMs);
      const state = readJsonSafe(PUBLIC_STATE_PATH, {});
      const result = applyExploreMove(state, playerId, { x: body.x, y: body.y, label: body.label });
      if (!result.ok) return sendJson(res, 409, { ok: false, error: result.error, state });
      if (!result.move) return sendJson(res, 200, { ok: true, move: null, state });
      writeJsonAtomic(PUBLIC_STATE_PATH, state);
      broadcastSSE('state_update', { state, whispersByPlayer: readJsonSafe(WHISPERS_PATH, {}) });
      return sendJson(res, 200, { ok: true, move: result.move, state });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // v4.38: Interaction — a player uses a map object the GM rigged with an interact trigger (within 3 m)
  if (req.method === 'POST' && pathname === '/api/interact') {
    if (!requireHostAuth()) return;
    try {
      const body = await parseBody(req);
      const playerId = typeof body?.playerId === 'string' ? body.playerId : '';
      if (!playerId) return sendJson(res, 400, { ok: false, error: 'Geçersiz etkileşim isteği.' });
      const nowMs = Date.now();
      if (nowMs - (exploreLastAt.get(`i:${playerId}`) || 0) < 400) {
        return sendJson(res, 429, { ok: false, error: 'Biraz yavaş: bir an bekle.' });
      }
      exploreLastAt.set(`i:${playerId}`, nowMs);
      const state = readJsonSafe(PUBLIC_STATE_PATH, {});
      const result = applyInteract(state, playerId, body.target);
      if (!result.ok) return sendJson(res, 409, { ok: false, error: result.error, state });
      writeJsonAtomic(PUBLIC_STATE_PATH, state);
      appendLog({ kind: 'interact', playerId, target: String(body.target || '').slice(0, 48) });
      broadcastSSE('state_update', { state, whispersByPlayer: readJsonSafe(WHISPERS_PATH, {}) });
      return sendJson(res, 200, { ok: true, events: result.events, ...(result.door ? { door: result.door } : {}), state });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // v4.43: distraction — a player throws a stone; guards within earshot walk toward the noise next turn
  if (req.method === 'POST' && pathname === '/api/noise') {
    if (!requireHostAuth()) return;
    try {
      const body = await parseBody(req);
      const playerId = typeof body?.playerId === 'string' ? body.playerId : '';
      if (!playerId) return sendJson(res, 400, { ok: false, error: 'Geçersiz atış isteği.' });
      const nowMs = Date.now();
      if (nowMs - (exploreLastAt.get(`n:${playerId}`) || 0) < 400) {
        return sendJson(res, 429, { ok: false, error: 'Biraz yavaş: bir an bekle.' });
      }
      exploreLastAt.set(`n:${playerId}`, nowMs);
      const state = readJsonSafe(PUBLIC_STATE_PATH, {});
      const result = applyThrow(state, playerId, { x: body.x, y: body.y });
      if (!result.ok) return sendJson(res, 409, { ok: false, error: result.error, state });
      writeJsonAtomic(PUBLIC_STATE_PATH, state);
      appendLog({ kind: 'noise', playerId, x: result.noise.x, y: result.noise.y });
      broadcastSSE('state_update', { state, whispersByPlayer: readJsonSafe(WHISPERS_PATH, {}) });
      return sendJson(res, 200, { ok: true, noise: result.noise, state });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // Put an item from a player's inventory into the shared HQ / vehicle stash (when accessible)
  if (req.method === 'POST' && pathname === '/api/stash-put') {
    if (!requireHostAuth()) return;
    try {
      const body = await parseBody(req);
      const { playerId, itemId } = body || {};
      const state = readJsonSafe(PUBLIC_STATE_PATH, {});
      if (state.phase !== 'playing') {
        return sendJson(res, 409, { ok: false, error: 'Kasa işlemleri yalnızca Oyuncu Turu aşamasında yapılabilir.', state });
      }
      if (!state.stash?.accessible) {
        return sendJson(res, 409, { ok: false, error: 'Ortak kasa şu an erişilebilir değil (HQ veya araç yanında olmalısın).', state });
      }
      if (!playerId || !itemId) {
        return sendJson(res, 400, { ok: false, error: 'Geçersiz kasa bırakma isteği.' });
      }
      const player = state.players?.[playerId];
      if (!player || player.alive === false) {
        return sendJson(res, 400, { ok: false, error: 'Yalnızca hayattaki oyuncular kasayı kullanabilir.' });
      }
      if ((player.hp ?? 1) <= 0) {
        return sendJson(res, 400, { ok: false, error: 'Can çekişen bir oyuncu kasayı kullanamaz.' });
      }
      if (!Array.isArray(player.inventory)) player.inventory = [];
      const idx = player.inventory.findIndex((i) => i.id === itemId);
      if (idx < 0) {
        return sendJson(res, 404, { ok: false, error: 'Bu eşya envanterinde bulunamadı.', state });
      }
      const candidate = player.inventory[idx];
      if (candidate.type === 'intel') {
        return sendJson(res, 400, { ok: false, error: 'Görev/istihbarat belgeleri slottan yemez ve kasaya bırakılamaz.', state });
      }
      const stash = ensureStash(state);
      const [item] = player.inventory.splice(idx, 1);
      if (player.pendingUse?.itemId === item.id) player.pendingUse = null;
      addItemToStash(stash, item);

      pushSystemFeed(state, 'EKİP KASASI', `🚐 ${player.name} → ${stash.label}: ${item.name}`);
      writeJsonAtomic(PUBLIC_STATE_PATH, state);
      appendLog({ kind: 'stash_put', playerId, itemId: item.id, itemName: item.name });
      broadcastSSE('state_update', { state, whispersByPlayer: readJsonSafe(WHISPERS_PATH, {}) });
      return sendJson(res, 200, { ok: true, state, itemName: item.name });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // Take an item from the shared HQ / vehicle stash into a player's 5-slot loadout (when accessible)
  if (req.method === 'POST' && pathname === '/api/stash-take') {
    if (!requireHostAuth()) return;
    try {
      const body = await parseBody(req);
      const { playerId, itemId } = body || {};
      const state = readJsonSafe(PUBLIC_STATE_PATH, {});
      if (state.phase !== 'playing') {
        return sendJson(res, 409, { ok: false, error: 'Kasa işlemleri yalnızca Oyuncu Turu aşamasında yapılabilir.', state });
      }
      if (!state.stash?.accessible) {
        return sendJson(res, 409, { ok: false, error: 'Ortak kasa şu an erişilebilir değil (HQ veya araç yanında olmalısın).', state });
      }
      if (!playerId || !itemId) {
        return sendJson(res, 400, { ok: false, error: 'Geçersiz kasadan alma isteği.' });
      }
      const player = state.players?.[playerId];
      if (!player || player.alive === false) {
        return sendJson(res, 400, { ok: false, error: 'Yalnızca hayattaki oyuncular kasadan eşya alabilir.' });
      }
      if ((player.hp ?? 1) <= 0) {
        return sendJson(res, 400, { ok: false, error: 'Can çekişen bir oyuncu kasadan eşya alamaz.' });
      }
      const stash = ensureStash(state);
      const idx = stash.items.findIndex((i) => i.id === itemId);
      if (idx < 0) {
        return sendJson(res, 404, { ok: false, error: 'Bu eşya kasada bulunamadı.', state });
      }
      if (!Array.isArray(player.inventory)) player.inventory = [];
      const candidate = stash.items[idx];
      const takingOneUse = typeof candidate.uses === 'number' && candidate.uses > 1 && body?.takeAll !== true;
      const toTake = takingOneUse ? { ...candidate, uses: 1 } : candidate;
      const fit = canFitInLoadout(player.inventory, toTake);
      if (!fit.ok) {
        return sendJson(res, 409, { ok: false, error: fit.reason.replace(/^Alıcının /, 'Senin '), state });
      }
      if (takingOneUse) {
        candidate.uses -= 1;
      } else {
        stash.items.splice(idx, 1);
      }

      const existingSame = typeof toTake.uses === 'number'
        ? player.inventory.find((i) => i.id === toTake.id && typeof i.uses === 'number')
        : null;
      if (existingSame) {
        existingSame.uses += toTake.uses;
      } else {
        player.inventory.push({ ...toTake });
      }

      pushSystemFeed(state, 'EKİP KASASI', `📤 ${player.name} ← ${stash.label}: ${toTake.name}${takingOneUse ? ' (1 adet)' : ''}`);
      writeJsonAtomic(PUBLIC_STATE_PATH, state);
      appendLog({ kind: 'stash_take', playerId, itemId: toTake.id, itemName: toTake.name, count: takingOneUse ? 1 : (toTake.uses ?? 1) });
      broadcastSSE('state_update', { state, whispersByPlayer: readJsonSafe(WHISPERS_PATH, {}) });
      return sendJson(res, 200, { ok: true, state, itemName: toTake.name });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // Claim a GM-granted chapter promotion (+1 stat and/or tactical perk, bridge-authoritative)
  if (req.method === 'POST' && pathname === '/api/claim-promotion') {
    if (!requireHostAuth()) return;
    try {
      const body = await parseBody(req);
      const { playerId, stat, perkId } = body || {};
      const state = readJsonSafe(PUBLIC_STATE_PATH, {});
      const player = state.players?.[playerId];
      if (!player || player.alive === false) {
        return sendJson(res, 404, { ok: false, error: 'Oyuncu bulunamadı.' });
      }
      const promo = player.pendingPromotion;
      if (!promo) {
        return sendJson(res, 409, { ok: false, error: 'Bekleyen bir terfi hakkın yok.', state });
      }

      const legacy = isLegacyStats(player.stats);
      const allowedStats = legacy ? VALID_STATS : STAT_KEYS;
      const statCap = legacy ? 4 : STAT_MAX;
      const gainedNotes = [];

      if (promo.statPoints > 0) {
        if (!allowedStats.includes(stat)) {
          return sendJson(res, 400, { ok: false, error: 'Geçerli bir stat seç.' });
        }
        const cur = Number(player.stats?.[stat] ?? (legacy ? 0 : 10));
        if (cur >= statCap) {
          return sendJson(res, 400, { ok: false, error: `${STAT_LABELS[stat] || stat} zaten ${legacy ? '+4' : statCap} sınırında.` });
        }
      }

      if (!Array.isArray(player.perks)) player.perks = [];
      if (promo.perks > 0) {
        const perk = PERKS_BY_ID[perkId];
        if (!perk) {
          return sendJson(res, 400, { ok: false, error: 'Geçerli bir saha uzmanlığı (perk) seç.' });
        }
        if (player.perks.includes(perkId)) {
          return sendJson(res, 400, { ok: false, error: `${perk.name} uzmanlığına zaten sahipsin.` });
        }
      }

      // Apply stat gain (v4.0: +2 per promotion point up to 20 -> +1 D&D mod step; legacy v3.x: +1 up to +4)
      if (promo.statPoints > 0) {
        if (!player.stats) player.stats = {};
        if (legacy) {
          const nextVal = Math.min(4, Number(player.stats[stat] ?? 0) + promo.statPoints);
          player.stats[stat] = nextVal;
          if (stat === 'end') {
            player.maxHp = (player.maxHp || 12) + promo.statPoints;
            player.hp = Math.min(player.maxHp, (player.hp ?? player.maxHp) + promo.statPoints);
          }
          gainedNotes.push(`${STAT_LABELS[stat]} +${promo.statPoints} (${nextVal >= 0 ? '+' : ''}${nextVal})`);
        } else {
          const prevVal = Number(player.stats[stat] ?? 10);
          const step = promo.statPoints * 2;
          const nextVal = Math.min(STAT_MAX, prevVal + step);
          player.stats[stat] = nextVal;
          if (stat === 'end') {
            const hpDelta = Math.max(0, statModifier(nextVal) - statModifier(prevVal));
            if (hpDelta > 0) {
              player.maxHp = (player.maxHp || 12) + hpDelta;
              player.hp = Math.min(player.maxHp, (player.hp ?? player.maxHp) + hpDelta);
            }
          }
          const mod = statModifier(nextVal);
          gainedNotes.push(`${STAT_LABELS[stat]} ${prevVal}→${nextVal} (${mod >= 0 ? '+' : ''}${mod})`);
        }
      }

      // Apply perk
      if (promo.perks > 0) {
        const perk = PERKS_BY_ID[perkId];
        player.perks.push(perkId);
        if (perkId === 'hardened') {
          player.maxHp = (player.maxHp || 12) + 2;
          player.hp = Math.min(player.maxHp, (player.hp ?? player.maxHp) + 2);
        }
        gainedNotes.push(`${perk.icon} ${perk.name}`);
      }

      player.pendingPromotion = null;
      pushSystemFeed(state, 'TERFİ TAMAMLANDI', `🎖️ ${player.name} terfi aldı: ${gainedNotes.join(' · ')}`);
      writeJsonAtomic(PUBLIC_STATE_PATH, state);
      appendLog({ kind: 'claim_promotion', playerId, stat, perkId, gainedNotes });
      broadcastSSE('state_update', { state, whispersByPlayer: readJsonSafe(WHISPERS_PATH, {}) });
      return sendJson(res, 200, { ok: true, state, gainedNotes });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // Submit player turn / campaign start / roll result to GM inbox
  if (req.method === 'POST' && pathname === '/api/turn') {
    if (!requireHostAuth()) return;
    try {
      const body = await parseBody(req);
      const state = readJsonSafe(PUBLIC_STATE_PATH, {});
      const now = new Date().toISOString();
      const submission = body.submission;
      const submissionId = submission?.id;
      publishStagedTurn(state);
      req.diagnosticState = { turnNumber: state.turnNumber, phase: state.phase };
      req.diagnosticSubmissionId = submissionId;
      if (chapterThreePending(state) && body.eventType === 'player_turn') {
        return sendJson(res, 409, { ok: false, error: 'Bölüm 3 başlamadan önce karakter ilkeleri tamamlanmalı.', state });
      }
      if (state.sessionClosed && body.eventType === 'player_turn') {
        return sendJson(res, 409, { ok: false, error: 'Bölüm kapandı; Host yeni oturumu başlatınca tur gönderilebilir.', state });
      }

      if (submission !== undefined) {
        const expectedPhase = body.eventType === 'start_campaign' ? 'lobby' : 'playing';
        if ((body.eventType !== 'start_campaign' && body.eventType !== 'player_turn')
          || typeof submissionId !== 'string' || !/^[a-z0-9-]{16,64}$/i.test(submissionId)) {
          return sendJson(res, 400, { ok: false, error: 'Geçersiz tur gönderim kimliği.' });
        }
        const queued = state.turnSubmissions?.[submissionId];
        if (queued) {
          recordBridgeDiagnostic('turn_replayed', state, { submissionId });
          return sendJson(res, 200, { ok: true, queued, state });
        }
        if (state.phase !== expectedPhase || (state.turnNumber || 0) !== submission.turnNumber
          || (state.turnSubmissionEpoch ?? null) !== submission.epoch) {
          recordBridgeDiagnostic('turn_conflict', state, { submissionId });
          return sendJson(res, 409, { ok: false, error: 'Oturum veya tur değişti. Güncel turu kontrol et.', state });
        }
      }

      if (state.profileReview?.pending) {
        return sendJson(res, 409, { ok: false, error: 'GM profilleri inceliyor.', state });
      }

      const starting = body.eventType === 'start_campaign';
      if (starting && ((state.phase && state.phase !== 'lobby') || state.turnNumber > 0)) {
        return sendJson(res, 409, { ok: false, error: 'Kampanya yalnızca Tur 0 lobisinden başlatılabilir.', state });
      }

      if (body.players && typeof body.players === 'object') {
        state.players = mergeHostRoster(state, body.players);
      }

      let profilePlayerIds;
      if (starting) {
        const profiles = Object.values(state.players || {});
        if (!profiles.length || profiles.some((player) => !player?.id || !player.locked)) {
          return sendJson(res, 400, { ok: false, error: 'GM denetiminden önce tüm oyuncular profillerini kilitlemeli.' });
        }
        profilePlayerIds = profiles.map((player) => player.id);
      }

      if (!Array.isArray(state.feed)) state.feed = [];

      // Dice are rolled ONLY here. Browsers can request a pending roll, never report a result.
      let rolled = null;
      if (body.eventType === 'roll_result') {
        return sendJson(res, 400, { ok: false, error: 'Zar sonucu istemciden kabul edilmez; roll_request kullanın.' });
      }
      if (body.eventType === 'roll_request') {
        const targetRoll = (state.pendingRolls || []).find((pr) => pr.id === body.rollId);
        if (!targetRoll || targetRoll.resolved || targetRoll.playerId !== body.playerId) {
          return sendJson(res, 409, { ok: false, error: 'Bu zar bekleyen zarlar arasında yok ya da zaten atıldı.', state });
        }
        const player = state.players?.[targetRoll.playerId];
        const isBreaking = targetRoll.kind === 'breaking';
        const perkBonus = (!isBreaking && (targetRoll.stat === 'ctrl' || targetRoll.stat === 'wil') && hasPerk(player, 'iron_nerves')) ? 1 : 0;
        const passFx = archetypeRollEffects(targetRoll, player);
        const bonus = statModOf(player, targetRoll.stat) + perkBonus + passFx.bonus;
        // The Breaking roll itself ignores stress; Medic's first_aid passive also ignores stress
        const rawPenalty = isBreaking ? 0 : stressPenalty(player?.stress, targetRoll.stat, player);
        const stressIgnoredByPassive = Boolean(passFx.ignoreStress && rawPenalty !== 0);
        const penalty = passFx.ignoreStress ? 0 : rawPenalty;
        // Cover: +2/+4 on GM-flagged defense rolls, −2 on NİŞAN rolls from full cover (ignored by Sharpshooter)
        const coverMod = coverRollMod(player?.cover, targetRoll, player);
        // v4.59: ortam koşulları (sis, karanlık, yağmur…) iki yönlü, toplam ±3
        const cond = conditionRollMod(targetRoll, state.scene?.conditions);

        // Ammo: a roll linked to a weapon spends its rounds; an empty magazine means no shot at all
        let ammo = null;
        let outOfAmmo = false;
        const weapon = targetRoll.weaponId ? (player?.inventory || []).find((i) => i.id === targetRoll.weaponId) : null;
        if (weapon && typeof weapon.ammo === 'number') {
          const cost = targetRoll.ammoCost || 1;
          if (weapon.ammo < cost) {
            outOfAmmo = true;
            ammo = { itemId: weapon.id, name: weapon.name, cost, left: weapon.ammo };
          } else {
            weapon.ammo -= cost;
            ammo = { itemId: weapon.id, name: weapon.name, cost, left: weapon.ammo };
          }
        }

        // Advantage: 2d20 keep high / disadvantage: keep low
        const adv = rollAdvantage(targetRoll, player, state.squadEffects);
        // v4.57: destek +2 (ek destekçi +1, en fazla +3), yalnız bu ilk zara; gergin sahnede destekçi +1 stres
        const assist = outOfAmmo ? { bonus: 0, sources: [], effects: [] } : assistBonusFor(targetRoll, player, state.squadEffects);
        const assistStress = [];
        if (assist.effects.length) {
          const tense = isTenseScene(state);
          for (const eff of assist.effects) {
            if (eff.usedRollId) continue;
            eff.usedRollId = targetRoll.id;
            const helper = state.players?.[eff.byPlayerId];
            if (tense && helper && helper.alive !== false) {
              addStress(helper, ASSIST_STRESS_COST);
              assistStress.push(helper.name || eff.by || eff.byPlayerId);
            }
          }
        }
        // v4.72: kamptaki antrenman: çalışılan statla atılan sonraki zara +1 (tek sefer)
        const trainBonus = outOfAmmo ? 0 : trainBonusFor(targetRoll, player);
        if (trainBonus) delete player.trainStat;
        let natural = null;
        let dice = [];
        if (!outOfAmmo) {
          if (adv.mode) {
            dice = [rollDie(20), rollDie(20)];
            natural = adv.mode === 'advantage' ? Math.max(...dice) : Math.min(...dice);
          } else {
            natural = rollDie(20);
            dice = [natural];
          }
        }
        const total = outOfAmmo ? null : natural + bonus + assist.bonus + trainBonus + penalty + coverMod + cond.mod;
        const success = outOfAmmo
          ? false
          : targetRoll.contested
            ? true
            : natural === 20 ? true : natural === 1 ? false : total >= targetRoll.dc;
        const outcome = rollOutcomeTier({ kind: targetRoll.kind, contested: targetRoll.contested, outOfAmmo, natural, total, dc: targetRoll.dc, success });
        rolled = {
          id: targetRoll.id,
          kind: targetRoll.kind || 'gm',
          playerId: targetRoll.playerId,
          playerName: player?.name || targetRoll.playerName,
          stat: targetRoll.stat,
          statLabel: targetRoll.statLabel,
          dc: targetRoll.dc,
          contested: Boolean(targetRoll.contested),
          reason: targetRoll.reason,
          natural,
          bonus,
          perkBonus,
          passiveBonus: passFx.bonus,
          passiveSources: passFx.bonusSources,
          assistBonus: assist.bonus,
          assistSources: assist.sources,
          ...(trainBonus ? { trainBonus } : {}),
          ...(assistStress.length ? { assistStress } : {}),
          stressIgnoredByPassive,
          stressPenalty: penalty,
          coverMod,
          ...(cond.mod || cond.sources.length ? { conditionMod: cond.mod, conditionSources: cond.sources } : {}),
          cover: validCover(player?.cover) || 'open',
          dice,
          advantageMode: adv.mode,
          advantageSources: adv.sources,
          ammo,
          outOfAmmo,
          total,
          success,
          ...(outcome ? { outcome } : {}),
          ...(outcome === 'near_miss' ? { softFail: true } : {}),
          rolledAt: now
        };
        targetRoll.resolved = true;
        targetRoll.result = rolled;
        body.eventType = 'roll_result';
      }

      // Eski bir kayıtta kıl payı kararı bekliyorsa zarı hafif bedelli ıskalama olarak tamamla.
      let settledLegacyRoll = false;
      if (body.eventType === 'roll_decision') {
        const targetRoll = (state.pendingRolls || []).find((pr) => pr.id === body.rollId);
        if (!targetRoll?.awaitingDecision || !targetRoll.result || targetRoll.playerId !== body.playerId) {
          return sendJson(res, 409, { ok: false, error: 'Bu zarda bekleyen bir kıl payı kararı yok.', state });
        }
        delete targetRoll.awaitingDecision;
        rolled = targetRoll.result;
        rolled.softFail = true;
        settledLegacyRoll = true;
        body.eventType = 'roll_result';
      }

      if (body.eventType === 'roll_result' && rolled) {
        const r = rolled;
        const isContested = r.contested;
        const isBreaking = r.kind === 'breaking';
        const badge = r.natural === 20 ? 'KRİTİK BAŞARI!' : r.natural === 1 ? 'KRİTİK HATA!'
          : r.outcome === 'strong' ? 'GÜÇLÜ BAŞARI!' : r.outcome === 'near_miss' ? `${OUTCOME_LABELS.near_miss} ISKALADI` : r.success ? 'BAŞARILI' : 'BAŞARISIZ';
        const diceText = r.advantageMode
          ? `2d20${r.advantageMode === 'advantage' ? '↑' : '↓'}(${r.dice.join(', ')}→${r.natural})`
          : `d20(${r.natural})`;
        const extraMath = (r.assistBonus ? ` +${r.assistBonus} destek` : '') + (r.trainBonus ? ` +${r.trainBonus} antrenman` : '');
        const math = `${diceText} ${r.bonus >= 0 ? '+' : ''}${r.bonus}${extraMath}${r.stressPenalty ? ` ${r.stressPenalty} stres` : ''}${r.coverMod ? ` ${r.coverMod > 0 ? '+' : ''}${r.coverMod} siper` : ''}${r.conditionMod ? ` ${r.conditionMod > 0 ? '+' : ''}${r.conditionMod} ortam` : ''} = ${r.total}`;
        const advNote = r.advantageMode && r.advantageSources?.length
          ? ` [${r.advantageMode === 'advantage' ? 'Avantaj' : 'Dezavantaj'}: ${r.advantageSources.join(', ')}]`
          : '';
        const passiveTags = [
          ...(Array.isArray(r.passiveSources) ? r.passiveSources : []),
          ...(r.stressIgnoredByPassive ? ['Stres Yoksayıldı'] : [])
        ];
        const passiveNote = (passiveTags.length ? ` [Pasif: ${passiveTags.join(' · ')}]` : '')
          + (r.conditionSources?.length ? ` [Ortam: ${r.conditionSources.join(' · ')}]` : '');
        const ammoNote = r.ammo && !r.outOfAmmo ? ` · 🔫 ${r.ammo.name}: ${r.ammo.left} mermi kaldı` : '';
        const rollLine = r.outOfAmmo
          ? `🔫 ŞARJÖR BOŞ — ${r.ammo.name} tık diye boşa düştü (${r.ammo.left}/${r.ammo.cost} mermi) → BAŞARISIZ — "${r.reason}"`
          : isContested
            ? `⚖️ İKNA ÇEKİŞMESİ: ${math}${advNote}${passiveNote} — "${r.reason}"`
            : `${isBreaking ? '💥' : '🎲'} ${math} (Zorluk ${r.dc}) → ${badge}${advNote}${passiveNote} — "${r.reason}"${ammoNote}`;

        const decisionLine = settledLegacyRoll
          ? `🍃 Kıl payı ıskalama (${r.total} / Zorluk ${r.dc}). Hedefe ulaşamadı, bedeli hafif. — "${r.reason}"`
          : null;
        state.feed.push({
          id: `roll_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
          turn: state.turnNumber || 0,
          timestamp: now,
          type: 'roll',
          speaker: `${r.playerName} · ${isBreaking ? 'KIRILMA' : isContested ? 'İKNA' : settledLegacyRoll ? 'KIL PAYI' : 'ZAR'} (${r.statLabel})`,
          portrait: state.players?.[r.playerId]?.portrait || null,
          text: decisionLine || rollLine
        });

        // Consequences: Breaking outcome, critical-failure stress, roll-linked clocks
        const roller = state.players?.[r.playerId];
        const targetRoll = (state.pendingRolls || []).find((pr) => pr.id === r.id);
        recordRoll(state, r);
        const rStats = ensurePlayerSessionStats(state, r.playerId);
        if (rStats && !r.outOfAmmo) {
          rStats.rolls += 1;
          if (r.success) rStats.successes += 1;
          if (r.natural === 20) rStats.nat20 += 1;
          if (r.natural === 1) rStats.nat1 += 1;
        }
        if (r.assistStress?.length) {
          pushSystemFeed(state, 'DESTEK BEDELİ', `😰 ${r.assistStress.join(', ')} ${r.playerName} için açıkta kalıp dikkatini böldü (+1 stres).`);
        }
        if (r.outOfAmmo) {
          recordMoment(state, { kind: 'empty_mag', playerIds: [r.playerId], text: `${r.playerName} kritik anda tetiğe bastı ama ${r.ammo?.name || 'silah'} tık diye boşa düştü — "${r.reason}"` });
        } else {
          if (r.natural === 20 || r.natural === 1) {
            state.lastCritRoll = {
              id: `crit_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
              playerId: r.playerId,
              playerName: r.playerName,
              statLabel: r.statLabel || '',
              natural: r.natural,
              total: r.total,
              reason: String(r.reason || '').slice(0, 96),
              turn: state.turnNumber || 0
            };
          }
          if (!isBreaking && !isContested && (r.natural === 20 || r.natural === 1)) {
            recordMoment(state, { kind: r.natural === 20 ? 'nat20' : 'nat1', playerIds: [r.playerId], text: `${r.playerName} doğal ${r.natural} attı — "${r.reason}"` });
          }
        }
        if (isBreaking) {
          resolveBreakingRoll(state, roller, r);
          if (roller) {
            recordMoment(state, r.breakEffect
              ? { kind: 'breaking', playerIds: [roller.id], text: `${roller.name} stres altında kırıldı (${r.breakEffect})` }
              : { kind: 'rallied', playerIds: [roller.id], text: `${roller.name} kırılmanın eşiğinden dişlerini sıkıp geri döndü` });
          }
        } else {
          if (r.natural === 1 && roller) {
            addStress(roller, 1);
            pushSystemFeed(state, 'STRES', `😰 Kritik hata ${roller.name} üzerinde iz bıraktı (+1 stres → ${roller.stress}/10).`);
          }
          if (!isContested && targetRoll) {
            const clockId = r.success ? targetRoll.clockOnSuccess : targetRoll.clockOnFail;
            // v4.72: kampta tehlike sayaçları durur
            const frozenInCamp = state.camp && (state.clocks || []).some((c) => c.id === clockId && c.kind === 'danger');
            if (clockId && !frozenInCamp) {
              tickClock(state, clockId, targetRoll.clockTicks || 1, `${r.playerName} · ${r.success ? 'başarı' : 'başarısızlık'}`);
            }
            // Dashing for cover: a successful roll puts the player in it (still capped by the scene)
            if (targetRoll.coverOnSuccess && roller) {
              if (r.success) {
                roller.cover = capCover(targetRoll.coverOnSuccess, sceneCoverMax(state));
                pushSystemFeed(state, 'SİPER', `🛡️ ${roller.name} siper aldı: ${COVER_LABEL[roller.cover]}.`);
              } else {
                pushSystemFeed(state, 'SİPER', `⚠️ ${roller.name} sipere ulaşamadı — ${COVER_LABEL[validCover(roller.cover) || 'open']} kaldı.`);
              }
            }
          }
          queueBreakingRolls(state);
        }

        const allResolved = (state.pendingRolls || []).every((pr) => pr.resolved && !pr.awaitingDecision);
        if (!allResolved) {
          writeJsonAtomic(PUBLIC_STATE_PATH, state);
          broadcastSSE('state_update', { state, whispersByPlayer: readJsonSafe(WHISPERS_PATH, {}) });
          return sendJson(res, 200, { ok: true, waitingMoreRolls: true, roll: rolled, state });
        }

        // Contested persuasion roll auto-resolution & instant tiebreaker
        const contestedGroup = (state.pendingRolls || []).filter((pr) => pr.contested && pr.result);
        if (contestedGroup.length >= 2) {
          const maxTotal = Math.max(...contestedGroup.map((pr) => pr.result.total));
          const leaders = contestedGroup.filter((pr) => pr.result.total === maxTotal);
          if (leaders.length > 1) {
            const names = leaders.map((l) => l.playerName).join(' & ');
            state.feed.push({
              id: `tie_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
              turn: state.turnNumber || 0,
              timestamp: now,
              type: 'system',
              speaker: 'İKNA ÇEKİŞMESİ · BERABERLİK',
              text: `⚖️ En yüksek skor (${maxTotal}) ${names} arasında berabere! Sadece berabere kalanlar tekrar İkna zarı atıyor.`
            });
            state.pendingRolls = leaders.map((l) => ({
              id: `tie_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
              playerId: l.playerId,
              playerName: l.playerName,
              stat: l.stat,
              statLabel: l.statLabel,
              dc: 0,
              contested: true,
              reason: `BERABERLİK BOZMA: ${l.reason.replace(/^BERABERLİK BOZMA:\s*/, '')}`,
              resolved: false,
              result: null
            }));
            state.phase = 'awaiting_roll';
            writeJsonAtomic(PUBLIC_STATE_PATH, state);
            broadcastSSE('state_update', { state, whispersByPlayer: readJsonSafe(WHISPERS_PATH, {}) });
            return sendJson(res, 200, { ok: true, tiebreaker: true, roll: rolled, state });
          } else if (leaders.length === 1) {
            recordMoment(state, {
              kind: 'contest_win',
              playerIds: [leaders[0].playerId, ...contestedGroup.map((pr) => pr.playerId).filter((id) => id !== leaders[0].playerId)],
              text: `${leaders[0].playerName} ikna çekişmesini kazandı — "${String(leaders[0].reason || '').replace(/^BERABERLİK BOZMA:\s*/, '')}"`
            });
            state.feed.push({
              id: `win_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
              turn: state.turnNumber || 0,
              timestamp: now,
              type: 'system',
              speaker: 'İKNA ÇEKİŞMESİ SONUCU',
              text: `⚖️ ${leaders[0].playerName} (${maxTotal}) İkna çekişmesini kazandı!`
            });
          }
        }
      }

      if (body.eventType === 'player_turn' && Array.isArray(body.actions)) {
        // v4.55: yeni oturumun ilk turu gitti; taşınan hamlelerin işi bitti
        delete state.carriedDrafts;
        // Squad-wide item & assist effects last for exactly one turn
        state.squadEffects = [];
        for (const act of body.actions) {
          if (!act.text?.trim()) continue;
          const actor = state.players?.[act.playerId];
          const intent = validCover(actor?.coverIntent);
          const moveIntent = cleanMoveIntent(actor?.moveIntent ?? act.moveIntent);
          const canAssist = Boolean(actor && !actor.afk && actor.alive !== false && (actor.hp ?? 1) > 0);
          let assistTarget = canAssist
            ? cleanAssistTarget(actor?.assistTarget ?? act.assistTarget, act.playerId, state.players)
            : null;
          const teamAssist = assistTarget === ASSIST_TEAM; // v4.65: "Takım" → GM zar isteyince bağlanır
          let assistPlayer = assistTarget && !teamAssist ? state.players?.[assistTarget] : null;
          // Tell the GM (and the table) where this player is trying to move
          act.cover = validCover(actor?.cover) || 'open';
          act.coverIntent = intent;
          // v4.36: in combat the arrow is a committed move — validated & applied right now
          const move = moveIntent && canAssist ? commitCombatMove(state, act.playerId, moveIntent) : null;
          if (move) {
            act.move = move;
            act.moveIntent = { x: move.to.x, y: move.to.y, ...(moveIntent.label ? { label: moveIntent.label } : {}) };
          } else if (moveIntent) {
            delete act.move;
            act.moveIntent = moveIntent;
          } else {
            delete act.move;
            delete act.moveIntent;
          }
          // v4.65: destek yalnız yakındaki arkadaşa (~10 m, hareketten sonraki konumla)
          if (assistPlayer) {
            const reach = assistReach(state, act.playerId, assistTarget);
            if (!reach.inRange) {
              pushSystemFeed(state, 'DESTEK ULAŞMADI', `🤝 ${actor.name}, ${assistPlayer.name} kişisine destek veremedi: ~${reach.distM} m uzakta (destek en çok ${ASSIST_RANGE_M} m).`);
              assistTarget = null;
              assistPlayer = null;
            }
          }
          if (assistTarget && (assistPlayer || teamAssist)) {
            const by = actor.name || act.playerName || act.playerId;
            act.assistTarget = assistTarget;
            act.assistTargetName = teamAssist ? 'Takım' : (assistPlayer.name || assistTarget);
            state.squadEffects.push({
              kind: 'assist',
              targetPlayerId: teamAssist ? null : assistTarget,
              ...(teamAssist ? { team: true } : {}),
              byPlayerId: act.playerId,
              by,
              source: `Destek (${by})`,
              turn: state.turnNumber || 0
            });
          } else {
            delete act.assistTarget;
            delete act.assistTargetName;
          }
          const extras = parseActionExtras(act.text);
          if (extras.style) act.style = extras.style;
          if (extras.speech) act.speech = extras.speech;
          const intentNote = intent && intent !== act.cover ? `  [🛡️ Hedef: ${COVER_LABEL[intent]}]` : '';
          const moveNote = move
            ? `  [🏃 Hareket: ~${Math.round(move.distanceM)}m${move.blockedBy ? ` → ${move.blockedBy} dibi` : (move.label ? ` → ${move.label}` : '')}]`
            : moveIntent ? `  [🎯 Konum: ${moveIntent.label ? `${moveIntent.label} ` : ''}(${moveIntent.x}, ${moveIntent.y})]` : '';
          const assistNote = act.assistTarget ? `  [🤝 Destek: ${act.assistTargetName}]` : '';
          state.feed.push({
            id: `act_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
            turn: state.turnNumber || 0,
            timestamp: now,
            type: 'action',
            speaker: act.playerName || act.playerId,
            portrait: actor?.portrait || null,
            text: act.text.trim() + intentNote + moveNote + assistNote
          });
          if (act.assistTarget) {
            const aStats = ensurePlayerSessionStats(state, act.playerId);
            if (aStats) aStats.assists += 1;
            const cost = isTenseScene(state) ? '; gergin sahnede destek veren +1 stres öder' : '';
            pushSystemFeed(state, 'DESTEK (YARDIM ET)', teamAssist
              ? `🤝 ${actor.name} takıma destek oluyor: GM zar isteyince ${ASSIST_RANGE_M} m içindeki ilk arkadaşın zarına +2${cost}.`
              : `🤝 ${actor.name} → ${assistPlayer.name} kişisine destek oluyor (bu tur ilk zarına +2${cost}).`);
          }
          // Queued item use resolves now, so the GM narrates with the result already applied
          if (actor?.pendingUse) {
            const result = applyItemUse(state, actor, actor.pendingUse);
            act.itemUse = result;
            if (result.ok && (result.healed > 0 || result.revived || /HP|sargı|travma|can/i.test(result.text || ''))) {
              const hStats = ensurePlayerSessionStats(state, act.playerId);
              if (hStats) hStats.heals += 1;
            }
            pushSystemFeed(state, 'EŞYA', result.ok ? result.text : `⚠️ ${actor.name}: ${result.reason}`);
          }
          if (actor) actor.pendingUse = null;
        }
      }

      // v4.72: kamp turu: etkinlikler uygulanır (dinlenme, ikili sahne, antrenman), GM'e etkinlik listesi gider
      if (state.camp && (body.eventType || 'player_turn') === 'player_turn' && Array.isArray(body.actions)) {
        const { activities, summary } = applyCampActivities(state, body.actions);
        state.camp.rounds = (Number(state.camp.rounds) || 0) + 1;
        for (const a of activities) {
          const act = body.actions.find((x) => x?.playerId === a.playerId);
          if (act) act.campActivity = { kind: a.kind, label: a.label, ...(a.targetId ? { targetId: a.targetId } : {}), ...(a.targetName ? { targetName: a.targetName } : {}), effect: a.effect };
        }
        if (summary) pushSystemFeed(state, '⛺ KAMP', summary);
      }

      if (starting) {
        state.phase = 'lobby';
        state.profileReview = { pending: true };
      } else state.phase = 'gm_thinking';

      const extra = {};
      if (starting) {
        extra.profileReviewDirective = PROFILE_REVIEW_DIRECTIVE;
        extra.openingSeed = crypto.randomBytes(3).toString('hex');
        extra.openingDirective = 'TEMEL ÇERÇEVEYİ KORU, İLK KRİZİ YENİLE: Ana açılış çerçevesi (sivil örtü/ateşli silah yok, Marek\'in minibüsüyle 3. Bulvar Kontrol Noktası\'ndan geçip Sektör 04 Direniş HQ\'ya ulaşma ve HQ cephaneliği hedefi) sabit kalır. Ancak kontrol noktasındaki veya yol üzerindeki ilk tur krizini ve ikincil NPC olayını önceki denemelerden tekrarlama; bu oturuma özel taze bir engel ve farklı bir taktik ikilem kur.';
      }

      let habits = [];
      let callbacks = [];
      let tempo = null;
      let recap = null;
      let voices = [];
      let balance = null;
      if ((body.eventType || 'player_turn') === 'player_turn' && Array.isArray(body.actions)) {
        const turnNo = state.turnNumber || 0;
        recordActions(state, body.actions, turnNo);
        habits = detectHabits(state, turnNo);
        callbacks = pickCallbacks(state, turnNo, undefined, { actorIds: body.actions.map((a) => a?.playerId) });
        tempo = tempoHint(state, turnNo);
        // v4.55: "Önceki Bölümde" taslağı oyun ortasında gelmez; GM'i sahneyi kapatıp atlamaya itiyordu
        // (4 Aralık Tur 26→27). Oturum sonu paketi anları zaten sessionEnd.beats ile taşır.
        voices = npcVoices(state, turnNo);
        balance = balanceHint(state, turnNo);
        // v4.91: uzun süredir görünmeyen dost NPC (eski kampanyada son görülme bir kez hikâye kitabından dolar)
        if (!state.npcPresence?.backfilled) {
          backfillNpcSeen(state, readStory(STORY_PATH));
          state.npcPresence = { ...(state.npcPresence || {}), backfilled: true };
        }
        const forgotten = forgottenNote(forgottenNpcs(state, turnNo));
        if (forgotten) noteGm('uyarı', forgotten);
      }

      const { inboxFile, inboxPacket } = queueInboxPacket(state, {
        eventType: body.eventType || 'player_turn',
        actions: body.actions || [],
        habits,
        callbacks,
        tempo,
        recap,
        voices,
        balance,
        prepTurn: ['player_turn', 'start_campaign'].includes(body.eventType || 'player_turn'),
        resolvedRolls: body.eventType === 'roll_result' ? state.pendingRolls : [],
        extra
      }, submissionId, profilePlayerIds);

      if (inboxPacket.eventType === 'player_turn') {
        try {
          appendStory(STORY_PATH, (body.actions || [])
            .filter((a) => a?.text?.trim() && !/^\(.*\)$/s.test(a.text.trim()))
            .map((a) => ({ turn: state.turnNumber || 0, kind: 'action', speaker: String(a.playerName || a.playerId || '').slice(0, 80), text: a.text.trim().slice(0, 1200) })));
        } catch (err) {
          console.warn('[story] Hamleler kitaba yazılamadı:', err.message);
        }
      }
      broadcastSSE('state_update', { state, whispersByPlayer: readJsonSafe(WHISPERS_PATH, {}) });
      console.log(`[bridge] Queued ${inboxFile} (${inboxPacket.eventType}) for Antigravity GM`);
      return sendJson(res, 200, { ok: true, queued: inboxFile, roll: rolled, state });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // Dynamic media generated mid-session (campaign/media/)
  if (req.method === 'GET' && pathname.startsWith('/media/')) {
    const rel = pathname.slice('/media/'.length);
    return serveStaticFile(res, MEDIA_DIR, rel, req);
  }

  // Static frontend (docs/ ONLY — gm_secret is strictly unreachable, never injects secrets)
  if (req.method === 'GET') {
    const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    return serveStaticFile(res, DOCS_DIR, rel, req);
  }

  res.writeHead(404);
  res.end('Not Found');
});
