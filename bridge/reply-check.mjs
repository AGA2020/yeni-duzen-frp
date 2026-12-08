// GM cevabı için prova denetimi: köprünün cevabı uygularken yaptığı kontrollerin "kuru" kopyası.
// Saf fonksiyon: durum kopyası üzerinde çalışır, hiçbir dosyaya yazmaz. check-reply.mjs CLI'ı bunu kullanır.
// Köprü yine son sözü söyler; bu araç hataları cevap masaya ulaşmadan yakalamak içindir.
import { ALL_STAT_KEYS, DIFFICULTY_TIERS, ROLL_TAGS, STAT_MAX, cleanNpcProfilePatch, difficultyTierOf, planNpcTrust, tierForDc } from '../docs/items.js';
import { combatRollFields } from '../docs/combat-rolls.js';
import { findPlanLeak, reviewReply } from './writing-aid.mjs';
import { planContinuityPatch } from './scene-continuity.mjs';
import { planDecisionTraces } from './decision-traces.mjs';
import { enemyProfile } from '../docs/enemy-profiles.js';
import { mapKitPiece } from '../docs/map-kit.js';
import { normalizeMapRoof } from '../docs/map-height.js';
import { enemyHitWarning, resolveEnemyProfile } from './server/enemy-units.mjs';
import { normalizeMediaRequests } from './media-jobs.mjs';
import { normalizeTrigger } from './server/triggers.mjs';
import { normalizePatrol } from './server/battle.mjs';
import { planAllyInventory } from './server/ally-inventory.mjs';
import { planNpcCustody, preserveKnownCustody } from './server/npc-custody.mjs';
import { planOpeningMap } from './server/opening-map.mjs';
import { ROLL_REASON_ALIASES, normalizeReplyAliases } from './server/reply-aliases.mjs';
import { cardWarnings, cleanLiveSceneCards } from './live-npc.mjs';
import { planWillpowerChange, validMissionId, willpowerMissionId } from './willpower-rules.mjs';
import { checkProfileReview } from './profile-review.mjs';

export const VALID_STATS = ALL_STAT_KEYS;
const VALID_COVER = ['none', 'half', 'full'];

/**
 * @param {object} reply   GM'in taslak cevabı
 * @param {object} state   campaign/public_state.json
 * @param {object|null} packet  bekleyen inbox paketi (actions, eventType, sessionId, requestId)
 * @returns {{ errors: string[], warnings: string[], infos: string[], style: string[] }}
 *   errors   → köprü cevabı BÜTÜNÜYLE reddeder
 *   warnings → köprü atlar / varsayılanla doldurur (gmNotes "uyarı")
 *   infos    → köprü senin yerine tamamlar (gmNotes "bilgi")
 *   style    → yazım kalitesi (gmNotes "üslup")
 */
// NPC dosyası (codexAdd.npcs) oyunculara gider. Adı gizli bilgiye işaret eden alanlar oraya girmemeli;
// gizli katmanlar campaign/gm_secret/npcs.json'da durur, oyunculara factsAdd ile açılır.
export const SECRET_FIELD_RE = /secret|gizli|hidden|agenda|plan|truth|ger[cç]ek|private|spoiler|^gm|gmnote|motive_?true|real_?/i;
export function secretNpcFields(npc) {
  if (!npc || typeof npc !== 'object') return [];
  return Object.keys(npc).filter((k) => k !== 'id' && SECRET_FIELD_RE.test(k));
}

/**
 * v4.88: GM'in yazdığı tur numarasından köprünün kullanacağını seçer (köprü ve prova aracı ortak).
 * Zar isteyen cevap (ya da çözülmemiş zar bekleyen durum) turu aynı tutabilir; zar istemeyen cevap
 * yeni hamle ister (zar çözüldüyse), bu yüzden tur en az bir ilerler. 6 Aralık tren baskınında GM beş çözüm cevabında
 * "44" yazdı; tur sayacı yarım saat takıldı, "GM'e iletildi" sesi çalmadı. Döner: `{ turn, bumped, from }`.
 */
export function nextTurnNumber(state, reply) {
  const from = Number(state?.turnNumber) || 0;
  const wanted = Number(reply?.turnNumber);
  if (typeof reply?.turnNumber !== 'number' || !Number.isFinite(wanted)) return { turn: from + 1, bumped: false, from };
  const asksRolls = Array.isArray(reply.pendingRolls)
    ? reply.pendingRolls.some((r) => r && typeof r === 'object')
    : (state?.pendingRolls || []).some((r) => r && !r.resolved);
  // Yalnız zar çözen cevap zorla ilerler; canlı sahne açmak gibi aynı turda kalan kurulum cevapları serbest
  const resolvesRolls = (state?.pendingRolls || []).some((r) => r && r.resolved && r.result);
  if (asksRolls || wanted > from || !resolvesRolls) return { turn: wanted, bumped: false, from };
  return { turn: from + 1, bumped: true, from };
}

export function resolveRollDifficulty(roll) {
  if (roll.contested) return { dc: 0, tier: null };

  const requestedTier = difficultyTierOf(roll.tier);
  if (roll.dc == null) {
    return requestedTier
      ? { dc: DIFFICULTY_TIERS[requestedTier].dc, tier: requestedTier }
      : { error: 'Zorluk için 1–30 arasında tam sayı dc ya da geçerli tier (kolay, orta, zor, ölümcül) yaz.' };
  }

  const dc = typeof roll.dc === 'string' && /^\d+$/.test(roll.dc.trim()) ? Number(roll.dc) : roll.dc;
  if (!Number.isInteger(dc) || dc < 1 || dc > 30) {
    return { error: 'Zorluk (dc) 1–30 arasında tam sayı olmalı.' };
  }

  const tier = tierForDc(dc);
  let warning;
  if (roll.tier != null && !requestedTier) {
    warning = `tier "${roll.tier}" tanınmadı. Yazılan DC ${dc} kullanıldı.`;
  } else if (requestedTier && requestedTier !== tier) {
    const { label, min, max } = DIFFICULTY_TIERS[requestedTier];
    warning = `tier "${label}" ama DC ${dc} (${label} = DC ${min}–${max}). DC ${dc} kullanıldı.`;
  }
  return { dc, tier, warning };
}

export function checkReply(reply, state, packet = null) {
  const errors = [];
  const warnings = [];
  const infos = [];
  const style = [];

  if (!reply || typeof reply !== 'object' || Array.isArray(reply)) {
    errors.push('Cevap bir JSON nesnesi olmalı.');
    return { errors, warnings, infos, style };
  }

  const request = state?.pendingGmRequest;
  if (!request) {
    errors.push('Köprüde bekleyen bir GM isteği yok; bu cevap uygulanmaz (eski/yinelenen sayılır).');
  } else if (reply.requestId !== request.requestId || reply.sessionId !== state.gmSessionId) {
    errors.push(`sessionId / requestId bekleyen paketle eşleşmiyor. Beklenen: sessionId "${state.gmSessionId}", requestId "${request.requestId}".`);
  }
  if (request?.waitForRolls && state.phase === 'awaiting_roll') {
    infos.push('Cevap şimdi gönderilebilir. Köprü son bekleyen zar açılınca uygular.');
  }

  const leak = findPlanLeak(reply);
  if (leak) errors.push(`${leak}. Planı yalnızca düşünme adımında tut.`);

  const profiles = checkProfileReview(reply, request?.profilePlayerIds);
  if (profiles.error) errors.push(profiles.error);
  if (profiles.error || profiles.corrections?.length) return { errors, warnings, infos, style };

  const openingMap = planOpeningMap(state, reply);
  if (openingMap.error) errors.push(openingMap.error);
  if (state?.openingMapPending) return { errors, warnings, infos, style };

  const allyInventory = planAllyInventory(state, reply);
  if (allyInventory.error) errors.push(allyInventory.error);
  const custody = planNpcCustody(state, reply);
  if (custody.error) errors.push(custody.error);

  const planKeys = ['plan', 'gmPlan', 'writingPlan', 'draft', 'checklist'].filter((k) => Object.hasOwn(reply, k));
  if (planKeys.length) infos.push(`${planKeys.join(', ')} alanı yok sayılacak; planı outbox'a yazma.`);

  // v4.55: köprüyle aynı alan adı denetimi (taslak üzerinde; kopyada çalışır, taslak değişmez)
  const aliasReport = normalizeReplyAliases(structuredClone(reply));
  for (const fix of aliasReport.fixes) warnings.push(fix);
  if (aliasReport.unknown.length) warnings.push(`Köprünün tanımadığı alan(lar) yok sayılacak: ${aliasReport.unknown.join(', ')}.`);

  const players = state?.players || {};

  // Sahne & siper
  const sp = reply.scenePatch;
  if (sp && typeof sp === 'object') {
    const newScene = typeof sp.title === 'string' && sp.title !== state?.scene?.title;
    const hasCover = Object.hasOwn(sp, 'coverAvailable');
    if (newScene && !hasCover) warnings.push(`Yeni sahne "${sp.title}" için scenePatch.coverAvailable yok; "half" varsayılacak.`);
    if (hasCover && !VALID_COVER.includes(sp.coverAvailable)) warnings.push(`scenePatch.coverAvailable "${sp.coverAvailable}" geçersiz (none | half | full).`);
  }

  // Oyuncu yamaları
  const missionId = willpowerMissionId(state || {}, reply.missionId);
  if (Object.hasOwn(reply, 'missionId') && !validMissionId(reply.missionId)) {
    warnings.push('missionId 1–48 küçük harf, rakam, kısa çizgi veya alt çizgi içermeli.');
  }
  if (reply.playerPatches && typeof reply.playerPatches === 'object') {
    for (const [pid, patch] of Object.entries(reply.playerPatches)) {
      const player = players[pid];
      if (!player) {
        warnings.push(`playerPatches: bilinmeyen oyuncu id'si "${pid}" (yama uygulanmaz).`);
      } else if (patch) {
        const { warning } = planWillpowerChange(state || {}, player, patch, missionId);
        if (warning) warnings.push(`${player.name}: ${warning}`);
      }
    }
  }

  // Zarlar
  const clocks = new Set([
    ...(Array.isArray(state?.clocks) ? state.clocks.map((c) => c.id) : []),
    ...(Array.isArray(reply.clockPatch?.add) ? reply.clockPatch.add.map((c) => c?.id).filter(Boolean) : [])
  ]);
  for (const id of Array.isArray(reply.clockPatch?.remove) ? reply.clockPatch.remove : []) clocks.delete(id);
  if (Array.isArray(reply.pendingRolls)) {
    const inCombat = reply.combatPatch?.active ?? state?.combat?.active;
    for (const r of reply.pendingRolls) {
      const target = players[r?.playerId];
      const label = `Zar "${r?.id || r?.reason || '?'}"`;
      if (!target) { warnings.push(`${label}: bilinmeyen oyuncu id'si "${r?.playerId}" (zar atlanır).`); continue; }
      if (target.alive === false) { warnings.push(`${label}: ölü (KIA) oyuncu ${target.name} (zar atlanır).`); continue; }
      const combatRoll = combatRollFields(r, target, players, inCombat);
      if (combatRoll.error) { warnings.push(`${label}: ${combatRoll.error} Zar atlanır.`); continue; }
      if (combatRoll.fields) {
        if (r.stat && r.stat !== combatRoll.fields.stat) infos.push(`${label}: hamlenin statı ${combatRoll.fields.stat} olarak uygulanır.`);
      } else if (!VALID_STATS.includes(r.stat)) warnings.push(`${label}: stat "${r.stat}" geçersiz (${VALID_STATS.join(', ')}).`);
      if (![r.reason, ...ROLL_REASON_ALIASES.map((k) => r[k])].some((v) => typeof v === 'string' && v.trim())) {
        warnings.push(`${label}: "reason" yok; oyuncu zarı "Kritik kontrol" diye görür. Neye atıldığını kısaca yaz.`);
      }
      const difficulty = resolveRollDifficulty(r);
      if (difficulty.error) errors.push(`${label}: ${difficulty.error}`);
      if (difficulty.warning) warnings.push(`${label}: ${difficulty.warning}`);
      const badTags = (Array.isArray(r.tags) ? r.tags : []).filter((t) => typeof t === 'string' && !ROLL_TAGS[t]);
      if (badTags.length) warnings.push(`${label}: bilinmeyen etiket(ler) ${badTags.join(', ')}. Geçerli: ${Object.keys(ROLL_TAGS).join(', ')}.`);
      const firearms = (target.inventory || []).filter((i) => typeof i.ammo === 'number');
      if (typeof r.weaponId === 'string') {
        if (!(target.inventory || []).some((i) => i.id === r.weaponId)) {
          warnings.push(`${label}: "${r.weaponId}" ${target.name}'in envanterinde yok. Silahları: ${firearms.map((f) => f.id).join(', ') || 'yok'}.`);
        }
      } else if (r.weaponId === undefined && (r.stat === 'agi' || r.stat === 'aim') && !r.contested) {
        const isFirearmIntent = r.stat === 'aim' || /ate[şs]|tüfek|tabanca|mermi|ni[şs]an|s[ıi]k/i.test(String(r.reason || ''));
        if (isFirearmIntent && firearms.length === 1) {
          infos.push(`${label}: ateşli silah zarıysa weaponId ("${firearms[0].id}") yazmayı unutma.`);
        } else if (isFirearmIntent && firearms.length > 1) {
          warnings.push(`${label}: ${target.name}'in birden fazla silahı var (${firearms.map((f) => f.id).join(', ')}); ateşli silah zarıysa weaponId yaz, yoksa mermi düşmez.`);
        }
      }
      for (const key of ['clockOnFail', 'clockOnSuccess']) {
        if (r[key] && !clocks.has(r[key])) warnings.push(`${label}: ${key} "${r[key]}" adında sayaç yok.`);
      }
    }
  }
  if (reply.clockPatch?.tick && typeof reply.clockPatch.tick === 'object') {
    for (const id of Object.keys(reply.clockPatch.tick)) {
      if (!clocks.has(id)) warnings.push(`clockPatch.tick: "${id}" adında sayaç yok; önce clockPatch.add ile ekle.`);
    }
  }

  // NPC dosyasına giden açık alanlar ve güven değişimi
  for (const update of Array.isArray(reply.codexAdd?.npcs) ? reply.codexAdd.npcs : []) {
    if (!update?.id) continue;
    const npc = custody.locked ? preserveKnownCustody(update, custody.locked) : update;
    if (npc !== update) warnings.push(`${update.id} için tutsaklık dosyası son bilinen durumda kalır. Nöbetçi kaçışı durdurduysa tutsaklığı sürdür. Oyuncular başarılı kaçışı fark ettiğinde npcCustodyPatch.reveal kullan.`);
    const bad = secretNpcFields(npc);
    if (bad.length) warnings.push(`codexAdd.npcs "${npc?.id || '?'}": ${bad.join(', ')} alanı oyunculara gider; köprü bunu atar. Gizli katmanı gm_secret/npcs.json'da tut, oyunculara factsAdd ile aç.`);
    const profile = cleanNpcProfilePatch(npc);
    if (profile.invalid.length) warnings.push(`codexAdd.npcs "${npc.id}": ${profile.invalid.join(', ')} geçersiz. KAMPANYA ekindeki NPC alanlarına bak.`);
    const previous = state?.codex?.npcs?.find((record) => record.id === npc.id);
    const updated = { ...previous, status: npc.status ?? previous?.status, ...profile.fields };
    if (planNpcTrust(previous, updated, npc, profile.fields.trustReason).needsReason) {
      warnings.push(`codexAdd.npcs "${npc.id}": tutsak NPC’nin güven artışı için oyuncuların gözlemlediği trustReason yaz.`);
    }
  }

  // Fısıltılar
  for (const w of Array.isArray(reply.whispers) ? reply.whispers : []) {
    if (!players[w?.playerId]) warnings.push(`whispers: bilinmeyen oyuncu id'si "${w?.playerId}".`);
  }

  // Görsel Ajanı istekleri
  if (reply.mediaRequests != null) {
    const extraNpcIds = (Array.isArray(reply.codexAdd?.npcs) ? reply.codexAdd.npcs : []).map((n) => n?.id).filter(Boolean);
    const { jobs, problems } = normalizeMediaRequests(reply.mediaRequests, state, { extraNpcIds });
    warnings.push(...problems);
    if (jobs.length) infos.push(`${jobs.length} görsel işi Görsel Ajanına gidecek: ${jobs.map((j) => j.kind).join(', ')}.`);
  }

  // Yeni sahne/mekân geçişinde hazır videoya yapışıp özel sahne görseli istemeyi unutma uyarısı
  const newSceneTitle = typeof reply.scenePatch?.title === 'string' ? reply.scenePatch.title.trim() : '';
  const prevSceneTitle = typeof state?.scene?.title === 'string' ? state.scene.title.trim() : '';
  const sceneChanged = Boolean(newSceneTitle && prevSceneTitle && newSceneTitle !== prevSceneTitle);
  const nextMediaUrl = String(reply.scenePatch?.mediaUrl ?? state?.scene?.mediaUrl ?? '');
  const nextIsVideo = (reply.scenePatch?.mediaType ?? state?.scene?.mediaType) === 'video' || /\.mp4(\?|$)/i.test(nextMediaUrl);
  const explicitlySwitchedCore = Boolean(
    reply.scenePatch?.mediaUrl
    && reply.scenePatch.mediaUrl !== state?.scene?.mediaUrl
    && /(crisis_|scene_resistance_hq|broadcast_solberg|enemy_overseer)/i.test(String(reply.scenePatch.mediaUrl))
  );
  const hasSceneReq = Array.isArray(reply.mediaRequests) && reply.mediaRequests.some((m) => m?.kind === 'scene' || m?.kind === 'image');
  if (sceneChanged && nextIsVideo && !explicitlySwitchedCore && !hasSceneReq && packet?.eventType !== 'session_end') {
    warnings.push('Yeni bir mekâna/sahneye geçtin ama hazır videoda kaldın ve mediaRequests içinde kind: "scene" yok. Özgün mekân/olaylar için Görsel Ajanına özel sahne görseli ısmarla.');
  }

  // Oturum sonu paketi: özet beklenir, zar istenmez
  if (packet?.eventType === 'session_end') {
    if (!reply.recapPatch || typeof reply.recapPatch.summary !== 'string' || !reply.recapPatch.summary.trim()) {
      warnings.push('Oturum sonu: recapPatch.summary ("Önceki Bölümde" özeti) yazılmadı.');
    }
    if (Array.isArray(reply.pendingRolls) && reply.pendingRolls.length) {
      warnings.push('Oturum sonu: pendingRolls isteme; masa kapanıyor.');
    }
  }

  // v4.40 sürpriz: yalnız çatışma açılırken geçerli
  const cpS = reply.combatPatch;
  if (cpS?.rerollEachRound === true || cpS?.reroll === true) {
    warnings.push('combatPatch, çatışma boyunca mevcut inisiyatif zarlarını korur. Tekrar zarı isteyen alanlar yok sayılır.');
  }
  if (cpS?.pressureAction !== undefined && (typeof cpS.pressureAction !== 'string' || !cpS.pressureAction.trim())) {
    warnings.push('combatPatch.pressureAction, oyuncuların gördüğü somut düşman baskısını kısa metinle belirtmeli.');
  }
  if (cpS && typeof cpS === 'object' && cpS.surprise !== undefined) {
    if (!['players', 'enemies', 'none'].includes(cpS.surprise)) {
      warnings.push(`combatPatch.surprise "${cpS.surprise}" geçersiz ("players" | "enemies" | "none"); yok sayılır.`);
    } else if (state?.combat?.active || cpS.active !== true) {
      warnings.push('combatPatch.surprise yalnız çatışmayı açan cevapta (active: true, çatışma yokken) geçerli; yok sayılır.');
    }
  }

  // v4.43 gürültü: noises: [{ x, y, rM?, label }]
  if (reply.noises !== undefined) {
    if (!Array.isArray(reply.noises)) warnings.push('noises bir dizi olmalı: [{ x, y, rM?, label }]; yok sayılır.');
    else if (reply.noises.some((n) => !n || !Number.isFinite(Number(n.x)) || !Number.isFinite(Number(n.y)))) warnings.push('noises: her ses için x/y sayı olmalı; geçersizler atlanır.');
    else if (state?.combat?.active || reply.combatPatch?.active === true) infos.push('noises: çatışmada ses düşmanları yürütmez; yalnız masaya "🔊 SES" satırı düşer.');
  }

  // v4.41 devriye rotaları: yalnız NPC/düşman jetonlarına, en az bir geçerli durakla
  for (const t of Array.isArray(reply.tacticalMapPatch?.tokens) ? reply.tacticalMapPatch.tokens : []) {
    if (!t || !Array.isArray(t.patrol) || !t.patrol.length) continue;
    if (t.side === 'player' || state?.players?.[t.id]) warnings.push(`tacticalMapPatch.tokens: "${t.id}" oyuncu; devriye rotası yalnız NPC/düşman jetonlarına verilir, yok sayılır.`);
    else if (!normalizePatrol(t.patrol).length) warnings.push(`tacticalMapPatch.tokens: "${t.id}" patrol duraklarında geçerli x/y yok; rota kurulmaz.`);
  }

  // v4.38 tetikleyiciler: köprü geçersizleri atlar; etkileşim hedefi krokide olmalı
  const tp = reply.triggersPatch;
  if (tp && typeof tp === 'object') {
    const mp = reply.tacticalMapPatch && typeof reply.tacticalMapPatch === 'object' ? reply.tacticalMapPatch : {};
    const fresh = mp.replace || mp.clear;
    const ids = new Set();
    for (const list of [fresh ? null : state?.tacticalMap?.props, fresh ? null : state?.tacticalMap?.tokens, fresh ? null : state?.tacticalMap?.zones, mp.props, mp.tokens, mp.zones]) {
      for (const it of Array.isArray(list) ? list : []) if (it?.id) ids.add(String(it.id));
    }
    for (const raw of Array.isArray(tp.add) ? tp.add : []) {
      const t = normalizeTrigger(raw);
      if (!t) {
        warnings.push(`triggersPatch: "${raw?.id || '?'}" geçersiz (id, bölge için x/y/r, etkileşim için target gerekli); eklenmez.`);
        continue;
      }
      if (t.kind === 'interact' && !ids.has(t.target)) warnings.push(`triggersPatch: "${t.id}" hedefi "${t.target}" krokide yok; oyuncular etkileşemez.`);
      if (raw.roll && !t.roll) warnings.push(`triggersPatch: "${t.id}" roll geçersiz (stat: str|agi|end|int|cha|ctrl, dc sayı); zar atılmaz.`);
      if (!t.reveal && !t.roll) infos.push(`triggersPatch: "${t.id}" tetiklenince masaya bir şey yazılmaz; yalnız sana triggerEvents gelir.`);
    }
  }

  warnings.push(...planContinuityPatch(state, reply.continuityPatch, sp?.title ?? state?.scene?.title).warnings);

  warnings.push(...planDecisionTraces(state, reply.tracePatch).warnings);

  // Profil biçimi ve Gözetmen Alpha'nın zırhı, uygulamayla aynı kuralları kullanır.
  const combat = reply.combatPatch;
  const map = reply.tacticalMapPatch;
  if (map?.roof != null && !normalizeMapRoof(map.roof)) {
    warnings.push('tacticalMapPatch.roof: çatı sınırları ve merdivenin zemin/çatı noktaları geçerli olmalı.');
  }
  for (const prop of Array.isArray(map?.props) ? map.props : []) {
    if (prop?.kitPiece !== undefined && !mapKitPiece(prop.kitPiece)) {
      warnings.push(`tacticalMapPatch.props: "${prop.id}" için bilinmeyen kitPiece (${prop.kitPiece}).`);
    }
    if (mapKitPiece(prop?.kitPiece) && prop.rotation !== undefined && ![0, 90, 180, 270].includes(prop.rotation)) {
      warnings.push(`tacticalMapPatch.props: "${prop.id}" için rotation 0/90/180/270 olmalı.`);
    }
  }
  const newTokens = Array.isArray(map?.tokens) ? map.tokens : [];
  for (const unit of newTokens) {
    if (unit?.profile !== undefined && !enemyProfile(unit.profile)) warnings.push(`Krokide bilinmeyen düşman profili (${unit.profile}).`);
    if (unit?.combatant !== undefined && typeof unit.combatant !== 'boolean') {
      warnings.push(`Kroki jetonu "${unit.id}": combatant true veya false olmalı.`);
    }
    if (unit?.ctrl !== undefined && (!Number.isInteger(unit.ctrl) || unit.ctrl < 0 || unit.ctrl > STAT_MAX)) {
      warnings.push(`Kroki jetonu "${unit.id}": ctrl 0–${STAT_MAX} arasında tam sayı olmalı.`);
    }
  }
  const combatUnits = [combat?.enemies, combat?.enemiesAdd].flatMap((list) => Array.isArray(list) ? list : []);
  for (const unit of combatUnits) {
    if (!unit || typeof unit !== 'object') continue;
    if (unit.profile !== undefined && !enemyProfile(unit.profile)) warnings.push(`Çatışmada bilinmeyen düşman profili (${unit.profile}).`);
    const previous = state?.combat?.enemies?.find((e) => e.id === unit.id);
    const token = newTokens.find((t) => t?.id === unit.id && enemyProfile(t.profile))
      || (!map?.replace && !map?.clear ? state?.tacticalMap?.tokens?.find((t) => t.id === unit.id) : undefined);
    const warning = enemyHitWarning(unit, previous, resolveEnemyProfile(unit, previous, token));
    if (warning) warnings.push(warning);
  }

  // Kullanılan anılar
  const offered = new Set((packet?.writingAid?.callbacks || []).map((c) => c.id));
  for (const id of Array.isArray(reply.usedCallbacks) ? reply.usedCallbacks : []) {
    if (!offered.has(id)) infos.push(`usedCallbacks: "${id}" bu paketin önerdiği anılardan değil (yine de kaydedilir).`);
  }

  const groupedLive = reply.liveScenes !== undefined;
  const liveField = groupedLive ? 'liveScenes' : 'liveScene';
  const liveInput = reply[liveField];
  if (groupedLive && reply.liveScene !== undefined) {
    errors.push('Canlı konuşma için liveScene veya liveScenes alanlarından birini kullan.');
  } else if (liveInput !== undefined && liveInput !== null && liveInput !== false) {
    const { cards, error } = cleanLiveSceneCards(groupedLive ? liveInput : [liveInput]);
    if (error) {
      errors.push(`${liveField}: ${error}`);
    } else for (const { input, card } of cards) {
      const label = `${liveField} (${card.npc.name})`;
      for (const w of cardWarnings(card)) warnings.push(`${label} kartında NPC'nin bilemeyeceği bilgi olabilir: ${w}`);
      const rawGuards = Array.isArray(input.guards) ? input.guards.length : 0;
      if (rawGuards > card.guards.length) warnings.push(`${label}: ${rawGuards - card.guards.length} sırda secret/revealIf eksik.`);
      if (!card.endWhen) warnings.push(`${label}: endWhen eksik. NPC'nin konuşmayı hangi durumda bitireceğini yaz.`);
      if (!card.knows.length) infos.push(`${label}: knows boş, NPC'nin bilgisi sahneyle sınırlı.`);
    }
    const activeGroup = Array.isArray(state?.liveScenes) && state.liveScenes.some((scene) => scene.status === 'live');
    if (cards?.length && (state?.liveScene?.status === 'live' || activeGroup)) {
      warnings.push(`Canlı konuşma sürüyor; yeni ${liveField} uygulanmaz.`);
    }
  }

  // v4.88: zarları çözen cevap turu ilerletmeli
  const turnState = request?.waitForRolls && Array.isArray(packet?.resolvedRolls)
    ? { ...state, pendingRolls: packet.resolvedRolls } : state;
  const nextTurn = typeof reply.turnNumber === 'number' && packet?.eventType !== 'session_end'
    ? nextTurnNumber(turnState || {}, reply)
    : null;
  if (nextTurn?.bumped) {
    warnings.push(`turnNumber ${reply.turnNumber}: zarları çözen cevap turu ilerletmeli; köprü #${nextTurn.turn} yapacak.`);
  }

  // Üslup: köprünün cevaptan sonra yapacağı denetimin aynısı (durum kopyası üzerinde)
  const clone = structuredClone(state || {});
  clone.turnNumber = nextTurn ? nextTurn.turn : typeof reply.turnNumber === 'number' ? reply.turnNumber : (clone.turnNumber || 0) + 1;
  if (sp && typeof sp === 'object') clone.scene = { ...(clone.scene || {}), ...sp };
  const entries = (Array.isArray(reply.feedEntries) ? reply.feedEntries : []).map((e) => ({
    type: e?.type || 'narration', speaker: e?.speaker || 'GM', text: e?.text || ''
  }));
  if (!entries.some((e) => ['narration', 'npc', 'broadcast'].includes(e.type) && e.text.trim())) {
    warnings.push('feedEntries içinde anlatı/replik yok; oyuncular bu turda hiçbir şey okumayacak.');
  }
  for (const n of reviewReply(clone, reply, entries, {
    actions: Array.isArray(packet?.actions) ? packet.actions : [],
    eventType: packet?.eventType, sceneChanged
  })) style.push(n.text);

  return { errors, warnings, infos, style };
}

export function formatReport({ errors, warnings, infos, style }) {
  const out = [];
  const section = (title, list) => {
    if (!list.length) return;
    out.push(title);
    for (const line of list) out.push(`  - ${line}`);
  };
  section('❌ HATA (köprü cevabı bütünüyle reddeder):', errors);
  section('⚠️ UYARI (köprü atlar veya varsayılanla doldurur):', warnings);
  section('🖋️ ÜSLUP (yazım kalitesi):', style);
  section('ℹ️ BİLGİ:', infos);
  if (!out.length) out.push('✅ Temiz: hata, uyarı veya üslup notu yok.');
  return out.join('\n');
}


