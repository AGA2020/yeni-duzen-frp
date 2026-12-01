# CLAUDE.md — Geliştirici Rehberi (YENİ DÜZEN: İŞGALİN 20. YILI)

## ⚠️ KRİTİK KURAL — SIFIR SPOILER
- Bu projede kullanıcı **oyuncudur** ve oyunun tek GM'i **Antigravity**'dir.
- **ASLA `campaign/gm_secret/` klasöründeki dosyaları veya `campaign/whispers.json` dosyasını okuma, özetleme, düzenleme, terminale yazdırma veya GitHub'a commit etme!**
- `.gitignore` bu dosyaları dışarıda tutar; commit öncesi mutlaka kontrol et.

## Proje Mimarisi
- **`docs/`** — GitHub Pages (`https://aga2020.github.io/yeni-duzen-frp/`) üzerinden yayınlanan tamamen statik, bağımlılıksız (vanilla HTML/CSS/ES module JS) çok oyunculu FRP arayüzü.
  - `docs/index.html` — Giriş (Oda Kur / Katıl), Lobi & Karakter Oluşturucu, 3 kolonlu Taktiksel HUD, Sinematik İntro Oynatıcı.
  - `docs/app.js` — PeerJS (WebRTC P2P) Host/Client senkronizasyonu, canlı zar/İkna Çekişmesi, fısıltı yönlendirme, yerel/küresel SVG harita, Codex, medya P2P chunking.
  - `docs/style.css` — Karanlık CRT / askeri-distopya HUD stilleri.
  - `docs/audio.js` — Harici ses dosyası gerektirmeyen Web Audio API ambiyans + efekt + Türkçe TTS motoru.
  - `docs/assets/` — Başlangıç sahneleri, portreler ve Omni 1.2 Flash MP4 klipleri.
- **`bridge/`** — Harici npm paketi gerektirmeyen Node.js (v24) yerel GM köprüsü:
  - `bridge/gm-bridge.mjs` — `http://127.0.0.1:3847` üstünde `docs/` statik sunumu, `/api/health`, `/api/state`, `/api/events` (SSE), `/api/sync-players`, `/api/turn`, `/api/whisper` ve `campaign/outbox/` izleyici.
  - `bridge/wait-for-turn.mjs` — Antigravity GM'ini yeni oyuncu turu geldiğinde uyandıran dinleyici.
- **`campaign/public_state.json`** — Oyuncuların görebildiği güncel kampanya durumu.

## Geliştirme Kuralları
1. Vanilla HTML/CSS/JS + sıfır npm bağımlılığı yaklaşımını koru.
2. `docs/` dosyalarını değiştirdiğinde `docs/index.html` içindeki sürüm etiketini ve `?v=X.Y` cache-busting parametrelerini bir artır.
3. Push öncesi `node --check bridge/gm-bridge.mjs` ve `node --check docs/app.js` ile sözdizimini doğrula.
4. Oyun kuralları: `1d20 + Stat` (`NİŞAN`, `ÇEVİKLİK`, `DAYANIKLILIK`, `ZEKÂ`, `İRADE`), zor hayatta kalma modu, ortak kararlarda otomatik beraberlik bozmalı İkna Çekişmesi (`contested: true`).
