// Yama notları — en yeni sürüm EN ÜSTTE olmalı.
// Sürüm rozeti ve "YENİ" işareti otomatik olarak ilk kayıttan okunur.
// Yeni sürüm çıkarırken: buraya kayıt ekle + index.html içindeki ?v= değerlerini güncelle.
import { CHANGELOG_ARCHIVE } from './changelog-archive.js';
export const CHANGELOG = [
  {
    version: '5.71',
    date: '2026-12-10',
    title: 'Özet ve Kroki Tutarlılığı',
    items: [
      'Yeni bölüm özeti eski sesi göstermiyor; geciken indirme yanlış özeti çalmıyor.',
      'Krokiden açık bir aksiyon seçmek eski hedef etiketini kaldırıyor, taslağı koruyor.',
      'Eski battlemap yerleşim talimatları yeni sahneye taşınmıyor.'
    ]
  },
  {
    version: '5.70',
    date: '2026-12-09',
    title: 'Zar Sonrası GM Gönderimi',
    items: ['GM dinleyicisi, hazır zarların cevabı gönderilmeden bir sonraki istek beklenirse gönderim adımını hatırlatır.']
  },
  {
    version: '5.69',
    date: '2026-12-09',
    title: 'Seslendirme Hatası Teşhisi',
    items: ['Teknik rapor, tur anlatımı ve bölüm özeti için seslendirme hata türünü ve varsa sağlayıcının HTTP durum kodunu gösterir.']
  },
  {
    version: '5.68',
    date: '2026-12-09',
    title: 'Tazıya Karşı Özel Kritik Hata',
    items: ['Tazının çenesinden kaçınırken gelen ilk doğal 1, karşılaşmaya özel isabet olarak zar kaydına ve GM sonucuna yansır.']
  },
  {
    version: '5.67',
    date: '2026-12-09',
    title: 'Krokiden Hamle Hedefi Seç',
    items: ['Krokide bir dosta, nesneye ya da kapıya tıklayınca hamle kutusunda hedef ve iki düzenlenebilir örnek belirir.']
  },
  {
    version: '5.66',
    date: '2026-12-09',
    title: 'Sabit İnisiyatif, Zorluk ve Envanter Düzeltmeleri',
    items: [
      'İnisiyatif çatışmanın başında belirlenir. Sonradan katılanlar kendi zarlarıyla mevcut sıraya girer.',
      'Zar kartı hedef sayıyı ve kademeyi gösterir. Köprü, verilen geçerli zorluğu aynen kullanır.',
      'Prova aracı, NPC’nin daha önce verdiği görev talimatını yinelediğinde GM’e not düşer.',
      'Özel kimlikli tabancalar boş yan silah yuvasına alınabilir.',
      'Karakter kartındaki yetenek etiketleri dar ekranda alt satıra geçer.'
    ]
  },
  {
    version: '5.65',
    date: '2026-12-08',
    title: 'Tim Kartlarında Daha Az Boşluk',
    items: ['Durum rozeti olmayan oyuncu kartları daha kısa. İsimler, göstergeler ve düğmeler aynı boyutta kalır.']
  },
  {
    version: '5.64',
    date: '2026-12-08',
    title: 'Görsel Yedeği Kapatılabilir',
    items: ['Host uyarıdan yedek görselciyi kapatabilir, Oturum Kayıtları’ndan yeniden açabilir. Oyun ve Antigravity görselleri devam eder.']
  },
  {
    version: '5.63',
    date: '2026-12-08',
    title: 'Görsellerde Önce Antigravity',
    items: ['Görselleri önce Neon’un Antigravity hattı alır. Codex, Antigravity görsel kotası dolduğunda yedek olur. Bekleme tek başına Codex’e devir başlatmaz.']
  },
  {
    version: '5.62',
    date: '2026-12-08',
    title: 'Sis Bitişik Hedefin İsabetini Düşürmez',
    items: ['Krokide görünür ve bitişik hedefe doğrudan atışta sis cezası kalkar. Uzak hedef, bastırma, siper ve zırh kuralları aynı kalır.']
  },
  {
    version: '5.61',
    date: '2026-12-08',
    title: 'Kararların İzleri Kodeks’te',
    items: ['Kalıcı seçim sonuçları Kodeks’in İzler bölümünde görünür: nedeni, etkilediği yer, sonucu ve nasıl kapanacağı. İzler perk, stres veya zar cezası eklemez.']
  },
  {
    version: '5.60',
    date: '2026-12-08',
    title: 'Perk Havuzu Dolduğunda Terfi Kilitlenmez',
    items: ['Tüm uzmanlıkları toplamış karakter stat artışını tek başına alabilir. Statları azami değerde olan karakter de kalan uzmanlığı tek başına seçebilir.']
  },
  {
    version: '5.59',
    date: '2026-12-08',
    title: 'Canlı Sohbet Süresi Oyuncuyu Bekler',
    items: ['Sayaç ses bağlantısı hazır ve ilk oyuncu katıldığında başlar. Ortak konuşmada ilk bas-konuş katılım sayılır; Host’un konuşmayı açması süreyi başlatmaz.']
  },
  {
    version: '5.58',
    date: '2026-12-08',
    title: 'Kamp Sohbetleri Krokiden Ayrı Kalır',
    items: ['Kısa pencerede canlı sohbetler krokinin üstüne binmez; ekrana sığmayan orta sütun kaydırılabilir.']
  },
  {
    version: '5.57',
    date: '2026-12-08',
    title: 'Sahne Geçişlerinde Oyuncuya Karşılık',
    items: ['Oyuncunun açtığı soru, itiraz veya teklif sahne geçişinde kaybolmaz. Ekip hazırsa yolculuk beklemeden başlar.']
  },
  {
    version: '5.56',
    date: '2026-12-08',
    title: 'Bölüm Sonu Altyazıları Anlatıcıyla İlerler',
    items: ['Bitir sonrası uzun anlatıcı paragrafları kısa parçalar halinde gösterilir ve altyazılar, NPC repliğini beklemeden anlatıcının sesiyle ilerler.']
  },
  {
    version: '5.55',
    date: '2026-12-08',
    title: '3B Krokide Daha Hafif Bekleme ve Gölge Çizimi',
    items: ['3B atölye krokisinde kimse hareket etmezken gölge haritası gereksiz yere yeniden çizilmez ve kare sıklığı donanım hızına uyarlanır.']
  },
  {
    version: '5.54',
    date: '2026-12-08',
    title: 'Düşük Kare Hızında Akıcı Merdiven Animasyonu',
    items: ['3B krokideki merdiven ve yürüyüş animasyonlarında kare adımı sınırlandı; düşük kare hızında karakter ışınlanmadan merdivenden çıkar.']
  },
  {
    version: '5.53',
    date: '2026-12-08',
    title: 'Kare Hızından Bağımsız 3B Kroki Kamerası',
    items: ['3B atölye krokisindeki kat ve kamera geçişleri artık zamana göre yumuşatılır; düşük kare hızlarında da çatıya geçiş hızlıca oturur.']
  },
  {
    version: '5.52',
    date: '2026-12-08',
    title: 'Neon İçin Kısa Zar Özeti',
    items: ['Neon zar paketinde her zar için denenen hamleyi, doğal zarı, toplamı, zorluğu, başarı derecesini ve etki eden mekanikleri özet biçimde alır. Tam hesap dökümü gerektiğinde ayrıca açılabilir.']
  },
  {
    version: '5.51',
    date: '2026-12-08',
    title: 'GM Kural Özeti Açılışta ve İstekte',
    items: ['Neon tam kural özetini ilk pakette veya istediğinde alır. Oturum içindeki sürüm geçişinde yalnız protokol değişiklikleri gösterilir.']
  },
  {
    version: '5.50',
    date: '2026-12-08',
    title: 'GM Paketinde Kroki Değişiklikleri',
    items: ['Neon açılışta ve sahne değiştiğinde tam krokiyi alır. Aynı sahnedeyken paket yalnız kroki değişikliklerini taşır. Neon güncel tam krokiyi istediğinde açabilir.']
  },
  {
    version: '5.49',
    date: '2026-12-08',
    title: 'Tur Paketinde Tekrarsız NPC Replikleri',
    items: ['Neon aynı NPC repliğinin tekrarlarını tek kopya olarak alır. Eski ve farklı replik örnekleri ile açık sahne notları pakette kalır.']
  },
  {
    version: '5.48',
    date: '2026-12-08',
    title: 'Açılışta Kısa Hikâye Özeti',
    items: ['Neon, açılışta son oturum özetini, kalıcı ekip kararlarını ve açık hikâye başlıklarını görür. Ayrıntıları gerektiğinde hikâye defterinden okur.']
  },
  {
    version: '5.47',
    date: '2026-12-08',
    title: 'Açılışta Kısa NPC Kartları',
    items: ['Neon açılışta yalnız sahnedeki NPC’lerin kısa kartlarını alır. Diğer NPC’lerin kayıtlarını gerektiğinde açar.']
  },
  {
    version: '5.46',
    date: '2026-12-08',
    title: 'Neon İçin Kısa Açılış Özeti',
    items: ['Neon açılışta son sahneyi, ekibin durumunu ve açık hedefleri kısa bir özetten alır. Ayrıntılar gerektiğinde ilgili kayıttan okunur.']
  },
  {
    version: '5.45',
    date: '2026-12-08',
    title: 'Daha Küçük GM Paketleri',
    items: ['Neon zar sonuçlarıyla birlikte yalnız değişen durum alanlarını alır. Kadro, NPC kartları ve tetikleyiciler açılıştan sonra değiştikçe veya Neon istediğinde gönderilir.']
  },
  {
    version: '5.44',
    date: '2026-12-08',
    title: 'Oturuma Göre Operasyon Karnesi',
    items: ['Gece Ödülleri ve ekip dökümü yalnız o oturumda kaydedilen hamleleri ve zarları sayar. Oturum ayrımı olmayan eski sayaçlar kampanya toplamı olarak görünür.']
  },
  {
    version: '5.43',
    date: '2026-12-08',
    title: 'Daha Hızlı Anlatıcı Sesi',
    items: ['Köprü bir turun dört ses parçasına kadar eşzamanlı üretim yapar. Ses aktarımı görsellerin önüne geçer. Sesi geç inen oyuncular için ortak başlama en fazla 2,5 saniye bekler.']
  },
  {
    version: '5.42',
    date: '2026-12-08',
    title: 'Canlı NPC Muhabbeti',
    items: ['Canlı NPC, kişisel soruya konunun içinde karşılık vermeye ve uygun olduğunda kendi gözlemiyle ya da teklifiyle konuşmayı ilerletmeye yönlendirilir.']
  },
  {
    version: '5.41',
    date: '2026-12-08',
    title: 'Zarları Açarken Neon Hazırlanır',
    items: ['Neon zar isteyince köprü sonucu hazırlar. Oyuncu veya Host zarı animasyonla açar. Neon’un cevabı son bekleyen zar açılınca uygulanır.']
  },
  {
    version: '5.40',
    date: '2026-12-08',
    title: 'Okunabilir Sahne Metni',
    items: ['Sahne metnine daha fazla alan ayrılır. Bildirimler ayrı, yatay kaydırılabilen bir satırda kalır. Güncellemeler okuma konumunu korur.']
  },
  {
    version: '5.39',
    date: '2026-12-08',
    title: 'Tek Sıra Trait İkonları',
    items: ['Karakter panelinde trait ikonları tek sırada görünür. İkonun üstüne gelince trait’in adı ve etkisi açılır.']
  },
  {
    version: '5.38',
    date: '2026-12-08',
    title: 'Karakter Paneli Rozetleri',
    items: ['Trait rozetleri karakter panelinde yan yana dizilir ve dar alanda taşmadan alt satıra geçer.']
  },
  {
    version: '5.37',
    date: '2026-12-08',
    title: 'Kampta Sorgu',
    items: ['Kamp menüsünde erişilebilen tutsaklar için Sorgula seçeneği var. Tutsağın cevabını Neon belirler.']
  },
  {
    version: '5.36',
    date: '2026-12-08',
    title: 'Kamp Sohbeti Hedefleri',
    items: ['Kamp menüsünde yalnız kampta sohbet edilebilen NPC’ler görünür. Köprü de aynı hedefleri doğrular.']
  },
  {
    version: '5.35',
    date: '2026-12-08',
    title: 'Açılış ve Kamp Krokileri',
    items: ['Oturum, kayıtlı sahnenin krokisi hazır olduğunda açılır. Kamp ilk hamleden önce krokisiyle birlikte görünür.']
  },
  {
    version: '5.34',
    date: '2026-12-08',
    title: 'Saha Krokisi Durumu',
    items: ['Krokisiz sahneler “Bu sahnede kroki yok” olarak gösterilir. Zemin görseli hazırlanırken mevcut kroki kullanılabilir.']
  },
  {
    version: '5.33',
    date: '2026-12-08',
    title: 'Kamp Menüsü',
    items: ['Kamp adı ve tehlike sayaçlarının durduğu bilgisi Kamp menüsünün yanında, etkinlik seçme yönergesi menünün içinde görünür.']
  },
  {
    version: '5.32',
    date: '2026-12-08',
    title: 'Kaçışa Nöbetçi Müdahalesi',
    items: ['Nöbetçi kaçış girişimini gördüğünde oyuncuları beklemeden müdahale eder. Sonucu GM belirler ve başarılı kaçışın haberi ekibe ulaştığında dosya güncellenir.']
  },
  {
    version: '5.31',
    date: '2026-12-08',
    title: 'Nöbetçiden Kaçış Haberi',
    items: ['Nöbetçi kaçışı fark ederse siz sormadan haber verebilir. Haber ekibe ulaştığında tutsak dosyası güncellenir.']
  },
  {
    version: '5.30',
    date: '2026-12-08',
    title: 'Kaçışın Fark Edilmesi',
    items: ['Tutsak dosyası son bilinen durumu gösterir. Oyuncular kaçışı sahnede fark ettiğinde dosya güncellenir.']
  },
  {
    version: '5.29',
    date: '2026-12-08',
    title: 'Sahne Dışındaki Tutsaklar',
    items: ['Köprü, sahne dışındaki tutsakların son durumunu oyuncular onları anmasa da GM’e hatırlatır.']
  },
  {
    version: '5.28',
    date: '2026-12-08',
    title: 'Tutsaklık ve NPC Dosyaları',
    items: ['NPC kartları tutsaklığı, gözlenen işbirliğini ve güveni ayrı gösterir. Eski saha notları dosyanın geçmiş bölümüne taşındı.']
  },
  {
    version: '5.27',
    date: '2026-12-08',
    title: 'Dost NPC Envanteri',
    items: ['Dost NPC’lerin eşyaları taktik incelemede görünür. Atılan her bomba stoktan düşer ve stoku biten NPC bomba atamaz.']
  },
  {
    version: '5.26',
    date: '2026-12-07',
    title: 'Dost NPC İnisiyatifi',
    items: ['Çatışmaya katılan dost NPC’ler inisiyatif atar ve SIRA sekmesinde NPC etiketiyle görünür.']
  },
  {
    version: '5.25',
    date: '2026-12-07',
    title: 'Sahne Metni ve Bildirimler',
    items: ['Hareket bildirimleri ve zar sonuçları sahne metninin altında görünür. Dar alanda bildirimlere sahne panelini kaydırarak ulaşılabilir.']
  },
  {
    version: '5.24',
    date: '2026-12-07',
    title: 'Önce Saha Krokisi',
    items: ['Kroki ve sahne görseli birlikte istendiğinde, yapay zekâ önce krokiyi çizer. Sahne görseli ardından hazırlanır.']
  },
  {
    version: '5.23',
    date: '2026-12-07',
    title: 'Çatışmada Farklı Yaklaşımlar',
    items: ['Kontrollü Bastırma, bir takım arkadaşının sonraki riskli geçişine destek açar.', 'Savunma yöntemine göre Çeviklik, Kontrol veya Dayanıklılık kullanılır. Karne ateş, savunma ve diğer zarlardaki Çeviklik payını gösterir.']
  },
  {
    version: '5.22',
    date: '2026-12-07',
    title: 'İstihbarat ve Sosyal Sızma',
    items: ['Görüşme veya sızmayla aranan bilgiye ulaşmak başlı başına görev başarısı sayılabilir.', 'Çatışma kararı öncesinde ekibin fark edebileceği riskler ve geri çekilme imkânı gösterilir.']
  },
  {
    version: '5.21',
    date: '2026-12-07',
    title: 'Canlı NPC Bağlantısını Sürdürme',
    items: ['Köprü, kısa kesintilerde kaydedilmiş oturumdan aynı sesli görüşmeyi sürdürmeyi dener. Oyun, yeniden bağlanırken bas-konuşu bekletir ve dökümü korur.']
  },
  {
    version: '5.20',
    date: '2026-12-07',
    title: 'Kampanya Başında Profil Denetimi',
    items: ['Neon Tur 0’da kilitlenen karakter profillerini inceler. Düzeltme istediği alanı ve nedenini oyuncuya gösterir. Operasyon bütün profiller onaylanınca açılır.']
  },
  {
    version: '5.19',
    date: '2026-12-07',
    title: 'Atölye 07',
    items: ['Bakım sokağı, kepenk, kamyonet ve paletlerle kurulabilen yeni 3B çevre kiti.', 'Sahneye yüzey dokuları, çevre gölgeleri ve giriş aydınlatması eklendi. Karakter silüetleri ve etiket ölçeği güncellendi.']
  },
  {
    version: '5.18',
    date: '2026-12-07',
    title: 'Canlı 3B Atölye',
    items: ['Çok katlı sahnede zemin, duvar, merdiven ve animasyonlu karakter geometrisi canlı çizilir.', 'Karakteri örten duvarlar şeffaflaşır. Aynı kamera WASD, merdiven ve çatışma karelerini hizalar.']
  },
  {
    version: '5.17',
    date: '2026-12-07',
    title: 'Atölye Görselleri ve WASD',
    items: ['Atölyede animasyonlu karakterler ve yeniden kullanılabilir sahne parçaları.', 'Keşifte WASD kamera yönlerinde çalışır. Yürüyüş tuşa basıldığında başlar, köprü konumu doğrular.']
  },
  {
    version: '5.16',
    date: '2026-12-07',
    title: 'Krokide Karakter Modelleri',
    items: ['Çok katlı krokide karakterler stilize 3B modellerle görünür. Hareket yönüne döner, yürür, merdivende adım atar ve siper aldığında çömelir.']
  },
  {
    version: '5.15',
    date: '2026-12-07',
    title: 'Zemin, Çatı ve Merdiven',
    items: ['Çok katlı krokide zemini ve çatıyı ayrı gör. Keşifte merdiveni kullan, çatışmada merdivenden geçen çatı rotasını seçip onayla.']
  },
  {
    version: '5.14',
    date: '2026-12-07',
    title: 'Modüler Harita ve Klavyeyle Hareket',
    items: ['Üstten haritalar ortak zemin, duvar, kapı, siper ve ray parçalarıyla kurulabilir.', 'Keşifte WASD ile yürü. Çatışmada erişilebilir kareyi tıkla, rotayı incele ve Enter ile onayla.']
  },
  {
    version: '5.13',
    date: '2026-12-07',
    title: 'Eğik Taktik Masa',
    items: ['Tren krokisi, daha geniş bir zeminde birbirine hizalanan rayları, yapıları ve dere yatağını gösterir. Kompakt jetonlar ve alt bilgi şeridi, hareket alanını açık tutar.']
  },
  {
    version: '5.12',
    date: '2026-12-07',
    title: 'Hazır Parçalarla 2.5D Tren Krokisi',
    items: ['Köprü, vagon, kule ve siperler canlı krokide birleşir; köprü üstü ile kuru dere ayrı okunur. Hareket ve menzil kuralları değişmez.']
  },
  {
    version: '5.11',
    date: '2026-12-07',
    title: 'Bölüm 4: Harita Masasından Devam',
    items: ['Neon, intronun bıraktığı ilk kararı masaya taşır. Ekibin seçtiği hedef ve başarı ölçütü sonraki sahnenin hazırlığına aktarılır.']
  },
  {
    version: '5.10',
    date: '2026-12-07',
    title: 'Tehlike Sayaçlarının Sonucu',
    items: ['Riskli görevlerde tehlike sayaçlarının sonucu önceden anlaşılır ve dolduğunda sahnede karşılık bulur. Zar zorlukları değişmez.']
  },
  {
    version: '5.9',
    date: '2026-12-07',
    title: 'Gözetmen Alpha’nın Zırhı',
    items: ['Alpha’ya verilen hasarın vuruş bölgesi belirtilir. Eksik kayıtta zırh sessizce atlanmaz; Alpha’yı oyalamak veya geride bırakmak hâlâ mümkün.']
  },
  {
    version: '5.8',
    date: '2026-12-07',
    title: 'Kritik 1’e Anlatıda Yer Açıldı',
    items: [
      'Zar kartı yapılan hamleyi kısaca tarif eder.',
      'Doğal 1’in sahnedeki sonucu, kurtarıştan önce ayrı bir anlatı anı ve sesli anlatımda kısa bir durak alır. Zar ve hasar kuralları değişmez.'
    ]
  },
  {
    version: '5.7',
    date: '2026-12-07',
    title: 'Gözetmen Alpha ile İlk Karşılaşma',
    items: ['Gözetmen Alpha’nın eski modelden farkı ilk karşılaşmada anlatı ya da diyalogla ortaya çıkar.']
  },
  {
    version: '5.6',
    date: '2026-12-07',
    title: 'Yeni Düşmanlar',
    items: [
      'Asayiş Tazısı, keşif sırasında krokide bırakılan izleri takip eder.',
      'Gözetmen Alpha, kendi portresi ve zırh davranışıyla çatışmaya katılabilir.'
    ]
  },
  {
    version: '5.5',
    date: '2026-12-07',
    title: 'Sahne Devamlılığı',
    items: ['GM, sahneyi ilgilendiren açık sözleri, kararları ve son anlatıyı tur paketinde görür.']
  },
  {
    version: '5.4',
    date: '2026-12-07',
    title: 'Bölüm 4 Intro Brifingi',
    items: ['Sinematikteki hedef ve bağlantı sorusu, Bölüm 4’ün ilk turunda GM’e de ulaşır.']
  },
  {
    version: '5.3',
    date: '2026-12-07',
    title: 'Bölüm 4 Açılışı',
    items: [
      'Bölüm 3 kapanışından sonra host introyla devam ettiğinde Bölüm 4 sinematiği tüm bağlı oyuncularda açılır.',
      'Açılış Tur 44’ün kazanımlarını, Solberg’in duyurusunu ve ekibin ilk kararını gösterir.'
    ]
  },
  {
    version: '5.2',
    date: '2026-12-07',
    title: 'Baş Düşman & Yaşayan Siyasi Dünya',
    items: [
      'Önemli karşıtların bağımsız hedefleri, tutarlı kimlikleri, siyasi kararları ve dünyadaki etkileri GM hazırlığına bağlandı.',
      'Baş düşman yalnızca tehdit anonslarıyla değil, oyuncuların seçimlerinin kalıcı sonuçlarıyla hissedilecek; önceden belirlenmiş bir final yok.'
    ]
  },
  {
    version: '5.1',
    date: '2026-12-07',
    title: 'Kampanya Omurgası & Oyuncu İnisiyatifi',
    items: [
      'Bölgesel özgürlük ve daha geniş mücadele arasındaki hedefler oyuncu kararlarıyla şekillenir; önceki başarılar ve bedeller kalıcı dünyaya bağlanır.',
      'GM tempo hatırlatmaları artık yeni kriz dayatmıyor; karakter ilişkileri, planlama, keşif ve sakin sahneler de anlamlı ilerleme.',
      'Mevcut kampanya ve oyun kayıtları korunuyor; değişiklik GM protokolü ve anlatı yardımlarıyla sınırlı.'
    ]
  },
  {
    version: '5.0',
    date: '2026-12-07',
    title: 'Önce Anlatıcı, Sonra Canlı Konuşma & Geniş Kroki',
    items: [
      'Anlatıcı konuşurken ya da yeni turun sesi hazırlanırken canlı NPC konuşması üstüne binmiyor: önce anlatım tamamlanıyor, ardından canlı konuşma açılıyor.',
      'Host anlatım sürerken “Anlatım bitince başlat” ile canlı konuşmayı sıraya alabilir; anlatıcı bittiği anda konuşma kendiliğinden başlar.',
      'Çatışmada inisiyatif sırası sağ panelde otomatik açılan “⚡ SIRA” sekmesine taşındı (çatışma bitince önceki sekmeye döner); zar aşamasında zar kartı sağ alttaki kilitli hamle kutusunun yerine geçer, kroki tam genişlikte ve çok daha yüksek görünür.'
    ]
  },
  {
    version: '4.99',
    date: '2026-12-07',
    title: 'Canlı NPC Diyaloğu',
    items: [
      'Canlı NPC’nin konuşma talimatları artık oyuncunun açtığı yeni konuyu, önceki sözleri ve açık teklifleri takip etmesini istiyor.',
      'Sahne kartında NPC’nin mizacı, neye yumuşadığı ve neye kızdığı belirtilebiliyor.'
    ]
  },
  {
    version: '4.98',
    date: '2026-12-07',
    title: 'NPC Rolü ve Durumu',
    items: [
      'Sahnedeki NPC’nin rolü ve esirlik gibi güncel durumları artık zar sonucunda da GM’e ulaşıyor. Replik yazarken GM bu bilgileri NPC’nin güveniyle birlikte görüyor.'
    ]
  },
  {
    version: '4.97',
    date: '2026-12-07',
    title: 'Bin ve Hazır Ol',
    items: [
      'Minibüse bindikten sonra yazı kutusu boşken de Hazır diyebilirsin. Yazdığın bir hamle varsa o gönderilir.'
    ]
  },
  {
    version: '4.96',
    date: '2026-12-07',
    title: 'Karakter Profilinde Cinsiyet',
    items: [
      "Karakter oluştururken veya oyun içindeki Profil ekranında Kadın, Erkek ya da Belirtmeyeyim seçebilirsin. Seçimin kaydedilen profille birlikte saklanır.",
      "GM, karakterine hitap ederken ve sahne görsellerini tarif ederken bu seçimi kullanır. Belirtmeyeyim seçiliyse nötr hitap kullanır."
    ]
  },
  {
    version: '4.95',
    date: '2026-12-07',
    title: 'Konuşan Tek Yerde',
    items: [
      "Sesli okuma sırasında konuşan NPC artık iki kez görünmüyor: alttaki metin kutusu açıkken başlıktaki \"konuşuyor\" şeridi gizleniyor, sahne adı da örtülmüyor. Metin kutusunu küçültürsen ya da eski bir tura bakarken ses çalarsa şerit yine çıkıyor."
    ]
  },
  {
    version: '4.94',
    date: '2026-12-07',
    title: 'Tim Paneli Sıkılaştı',
    items: [
      "Sol üstteki TİM DURUMU paneliyle altındaki KARAKTER & TEÇHİZAT paneli arasındaki boşluk kapandı; küçük ekranlarda listeye biraz daha kart sığıyor."
    ]
  },
  {
    version: '4.93',
    date: '2026-12-07',
    title: 'NPC Sesi Cinsiyetine Uyuyor',
    items: [
      "Kadın NPC'ler artık erkek sesle konuşmuyor: köprü sesi NPC'nin dosyasındaki bilgiye (\"kadın ses\" gibi tanımlar), adına ya da GM'in yazdığı cinsiyete göre seçiyor. Önceden yanlış sesle kaydedilmiş NPC'ler bir sonraki repliklerinde doğru sese geçiyor.",
      "Ses değişirken başka bir NPC'nin sesi verilmiyor; herkes kendi sesini koruyor. GM'in özellikle seçtiği ses olduğu gibi kalıyor."
    ]
  },
  {
    version: '4.92',
    date: '2026-12-07',
    title: 'Bölüm Sonu Sesi Bekliyor',
    items: [
      "Bölüm sonu jeneriği artık kapanış sahnesinin sesli okunmasıyla birlikte ilerliyor: altyazıda hep o an okunan satır duruyor, özet ve Operasyon Karnesi ses bitmeden gelmiyor.",
      "Ses birkaç saniye geç gelirse jenerik ilk satırda onu bekliyor (en çok 15 sn); seslendirme kapalıysa eskisi gibi kendi hızında akıyor. Ekrana tıklamak ya da ⏭ Atla her zaman çalışıyor."
    ]
  },
  {
    version: '4.91',
    date: '2026-12-07',
    title: 'Unutulan NPC Kalmasın',
    items: [
      "DOSYA sekmesinde her NPC'nin altında son görüldüğü tur ve yer yazıyor (\"📍 Son görülme: Tur 15 · İstasyon 9\"); uzun süredir görünmeyenler sarıyla işaretli. NPC dosyasını açınca da görünür.",
      "Bir süredir ortalıkta olmayan dost NPC'yi GM unutmaz: köprü hatırlatır, GM ya onu sahneye alır ya da nerede olduğunu dosyasına yazar.",
      "NPC'nin gizli kartı farklı bir kimlikle kaydedildiyse köprü adından tanıyıp bağlar; NPC'ler kendi huyuyla konuşmaya devam eder."
    ]
  },
  {
    version: '4.90',
    date: '2026-12-07',
    title: 'Kroki Başlığı ve Nesne Kartı Düzeni',
    items: [
      'Kroki ortadayken başlık iki düzgün satır: üstte kroki adı, Sis/Gizlilik/Kalan rozetleri ve düğmeler; altta renk açıklaması ve sayaçlar. Rozetler artık renk açıklamasının üstüne binmiyor.',
      'Krokide bir nesneye ya da jetona tıklayınca açılan kart, yer varsa krokinin yanındaki boş şeride oturur ve krokiyi kapatmaz; içi kaydırma çubuğuyla kesilmez.'
    ]
  },
  {
    version: '4.89',
    date: '2026-12-07',
    title: 'Müttefikler Çatışmada Elini Taşın Altına Koyar',
    items: [
      'Yanınızda savaşan müttefik NPC artık yalnız emir verip arkada beklemez: GM her raunt ona somut bir iş yaptırır (bastırma ateşi, düşmana hasar, bir görevi üstlenmek). Ondan bir şey isterseniz ya yapar ya da nedenini görürsünüz.'
    ]
  },
  {
    version: '4.88',
    date: '2026-12-06',
    title: 'Zar Açıklamaları ve Tur Sayacı',
    items: [
      'Zar kartında “Kritik kontrol” yerine yine neye zar attığın yazar: GM açıklamayı yanlış alana yazsa da köprü onu yerine koyar.',
      'Zarlar çözülünce tur sayacı her zaman ilerler; “📡 GM’e iletildi” sesi takılan turda da yeniden çalar.',
      'Oturum karnesi artık yalnız o geceyi sayar; zar dengesi oturumun bütün zarlarını kapsar.'
    ]
  },
  {
    version: '4.87',
    date: '2026-12-06',
    title: 'Görsel Ajanı İçin Klasör Yolu',
    items: [
      'GM’in oturum başında verdiği Görsel Ajanı satırı artık proje klasörünün tam yolunu da içerir. Başka bir hesapta yeni açılan bir asistan da işe tek satırla başlayabilir.'
    ]
  },
  {
    version: '4.86',
    date: '2026-12-06',
    title: 'Sürekli Açık Görsel Ajanı',
    items: [
      'Görselleri artık sürekli açık bir asistan da üretebilir (ör. dot). Oyun sırasında kuyruğa dakikada bir, oyun dışında yarım saatte bir bakar; hazırlık görselleri böylece oturumdan önce hazır olur.',
      'GM oturum başında Host’a Görsel Ajanına yazacağı cümleyi verir, oturum sonunda da “oyun bitti” demeyi hatırlatır.'
    ]
  },
  {
    version: '4.85',
    date: '2026-12-06',
    title: 'Canlı Konuşmada Anahtar Koruması',
    items: [
      'Canlı NPC konuşması ve biyografi düzeltme, Host’un korumaya aldığı API anahtarını hiç kullanmaz. Seslendirme bu anahtarı yine yedek olarak kullanabilir.'
    ]
  },
  {
    version: '4.84',
    date: '2026-12-06',
    title: 'Kampta NPC Eşliği',
    items: [
      'GM’in izin verdiği HQ hedefleri için canlı NPC’den eşlik isteyebilirsin.',
      'NPC kabul ederse Birlikte yürü seçeneği açılır. Köprü rotayı denetler ve sohbet yürüyüşten sonra devam eder.'
    ]
  },
  {
    version: '4.83',
    date: '2026-12-06',
    title: 'Canlı NPC Sahne Sınırları',
    items: [
      'Uzun canlı görüşmelerde rol ve sahne kartı bir yanıt tamamlandığında yenilenir.',
      'NPC, yer değiştirme teklifine karakter içinde cevap verir. Hareket ve sahne geçişini GM yönetir.'
    ]
  },
  {
    version: '4.82',
    date: '2026-12-06',
    title: 'Kamp Sohbetleri',
    items: [
      'Neon aynı anda iki NPC sohbeti teklif edebilir. Sohbete katılan ilk oyuncu konuşmayı açar.',
      'Her sohbetin sesi ve altyazısı katılımcılarına gider. Oyuncular sohbetten ayrılıp diğerine katılabilir.'
    ]
  },
  {
    version: '4.81',
    date: '2026-12-06',
    title: 'Masada Canlı NPC Konuşması',
    items: [
      'GM canlı konuşma teklif ettiğinde Host sahneyi başlatabilir. Oyuncular V tuşunu veya bas-konuş düğmesini basılı tutarak NPC’ye seslenir.',
      'NPC’nin sesi ve konuşmanın altyazıları bütün masaya gider. Sahne sonunda döküm bir sonraki tur paketiyle GM’e iletilir.'
    ]
  },
  {
    version: '4.80',
    date: '2026-12-06',
    title: 'Canlı NPC Denemesi',
    items: [
      '🎙️ Deneme: Host, köprünün /live-npc sayfasından mikrofonla tek bir NPC’yle gerçek zamanlı konuşabilir (Gemini 4 Live). NPC yalnızca sahne kartında yazanları bilir. Konuşmanın sonucunu anlatmaz; döküm GM’e kalır.',
      'Kulaklık takman önerilir; yoksa NPC kendi sesini duyup sözünü kesebilir. Oyunculara henüz açık değil.'
    ]
  },
  {
    version: '4.79',
    date: '2026-12-05',
    title: 'Bölüm 3 Açılışı',
    items: [
      'Bölüm 3 ilk kez açılırken, toplanma lobisinden sonra her oyuncu üç karakter ilkesi yazar. Herkes kaydedince ortak intro başlar.',
      'İlke ekranında karakterinin mizacını, Direnişe katılma amacını ve geçmişini görebilirsin.',
      'İlkeler profilde saklanır ve GM paketine otomatik eklenir. Sonraki oturumlarda ilke ekranı tekrar açılmaz.'
    ]
  },
  {
    version: '4.78',
    date: '2026-12-05',
    title: 'Karakter İlkesi ve İrade',
    items: [
      '🧠 İrade zar bonusu olarak harcanmaz. Ağır taviz 1, sarsıcı bir kayıp veya ihanet 2 İrade götürür. Anlamlı bir sahnede görev başına en fazla 1 İrade kazanabilirsin.',
      '✏️ Karakter profiline kendi ilkeni yazabilirsin. Dinlenme ve karşılıklı ikili sahneler stresi azaltır. Kıl payı ıskalamalar hafif bedelle çözülür.'
    ]
  },
  {
    version: '4.77',
    date: '2026-12-05',
    title: 'Görsel Ajanı Bağlı Değil Uyarısı',
    items: [
      '🖼️ GM bir görsel istedi ama yaklaşık 3 dakika hiçbir Görsel Ajanı almadıysa Host’un ekranında uyarı çıkıyor: “Görsel Ajanı bağlı değil · Codex’te yeni bir sohbet aç”. Talimat tek tıkla kopyalanıyor; Codex işi alınca uyarı kendiliğinden kalkıyor.'
    ]
  },
  {
    version: '4.76',
    date: '2026-12-05',
    title: 'Masanın Sabit Kuralı',
    items: [
      '🔒 Masanın sabit kuralı: romantizm yalnızca erkek–kadın ya da kadın–kadın arasında; erkek–erkek arasında hiç yok (NPC’ler dahil). Ayar değil, her zaman geçerli. GM her tur hatırlatılıyor; erkekler arasındaki bağ yoldaşlık ve güven olarak yazılıyor, kamptaki ikili sahne de öyle oynanıyor.'
    ]
  },
  {
    version: '4.75',
    date: '2026-12-05',
    title: 'Görsel Ajanına Hazır Komut',
    items: [
      '🗺️ Görsel Ajanı bir battlemap işi aldığında nesnelerin konumunu nasıl bildireceğini işin içinde hazır komutla görüyor. Uzun süredir açık bir ajan bile yeni hizalama adımını kaçırmıyor; Host’un ajana ayrıca bir şey söylemesine gerek yok.'
    ]
  },
  {
    version: '4.74',
    date: '2026-12-05',
    title: 'Dünya Haritasında Gerçek Yerler',
    items: [
      '🌍 Dünya haritasındaki sektörler artık gerçek yerlerinde: Sektör 04 İstanbul’un kuzeybatı sanayi çeperinde, Merkez Kule Berlin’de. Sektör kartında 📍 ile yer adı yazıyor.',
      '🛰️ GM yeni bir sektör açarken gerçek enlem/boylamını yazıyor, harita onu görselde doğru noktaya koyuyor; Kırsal Etiyopya’ya, liman çölün ortasına düşmüyor.'
    ]
  },
  {
    version: '4.73',
    date: '2026-12-05',
    title: 'Harita ile Görsel Aynı Yerde',
    items: [
      '🗺️ Yeni bir battlemap geldiğinde konteyner, rampa ve siperler artık görseldeki yerlerine oturuyor. Görsel Ajanı nesnelerin nerede durduğunu bildiriyor, köprü krokiyi hizalıyor. Siperin arkasındaki jeton da siperle birlikte geliyor; duvarın içinde kalan kimse olmuyor.',
      '🎨 GM bir kroki kurup arka plan seçmeyi unutursa köprü krokideki yerleşime göre bir battlemap kendisi ısmarlıyor.',
      '🏷️ Jetonların ad etiketleri artık her şeyin üstünde: kalabalıkta komşu jeton adını örtmüyor. Etiket jetonla birlikte kayıyor; gizli etiketler üstüne gelince ya da takım kartına dokununca açılıyor.'
    ]
  },
  {
    version: '4.72',
    date: '2026-12-05',
    title: 'Kamp',
    items: [
      '⛺ Güvenli bir yere ulaşınca GM kamp kurabiliyor. Kampta tehlike sayaçları duruyor, kimse arkasından saat işlemiyor.',
      '🔥 Kampta her tur yazı kutusunun üstündeki ⛺ Kamp listesinden bir etkinlik seçiyorsun: 😴 Dinlen (−2 stres, +1 irade), 🗣️ bir NPC ile Sohbet (iyi geçerse güveni artar), 🔧 Tamir, 🎯 Antrenman (o statla atacağın sonraki zara +1) ya da 🤝 bir takım arkadaşınla İkili sahne (ikiniz de birbirinizi seçerseniz ikinize +1 irade, −1 stres).',
      '🚐 Kamp, kalkış noktasıyla toplanıyor: herkes binince yola çıkılıyor.'
    ]
  },
  {
    version: '4.71',
    date: '2026-12-05',
    title: 'Kalkış Noktası',
    items: [
      '🚐 Ekip bir yere gidecekse GM bir kalkış noktası açıyor (minibüs, tünel, çıkış). Yazı kutusunun üstünde bant çıkıyor: “🚐 Bin” dediğinde sayılıyorsun, kimin beklendiği yazıyor. Herkes binince GM yola çıkarıyor; kimse avluda unutulmuyor.',
      '👑 Host bekletmek istemezse “Herkesi bindir” diyebiliyor. GM herkes binmeden sahneyi atlarsa köprü onu uyarıyor (pusu gibi zorunlu geçişler hariç).',
      '⏩ Zaman ya da yer atlanınca herkesin ekranında birkaç saniyelik bir geçiş kartı: “⏩ 20 dakika sonra — Kuzey Viyadüğü”.'
    ]
  },
  {
    version: '4.70',
    date: '2026-12-05',
    title: 'Masanın Kuralları',
    items: [
      '🧭 Host, kayıt penceresinden masanın sınırlarını belirliyor: romantizm açık, kapalı kapı (varsayılan) ya da hiç yok; ayrıca masanın kesin sınırları (ör. “çocuğa şiddet yok”). GM her tur görüyor, değişince hemen haberi oluyor.',
      '👁️ NPC dosyasında artık “İlk İzlenim” var: onu ilk gördüğünüzde ne düşündüğünüz sabit kalıyor, notlar tanıdıkça değişiyor. “İlk gün böyle sanmıştık” anları için.'
    ]
  },
  {
    version: '4.69',
    date: '2026-12-05',
    title: 'Odadakiler',
    items: [
      '👥 GM artık sahnede kimlerin durduğunu unutmuyor: bir NPC birkaç tur susunca sahneden silinmiyor; bakıyor, tepki veriyor, araya giriyor.',
      '🎭 Önemli NPC’lerin sabit bir karakter kartı var: mizacı, konuşma biçimi, istediği, korktuğu, onu yumuşatan ve kızdıran şeyler, kimlerle bağı olduğu. Bir NPC’ye yaklaştığında yanındaki abisi ya da patronu da tepki veriyor.',
      '🧵 Bir NPC ile kurduğun bağ beş hamle boyunca hiçbir yere varmadıysa GM’e hatırlatma gidiyor: ya ilerliyor ya da NPC net bir cevap veriyor; “sonra konuşuruz” döngüsü yok. Yakınlık sahneleri kapalı kapı ardında kalıyor.'
    ]
  },
  {
    version: '4.68',
    date: '2026-12-05',
    title: 'İradenin Yüzü',
    items: [
      '🧠 İraden düşünce artık yalnız sayı değişmiyor: SARSILMIŞ ya da ÇÖKÜŞ kademesindeki karakter her tur anlatıda bir anla görünüyor (titreyen eller, öfke, donma, dolan gözler), mizacına göre.',
      '🤫 Kademen düştüğü an GM sana yalnız senin göreceğin kısa bir İÇ SES fısıltısı yazıyor.',
      '🖼️ Portrede iradenin izi: TEREDDÜT amber çerçeve, SARSILMIŞ kırmızı çerçeve ve soluk renk (ara ara titrer), ÇÖKÜŞ gri ve kırmızı nabız. Takım arkadaşının hâlini de portresinden görüyorsun.'
    ]
  },
  {
    version: '4.67',
    date: '2026-12-05',
    title: 'Yüzler ve Mekânlar',
    items: [
      '🖼️ En az iki kez konuşan ama portresi olmayan NPC’nin portresi artık kendiliğinden ısmarlanıyor. 4 Aralık’ta beş NPC defalarca konuşup portresiz kalmıştı.',
      '🏙️ Yeni bir mekâna geçince GM görsel ya da video seçmediyse o mekânın sahne görseli de kendiliğinden geliyor; eski stok videoda kalmıyoruz.',
      '🗂️ Hazırlık Ajanı oturumdan önce gelecek NPC’lerin portrelerini ve sonraki mekânın kroki zeminini hazırlayabiliyor; oyun sırasında görsel kotası dolsa da elde hazır görsel oluyor.'
    ]
  },
  {
    version: '4.66',
    date: '2026-12-05',
    title: 'Görsel Kotası',
    items: [
      '🖼️ Görsel Ajanının kotası dolunca istenen görseller artık kaybolmuyor: kuyrukta bekliyor, kotası dolan ajan aynı işi bir daha denemiyor, başka bir Görsel Ajanı gelince üretiliyor. 4 Aralık’ta kota dolunca beş NPC portresiz kalmıştı.',
      '⛔ Host’un ekranında sağ üstte kalıcı uyarı: hangi ajanın kotası doldu, kaç görsel bekliyor, ne zamana kadar. "📋 Talimatı Kopyala" ile yedek Görsel Ajanına (ör. Codex) söylenecek söz panoya geliyor; yedek ajan işi alınca uyarı kendiliğinden kalkıyor.',
      '🎬 Kota doluyken GM yeni görsel istemiyor ve "özel sahne görseli iste" hatırlatması susuyor; sahne eldeki görsellerle sürüyor.'
    ]
  },
  {
    version: '4.65',
    date: '2026-12-05',
    title: 'Arkanızdayım',
    items: [
      '👥 Destek listesinde yeni "👥 Takım" seçeneği: kimin zar atacağını bilmeden "arkanızdayım" diyebilirsin. GM zar isteyince desteğin yakındaki ilk arkadaşın zarına +2 olarak gider (önce henüz desteği olmayana); akışta kime gittiği yazar.',
      '📏 Destek artık en çok 10 m uzaktaki arkadaşa ulaşıyor. Listede herkesin uzaklığı yazıyor, uzaktakiler seçilemiyor; tur giderken arkadaşın uzaklaştıysa destek düşüyor ve akışta "Destek ulaşmadı" yazıyor. Krokisiz sahnede sınır yok.'
    ]
  },
  {
    version: '4.64',
    date: '2026-12-05',
    title: 'Kesintisiz Anlatıcı Seslendirmesi (Kota & Hız Koruması)',
    items: [
      '🎙️ RPD & RPM Koruması: Köprü TTS motoru artık kısa ara tasvirler ("dedi.", "başını salladı:") için gereksiz ek ses isteği atmıyor, dakikada 8 isteği aşmayacak şekilde yumuşak sıralama yapıyor ve 429 limitinde kısa bekleyip tekrar deniyor.',
      '🔑 Otomatik Yedek Anahtar Devralması: Birincil Gemini TTS anahtarının günlük/dakikalık limiti dolduğunda köprü `.env` içindeki `GEMINI_API_KEY_BACKUP` anahtarına otomatik geçerek seslendirmeyi kesintisiz sürdürüyor.'
    ]
  },
  {
    version: '4.63',
    date: '2026-12-05',
    title: 'Jenerik Düzeltmesi',
    items: [
      '🎬 Bölüm sonu jeneriği artık açık pencerelerin üstünde oynuyor; "⏭ Atla" ve "▶ Devam" sağ üst köşede, köşedeki bildirimler onları örtmüyor. Jenerik bitince Host’ta açık kalan Kayıtlar penceresi kapanıyor, karne öne geliyor.'
    ]
  },
  {
    version: '4.62',
    date: '2026-12-05',
    title: 'Yarım Kalan Hamle',
    items: [
      '📝 Host oturumu bitirdiğinde yazı kutunda kalan hamle artık kaybolmuyor: Hazır demesen bile yeni oturum açılınca yazı kutuna geri geliyor. Host’un Bitir uyarısı da bunu söylüyor.'
    ]
  },
  {
    version: '4.61',
    date: '2026-12-05',
    title: 'Bölüm Sonu',
    items: [
      '🎬 Host oturumu bitirince herkesin ekranında "Bölüm kapanıyor" şeridi çıkıyor. GM kapanışı yazınca herkes için jenerik oynuyor: "BÖLÜM N SONU", kapanış sahnesi altyazı gibi satır satır, "Önceki Bölümde" özeti ve sonunda herkese açılan Operasyon Karnesi. Tıklayınca ilerliyor, "Atla" ya da Esc ile doğrudan karneye geçiliyor.',
      '🗣️ NPC’ler artık kimlikleriyle konuşuyor: aynı kişi "Asayiş Subayı Kael" de olsa "Subay Kael (Esir)" de olsa portresi, kodeks kaydı ve sesi aynı kalıyor. Bir NPC’nin ilk aldığı ses hep onun sesi; "genç kız", "abla", "anne" gibi etiketler kadın sesiyle okunuyor.',
      '🧠 GM’e giden "eski anı" önerileri seyreldi: tur başına en çok bir, en az üç turda bir, çatışmada hiç. Önce o tur hamle yapanların anıları geliyor, iki kez kullanılmayan anı bir daha önerilmiyor.'
    ]
  },
  {
    version: '4.60',
    date: '2026-12-05',
    title: 'Geniş Kroki',
    items: [
      '🗺️ Kroki ortadayken ekranın büyük kısmı artık krokinin: anlatı ve hamle kutusu altta yan yana duruyor, sayaçlar ve renk açıklaması kroki başlığına çıktı. 1920×925 ekranda kroki orta sütunun %44’ünden %73’üne büyüdü.',
      '👥 Sağ panelde yeni BİRLİK sekmesi: krokideki ekip, dostlar ve düşmanlar uzaklıklarıyla listeleniyor. Satıra tıklayınca jeton krokide seçiliyor; sekme yerinde kalıyor.',
      '🚐 Araçtaki ekip krokide tek "🚐 N" rozeti olarak görünüyor; aynı noktadaki jetonlar yelpaze gibi açılıyor, kalabalıkta yalnız senin ve seçtiğinin adı yazıyor (diğerleri üstüne gelince). Arkadaşının üstüne yürürsen yanına duruyorsun.',
      '🪪 Takım kartları sabit boyda: siper, niyet ve eşya tek satırda simge; yazan arkadaşın portresinin köşesinde ✍️ baloncuğu. Karta gelince krokideki jetonu parlıyor.',
      '📡 Herkes hazır olup tur GM’e gidince telsiz sesi ve "📡 GM’e iletildi" parlaması (tur başına bir kez). Gergin sahnede kroki başlığında kalıcı "🚶 Kalan: X m" göstergesi.',
      '🔍 Sahne görselini büyütmek için artık görsele tıklaman yeterli. Kroki modunda yeni fısıltılar FISILTI sekmesinde sayıyla görünüyor.'
    ]
  },
  {
    version: '4.59',
    date: '2026-12-05',
    title: 'Sis, Gece, Nefes',
    items: [
      '🌫️ Sahnelerin artık havası var: sis, karanlık, yağmur, fırtına, duman, kalabalık ve kar zara kendiliğinden işliyor. Sis ateşi zorlaştırır ama gizlenmeyi kolaylaştırır. Sahne başlığında rozet, zar şeridinde etkisi görünüyor; üstüne gelince tüm etkiler yazıyor.',
      '🚶 Gizlilik sahnesinde ya da tehlike sayacı dolarken krokide tur başına en çok 20 m yürüyebiliyorsun; kalan mesafe her adımda yazıyor. Sakin sahnede sınır yok.',
      '⏱️ Tehlike sayacı sonuçlanmadan sahne atlanırsa GM uyarılıyor; 4 Aralık’taki kule penceresi gibi tehlikeler yarıda unutulmasın.',
      '🎲 GM hep aynı statı isterse uyarılıyor; GÜÇ, DAYANIKLILIK ve KONTROL’e yatırım yapan da zar görsün.'
    ]
  },
  {
    version: '4.58',
    date: '2026-12-05',
    title: 'Kıl Payı',
    items: [
      '🎯 Zarı 1–2 farkla ıskalarsan "Kıl Payı" şeridi açılıyor: 🔥 Son Anda Zorla (2 irade + 1 stres, zar başarıya döner) ya da 🍃 Bırak (başarısız ama bedeli hafif). Host, karar vermeyen oyuncu yerine bırakabilir.',
      '💥 Zorluğu 5 ve üstü farkla geçen zar "GÜÇLÜ BAŞARI" sayılıyor ve GM’e ekstra kazanç vermesi söyleniyor.',
      '🎚️ Zorluklar artık dört kademede: Kolay (8–11), Orta (12–14), Zor (15–17), Ölümcül (18–20). Her iş aynı zorlukta hissettirmesin diye GM’e uyarı gidiyor; hedef başarı %60–75.',
      '🩸 Her ıskalamanın bir bedeli olmalı: başarısız zarların çoğu hiçbir şey götürmeden geçerse GM uyarılıyor.'
    ]
  },
  {
    version: '4.57',
    date: '2026-12-05',
    title: 'Çatışma Diş Gösteriyor',
    items: [
      '⚔️ Düşmanların artık isabet başına hasar değeri var: tabanca ve dron 3, tüfek ve Asayiş 4, çifte, komando ve ağır birlikler 5, Gözetmen, plazma ve keskin nişancı 6. Siper ve yelek bu hasarı yine düşürüyor.',
      '🎯 Ayaktaki her düşman her çatışma turunda birini hedef alıyor; açıkta kalan oyuncu ateşi üstüne çeker. Savunma zarını ıskalayan can kaybeder.',
      '👥 Çatışmalar masadaki oyuncu sayısına göre kuruluyor: kalabalık ekip daha çok ya da daha güçlü düşmanla karşılaşır, ikinci dalga gelebilir.',
      '🤝 Destek artık Avantaj vermiyor: desteklenen arkadaşın bu turdaki ilk zarına +2 ekliyor (her ek destekçi +1, en çok +3). Çatışmada ya da tehlike sayacı dolarken destek veren dikkatini böldüğü için +1 stres alıyor. Zar şeridinde 🤝 rozeti desteği gösteriyor.'
    ]
  },
  {
    version: '4.56',
    date: '2026-12-05',
    title: 'Kaybolmayan Kayıt',
    items: [
      '💾 Durum dosyası bir anlığına kilitli olduğunda (Windows) köprü kaydı birkaç kez yeniden deniyor. 4 Aralık gecesi iki oyuncu eşitlemesi ve bir keşif hareketi bu yüzden kaybolmuştu.',
      '🖼️ "TARIK", "TARİK" ve "Tarik" aynı kişi sayılıyor; noktasız ı farkı yüzünden portre yedeği bulunamıyordu.'
    ]
  },
  {
    version: '4.55',
    date: '2026-12-05',
    title: 'Oyun Gecesi Düzeltmeleri',
    items: [
      '🏁 "Bitir"den sonra kapanış sahnesi yeni bir tur gibi görünmüyor: tur numarası ilerlemiyor, "sıra sende" sesi çalmıyor, yazı kutusu "Bölüm kapandı" diyor. Host yeni oturumu başlatınca masa yeniden açılıyor.',
      '📝 Bitir anında yazdığın ya da Hazır verdiğin hamle kaybolmuyor: sonraki oturumun ilk turunda yazı kutuna geri geliyor. Host Bitir’e basarken hâlâ yazan oyuncular uyarıda adıyla görünüyor.',
      '🤝 "Kime ver" menüsü slotu dolu arkadaşı gri ve gerekçesiyle ("Ana Silah slotu dolu") gösteriyor; yanında "Ortak kasaya koy" seçeneği var.',
      '🧠 Kendini Zorla iradeni bir kademe düşürünce akışta görünüyor ve GM bunu karakterin hâline yansıtıyor (titreyen eller, dolan gözler).',
      '🗺️ Dünya haritası artık kırpılmıyor ve sektörler gerçek yerlerinde: Anadolu & Karadeniz Kırsalı Etiyopya’da değil, Karadeniz kıyısında. Yan yana sektörlerin etiketleri üst üste binmiyor.',
      '🧭 Yeni kroki görselleri krokiyle aynı oranda (3:2) üretiliyor ve kırpılmadan oturuyor; işaretli masa görseldeki masanın üstünde duruyor.',
      '🖼️ GM var olmayan bir portre yazarsa kırık resim yerine konuşmacının bilinen portresi çıkıyor.',
      '🎬 Oyun ortasında GM’e "bölüm özeti" taslağı gitmiyor; bu taslak sahneyi aniden kapatıp atlamaya itiyordu.'
    ]
  },
  {
    version: '4.54',
    date: '2026-12-04',
    title: 'Lobide Sessiz Anlatıcı',
    items: [
      '🔇 Oturum Toplanma Lobisi açıkken ve lobi ekranında önceki turun anlatıcı sesi artık otomatik çalmıyor.'
    ]
  },
  {
    version: '4.53',
    date: '2026-12-04',
    title: 'Oturum Toplanma Lobisi',
    items: [
      '📡 Kayıtlı bir oturuma "Kaldığın Yerden Devam Et" dendiğinde artık masa direkt oyuna atlamıyor: Host ve bağlanan oyuncular önce Oturum Toplanma Lobisi\'nde buluşuyor.',
      '🟢 Lobideki ekip listesi artık kayıtlı herkesi "HAZIR" göstermiyor — gerçekten bağlananlar "BAĞLANDI", hazır butonuna basanlar "HAZIR ✓", henüz gelmeyenler ise "⏳ BAĞLANMADI" görünür.',
      '🎭 Yeni tarayıcıdan/cihazdan dönen oyuncular çevrimdışı karakterlerinin yanındaki "Bu Benim" butonuyla karakterini tek tıkla devralabilir; Host farklı adresten açtığında da kendi karakterini otomatik devralır (çift karakter oluşmaz).',
      '🎬 Herkes hazır dediğinde Host "Özet İntroyu Başlat & Oyuna Devam Et" butonuyla Bölüm 2 özet videosunu tüm masada aynı anda başlatıp oyuna geçer.'
    ]
  },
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
  ...CHANGELOG_ARCHIVE
];

export const CURRENT_VERSION = CHANGELOG[0].version;
