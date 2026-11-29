# W5-kart-ekran — mimar incelemesi (tek inceleme; K23)

Tarih: 2026-11-28. İncelenen: DeepSeek'in çalışma ağacındaki değişiklikleri (commit edilmemiş, taban `557a22d`). İnceleyen: mimar (Claude).

## Doğrulananlar

- `IDA_DISPLAY=OFF` `fw-release` ikilisi (temiz derleme, `objcopy -O binary`, `cmp`) tabanla **bayt bayt aynı** (SHA-256 başı `2998653cd9386b57`).
- `IDA_DISPLAY=ON` temiz derleme 0 uyarı; `fw-release` ve `fw-ekran` dizinlerinde 27/27 test geçti. Boyut: `.text` 153 548 → 171 424 B, `.bss` 168 608 → 177 680 B (SRAM3 tamponu hariç).
- Panelin 21 komutluk başlatma dizisi (0xB9 … 0x29) ST BSP ile birebir; video zamanlaması renk biçimi dışında aynı. PI6'nın çekme dirençli giriş olması ST BSP ve DSI örneğiyle aynı.
- Yasak dizinlerde DeepSeek değişikliği yok. Ekran girdiyi yalnız okuyor, gönderim işlevi çağırmıyor. `sahte_sim.py`'nin mevcut kipleri değişmedi; `ekran` kipinin `IDA_SAFETY` değerleri mevcut kiple aynı.
- `SRAM3_BASE_NS` (`0x200D0000`) ana yığının tepesine eşit; yığın aşağı büyüdüğü için çakışma yok.

## Koşturulan testler

Bu Mac'te `/usr/bin/cc` bağlaması CommandLineTools SDK'sında kalıyor (ortam hatası). Xcode SDK'sıyla ayrı dizin kuruldu: `build/host-ekran` (`-DCMAKE_OSX_SYSROOT=…/Xcode.app/…/MacOSX.sdk`). Sonuç: firmware testlerinden 14/15 geçti; **`firmware.birim.sonar_resim` KALDI: 11 testin 6'sı "çizim bitmedi"** (`aci_yonu`, `tampon_tasmaz`, `dar_cisim_temas`, `temas_zaman_asimi`, `veri_yok`, `ornek_goruntu`; süre 174 s). Örnek PPM üretilmedi.

## Bulgular (hepsi bu turda kapanacak)

**B1 — kritik: tarama çizgisi sonsuz döngü.** `sonar_resim.c` `cizgi_adim` Bresenham'da işaret yönetmiyor: `sekil_x` ve `sekil_y` yalnız artıyor, `cizgi_dx`/`cizgi_dy` eksi olduğunda uç noktaya hiç ulaşılmıyor ve her çağrıda bütçe tükeniyor. Kartta tarama ilk çeyreği geçince harita donar. Dört çeyreğin hepsinde biten bir çizim gerekli; adım sayısı çizgi uzunluğuyla sınırlı olmalı (sonsuz döngüye karşı yapısal güvence).

**B2 — yüksek (donanım): DSI renk biçimi.** `ekran.c` `v.ColorCoding = DSI_RGB565`; ST BSP bu panel için `DSI_RGB888` kuruyor ve panele renk biçimini değiştiren bir DCS komutu (0x3A) gönderilmiyor. DSI tarafı ST'deki gibi `DSI_RGB888` olmalı; çerçeve tamponu ve LTDC katmanı RGB565 kalabilir (LTDC çıkışı 24 bittir). Farklı düşünüyorsan RM0456'ya dayanan gerekçeyi rapora yaz; doğrulayamıyorsan ST'yi izle.

**B3 — orta (donanım): saat hattı ters çevirme.** `HAL_DSI_SetLanePinsConfiguration(..., DSI_CLK_LANE, ENABLE)` bu karta ait ST BSP'de ve ST DSI örneğinde yok; dayanağı R01'deki doğrulanmamış tek cümle. Varsayılan ST'yi izlemeli (çağrı yapılmaz). Ekran karanlık kalırsa denenebilsin diye adlı bir derleme sabiti arkasında tut (varsayılan 0).

**B4 — orta: dolu halkada çizilmekte olan satır eziliyor.** `ida_ekran_resim_satir_ekle` halka doluyken başı (`kuyruk_ilerle`) atıyor; baş o anda çiziliyorsa (`satir_aktif`, `satir_indis`) yeni satır aynı yuvaya yazılıyor: yarım dilim başka satırın verisiyle sürüyor ve `satir_bitir` çizilmemiş bir sonraki satırı da saymadan atıyor. Çizilmekte olan yuva hiç ezilmemeli; her düşen satır sayılmalı. Bunu sınayan bir test ekle.

**B5 — orta: bütçe gerçek satır hızına yetiyor mu belli değil.** Her satırdan sonra bütün kaplama (dört halka, etiketler, çizgi, alt şerit, temas yazıları) yeniden çiziliyor. Ana döngü periyot başına bir kez 600 piksel veriyor (200 Hz, yani saniyede 120 000 piksel). Simülatörün gerçek Ping360 hızı yaklaşık 15 satır/s'dir. Test ekle: 600 piksel/adım, 200 adım/s, 15 satır/s ve 1 200 örnek, 1 gradyan adımıyla en az bir tam turda `atlanan == 0`; satır başına harcanan piksel sayısını raporla. Yetmiyorsa kaplamayı her satırda değil seyrek ya da yalnız bozulan kısımda yenile. 600 pikselin kartta kaç µs sürdüğü ölçülmedi; bütçe değişirse gerekçesini yaz.

## Bu turun kabulü

`build/host-ekran` hazır, ortamda `SDKROOT` verilidir:
`cmake --build build/host-ekran --target ida_fw_test_sonar_resim` ve `ctest --test-dir build/host-ekran -R sonar_resim --output-on-failure` — hepsi geçer, süre saniyeler düzeyinde; `ctest --test-dir build/host-ekran -R firmware` tamamı geçer; `build/sonar_resim_ornek.ppm` benzeri örnek görüntü üretilir. `IDA_DISPLAY=ON` ve `OFF` kart derlemeleri uyarısız. Önceki sınırlar (görev belgesi) aynen geçerli.

## Düzeltme turunun doğrulaması (mimar)

DeepSeek'in turu 57. adımda API hatasıyla kesildi (geçersiz görüntü yüklemesi); `W5-kart-ekran-rapor.md` bu tur için **güncellenmedi** ve eski ifadeler taşıyor. Mimarın temiz derleme ve testleri: `IDA_DISPLAY=OFF` imajı tabanla yine bayt bayt aynı; OFF ve ON derlemeleri 0 uyarı, 27/27; bilgisayarda firmware testleri 15/15, `sonar_resim` 13/13 (toplam 1,4 s). B1–B5 kodda karşılandı (B4 ve B5 için eklenen testler okundu; B5: 600 px/adım, 200 adım/s, 15 satır/s'de 400 satırda atlanan 0, satır başına ≈ 5 535 px).

## Kart denemesi (mimar; STM32U5A9J-DK, 2026-11-28/29)

Yapay veri `sahte_sim.py ekran`, 60 s, aynı akış; B7 yüzünden depoya girmeyen bir teşhis sarmalayıcısı yalnız eksik `sim.yaz()` çağrısını ekledi. Tek koşuluk en kötü değerlerdir; aradaki farktan hız kazancı ya da kaybı sonucu çıkarılmaz.

| Ölçüm | Ekran kapalı | Ekran açık |
|---|---|---|
| İşlenen parti / eksik / birleşen | 12 236 / 0 / 0 | 12 233 / 0 / 0 |
| 200 Hz ızgara kaçırması | 0 | 0 |
| `S_kart` en kötü | 1 792 µs | 1 455 µs |
| Çekirdek adımı en kötü | 1 480 µs | 1 161 µs |
| Ana döngü turu en kötü | 1 897 µs | 1 762 µs |
| Yeni arıza / CRC hatası | 0 / 0 | 0 / 0 |

Ekran sayaçları (açık): başlatma kodu 0; alınan satır 608, atlanan 0; çizim dilimi en kötü **462 µs**, 12 800 dilimin **8 377'si 200 µs üstünde**. Temas: kartın bildirdiği 204° / 0,508 m; yapay cismin o andaki konumu yaklaşık 205° / 0,50 m (üretici formülünden hesap). Çerçeve tamponu (SRAM3) ST-LINK ile işlemci durdurulmadan okundu: harita, halkalar, tarama çizgisi, `TEMAS` işareti (yazılan kerteriz ve menzille aynı yerde) ve alt şerit görülüyor. **Fiziksel panelde görüntü doğrulanmadı** (mimar ekranı göremez); B2/B3'ün donanım karşılığı kullanıcı bakınca belli olur.

## Açık bulgular (düzeltme turundan sonra çıktı; K23 gereği listeye)

- **B6 — tarama çizgisi artığı.** Çizgi Bresenham ile çiziliyor, kutupsal örneklemeyle siliniyor; iki piksel kümesi örtüşmüyor. Örnek görüntüde harita içinde 168 ayrı yönde 1 690 beyaz piksel (güncel çizgi ≈ 118); kart tamponunda da görülüyor. Duvar yayı da kesik görünüyor.
- **B7 — `sahte_sim.py ekran` kartta çalışmıyor.** `EkranParti.gonder` `s.yaz()` çağırmıyor; veri PC'de birikiyor, kartın oturumu düşüyor (`step.sayi = 0`, `outside_session = 27 114`). Değişmemiş `oturum` kipi aynı kartta geçti.
- **B8 — çizim dilimi hedefi tutmuyor.** 200 µs hedefine karşı en kötü 462 µs. Bu koşuda ızgara kaçırması yok; gerçek `ida_sim` HIL akışıyla ölçülmedi.
- **B9 — alt şeritte yazı artığı.** Ortalanan satırın genişliği değişince eski pikseller kalıyor ("SATIIR", "DIPI").

Denenmeyenler: gerçek `ida_sim` ile HIL (sonar için sürüm derlemesi, o da vcpkg ister), Windows derlemesi, uzun süreli koşu.

## İkinci kart denemesi (mimar; 2026-11-29, düzeltmelerden sonra)

Kullanıcının isteğiyle ("Evet, ekranlı yükle") `is/w5-hil` kodundan (ölçüm bloğu `fw_git` = `0x7F9712F7`) `IDA_DISPLAY=ON` Release imajı yüklendi. Yeni ortak çekirdeği de içerir. Yapay veri `sahte_sim.py ekran`, 40 s, depodaki araçla (ek sarmalayıcı gerekmedi).

| Ölçüm | Sonuç |
|---|---|
| Parti / eksik / birleşen / ızgara kaçırması | 8240 / 0 / 0 / 0 |
| CRC hatası, sıra boşluğu | 0, 0 |
| Sonar satırı: gönderilen / alınan / atlanan | 412 / 412 / 0 |
| Ekran başlatma kodu | 0 |
| Çizim dilimi en kötü; 200 µs üstü | 295 µs; 11 800 dilimin 420'si |

Çerçeve tamponu ST-LINK ile işlemci durdurulmadan okundu (okuma 1,2 s sürer; akan görüntüde satırlar farklı anlardandır). Duruk görüntü için yalnız sonar satırlarını durdurup oturumu açık tutan, depoya girmeyen bir sarmalayıcı kullanıldı.

- **B6:** birikmiş çizgi artığı görülmedi; duruk bir okumada tarama çizgisi merkezden kenara tek parça. Duvar yayı hâlâ kesik görünüyor (satır açı adımı 5 gradyan; nedeni ayrıca incelenmedi).
- **B7:** kapandı: `sahte_sim.py ekran` kartta çalıştı.
- **B8:** iyileşti ama **hedef tutmuyor** (açık).
- **B9:** alt ve üst yazılarda eski harf kalıntısı görülmedi.
- **B10 (yeni, görsel):** akış bitince gelen `VERI YOK` ekranında dış halkanın sağ ve alt teğet parçaları ile `2.25M` etiketi silinmeden kalıyor.
- **B11 (yeni, görsel):** ikinci duruk okumada tarama çizgisinin iki ucu ve `TEMAS` işaretinin çoğu yoktu. Kodda `kaplama_kur` kaplamanın başında işareti ve çizgiyi siliyor, ikisi de dilimlenen kaplamanın sonunda yeniden çiziliyor; tek tampon olduğu için okuma bu araya denk gelmiş olabilir (çıkarım). Panelde titreme olup olmadığı **doğrulanmadı**.

**Fiziksel panel görüntüsü hâlâ doğrulanmadı** (mimar ekranı göremez); kullanıcının bakması gerekir. Gerçek `ida_sim` sonar akışıyla denenmedi.
