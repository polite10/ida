# İDA laboratuvarı: kullanım kılavuzu (operatör)

> Not (2026-12-01): bu belge eskidi (yedi panel ve "tekrar yok" diyor). Güncel kılavuz: [IDA-Windows-Kullanim-Kilavuzu.pdf](IDA-Windows-Kullanim-Kilavuzu.pdf), özeti: [IDA-Windows-Kilavuz-Ozeti.pdf](IDA-Windows-Kilavuz-Ozeti.pdf).

Canlı gösterim üç parçadır: simülatör `ida_sim` (fizik, sensörler, sonar; HIL'de karta bağlı), tarayıcıdaki web panelleri ve Godot'daki 3B pencere. `tools/canli.sh` (macOS) ve `tools/canli.ps1` (Windows) üçünü tek komutla başlatır ve Ctrl-C ile hepsini kapatır. Bu kılavuz yalnız kodda ve belgelerde var olanı anlatır; bu oturumda denenmeyenler sonunda "Doğrulanmayanlar"da toplandı.

## 1. Bir kez yapılacaklar (ön koşullar)

Komutlar depo kökünden verilir. Betik eksik bir parçayı ve onu üreten komutu söyleyip çıkar; kendiliğinden derlemez. Windows'ta araç kurulumundan çalıştırmaya sıralı anlatım: [README, "Windows'ta çalıştırma"](../../README.md#windowsta-çalıştırma).

| Parça | Komut | Not |
|---|---|---|
| Sim (`ida_sim`) | `cmake --preset host-release && cmake --build --preset host-release --target ida_sim` | CMake 3.25+, Ninja, Python 3.9+ ve vcpkg gerekir; `VCPKG_ROOT` vcpkg'nin köküne işaret etmelidir. Verilmezse sim dizinleri sessizce atlanır ve `ida_sim` derlenmez (yapılandırma çıktısında `atlandı` geçer). macOS'ta Xcode SDK'sı gerekebilir (`CMAKE_OSX_SYSROOT`/`SDKROOT`); ayrıntı [README](../../README.md) "Derleme" |
| Web panelleri | `(cd web && npm ci && npm run derle)` | Node 22.4+; çıktı `web/dist` |
| Godot 4.7.2 | macOS: `GODOT` ortam değişkeni ya da `${IDA_CACHE:-$HOME/.cache/ida}/godot/4.7.2/app/Godot.app` | Windows: `GODOT` ya da `%LOCALAPPDATA%\ida\godot\4.7.2\Godot_v4.7.2-stable_win64.exe`; kurulum ayrıntısı [viz/BENIOKU.md](../../viz/BENIOKU.md) |
| 3B eklentisi | `cmake -S . -B build/viz -G Ninja -DIDA_HEDEF=host -DCMAKE_BUILD_TYPE=Release -DIDA_VIZ=ON && cmake --build build/viz --target ida_viz_eklenti` | Godot'nun derlemesi uzun sürer; `viz/proje/bin/` altına eklenti kitaplığı yazılır. Windows'ta "x64 Native Tools" isteminde ([viz/BENIOKU.md](../../viz/BENIOKU.md) "Windows") |
| Kart yazılımı (yalnız HIL) | `cmake --preset fw-release && cmake --build --preset fw-release` ardından `firmware/araclar/yukle.sh fw-release` | `ARM_GCC_BIN` ve STM32CubeProgrammer gerekir; `yukle.sh` fabrika yedeği denetimi yapar (yedeği olmayan makinede `IDA_YEDEK_DENETIMI=0`). Ayrıntı [firmware/BENIOKU.md](../../firmware/BENIOKU.md) |

Kart tek kabloyla, yalnız kartın ST-LINK portundan bağlanır (yükleme, hata ayıklama ve sim bağlantısı aynı kablodan; kullanıcı USB girişi kullanılmaz).

## 2. Tek komutla başlatma

```
tools/canli.sh --sil        # kartsız (SIL)
tools/canli.sh              # kartlı (HIL); kart yüklü ve ST-LINK ile bağlı
tools\canli.ps1 -Sil        # Windows eşi (parametre adları aşağıda)
```

Betik önce ön koşulları denetler, `ida_sim`'i `--sonar --a3-bekle --a3-surekli` ile başlatır, sim'in yazdığı açılış adresini tarayıcıda açar (macOS'ta Google Chrome kuruluysa onu yeğler), 3B pencereyi açar ve üç satırlık özet yazar:

```
  Panel : http://127.0.0.1:47100/#erisim=<jeton>
  3B    : pencere açıldı; panelden Başlat verince bağlanır
  Durdur: Ctrl-C
```

Koşu kendiliğinden başlamaz: panelin çalıştırma denetimi satırındaki **Başlat**'a basılınca başlar (`--a3-bekle`). 3B pencere o zamana kadar bağlanamaz ve 3 saniyede bir yeniden dener; Başlat'tan sonra bağlanır. Adresteki `#erisim=` jetonu sim her başladığında yenilenir; eski bir sekme "Erişim reddedildi" derse betiğin yazdığı son adresi kullanın.

| `tools/canli.sh` | `tools\canli.ps1` | Anlam |
|---|---|---|
| `--sil` | `-Sil` | Kartsız çalış (SIL); senaryo `scenarios/gorev-acik-su-sil.toml` |
| `--seri <aygıt>` | `-Seri <COMn>` | Kartın sanal seri portu; verilmezse `IDA_SERI_UC`, o da yoksa ilk ST-LINK portu (macOS: ilk `/dev/cu.usbmodem*`) |
| `--seri-bul` | `-SeriBul` | Bulunan portu yazıp çıkar (aygıtı açmaz) |
| `--senaryo <dosya>` | `-Senaryo <dosya>` | Depo köküne göre göreli yol. Kartlıda varsayılan `scenarios/gorev-acik-su-hil.toml`; senaryonun `calistirma.kip` değeri seçilen kipe uymalıdır |
| `--3b-yok` | `-B3Yok` | 3B pencere açılmaz (A2 de açılmaz) |
| `--tarayici-yok` | `-TarayiciYok` | Tarayıcı açılmaz; adresi elle açın |
| `--kademe sade\|tam` | `-Kademe` | 3B kalite kademesi. Başlatıcı `kalite.gorunum` değerini senaryonun yanındaki geçici `.canli-gecici-<pid>.toml` kopyasında yazar ve kopyayı çıkışta siler. `[kalite]` tablosu veya `gorunum` alanı eksik olabilir. Windows'ta seçilen kademe zaten geçerliyse kopya oluşturulmaz |
| `--kayit-dizini <dizin>` | `-KayitDizini` | Sim'in A6 kaydı (aşağıda) |
| `--sonar-yok` | `-SonarYok` | Sonar kurulmaz (varsayılan: açık) |
| `--a3-port`, `--a2-port`, `--cozunurluk` | `-A3Port`, `-A2Port`, `-Cozunurluk` | Panel portu (47100), 3B portu (47210), pencere çözünürlüğü (1920x1080) |

`IDA_SIM_SECENEKLER` ile `ida_sim`'e ek seçenek verilebilir (ör. `IDA_SIM_SECENEKLER="--csv kos.csv" tools/canli.sh --sil`). Tam seçenek listesi için `tools/canli.sh --yardim`.

**Varsayılan senaryo (açık deniz, 600 s).** 10. saniyede `ARM`, 10,5. saniyede `AUTO`; yüzeyde kuzeye 8 m, bulunduğu yerde 3 m'ye dalış, 3 m derinlikte 12 m kenarlı karenin dört köşesinden iki tur (şamandıranın öngörülen konumu çevresinde), yüzeye çıkış, 590. saniyede `DISARM`. Deniz tabanı 6 m'dedir; sonar tabanı 3 m aşağıda görür. Şamandıra sim'de tanımlı değildir: 3B pencerede ve sonarda görünmez. Kartsız koşuda (`--sil-hiz 0` ile hızlandırılmış) araç 41,7 s'de 0,5 m'yi geçti, 53,7 s'de 2,8 m'ye vardı, güzergâhta derinlik 2,78–2,94 m kaldı ve 418 s'de derinlik 0,5 m'nin altına indi; kartlı koşuda bu süreler ölçülmedi. Koşu bitince sim açık kalır (`--a3-surekli`): panelden **Sıfırla**, sonra yeniden **Başlat**.

## 3. Paneller

Adres `http://127.0.0.1:47100/` kök sayfası panelleri listeler. Her panelde bağlantı, çalıştırma durumu, kip, sim zamanı, geçerlilik ve kaçırılan adım şeridi vardır; şeridin altında çalıştırma denetimi satırı (Başlat, Duraklat, Sürdür, Adımla, Hız, Durdur, Sıfırla), üst bloğunda **ACİL DURDUR** düğmesi bulunur. Düğmeler yalnız sunucudan gelen duruma göre etkindir; etkin olmayanın üzerine gelince nedeni yazılır. Bir komut "gönderiliyor", "kuyrukta", "uygulandı" ya da "reddedildi" diye ayrı gösterilir; gösterge sunucu bildirmeden değişmez. HIL'de Duraklat koşuyu zamanlama bakımından geçersiz kıldığı için onay ister; Adımla ve Hız HIL'de kapalıdır.

| Panel | Gösterir |
|---|---|
| Durum | Araç (kip, silahlanma), güç ve iticiler, kart sağlığı, gerçek zaman ve bağlantı sayaçları, etkin arızalar, ön denetim, olay günlüğü |
| Grafik | Seçilen kanalların canlı eğrileri; yer gerçeği, kart kestirimi ve sensör ölçümü ayrı renkte; pencere uzunluğu seçilir |
| Harita | Yerel düzlemde (kuzey-doğu) araç izi (yer gerçeği ve kart kestirimi), senaryonun yol noktaları; yakınlaştırma ve kaydırma; coğrafi altlık yok |
| Sonar | Ping360 kutupsal taraması ve Ping1D zaman-menzil şeridi (sim `--sonar` ile başlamışsa) |
| Atış | **Yalnız gösterim:** kartın emniyet zinciri durumu ve engel maskesi, sanal emniyet girdilerinin yetkili durumu ile kartın geri okuması, tüp durumu, emniyet olayları. Bu panelden atış ya da emniyet komutu gönderilmez |
| Emniyet | Sanal emniyet girdileri (acil durdurma, tüp başına silahlandırma fişi ve emniyet pimi) ve sunucunun listelediği yer istasyonu komutları |
| Senaryo | `scenarios/` altındaki dosyaların listesi ve metni (salt okunur), Doğrula (A5 raporu), Yükle, yüklü senaryonun özeti ve ön denetim raporu |

Senaryo yüklenince (ya da Sıfırla'dan sonra) dünya yeniden kurulur ve Başlat beklenir. Kayıt ve tekrar oynatma panelleri yoktur.

## 4. Sanal acil durdurma: basma ve bırakma

- **Basmak** emniyeti artırır, tek adımdır, onay istemez: herhangi bir panelin üstündeki **ACİL DURDUR**'a ya da Emniyet panelinde "Acil durdurma" satırındaki "Acil durdurmaya bas"a basın. Gösterge, düğmeye basınca değil, sunucu uyguladığını bildirince değişir; bağlantı kopukken istek gönderilmez ve "UYGULANMADI" yazar.
- **Bırakmak** emniyeti azaltır ve iki adımdır (Emniyet paneli, "Acil durdurma" satırı): (1) **"Serbest bırak…"** onay jetonu ister; (2) "Gevşetme onayı" kartında çıkan "Bu değişikliğin emniyeti azalttığını anlıyorum ve onaylıyorum" kutusunu işaretleyip **"Gönder (emniyeti azalt)"**'e basın. Kutu işaretsiz gelir. Jeton tek kullanımlıktır ve kısa sürede (istemci tarafında yaklaşık 9 s) düşer; süre dolarsa, bağlantı koparsa ya da istek reddedilirse iki adım baştan yapılır, hiçbir şey kendiliğinden yinelenmez.
- İlk canlı denemede basılı kaldığı aralıkta fiziğe nötr dışı itici komutu gitmedi. Bırakıldıktan sonra silah ve kip değişmedi ve görev kendiliğinden sürdü; yani itki silahlanmayı yeniden istemeden geri geldi. Bunun istenen davranış olup olmadığı açık bir tasarım sorusudur ([docs/olcumler/W5-canli-uctan-uca.md](../olcumler/W5-canli-uctan-uca.md) §5, madde 1).
- Tüp fişi ve emniyet piminin bırakma yönü (fişi tak, pimi çıkar) da aynı iki adımdır.

## 5. 3B pencere

Fare ve tuşlar (kaynak: [viz/BENIOKU.md](../../viz/BENIOKU.md)): `C` kamera kipi (araç takip, serbest), `G` gövde eksenleri, `I` iz çizgisi, `H` göstergeleri gizle, `F12` ekran görüntüsü (Godot'nun kullanıcı veri dizinine `user://ida_<zaman>.png` olarak yazılır). Takip kipinde sol fare aracın çevresinde döndürür, tekerlek yaklaştırır; serbest kipte sağ fare ile bakılır, `W` `A` `S` `D` `Q` `E` ile gezilir. Görünüm kademesi `sade` ya da `tam`dır (`--kademe`); düşük donanımlı Windows bilgisayarı için `sade` önerilir (bu kademenin düşük donanımdaki başarımı ölçülmedi).

## 6. Kayıt alma

- **A6 kaydı:** `tools/canli.sh --sil --kayit-dizini kayitlar` her çalıştırma için `kayitlar/<run_id>.mcap` yazar (dizin yoksa sim oluşturur; aynı adlı dosya ezilmez). Kademe senaryonun `kalite.kayit` alanıdır (`olaylar`, `telemetri`, `tam`; varsayılan `telemetri`). Bu makinede 600 s'lik bir kartsız koşu yaklaşık 26 MB'lık dosya üretti (tek ölçüm). Tekrar oynatma sürücüsü henüz yoktur.
- **CSV:** `IDA_SIM_SECENEKLER="--csv kos.csv" tools/canli.sh --sil` kontrol adımı başına bir satır yazar (sütunlar [sim/sunucu/BENIOKU.md](../../sim/sunucu/BENIOKU.md) "CSV").
- **Sim günlüğü:** betik çıkarken `ida_sim` günlüğünün son satırlarını yazar ve dosyanın yolunu söyler (geçici dizinde kalır).

## 7. Sık görülen sorunlar

| Belirti | Neden ve çözüm |
|---|---|
| 3B pencere açık ama sahne gelmiyor | Çalıştırma henüz başlamadı: panelden **Başlat**'a basın. Pencere `--a3-bekle` boyunca 3 s'de bir yeniden bağlanmayı dener |
| "sim A2 dinleyicisini açamadı; 3B pencere açılmayacak" | A2 sahipliği kullanıcı başına tektir: başka bir `ida_sim` (önceki bir çalıştırmadan kalan dâhil) tutuyor ya da `--a2-port` meşgul. O sim'i kapatın; panel yine de çalışır |
| "ST-LINK sanal seri portu bulunamadı" | Kart USB ile bağlı ve açık mı, ST-LINK portuna mı takılı (tek kablo)? `tools/canli.sh --seri-bul` bulunan portu yazar; başka bir program (seri izleyici) portu tutuyor olabilir. Elle: `--seri /dev/cu.usbmodemXXXX` (Windows: `-Seri COMn`). Kart yoksa `--sil` |
| "ida_sim açılışta sonlandı" ya da "port kullanımda olabilir" | Panel portu başka süreçte; `--a3-port` ile başka port verin. Betiğin yazdığı günlüğe bakın |
| Günlükte "parametre bloğu uyuşmuyor: hazırlık oturumu (A1-K19)" | Hata değildir. Kartın parametre bloğu senaryodakinden farklıysa (ilk koşu, yeni kart yazılımı ya da senaryo) sim önce bir hazırlık oturumunda parametreleri eşitler, sonra kartı yeniden başlatıp çalıştırmaya geçer |
| Panelde "Geçerlilik: geçersiz" | Sim, çalıştırmayı zamanlama bakımından geçersiz saydı (A1-K79): kaçırılan parti ya da son tarih, sim gecikmesi, çağrı çakışması, geç uygulanan olay, planlanmamış oturum bitişi, HIL'de duraklatma gibi. Nedenler panelde adlarıyla (`sim_gecikmesi`, `cagri_cakismasi`...) listelenir. Koşu sürer ve gösterilebilir, ama bu koşu zamanlama kabulü için kullanılamaz. İlk canlı denemede sonar ve panel açıkken koşu geçersiz oldu; nedeni ayrıştırılmadı ([W5-canli-uctan-uca.md](../olcumler/W5-canli-uctan-uca.md) §5, madde 2) |
| Sim günlüğünde "HATA: sinyalle kesildi" | Ctrl-C ile durdurmanın sim'deki yazımıdır; sim düzgün kapanmıştır (çıkış kodu 5) |
| Panel "Erişim reddedildi: Jeton geçersiz" | Eski sekme: sim her başlatmada yeni jeton üretir; betiğin yazdığı son adresi açın |
| Betiği arka planda (`&`) başlattım, Ctrl-C işlemiyor | Arka plan işlerinde SIGINT yok sayılabilir; `kill <betiğin pid'i>` (SIGTERM) aynı düzgün kapanışı yapar |

## Doğrulanmayanlar

- `tools/canli.ps1` hiçbir Windows makinesinde koşturulmadı (yalnız söz dizimi ve ön koşul hata yolları PowerShell 7 ile macOS'ta denendi). Windows'ta ST-LINK sanal portunun bulunması (`Win32_PnPEntity` adı) ve Ctrl-C ile kapanış varsayımdır.
- Kartlı (HIL) canlı koşu bu kılavuz yazılırken yapılmadı (kart kullanılmadı); `tools/canli.sh`'in kartlı kolu yalnız sahte bir seri uçla (kartsız) açılışa kadar denendi. Kart yazılımını yükleme komutları bu oturumda koşturulmadı.
- 3B penceresinin kendisi bu oturumda açılmadı; betiğin Godot'yu başlatması yalnız sahte bir Godot ile denendi. Yukarıdaki kamera tuşları `viz/BENIOKU.md`'den alındı; elle denenmedi.
- Tarayıcıyı açan çağrı (`open -a "Google Chrome"`) yalnız sahte bir `open` ile denendi.
