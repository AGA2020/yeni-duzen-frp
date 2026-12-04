// Yama notları — en yeni sürüm EN ÜSTTE olmalı.
// Sürüm rozeti ve "YENİ" işareti otomatik olarak ilk kayıttan okunur.
// Yeni sürüm çıkarırken: buraya kayıt ekle + index.html içindeki ?v= değerlerini güncelle.
export const CHANGELOG = [
  {
    version: '4.52',
    date: '2026-12-04',
    title: 'Kopmayan Bağlantı',
    items: [
      '🔌 Oyunda görünen bir değişiklik yok: oyuncu tarayıcısının Host’tan gelenle verdiği kararlar (durumu eşitleme, kopunca yeniden bağlanma, parça parça inen ses dosyası, zar sonucu, okuma sırası, tek seferlik efektler) ayrı bir modüle taşındı ve artık her gönderimde testten geçiyor.',
      '🧩 Bozuk ya da sırası dışında gelen ses parçası artık dosyayı eksik hâliyle “tamamlandı” saydıramıyor.'
    ]
  },
  {
    version: '4.51',
    date: '2026-12-04',
    title: 'Sağlam Masa',
    items: [
      '🛡️ Oyunda görünen bir değişiklik yok: Host’un oyunculardan gelen mesajları denetlediği kurallar (kimlik, siper, eşya, hareket niyeti, tur paketi) ayrı bir modüle taşındı ve artık her gönderimde testten geçiyor.',
      '🧪 Geliştiriciler için: depoya göndermeden önce testler kendiliğinden çalışır; kırmızıysa gönderim durur.'
    ]
  },
  {
    version: '4.50',
    date: '2026-12-04',
    title: 'Köşeyi Dönen Jetonlar',
    items: [
      '↪️ Jetonlar artık duvarın içinden geçiyormuş gibi görünmüyor: biri duvarın öbür yanına yürüdüğünde jetonu köşeleri dönerek kayar, arkasındaki iz de izlediği yolu gösterir.',
      '🧱 GM krokiyi yanlışlıkla kapalı kutu çizer ya da bir jetonu duvarın içine koyarsa oyun bunu fark eder: duvara gömülü jeton en yakın boş yere çekilir, sıkışmış ekip GM’e bildirilir.'
    ]
  },
  {
    version: '4.49',
    date: '2026-12-04',
    title: 'Duvarlar Yol Keser',
    items: [
      '🧱 Artık duvarların, binaların, tam siperlerin ve kapalı kapıların içinden geçemezsiniz: jetonunuzu sürüklediğinizde en kısa yoldan etrafından dolaşır. Yarım siperin, aracın yanından geçmek serbest.',
      '〰️ Sürüklerken turuncu çizgi gerçek yolu gösterir; köşeleri dönerek kapıya, girişe kıvrılır. Gidilemeyen yere bıraktığınızda jetonunuz ulaşabildiği en yakın yerde durur ve önünüzü kesen şeyin adı yazar.',
      '👁️ Duvarın öbür yanındaki nöbetçi sizi yolda görmez: gizlilik zarları ve tehlike uyarıları yürüdüğünüz gerçek yola göre çıkar. Çatışmada 9 m menziliniz de dolanarak harcanır.',
      '👣 Nöbetçiler de dolaşır; kapalı kapı yolu kısaltıyorsa açıp geçerler.'
    ]
  },
  {
    version: '4.48',
    date: '2026-12-04',
    title: 'Yazdığın Yere Yürü',
    items: [
      '📍 Hamlende krokideki bir yerin ya da birinin adı geçiyor ama jetonun uzaktaysa ("kapıyı dinliyorum" yazdın, kapı 12 m ötede), yazı kutusunun altında "🚶 Oraya yürü" çıkar: tek tıkla jetonun oraya gider. Çatışmada aynı düğme oraya hareket oku koyar.',
      '👆 Jetonunu sürükleyerek yürütebildiğini bilmiyorsan krokide kendi jetonunun üstünde kısa bir ipucu görürsün; ilk yürüyüşünden sonra bir daha çıkmaz.',
      '✍️ Hiç sürüklemesen de olur: yalnız yazdığında GM seni anlattığı yere krokide de taşır.'
    ]
  },
  {
    version: '4.47',
    date: '2026-12-04',
    title: 'Kapılar',
    items: [
      '🚪 Krokide artık gerçek kapılar var: kapalı kapı görüşü ve geçişi tamamen keser. Arkasına saklanın, nöbetçinin görüşünü kapatın. Açık kapıdan herkes görür ve geçer.',
      '✋ Kapının yanına gidip seçin ve "Aç" ya da "Kapat" deyin; GM beklemenize gerek yok. Kilitliyse anahtarı taşıyan açar, taşımayan "Kilidi Kurcala" ile Çeviklik zarı atar (tur başına bir deneme). Kilit direnirse çıkan ses yakındaki nöbetçileri çeker; bazı kapılar da açılırken gıcırdar.',
      '👣 Nöbetçiler yollarındaki kapıyı açıp geçer ve açık bırakır: az önce kapalı olan bir kapı açık duruyorsa biri oradan geçmiştir.'
    ]
  },
  {
    version: '4.46',
    date: '2026-12-04',
    title: 'Tek Başına Önizleme: Dummy GM & Ekip',
    items: [
      '🤖 "Tek Başına Önizleme" artık köprüsüz de tam oynanabiliyor: hamle yazınca yerel Dummy GM turu ilerletir, yerel zar sonuçlarını özetler ve /yardim ile açılan test komutlarını (/zar, /catisma, /hasar, /kapi, /gizlilik, /sis, /fisilti, /sayac) çalıştırır.',
      '👥 Önizlemeye varsayılan olarak 2 dummy takım arkadaşı (Elif ve Cem) eklendi; /ekip 4 yazarak 5 kişilik masa görünümünü ve savaş sisinde ortak görüşü test edebilirsin. Ekip yaralanınca destek (2d20↑) verirler.',
      '🎒 Önizlemede eşya devri (🤝 Ver), bırakma, ortak kasa, fısıltı, taş atma ve kapı/nesne etkileşimi yerel olarak çalışır.'
    ]
  },
  {
    version: '4.45',
    date: '2026-12-04',
    title: 'Arama ve Vazgeçme',
    items: [
      '❓ Şüphelenen nöbetçi artık sonsuza dek o köşede beklemiyor: vardığı yerde iki tur etrafa bakınıyor (görüş konisi önce sağa, sonra sola dönüyor), kimseyi bulamazsa aramayı bırakıyor.',
      '↩️ Aramayı bırakan nöbetçi rotasına, rotası yoksa ilk durduğu yere yürüyüp eski yönüne dönüyor. Krokide ❓ (arıyor) ve ↩️ (dönüyor) işaretlerinden ne zaman geçebileceğinizi kestirin; taş atma hilesi tekrar tekrar işe yarar.',
      '🤫 Etrafa bakınırken konisine girersen yine gizlilik zarı atılır; fark edilirsen ya da yeni bir ses çıkarsa arama baştan başlar.'
    ]
  },
  {
    version: '4.44',
    date: '2026-12-04',
    title: 'Hareketli Jetonlar',
    items: [
      '🚶 Yeni tur gelince jetonlar artık yeni yerlerine ışınlanmıyor: krokide eski yerlerinden yürüyerek geçiyorlar ve arkalarında kısa süre silik bir iz kalıyor. Ekrana o an bakmasan da kimin nereden geldiğini görürsün.',
      '🌫️ Sise giren düşman son görüldüğü yerde solar, sisten çıkan yeni yerinde belirir; animasyon gizli rotayı ele vermez. Duvarın arkasına ya da çok uzağa geçen jeton da kaymaz, solup yeni yerinde belirir.',
      '♿ İşletim sisteminde hareket azaltma açıksa jetonlar eskisi gibi doğrudan yerine geçer.'
    ]
  },
  {
    version: '4.43',
    date: '2026-12-04',
    title: 'Gürültü & Dikkat Dağıtma',
    items: [
      '🪨 Keşifte "🪨 Taş At" ile en fazla 12 m öteye bir taş fırlatabilirsin (tur başına bir kez). Yakındaki düşmanlar sesi duyar ve sıradaki tur oraya yürür: nöbetçiyi kapıdan uzaklaştırıp arkasından geçin.',
      '🔊 Ses artık önemli: başarısız bir kilit kurcalama, kırılan bir cam ya da GM tarafından anlatılan bir gürültü krokide halka olarak görünür ve düşmanları oraya çeker. Kimin duyduğunu bilemezsiniz.',
      '🌫️ Sisli sahnede görmediğiniz biri sizi fark ederse masadaki satır onun adını vermez.'
    ]
  },
  {
    version: '4.42',
    date: '2026-12-04',
    title: 'Savaş Sisi',
    items: [
      '🌫️ Sisli sahnelerde (kroki başlığında 🌫️ Sis) yalnız ekipten birinin görüş menzilinde ve görüş hattında olan düşmanları görürsünüz; görüş ekipçe ortaktır. Menzil dışı karartılır.',
      '❔ Görüşünüzden çıkan düşmanın yalnız son görüldüğü yer silik bir "?" olarak kalır; şu an nerede olduğunu bilemezsiniz. Önden birini göndermek, köşeden bakmak artık işe yarar.',
      '⚔️ Çatışma başlayınca sis kalkar, bütün düşmanlar görünür.'
    ]
  },
  {
    version: '4.41',
    date: '2026-12-04',
    title: 'Devriye Rotaları',
    items: [
      '👣 Nöbetçiler artık yerinde durmuyor: GM bir rota verince her yeni turda bir sonraki durağa yürüyor ve görüş konisi de onunla dönüyor. Krokide rota kesik çizgiyle, sıradaki durağı halkayla görünür; geçmek için doğru anı kollayın.',
      '❗ Devriye yeni yerinde sizi görüş alanına alırsa gizlilik zarı atılır. Birinizi fark eden nöbetçi rotasını bırakıp gördüğü yere doğru yürür (üstünde ❗ belirir).'
    ]
  },
  {
    version: '4.40',
    date: '2026-12-04',
    title: 'Pusu & İlk Hamle',
    items: [
      '🗡️ Gizlilik sahnesinde kimse fark edilmeden saldırırsanız çatışma pusuyla açılır: ilk rauntta yalnız ekip hareket eder, gafil avlanan düşmanlar (💤) karşılık veremez.',
      '⚠️ Biriniz fark edildiyse ilk hamle düşmandadır: ilk rauntta önce düşmanlar hareket eder, siz ardından. İnisiyatif şeridinde hangisinin geçerli olduğu yazar; ikinci rauntta sıra normale döner.'
    ]
  },
  {
    version: '4.39',
    date: '2026-12-04',
    title: 'Siper Görüşü Keser',
    items: [
      '🧱 Düşmanların görüş konisi artık duvarı, binayı ve tam siperi delip geçmiyor: koni engelin arkasında kesik çizilir. Engelin arkasında kalan gölgede saklanırsan görülmezsin, gizlilik zarı da atılmaz.',
      '🚙 Araç, sandık ya da yarım siper arkasından görülürsen saklanmak kolaylaşır: gizlilik (Çeviklik) zarına +2 eklenir ve masadaki satırda hangi siperin arkasında olduğun yazar.'
    ]
  },
  {
    version: '4.38',
    date: '2026-12-04',
    title: 'Tetikleyiciler, Etkileşim & Gizlilik Zarı',
    items: [
      '✋ GM krokideki bazı nesneleri etkileşilebilir yapabiliyor: köşesinde ✋ işareti çıkar, tıklayınca bilgi kutusunda "✋ Kilidi Kurcala" gibi bir düğme görürsün. En fazla 3 m yakından basılır; sonuç ve gerekirse zar anında masaya düşer.',
      '⚡ GM haritaya görünmez olaylar da koyabiliyor: bir yere yürüdüğünde tel gerilir, kapı gıcırdar ya da alarm çalar. Köprü bunu GM\'i beklemeden anlatır, gerekirse zarını da kendisi atar.',
      '🤫 Gizlilik sahnelerinde (kroki başlığında 🤫 Gizlilik) bir tehlike alanına ya da düşmanın görüş alanına girersen köprü senin için Çeviklik zarı atar. Başarısızsan fark edildiğin yerde durursun ve keşif herkes için durur (⏸️ Keşif durdu); hamlenizi yazıp turu gönderin, GM tepkiyi anlatır.'
    ]
  },
  {
    version: '4.37',
    date: '2026-12-04',
    title: 'Keşif Modu: Krokide Serbest Gezme',
    items: [
      '🚶 Çatışma yokken krokide kendi jetonunu sürükleyip istediğin yere yürüyebilirsin. Jetonun hemen oraya geçer ve bütün masa seni canlı görür. Menzil sınırı yok; bir siperin ya da binanın içine bırakırsan dibine oturursun.',
      '⚠️ Bir tehlike alanına (ör. dron tarama ışığı) ya da bir düşmanın görüş konisine girecek ya da içinden geçecek olursan, sürüklerken uyarı görürsün. Yine de gidebilirsin; GM o turda fark edilip edilmediğini anlatır ya da gizlilik zarı ister.',
      '🔒 "Hazır" dedikten sonra jetonun kilitlenir; yürümek için Hazır düğmesini geri al. GM hareket eden bir araçta, ara sahnede ya da esaret gibi anlarda serbest gezmeyi kapatabilir; o sırada eski hareket oku çalışır. Çatışmada hareket, 4.36 sürümündeki menzil halkasıyla sürer.'
    ]
  },
  {
    version: '4.36',
    date: '2026-12-04',
    title: 'Çatışmada Kroki Ana Sahnede & BG3 Tarzı Hareket',
    items: [
      '🗺️ Çatışma başlayınca Anlık Saha Krokisi ekranın ortasına geçiyor; sahne görseli sağ üstte küçük bir karta iniyor (tıklayınca büyür), anlatı kutusu krokinin altında kalıyor. Çatışma bitince düzen kendiliğinden geri dönüyor. Kroki başlığındaki ⤢ / 🖼️ düğmesiyle istediğin an elle değiştirebilirsin.',
      '🏃 Çatışmada hareket artık gerçek: kendi jetonunu sürüklediğinde etrafında hareket menzili halkası görünür (tur başına 9 m + Çeviklik, 7–12 m). Menzil dışına bırakırsan sınırına, bir siperin ya da engelin içine bırakırsan dibine oturur; sürüklerken "~7/12m" göstergesi nereye varacağını söyler.',
      '✅ Tur gönderilince köprü hareketini doğrulayıp jetonunu hemen oraya taşır; GM bunu olmuş bir olgu olarak alır ve yalnız anlatıda bir sebebi varsa (yolda vuruldun, önün kesildi) seni durduğun yere çeker. Minibüse binmek, yol, çıkış ve duman alanları hareketi engellemez. Çatışma dışında hareket oku eskisi gibi çalışır.'
    ]
  },
  {
    version: '4.35',
    date: '2026-12-03',
    title: 'Kalabalık Masada Tur Kayması Düzeltmesi',
    items: [
      '🛠️ İki oyuncu aynı anda zar atıp GM hemen cevap verince Host ekranı ve onunla birlikte bütün masa bir tur geride kalabiliyordu (yeni anlatı görünmüyordu). Köprü artık her durumu sıra numarasıyla damgalıyor; Host geç gelen eski bir durumu yeni olanın üstüne yazmıyor.',
      '🧪 5 kişilik masa (Host + 3 oyuncu, 1 gelmeyen) her güncellemede iki tarayıcıda otomatik deneniyor: AFK, aynı anda zar, geç gelen oyuncu, sayfayı yenileyen oyuncu.'
    ]
  },
  {
    version: '4.34',
    date: '2026-12-03',
    title: 'Bölüm 2 Öncesi Masa Kontrolü',
    items: [
      '🔥 Kendini Zorla ile atılan zarın bildirimi artık +2 İrade bonusunu da yazıyor; ekranda gördüğün hesap toplamla birebir tutuyor (köprü zaten doğru hesaplıyordu).',
      '🧪 Destek, Kendini Zorla, kritik zar rozeti, fısıltı şeridi, ortak kasa, krokide sürükle-bırak, eşya bırakma, son kalan uyarısı, Watch Party, karneyi masada gösterme ve Kaldığın Yerden Devam Et artık her güncellemede iki gerçek tarayıcıda otomatik deneniyor.',
      '🛡️ Canlı oyun kaydı ya da gizli GM dosyaları herkese açık depoya yanlışlıkla gönderilemiyor: commit anında duruyor, CI de ayrıca denetliyor.'
    ]
  },
  {
    version: '4.33',
    date: '2026-12-03',
    title: '💬 Replik Çipi',
    items: [
      '💬 Tarz çiplerinin yanında "💬 Replik" düğmesi var: hamle kutusuna, imlecin olduğu yere 💬 "" koyar, imleci tırnakların arasına alır. Seçili bir cümle varsa onu tırnağa alır. Karakterinin söylediği söz GM\'e ayrıca iletilir ve akışta italik satır olarak görünür; ayrı bir kutu açılmadığı için sahne görseli küçülmez.',
      '🧹 Kısa hamle ipucu artık ekranda olmayan replik kutusunu değil 💬 Replik düğmesini öneriyor. Eski sürümden kalan yarım taslaklardaki replik kaybolmuyor, hamle metnine ekleniyor.'
    ]
  },
  {
    version: '4.32',
    date: '2026-12-03',
    title: 'Oturum Raporu Bildirimi',
    items: [
      '📦 Oyun bitince oturum raporunun özel depoya gidip gitmediği Host ekranında görünüyor. Gönderilemezse kalıcı bir uyarı ve "Tekrar Dene" düğmesi çıkıyor; rapor bilgisayarda kalıyor, kaybolmuyor.',
      '🧹 "🏁 Bitir" artık karne dosyası indirmiyor: karne zaten oturum raporunda.'
    ]
  },
  {
    version: '4.31',
    date: '2026-12-03',
    title: 'Otomatik Oturum Raporu (Özel Depo), NPC Dosyası Sızıntı Koruması & Protokol Diyeti',
    items: [
      '📦 Oyun bitince ("🏁 Bitir" + GM kapanışı) karne, hikâye kitabı, GM günlüğü ve teknik rapor kendiliğinden Host\'un özel rapor deposuna gidiyor; kimsenin dosya indirip taşımasına gerek yok. Oyuncuların birbirine ve GM\'in kişiye özel fısıltılarının metni rapora girmiyor; gizli GM dosyaları ve GM\'in kişiye özel fısıltıları ise ayrı bir `gm-gizli/` klasöründe duruyor (Host oyuncuysa o klasörü açmasın).',
      '🛡️ GM bir NPC dosyasına yanlışlıkla gizli bilgi alanı (sır, gizli plan, gerçek kimlik…) yazsa bile köprü bunu oyunculara göndermiyor ve GM\'i uyarıyor.',
      '📉 GM\'in her sohbette okuduğu çekirdek protokol 21 KB\'tan ~19 KB\'a indi; ayrıntılar eklere taşındı, hiçbir kural silinmedi.'
    ]
  },
  {
    version: '4.30',
    date: '2026-12-03',
    title: 'Operasyon Karnesi & Gece Ödülleri, Sürükle-Bırak Hareket Oku ve Dinamik Çatışma Müziği',
    items: [
      '🏁 Operasyon Karnesi & Gece Ödülleri: Köprü artık tüm zarları, Nat 20/Nat 1 sayısını, takım desteklerini, tedavileri, eşya devirlerini ve alınan hasarı otomatik takip ediyor. "📜 Önceki Bölümde → 📊 Operasyon Karnesi" üzerinden 🎯 Keskin El, 💀 Lanetli Zar, 🤝 Takım Ruhu, 🛡️ Demir Sinir ve 🩹 Hayat Kurtaran ödüllerini görebilir, tek tıkla 📋 Discord formatında kopyalayabilir veya Host olarak 📺 Tüm Masada Göster ile herkesin ekranında açabilirsin.',
      '🎯 Krokide Sürükle-Bırak Hareket Oku & Canlı Menzil Cetveli: Saha krokisinde (küçük veya tam ekran) kendi jetonundan doğrudan tutup çekerek canlı hareket oku ve mesafe etiketi bırakabilirsin. Herhangi bir düşman, NPC veya siperin üzerine fareyle geldiğinde anlık mesafe ve menzil bandı (📏 ~4m Yakın / ~14m Orta / ~26m Uzak) otomatik çizilir.',
      '🎵 Dinamik Çatışma Gerilim Müziği: Ses motoru artık çatışma başladığında ritmik düşük-frekanslı taktik gerilim nabzı, yüksek tehditte (4+) ise derin ortam nabzı üretiyor (Anlatıcı konuşurken otomatik kısılır; 🎛️ Ses mikserinden açılıp kapatılabilir).'
    ]
  },
  {
    version: '4.29',
    date: '2026-12-03',
    title: 'Kendini Zorla (Aktif İrade), Son Kalan Hazır Uyarısı & Yaralanma/Panik Atmosferi',
    items: [
      '🔥 Kendini Zorla (Aktif İrade Harcama): Normal zarlarda (kırılma ve ikna çekişmesi hariç) "🎲 Zarı At" yanında "🔥 Zorla (−2 İrd → +2)" seçeneği açıldı. Kritik anlarda kendi İrade puanını yakıp +2 bonus alabilir, karşılığında Tereddüt/Sarsılmış eşiğine yaklaşma riskini göze alabilirsin.',
      '⏳ Son Kalan Sensin! Hazır Hatırlatıcısı: Aktif oyunculardan yalnızca 1 kişi hamlesini kilitlemediyse, sadece o son oyuncunun ekranında "⏳ Hazır / Kilitle" butonu nazikçe parlar, altında "Ekip seni bekliyor" yazar ve tek seferlik yumuşak bir çınlama çalar.',
      '🩸 Kişisel Yaralanma & Panik Atmosferi: Ağır yaralı (HP ≤ %35 veya Kanama) ya da Panik/Sarsılmış durumdaki oyuncunun ekran kenarlarında okumayı bozmayan ince kızıl/soğuk gerilim vignette\'i belirir.'
    ]
  },
  {
    version: '4.28',
    date: '2026-12-03',
    title: 'Bölüm 2: "Önceki Bölümde..." Sinematik Özet Videosu & Watch Party',
    items: [
      '🎬 47 sn Bölüm 2 Açılış Özeti (Omni Flash 1.2 · 720p + Charon Türkçe Anlatım): 3. Bulvar kontrol noktasından sağanak altında kaçış, Kuzey Viyadüğü gece pususu & 16 gencin kurtarılışı, İstasyon 9 şifreli sevk tableti, şafak karartması alarmı ve kırsaldan gelen telsiz sinyali artık "⏮️ Önceki Bölümde" penceresinde sinematik altyazılı video olarak izlenebilir.',
      '📺 Tek Tıkla Watch Party (Host): Host, "📺 Tüm Masada Başlat (Watch Party)" butonuyla bağlı tüm oyuncuların ekranında Bölüm 2 özet videosunu P2P üzerinden eşzamanlı olarak başlatabilir.'
    ]
  },
  {
    version: '4.27',
    date: '2026-12-03',
    title: 'Sinematik İntro Düzeltmesi — Omuz Arkası Marek Çekimi & Kusursuz Ses Zamanlaması',
    items: [
      '🎬 Dudak Uyumsuzluğu Kaldırıldı: İntronun Marek minibüs planı doğrudan omuz arkasından (sadece bere/ceket, radyo düğmesi ve yağmurlu ön cam görünürken) yeniden çekilip kurgulandı; böylece oyun içi sabit Türkçe Marek sesiyle sıfır senkron kayması sağlanıyor.',
      '⏱️ Kare-Doğru Zamanlama: Solberg radyo yayını Marek\'in düğmeyi çevirdiği tam karede (`30.45 sn`) kesiliyor, 2. replik ise kamera aynadan ön camdaki barikat ve kırmızı tarama dronuna geçtikten sonra başlıyor.'
    ]
  },
  {
    version: '4.26',
    date: '2026-12-03',
    title: 'Lobide Zorunlu Mizaç Seçimi & Türkçe Biyografi Düzeltmesi',
    items: [
      '🎭 Lobide Mizaç Uyarısı: Dinamik İrade mekaniğinin her oyuncuda eksiksiz çalışması için karakter kilitlerken Mizaç boş bırakılamıyor — eksikse uyarı verip doğrudan Mizaç çiplerini vurguluyor.',
      '🇹🇷 Türkçe "İ" Küçük Harf Düzeltmesi: Çevrimdışı/yedek biyografi zenginleştiricisinde (bio-polish) "İdealist" / "İntikamcı" gibi kelimelerde oluşan noktalı `i̇` bozulması `toLocaleLowerCase("tr-TR")` ile giderildi.'
    ]
  },
  {
    version: '4.25',
    date: '2026-12-03',
    title: 'Yeni Bölüm 1 Sinematik İntrosu — Marek\'in Minibüsü & 3. Bulvar Barikatı',
    items: [
      '🎬 Sinematik İntro Bölüm 2 Yükseltmesi (Omni Flash 1.2 · 720p): Açılış introsunun ikinci yarısı, Marek\'in yağmurlu gecede minibüsün direksiyonunda Solberg\'in zorunlu radyo yayınını tek tıkla susturup aynadan ekibe dönmesi ve ön camdan 3. Bulvar barikatı ile kırmızı tarama dronunun belirmesiyle baştan kurgulandı.',
      '🎙️ Tam Zamanlamalı Türkçe Seslendirme & Altyazı: Solberg\'in kesilen radyo yayını, mekanik radyo kapanma sesi ve Marek\'in iki parçalı Türkçe brifingi tam kareye oturtuldu; tüm intro altyazı ve bölüm başlıkları güncellendi.'
    ]
  },
  {
    version: '4.24',
    date: '2026-12-03',
    title: 'Masa Geneli Kritik Zar (Doğal 20 / 1) Patlaması & Kişisel Saha Notlarım',
    items: [
      '💥 Masa Geneli Kritik Zar Rozeti & SFX: Masadan biri Doğal 20 veya Doğal 1 attığında artık tüm oyuncuların ekranında sahne üstünde tıklamayı engellemeyen 1.8 sn\'lik sinematik altın/kızıl rozet ve özel ses efekti patlıyor.',
      '📝 Kişisel Saha Notlarım (📁 DOSYA): Sağdaki Dosya sekmesinin üstüne tamamen kendi tarayıcında (`localStorage`) saklanan, kimseye gönderilmeyen kişisel not kutusu eklendi — kapı kodları, NPC şüpheleri ve teorilerin için Alt-Tab yapmadan not tutabilirsin.'
    ]
  },
  {
    version: '4.23',
    date: '2026-12-03',
    title: 'Düşman Portre Paketi (Kroki Jetonları & BG3 İnceleme Kartı)',
    items: [
      '🎯 5 Yeni Hazır Düşman Portresi: Asayiş Devriye Memuru, MK-IV Tarama Dronu, Ağır Zırhlı Komando, Asayiş Keskin Nişancısı ve İşbirlikçi Çete/Muhbir için (mevcut Uzaylı Gözetmen ile birlikte) yüksek kontrastlı kare portreler eklendi.',
      '🔍 Otomatik Eşleşme & Sıfır P2P Yükü: Tüm yaygın düşmanlar artık krokideki yuvarlak jetonlarda, BG3 tarzı "🔍 İncele" penceresinde ve telsiz/diyalog konuşmacı bandında otomatik olarak kendi portresiyle görünür.'
    ]
  },
  {
    version: '4.22',
    date: '2026-12-03',
    title: 'Ortak Araç / HQ Kasası (Ekip Stash\'i) & Görev Öncesi Teçhizat Değişimi',
    items: [
      '🚐 Ortak Araç / HQ Kasası: Sol paneldeki Karakter & Teçhizat başlığına "🚐 Kasa" penceresi eklendi. Ekip HQ\'da, güvenli evde veya Marek\'in minibüsünün yanındayken kasa erişilebilir (🟢) olur; görev rotasına göre silah/ekipmanını "🚐 Kasaya" bırakıp kasadan "📤 Al" ile 5 slotluk çantanı hazırlayabilirsin.',
      '🔒 Gerçekçi Erişim Kilidi & Paylaşımlı Sarf Eşyaları: Ekip yaya olarak sahaya çıktığında kasa uzakta/kilitli (🔒) görünür (yalnızca içeride ne kaldığına bakılabilir, çatışma ortasında eşya çekilemez). Kasadaki çok kullanımlı sarf eşyalarından (ör. 3 adet sargı/duman) tek tıkla 1\'er adet alınarak ekipçe paylaşılır; köprü 5 slot sınırını otomatik korur.'
    ]
  },
  {
    version: '4.21',
    date: '2026-12-03',
    title: 'Destek Ver (Avantaj), Fısıltı Alarmı & Envanter Bırakma / Eşya Kısayolu',
    items: [
      '🤝 Destek Ver (Yardım Et / Assist): Hamle kutusuna "🤝 Destek" seçicisi eklendi. Hayattaki bir takım arkadaşına destek olmayı seçtiğinde köprü onun bu tur atacağı zara otomatik Avantaj (2d20↑) uygular ve ekip kartında 🤝 rozeti görünür.',
      '🤫 Kaçırılmaz Özel Fısıltı Uyarısı & Çınlama: Sana özel yeni bir GM gözlemi veya gizli fısıltı geldiğinde sahnenin hemen altında yanıp sönen tıklanabilir bir bildirim şeridi açılır ve ortam sesi kapalı olsa bile (anlatıcı açıkken) yumuşak bir telsiz çınlaması çalar — tek tıkla doğrudan Fısıltı sekmesine zıplarsın.',
      '📦 Envanterde "Bırak / Zulala" & Akıllı Sarf Eşyası Kısayolu: 5 slot dolduğunda (Fazla Yük) artık görev belgeleri dışındaki eşyaları tek tıkla bırakıp/zulalayıp yer açabilirsin; ayrıca hamle kutusuna elindeki bir sarf eşyasının adını yazdığında (ör. "sargı bezi", "travma çantası", "duman bombası") mekanik kullanım için tek tık kısayol çubuğu belirir.'
    ]
  },
  {
    version: '4.20',
    date: '2026-12-03',
    title: 'Anlatı Kalitesi, Anti-Kalıp Üslup Denetçisi & Edebî Hazırlık',
    items: [
      '✍️ Edebî Ritim & Sahne Nefesi: GM yazım kuralları v4.19\'un Işınlama Yasağı ile birleştirildi — tek paragrafta birden fazla sahneyi özetleme, zar öncesi çift anlatım, 600+ karakter duvar metin ve oyuncu RP anlarını aceleye getirme yasaklandı.',
      '🗣️ Doğal NPC Diyalogları & Anti-Kalıp Denetçisi: Köprü ve prova aracı (`check-reply.mjs`) artık "1-2-3 seçenek menüsü" okuyan NPC repliklerini, ünlem enflasyonunu, tekrarlanan klişe kalıpları, duvar paragrafları, zar öncesi gereksiz uzun anlatımı ve `[Tarz: ...]` sıfat kopyalamasını otomatik yakalayıp yazım karnesine işliyor.',
      '📓 Edebî Hazırlık Defteri: Hazırlık Ajanı şablonuna sahne başına akılda kalıcı özgün ayrıntı ve her ana NPC için fiziksel tik ile konuşma ritmi sınırları eklendi.'
    ]
  },
  {
    version: '4.19',
    date: '2026-12-03',
    title: 'Göreve Geçiş, Rota & Yaklaşma Temposu (Işınlama Yasağı)',
    items: [
      '🧭 Göreve Işınlanma Yerine Rota & Yaklaşma: Yeni bir görev veya uzak mekân başladığında ekip artık tek hamlede olayın ortasına ışınlanmıyor — GM önce 2–3 yaklaşma rotası ve hazırlık fırsatı (ekipman paylaşımı, kılık, keşif) sunuyor, gerektiğinde kısa bir yol/gözlem anı oynatıyor ve sahneyi hedefin içine değil eşiğine keserek ilk hamleyi ekibe bırakıyor.'
    ]
  },
  {
    version: '4.18',
    date: '2026-12-03',
    title: 'Oturum-1 Büyük Cila Paketi: Ses Senkronu, Akıllı VN, Kroki & Lobi',
    items: [
      '🎙️ Kesintisiz Ses Kuyruğu & Eşzamanlı P2P Yayını: Hızlı zar atıldığında çalan anlatım artık yarıda kesilmiyor, yeni ses sıraya girip bitince başlıyor; P2P aktarımında sesler görsellerin önüne alındı ve Host–oyuncu başlangıç gecikmesi hizalandı.',
      '📖 TTS Senkronlu Kompakt VN Kutusu: Uzun anlatımlar sahnede otomatik 2–3 satırlık sayfalara bölünüyor (Log ve Hikâye Kitabı eksiksiz kalır), ses okundukça konuşmacı ve sayfalar tam zaman damgasıyla (audioCues) kendiliğinden ilerliyor; "▾" tuşuyla kutuyu küçültüp sahneyi tam görebilir, "▶ Dinle" ile bulunduğun replikten başlatabilirsin.',
      '🎲 Anında Okunan Renkli Zar Sonuçları: Sahne altındaki zar özet hapları artık kesilmeden doğrudan "✅ Rüzgar (KAR): 16/12", "❌ 6/12" veya "🌟 KRİTİK 20!" olarak renk kodlu görünüyor.',
      '🗺️ Gelişmiş Saha Krokisi: Hareketli araçlar (minibüs vb.) boyalı zemin üstünde bile gerçek kuşbakışı taktik araç olarak çiziliyor; düşmanlaşan NPC\'ler (trust −2 veya çatışma) otomatik kırmızı düşman halkasına, şüpheliler sarıya dönüyor; sabit nesneler temiz POI pinlerine geçti, sağ kenar etiket kesilmesi ve harita modalı 3 sekme taşması düzeltildi, çizilen zeminler için "🎨 Çiziliyor…" göstergesi eklendi.',
      '🎒 Sol Panel "📊 Stat ▾" Daraltma: Stat kutularını tek tıkla gizleyip 5 slotluk envantere ferah alan açabilirsin (tercihin tarayıcıda saklanır).',
      '👥 Canlı Lobi Sınıf Seçimi: Karakterini kilitlemeden önce bile hangi arkadaşının hangi sınıfa baktığını (👥 İsim) veya kilitlediğini (🔒 İsim) sınıf kartları üstünde anlık görürsün.',
      '🛰️ Güvenli Host Açılış Seçimi: Mevcut bir oturum varken "Online Oda Kur"a bastığında artık "▶ Kaldığın Yerden Devam Et" veya "🆕 Yeni Oturum Başlat (Tur #0)" seçeneği çıkar — yeni oturum eski kaydı ASLA silmez, önce otomatik yedekler.'
    ]
  },
  {
    version: '4.17',
    date: '2026-12-02',
    title: 'Yeni Sınıf (Eşkıya) & Tüm 7 Sınıf İçin İmza Pasif Yetenekler',
    items: [
      '👊 Yeni Sınıf — Eşkıya / Kabadayı: GÜÇ + KARİZMA odaklı, Demir Muşta ve HQ\'da Kesik Namlu Çifte ile gelen 7. sınıf (özel portresiyle). Sivillere ve düşük seviye insan düşmanlara gözdağı/tehdit zarlarında otomatik Avantaj (2d20↑) kazanır.',
      '✦ İmza Sınıf Pasifleri (Köprü Otomatik Uygular): Sıhhiye ilk yardım zarlarında stresten hiç etkilenmez (+1 bonus) · Gazi basit, uzman ateşli ve uzaylı dahil tüm silahlara tam yeterli · Sokak Çocuğu kilit açmada doğuştan Avantaj ve el çabukluğu/gizlilikte +1 · Hacker eşyasız bile hack/tamirde Avantaj · Kaçakçı blöf/kaçışta +1 · Firari Asayiş blöfte +1.'
    ]
  },
  {
    version: '4.16',
    date: '2026-12-02',
    title: '5 Yeni Modüler Sinematik Kriz Klibi',
    items: [
      '🎬 Hazır Kriz Video Paketi (5×15 sn, Omni Flash 1.2): Sektör Karartması & Kilitlenme, Dron Sürüsü & Projektör Taraması, Yeraltı Metro/Tünel Kaçışı, Zırhlı Baskın & Kuşatma ve Yörünge İndirme Gemisi klipleri oyuna eklendi — hangi oynanışta olursa olsun ilgili kriz patladığında sıfır bekleme ve sıfır P2P yüküyle anında sinematik olarak oynuyor.'
    ]
  },
  {
    version: '4.15',
    date: '2026-12-02',
    title: 'Kayıtlı Profiller Üst Menüye Taşındı',
    items: [
      '🧹 Daha Temiz Lobi Formu: Kayıtlı Karakter Profilleri kutusu formun tepesinden kaldırılıp lobi üst menüsündeki "💾 Profiller" butonuna taşındı; tıklayınca geniş profil kartlarıyla kaydet/yükle/sil penceresi açılıyor.'
    ]
  },
  {
    version: '4.14',
    date: '2026-12-02',
    title: 'Kayıtlı Karakter Profilleri (Personas)',
    items: [
      '💾 Profilleri Kaydet & Tek Tıkla Yükle: Lobide oluşturduğun karakterleri (ad, yaş, kuşak, sınıf, portre, stat dağılımı, mizaç, hikâye ve amaç) tarayıcıya kaydedebilir; yeni kampanyalarda, önizlemede veya yedek direnişçi çıkarırken tek tıkla geri çağırabilirsin (12 profile kadar, %100 yerel).'
    ]
  },
  {
    version: '4.13',
    date: '2026-12-02',
    title: 'Operasyonu Başlat İntro & Tek Kişilik Test Modu Düzeltmesi',
    items: [
      '🎬 Kesintisiz İntro Başlangıcı: "Operasyonu Başlat" butonuna tıklandığında önceki sekme önbelleği yüzünden intronun atlanması düzeltildi; oda çıkışında ve Tur #0 sıfırlamasında intro bayrağı temizleniyor ve video yükleme/oynatma akışı sağlamlaştırıldı.',
      '🧪 Tek Kişilik Önizleme: Önizleme modunda "Operasyonu Başlat" artık sahneyi gerçekten oynanabilir duruma (playing) geçiriyor — hareket oku ve "🔎 Zayıf Nokta Ara" gibi oyun içi kontroller tek başına test edilebiliyor.'
    ]
  },
  {
    version: '4.12',
    date: '2026-12-02',
    title: 'Scroll\'suz Kompakt Kroki Bilgi Kartı',
    items: [
      '🎯 Anında Erişilen İncele Butonu: Sağdaki kroki bilgi kutusunda "🔍 İncele" butonu başlığın sağına sabitlendi; rozetler ve açıklama sıkılaştırıldı, alt butonlar ("🎯 İlerle · 📍 Ping · ✍️ Hedef Al") tek satıra toplandı — birden çok düşmana tıklarken artık kutu içi scroll gerekmiyor.'
    ]
  },
  {
    version: '4.11',
    date: '2026-12-02',
    title: 'BG3 Tarzı Krokide Düşman & Aktör İnceleme (Examine)',
    items: [
      '🔍 Taktiksel İnceleme Kartı: Krokideki herhangi bir düşmana, NPC\'ye veya ekip arkadaşına çift tıklayarak (ya da detay kutusundaki "🔍 İncele" butonuyla) Baldur\'s Gate 3 tarzı inceleme penceresi açabilirsin — portre/birim ikonu, tehdit seviyesi, canlı HP barı, zırh, mesafe, siper, görüş konisi, silah/teçhizat, özellikler, dirençler, zayıf noktalar ve aktif durumlar tek kartta.',
      '🔎 Zayıf Nokta Ara (ZEK): Çıplak gözle gizli kalan zayıflıklar "🔒 Bilinmeyen Zayıflık" olarak görünür; karttaki "🔎 Zayıf Nokta Ara" butonuyla tek tıkla inceleme hamlesi gönderebilir, GM\'in açtığı zayıf noktayı tüm ekibin krokisinde canlı görebilirsin.'
    ]
  },
  {
    version: '4.10',
    date: '2026-12-02',
    title: 'Daha Ferah Sahne Görseli & Sıkışmayan Tim Barları',
    items: [
      '🖼️ Daha Büyük Sahne Görseli: Alttaki ayrı "Karakterin ağzından" replik kutusu kaldırıldı — sahne görseli ferahladı; ana hamle kutusunun içine tırnakla yazdığın sözler ("Kimse kıpırdamasın!") otomatik replik olarak algılanıyor.',
      '📊 Temiz Tim Barları: Sol paneldeki 3\'lü bar etiketleri dar ekranlarda sayılarla bitişmeyecek şekilde HP / STR / İRD olarak sadeleştirildi; stres ve irade durum rozetleri barların altına temizce taşındı.'
    ]
  },
  {
    version: '4.9',
    date: '2026-12-02',
    title: 'GM Otomatik Oturum Ön Hazırlığı',
    items: [
      '📚 Sıfır Ekstra Talimat: GM sohbetini başlattığında, oyuncular lobide karakterlerini oluştururken GM artık arka planda hazırlık defterini (taze açılış olasılıkları, dallanmalar, yan NPC\'ler, ipuçları) kendisi sessizce hazırlıyor — kullanıcıya tek kelime spoiler vermeden.'
    ]
  },
  {
    version: '4.8',
    date: '2026-12-02',
    title: 'NPC Duygu / Ruh Hali Etiketi, Portre Atmosferi & TTS Ton Senkronu',
    items: [
      '🎭 Canlı Ruh Hali & Portre Atmosferi: NPC ve yayın repliklerinde karakterin o anki ruh hali (Gergin · Öfkeli · Korkmuş · Alaycı · Sıcak · Kararlı · Yaralı) diyalog kutusunda, sahne konuşmacı bandında ve geçmişte renkli rozet ve portre parıltısıyla görünür.',
      '🎙️ Seslendirme Ton Senkronu: Aynı ruh hali Gemini 3.8 TTS speechMetadata katmanına da otomatik iletilir — yani NPC ekranda öfkeli veya korkmuş görünürken sesi de o duyguyla çıkar.'
    ]
  },
  {
    version: '4.7',
    date: '2026-12-02',
    title: 'Otomatik NPC Güven Derecesi & Roleplay Anı/Yemin Hafızası',
    items: [
      '🤝 NPC Güven Derecesi: Dosya (Codex) ve NPC kartlarında her önemli karakterin ekibe dışarıdan gösterdiği güven seviyesi (Düşman · Şüpheli · Temkinli · Güveniyor · Sadık) 5 noktalı göstergeyle otomatik izlenir; kritik kararlarda değiştiğinde akışa kısa bildirim düşer.',
      '📌 Otomatik Yemin & Kırılma Hafızası: Oyuncunun elle bir şey sabitlemesine gerek kalmadan, hikâyede verilen büyük sözler ve vicdan kararları otomatik anı bankasına işlenir ve sonraki bölümlerde doğalca geri döner.'
    ]
  },
  {
    version: '4.6',
    date: '2026-12-02',
    title: 'Ortak "✨ Hikâye & Amacı Lore\'a Uydur" Satırı',
    items: [
      '✨ "Hikâye & Amacı Lore\'a Uydur" butonu (ve ↺ Geri Al) hem lobide hem profil düzenleme penceresinde Hikâye ve Amaç kutularının hemen altındaki ortak satıra alındı; ikisini birden işlediği ilk bakışta net görünüyor.'
    ]
  },
  {
    version: '4.5',
    date: '2026-12-02',
    title: 'Dengeli Varsayılan Statlar & Çift Kutulu "Lore\'a Uydur"',
    items: [
      '✨ Lore\'a Uydur (Hikâye + Amaç): Artık hem Hikâye hem Direnişe Katılma Amacı kutularını tek tıkta birlikte evren lore\'una uyarlıyor (sadece birine birkaç kelime yazsan bile ikisini birden tutarlı biçimde doldurur; ↺ geri alma da ikisini birden eski haline çevirir).',
      '📊 Temiz Varsayılan Başlangıç: Lobi ilk açıldığında varsayılan karakter artık tek sayılı puan israfı olmadan dengeli çift sayılarla (GÜÇ 12, ÇEV 16, DAY 14, ZEK 10, KAR 10, KNT 12 · HP 14) başlıyor.'
    ]
  },
  {
    version: '4.4',
    date: '2026-12-02',
    title: 'Giriş Ekranı Misafir Oyuncu Düzeni',
    items: [
      '🔗 GitHub Pages Oyuncu Modu (yerel GM köprüsü algılanmadığında): "Odaya Katıl" kutusu otomatik en üste çıkar, oda kodu kutusu odaklanır ve "Online Oda Kur" kutusu ikincil olarak alta alınır — arkadaşlar yanlışlıkla oda kurmaya tıklamaz.'
    ]
  },
  {
    version: '4.3',
    date: '2026-12-02',
    title: 'Konuşan NPC Portre Vurgusu & Yerel Anlatım Hızı (1.0x / 1.15x / 1.3x)',
    items: [
      '🎙️ Canlı Konuşmacı Portresi: Gemini AI sesli anlatımı çalarken sahnede o an konuşan NPC\'nin (veya Anlatıcı\'nın) portresi, animasyonlu ses dalgası ve telsiz/yayın etiketi canlı parlar; portreye tıklayıp NPC dosyasını hemen açabilirsin.',
      '⚡ Kişisel Anlatım Hızı: Her oyuncu kendi tarayıcısında üst çubuktan (1.0x) veya 🎛️ Ses mikserinden anlatım hızını 1.0x / 1.15x / 1.3x olarak anında değiştirebilir (telsiz ve megafon filtreli seslerde de çalışır, tercihin kaydedilir).'
    ]
  },
  {
    version: '4.2',
    date: '2026-12-02',
    title: 'Anlık Saha Krokisinde Hareket Oku (XCOM Koordinasyonu)',
    items: [
      '🎯 Canlı Hareket Oku (moveIntent): Krokideki 🎯 butonuna basıp (veya Shift+Tıkla ile) haritada ilerlemek istediğin noktaya tıkla — ya da bir siper/nesneye tıklayıp "🎯 Buraya İlerle" de. Kendi jetonundan hedefe canlı kesikli hareket oku ve yaklaşık metre mesafesi çizilir.',
      '🤝 Ekip İçi Canlı Koordinasyon: Senin okun kehribar, takım arkadaşlarının okları camgöbeği renkte anlık görünür; hamleleri kilitlemeden kim nereye gidiyor tek bakışta anlaşılır.',
      '🧭 GM Paketine Tam Koordinat: Seçtiğin [x, y] hedefi (ve varsa siper/nesne adı) GM tur paketine actions[].moveIntent olarak gider; GM tahmin yürütmek yerine seni tam istediğin konuma taşır ve yeni turda eski oklar otomatik temizlenir.'
    ]
  },
  {
    version: '4.1',
    date: '2026-12-02',
    title: 'Lobi Canlı Stat Özeti, Sınıfa Göre Dağıt & 1-Tık Kurallar Kopya Kâğıdı',
    items: [
      '✨ Sınıfa Göre Dağıt & Ana Stat Vurgusu: Seçilen sınıfa göre iki ana stat kutusunda "★ ANA" rozeti yanar; tek tıkla o sınıfa ve kuşağa uygun, tek sayılarda puan israf etmeyen dengeli v4.0 dağılımı kurulur.',
      '📊 Canlı Karakter Özeti Şeridi: Lobide stat dağıtırken HP, Maks Stres (can çekişme turu), Ateşli (ÇEV), Yakın (GÜÇ), İkna (KAR) ve İnisiyatif (KNT) değerleri anlık hesaplanır.',
      '❓ 1-Tık Kurallar Kopya Kâğıdı: Lobi ve HUD üst çubuğundan açılan sade rehberle 0–20 D&D mod tablosu, Dinamik İrade kademeleri, Stres/Kırılma, Siper ve 5-slot/silah yeterliliği her an elinin altında.'
    ]
  },
  {
    version: '4.0',
    date: '2026-12-02',
    title: '6 Stat (0–20 D&D Ölçeği) & Dinamik İrade (0–10)',
    items: [
      '🎲 6 Stat · 0–20 D&D Ölçeği: NİŞAN kaldırıldı; karakterler artık GÜÇ (str), ÇEVİKLİK (agi — ateşli silahlar ve kaçınma), DAYANIKLILIK (end), ZEKÂ (int), KARİZMA (cha — ikna & pazarlık) ve KONTROL (ctrl — kırılma zarı & çatışma inisiyatifi) ile kuruluyor. 10 nötr taban; her iki puanda zar modu +1 artar (12→+1, 14→+2, 16→+3, 18→+4, 20→+5).',
      '📊 Yeni Lobi Dağılımı: Tüm statlar 10\'dan başlar, kuşağın +2/+2 bonusu ve 10 serbest puanla 6–18 aralığında kurarsın. Bölüm terfileri seçilen statı +2 artırır (maks 20).',
      '🧠 Dinamik İrade (0–10): Her karakter 10/10 İrade ile başlar ve lobide elle değiştirilmez. Mizacınla çelişen ağır kararlar, travma veya ihanetlerde düşer: 5–6 TEREDDÜT, 1–4 SARSILMIŞ (kritik anda zor KONTROL zarı), 0 ÇÖKÜŞ (istemsiz dürtü tepkisi). HUD\'da HP ve Stres\'in yanında canlı izlenir.',
      '💾 Eski Kayıtlarla Tam Uyum: Önceki v3.x oturum yedeği yüklendiğinde köprü 5-statlı karakterleri otomatik olarak v4.0 0–20 ölçeğine ve 10/10 İrade\'ye çevirir.'
    ]
  },
  {
    version: '3.55',
    date: '2026-12-02',
    title: 'Geliştirme: Köprü Modüllere Bölündü & GitHub\'da Otomatik Testler',
    items: [
      '🧩 GM köprüsünün 129 KB\'lık tek dosyası 10 modüle ayrıldı (kurallar, GM cevabı, tur kuyruğu, yedekler, HTTP uçları…). Çalıştırma komutu aynı: node bridge/gm-bridge.mjs. Oyunda hiçbir şey değişmedi.',
      '✅ Her GitHub gönderiminde birim testleri, köprü testleri ve iki gerçek tarayıcının P2P üzerinden oynadığı testler otomatik çalışıyor; bir ajan bir şeyi bozarsa oyun gecesinden önce kırmızı işaretle görünüyor. Gizli GM dosyalarının yanlışlıkla repoya girmesi de denetleniyor.'
    ]
  },
  {
    version: '3.54',
    date: '2026-12-02',
    title: 'Geliştirme: Tarayıcı Kodu Modüllere Bölündü',
    items: [
      '🧩 Oyunun 302 KB\'lık tek tarayıcı dosyası konularına göre 18 modüle ayrıldı (bağlantı, hamle kutusu, paneller, çizimler, host araçları…). Oyunda hiçbir şey değişmedi; ama bundan sonraki her geliştirme daha hızlı, daha az AI yakıtıyla ve daha az hata riskiyle yapılacak.',
      '🛡️ Modüller tek sürüm numarasıyla birlikte yükleniyor; güncellemeden sonra eski ve yeni dosyaların karışması önlendi. Testler eksik bir içe aktarmayı ya da sürüm uyumsuzluğunu yayından önce yakalıyor.'
    ]
  },
  {
    version: '3.53',
    date: '2026-12-02',
    title: 'NPC Ses Hafızası, Zorluk Dengesi & Yazım Hafızası Düzeltmesi',
    items: [
      '🗣️ NPC ses hafızası: GM her turda son konuşan NPC\'lerin son repliklerini görüyor; Marek dün nasıl konuşuyorsa bugün de öyle konuşuyor, ses ancak hikâyesel bir sebeple değişiyor.',
      '⚖️ Zorluk dengesi: köprü attığı zarları izliyor; son zarların %85\'i ve üstü başarılıysa "masa fazla rahat", %30\'u ve altı başarılıysa "oyunculara nefes aldır" diye GM\'i uyarıyor. Karnede de görünüyor.',
      '🩹 Düzeltme: GM yazım hafızasının bazı kayıtları sessizce kayboluyordu; bu yüzden "aynı kalıpla açılış" uyarısı pratikte hiç çalışmıyordu. Artık çalışıyor. Karnedeki yüzde ekleri de düzgün Türkçe ("%50\'si", "%10\'u", "%0\'ı").'
    ]
  },
  {
    version: '3.52',
    date: '2026-12-02',
    title: 'Hikâye Kitabı',
    items: [
      '📖 Akış yalnızca son 90 kaydı gösterdiği için eski anlatılar kayboluyordu. Artık köprü kampanyanın başından beri oyuncuların gördüğü tüm anlatıyı (sahne başlıkları, anlatı, NPC replikleri, oyuncu hamleleri, "Önceki Bölümde" özetleri, oturum sonları) ayrıca saklıyor.',
      '📥 Host, 💾 Kayıtlar penceresinden tek tıkla bölüm bölüm, içindekiler tablolu, okunaklı bir HTML kitap indirebiliyor. Fısıltılar ve gizli bilgiler kitaba hiç girmiyor; Discord\'da gönül rahatlığıyla paylaşılabilir.',
      '💾 Kitap yedeklerle birlikte taşınıyor: yeni kampanya boş kitapla başlıyor, eski yedek yüklenince o yedeğin kitabı geri geliyor.'
    ]
  },
  {
    version: '3.51',
    date: '2026-12-02',
    title: 'Kaybolmayan Hamle Taslağı, Çevrimdışı "Hazır" & Oturumu Bitir',
    items: [
      '📝 Yazdığın hamle, seçtiğin tarz ve replik tarayıcında o tura ait olarak saklanıyor: bağlantı kopsa da, sayfayı yenilesen de geri geliyor. Yeni turda eski taslak geri gelmiyor.',
      '📡 Bağlantı yokken "Hazır"a basarsan hamlen kilitleniyor ve bağlantı geri gelince otomatik gönderiliyor. Tur o arada ilerlediyse iptal ediliyor ve sana bildiriliyor.',
      '🏁 Host için "Oturumu Bitir" (💾 Kayıtlar penceresi): tarihli yedek alınıyor, GM kapanış sahnesini ve bir sonraki oturumda seslendirilecek "Önceki Bölümde" özetini yazıyor, arşivi ve sonraki oturumun hazırlığını güncelliyor. Yazım karnesi dosya olarak iniyor.'
    ]
  },
  {
    version: '3.50',
    date: '2026-12-02',
    title: 'Düzeltme: Eski Sayfası Açık Oyuncunun Akışı Boşalmıyor',
    items: [
      '🩹 Host yeni sürüme geçtiğinde, sayfasını yenilememiş (eski sürümde kalmış) bir oyuncunun anlatı akışı boşalabiliyordu. Artık Host akış yamasını yalnızca bunu desteklediğini bildiren oyunculara yolluyor; eski sayfadaki oyunculara eskisi gibi tam durum gidiyor.'
    ]
  },
  {
    version: '3.49',
    date: '2026-12-02',
    title: 'Zayıf Bağlantı: Akış Yaması, Sessiz Fısıltı Eşitlemesi & Zayıf Bağlantı Modu',
    items: [
      '📶 Host artık her güncellemede oyunculara akışın (anlatı geçmişi) tamamını değil yalnızca son 20 kaydını yolluyor; oyuncu bunu kendi akışıyla birleştiriyor. Uzun bir oturumda rutin güncellemeler ~%70 küçüldü. Bir parça kaçarsa oyuncu otomatik olarak tam eşitleme istiyor.',
      '🤫 Fısıltılar yalnızca değiştiğinde gönderiliyor; her güncellemede her oyuncuya tekrar yollanmıyor.',
      '🐢 Host için "Zayıf Bağlantı Modu" (💾 Kayıtlar penceresi): görsel/ses gönderimini ~384 kbps ile sınırlıyor, böylece Discord\'a hep pay kalıyor; anlatıcı seslerini otomatik göndermiyor, oyuncular "📥 Dinle" ile istiyor. Ayar tarayıcıda hatırlanıyor.'
    ]
  },
  {
    version: '3.48',
    date: '2026-12-02',
    title: 'Zayıf Bağlantı: Daha Hafif Durum Paketi & Ses Sıkıştırma Uyarısı',
    items: [
      '📶 Host\'un her güncellemede tüm oyunculara yolladığı oyun durumu yaklaşık %20 hafifledi: GM\'e özel yazım hafızası artık oyunculara gönderilmiyor, yalnızca köprüde kalıyor.',
      '🔊 Köprü açılışta ses sıkıştırmasını (ffmpeg) denetliyor. Yoksa uyarıyor: sıkıştırılmamış anlatıcı sesleri yaklaşık 8 kat büyük ve her oyuncuya host\'un yükleme hattından gidiyor; zayıf bağlantıda Discord dahil her şeyi tıkayabiliyor.'
    ]
  },
  {
    version: '3.47',
    date: '2026-12-02',
    title: 'GM Cevap Süresi Ölçümü & Bot Oyuncularla Prova',
    items: [
      '⏱️ Yazım karnesi artık GM\'in her turda ne kadar sürede cevap verdiğini gösteriyor: ortalama, medyan, en hızlı/en yavaş, görsel isteyen turlarla istemeyenlerin farkı ve oturum içindeki eğilim. Alt ajanların ve hazırlık defterinin gerçekten hızlandırıp hızlandırmadığı artık sayıyla görülüyor.',
      '🤖 Bot oyuncularla tek başına prova: tek komutla 1–5 bot masaya oturuyor, her tur farklı tipte hamle gönderiyor ve zarlarını atıyor. GM\'in anlatısı terminale akıyor, sonunda karne basılıyor. Gerçek kampanya önce otomatik yedekleniyor, tek komutla geri dönülüyor.'
    ]
  },
  {
    version: '3.46',
    date: '2026-12-02',
    title: 'GM Protokol Diyeti: Çekirdek + Ekler, Değişiklik Özeti',
    items: [
      '📉 GM protokolü 48 KB\'tan 17 KB\'lık bir çekirdeğe indi: her tur gereken kurallar ve kısa bir mekanik kopya kâğıdı. Ayrıntılar beş ek dosyaya taşındı; GM bunları yalnızca ilgili durum oluşunca okuyor. Hiçbir kural silinmedi.',
      '🔁 Protokol güncellenince GM artık her şeyi baştan okumuyor: köprü, GM\'in en son okuduğu sürümden bu yana neyin değiştiğini ve hangi dosyaları yeniden okuması gerektiğini pakete koyuyor. Her güncellemede yakıt tasarrufu.'
    ]
  },
  {
    version: '3.45',
    date: '2026-12-02',
    title: 'Hazırlık Ajanı & Hazırlık Defteri',
    items: [
      '📒 Hazırlık Ajanı: GM için önceden "malzeme" hazırlıyor. Olay örgüsü yazmıyor; sahnedeki NPC\'lerin istek ve korkuları, ortam ayrıntıları, olası sonraki mekânlar ve hazır görsel tarifleri, hazır komplikasyonlar, NPC replikleri ve oyuncu kancaları hazırlıyor. Oyuncular nereye giderse gitsin işe yarıyor.',
      '⛽ Asıl hazırlık oyundan önce yapılıyor, yakıt oyun ortasında harcanmıyor. Oyun sırasında yalnızca sahne değişince GM\'in alt ajanı defteri kısaca tazeliyor.',
      '🔔 Köprü sahne değişince GM\'e "defterde bu mekâna bak" der, sahne tıkanınca "hazır komplikasyonlardan birini kullan" der. Defterin içeriğini köprü hiç okumuyor; defter gizli GM dosyalarında kalıyor.'
    ]
  },
  {
    version: '3.44',
    date: '2026-12-02',
    title: 'Alt Ajan Model Ayarı Düzeltildi (Gemini 4 Dönemi)',
    items: [
      '🔧 Alt ajanlar artık GM ile aynı modelde (inherit) çalışıyor. Eski "flash" ayarı güncel Gemini 4 modelleriyle eşleşmiyordu ve raporlara göre zaten kotadan tasarruf sağlamıyordu.',
      '⛽ Yakıt artık model seçimiyle değil kullanım sıklığıyla korunuyor: alt ajan yalnızca gerçekten iş varken çıkarılıyor ve kısa görev tanımıyla çalışıyor.'
    ]
  },
  {
    version: '3.43',
    date: '2026-12-02',
    title: 'Alt Ajan Kurulumu Antigravity\'nin Gerçek Araçlarına Göre Netleşti',
    items: [
      '🧭 GM protokolü artık alt ajanları Antigravity\'nin invoke_subagent aracıyla, doğru ayarlarla çıkarıyor: aynı klasörde çalışma (inherit) ve hafif işler için hızlı model.',
      '🛡️ Önemli tuzak kapatıldı: ayrı git kopyasında (branch) çalışan bir alt ajan kampanya dosyalarını göremezdi; bu mod artık açıkça yasak.',
      '🔁 Alt ajan raporu ile yeni tur aynı anda gelirse önce tur cevaplanıyor; oyuncular alt ajan yüzünden beklemiyor.'
    ]
  },
  {
    version: '3.42',
    date: '2026-12-02',
    title: 'GM Alt Ajanları: Kritik Yolun Dışında Paralel İş',
    items: [
      '⚡ GM artık yan işleri alt ajanlara devrediyor: görsel üretimi (Görsel Ajanı sohbeti kapalıysa), arşiv güncellemesi, "Önceki Bölümde" taslağı ve battlemap hizalaması. Bunlar oyuncular anlatıyı okurken paralel yürüyor; GM hemen sonraki tura hazırlanıyor.',
      '✍️ Turun anlatısı, mekanik kararlar ve cevabın gönderilmesi ise daima GM\'de: tek kalem, tutarlı üslup ve sıfır spoiler korunuyor.'
    ]
  },
  {
    version: '3.41',
    date: '2026-12-02',
    title: 'Görsel Ajanı: Paralel Sahne, Battlemap & Portre Üretimi',
    items: [
      '🎨 Görsel Ajanı: GM artık yeni sahne görseli, 90° battlemap veya NPC portresi için turu bekletmiyor. İsteği kuyruğa bırakıyor, Antigravity\'de ayrı çalışan Görsel Ajanı görseli paralelde üretiyor.',
      '🖼️ Hazır görsel köprü tarafından otomatik yerleştiriliyor: sahne görseli sahneye, battlemap saha krokisinin arka planına, portre NPC dosyasına. Sahne o arada değiştiyse eski görsel yeni sahneye yapıştırılmıyor.',
      '⏳ Sahne görseli yoldayken sahne başlığının yanında "🎨 Görsel hazırlanıyor…" rozeti görünüyor.',
      '🛡️ Görsel Ajanı hikâyenin sırlarını hiç okumuyor; yalnızca GM\'in oyunculara görünecek şekilde yazdığı tarifi görüyor. Ajan çalışmıyorsa iş 20 dakikada iptal ediliyor ve GM görseli eskisi gibi kendisi üretiyor.'
    ]
  },
  {
    version: '3.40',
    date: '2026-12-02',
    title: 'GM Prova Aracı (check-reply) & Tur Paketi Diyeti',
    items: [
      '🧪 GM prova aracı: GM cevabını önce taslak olarak yazıyor, ardından `check-reply` ile köprünün kurallarına göre denetliyor. Plan sızıntısı, karşılıksız kalan hamle, NPC repliğine karışan tasvir, tekrar eden açılış, eksik siper, yanlış silah, olmayan sayaç gibi sorunlar artık cevap masaya ulaşmadan yakalanıyor.',
      '📉 Tur paketi diyeti: kuralların tam özeti yalnızca oturum başında, protokol değişince ve 12 pakette bir gönderiliyor; aradaki turlarda tek satırlık hatırlatma, biyografisiz oyuncu listesi ve boş alanı olmayan yazım yardımı geliyor. 4 kişilik masada GM\'in her tur okuduğu paket ~%40 küçüldü: daha az AI yakıtı, daha odaklı GM.',
      '🔁 GM bağlamını kaybederse "needBrief" ile tam özeti bir sonraki pakette yeniden isteyebiliyor.'
    ]
  },
  {
    version: '3.39',
    date: '2026-12-02',
    title: 'Hamle Kutusunda Tarz & Replik, Tempo Uyarısı, "Önceki Bölümde" Taslağı',
    items: [
      '🎭 Hamle kutusu zenginleşti: isteğe bağlı tarz etiketleri (🎯 Dikkatli · ⚡ Hızlı · 🤫 Sessiz · 🔥 Gösterişli · 🦊 Kurnaz) ve karakterin ağzından tek satırlık replik alanı. GM sonucu tarza göre tartar, repliğini anlatıda yaşatır; NPC\'ler cevap verebilir. Akışta tarz rozet, replik ayrı satır olarak görünür.',
      '💡 Çok kısa hamlelerde (ör. "Ateş") kibar bir ipucu: nasıl ve neden yaptığını eklersen GM daha iyi yazar. Hiçbir şey zorunlu değil, tempo düşmez.',
      '⏳ Tempo uyarısı: aynı sahnede 4 turdur hiçbir sayaç ya da çatışma ilerlemiyorsa köprü GM\'e "sahne tıkandı, bir şey olsun" der.',
      '📖 "Önceki Bölümde" taslağı: anı bankasındaki son anlar GM\'e tur sırasıyla verilir; GM bölüm kapanışında bunları kendi üslubuyla özete dönüştürür.',
      '📊 Yazım karnesine tempo, özet ve oyuncuların tarz/replik kullanım oranları eklendi.'
    ]
  },
  {
    version: '3.38',
    date: '2026-12-02',
    title: 'Anı Bankası (Geri Çağırma) & GM Yazım Karnesi',
    items: [
      '📜 Anı bankası: köprü unutulmaz anları kendiliğinden kaydeder: doğal 20 ve doğal 1 zarları, kritik anda tık diye boşa düşen tetik, kırılmalar ve kırılmanın eşiğinden dönüşler, ölümler, kazanılan ikna çekişmeleri, dolan sayaçlar.',
      '🔁 Geri çağırma: en az 3 tur önce yaşanmış anılar GM\'e önerilir; NPC\'ler artık "Geçen sefer de böyle demiştin, Kartal" diyebilir. Dram anıları saygıyla, komik anılar takılarak anılır; kullanılan anı bir daha önerilmez.',
      '📊 GM Yazım Karnesi: Host, Oturum Kayıtları penceresinde GM\'in üslup notlarını, karşılık bulan hamle oranını ve sessiz oyuncu, NPC tepkisi ve anı önerilerinden ne kadarının kullanıldığını görür.'
    ]
  },
  {
    version: '3.37',
    date: '2026-12-02',
    title: 'GM Yazım Döngüsü (Planla → Yaz → Denetle) & NPC Takılmaları',
    items: [
      '✍️ Planla → Yaz → Denetle: GM artık her cevaptan önce kısa bir plan yapar (her hamleye bir sonuç, zarlara sadakat, bir komplikasyon, konuşan NPC, net bir seçimle kapanış) ve göndermeden önce kendini denetler. Plan oyunculara asla ulaşmaz; anlatıya sızan plan/taslak metni köprü tarafından reddedilir.',
      '🔦 Sahne ışığı adaleti: köprü son turlarda adı hiç geçmeyen oyuncuları ve son anlatı açılışlarını GM\'e hatırlatır; böylece kimse unutulmaz, sahneler aynı kalıpla açılmaz.',
      '😏 NPC takılmaları: biri her tur aynı şeyi yapıyorsa (ör. durmadan ateş etmek) köprü bunu fark edip GM\'e bildirir; uygun bir NPC karakterin bu huyuna kendi üslubuyla takılabilir. Takılma dozunda, sahneye uygun ve mümkünse mekanik bir sonuçla gelir.',
      '🧹 Üslup notları: hamlesi karşılıksız kalan oyuncu, NPC repliğine karışan *yıldızlı* tasvir, tekrar eden açılış ve aşırı uzun anlatı GM\'e bir sonraki turda "üslup" notu olarak döner.'
    ]
  },
  {
    version: '3.36',
    date: '2026-12-02',
    title: '5–6 Kişilik Akıllı Minibüs Kümelemesi & Yeni Mekân AI Battlemap Kuralı',
    items: [
      '🚐 5–6 kişilik kompakt araç içi dizilim: 5 oyuncu + Marek aynı minibüsteyken portreler artık asfalta taşmadan araç üzerinde düzenli 2×3 kompakt dizilime oturur; birbirine yakın tokenlar otomatik küçülür, üst/alt satır etiketleri çakışmaz ve küçük önizlemede yalnızca önemli etiketler öne çıkar (büyük haritada hepsi tam okunur).',
      '🗺️ Yeni çatışma/ana mekân AI battlemap kuralı: GM protokolü güncellendi — yeni büyük mekân/çatışmalarda GM yeni 90° kuşbakışı AI battlemap üretip tüm ekibe P2P aktarır; aynı mekânda yeni tehdit (ör. Uzaylı Komutan) indiğinde mevcut haritanın üzerine canlı token olarak yerleşir.'
    ]
  },
  {
    version: '3.35',
    date: '2026-12-02',
    title: 'Otomatik Tekrarsız Açılış Kancası (Sıfır Ekstra Tik)',
    items: [
      '🎲 Lobideki ekstra onay kutusu kaldırıldı: artık her yeni kampanya başlangıcında köprü otomatik olarak taze bir openingSeed ve yönerge üretir. Temel çerçeve (sivil örtü, Marek\'in minibüsü, 3. Bulvar → Sektör 04 Direniş HQ & cephanelik hedefi) korunurken ilk sahnedeki sokak krizi ve ikincil NPC olayı her yeni başlangıçta taze kurulur.'
    ]
  },
  {
    version: '3.34',
    date: '2026-12-02',
    title: 'Tekrarsız Yeni Başlangıç Seçeneği (Farklı Açılış Olayı)',
    items: [
      '🎲 Host Lobisinde "Farklı Açılış Olayı" seçeneği eklendi: yeni bir deneme başlatıldığında işaretlenirse köprü GM paketine freshOpeningHook: true ve açılış yönergesi ekler; böylece GM önceki denemelerin ilk sahne krizini tekrarlamadan sıfır spoiler ile yepyeni bir açılış karşılaşması kurar.'
    ]
  },
  {
    version: '3.33',
    date: '2026-12-02',
    title: 'AI Kuşbakışı Taktik Harita (Hibrit Battlemap) & Gelişmiş Token/İkon Katmanı',
    items: [
      '🗺️ 3. Bulvar Kontrol Noktası için 90° kuşbakışı AI taktik harita arka planı (battlemap_3rd_avenue.jpg) eklendi; minibüs, devrik otobüs, beton barikat ve karanlık ara sokak birebir hizalandı.',
      '🎯 Hibrit backdropUrl desteği: GM büyük çatışmalarda kendi ürettiği 90° kuşbakışı haritayı tacticalMapPatch.backdropUrl (/media/...) ile tüm oyunculara P2P üzerinden anında gönderebilir; arka plan yokken bile üstten araç (farlı/tekerlekli), sarı-siyah şeritli barikat ve bina çizimleri görünür.',
      '✨ Cilalı token & etiket katmanı: bilinen NPC\'ler (Marek vb.) gerçek portreleriyle, dronlar 4 pervaneli taktik ikonla, uzaylı komutanlar kızıl vizörlü zırh ikonuyla, devriyeler kask ikonuyla çizilir; üst üste binen yol/alan yazıları ve etiket kırpılmaları giderildi.'
    ]
  },
  {
    version: '3.32',
    date: '2026-12-02',
    title: '57 sn Seslendirmeli Bölüm 1 Sinematik İntrosu (Uzaylı İşgali)',
    items: [
      '🎬 Yeni 57 saniyelik tek parça sinematik açılış filmi (intro_chapter1.mp4): Omni 1.2 Flash ile üretilen Gökyüzündeki Uzaylı Yörünge Gemisi ve Sokaktaki Uzaylı Gözetmenler sahneleriyle açılır; kısa Solberg propaganda kesiti, Yeraltı Direniş HQ ve 3. Bulvar Konvoyu ile doğrudan oyuna bağlanır.',
      '🎙️ Gemini 3.8 Flash TTS Türkçe anlatıcı seslendirmesi + ortam ambiyansı miksi + sahneye senkron sinematik Türkçe alt yazı ve ilerleme çubuğu eklendi (Sonraki Plan ile bölümler arası anında atlanabilir).'
    ]
  },
  {
    version: '3.31',
    date: '2026-12-02',
    title: 'Sabit Anlık Saha Krokisi (Canlı Taktik Battlemap)',
    items: [
      '🎯 Ana ekranda sabit Anlık Saha Krokisi: sağ panelde Fısıltı/Harita/Dosya sekmelerinin hemen üstünde sürekli görünür kuşbakışı taktik kroki (araçlar, tam/yarım siperler, çıkışlar, duman/tarama alanları, portreli ekip tokenları ve görüş konili düşmanlar). Sakin sahnelerde otomatik tek satıra daralır, yeni sahne veya ping geldiğinde kendiliğinden açılır; tek tıkla ▾ küçültülebilir veya 🔍 tam ekran büyütülebilir.',
      '📏 Anlık mesafe, siper ve hızlı hamle: krokide herhangi bir aktöre, sipere veya çıkışa tıklayarak kendine olan yaklaşık mesafesini (~m) ve siper korumasını görebilir, "📍 Ekibe İşaretle (Ping)" ile (veya sağ tıkla) tüm ekibe işaretleyebilir ya da "✍️ Aksiyona Ekle" ile doğrudan hamle kutuna ekleyebilirsin.',
      '🧭 Artımlı GM kroki motoru: köprü tacticalMapPatch (replace, props, zones, tokens, tokenMoves) desteğiyle her turda yalnızca hareket eden birimleri veya yeni duman/tehlike alanlarını canlı günceller.'
    ]
  },
  {
    version: '3.30',
    date: '2026-12-02',
    title: 'GM Yanıt Eşleştirme ve Bağlantı Kurtarma',
    items: [
      'Köprü GM yanıtını bekleyen istekle eşleştirir. Gecikmiş ve yinelenen yanıtlar oyun durumunu değiştirmeden arşivlenir.',
      'GM köprüsü bağlantısı geri geldiğinde Host güncel oturum durumunu alır ve oyunculara iletir.'
    ]
  },
  {
    version: '3.29',
    date: '2026-12-02',
    title: 'Host Teknik Raporu',
    items: [
      'Host, Teknik Raporu İndir düğmesiyle bağlantı, tur ve köprü olaylarını tek bir JSON zaman çizelgesinde indirebilir. Tarayıcı ve köprü son 200 teknik olayı yerelde saklar.'
    ]
  },
  {
    version: '3.28',
    date: '2026-12-02',
    title: 'Güvenli Tur Yeniden Gönderimi',
    items: [
      'Bağlantı kesilirse aynı Host turu yeniden denenebilir. Köprü kabul edilmiş turu ikinci kez kuyruğa almaz ve eşya kullanımı tekrarlanmaz.'
    ]
  },
  {
    version: '3.27',
    date: '2026-12-02',
    title: 'Host Anahtarı HTML Enjeksiyonunun Kaldırılması (Sıkı Host Doğrulama)',
    items: [
      '🔒 Host yetki anahtarı artık GET / (index.html) HTML çıktısına eklenmez; yalnızca köprüyü başlatan Host\'un yerel terminalinde gösterilir (#host_token tek tık linki veya anahtar girişi).',
      'Terminalden #host_token ile açıldığında anahtar sessionStorage\'a alınıp adres çubuğundan anında temizlenir; geçersiz/eksik anahtarla yetkisiz Host oturumu açılmaz.'
    ]
  },
  {
    version: '3.26',
    date: '2026-12-02',
    title: 'Host Köprü Güvenliği, Kilitlenme Düzeltmeleri ve Arayüz Hata Giderimleri',
    items: [
      '🔒 Host köprü yetki koruması & sıkı CORS: özel fısıltı (relay=1), SSE akışı, tur gönderimi ve kampanya kayıt/sıfırlama uçları artık oturuma özel X-Host-Token ile korunur (localhost:3847\'de otomatik tanınır) ve yalnızca izinli kaynaklara CORS açılır.',
      '🛡️ Tur gönderimi geri alma: köprüye gönderim başarısız olursa masa artık GM bekleme ekranında kilitli kalmaz, otomatik önceki faza dönüp yeniden gönderim düğmesini açar.',
      '💾 GM bekleme anı yedek koruması: gm_thinking sırasında alınan bir yedek yüklendiğinde oturum kilitlenmeden temizce Oyuncu Turu (veya bekleyen zar) fazına döner.',
      '🎒 Takım arkadaşı teçhizat penceresi ilk tıklamada boş açılma ve başka oyuncuya geçiş hatası giderildi.',
      '📍 Host bağlantısı kopukken harita pinginin gönderilmiş gibi görünmesi düzeltildi; bağlantı yoksa uyarı gösterilir.'
    ]
  },
  {
    version: '3.25',
    date: '2026-12-02',
    title: 'Canlı Harita Taktik Ping & Takım Arkadaşı 5 Slotluk Teçhizat İnceleme',
    items: [
      '📍 Haritada Canlı Taktik Ping: hem bölge hem dünya haritasında seçilen noktadaki "📍 Ekibe İşaretle (Ping)" düğmesine tıklayarak veya harita noktasına sağ tıklayarak tüm ekibin ekranında 6,5 saniye yanıp sönen radar halkası, isim etiketi ve hafif sonar sesi yollayabilirsin.',
      '🎒 Takım Arkadaşı Teçhizat İnceleme: sol Tim Durumu kartlarındaki 🎒 düğmesine tıklayarak takım arkadaşlarının portre, stat, perk, silah yeterliliği, biyografi/amaç ve 5 slotluk taktik envanterini (kaç mermisi ve hangi boş slotları olduğunu) anlık inceleyebilirsin.'
    ]
  },
  {
    version: '3.24',
    date: '2026-12-02',
    title: 'Dayanıklılık Hayatta Kalma Ödülü & Mizaç Çelişkisi Stres Kuralı',
    items: [
      '💪 Yüksek Dayanıklılık ödülü: DAYAN. +3 olan karakterler artık 11 maks stres ve 0 HP\'de 3 tur can çekişme (bleed-out) süresi kazanır; DAYAN. +4 olan karakterlerde maks stres 12\'ye çıkar.',
      '🧠 Mizaç Çelişkisi (Vicdan Yükü): karakterin seçtiği mizacına açıkça zıt, ağır kararlar verdiğinde GM oyuncunun kontrolünü zorla almak yerine +1/+2 Stres veya tereddüt İRADE zarı uygular; stres birikince Kırılma Anı doğalca devreye girer.'
    ]
  },
  {
    version: '3.23',
    date: '2026-12-02',
    title: '5 Slotlu Taktik Envanter & Canlı Çatışma İnisiyatif Şeridi',
    items: [
      '🎒 5 Slotlu Taktik Envanter: karakter envanteri artık 1 Ana Silah (her silah), 1 Yan Silah (tabanca veya küçük yakın dövüş) ve 3 Ekipman slotu olarak düzenlendi; giyilen zırhlar ve belgeler ayrı cepte tutulur ve ekip içi eşya devri slot sınırını otomatik denetler.',
      '⚡ Canlı Çatışma İnisiyatif Şeridi: çatışma sekanslarında her raunt başında köprü tüm dost ve düşmanlar için 1d20 + ÇEVİKLİK inisiyatif zarı atar; aynı sonucu alanlar kendi aralarında otomatik tekrar zarla sıralanır ve sahne üstünde yüksekten düşüğe canlı şerit görünür.'
    ]
  },
  {
    version: '3.22',
    date: '2026-12-02',
    title: 'Basit & Uzman Silah Seviyeleri ve Yeterlilik Sistemi',
    items: [
      'Silahlar iki seviyeye ayrıldı: Basit silahları (Makarov, 9mm tabanca, kısa av tüfeği, kasatura, levye) herkes cezasız kullanır; Uzman silahlar (AK-47, M4, susturuculu .22, ağır/keskin nişancı ve uzaylı/enerji silahları) yeterlilik gerektirir.',
      'Yeterliliği olmayan bir oyuncu acil durumda uzman silahı yine kullanabilir ancak köprü otomatik Dezavantaj (2d20↓) uygular ve envanter kartında "⚠ UZMAN (YETERSİZ)" rozetiyle uyarır.',
      'Sınıf yeterlilikleri: Eski Asker, Firari Asayiş ve Yeraltı Casusu → Uzman Ateşli Silahlar; Teknisyen → Uzaylı / Enerji Silahları; Kaçakçı ve Saha Doktoru → Basit Silahlar (Keskin Nişancı perki veya GM eğitimi ile sonradan yeterlilik kazanılabilir).'
    ]
  },
  {
    version: '3.21',
    date: '2026-12-02',
    title: 'İkna Çekişmesi & Bireysel Hareket Özgürlüğü Kural Netleştirmesi',
    items: [
      'Bireysel hareket sınırı netleştirildi: çatışma ortasındaki bireysel kararlar, planlı dağılma ve ikiye ayrılan tünel gibi tekil yol seçimleri tamamen serbesttir.',
      'Görevi veya ekibi tehlikeye atan çelişkili hamlelerde (ör. sessiz geçilecek kontrol noktasında çatışma açmak) GM tüm ilgili oyunculara kişisel bonus/ceza dahil İkna Çekişmesi (1d20 + İRADE) açar; en yüksek zar sahne içi hikâyesel ikna ile yönü belirler.'
    ]
  },
  {
    version: '3.20',
    date: '2026-12-02',
    title: 'Detaylı Karakter Kimliği (İsim/Soyisim/Lakap/Mizaç/Amaç) & Evren Lore Derinliği',
    items: [
      'Karakter oluşturucuya İsim, Soyisim, Lakap/Kod Adı (opsiyonel), Karakteri/Mizacı (6 hızlı çip) ve Direnişe Katılma Amacı alanları eklendi.',
      'Hikâye kutusu artık seçilen sınıfla (arketiple) bağlantılı dinamik ipucu ve sınıf bazlı 🎲 rastgele geçmiş üretir; ✨ Lore\'a Uydur düğmesi de sınıf, mizaç ve katılma amacını harmanlar.',
      'Oyun içi ✏️ Profil penceresinden de mizaç ve direnişe katılma amacı güncellenebilir; bu alanlar her tur GM paketine (rosterSnapshot) otomatik aktarılır.',
      'Evren ilkesi ve GM protokolü güncellendi: her kuşaktan hem işgal taraftarı hem direnişçi çıkması kuralı ve Chairman Henrik Solberg\'in 4 katmanlı keşfedilebilir gizli geçmiş dosyası (unknownSlots: 4) sisteme eklendi.'
    ]
  },
  {
    version: '3.19',
    date: '2026-12-02',
    title: 'Kademeli NPC Geçmiş Dosyaları & Keşfedilebilir Biyografi Kayıtları',
    items: [
      'Önemli NPC\'lerin geçmişleri artık katmanlı dosya kayıtları olarak takip edilir: Chairman Henrik Solberg gibi ünlü figürlerin herkesçe bilinen geçmişi baştan açık gelirken, gizli detaylar oyuncular oyunda öğrendikçe açılır.',
      'Henüz öğrenilmemiş geçmiş detayları NPC dosyasında kilitli/sansürlü satırlar (🔒 ████████████ Henüz öğrenilmedi) olarak görünür; yeni bir bilgi açıldığında sayaç otomatik düşer ve 📁 Dosya sekmesinde yeni kayıt bildirimi çıkar.',
      '📁 Dosya sekmesindeki tüm NPC kartları tıklanabilir oldu; tıklayınca genişletilmiş NPC Geçmiş Dosyası penceresi açılır.'
    ]
  },
  {
    version: '3.18',
    date: '2026-12-01',
    title: 'Sivil Örtü Başlangıcı, Yazıyor Göstergesi, Eşya Devri, Prosedürel SFX ve Terfi (Perkler)',
    items: [
      '🕶️ Sivil Örtü Başlangıcı & HQ Cephaneliği: yeni kampanyalarda oyuncular ateşli silah olmadan (yalnızca gizlenebilir sivil/taktik ekipmanla) başlar; açılış hedefi çatışmadan kaçınarak sessizce Direniş HQ\'ya ulaşmaktır. Her sınıfın imza silahı (AK-47, M4, susturuculu .22 vb.) HQ cephaneliğinde teslim edilir.',
      '✍️ "Yazıyor..." göstergesi: hamle yazan oyuncuların Tim Durumu kartlarında anlık nabız rozeti görünür (hafif P2P sinyali, sıfır kayıt yükü).',
      '🤝 Ekip İçi Eşya Devretme: envanterdeki eşyalar tek tıkla ("🤝 Ver") yaşayan takım arkadaşlarına köprü yetkisiyle devredilebilir.',
      '💥 Prosedürel Sahne SFX: Web Audio API ile sıfır indirmeli silah ateşi, patlama, alarm, plazma, kalp atışı, kapı kırma ve telsiz paraziti efektleri eklendi.',
      '🎖️ Bölüm Sonu Terfi & Saha Uzmanlığı (Perk): GM bölüm sonu terfisi verdiğinde oyuncular +1 Stat ve 5 aktif mekanik uzmandan birini seçer (Çelik Sinirler, Keskin Nişancı, Saha Sıhhiyecisi, Gölge Adım, Sertleşmiş).',
      'Kompakt Zar Çubuğu\'ndaki avantaj/mermi önizleme hatası giderildi ve Perk bonusları zar çubuğuna yansıtıldı.'
    ]
  },
  {
    version: '3.17',
    date: '2026-12-01',
    title: 'Taktik Şehir & Dünya Haritası + Tam Ekran Harita Penceresi',
    items: [
      'Boş siyah harita zemini yerine Sektör 04 askeri şehir planı (map_sector04.jpg) ve yüksek detaylı taktik dünya haritası (map_world_tactical.jpg) eklendi.',
      'Harita noktalarına okunaklı etiket kutuları, nabız atan aktif konum radarı, tehlike halkaları, zengin durum rozetleri ve renk lejantı eklendi.',
      'Harita sekmesine 🔍 Büyüt düğmesi eklendi: ana sahne görselini hiç küçültmeden büyük taktik harita penceresi açılır.'
    ]
  },
  {
    version: '3.16',
    date: '2026-12-01',
    title: 'Görsel Roman Sahnesi, Tıklanabilir NPC Popup\'ları, Lore Biyografi ve Kompakt Zar Çubuğu',
    items: [
      'Görsel Roman / Sinematik Sahne düzeni: orta sütunun neredeyse tamamı büyük sahne görseli/videosu oldu; anlatı ve NPC portreli diyalog kutusu altta yarı saydam oturur, tıklayarak veya ok tuşları/Boşluk ile blok blok okunur.',
      'Tüm eski konuşmalar, oyuncu hamleleri ve zar dökümleri için üst sahne çubuğuna 📜 Log penceresi eklendi; aktif turun son hamle/zarları diyalog kutusunun altında kompakt şeritte anlık görünür.',
      'Tıklanabilir NPC isimleri: diyalogda, anlatı metninde veya Log içinde geçen bilinen NPC isimlerine tıklayınca portreli ve notlu NPC Bilgi Popup\'ı açılır.',
      'Biyografi kutusuna ✨ Lore\'a Uydur (+ ↺ Geri Al) düğmesi eklendi: yazdığın kısa taslağın ana fikrini ve tavrını koruyarak İşgalin 20. Yılı evrenine uygun 2–3 cümleye geliştirir.',
      'Kompakt Zar Çubuğu ve tek nabız animasyonlu GM İşliyor rozeti: çift GM çubuğu kaldırıldı, zar ekranı artık metni ve görseli ezmiyor.',
      'Lobi "Operasyonu Başlat" düğmesine onay penceresi ve karakterini henüz kilitlememiş oyuncu uyarısı eklendi.'
    ]
  },
  {
    version: '3.15',
    date: '2026-12-01',
    title: 'Sabit & Senkron Sesler, 3 Kanallı Mikser, Oyun İçi Profil ve Bölüm Bazlı Rastgele',
    items: [
      'Sabit Anlatıcı & NPC ses motoru: her karakter (SAHNE, Elena, Marek, Tarik, Lukas, Solberg, Asayiş) artık kendi sabit tek-konuşmacı sesiyle paralel olarak üretilir; 3+ karakterli sahnelerde ses/cinsiyet kayması bitti, API bekleme süresi 2–3 kat kısaldı ve karışık turlarda telsiz/megafon filtresi yalnızca ilgili repliğe uygulanır.',
      'Otomatik tasvir/replik ayrımı: NPC bloğunda tırnak dışı 3. şahıs tasvir varsa otomatik Anlatıcı sesiyle, tırnak içi diyalog ise NPC\'nin kendi sesiyle okunur.',
      'Herkeste aynı anda başlayan senkron ses: Host, Anlatıcı açık oyuncuların sesi indirmesini bekleyip (en fazla 4,5 sn zaman aşımıyla) tüm masada aynı anda audio_cue ile oynatır.',
      'Oyun içi ✏️ Profil düzenleme eklendi: oyuncular kampanya başladıktan sonra da ad, biyografi ve portrelerini değiştirebilir.',
      'Karakter oluşturucuda her bölüm (Ad, Portre, Kuşak/Yaş, Arketip, Stat, Biyografi) için ayrı 🎲 rastgele düğmeleri eklendi; yaratıcılığı sınırlayan hazır hızlı-hamle çipleri kaldırıldı.',
      'Üst bardaki mikser 🎛️ Ses etiketiyle belirginleştirildi ve kişisel 🎬 Sahne Klibi ses kaydırıcısı (+ anlatıcı konuşurken klip sesini otomatik kısma) eklendi.'
    ]
  },
  {
    version: '3.14',
    date: '2026-12-01',
    title: 'Kaya Gibi P2P Senkronizasyon & Ayrı Medya Kanalı (F5 Kilitlenmesi Düzeltildi)',
    items: [
      'Ayrı WebRTC Medya Kanalı (yd-media) + 16 KB binary parçalama + 128 KB tampon (bufferedAmount) akış kontrolü eklendi: büyük TTS ses dosyaları artık zar sonuçlarını, "GM işleniyor" ve "Oyuncu Turu" geçişlerini asla kilitleyemez.',
      'Sayfa yenilemede (F5) eski tüm turların birikmiş ses dosyalarının (~90+ MB) tek seferde gönderilmesi kaldırıldı; yalnızca aktif görseller aktarılır, eski sesler "📥 Dinle" tıklanınca isteğe bağlı indirilir ve Anlatıcı kapalı oyunculara ses gönderilmez.',
      'Tüm P2P gönderimleri try/catch korumasına alındı (tek bozuk bağlantı diğer oyuncuları kesmez); 5 saniyelik ping paketlerine stateRev eklendi, tek bir güncelleme bile kaçsa F5 atmadan otomatik resync yapılır ve çözülen zarların animasyonu anında kapanır.',
      'Gemini TTS sesleri 16 kHz geniş bant konuşmaya indirgenerek (~%33 daha küçük) ve sistemde ffmpeg varsa 32 kbps Opus OGG (~%95 daha küçük) olarak paketlenir.'
    ]
  },
  {
    version: '3.13',
    date: '2026-12-01',
    title: 'Asayiş Devriyesi & Tarama Dronu Videosu (5/5 Sinematik Set Tamam)',
    items: [
      'Asayiş Devriyesi ve kırmızı lazer tarama dronu için 15 saniyelik hareketli karşılaşma videosu (enemy_peacekeepers.mp4) eklendi; açılış konvoyu, Solberg yayını, Direniş HQ ve Uzaylı Gözetmen ile birlikte 5/5 sinematik video seti tamamlandı.'
    ]
  },
  {
    version: '3.12',
    date: '2026-12-01',
    title: 'Uzaylı Gözetmen Sinematik Karşılaşma Videosu',
    items: [
      'Ağır Zırhlı Uzaylı Gözetmen ve indirme aracı için 15 saniyelik hareketli karşılaşma videosu (enemy_overseer.mp4) eklendi; ekip ilk kez Gözetmenle yüzleştiğinde sahnede canlı olarak oynar.'
    ]
  },
  {
    version: '3.11',
    date: '2026-12-01',
    title: 'Oturum Kayıtları, "Önceki Bölümde..." Özeti, Ses Mikseri ve AFK',
    items: [
      'Host için 💾 Oturum Kayıtları & Kampanya Sıfırlama paneli eklendi: tek tıkla adlandırılmış yedek alabilir, eski kayda dönebilir veya mevcut durumu otomatik yedekleyerek tertemiz Tur #0 lobisine sıfırlayabilirsin (gizli GM dosyaları yerel köprüde güvenle yedeklenir, tarayıcıya sızmaz).',
      'Üst bara 📜 "Önceki Bölümde..." (Oturum Özeti) penceresi eklendi; çok oturumlu kampanyalarda son gelişmeleri ve varsa GM\'in sesli özetini tek tıkla açar.',
      '🎛️ Ayrı Ses Mikseri eklendi: Ortam yağmuru/SFX seviyesi ile Gemini Anlatıcı/NPC sesi bağımsız ayarlanır ve tarayıcıda hatırlanır.',
      'Host artık masadan kısa süreli kalkan oyuncuyu ⏸ AFK işaretleyebilir; AFK oyuncular "Herkes Hazır" kilidini bekletmez.'
    ]
  },
  {
    version: '3.10',
    date: '2026-12-01',
    title: 'Hareketli Direniş HQ Videosu & Temiz Gemini 3.8 TTS',
    items: [
      'Yeraltı metro deposundaki Direniş HQ için 15 saniyelik hareketli atmosfer videosu (scene_resistance_hq.mp4) eklendi; ekip karargâha ulaştığında canlı olarak oynar.',
      'Gemini 3.8 Flash TTS resmi speechMetadata şemasına geçirildi; yönetmen talimatları artık asla sesli okunmaz, yalnızca saf Türkçe anlatı ve diyalog seslendirilir.',
      'Türkçe büyük İ/I harfleri için konuşmacı eşleştiricisi düzeltildi (ASAYİŞ/TELSİZ konuşmaları otomatik telsiz filtresiyle çalar).'
    ]
  },
  {
    version: '3.9',
    date: '2026-12-01',
    title: 'Telsiz & Megafon DSP Filtresi ve Tok SFX',
    items: [
      'Asayiş telsiz konuşmalarına gerçek Web Audio telsiz filtresi (bandpass + hafif cızırtı + giriş/çıkış telsiz tıkırtısı), Chairman Solberg ve sokak yayınlarına ise City 17 tarzı megafon yankısı ve anons zili eklendi.',
      'Anlatıcı veya NPC konuşurken arka plan yağmur/şehir uğultusu otomatik kısılır, konuşma bitince yumuşakça geri açılır.',
      'Zar atışı ve gizli fısıltı ses efektleri daha tok perküsif dokunuşla güçlendirildi.'
    ]
  },
  {
    version: '3.8',
    date: '2026-12-01',
    title: 'Gemini 3.8 Flash Anlatıcı & NPC Sesleri',
    items: [
      'Robotik tarayıcı TTS kaldırıldı; yerine Gemini 3.8 Flash TTS tabanlı, Baldur\'s Gate tarzı karanlık anlatıcı (Charon) ve karakterlere özel NPC ses profilleri (Elena, Marek, Solberg, Asayiş) eklendi.',
      'Metin anında ekrana düşer, ses kaydı arka planda hazırlanıp P2P üzerinden tüm oyunculara otomatik akar.',
      'Üst bara 🎙️ Anlatıcı aç/kapa ve konuşurken anında susturan ⏹ tuşu, seslendirilen her hikâye kartına da ▶ Dinle / ⏹ Durdur butonu eklendi.'
    ]
  },
  {
    version: '3.7',
    date: '2026-12-01',
    title: 'Lobi Düzeni ve Kısa Kurallar',
    items: [
      'Lobideki 6 uzmanlık kartı 3 sütun × 2 satır düzenine alındı; karakter dosyası artık çok daha az kaydırmayla tek ekranda görünür.',
      'Sağ panele Kısa Saha Kuralları özet kartı ve BAĞLI EKİP başlığına X/Y KİLİTLİ sayacı eklendi.',
      'Yaş girildiğinde ilgili kuşak (Eski Dünya / Ara Kuşak / İşgal Çocuğu) otomatik eşleşir.'
    ]
  },
  {
    version: '3.6',
    date: '2026-12-01',
    title: 'Tam Ekran Modu',
    items: [
      'Lobi ve oyun üst barına tek tıkla tam ekran açıp kapatan ⛶ (Tam Ekran) butonu eklendi.'
    ]
  },
  {
    version: '3.5',
    date: '2026-12-01',
    title: 'Sade Salt-Okunur Siper',
    items: [
      'Sol paneldeki manuel siper seçme butonları kaldırıldı; siper artık yalnızca yaptığın hamlelere ve sahneye göre GM tarafından güncellenen sade bir durum rozeti olarak görünür.'
    ]
  },
  {
    version: '3.4',
    date: '2026-12-01',
    title: 'Doğal Türkçe Eşya Özetleri',
    items: [
      'Envanter eşya kartlarındaki mekanik özetler doğal Türkçeye düzeltildi ("Kanama giderir · Kendine veya arkadaşa" vb.) ve Kullan butonlarındaki ikonlar eşya türüne göre (🩹 / ⚡) güncellendi.'
    ]
  },
  {
    version: '3.3',
    date: '2026-12-01',
    title: 'Odayı Kapat & Tam Türkçe İntro',
    items: [
      'Lobi ve oyun üst barına 🚪 Odayı Kapat (Host) / 🚪 Odadan Ayrıl (Oyuncu) butonu eklendi — Host odayı kapatınca tüm bağlantılar temizlenir ve oturum sıfırlanarak giriş ekranına dönülür.',
      '15 saniyelik açılış konvoyu klibi Türkçe sokak hoparlörü anonsuyla yenilendi — artık hem 1. plan hem 2. plan (Chairman Solberg) %100 Türkçe.'
    ]
  },
  {
    version: '3.2',
    date: '2026-12-01',
    title: 'Bütünleşik Açılış Konvoyu',
    items: [
      'Açılış konvoyu sahnesindeki dev mavi sokak panosuna Chairman Henrik Solberg yerleştirildi ve 15 sn\'lik Omni 1.2 Flash klibi yeniden üretildi — artık sokak ekranındaki Vali doğrudan tam ekran Türkçe yayına bağlanıyor.'
    ]
  },
  {
    version: '3.1',
    date: '2026-12-01',
    title: 'Kesintisiz Solberg Yayını',
    items: [
      'Chairman Henrik Solberg\'in 15 saniyelik Türkçe propaganda yayını konuşmayı yarıda kesmeden tamamlayacak ve finalde sessiz soğuk bir bakışla kapanacak şekilde yenilendi.'
    ]
  },
  {
    version: '3.0',
    date: '2026-12-01',
    title: 'Sinematik Galaya Hazır',
    items: [
      '30 saniyelik Bölüm 1 Sinematik Açılış İntrosu eklendi (15 sn Hareketli Konvoy → 15 sn Türkçe Sesli Chairman Solberg Yayını, üst bardan 🎬 ile her zaman tekrar izlenebilir).',
      'Üst bara 📥 Kampanya Günlüğü dışa aktarma butonu eklendi — tüm hikâyeyi, ekibi, kayıpları ve zarları tek tıkla Markdown (.md) dosyası olarak indirir.',
      'Asayiş Devriyesi ve Ağır Zırhlı Uzaylı Gözetmen için hazır karşılaşma görselleri eklendi (canlı oturumda 0 sn gecikmeyle açılır).',
      'Host bilgisayarda tek tıkla başlatma için OYUNU_BASLAT.bat ve geliştirici dokümanı CLAUDE.md eklendi.'
    ]
  },
  {
    version: '2.9',
    date: '2026-12-01',
    title: 'Sağlam Köprü',
    items: [
      'İki oyuncu aynı anda zar atınca harcanan mermi ya da kazanılan stres artık geri gelmiyor.',
      'Ölen bir karakter, host\'un geç kalan bir güncellemesiyle yanlışlıkla dirilmiyor; takviye karakter yine sorunsuz katılıyor.',
      'GM\'in bozuk bir cevabı masayı kilitlemiyor: cevap reddediliyor ve GM aynı turu bir hata notuyla yeniden alıyor.',
      'Köprünün tüm kuralları artık otomatik testlerle deneniyor (npm test).'
    ]
  },
  {
    version: '2.8',
    date: '2026-12-01',
    title: 'Kopunca Geri Gel',
    items: [
      'Bağlantın koparsa oyun kendiliğinden yeniden bağlanıyor; üstte "yeniden bağlanılıyor" şeridi görünüyor.',
      'Host sayfayı yenilerse oda aynı kodla geri açılıyor ve oyuncular kendiliğinden geri dönüyor.',
      'Sayfayı yenilersen aynı sekmede odana otomatik dönüyorsun; karakterin ve hamlen yerinde.',
      'Sessizce düşen bağlantılar (uyku, ağ değişimi) birkaç saniyede fark ediliyor.',
      'Bağlantı yokken gönderilen hamle, fısıltı ya da siper seçimi artık sessizce kaybolmuyor; uyarı çıkıyor.'
    ]
  },
  {
    version: '2.7',
    date: '2026-12-01',
    title: 'GM Kurallardan Kopmuyor',
    items: [
      'Yapay zekâ GM her turda kısa bir kural özeti ve ekibin silah, mermi ve eşya durumunu alıyor.',
      'Köprü GM\'in hatalarını yakalayıp bir sonraki turda ona bildiriyor (yanlış oyuncu, eksik zorluk, olmayan silah ya da sayaç…).',
      'Var olmayan ya da ölü bir oyuncuya istenen zar artık masayı kilitlemiyor.',
      'NİŞAN zarlarında tek silahın varsa mermi kendiliğinden düşüyor.',
      'Yeni sahneye geçince önceki sahnenin siperi artık taşınmıyor.'
    ]
  },
  {
    version: '2.6',
    date: '2026-12-01',
    title: 'Eşyalar İş Görüyor',
    items: [
      'Sıhhiye eşyalarında artık "Kullan" düğmesi var: hedef seç (kendin ya da bir arkadaşın), hamleni kilitleyince etkisi uygulanır.',
      'Sargı Bezi +2 HP ve kanamayı durdurur; Travma Çantası +4 HP verir ve can çekişen arkadaşını ayağa kaldırır; Ağrı Kesici stresi 2 düşürür.',
      'Sinyal Bozucu ve Duman Bombası ekibe o tur gizlilik/kaçış zarlarında avantaj verir.',
      'Avantaj ve dezavantaj: iki zar atılır, yüksek (ya da düşük) olan sayılır. Sahte Geçiş Kartı blöfte, Maymuncuk ve Bypass Kiti kilit ve hack zarlarında avantaj sağlar.',
      'Yelek her isabette hasarı 1 azaltır ve siperle toplanır.',
      'Ateş zarları mermi harcar; şarjör boşsa tetik boşa düşer.',
      'Masadan kalkan bir oyuncunun zarını host onun yerine atabilir (zarı yine köprü atar).',
      'Her eşyanın kartında mekanik etkisi (⚙) yazıyor.'
    ]
  },
  {
    version: '2.5',
    date: '2026-12-01',
    title: 'Yama Notları',
    items: [
      'Sürüm numarasına tıklayınca bu yama notları penceresi açılıyor.',
      'Yeni bir sürüm çıktığında rozetin yanında "YENİ" işareti beliriyor.'
    ]
  },
  {
    version: '2.4',
    date: '2026-12-01',
    title: 'Siper Artık Bir Konum',
    items: [
      'Siperi artık kendin seçemiyorsun: bu tur nereye geçmeye çalıştığını (hedef) bildiriyorsun, gerçek siperi köprü ve GM belirliyor.',
      'Her sahne ulaşılabilecek en iyi siperi belirler; sahnede olmayan seviye seçilemez.',
      'Yarım siper: gelen hasar −1, savunma zarları +2. Tam siper: gelen hasar −2, savunma zarları +4, NİŞAN zarları −2.',
      'Hasar, düşman ateş ettiği andaki sipere göre azalır — açıktan sipere koşarken hasarı tam alırsın.',
      'GM sipere koşmak için zar isteyebilir; başarıda siper alınır. Kuşatma, patlama ve gaz siperi yok sayabilir.'
    ]
  },
  {
    version: '2.3',
    date: '2026-12-01',
    title: 'Stres ve Sayaçlar',
    items: [
      'Stres artık sonuç doğuruyor: 5–7 GERGİN (İRADE dışı zarlara −1), 8–9 PANİK EŞİĞİ (tüm zarlara −2).',
      'Stres 10\'a ulaşınca Kırılma zarı (İRADE, Zorluk 12): başarısızlıkta Donma, Kaçış, Öfke ya da Kapanma.',
      'Doğal 1 atmak +1 stres; bir ekip arkadaşının ölümü ayakta kalan herkese +2 stres.',
      'Tehlike ve hedef sayaçları sahnenin altında dilimli daireler olarak görünüyor; bazı zarlar sayaçları otomatik ilerletiyor.'
    ]
  },
  {
    version: '2.2',
    date: '2026-12-01',
    title: 'Adil Oyun',
    items: [
      'Zarlar artık oyuncunun tarayıcısında değil, GM köprüsünde atılıyor; sonuç uydurulamaz.',
      'Her oyuncu kimliği gizli bir anahtarla cihazına bağlı: başkası adına bağlanmak, karakter düzenlemek ya da fısıldamak mümkün değil.',
      'Kampanya başladıktan sonra karakterin stat, HP ve envanteri yalnızca GM ile değişir; sen ad, biyografi ve portreni düzenleyebilirsin.'
    ]
  },
  {
    version: '2.1',
    date: '2026-12-01',
    title: 'Dünya Ağı',
    items: [
      'XCOM tarzı küresel direniş haritası: 7 sektör, GM tarafından canlı güncellenen tehdit ve bağlantılar.',
      'Silahçı Tarık NPC portresi eklendi.'
    ]
  },
  {
    version: '2.0',
    date: '2026-12-01',
    title: 'Açılış Konvoyu',
    items: ['15 saniyelik tam hareketli açılış konvoyu videosu ve yumuşak geçişli döngü.']
  },
  {
    version: '1.9',
    date: '2026-12-01',
    title: 'Başkan Solberg Yayını',
    items: ['10 saniyelik kesintisiz açılış döngüsü ve 15 saniyelik Türkçe seslendirmeli Başkan Solberg yayını.']
  },
  {
    version: '1.8',
    date: '2026-12-01',
    title: 'Sahne Kontrolleri',
    items: ['Başı ve sonu birleşen açılış videosu; sahneye oynat/duraklat düğmesi.']
  },
  {
    version: '1.7',
    date: '2026-12-01',
    title: 'Videolar',
    items: ['Açılış konvoyu ve Başkan Solberg propaganda videoları giriş ekranına, sahneye ve dosyaya eklendi.']
  },
  {
    version: '1.6',
    date: '2026-12-01',
    title: 'Kayıplar ve Fısıltılar',
    items: [
      'Kalıcı ölüm: düşen direnişçiler Kayıplar (KIA) listesine yazılır, oyuncu yeni bir çaylakla takviye olarak döner.',
      'Oyuncular arası gizli fısıltılar.'
    ]
  },
  {
    version: '1.5',
    date: '2026-12-01',
    title: 'İkna Çekişmesi',
    items: ['Ortak kararlarda çakışan oyuncular İRADE zarıyla yarışır; beraberlikte yalnızca berabere kalanlar tekrar atar.']
  },
  {
    version: '1.4',
    date: '2026-11-30',
    title: 'Arayüz Yenilemesi',
    items: [
      'Tek satırlık üst çubuk, renk değiştiren HP çubukları, siper düğmeleri.',
      'Tıklayınca aksiyona eklenen envanter, hızlı aksiyon kısayolları, küçültülebilir sahne, yeni fısıltı vurgusu.'
    ]
  },
  {
    version: '1.3',
    date: '2026-11-30',
    title: 'Portreler',
    items: ['6 arketip portresi; Marek ve Elena NPC portreleri; lobi, HUD ve akışta portre gösterimi.']
  },
  {
    version: '1.2',
    date: '2026-11-30',
    title: 'ZEKÂ',
    items: ['Teknoloji statı yerine ZEKÂ (teknoloji + ilk yardım + araştırma); stat açıklama baloncukları.']
  },
  {
    version: '1.1',
    date: '2026-11-30',
    title: 'İlk Düzeltmeler',
    items: [
      'Lobi senkronizasyonu düzeltildi; GitHub Pages üzerinden köprü algılama.',
      'Rastgele karakter oluşturma düğmesi.'
    ]
  },
  {
    version: '1.0',
    date: '2026-11-30',
    title: 'İlk Sürüm',
    items: ['Yeni Düzen FRP: GitHub Pages üzerinde çok oyunculu masa + yerel Antigravity GM köprüsü.']
  }
];

export const CURRENT_VERSION = CHANGELOG[0].version;
