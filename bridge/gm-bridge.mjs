// YENİ DÜZEN — Antigravity GM köprüsü (giriş noktası): node bridge/gm-bridge.mjs
// Kod bridge/server/*.mjs modüllerinde; burada yalnızca başlatma: eski inbox göçü, zamanlayıcılar, dinleme.
import { CURRENT_VERSION } from '../docs/changelog.js';
import { broadcastSSE } from './server/http.mjs';
import { restoreLiveSceneOffer } from './server/live-scene.mjs';
import { pollMediaJobs } from './server/media-poll.mjs';
import { server } from './server/routes.mjs';
import { HOST_TOKEN, INBOX_DIR, LOGS_DIR, OUTBOX_DIR, PORT, PUBLIC_STATE_PATH, readJsonSafe, recordBridgeDiagnostic, writeJsonAtomic } from './server/store.mjs';
import { migrateLegacyInbox, pollOutbox, queuePreparedRolls } from './server/turns.mjs';
import { audioCodecInfo, getTtsConfig } from './tts.mjs';
import fs from 'node:fs';
import path from 'node:path';

migrateLegacyInbox();
const state = readJsonSafe(PUBLIC_STATE_PATH, {});
if (restoreLiveSceneOffer(state)) writeJsonAtomic(PUBLIC_STATE_PATH, state);
if (state.phase === 'awaiting_roll' && !state.pendingGmRequest) queuePreparedRolls(state, { reissue: true });
setInterval(pollOutbox, 250);
setInterval(pollMediaJobs, 700);
setInterval(() => broadcastSSE('ping', { ts: Date.now() }), 20000);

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
  const ttsCfg = getTtsConfig();
  if (ttsCfg.enabled) {
    const keyNote = ttsCfg.apiKeys.length > 1
      ? `${ttsCfg.apiKeys.length} API anahtarı (yedek devralma aktif)`
      : '1 API anahtarı';
    console.log(`  🎙️  Gemini TTS: ${ttsCfg.model} · ${keyNote} · max ${ttsCfg.maxRpm} RPM / max ${ttsCfg.maxSegments} parça`);
  }
  if (ttsCfg.enabled && audioCodecInfo().codec !== 'opus') {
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
