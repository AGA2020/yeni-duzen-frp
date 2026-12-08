// Köprü / Host / oyuncu ağ mesajları
// (docs/app.js'ten bölündü; ortak durum: state.js › app, DOM yardımcıları: dom.js)
import { applyCharacterRules } from './character.js';
import { DIAGNOSTIC_LIMIT, DIAGNOSTIC_OPERATIONS, diagnosticHistory, normalizeDiagnosticEvent } from './diagnostics.js';
import { $, showToast } from './dom.js';
import { cleanMoveIntent } from './items.js';
import { buildGatheringPayload, buildTurnActions, canClaimCharacter, cleanCoverIntent, cleanMapPing, cleanPendingUse, isResumedCampaign, readyUpdate, verifyHello } from './host-rules.js';
import { ensureAndBroadcastDynamicMedia, handleMediaRequest, hostMaybeCompleteAudioCue, safeSend, sendActiveVisualMediaToPeer } from './p2p-media.js';
import { renderWhispers, syncMyWhispers } from './panels.js';
import { hostClaimPromotion, hostDecideRoll, hostResolveRoll } from './promotion.js';
import { hostPolishBio } from './reader.js';
import { renderAll, renderSquadAndSheet } from './render.js';
import { hostExploreMove, hostInteract, hostThrow } from './explore.js';
import { applyIncomingState, sendToHost, submitChapterThreePrinciples } from './session.js';
import { chapterThreePending } from './principles.js';
import { soloSubmitTurn } from './solo-gm.js';
import { applyMapPing, hostDropItem, hostSetTyping, hostStashPut, hostStashTake, hostTransferItem } from './squad.js';
import { APP_VERSION_QS, app, audio, saveHostPlayerSecrets } from './state.js';
import { stateSyncForPeer } from './sync.js';
import { hostBoard } from './departure-ui.js';
import { hostDropLivePeer, hostLiveEscort, hostLiveMembership, hostLivePtt } from './live-scene.js';

// ================= BRIDGE / HOST / CLIENT NETWORKING =================
export const HOST_DIAGNOSTICS_KEY = 'yd_host_diagnostics';
export const hostDiagnostics = (() => {
  try {
    return diagnosticHistory(JSON.parse(localStorage.getItem(HOST_DIAGNOSTICS_KEY) || '[]'), 'host');
  } catch { return []; }
})();

export function recordHostDiagnostic(event, details = {}) {
  if (app.role !== 'host') return;
  const entry = normalizeDiagnosticEvent({
    ...details, at: new Date().toISOString(), source: 'host', event,
    version: APP_VERSION_QS || app.latestVersion, turn: app.state?.turnNumber, phase: app.state?.phase,
    peers: app.clientConns.size
  });
  if (!entry) return;
  hostDiagnostics.push(entry);
  if (hostDiagnostics.length > DIAGNOSTIC_LIMIT) hostDiagnostics.shift();
  try { localStorage.setItem(HOST_DIAGNOSTICS_KEY, JSON.stringify(hostDiagnostics)); } catch { /* keep memory history */ }
  $('btnDiagnosticsEntry')?.classList.remove('hidden');
}

export function consumeHostTokenFromHash() {
  try {
    const hash = String(location.hash || '');
    const m = hash.match(/(?:^#|&)host_token=([^&]+)/);
    if (!m) return '';
    const token = decodeURIComponent(m[1]).trim();
    if (token) {
      sessionStorage.setItem('yd_host_token', token);
      history.replaceState(null, '', `${location.pathname}${location.search}`);
    }
    return token;
  } catch {
    return '';
  }
}

export function readHostToken() {
  const fromHash = consumeHostTokenFromHash();
  if (fromHash) return fromHash;
  try { return sessionStorage.getItem('yd_host_token') || ''; } catch { return ''; }
}

export function bridgeUrl(path) {
  return `${app.bridgeBase}${path}`;
}

export function bridgeHeaders(extra = {}) {
  const headers = { ...extra };
  const token = app.hostToken || readHostToken();
  if (token) headers['X-Host-Token'] = token;
  return headers;
}

export function bridgeFetch(path, opts = {}, submissionId) {
  const operation = DIAGNOSTIC_OPERATIONS[path.split('?')[0]];
  const request = fetch(bridgeUrl(path), {
    ...opts,
    headers: bridgeHeaders(opts.headers || {})
  });
  if (!operation) return request;
  return request.then((res) => {
    if (operation !== 'sync_players' || !res.ok) {
      recordHostDiagnostic('api_response', { operation, status: res.status, submissionId });
    }
    return res;
  }, (error) => {
    recordHostDiagnostic('api_network_failed', { operation, errorType: error?.name, submissionId });
    throw error;
  });
}

export async function detectBridge() {
  const pill = $('bridgeStatusPill');
  const candidates = (location.hostname === 'localhost' || location.hostname === '127.0.0.1')
    ? ['']
    : ['http://127.0.0.1:3847', 'http://localhost:3847'];

  for (const base of candidates) {
    try {
      const res = await fetch(`${base}/api/health`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data.ok && data.mode === 'gm-bridge') {
          app.bridgeAvailable = true;
          app.bridgeBase = base;
          pill.className = 'bridge-pill online';
          pill.innerHTML = `<span>🟢 ANTIGRAVITY GM KÖPRÜSÜ BAĞLI</span><span>Tur #${data.turnNumber || 0}</span>`;
          $('entryGrid')?.classList.remove('remote-mode');
          $('hostRemoteHint')?.classList.add('hidden');
          return;
        }
      }
    } catch { /* try next candidate */ }
  }

  app.bridgeAvailable = false;
  app.bridgeBase = '';
  pill.className = 'bridge-pill remote';
  pill.innerHTML = `<span>🌐 GITHUB PAGES OYUNCU MODU</span><span>Oda Kodu ile Katıl</span>`;
  $('entryGrid')?.classList.add('remote-mode');
  $('hostRemoteHint')?.classList.remove('hidden');
  if ($('entryScreen') && !$('entryScreen').classList.contains('hidden') && $('inputRoomCode') && !$('inputRoomCode').value) {
    $('inputRoomCode').focus();
  }
}

export function defaultOfflineState() {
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
      summary: 'Karakterler kilitlendiğinde araç hareket edecek.'
    },
    players: {},
    pendingRolls: [],
    stash: {
      label: "Marek'in Minibüsü Bagajı",
      accessible: true,
      items: []
    },
    feed: [
      {
        id: 'off_1',
        turn: 0,
        type: 'broadcast',
        speaker: 'CHAIRMAN HENRIK SOLBERG (YAYIN)',
        portrait: 'assets/npc_chairman_solberg.jpg',
        text: '"Yirmi yıl önce harabeler içindeydik. Bugün düzenimiz, güvencemiz ve yıldızlara uzanan bir geleceğimiz var. Asayiş devriyelerine yardımcı olun."'
      }
    ],
    map: {
      title: 'Sektör 04 — Transit Güzergâhı',
      nodes: [
        { id: 'depot', label: 'Terk Edilmiş Hangar', x: 14, y: 74, status: 'visited', type: 'safe', desc: 'Kamyonete bindiğiniz eski depo.' },
        { id: 'avenue', label: '3. Bulvar Kontrol Noktası', x: 44, y: 54, status: 'current', type: 'danger', desc: 'Asayiş barikatları ve öfkeli kalabalık.' },
        { id: 'viaduct', label: 'Kuzey Viyadüğü', x: 68, y: 38, status: 'unknown', type: 'unknown', desc: 'Henüz keşfedilmedi.' },
        { id: 'hq_metro', label: 'Eski Metro Deposu (HQ)', x: 86, y: 22, status: 'rumor', type: 'objective', desc: 'Gizli direniş karargâhı.' }
      ],
      edges: [['depot', 'avenue'], ['avenue', 'viaduct'], ['viaduct', 'hq_metro']]
    },
    tacticalMap: {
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
        {
          id: 'marek',
          label: 'Marek',
          side: 'npc',
          portrait: 'assets/npc_marek.jpg',
          x: 27.5,
          y: 52.5,
          note: 'Direksiyonda, motor rölantide.',
          inspect: {
            role: 'Direniş Kuryesi & Sürücü',
            weapon: 'Kısa Namlu Tabanca (torpidoda)',
            traits: ['Sektör 04 Yollarını Ezbere Bilir', 'Soğukkanlı Sürücü']
          }
        },
        {
          id: 'pk_guard',
          label: 'Asayiş Devriyesi',
          side: 'enemy',
          icon: 'guard',
          cover: 'full',
          x: 82.5,
          y: 44,
          facing: 180,
          cone: 20,
          note: 'Barikat arkasında geçişleri denetliyor.',
          inspect: {
            role: 'Asayiş Piyadesi',
            threat: 'medium',
            armor: 1,
            weapon: 'Darbe Tüfeği & Şok Copu',
            traits: ['Kask Telsizi', 'Beton Barikat Arkası'],
            hiddenWeakness: true
          }
        },
        {
          id: 'pk_drone',
          label: 'Tarama Dronu',
          side: 'enemy',
          icon: 'drone',
          x: 61.5,
          y: 49,
          facing: 195,
          cone: 18,
          note: 'Alçaktan süzülerek araçları tarıyor.',
          inspect: {
            role: 'Otonom Keşif Dronu',
            threat: 'medium',
            armor: 0,
            weapon: 'Lazer Tarayıcı & Şok Atıcı',
            traits: ['Havada Asılı', 'Kırmızı Lazer Tarama'],
            weaknesses: ['EMP / Sinyal Bozucu']
          }
        }
      ]
    },
    worldMap: {
      frame: 3, // v4.74: 100×56, görselle aynı oran; başlangıç yerleri enlem/boylamdan (docs/world-map.js)
      sectors: [
        { id: 'sector_04', name: 'Sektör 04 — Avrasya Çeperi', short: 'S-04', x: 55.6, y: 20.2, lat: 41.1, lon: 28.6, place: 'İstanbul · kuzeybatı sanayi çeperi', status: 'current', kind: 'MEGAPOLİS ÇEPERİ', control: 78, resistance: 'İstasyon 9 (Aktif)', desc: 'Ekibin bulunduğu başlangıç sektörü. 3. Bulvar kontrol noktası ve yeraltı metro deposu HQ burada.' },
        { id: 'citadel_prime', name: 'Merkez Kule — Kuzey Megapolisi', short: 'KULE', x: 51.4, y: 16, lat: 52.52, lon: 13.4, place: 'Berlin', status: 'hostile', kind: 'YÖNETİM MERKEZİ', control: 98, resistance: 'Karartma', desc: 'Chairman Henrik Solberg\'in dev ekranlardan yayın yaptığı ana İmparatorluk Kulesi.' },
        { id: 'anatolia_rural', name: 'Anadolu & Karadeniz Kırsalı', short: 'KIRSAL', x: 59, y: 20.3, lat: 40.83, lon: 41.16, place: 'Kaçkar Dağları · Doğu Karadeniz', status: 'rumor', kind: 'KIRSAL BÖLGE', control: 36, resistance: 'Zayıf Radyo Sinyali', desc: 'Nüfusu boşaltılmış dağlık kırsal hat; eski dünya silah depoları söylentisi var.' },
        { id: 'siberia_deadzone', name: 'Kuzey Bozkırları (Maden Hattı)', short: 'S-06', x: 71.8, y: 8.5, lat: 69.35, lon: 88.2, place: 'Norilsk maden hattı', status: 'locked', kind: 'KIRSAL / ÖLÜ BÖLGE', control: 28, resistance: 'Sinyal Yok', desc: '20 yıldır kaynak çekimi yapılan soğuk maden bölgesi.' },
        { id: 'east_asia_mega', name: 'Doğu Pasifik Megapolisi (Sektör 09)', short: 'S-09', x: 85.9, y: 22, lat: 35.68, lon: 139.77, place: 'Tokyo Körfezi', status: 'locked', kind: 'MEGAPOLİS', control: 93, resistance: 'Şifreli Yankı', desc: 'Devasa yörünge üretim tersaneleri ve uzay cephesi lojistik merkezi.' },
        { id: 'americas_rust', name: 'Kuzey Amerika Pas Kuşağı (Sektör 02)', short: 'S-02', x: 25.1, y: 19.8, lat: 42.33, lon: -83.05, place: 'Detroit · Büyük Göller', status: 'locked', kind: 'MEGAPOLİS & KIRSAL', control: 84, resistance: 'Bağlantı Kopuk', desc: 'İşgalin ilk günlerinde en uzun direnen kıta; bağlantı yıllardır kesik.' },
        { id: 'sahara_array', name: 'Güney Çöl Aktarma Hattı (Sektör 07)', short: 'S-07', x: 50.2, y: 25.8, lat: 24, lon: 9, place: 'Orta Sahra', status: 'locked', kind: 'ENERJİ TESİSİ', control: 67, resistance: 'Bilinmiyor', desc: 'Gökyüzüne enerji ileten dev İmparatorluk aktarma kuleleri.' }
      ],
      links: [
        ['sector_04', 'citadel_prime'],
        ['sector_04', 'anatolia_rural'],
        ['anatolia_rural', 'siberia_deadzone'],
        ['anatolia_rural', 'sahara_array'],
        ['siberia_deadzone', 'east_asia_mega'],
        ['citadel_prime', 'americas_rust']
      ]
    },
    codex: {
      npcs: [
        {
          id: 'chairman_solberg',
          name: 'Chairman Henrik Solberg',
          role: 'Dünya Valisi (İmparatorluk Atamalı)',
          status: 'Aktif · Merkez Kule',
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

export function bumpHostStateRev() {
  if (app.role !== 'host' || !app.state) return false;
  const serialized = JSON.stringify(app.state);
  if (serialized === app.lastStateJson) return false;
  app.lastStateJson = serialized;
  app.stateRev += 1;
  return true;
}

export function hostGatheringPayload() {
  return buildGatheringPayload(
    Boolean(app.gathering?.active),
    app.gathering?.readyIds,
    app.state?.players,
    { hostPlayerId: app.myPlayerId, onlinePeerPlayerIds: app.peerToPlayer.values() }
  );
}

export function syncHostGatheringState() {
  if (app.role !== 'host') return null;
  const payload = hostGatheringPayload();
  app.gathering = {
    active: payload.active,
    onlineIds: new Set(payload.onlineIds),
    readyIds: new Set(payload.readyIds)
  };
  const msg = { type: 'gathering_sync', ...payload };
  for (const conn of app.clientConns.values()) {
    if (conn.open) safeSend(conn, msg);
  }
  return payload;
}

export function sendStateToPeer(conn, playerId = null) {
  if (!conn || !conn.open || !app.state) return;
  const pid = playerId || app.peerToPlayer.get(conn.peer);
  safeSend(conn, { type: 'gathering_sync', ...hostGatheringPayload() });
  safeSend(conn, { type: 'state_sync', rev: app.stateRev, state: stateForProfileReview(pid) });
  if (pid) {
    const list = app.whispersByPlayer[pid] || [];
    safeSend(conn, { type: 'whispers_sync', whispers: list });
    app.whispersSentFor.set(conn, JSON.stringify(list));
  }
}

function stateForProfileReview(playerId) {
  const review = app.state.profileReview;
  if (!review?.corrections) return app.state;
  return { ...app.state, profileReview: { ...review, corrections: review.corrections.filter((entry) => entry.playerId === playerId) } };
}

export function broadcastStateToPeers({ forceState = false } = {}) {
  if (app.role !== 'host' || !app.state) return;
  const stateChanged = bumpHostStateRev();
  if (stateChanged || forceState) {
    // Only the feed tail travels on routine updates (the feed is most of the state); peers that
    // can't apply it ask for a full sync. One message object is built once and shared by all peers.
    // Players on an older page (no feedPatch capability) keep getting the full state.
    const built = new Map(); // build each variant once, share it across peers
    for (const conn of app.clientConns.values()) {
      if (!conn.open) continue;
      const prefs = app.peerPrefs.get(conn.peer);
      const variant = prefs?.feedPatch ? 'patch' : 'full';
      if (app.state.profileReview?.corrections) {
        const state = stateForProfileReview(app.peerToPlayer.get(conn.peer));
        safeSend(conn, stateSyncForPeer(prefs, state, app.stateRev));
      } else {
        if (!built.has(variant)) built.set(variant, stateSyncForPeer(prefs, app.state, app.stateRev));
        safeSend(conn, built.get(variant));
      }
    }
  }
  // Strictly route private whispers ONLY to each target player's peer connection — and only when they changed
  for (const [playerId, peerId] of app.playerToPeer.entries()) {
    const conn = app.clientConns.get(peerId);
    if (conn && conn.open) {
      const list = app.whispersByPlayer[playerId] || [];
      const json = JSON.stringify(list);
      if (app.whispersSentFor.get(conn) === json) continue;
      safeSend(conn, { type: 'whispers_sync', whispers: list });
      app.whispersSentFor.set(conn, json);
    }
  }
  ensureAndBroadcastDynamicMedia(app.state);
}

export async function hostPersistPlayers(announcement = null, { principlePlayerId = null } = {}) {
  if (app.role !== 'host' || !app.bridgeAvailable) return;
  try {
    await bridgeFetch('/api/sync-players', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ players: app.state.players, announcement, principlePlayerId })
    });
  } catch (err) {
    console.warn('sync-players failed:', err);
  }
}

export async function hostDispatchPlayerWhisper({ fromPlayerId, fromName, toPlayerId, toName, text }) {
  if (!fromPlayerId || !toPlayerId || !text?.trim()) return;
  const cleanText = text.trim().slice(0, 400);
  if (app.bridgeAvailable) {
    try {
      const res = await bridgeFetch('/api/whisper', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fromPlayerId, fromName, toPlayerId, toName, text: cleanText })
      });
      const data = await res.json();
      if (res.ok && data.whispersByPlayer) {
        app.whispersByPlayer = data.whispersByPlayer;
        syncMyWhispers(app.whispersByPlayer[app.myPlayerId] || []);
        broadcastStateToPeers();
        renderWhispers();
        return;
      }
    } catch (err) {
      console.warn('whisper bridge failed:', err);
    }
  }
  // Pure P2P fallback without bridge
  const turn = app.state?.turnNumber || 0;
  if (!Array.isArray(app.whispersByPlayer[toPlayerId])) app.whispersByPlayer[toPlayerId] = [];
  if (!Array.isArray(app.whispersByPlayer[fromPlayerId])) app.whispersByPlayer[fromPlayerId] = [];
  app.whispersByPlayer[toPlayerId].push({
    id: `p2p_${Date.now()}`,
    turn,
    kind: 'p2p',
    from: `🤫 ${fromName} (SADECE SANA)`,
    text: cleanText
  });
  app.whispersByPlayer[fromPlayerId].push({
    id: `p2p_s_${Date.now()}`,
    turn,
    kind: 'p2p_sent',
    from: `🤫 SEN → ${toName}`,
    text: cleanText
  });
  syncMyWhispers(app.whispersByPlayer[app.myPlayerId] || []);
  broadcastStateToPeers();
  renderWhispers();
}

export async function hostSubmitTurnToBridge(payload) {
  if (app.role === 'solo') {
    const me = app.state?.players?.[app.myPlayerId];
    const act = (payload?.actions || []).find((a) => a.playerId === app.myPlayerId);
    app.state.phase = 'gm_thinking';
    renderAll();
    setTimeout(() => {
      if (app.role !== 'solo' || !app.state) return;
      const res = soloSubmitTurn(app.state, app.myPlayerId, {
        text: act?.text ?? me?.draftAction ?? '',
        coverIntent: act?.coverIntent ?? me?.coverIntent ?? null,
        whispersByPlayer: app.whispersByPlayer
      });
      if (res.whispered) {
        syncMyWhispers(app.whispersByPlayer[app.myPlayerId] || []);
        renderWhispers();
      }
      if ($('actionInput')) {
        $('actionInput').value = '';
        $('actionInput').dataset.lastTurn = String(app.state.turnNumber ?? 0);
      }
      app.vnIndex = -1;
      renderAll();
    }, 250);
    return;
  }
  const submittedState = app.state;
  const phase = submittedState.phase || 'playing';
  const starting = payload.eventType === 'start_campaign';
  if (phase === 'gm_thinking' || submittedState.profileReview?.pending || app.startingProfileReview) return;
  if (!app.bridgeAvailable) {
    recordHostDiagnostic('turn_failed');
    showToast('Yerel GM köprüsü algılanmadı! Host bilgisayarda `node bridge/gm-bridge.mjs` çalışmalı.');
    return;
  }

  const retrying = Boolean(app.turnSubmission);
  const submission = app.turnSubmission ??= {
    id: crypto.randomUUID(),
    turnNumber: submittedState.turnNumber || 0,
    epoch: submittedState.turnSubmissionEpoch ?? null,
    phase
  };
  const rollbackPhase = (errMsg) => {
    if (app.turnSubmission !== submission) return;
    if (app.state === submittedState) {
      app.state.phase = phase;
      broadcastStateToPeers();
      renderAll();
    }
    recordHostDiagnostic('turn_failed', { submissionId: submission.id });
    showToast(errMsg);
  };

  recordHostDiagnostic(retrying ? 'turn_retry' : 'turn_submit', { submissionId: submission.id });
  if (starting) app.startingProfileReview = true;
  else {
    submittedState.phase = 'gm_thinking';
    broadcastStateToPeers();
  }
  renderAll();

  try {
    const res = await bridgeFetch('/api/turn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, players: submittedState.players, submission })
    }, submission.id);
    const data = await res.json().catch(() => ({}));
    if (app.turnSubmission !== submission) return;
    if (res.status === 409 && data.state) {
      app.turnSubmission = null;
      applyIncomingState(data.state, app.whispersByPlayer);
      broadcastStateToPeers();
      showToast(data.error);
      return;
    }
    if (!res.ok || !data?.ok || !data?.state) {
      rollbackPhase(data?.error || `Tur GM köprüsüne iletilemedi (HTTP ${res.status}) — tekrar dene.`);
      return;
    }
    app.turnSubmission = null;
    applyIncomingState(data.state, app.whispersByPlayer);
    broadcastStateToPeers();
  } catch (err) {
    rollbackPhase('GM köprüsüne iletilemedi: ' + err.message);
  } finally {
    if (starting) {
      app.startingProfileReview = false;
      renderAll();
    }
  }
}

export function checkAllPlayersReadyAndSubmit() {
  if (app.role !== 'host' || !app.state) return;
  if (app.state.phase !== 'playing') return;
  const actions = buildTurnActions(app.state.players);
  if (actions) hostSubmitTurnToBridge({ eventType: 'player_turn', actions });
}

// Verifies a 'hello' handshake and binds this connection to exactly one playerId.
export function hostBindConnection(conn, msg) {
  const known = typeof msg?.playerId === 'string' ? app.playerSecrets.get(msg.playerId) : null;
  const err = verifyHello(msg, { hostPlayerId: app.myPlayerId, knownSecret: known });
  if (err) return err;
  const { playerId, secret } = msg;
  if (!known) {
    app.playerSecrets.set(playerId, secret);
    saveHostPlayerSecrets();
  }
  // Drop any stale connection previously bound to this player
  const oldPeer = app.playerToPeer.get(playerId);
  if (oldPeer && oldPeer !== conn.peer) {
    // The player came back on a new connection (reconnect/refresh): retire the old one
    hostDropLivePeer(oldPeer);
    app.peerToPlayer.delete(oldPeer);
    const stale = app.clientConns.get(oldPeer);
    app.clientConns.delete(oldPeer);
    const staleMedia = app.clientMediaConns.get(oldPeer);
    app.clientMediaConns.delete(oldPeer);
    app.peerMediaState.delete(oldPeer);
    app.peerPrefs.delete(oldPeer);
    try { stale?.close(); } catch { /* ignore */ }
    try { staleMedia?.close(); } catch { /* ignore */ }
  }
  app.playerToPeer.set(playerId, conn.peer);
  app.peerToPlayer.set(conn.peer, playerId);
  return null;
}

// Applies a character update from any player (host included) under the game rules.
export function hostApplyCharacter(playerId, incoming) {
  if (app.state.profileReview?.pending || app.startingProfileReview) {
    return { ok: false, error: 'GM profilleri inceliyor.' };
  }
  const result = applyCharacterRules(playerId, incoming, app.state);
  if (!result.ok) return result;
  app.state.players[playerId] = result.player;
  const announcement = result.recruited
    ? `🪖 TAKVİYE HAZIR: ${result.player.name} yeni direnişçi olarak sıradaki uygun anda ekibe katılacak.`
    : null;
  hostPersistPlayers(announcement, { principlePlayerId: playerId });
  return result;
}

export function handleClientMessage(conn, msg) {
  if (!msg || !msg.type) return;

  if (msg.type === 'hello') {
    const err = hostBindConnection(conn, msg);
    if (err) {
      safeSend(conn, { type: 'join_rejected', reason: err });
      setTimeout(() => { try { conn.close(); } catch { /* ignore */ } }, 300);
      return;
    }
    const playerId = msg.playerId;
    app.peerSecrets.set(conn.peer, msg.secret);
    app.peerPrefs.set(conn.peer, { ttsEnabled: msg.ttsEnabled !== false, feedPatch: msg.caps?.feedPatch === 1 });
    // Only seed a character for a brand-new slot in Tur 0 lobby; resumed sessions let players reclaim their saved character
    if (msg.character && !app.state.players[playerId] && !isResumedCampaign(app.state)) {
      const result = hostApplyCharacter(playerId, msg.character);
      if (!result.ok) safeSend(conn, { type: 'host_notice', text: `Karakter reddedildi: ${result.error}` });
    }
    bumpHostStateRev();
    syncHostGatheringState();
    // Send fresh state + ONLY this player's whispers immediately; NEVER dump old WAVs on refresh!
    sendStateToPeer(conn, playerId);
    // Queue only active scene/portrait visuals over the paced media pump
    sendActiveVisualMediaToPeer(conn.peer);
    broadcastStateToPeers();
    renderAll();
    return;
  }

  if (msg.type === 'sync_request') {
    bumpHostStateRev();
    sendStateToPeer(conn);
    return;
  }

  // Every other message acts ONLY on the player verified for this connection
  const playerId = app.peerToPlayer.get(conn.peer);
  if (!playerId) return;
  const p = app.state.players?.[playerId];

  if (msg.type === 'chapter_three_principles') {
    submitChapterThreePrinciples(msg.principles, playerId).then((error) => {
      if (error) safeSend(conn, { type: 'chapter_three_error', error });
    });
    return;
  }
  if (chapterThreePending(app.state) && msg.type !== 'claim_character') return;

  if (msg.type === 'gathering_ready') {
    if (!app.gathering?.active || !p || p.alive === false) return;
    if (msg.ready) app.gathering.readyIds.add(playerId);
    else app.gathering.readyIds.delete(playerId);
    syncHostGatheringState();
    renderAll();
    return;
  }

  if (msg.type === 'claim_character') {
    const targetId = String(msg.targetPlayerId || '');
    const payload = hostGatheringPayload();
    const err = canClaimCharacter(targetId, {
      players: app.state?.players,
      onlineIds: payload.onlineIds,
      hostPlayerId: app.myPlayerId
    });
    if (err) {
      safeSend(conn, { type: 'host_notice', text: `🎭 ${err}` });
      return;
    }
    if (app.playerToPeer.get(playerId) === conn.peer) app.playerToPeer.delete(playerId);
    app.gathering?.readyIds?.delete(playerId);
    const peerSecret = app.peerSecrets.get(conn.peer);
    if (peerSecret) {
      app.playerSecrets.set(targetId, peerSecret);
      saveHostPlayerSecrets();
    }
    app.playerToPeer.set(targetId, conn.peer);
    app.peerToPlayer.set(conn.peer, targetId);
    safeSend(conn, { type: 'identity_assigned', playerId: targetId });
    syncHostGatheringState();
    sendStateToPeer(conn, targetId);
    sendActiveVisualMediaToPeer(conn.peer);
    renderAll();
    return;
  }

  if (msg.type === 'client_prefs') {
    app.peerPrefs.set(conn.peer, { ...app.peerPrefs.get(conn.peer), ttsEnabled: msg.ttsEnabled !== false });
    if (msg.ttsEnabled === false && app.pendingAudioCue) {
      app.pendingAudioCue.expectedPeers.delete(conn.peer);
      hostMaybeCompleteAudioCue();
    }
  } else if (msg.type === 'media_ready' && typeof msg.key === 'string') {
    let set = app.peerMediaReady.get(conn.peer);
    if (!set) {
      set = new Set();
      app.peerMediaReady.set(conn.peer, set);
    }
    set.add(msg.key);
    if (app.pendingAudioCue && app.pendingAudioCue.url === msg.key) {
      app.pendingAudioCue.readyPeers.add(conn.peer);
      hostMaybeCompleteAudioCue();
    }
  } else if (msg.type === 'media_request') {
    handleMediaRequest(conn, msg.key);
  } else if (msg.type === 'polish_bio_request') {
    const reqId = String(msg.requestId || '');
    const now = Date.now();
    const last = app.peerPolishLastAt.get(conn.peer) || 0;
    if (now - last < 2500) {
      safeSend(conn, { type: 'polish_bio_result', requestId: reqId, ok: false, error: 'Birkaç saniye bekleyip tekrar dene.' });
      return;
    }
    app.peerPolishLastAt.set(conn.peer, now);
    hostPolishBio(msg.draft || {}).then((res) => {
      safeSend(conn, { type: 'polish_bio_result', requestId: reqId, ...res });
    });
  } else if (msg.type === 'update_character') {
    if (!msg.character) return;
    const result = hostApplyCharacter(playerId, msg.character);
    if (!result.ok) {
      safeSend(conn, { type: 'host_notice', text: `Karakter reddedildi: ${result.error}` });
      sendStateToPeer(conn, playerId);
      return;
    }
    broadcastStateToPeers();
    renderAll();
  } else if (msg.type === 'player_whisper') {
    const target = app.state.players?.[msg.toPlayerId];
    if (!p || !target || msg.toPlayerId === playerId) return;
    hostDispatchPlayerWhisper({
      fromPlayerId: playerId,
      fromName: p.name,
      toPlayerId: msg.toPlayerId,
      toName: target.name,
      text: String(msg.text || '')
    });
  } else if (msg.type === 'player_ready') {
    if (!p || p.alive === false) return;
    Object.assign(p, readyUpdate(p, msg, app.state));
    if (p.ready) hostSetTyping(playerId, false);
    hostPersistPlayers();
    broadcastStateToPeers();
    renderAll();
    checkAllPlayersReadyAndSubmit();
  } else if (msg.type === 'departure_board') {
    if (!p) return;
    hostBoard(playerId, msg.board !== false).then((r) => {
      if (!r.ok) safeSend(conn, { type: 'host_notice', text: r.error });
    });
  } else if (msg.type === 'live_ptt') {
    hostLivePtt(conn, msg);
  } else if (msg.type === 'live_membership') {
    hostLiveMembership(conn, msg);
  } else if (msg.type === 'live_escort') {
    hostLiveEscort(conn, msg);
  } else if (msg.type === 'typing_state') {
    if (!p || p.alive === false || p.ready) return;
    hostSetTyping(playerId, Boolean(msg.typing));
  } else if (msg.type === 'map_ping') {
    const ping = cleanMapPing(msg, playerId, p);
    if (!ping) return;
    applyMapPing(ping);
    for (const [peerId, otherConn] of app.clientConns.entries()) {
      if (peerId !== conn.peer && otherConn.open) {
        safeSend(otherConn, { type: 'map_ping', ping });
      }
    }
  } else if (msg.type === 'transfer_item') {
    hostTransferItem(playerId, String(msg.itemId || ''), String(msg.toPlayerId || '')).then((res) => {
      if (!res?.ok) {
        safeSend(conn, { type: 'host_notice', text: res?.error || 'Eşya devredilemedi.' });
      }
    });
  } else if (msg.type === 'drop_item') {
    hostDropItem(playerId, String(msg.itemId || '')).then((res) => {
      if (!res?.ok) {
        safeSend(conn, { type: 'host_notice', text: res?.error || 'Eşya bırakılamadı.' });
      } else {
        safeSend(conn, { type: 'host_notice', text: `📦 ${res.itemName || 'Eşya'} bırakıldı/zulalandı.` });
      }
    });
  } else if (msg.type === 'stash_put') {
    hostStashPut(playerId, String(msg.itemId || '')).then((res) => {
      if (!res?.ok) {
        safeSend(conn, { type: 'host_notice', text: res?.error || 'Eşya kasaya konulamadı.' });
      } else {
        safeSend(conn, { type: 'host_notice', text: `🚐 ${res.itemName || 'Eşya'} ortak kasaya konuldu.` });
      }
    });
  } else if (msg.type === 'stash_take') {
    hostStashTake(playerId, String(msg.itemId || '')).then((res) => {
      if (!res?.ok) {
        safeSend(conn, { type: 'host_notice', text: res?.error || 'Eşya kasadan alınamadı.' });
      } else {
        safeSend(conn, { type: 'host_notice', text: `📤 ${res.itemName || 'Eşya'} çantana alındı.` });
      }
    });
  } else if (msg.type === 'claim_promotion') {
    hostClaimPromotion(playerId, { stat: msg.stat, perkId: msg.perkId }).then((res) => {
      if (!res?.ok) {
        safeSend(conn, { type: 'host_notice', text: res?.error || 'Terfi uygulanamadı.' });
      } else {
        safeSend(conn, { type: 'host_notice', text: '🎖️ Terfi ve saha uzmanlığın onaylandı!' });
      }
    });
  } else if (msg.type === 'item_use') {
    if (!p) return;
    p.pendingUse = cleanPendingUse(p, msg.itemId, msg.targetId, app.state.players);
    hostPersistPlayers();
    broadcastStateToPeers();
    renderAll();
  } else if (msg.type === 'cover_intent') {
    // Players only declare where they're TRYING to get; the bridge/GM decide where they end up
    if (!p || p.alive === false) return;
    p.coverIntent = cleanCoverIntent(p, msg.coverIntent, app.state);
    hostPersistPlayers();
    broadcastStateToPeers();
    renderAll();
  } else if (msg.type === 'set_move_intent') {
    if (!p || p.alive === false || app.state?.phase !== 'playing') return;
    p.moveIntent = cleanMoveIntent(msg.moveIntent);
    hostPersistPlayers();
    broadcastStateToPeers();
    renderAll();
  } else if (msg.type === 'explore_move') {
    // v4.37 keşif: çatışma dışında serbest yürüme; köprü doğrular, yeni durum herkese gider
    if (!p) return;
    const requestId = Number.isSafeInteger(msg.requestId) && msg.requestId > 0 && msg.step ? msg.requestId : null;
    hostExploreMove(playerId, { x: msg.x, y: msg.y, level: msg.level, label: String(msg.label || '').slice(0, 48), step: requestId ? msg.step : undefined }).then((r) => {
      if (requestId) {
        if (!r.ok && !r.stateApplied) sendStateToPeer(conn, playerId);
        safeSend(conn, { type: 'explore_step_result', requestId, ok: r.ok, moved: Boolean(r.move), error: r.error });
        return;
      }
      if (r.ok) return;
      safeSend(conn, { type: 'host_notice', text: `🚶 ${r.error}` });
      if (!r.stateApplied) sendStateToPeer(conn, playerId);
    });
  } else if (msg.type === 'interact') {
    // v4.38 etkileşim: GM'in kurduğu nesne; köprü erişimi doğrular, tetikleyiciyi işletir
    if (!p) return;
    hostInteract(playerId, String(msg.target || '').slice(0, 48)).then((r) => {
      if (!r.ok) safeSend(conn, { type: 'host_notice', text: `✋ ${r.error}` });
    });
  } else if (msg.type === 'throw') {
    // v4.43 dikkat dağıtma: köprü menzili ve tur başına bir taşı doğrular, gürültüyü işletir
    if (!p) return;
    hostThrow(playerId, { x: msg.x, y: msg.y }).then((r) => {
      if (!r.ok) safeSend(conn, { type: 'host_notice', text: `🪨 ${r.error}` });
    });
  } else if (msg.type === 'roll_request') {
    hostResolveRoll(playerId, String(msg.rollId || '')).then(({ state, ...outcome }) => {
      safeSend(conn, { type: 'roll_outcome', rollId: msg.rollId, ...outcome });
      if (state) {
        applyIncomingState(state, app.whispersByPlayer);
        broadcastStateToPeers();
      }
    });
  } else if (msg.type === 'roll_decision') {
    // v4.58 kıl payı: son anda Zorla ya da Bırak
    hostDecideRoll(playerId, String(msg.rollId || '')).then(({ state, ...outcome }) => {
      if (!outcome.ok) safeSend(conn, { type: 'host_notice', text: `🎲 ${outcome.error}` });
      if (state) {
        applyIncomingState(state, app.whispersByPlayer);
        broadcastStateToPeers();
      }
    });
  }
}

export function queueItemUse(itemId, targetId) {
  const me = app.state.players?.[app.myPlayerId];
  if (!me) return;
  const use = cleanPendingUse(me, itemId, targetId, app.state.players);
  if (itemId && !use) {
    showToast('Bu eşya şu an bu hedefe kullanılamaz.');
    return;
  }
  const prevUse = me.pendingUse;
  me.pendingUse = use;
  if (app.role === 'host') {
    hostPersistPlayers();
    broadcastStateToPeers();
  } else if (app.role === 'client' && !sendToHost({ type: 'item_use', itemId: use?.itemId || null, targetId: use?.targetId || null })) {
    me.pendingUse = prevUse;
    return;
  }
  if (use) {
    const item = me.inventory.find((i) => i.id === use.itemId);
    showToast(`🎒 ${item?.name} bu tur kullanılacak — hamleni kilitleyince uygulanır.`);
  }
  renderSquadAndSheet();
}
