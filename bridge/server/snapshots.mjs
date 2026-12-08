// Oturum yedekleri: kaydet / yükle / Tur 0'a sıfırla
// (bridge/gm-bridge.mjs'ten bölündü; giriş noktası ve zamanlayıcılar gm-bridge.mjs'te)
import { migrateLegacyPlayer } from '../../docs/items.js';
import { defaultOpeningTacticalMap } from './battle.mjs';
import { clearGmNotes } from './gm-feedback.mjs';
import { broadcastSSE } from './http.mjs';
import { restoreLiveSceneOffer } from './live-scene.mjs';
import { pushSystemFeed } from './rules.mjs';
import { queueOpeningMap, queuePreparedRolls } from './turns.mjs';
import { GM_SECRET_DIR, INBOX_DIR, LOGS_DIR, OUTBOX_DIR, PUBLIC_STATE_PATH, SAVES_DIR, STORY_PATH, WHISPERS_PATH, readJsonSafe, writeJsonAtomic } from './store.mjs';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// ================= SESSION SNAPSHOTS (SAVE / LOAD / RESET) =================
// Snapshots live strictly in campaign/saves/ (git-ignored & 404-blocked to browser static serving).
// Only safe public metadata is ever returned to the Host UI; gm_secret/ & whispers stay bridge-local.
export function copyDirSafe(src, dst) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDirSafe(s, d);
    else fs.copyFileSync(s, d);
  }
}

export function clearJsonDir(dir) {
  if (!fs.existsSync(dir)) return;
  for (const f of fs.readdirSync(dir).filter((name) => name.endsWith('.json'))) {
    try { fs.unlinkSync(path.join(dir, f)); } catch { /* ignore */ }
  }
}

export function createFreshTurn0State(prevState = null) {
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

export function createSnapshot(rawLabel = '', { auto = false } = {}) {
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

export function listSnapshots() {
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

export function loadSnapshot(id) {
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
  let migratedCount = 0;
  for (const p of Object.values(restoredState.players || {})) {
    if (migrateLegacyPlayer(p)) migratedCount++;
  }
  if (migratedCount > 0) {
    pushSystemFeed(restoredState, 'SİSTEM · v4.0', `🔄 Eski kayıttaki ${migratedCount} karakter otomatik olarak v4.0 (6 stat · 0–20 ölçeği · İrade 10/10) sistemine aktarıldı.`);
  }
  restoredState.turnSubmissionEpoch = crypto.randomUUID();
  const waitingForRollReply = restoredState.pendingGmRequest?.waitForRolls;
  delete restoredState.gmSessionId;
  delete restoredState.gmPacketContext;
  delete restoredState.pendingGmRequest;
  const openingMap = restoredState.openingMapPending;
  if (openingMap) {
    restoredState.phase = openingMap.phase;
    delete restoredState.openingMapPending;
  }
  if (restoredState.profileReview?.pending) delete restoredState.profileReview;
  restoreLiveSceneOffer(restoredState);
  // Never leave a restored session deadlocked in gm_thinking after clearing stale inbox files
  if (restoredState.phase === 'gm_thinking' && !waitingForRollReply && !openingMap?.resumeRollReply) {
    const hasUnresolvedRolls = Array.isArray(restoredState.pendingRolls)
      && restoredState.pendingRolls.some((r) => !r.resolved || r.awaitingDecision);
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
  clearGmNotes();
  if (openingMap) queueOpeningMap(restoredState, openingMap.resumeRollReply);
  else if (restoredState.phase === 'awaiting_roll' || waitingForRollReply) queuePreparedRolls(restoredState, { reissue: true });

  broadcastSSE('state_update', { state: restoredState, whispersByPlayer: restoredWhispers });
  console.log(`[bridge] Restored snapshot "${id}" -> Turn #${restoredState.turnNumber || 0}`);
  return restoredState;
}

export function resetCampaignToTurn0() {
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
  clearGmNotes();

  broadcastSSE('state_update', { state: fresh, whispersByPlayer: {} });
  console.log('[bridge] Campaign reset cleanly to Turn #0 (lobby).');
  return { state: fresh, backup };
}
