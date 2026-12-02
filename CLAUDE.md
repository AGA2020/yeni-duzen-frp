# CLAUDE.md — Geliştirici Rehberi (YENİ DÜZEN: İŞGALİN 20. YILI)

> Not: Tüm kodlama ajanları (Claude Code, OpenAI Codex vb.) için güncel mimari ve sıfır-spoiler kuralları **[AGENTS.md](./AGENTS.md)** dosyasında ortaktır. Önce `AGENTS.md` dosyasını oku.

## ⚠️ KRİTİK KURAL — SIFIR SPOILER & GİZLİLİK
- Bu projede kullanıcı **oyuncudur** ve oyunun **tek GM'i Antigravity'dir**.
- **ASLA `campaign/gm_secret/`, `campaign/whispers.json`, `campaign/saves/` veya `.env` dosyalarını okuma, özetleme, düzenleme, terminale yazdırma veya GitHub'a commit etme!**
- `.gitignore` bu dosyaları dışarıda tutar; commit öncesi mutlaka `git status --short` ile kontrol et.

## Hızlı Kontrol Listesi
1. Vanilla HTML/CSS/ES module JS + sıfır npm bağımlılığı yaklaşımını koru.
2. Değişikliklerde `docs/changelog.js` en üstüne sürüm ekle; `docs/index.html` içindeki **tüm** `?v=X.Y` değerlerini (importmap dahil) ve `#versionLabel`'ı senkron tut. Tarayıcı kodu `docs/*.js` modüllerinde; `app.js` yalnızca giriş noktası.
3. Mekanik değişikliklerde `docs/items.js`, `bridge/server/*.mjs` (kurallar: `rules.mjs`, cevap uygulama: `apply-reply.mjs`), `GM_PROTOCOL.md` + `protokol/*.md` tutarlılığını koru; protokol değişiminde `bridge/protocol-changes.mjs` kaydı ekle.
4. Push öncesi `node --check` ve `npm test` çalıştırıp tüm testlerin geçtiğini doğrula. GitHub Actions (`.github/workflows/test.yml`) her gönderimde birim, köprü ve iki tarayıcılı P2P testlerini çalıştırır; kırmızıysa düzelt.
