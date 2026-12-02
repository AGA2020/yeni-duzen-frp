import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
// Shared with the browser so the UI always shows exactly the rules the bridge applies
import { itemRule, armorOf, rollAdvantage, ROLL_TAGS, PERKS_BY_ID, hasPerk, weaponTierOf, isProficientWithWeapon, playerProficiencies, assignLoadoutSlots, canFitInLoadout, maxStressOf, bleedOutTurnsOf } from '../docs/items.js';
import { CURRENT_VERSION } from '../docs/changelog.js';
import { DIAGNOSTIC_LIMIT, DIAGNOSTIC_OPERATIONS, diagnosticHistory, normalizeDiagnosticEvent } from '../docs/diagnostics.js';
import { synthesizeTurnAudio, getTtsConfig, audioCodecInfo } from './tts.mjs';
import { polishCharacterBio } from './bio-polish.mjs';
import { recordActions, detectHabits, buildWritingAid, reviewReply, findPlanLeak, recordMoment, pickCallbacks, writingReport, bumpStat, parseActionExtras, tempoHint, recapDraft, prepHint, recordTiming, sessionBeats, npcVoices, recordRoll, balanceHint } from './writing-aid.mjs';
import { VALID_STATS } from './reply-check.mjs';
import { protocolChangesSince } from './protocol-changes.mjs';
import { appendStory, readStory, storyRecordFromFeed, renderStoryHtml, renderStoryMarkdown } from './story-book.mjs';
import { normalizeMediaRequests, writeJobs, listJobs, resolveMediaFile, applyMediaResult, archiveJob, pendingSummary, clearMediaPending, JOB_TIMEOUT_MS } from './media-jobs.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const PORT = Number(process.env.PORT || 3847);
const HOST_TOKEN = (process.env.YD_HOST_TOKEN || '').trim() || crypto.randomBytes(16).toString('hex');
const ALLOWED_CORS_ORIGINS = new Set([
  `http://localhost:${PORT}`,
  `http://127.0.0.1:${PORT}`,
  'https://aga2020.github.io'
]);
const DOCS_DIR = path.join(ROOT, 'docs');
// YD_CAMPAIGN_DIR lets tests run the bridge against a throwaway copy of the campaign
const CAMPAIGN_DIR = process.env.YD_CAMPAIGN_DIR ? path.resolve(process.env.YD_CAMPAIGN_DIR) : path.join(ROOT, 'campaign');
const MEDIA_DIR = path.join(CAMPAIGN_DIR, 'media');
const INBOX_DIR = path.join(CAMPAIGN_DIR, 'inbox');
const STAGED_TURN_PATH = path.join(INBOX_DIR, '.turn-submission.pending');
const OUTBOX_DIR = path.join(CAMPAIGN_DIR, 'outbox');
const DRAFTS_DIR = path.join(OUTBOX_DIR, 'drafts');
const MEDIA_JOBS_DIR = path.join(CAMPAIGN_DIR, 'media_jobs');
const LOGS_DIR = path.join(CAMPAIGN_DIR, 'logs');
const PROCESSED_DIR = path.join(LOGS_DIR, 'processed');
const SAVES_DIR = path.join(CAMPAIGN_DIR, 'saves');
const GM_SECRET_DIR = path.join(CAMPAIGN_DIR, 'gm_secret');
const PREP_PATH = path.join(GM_SECRET_DIR, 'hazirlik.md');

// Hazırlık defterinin yalnız dosya bilgisi (içerik ASLA okunmaz)
function prepStatus() {
  try {
    const st = fs.statSync(PREP_PATH);
    return st.isFile() ? { exists: true, mtimeMs: st.mtimeMs } : { exists: false };
  } catch {
    return { exists: false };
  }
}
const PUBLIC_STATE_PATH = path.join(CAMPAIGN_DIR, 'public_state.json');
const WHISPERS_PATH = path.join(CAMPAIGN_DIR, 'whispers.json');
const SESSION_LOG_PATH = path.join(LOGS_DIR, 'session_01.jsonl');
const STORY_PATH = path.join(LOGS_DIR, 'story.jsonl'); // Hikâye Kitabı: yalnız oyuncuların gördüğü anlatı
const DIAGNOSTICS_PATH = path.join(LOGS_DIR, 'host_diagnostics.json');

for (const dir of [DOCS_DIR, MEDIA_DIR, INBOX_DIR, OUTBOX_DIR, DRAFTS_DIR, MEDIA_JOBS_DIR, LOGS_DIR, PROCESSED_DIR, SAVES_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

const bridgeDiagnostics = diagnosticHistory(readJsonSafe(DIAGNOSTICS_PATH, []), 'bridge');

function recordBridgeDiagnostic(event, state, details = {}) {
  const entry = normalizeDiagnosticEvent({
    ...details, at: new Date().toISOString(), source: 'bridge', event, version: CURRENT_VERSION,
    turn: state?.turnNumber, phase: state?.phase
  });
  if (!entry) return;
  bridgeDiagnostics.push(entry);
  if (bridgeDiagnostics.length > DIAGNOSTIC_LIMIT) bridgeDiagnostics.shift();
  try { writeJsonAtomic(DIAGNOSTICS_PATH, bridgeDiagnostics); } catch { /* the in-memory report is still available */ }
}

// ================= GM FEEDBACK =================
// The GM is an AI agent: it only knows what it reads. Every inbox packet therefore carries a short
// rules brief, each player's loadout, and notes about mistakes the bridge caught (or fixed) in the
// GM's previous reply. Notes are private to the GM (logs/ is git-ignored, never sent to players).
const GM_NOTES_PATH = path.join(LOGS_DIR, 'gm_notes.json');
let gmNotes = readJsonSafe(GM_NOTES_PATH, []);

function noteGm(level, text) {
  gmNotes.push({ level, text });
  if (gmNotes.length > 25) gmNotes = gmNotes.slice(-25);
  writeJsonAtomic(GM_NOTES_PATH, gmNotes);
}

function takeGmNotes() {
  const notes = gmNotes;
  gmNotes = [];
  writeJsonAtomic(GM_NOTES_PATH, gmNotes);
  return notes;
}

const GM_BRIEF = [
  `Protokol v${CURRENT_VERSION}. Yeni sohbetteysen GM_PROTOCOL.md çekirdeğini + protokol/KAMPANYA.md'yi oku; diğer ekleri (protokol/*.md) yalnız Ekler Dizini'ndeki durumlarda. Aynı sohbette sürüm değiştiyse yalnız protocolChanges.reread dosyalarını oku.`,
  'Zarları köprü atar: sen yalnızca pendingRolls iste. resolvedRolls içindeki sonuçlara stres, siper, avantaj ve mermi zaten uygulanmıştır; tekrar uygulama.',
  'Ateş zarı: "weaponId" (+ seri atış için "ammoCost"). Tek dolu silahı olan oyuncuda köprü silahı kendisi seçer; silahsız NİŞAN zarı için "weaponId": null yaz.',
  `Avantaj etiketleri ("tags"): ${Object.keys(ROLL_TAGS).join(', ')}. GM avantajı: "advantage": true / "disadvantage": true.`,
  'Siper: her yeni sahnede scenePatch.coverAvailable (none|half|full) + coverNote yaz. Savunma zarı: "defense": true. Sipere koşma: "coverOnSuccess".',
  'Hasar: playerPatches.hpDelta (siper ve zırh otomatik düşer; kuşatma/patlama için ignoreCover / ignoreArmor).',
  'Stres: stressDelta (maks strese [10; DAYAN. +3→11, +4→12] ulaşınca kırılma zarı otomatik açılır; mizaç çelişkisinde +1/+2 stres veya tereddüt İRADE zarı iste). Sayaçlar: clockPatch (add/tick/set/remove); zara clockOnFail / clockOnSuccess bağla.',
  'Eşya kullanımları tur gönderilirken uygulanır (actions[].itemUse); HP/stres değişimlerini tekrar ekleme.',
  'İkna Çekişmesi (contested: true, stat: "wil"): görevi/ekibi tehlikeye atan çelişkili hamlelerde (ör. sessiz geçilecek noktada çatışma açma) herkese aç; çatışma içi bireysel hamle ve planlı dağılma (ör. 2\'ye ayrılan tünel) serbesttir.',
  'Çatışma İnisiyatifi: combatPatch: { active: true, enemies: [{ id, name, agi }] } ile köprü tüm dost/düşman için 1d20+ÇEVİKLİK (eşitlikte tekrar zar) atıp combat.order oluşturur; aksiyonları yüksekten düşüğe o sırayla çöz.',
  'Anlık Saha Krokisi: önemli yeni mekân/çatışmalarda tacticalMapPatch: { replace: true, title, props, zones, tokens } kur ve 90° kuşbakışı battlemap\'i mediaRequests ile Görsel Ajanına ısmarla (hazır olunca köprü backdropUrl\'e kendisi yerleştirir); aynı mekânda yeni tehdit/hareket için yalnızca tokens / tokenMoves yaz.',
  'Alt ajanlar: invoke_subagent(TypeName: "self", Workspace: "inherit" — ASLA "branch", Model: "inherit"). Alt ajanlar senin kotandan harcar: seyrek çıkar, prompt\'u kısa tut. Yalnız kritik yolun DIŞINDA kullan. Görsel üretimi, arşiv (story_ledger/npcs.json), özet taslağı ve battlemap hizalaması → alt ajan; turun anlatısı, mekanik kararlar ve outbox gönderimi → daima sen. Gönderimden sonra alt ajanları beklemeden wait-for-turn\'ü yeniden başlat.',
  'Görseller: kendin üretip turu bekletme. mediaRequests: [{ kind: "scene" | "battlemap" | "portrait" (npcId ile) | "image", prompt: "oyuncuların göreceği, somut, sırsız tarif" }] yaz (en fazla 3). Ayrı Görsel Ajanı paralelde üretir; hazır olunca köprü yerleştirir ve sana "bilgi" notu düşer. mediaJobs alanı bekleyen işleri gösterir; iş sahiplenilmiyorsa (claimed: false) görsel alt ajanı çıkar.',
  'Tekrarsız açılış: her start_campaign paketinde temel çerçeveyi (sivil örtü, Marek\'in minibüsü, 3. Bulvar → Direniş HQ & cephanelik hedefi) koru ama önceki denemelerin ilk sahne krizini/aynı ikincil NPC olayını tekrarlama; bu oturuma özel taze bir açılış engeli kur.',
  'Prova: cevabı önce campaign/outbox/drafts/ içine yaz, sonra `node bridge/check-reply.mjs campaign/outbox/drafts/<dosya>.json --send` çalıştır. Hata varsa gönderilmez; uyarı/üslup notlarını düzeltip tekrar çalıştır.',
  'Yazım döngüsü: PLANLA (her hamleye bir sonuç, zar sonuçlarına sadakat, 1 komplikasyon, konuşan NPC ve niyeti, net bir seçimle kapanış) → YAZ → DENETLE. Plan yalnızca düşünme adımında kalır; outbox\'a, feed metnine veya fısıltıya ASLA yazılmaz (köprü sızıntıyı reddeder).',
  'writingAid.callbacks: köprünün kaydettiği eski anılar (kritik zarlar, boşa düşen tetik, kırılmalar, ölümler, dolan sayaçlar). Uygun düşerse birini NPC repliğinde veya anlatıda an; andıysan cevabına "usedCallbacks": ["<id>"] yaz. Tonu (dram/komik/zafer) gözet.',
  'actions[].style (dikkatli|hızlı|sessiz|gösterişli|kurnaz) hamlenin tarzıdır: sonucu, zar zorluğunu/avantajını ve yan etkisini buna göre tart. actions[].speech karakterin ağzından çıkan replik: anlatıda yaşat, NPC\'ler buna cevap verebilir.',
  'Hazırlık defteri (campaign/gm_secret/hazirlik.md): planlarken bak. writingAid.prep sahne değişince "bu mekâna bak / defteri tazelet", tıkanınca "hazır komplikasyon kullan" der; defteri hazırlık alt ajanı yazar (HAZIRLIK_AJANI_PROTOKOLU.md), sen kullandığını [x] KULLANILDI diye işaretlersin.',
  'writingAid.tempo gelirse sahne tıkanmıştır: bu cevapta bir şey olsun ya da sahneyi kapat. writingAid.recapDraft gelirse uygun kapanışta bu anlardan kendi üslubunla recapPatch yaz.',
  'writingAid.npcVoices: son turlarda konuşan NPC\'lerin son replikleri; aynı NPC\'yi aynı ses, kelime dağarcığı ve tavırla sürdür. writingAid.balance: son zarlar fazla kolay/zor gidiyorsa zorluk ayarı ipucu.',
  'writingAid: quietPlayers (son turlarda adı geçmeyenler → bu turda öne çıkar), recentOpenings (bu kalıplarla açma), habits (tekrar eden davranış → uygun NPC karakterin davranışına, oyuncunun kendisine değil, kendi üslubuyla takılabilir/tepki verebilir; gerilimli dram anında değil, dozunda; mümkünse mekanik bir sonuç da bağla).',
  'gmNotes alanındaki uyarılar bir önceki cevabındaki hatalardır; bu cevapta düzelt. "üslup" notları yazım kalitesi içindir.',
  'Bu tam özet oturum başında, protokol değişince ve 12 pakette bir gelir; arada tek satırlık hatırlatma gelir. Tam özete ihtiyacın olursa cevabına "needBrief": true yaz.'
];

// Paket diyeti: tam brief yalnızca gerektiğinde, arada tek satır. Boş writingAid alanları gönderilmez.
const BRIEF_REFRESH_EVERY = 12;
const GM_BRIEF_SHORT = () => [
  `Protokol v${CURRENT_VERSION} · kurallar değişmedi (tam özet bu oturumda gönderildi). PLANLA → YAZ → DENETLE: taslağı campaign/outbox/drafts/ içine yaz, \`node bridge/check-reply.mjs <taslak> --send\` ile gönder. Tam özet için "needBrief": true.`
];

function takeBriefMode(state, eventType) {
  const session = state.gmSessionId || '-';
  const key = `${session}:${CURRENT_VERSION}`;
  const bs = state.gmBriefState && typeof state.gmBriefState === 'object' ? state.gmBriefState : {};
  const full = bs.key !== key || bs.requested === true || eventType === 'start_campaign'
    || (Number(bs.sinceFull) || 0) >= BRIEF_REFRESH_EVERY - 1;
  // Aynı oturumda protokol sürümü değiştiyse: GM'e yalnız aradaki değişiklikleri ver (tam dosyayı değil)
  const prevVersion = typeof bs.version === 'string' ? bs.version
    : (typeof bs.key === 'string' && bs.key.includes(':') ? bs.key.slice(bs.key.lastIndexOf(':') + 1) : null);
  const sameSession = typeof bs.key === 'string' && bs.key.startsWith(`${session}:`);
  const protocolChanges = sameSession ? protocolChangesSince(prevVersion, CURRENT_VERSION) : undefined;
  state.gmBriefState = { key, version: CURRENT_VERSION, sinceFull: full ? 0 : (Number(bs.sinceFull) || 0) + 1, requested: false };
  return { mode: full ? 'full' : 'short', protocolChanges };
}

function compactWritingAid(aid) {
  const out = {};
  for (const [k, v] of Object.entries(aid || {})) {
    if (v == null || (Array.isArray(v) && !v.length) || k === 'reminder') continue;
    out[k] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

function loadoutOf(p) {
  const inv = p.inventory || [];
  const slots = assignLoadoutSlots(inv);
  return {
    weapons: inv
      .filter((i) => typeof i.ammo === 'number' || i.type === 'weapon')
      .map((i) => ({
        id: i.id,
        name: i.name,
        ammo: i.ammo,
        tier: weaponTierOf(i) || 'simple',
        proficient: isProficientWithWeapon(p, i)
      })),
    proficiencies: playerProficiencies(p),
    slots: {
      primary: slots.primary?.id || null,
      sidearm: slots.sidearm?.id || null,
      equipmentUsed: slots.equipment.filter(Boolean).length,
      equipmentMax: 3,
      overflow: slots.overflow.length
    },
    advantageTags: [...new Set(inv.flatMap((i) => itemRule(i)?.advantageTags || []))],
    armor: armorOf(p),
    usableItems: inv.filter((i) => itemRule(i)?.use && i.uses > 0).map((i) => ({ id: i.id, name: i.name, uses: i.uses }))
  };
}

function defaultOpeningTacticalMap() {
  return {
    title: '3. Bulvar Kontrol Noktası — Anlık Saha Krokisi',
    scaleLabel: '1 kare ≈ 5m',
    environment: 'street',
    backdropUrl: 'assets/battlemap_3rd_avenue.jpg',
    props: [
      { id: 'road', label: '3. Bulvar Asfaltı', kind: 'road', x: 50, y: 46.5, w: 98, h: 27, desc: 'Yağmur altında ıslak ana cadde.' },
      { id: 'van', label: 'Direniş Minibüsü', kind: 'vehicle', cover: 'half', x: 21, y: 52.5, w: 17.5, h: 8.2, desc: 'Paslı bakım minibüsü · Yarım siper.' },
      { id: 'bus', label: 'Devrik Otobüs', kind: 'cover', cover: 'half', x: 49, y: 30.2, w: 24.5, h: 9.2, desc: 'Yol kenarındaki paslı otobüs enkazı · Yarım siper.' },
      { id: 'barricade', label: 'Beton Barikat', kind: 'cover', cover: 'full', x: 74, y: 46, w: 7.2, h: 27.5, desc: 'Asayiş kontrol barikatı · Tam siper.' },
      { id: 'alley', label: 'Karanlık Ara Sokak', kind: 'exit', x: 24.5, y: 12.5, w: 11, h: 22, desc: 'Kuzey yönüne sessiz kaçış geçidi.' }
    ],
    zones: [
      { id: 'drone_scan', label: 'Dron Tarama Işığı', kind: 'danger', x: 52, y: 49, r: 10.5, desc: 'Kırmızı lazer tarama alanı — içine girenler fark edilir.' }
    ],
    tokens: [
      { id: 'marek', label: 'Marek', side: 'npc', portrait: 'assets/npc_marek.jpg', x: 27.5, y: 52.5, note: 'Direksiyonda, motor rölantide.' },
      { id: 'pk_guard', label: 'Asayiş Devriyesi', side: 'enemy', icon: 'guard', x: 82.5, y: 44, facing: 180, cone: 20, note: 'Barikat arkasında geçişleri denetliyor.' },
      { id: 'pk_drone', label: 'Tarama Dronu', side: 'enemy', icon: 'drone', x: 61.5, y: 49, facing: 195, cone: 18, note: 'Alçaktan süzülerek araçları tarıyor.' }
    ]
  };
}

function clampCoord(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n * 10) / 10));
}

function applyTacticalMapPatch(state, patch) {
  if (!patch || typeof patch !== 'object') return;
  if (patch.clear === true) {
    state.tacticalMap = null;
    return;
  }
  const base = (!patch.replace && state.tacticalMap && typeof state.tacticalMap === 'object')
    ? {
        title: state.tacticalMap.title || 'Anlık Saha Krokisi',
        scaleLabel: state.tacticalMap.scaleLabel || '1 kare ≈ 5m',
        environment: state.tacticalMap.environment || 'street',
        backdropUrl: state.tacticalMap.backdropUrl || undefined,
        props: Array.isArray(state.tacticalMap.props) ? state.tacticalMap.props.map((p) => ({ ...p })) : [],
        zones: Array.isArray(state.tacticalMap.zones) ? state.tacticalMap.zones.map((z) => ({ ...z })) : [],
        tokens: Array.isArray(state.tacticalMap.tokens) ? state.tacticalMap.tokens.map((t) => ({ ...t })) : []
      }
    : {
        title: String(patch.title || state.scene?.title || 'Anlık Saha Krokisi').slice(0, 96),
        scaleLabel: String(patch.scaleLabel || '1 kare ≈ 5m').slice(0, 32),
        environment: String(patch.environment || 'street').slice(0, 24),
        backdropUrl: undefined,
        props: [],
        zones: [],
        tokens: []
      };

  if (typeof patch.title === 'string' && patch.title.trim()) base.title = patch.title.trim().slice(0, 96);
  if (typeof patch.scaleLabel === 'string' && patch.scaleLabel.trim()) base.scaleLabel = patch.scaleLabel.trim().slice(0, 32);
  if (typeof patch.environment === 'string' && patch.environment.trim()) base.environment = patch.environment.trim().slice(0, 24);
  if (patch.backdropUrl === null || patch.backdropUrl === '') {
    delete base.backdropUrl;
  } else if (typeof patch.backdropUrl === 'string' && patch.backdropUrl.trim()) {
    base.backdropUrl = patch.backdropUrl.trim().slice(0, 220);
  }

  const upsertById = (arr, item, normalize) => {
    if (!item || typeof item !== 'object' || !item.id) return;
    const clean = normalize(item);
    const idx = arr.findIndex((x) => x.id === clean.id);
    if (idx >= 0) arr[idx] = { ...arr[idx], ...clean };
    else arr.push(clean);
  };

  if (Array.isArray(patch.props)) {
    for (const p of patch.props) {
      upsertById(base.props, p, (it) => ({
        id: String(it.id).slice(0, 48),
        label: String(it.label || it.id).slice(0, 48),
        kind: String(it.kind || 'cover').slice(0, 20),
        cover: it.cover || undefined,
        x: clampCoord(it.x, 2, 98, 50),
        y: clampCoord(it.y, 4, 62, 33),
        w: clampCoord(it.w, 4, 96, 14),
        h: clampCoord(it.h, 4, 58, 10),
        desc: it.desc ? String(it.desc).slice(0, 220) : undefined
      }));
    }
  }
  if (Array.isArray(patch.propsRemove)) {
    const rm = new Set(patch.propsRemove.map(String));
    base.props = base.props.filter((p) => !rm.has(p.id));
  }

  if (Array.isArray(patch.zones)) {
    for (const z of patch.zones) {
      upsertById(base.zones, z, (it) => ({
        id: String(it.id).slice(0, 48),
        label: String(it.label || it.id).slice(0, 48),
        kind: String(it.kind || 'danger').slice(0, 20),
        x: clampCoord(it.x, 4, 96, 50),
        y: clampCoord(it.y, 4, 62, 33),
        r: clampCoord(it.r, 4, 34, 12),
        desc: it.desc ? String(it.desc).slice(0, 220) : undefined
      }));
    }
  }
  if (Array.isArray(patch.zonesRemove)) {
    const rm = new Set(patch.zonesRemove.map(String));
    base.zones = base.zones.filter((z) => !rm.has(z.id));
  }

  if (Array.isArray(patch.tokens)) {
    for (const t of patch.tokens) {
      upsertById(base.tokens, t, (it) => ({
        id: String(it.id).slice(0, 48),
        label: String(it.label || it.id).slice(0, 40),
        side: ['player', 'ally', 'npc', 'enemy'].includes(it.side) ? it.side : 'npc',
        x: clampCoord(it.x, 4, 96, 50),
        y: clampCoord(it.y, 5, 61, 33),
        facing: Number.isFinite(Number(it.facing)) ? Number(it.facing) : undefined,
        cone: Number.isFinite(Number(it.cone)) ? clampCoord(it.cone, 6, 40, 18) : undefined,
        portrait: it.portrait ? String(it.portrait).slice(0, 220) : undefined,
        icon: it.icon ? String(it.icon).slice(0, 20) : undefined,
        note: it.note ? String(it.note).slice(0, 200) : undefined
      }));
    }
  }

  if (patch.tokenMoves && typeof patch.tokenMoves === 'object') {
    for (const [tid, dest] of Object.entries(patch.tokenMoves)) {
      if (!dest) continue;
      const x = Array.isArray(dest) ? dest[0] : dest.x;
      const y = Array.isArray(dest) ? dest[1] : dest.y;
      if (!Number.isFinite(Number(x)) || !Number.isFinite(Number(y))) continue;
      const existing = base.tokens.find((t) => t.id === tid);
      if (existing) {
        existing.x = clampCoord(x, 4, 96, existing.x);
        existing.y = clampCoord(y, 5, 61, existing.y);
        if (!Array.isArray(dest) && dest.note) existing.note = String(dest.note).slice(0, 200);
        if (!Array.isArray(dest) && Number.isFinite(Number(dest.facing))) existing.facing = Number(dest.facing);
      } else {
        const player = state.players?.[tid];
        base.tokens.push({
          id: tid,
          label: player?.name || (!Array.isArray(dest) && dest.label) || tid,
          side: player ? 'player' : ((!Array.isArray(dest) && dest.side) || 'npc'),
          x: clampCoord(x, 4, 96, 50),
          y: clampCoord(y, 5, 61, 33),
          note: !Array.isArray(dest) && dest.note ? String(dest.note).slice(0, 200) : undefined
        });
      }
    }
  }

  if (Array.isArray(patch.tokensRemove)) {
    const rm = new Set(patch.tokensRemove.map(String));
    base.tokens = base.tokens.filter((t) => !rm.has(t.id));
  }

  state.tacticalMap = base;
}

// ================= COMBAT INITIATIVE ENGINE =================
// Rolls 1d20 + AGI for every living player and active enemy.
// Actors who tie on the same total automatically re-roll among themselves until strictly ordered.
function rollCombatInitiative(state, enemies = []) {
  const actors = [];
  for (const p of Object.values(state.players || {})) {
    if (!p || p.alive === false || p.afk) continue;
    const agi = Number(p.stats?.agi) || 0;
    const natural = rollDie(20);
    actors.push({
      id: p.id,
      name: p.name,
      side: 'ally',
      agi,
      natural,
      total: natural + agi,
      tiebreaks: []
    });
  }
  for (const e of Array.isArray(enemies) ? enemies : []) {
    if (!e || e.alive === false || !e.name) continue;
    const agi = Number(e.agi) || 0;
    const natural = rollDie(20);
    actors.push({
      id: String(e.id || `enemy_${actors.length + 1}`),
      name: String(e.name).slice(0, 48),
      side: 'enemy',
      agi,
      natural,
      total: natural + agi,
      tiebreaks: []
    });
  }

  // Strictly break all ties by re-rolling ONLY among tied actors
  for (let guard = 0; guard < 10; guard++) {
    const groups = new Map();
    for (const a of actors) {
      const key = `${a.total}|${a.tiebreaks.join(',')}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(a);
    }
    let anyTied = false;
    for (const grp of groups.values()) {
      if (grp.length > 1) {
        anyTied = true;
        for (const a of grp) a.tiebreaks.push(rollDie(20));
      }
    }
    if (!anyTied) break;
  }

  actors.sort((a, b) => {
    if (b.total !== a.total) return b.total - a.total;
    const maxLen = Math.max(a.tiebreaks.length, b.tiebreaks.length);
    for (let i = 0; i < maxLen; i++) {
      const av = a.tiebreaks[i] ?? 0;
      const bv = b.tiebreaks[i] ?? 0;
      if (bv !== av) return bv - av;
    }
    return a.name.localeCompare(b.name, 'tr');
  });

  return actors;
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav'
};

const sseClients = new Set();

// ================= DICE =================
// Every random number in the game comes from here. YD_TEST_DICE ("20,1,7") makes the next rolls
// deterministic for the test suite; once the list runs out, real crypto dice take over.
const testDice = (process.env.YD_TEST_DICE || '')
  .split(',')
  .map((s) => Number(s.trim()))
  .filter((n) => Number.isInteger(n) && n > 0);

function rollDie(sides) {
  if (testDice.length) return Math.min(sides, testDice.shift());
  return crypto.randomInt(1, sides + 1);
}

// ================= STRESS RULES =================
// 0–4 Sakin · 5–7 Gergin (−1, İRADE hariç) · 8–9 Panik eşiği (−2) · 10 Kırılma zarı
const STRESS_MAX = 10;
const BREAK_DC = 12;
const BREAK_EFFECTS = [
  { name: 'KIRILMA: Donma', text: 'donup kaldı — bir sonraki turda yalnızca siper alabilir ya da yerinde kalabilir.' },
  { name: 'KIRILMA: Kaçış', text: 'paniğe kapıldı — ilk fırsatta çatışmadan uzaklaşmaya çalışacak.' },
  { name: 'KIRILMA: Öfke', text: 'gözü karardı — siperini bırakıp en yakın düşmana saldırmak isteyecek.' },
  { name: 'KIRILMA: Kapanma', text: 'içine kapandı — konuşmuyor, sosyal girişimlerde başarı şansı yok.' }
];

function stressPenalty(stress, stat, player = null) {
  const s = Number(stress) || 0;
  if (s >= 8) return -2;
  if (s >= 5) {
    if (stat === 'wil') return 0;
    if (hasPerk(player, 'iron_nerves')) return 0;
    return -1;
  }
  return 0;
}

function stressTier(stress, player = null) {
  const s = Number(stress) || 0;
  const maxS = player ? maxStressOf(player) : STRESS_MAX;
  if (s >= maxS) return 'KIRILMA';
  if (s >= 8) return 'PANİK EŞİĞİ';
  if (s >= 5) return 'GERGİN';
  return 'SAKİN';
}

function pushSystemFeed(state, speaker, text, type = 'system') {
  if (!Array.isArray(state.feed)) state.feed = [];
  state.feed.push({
    id: `sys_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    turn: state.turnNumber || 0,
    timestamp: new Date().toISOString(),
    type,
    speaker,
    text
  });
}

function addStress(player, delta) {
  const maxS = maxStressOf(player);
  player.stress = Math.max(0, Math.min(maxS, (player.stress ?? 0) + delta));
}

// Any living, conscious player at their max stress gets exactly one pending Breaking roll.
function queueBreakingRolls(state) {
  if (!Array.isArray(state.pendingRolls)) state.pendingRolls = [];
  let added = 0;
  for (const p of Object.values(state.players || {})) {
    const maxS = maxStressOf(p);
    if (p.alive === false || (p.hp ?? 1) <= 0 || (p.stress ?? 0) < maxS) continue;
    const already = state.pendingRolls.some((r) => r.kind === 'breaking' && r.playerId === p.id && !r.resolved);
    if (already) continue;
    state.pendingRolls.push({
      id: `break_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      kind: 'breaking',
      playerId: p.id,
      playerName: p.name,
      stat: 'wil',
      statLabel: 'İRADE',
      dc: BREAK_DC,
      contested: false,
      reason: 'KIRILMA ANI — stres sınırındasın, kendini toparlayabilecek misin?',
      resolved: false,
      result: null
    });
    pushSystemFeed(state, 'STRES · KIRILMA ANI', `💥 ${p.name} stres sınırına (${maxS}/${maxS}) ulaştı! Kırılma zarı: İRADE, Zorluk ${BREAK_DC}.`);
    added++;
  }
  return added;
}

function resolveBreakingRoll(state, player, rolled) {
  if (!player) return;
  const maxS = maxStressOf(player);
  if (rolled.success) {
    player.stress = Math.max(0, maxS - 2);
    pushSystemFeed(state, 'STRES · KIRILMA ANI', `🧠 ${player.name} dişlerini sıkıp kendini toparladı (stres ${player.stress}/${maxS}).`);
    return;
  }
  const effect = BREAK_EFFECTS[rollDie(BREAK_EFFECTS.length) - 1];
  if (!Array.isArray(player.statusEffects)) player.statusEffects = [];
  if (!player.statusEffects.includes(effect.name)) player.statusEffects.push(effect.name);
  player.stress = Math.max(0, maxS - 4);
  rolled.breakEffect = effect.name;
  pushSystemFeed(state, 'STRES · KIRILMA', `💥 ${player.name} ${effect.text} (${effect.name}, stres ${player.stress}/${maxS})`);
}

// ================= COVER RULES =================
// Cover is a position, not a declaration: players state an intent, the scene caps it,
// the GM can override it, and the bridge applies its real effects.
//            Gelen hasar   Savunma zarı (defense:true)   NİŞAN zarı
//  open      —             —                             —
//  half      −1            +2                            —
//  full      −2            +4                            −2
const COVER_RANK = { open: 0, half: 1, full: 2 };
const COVER_BY_RANK = ['open', 'half', 'full'];
const COVER_LABEL = { open: 'Açıkta', half: 'Yarım siper', full: 'Tam siper' };
const COVER_DAMAGE_REDUCTION = { open: 0, half: 1, full: 2 };
const COVER_DEFENSE_BONUS = { open: 0, half: 2, full: 4 };

function validCover(c) {
  return Object.prototype.hasOwnProperty.call(COVER_RANK, c) ? c : null;
}

// Scenes that don't say otherwise offer half cover (rubble is everywhere); full cover must be declared
function sceneCoverMax(state) {
  const c = state.scene?.coverAvailable;
  if (c === 'none') return 'open';
  return validCover(c) || 'half';
}

function capCover(cover, max) {
  return COVER_BY_RANK[Math.min(COVER_RANK[validCover(cover) || 'open'], COVER_RANK[max])];
}

function coverRollMod(cover, roll, player = null) {
  if (roll.kind === 'breaking' || roll.contested) return 0;
  const c = validCover(cover) || 'open';
  if (roll.defense) return COVER_DEFENSE_BONUS[c];
  if (roll.stat === 'aim' && c === 'full') return hasPerk(player, 'sharpshooter') ? 0 : -2;
  return 0;
}

// ================= ITEM USE =================
// A player queues one item use per turn (player.pendingUse = { itemId, targetId }).
// It is applied when the turn is submitted, so the GM already sees the result.
function applyItemUse(state, actor, use) {
  const fail = (reason) => ({ ok: false, reason });
  const item = (actor.inventory || []).find((i) => i.id === use?.itemId);
  const rule = itemRule(item);
  if (!item || !rule?.use) return fail('Eşya bulunamadı ya da kullanılamaz.');
  if (!(typeof item.uses === 'number' && item.uses > 0)) return fail(`${item.name} tükenmiş.`);
  if (actor.alive === false || (actor.hp ?? 1) <= 0) return fail(`${actor.name} eşya kullanacak durumda değil.`);
  const targetId = use.targetId || actor.id;
  if (targetId !== actor.id && rule.target !== 'any') return fail(`${item.name} yalnızca kendine kullanılabilir.`);
  const target = state.players?.[targetId];
  if (!target || target.alive === false) return fail('Hedef bulunamadı.');
  if ((target.hp ?? 1) <= 0 && !rule.revive) return fail(`${item.name} can çekişen birini kurtaramaz.`);

  const u = rule.use;
  const notes = [];
  if (u.heal) {
    const maxHp = target.maxHp || 12;
    const before = target.hp ?? maxHp;
    const bonusHeal = hasPerk(actor, 'field_medic') ? 2 : 0;
    const totalHeal = u.heal + bonusHeal;
    target.hp = Math.min(maxHp, before + totalHeal);
    notes.push(`+${target.hp - before} HP${bonusHeal ? ' [Saha Sıhhiyecisi]' : ''} (${target.hp}/${maxHp})`);
    if (before <= 0 && target.hp > 0) {
      target.dyingTurns = 0;
      notes.push('ayağa kalktı');
    }
  }
  if (u.stress) {
    const before = target.stress ?? 0;
    addStress(target, u.stress);
    notes.push(`stres ${before} → ${target.stress}`);
  }
  if (Array.isArray(u.removeStatus) && u.removeStatus.length) {
    const keys = u.removeStatus.map((s) => s.toLocaleLowerCase('tr'));
    const effects = target.statusEffects || [];
    const removed = effects.filter((e) => keys.some((k) => String(e).toLocaleLowerCase('tr').includes(k)));
    if (removed.length) {
      target.statusEffects = effects.filter((e) => !removed.includes(e));
      notes.push(`${removed.join(', ')} giderildi`);
    }
  }
  if (Array.isArray(u.squadAdvantage) && u.squadAdvantage.length) {
    if (!Array.isArray(state.squadEffects)) state.squadEffects = [];
    for (const tag of u.squadAdvantage) {
      state.squadEffects.push({ tag, source: item.name, by: actor.name, turn: state.turnNumber || 0 });
    }
    notes.push(`ekip bu tur avantajlı: ${u.squadAdvantage.map((t) => ROLL_TAGS[t] || t).join(', ')}`);
  }

  item.uses -= 1;
  if (item.uses <= 0) actor.inventory = actor.inventory.filter((i) => i !== item);
  const who = target.id === actor.id ? '' : ` → ${target.name}`;
  const text = `🎒 ${actor.name}: ${item.name}${who} — ${notes.join(', ') || 'kullanıldı'}${item.uses > 0 ? ` (${item.uses} kaldı)` : ' (tükendi)'}`;
  return { ok: true, itemId: item.id, itemName: item.name, targetId: target.id, targetName: target.name, text };
}

// ================= CLOCKS (BLADES-STYLE PROGRESS / DANGER) =================
function normalizeClock(raw, prev) {
  const segments = Math.max(2, Math.min(12, Math.round(Number(raw.segments ?? prev?.segments) || 4)));
  const filledRaw = raw.filled ?? prev?.filled ?? 0;
  return {
    id: String(raw.id),
    label: String(raw.label ?? prev?.label ?? raw.id).slice(0, 60),
    kind: (raw.kind ?? prev?.kind) === 'progress' ? 'progress' : 'danger',
    segments,
    filled: Math.max(0, Math.min(segments, Math.round(Number(filledRaw) || 0))),
    desc: String(raw.desc ?? prev?.desc ?? '').slice(0, 240),
    completedTurn: prev?.completedTurn ?? null
  };
}

function markClockIfFull(state, clock) {
  if (clock.filled >= clock.segments && clock.completedTurn == null) {
    clock.completedTurn = state.turnNumber || 0;
    recordMoment(state, {
      kind: clock.kind === 'danger' ? 'clock_danger' : 'clock_goal',
      text: clock.kind === 'danger' ? `Tehlike sayacı doldu: ${clock.label}` : `Hedef tamamlandı: ${clock.label}`
    });
    pushSystemFeed(
      state,
      'SAYAÇ',
      clock.kind === 'danger' ? `🚨 SAYAÇ DOLDU: ${clock.label}!` : `✅ HEDEF TAMAMLANDI: ${clock.label}`
    );
  }
}

function tickClock(state, id, delta, cause = '') {
  const clock = (state.clocks || []).find((c) => c.id === id);
  if (!clock || !delta) return;
  const before = clock.filled;
  clock.filled = Math.max(0, Math.min(clock.segments, before + delta));
  if (clock.filled === before) return;
  if (clock.filled < clock.segments) clock.completedTurn = null;
  if (cause) {
    pushSystemFeed(state, 'SAYAÇ', `⏱️ ${clock.label}: ${clock.filled}/${clock.segments} — ${cause}`);
  }
  markClockIfFull(state, clock);
}

function applyClockPatch(state, patch) {
  if (!patch || typeof patch !== 'object') return;
  if (!Array.isArray(state.clocks)) state.clocks = [];
  if (Array.isArray(patch.add)) {
    for (const raw of patch.add) {
      if (!raw?.id) continue;
      const idx = state.clocks.findIndex((c) => c.id === raw.id);
      const clock = normalizeClock(raw, idx >= 0 ? state.clocks[idx] : null);
      if (idx >= 0) state.clocks[idx] = clock;
      else state.clocks.push(clock);
      markClockIfFull(state, clock);
    }
  }
  if (patch.tick && typeof patch.tick === 'object') {
    for (const [id, delta] of Object.entries(patch.tick)) tickClock(state, id, Math.round(Number(delta) || 0));
  }
  if (patch.set && typeof patch.set === 'object') {
    for (const [id, filled] of Object.entries(patch.set)) {
      const clock = state.clocks.find((c) => c.id === id);
      if (clock) tickClock(state, id, Math.round(Number(filled) || 0) - clock.filled);
    }
  }
  if (Array.isArray(patch.remove)) {
    state.clocks = state.clocks.filter((c) => !patch.remove.includes(c.id));
  }
}

// ================= ROSTER OWNERSHIP =================
// Once the campaign runs, a living character's mechanics (HP, stress, ammo, cover…) change only on the
// bridge: through GM patches, rolls and item use. The host browser sends its whole roster with every
// sync/turn/roll, and that copy can be a step behind (two players roll at once, the host hasn't seen the
// first result yet). So from the host we only take what the host really owns; the rest stays ours.
// Mirrors applyCharacterRules in docs/app.js: lobby, brand-new players and KIA slots are rebuilt by the host.
// A rebuilt character carries a new charId; a stale copy of a fallen one still has the old id and must
// not bring the dead back.
const HOST_OWNED_FIELDS = ['name', 'firstName', 'lastName', 'callsign', 'bio', 'motive', 'temperament', 'portrait', 'ready', 'draftAction', 'coverIntent', 'pendingUse', 'isHost', 'locked', 'afk'];

function mergeHostRoster(state, incoming) {
  const current = state.players || {};
  if (!state.phase || state.phase === 'lobby') return incoming;
  const merged = {};
  for (const [pid, hostCopy] of Object.entries(incoming)) {
    const ours = current[pid];
    const isRecruit = ours?.alive === false && hostCopy?.charId !== ours.charId;
    if (!ours || isRecruit || !hostCopy || typeof hostCopy !== 'object') {
      merged[pid] = hostCopy;
      continue;
    }
    const next = { ...ours };
    for (const key of HOST_OWNED_FIELDS) {
      if (Object.prototype.hasOwnProperty.call(hostCopy, key)) next[key] = hostCopy[key];
    }
    merged[pid] = next;
  }
  return merged;
}

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (err) {
    console.error(`[bridge] Failed reading ${filePath}:`, err.message);
    return fallback;
  }
}

function writeJsonAtomic(filePath, data) {
  const tmp = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

function appendLog(entry) {
  const line = JSON.stringify({ loggedAt: new Date().toISOString(), ...entry }) + '\n';
  fs.appendFileSync(SESSION_LOG_PATH, line, 'utf8');
}

function sseEvent(eventName, payload) {
  return `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
}

// Tarayıcıya giden durumdan GM'e özel defter tutma alanlarını çıkar. Host bu durumu her
// güncellemede P2P ile HER oyuncuya ayrı ayrı yollar; zayıf yükleme hattında her bayt önemli.
const BRIDGE_ONLY_FIELDS = ['writingMemory', 'gmBriefState'];
function browserState(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return state;
  if (!BRIDGE_ONLY_FIELDS.some((k) => Object.hasOwn(state, k))) return state;
  const out = { ...state };
  for (const k of BRIDGE_ONLY_FIELDS) delete out[k];
  return out;
}
function browserPayload(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data) || !data.state || typeof data.state !== 'object') return data;
  return { ...data, state: browserState(data.state) };
}

function broadcastSSE(eventName, payload) {
  const chunk = sseEvent(eventName, browserPayload(payload));
  for (const res of sseClients) {
    try {
      res.write(chunk);
    } catch {
      sseClients.delete(res);
    }
  }
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 5 * 1024 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function getAllowedOrigin(req) {
  const origin = req?.headers?.origin;
  if (!origin) return null;
  return ALLOWED_CORS_ORIGINS.has(origin) ? origin : null;
}

function isOriginAllowed(req) {
  const origin = req?.headers?.origin;
  if (!origin) return true;
  return ALLOWED_CORS_ORIGINS.has(origin);
}

function corsHeaders(req) {
  const headers = {
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Host-Token',
    'Access-Control-Allow-Private-Network': 'true'
  };
  const allowed = getAllowedOrigin(req);
  if (allowed) headers['Access-Control-Allow-Origin'] = allowed;
  return headers;
}

function isAuthorizedHost(req, url) {
  const supplied = String(req?.headers?.['x-host-token'] || url?.searchParams?.get('token') || '').trim();
  if (!supplied || supplied.length !== HOST_TOKEN.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(supplied, 'utf8'), Buffer.from(HOST_TOKEN, 'utf8'));
  } catch {
    return false;
  }
}

function sendJson(res, status, data, req = res?._req) {
  const operation = req?.diagnosticOperation;
  if (operation && (operation !== 'sync_players' || status >= 400)) {
    recordBridgeDiagnostic('api_response', data?.state ?? req.diagnosticState, {
      operation, status, submissionId: req.diagnosticSubmissionId
    });
  }
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...corsHeaders(req)
  });
  res.end(JSON.stringify(browserPayload(data)));
}

function serveStaticFile(res, baseDir, relPath, req = res?._req) {
  const safePath = path.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, '');
  const fullPath = path.resolve(baseDir, safePath);
  if (!fullPath.startsWith(baseDir)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  if (!fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }
  const ext = path.extname(fullPath).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  const stat = fs.statSync(fullPath);
  res.writeHead(200, {
    'Content-Type': mime,
    'Content-Length': stat.size,
    'Cache-Control': ext === '.html' || ext === '.js' || ext === '.css' ? 'no-cache' : 'public, max-age=3600',
    ...corsHeaders(req)
  });
  fs.createReadStream(fullPath).pipe(res);
}

function applyOutboxReply(reply, fileName, state) {
  const whispersMap = readJsonSafe(WHISPERS_PATH, {});
  const now = new Date().toISOString();
  const prevSceneTitle = state.scene?.title;

  const planKeys = ['plan', 'gmPlan', 'writingPlan', 'draft', 'checklist'].filter((k) => Object.hasOwn(reply, k));
  if (reply.needBrief === true) {
    state.gmBriefState = { ...(state.gmBriefState || {}), requested: true };
  }
  if (planKeys.length) {
    bumpStat(state, 'planField');
    noteGm('bilgi', `Cevaptaki ${planKeys.join(', ')} alanı yok sayıldı. Planı outbox'a hiç yazma; yalnızca düşünme adımında tut.`);
  }

  if (typeof reply.turnNumber === 'number') {
    state.turnNumber = reply.turnNumber;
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
    // A new location must not silently inherit the previous scene's cover
    if (newScene && !hasCover) {
      delete state.scene.coverAvailable;
      delete state.scene.coverNote;
      noteGm('uyarı', `Yeni sahne "${sp.title}" için scenePatch.coverAvailable yazılmadı; "half" (yarım siper) varsayıldı. Sahnede siper yoksa "none", sağlam siper varsa "full" yaz.`);
    }
    if (hasCover && sp.coverAvailable !== 'none' && !validCover(sp.coverAvailable)) {
      noteGm('uyarı', `scenePatch.coverAvailable "${sp.coverAvailable}" geçersiz (none | half | full olmalı); "half" varsayıldı.`);
    }
  }

  const addedFeedEntries = [];
  if (!Array.isArray(state.feed)) state.feed = [];
  if (Array.isArray(reply.feedEntries)) {
    for (const item of reply.feedEntries) {
      const entry = {
        id: item.id || `gm_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        turn: state.turnNumber,
        timestamp: item.timestamp || now,
        type: item.type || 'narration',
        speaker: item.speaker || 'GM',
        portrait: item.portrait || null,
        text: item.text || ''
      };
      state.feed.push(entry);
      addedFeedEntries.push(entry);
    }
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
        if (beforeHp > 0 && p.hp === 0 && typeof patch.dyingTurns !== 'number' && p.alive !== false) {
          p.dyingTurns = bleedOutTurnsOf(p);
        }
      }
      if (typeof patch.hp === 'number') {
        const beforeHp = p.hp ?? (p.maxHp || 12);
        p.hp = Math.max(0, Math.min(p.maxHp || 12, patch.hp));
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
  if (Array.isArray(reply.pendingRolls)) {
    state.pendingRolls = [];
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
      if (!VALID_STATS.includes(r.stat)) {
        noteGm('uyarı', `${label}: stat "${r.stat}" geçersiz (${VALID_STATS.join(', ')}); stat bonusu 0 sayılacak.`);
      }
      if (!r.contested && !(Number(r.dc) > 0)) {
        noteGm('uyarı', `${label}: "dc" (zorluk) yazılmadı; 13 varsayıldı.`);
      }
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

      state.pendingRolls.push({
        id: r.id || `roll_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
        playerId: r.playerId,
        playerName: r.playerName || target.name || r.playerId,
        stat: r.stat || 'aim',
        statLabel: r.statLabel || String(r.stat || 'STAT').toUpperCase(),
        dc: r.contested ? 0 : Number(r.dc || 13),
        contested: Boolean(r.contested),
        reason: r.reason || 'Kritik kontrol',
        clockOnFail: typeof r.clockOnFail === 'string' ? r.clockOnFail : null,
        clockOnSuccess: typeof r.clockOnSuccess === 'string' ? r.clockOnSuccess : null,
        clockTicks: Math.max(1, Math.min(4, Math.round(Number(r.clockTicks) || 1))),
        defense: Boolean(r.defense),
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
  }

  // Clocks
  applyClockPatch(state, reply.clockPatch);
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
  if (breakingAdded > 0) {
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
  }

  // Global World Map patch
  if (reply.worldMapPatch) {
    if (!state.worldMap) state.worldMap = { sectors: [], links: [] };
    if (Array.isArray(reply.worldMapPatch.sectors)) {
      state.worldMap.sectors = reply.worldMapPatch.sectors;
    }
    if (Array.isArray(reply.worldMapPatch.links)) {
      state.worldMap.links = reply.worldMapPatch.links;
    }
    if (Array.isArray(reply.worldMapPatch.sectorUpdates)) {
      for (const upd of reply.worldMapPatch.sectorUpdates) {
        const existing = (state.worldMap.sectors || []).find((s) => s.id === upd.id);
        if (existing) Object.assign(existing, upd);
        else state.worldMap.sectors.push(upd);
      }
    }
  }

  // Codex additions (incremental NPC dossier merging — preserves discovered facts & redacted slots)
  if (reply.codexAdd) {
    if (!state.codex) state.codex = { npcs: [], intel: [] };
    if (!Array.isArray(state.codex.npcs)) state.codex.npcs = [];
    if (!Array.isArray(state.codex.intel)) state.codex.intel = [];
    const unlockedNpcNames = [];
    let totalNewFacts = 0;

    if (Array.isArray(reply.codexAdd.npcs)) {
      for (const rawNpc of reply.codexAdd.npcs) {
        if (!rawNpc || typeof rawNpc !== 'object' || !rawNpc.id) continue;
        const idx = state.codex.npcs.findIndex((n) => n.id === rawNpc.id);
        const existing = idx >= 0 ? state.codex.npcs[idx] : null;
        const { factsAdd, facts: incomingFacts, unknownSlots: rawSlots, ...rest } = rawNpc;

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

        const mergedNpc = {
          ...(existing || {}),
          ...rest
        };
        if (mergedFacts.length > 0) mergedNpc.facts = mergedFacts;
        if (typeof unknownSlots === 'number') mergedNpc.unknownSlots = unknownSlots;

        if (idx >= 0) state.codex.npcs[idx] = mergedNpc;
        else state.codex.npcs.push(mergedNpc);

        if (!existing || newForThisNpc > 0) {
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

  // Combat Initiative tracker (bridge-rolled 1d20 + AGI with automatic tiebreakers)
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
      if (cp) {
        if (Array.isArray(cp.enemies)) {
          enemies = cp.enemies.filter((e) => e && e.name).map((e, i) => ({
            id: String(e.id || `enemy_${i + 1}`),
            name: String(e.name).slice(0, 48),
            agi: Number(e.agi) || 0,
            alive: e.alive !== false
          }));
        }
        if (Array.isArray(cp.enemiesAdd)) {
          for (const e of cp.enemiesAdd) {
            if (!e || !e.name) continue;
            const eid = String(e.id || `enemy_${enemies.length + 1}`);
            const idx = enemies.findIndex((x) => x.id === eid);
            const clean = { id: eid, name: String(e.name).slice(0, 48), agi: Number(e.agi) || 0, alive: e.alive !== false };
            if (idx >= 0) enemies[idx] = clean;
            else enemies.push(clean);
          }
        }
        if (Array.isArray(cp.enemiesRemove)) {
          const rm = new Set(cp.enemiesRemove.map(String));
          enemies = enemies.filter((e) => !rm.has(e.id));
        }
      }
      const rerollEachRound = cp && typeof cp.rerollEachRound === 'boolean'
        ? cp.rerollEachRound
        : (state.combat?.rerollEachRound ?? true);
      const shouldRoll = startingCombat
        || Boolean(cp?.reroll)
        || (rerollEachRound && state.phase === 'playing' && (!cp || cp.reroll !== false));

      const round = startingCombat ? 1 : (shouldRoll ? (state.combat?.round || 1) + 1 : (state.combat?.round || 1));
      const order = shouldRoll
        ? rollCombatInitiative(state, enemies)
        : (state.combat?.order || rollCombatInitiative(state, enemies));

      state.combat = {
        active: true,
        round,
        rerollEachRound,
        enemies,
        order
      };

      if (shouldRoll && order.length > 0) {
        const line = order.map((a, i) => {
          const tb = a.tiebreaks?.length ? ` [TB:${a.tiebreaks.join('/')}]` : '';
          const icon = a.side === 'enemy' ? '🔴' : '🟢';
          return `${i + 1}. ${icon} ${a.name} (${a.total}${tb})`;
        }).join(' → ');
        pushSystemFeed(state, `İNİSİYATİF · RAUNT #${round}`, `⚡ ${line}`);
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

  // Görsel Ajanı işleri: GM görseli kendisi üretmez, kuyruğa ısmarlar
  if (reply.mediaRequests != null) {
    const { jobs, problems } = normalizeMediaRequests(reply.mediaRequests, state);
    for (const msg of problems) noteGm('uyarı', msg);
    writeJobs(MEDIA_JOBS_DIR, jobs);
    for (const job of jobs) {
      if (job.kind === 'scene' && state.scene) state.scene.mediaPending = job.id;
      if (job.kind === 'battlemap' && state.tacticalMap) state.tacticalMap.backdropPending = job.id;
    }
  }

  const request = state.pendingGmRequest;
  // Writing review: style notes for the GM's next packet + spotlight/opening memory
  const requestPacket = request?.inboxFile ? readJsonSafe(path.join(INBOX_DIR, request.inboxFile), null) : null;
  for (const note of reviewReply(state, reply, addedFeedEntries, {
    actions: Array.isArray(requestPacket?.actions) ? requestPacket.actions : [],
    eventType: requestPacket?.eventType
  })) noteGm(note.level, note.text);
  if (typeof request?.queuedAt === 'number') {
    recordTiming(state, {
      ms: Date.now() - request.queuedAt,
      eventType: requestPacket?.eventType,
      media: Array.isArray(reply.mediaRequests) && reply.mediaRequests.length > 0,
      rejected: Boolean(requestPacket?.rejectedReply)
    });
  }
  delete state.pendingGmRequest;
  writeJsonAtomic(PUBLIC_STATE_PATH, state);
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
  } catch (err) {
    console.warn('[story] Hikâye kitabına yazılamadı:', err.message);
  }
  appendLog({ kind: 'gm_reply', fileName, turnNumber: state.turnNumber, reply });

  recordBridgeDiagnostic('gm_reply_applied', state, { submissionId: request.submissionId });
  archiveInboxPacket(request.inboxFile);

  broadcastSSE('state_update', { state, whispersByPlayer: whispersMap, dispatchedWhispers });
  console.log(`[bridge] Applied GM reply (${fileName}) -> Turn #${state.turnNumber} (${state.phase})`);

  // Non-blocking Gemini TTS narration (text appears immediately; BG3 narrator audio streams ~2-4s later)
  const speakable = addedFeedEntries.filter((e) =>
    (e.type === 'narration' || e.type === 'npc' || e.type === 'broadcast') && e.text?.trim()
  );
  if (speakable.length > 0 && reply.tts !== false && getTtsConfig().enabled) {
    const anchorId = speakable[0].id;
    const stem = `tts_t${String(state.turnNumber || 0).padStart(3, '0')}_${Date.now()}`;
    synthesizeTurnAudio(speakable, MEDIA_DIR, stem)
      .then((res) => {
        if (!res) return;
        const freshState = readJsonSafe(PUBLIC_STATE_PATH, null);
        if (!freshState || freshState.gmSessionId !== state.gmSessionId || !Array.isArray(freshState.feed)) return;
        const target = freshState.feed.find((e) => e.id === anchorId);
        if (!target) return;
        target.audioUrl = res.url;
        target.audioFilter = res.filter;
        writeJsonAtomic(PUBLIC_STATE_PATH, freshState);
        broadcastSSE('state_update', {
          state: freshState,
          whispersByPlayer: readJsonSafe(WHISPERS_PATH, {}),
          audioReady: { entryId: anchorId, url: res.url, filter: res.filter }
        });
        console.log(`[tts] Ready (${res.model}, ${Math.round(res.bytes / 1024)} KB) -> ${res.url}`);
      })
      .catch((err) => {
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

// Brief + notes go first: wait-for-turn prints this packet to the GM agent every turn
function buildInboxPacket(state, { eventType, actions = [], resolvedRolls = [], habits = [], callbacks = [], tempo = null, recap = null, prepTurn = false, voices = [], balance = null, extra = {} }) {
  const { mode: briefMode, protocolChanges } = takeBriefMode(state, eventType);
  const prep = prepTurn ? prepHint(state, prepStatus(), { tempo, briefFull: briefMode === 'full' }) : null;
  return {
    protocolVersion: CURRENT_VERSION,
    gmNotes: takeGmNotes(),
    briefMode,
    protocolChanges,
    gmBrief: briefMode === 'full' ? GM_BRIEF : GM_BRIEF_SHORT(),
    eventType,
    ...extra,
    turnNumber: state.turnNumber || 0,
    submittedAt: new Date().toISOString(),
    actions,
    resolvedRolls,
    clocks: state.clocks || [],
    combat: state.combat || null,
    tacticalMap: state.tacticalMap || null,
    coverAvailable: sceneCoverMax(state),
    squadEffects: state.squadEffects || [],
    mediaJobs: pendingSummary(MEDIA_JOBS_DIR),
    writingAid: compactWritingAid(buildWritingAid(state, { habits, callbacks, tempo, recap, prep, voices, balance })),
    rosterSnapshot: Object.values(state.players || {}).map((p) => ({
      id: p.id,
      name: p.name,
      age: p.age,
      generation: p.generation,
      archetype: p.archetype,
      hp: p.hp,
      maxHp: p.maxHp,
      bleedOutTurns: bleedOutTurnsOf(p),
      stress: p.stress,
      maxStress: maxStressOf(p),
      stressTier: stressTier(p.stress, p),
      cover: p.cover,
      coverIntent: validCover(p.coverIntent),
      afk: Boolean(p.afk),
      stats: p.stats,
      perks: p.perks || [],
      statusEffects: p.statusEffects || [],
      inventory: p.inventory || [],
      temperament: p.temperament || '',
      motive: p.motive || '',
      // Biyografi uzun ve değişmez: yalnız tam özetli paketlerde gönderilir
      ...(briefMode === 'full' ? { bio: p.bio || '' } : {}),
      loadout: loadoutOf(p)
    }))
  };
}

function inboxFileName(state, suffix = '') {
  return `turn_${Date.now()}_${String(state.turnNumber || 0).padStart(3, '0')}${suffix}.json`;
}

function writeInboxPacket(state, inboxPacket, inboxFile = inboxFileName(state)) {
  writeJsonAtomic(path.join(INBOX_DIR, inboxFile), inboxPacket);
  appendLog({ kind: 'player_inbox', fileName: inboxFile, packet: inboxPacket });
  return inboxFile;
}

function archiveInboxPacket(inboxFile) {
  if (!inboxFile) return;
  try { fs.renameSync(path.join(INBOX_DIR, inboxFile), path.join(PROCESSED_DIR, inboxFile)); } catch { /* already archived */ }
}

function publishStagedTurn(state) {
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
      writeInboxPacket(current, staged.packet, staged.inboxFile);
      recordBridgeDiagnostic('turn_queued', current, { submissionId: staged.id });
    }
  }
  fs.unlinkSync(STAGED_TURN_PATH);
}

function queueInboxPacket(state, opts, submissionId) {
  const previous = state.pendingGmRequest;
  const sessionId = state.gmSessionId ??= crypto.randomUUID();
  const requestId = crypto.randomUUID();
  const inboxFile = inboxFileName(state, `_${requestId}`);
  const inboxPacket = { ...buildInboxPacket(state, opts), sessionId, requestId };
  state.pendingGmRequest = { requestId, inboxFile, submissionId, queuedAt: Date.now() };
  // Publish after committing the state so the GM only sees a request the bridge can accept.
  writeJsonAtomic(STAGED_TURN_PATH, { id: submissionId, epoch: state.turnSubmissionEpoch ?? null, inboxFile, packet: inboxPacket });
  if (submissionId) {
    state.turnSubmissions = { ...state.turnSubmissions, [submissionId]: inboxFile };
  }
  writeJsonAtomic(PUBLIC_STATE_PATH, state);
  publishStagedTurn(state);
  archiveInboxPacket(previous?.inboxFile);
  return { inboxFile, inboxPacket };
}

function migrateLegacyInbox() {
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
function archiveOutboxReply(file, label = '') {
  fs.renameSync(path.join(OUTBOX_DIR, file), path.join(PROCESSED_DIR, `${Date.now()}_${label}${file}`));
}

function rejectOutboxReply(file, err, state) {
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
    const packet = { ...original, gmNotes: takeGmNotes(), rejectedReply: file, reissuedAt: new Date().toISOString() };
    writeInboxPacket(state, packet, request.inboxFile);
  }
  appendLog({ kind: 'gm_reply_rejected', fileName: file, error: err.message });
  console.error(`[bridge] Rejected GM reply ${file}: ${err.message} — turn re-issued to the GM`);
}

function pollOutbox() {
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

// ================= SESSION SNAPSHOTS (SAVE / LOAD / RESET) =================
// Snapshots live strictly in campaign/saves/ (git-ignored & 404-blocked to browser static serving).
// Only safe public metadata is ever returned to the Host UI; gm_secret/ & whispers stay bridge-local.
function copyDirSafe(src, dst) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDirSafe(s, d);
    else fs.copyFileSync(s, d);
  }
}

function clearJsonDir(dir) {
  if (!fs.existsSync(dir)) return;
  for (const f of fs.readdirSync(dir).filter((name) => name.endsWith('.json'))) {
    try { fs.unlinkSync(path.join(dir, f)); } catch { /* ignore */ }
  }
}

function createFreshTurn0State(prevState = null) {
  return {
    campaignTitle: 'YENİ DÜZEN: İŞGALİN 20. YILI',
    turnNumber: 0,
    phase: 'lobby',
    sector: {
      name: 'Sektör 04 — Eski Sanayi Çevre Yolu',
      region: 'Kuzeybatı Megapolis Çeperi',
      threatLevel: 2,
      threatLabel: 'GÖZETİM ALTINDA',
      timeOfDay: 'Akşamüstü · Şiddetli Yağmur',
      ambientMood: 'rain_dystopia'
    },
    scene: {
      title: 'Toplanma Noktası — Direniş Konvoyu Beklemede',
      subtitle: 'İşgalin 20. Yılı · Sektör 04 Sınırı',
      mediaType: 'video',
      mediaUrl: 'assets/scene_opening_convoy.mp4?v=3.3',
      atmosphere: 'rain',
      coverAvailable: 'half',
      coverNote: 'Yarım: paslı nakliye minibüsü ve beton dubalar',
      summary: 'Tüm oyuncular karakterlerini oluşturup kilitlediğinde paslı nakliye minibüsü hareket edecek ve işgal altındaki sokaklardan yeraltı direniş HQ\'suna yolculuk başlayacak.'
    },
    players: {},
    pendingRolls: [],
    clocks: [],
    combat: null,
    squadEffects: [],
    memorial: [],
    recap: null,
    feed: [
      {
        id: 'init_1',
        turn: 0,
        timestamp: '2046-11-30T19:40:00Z',
        type: 'broadcast',
        speaker: 'CHAIRMAN HENRIK SOLBERG (YAYIN)',
        portrait: 'assets/npc_chairman_solberg.jpg',
        text: '"Yirmi yıl önce harabeler içindeydik. Bugün düzenimiz, güvencemiz ve yıldızlara uzanan bir geleceğimiz var. Asayiş devriyelerine yardımcı olun; karanlıkta saklanan eski dünya kalıntılarına değil, yarının ışığına inanın."'
      },
      {
        id: 'init_2',
        turn: 0,
        timestamp: '2046-11-30T19:41:00Z',
        type: 'system',
        speaker: 'DİRENİŞ TERMİNALİ',
        text: 'Şifreli kanal açıldı. Karakterinizi oluşturup kilitleyin; tüm ekip hazır olduğunda Sektör 04\'ten HQ\'ya intikal başlayacak.'
      }
    ],
    map: prevState?.map || {
      title: 'Sektör 04 — Transit Güzergâhı',
      nodes: [
        { id: 'depot', label: 'Terk Edilmiş Hangar', x: 14, y: 74, status: 'visited', type: 'safe', desc: 'Direniş sürücüsüyle buluşup kamyonete bindiğiniz eski sanayi deposu.' },
        { id: 'avenue', label: '3. Bulvar Kontrol Noktası', x: 44, y: 54, status: 'current', type: 'danger', desc: 'Asayiş barikatları, projektörlü dronlar ve yağmur altında biriken öfkeli kalabalık.' },
        { id: 'viaduct', label: 'Kuzey Viyadüğü', x: 68, y: 38, status: 'unknown', type: 'unknown', desc: 'Henüz keşfedilmedi.' },
        { id: 'hq_metro', label: 'Eski Metro Deposu (HQ)', x: 86, y: 22, status: 'rumor', type: 'objective', desc: 'Sektör 04 direniş hücresinin gizli yeraltı karargâhı.' }
      ],
      edges: [
        { from: 'depot', to: 'avenue' },
        { from: 'avenue', to: 'viaduct' },
        { from: 'viaduct', to: 'hq_metro' }
      ]
    },
    tacticalMap: defaultOpeningTacticalMap(),
    worldMap: prevState?.worldMap || undefined,
    codex: {
      npcs: [
        {
          id: 'solberg',
          name: 'Chairman Henrik Solberg',
          role: 'Atanmış İnsan Yönetimi Başkanı',
          status: 'active',
          portrait: 'assets/npc_chairman_solberg.jpg',
          broadcastVideo: 'assets/broadcast_solberg.mp4?v=3.1',
          notes: 'Eski dünyada gözden düşmüş 64 yaşındaki politikacı. Uzaylıların kuklası olarak yeniden zirveye çıktı.',
          facts: [
            {
              id: 'solberg_pub_1',
              label: 'Eski Dünya Kariyeri',
              text: 'İşgalden önce yolsuzluk skandallarıyla siyasi hayatı bitmiş eski bir bakan ve diplomat olarak tanınıyordu.',
              public: true,
              turn: 0
            },
            {
              id: 'solberg_pub_2',
              label: 'İşgalin Yüzü',
              text: 'Yirmi yıldır Merkez Kule\'den yapılan zorunlu yayınların yüzü; insan Asayiş idaresini ve sektör kotalarını yönetiyor.',
              public: true,
              turn: 0
            }
          ],
          unknownSlots: 4
        }
      ],
      intel: []
    }
  };
}

function createSnapshot(rawLabel = '', { auto = false } = {}) {
  const state = readJsonSafe(PUBLIC_STATE_PATH, {});
  const whispers = readJsonSafe(WHISPERS_PATH, {});
  const now = new Date();
  const stamp = now.toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
  const rand = crypto.randomBytes(2).toString('hex');
  const id = `${auto ? 'auto' : 'save'}_${stamp}_${rand}`;
  const cleanLabel = String(rawLabel || '').trim().slice(0, 80) ||
    (auto ? `Otomatik Yedek (Tur #${state.turnNumber || 0})` : `Oturum Kaydı (Tur #${state.turnNumber || 0})`);

  const saveDir = path.join(SAVES_DIR, id);
  fs.mkdirSync(saveDir, { recursive: true });
  writeJsonAtomic(path.join(saveDir, 'public_state.json'), state);
  writeJsonAtomic(path.join(saveDir, 'whispers.json'), whispers);
  copyDirSafe(GM_SECRET_DIR, path.join(saveDir, 'gm_secret'));
  if (fs.existsSync(STORY_PATH)) fs.copyFileSync(STORY_PATH, path.join(saveDir, 'story.jsonl'));

  const meta = {
    id,
    label: cleanLabel,
    auto: Boolean(auto),
    createdAt: now.toISOString(),
    turnNumber: Number(state.turnNumber) || 0,
    phase: state.phase || 'lobby',
    sectorName: state.sector?.name || 'Sektör 04',
    playerCount: Object.keys(state.players || {}).length,
    playerNames: Object.values(state.players || {}).map((p) => p.name).filter(Boolean).slice(0, 8)
  };
  writeJsonAtomic(path.join(saveDir, 'meta.json'), meta);
  return meta;
}

function listSnapshots() {
  if (!fs.existsSync(SAVES_DIR)) return [];
  const items = [];
  for (const entry of fs.readdirSync(SAVES_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const meta = readJsonSafe(path.join(SAVES_DIR, entry.name, 'meta.json'), null);
    if (meta && meta.id) items.push(meta);
  }
  items.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  return items;
}

function loadSnapshot(id) {
  if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{4,64}$/.test(id)) {
    throw new Error('Geçersiz kayıt kimliği.');
  }
  const saveDir = path.join(SAVES_DIR, id);
  const savedStatePath = path.join(saveDir, 'public_state.json');
  if (!fs.existsSync(savedStatePath)) {
    throw new Error('Kayıt bulunamadı.');
  }
  // Always take a safety auto-backup before overwriting an active session
  const cur = readJsonSafe(PUBLIC_STATE_PATH, {});
  if ((cur.turnNumber || 0) > 0 || Object.keys(cur.players || {}).length > 0) {
    createSnapshot(`Yükleme Öncesi Yedek (Tur #${cur.turnNumber || 0})`, { auto: true });
  }

  const restoredState = readJsonSafe(savedStatePath, {});
  const restoredWhispers = readJsonSafe(path.join(saveDir, 'whispers.json'), {});
  restoredState.turnSubmissionEpoch = crypto.randomUUID();
  delete restoredState.gmSessionId;
  delete restoredState.pendingGmRequest;
  // Never leave a restored session deadlocked in gm_thinking after clearing stale inbox files
  if (restoredState.phase === 'gm_thinking') {
    const hasUnresolvedRolls = Array.isArray(restoredState.pendingRolls)
      && restoredState.pendingRolls.some((r) => !r.resolved);
    if (hasUnresolvedRolls) {
      restoredState.phase = 'awaiting_roll';
    } else {
      restoredState.phase = 'playing';
      for (const p of Object.values(restoredState.players || {})) {
        if (p && typeof p === 'object') p.ready = false;
      }
      pushSystemFeed(restoredState, 'OTURUM YÜKLENDİ', '↺ Yedek GM bekleme anından yüklendi; hamlelerinizi gözden geçirip tekrar kilitleyebilirsiniz.');
    }
  }
  writeJsonAtomic(PUBLIC_STATE_PATH, restoredState);
  writeJsonAtomic(WHISPERS_PATH, restoredWhispers);

  const savedSecretDir = path.join(saveDir, 'gm_secret');
  if (fs.existsSync(savedSecretDir)) {
    copyDirSafe(savedSecretDir, GM_SECRET_DIR);
  }
  // Hikâye kitabı yedekle birlikte döner (eski yedeklerde yoksa mevcut kitaba dokunulmaz)
  const savedStory = path.join(saveDir, 'story.jsonl');
  if (fs.existsSync(savedStory)) fs.copyFileSync(savedStory, STORY_PATH);
  clearJsonDir(INBOX_DIR);
  clearJsonDir(OUTBOX_DIR);
  gmNotes = [];
  writeJsonAtomic(GM_NOTES_PATH, gmNotes);

  broadcastSSE('state_update', { state: restoredState, whispersByPlayer: restoredWhispers });
  console.log(`[bridge] Restored snapshot "${id}" -> Turn #${restoredState.turnNumber || 0}`);
  return restoredState;
}

function resetCampaignToTurn0() {
  const cur = readJsonSafe(PUBLIC_STATE_PATH, {});
  let backup = null;
  if ((cur.turnNumber || 0) > 0 || Object.keys(cur.players || {}).length > 0) {
    backup = createSnapshot(`Sıfırlama Öncesi Yedek (Tur #${cur.turnNumber || 0})`, { auto: true });
  }
  const fresh = createFreshTurn0State(cur);
  fresh.turnSubmissionEpoch = crypto.randomUUID();
  writeJsonAtomic(PUBLIC_STATE_PATH, fresh);
  // Yeni kampanya yeni kitapla başlar; eskisi hem yedekte hem arşivde kalır
  if (fs.existsSync(STORY_PATH)) {
    try { fs.renameSync(STORY_PATH, path.join(LOGS_DIR, `story_archived_${Date.now()}.jsonl`)); } catch { /* yok */ }
  }
  writeJsonAtomic(WHISPERS_PATH, {});
  clearJsonDir(INBOX_DIR);
  clearJsonDir(OUTBOX_DIR);
  gmNotes = [];
  writeJsonAtomic(GM_NOTES_PATH, gmNotes);

  broadcastSSE('state_update', { state: fresh, whispersByPlayer: {} });
  console.log('[bridge] Campaign reset cleanly to Turn #0 (lobby).');
  return { state: fresh, backup };
}

migrateLegacyInbox();
setInterval(pollOutbox, 250);

// Görsel Ajanı teslimatları: hazır görseli yerleştir, başarısız/zaman aşımı işleri GM'e bildir
function pollMediaJobs() {
  try {
    const jobs = listJobs(MEDIA_JOBS_DIR);
    if (!jobs.length) return;
    const now = Date.now();
    let state = null;
    let changed = false;
    for (const job of jobs) {
      const timedOut = !job.result && now - Date.parse(job.createdAt) > JOB_TIMEOUT_MS;
      if (!job.result && !timedOut) continue;
      state ??= readJsonSafe(PUBLIC_STATE_PATH, {});
      if (job.sessionId && job.sessionId !== state.gmSessionId) {
        archiveJob(MEDIA_JOBS_DIR, job.id, 'stale_');
        continue;
      }
      changed = true;
      if (timedOut) {
        clearMediaPending(state, job.id);
        noteGm('uyarı', `Görsel işi ${job.id} ${Math.round(JOB_TIMEOUT_MS / 60000)} dakikada teslim edilmedi ve iptal edildi. Görsel Ajanı çalışıyor mu?`);
        archiveJob(MEDIA_JOBS_DIR, job.id, 'timeout_');
        continue;
      }
      if (job.result.status === 'done') {
        const file = resolveMediaFile(MEDIA_DIR, job.result.url);
        if (file) {
          noteGm('bilgi', applyMediaResult(state, job, file.url).note);
          archiveJob(MEDIA_JOBS_DIR, job.id);
          console.log(`[media] ${job.id} -> ${file.url}`);
          continue;
        }
        noteGm('uyarı', `Görsel işi ${job.id} teslim edildi ama dosya (${job.result.url}) campaign/media/ içinde yok.`);
      } else {
        noteGm('uyarı', `Görsel Ajanı ${job.id} işini üretemedi: ${job.result.reason || 'sebep yok'}.`);
      }
      clearMediaPending(state, job.id);
      archiveJob(MEDIA_JOBS_DIR, job.id, 'failed_');
    }
    if (changed && state) {
      writeJsonAtomic(PUBLIC_STATE_PATH, state);
      broadcastSSE('state_update', { state, whispersByPlayer: readJsonSafe(WHISPERS_PATH, {}) });
    }
  } catch (err) {
    console.error('[media] Job poll error:', err.message);
  }
}
setInterval(pollMediaJobs, 700);
setInterval(() => broadcastSSE('ping', { ts: Date.now() }), 20000);

const server = http.createServer(async (req, res) => {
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
    if (state.phase !== 'playing') {
      const why = state.phase === 'lobby' ? 'Kampanya henüz başlamadı.' : 'Önce bekleyen tur/zar bitsin (GM cevap verince tekrar dene).';
      return sendJson(res, 409, { ok: false, error: why }, req);
    }
    const dateLabel = new Date().toLocaleDateString('tr-TR', { day: '2-digit', month: 'long', year: 'numeric' });
    const save = createSnapshot(`Oturum sonu — ${dateLabel} · Tur #${state.turnNumber || 0}`);
    const report = writingReport(state);
    pushSystemFeed(state, 'OTURUM SONU', '🏁 Oturum kapanıyor: GM son sahneyi ve "Önceki Bölümde" özetini yazıyor.');
    state.phase = 'gm_thinking';
    const { inboxFile } = queueInboxPacket(state, {
      eventType: 'session_end',
      actions: [],
      extra: {
        sessionEnd: {
          savedAs: save.label,
          beats: sessionBeats(state),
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
      return sendJson(res, 200, { ok: true, state, saves: listSnapshots() }, req);
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message }, req);
    }
  }
  if (req.method === 'POST' && pathname === '/api/saves/reset') {
    if (!requireHostAuth()) return;
    try {
      const { state, backup } = resetCampaignToTurn0();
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
      if (body.players && typeof body.players === 'object') {
        state.players = mergeHostRoster(state, body.players);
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
        return sendJson(res, 400, { ok: false, error: fit.reason, state });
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

      pushSystemFeed(state, 'EKİP PAYLAŞIMI', `🤝 ${fromP.name} → ${toP.name}: ${item.name}`);
      writeJsonAtomic(PUBLIC_STATE_PATH, state);
      appendLog({ kind: 'transfer_item', fromPlayerId, toPlayerId, itemId: item.id, itemName: item.name });
      broadcastSSE('state_update', { state, whispersByPlayer: readJsonSafe(WHISPERS_PATH, {}) });
      return sendJson(res, 200, { ok: true, state, itemName: item.name });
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

      const STAT_LABELS = { aim: 'NİŞAN', agi: 'ÇEVİKLİK', end: 'DAYANIKLILIK', int: 'ZEKÂ', wil: 'İRADE' };
      const gainedNotes = [];

      if (promo.statPoints > 0) {
        if (!VALID_STATS.includes(stat)) {
          return sendJson(res, 400, { ok: false, error: 'Geçerli bir stat seç.' });
        }
        const cur = Number(player.stats?.[stat] ?? 0);
        if (cur >= 4) {
          return sendJson(res, 400, { ok: false, error: `${STAT_LABELS[stat]} zaten +4 sınırında.` });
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

      // Apply stat gain
      if (promo.statPoints > 0) {
        if (!player.stats) player.stats = {};
        const nextVal = Math.min(4, Number(player.stats[stat] ?? 0) + promo.statPoints);
        player.stats[stat] = nextVal;
        if (stat === 'end') {
          player.maxHp = (player.maxHp || 12) + promo.statPoints;
          player.hp = Math.min(player.maxHp, (player.hp ?? player.maxHp) + promo.statPoints);
        }
        gainedNotes.push(`${STAT_LABELS[stat]} +${promo.statPoints} (${nextVal >= 0 ? '+' : ''}${nextVal})`);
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

      if (body.players && typeof body.players === 'object') {
        state.players = mergeHostRoster(state, body.players);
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
        const perkBonus = (!isBreaking && targetRoll.stat === 'wil' && hasPerk(player, 'iron_nerves')) ? 1 : 0;
        const bonus = (Number(player?.stats?.[targetRoll.stat]) || 0) + perkBonus;
        // The Breaking roll itself ignores stress; every other roll pays the stress penalty
        const penalty = isBreaking ? 0 : stressPenalty(player?.stress, targetRoll.stat, player);
        // Cover: +2/+4 on GM-flagged defense rolls, −2 on NİŞAN rolls from full cover (ignored by Sharpshooter)
        const coverMod = coverRollMod(player?.cover, targetRoll, player);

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
        const total = outOfAmmo ? null : natural + bonus + penalty + coverMod;
        const success = outOfAmmo
          ? false
          : targetRoll.contested
            ? true
            : natural === 20 ? true : natural === 1 ? false : total >= targetRoll.dc;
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
          stressPenalty: penalty,
          coverMod,
          cover: validCover(player?.cover) || 'open',
          dice,
          advantageMode: adv.mode,
          advantageSources: adv.sources,
          ammo,
          outOfAmmo,
          total,
          success,
          rolledAt: now
        };
        targetRoll.resolved = true;
        targetRoll.result = rolled;
        body.eventType = 'roll_result';
      }

      if (body.eventType === 'roll_result' && rolled) {
        const r = rolled;
        const isContested = r.contested;
        const isBreaking = r.kind === 'breaking';
        const badge = r.natural === 20 ? 'KRİTİK BAŞARI!' : r.natural === 1 ? 'KRİTİK HATA!' : r.success ? 'BAŞARILI' : 'BAŞARISIZ';
        const diceText = r.advantageMode
          ? `2d20${r.advantageMode === 'advantage' ? '↑' : '↓'}(${r.dice.join(', ')}→${r.natural})`
          : `d20(${r.natural})`;
        const math = `${diceText} ${r.bonus >= 0 ? '+' : ''}${r.bonus}${r.stressPenalty ? ` ${r.stressPenalty} stres` : ''}${r.coverMod ? ` ${r.coverMod > 0 ? '+' : ''}${r.coverMod} siper` : ''} = ${r.total}`;
        const advNote = r.advantageMode && r.advantageSources?.length
          ? ` [${r.advantageMode === 'advantage' ? 'Avantaj' : 'Dezavantaj'}: ${r.advantageSources.join(', ')}]`
          : '';
        const ammoNote = r.ammo && !r.outOfAmmo ? ` · 🔫 ${r.ammo.name}: ${r.ammo.left} mermi kaldı` : '';
        const rollLine = r.outOfAmmo
          ? `🔫 ŞARJÖR BOŞ — ${r.ammo.name} tık diye boşa düştü (${r.ammo.left}/${r.ammo.cost} mermi) → BAŞARISIZ — "${r.reason}"`
          : isContested
            ? `⚖️ İKNA ÇEKİŞMESİ: ${math}${advNote} — "${r.reason}"`
            : `${isBreaking ? '💥' : '🎲'} ${math} (Zorluk ${r.dc}) → ${badge}${advNote} — "${r.reason}"${ammoNote}`;

        state.feed.push({
          id: `roll_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
          turn: state.turnNumber || 0,
          timestamp: now,
          type: 'roll',
          speaker: `${r.playerName} · ${isBreaking ? 'KIRILMA' : isContested ? 'İKNA' : 'ZAR'} (${r.statLabel})`,
          portrait: state.players?.[r.playerId]?.portrait || null,
          text: rollLine
        });

        // Consequences: Breaking outcome, critical-failure stress, roll-linked clocks
        const roller = state.players?.[r.playerId];
        const targetRoll = (state.pendingRolls || []).find((pr) => pr.id === r.id);
        recordRoll(state, r);
        if (r.outOfAmmo) {
          recordMoment(state, { kind: 'empty_mag', playerIds: [r.playerId], text: `${r.playerName} kritik anda tetiğe bastı ama ${r.ammo?.name || 'silah'} tık diye boşa düştü — "${r.reason}"` });
        } else if (!isBreaking && !isContested && (r.natural === 20 || r.natural === 1)) {
          recordMoment(state, { kind: r.natural === 20 ? 'nat20' : 'nat1', playerIds: [r.playerId], text: `${r.playerName} doğal ${r.natural} attı — "${r.reason}"` });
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
            if (clockId) {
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

        const allResolved = (state.pendingRolls || []).every((pr) => pr.resolved);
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
        // Squad-wide item effects (jammer, smoke) last for exactly one turn
        state.squadEffects = [];
        for (const act of body.actions) {
          if (!act.text?.trim()) continue;
          const actor = state.players?.[act.playerId];
          const intent = validCover(actor?.coverIntent);
          // Tell the GM (and the table) where this player is trying to move
          act.cover = validCover(actor?.cover) || 'open';
          act.coverIntent = intent;
          const extras = parseActionExtras(act.text);
          if (extras.style) act.style = extras.style;
          if (extras.speech) act.speech = extras.speech;
          const intentNote = intent && intent !== act.cover ? `  [🛡️ Hedef: ${COVER_LABEL[intent]}]` : '';
          state.feed.push({
            id: `act_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
            turn: state.turnNumber || 0,
            timestamp: now,
            type: 'action',
            speaker: act.playerName || act.playerId,
            portrait: actor?.portrait || null,
            text: act.text.trim() + intentNote
          });
          // Queued item use resolves now, so the GM narrates with the result already applied
          if (actor?.pendingUse) {
            const result = applyItemUse(state, actor, actor.pendingUse);
            act.itemUse = result;
            pushSystemFeed(state, 'EŞYA', result.ok ? result.text : `⚠️ ${actor.name}: ${result.reason}`);
          }
          if (actor) actor.pendingUse = null;
        }
      }

      state.phase = 'gm_thinking';

      const extra = {};
      if ((body.eventType || 'player_turn') === 'start_campaign') {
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
        callbacks = pickCallbacks(state, turnNo);
        tempo = tempoHint(state, turnNo);
        recap = recapDraft(state, turnNo);
        voices = npcVoices(state, turnNo);
        balance = balanceHint(state, turnNo);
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
      }, submissionId);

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

server.listen(PORT, '127.0.0.1', () => {
  recordBridgeDiagnostic('bridge_started');
  // Yerel araçlar (sim-players) için: yalnız bu kullanıcının okuyabileceği, git-ignored, tarayıcıya sunulmayan dosya
  try {
    fs.writeFileSync(path.join(LOGS_DIR, 'host_token'), `${HOST_TOKEN}\n${PORT}\n`, { mode: 0o600 });
    fs.chmodSync(path.join(LOGS_DIR, 'host_token'), 0o600);
  } catch (err) {
    console.warn('[bridge] host_token dosyası yazılamadı:', err.message);
  }
  console.log(`\n==================================================`);
  console.log(`  YENİ DÜZEN FRP — ANTIGRAVITY GM KÖPRÜSÜ HAZIR`);
  console.log(`  Host Yetkili Adres:   http://localhost:${PORT}/#host_token=${encodeURIComponent(HOST_TOKEN)}`);
  console.log(`  Host Yetki Anahtarı:  ${HOST_TOKEN}`);
  if (getTtsConfig().enabled && audioCodecInfo().codec !== 'opus') {
    console.log('  ⚠️  ffmpeg bulunamadı: anlatıcı sesleri SIKIŞTIRILMADAN (~8 kat büyük WAV) gönderilecek.');
    console.log('      Host olarak her oyuncuya sesi senin yükleme hattın taşır; zayıf bağlantıda Discord dahil her şey takılır.');
    console.log('      Çözüm (Windows):  winget install Gyan.FFmpeg   → köprüyü yeniden başlat.');
  }
  console.log(`  Kural Protokolü: v${CURRENT_VERSION}`);
  console.log(`  Inbox:  ${INBOX_DIR}`);
  console.log(`  Outbox: ${OUTBOX_DIR}`);
  console.log(`  Gizli GM Klasörü: TARAYICIYA KAPALI (Sıfır Spoiler)`);
  console.log(`==================================================\n`);
});
