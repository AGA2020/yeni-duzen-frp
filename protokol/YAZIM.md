# EK — YAZIM YARDIMI AYRINTILARI

> Bu dosya `GM_PROTOCOL.md` çekirdeğinin ekidir. Çekirdek her tur geçerli kuralları taşır; bu ek yalnızca aşağıdaki konular gündeme geldiğinde okunur. Sürüm: çekirdekteki protokol sürümüyle birlikte güncellenir.

**Ne zaman oku:** Pakette `writingAid` alanlarından biri (`habits`, `tempo`, `recapDraft`, `callbacks`) ilk kez geldiğinde ya da oyuncu hamlesinde `style` / `speech` gördüğünde.

## Yazım Yardımı Alanları (`writingAid`)
- `writingAid`: Planlama malzemesi (bkz. `GM_PROTOCOL.md` › Yazım Döngüsü):
  - `quietPlayers`: Son 2+ GM turunda adı geçmeyen, yaşayan ve AFK olmayan oyuncular. Bu turda onlara bir an ayır.
  - `recentOpenings`: Son anlatıların ilk kelimeleri. Bu kalıplarla açma.
  - `habits`: Son hamlelerinde belirgin bir alışkanlık görünen oyuncular (`habit`, `count`, `examples`). Aynı alışkanlık en fazla 4 turda bir gelir. Kullanıp kullanmamak sana kalmış.
  - `tempo`: Sahne 4+ turdur ilerlemiyorsa (sayaç, çatışma veya sahne değişmediyse) gelir: `sceneTitle`, `turnsInScene`, `turnsSinceProgress`, `hint`. Bkz. **Tempo** (bu dosya).
  - `recapDraft`: Son "Önceki Bölümde" özetinden beri 3+ anı ve 6+ tur biriktiyse gelir: `sinceTurn`, `beats` (tur tur anılar), `hint`.
  - `callbacks`: Anı bankasından en fazla 2 eski anı (`id`, `turnsAgo`, `tone`, `players`, `text`). Bkz. **Anılar & Geri Çağırma** (bu dosya).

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
Aynı sahnede 4 veya daha fazla tur geçmiş, bu sürede hiçbir sayaç ilerlememiş ve çatışma durumu değişmemişse köprü tempo uyarısı verir. Uyarı devam ederse en fazla 3 turda bir tekrarlanır. Uyarı gelirse bu cevapta **bir şey olsun**: devriye yaklaşır, telsiz cızırdar, bir NPC sabrını kaybeder, hava veya ışık değişir, bir sayaç ilerler. Ya da sahneyi kapatıp yeni bir sahneye geç (`scenePatch.title`). Uzun sahne kendi başına kötü değildir; kötü olan, hiçbir şeyin değişmemesidir.

## "Önceki Bölümde" Taslağı (`writingAid.recapDraft`)
Son özetten beri yeterince anı biriktiğinde köprü bunları tur sırasıyla `beats` olarak verir. Bölüm veya sahne kapanışında bunları **kendi anlatıcı üslubunla** 4–6 cümlelik bir `recapPatch.summary` metnine dönüştür. Listeyi olduğu gibi kopyalama ve gizli bilgi ekleme. Taslak 4 turda bir tekrarlanır; özeti yazdığında sayaç sıfırlanır.

## Anılar & Geri Çağırma (`writingAid.callbacks`, `usedCallbacks`)
Köprü kendi çözdüğü unutulmaz anları otomatik kaydeder: doğal 20 ve doğal 1 zarları, kritik anda boşa düşen tetik, kırılma veya kırılmanın eşiğinden dönüş, ölümler, kazanılan ikna çekişmeleri, dolan tehlike/hedef sayaçları. En az 3 tur önce yaşanmış anılar oyuncu turu paketlerinde `writingAid.callbacks` olarak gelir.
- Uygun düşerse birini **NPC repliğinde veya anlatıda an**. Örnek: *"Geçen sefer de 'kontrolüm altında' demiştin, Kartal."*
- **Tonu gözet:** `dram` (ölüm, kırılma) anıları saygıyla anılır, alay konusu olmaz. `komik` ve `komik/acı` anılar takılmaya uygundur. `zafer` anıları moral verir.
- Bir anıyı kullandıysan cevabının üst düzeyine `"usedCallbacks": ["<id>"]` yaz. Kullanılan anı bir daha önerilmez ve host'un yazım karnesine işlenir.
- Anmak zorunlu değil. Zorlama bir gönderme, hiç anmamaktan kötüdür.

## Yazım Karnesi (Host)
Köprü oturum boyunca şunları sayar: aldığın üslup notları, karşılık bulan hamle oranı, sessiz oyuncu, alışkanlık ve anı önerilerinden kullandıkların, plan sızıntısı redleri. Host bunu Oturum Kayıtları penceresinde görür (`GET /api/writing-stats`). Amaç ceza değil, eşikleri ve önerileri ayarlamaktır.
