# CLAUDE.md — Geliştirici Rehberi (YENİ DÜZEN: İŞGALİN 20. YILI)

> Not: Tüm kodlama ajanları (Claude Code, OpenAI Codex vb.) için güncel mimari ve sıfır-spoiler kuralları **[AGENTS.md](./AGENTS.md)** dosyasında ortaktır. Önce `AGENTS.md` dosyasını oku.

## ⚠️ KRİTİK KURAL — GM, GİZLİLİK & SPOILER
- Oyunun **tek GM'i Antigravity'dir (Neon)**. Diğer ajanlar (Claude, Codex) GM'lik yapmaz: hikâye yazmaz, GM kararı vermez, `gm_secret` dosyalarını **düzenlemez**.
- Kullanıcı aynı zamanda **oyuncudur**. Hata ayıklama ya da GM tutarlılığını incelemek için `campaign/gm_secret/`, `campaign/saves/`, `campaign/whispers.json` okunabilir; ama içerikleri (sırlar, gelecek olaylar, NPC'lerin gizli yüzü, başkalarının fısıltıları) kullanıcıya **anlatılmaz**. Yalnızca sorunun ve çözümün ne olduğu söylenir.
- Bu dosyalar **herkese açık bu depoya asla commit edilmez** (`.gitignore` dışarıda tutar; commit öncesi `git status --short`). Oturum raporları yalnızca kullanıcının **özel** rapor deposuna gider (`bridge/session-report.mjs`).
- `.env` (API anahtarları) hiçbir yere yazdırılmaz, commit edilmez.

## Hızlı Kontrol Listesi
1. Vanilla HTML/CSS/ES module JS + sıfır npm bağımlılığı yaklaşımını koru.
2. Değişikliklerde `docs/changelog.js` en üstüne sürüm ekle; `docs/index.html` içindeki **tüm** `?v=X.Y` değerlerini (importmap dahil) ve `#versionLabel`'ı senkron tut. Tarayıcı kodu `docs/*.js` modüllerinde; `app.js` yalnızca giriş noktası.
3. Mekanik değişikliklerde `docs/items.js`, `bridge/server/*.mjs` (kurallar: `rules.mjs`, cevap uygulama: `apply-reply.mjs`), `GM_PROTOCOL.md` + `protokol/*.md` tutarlılığını koru; protokol değişiminde `bridge/protocol-changes.mjs` kaydı ekle.
4. Push öncesi `node --check` ve `npm test` çalıştırıp tüm testlerin geçtiğini doğrula. GitHub Actions (`.github/workflows/test.yml`) her gönderimde birim, köprü ve iki tarayıcılı P2P testlerini çalıştırır; kırmızıysa düzelt.
