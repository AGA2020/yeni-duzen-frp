# EK — MEKANİK AYRINTILAR

> Bu dosya `GM_PROTOCOL.md` çekirdeğinin ekidir. Çekirdek her tur geçerli kuralları taşır; bu ek yalnızca aşağıdaki konular gündeme geldiğinde okunur. Sürüm: çekirdekteki protokol sürümüyle birlikte güncellenir.

**Ne zaman oku:** Stres/kırılma, siper, zırh, avantaj etiketleri, mermi ve silah yeterliliği, sayaçlar, ikna çekişmesi, envanter slotları veya çatışma inisiyatifi hakkında emin olmadığında. Köprü bu kuralların çoğunu kendisi uygular; çekirdekteki **Mekanik Kopya Kâğıdı** gündelik kullanım için yeterlidir.

## GM paketinde bağlam ve zar sonucu
- `contextMode: "full"` kadroyu (`rosterSnapshot`), sahnedeki NPC kartlarını (`writingAid.cast`), kurulu tetikleyicileri (`triggers`) ve krokiyi (`tacticalMap`) yeniler. Açılışta, protokol geçişinde veya bağlam istendiğinde gelir.
- `contextMode: "changes"` paketinde `rosterChanges`, `writingAid.castChanges` ve `triggerChanges` aynı şemayı kullanır. `upsert` içindeki kayıtları `id` ile eşleştir. Var olan kaydın yalnız gelen alanlarını değiştir, `unset` listesindeki alanları sil. Yeni `id` tüm kartı taşır. `remove` listedeki kimlikleri izlenen bağlamdan çıkarır. Değişim yoksa ilgili alan gelmez. `contextBaseRequestId` farkın hangi yanıtlanmış paketten hesaplandığını gösterir.
- `roll_result` paketi `resolvedRolls` ile o tur değişen bölümleri taşır. `rollFormat: "summary"` iken her zar özet olarak gelir (kim neyi denedi, doğal zar, toplam, zorluk, başarı derecesi ve sonuca etki eden mekanikler). Tam hesap dökümü gerekirse `node bridge/wait-for-turn.mjs --rolls [rollId]` çalıştır. Kroki farkı `tacticalMapChanges` alanındadır. `contextRemoved` artık etkin olmayan alanları listeler. Pakette yer almayan alanları son bağlamdan al. Ek zar isteği öncekinin yerini alırsa yeni paketin sonuçlarını esas al.
- Bekleyen isteğin tam kadro, kart, tetikleyici ve krokisini almak için `node bridge/wait-for-turn.mjs --context` çalıştır. Yalnız güncel tam kroki için `node bridge/wait-for-turn.mjs --map` kullan. Sonraki pakette tam bağlam için GM cevabına `"needContext": true` yaz. `"needBrief": true` kural özetini de getirir.
- Tam kural özeti oturumun ilk paketinde ve `"needBrief": true` isteğinde gelir. Aynı oturumda sürüm değişirse `protocolChanges` alanındaki değişiklikleri ve `reread` listesini kullan. Köprü, bu pakete geçerli bir cevap alınca aktarımı tamamlanmış sayar.

## 6 Stat (0–20 D&D Ölçeği) & Dinamik İrade (0–10)
- **Stat Ölçeği:** `str` (`GÜÇ`), `agi` (`ÇEVİKLİK`), `end` (`DAYAN.`), `int` (`ZEKÂ`), `cha` (`KARİZMA`), `ctrl` (`KONTROL`).
  - Nötr taban `10`; D&D zar modu `Math.floor((skor - 10) / 2)` → `6–7: −2`, `8–9: −1`, `10–11: 0`, `12–13: +1`, `14–15: +2`, `16–17: +3`, `18–19: +4`, `20: +5`.
  - **Ateşli silahlar:** `stat: "agi"` + `weaponId` (ağır yakın dövüş `str`; ikna & pazarlık `cha`; soğukkanlılık, kırılma & inisiyatif `ctrl`).
  - **Bölüm Terfisi:** Seçilen stat `+2` artar (maks `20`); `end` modu artarsa maksimum HP de otomatik artar.
  - **Geriye Uyum:** Eski v3.x 5-statlı yedekler yüklendiğinde köprü karakterleri otomatik v4.0 ölçeğine dönüştürür.
- **Dinamik İrade (`willpower`, 0–10 — tüm karakterler 10 başlar):**
  - | İrade | Durum | Etki |
    |---|---|---|
    | 7–10 | KARARLI | Normal kontrol |
    | 5–6 | TEREDDÜT | İçsel tereddüt; hikâyede zorlanma hissedilir |
    | 1–4 | SARSILMIŞ | İlkesine ters düşen ağır bir eylemde zor `ctrl` zarı iste. Başarısızlıkta donma, geri adım veya ters tepkiyi oyuncuyla birlikte oynat. |
    | 0 | ÇÖKÜŞ | Kontrol anlık kırılır. Oyuncuyla o tepkiyi oynat. İlk anlamlı toparlanma İradeyi 1'e çıkarır. |
  - **İrade olayları** `playerPatches[id].willpowerEvent` ile işaretlenir. Köprü puanı uygular. Bir sahneyi aynı olayı tekrarlayarak birkaç tura bölme. Zarlar ve kamp etkinliği seçimleri İrade puanını değiştirmez.
    - `compromise` (−1) oyuncu kendi ilkelerinden birinden bilinçli ve ağır bir ödün verdiğinde. Örneğin ekip arkadaşını bırakmamayı ilke edinmiş biri onu kurtarabilecekken bile isteye bırakır.
    - `shock` (−2) karakteri derinden sarsan bir kayıp, travma veya ihanette.
    - `stand_by_principle` (+1) oyuncu önemli bir bedeli göze alıp kendi ilkesine bağlı kaldığında. `reflection` (+1) oyuncu yaşadığı sarsıntıyla anlamlı bir sahnede yüzleştiğinde. Bir kamp sahnesi bu fırsatı verebilir.
  - **Görev başına karakter başına en fazla +1.** `rosterSnapshot[].willpowerRecovered` hakkın kullanıldığını gösterir. Paketteki `missionId` görev sürerken aynı kalır. Yeni bir görev gerçekten başladığında cevabın üst düzeyine `"missionId": "gorev-2"` gibi yeni ve benzersiz bir kimlik yaz. Sahne değişimi, dinlenme ve oturumu kapatıp açma bu hakkı yenilemez. Bir değişiklik yapılana kadar mevcut görev `mevcut` kimliğini kullanır.
  - **Karakter ilkeleri.** `principles` dizisini kadro bağlamından al. İlgili ilkeyi oyuncunun kendi yazdığı anlamıyla kullan. Niyet belirsizse masada sor. Bir karar birden çok ilkeye dokunsa bile karakter başına tek `willpowerEvent` uygula.
  - **İradenin yüzü (v4.68, `writingAid.willpower`):** Köprü iradesi sarsılan oyuncuları her tur verir: `{ name, willpower, tier, sign, ask, whisper? }`. SARSILMIŞ ve ÇÖKÜŞ **her tur** gelir: o turun anlatısında karakteri bir anla göster (bir cümle yeter). TEREDDÜT yalnız o kademeye indiği tur gelir. `sign` mizaca göre dışa vurumdur (İyicil: kendini suçlar, gözleri dolar · Pragmatik: donar, plana tutunur · İdealist: öfkeyle patlar · İntikamcı: gereksiz sertlik · Alaycı: şakası sertleşir · Kötücül: paranoya); örnektir, kalıplaştırma. `whisper` varsa kademe yeni düştü: o oyuncuya `whispers` ile 1–2 cümlelik **iç ses** yaz (`from: "İÇ SES"`, ikinci tekil, sırsız). Yazmazsan köprü bir sonraki pakette hatırlatır. Oyuncular da kademeyi portrede görür (amber/kırmızı çerçeve, titreme, gri).

## Sınıf Pasifleri & Yeni Zar Etiketleri (Köprü Otomatik Uygular)
- Her sınıfın 1 imza pasifi vardır (`rosterSnapshot[].classPassive`) ve köprü zar çözümlerken bunları **kendisi** uygular — GM yalnızca doğru `tags` (ve savunma zarında `defense: true`) eklemelidir:
  - **Gazi (`veteran`):** Basit, Uzman Ateşli ve Uzaylı/Enerji silahları dahil **tüm silahlara** tam yeterlilik (hiçbir silahta dezavantaj almaz).
  - **Eşkıya (`outlaw`):** Sivillere ve düşük seviye düşmanlara (mekanik/dron/uzaylı hariç) tehdit/gözdağı zarlarında (`tags: ["intimidate"]`) otomatik **Avantaj (`2d20↑`)**.
  - **Sokak Çocuğu (`infiltrator`):** Kilit açmada (`lockpick`) doğuştan **Avantaj (`2d20↑`)** · El çabukluğu (`sleight`) ve gizlilikte (`stealth`) **+1**.
  - **Hacker (`techie`):** Hack (`hack`) ve tamirde (`repair`) eşyasız bile **Avantaj (`2d20↑`)** · Uzaylı silahlarına yeterli.
  - **Sıhhiye (`medic`):** İlk yardım zarlarında (`tags: ["first_aid"]`) stres ne kadar yüksek olursa olsun **stres cezası almaz** ve **+1** alır.
  - **Kaçakçı (`smuggler`):** Blöf (`bluff`) ve kaçış/sürüşte (`escape`) **+1**.
  - **Firari Asayiş (`defector`):** Basit + Uzman Ateşli Silahlar'a yeterli · Blöf (`bluff`) zarlarında **+1**.

## Stres Kuralları (Köprü Otomatik Uygular)
| Stres | Durum | Etki |
|---|---|---|
| 0–4 | SAKİN | Yok |
| 5–7 | GERGİN | KONTROL (`ctrl`) dışındaki zarlarda −1 |
| 8–9 | PANİK EŞİĞİ | Tüm zarlarda −2 |
| 10+ | KIRILMA | Köprü otomatik **Kırılma zarı** açar (`ctrl` / KONTROL, Zorluk 12, stres cezası yok) |

- **Kırılma zarı:** Başarılıysa stres `maks - 2`'ye iner (varsayılan 8). Başarısızsa rastgele bir etki (`KIRILMA: Donma` / `Kaçış` / `Öfke` / `Kapanma`) `statusEffects`'e eklenir ve stres `maks - 4`'e iner (varsayılan 6). Bu etkiyi anlatıda oynat; geçince `statusEffectsRemove` ile kaldır.
- **Yüksek Dayanıklılık Ödülü (`DAYAN.` modu `+3 / +4 / +5`):** `end` skoru `16–17` (`+3`) → maks stres **11**, can çekişme **3 tur**; `18–19` (`+4`) → maks stres **12**, can çekişme **3 tur**; `20` (`+5`) → maks stres **13**, can çekişme **4 tur**. Köprü bunu otomatik uygular ve `rosterSnapshot[].maxStress` / `bleedOutTurns` içinde bildirir.
- **Vicdan yükü:** Ağır bir tavizin anlık baskısı varsa `compromise` olayına ek olarak +1/+2 stres uygulanabilir. İrade 4 veya altındaysa oyuncunun yeni bir ağır taviz hamlesinde zor `ctrl` zarı iste.
- **Otomatik stres:** Doğal 1 atan oyuncu +1 stres alır. Bir oyuncu KIA olunca (`alive: false`) ayakta kalan herkes +2 stres alır.
- Stresi `stressDelta` ile kendin de artırabilir veya azaltabilirsin (dehşet verici sahne +1/+2; dinlenme, ağrı kesici, moral −1/−2). Maks strese ulaşan herkes için Kırılma zarı otomatik açılır ve faz `awaiting_roll` olur.
- `rosterSnapshot` içinde her oyuncunun `stressTier`, `willpower`, `willpowerTier` ve `statMods` alanları; `resolvedRolls` içinde her zarın `stressPenalty` alanı bulunur.

## Siper Kuralları (Konum, Beyan Değil)
Oyuncu siperini kendisi **seçemez**; sadece bu tur nereye geçmeye çalıştığını (`coverIntent`) beyan eder. Gerçek siperi (`cover`) köprü ve sen belirlersiniz.

| Siper | Gelen hasar (`hpDelta` < 0) | Kaçınma / konumu koruma zarı | Ateşli silah (`fireMode` + `weaponId`) |
|---|---|---|---|
| Açıkta | — | — | — |
| Yarım | −1 | +2 | — |
| Tam | −2 | +4 | −2 (kısıtlı görüş) |

- **Sahne siperi sunar:** `scenePatch.coverAvailable` (`"none"`, `"half"`, `"full"`) o anda ulaşılabilecek en iyi siperi belirler. Belirtmezsen `"half"` sayılır; **tam siper için mutlaka açıkça `"full"` yaz**. `scenePatch.coverNote` ile neyin siper olduğunu yaz (ör. `"Yarım: devrik otobüs · Tam: beton bariyer"`). Oyuncu arayüzü sahnenin sunmadığı seviyeyi seçtirmez.
- **Cevabın uygulanınca siper şöyle belirlenir:**
  1. `playerPatches[id].cover` verdiysen o geçerlidir (kuşatıldıysa `"open"`, duvara ulaştıysa `"full"`). Sahne sınırına takılmaz.
  2. Aynı oyuncuya `coverOnSuccess` taşıyan bir zar istediysen siper o zarın sonucuna kalır: başarıda o siper alınır, başarısızlıkta mevcut siper korunur.
  3. Hiçbiri yoksa oyuncunun `coverIntent`'i uygulanır.
  4. Her durumda sonuç sahnenin `coverAvailable` sınırına indirilir (1. madde hariç). Ölüler açıkta sayılır.
- **Hasar azaltma** oyuncunun düşman ateş ettiği andaki siperine göre yapılır, yani bu cevaptaki siper değişikliğinden *önceki* siperine göre. Kuşatma, patlama, gaz ve yukarıdan atış gibi durumlarda `playerPatches[id].ignoreCover: true` ile azaltmayı kapat. Azaltma akışa "SİPER" satırı olarak yazılır.
- Riskli bir savunmada oyuncunun yöntemine göre `defenseReaction` seç. Kaçınma (`"evade"`) ve konumu koruma (`"hold"`) siper bonusu alır. Bir şok ya da darbe zaten oyuncuya ulaştıysa kullanılan direnme (`"endure"`) zarı siper ve görüş bonusu almaz. İki ateş türüne de tam siper cezası uygulanır.
- **Sipere koşmak:** Tehlikeli bir koşuysa `{ "stat": "agi", "coverOnSuccess": "full", ... }` zarı iste.
- Inbox paketinde `coverAvailable`, `actions[].cover` / `actions[].coverIntent` ve `rosterSnapshot[].coverIntent` bulunur.

## Eşyalar, Avantaj ve Mermi (Köprü Otomatik Uygular)
Eşya kuralları `docs/items.js` dosyasında tanımlı; köprü ve oyuncu arayüzü aynı dosyayı kullanır.

- **Kullanılabilir eşyalar** (Sargı Bezi, Travma Çantası, Ağrı Kesici, Sinyal Bozucu, Duman): Oyuncu tur içinde "Kullan" der ve hedef seçer (kendisi ya da bir arkadaşı). Etki **tur sana gönderilirken** uygulanır: HP, stres ve durum etkileri değişir, kullanım hakkı düşer, biten eşya envanterden silinir. Inbox'taki `actions[].itemUse` alanında sonucu görürsün; HP'yi tekrar ekleme.
  - Travma Çantası can çekişen (HP 0) birini ayağa kaldırabilir; sargı bezi kaldıramaz.
  - Sinyal Bozucu ve Duman ekibe **o tur** için avantaj verir (`squadEffects`): bozucu `stealth`, duman `stealth` ve `escape` etiketli zarlarda. Etki bir sonraki tur gönderilince biter.
- **Zırh:** Yelek gelen her isabeti 1 azaltır ve siperle toplanır. Zırh delici mermi, gaz veya patlama gibi durumlarda `playerPatches[id].ignoreArmor: true` ile kapat.
- **Avantaj / dezavantaj (2d20, yüksek ya da düşük olan):** Zara `"advantage": true` veya `"disadvantage": true` ekle. İkisi birden varsa birbirini götürür. Zara **etiket** de verebilirsin (`"tags": ["bluff"]`); oyuncunun eşyası o etikete avantaj sağlıyorsa köprü bunu kendisi uygular:
  - `bluff` (blöf): Sahte Geçiş Kartı
  - `lockpick` (kilit): Maymuncuk, Bypass Kiti
  - `hack`, `repair` (tamir): Bypass Kiti
  - `stealth` (gizlilik), `escape` (kaçış): o tur kullanılan Sinyal Bozucu / Duman
- **Destek Ver (Yardım Et / Assist — Köprü Otomatik Uygular):** Bir oyuncu hamle kutusundaki `🤝 Destek` seçicisiyle hayattaki bir takım arkadaşına destek olmayı seçebilir (`actions[].assistTarget` / `assistTargetName`). Köprü destek alan oyuncunun bu turdaki **ilk zarına +2** ekler (her ek destekçi +1, en çok +3; kırılma zarı ve ikna çekişmesi hariç). Destek artık Avantaj değildir; avantajı yalnız eşya ve durum verir. **Gergin sahnede** (çatışma sürüyor ya da dolmamış bir tehlike sayacı var) destek veren oyuncu dikkatini böldüğü için **+1 stres** öder; köprü bunu zar çözülürken uygular ve akışa `DESTEK BEDELİ` yazar. GM destek için ayrıca bonus ya da `"advantage": true` yazmaz; yalnızca iki karakterin eşgüdümlü hamlesini anlatıya yedirir.
  - **Yakınlık (v4.65):** Destek en çok **10 m** uzaktaki arkadaşa gider (kroki jetonları arası, destekçinin bu turki hareketinden sonra). Uzaktaysa köprü desteği düşürür ve akışa `DESTEK ULAŞMADI` yazar; pakette `assistTarget` gelmez. Krokide jeton yoksa sınır yoktur.
  - **Takım desteği (v4.65):** `actions[].assistTarget: "team"` (`assistTargetName: "Takım"`): oyuncu kime gerekeceğini bilmeden "arkanızdayım" der. Sen zar isteyince köprü desteği, destekçinin kendisi dışındaki, 10 m içindeki **ilk arkadaşın zarına** bağlar; önce henüz desteği olmayan oyuncunun zarı. Akışa `DESTEK` notu düşer, `squadEffects[]` içinde `team: true, forRollId` görünür. Zar istemezsen destek boşa gider. Anlatıda destekçinin o zarda ne yaptığını göster.
- **Ortak Araç / HQ Kasası (`stashPatch`):** Ekibin HQ cephaneliğinde veya Marek'in minibüsünde ortak bıraktığı/paylaştığı teçhizat deposudur (`state.stash` ve inbox paketindeki `stash` özeti).
  - Şema: `"stashPatch": { "label": "İstasyon 9 Cephaneliği", "accessible": true, "add": [{ "id": "smoke", "name": "Duman Bombası", "type": "tool", "uses": 2 }], "remove": ["eski_esya"] }`.
  - **Erişim Kuralı (Sihirli Sandık Yasağı):** Ekip HQ'da, güvenli evde veya aracın yanındayken `accessible: true` tut — oyuncular 5 slotluk teçhizatlarını görev rotasına göre `🚐 Kasaya` / `📤 Al` ile değiştirebilir (köprü 5 slot sınırını korur; çok kullanımlı sarf eşyalarından tek seferde 1 adet alınır). Ekip yaya olarak düşman bölgesine/tünele girdiğinde **`accessible: false`** yap; kasa yalnız görüntülenir, sahadan eşya çekilemez.
- **Eşya Bırakma / Zulalama (`drop-item`):** Kasa erişilebilir değilken oyuncular 5 slotlu envanterde yer açmak için görev belgeleri (`type: "intel"`) dışındaki eşyaları `📦 Bırak` ile elden çıkarabilir.
- **Mermi:** Ateş zarına eldeki `weaponId` ve gerekiyorsa `ammoCost` yaz. Köprü iki ateş türünde de mermiyi düşürür. Şarjör yetmiyorsa sonuç otomatik başarısız olur. El ile `ammoDelta` şarjör bulma gibi ayrı olaylar içindir.
- **Basit vs. Uzman Silah Yeterliliği (Köprü Otomatik Uygular):**
  - **Basit silahlar** (`makarov`, `pistol9`, `shotgun`, `bayonet`, `crowbar` veya `tier: "simple"`): Herkes cezasız kullanır.
  - **Uzman silahlar** (`ak47`, `m4`, `silenced22` veya `rules: { weaponTier: "expert", proficiency: "expert_military" | "expert_alien" }`): Yeterlilik gerektirir. Yeterliliği olmayan bir oyuncu uzman silahla ateş ettiğinde köprü otomatik **Dezavantaj (`2d20↓`)** uygular.
  - **Sınıf yeterlilikleri:** `veteran`, `defector`, `infiltrator` → `expert_military`; `techie` → `expert_alien`; `smuggler`, `medic` → başlangıçta yalnızca basit silahlar (`sharpshooter` perki veya `playerPatches[id].proficienciesAdd: ["expert_military"]` ile sonradan yeterlilik kazanılabilir).
  - `rosterSnapshot[].loadout.weapons` içinde her silahın `tier` ve `proficient` bilgisi görünür.
- **Yeni eşya verirken** kendi kuralını ekleyebilirsin: `inventoryAdd: [{ "id": "adrenalin", "name": "Adrenalin İğnesi", "type": "med", "uses": 1, "rules": { "use": { "stress": -3 }, "target": "any" } }]`. `rules` şeması `docs/items.js` dosyasının başındaki açıklamada yer alıyor.
- **Masadan kalkan oyuncu:** Host, bekleyen bir zarı o oyuncunun yerine atabilir. Zarı yine köprü attığı için sonuç adil kalır.

## Zorluk Kademeleri & Sonuç (Köprü İzler)
- **Zar açıklaması ve tur numarası (v4.88):** Oyuncu zar kartında `reason` alanını görür. Alanın adı `label` değil `reason`; yazmazsan kartta "Kritik kontrol" görünür. Zar isteyen cevapta `turnNumber` aynı kalır. Zarları çözen ya da yeni hamle isteyen cevapta bir artar. Zarları çözen cevapta turu artırmazsan köprü artırır ve sana not düşer.
- **Kademe (`pendingRolls[].tier`):** Her zara `dc` ya da `tier` yaz. Kademe DC'nin anlamıdır; aynı sahnede bile işin riskine göre değişir:
  | Kademe | DC | Ne zaman | Örnek |
  |---|---|---|---|
  | `kolay` | 8–11 | Basit engel, sonucu belirsiz | Sıkışmış mandalı açmak |
  | `orta` | 12–14 | Belirgin direnç veya olağan güvenlik | Sağlam mekanik kilidi maymuncukla açmak |
  | `zor` | 15–17 | Güçlü engel veya uzmanlık gerektiren iş | Çift emniyetli kilidi açmak |
  | `ölümcül` | 18–20 | Olağanüstü engel, bedeli ağır | Bağımsız güvenlik katmanlarını tek hamlede aşmak |
  Sonucu belli işte **zar isteme**. Kademe tek başına verilirse sırasıyla 10, 13, 16 veya 19 kullanılır. Açık `dc` 1–30 arası tam sayı olmalı. Kademe ile geçerli DC çelişirse yazdığın DC kullanılır ve not gelir. Prova ve köprü, geçerli zorluk içermeyen sabit hedefli zar cevabını düzeltmen için iade eder. İkna çekişmeleri iki zarın toplamını karşılaştırır.
- **Tutarlılık:** Önce kilidin kalitesi, güvenlik katmanı veya aşılması gereken mesafe gibi somut engeli değerlendir. Aynı hamle aynı koşullarda aynı eşiğe sahip olsun. Örneğin sıradan bir kilit aynı kaldığı sürece eşiği koru; doğru anahtar kapıyı açıyorsa zar isteme. Karakterin becerisi, stres, siper, destek ve köprünün uyguladığı ortam etkileri zar toplamında görünür. DC’yi ancak engelin kendisi veya köprünün hesaba katmadığı koşul değişirse değiştir ve oyuncuya görünen farkı `reason` alanında açıkla.
- **Denge (`writingAid.balance`):** Son zarların başarı oranı ve zorluk dağılımı geriye dönük gözden geçirme içindir. Sonuçlar, tekrarlanan bir engelin eşiğini değiştirme gerekçesi sayılmaz.
- **Kademeli sonuç (`resolvedRolls[].result.outcome`):**
  - `critical` (doğal 20) ve `strong` (DC'yi 5+ geçti): istediğini alır **ve** ekstra bir kazanç: zaman, bilgi, avantaj, düşman sendeler, sessiz kalır.
  - `success`: istediğini alır.
  - `near_miss` (1–2 eksik, `softFail: true`): hedefe ulaşamaz ve hafif bir bedel öder. Gecikme, küçük bir ses veya sıyrık gibi sonucu anlat.
  - `fail` (3+ eksik): hedefe ulaşamaz ve tam bedeli öder. `critical_fail` (doğal 1): işler kötüleşir, köprü +1 stres verir.
- **Her ıskalamanın bir bedeli olur.** Başarısızlık hikâyeyi ilerletir ama bir şey götürür: hasar (`hpDelta`), stres, irade, mermi ya da eşya, tehlike sayacı (`clockPatch.tick` ya da zarda `clockOnFail`), takviye (`enemiesAdd`), savunma zarı. Köprü son 6 başarısız zardan en az 4'ü görünür bir bedel getirmediyse `gmNotes` ile uyarır. Yalnız anlatıda kalan bedel ("kapı kilitli kaldı") sayılmaz; masaya yansıt.

## Ortam Koşulları (`scenePatch.conditions` — Köprü Otomatik Uygular)
- Sahnenin havasını ve ışığını yaz: `"conditions": ["sis", "karanlık"]` (en çok 3; Türkçe ya da İngilizce: fog, dark, rain, storm, smoke, crowd, snow). `[]` temizler. Yeni sahnede yazmazsan öncekiler sürer ve köprü not düşer.
- Köprü etkiyi zara kendisi ekler, toplam ±3 ile sınırlı; zar satırında `[Ortam: 🌫️ Sis −2]` görünür. Aynı sebeple DC'yi ayrıca yükseltme, `disadvantage` da verme.
  | Koşul | İki ateş türü (`fireMode` + `weaponId`) | Gizlilik (`tags: stealth`) | İnce iş (kilit, hack, tamir, ilk yardım) | Koşu/tırmanma (silahsız `agi`/`str`) | Kaçınma / konumu koruma |
  |---|---|---|---|---|---|
  | Sis | −2 | +2 | | | +1 |
  | Karanlık | −2 | +2 | −1 | | +1 |
  | Yağmur | −1 | +1 | | | |
  | Fırtına | −2 | +1 | | −1 | |
  | Duman | −2 | +2 | | | +1 |
  | Kalabalık | −2 | +2 | | | |
  | Kar / Buz | | −1 | | −2 | |
- Sisli sahnede belirli düşmana atışta `pendingRolls[].targetTokenId` alanına kroki jetonunun id’sini yaz. Köprü aynı katta, 2 m veya daha yakında, atanın görüşünü tam engel kesmiyorsa ve hedef gizli değilse yalnız sisin atış cezasını kaldırır. Hedef veya konum doğrulanamazsa ceza kalır. Bastırma, diğer ortam koşulları, siper, zırh ve hasar değişmez.
- Koşullar iki yönlüdür: sis ekibin de düşmanın da işini zorlaştırır. Düşmanın ateşini anlatırken aynı koşulu hesaba kat.

## Sayaçlar (Clocks)
Baskıyı ve uzun hedefleri görünür kılmak için sahnenin altında dilimli sayaçlar kullan.
- `kind: "danger"` (kırmızı): dolunca kötü bir şey olur (Alarm, Takviye, Dron taraması).
- `kind: "progress"` (mavi): dolunca hedef tamamlanır (Kapıyı kırmak, Sinyali çözmek).
- `clockPatch` ile yönet:
  ```json
  "clockPatch": {
    "add": [{ "id": "alarm", "label": "Alarm", "kind": "danger", "segments": 6, "desc": "Dolarsa asayiş takviyesi gelir." }],
    "tick": { "alarm": 1 },
    "set": { "door": 3 },
    "remove": ["eski_sayac"]
  }
  ```
- **Tehlikenin sonucu baştan belli olsun:** `danger` sayacını açarken neyin ilerleteceğini ve dolunca neyin değişeceğini belirle. Ekibin fark edebileceği riski `desc` ve sahne anlatımında karar verilmeden önce göster; gizli nedenleri ve planları açıklama. Bir fırsatın kapanması `danger`, o fırsattan yararlanmak için yapılan iş `progress` sayacıdır. Gerekmedikçe ikisini birden açma.
- **Dolunca aynı sahnede uygula:** Rota kapanması, hedefin erişilemez olması veya takviyenin sahneye girmesi gibi somut değişikliği göster ve gerekiyorsa mevcut durum yamalarını kullan. Dolumu bu cevapta sen verdiysen sonucu bu cevapta göster; zar veya olay doldurduysa sonucu bir sonraki GM cevabında, yeni oyuncu hamlesi istemeden önce göster. Uyarı anonsu tek başına sonuç değildir. Oyuncular tehdidi gerçekten önlediyse nedenini göster ve sayacı kaldır. Dolmamış tehlike sayacını kaldırmak ya da açık tehlikeyle sahne değiştirmek köprüde uyarı üretir.
- Bir zara sayaç bağla: `pendingRolls` öğesine `"clockOnFail": "alarm"` (başarısızlıkta ilerler) veya `"clockOnSuccess": "door"` (başarıda ilerler) ve isteğe bağlı `"clockTicks": 2` (varsayılan 1, en fazla 4) ekle. İkna çekişmelerinde sayaç ilerlemez.
- Köprü dolumu "SAYAÇ DOLDU / HEDEF TAMAMLANDI" olarak duyurur; kurgu sonucunu kendisi uygulamaz. Inbox paketindeki `clocks` alanı güncel durumu gösterir. Sonucu çözülen sayacı `remove` ile kaldır.

## Kamp Aşaması (`campPatch`, v4.72 — Köprü Otomatik Uygular)
Tehlikeden uzak, güvenli bir yerde (sığınak, metro deposu, terk edilmiş çiftlik) nefes aldır. Bir oturumda en çok bir kamp; çatışma ya da açık tehlike varken kamp kurma.
- **Aç:** `campPatch: { "open": { "label": "Terk edilmiş metro deposu" } }`. Kapat: `campPatch: { "close": true }`; sahne değişince kamp kendiliğinden toplanır. Kamptan çıkış kalkış noktasıyla olur (`departurePatch.open`, `protokol/YAZIM.md`).
- **İlk hamleden önce kroki:** Aynı mekânda kullanılabilir kroki varsa onu koru. Yeni mekâna varışta `campPatch.open` ile aynı cevapta `tacticalMapPatch: { "replace": true, ... }` gönder. Yerleşim veya jetonlar koordinatlarıyla hazır olmalı. Köprü kampı krokiyle birlikte açar, zemin görselini beklemez.
- **Sayaçlar durur:** Kamp açıkken tehlike sayacının ilerlemesi (`clockPatch.tick`/`set`, zardaki `clockOnFail`) uygulanmaz; köprü uyarır. Kampı bozan bir tehlike geliyorsa önce kampı kapat.
- **Etkinlikler:** Her oyuncu tur başına bir etkinlik seçer; köprü uygular ve `actions[].campActivity` (`kind`, `targetName`, `effect`) olarak verir:
  - `dinlen`: −2 stres (köprü uygular).
  - `sohbet` (NPC): `camp.chatTargets` kampta konuşulabilecek kişileri gösterir. Görünür NPC jetonları otomatik eklenir. Krokide jetonu olmayan, kampta bulunduğu oyuncularca bilinen kişileri `campPatch.chatNpcIds: ["npc_id"]` ile bildir. Bu liste değiştiğinde tamamını gönder, boş listeyle kaldır. NPC'nin kartıyla baş başa bir sahne oynat. İyi geçerse `trustDelta: +1` (kamp başına NPC başına en çok bir kez); bir sırrın ucu, bir anı, bir rica.
  - `sorgula` (tutsak): Kamp açılırken ve erişim değiştiğinde, oyuncuların görüşebileceğini bildiği tutsakların kodeks kimliklerini `campPatch.interrogationNpcIds: ["npc_id"]` ile bildir. Boş liste erişimi kapatır. `camp.interrogationTargets` oyunculara açık hedeflerdir. `actions[].campActivity.kind: "sorgula"` bir görüşme isteğidir. Nöbetçi izin veriyor mu ve tutsak cevap veriyor mu, sahneye ve NPC'nin çıkarına göre sen belirle. Köprü güven, bilgi ve zar sonucu vermez. Gizli kaçışlarda son bilinen erişim korunur. Oyuncular sorguya gidip kaçışı öğrenirse `npcCustodyPatch.reveal` ile, nöbetçi haber verirse `npcCustodyPatch.report` ile kaydet.
  - `tamir`: somut bir kazanç ver: `ammoDelta`, kullanım (`uses`), araç/siper onarımı, bir eşyaya küçük bir düzeltme.
  - `antrenman` (stat): o statla atılan sonraki zara +1 (köprü uygular, tek sefer).
  - `ikili` (oyuncu): iki karakter arasında kısa bir sahne. İkisi de birbirini seçtiyse köprü ikisine −1 stres verir. Tek taraflıysa kısa bir an yeter.
- **GM:** Pakette `camp: { label, rounds, hint }`. Her etkinliğe kısa bir sahne ver; kamp boyunca 1–2 **tehlikesiz** kamp olayı (eski bir anı, bir itiraf, bozuk telsizde bir ses, NPC'ler arası bir sürtüşme). 3 turdan sonra kampı toparla.

## İkna ve Kritik Çelişkilerde İkna Çekişmesi
- **NPC ile görüşme.** Bir oyuncu veya ortak teklif sunan ekip, sonucu belirsiz bir ikna, pazarlık ya da blöf yaptığında normal `stat: "cha"` zarı iste. Niyeti ve oyuncunun kestirebildiği riski önce göster. Başarı bilgi, güven ya da erişim sağlayabilir. Kaçırılan fırsat, değişen NPC tavrı (`trustDelta`) veya şüphe sayacının ilerlemesi (`clockOnFail`) gibi bir bedel sahneyi somut biçimde değiştirir. Küçük bir risk küçük kalır. Çatışma ancak sahnedeki koşullar onu doğuruyorsa başlar.
- **İkna Çekişmesi AÇILIR (`contested: true`, `stat: "cha"`, `statLabel: "KARİZMA"`):**
  - Oyuncular bölünemez bir grup kararında karşı karşıya geldiğinde, aynı NPC'ye birbirini dışlayan teklifler sunduğunda veya çelişkili hamleler görevi ya da tüm ekibin güvenliğini geri dönülmez biçimde tehlikeye attığında.
  - GM, çakışan (veya tehlike yaratan hamleye müdahil olan) tüm oyunculara `contested: true` KARİZMA zarı açar. Kişisel KARİZMA modu, stres cezası ve varsa GM'in verdiği `advantage` / `disadvantage` köprüde otomatik uygulanır.
  - En yüksek toplam (`1d20 + KARİZMA modu + bonus/ceza`) kararın yönünü belirler. En yüksek skorda 2+ oyuncu berabere kalırsa `gm-bridge.mjs` otomatik olarak **sadece berabere kalanlara tekrar zar** açar; tek kazanan çıkınca GM'i uyandırır.
  - **Hikâyesel oynatım:** Kaybeden oyuncunun fevri hamlesi yapay bir "yasak" gibi değil, sahne içinde doğal biçimde çözülür (ör. kazanan takım arkadaşı son anda kolundan tutup silahı indirir ya da sert bir ikazla vazgeçirir).
- **İkna Çekişmesi AÇILMAZ (Serbest Bireysel Hareket):**
  - Oyuncuların tek başına yapabileceği hamlelerde herkes serbestçe hareket eder. Belirsiz bir bireysel NPC iknası normal Karizma zarıyla çözülür.
  - Örnekler: Çatışma başladıktan sonra her oyuncunun kendi taktik hamlesine karar vermesi; plan dahilinde ekibin etrafa dağılması; ikiye ayrılan bir tünelde her oyuncunun hangi kola gideceğini kendisinin seçmesi.

## 5 Slotlu Taktik Envanter & Çatışma İnisiyatifi (`combatPatch`)
- **5 Slotlu Envanter Kuralı:**
  - `1: Ana Silah` — Herhangi bir silah (büyük, küçük, yakın, uzak fark etmeksizin).
  - `2: Yan Silah` — Tabanca veya küçük yakın dövüş silahı (`bayonet`, `crowbar`, `type: "melee"`). Özel kimlikli tabanca eklerken `type: "weapon"` ve `slot: "sidearm"` kullan. Slot alanı eksik eski kayıtlarda köprü tabancayı adından da tanır.
  - `3, 4, 5: Ekipman` — En fazla 3 adet tıbbi/taktik/patlayıcı ekipman (`type: "med"` veya `"tool"`).
  - Giyilen zırhlar (`type: "armor"`) ve belgeler/anahtarlar (`type: "intel"`) 5 aktif slottan yemez; özel düşmanlar (ör. uzaylı boss'ların organik uzuvları/silahları) bu insan teçhizat sınırından muaftır.
  - Köprü ekip içi `transfer-item` sırasında 5 slot kapasitesini otomatik denetler; `rosterSnapshot[].loadout.slots` her oyuncunun doluluk durumunu gösterir.
- **Çatışma İnisiyatif Mekaniği (`combatPatch`):**
  - Aksiyon / çatışma başladığında cevabına `combatPatch` ekle:
    ```json
    "combatPatch": {
      "active": true,
      "enemies": [
        { "id": "pk_1", "name": "Asayiş Çavuşu", "ctrl": 14 },
        { "id": "drone_1", "name": "Tarama Dronu", "ctrl": 16 }
      ]
    }
    ```
  - Köprü, yaşayan ve aktif oyuncular, çatışmaya katılan dost NPC’ler ve aktif düşmanlar için **`1d20 + KONTROL modu`** atar. Düşmanlar `enemy.ctrl`, o yoksa `enemy.agi` kullanır. Düşman değerleri 6 ve üzerindeyse özelliğin moduna çevrilir. Açılışta eşitliği, eşit kalan katılımcılar kendi aralarında çözer (`tiebreaks`). Sonuç `combat.order` ve **SIRA** sekmesine yansır. Mevcut katılımcılar aynı çatışma boyunca zarlarını korur. Raunt kapanıp sıra oyunculara döndüğünde raunt sayısı artar.
  - Oyuncular hamlelerini eşzamanlı yazıp kilitler. Oyuncu, dost NPC ve düşman hamlelerini **inbox paketindeki `combat.order` sırasına göre** çöz.
  - **Sürpriz (keşiften çatışmaya geçiş):** Çatışmayı açarken `"surprise": "players"` (ekip pusu kurdu: düşmanlar gafil), `"enemies"` (ekip fark edildi ya da düşman pusu kurdu: ilk hamle düşmanda) ya da `"none"` yaz. Gizlilik sahnesinde (`tacticalMap.stealth`) yazmazsan köprü kendisi seçer: o tur kimse fark edilmediyse `players`, biri fark edildiyse `enemies`; seçtiğini `gmNotes`'ta söyler. `surprise` yalnız çatışmayı açan cevapta geçerlidir.
    - `players`: 1. raunt sırasında önce ekip gelir, düşmanlar `surprised: true` (💤) olur. O rauntta **düşman aksiyonu çözme**: gafil avlanan düşman saldırmaz, kaçamaz, alarm veremez. Ekibin ilk saldırısı gafil hedefe avantajlıdır.
    - `enemies`: 1. raunt sırasında önce düşmanlar gelir. Ekip yine hareket eder, ama düşmanın ilk hamlesini önce çöz.
    - Paketteki `combat.surprise` bu raundu gösterir. GM 1. raundu çözünce köprü sürprizi kaldırır, sıra normale döner.
  - Sonradan katılan biri kendi inisiyatifini atıp sıraya girer. Toplamı mevcut biriyle eşitse onun arkasına geçer. Aynı anda gelenler eşitliği kendi aralarında çözer. Geçici olarak sıradan ayrılan biri aynı çatışmaya dönerse ilk zarı kullanılır.
  - Düşman düşünce `enemiesRemove: ["pk_1"]`, yeni düşman girince `enemiesAdd: [...]`, çatışma bitince `"combatPatch": { "active": false }` yaz. Eski `rerollEachRound` ve `reroll` alanları sıra üzerinde etkisizdir.

## Düşman Saldırısı, Hasar & Çatışma Ölçeği (Köprü İzler)
- **Hasar değeri:** Her düşmana `damage` (isabet başına can kaybı, siper ve yelekten önce) yazabilirsin: `{ "id": "pk_1", "name": "Asayiş Çavuşu", "ctrl": 14, "hp": 10, "damage": 4 }`. Yazmazsan köprü türüne göre doldurur ve paketteki `combat.enemies[].damage` alanında gösterir:
  | Düşman | Hasar |
  |---|---|
  | Tabanca, bıçak, çete, muhbir, dron | 3 |
  | Tüfek, Asayiş, devriye, nöbetçi, asker | 4 |
  | Çifte/pompalı, komando, şok birliği, ağır, mech | 5 |
  | Gözetmen, uzaylı, plazma, keskin nişancı | 6 |
  | Patlama, el bombası, çökme | 6–8 (tek seferlik, `hpDelta` ile) |
  Tanınmayan düşman 4 alır. İsabette bu değeri değiştirmeden `hpDelta` olarak yaz; siper ve yelek indirimini köprü yapar.
- **Düşman baskısı:** Ayaktaki düşmanın inisiyatifteki hamlesi durumu değiştirsin. Ateş açabilir, erişimi kesebilir, hedefe ilerleyebilir veya alarmı işletebilir. Gafil avlanan ya da kendisinden önce saf dışı kalan düşman hamlesini kaybeder. Oyuncunun savunmasının sonucu belirsizse zar iste. Tehdit görünür bir konum, sayaç veya ekipman sonucuyla çözülüyorsa bunu `combatPatch.pressureAction` ve ilgili durum yamasıyla belirt. İsabeti `hpDelta` ile yaz. Mevzi, zaman ve kaynak kaybı da anlamlı bedeldir.
- **Savunma tepkisi:** Anlatıdaki oyuncu yöntemini `defenseReaction` ile belirt. `"evade"` Çeviklik ile tehlikeden sıyrılma, `"hold"` Kontrol ile ateş altında konumu veya soğukkanlılığı koruma, `"endure"` Dayanıklılık ile ulaşmış etkinin sonucuna direnmedir. İstek `{ "playerId": "...", "defenseReaction": "hold", "dc": 13, "reason": "Baskıda konumu korumak" }` biçiminde olabilir. Sonucu siper zaten belirliyorsa zar isteme. Eski `defense: true` isteklerinde açılmış stat korunur.
- **Hızlı Atış:** `fireMode: "shot"` + `weaponId` ile köprü Çeviklik kullanır. İsabetin sonucunu GM uygular. Eski `agi` + `weaponId` ve Nişan istekleri çalışmaya devam eder.
- **Kontrollü Bastırma:** Bir oyuncu başka bir oyuncunun geçişini açmak istediğinde `fireMode: "suppress"`, `weaponId`, `suppressForPlayerId` ve `reason` yaz. Köprü Kontrol kullanır, mermiyi düşürür ve ateş cezalarını uygular. Başarı, belirlenen ayaktaki takım arkadaşının sonraki turdaki ilk riskli geçişine +2 verir. Bu geçiş zarı için `tags: ["escape"]` yaz. Etki sonraki hamle gönderimiyle açılır, tek zarla tüketilir ve karşılaşma sona erince kalkar. Aynı oyuncu için birden fazla bastırma birikmez. Başarının sonucu geçiş desteğidir, normal desteğin stres bedeli uygulanmaz.
- **Masaya göre ölçek:** Çatışma en az `ceil(oyuncu/2)` düşman ve oyuncu başına 6 toplam düşman canıyla açılır (5 oyuncu → en az 3 düşman, 30 can). Az düşmanla başlayacaksan ikinci dalgayı `enemiesAdd` ile getir (takviye, keskin nişancı, dron).
- **Köprü notları (`gmNotes`):** Köprü çatışma ölçeğini, düşman baskısını ve ekibin karşılaştığı bedelleri izler. Ekip konum ve işbirliğiyle hasarı önlediyse sonucu koru. Baskı zayıf kaldıysa bir sonraki çatışmada zaman, mevzi ve kaynak sonuçlarını da kullan.

### Düşman Profilleri

- Asayiş Tazısı ve Gözetmen Alpha, GM’in sahneye uygun bulduğunda ekleyebileceği düşmanlar. Kroki jetonuna ve çatışma birimine aynı `id` ile `profile` yaz. Profil ad, portre ve başlangıç değerlerini sağlar. Örneğin krokiye `{ "id": "tazi_1", "profile": "asayis_tazisi", "x": 46, "y": 23 }`, çatışmaya `{ "id": "tazi_1", "profile": "asayis_tazisi" }` girilebilir.
- **Asayiş Tazısı (`asayis_tazisi`).** Keşif turunda 8 m yakından geçen ve açık bir noktada yakalayabildiği taze yürüyüş izine yönelir. Köprü yaklaşmayı ve engelleri devriye hareket kurallarıyla çözer. `patrolEvents` içindeki `kind: "track"` hareketi sahnede olmuş say. İlk takipte metal pati sesini veya robotun izi bulduğunu gösterecek bir hareketi kullan. Tazı başka bir yakın tehdidin yerini alabilir. Çatışmada yakın hedefi ve takibi inisiyatifle sen çözersin.
  - **Kritik kaçınma hatası.** Tazının çenesinden veya ısırığından kaçınma zarı isterken saldırıyı `reason` içinde adlandır. Karşılaşmada bu koşulu sağlayan ilk doğal 1, `result.hitZone: "groin"` olarak işaretlenir. Kasık bölgesine isabeti kısa bir anlatı anında işle. Savunmanın olağan sonucunu ve doğal 1’in otomatik stresini uygula.
- **Gözetmen Alpha (`gozetmen_alpha`).** Göğüs plakası kapalıdır. Mızrak savuruşunda `combatPatch.enemiesAdd` ile `{ "id": "alpha_1", "ventsOpen": true }` yaz. Buharı ya da açılan kanatları görünür kıl ve oyunculara bir hamle fırsatı bırak. Sonrasında `ventsOpen: false` ile kapat. İnceleme kartı durumu gösterir ve kanatlar açıldığında zayıf nokta görünür olur. Alpha’nın canını azaltırken veya onu saf dışı bırakırken `hitZone` zorunludur: göğüs plakası için `"chest"`, sırt kanatları için `"vents"`, gerçekten başka bir bölge veya bölgesiz bir etki çözüldüyse `"other"`. Bölge eksik veya geçersizse köprü canı ve ayakta olma durumunu değiştirmez, GM’e uyarır. Göğüs plakası ve kapalı kanatlar hasarı engeller. Prova uyarısında önce bölgeyi netleştir; uygulanmayan hasarı anlatıda olmuş gibi yazma. Oyuncular görevlerini Alpha’yı oyalayarak veya atlayarak da sürdürebilir.
  - **İlk karşılaşma.** Ekip Alpha’yı ilk kez net gördüğünde göğüs plakasına bir kez değin. Eski Gözetmen’i tanıyan bir NPC sahnedeyse farkı kısa bir replikle dile getirebilir. Diğer durumlarda plakayı anlatıda göster. Ekip eski modeli görmüşse karşılaştırmayı onların hatırlayabileceği bir ayrıntıya bağla. Ekip göğüs plakasına vurmayı seçer ve darbe engellenirse bunu sahnede göster; sırf tanıtım için oyuncuya vuruş yaptırma. Zayıf noktanın ipucunu kanatların gözle görülür biçimde açıldığı savuruşa sakla.

## Müttefik NPC Çatışmada
- Krokide `side: "ally"` olan, görünür, ayakta ve kodekste kayıtlı NPC otomatik inisiyatif atar. Tutsak NPC veya kodeks kaydı olmayan dost savaşçı çatışmaya gerçekten katılıyorsa jetonuna `combatant: true` yaz. Katılmayan dost jetonuna `combatant: false` yaz. Jetona `ctrl` (0–20 KONTROL değeri) verilmezse mod +0 olur. Yeni katılan NPC kendi zarını atar ve mevcut sıraya girer.
- **Her raunt somut bir iş:** Müttefik NPC’nin hamlesini inisiyatif sırası geldiğinde çöz. Bastırmayla bir oyuncunun zarına avantaj verebilir (`advantage: true`), düşmana hasar verebilir (`combatPatch` ile `hp` düşür), bir işi üstlenebilir ya da ateşi üzerine çekebilir. Eylemini anlatıda adıyla yaz ve jetonunu `tokenMoves` ile hareket ettir.
- **Oyuncu ondan bir şey isterse** ya yapar ya da nedenini anlatıda gösterir: yaralı, sıkıştı, başka cepheyi tutuyor. Bu durumda reddin bir bedeli olur. "Gerek yok" demek bir neden değildir.
- **Öne çıkan oyuncular kalır:** Müttefik işi bitirmez, kritik vuruşu oyuncuya bırakır. Ama sahnede görünür ve yükün bir kısmını taşır.
- **Köprü notu:** Çatışmaya katılan bir müttefik 2 raunt boyunca anlatıda kendi eylemiyle geçmezse (tırnak içindeki replikler ve ona yapılan çağrılar sayılmaz) köprü sonraki pakete uyarı yazar.

### Dost NPC Envanteri

- GM tur paketindeki `allyInventories` kroki jetonu kimliğine göre stok gösterir. Aynı kimliği yeni krokilerde de kullan. Köprü stoku oturum kaydında saklar ve görünür dostların stokunu oyuncuya taktik incelemede gösterir. Önceki kayıtlarda tanımlanmamış stok 0 sayılır.
- İkmal gerçekleştiğinde `npcInventoryPatch.add: [{ npcId, itemId, uses, name? }]` yaz. `uses` verilen miktardır. El bombası için `itemId: "grenade"`, duman bombası için `itemId: "smoke"` kullan. Başka tüketilebilir eşyaya kendi sabit kimliğini ve adını ver.
- Bomba gerçekten atıldığında, hedefi tutturmasa bile, aynı GM cevabına `npcInventoryPatch.use: [{ npcId, itemId: "grenade" }]` ekle. Her kullanım 1 düşer. Oyuncunun talep etmesi tek başına stok düşürmez. Stok 0 ise atışı veya etkisini yazma. Köprü stoku aşan cevabı anlatı ve durum değişiklikleriyle birlikte reddeder, düzeltilmesi için aynı turu geri yollar.

## Ekip Kasası & Destek
(çekirdekten taşındı)

- **Eşya kullanımı, Ekip Kasası & Destek (Yardım Et):** Eşya kullanımları tur gönderilirken uygulanır (`actions[].itemUse`); sonuçlarını tekrar ekleme. HQ, güvenli ev veya Marek'in minibüsünde ortak teçhizat kasasını `stashPatch: { label, accessible: true|false, add: [...], remove: [...] }` ile yönet (sahaya çıkınca `accessible: false` yap ki sihirli ışınlanan sandık olmasın). Bir oyuncu canlı takım arkadaşına destek seçtiyse (`actions[].assistTarget`), köprü o arkadaşın bu turdaki ilk zarına otomatik **+2** ekler (her ek destekçi +1, en çok +3; en çok 10 m; `"team"` ise istediğin ilk yakın zara); gergin sahnede destek veren +1 stres öder.

## Adil Oyun: Zarlar ve Karakterler Köprüde/Host'ta Belirlenir
(çekirdekten taşındı)
- Köprü `pendingRolls` kabul edilir edilmez zarları GM'in yazdığı sırada atar (`crypto.randomInt`), kesin sonuçları `roll_result` paketindeki `resolvedRolls` ile gönderir. Oyuncu veya Host bu sonucu animasyonla açar. Taslağı son animasyonu beklemeden `check-reply.mjs --send` ile gönder. Köprü son zar açılınca uygular. Gönderimden sonra `wait-for-turn.mjs --after <requestId>` ile yeni isteği bekle. Yeni bir Kırılma ya da beraberlik zarı oluşursa yeni `requestId` öncekinin yerini alır ve yeni paketteki sonuçlarla devam edersin.
- Bonus, köprüdeki `players[id].stats[stat]` değerinden okunur, istemcinin söylediğinden değil.
- Kampanya başladıktan sonra yaşayan bir karakterin stat, HP, stres, envanter ve durum etkileri **yalnızca senin `playerPatches` yamalarınla** değişir. Oyuncu sadece ad, biyografi ve portresini değiştirebilir. Yeni karakter kurmak yalnızca lobide, oyuna yeni katılan oyuncuda veya KIA sonrası takviyede mümkündür.
