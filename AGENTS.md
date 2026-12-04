# AGENTS.md — Geliştirici Rehberi (YENİ DÜZEN: İŞGALİN 20. YILI)

Bu dosya OpenAI Codex ve repoda çalışan diğer kodlama ajanları için proje kurallarını tanımlar.

## ⚠️ KRİTİK KURAL — GM, GİZLİLİK & SPOILER
- Oyunun **tek GM'i Antigravity'dir (Neon)**. GM sohbetinde değilsen GM değilsin: kod, arayüz, köprü, kural ve test geliştirirsin; hikâye yazmaz, GM kararı vermez, gizli GM dosyalarını düzenlemezsin.
- **Yedek roller (yalnız kullanıcı sohbette açıkça isterse):**
  - **Yedek GM — Claude Code:** Neon oyun sırasında devam edemezse ve kullanıcı Claude'a "GM'liği devral" derse, Claude `GM_PROTOCOL.md`'ye göre GM'liği devralır (ayrıntı: `CLAUDE.md` › Yedek GM). Kullanıcı "bırak" ya da "Neon geri döndü" deyince GM'lik Neon'a geri geçer.
  - **Yedek Görsel Ajanı — Codex:** Kullanıcı Codex'ten Görsel Ajanı olmasını isterse Codex `GORSEL_AJAN_PROTOKOLU.md`'ye harfiyen uyar: kuyruktaki işi alır, kendi görsel üretim aracıyla görseli üretir, `media-job.mjs done` ile teslim eder. Bu roldeyken yukarıdaki "okunabilir" izni geçerli değildir. Görsel Ajanı gizli dosyaları, inbox/outbox'ı ve fısıltıları **hiç okumaz**. Codex bu rolde GM değildir; hikâye yazmaz.
- Kullanıcı aynı zamanda **oyuncudur**. Aşağıdaki dosyalar hata ayıklama / GM tutarlılık incelemesi için **okunabilir**, ama içerikleri kullanıcıya **anlatılmaz** (yalnızca sorun ve çözüm söylenir):
  - `campaign/gm_secret/` (dünya İncili, gizli NPC sırları, hikâye defteri, hazırlık defteri)
  - `campaign/whispers.json` (oyuncular arası ve GM gizli fısıltıları)
  - `campaign/saves/` (gizli dosyaları da içeren yerel oturum yedekleri)
- **Oyunculara sızıntı yok:** gizli bilgi oyunculara giden duruma (`public_state.json`, akış, P2P) asla girmez.
- **Herkese açık bu depoya asla commit edilmez:** yukarıdakiler ve `.env` / `.env.*` (API anahtarları; hiçbir yere yazdırılmaz). `.gitignore` bunları dışarıda tutar; her commit öncesi `git status --short` ile kontrol et. `campaign/public_state.json` oyun sırasında canlı kayıtla dolar (GM alanları dahil): yalnızca temiz Tur 0 hâli commit edilir, canlı hâlini commit'e ekleme. `.githooks/pre-commit` (`git config core.hooksPath .githooks`) ikisini de commit anında durdurur; kancayı `--no-verify` ile atlama. Oturum raporları yalnızca kullanıcının **özel** rapor deposuna gider (`bridge/session-report.mjs`).

## Güncel Mimari
- **`docs/`** — GitHub Pages (`https://aga2020.github.io/yeni-duzen-frp/`) üzerinden yayınlanan tamamen statik, **sıfır npm bağımlılıklı** (vanilla HTML/CSS/ES module JS) çok oyunculu FRP arayüzü:
  - `docs/index.html` — Giriş, Lobi & Karakter Oluşturucu, 3 kolonlu Taktiksel HUD, 57 sn Bölüm 1 Sinematik İntro, Önceki Bölümde (Recap) ve Host Oturum Kayıtları modalları.
  - `docs/app.js` — yalnızca giriş noktası (`init()`); kod konulara göre modüllerde: `state.js` (ortak `app` durumu, ses motoru, oyuncu kimliği), `dom.js`, `game-data.js`, `character.js`, `p2p-media.js`, `host.js`, `session.js` (bağlanma, `handleHostMessage`), `squad.js`, `promotion.js`, `render.js`, `reader.js`, `composer.js`, `panels.js` (fısıltı/harita/saha krokisi/dosya), `tactical-svg.js` (saha krokisi SVG'si, jeton simgeleri, aktör çözümü), `stage-layout.js` (çatışmada krokiyi ortaya alan düzen, taahhütlü hareket önizlemesi), `explore.js` (çatışma dışında krokide serbest gezme ve nesne etkileşimi: köprüye `/api/explore-move`, `/api/interact`), `token-motion.js` (yeni durumda jetonların krokide kayarak yer değiştirmesi; yalnız arayüz), `walk-hint.js` (hamle metninde adı geçen yere uzaksan yazı kutusunun altında "🚶 Oraya yürü"), `actions.js`, `events.js` (`bindEvents`), `intro.js`, `host-tools.js` (kayıtlar, karne, hikâye kitabı, oturum sonu), `boot.js` (`init`, yama notları). Modüller birbirini **sürümsüz göreli yolla** (`'./state.js'`) içe aktarır; sürümü `index.html`'deki **importmap** verir. Yeni modül eklersen importmap'e de ekle (`tests/v354_modules.test.mjs` denetler; eksik içe aktarmayı da yakalar). Hiçbir modül `app.js`'i içe aktarmaz.
  - `docs/items.js` — Hem tarayıcı modülleri hem köprü (`bridge/server/rules.mjs` vb.) tarafından ortak kullanılan eşya kuralları, zırh, avantaj etiketleri (`ROLL_TAGS`) ve kullanım tanımları.
  - `docs/audio.js` — Web Audio API ortam ambiyansı, perküsif SFX, ayrı Ortam/Anlatıcı ses mikseri, otomatik ortam kısma (auto-ducking) ve Telsiz (`radio`) / Megafon (`broadcast`) DSP filtreleri.
  - `docs/sync.js` — P2P durum eşitleme yardımcıları: rutin `state_sync` akışın yalnızca son 20 kaydını (`feedPatch`) taşır, oyuncu birleştirir, ıskalarsa `sync_request` ile tam durum ister; Zayıf Bağlantı Modu için medya yükleme bütçesi (token kovası).
  - `docs/changelog.js` — Yama notları listesi (`CURRENT_VERSION` en üstteki kayıttan okunur).
  - `docs/style.css` — Karanlık CRT / askeri-distopya HUD stilleri.
  - `docs/assets/` — Karakter/NPC portreleri, sahne görselleri ve 10 adet Omni Flash 1.2 MP4 klibi (5 temel: `scene_opening_convoy.mp4`, `broadcast_solberg.mp4`, `scene_resistance_hq.mp4`, `enemy_peacekeepers.mp4`, `enemy_overseer.mp4`; 5 modüler kriz: `crisis_blackout_lockdown.mp4`, `crisis_drone_swarm.mp4`, `crisis_tunnel_escape.mp4`, `crisis_armored_raid.mp4`, `crisis_orbital_dropship.mp4`).
- **`bridge/`** — Harici npm paketi gerektirmeyen Node.js (v24) yerel GM köprüsü:
  - `bridge/gm-bridge.mjs` — köprünün **giriş noktası** (yalnızca başlatma: eski inbox göçü, zamanlayıcılar, `server.listen`). Çalıştırma komutu değişmedi: `node bridge/gm-bridge.mjs`. Kod `bridge/server/` modüllerinde:
    - `store.mjs`: yapılandırma, kampanya yolları, `readJsonSafe` / `writeJsonAtomic` (`public_state.json` her yazışta artan `stateSeq` alır; Host daha eski damgalı durumu yok sayar: `docs/sync.js` › `isStaleState`), günlük, teşhis kaydı;
    - `http.mjs`: SSE, CORS, host yetkisi, `sendJson`, statik sunum;
    - `rules.mjs`: sunucu-yetkili zar (`crypto.randomInt`), stres/kırılma, siper, eşya kullanımı, sayaçlar, Host kadro birleştirme;
    - `battle.mjs`: saha krokisi ve inisiyatif;
    - `triggers.mjs`: keşif tetikleyicileri, etkileşim ve gizlilik zarı (GM'in gizli `gmTriggers` alanı tarayıcıya gitmez);
    - `fog.mjs`: savaş sisi; `browserState` ekibin görmediği düşmanları tarayıcıya giden durumdan çıkarır, son görüldükleri yer `lastSeen` olur;
    - `doors.mjs`: kapılar (`kind: "door"`); `/api/interact` ile aç/kapat, anahtar ya da kilit kurcalama (pasif zar, başarısızsa ses), nöbetçilerin yolundaki kapıyı açması (`openDoorsOnPath`); görüş/geçiş kuralı `docs/items.js`'te (`closedDoorsAlong`, `sightBlockOf`);
    - `noise.mjs`: gürültü ve dikkat dağıtma (`/api/noise` taş atma, tetikleyici `noise`/`failNoise`, GM `noises`); halkadaki düşmanlara `alert` verir;
    - `map-check.mjs` (v4.50): GM'in kroki yamasından sonra duvara / tam sipere gömülü jetonu en yakın boş yere çeker, kapalı alanda kalan oyuncuyu, ulaşılamayan çıkışı ve yolu olmayan devriye durağını `noteGm` ile GM'e yazar (yol bulma `docs/items.js` › `findRoute`, `reachMap`);
    - `patrol.mjs`: devriye rotaları; her yeni oyuncu turunda düşmanı sıradaki durağa yürütür, fark eden düşmanı (`alert`) gördüğü yere yöneltir, orada `SEARCH_TURNS` tur bakındırıp rotasına ya da ilk yerine (`post`) döndürür;
    - `gm-feedback.mjs`: GM notları (`noteGm` / `clearGmNotes`), kural özeti ve paket diyeti;
    - `apply-reply.mjs`: GM cevabının uygulanması;
    - `turns.mjs`: inbox/outbox kuyruğu ve red;
    - `snapshots.mjs`: kaydet/yükle/sıfırla;
    - `media-poll.mjs`: Görsel Ajanı teslimatları;
    - `routes.mjs`: tüm `/api/*` uçları.
    Modül değişkenlerine başka modülden **atama yapılamaz** (ES modülleri); paylaşılan değişkeni sahibi olan modüldeki bir fonksiyonla değiştir (ör. `clearGmNotes()`). `tests/v355_bridge_modules.test.mjs` eksik içe aktarmayı ve boyutu denetler.
  - `bridge/tts.mjs` — Gemini 3.8 Flash TTS (`speechMetadata` ile saf metin, sıfır prompt kaçağı, 24 kHz PCM → WAV) motoru. `YD_CAMPAIGN_DIR` veya `YD_DISABLE_TTS=1` ayarlıysa otomatik kapanır (testler çevrimdışı çalışır).
  - `bridge/writing-aid.mjs` — GM yazım döngüsü yardımcıları (saf fonksiyonlar): tur paketindeki `writingAid` (sessiz oyuncular, son açılışlar, tekrar eden hamle alışkanlıkları), cevap sonrası "üslup" notları, plan/taslak sızıntısı reddi, anı bankası (`writingAid.callbacks`), tempo uyarısı (`writingAid.tempo`), "Önceki Bölümde" taslağı (`writingAid.recapDraft`), hamle tarz/replik ayrıştırma (`actions[].style` / `speech`) ve host yazım karnesi (`GET /api/writing-stats`).
  - `bridge/reply-check.mjs` + `bridge/check-reply.mjs` — GM prova aracı: taslak cevabı (`campaign/outbox/drafts/`) köprünün şema/üslup kurallarıyla kuru çalıştırır, `--send` ile hatasızsa outbox'a taşır. Köprüdeki doğrulama değişirse `reply-check.mjs` de güncellenmeli.
  - `bridge/media-jobs.mjs` + `bridge/wait-for-media-job.mjs` + `bridge/media-job.mjs` — Görsel Ajanı iş kuyruğu (`campaign/media_jobs/`, git-ignored, tarayıcıya sunulmaz): GM `mediaRequests` yazar, ayrı Antigravity ajanı (`GORSEL_AJAN_PROTOKOLU.md`) üretip teslim eder, köprü sahneye/battlemap'e/portreye yerleştirir.
  - Hazırlık Ajanı (`HAZIRLIK_AJANI_PROTOKOLU.md`) gizli `campaign/gm_secret/hazirlik.md` defterini yazar; köprü yalnızca dosyanın var olup olmadığına ve mtime'ına bakar (`prepStatus`, `writingAid.prep`), içeriğini asla okumaz.
  - `bridge/sim-players.mjs` — Bot oyuncularla tek başına prova (`--yeni` önce "Prova öncesi (otomatik)" yedeği alır, `--geri-yukle` döner). Host anahtarını köprünün açılışta yazdığı `campaign/logs/host_token` (0600, git-ignored, sunulmaz) dosyasından okur.
  - `bridge/story-book.mjs` — Hikâye Kitabı: oyuncuların gördüğü anlatı `campaign/logs/story.jsonl`'a eklenir (yalnız narration/npc/broadcast/action + sahne, özet, oturum sonu; fısıltı ASLA; reddedilen GM cevabı girmez), yedeklerle taşınır, sıfırlamada arşivlenir; `GET /api/story?format=html|md|json` (host).
  - `bridge/session-report.mjs` — Oturum raporu: GM `session_end` cevabını yazınca karne, hikâye kitabı, GM günlüğü (fısıltı **metinleri** ayıklanmış), teknik rapor ve oyun durumu `campaign/logs/reports/<tarih>-tur<N>/` altında hazırlanır ve kullanıcının **özel** deposuna (`package.json` › `ydReportRepo` ya da `YD_REPORT_REPO`) gönderilir; çalışma kopyası `campaign/logs/report-repo` (git-ignored). Gizli GM dosyaları ve GM'in kişiye özel fısıltıları (`gm-gizli/`; oyuncular arası fısıltı metni asla) `package.json` › `ydReportIncludeSecrets: true` ile girer (kullanıcının kendi özel deposu; testlerde yalnız `YD_REPORT_INCLUDE_SECRETS=1`). `YD_CAMPAIGN_DIR` ayarlıysa (testler) açık adres verilmedikçe gönderilmez. Gönderim durumu Host'a SSE `report_status` (sending/sent/failed/skipped) ile bildirilir (`docs/promotion.js` › `showReportStatus`); başarısızsa `POST /api/report/retry` yeni rapor hazırlamadan bekleyenleri gönderir. Elle: `npm run report`.
  - `bridge/wait-for-turn.mjs` — Antigravity GM'ini yeni oyuncu turu geldiğinde uyandıran dinleyici.
- **`tests/`** — Node.js yerleşik test koşucusu (`npm test` → `node --test "tests/*.test.mjs"`):
  - `tests/bridge.e2e.test.mjs`, `tests/items.test.mjs`, `tests/saves_afk.test.mjs`, `tests/helpers.mjs`.
- **`campaign/public_state.json`** — Oyuncuların görebildiği güncel kampanya durumu (Tur 0 temiz başlangıç durumu repoda takip edilir).
- **`GM_PROTOCOL.md`** (çekirdek) + **`protokol/*.md`** (ekler: MEKANIK, YAZIM, AJANLAR, HARITA_MEDYA, KAMPANYA) — Antigravity GM protokolü. Çekirdek yalnızca her tur gereken kuralları taşır; ayrıntılar eklerde. Mekanik değiştirdiğinde ilgili eki (ve gerekirse çekirdekteki Mekanik Kopya Kâğıdı'nı) güncel tut. Her sürümde `bridge/protocol-changes.mjs` en üstüne kayıt ekle (GM yalnız `files` listesindeki dosyaları yeniden okur; protokol değişmediyse `files: []`); çekirdek başlığındaki sürüm, bu kayıt ve `docs/changelog.js` aynı olmalı (testle denetlenir).

## Geliştirme & Kalite Kuralları
- **CI:** `.github/workflows/test.yml` her gönderimde Node 22/24'te `npm test` ve iki tarayıcılı P2P testlerini çalıştırır, gizli dosyaların repoya girmediğini denetler. main'e gönderdikten sonra Actions sekmesinde yeşil olduğunu kontrol et.
1. **Sıfır bağımlılık:** `docs/` ve `bridge/` içinde harici npm paketi veya build adımı ekleme.
2. **Sürüm senkronu:** `docs/` veya mekanik değişikliklerinde `docs/changelog.js` en üstüne yeni sürüm ekle ve `docs/index.html` içindeki `?v=X.Y` ile `#versionLabel` değerlerini aynı sürüme çek.
3. **Ortak kural kaynağı:** Yeni eşya/etiket/mekanik eklerken `docs/items.js` ve `bridge/server/rules.mjs` (+ `apply-reply.mjs`) tutarlılığını koru; zar sonuçları ve yaşayan karakter stat/HP/stres/envanter değişiklikleri daima köprü yetkisindedir (tarayıcıya güvenilmez).
4. **Test ve doğrulama:** Her değişiklikten sonra ilgili dosyalarda `node --check` ve ardından `npm test` çalıştır (tüm testler yeşil olmalı). Yeni mekanik ekliyorsan `tests/` altına test ekle.
5. **TTS uyarısı:** `bridge/tts.mjs` Gemini 3.8 TTS kullanır; `part.text` birebir okunur (strict verbatim). Ton/rol talimatlarını asla `text` içine gömme, `part.speechMetadata` içinde tut.
6. **Video üretim modeli:** Google Flow (`https://labs.google/fx/tools/flow`) üzerindeki güncel video modeli **Omni Flash 1.2**'dir ve tek seferde **15 saniyeye kadar** klip üretebilir (eski Veo modelini referans verme).
