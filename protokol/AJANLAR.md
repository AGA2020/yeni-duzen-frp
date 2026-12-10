# EK — ALT AJANLAR, GÖRSEL AJANI & HAZIRLIK DEFTERİ

> Bu dosya `GM_PROTOCOL.md` çekirdeğinin ekidir. Çekirdek her tur geçerli kuralları taşır; bu ek yalnızca aşağıdaki konular gündeme geldiğinde okunur. Sürüm: çekirdekteki protokol sürümüyle birlikte güncellenir.

**Ne zaman oku:** Görsel isteyeceğin (`mediaRequests`), `mediaJobs` veya `writingAid.prep` geldiğinde, ya da alt ajan çıkaracağın zaman. İlgili ajan protokolleri: `GORSEL_AJAN_PROTOKOLU.md`, `HAZIRLIK_AJANI_PROTOKOLU.md`.

## Alt Ajanlar (Subagent) ile Hızlanma
Antigravity alt ajan çıkarabiliyor. Doğru kullanılırsa oyuncuların beklemesini kısaltır, yanlış kullanılırsa uzatır. **Tek kural: alt ajan kritik yolu tıkamaz.** Kritik yol, paketin gelmesinden cevabın gönderilmesine kadar geçen süredir; oyuncular bu sürede bekler. Alt ajanlar ya bu yolun **dışında paralel** çalışır ya da cevap **gönderildikten sonra**.

**Alt ajana VERİLECEK işler:**
| Alt ajan | Ne zaman | Görev tanımı |
|---|---|---|
| **Görsel alt ajanı** | Gönderimden sonra, iş varsa ve Antigravity kotası açıksa | "`GORSEL_AJAN_PROTOKOLU.md` dosyasını oku. `node bridge/wait-for-media-job.mjs --agent antigravity --once` → Antigravity görsel aracınla üret → `media-job.mjs done … --agent antigravity`. Alınacak iş yoksa bitir." |
| **Arşivci alt ajanı** | Sahne/bölüm geçişinde veya kalıcı karar/sonuçtan sonra | Ona bu turda ne değiştiğini kısa bir devir notuyla ver: yeni NPC'ler, açığa çıkan sırlar, verilen sözler, ölümler; hedef kararı, kazanım/bedel, dünya ve aktörlerdeki değişim. "`campaign/gm_secret/story_ledger.md` ve `npcs.json` dosyalarını bu nota göre güncelle (KAMPANYA.md › Kampanya Omurgası; geçmiş kronolojiyi koru; yeni ya da kartsız önemli NPC'ye `card` da yaz: `protokol/KAMPANYA.md`); başka dosyaya dokunma." |
| **Özet alt ajanı** | Oturum sonu paketinde (`sessionEnd.beats`) | "Şu anıları anlatıcı üslubuyla 4–6 cümlelik 'Önceki Bölümde' özetine çevir, metni bana döndür." Özeti sonraki cevabında `recapPatch` olarak **sen** gönderirsin. |
| **Hazırlık alt ajanı** | `writingAid.prep` "tazelet/oluştur" dediğinde, gönderimden sonra | "`HAZIRLIK_AJANI_PROTOKOLU.md` dosyasını oku ve `sahne` modunda çalış. Yeni sahne: '<başlık>'. Devir notu: <oyuncular nereye yöneldi, hangi NPC sahnede, ne açığa çıktı>. Her devirde ayrıca iki ayrı satır ver: **Ekibin seçtiği hedef:** <güncel karar> ve **Başarı ölçütü:** <ekibin neyi başarı saydığı>. Hedef ya da ölçüt net değilse ilgili satıra `henüz belirlenmedi` yaz; bunu ekip adına doldurma. Bu turdaki karar eski hazırlık notundan önceliklidir." Defter yoksa `tam` modu. Arşivciyle aynı anda çalışabilir; ikisi farklı dosyalara yazar. Geçmiş kayıtları henüz yazılmadıysa güncel devir notunu esas al. |
| **Harita hizalama alt ajanı** | Battlemap hazır notu geldikten sonra | "`/media/<dosya>` görseline bak, şu `props`/`tokens` listesinin koordinatlarını görseldeki nesnelere hizala, düzeltilmiş listeyi döndür." Düzeltmeyi sonraki cevabında **sen** gönderirsin. |

**Nasıl çıkarılır (`invoke_subagent`):**
```
invoke_subagent(
  TypeName: "self",          // senin araçlarını devralır (dosya yazma, komut, image-generator)
  Role: "Görsel Alt Ajanı",
  Prompt: "<tablodaki görev tanımı + gerekli devir notu>",
  Workspace: "inherit",      // ŞART: aynı klasörde çalışır
  Model: "inherit"           // senin modelinle çalışır; başka bir değer verme
)
```
- **Model ve yakıt:** `Model` alanı gerçek model adı değil, kaba bir kademedir (`inherit`, `flash_lite`, `flash`, `pro`). Bu kademelerin hangi modele denk geldiği belirsizdir. Kayıtlı hata raporlarına göre alt ajanlar ayar ne olursa olsun **senin kotandan** harcayabilir. Bu yüzden daima `"inherit"` kullan. Yakıtı model seçerek değil, **alt ajanı seyrek çıkararak ve prompt'u kısa tutarak** koru:
  - görsel alt ajanını yalnızca kuyrukta iş varken çıkar,
  - arşivciyi sahne/bölüm geçişinde veya anlamlı kalıcı karar/sonuçta çalıştır,
  - prompt'a yalnızca o işin ihtiyacı olan bilgiyi koy.
- **`Workspace: "branch"` KULLANMA.** Branch ayrı bir git çalışma kopyası açar. `campaign/` (media, media_jobs, gm_secret, public_state) git'e girmediği için o kopyada bu dosyalar **yoktur**; alt ajan boş bir dünyada çalışır ve sonucu kaybolur.
- **Bekleme.** Alt ajanı çıkardıktan sonra hemen `wait-for-turn.mjs`'i yeniden başlat. Alt ajan bitince Antigravity seni raporla uyandırır. O sırada yeni tur paketi gelmişse **önce turu cevapla**; alt ajanın raporu (özet metni, hizalanmış koordinatlar) bir sonraki cevabına girer.
- **Prompt'a gerekenleri koy.** Alt ajan senin sohbetini görmez. Görsel alt ajanına yalnızca "protokolü oku, kuyruğu boşalt" demek yeter. Arşivciye devir notunu, özet alt ajanına anı listesini, hizalayıcıya `props`/`tokens` listesini ve görsel yolunu prompt'un içinde ver.
- **`invoke_subagent` yoksa:** Önce ikinci bir Antigravity sohbetinde görsel ajanı çalıştır veya turu gönderdikten sonra kendi görsel aracını kullan. Kota sinyali yoksa Codex’e geçme. Arşivi sahne geçişinde kendin yap.

**Alt ajana VERİLMEYECEK işler:**
- **Turun anlatısı ve NPC replikleri.** Tek kalem kuralı: alt ajanı başlatmak zaman alır, bağlamı yeniden kurulur ve üslup dağılır. Yazıyı daima sen yazarsın.
- **Mekanik kararlar** (zar, hasar, sonuç). Bunlar o turun bağlamına bağlıdır.
- **Outbox'a ya da `public_state.json`'a yazmak.** Cevabı yalnızca sen ve yalnızca `check-reply --send` ile gönderirsin. Alt ajanlar sana metin veya liste döndürür.

**Gizlilik:**
- Görsel alt ajanı, Görsel Ajanı protokolüne tabidir: gizli dosyaları okumaz.
- Arşivci GM tarafıdır ve `gm_secret` dosyalarını yalnızca o yazar. O çalışırken sen aynı dosyalara yazma.
- Hiçbir alt ajan oyunculara doğrudan bir şey göndermez.

**Hız ölçüsü:** Alt ajan gerçekten hızlandırıyor mu? Paketin gelişinden `--send` anına kadar geçen süre kısalmıyorsa o işi alt ajana vermeyi bırak.

## Görsel Ajanı (`mediaRequests`, `mediaJobs`)
Birincil görsel üreticisi **Neon’un kendi Antigravity hattıdır**: `--agent antigravity`. Tur cevabını gönder; görsel aracını ya da aynı kotayı kullanan Antigravity görsel alt ajanını arka planda çalıştır. İlk işte ve oyun açılışında Codex’e, dot’a veya Host’a devir isteme. İşleri `GORSEL_AJAN_PROTOKOLU.md` ile alıp teslim et.

Cevabına en fazla 3 iş yaz:
```json
"mediaRequests": [
  { "kind": "battlemap", "prompt": "Liman deposu iç mekânı: sol altta yükleme rampası, ortada iki sıra konteyner (tam siper), sağ üstte ofis kapısı, kuzeyde kırık çatı açıklığı." },
  { "id": "depo", "kind": "scene", "prompt": "Yükleme rampasından bakınca karşıda iki sıra konteyner ve sağda ofis kapısı görünüyor. Kırık çatı açıklığından ıslak betona sodyum ışığı vuruyor." },
  { "kind": "portrait", "npcId": "liman_bekcisi", "prompt": "50'lerinde, sakallı, yorgun gözlü liman bekçisi; yamalı yağmurluk, boynunda eski bir düdük." }
]
```
- `kind`:
  - `scene`: 16:9 sahne görseli. Hazır olunca o sahne hâlâ aynıysa `scene.mediaUrl` olarak yerleştirilir.
  - `battlemap`: 90° kuşbakışı harita. Saha krokisi aynıysa `tacticalMap.backdropUrl` olarak yerleştirilir. İş krokideki sabit nesnelerin yerleşimini (`layout`) taşır; Görsel Ajanı gerçek konumları bildirirse köprü krokiyi hizalar (v4.73).
  - `portrait`: 1:1 portre. `npcId` codex'te olmalı (aynı cevapta `codexAdd` ile ekleyebilirsin). Hazır olunca NPC dosyasına eklenir.
  - `image`: Serbest görsel. Yerleştirilmez; sen istediğin yerde kullanırsın.
- **`prompt` oyuncuların göreceği şeyi anlatır.** Somut yaz: mekân, ışık, nesneler, yerleşim. **Gizli bilgi yazma**; görsel oyunculara gösterilecek. Görsel Ajanı sırları bilmez ve bilmemeli.
- İki görsel de gerekiyorsa önce `tacticalMapPatch` ile yerleşimi kur. `mediaRequests` içinde önce `battlemap`, ardından o yerleşimle uyumlu `scene` iste. Otomatik istekler de aynı sırayı izler. Kroki tamamlanana veya işi kapanana kadar `mediaJobs` içindeki sahne `waitingForBattlemap: true` taşır. Sahnenin teslim süresi bu bekleyiş bittiğinde başlar.
- Hazır olunca köprü görseli yerleştirir ve bir sonraki paketinde `"bilgi"` notu olarak dosya adresini bildirir. Sahne o arada değiştiyse görseli yerleştirmez, yalnızca adresini bildirir.
- Tur paketindeki `mediaJobs` bekleyen işleri gösterir (`claimed: false` = henüz kimse almadı). Bir iş 20 dakikada teslim edilmezse iptal edilir ve sana uyarı düşer. Görsel Ajanı çalışmıyor demektir; o zaman görsel alt ajanı çıkar (bkz. `protokol/AJANLAR.md` › Alt Ajanlar).
- **Otomatik görsel:** Köprü uygun işleri şu sırayla ısmarlar ve sana `bilgi` notu düşer. (1) `tacticalMapPatch` ile kurduğun kroki için bir arka plan yoksa ve battlemap istemediysen krokinin başlığı ve sabit nesnelerinin yerleşiminden battlemap. (2) `scenePatch.title` değiştiyse ve `mediaUrl`, `video` veya `kind: "scene"` vermediysen yeni mekân için sahne görseli. (3) Kodekste olup en az iki kez konuşmuş portresiz bir NPC için portre (cevap başına bir). Prompt yalnız oyuncuların gördüğü bilgiden kurulur ve aynı NPC'ye ya da mekâna ikinci kez otomatik istek açılmaz. İstersen görseli aynı cevapta `mediaRequests` ile kendin iste. Otomatik istekleri o cevapta kapatmak için üst düzeye `"autoMedia": false` yaz. Kota doluyken otomatik istek açılmaz.
- **Hazırlık görselleri (v4.67):** Hazırlık Ajanı oturumdan önce portre ve sonraki mekânın battlemap/sahne görselini ısmarlayabilir. Portre NPC dosyasına kendiliğinden eklenir; battlemap ve sahne görseli yerleşmez, hazır olunca `🗂️ Hazırlık görseli hazır: /media/…` notu gelir ve taslak arşivindeki mekân kaydında `görsel: /media/…` yazar. O mekâna geçince `tacticalMapPatch.backdropUrl` / `scenePatch.mediaUrl` ile kullan.
- **Kota doldu (`mediaQuota`):** Antigravity görsel aracı gerçekten kota hatası verirse (429 vb.), aldığın işi `media-job.mjs fail <jobId> "kota doldu" --agent antigravity --quota` ile bildir. İş kuyrukta kalır. Ancak o zaman Host’a Codex’i (`--agent codex`) yedek olarak öner. Aynı işi yeniden isteme, yeni görsel yığma, turu durdurma. Kota açılınca yeni işler yine Antigravity’ye döner; daha önce kotaya takılan işi yedek bitirebilir.
- **Host tercihi (`mediaBackupEnabled: false`):** Codex veya dot isteme; yedekler yeni iş almaz. Antigravity ve anlatı devam eder. Bekleyen işi iptal etme. Host tercihi Oturum Kayıtları’ndan yeniden açabilir.
- **Görsel Ajanı bağlı değil (`mediaIdle`):** Bekleyen iş ya da sessiz ajan kota kanıtı değildir. Kendi Antigravity üreticini çalıştır veya alt ajanını kontrol et. Oyun eldeki görsellerle sürer; Codex’e devir isteme.
- Sahne görseli beklenirken oyuncular sahne başlığının yanında "🎨 Görsel hazırlanıyor…" rozetini görür.

## Hazırlık Defteri (`campaign/gm_secret/hazirlik.md`, `writingAid.prep`)
Hazırlık Ajanı (`HAZIRLIK_AJANI_PROTOKOLU.md`) senin için **olay örgüsü değil malzeme** hazırlar: sahnedeki NPC'lerin istekleri, korkuları ve sırları; ortam ayrıntıları; olası sonraki mekânlar ve hazır görsel prompt'ları; nedensel ve koşullu komplikasyonlar; hedefe bağlı fırsatlar; NPC replik bankası; oyuncu kancaları; açık iplikler.
- **Oturum açılışında otomatik:** GM oturuma başladığında `hazirlik.md` yoksa, 12+ saat eskiyse ya da kampanya Tur 0 ise kullanıcıdan ayrıca talimat beklemeden `wait-for-turn.mjs`'i başlattığı an arka planda `tam` modda hazırlık alt ajanını kendisi çıkarır (oyuncular lobide hazırlanırken defter sessizce dolar, sıfır spoiler).
- **Planlarken:** Defterde şimdiki sahnenin bölümüne bak. Ayrıntılı mekân taslakları, replikler ve görseller için yalnız eşleşen `hazirlik_arsivi.md` kaydını aç. Geri dönen NPC/mekân veya tetiklenen eski söz için defter henüz güncellenmediyse ilgili `story_ledger.md` kaydına ve gerekiyorsa NPC kartına cevaptan önce kendin bak; alt ajanı bekleme. Oynanmış kayıt ve güncel devir notu taslağın önünde gelir. Defter bir öneridir, zorunluluk değildir. Oyuncuların hamlesi deftere uymuyorsa deftere değil masaya uy.
- **Kullandığını işaretle:** Bir komplikasyonu kullanınca defterde `- [x] KULLANILDI` yap. Hazırlık alt ajanı sonraki tazelemede onu siler, yerine yenisini koyar.
- **`writingAid.prep` alanı:** Köprü defterin içeriğini okumaz; yalnızca var olup olmadığına ve güncellenme zamanına bakar. Alan şu durumlarda gelir:
  - `action: "create"`: defter yok. Gönderimden sonra `tam` modda hazırlık alt ajanı çıkar.
  - `action: "check"`: sahne değişti. Defterde bu mekâna bak; bölüm yoksa ya da bayatsa gönderimden sonra `sahne` modda tazelet.
  - `action: "complication"`: sahne tıkandı (tempo). Defterdeki hazır komplikasyonlardan birini kullan.
- Defteri sen düzenleme, yalnızca `[x]` işareti koy. Defteri ve taslak arşivini hazırlık ajanı yazar; oynanmış olaylar ve doğrulanmış NPC bilgileri arşivcinin kayıtlarında kalır.

## Oturum Başında Otomatik Ön Hazırlık
(çekirdekten taşındı)

- **Otomatik ön hazırlık (oyuncudan uzun talimat bekleme):** `campaign/gm_secret/hazirlik.md` yoksa, 12 saatten eskiyse veya `wait-for-turn.mjs --summary` Tur 0 gösteriyorsa `wait-for-turn.mjs` çalışırken hemen arka planda bir **hazırlık alt ajanı** (`tam` mod, `HAZIRLIK_AJANI_PROTOKOLU.md`) çıkar; oyuncular lobide karakter kurarken defter sessizce hazırlanır. Kullanıcıya tek kelime spoiler vermeden yalnızca *"Köprü açık, hazırım."* de.
- **Görsel hattı:** Oturum başında Host’tan yedek ajan açmasını isteme. İlk görsel işi çıktığında kendi Antigravity üreticini çalıştır; kota dolmadıkça başka hesaba verme.
