# EK — YAZIM YARDIMI AYRINTILARI

> Bu dosya `GM_PROTOCOL.md` çekirdeğinin ekidir. Çekirdek her tur geçerli kuralları taşır; bu ek yalnızca aşağıdaki konular gündeme geldiğinde okunur. Sürüm: çekirdekteki protokol sürümüyle birlikte güncellenir.

**Ne zaman oku:** Pakette `writingAid` alanlarından biri (`habits`, `tempo`, `callbacks`, `continuity`) ilk kez geldiğinde ya da oyuncu hamlesinde `style` / `speech` gördüğünde.

## Yazım Yardımı Alanları (`writingAid`)
- `writingAid`: Planlama malzemesi (bkz. `GM_PROTOCOL.md` › Yazım Döngüsü):
  - `quietPlayers`: Son 2+ GM turunda adı geçmeyen, yaşayan ve AFK olmayan oyuncular. Bu turda onlara bir an ayır.
  - `recentOpenings`: Son anlatıların ilk kelimeleri. Bu kalıplarla açma.
  - `habits`: Son hamlelerinde belirgin bir alışkanlık görünen oyuncular (`habit`, `count`, `examples`). Aynı alışkanlık en fazla 4 turda bir gelir. Kullanıp kullanmamak sana kalmış.
  - `tempo`: Sahne 4+ turdur ilerlemiyorsa (sayaç, çatışma veya sahne değişmediyse) gelir: `sceneTitle`, `turnsInScene`, `turnsSinceProgress`, `hint`. Bkz. **Tempo** (bu dosya).
  - `recapDraft`: v4.55'ten beri oyun ortasında gelmez. Bölüm anları yalnız oturum sonu paketinde `sessionEnd.beats` olarak gelir.
  - `callbacks`: Anı bankasından en fazla 1 eski anı (`id`, `turnsAgo`, `tone`, `players`, `text`); en az 3 turda bir, çatışmada hiç. Bkz. **Anılar & Geri Çağırma** (bu dosya).

## Sahne Devamlılığı (`writingAid.continuity`)
- Oyuncu hamlesi ve zar sonucu paketinde mevcut sahne, en son oyunculara gösterilen anlatı parçaları ve ilgili en fazla üç açık not gelir. Önce hangi sözün, seçimin veya kazanımın bu sahneyi etkilediğine bak. Bekleyen bir kalkış ya da rota kararı varsa `departure` ve oyuncu hamlelerini esas al.
- Taslakta üç şeyi denetle. Hamlenin sahnede somut bir sonucu ya da cevap bekleyen bir engeli var mı? Konuşan NPC kendi isteği, bilgisi ve sınırlarıyla mı hareket ediyor? Bir sonraki karar oyunculara açık mı? Özellikle görev dönüşünde veya kişisel bir konuşmada o ana cevap alanı bırak.
- Sonraki sahneleri etkileyen ve masada gerçekleşmiş bir sözü, açık kararı veya yeni sonucu `continuityPatch.open` ile kaydet. Aynı `id` metni günceller. Karşılığını sahnede gösterdiğinde id’yi `continuityPatch.close` ile kapat. En fazla beş açık not tut. Her not en fazla 180 karakter olsun. İlk kullanımda mevcut açık konuları hikâye defterinden ve oynanmış kayıttan doğrulayarak taşı.
- `id` için küçük harf, rakam, tire veya alt çizgi kullan. Varsayılan kapsam mevcut sahnedir. `npcIds` verirsen not, NPC sahneye girdiğinde veya bir hamlede anıldığında da gelir. Yalnızca sahneler arası geçerli bir konu için `scope: "campaign"` yaz. Bu alanı oyuncuya okunacak metin veya yeni olay planı için kullanma.

```json
{
  "continuityPatch": {
    "open": [{ "id": "kopru_gecisi", "text": "Ekip köprü yolunu değerlendirdi. Geçiş konusunda henüz karar vermedi." }],
    "close": ["gozcuye_soz"]
  }
}
```

## NPC Tepkileri & Takılmalar (`writingAid.habits`)
Bir oyuncu sürekli aynı şeyi yapıyorsa (ör. her tur "ateş ediyorum"), sahnedeki uygun bir NPC bunu fark edip kendi üslubuyla tepki verebilir. Örneğin Marek: *"Kaşkafa, mermi ağaçta yetişmiyor!"*
- **Hedef karakterdir, oyuncu değil.** Kurgudaki davranışa takıl. Gerçek kişiyi aşağılayan, küfürlü veya kırıcı laflar yasaktır.
- **NPC'ye uygun ton:** Huysuz şoför dalga geçer, komutan azarlar, korkmuş sivil panikler. Repliği NPC'nin sabit kişiliğine göre yaz.
- **Zamanlama:** Takılmalar çatışma sonrasına, araç içine veya bekleme anlarına uyar. Gerilimli dram anlarında, ölüm veya kayıp sahnelerinde espri yapma.
- **Doz:** Bir oturumda aynı oyuncuya en fazla bir iki kez. `habits` gelmesi bir zorunluluk değil, bir fırsattır.
- **Mümkünse mekanik bir karşılık bağla:** mermi azalması, gürültü sayacı (`clockPatch`), devriyenin fark etmesi, NPC'nin güveninin değişmesi. Böylece takılma hem komik olur hem dünyanın mantığını hatırlatır.

## Oyuncu Hamlesinde Tarz & Replik (`actions[].style`, `actions[].speech`)
Oyuncular hamle kutusunda isteğe bağlı bir **tarz** etiketi seçebilir ve karakterlerinin ağzından bir **replik** yazabilir. Köprü bunları hamle metninden ayıklayıp ayrı alanlar olarak verir. `text` alanı yine her şeyi içerir.
- `style`: `dikkatli` | `hızlı` | `sessiz` | `gösterişli` | `kurnaz`. Sonucu, zar zorluğunu, avantajı ve yan etkileri buna göre tart:
  - `sessiz`: dikkat çekmez ama yavaştır.
  - `hızlı`: zaman kazandırır ama risklidir.
  - `gösterişli`: göz önüne çıkar, moral verebilir ama dikkat çeker.
  - `dikkatli`: güvenlidir ama zaman alır.
  - `kurnaz`: beklenmedik bir yoldur; başarırsa avantaj sağlar.
  Tarz, istenecek zarın türünü ve zorluğunu değiştirebilir; mekanik bir zorunluluk değildir.
- `speech`: Karakterin söylediği replik. Anlatıda **aynen ya da çok yakın biçimde** yaşat, değiştirme. NPC'ler buna doğrudan cevap verebilir. Oyuncunun repliğini asla `npc` bloğuna koyma; anlatı içinde tırnakla aktar.

## Tempo (`writingAid.tempo`)
Aynı sahnede 4 veya daha fazla tur mekanik değişim (sayaç/çatışma/sahne) yoksa köprü bir tempo **hatırlatması** verir; bu, anlatının durduğunu kanıtlamaz. Önce konuşmanın, ilişkinin, bilginin veya oyuncu planının ilerleyip ilerlemediğini değerlendir. İlerliyorsa sahnede kal; oyuncuların sohbet/dinlenmesini bölme. Gerçekten tıkandıysa önce mevcut hedefi ve sonuçları anlaşılır kıl, oyuncuya bilgi/fırsat ver veya sahneyi doğal biçimde kapat. Yeni engel ancak var olan aktör, koşul ya da kararın nedensel sonucuyken kullanılabilir; rastgele devriye, alarm veya zaman baskısı üretme. Uyarı en fazla 3 turda bir tekrarlanır.

### Kalkış Noktası & Geçiş Kartı (v4.71)
4 Aralık Tur 26→27'de oyuncular "kaydedip çıkalım" dedi, sahne tek hamlede atlandı; ekibin yarısı daha avludaydı. **Masanın çoğunluğu hazır değilken mekân atlama.**
- **Kalkış noktası aç:** Ekip bir yere gidecekse (araç, tünel, çıkış) `departurePatch: { "open": { "label": "Marek'in minibüsü", "destination": "Kuzey Viyadüğü", "propId": "van" } }`. Oyunculara bant çıkar; her biri "🚐 Bin" der, Host gerekirse "Herkesi bindir" der. `propId` krokideki araç/çıkış nesnesidir (isteğe bağlı).
- Pakette `departure: { label, destination, boarded, missing, ready, hint }` gelir. `ready: false` iken sahneyi değiştirme: binmeyenlerin hamlesini oynat, onları çağıran bir NPC, korna, yaklaşan devriye kullan. `ready: true` olunca o cevapta yola çık (`scenePatch.title`).
- Vazgeçildiyse `departurePatch: { "close": true }`. Pusu, çöküş, yakalanma gibi **gerçekten zorunlu** bir geçişte `departurePatch: { "forced": true }` yaz; aksi hâlde herkes binmeden sahne değişirse köprü uyarır. Sahne değişince kalkış kendiliğinden kapanır ve akışa "🚐 YOLA ÇIKILDI" düşer.
- **Geçiş kartı:** Zaman ya da yer atlarken `scenePatch.transition: "20 dakika sonra"` yaz (≤60 karakter; yalnız `title` değiştiğinde). Herkesin ekranında birkaç saniyelik "⏩ 20 dakika sonra — <yeni sahne>" kartı çıkar, akışa da yazılır. Atlanan sürede ne olduğunu ilk anlatı cümlesinde kısaca söyle.

## Göreve Geçiş, Rota & Yaklaşma (Işınlama Yasağı)
Yeni bir görev veya uzak bir mekâna geçerken oyuncuları tek bir sıçramayla doğrudan hedef kapısının içine ya da çatışmanın ortasına **ışınlama** — bu hem kontrol (ajans) hissini hem harita/dünya ölçeğini öldürür. Boş yürüme turlarına da boğmadan şu 3 adımlı dengeyi kur:
1. **Rota & Hazırlık Seçimi (1 tur):** Görev kabul edildiğinde hemen sahne kesme. Haritadaki konuma uygun **2–3 yaklaşma rotası** sun (ör. *ana cadde hızlı ama kontrollü*, *servis tüneli sessiz ama dar*, *çatı/arka sokak gözlem için ideal*). Oyuncular kılık, eşya paylaşımı, kimin önden gideceği ve yaklaşım tarzını burada kursun.
2. **Kısa Yol / Keşif Dokunuşu (0–1 sahne):** Her yolculukta çatışma çıkarmaya gerek yok; ancak seçilen rotanın doğal sonucu olarak gerektiğinde 1 kısa yol engeli, kontrol noktası, yerel muhbir veya uzaktan dürbünle çevre gözetleme anı oynat ki hedefe gerçekten **gidildiği** hissedilsin. (Kaçakçı, Sokak Çocuğu ve Firari Asayiş pasifleri/bilgileri burada parlar.)
3. **Eşiğe Kes, Ortaya Değil:** Sinematik sıçrama yaparken bile sahneyi hedefin **ortasına değil eşiğine** (ör. sokağın karşı köşesinde yağmurun altında gölgede, içeri girmeden hemen önce) bırak; ilk teması (sızma, blöf, pusu, gözlem veya baskın) oyuncular başlatsın.
- *İstisna:* Oyuncular kendileri açıkça *"vakit kaybetmeden direkt kapıya basıyoruz / hızlıca geçelim"* dediyse ya da acil bir sayaç anında müdahale gerektiriyorsa hızlarını kesme.

## Edebî Üslup, Ritim & Anti-Kalıp Kuralları
İyi bir masaüstü oturumu "görev raporu" gibi değil, yaşanan bir sahne gibi okunur. Köprü ve `check-reply` aşağıdaki kalıpları `üslup` notuyla otomatik yakalar:
- **Kalıcı sonuç ve oyuncu inisiyatifi:** Bir görevin sonunda önce dünyanın ve karakterlerin nasıl değiştiğini göster. Ödülün hemen ardından yeni brifing, telsiz tehdidi ya da zorunlu rota dayatma. NPC'ler oyuncuların kendi planlarına tepki verir; bir sahnenin bitişinde her zaman soru sormak gerekmez. Bkz. `protokol/KAMPANYA.md` › Kampanya Omurgası.
- **Sahne Nefesi (1 Tur = 1 An):** Göreve gidişte olduğu gibi **çatışma bitişi ve sahne kapanışında da** birden fazla büyük anı (çatışma sonu + kaçış + yolculuk + üsse dönüş + kavuşma + ödül) tek paragrafta özetleyip yutma. Önce o anın ağırlığını ve oyuncuların tepkisini yaşat; sonraki sahneye ancak nefes alındıktan sonra geç.
- **Zar Öncesi Kısa Çerçeve (Çift Anlatım Yasağı):** `pendingRolls` açtığın turda aksiyonu *"nişan alıyor, hazırlanıyor, yapmaya çalışıyor"* diye uzun uzun anlatma. 2–3 keskin cümleyle anlık gerilimi kur ve zarı iste; asıl edebî tasviri ve sonucu **zar geldikten sonra** yaz.
- **Zar kartı neyin sınandığını söylesin:** `pendingRolls[].reason` alanına oyuncunun niyetini kısa, somut ve spoilersız yaz: “Gözetmen’i yere indir” gibi. “Kritik kontrol” gibi genel ifadelerle yetinme; sonucu veya oyuncunun henüz bilmediği bedeli kartta açıklama.
- **Doğal 1’e ayrı bir an:** `critical_fail` geldiğinde hamlenin nerede ters döndüğünü ve sahnede neyin kaybedildiğini 1–2 cümlelik ayrı bir `narration` bloğunda göster. Aynı turda bir başka hamle durumu kurtarıyorsa kurtarışı sonraki `narration` bloğunda anlat ve o bloğa `pauseBefore: true` koy. Ses motoru bu iki bloğu birleştirmez; aralarına kısa bir durak koyar. Bu işareti rutin bloklarda kullanma ve zarların ya da gerçekleşen hamlelerin sırasını bozma. Sonucu büyütmek için ek hasar, stres, zorunlu kriz veya yeni tur üretme. Küçük risk küçük kalır; sahne yalnızca mevcut sonucun ağırlığını hissettirir.
- **Kısa, Ritimli `narration` Blokları (Duvar Metin Yasağı):** Tek bir 600+ karakterlik `narration` duvarı yerine `feedEntries` içinde **2–3 kısa `narration` bloğu** kullan (ör. 1. blok: ortam ve darbe, 2. blok: odak noktası ve dönüş). Hem VN okuma akışı hem Gemini TTS ritmi belirgin biçimde iyileşir.
- **Doğal NPC Diyaloğu ("1-2-3 Şık Menüsü" Yasağı):** NPC'ler anket okuyan görev verici gibi konuşmasın (*"Birincisi..., ikincisi..., karar sizin! / Hangisiyle ilgileniyorsunuz?"*). Her NPC yalnızca **kendi isteğini, korkusunu veya gözlemini** 1–3 kısa cümlede söylesin; taktik seçenekleri oyuncular kendi aralarında çıkarsın.
- **Klişe, Ünlem ve Tarz Kopyalama Yasağı:**
  - *"Aynı saniye / tam o saniye / tam o anda / ok gibi / çelik gibi / gök gürültüsü gibi / buz gibi"* gibi yapay geçiş ve benzetme kalıplarını tekrarlama.
  - Tüm tur boyunca en fazla **1–2 ünlem (`!`)** kullan; nokta (`.`) ve kısa cümle gerçek gerilimi bağırmaktan çok daha iyi taşır.
  - Oyuncu `[Tarz: kurnaz / dikkatli / gösterişli]` seçtiğinde bu kelimeyi anlatıya sıfat diye kopyalama (*"kurnaz parmaklarıyla"* yerine kurnazlığı somut davranışla göster).
- **Göster, Söyleme & RP’ye Alan Aç:** *“Lukas çok korkmuştu”* yerine *“Lukas’ın dizleri betonda kaydı, ekranı tutan başparmağı titredi”* yaz. Oyuncuları yoklama alır gibi sırayla dizme; sahneyi kamera hareketiyle bağla.
- **Geçişten önce karşılık:** Oyuncu sahneye gerçekten bir soru, itiraz ya da teklif getirdiyse, sözünü tekrar etmek veya bir NPC’yi güldürmekle yetinme. Duyan ve konuya cevap verebilen NPC kendi bilgisi ve niyetiyle bir cümle söylesin veya somut bir şey yapsın. Söz başka bir oyuncuya gittiyse onun yerine cevap yazma. Orada olmayan NPC’yi getirme, onun adına söz verme. Oyuncular meseleyi sürdürmek ya da bırakmakta serbest.
  - **Kalkış hazırsa aynı cevapta çık:** `departure.ready` ve seçilmiş rota korunur. Gerekirse karşılığı yolun ilk anında ver; yanıtı beklemek için yeni tur, zar, tehlike ya da zorunlu soru ekleme. Oyuncular açıkça hızlı geçmek istiyorsa veya acil müdahale gerekiyorsa geçişi uzatma.
  - *Örnek:* Ekip araçla çıkarken biri geride verilen bir söze itiraz eder. Şoför aracı kaldırır: “Onun adına konuşmam. Ama bunu bizzat duyan yanımızda.” İtiraz masada kalır; şoför olmayan birini konuşturmaz, anlatıcı da kimin cevap verdiğine karar vermez. Yalnız “Hazırız, çıkalım” denmişse böyle bir konuşma icat edilmez.

## "Önceki Bölümde" Özeti (`sessionEnd.beats`)
Host oturumu bitirdiğinde köprü bölümün anlarını `sessionEnd.beats` olarak verir. Bunları **kendi anlatıcı üslubunla** 4–6 cümlelik bir `recapPatch.summary` metnine dönüştür. Listeyi olduğu gibi kopyalama ve gizli bilgi ekleme.
- **Oyun ortasında bölüm kapatma.** Özet yazmak, sahneyi bitirip zamanı atlamak için bir işaret değildir. Oyuncular bir yere gitmeye karar verse bile geçişi oynat: yolculuğu, varışı, ilk izlenimi bir tur olarak yaz. 4 Aralık Tur 26→27'deki ani atlama oyuncuları masadan kaldırdı.

## Anılar & Geri Çağırma (`writingAid.callbacks`, `usedCallbacks`)
Köprü kendi çözdüğü unutulmaz anları otomatik kaydeder: doğal 20 ve doğal 1 zarları, kritik anda boşa düşen tetik, kırılma veya kırılmanın eşiğinden dönüş, ölümler, kazanılan ikna çekişmeleri, dolan tehlike/hedef sayaçları. En az 3 tur önce yaşanmış anılar oyuncu turu paketlerinde `writingAid.callbacks` olarak gelir.
- Uygun düşerse birini **NPC repliğinde veya anlatıda an**; yalnız şaka olarak değil, önceki seçimin yeni güven, bilgi, fırsat veya bedel doğurması için de kullan. Örnek: *"Geçen sefer de 'kontrolüm altında' demiştin, Kartal."*
- **Tonu gözet:** `dram` (ölüm, kırılma) anıları saygıyla anılır, alay konusu olmaz. `komik` ve `komik/acı` anılar takılmaya uygundur. `zafer` anıları moral verir.
- Bir anıyı kullandıysan cevabının üst düzeyine `"usedCallbacks": ["<id>"]` yaz. Kullanılan anı bir daha önerilmez ve host'un yazım karnesine işlenir.
- Anmak zorunlu değil. Zorlama bir gönderme, hiç anmamaktan kötüdür.
- **Seyrek gelir (v4.61):** Tur başına en çok 1 anı, iki öneri arasında en az 3 tur, çatışmada hiç. Bu turda hamle yapan oyuncuların anıları önce gelir. Kullanılmayan bir anı 2 kez önerildikten sonra bir daha gelmez.

## Yazım Karnesi (Host)
Köprü oturum boyunca şunları sayar: aldığın üslup notları, karşılık bulan hamle oranı, sessiz oyuncu, alışkanlık ve anı önerilerinden kullandıkların, plan sızıntısı redleri. Host bunu Oturum Kayıtları penceresinde görür (`GET /api/writing-stats`). Amaç ceza değil, eşikleri ve önerileri ayarlamaktır.

## Canlı NPC Konuşması (`liveScene`)

Sorgu veya pazarlık gibi kısa bir konuşmaya alan açmak istediğinde cevaba `liveScene` kartı ekle. Host teklifi başlatabilir veya geri çevirebilir. `liveScene: null` ya da `false` bekleyen teklifi kaldırır. Sesli konuşma başlamazsa sahne yazıyla sürdürülebilir.

```json
{
  "liveScene": {
    "npcId": "danisma",
    "npc": {
      "name": "Görevli",
      "role": "danışma görevlisi",
      "voiceStyle": "sakin ve kısa cümleli",
      "temperament": "temkinli",
      "want": "Sırayı düzenli tutmak",
      "softensTo": "İhtiyacını açıkça söyleyen ziyaretçiler",
      "angeredBy": "Sırayı atlama baskısı"
    },
    "situation": "Bir ziyaretçi tezgâha yaklaştı.",
    "knows": ["Ziyaretçi kabulü saat 18.00’de bitiyor."],
    "guards": [{ "secret": "Arşiv randevusu arka masadan alınabilir.", "revealIf": "Ziyaretçi kayıt numarasını doğru söylerse" }],
    "endWhen": "Ziyaretçi vedalaşırsa ya da kayıt işlemi tamamlanırsa.",
    "maxMinutes": 3
  }
}
```

- `npc.name` ve `situation` zorunlu. `npcId` varsa mevcut NPC’ye bağlar. `npc` içinde `want`, `fear` ve `voice`, kartta `opening` de kullanılabilir. Süre varsayılan 6, en çok 9 dakikadır. Canlı ses hazır olduğunda ilk oyuncu katılırsa süre başlar; ortak masa konuşmasında ilk bas-konuş katılım sayılır, Host’un sahneyi açması sayılmaz. Sonraki katılımlar ve yeniden bağlanma sayacı sıfırlamaz.
- Görevi konuşmanın arka planı olarak yaz. `want` NPC’nin kendi isteğidir. `endWhen` gerçekleştiğinde konuşmanın nasıl kapanacağını belirtir. Bir rota veya cevabı zorla almasını isteme. Gerçek bir aciliyet varsa sebebini `situation` içinde açıkça belirt.
- Doğrulanmış yaşı `npc.age` (tamsayı), gündelik alışkanlıklarını veya kendisi hakkında konuşabileceği ayrıntıları `personalDetails` (en fazla dört kısa satır) ile ver. Yalnız NPC’nin paylaşabileceği bilgileri bu alana koy. Yaş belirlenmediyse boş bırak. Kişisel bir soru, şaka veya itiraz açıldığında NPC buna karşılık verebilir, kendi gözlemini veya teklifini getirebilir ve konuyu doğal akışına bırakabilir.
- Doğal tepki için isteğe bağlı `npc.temperament` (mizaç), `npc.softensTo` (neyin yumuşattığı) ve `npc.angeredBy` (neyin kızdırdığı) alanlarına kısa, somut ipuçları yaz. `situation` konuşmanın başlangıcını kurar. NPC oyuncunun açtığı yeni konuyu takip eder, önceki söz ve teklifleri dikkate alır ve tavrını kendi amacına göre ayarlar. Kalıcı güven değişikliklerini görüşme sonrası GM işler.
- Kart, masa kuralları ve karakter adları ses modeline gider. Karta yalnızca NPC’nin bildiklerini yaz. `guards` girdilerinde hem `secret` hem somut bir `revealIf` ver. Açığa çıkması oyunu bozacak bilgiyi karta ekleme.
- Host bitirince, süre dolunca veya geçerli tur gönderilince konuşma kapanır. Sonuç bir sonraki GM paketindeki `liveSceneResults[]` alanına girer. `lines` en fazla 80 replik taşır. Oyuncu replikleri ve model çıktısı sahnenin dökümüdür. Zar, ikna, bedel ve oyun durumu değişikliklerini normal GM kurallarıyla işle. Varsa `npcSummary` ve `npcEndReason` GM’e özeldir.
- Aynı NPC ile yeni bir görüşme açarken önceki görüşmeden kalan ilgili sözleri ve açık teklifleri, NPC’nin bildiği kadarıyla `situation` alanına yaz.
- `situation` içinde konuşmanın geçtiği yeri belirt. NPC yer değiştirme teklifine karakteriyle karşılık verebilir. Ekip gerçekten yola çıkarsa hareketi ve sonraki sahneyi oyun durumuna GM işler. Gemini 4 Live görüşmesi uzadığında köprü rolü ve mevcut kartı tamamlanan bir yanıtın ardından yeniden iletir.

### Ayrı kamp sohbetleri (`liveScenes`)

HQ veya kamp gibi serbest anlarda `liveScenes` dizisine en fazla iki kart yaz. Her kart yukarıdaki yapıyı kullanır ve ayrı bir NPC'ye ait olur. Cevapta `liveScene` ile `liveScenes` alanlarından birini seç. Boş dizi, açılmayı bekleyen teklifleri kaldırır.

Bir oyuncu **Sohbete katıl** düğmesine bastığında kendi NPC görüşmesi açılır veya sürmekte olan görüşmeye girer. Her oyuncu bir görüşmeye katılabilir. İki görüşme aynı anda sürebilir ve ses ile altyazı ilgili katılımcılara ulaşır. Host görüşmeleri bitirebilir. Toplanıp tur gönderildiğinde açık görüşmeler kapanır.

`liveSceneResults[]` her NPC için ayrı döküm taşır. `participantIds` görüşmeye en az bir kez katılan karakterleri gösterir. Herkesin bilmesi gereken bilgiyi ortak akışta veya brifingde ver.

### Kampta NPC eşliği (`escort`)

Kampı ve krokisini kurarken bir canlı NPC kartına isteğe bağlı `escort` ekle. `tokenId` mevcut krokideki görünür `npc` veya `ally` jetonunu gösterir. `destinations` içinde en fazla 10 izinli hedefi benzersiz `id`, oyuncunun göreceği `label` ve kroki koordinatları `x`, `y` ile belirt.

```json
{
  "escort": {
    "tokenId": "danisma",
    "destinations": [{ "id": "arsiv", "label": "Arşiv", "x": 64, "y": 42 }]
  }
}
```

- NPC’nin fiziksel olarak gidemeyeceği hedefleri listeden çıkar. Nöbet, güven ve çekinceleri konuşma kartında belirt. Konuşmaya katılan oyuncu NPC’nin yakınındayken listeden eşlik isteyebilir.
- NPC kabul edebilir veya inisiyatifiyle reddedebilir. Kabul, daveti yapan oyuncu ile seçilen hedefe bağlıdır. **Birlikte yürü** komutunda köprü kapıları ve keşif kurallarını tekrar denetler. Başka oyuncuların jetonları kendi denetimlerinde kalır.
- `liveSceneResults[].escorts` ret, varış veya yarıda kalan yürüyüşü GM’e iletir. Yeni sahne, kapı açma ve sonuçları belirleme yetkisi GM’dedir.

## NPC Ses Hafızası (`writingAid.npcVoices`)
Oyuncu turu paketi, son 6 turda konuşan en fazla 3 NPC’den üçer replik örneği taşır. Alanlar `speaker`, `lastTurn`, `lines` ve biliniyorsa `npcId`. Köprü önce `continuity.recent`, sonra NPC kartındaki `lastLine`, ardından `npcVoices` alanını kullanır. Aynı NPC’nin repliği önceki bir alanda varsa sonraki alanda tekrarlanmaz. Ses örnekleri akışta daha önce okunan repliklerden gelir. Köprü, görev talimatı niteliğindeki replikleri ses örneği olarak tekrar taşımaz.
- O NPC'yi **aynı sesle** sürdür: aynı kelime dağarcığı, hitap biçimi, argo ya da resmiyet düzeyi, cümle uzunluğu, takıntılar. Marek dün "lan" diyorduysa bugün kibar bir memura dönüşmesin; tabii bunun hikâyesel bir sebebi yoksa.
- NPC önce oyuncunun son sözüne veya hamlesine karşılık verir. Görev brifingi verildiyse, oyuncu sorduğunda kısa bir hatırlatma yapabilir. Koşul değişince yalnız yeni bilgiyi söyle. Değişmeyen açık hedef `continuityPatch` notunda durabilir.
- Prova aracı yakın turlarda aynı görevin başka sözlerle yinelendiğine işaret edebilir. Not geldiyse yeni tepkiyi, ilişkiyi veya saha bilgisini koru; daha önce verilmiş yönlendirmeyi gözden geçir.
- Ses değişecekse (korku, yas, ihanet) bunu anlatıda **göster**, sessizce kaydırma.
- Aynı NPC'nin farklı yazımları (`MAREK (SÜRÜCÜ)`, `Marek`) tek kişi sayılır. Yine de `speaker` alanında tutarlı bir yazım kullan.
- **Kimlik ve sabit ses (v4.61):** Köprü her `npc`/`broadcast` repliğini kodeksteki NPC'ye bağlar (`npcId`): etiketteki ayırt edici ad kodeks adıyla eşleşir (`SUBAY KAEL (ESİR)` → `kael`). Unvanlar (subay, çavuş, asayiş, genç…) tek başına kimse sayılmaz. Emin değilsen bloğa `"npcId": "<kodeks id>"` yaz. NPC'yi aynı cevapta `codexAdd` ile ekliyorsan bağ o cevapta kurulur.
- **TTS sesi:** NPC'nin ilk aldığı ses hatırlanır ve etiket değişse de hep aynı kalır. İstersen ilk repliğinde ya da kodeks kaydında `"voice"` seç: hazır Gemini sesi (`Kore`, `Aoede`, `Leda`, `Fenrir`, `Orus`, `Charon`, `Puck`…) ya da `"kadın"`/`"erkek"`. Kodeksteki `voice` önce gelir; tanınmayan ad `gmNotes` ile döner. Kadın NPC'nin ilk repliği erkek sesle okunmasın diye etikete kadın olduğunu belli eden bir söz koy ya da `voice` yaz.
  **Cinsiyet (v4.93):** Köprü sesi NPC'nin cinsiyetine uydurur: kodeksteki `gender` ("kadın"/"erkek"), tanıdık ad (Suna, Elena, Marek…) ya da dosyada kendisini anlatan söz ("kadın ses", "yaşlı adam"). Yeni NPC'yi kodekse eklerken `codexAdd.npcs[].gender` yaz; özellikle lakaplı ya da adı cinsiyet belli etmeyen NPC'de (Kuzgun, Gölge). Belirsiz kalırsa köprü bir kez not düşer. Kodekse girmeden konuşan sesin (telsiz, yayın) cinsiyetini köprü bilemez: ilk repliğinde `voice: "kadın"` yaz. `voice` cinsiyet olarak da yazılabilir ("kadın", "female", "erkek sesi"); hazır ses adı yazarsan o ses sabitlenir ve çıkarımla değişmez.
- **Oyuncu karakterinin cinsiyeti (v4.96).** `rosterSnapshot[].gender` alanındaki `"kadın"` veya `"erkek"` seçimini hitaplarda ve karakterin görsel tarifinde kullan. Alan boşsa nötr hitap kullan ve görsel tarifinde cinsiyeti açık bırak.
- **NPC Duygu / Ruh Hali (`feedEntries[].mood`, isteğe bağlı):** `npc` veya `broadcast` bloklarına tek kelimelik `mood` (`gergin` | `öfkeli` | `korkmuş` | `alaycı` | `sıcak` | `kararlı` | `yaralı`) ekleyebilirsin. Yazdığında hem VN diyalog kutusunda ve sahne konuşmacı bandında renkli duygu rozeti/portre parıltısı görünür, hem de Gemini TTS seslendirme tonu (`speechMetadata.style`) aynı duyguyla konuşur. Nötr repliklerde boş bırak.

## Sahnedekiler & NPC Kartı (`writingAid.cast`, v4.69)
- **Sahnedekiler:** Yeni mekâna geçince ya da biri gelip gidince `scenePatch.cast: ["maya", "lukas"]` yaz (kodeks id'si ya da adı; liste baştan yazılır). Bu cevapta konuşan kodeks NPC'si kendiliğinden eklenir; mekân değişince liste sıfırlanır. Liste oyunculara gitmez.
- Tam bağlamdaki `writingAid.cast` sahnedeki NPC’leri taşır. Sonraki paketlerde `writingAid.castChanges` ile yeni NPC’ler ve değişen alanlar gelir. Kayıtta `id`, `name`, `trust`, varsa `role`, `status`, `card` ya da `needsCard`, `lastLine` ve `reaction` bulunur. Susan NPC’nin bağlamı korunur.
- NPC repliğini rolüne, güncel durumuna, güvenine ve kişisel amacına göre yaz. Krokideki `side` çatışma konumunu gösterir. Düşman ya da esir ekibe yararlı bilgi verirse, bunu neden yaptığı sözünden veya davranışından anlaşılabilsin. Açık gerekçesi bulunmayan yönlendirmeyi ekip için güvenilir bilgi gibi sunma.
- **Tutsak NPC.** `writingAid.cast` içindeki `custody` ve `cooperation` alanlarına bak. NPC’nin kişisel çıkarı, bildikleri ve riskleri talebe nasıl cevap vereceğini belirler. Koşul koyma, bilgi paylaşmayı reddetme, bekleme ve erişebildiği bir fırsatı değerlendirme seçeneklerini sahneye göre ele al. `offScene: true` oyuncunun andığı kişinin sahne listesinde olmadığını gösterir. Önce erişimi doğrula.
- `writingAid.offSceneCaptives`, sahne dışında kalan tutsakların son bilinen durumunu hamle paketine koyar. Zar paketinde önceki bilgiyi kullan ve gelen değişiklikleri uygula. Oyuncuların tutsak adını anması gerekmez. Gerçek kaçış fırsatı doğarsa NPC’nin imkânlarına ve niyetine göre girişime sen karar ver.
- **Gizli kaçış.** Oyuncuların henüz bilmediği başarılı kaçışı `npcCustodyPatch.escape: [{ npcId, note? }]` ile kaydet. Bu not yalnız GM’e `writingAid.hiddenNpcEscapes` altında gelir. Oyuncu dosyası son bildikleri durumu korur. Kaçış henüz öğrenilmediyse açık anlatı, kroki ve dosyayı oyuncuların bilgisine göre tut.
- **Nöbetçi müdahalesi.** Nöbetçi tutsağı girişim sürerken görürse oyuncuların hamlesini beklemeden onu durdurmaya çalışır. Sonucu koşullara göre sen belirle ve `npcCustodyPatch.intercept: [{ npcId, witness, outcome: "stopped" | "escaped", note? }]` ile kaydet. `stopped` tutsaklığı korur. `escaped` kaçışı ve müdahale eden nöbetçinin gözlemini birlikte kaydeder. Nöbetçi ekibe ulaşabiliyorsa aynı cevapta `report` ile haber verir. Ulaşamıyorsa haber sonraki GM paketinde bekler.
- **Kaçışın fark edilmesi.** Oyuncuların kaçışı öğrendiği açık anlatı ya da NPC repliğine bir `id` ver. `npcCustodyPatch.reveal: [{ npcId, evidenceId, status?, currentNotes? }]` içinde bu kimliği kullan. Köprü keşif kaydını doğrular ve dosyada **KAÇTI** durumunu açar. Sadece ekibin bu keşifte öğrendiği ayrıntıları ekle. Gizli `note` dosyaya kopyalanmaz.
- **Nöbetçi haberi.** Nöbetçi gerçekte kaçışı fark ettiğinde `npcCustodyPatch.notice: [{ npcId, witness }]` yaz. `witness` haberi verenin oyunculara duyurulacak adıdır. Haber ekipten uzaktaysa sonraki GM paketinde bekler. Nöbetçinin ekibe ulaşabildiğine karar verdiğin cevapta, oyuncuların sormasını beklemeden `npcCustodyPatch.report: [{ npcId, text, status?, currentNotes? }]` kullan. `text` ekibin duyduğu replik. Köprü repliği nöbetçinin adıyla akışa ekler ve dosyayı aynı güncellemede **KAÇTI** yapar. Bu yol için ayrı bir `feedEntries` veya `reveal` kaydı gerekmez.
- **Kart** `gm_secret/npcs.json › npcs[].card` içinden gelir (şema: `protokol/KAMPANYA.md`). `needsCard: true` ise kartı yok: arşivci alt ajanına yazdır. Kart sabittir; NPC'yi her sahnede kartındaki mizaç, ses, istek ve korkuyla oynat.
- **`reaction`:** Bu tur bir oyuncu o NPC'yi andı: ne yumuşatır, ne kızdırır ve sahnedeki yakınının bakışı ("Doğukan → Maya · sahnede Lukas: Maya için abi (korumacı)"). Yakın sahnedeyse **araya girer**: kaş çatar, laf atar, arkadan bir şey söyler.
- **İlişki iplikleri (`writingAid.npcThreads`):** Bir oyuncu aynı NPC'yi 5+ hamlede andı ama güven hiç değişmediyse gelir. O cevapta ipliği **ilerlet** (güven ±1, bir itiraf, ikili bir an) ya da NPC'nin ağzından **net kapat**. "Sonra konuşuruz" erteleme döngüsü yok.
- **Oda kuralı:** Flört, yakınlık ve ikili sahneler masanın ortasında oynanır; tarafların ikisi de oyuncuysa ikisinin de hamlesi olmadan ilişki ilerlemez. Romantik/cinsel yakınlıkta **kapalı kapı**: kapı kapanır, sahne sabaha ya da başka bir ana kesilir; ayrıntı yok. NPC kartında `romance` "kapalı" ise NPC nazikçe ama net reddeder.
- **Masa sınırları (`tableLimits`, v4.70):** Host belirler, her pakette gelir: `romance` = `acik` (flört ve yakınlık sahnede, cinsel ayrıntı yok) · `kapali_kapi` (varsayılan) · `yok` (romantik ilerleme yok; NPC flörtü nazikçe geri çevirir, bağ dostluk/güven olarak kalır). `lines` masanın kesin sınırlarıdır: hiçbir NPC, olay ya da anlatı onlara dokunmaz. Masa sınırı NPC kartındaki `romance`'tan önce gelir; Host değiştirince `gmNotes` ile haber gelir. **Sabit kural (v4.76, ayar değil):** romantik/cinsel yakınlık yalnızca erkek–kadın ya da kadın–kadın; erkek–erkek arasında asla yok (NPC'ler dahil: flört, ima, kıskançlık da yok). Erkekler arasındaki bağ yoldaşlık, kardeşlik ve güven olarak yazılır. `tableLimits.hint` her pakette bunu hatırlatır.
- **Rekabet → drama:** İki oyuncu aynı NPC'nin ilgisi, aynı ganimet ya da aynı karar için çekişirse bunu çözmeye çalışma; NPC'ye taraf tutturma, gerginliği sahneye taşı (kıskançlık, kısa bir söz düellosu, NPC'nin ikisine de farklı bir şey söylemesi). Mekaniği bozma, yalnız dramayı büyüt.


## Zorluk Dengesi (`writingAid.balance`)
Köprü son 12 gerçek d20 sonucunu inceleyerek bir gözden geçirme notu verebilir. İkna çekişmesi, kırılma ve boş tetik bu örnekleme girmez. En az 8 zar varsa ve başarı oranı **%80 ve üstü** ya da **%45 ve altıysa**, ya da DC'ler dar bir aralıktaysa pakete şu alan gelir: `{ rolls, successRate, avgDc, minDc, maxDc, level: "easy" | "hard" | "flat_low_dc" | "narrow" | "mono_stat", topStat, topStatShare, hint }`. Aynı uyarı 5 turda bir tekrarlanır.
- `easy`: Rutin ve sonucu belli hamlelerin gerçekten zar gerektirip gerektirmediğini gözden geçir.
- `hard`: Stres, siper, ortam ve hazırlık etkilerinin hem zarda hem DC’de sayılıp sayılmadığını kontrol et. Aynı engel ve koşullarda aynı DC’yi koru.
- `mono_stat`: Zarların en az %70'i aynı stattan (`topStat`, `topStatShare`). Hamlenin ne yaptığına bak: siperi tutmak, kapıyı omuzlamak GÜÇ; yorgunluk, soğuk, acı DAYANIKLILIK; ateş altında soğukkanlılık, bastırma ateşi KONTROL; ilk yardım, kilit, hack ZEKÂ; blöf, ikna KARİZMA. Başka bir uyarıyla birlikte gelirse metnin sonuna eklenir.
- `flat_low_dc` / `narrow`: Hamleler farklı engellere karşı yapılıyorsa zorlukları engellerin kendi koşullarına göre değerlendir. Aynı koşuldaki aynı engel eşik değerini korur (`protokol/MEKANIK.md` › Zorluk Kademeleri & Sonuç).
- Bu bir ölçüdür, emir değildir. Bilinçli bir çaresizlik sahnesi kuruyorsan devam et.
- Karne zar dengesini de gösterir.
