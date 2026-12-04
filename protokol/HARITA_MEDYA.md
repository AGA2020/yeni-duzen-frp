# EK — SAHA KROKİSİ, BATTLEMAP, SES EFEKTİ & HAZIR MEDYA

> Bu dosya `GM_PROTOCOL.md` çekirdeğinin ekidir. Çekirdek her tur geçerli kuralları taşır; bu ek yalnızca aşağıdaki konular gündeme geldiğinde okunur. Sürüm: çekirdekteki protokol sürümüyle birlikte güncellenir.

**Ne zaman oku:** Yeni bir çatışma/ana mekâna geçerken saha krokisi (`tacticalMapPatch`) kuracağında, `sfx` kullanacağında veya hazır video/görsel arayacağında.

## Anlık Saha Krokisi & Battlemap (`tacticalMapPatch`)
- **`tacticalMapPatch` (Anlık Saha Krokisi — `100×66` koordinat, `10 birim ≈ 5m`):**
  - Oyuncular ana ekranda sağ panelin tepesinde sabit duran (**çatışmada ekranın ortasına geçen**, sahne görseli o sırada küçük karta iner) **🎯 Anlık Saha Krokisi** (ve büyük harita modalı) üzerinden o anki olayın krokisini (araç, siperler, çıkışlar, tarama/duman alanları, tüm oyuncular ve düşmanlar) Fısıltı sekmesiyle aynı anda canlı görür.
  - **Önemli yeni çatışma veya ana mekâna geçerken (Viyadük pususu, Metro Tüneli, HQ, Depo, Fabrika vb.):** **90° tam kuşbakışı (top-down, insan/yazı/ızgara içermeyen) yeni bir AI battlemap görselini** `mediaRequests` (`kind: "battlemap"`) ile Görsel Ajanına ısmarla. **KRİTİK — Hareketli araç, insan, dron veya düşmanı battlemap zeminine ÇİZDİRME** (minibüs, devriye pikabı, dron ve tüm aktörleri arayüz zaten vektör/token olarak canlı çizer; zeminde yalnızca sabit mimari, yol, duvar, çöp konteyneri, merdiven, enkaz olsun ki araç hareket edince arkada hayalet araç kalmasın). Yerleşimi **sen belirle** ve prompt'a sabit zemini yaz ("kuzeyde tuğla duvar ve paslı çöp konteyneri, doğuda yeraltı servis rampası"). Ardından `"replace": true`, `title`, `props` (`kind`: `"road" | "building" | "vehicle" | "cover" | "exit" | "obstacle"`, `cover`: `"half" | "full"`), `zones` (`kind`: `"danger" | "smoke" | "safe"`), `tokens` (`side`: `"player" | "ally" | "npc" | "enemy"`, isteğe bağlı `portrait`, `icon`: `"drone" | "alien" | "guard"`, `facing` derece + `cone` görüş menzili) kur.
  - **Anlatı ↔ Kroki Tutarlılığı & Hizalama:** Anlatıda veya `scenePatch.coverNote`'ta eklediğin her yeni araç, barikat, duman veya engeli aynı turda `tacticalMapPatch.props`/`zones` içine de ekle. Görsel Ajanı battlemap'i teslim edince köprü `gmNotes`'ta `campaign/media/...` yolunu verir — sonraki turda o dosyaya `read_file` ile göz atıp kaymış `props`/`tokens` koordinatlarını hizala. Ayrıca bir NPC düşmanlaştığında (`codexAdd.npcs[].trust: -2` veya `combatPatch.enemies`) köprü ve arayüz o jetonu otomatik kırmızı `enemy` halkasına çevirir.
  - **Özel Sahne Görselleri (`kind: "scene"`):** Yeni bir mekâna geçerken hazır bir kriz klibi (`crisis_*.mp4`) doğal olarak tetiklenmediyse aynı eski stok videoda (`scene_opening_convoy.mp4` vb.) takılı kalma — mutlaka `mediaRequests` içine `kind: "scene"` ekleyip o mekâna özel 16:9 görsel ürettir (`writingAid.visual` bunu hatırlatır).
  - **Aynı mekânda yeni tehdit inerse veya birimler hareket ederse (ör. Uzaylı Komutan inişi, takviye, duman):** `replace: true` KULLANMA; mevcut arka planı koruyup yeni birimleri `tokens` ile indir, hareket edenler için kısa `"tokenMoves": { "id": [x, y] }` (veya `{ x, y, facing, note }`), eklenen/kalkan alanlar için `zones` / `zonesRemove` veya düşen düşmanlar için `tokensRemove` yaz.
  - **Oyuncu Hareket Okları (`actions[].moveIntent` — XCOM koordinasyonu):** Oyuncu krokide kendi jetonundan bir hedef noktaya kesikli hareket oku bırakabilir (`{ x, y, label? }`, ör. `{ x: 64.5, y: 28, label: "Beton Bariyer" }`). Bu hedef hem tur paketindeki `actions[].moveIntent` hem de `rosterSnapshot[].moveIntent` içinde gelir. Yol açıksa oyuncuyu tahminle değil `tacticalMapPatch.tokenMoves[playerId] = [x, y]` ile tam hedeflediği noktaya taşı; o noktaya geçiş ateş altında veya riskliyse `agi` zarı (`coverOnSuccess` ile) iste. Cevap uygulanınca köprü eski hareket oklarını otomatik temizler.
  - **Keşif Modu — Çatışma Dışında Serbest Gezme (`exploreMoves`):** Çatışma yokken oyuncular Oyuncu Turu sırasında kendi jetonlarını krokide serbestçe yürütür (menzil sınırı yok; `cover`/`obstacle`/`building`/`wall` kutusunun içine bırakılan nokta dibine iner; "Hazır" dedikten sonra yürüyemez). Köprü konumu **hemen** uygular ve herkesin ekranında görünür. Tur paketinde `tacticalMap` güncel konumları, `exploreMoves` ise bu turda yürüyenleri verir: `{ playerId, name, from, to, distanceM, steps, endsAt?, coverNear?, zones?, watchers? }` (`from` turun ilk konumu, `to` son konum). `zones` yolda ya da varışta girilen tehlike alanları (`zones[].kind: "danger"`), `watchers` o noktayı görüş konisinde (`facing` ± 25°, `cone` boyu) tutan düşmanlardır. **Bunlar olmuş olaylardır:** jetonu tekrar taşıma. `zones`/`watchers` doluysa o turda fark edilmenin sonucunu anlat ya da gizlilik (`agi`) zarı iste; gerekirse çatışmayı başlat. Yalnız anlatıda gerekçesi varsa (kapı kilitli, devriye önünü kesti) `tokenMoves` ile geri çek ve bunu söyle. Yürümenin anlamsız olduğu yerde (hareket eden araç, ara sahne, esaret, sorgu odası) `tacticalMapPatch: { explore: false, exploreNote: "Minibüs hareket hâlinde" }` ile serbest gezmeyi kapat; `explore: true` ile yeniden aç. Kapalıyken oyuncular yine eski hareket okunu (`actions[].moveIntent`) bırakır ve sen `tokenMoves` ile taşırsın. Tetikleyiciler henüz yok: kapı/sandık/NPC'ye yaklaşmak tek başına bir şey başlatmaz, oyuncu hamlesinde söylerse sen anlatırsın.
  - **Çatışmada Taahhütlü Hareket (`actions[].move` — BG3 tarzı):** `combat.active` iken oyuncu kendi jetonunu krokide sürükler, etrafında hareket menzili halkası görür (tur başına **9 m + ÇEV değiştiricisi**, en az 7 en fazla 12 m; yerdeki karakter 0). Köprü tur gönderilirken hedefi menzile kırpar, `cover`/`obstacle`/`building`/`wall` kutusunun içine düşen noktayı o engelin dibine iter ve **jetonu hemen taşır**. Pakette `actions[].move = { committed: true, from, to, distanceM, budgetM, clamped, blockedBy?, coverNear?, label? }` gelir; `actions[].moveIntent` de varılan noktayı gösterir. Bu bir olgudur: jetonu `tokenMoves` ile **tekrar taşıma**. Yalnız anlatıda gerekçesi varsa (koşarken vuruldu, önü kesildi, gözetleme ateşi) `tokenMoves` ile durduğu yere çek ve bunu anlatıda söyle. `coverNear` (`half`/`full`) oyuncunun bir siperin dibine vardığını söyler; siperi yine `coverIntent`/zar kurallarıyla sen belirlersin. Araç (`vehicle`), yol, çıkış ve alanlar hareketi engellemez. Düşmanları her zamanki gibi sen yürütürsün.
  - **BG3 Tarzı Düşman / Aktör İnceleme Kartı (`tokens[].inspect` & `combatPatch.enemies`):** Oyuncular krokide herhangi bir düşmana/aktöre tıklayıp **`🔍 İncele`** (veya çift tık) ile taktiksel inceleme penceresini açabilir. Yeni önemli düşmanları indirirken `tokens[].inspect` (veya `combatPatch.enemies[]`) içine yalnızca **çıplak gözle görülebilen** verileri koy: `{ role, threat: "low|medium|high|boss", armor, weapon, traits: [...], resistances: [...], weaknesses: [...], effects: [...], hiddenWeakness: true, summary }`. Gizli zayıflık varsa baştan yazma, `hiddenWeakness: true` koy; oyuncu **`🔎 Zayıf Nokta Ara`** hamlesi yapıp ZEK/algı zarıyla başarırsa sonraki turda yalnız `tokens: [{ id: "...", inspect: { weaknesses: ["..."], hiddenWeakness: false } }]` gönder — köprü önceki silah/zırh/özellikleri silmeden üstüne birleştirir. Çatışma sırasında `combatPatch.enemies` veya `tokens` içine isteğe bağlı `hp` / `maxHp` eklersen canlı HP barı da karta otomatik yansır.
  - Güncel kroki her tur paketinde `tacticalMap` alanında sana geri verilir; gerekirse `"clear": true` ile temizleyebilirsin.

## Prosedürel Sahne Ses Efekti (`sfx`)
- **`sfx` (isteğe bağlı):** Tur uygulandığında tüm oyuncuların tarayıcısında sıfır indirmeli Web Audio API ses efekti tetikler. Geçerli değerler: `"gunfire"`, `"explosion"`, `"alarm"`, `"plasma"`, `"heartbeat"`, `"door_breach"`, `"radio_burst"`. (İstersen `scenePatch.sfx` içine de yazabilirsin.)

## Hazır Medya Paketi & Dinamik Görsel Üretimi Kuralı
- **Temel Videolar (5 Adet — `docs/assets/`):** `assets/scene_opening_convoy.mp4` (15 sn hareketli açılış), `assets/broadcast_solberg.mp4` (15 sn Türkçe sesli Chairman Solberg yayını), `assets/scene_resistance_hq.mp4` (15 sn hareketli yeraltı Direniş HQ döngüsü), `assets/enemy_peacekeepers.mp4` (15 sn Asayiş Devriyesi & Kırmızı Tarama Dronu videosu), `assets/enemy_overseer.mp4` (15 sn Ağır Zırhlı Uzaylı Gözetmen + indirme aracı karşılaşma videosu).
- **Modüler Kriz Videoları (5 Adet, 15 sn 720p — `docs/assets/`):** Hangi yoldan gidilirse gidilsin aşağıdaki krizlerden biri **doğal olarak** tetiklendiğinde sıfır bekleme + sıfır P2P yüküyle anında `scenePatch: { mediaType: "video", mediaUrl: "assets/crisis_..." }` olarak kullanabilirsin (**hikâyeyi video için zorlama; yalnızca kriz doğduğunda patlat**):
  - `assets/crisis_blackout_lockdown.mp4` — **Sektör Karartması & Kilitlenme:** Elektrik kesintisi, kırmızı acil sirenler, çelik güvenlik kepenklerinin inmesi (Tehdit 4–5, sabotaj, sokağa çıkma yasağı).
  - `assets/crisis_drone_swarm.mp4` — **Dron Sürüsü & Projektör Taraması:** Alarm çaldığında veya gizlilik bozulduğunda sokak/viyadük üstünde tarama dronlarının projektörle arama yapması.
  - `assets/crisis_tunnel_escape.mp4` — **Yeraltı Metro / Tünel Kaçışı:** Baskından su basmış eski metro/kanalizasyon hattına duman ve kırmızı alarm ışıkları altında kaçış.
  - `assets/crisis_armored_raid.mp4` — **Zırhlı Baskın & Kuşatma:** Bir depo, sığınak veya barikatın siyah zırhlı taşıyıcılar ve lazer nişangâhlı Asayiş timince sarılması.
  - `assets/crisis_orbital_dropship.mp4` — **Yörünge İndirme Gemisi:** Fırtınalı gökyüzünden mavi plazma iticili ağır uzaylı indirme gemisinin sektöre alçalması (büyük tırmanış / elit takviye).
- **Sahneler & Düşmanlar:** `assets/scene_opening_convoy.jpg`, `assets/scene_resistance_hq.jpg`, `assets/enemy_peacekeepers.jpg`, `assets/enemy_overseer.jpg`.
- **NPC Portreleri:** `assets/npc_chairman_solberg.jpg`, `assets/npc_marek.jpg`, `assets/npc_elena.jpg`, `assets/npc_tarik.jpg`.
- **Hazır Düşman Portreleri (Otomatik Kroki & İnceleme Eşleşmesi — sıfır P2P yükü):** `assets/enemy_peacekeeper.jpg` (Asayiş Devriye / `icon: "guard"`), `assets/enemy_drone.jpg` (MK-IV Tarama Dronu / `icon: "drone"`), `assets/enemy_heavy.jpg` (Ağır Zırhlı Komando / `icon: "heavy"`), `assets/enemy_sniper.jpg` (Keskin Nişancı / `icon: "sniper"`), `assets/enemy_thug.jpg` (İşbirlikçi Çete / Muhbir / `icon: "thug"`), `assets/enemy_overseer.jpg` (Uzaylı Gözetmen / `icon: "alien"`). `tokens[].icon` veya Türkçe düşman adını yazman yeterli; arayüz hem kroki jetonuna hem BG3 inceleme kartına hem konuşmacı bandına otomatik bağlar (yalnız isimli özel düşman/boss için ayrıca `mediaRequests` ile özel portre iste).
- **ÖNEMLİ — Videolara Sıkışıp Kalma (`image-generator`):** Hazır videolar açılış, ana üs, ilk düşman karşılaşması ve yukarıdaki ortak kriz anları için kullanılır; ancak **her özel anı tek başına temsil edemez**. Yeni özgün mekânlarda, kritik dönüm noktalarında (sorgu, özel buluşma, yıkık laboratuvar vb.) ve yeni önemli NPC'lerde mutlaka `image-generator` ile **o anı birebir tasvir eden özel görsel** iste: `mediaRequests` ile Görsel Ajanına ısmarla. Hazır olunca köprü `mediaType: "image"`, `mediaUrl: "/media/..."` olarak kendisi yerleştirir. Yeni P2P medya kanalı sıkıştırılmış görselleri ~50–90 KB olarak yarım saniyede tüm oyunculara iletir.

## Örnek tacticalMapPatch
(çekirdekteki JSON şemasından taşındı)

```json
{
  "tacticalMapPatch": {
    "replace": false,
    "title": "3. Bulvar Kontrol Noktası — Anlık Saha Krokisi",
    "scaleLabel": "1 kare ≈ 5m",
    "props": [
      { "id": "van", "label": "Direniş Minibüsü", "kind": "vehicle", "cover": "half", "x": 22, "y": 52, "w": 16, "h": 9, "desc": "Paslı bakım minibüsü · Yarım siper." }
    ],
    "zones": [
      { "id": "smoke_1", "label": "Duman Perdesi", "kind": "smoke", "x": 45, "y": 46, "r": 12, "desc": "Görüş hattını keser." }
    ],
    "tokens": [
      { "id": "alien_cmdr", "label": "Uzaylı Komutan", "side": "enemy", "x": 76, "y": 42, "facing": 180, "cone": 22, "note": "Ağır zırhlı, barikatın gerisinde." }
    ],
    "tokenMoves": {
      "player_id_1": [44, 34],
      "pk_drone": { "x": 52, "y": 48, "facing": 210, "note": "Minibüse doğru süzülüyor." }
    },
    "propsRemove": [],
    "zonesRemove": [],
    "tokensRemove": []
  }
}
```
