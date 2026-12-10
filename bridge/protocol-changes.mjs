// GM için protokol değişiklik özeti. Protokol sürümü aynı sohbette değişince köprü, GM'in en son
// okuduğu sürümden sonraki kayıtları tur paketine `protocolChanges` olarak koyar. Böylece GM her
// güncellemede tüm protokolü değil, yalnızca değişen dosyaları okur.
//
// HER sürümde EN ÜSTE bir kayıt ekle: kısa değişiklik maddeleri + yeniden okunması gereken dosyalar.
// Protokol değişmediyse (yalnızca arayüz) `files: []` yaz: GM hiçbir dosyayı yeniden okumaz.
// (Oyuncuya dönük yama notları docs/changelog.js'te ayrıca durur.)
export const PROTOCOL_CHANGES = [
  {
    version: '5.71',
    changes: ['Yalnız güncel sahnenin battlemap hizalama notları GM paketinde kalır. Özet metni değişince eski ses bağlantısı temizlenir.'],
    files: []
  },
  {
    version: '5.70',
    changes: ['Hazır zar sonuçlarıyla cevabı check-reply --send ile hemen gönder. Gönderim çıktısındaki wait-for-turn --after komutuyla sıradaki isteği bekle. Köprü son zar açılana kadar gönderilmiş cevabı saklar.'],
    files: ['GM_PROTOCOL.md', 'protokol/MEKANIK.md']
  },
  {
    version: '5.69',
    changes: ['Köprü, başarısız seslendirmelerde hedefi, hata türünü ve varsa sağlayıcının HTTP durum kodunu teknik rapora kaydeder.'],
    files: []
  },
  {
    version: '5.68',
    changes: ['Tazının mekanik çenesinden kaçınma zarı doğal 1 gelirse köprü karşılaşmanın ilk uygun sonucuna result.hitZone: "groin" yazar. İsabeti mevcut kritik hata anlatımına ve savunmanın olağan sonucuna işle.'],
    files: ['protokol/MEKANIK.md']
  },
  {
    version: '5.67',
    changes: ['Kroki, oyuncunun hamle metnine hedef bağlamı ve düzenlenebilir örnekler ekleyebilir.'],
    files: []
  },
  {
    version: '5.66',
    changes: [
      'İnisiyatifi çatışma başında belirle. Sonradan katılanlar kendi zarlarını atar. Eski rerollEachRound ve reroll alanları yok sayılır.',
      'Sabit hedefli zar için 1–30 arasında tam sayı dc veya geçerli tier yaz. Zorluğu somut engel ve koşullarına göre seç.',
      'NPC son söze veya hamleye karşılık verir. Oyuncu sorarsa ya da koşul değişirse görev bilgisini aç. Prova olası tekrarları işaretler.',
      'Özel kimlikli tabancalar eski kayıtlarda da yan silah olarak tanınır. Yeni tabancalarda slot: "sidearm" kullan.'
    ],
    files: ['GM_PROTOCOL.md', 'protokol/MEKANIK.md', 'protokol/YAZIM.md']
  },
  {
    version: '5.65',
    changes: ['Kural değişikliği yok: Tim kartları ancak içerik olduğunda durum rozetlerine yer ayırır.'],
    files: []
  },
  {
    version: '5.64',
    changes: ['Host görsel yedeğini kapatabilir. mediaBackupEnabled false iken Codex veya dot isteme; oyun ve Antigravity hattı devam eder.'],
    files: ['GM_PROTOCOL.md', 'protokol/AJANLAR.md']
  },
  {
    version: '5.63',
    changes: ['Görselleri önce kendi Antigravity hattında (antigravity) üret. Codex’i oyun başında veya iş sahipsiz diye çağırma; yalnız Antigravity görsel kotası dolduğunda yedek iste. Tur görseli beklemez.'],
    files: ['GM_PROTOCOL.md', 'protokol/AJANLAR.md', 'protokol/KAMPANYA.md', 'GORSEL_AJAN_PROTOKOLU.md']
  },
  {
    version: '5.62',
    changes: ['Sisli sahnede belirli hedefe atış için pendingRolls[].targetTokenId yaz. Köprü krokide 2 m içinde ve görünür hedefte yalnız sisin atış cezasını kaldırır.'],
    files: ['protokol/MEKANIK.md']
  },
  {
    version: '5.61',
    changes: ['Oyuncuların bildiği kalıcı seçim sonuçları Kodeks → İzler için tracePatch ile kaydedilir. Açık izler writingAid.traces alanında gelir. İzler ek mekanik ceza uygulamaz.'],
    files: ['protokol/KAMPANYA.md']
  },
  {
    version: '5.60',
    changes: ['Terfide alınabilir stat veya saha uzmanlığı kalmadıysa köprü yalnız diğer ödülü ister. İkisi de tükendiyse terfi ödül eklemeden kapanır.'],
    files: ['protokol/KAMPANYA.md']
  },
  {
    version: '5.59',
    changes: ['Canlı konuşma süresi bağlantı hazır ve ilk oyuncu katıldığında başlar; ortak konuşmada ilk bas-konuş katılım sayılır. Sonraki katılımlar ve yeniden bağlanma süreyi sıfırlamaz.'],
    files: ['protokol/YAZIM.md']
  },
  {
    version: '5.58',
    changes: ['Kural değişikliği yok: canlı sohbetler açıkken kısa ekranda orta sütun kaydırılabilir.'],
    files: []
  },
  {
    version: '5.57',
    changes: ['Oyuncunun açtığı anlamlı konuşmaya geçişten önce uygun NPC’den somut bir karşılık ver. Kalkış hazırsa karşılığı yolda ver; kalkışı geciktirme ve oyuncunun yanıtını yazma.'],
    files: ['GM_PROTOCOL.md', 'protokol/YAZIM.md']
  },
  {
    version: '5.56',
    changes: ['Bölüm sonu altyazıları anlatıcı paragraflarının ses zamanına göre ilerler.'],
    files: []
  },
  {
    version: '5.55',
    changes: ['3B atölye krokisinde bekleme kareleri ve gölge haritası uyarlanır; sakin anlarda işlemci/GPU yükü düşer.'],
    files: []
  },
  {
    version: '5.54',
    changes: ['Merdiven ve karakter yürüyüş animasyonları yavaş karelerde atlanmadan adım adım ilerler.'],
    files: []
  },
  {
    version: '5.53',
    changes: ['3B atölye kamerası ve duvar geçişleri kare hızından bağımsız zamana göre yumuşatılır.'],
    files: []
  },
  {
    version: '5.52',
    changes: ['resolvedRolls artık özet biçiminde (rollFormat: "summary") gelir; neyin denendiği, doğal zar, toplam, zorluk, derece ve etki eden mekanikler korunur. Tam hesap dökümü için wait-for-turn.mjs --rolls [id] kullan.'],
    files: ['GM_PROTOCOL.md', 'protokol/MEKANIK.md']
  },
  {
    version: '5.51',
    changes: ['Tam kural özeti ilk pakette ve needBrief isteğinde gelir. Aynı oturumda sürüm değişince protocolChanges listesini kullan.'],
    files: ['GM_PROTOCOL.md', 'protokol/MEKANIK.md']
  },
  {
    version: '5.50',
    changes: ['Açılışta ve sahne değiştiğinde tacticalMap tam krokiyi taşır. Aynı sahnede tacticalMapChanges alanını son yanıtlanan krokiye uygula. Güncel tam kroki için wait-for-turn.mjs --map kullan.'],
    files: ['GM_PROTOCOL.md', 'protokol/MEKANIK.md', 'protokol/HARITA_MEDYA.md']
  },
  {
    version: '5.49',
    changes: ['Aynı NPC repliğinin kopyaları tur paketinde ayıklanır. Önce continuity.recent, sonra kartın lastLine alanına bak. npcVoices diğer özgün ses örneklerini taşır.'],
    files: ['protokol/YAZIM.md']
  },
  {
    version: '5.48',
    changes: ['Açılış özetindeki story alanını kullan. Son oturum özeti, kalıcı karar ve sonuçlar ile açık hikâye başlıkları burada gelir. Ayrıntı gerektiğinde story_ledger.md içinden ilgili kaydı aç.'],
    files: ['GM_PROTOCOL.md', 'protokol/KAMPANYA.md']
  },
  {
    version: '5.47',
    changes: ['Açılış özeti yalnız güncel sahnedeki NPC’lerin kısa kartlarını içerir. Diğer NPC’ler veya ayrıntılar için npcs.json içinden ilgili kayda bak.'],
    files: ['GM_PROTOCOL.md', 'protokol/KAMPANYA.md']
  },
  {
    version: '5.46',
    changes: ['Oturumu açarken node bridge/wait-for-turn.mjs --summary çalıştır. Sahne, ekip ve açık hedefler bu özette gelir. Ayrıntı gerektiğinde public_state.json içindeki ilgili alana bak.'],
    files: ['GM_PROTOCOL.md', 'protokol/AJANLAR.md']
  },
  {
    version: '5.45',
    changes: ['Zar sonucu paketi yalnız sonuçları ve değişen durum alanlarını taşır. Kadro, NPC kartları ve tetikleyiciler için contextMode ve *Changes alanlarını kullan. Tam bağlam için wait-for-turn.mjs --context veya needContext: true.'],
    files: ['GM_PROTOCOL.md', 'protokol/MEKANIK.md', 'protokol/YAZIM.md', 'protokol/HARITA_MEDYA.md']
  },
  {
    version: '5.44',
    changes: ['Operasyon Karnesi ve Gece Ödülleri sayaçları oturum açılışından itibaren hesaplanır.'],
    files: []
  },
  {
    version: '5.43',
    changes: ['TTS ses parçaları eşzamanlı hazırlanır ve ses gönderimi görsellere göre önceliklidir.'],
    files: []
  },
  {
    version: '5.42',
    changes: ['Canlı NPC kartında görev arka planda kalır, bitiş koşulu oyuncuya dayatılmaz. Biliniyorsa npc.age ve personalDetails ile kişisel konuşmayı besle.'],
    files: ['protokol/YAZIM.md']
  },
  {
    version: '5.41',
    changes: ['Köprü pendingRolls istenir istenmez atıp roll_result yollar. Cevabı hemen gönder. Son zar açılana kadar köprü cevabı bekletir. Kırılma veya beraberlik paketi gelirse yeni requestId kullan.'],
    files: ['GM_PROTOCOL.md', 'protokol/MEKANIK.md']
  },
  {
    version: '5.40',
    changes: ['Sahne okuyucusu tek dikey kaydırma alanı kullanır, bildirimler alttaki yatay şeritte kalır.'],
    files: []
  },
  {
    version: '5.39',
    changes: ['Karakter panelinde trait ikonları tek sırada gösterilir. İsim ve etki ikonun açıklamasında görünür.'],
    files: []
  },
  {
    version: '5.38',
    changes: ['Karakter panelindeki trait rozetleri yan yana dizilir ve dar alanda alt satıra geçer.'],
    files: []
  },
  {
    version: '5.37',
    changes: ['Kamp menüsünde Sorgula etkinliği var. Oyun içinde erişilebilir tutsakları campPatch.interrogationNpcIds ile bildir. Sorgu sonucunu Neon belirler.'],
    files: ['protokol/MEKANIK.md']
  },
  {
    version: '5.36',
    changes: ['Kamp Sohbet etkinliği yalnız kampta erişilebilir NPC’leri kabul eder. Jetonsuz ve ekibin kampta olduğunu bildiği NPC’leri campPatch.chatNpcIds ile bildir.'],
    files: ['protokol/MEKANIK.md']
  },
  {
    version: '5.35',
    changes: ['Kayıtlı sahnenin krokisi yoksa oyun açılmadan opening_map isteği gelir. Eşleşen istek kimlikleriyle yalnız tacticalMapPatch gönder.', 'Kamp, sahnenin kullanılabilir krokisiyle aynı cevapta açılır. Kapanış kaydında dönüş sahnesinin krokisini hazır bırak.'],
    files: ['protokol/HARITA_MEDYA.md', 'protokol/MEKANIK.md', 'protokol/KAMPANYA.md']
  },
  {
    version: '5.34',
    changes: ['Arayüz kroki olmayan sahneyi ve zemini çizilen mevcut krokiyi ayrı gösterir.'],
    files: []
  },
  {
    version: '5.33',
    changes: ['Kamp adı ve duran sayaç bilgisi Kamp menüsünün yanındaki etikette gösterilir.'],
    files: []
  },
  {
    version: '5.32',
    changes: ['Nöbetçi kaçış girişimini görürse oyuncuları beklemeden müdahale eder. Sonucu npcCustodyPatch.intercept ile GM belirler. stopped tutsaklığı korur, escaped nöbetçinin haberini sıraya alır.'],
    files: ['protokol/YAZIM.md']
  },
  {
    version: '5.31',
    changes: ['Nöbetçi kaçışı fark edince npcCustodyPatch.notice ile kaydet. Haber ekibe ulaşabildiğinde oyuncunun sormasını beklemeden npcCustodyPatch.report ile nöbetçinin repliğini ilet. Köprü repliği ve dosya güncellemesini birlikte işler.'],
    files: ['protokol/YAZIM.md']
  },
  {
    version: '5.30',
    changes: ['Gizli kaçışı npcCustodyPatch.escape ile kaydet. writingAid.hiddenNpcEscapes GM’de kalır. Oyuncular fark edince açık sahne kaydının id değerini npcCustodyPatch.reveal.evidenceId olarak ver. Oyuncu dosyası o zaman güncellenir.'],
    files: ['GM_PROTOCOL.md', 'protokol/YAZIM.md']
  },
  {
    version: '5.29',
    changes: ['writingAid.offSceneCaptives sahne dışındaki tutsakları, adları anılmasa bile hamle ve zar sonucu paketlerinde hatırlatır. Somut fırsat doğduğunda NPC’nin girişimine GM karar verir.'],
    files: ['protokol/YAZIM.md']
  },
  {
    version: '5.28',
    changes: ['Tutsaklığı custody, gözlenen işbirliğini cooperation ile kaydet. Tutsak NPC’nin olumlu güven artışında açık trustReason gerekli. Talebe kişisel çıkarı ve erişebildiği fırsatlar üzerinden tepki ver. Güncel gözlemleri currentNotes alanına yaz.'],
    files: ['GM_PROTOCOL.md', 'protokol/KAMPANYA.md', 'protokol/YAZIM.md', 'protokol/MEKANIK.md']
  },
  {
    version: '5.27',
    changes: ['Dost NPC stoklarına allyInventories içinden bak. Her gerçekleşen bomba atışı için npcInventoryPatch.use içinde { npcId, itemId: "grenade" } yaz. Ek stok yalnız gerçekleşen ikmalle npcInventoryPatch.add üzerinden girilir. Stok yetmezse köprü cevabı reddeder.'],
    files: ['GM_PROTOCOL.md', 'protokol/MEKANIK.md']
  },
  {
    version: '5.26',
    changes: ['Çatışan dost NPC’ler combat.order içinde inisiyatif alır. Hamlelerini listedeki sıralarında çöz. Çatışmaya katılmayan dost kroki jetonuna combatant: false, kodekste kaydı olmayan dost savaşçıya combatant: true yaz. Jetondaki isteğe bağlı ctrl 0–20 KONTROL değeridir.'],
    files: ['GM_PROTOCOL.md', 'protokol/MEKANIK.md']
  },
  {
    version: '5.25',
    changes: ['Sahne metninin altındaki bildirimlerin yerleşimi düzeltildi.'],
    files: []
  },
  {
    version: '5.24',
    changes: ['Kroki ve sahne görseli birlikte gerekiyorsa önce tacticalMapPatch ile yerleşimi kur. mediaRequests içinde önce battlemap, sonra aynı yerleşime göre scene iste. Kuyruk sahne işini kroki işi sonuçlanana kadar bekletir.'],
    files: ['GM_PROTOCOL.md', 'protokol/AJANLAR.md', 'protokol/HARITA_MEDYA.md', 'GORSEL_AJAN_PROTOKOLU.md']
  },
  {
    version: '5.23',
    changes: ['Ateş için fireMode shot/suppress, savunma için defenseReaction evade/hold/endure kullan. Bastırmada desteklenen takım arkadaşını suppressForPlayerId ile seç. Zarsız düşman baskısını combatPatch.pressureAction ve ilgili durum yamasıyla göster.'],
    files: ['GM_PROTOCOL.md', 'protokol/MEKANIK.md']
  },
  {
    version: '5.22',
    changes: ['İstihbarat kendi başına görev hedefi olabilir. Belirsiz NPC iknasını normal Karizma zarıyla çöz. Çatışmaya girmeden önce görünür riski göster. Hazırlığa, görüşmeye ve sonuçlara sahnede zaman ver.'],
    files: ['GM_PROTOCOL.md', 'protokol/KAMPANYA.md', 'protokol/MEKANIK.md', 'HAZIRLIK_AJANI_PROTOKOLU.md']
  },
  {
    version: '5.21',
    changes: ['Canlı NPC bağlantısı kesilirse köprü aynı sesli oturumu sürdürmeyi dener ve konuşma dökümünü korur.'],
    files: []
  },
  {
    version: '5.20',
    changes: ['Tur 0 start_campaign paketinde her kilitli profile bir profileReview kararı ver. Düzeltme varsa masa lobide bekler. Tüm profiller uygunsa aynı cevapta açılış sahnesini gönder.'],
    files: ['protokol/KAMPANYA.md']
  },
  {
    version: '5.19',
    changes: ['Modüler atölye katalog parçalarıyla sokak, kepenk, kamyonet ve taşınabilir siperleri kurabilirsin.'],
    files: ['protokol/HARITA_MEDYA.md']
  },
  {
    version: '5.18',
    changes: ['Çok katlı Atölye görünümünde canlı 3B geometri ve duvar saydamlığı.'],
    files: []
  },
  {
    version: '5.17',
    changes: ['Çok katlı krokide hazır model görselleri ve kamera yönlerine göre çalışan WASD.'],
    files: []
  },
  {
    version: '5.16',
    changes: ['Çok katlı krokide karakter modelleri merdiven hareketini ve siper duruşunu gösterir.'],
    files: []
  },
  {
    version: '5.15',
    changes: ['Bir binayı tacticalMapPatch.roof ile iki katlı kurabilirsin. Çatı nesneleri, jetonlar ve hareket uçları level: 1 taşır. Merdiven hareket bütçesinden yer ve actions[].move.stairs olayıyla gelir.'],
    files: ['protokol/HARITA_MEDYA.md']
  },
  {
    version: '5.14',
    changes: ['Üstten modüler kroki için tacticalMapPatch.props içinde kitPiece ve 0/90/180/270° rotation kullanabilirsin. Parça geçişi ve siperi tanımlar. WASD keşfi mevcut exploreMoves, onaylanan çatışma rotası mevcut actions[].move ile gelir.'],
    files: ['protokol/HARITA_MEDYA.md']
  },
  {
    version: '5.13',
    changes: ['Tren krokisi oyunculara eğik taktik masa olarak gösterilir.'],
    files: []
  },
  {
    version: '5.12',
    changes: ['Tren krokisi hazır 2.5D parçalarla çizilir. Başka sahnelerde tacticalMapPatch.props[].visualAsset ile aynı parçaları yerleştir; hazır görünüm için yeni battlemap isteme. Hareket, menzil ve siper değişmez.'],
    files: ['GM_PROTOCOL.md', 'protokol/HARITA_MEDYA.md']
  },
  {
    version: '5.11',
    changes: ['Bölüm 4 açılışı introdan aynı harita masasına bağlanır; ilk hamleyi ekip seçer. Hazırlık devrinde ekibin güncel hedefini ve başarı ölçütünü ayrı satırlarda aktar.'],
    files: ['GM_PROTOCOL.md', 'protokol/AJANLAR.md', 'HAZIRLIK_AJANI_PROTOKOLU.md']
  },
  {
    version: '5.10',
    changes: ['Tehlike sayacının tetikleyicisi ve somut sonucu karar öncesinde belli olsun; dolum aynı sahnede sonuç doğursun. Riskli operasyonda temel başarı ile isteğe bağlı kazancı ayır, sırf baskı için zar zorluğunu yükseltme.'],
    files: ['GM_PROTOCOL.md', 'protokol/MEKANIK.md', 'protokol/KAMPANYA.md', 'HAZIRLIK_AJANI_PROTOKOLU.md']
  },
  {
    version: '5.9',
    changes: ['Gözetmen Alpha hasarında veya saf dışı bırakılırken hitZone gerekir. Eksik ya da geçersiz bölge önce netleştirilir; köprü canı değiştirmez. Alpha’yı oyalamak ve atlamak serbest.'],
    files: ['GM_PROTOCOL.md', 'protokol/MEKANIK.md']
  },
  {
    version: '5.8',
    changes: ['Zar kartına somut hamleyi yaz. Doğal 1, aynı turda kurtarıştan önce ayrı bir anlatı bloğu alır. Kurtarış bloğunda pauseBefore: true ile kısa bir ses durağı ver; zar mekaniği ve bedeli değişmez.'],
    files: ['GM_PROTOCOL.md', 'protokol/YAZIM.md']
  },
  {
    version: '5.7',
    changes: ['Gözetmen Alpha ekibe ilk göründüğünde göğüs plakası, anlatıda veya eski modeli tanıyan bir NPC’nin repliğinde belirginleşir. Zayıf noktanın ipucu savuruşta verilir.'],
    files: ['GM_PROTOCOL.md', 'protokol/MEKANIK.md']
  },
  {
    version: '5.6',
    changes: ['Asayiş Tazısı yakındaki keşif izini takip eder. Gözetmen Alpha’nın kapalı göğüs plakası ve mızrak savuruşunda açılan sırt kanatları ayrı kurallarla çözülür.'],
    files: ['protokol/MEKANIK.md', 'protokol/HARITA_MEDYA.md']
  },
  {
    version: '5.5',
    changes: ['Sahne devamlılığı için writingAid.continuity ve continuityPatch eklendi. Açık sözleri ve kararları doğrula, oyuncu hamlesinin somut karşılığını sahnede göster.'],
    files: ['GM_PROTOCOL.md', 'protokol/YAZIM.md']
  },
  {
    version: '5.4',
    changes: ['Bölüm 4 açılışında chapterOpening paketi intro brifingini ve oyuncuların ilk karar sorusunu GM’e iletir. Açılışı Tur 44’teki İstasyon 9 tehdidiyle bağla.'],
    files: ['protokol/KAMPANYA.md']
  },
  {
    version: '5.3',
    changes: ['Bölüm 4 açılış sinematiği oyuncu arayüzüne eklendi.'],
    files: []
  },
  {
    version: '5.2',
    changes: ['Baş düşman dramaturjisi: Chairman Henrik Solberg kanonik kimliğiyle bağımsız siyasi aktör olarak izlenir; kararları ve oyuncularla bağları sonuç üretir. Zorunlu misilleme veya yüzleşme yok.'],
    files: ['GM_PROTOCOL.md', 'protokol/KAMPANYA.md', 'HAZIRLIK_AJANI_PROTOKOLU.md']
  },
  {
    version: '5.1',
    changes: ['Kampanya omurgası: oyuncu seçimiyle bölgeselden geniş mücadeleye; kalıcı hedefler ve sonuçlar hikâye defterinde tutulur. Devam eden kampanyayı sıfırlama. Tempo mekanik sinyal, yeni kriz zorunlu değil. Hazırlık ve arşivci de bu omurgayı izler.'],
    files: ['GM_PROTOCOL.md', 'protokol/KAMPANYA.md', 'protokol/YAZIM.md', 'protokol/AJANLAR.md', 'HAZIRLIK_AJANI_PROTOKOLU.md']
  },
  {
    version: '5.0',
    changes: [
      'Kural değişikliği yok: anlatıcı konuşurken ya da turun sesi hazırlanırken canlı NPC konuşması anlatım bitene kadar bekler, aktif canlı konuşma sırasında anlatıcı sesi üstüne binmez.'
    ],
    files: []
  },
  {
    version: '4.99',
    changes: [
      'Canlı NPC kartında npc.temperament, npc.softensTo ve npc.angeredBy isteğe bağlıdır. NPC oyuncunun açtığı konuyu ve önceki teklifleri takip eder. Rol, bilgi sınırları ve görüşme sonrası GM kararları için protokol/YAZIM.md.'
    ],
    files: ['protokol/YAZIM.md']
  },
  {
    version: '4.98',
    changes: [
      'writingAid.cast sahnedeki NPC’nin kodeks rolünü ve güncel durumunu (role/status) oyuncu turu ve zar sonucu paketlerinde taşır. Krokideki side çatışma konumunu gösterir. Düşman ya da esirin ekibe yararlı bilgi verme gerekçesini sahnede anlaşılır kıl.'
    ],
    files: ['protokol/YAZIM.md']
  },
  {
    version: '4.97',
    changes: ['Kalkış noktasına binen oyuncu hamle yazmadan Hazır diyebilir. Köprü aynı kalkış kaydını ve tur paketi biçimini kullanır.'],
    files: []
  },
  {
    version: '4.96',
    changes: [
      'Tur paketindeki rosterSnapshot[].gender oyuncunun profil seçimini taşır. Hitap ve görsel tarifinde bu seçimi kullan. Alan boşsa nötr hitap kullan ve görsel tarifinde cinsiyeti açık bırak.'
    ],
    files: ['protokol/YAZIM.md']
  },
  {
    version: '4.95',
    changes: ['Kural değişikliği yok: konuşan şeridi metin kutusuyla tekrar etmiyor (yalnız arayüz).'],
    files: []
  },
  {
    version: '4.94',
    changes: ['Kural değişikliği yok: tim paneli boşluğu (yalnız arayüz).'],
    files: []
  },
  {
    version: '4.93',
    changes: [
      "Yeni NPC'yi kodekse eklerken codexAdd.npcs[].gender (\"kadın\"/\"erkek\") yaz; köprü sesi cinsiyete uydurur (yoksa addan ve dosyadaki tanımdan çıkarır, belirsizse not düşer). Kodekse girmeden konuşan telsiz/yayın sesinde ilk replikte voice: \"kadın\" yaz. voice cinsiyet olarak da yazılabilir (\"female\", \"erkek sesi\")."
    ],
    files: ['protokol/YAZIM.md']
  },
  {
    version: '4.92',
    changes: ['Kural değişikliği yok: bölüm sonu jeneriği kapanış sahnesinin sesini bekliyor (yalnız arayüz).'],
    files: []
  },
  {
    version: '4.91',
    changes: [
      "codexAdd.npcs[].status NPC'nin şimdiki durumu ve yeridir; ekip mekân değiştirince geride kalan dost NPC'nin status'unu güncelle. Köprü son görülmeyi (seenTurn/seenAt) izler, oyunculara \"Son görülme\" gösterir; dost NPC 10 turdan uzun görünmezse not düşer.",
      "gm_secret/npcs.json'daki id kodekste yoksa köprü kartı adıyla bağlar ve bir kez not düşer; id'yi kodeksteki gibi yaz."
    ],
    files: ['protokol/KAMPANYA.md']
  },
  {
    version: '4.90',
    changes: ['Kural değişikliği yok: kroki başlığı ve nesne kartı düzeni (yalnız arayüz).'],
    files: []
  },
  {
    version: '4.89',
    changes: [
      'Müttefik NPC çatışmada her raunt somut bir iş yapar (bastırma ateşiyle avantaj, combatPatch ile düşmana hasar, bir görevi üstlenmek); yalnız emir verip beklemez. Oyuncu ondan bir şey isterse yapar ya da anlatıda görünür bir nedenle reddeder. Kodekste kayıtlı bir müttefik 2 raunt anlatıda kendi eylemiyle geçmezse köprü not düşer.'
    ],
    files: ['protokol/MEKANIK.md']
  },
  {
    version: '4.88',
    changes: [
      'Zar isteğinde oyuncunun gördüğü açıklama alanı `reason`dır (`label` değil); köprü `label`ı çevirir ve uyarır.',
      'Tur numarası: zar isteyen cevapta `turnNumber` aynı kalır, zarları çözen ya da yeni hamle isteyen cevapta bir artar. Zarları çözen cevapta turu artırmazsan köprü kendisi artırır ve not düşer.'
    ],
    files: ['protokol/MEKANIK.md']
  },
  {
    version: '4.87',
    changes: [
      'Oturum başındaki Görsel Ajanı hatırlatma satırına proje klasörünün tam yolunu yaz; yeni bir hesaptaki Görsel Ajanı klasörü bilmeyebilir.'
    ],
    files: ['protokol/AJANLAR.md']
  },
  {
    version: '4.86',
    changes: [
      'Görsel Ajanı sürekli açık bir asistan da olabilir (ör. dot, --agent dot). Oturum başında "Köprü açık, hazırım." cümlesine Host için Görsel Ajanı hatırlatmasını ekle; session_end gönderiminden sonra "oyun bitti" hatırlatmasını yap.'
    ],
    files: ['protokol/AJANLAR.md', 'protokol/KAMPANYA.md']
  },
  {
    version: '4.85',
    changes: [
      'Yalnız köprü ayarı, GM akışı değişmedi: canlı NPC ve biyografi düzeltme korunan API anahtarını kullanmaz.'
    ],
    files: []
  },
  {
    version: '4.84',
    changes: [
      'Kamp kartına escort.tokenId ve escort.destinations ekleyerek aynı krokide izin verilen NPC eşlik hedeflerini aç.',
      'NPC davete karar verir. Oyuncu onayıyla yapılan yürüyüşün sonucu liveSceneResults[].escorts alanına girer.'
    ],
    files: ['protokol/YAZIM.md']
  },
  {
    version: '4.83',
    changes: [
      'Canlı görüşmede rol ve sahne kartı konuşma uzadığında yenilenir. Yer değiştirme konuşmada teklif olarak kalır ve gerçekleşen hareketi GM işler.'
    ],
    files: ['protokol/YAZIM.md']
  },
  {
    version: '4.82',
    changes: [
      'Kamp gibi serbest anlarda liveScenes ile en fazla iki ayrı NPC sohbeti teklif edebilirsin. İlk katılan oyuncu ilgili sohbeti açar.',
      'Dökümler ayrı ayrı liveSceneResults içine girer. participantIds alanı görüşmeye katılan karakterleri gösterir.'
    ],
    files: ['protokol/YAZIM.md']
  },
  {
    version: '4.81',
    changes: [
      'GM cevabındaki liveScene, Host’a canlı NPC konuşması teklif eder. Kartı yalnızca NPC’nin bilebileceği bilgilerle yaz.',
      'liveSceneResults bir sonraki tur paketinde konuşmayı ve NPC’nin özel özetini taşır. Oyun sonucunu GM belirler.'
    ],
    files: ['GM_PROTOCOL.md', 'protokol/YAZIM.md']
  },
  {
    version: '4.80',
    changes: [
      'Yalnız deneme, GM akışı değişmedi: Host köprüde /live-npc sayfasından bir NPC’yle sesli konuşmayı deniyor (Gemini 4 Live). Döküm campaign/logs/live_npc/ altına düşer; şimdilik pakete girmez.'
    ],
    files: []
  },
  {
    version: '4.79',
    changes: [
      'Bölüm 3’ün tek seferlik açılışında oyuncular üç ilke yazar. Köprü rosterSnapshot[].principles dizisini tur paketine ekler. İlgili ilkeyi masada kullan. Bir karar birden çok ilkeye dokunsa bile karaktere tek willpowerEvent uygula. Niyet belirsizse oyuncuya sor.'
    ],
    files: ['protokol/MEKANIK.md']
  },
  {
    version: '4.78',
    changes: [
      'İrade zara harcanmaz. Kıl payı ıskalama (softFail) hafif bedelle hemen çözülür. Kampın dinlenme ve ikili sahnesi stresi azaltır.',
      'playerPatches[id].willpowerEvent: compromise (oyuncunun yazdığı ilkeye ağır taviz, −1), shock (sarsıcı kayıp/ihanet, −2), stand_by_principle (baskıda ilkeye bağlılık, +1), reflection (sarsıntıyla anlamlı yüzleşme, +1).',
      'Köprü görev başına her karaktere en fazla +1 verir. Pakette missionId, rosterSnapshot[].principle ve willpowerRecovered gelir. Yeni görev gerçekten başlarken cevaba yeni missionId yaz.'
    ],
    files: ['protokol/MEKANIK.md']
  },
  {
    version: '4.77',
    changes: [
      'Görsel Ajanı bağlı değil: bir işi ~3 dk hiçbir ajan almazsa Host’a Codex talimatlı bant, sana uyarı notu gider. Görsel alt ajanı çıkarabilirsin; yeni görsel isteme. Ayrıntı: protokol/AJANLAR.md › Görsel Ajanı.'
    ],
    files: ['protokol/AJANLAR.md']
  },
  {
    version: '4.76',
    changes: [
      'Sabit masa kuralı (ayar değil, her pakette tableLimits.hint): romantik/cinsel yakınlık yalnızca erkek–kadın ya da kadın–kadın; erkek–erkek arasında asla yok (NPC’ler dahil: flört, ima, kıskançlık da yok). Erkekler arası bağ yoldaşlık, kardeşlik, güven; kamptaki ikili sahne de öyle. Ayrıntı: protokol/YAZIM.md › Masa sınırları.'
    ],
    files: ['protokol/YAZIM.md']
  },
  {
    version: '4.75',
    changes: [
      'Görsel Ajanı battlemap işinde konum bildirme komutunu wait-for-media-job çıktısında hazır görür (--props konteyner:50:30/rampa:10:55, tırnaksız). GM için değişiklik yok.'
    ],
    files: []
  },
  {
    version: '4.74',
    changes: [
      'Dünya haritası: yeni sektörü lat/lon ile yaz ({ "lat": 59.9, "lon": 30.3, "place": "…" }); köprü x/y’yi görselin izdüşümünden hesaplar, konumsuz sektörde uyarır. place oyuncunun sektör kartında 📍 satırıdır.',
      'Sabit coğrafya: S-04 = İstanbul’un kuzeybatı sanayi çeperi, KULE = Berlin (diğerleri: Kaçkar Dağları, Norilsk, Tokyo Körfezi, Detroit, Orta Sahra). Anlatıda bununla çelişme. Ayrıntı: protokol/HARITA_MEDYA.md › Küresel Harita.'
    ],
    files: ['protokol/HARITA_MEDYA.md']
  },
  {
    version: '4.73',
    changes: [
      'Battlemap hizalama: battlemap işi krokideki sabit nesnelerin yerleşimini (layout) Görsel Ajanına taşır; ajan gerçek konumları bildirirse köprü props ve üstlerindeki jetonları hizalar, gmNotes neyin kaydığını yazar: yeni konumlara göre anlat. Ayrıntı: protokol/HARITA_MEDYA.md.',
      'Otomatik battlemap: tacticalMapPatch ile kurduğun kroki arka plansız kaldıysa ve battlemap istemediysen köprü başlık + nesne yerleşiminden ısmarlar (autoMedia: false kapatır). Ayrıntı: protokol/AJANLAR.md.'
    ],
    files: ['protokol/HARITA_MEDYA.md', 'protokol/AJANLAR.md']
  },
  {
    version: '4.72',
    changes: [
      'Kamp aşaması: campPatch.open { label } kamp kurar, close: true (ya da sahne değişimi) toplar. Kamptayken tehlike sayacı ilerlemez (clockPatch tick/set ve clockOnFail düşer, uyarı).',
      'Oyuncular etkinlik seçer, köprü uygular: actions[].campActivity { kind: dinlen | sohbet | tamir | antrenman | ikili, targetName?, effect }. Her etkinliğe kısa sahne; sohbet iyi geçerse trustDelta +1, tamire somut kazanç; 1–2 tehlikesiz kamp olayı. Pakette camp { label, rounds, hint }; 3 turdan sonra departurePatch ile toparla. Ayrıntı: protokol/MEKANIK.md › Kamp Aşaması.'
    ],
    files: ['protokol/MEKANIK.md']
  },
  {
    version: '4.71',
    changes: [
      'Kalkış noktası: departurePatch.open { label, destination?, propId? } bant açar, oyuncular "🚐 Bin" der (Host "Herkesi bindir"). Pakette departure { boarded, missing, ready, hint }. ready değilken sahneyi değiştirme; herkes binmeden scenePatch.title değişirse köprü uyarır (zorunlu geçişte departurePatch.forced: true). close: true kapatır; sahne değişince kendiliğinden kapanır.',
      'Geçiş kartı: scenePatch.transition "20 dakika sonra" (yalnız title değişince) herkesin ekranında ⏩ kartı ve akışta satır. Ayrıntı: protokol/YAZIM.md › Kalkış Noktası & Geçiş Kartı.'
    ],
    files: ['protokol/YAZIM.md']
  },
  {
    version: '4.70',
    changes: [
      'Masa sınırları: her pakette tableLimits { romance: acik | kapali_kapi | yok, lines?, hint }. Host belirler; değişince gmNotes uyarısı. lines kesin sınırdır, hiçbir anlatı dokunmaz; romance NPC kartından önce gelir.',
      'İlk izlenim: codexAdd.npcs[].firstImpression (yoksa ilk notes) bir kez yazılır, değişmez; notes güncellenmeye devam eder. codexAdd.npcs[].card artık atılır ve uyarı gelir: kart yalnız gm_secret/npcs.json’da.'
    ],
    files: ['protokol/YAZIM.md', 'protokol/KAMPANYA.md']
  },
  {
    version: '4.69',
    changes: [
      'Sahnedekiler: scenePatch.cast ["id"|"ad", …] sahnedeki NPC listesini baştan yazar; konuşan kodeks NPC kendiliğinden eklenir, mekân değişince sıfırlanır (oyunculara gitmez). writingAid.cast her oyuncu turunda { id, name, trust, card | needsCard, lastLine, reaction? } verir; susan NPC düşmez.',
      'NPC kartı: gm_secret/npcs.json › npcs[].card (temperament, voice, want, fear, quirk, softensTo, angeredBy, relations[{to,kind,note}], romance). needsCard ise arşivciye yazdır. reaction: o NPC’yi anan oyuncu, onu yumuşatan/kızdıran şey ve sahnedeki yakınının bakışı: yakın araya girer.',
      'writingAid.npcThreads: aynı oyuncu aynı NPC’yi 5+ hamlede andı, güven değişmedi → o cevapta ilerlet ya da net kapat. Oda kuralı (kapalı kapı), erteleme döngüsü yok, rekabet → drama: protokol/YAZIM.md.'
    ],
    files: ['protokol/YAZIM.md', 'protokol/KAMPANYA.md', 'protokol/AJANLAR.md']
  },
  {
    version: '4.68',
    changes: [
      'İradenin yüzü: writingAid.willpower = iradesi sarsılan oyuncular { name, willpower, tier, sign, ask, whisper? }. SARSILMIŞ/ÇÖKÜŞ her tur gelir: o turda karakteri bir anla göster; TEREDDÜT yalnız indiği tur. sign mizaca göre dışa vurum örneğidir. whisper varsa kademe yeni düştü: o oyuncuya whispers ile 1–2 cümlelik iç ses yaz (from: "İÇ SES"); yazmazsan köprü bir kez hatırlatır.'
    ],
    files: ['protokol/MEKANIK.md']
  },
  {
    version: '4.67',
    changes: [
      'Otomatik görsel: kodekste olup en az 2 kez konuşmuş, portresiz NPC için portre; scenePatch.title değişip mediaUrl/video/scene isteği yoksa yeni mekân için sahne görseli. Köprü kendisi ısmarlar (prompt yalnız kodeks/sahne bilgisinden), bilgi notu düşer; aynı NPC/mekâna bir kez. Daha iyisini istersen mediaRequests ile kendin iste; istemediğin cevapta üst düzeye "autoMedia": false yaz.',
      'Hazırlık görselleri: Hazırlık Ajanı oturumdan önce portre/battlemap/sahne ısmarlayabilir. Portre NPC dosyasına eklenir; battlemap/sahne yerleşmez, "🗂️ Hazırlık görseli hazır" notu ve defterdeki "görsel: /media/…" satırıyla o mekâna geçince backdropUrl/mediaUrl olarak kullan.'
    ],
    files: ['protokol/AJANLAR.md']
  },
  {
    version: '4.66',
    changes: [
      'Görsel kotası: Görsel Ajanı kotaya takılırsa iş düşmez, kuyrukta bekler (mediaJobs[].held: true); pakete mediaQuota { agents, held, until, hint } gelir. Bu sürede yeni mediaRequests yazma, görsel alt ajanı çıkarma; sahneyi eldeki görsellerle sür. Başka ajan işi alınca ya da teslim edince mediaQuota kalkar ve bilgi notu gelir. writingAid.visual kota doluyken gelmez.'
    ],
    files: ['GM_PROTOCOL.md', 'protokol/AJANLAR.md']
  },
  {
    version: '4.65',
    changes: [
      'Destek yakınlığı: destek en çok 10 m uzaktaki arkadaşa gider (destekçinin bu turki hareketinden sonra). Uzaksa köprü düşürür, akışa DESTEK ULAŞMADI yazar, pakette assistTarget gelmez.',
      'Takım desteği: actions[].assistTarget "team" (assistTargetName "Takım"). Zar isteyince köprü desteği 10 m içindeki ilk arkadaşın zarına bağlar (önce desteksiz olan); squadEffects[] team: true, forRollId. Bonus yazma; destekçinin o zardaki payını anlat.'
    ],
    files: ['GM_PROTOCOL.md', 'protokol/MEKANIK.md']
  },
  {
    version: '4.64',
    changes: ['Köprü TTS iyileştirmesi: dakikada 10/günde 100 RPD sınırına karşı kısa "dedi." ara tasvirlerini ayırmama + tur başı parça bütçesi, RPM hız freni, 429 bekle-tekrar dene ve GEMINI_API_KEY_BACKUP devralması eklendi. GM protokolünde değişiklik yok.'],
    files: []
  },
  {
    version: '4.63',
    changes: ['Oyuncu ekranı: bölüm sonu jeneriği açık pencerelerin üstünde, düğmeleri sağ üstte. GM tarafında değişiklik yok.'],
    files: []
  },
  {
    version: '4.62',
    changes: ['Oyuncu ekranı: kapanışta yazı kutusunda kalan (Hazır verilmemiş) taslak yeni oturumda geri gelir. GM tarafında değişiklik yok.'],
    files: []
  },
  {
    version: '4.61',
    changes: [
      'NPC kimliği: köprü her npc/broadcast repliğini kodeks NPC’sine bağlar (feedEntries[].npcId; etiketteki ayırt edici ad, unvanlar sayılmaz). Emin değilsen "npcId" yaz.',
      'Sabit TTS sesi: NPC’nin ilk aldığı ses etiket değişse de kalır. feedEntries[].voice ya da codexAdd.npcs[].voice: hazır Gemini sesi (Kore, Aoede, Leda, Fenrir, Orus…) ya da "kadın"/"erkek".',
      'writingAid.callbacks seyrekleşti: tur başına en çok 1 anı, en az 3 turda bir, çatışmada hiç; 2 kez önerilip kullanılmayan anı emekli olur.',
      'Oturum sonu: Bitir’de herkeste "Bölüm kapanıyor" şeridi; kapanış cevabın herkeste jenerik olarak oynar (anlatı/NPC satırları tek tek, sonra recapPatch). Kapanışı 3–6 kısa blokla yaz.'
    ],
    files: ['GM_PROTOCOL.md', 'protokol/YAZIM.md', 'protokol/KAMPANYA.md']
  },
  {
    version: '4.60',
    changes: [
      'Keşifte ekip arkadaşının ya da NPC’nin üstüne yürüyen oyuncuyu köprü ~1,5 m yanına bırakır; exploreMoves[].to gerçek yeri verir. Düşman jetonuna dokunulmaz.',
      'Oyuncu ekranı: kroki ortada büyük, aynı noktadaki jetonlar yelpaze açar, araçtaki ekip "🚐 N" rozeti olur (yalnız çizim; konumlar değişmez).'
    ],
    files: ['GM_PROTOCOL.md', 'protokol/HARITA_MEDYA.md']
  },
  {
    version: '4.59',
    changes: [
      'scenePatch.conditions: sis, karanlık, yağmur, fırtına, duman, kalabalık, kar (en çok 3, [] temizler, yeni sahnede yazmazsan öncekiler sürer). Köprü etkiyi zara ekler (toplam ±3); DC’yi aynı sebeple yükseltme. Tablo MEKANIK.md › Ortam Koşulları.',
      'Gergin sahnede yürüme bütçesi: gizlilik açıkken ya da dolmamış tehlike sayacı varken tur başına 20 m. tacticalMapPatch.exploreBudgetM: sayı (5–200), false (hep sınırsız), null (otomatik).',
      'Dolmamış tehlike sayacını kaldırırsan köprü uyarır; sahne değişirken açık tehlike sayacı varsa not düşer. Sayacın sonucunu anlatmadan sahne atlama.',
      'writingAid.balance yeni level: mono_stat (zarların %70’i aynı stat; topStat, topStatShare). Hamleye göre GÜÇ, DAYANIKLILIK, KONTROL kullan.'
    ],
    files: ['GM_PROTOCOL.md', 'protokol/MEKANIK.md', 'protokol/HARITA_MEDYA.md', 'protokol/YAZIM.md']
  },
  {
    version: '4.58',
    changes: [
      'pendingRolls[].tier: kolay (DC 8–11), orta (12–14), zor (15–17), ölümcül (18–20). DC yazmazsan köprü kademenin ortasını koyar; çelişirse DC kalır ve not gelir. Paketteki her zarda tier var.',
      'resolvedRolls[].result.outcome: critical | strong (DC+5: ekstra kazanç) | success | near_miss (1–2 eksik) | fail | critical_fail. near_miss zarda oyuncu karar verir: latePush: true (2 irade + 1 stres, zar başarıya döndü; bedeli anlat) ya da softFail: true (başarısız ama bedel hafif).',
      'Denge uyarısı: hedef başarı %60–75; eşikler %80 (easy) ve %45 (hard); yeni level "narrow" (DC’ler 3 puanlık banda sıkışmış).',
      'Her ıskalama bir şey götürür: son 6 başarısız zardan en az 4’ü görünür bedel getirmediyse köprü gmNotes ile uyarır (hasar, stres, irade, mermi, eşya, tehlike sayacı, takviye, savunma zarı sayılır).'
    ],
    files: ['GM_PROTOCOL.md', 'protokol/MEKANIK.md', 'protokol/YAZIM.md']
  },
  {
    version: '4.57',
    changes: [
      'Düşmanlara isabet başına hasar: combatPatch.enemies[].damage. Yazmazsan köprü türüne göre doldurur (tabanca/dron 3, tüfek/Asayiş 4, çifte/komando/ağır 5, Gözetmen/plazma/keskin 6); paketteki combat.enemies[].damage değerini isabette hpDelta olarak kullan.',
      'Ayaktaki her düşman her çatışma turunda birini hedef alır: defense: true zarı iste, başarısızsa hasarını uygula. Ateşi açıktaki oyuncuya yoğunlaştır.',
      'Çatışma ölçeği: en az ceil(oyuncu/2) düşman ve oyuncu başına 6 toplam can; azsa enemiesAdd ile takviye. Köprü zayıf çatışmayı, saldırısız turu ve hasarsız biten çatışmayı gmNotes ile bildirir.',
      'Destek artık Avantaj değil: desteklenen oyuncunun o turdaki ilk zarına +2 (her ek destekçi +1, en çok +3). Gergin sahnede (çatışma ya da dolmamış tehlike sayacı) destek veren +1 stres öder; köprü uygular, resolvedRolls[].assistBonus / assistStress olarak gelir.'
    ],
    files: ['GM_PROTOCOL.md', 'protokol/MEKANIK.md']
  },
  {
    version: '4.56',
    changes: ['Yalnız köprü içi düzeltmeler (kilitli dosyaya yazımda yeniden deneme, konuşmacı adında ı/i eşleşmesi); protokolde değişiklik yok.'],
    files: []
  },
  {
    version: '4.55',
    changes: [
      'writingAid.recapDraft oyun ortasında artık gelmez. Bölüm anları yalnız oturum sonu paketinde sessionEnd.beats olarak gelir. Oyun ortasında sahneyi kendiliğinden kapatıp zaman atlama; oyuncular bir yere gitmeye karar verse bile yolculuğu ve varışı bir tur olarak oynat.',
      'Oturum sonu: kapanış cevabı tur numarasını ilerletmez. sessionEnd.carriedActions oyuncuların yazıp oynanmamış hamleleridir; sonraki oturumun ilk turuna taşınır, kapanışta onları sonuçlandırma.',
      'resolvedRolls[].willpowerTierShift (to, cue): Kendini Zorla iradeyi bir kademe düşürdüyse gelir; cue’daki psikolojik etkiyi o cevabın anlatısında göster.',
      'Dünya haritası çerçevesi 100×56 (görselle aynı oran, kırpılmaz). Sektör koordinatları pakette bu çerçevededir; HARITA_MEDYA.md’de coğrafi referans noktaları var.',
      'Battlemap işleri sabit 3:2 oranında üretilir ve krokiye (100×66) kırpılmadan oturur; hizalamada görselin kenarları krokinin kenarlarıdır.',
      'Köprü sık yapılan şema kaymalarını düzeltip GM notu düşer (clockPatches → clockPatch, scenePatch.video → mediaUrl, location/time → subtitle, audioCue → sfx + ambientMood). Var olmayan feed portresi yerine konuşmacının bilinen portresi konur. Notu gördüğünde doğru alana geç.'
    ],
    files: ['GM_PROTOCOL.md', 'protokol/YAZIM.md', 'protokol/AJANLAR.md', 'protokol/MEKANIK.md', 'protokol/HARITA_MEDYA.md']
  },
  {
    version: '4.54',
    changes: ['Yalnız arayüz (lobi ekranında ve toplanma lobisinde eski anlatıcı sesinin otomatik çalması kapatıldı); protokolde değişiklik yok.'],
    files: []
  },
  {
    version: '4.53',
    changes: ['Yalnız arayüz (devam eden oturumda toplanma lobisi, canlı bağlı/hazır durumu, karakter devralma ve intro ile başlatma); protokolde değişiklik yok.'],
    files: []
  },
  {
    version: '4.52',
    changes: ['Yalnız oyuncu arayüzü ve test ölçümü (oyuncu mesaj kararları ayrı modülde); protokolde değişiklik yok.'],
    files: []
  },
  {
    version: '4.51',
    changes: ['Yalnız arayüz ve geliştirici araçları (Host mesaj kuralları ayrı modülde, gönderim öncesi testler); protokolde değişiklik yok.'],
    files: []
  },
  {
    version: '4.50',
    changes: [
      'Kroki denetimi: GM kroki yamasından sonra köprü duvara / tam sipere gömülü jetonu en yakın boş yere çeker (bina içi serbest) ve GM notu düşer. Kroki kurulduğunda ya da props/tokens değiştiğinde kapalı alanda kalan oyuncuyu, hiçbir oyuncunun varamadığı çıkışı ve yolu olmayan devriye durağını GM notu olarak yazar (kapalı/kilitli kapılar açılabilir sayılır). Bilerek kurulmuş hücreyse notu yok say.'
    ],
    files: ['protokol/HARITA_MEDYA.md']
  },
  {
    version: '4.49',
    changes: [
      'Yürünemez engeller: wall, building, tam siper (cover: full / sight: full) ve kapalı kapı artık yürünemez. Köprü oyuncu ve nöbetçi jetonlarını etrafından en kısa yoldan dolaştırır; gidilemeyen yere bırakılan jeton ulaşabildiği en yakın noktada durur (blockedBy). Yarım siper, araç, yol, çıkış, alan geçilebilir.',
      'Gizlilik zarları, tehlike alanları, gören düşmanlar ve çatışmadaki 9 m menzil gerçek yol boyunca hesaplanır. Dolanan yürüyüşte exploreMoves[].via ve actions[].move.via köşe noktalarını verir. Odayı duvarla kurarken girişe kapı ya da boşluk bırak.'
    ],
    files: ['GM_PROTOCOL.md', 'protokol/HARITA_MEDYA.md']
  },
  {
    version: '4.48',
    changes: ['Yalnız yazan oyuncu: oyuncuların çoğu jetonu sürüklemeyi bilmez. Hamlesinde bir yere gittiğini yazıp jetonunu yürütmediyse (exploreMoves boşsa) ve anlatında oraya varıyorsa jetonu tokenMoves ile sen taşı; kapalı kapı için önce open: true yaz; yol bir düşman görüşünden geçiyorsa riski sen tart. (Oyuncu arayüzünde de yazıda geçen yere tek tıkla yürüten bir ipucu var.)'],
    files: ['GM_PROTOCOL.md', 'protokol/HARITA_MEDYA.md']
  },
  {
    version: '4.47',
    changes: [
      'Kapılar: props içinde kind: door ({ id, label, x, y, w, h } + open, locked, lockDc 5–30 (14), lockStat (agi), key, creaky). Kapalı kapı görüşü ve geçişi keser; açık kapı kesmez. Yazmadığın alan korunur.',
      'Oyuncular yanındaki kapıyı ✋ ile kendileri açar/kapatır; kilitliyse anahtar (key) ya da pasif kurcalama zarı (başarısızsa 10 m ses). Nöbetçiler yolundaki kapıyı açıp açık bırakır (patrolEvents[].doors). Pakette doorEvents gelir; lockDc/lockStat/key oyunculara gitmez.'
    ],
    files: ['GM_PROTOCOL.md', 'protokol/HARITA_MEDYA.md']
  },
  {
    version: '4.46',
    changes: ['Protokolde kural değişikliği yok: yalnızca Tek Başına Önizleme (tarayıcı içi Dummy GM ve dummy takım üyeleri).'],
    files: []
  },
  {
    version: '4.45',
    changes: [
      'Arama ve vazgeçme: alert alan düşman vardığı yerde 2 tur etrafa bakınır (alert.searched sayar, koni sağa sola döner), kimseyi görmezse şüpheyi kendisi bırakır. Rotası varsa rotasına, yoksa şüphelenmeden önceki yerine (post: { x, y, facing? }) yürüyüp eski yönüne döner. alert: false aynı dönüşü başlatır; x/y ya da tokenMoves ile konumlarsan post unutulur.',
      'patrolEvents kind artık patrol | investigate | search | giveup | return; bakınırken konisine giren oyuncuya da gizlilik zarı atılır.'
    ],
    files: ['GM_PROTOCOL.md', 'protokol/HARITA_MEDYA.md']
  },
  {
    version: '4.44',
    changes: ['Yalnız oyuncu arayüzü: krokide jetonlar yeni tura kayarak geçiyor (sisli jeton solar, duvar arkasına sıçrayan solup belirir). GM için kural değişikliği yok.'],
    files: []
  },
  {
    version: '4.43',
    changes: [
      'Gürültü: cevaba noises: [{ x, y, rM? (m, varsayılan 10), label }] ekle; masaya "🔊 SES" düşer, halkadaki düşmanlar alert { noise: true } alıp sıradaki tur oraya yürür. Tetikleyicide noise / failNoise (m) sesi bölgenin ya da nesnenin yerinde çıkarır.',
      'Oyuncular keşifte 🪨 Taş At ile en fazla 12 m öteye 8 m ses çıkarır (tur başına bir). Pakette noiseEvents (kind: throw | trigger | gm, heard: duyanlar) gelir; heard oyunculara gitmez. Sisli sahnede görülmeyen düşmanın adı gizlilik satırına düşmez.'
    ],
    files: ['GM_PROTOCOL.md', 'protokol/HARITA_MEDYA.md']
  },
  {
    version: '4.42',
    changes: [
      'Savaş sisi: tacticalMapPatch.fog: true (fog: false kapatır) + visionM (4–50 m, varsayılan 15). Oyunculara yalnız ekibin görüş menzilinde ve görüş hattında olan düşmanlar gider; görülmeyenin yalnız son görüldüğü yer. Çatışmada sis kalkar.',
      'tokens[].hidden: true jetonu her sahnede sis kuralına tabi kılar (pusucu); hidden: false kaldırır. Pakette tam kroki ve tacticalMap.fogSeen (ekibin son gördüğü yerler) gelir; oyuncuların görmediğini anlatıda ele verme.'
    ],
    files: ['GM_PROTOCOL.md', 'protokol/HARITA_MEDYA.md']
  },
  {
    version: '4.41',
    changes: [
      'Devriye: tacticalMapPatch.tokens[].patrol: [{ x, y, facing? }] (en fazla 8, sıradaki duraklar). Köprü çatışma dışında her yeni oyuncu turunda jetonu sıradaki durağa yürütür; o cevapta x/y ya da tokenMoves ile konumladığın jeton o tur yürümez. patrol: null rotayı kaldırır.',
      'Gizlilik sahnesinde devriyenin yeni konisine düşen oyuncuya Çeviklik zarı atılır. Fark eden düşman alert { x, y, by } alır, rotasını bırakıp her tur oraya en fazla 8 m yürür; alert: false ya da yeni patrol rotaya döndürür. Pakette patrolEvents gelir; fark edilenler sürpriz kararında da sayılır.'
    ],
    files: ['GM_PROTOCOL.md', 'protokol/HARITA_MEDYA.md']
  },
  {
    version: '4.40',
    changes: [
      'Sürpriz: combatPatch açılırken surprise: "players" (ekip pusu kurdu, düşmanlar surprised: true ve 1. rauntta hareket etmez) | "enemies" (ilk hamle düşmanda, sırada önce düşmanlar) | "none". Gizlilik sahnesinde yazmazsan köprü seçer: o tur fark edilen varsa enemies, yoksa players; gmNotes söyler.',
      'Paketteki combat.surprise { side, round, reason? } 1. raundu gösterir; o raundu ona göre çöz. Raunt çözülünce köprü sürprizi kaldırır, sıra normale döner. exploreMoves[].checks[].cover artık gerçekten gelir.'
    ],
    files: ['GM_PROTOCOL.md', 'protokol/MEKANIK.md', 'protokol/HARITA_MEDYA.md']
  },
  {
    version: '4.39',
    changes: [
      'Görüş hattı: düşman konisini building, wall ve cover: "full" nesneler keser; arkasındaki oyuncu görülmez (watchers/gizlilik zarı yok). cover: "half", vehicle, obstacle ve kind: "cover" yarım siperdir: gizlilik zarına +2, exploreMoves[].checks[].cover siperin adını verir.',
      'Görüşü elle ayarlamak için props[].sight: "full" | "half" | "none" (ör. cam bölme none, yüksek çit full). Gizli düşmanı siper arkasına koyarken koninin kesildiğini hesaba kat.'
    ],
    files: ['protokol/HARITA_MEDYA.md']
  },
  {
    version: '4.38',
    changes: [
      'Tetikleyiciler: triggersPatch { add, remove, clear } ile keşifte köprünün anında işlettiği bölge (kind: zone, x/y/r) ve etkileşim (kind: interact, target, verb) olayları kurulur: reveal metni, pasif roll { stat, dc }, successText/failText, halt, gizli note. Tarayıcıya gitmez; pakette triggers ve triggerEvents olarak gelir.',
      'Gizlilik sahnesi: tacticalMapPatch.stealth: true iken tehlike alanına ya da düşman görüşüne giren oyuncuya köprü pasif Çeviklik zarı atar (zones[].dc, tokens[].detectDc, detect: false). Başarısızsa oyuncu orada durur, exploreHalt kurulur; exploreMoves[].checks / spotted gelir.',
      'triggerEvents ve exploreHalt olmuş olaylardır: masadaki metni tekrarlama, devamını anlat, eşya/hasar gibi sonuçları kendi yamalarınla uygula. Kroki replace/clear olunca eski tetikleyiciler silinir.'
    ],
    files: ['GM_PROTOCOL.md', 'protokol/HARITA_MEDYA.md']
  },
  {
    version: '4.37',
    changes: [
      'Keşif modu: çatışma dışında oyuncular Oyuncu Turu sırasında jetonlarını krokide serbestçe yürütür, köprü konumu hemen uygular. Pakette exploreMoves ({ name, from, to, distanceM, endsAt?, coverNear?, zones?, watchers? }) gelir; tacticalMap güncel konumları gösterir. Olmuş say, tekrar taşıma.',
      'zones (tehlike alanı) ya da watchers (oyuncuyu görüş konisinde tutan düşman) doluysa o turda fark edilmeyi anlat ya da gizlilik zarı iste.',
      'Yürümenin anlamsız olduğu yerde tacticalMapPatch.explore: false (+ exploreNote) ile kapat, explore: true ile aç; kapalıyken eskisi gibi moveIntent gelir ve tokenMoves ile taşırsın.'
    ],
    files: ['GM_PROTOCOL.md', 'protokol/HARITA_MEDYA.md']
  },
  {
    version: '4.36',
    changes: [
      'Çatışmada taahhütlü hareket: combat.active iken oyuncunun hareket okunu köprü menzile (9 m + ÇEV, 7–12 m) ve siperlere göre doğrulayıp jetonu tur gönderilirken taşır. Pakette actions[].move ({ committed, from, to, distanceM, budgetM, clamped, blockedBy?, coverNear?, label? }) gelir.',
      'Bu jetonu tokenMoves ile tekrar taşıma; yalnız anlatıda gerekçesi varsa (yolda vuruldu, önü kesildi) durduğu yere çek. Çatışma dışında moveIntent eskisi gibi: yol açıksa tokenMoves ile sen taşırsın.',
      'Arayüz: çatışmada kroki oyuncuların ekranında ortaya geçer, sahne görseli küçük karta iner. GM için ek iş yok.'
    ],
    files: ['GM_PROTOCOL.md', 'protokol/HARITA_MEDYA.md']
  },
  {
    version: '4.35',
    changes: ['Yalnız köprü ve Host arayüzü: public_state her yazışta artan bir stateSeq damgası taşıyor; Host eski damgalı durumu yok sayıyor. GM bu alana dokunmaz; kural değişikliği yok.'],
    files: []
  },
  {
    version: '4.34',
    changes: ['Yalnız oyuncu arayüzü ve testler: Kendini Zorla zarının bildirimi +2 irade bonusunu da gösteriyor. GM için kural değişikliği yok.'],
    files: []
  },
  {
    version: '4.33',
    changes: ['Yalnız oyuncu arayüzü: hamle kutusuna 💬 Replik düğmesi geldi; replikler hamle metninde 💬 "…" olarak, paketteki `actions[].speech` alanında her zamanki gibi gelir. GM için kural değişikliği yok.'],
    files: []
  },
  {
    version: '4.32',
    changes: ['Yalnız Host arayüzü ve köprü: oturum raporunun gönderilip gönderilmediği Host ekranında bildiriliyor. GM için değişiklik yok.'],
    files: []
  },
  {
    version: '4.31',
    changes: [
      'codexAdd.npcs içine gizli bilgi taşıyan alan (secret, gizli…, hidden…, agenda, plan, truth, gerçek…, gm…) yazma: oyunculara gider; köprü atar ve uyarır. Gizli katman gm_secret/npcs.json + factsAdd.',
      'Çekirdek inceltildi (kural değişmedi): edebî ritim ayrıntısı YAZIM ekindeki mevcut bölümlere bağlandı, kasa/destek ve adil oyun MEKANIK, otomatik ön hazırlık AJANLAR, örnek tacticalMapPatch HARITA_MEDYA ekine taşındı.'
    ],
    files: ['protokol/KAMPANYA.md']
  },
  {
    version: '4.30',
    changes: [
      'Kural değişikliği yok: Köprü artık zar, destek, eşya devri, tedavi, alınan hasar ve en yüksek stresi spoiler-free `sessionStats.players` içinde sayıyor; "Operasyon Karnesi & Ekip Ödülleri" (Discord kopya + Host Watch Party), saha krokisinde sürükle-bırak hareket oku + canlı menzil cetveli ve dinamik Web Audio çatışma gerilim müziği eklendi.'
    ],
    files: []
  },
  {
    version: '4.29',
    changes: [
      'Kendini Zorla (Aktif İrade Harcama) eklendi: oyuncu normal zarlarda (kırılma ve ikna çekişmesi hariç) kendi isteğiyle 2 İrade harcayarak +2 zar bonusu alabilir; köprü İrade\'yi düşürür ve resolvedRolls[].pushWillpower alanıyla bildirir.',
      'Arayüz iyileştirmeleri: aktif oyunculardan son 1 kişi hazırsız kaldığında o oyuncunun Hazır butonu parlar ve nazik bir uyarı çalar; ağır yaralı/kanamalı veya panik/sarsılmış durumdaki oyuncunun ekran kenarlarında ince atmosferik vignette belirir.'
    ],
    files: ['protokol/MEKANIK.md']
  },
  {
    version: '4.28',
    changes: [
      'Kural değişikliği yok: Bölüm 2 açılışı için 47 sn\'lik sesli "Önceki Bölümde..." sinematik özet videosu (docs/assets/recap_chapter2.mp4) ve Host\'un tüm oyuncularda aynı anda başlatabildiği Watch Party P2P oynatıcısı eklendi.'
    ],
    files: []
  },
  {
    version: '4.27',
    changes: [
      'Kural değişikliği yok: Bölüm 1 Sinematik İntrosu\'nun Marek sahnesi omuz arkası çekimle yenilenerek dudak senkronu uyumsuzluğu tamamen giderildi (radyo kapanma anı ve 3. Bulvar barikat ses zamanlaması kareye oturtuldu).'
    ],
    files: []
  },
  {
    version: '4.26',
    changes: [
      'Kural değişikliği yok: Lobide karakter kilitlerken Mizaç seçimi uyarısı/zorunluluğu eklendi (Dinamik İrade boş kalmaz) ve bio-polish yedek metnindeki Türkçe "İ" küçük harf dönüşümü düzeltildi.'
    ],
    files: []
  },
  {
    version: '4.25',
    changes: [
      'Kural değişikliği yok: Bölüm 1 Sinematik İntrosu (intro_chapter1.mp4) 2×15 sn Omni Flash 1.2 Marek minibüs içi planları ve Türkçe seslendirmeyle (Solberg araç radyosu kesintisi + Marek brifingi + 3. Bulvar barikat & tarama dronu yaklaşması) yükseltildi.'
    ],
    files: []
  },
  {
    version: '4.24',
    changes: [
      'Kural değişikliği yok: Doğal 20 / Doğal 1 atıldığında tüm masada görünen 1.8 sn sinematik kritik zar rozeti + SFX ve 📁 DOSYA sekmesinde tarayıcıya özel Kişisel Saha Notlarım kutusu eklendi.'
    ],
    files: []
  },
  {
    version: '4.23',
    changes: [
      '5 yeni hazır düşman portresi (enemy_peacekeeper.jpg, enemy_drone.jpg, enemy_heavy.jpg, enemy_sniper.jpg, enemy_thug.jpg + mevcut enemy_overseer.jpg) eklendi; tokens[].icon (guard|drone|heavy|sniper|thug|alien) veya Türkçe düşman adıyla kroki jetonuna, BG3 inceleme kartına ve konuşmacı bandına otomatik bağlanır (sıfır P2P yükü).'
    ],
    files: ['protokol/HARITA_MEDYA.md']
  },
  {
    version: '4.22',
    changes: [
      'Ortak Araç / HQ Kasası (Ekip Stash\'i) eklendi: GM `stashPatch: { label, accessible: true|false, add, remove }` ile ekip deposunu yönetir ve her tur paketinde `stash` özetini görür.',
      'Kasa `accessible: true` iken (HQ / güvenli ev / Marek\'in minibüsü) oyuncular 5 slotluk teçhizatlarını görev rotasına göre kasayla değiştirebilir (`🚐 Kasaya` / `📤 Al`); sahaya yaya çıkıldığında `accessible: false` yapılarak sihirli sandık engellenir.'
    ],
    files: ['GM_PROTOCOL.md', 'protokol/MEKANIK.md']
  },
  {
    version: '4.21',
    changes: [
      'Destek Ver (Yardım Et / Assist) mekaniği eklendi: oyuncu hamle kutusunda canlı bir takım arkadaşına destek seçtiğinde inbox paketinde actions[].assistTarget / assistTargetName gelir ve köprü hedef arkadaşın o turki zarlarına otomatik Avantaj (2d20↑) uygular.',
      'Oyuncular görev belgeleri (type: "intel") dışındaki eşyaları 📦 Bırak / Zulala ile bırakarak 5 slotlu envanterde yer açabilir; yeni GM fısıltıları sahne altında tıklanabilir bildirim şeridi + sesli uyarıyla görünür.'
    ],
    files: ['GM_PROTOCOL.md', 'protokol/MEKANIK.md']
  },
  {
    version: '4.20',
    changes: [
      'Edebî Üslup, Ritim & Anti-Kalıp Kuralları (protokol/YAZIM.md): 1 tur = 1 an (çatışma sonu + yolculuk + varışı tek paragrafta özetleme), zar öncesi kısa çerçeve (çift anlatım yasağı), 600+ karakter tek blok duvar paragraf yerine 2–3 kısa narration bloğu, NPC seçenek menüsü ("birincisi/ikincisi, karar sizin") yasağı, klişe/ünlem/tarz kopyalama yasağı ve oyuncu RP anlarına alan bırakma.',
      'Köprü & check-reply.mjs otomatik üslup denetçisi genişletildi: wallParagraph, preRollLong, exclamationFlood, npcMenu, clicheRepeat ve styleEcho artık otomatik üslup notu üretir ve host yazım karnesine işlenir.',
      'HAZIRLIK_AJANI_PROTOKOLU.md edebî malzemeyle güçlendirildi: sahne başına 1 özgün/tuhaf ayrıntı, her ana NPC için fiziksel tik ve konuşma sınırı (doğal diyalog).'
    ],
    files: ['GM_PROTOCOL.md', 'protokol/YAZIM.md', 'HAZIRLIK_AJANI_PROTOKOLU.md']
  },
  {
    version: '4.19',
    changes: [
      'Göreve Geçiş, Rota & Yaklaşma (Işınlama Yasağı): Yeni görev/mekân açılırken oyuncuları tek turda hedefin/çatışmanın ortasına ışınlama; önce 2–3 yaklaşma rotası ve hazırlık fırsatı sun, gerektiğinde seçilen rotada kısa bir yol/keşif anı oynat ve geçişi hedefin ortasına değil eşiğine kes ki ilk teması oyuncular başlatsın.'
    ],
    files: ['GM_PROTOCOL.md', 'protokol/YAZIM.md']
  },
  {
    version: '4.18',
    changes: [
      'DC çeşitliliği (10/13/16/19 bandı + flat_low_dc uyarısı) ve İrade (willpowerDelta) hatırlatması güçlendirildi.',
      'Yeni mekânlara geçerken özel sahne görseli (kind: "scene") için writingAid.visual ve check-reply uyarısı eklendi.',
      'Battlemap zemininde hareketli araç/insan/dron çizdirmeme kuralı, anlatı ↔ kroki props tutarlılığı, teslim sonrası hizalama notu ve düşmanlaşan (trust: -2 / combat) NPC jetonlarının otomatik kırmızıya dönmesi eklendi.',
      'Ses/VN motoru yükseltildi: kesintisiz ses kuyruğu, P2P ses önceliği, tam TTS zaman damgasıyla (audioCues) otomatik sayfa ilerleme ve tıklanan girişten başlatma, kompakt 2-3 satırlık VN kutusu, renkli zar özet hapları, canlı lobi sınıf rozetleri ve Host açılış Devam/Yeni Oturum seçimi.'
    ],
    files: ['GM_PROTOCOL.md', 'protokol/HARITA_MEDYA.md', 'protokol/KAMPANYA.md', 'GORSEL_AJAN_PROTOKOLU.md']
  },
  {
    version: '4.17',
    changes: ['7. sınıf (Eşkıya / Kabadayı) + tüm 7 sınıf için köprü-yetkili imza sınıf pasifleri ve 3 yeni zar etiketi (intimidate, sleight, first_aid) eklendi (Sıhhiye ilk yardımda stres cezası almaz +1, Eşkıya insan gözdağında avantaj, Sokak Çocuğu kilit avantajı + el çabukluğu/gizlilik +1, Hacker eşyasız hack/tamir avantajı, Gazi tüm silahlara yeterlilik).'],
    files: ['GM_PROTOCOL.md', 'protokol/MEKANIK.md']
  },
  {
    version: '4.16',
    changes: ['5 yeni 15 sn modüler kriz videosu eklendi (assets/crisis_blackout_lockdown.mp4, crisis_drone_swarm.mp4, crisis_tunnel_escape.mp4, crisis_armored_raid.mp4, crisis_orbital_dropship.mp4): ilgili kriz doğal olarak doğduğunda sıfır bekleme ile mediaType: "video" olarak kullanılabilir.'],
    files: ['protokol/HARITA_MEDYA.md']
  },
  {
    version: '4.15',
    changes: ['Kural değişikliği yok: Kayıtlı Karakter Profilleri formun tepesinden lobi üst menüsündeki "💾 Profiller" penceresine taşındı.'],
    files: []
  },
  {
    version: '4.14',
    changes: ['Kural değişikliği yok: lobi karakter oluşturucuya yerel Kayıtlı Profiller (Personas) kaydet/yükle/sil çubuğu eklendi.'],
    files: []
  },
  {
    version: '4.13',
    changes: ['Kural değişikliği yok: "Operasyonu Başlat" intro açılışı ve tek kişilik önizleme modunda oynanabilir faz geçişi düzeltildi.'],
    files: []
  },
  {
    version: '4.12',
    changes: ['Kural değişikliği yok: sağdaki kroki bilgi kutusu kompaktlaştırıldı ("🔍 İncele" başlık satırına sabitlendi, alt butonlar tek satıra alındı).'],
    files: []
  },
  {
    version: '4.11',
    changes: ['BG3 tarzı kroki inceleme kartı (tokens[].inspect & combatPatch.enemies): düşman/aktör jetonlarına role, threat, armor, weapon, traits, resistances, weaknesses, effects ve hiddenWeakness eklenebilir; oyuncu "Zayıf Nokta Ara" yaptığında yalnız weaknesses güncellenir, köprü eski alanları koruyarak birleştirir.'],
    files: ['protokol/HARITA_MEDYA.md']
  },
  {
    version: '4.10',
    changes: ['Kural değişikliği yok: ayrı replik kutusu kaldırılıp ana sahne görseli ferahlatıldı (tırnak içi sözler otomatik actions[].speech olarak ayıklanıyor) ve Tim Durumu 3\'lü bar etiketleri (HP / STR / İRD) rahatlatıldı.'],
    files: []
  },
  {
    version: '4.9',
    changes: ['Otomatik oturum ön hazırlığı: GM oturumu açıp wait-for-turn.mjs\'i başlattığında hazirlik.md yoksa, 12+ saat eskiyse veya Tur 0 ise oyuncudan ekstra prompt beklemeden arka planda hazırlık alt ajanını ("tam" mod) kendisi çıkarır.'],
    files: ['GM_PROTOCOL.md', 'protokol/AJANLAR.md']
  },
  {
    version: '4.8',
    changes: ['NPC Duygu / Ruh Hali (feedEntries[].mood: gergin|öfkeli|korkmuş|alaycı|sıcak|kararlı|yaralı): isteğe bağlı; VN diyalog/konuşmacı portresini renklendirir ve Gemini TTS speechMetadata tonunu otomatik uyarlar.'],
    files: ['protokol/YAZIM.md']
  },
  {
    version: '4.7',
    changes: [
      'NPC Güven Derecesi (codexAdd.npcs[].trust / trustDelta, −2..+2 → DÜŞMAN/ŞÜPHELİ/TEMKİNLİ/GÜVENİYOR/SADIK): yalnız dönüm noktalarında değiştir; köprü akışa kısa bildirim düşer ve Dosya kartında gösterir (dış tavır, sıfır spoiler).',
      'Otomatik Roleplay Anı/Yemin (memoryAdd: [{ text, kind: "vow|bond", playerIds }]): önemli yemin/vicdan kararlarını kaydet; sonraki turlarda writingAid.callbacks içinde geri gelir.'
    ],
    files: ['protokol/KAMPANYA.md']
  },
  {
    version: '4.6',
    changes: ['Kural değişikliği yok: "✨ Hikâye & Amacı Lore\'a Uydur" butonu her iki kutuyu kapsayacak şekilde alt ortak satıra alındı.'],
    files: []
  },
  {
    version: '4.5',
    changes: ['Kural değişikliği yok: lobide varsayılan başlangıç statları çift sayılara hizalandı ve "✨ Lore\'a Uydur" artık hem Hikâye hem Direnişe Katılma Amacı kutusunu birlikte işliyor.'],
    files: []
  },
  {
    version: '4.4',
    changes: ['Kural değişikliği yok: GitHub Pages oyuncu modunda "Odaya Katıl" kutusu üste alınıp öne çıkarıldı; "Online Oda Kur" ikincil olarak alta alındı.'],
    files: []
  },
  {
    version: '4.3',
    changes: ['Kural değişikliği yok: sesli anlatımda konuşan NPC portre vurgusu ve her oyuncu için yerel anlatım hızı (1.0x / 1.15x / 1.3x) eklendi.'],
    files: []
  },
  {
    version: '4.2',
    changes: ['Anlık Saha Krokisi Hareket Oku (moveIntent): oyuncu krokide hedef nokta seçerse actions[].moveIntent ({ x, y, label? }) gelir; yol açıksa tacticalMapPatch.tokenMoves ile o noktaya taşı, tehlikeliyse zar iste.'],
    files: ['protokol/HARITA_MEDYA.md']
  },
  {
    version: '4.1',
    changes: ['Kural değişikliği yok: lobide canlı stat özeti, sınıfa göre dengeli dağılım butonu ve oyuncular için 1-tık Kurallar kopya kâğıdı eklendi.'],
    files: []
  },
  {
    version: '4.0',
    changes: [
      '6 Stat (0–20 D&D ölçeği, 10 nötr, mod ⌊(skor−10)/2⌋): str (GÜÇ), agi (ÇEVİKLİK — ateşli silahlar + weaponId), end (DAYAN.), int (ZEKÂ), cha (KARİZMA — ikna çekişmesi), ctrl (KONTROL — kırılma zarı & çatışma inisiyatifi).',
      'Dinamik İrade (0–10, sabit 10 başlar): playerPatches[id].willpowerDelta / willpower ile düşür/yükselt; 5–6 TEREDDÜT, 1–4 SARSILMIŞ (çelişkili hamlede zor ctrl zarı), 0 ÇÖKÜŞ (istemsiz dürtü tepkisi, sonra 3\'e toparlanır).',
      'Eski v3.x 5-statlı yedekler yüklendiğinde köprü karakterleri otomatik v4.0 ölçeğine dönüştürür.'
    ],
    files: ['GM_PROTOCOL.md', 'protokol/MEKANIK.md']
  },
  {
    version: '3.55',
    changes: ['Kural değişikliği yok: köprü kodu modüllere bölündü, GitHub\'da otomatik testler eklendi.'],
    files: []
  },
  {
    version: '3.54',
    changes: ['Kural değişikliği yok: tarayıcı kodu modüllere bölündü.'],
    files: []
  },
  {
    version: '3.53',
    changes: ['writingAid.npcVoices: son konuşan NPC\'lerin son replikleri (aynı sesi sürdür). writingAid.balance: son zarlar fazla kolay/zor ise zorluk ayarı ipucu.'],
    files: ['protokol/YAZIM.md']
  },
  {
    version: '3.52',
    changes: ['Kural değişikliği yok: köprü oyuncuların gördüğü anlatıyı Hikâye Kitabı\'na da yazıyor (host indirebilir).'],
    files: []
  },
  {
    version: '3.51',
    changes: ['Yeni paket türü: eventType "session_end" (Host oturumu bitirir): kapanış sahnesi + recapPatch (speak: true), zar yok; gönderimden sonra arşiv ve "tam" hazırlık.'],
    files: ['protokol/KAMPANYA.md']
  },
  {
    version: '3.50',
    changes: ['Kural değişikliği yok: akış yaması yalnız yeni sürüm oyunculara gider.'],
    files: []
  },
  {
    version: '3.49',
    changes: ['Kural değişikliği yok: P2P akış yaması, fısıltı tekrarının kesilmesi ve host için Zayıf Bağlantı Modu.'],
    files: []
  },
  {
    version: '3.48',
    changes: ['Kural değişikliği yok: GM\'e özel hafıza (writingMemory, gmBriefState) artık oyunculara gönderilmiyor; zayıf bağlantı için ses sıkıştırma uyarısı.'],
    files: []
  },
  {
    version: '3.47',
    changes: ['Kural değişikliği yok: köprü artık GM cevap süresini ölçüp host karnesine yazıyor; bot oyunculu prova aracı eklendi.'],
    files: []
  },
  {
    version: '3.46',
    changes: [
      'Protokol çekirdek + ekler olarak bölündü: GM_PROTOCOL.md artık yalnızca her tur gereken kuralları ve bir Mekanik Kopya Kâğıdı taşır; ayrıntılar protokol/ klasöründe (MEKANIK, YAZIM, AJANLAR, HARITA_MEDYA, KAMPANYA).',
      'Sürüm değişince paketteki protocolChanges alanı yalnızca yeniden okunacak dosyaları söyler; tüm protokolü baştan okuma.'
    ],
    files: ['GM_PROTOCOL.md']
  },
  {
    version: '3.45',
    changes: ['Hazırlık defteri (campaign/gm_secret/hazirlik.md) ve writingAid.prep: sahne değişince deftere bak / hazırlık alt ajanıyla tazelet; tıkanınca hazır komplikasyon kullan.'],
    files: ['protokol/AJANLAR.md']
  },
  {
    version: '3.44',
    changes: ['Alt ajanlar Model: "inherit" ile çıkarılır; yakıt seyrek kullanım ve kısa prompt ile korunur.'],
    files: ['protokol/AJANLAR.md']
  },
  {
    version: '3.43',
    changes: ['invoke_subagent: TypeName "self", Workspace "inherit" (ASLA "branch"); yeni tur alt ajan raporundan önce gelir.'],
    files: ['protokol/AJANLAR.md']
  },
  {
    version: '3.42',
    changes: ['Alt ajan kuralları: görsel, arşivci, özet ve harita hizalama işleri kritik yolun dışında; anlatı, mekanik karar ve gönderim daima GM\'de.'],
    files: ['protokol/AJANLAR.md']
  },
  {
    version: '3.41',
    changes: ['Görseller mediaRequests ile Görsel Ajanına ısmarlanır; köprü yerleştirir, mediaJobs bekleyenleri gösterir.'],
    files: ['protokol/AJANLAR.md', 'protokol/HARITA_MEDYA.md']
  },
  {
    version: '3.40',
    changes: ['Cevap önce campaign/outbox/drafts/ içine taslak yazılır, check-reply --send ile gönderilir. Paket diyeti: kısa brief, needBrief, biyografi yalnız tam pakette.'],
    files: ['GM_PROTOCOL.md']
  },
  {
    version: '3.39',
    changes: ['actions[].style / speech, writingAid.tempo ve writingAid.recapDraft eklendi.'],
    files: ['protokol/YAZIM.md']
  },
  {
    version: '3.38',
    changes: ['Anı bankası: writingAid.callbacks; kullanılan anı için usedCallbacks.'],
    files: ['protokol/YAZIM.md']
  },
  {
    version: '3.37',
    changes: ['Yazım döngüsü (Planla → Yaz → Denetle), "üslup" notları, plan sızıntısı reddi, writingAid (quietPlayers, recentOpenings, habits).'],
    files: ['GM_PROTOCOL.md', 'protokol/YAZIM.md']
  }
];

function parseVersion(v) {
  const [major, minor] = String(v || '').split('.').map((n) => Number.parseInt(n, 10));
  return Number.isFinite(major) ? [major, Number.isFinite(minor) ? minor : 0] : null;
}

export function compareVersions(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) return 0;
  return pa[0] - pb[0] || pa[1] - pb[1];
}

/**
 * `since` sürümünden sonra (`upTo` dahil) gelen değişiklikler, yeniden okunacak dosyaların birleşimiyle.
 * @returns {{ fromVersion: string, toVersion: string, reread: string[], entries: object[] } | undefined}
 */
export function protocolChangesSince(since, upTo) {
  if (!since || compareVersions(since, upTo) >= 0) return undefined;
  const entries = PROTOCOL_CHANGES
    .filter((e) => compareVersions(e.version, since) > 0 && compareVersions(e.version, upTo) <= 0)
    .sort((a, b) => compareVersions(a.version, b.version));
  if (!entries.length) {
    return { fromVersion: since, toVersion: upTo, reread: ['GM_PROTOCOL.md'], entries: [], hint: 'Bu sürüm aralığı için özet yok; GM_PROTOCOL.md çekirdeğini yeniden oku.' };
  }
  const reread = [...new Set(entries.flatMap((e) => e.files || []))];
  return {
    fromVersion: since,
    toVersion: upTo,
    reread,
    entries: entries.map(({ version, changes }) => ({ version, changes })),
    hint: reread.length
      ? 'Tüm protokolü baştan okuma: yalnızca "reread" listesindeki dosyaları oku, sonra bu turu cevapla.'
      : 'Protokolde kural değişikliği yok; hiçbir dosyayı yeniden okumana gerek yok.'
  };
}
