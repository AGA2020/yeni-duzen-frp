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

### 3. Uzun Kampanyada Sıfır Hafıza Şişmesi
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
