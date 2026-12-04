# YENİ DÜZEN: İŞGALİN 20. YILI — Direniş FRP Terminali

İşgalin 20. yılında geçen, XCOM 2 + Half-Life 2 atmosferli çok oyunculu web FRP platformu.  
`GitHub Pages` + `PeerJS` oda kodu + sıfır API key'li yerel **Antigravity GM Köprüsü**.

## Nasıl Oynanır? (3 Adım)

### 1. GitHub Pages Yayını (Sadece 1 Kez)
1. Bu klasörü GitHub'da yeni bir repoya (ör. `yeni-duzen-frp`) push'la.  
   *(Not: `.gitignore` gizli GM notlarını ve fısıltıları otomatik hariç tutar, public repoda bile spoiler sızmaz.)*
2. Repo **Settings → Pages → Branch: `main` / Folder: `/docs`** seçip kaydet.
3. Arkadaşların artık `https://aga2020.github.io/yeni-duzen-frp/` adresinden girebilir.

### 2. Oturumu Başlatma (Host + Oyuncu)
1. Yerel GM köprüsünü çalıştır:
   ```bash
   node bridge/gm-bridge.mjs
   ```
2. Tarayıcında **`http://localhost:3847`** adresini aç ve **"⚓ Online Oda Kur"** butonuna tıkla.
3. Ekrandaki **Oda Kodunu** (ör. `DZN-4821`) veya **Davet Linkini** Discord'dan arkadaşlarına at.
4. Antigravity sohbetine *"GM modunu başlat, `yeni-duzen-frp` kampanyasını dinle"* de ve Antigravity penceresini alta at — sıfır spoiler ile sen de oyuncu olarak oyna!
5. *(İsteğe bağlı, önerilir)* **Hazırlık:** Oyundan önce Antigravity'de bir sohbete *"`HAZIRLIK_AJANI_PROTOKOLU.md` dosyasını oku ve tam hazırlık yap"* de. GM'in tur başına düşünme yükü azalır; yakıt oyun ortasında değil öncesinde harcanır. Oyun sırasında GM, sahne değişince hazırlığı kendi alt ajanıyla tazeler.
6. *(İsteğe bağlı, önerilir)* **Görsel Ajanı:** Antigravity'de **ikinci bir sohbet** aç ve *"`GORSEL_AJAN_PROTOKOLU.md` dosyasını oku ve Görsel Ajanı olarak çalış"* de. GM görsel istediğinde bu ajan paralelde üretir; oyuncular görsel için beklemez. Açmazsan GM görselleri eskisi gibi kendisi üretir.

### Zayıf İnternet İçin (Host)
- **Sesleri sıkıştır:** Köprü penceresinde "ffmpeg bulunamadı" uyarısı görürsen `winget install Gyan.FFmpeg` kur ve köprüyü yeniden başlat. Sıkıştırılmamış sesler ~8 kat büyüktür ve her oyuncuya senin yükleme hattından gider.
- **Zayıf Bağlantı Modu:** Oyunda **💾 Kayıtlar** penceresinden aç. Medya gönderimi ~384 kbps ile sınırlanır (Discord'a pay kalır), anlatıcı sesleri otomatik gönderilmez; oyuncular "📥 Dinle" ile ister.

### Oturumu Bitirirken
Kampanyanın tüm anlatısı (akış yalnızca son 90 kaydı gösterir) **💾 Kayıtlar → 📖 İndir** ile bölüm bölüm bir HTML kitap olarak iner; fısıltı ve gizli bilgi içermez.

Oyunun sonunda **💾 Kayıtlar → 🏁 Bitir** de. GM kapanış cevabını yazınca oturum raporu (karne, hikâye, GM günlüğü, teknik rapor) **kendiliğinden** özel rapor deposuna (`ydReportRepo`) gönderilir; hiçbir şey indirmen gerekmez. Bitir şunları yapar: tarihli bir yedek alınır, GM kapanış sahnesini ve bir sonraki oturumda seslendirilecek "Önceki Bölümde" özetini yazar, arşivi ve sonraki oturumun hazırlık defterini günceller. GM'in yazım karnesi `.md` dosyası olarak iner.

### 3. Tek Başına Prova (Bot Oyuncular)
Arkadaşlar gelmeden önce tüm sistemi (GM, Görsel Ajanı, hazırlık defteri) bot oyuncularla deneyebilirsin:
1. Köprüyü başlat (`node bridge/gm-bridge.mjs`) ve Antigravity'de GM sohbetini aç. **Tarayıcıda Host sekmesi açma**; host'u bot aracı oynar.
2. Ayrı bir terminalde:
   ```bash
   node bridge/sim-players.mjs --yeni --oyuncu 3 --tur 8
   ```
   Mevcut kampanya önce **"Prova öncesi (otomatik)"** adıyla yedeklenir. Ardından 3 botla yeni bir kampanya başlar. Botlar her tur farklı tipte hamleler gönderir (uzun/kısa, tarzlı, replikli, bilerek tekrar eden "ateş") ve zarlarını atar. GM'in anlatısı terminale akar; sonunda yazım karnesi ve GM cevap süreleri basılır.
3. Gerçek kampanyana dönmek için:
   ```bash
   node bridge/sim-players.mjs --geri-yukle
   ```

### 4. Uzun Kampanyada Sıfır Hafıza Şişmesi
- Her oturumda veya yeni bir Antigravity sohbetinde sadece *"GM modunu başlat, `campaign/` klasöründen devam et"* demen yeterli.
- Tüm hafıza sohbet penceresinde değil, diskteki `public_state.json`, `gm_secret/world_bible.md`, `gm_secret/npcs.json` ve `gm_secret/story_ledger.md` dosyalarında yaşar.

## Testler
```bash
npm test
```
Köprüyü geçici bir kampanya klasöründe (`YD_CAMPAIGN_DIR`) ve sabit zarlarla (`YD_TEST_DICE`) çalıştırıp turları, zarları, siper/zırh/stres/mermi/eşya/sayaç kurallarını ve gizli dosyaların sızmadığını uçtan uca dener. Gerçek `campaign/` klasörüne dokunmaz. Kural değiştirdikten sonra çalıştır.

### Host bağlantı testi

Windows'ta Chrome ve Edge kuruluysa PowerShell'de test araçlarını geçici klasöre kurup senaryoyu çalıştırabilirsin.

```powershell
$env:YD_BROWSER_TEST_DEPS = Join-Path $env:TEMP 'yd-browser-test-tools'
npm install --prefix $env:YD_BROWSER_TEST_DEPS --ignore-scripts playwright-core@1.55.0 peerjs@1.5.4 peer@1.0.2
npm run test:browser
```

Test, yerel bir sinyal sunucusunda iki tarayıcıyla masa kurar. Tur gönderilirken test Host'unun oyuncu bağlantısını 30 saniyeliğine keser. Oyuncunun güncel tura döndüğünü, hamlelerin korunduğunu ve eşya ile zarın birer kez işlendiğini denetler.

`tests/browser/v4-table.test.mjs` masa özelliklerini de iki ekranda dener: 🤝 Destek → Avantaj, 🔥 Kendini Zorla, kritik zar rozeti, GM fısıltı şeridi, 🚐 ortak kasa, krokide sürükle-bırak hareket oku, 📦 Bırak, ⏳ son kalan oyuncu uyarısı, 📺 Watch Party, 📊 karneyi masada gösterme ve "▶ Kaldığın Yerden Devam Et". GM'e hiç yakıt harcatmaz; GM sahte cevaplarla oynanır. Herhangi bir ekranda JavaScript hatası çıkarsa test kırmızı olur.

`tests/browser/full-table.test.mjs` 5 kişilik gerçek masayı dener: kayıtlı kampanya Host + 3 oyuncuyla açılır, gelmeyen oyuncu Host'un ⏸ AFK düğmesiyle pasife alınınca tur gider, iki oyuncu aynı anda zar atar, herkesin akışı Host'unkiyle aynı kalır, geç gelen oyuncu masaya döner, sayfayı yenileyen oyuncu yarım hamlesiyle devam eder. Yavaş bir makineyi taklit etmek için `$env:YD_TEST_CPU_SLOWDOWN = '6'` ver (CI'da yakalanan tur kayması hatası böyle yerelde de görünür).

Oyun gecesinden önce **gerçek kaydın** sorunsuz açıldığını görmek için devam testini kaydın bir kopyasıyla çalıştır (gerçek dosyaya dokunmaz):

```powershell
$env:YD_RESUME_STATE = (Resolve-Path campaign/public_state.json).Path
node --test --test-name-pattern="Kaldığın" tests/browser/v4-table.test.mjs
Remove-Item Env:YD_RESUME_STATE
```

### Commit koruması

`campaign/public_state.json` oyun sırasında canlı kayıtla dolar (oyuncular, GM alanları). Depoya yalnızca temiz Tur 0 hâli girmeli. Klonladıktan sonra bir kez aç:

```powershell
git config core.hooksPath .githooks
```

Bundan sonra canlı kayıt ya da gizli bir dosya (`gm_secret`, `whispers.json`, `saves`, `logs`, `.env`) commit'e girmek üzereyse commit durur. CI aynı denetimi her gönderimde tekrarlar.

Aynı ayar gönderim öncesi testleri de açar (`.githooks/pre-push`): `git push` önce `npm test`'i çalıştırır, kırmızıysa gönderim durur. Test edilen, gönderilen commit'tir; çalışma klasöründe başka bir ajanın yarım işi varsa commit `.git/yd-prepush` kopyasına alınıp orada denenir (ilk seferde kopya hazırlanır, sonra yalnız değişen dosyalar yazılır). Tarayıcı/P2P testleri yalnız CI'da koşar. Acil durumda: `$env:YD_SKIP_PUSH_TESTS = '1'; git push; Remove-Item Env:YD_SKIP_PUSH_TESTS`.

### Test kapsamı

Hangi kodun hiç test edilmediğini görmek için (ek paket gerekmez):

```powershell
npm run test:coverage
```

Toplam satır kapsamı (test dosyaları hariç) **%85'in altına düşerse komut ve CI kırmızı olur**; Node 24 işi testleri bu komutla çalıştırır. Şu an ~%88. Kırmızıysa tabanı düşürme, eklediğin koda test yaz. Oran yalnız testlerin yüklediği dosyaları sayar: hiç test edilmeyen arayüz modülleri (`events.js`, `render.js`…) hesaba girmez. Köprü testleri sunucuyu ayrı süreçte çalıştırır; kapsam ölçülürken `tests/helpers.mjs` köprüyü sert öldürmek yerine düzgün kapattırır (`tests/coverage-exit.mjs`), böylece `bridge/server/*.mjs` kapsamı da sayılır. Tarayıcı modüllerinden yalnız DOM'a dokunmayanlar (ör. `items.js`, `sync.js`, `host-rules.js`, `client-rules.js`, `token-motion.js` planı) Node'da yüklenebilir; arayüz dosyasındaki bir kararı test etmek istiyorsan onu böyle saf bir modüle taşı.
