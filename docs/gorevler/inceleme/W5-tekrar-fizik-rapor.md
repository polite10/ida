# W5-tekrar-fizik uygulama raporu

SIL hareket fiziği dilimi uygulandı. Sürücü, kayıttaki itici girdilerini ve senaryo kaynaklı mekanik arızaları uygulama adımlarında kullanır. Z1'in çevrimdışı tekrarında 72.001 fizik adımı tamamlandı ve 18.001 `fizik/durum` örneğinin tamamı kaynakla bayt bayt eşleşti. A3 HTTP kabulü, bu oturumun TCP dinleme kısıtı nedeniyle doğrulanamadı. [Görev](../W5-tekrar-fizik.md) · [Sürücü](../../../sim/sunucu/src/tekrar_surucu.cpp)

## Görev maddeleri

| Madde | Durum |
|---|---|
| 1. Kayıt kanalları | SIL'de sürekli hareket girdisinin kararları `fizik/adim_sonucu` kanalına yazılır. A3 açıkken çalıştırma, yayın ve arıza istekleri için `a3/komut` üreticisi bağlandı. İlk çalıştırma isteği yeni dosyaya taşınır. Tek seferlik kararlar, model olayları ve bütün A3 uçlarının istek kaydı yazılmadı. |
| 2. `yeniden_kostur` | SIL için kaynak kaydı ve ekleri G/Ç işçisinde doğrulanır. Kaynak bulunamazsa `kayit_yok`, okunamazsa `kayit_okunamadi`, kademe ve kanallar eksikse `gecersiz_deger` ve `ayrinti.gereken` üretilir. Sürüm ve özet farkları için `tekrar_kosulu_saglanmiyor` ve `ayrinti.nedenler` kullanılır. Açık `guvencesiz: true` ile kaynak A5 senaryosu yüklenir ve `tekrar_fizik` kipi çalışır. HIL kaynakları, kayıtlı elle arızaların yeniden uygulanması ve korunan girdi değişikliklerinin yeniden uygulanması yazılmadı. |
| 3. İz karşılaştırması | `fizik/durum` yükleri kaynakla fizik adımı ve kodlanmış baytlar üzerinden karşılaştırılır. A3 kataloğunda fizik izinin ayrışmasına özel olay bulunmadı. İlk farklı adım, fark oluşursa simülatörün standart hata çıktısında bildirilir. |
| 4. Müdahale | Tekrar sırasında elle aktüatör ve güç arızası ekleme ve kaldırma, mevcut arıza dağıtıcısına bağlandı. İlk uygulamada `tekrar_mudahalesi` yayımlanır. Kapanışta `canli_mudahale_adimi` ve güvence kaybı yazılır. Yer istasyonu komutunun ret kodu `kipte_gecersiz` olur. Sanal emniyet girdisi müdahalesi, sensör ve sonar arızası müdahalesi, kaynak senaryo arızalarının canlı kaldırılması yazılmadı. |
| 5. Öteki tekrar düzeyleri | `girdi` ve `yeniden_kurma` yazılmadı. Geçerli isteklerde mevcut `bulunamadi` reddi sürer. |

## Sözleşme okumaları

- `hil/bariyer` HIL'e özgü kabul edildi. SIL dosyasında eksik kanal nedeni olarak gösterilmez. Yalnız `girdi` düzeyine gereken bir kanal eksikse tavan `fizik` olabilir. Fizik kanalı veya zorunlu üst veri eksikse tavan `izleme` olur. Mevcut ikilide `sim_surumu`, `derleme_bayraklari`, `rng_surumu` ve `dalga_listesi_ozeti` için tanımlı değerler bulunmadığından canlı kayda `fizik` güvencesi verilmedi. [A6 §4.6](../../sozlesmeler/A6-kayit.md) · [Kayıt bağlantısı](../../../sim/sunucu/src/kayit_baglanti.cpp)
- Sürücü ilk eksik fizik adımından önceki önekle sınırlanır. Karşılaştırma sınırdaki `fizik/durum` örneğine, itici girdisi ve mekanik arıza ise o sınırda başlayan adıma aittir. Kaynakta değişen sanal emniyet girdisi veya desteklenmeyen bir adım kararı görülürse hareket tekrarı reddedilir. [A6-K33, K35 ve K39](../../sozlesmeler/A6-kayit.md) · [Sürücü](../../../sim/sunucu/src/tekrar_surucu.cpp)
- Sürücü, senaryo arızasının başlangıcı için kaydedilmiş `uygulama_adimi`nı, bitişi için senaryo süresini kullanır. Sensör ve sonar ölçümlerinin tekrar üretimi yazılmadı. Şema, kayıt ve iz hazırlığı fizik döngüsünün dışında yapılır. Yeni fizik adımı ve iz karşılaştırması sabit boyutlu yükler ve önceden ayrılmış veri kullanır. [A6-K25 ve K36](../../sozlesmeler/A6-kayit.md) · [Sürücü](../../../sim/sunucu/src/tekrar_surucu.cpp)
- Canlı müdahale adımı normal kapanışta kayda geçer. İlk müdahale anında kilit alan kapanış taslağı güncellemesi tekrar döngüsüne eklenmedi. Müdahaleden hemen sonra yazıcı erken kapanırsa taslakta müdahale adımı doğrulanmadı. [A3-K120](../../sozlesmeler/A3-web.md) · [A6-K53](../../sozlesmeler/A6-kayit.md)

## Derleme ve elle koşu

- Apple Silicon, AppleClang 17, `host-release`. Verilen SDK ve araç zinciriyle `ida_sim` ve `ida_kayit_dok` temiz derlemesi ve son değişiklik derlemesi uyarısız ve hatasız bitti. Unity ve pymavlink, sabit SHA-256 değerleri doğrulanan yerel arşivlerden CPM önbelleğine alındı. Son yapılandırma ve derleme kayıtları `build/w5-tekrar/son-config.log`, `son-build.log` ve `son-degisim-build.log`.
- `scenarios/z1.toml --sil-hiz 0 --csv` ile değişiklik öncesi ve sonrası CSV'ler, kayıt kapalıyken ve açıkken, `cmp` ile eşleşti. Son kayıtsız ve kayıtlı CSV de kendi arasında eşleşti. Dördünün SHA-256 özeti `9564852809044dd6f9de4435cc051a23a3169d1b51c7c9898d15b2edef478461`. Kaynak MCAP sağlamdı ve 17.998 `fizik/adim_sonucu` iletisi içeriyordu. [Z1 senaryosu](../../../scenarios/z1.toml)
- `ida_sim --a3-port 0` dinleyici açamadı. Bu oturumda `127.0.0.1` üzerinde hem otomatik hem sabit porta bağlanma `Operation not permitted` döndürdü. Üretim ön denetimi, A3 kapalı alınan Z1 kaydını iki eksik A3 kanalıyla reddetti. Ardından yalnız çevrimdışı koşu için bu iki kanal önkoşulu, `build/` altında geçici bir derleme kopyasında çıkarıldı. Üretim fizik sürücüsü ve iz karşılaştırması özgün MCAP'ı kullandı. 18.001 örnekte ayrışma olmadı. Yeni MCAP sağlam kapandı ve `kip=tekrar_fizik`, `kaynak_run_id`, `guvencesiz_nedenler`, `tekrar_guvencesi=yok` ve `guvence_nedenleri=guvencesiz_baslatma` alanları görüldü. Çıktılar `build/w5-tekrar/son-elle-fizik.log` ve `son-elle-kayit-dok.log`.
- HTTP durum kodları, canlı A3 komut kaydı, canlı arıza müdahalesi, WebSocket olayları, ilk ayrışmanın gözlendiği bir koşu ve Windows MSVC `/W4` doğrulanmadı. Test dosyası yazılmadı veya değiştirilmedi. Test ve `ctest` koşturulmadı.

## Üçüncü oturum (Neon)

Bu oturumda hiçbir kabuk, git, derleme ya da test komutu çalıştırılmadı; yalnız dosya okuma ve düzenleme yapıldı. Kod **derlenmedi ve çalıştırılmadı**.

### 1. Birleştirme çakışmasının çözümü

- `sim/sunucu/src/sunucu.cpp` (`Calistirici::a3_sonuc`) içindeki tek birleştirme çakışması (`<<<<<<< ours` / `=======` / `>>>>>>> theirs`) iki tarafın niyetini koruyacak biçimde çözüldü:
  `if (!tekrar_ && uygulandi && taslak_hemen && g.k.tur != a3::KomutTuru::ariza_ekle && g.k.tur != a3::KomutTuru::ariza_kaldir)`.
  Ana daldaki `taslak_hemen` (ezilen `manual` komutlarında taslağı hemen güncellememe ve `-Werror=unused-parameter` önleme) ve `tekrar_fizik` dalındaki `!tekrar_` (tekrar döngüsünde kilit alan kapanış taslağı güncellemesinden kaçınma) birlikte korundu. Ana daldaki öteki işlere (yer istasyonu ağ geçidi, bağlantı emülatörü, kayıt/izleme sürücüsü) dokunulmadı.

### 2. İkinci oturumdan kalan yarım/eksik yerler ve yapılan düzenlemeler

- **İkinci oturumun (Sol) ağaçta hazır bıraktığı parçalar doğrulandı:**
  - `sim/sunucu/kayit_derleme.cmake` + `sim/sunucu/CMakeLists.txt` (`ida_kayit_derleme`, `kayit_derleme.hpp`) ile `sim_surumu`, `derleme_bayraklari`, `rng_surumu` ve `kayit_baglanti.cpp` içindeki `dalga_listesi_ozeti()` artık `"bilinmiyor"` üretmiyor.
  - `sim/kayit/include/ida/kayit/yazici.hpp`, `sim/kayit/src/yazici.cpp`, `sim/kayit/src/mcap_yazim.{hpp,cpp}` içinde eklenen `Ayar::acilista_tanimlanan_kanallar` yolu `okuyucu.cpp` ile karşılaştırmalı incelendi: üst düzey `Schema`/`Channel` kayıtları `IWritable` CRC'sine işleniyor, `okuyucu.cpp` bunları `bekleyenleri_kesinlestir()` ile kabul ediyor ve parça içinde gelen özdeş `Schema`/`Channel` kayıtlarıyla çakışmıyor. SIL koşusunda A3 kapalıyken ya da komut gelmemişken bile `a3/komut`, `a3/gecersiz_istek`, `a3/komut_sonucu`, `senaryo/oge_uygulama` kanal tanımları dosyada yer alıyor.
- **Tamamlanan eksikler ve tutarsızlıklar:**
  - `sim/sunucu/src/tekrar_surucu.hpp`: eksik `<chrono>`, `<string>`, `<string_view>` başlık içe aktarmaları eklendi.
  - `sim/sunucu/src/tekrar_surucu.cpp`: `kayit_baslat_istegini_yaz()` içinde `y.senkron_sonuc = 0` açıkça atandı; `TekrarKomutKaydi::yaz()` içinde aynı `run_id` ile kayıt açılışından hemen önce (ör. `hazirlaniyor` evresinde) gelen istekleri düşürebilecek `komut.alim < kayit_baslangici_` elemesi kaldırıldı, `sim_t_ns < 0` durumu A6-K10 gereği `0`'a kırpıldı ve metin alanları katalog üst sınırlarına (`istek_kimligi` ≤ 64, `yontem` ≤ 8, `yol` ≤ 256, `hata_kodu` ≤ 64) kırpıldı.
  - `sim/sunucu/src/kayit_baglanti.{hpp,cpp}`: `uretilen_kanallar()` daha önce `a3_uretici_->sayaclar().uretilen != 0` kontrolüyle yalnız `a3/komut`'u işaretliyordu ve `a3/gecersiz_istek` ile karışıyordu. Atomik `a3_komut_uretildi_` / `a3_gecersiz_uretildi_` bayrakları ve `KayitBaglanti::a3_kanal_isaretle()` eklendi; `TekrarKomutKaydi::bagla()` `KayitBaglanti*` alacak biçimde güncellendi (`sunucu.cpp` çağrısı güncellendi). `kanal_bagli()` içinde `tekrar_fizik` kipinde `a3_acik` iken `a3/gecersiz_istek` de bağlı olarak işaretlendi.
  - **Görev madde 3 (ayrışma bildirimi):** A3 kataloğunda (`docs/sozlesmeler/sema/a3-kanallar.json`, olay türleri 1–30) fizik izi ayrışmasına özel bir olay türü yok; yeni olay/alan uydurulmadı. `TekrarSurucu::karsilastir()` ilk ayrışma adımında `true` döndürecek biçimde güncellendi ve `Calistirici::fizik_yayinla()` içinde yalnız ilk ayrışmada, bellek ayırmadan ve kilit almadan (`char ileti[96]` + `a3b::JsonYaz`) sözleşmede tanımlı `uyari` olayı (tür 22, önem `uyari` = 1, kaynak `sim` = 0, `kod = "tekrar_fizik_ayrisma"`, `ileti = "fizik tekrarında ilk ayrışma: adım <adim>"`) yayımlanıyor.

### 3. Eklenen/tamamlanan A3 kayıt kanalları (yük ve yazım kuralı)

- **`a3/komut` (`yuk_a3_komut`, A3-K52, A6 §3.3–§3.4):**
  - **Ne zaman yazılır:** Kimlik doğrulamasını (A3-K06/K08/K09) ve uç şemasını geçen, A3-K53 özdeş yinelemesi olmayan **tüm** durum değiştiren A3 istekleri (`uc->durum_degistirir`; `calistirma/*`, `arizalar`, `arizalar/{fault_id}/kaldir`, `yayin`, `izleme/*`, `kayitlar/{run_id}/sil`, `senaryo/yukle`, `emniyet/degistir`, `yer_istasyonu/komut`; şema sonrası `kimlik_cakismasi` ve yineleme tablosu dolu `mesgul` retleri ile işçi iş parçacığında tamamlanan eşzamansız `kayitlar/{run_id}/sil`, `senaryo/yukle`, `calistirma/yeniden_kostur` yanıtları dahil). Emniyet işleyicilerinin (`emniyet_degistir`, `yer_istasyonu_komut`) kendi mantığına dokunulmadı; kayıt yalnız HTTP yanıtı üretildikten sonra A3 G/Ç iş parçacığında beklemesiz `Uretici::yaz` ile yazılır. `calistirma/baslat` ve kabul edilen `calistirma/yeniden_kostur` kayıt açılışından önce geldiğinden `kayit_baslat_istegini_yaz()` ile yeni dosyanın başına tek kez yazılır (etkin `run_id` yokken A3 tarafı yazmadığı için çift kayıt oluşmaz).
  - **Yük:** `komut_no`, `istemci_id`, `istek_kimligi` (≤ 64), `yontem` (≤ 8), `yol` (≤ 256), `govde` (≤ 4 MiB), `alim_duvar_ns` (`i64`, kayıt açılışına göre), `senkron_sonuc` (`0` = 202 `kuyruga_alindi`, `1` = 2xx `tamamlandi`, `2` = ≥400 `reddedildi`), `http_durum`, `hata_kodu` (≤ 64).
- **`a3/gecersiz_istek` (`yuk_a3_gecersiz_istek`, A3-K52, A6 §3.3–§3.4):**
  - **Ne zaman yazılır:** Kimlik doğrulamasını geçen ancak durum değiştiren bir uçta şema doğrulamasından önce reddedilen istekler (`erken_ret`: 413 `govde_cok_buyuk`, eksik/kayıtsız `Ida-Istemci`, uygulanmayan uç, 415 `icerik_turu`, bozuk JSON, şema hatası).
  - **Yük:** `komut_no`, `istemci_id` (yok/kayıtsızsa 0), `yontem` (≤ 8), `yol` (≤ 256 kesilmiş), `alim_duvar_ns`, `bildirilen_uzunluk` (`Content-Length` ya da başlık/chunked yoksa `UINT64_MAX`), `okunan_uzunluk` (fiilen okunan gövde baytı, sınır aşımında sınıra/önizlemeye kadar), `sinir_asildi` (0/1), `kesildi` (0/1; `okunan_uzunluk > 4096` ya da `govde.size() > 4096`), `http_durum`, `hata_kodu` (≤ 64), `on_ek` (ham baytların ilk en çok 4096 baytı).
  - **HTTP çerçeveleme bağlantısı (`sim/a3/src/cekirdek.cpp`):** `Baglanti` ve `Baglanti::Bekleyen` üzerinde `bildirilen_uzunluk` ve `okunan_uzunluk` taşındı (`cercevele`, `istek_tamamla`, `sirali_isle`, `one_isle`).
- **Güvence tavanı (`sim/sunucu/src/kayit_baglanti.cpp`):**
  - SIL koşusunda `fizik` düzeyinin gerektirdiği tüm kanallar (`fizik/durum`, `fizik/adim_sonucu`, `a3/komut`, `a3/komut_sonucu`, `senaryo/oge_uygulama`, `emniyet/girdiler`; `hil/bariyer` SIL'de uygulanmaz) bağlı ve açılışta tanımlı, `sim_surumu` / `derleme_bayraklari` / `rng_surumu` / `dalga_listesi_ozeti` dolu olduğundan kapanış tavanı yalnız eksik `girdi` kanalları (`cekirdek/*`) nedeniyle `Guvence::fizik` olur (git erişilemezse `sim_surumu = "bilinmiyor"` ile `izleme` kalır).

### 4. Hâlâ yazılmayanlar

- **Görev madde 4 — sanal emniyet girdisi müdahalesi:** Bağlayıcı sınır ("acil durdurma, silahlandırma, atış izni kod yollarına dokunma") nedeniyle `tekrar_fizik` kipinde sanal emniyet girdisi değişikliği uygulanmadı; `tekrar_sinir()` içinde `a3_kisit_` / `emniyet_degistir` reddi (`kipte_gecersiz`) olduğu gibi bırakıldı. Elle arıza ekleme/kaldırma müdahalesi (`tekrar_mudahalesi` olayı, `canli_mudahale_adimi`, güvence `yok`) ve yer istasyonu komutlarının `kipte_gecersiz` (409) reddi çalışır durumdadır.
- **Erken kapanış taslağı (`tekrar_fizik`):** Dünya döngüsünde kilit/bellek ayırma yapmama kuralı gereği `tekrar_fizik` sırasında ilk müdahalede `kayit_taslak_hemen()` çağrılmadı; `canli_mudahale_adimi` olağan kapanışta (`kayit_kapat`) yazılır.
- **Öteki kapsam dışı / ertelenen maddeler:** `girdi` ve `yeniden_kurma` tekrar düzeyleri (görev madde 5 gereği yazılmadı); HIL kaynak kaydından `tekrar_fizik`; kaynak kayıttaki elle arızaların veya değişen sanal emniyet girdilerinin yeniden uygulanması; `fizik/adim_sonucu` tek seferlik olayları ve `model_olaylari`.

### 5. Sonnet için derleme ve doğrulama listesi

1. **Derleme (`-Werror`, `-Wshadow`, MSVC `/W4`):** `ida_a3`, `ida_kayit`, `ida_sunucu`, `ida_sim`, `ida_kayit_dok` ve varsa mevcut hedefleri derle; özellikle `sim/a3/src/cekirdek.cpp` (yeni `kayit_*` yardımcıları ve `SenaryoIs`/`Baglanti` alanları), `sim/sunucu/src/tekrar_surucu.cpp`, `sim/sunucu/src/kayit_baglanti.cpp`, `sim/sunucu/src/sunucu.cpp` için uyarı/daralma/gölgeleme olmadığını doğrula.
2. **CMake `ida_kayit_derleme` (`sim/sunucu/kayit_derleme.cmake`):** Temiz yapılandırmada ve çoklu yapılandırma üreteçlerinde (Xcode/MSVC `$<CONFIG>`) `kayit_derleme.hpp`'nin üretildiğini, `sim_surumu` değerinin `"bilinmiyor"` çıkmadığını ve Windows'ta ters eğik çizgi kaçışlarının doğru olduğunu denetle.
3. **Canlı CSV değişmezliği (`cmp`):** `scenarios/z1.toml --sil-hiz 0 --csv` çıktısını kayıt kapalıyken ve `--kayit-dizini` ile açıkken ana dal taban çizgisiyle `cmp` ile karşılaştır.
4. **SIL kaydının güvencesi ve kanal tanımları (`ida_kayit_dok`):**
   - A3 kapalıyken ve açıkken alınan SIL (`telemetri`/`tam`) kayıtlarında `tekrar_guvencesi = fizik` çıktığını, `a3/komut`, `a3/gecersiz_istek`, `a3/komut_sonucu`, `senaryo/oge_uygulama`, `fizik/durum`, `fizik/adim_sonucu`, `emniyet/girdiler` kanallarının dosyada okunur göründüğünü ve `data_section_crc`'nin sağlam doğrulandığını denetle.
   - A3 açıkken geçerli komut (`a3/komut`), şema dışı / 413 / bozuk JSON istek (`a3/gecersiz_istek` — `bildirilen_uzunluk`, `okunan_uzunluk`, `sinir_asildi`, `kesildi`, `on_ek`) ve `kimlik_cakismasi` gönderip iki kanalın da doğru yükle yazıldığını doğrula.
5. **Üretim yolu `POST /api/v1/calistirma/yeniden_kostur` (`duzey = fizik`):**
   - Yeni alınan gerçek SIL kaydını `guvencesiz: false` ile yeniden koştur (A3-K68 sürüm/özet uyumuyla kabul edilmeli); `fizik/durum` örneklerinde ayrışma olmadığını doğrula.
   - Tekrar sırasında elle aktüatör/güç arızası enjekte et: ilk müdahalede `tekrar_mudahalesi` (tür 23), ardından ilk ayrışmada `uyari` (tür 22, `kod = "tekrar_fizik_ayrisma"`) olayının geldiğini ve kapanışta `canli_mudahale_adimi` ile `tekrar_guvencesi = yok` yazıldığını doğrula.
   - Tekrar sırasında `POST /api/v1/yer_istasyonu/komut` isteğinin 409 `kipte_gecersiz` döndüğünü doğrula.

## Derleme, deneme ve test (Claude Sonnet)

Dördüncü oturum: derleme, elle uçtan uca deneme ve bağımsız test (K20). Kodu Sol ve Neon yazdı; bu bölümü ve `tests/butunleme/test_tekrar_fizik.cpp` dosyasını Claude (Sonnet) yazdı. Ölçüm ve süre rakamları "ölçüm, bu Mac (Apple Silicon, macOS, AppleClang 17, `host-release`), makine başka agent'ların işleriyle paylaşılıyordu"; tek koşudur.

### Derleme

- Sıfırdan yapılandırma ve tam derleme (596 hedef: ürün, kitaplıklar ve testler): **derleme hatası yok, derleyici uyarısı yok** (yalnız eskiden beri var olan bağlayıcı uyarısı "ignoring duplicate libraries"). Neon'un körlemesine yazdığı değişiklikler olduğu gibi derlendi; `-Wall -Wextra -Wconversion -Wshadow -Werror` altındaki `ida_fizik` ve `ida_sunucu` hedefleri dahil. Windows/MSVC `/W4` derlenmedi: doğrulanamadı.
- `sim/sunucu/src/sunucu.cpp` birleştirme bölgesi: çakışma işareti kalmamış; `git diff HEAD` yalnız tekrar sürücüsünün satırlarını ve `a3_sonuc` içindeki tek satırlık birleştirmeyi (`!tekrar_ && uygulandi && taslak_hemen && …`) gösteriyor; yer istasyonu ağ geçidi, bağlantı emülatörü, kayıt/izleme sürücüsü satırlarına dokunulmamış. Git dizininde `sunucu.cpp` "UU" (çözülmemiş) görünüyordu; kayıt ederken `git add` ile çözüldü.
- `kayit_derleme.cmake`: `sim_surumu` bu çalışma ağacında `<HEAD>+dirty.<özet>` çıkıyor (`bilinmiyor` değil); `derleme_bayraklari`, `rng_surumu`, `dalga_listesi_ozeti` dolu. Çoklu yapılandırma üreteçleri (Xcode, MSVC `$<CONFIG>`) ve Windows ters eğik çizgi kaçışı denenmedi.

### Bulunan hatalar ve düzeltmeler

| # | Bulgu | Nasıl bulundu | Düzeltme |
|---|---|---|---|
| H1 | `bitti` durumu kayıt dosyasının kapanışından önce görünüyor (A3-K108: kayıt koşu bitince kapanır). Koşunun hemen ardından gelen `yeniden_kostur` kapanmamış kaynak dosyayı okuyabiliyor ve yanıltıcı 422 `gecersiz_deger` (`saglam_fizik_oneki`) dönüyordu. | 25 ardışık "bitti → hemen yeniden_kostur" denemesinde 1 ret; yeni test ilk yazımda dosyayı erken okuyup düştü. | `TekrarHazirlayici::hazirla`: kaynak sağlam okunuyor ama kapanmamışsa en çok 2 s (20 ms aralıkla) yeniden açılıp beklenir; işçi iş parçacığında, dünya etkilenmez. Düzeltmeden sonra 25/25 kabul. |
| H2 | Erken kapanan kaynak (A6-K12 `sinira_ulasti`, disk dolu): kapanış kaydının `son_adim_no`'su ilk taslaktan gelip 0 kalıyor; sürücü "kaynakta tamamlanan fizik adımı yok" diyerek 422 dönüyordu. Oysa kod önek güvencesine göre sınırlamayı zaten öngörüyordu (A6-K33). | `kayit_ilk_sira` ile erken kapanan kayıt tekrar edilerek. | `son_adim_no` 0 ise sınır `guvence_on_eki_son_adim` olur. Doğrulama: önek (123. adım) kadar koşuyor, `fizik/durum` kaynağın önekiyle bayt bayt aynı (31/32 örnek; 32.'si önekten sonra). |
| H3 | Dört mevcut bütünleme testi bayat beklenti nedeniyle düşüyordu (`kayit_icerik`, `kayit_a3_acik`, `kayit_erken_kapanis`, `ida_sim_kayit_ozet`): eski beklenti SIL kaydının güvencesinin `izleme` olduğu, `fizik/adim_sonucu` ile `a3/*` kanallarının üretilmediği, zorunlu üst verinin `bilinmiyor` yazıldığı idi. Gerileme değil: yeni davranış A6-K33, K12 ve W5-K41'in gerekçesine uyuyor. | Mevcut paketin koşturulması. | Beklentiler yeni davranışa çekildi (`tests/butunleme/test_kayit.cpp`, `tests/butunleme/CMakeLists.txt`); niyetler korundu: `olaylar` kademesi `izleme`, `telemetri`/`tam` `fizik` (`tam`'da `girdi` gereği `cekirdek/*` eksik, nedeni yazılı), erken kapanan dosya tam koşu için değil önek için `fizik` iddia eder. |

Başka bir kod hatası bulunmadı. Sözleşmeden ayrılan ve düzeltilmeyen noktalar aşağıda ("Mimara bildirilenler").

### Canlı çıktı değişmedi (bağlayıcı sınır): `cmp`

"Önce" ikilisi: ana dalın `456d007` ucundan **bu iş için ayrıca derlenmiş** `ida_sim` (ana ağaçtaki ikili 14:32 tarihli ve o ucu temsil etmediği için kullanılmadı). Komut: `ida_sim --kok <depo> --senaryo scenarios/<ad>.toml --sil-hiz 0 --csv <dosya> [--kayit-dizini <dizin>]`.

| Senaryo | Kayıt | önce ↔ sonra (`cmp`) | SHA-256 (ilk 16) |
|---|---|---|---|
| `scenarios/z1.toml` | kapalı | bayt bayt aynı | `9564852809044dd6` |
| `scenarios/z1.toml` | açık | bayt bayt aynı | `9564852809044dd6` |
| `scenarios/gorev-acik-su-sil.toml` | kapalı | bayt bayt aynı | `990761c895e07382` |
| `scenarios/gorev-acik-su-sil.toml` | açık | bayt bayt aynı | `990761c895e07382` |

Ek: kayıtlı koşuların `fizik/durum`, `kart/durum`, `emniyet/girdiler`, `sensor/basinc` kanalları eski ve yeni ikilide ileti ileti aynı (z1: 18 001 / 4 501 / 902 / 2 250; görev: 120 001 / 30 001 / 6 002 / 15 000); yani `fizik_yayinla` içindeki `FizikDurumYuku` ayrıştırması canlı kaydı değiştirmedi. A3 açıkken kayıtlı/kayıtsız CSV eşitliği `butunleme.a3_belirlenim` ve `butunleme.kayit_a3_acik` ile (geçti).

### Uçtan uca (gerçek `ida_sim`, A3 açık, yöntem `docs/olcumler/W5-kayit-izleme-deneme.md`)

Sürücü: Python betikleri (depoya girmedi); kayıt dökümü `ida_kayit_dok`. Kaynak koşular `--sil-hiz 0`, müdahale ve duraklatma denemeleri `--sil-hiz 1` (tekrar gerçek zamanda). `fizik/durum` karşılaştırması ileti ileti (log_time + yük baytı).

| # | Deneme | Sonuç |
|---|---|---|
| E1 | z1 `telemetri` kaydı → `GET /kayitlar/{id}` | `tekrar_guvencesi = fizik`; dosyada `fizik/durum` 18 001, `fizik/adim_sonucu` 17 998 ileti |
| E2 | `yeniden_kostur` `duzey = fizik` | 202; kip `tekrar_fizik`, koşu `bitti`, `gecerli`; **`fizik/durum` 18 001/18 001 ve `fizik/adim_sonucu` 17 998/17 998 bayt bayt aynı**; art arda iki tekrar da aynı; yeni kaydın `kaynak_run_id`'si doğru; kendi güvencesi `izleme` (`senaryo/oge_uygulama`, `emniyet/girdiler` üretilmiyor) |
| E3 | `tam` kademeli z1 (geçici senaryo kopyası) | kaynak güvence `fizik`; tekrar eşit |
| E4 | `olaylar` kademeli z1 | kaynak güvence `izleme`; `yeniden_kostur` 422 `gecersiz_deger`, `ayrinti.gereken = ["telemetri","fizik/adim_sonucu","fizik/durum"]` |
| E5 | `gorev-acik-su-sil` (600 s sim, 480 001 adım) | tekrar eşit: `fizik/durum` 120 001/120 001, `fizik/adim_sonucu` 119 998/119 998 |
| E6 | Kaynakta operatör `hiz`, `duraklat`/`surdur` | tekrar eşit (fizik dışı komutlar engel değil) |
| E7 | Kaynakta yer istasyonu `manual` komutu | tekrar eşit (kararları `fizik/adim_sonucu`'nda) |
| E8 | Kaynakta elle arıza (`aktuator/itki_carpani`) | kaynak güvencesi `fizik`, ama tekrar 422 `gecersiz_deger` `ayrinti.gereken = ["senaryodan_uygulanan_ariza"]` (**yazılmadı**: kayıttaki elle arızanın yeniden uygulanması; sessizce yanlış koşmuyor) |
| E9 | Kaynakta sanal acil durdurma basıldı | tekrar 422 `gecersiz_deger` `["yalniz_hareket_fizigi"]` (**yazılmadı**: kayıtta değişen sanal emniyet girdisinin yeniden uygulanması) |
| E10 | A3-K68 ret sırası | olmayan kayıt 404 `kayit_yok`; çöp / bayt bozuk / kuyruğu kesik dosya 422 `kayit_okunamadi`; `olaylar` kademesi 422 `gecersiz_deger`; sürüm uyuşmazlığı 409 `tekrar_kosulu_saglanmiyor` (`ayrinti.nedenler = ["sim_surumu"]`, eski derlemeyle alınmış kayıt; `guvencesiz: false` aynı); bozuk `run_id` ve `duzey` 400; canlı koşuda 409 `gecersiz_durum`; bayat `beklenen_durum_rev`/`beklenen_run_id` 409; `girdi` ve `yeniden_kurma` 404 `bulunamadi` (yazılmadı); `--kayit-dizini` yokken 404 `kayit_yok`. Ret edilen hiçbir istek durumu ya da dosyayı değiştirmedi |
| E11 | `guvencesiz: true` ile sürüm uyuşmazlığı | 202; yeni kayıt `tekrar_guvencesi = yok`, `guvence_nedenleri = guvencesiz_baslatma`, üst veride `guvencesiz_nedenler = sim_surumu`, `uyari` olayı `tekrar_guvencesi_yok`; fizik yine bayt bayt aynı |
| E12 | A3-K120, tekrar sürerken elle arıza | 202; `tekrar_mudahalesi` olayı **bir kez** (ikinci arızada yok; ayrıntı: `komut_no`, `uygulama_adimi`, `tur = ariza`); kapanışta `canli_mudahale_adimi`, `guvence_nedenleri = canli_mudahale`, `tekrar_guvencesi = yok`; `GET /kayitlar` de `yok`; `fizik/durum` 3 735. örnekten (14 940. adım) ayrıştı ve ilk ayrışma standart hataya ile `uyari` olayına (`tekrar_fizik_ayrisma`) yazıldı |
| E13 | A3-K120, yer istasyonu komutu | 409 `kipte_gecersiz` |
| E14 | A3-K120, sanal emniyet girdisi (acil durdurma bas) | **sözleşmeden ayrılıyor:** 202 kabul edilip dünyada `komut_sonucu` `reddedildi` / `kipte_gecersiz`; Tablo 4.15 "kabul; koşu yeni deney" der (aşağıda, mimara) |
| E15 | Tekrar sırasında `duraklat`, `surdur`, `hiz` | sim zamanı duraklatmada sabit; sürdürünce tamamlanıyor; sonuç yine eşit |
| E16 | Tekrar sırasında `durdur`; `sifirla`; SIGTERM | `durduruldu` ve kayıt `bitis_durumu = durduruldu`; `sifirla` `yuklendi` (kayıt `durduruldu`), sonrasında normal `baslat` çalışıyor; SIGTERM çıkış kodu 5, kayıt `sim_kapanisi` |
| E17 | Yarıda durdurulmuş kaynağın tekrarı (123 örnek) | eşit; dosyalar sağlam |
| E18 | Tekrardan sonra `sifirla` + normal koşu | özgün koşuyla aynı fizik izi (durum sızıntısı yok) |

### Yeni testler (`tests/butunleme/test_tekrar_fizik.cpp`; hedef `ida_butunleme_tekrar_test`)

Dosyayı Sol ve Neon değil Claude (Sonnet) yazdı. Karşı uç gerçek HTTP; sim süreç içinde `ida::sunucu::kos`. Bekleyişler olayla yapılır (durum ve olay yoklaması, kayıt dosyasının `kapanmis` olması); sabit uyku ölçüt değildir. Hepsi POSIX ve Windows için yazıldı (Windows'ta denenmedi).

- `butunleme.tekrar_fizik_esitlik`: SIL kaydı (güvence `fizik`) → `yeniden_kostur` iki kez art arda → `fizik/durum` ve `fizik/adim_sonucu` bayt bayt aynı; kapanış alanları; ayrışma uyarısı yok; tekrardan sonra `sifirla` + yeni koşu özgün izle aynı.
- `butunleme.tekrar_fizik_ret`: A3-K68 ret sırası (400, 404, 422 üç dosya türü, 422 `gecersiz_deger` + `gereken`, elle arızalı kaynak 422, bayat `beklenen_run_id` 409, canlı koşuda 409, durdurulmuş durumdan kabul); `girdi`/`yeniden_kurma` kabul edilmez; ret durumu ve dizini değiştirmez.
- `butunleme.tekrar_fizik_kaynaklar`: yarıda durdurulmuş kaynak ve erken kapanan (A6-K12) kaynak tekrarı (H2).
- `butunleme.tekrar_fizik_mudahale`: A3-K120: yer istasyonu 409 `kipte_gecersiz`, elle arıza kabul, `tekrar_mudahalesi` bir kez, kapanış alanları, `GET /kayitlar` güvence `yok`, fizik izi ayrıştı ve ayrışma bildirildi.

Otomatik test KAPSAMINDA OLMAYAN: sürüm/platform/özet uyuşmazlığı (409 ve `guvencesiz: true`): bir süreçte kayıt ve tekrar aynı derleme kimliğini taşıdığından üretilemiyor; yalnız elle (E10, E11) denendi. Sanal emniyet girdisi müdahalesi (E14): sözleşmeyle uyuşmayan bugünkü davranışı sabitlemek yanlış olacağından test yazılmadı. HIL kaynaklı kayıt (kart yok).

### Çalıştırılan mevcut testler

Seçim: `butunleme.*` (tümü), `sim.kayit.*`, `sim.a3.*`, `sim.sunucu.*`, `sim.senaryo.*`, `sim.fizik.*`, `sim.sensor.*`: 390 test.

- İlk koşu (düzeltmelerden önce, 183 test seçimiyle): 4 düştü (H3), hepsi güvence/kanal tablosu beklentisi; gerileme değil, bayat beklenti. Beklentiler güncellendi (yukarıda).
- Son koşu (`ctest -j4 --timeout 900`, 644 s): **390/390 geçti; 384 çalıştı, 6 atlandı** (`butunleme.a3_uctan_uca_web`, `a3_sonar_web`, `a3_emniyet_web`, `a3_senaryo_uctan_uca_web`, `sim.a3.uyum_web_cozucu`, `sim.a3.uctan_uca_web`: Node var ama `web/node_modules` yok, test 77 ile atlıyor). Yeni dört test (`butunleme.tekrar_fizik_esitlik` 1,1 s, `_ret` 3,9 s, `_kaynaklar` 1,6 s, `_mudahale` 0,6 s) ve dört düzeltilen test dahil. Emniyet zinciri testlerinden (`a3_emniyet_*`, `a3_kisitlayan_ardisik`, `senaryo_emniyet_*`, `senaryo_cekis_yarisi`, `sim.a3.emniyet_*`, `kisitlayan_*`, `baski_altinda_emniyet*`) hiçbiri düşmedi; "K21" bildirimi yok (tek emniyetle ilgili bulgu: aşağıda madde 1, bir test düşüşü değil sözleşme farkı).
- Zamanlama ölçütlü testler (`butunleme.kayit_hil_sayac`, `a2_hil_donuk`, `sonar_hil_olcum_*`) makine başka agent'ların işleriyle paylaşılırken de geçti; bu, ölçüt olarak değil gözlem olarak kayda geçer.

### Mimara bildirilenler (düzeltilmedi)

1. **Emniyet girdisi (K21 sınıfına yaklaşır; karar mimarın):** A3-K120/Tablo 4.15, `tekrar_fizik`'te sanal emniyet girdisi değişimini "kabul; koşu yeni deney" olarak ister. Uygulama bunu reddediyor (HTTP 202, sonra `komut_sonucu` `reddedildi` / `kipte_gecersiz`); acil durdurma da dahil. Neon sınır gereği emniyet kod yoluna dokunmamış; ben de dokunmadım. Bu kipte kart ve çekirdek olmadığından fiziksel sonucu yok; ama sözleşme uyumsuzluğu bir emniyet girdisinin uygulanmaması biçiminde okunabilir.
2. **Emniyet isteği yoluna eklenen kayıt çağrısı:** `komut_isle` ortak yolu (acil durdurma isteği dahil bütün durum değiştiren istekler) artık yanıtı yazmadan önce `alici.anlik()` ve `TekrarKomutKaydi::yaz` (`try_lock`, beklemesiz `Uretici::yaz`) çağırıyor. Komut dünyaya teslim edildikten sonra çalışıyor; gecikme olarak ölçülmedi. Emniyet işleyicilerinin kendi mantığı değişmemiş.
3. **Sözleşmede tanımlı olmayan olay kodu:** ilk ayrışma `uyari` (tür 22) olayında `kod = tekrar_fizik_ayrisma` ile bildiriliyor; şema `kod` için yalnız `^[a-z0-9_]{1,64}$` istiyor, kod listesi yok; ama A6-K35'in `tekrar_karar_farki` kodu başka bir anlamda (karar farkı). Mimar onayı ya da yeniden adlandırma gerek.
4. **`calistirma/baslat` gövdesindeki `kayit_kademesi` hiç uygulanmıyor** (bu işten önce de; kademe yalnız senaryonun `kalite.kayit`'ından geliyor): `tam` isteyen panel sessizce senaryodakini alır. Bu işin kapsamı dışında; bilginiz olsun.
5. `GET /durum` `kademeler.kayit` tüm koşularda ve tekrarda `olaylar` gösteriyor (kayıt kademesi `telemetri` olsa da). Bu işten önce de böyleydi.
6. Tekrar, `--sil-hiz` değerini kullanır (varsayılan en hızlı); senaryonun `sil_hiz_carpani`/`sil_azami_hiz` alanları tekrarda yok sayılır.
7. Tekrar kaydının kendi güvencesi `izleme`dir (`senaryo/oge_uygulama` ve `emniyet/girdiler` üretilmiyor); tekrarın tekrarı 422 (`gereken: ["sil"]`) alır.

### Yazılmamış kalanlar

- `girdi` ve `yeniden_kurma` düzeyleri (görev madde 5).
- HIL kaynaklı kaydın tekrarı (kart gerekir).
- Kayıttaki elle arızanın ve kayıtta değişen sanal emniyet girdisinin yeniden uygulanması (E8, E9: 422 ile reddedilir); senaryonun emniyet atamaları olan kaynaklar da aynı nedenle 422 (kod okumasıyla; denenmedi).
- Tekrar sırasında sanal emniyet girdisi müdahalesi, sensör ve sonar arızası müdahalesi, kaynak senaryo arızalarının canlı kaldırılması.
- Tekrar koşusu sırasında ilk müdahalede kapanış taslağının hemen güncellenmesi (erken ölüm halinde `canli_mudahale_adimi` taslakta olmayabilir; normal kapanışta ve SIGTERM'de yazılıyor: E12, E16).

### Doğrulanamayanlar

- Windows/MSVC `/W4` derlemesi ve Windows'ta çalışma; `kayit_derleme.cmake`'in çoklu yapılandırma üreteçleri.
- `--sonar`/3B kaynaklı kayıtların tekrarı, A2 açıkken tekrar, `hil_*` kayıtları.
- Web paneli ve düğme akışı (bu iş yalnız A3 REST ucunu kapsar); Node tabanlı `*_web` testleri bu ortamda atlandı (`web/node_modules` yok; test 77 döndürüp `Skipped` olur).
- Büyük kayıtlarda bellek: `fizik/durum` izi 128 MiB üst sınırla sınırlı (tahmin; ölçülmedi); 600 s'lik görev kaydı sorunsuzdu (480 001 adım).
