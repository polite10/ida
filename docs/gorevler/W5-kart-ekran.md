# W5-kart-ekran: kart ekranında sonar haritası

Kaynak: karar günlüğü K34; mimari 01 §2.12. Yazan: DeepSeek (`claude-ds`). İnceleyen ve kartta sınayan: mimar. Sınıf: **emniyet dışı dilim** (K23). Ana döngüye dokunduğu için gerçek zaman ölçümü zorunludur.

## Amaç

STM32U5A9J-DK'nin 2,47" yuvarlak 480 × 480 ekranında (MIPI DSI) karta A1 ile gelen sonar verisi görülsün: dönen taramayla dolan Ping360 haritası, tarama çizgisi, menzil halkaları ve belirgin bir yankı kümesi için **TEMAS** işareti (kerteriz ve menzil).

## Değişmez sınırlar

1. **Ekran yalnız gösterimdir.** Ekran modülü karta, çekirdeğe ya da simülatöre hiçbir şey göndermez: `ida_link` gönderim işlevi çağırmaz; `ida_in_t` ve `ida_out_t`'ye yazmaz; girdiyi yalnız `const` işaretçiyle okur. Dokunmatik bu dilimde sürülmez. Komut, düğme ya da seçim yoktur.
2. **Atış kontrol, emniyet ve silahlandırma alanları ekranda yer almaz** ve bu işte o kodlar okunmaz, değiştirilmez. TEMAS işareti yalnız çizimdir; hiçbir modüle çıktı vermez, `det_tx` ya da algılama kaydı üretmez.
3. **Değişmeyecek dizinler:** `core/`, `protocol/`, `sim/`, `web/`, `viz/`, `scenarios/`, `docs/sozlesmeler/`, `docs/mimari/`, `docs/research/`, `tests/kabul/`.
4. **Derleme seçeneği `IDA_DISPLAY`, varsayılan KAPALI** (CMake `option`). Kapalıyken DSI/LTDC/DMA2D kodu, HAL modülleri, bağlayıcı bölgesi ve kesmeler derlemeye girmez ve `fw-release` imajı bu işten önceki imajla **bayt bayt aynıdır** (taban: `build/referans/taban-fw-release.bin`; `arm-none-eabi-objcopy -O binary` çıktısı `cmp` ile karşılaştırılır).
5. **Gerçek zaman:** denetim döngüsü ekranı beklemez. Satır alma yalnız kopyalamadır. Çizim ana döngünün düşük öncelikli (B) işidir ve küçük parçalara bölünür; hedef parça başına en çok 200 µs (01 §2.12; tahmin, kartta ölçülecek). Ekran için yeni kesme açılmaz; açılması zorunluysa önceliği bağlantı kesmelerinin altındadır ve raporda gerekçelenir.
6. `malloc` ailesi, `HAL_Delay`, `printf` yok; grafik kütüphanesi yok (LVGL, TouchGFX yok); `-Wstack-usage=1024` ve İDA uyarı politikası geçerli. Yeni indirme ya da yeni üçüncü taraf kaynağı yok: `firmware/third_party/st.cmake` ile zaten alınan HAL arşivinin modülleri kullanılır.

## Kapsam

### 1. Panel sürücüsü (`firmware/bsp/ekran.c`, `ekran.h`)

- Referans (salt okunur, git'e girmez, depoya kopyalanmaz; BSD lisansı `build/referans/bsp/LICENSE.md`): `build/referans/bsp/stm32u5x9j_discovery_lcd.c` (saat, DSI PHY/PLL, LTDC zamanlaması, panel başlatma komut dizisi) ve `build/referans/dsi-ornegi/main.c`. Panel komut dizisini referanstan aktardığın dosyada kaynağını ve lisansını belirt.
- DSI saat hattının yazılımla ters çevrilmesi gerekir (araştırma R01 §2.3, UM2967). Referansta nasıl yapıldığını bul; doğrulayamadığını raporda "doğrulanmadı" diye yaz.
- Doğrusal 480 × 480 RGB565 çerçeve tamponu (460 800 B). GFXMMU kullanma. `RAM` bölgesi (SRAM1, 768 KB) dolu sayılır: tamponu SRAM3'e koy. Adres ve boyutu bellekten değil CMSIS aygıt başlığından al; saati ve gerekiyorsa gücü aç.
- **Tuzak:** bu yazılım açılıştan sonra SysTick'i durdurur (`firmware/bsp/bsp.c`, "Başlatmadan sonra HAL zaman tabanı kullanılmaz"). `HAL_GetTick`'e dayanan HAL zaman aşımları sonradan ilerlemez. Mevcut saat kurulumunu (`ida_bsp_saat_kur`) bozma; ekranın ek PLL'i ve çevre saatleri sistem saatini, USART1'i ve kalıcı belleği etkilememelidir.
- Başlatma ana döngüde bloklamaz (durum makinesi; panelin 120 ms'lik beklemeleri döngü turlarına yayılır). Yalnız bir kerelik kurulum ana döngüden **önce** yapılıyorsa bütün beklemeler DWT tabanlı süre sınırlı olur, toplamı 800 ms'yi geçmez, IWDG taşmaz; bu sapmayı raporda belirt.
- Her bekleme süre sınırlıdır. Ekran başlatılamazsa kart ekransız, bugünkü davranışıyla çalışmayı sürdürür ve hata kodu ölçüm değişkeninde (SWD ile okunur) tutulur.

### 2. Çizim ve temas (`firmware/app/sonar_resim.c`, `sonar_resim.h`) — donanımsız

- `ida_fw_saf` içinde, ISO C17, donanım ve HAL başlığı yok; bilgisayarda test edilir. Yalnız `IDA_DISPLAY=ON` iken firmware'e bağlanır (PC testi her zaman derlenir).
- Girdi: Ping360 satırı (`ida_ping360_t`: `angle_grad` 0–399, `n_samples`, `sample_period` 25 ns birimi, `data[]`). Menzil = `n_samples × sample_period × 25 ns × c / 2`; c için tek sabit 1500 m/s kullanılır ve ekranda `c=1500` yazılır.
- Kutupsal çizim **gövde çerçevesinde, pruva yukarı**; açı yönü web paneliyle aynı (`web/src/paneller/sonar.ts`; oradaki eşlemeyi oku, tahmin etme).
- Yuvarlak ekran: yazılar ve harita görünür dairenin içinde kalır. Renk skalası siyah → mavi → turkuaz → sarı. Menzil halkaları ve metre etiketleri. Tarama çizgisi.
- Artımlı çizim: her yeni satır yalnız kendi dilimini boyar; iş miktarı çağıranın verdiği bütçeyle (ör. piksel sayısı) sınırlanır ve yarım kalan satır sonraki çağrıda sürer. Dilimler arasında boşluk (moiré) kalmamalı.
- **TEMAS (yalnız gösterim, basit eşik):** her satırda kör mesafeden sonraki ilk güçlü yankı bulunur. Komşu satırlara göre öne çıkan (her iki yanındaki arka plandan en az bir eşik kadar yakın) ve dar (sınırlı gradyan sayısında) bir küme temas sayılır; düz duvar temas sayılmamalıdır. En yakın tek temas gösterilir: küçük bir işaret, `TEMAS`, `KERTERIZ` (derece, pruvadan saat yönünde 0–359) ve `MENZIL` (m). Temas bir tam turda yeniden görülmezse silinir. Eşikler dosyanın başında adlı sabitlerdir ve raporda "ayarlanmadı / tahmin" diye yazılır.
- Alt şerit: bağlantı/oturum durumu, saniyedeki satır sayısı, atlanan satır sayısı ve varsa Ping1D dip mesafesi. Sabit bit eşlemli küçük yazı tipi (yalnız gereken karakterler; ASCII).
- Veri 2 s gelmezse ekranda `VERI YOK` görünür; eski harita canlıymış gibi bırakılmaz.

### 3. Bağlama (`firmware/app/main.c`, `firmware/CMakeLists.txt`, `firmware/third_party/st.cmake`, bağlayıcı betiği)

- `in->ping360` yalnız `put_out`'a kadar geçerlidir: satır `cekirdek_cagir` geri çağrısında, **çekirdek çağrısı döndükten sonra** küçük bir hazırlık tamponuna kopyalanır (birkaç satırlık halka; doluysa satır atılır ve sayılır; bekleme yok).
- Çizim ana döngünün B işlerinde yürür. Ölçüm değişkenleri: parça başına en uzun çizim süresi (DWT), alınan/atlanan satır, ekran başlatma sonucu.
- Mevcut bellek ayırma denetimleri (`fw.bellek.*`) iki seçenekte de geçer.

### 4. Kart denemesi için yapay veri (`firmware/araclar/sahte_sim.py`)

- Yeni kip `ekran`: mevcut el sıkışma ve 200 Hz parti akışına ek olarak yapay Ping1D ve Ping360 satırları gönderir: dikdörtgen havuz duvarları ve havuzun içinde yavaşça yer değiştiren küçük, dar tek bir cisim. Parçalama ve gönderim bütçesi A1'e uyar (`docs/sozlesmeler/A1-kart-baglantisi.md`: A1-K36, K49–K53, K112); kodlayıcı `protocol/ida.xml`'den (mevcut yöntem). `--sure` saniyesi kadar koşar, sonunda gönderilen satır ve kartın sayaçlarını yazar. Mevcut kiplerin davranışı değişmez.

### 5. Testler

- `firmware/test/` altında `sonar_resim` Unity testleri (mevcut düzene göre `tests/CMakeLists.txt` bağlanır): açı yönü (0, 100, 200, 300 gradyan doğru yöne düşer), menzil hesabı, bütçeli çizimde yarım satırın tamamlanması, tampon dışına yazılmaması (koruma baytları), dar cisimde temas ve kerteriz/menzil değeri, düz duvarda temas çıkmaması, temasın zaman aşımı, bozuk girdi (`n_samples` 0 ya da 1200'den büyük, `angle_grad` 400).
- Aynı testlerden biri yapay bir havuz turunu çizip `build/<ön ayar>/sonar_resim_ornek.ppm` yazar (mimar görüntüye bakacak).

## Kabul ölçütleri

1. `IDA_DISPLAY=OFF` `fw-release` ikilisi tabanla bayt bayt aynı.
2. `IDA_DISPLAY=ON` ayrı bir derleme dizininde derlenir (`cmake --preset fw-release -B build/fw-ekran -DIDA_DISPLAY=ON`), uyarısız bağlanır ve `fw.bellek.*` testleri geçer.
3. `host-debug`'da `sonar_resim` testleri ve mevcut `firmware` testleri geçer.
4. Kartta (mimar yapar): ekran açılır ve `sahte_sim.py ekran` ile harita ve temas görünür; ekran açık/kapalı `S_kart` en kötü, ızgara kaçırması ve parça başına çizim süresi raporlanır.

## Yazan için çalışma kuralları

- Önce `firmware/BENIOKU.md`, `docs/mimari/01-kart-yazilimi.md` §2.4 ve §2.12, `firmware/app/main.c`, `firmware/bsp/bsp.c` okunur.
- Commit, push, dal değiştirme ve karta yükleme **yapılmaz**. Alt agent kullanılmaz. Web'den bir şey alınmaz.
- Derleme için `ARM_GCC_BIN` ortamda hazırdır. Bu makinede vcpkg yoktur: `host-debug` yalnız çekirdek ve firmware testleri için kullanılır.
- Küçük belirsizlikte makul okuma seçilir ve rapora yazılır (K20). Bir kural bu belgeyle yapılamıyorsa durup nedeni yazılır; sınır gevşetilmez.
- Ölçülmemiş süre ya da yük rakamı ölçülmüş gibi yazılmaz.
- Sonunda `docs/gorevler/inceleme/W5-kart-ekran-rapor.md`: değişen dosyalar, koşturulan komutlar ve gerçek sonuçları, kabul ölçütleri tek tek (geçti / kaldı / denenmedi), doğrulanmayan donanım varsayımları, kart denemesinde nelere bakılacağı.
