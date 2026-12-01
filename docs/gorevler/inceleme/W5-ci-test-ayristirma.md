# W5 CI test ayrıştırması (Windows CI, polite10/ida#62, uç `c28c998`)

Tarih: 2026-12-01. Yazan: `ida-hafif-uygulayici` (Sonnet). Testler iki haftadır durduğu için (K35) bayatlayan beklentiler ayrıştırıldı. Windows CI'da iki işte de aynı 16 test düşüyordu (derleme ve MSVC `/analyze` geçti; ASan hatası yok). Yerelde (macOS, `host-release`, ana dalın bugünkü ucu) aynı 16 test düştü; tam `ctest` bir kez koşuldu (aşağıda).

**İş bölümü (mimar, 2026-12-01 15:20 sonrası):** düşen testler üç agent'a bölündü. Bu belgedeki "Yapılan" sütunu şunu söyler: **bende kalan** gruptaki testlerin düzeltmesi bu daldadır; **başka agent'a bırakılan** (`cekirdek.birim.*`, `butunleme.*`) testlerin düzeltmelerini ilk commit'te (`4ad793b`) yapmıştım ve sonraki geri alma commit'iyle (`16e3f69`) döndürdüm; satırlardaki neden ve önerilen düzeltme o agent'lar için bulgudur (yama referansı: `git show 4ad793b`). Başka agent'ların testlerini bu daldan düzeltmedim.

Sınıflar: (a) bayat beklenti, emniyet dışı: beklenen değer güncel ve belgelenmiş davranışa göre güncellendi; (b) ürün kodu gerilemesi olabilir: test değişmedi; (c) emniyet zinciri: test de kod da değişmedi, yalnız raporlandı.

## Özet tablo

| Test | Sınıf | Neden (dosya:satır) | Yapılan |
|---|---|---|---|
| `cekirdek.birim.param_hiz` | a | `core/test/test_param_hiz.c:402` altın şema özeti. 8c03769 (MANUAL) 10 parametre ekledi (`0x0560–0x0569`, `MAN_*`); şema 209'dan 219 parametreye çıktı | önerilen: `ALTIN_OZET/METIN/BLOK` = `0xF24875938272D9BB` / 3 436 / 1 776 (önceki `0xB8BE4410EC316B66` / 3 260 / 1 696). **Başka agent'a bırakıldı, geri alındı** |
| `cekirdek.birim.komut` | a | `core/test/test_komut.c:74` (`desteksiz_bekle(4u)`): MANUAL artık kontrol modülünce işleniyor (`core/src/cerceve/komut.c:169` → `ida_kon_komut`); başlangıç kipinde A4-K49'a göre `BAD_MODE` | önerilen: beklenen `UNSUPPORTED` → `REJECTED/BAD_MODE`. Eksen saklama/bırakma ile ilgisi yok. **Başka agent'a bırakıldı, geri alındı** |
| `cekirdek.birim.gorev_yurut` | a | 4 doğrulama: `test_gorev_yurut.c:169` (SURFACE hedefi artık `HD_DERINLIK`, 0 m; bitiş derinliği KES_YUZEY_D − min(0,05 m; KES_YUZEY_D/2) = 0,15 m, a06fb0e, `core/TASARIM.md`), `:349` (WAIT_GNSS aynı hedef), `:534` (ölü hesap bekleme aynı hedef), `:43` (SCAN_* artık yürütülüyor, 8c03769; eskiden başlangıçta iptal) | önerilen: `HD_YUZEY` → `HD_DERINLIK` + `hedef_d == 0`; SURFACE bitişi 0,25 m'de bitmiyor, 0,14 m'de bitiyor; tarama öğesi başlayınca görev RUNNING, öğe 0, arıza eylemi ve iptal mandalı yok. **Başka agent'a bırakıldı, geri alındı** |
| `firmware.birim.sonar_resim` | a | `firmware/test/test_sonar_resim.c:91, :286`: kart ekranı yeniden yazıldı (f87af87, 1e704ee): merkez (240, 240) (testte 225), kama iki satır arasında açısal ara değerlenir, bu yüzden tek bir `0xFFF9` rengi artık yalnız kamanın kenarında ve yakın yankıda çıkmıyor | uzak yankı (örnek 450), güçlü yankı = palet indisi ≥ 16, merkez y 240; yön ve "VERI YOK temizler" denetimleri aynen; kullanılmayan `renk_say` silindi |
| `butunleme.senaryo_gecersiz` | a | `tests/butunleme/test_senaryo.cpp:202`: `kosul.buyukluk = gorev_ogesi` artık yürütülebilir (A5 §3.10; W5-sim-gemini madde 7; `sim/sunucu/src/senaryo_plani.cpp:~150`) | önerilen: "yürütülemez" yerine "senaryo tamam ve yürütülemez değil". **Başka agent'a bırakıldı, geri alındı** |
| `butunleme.a3_emniyet_yolu` | **c** | aşağıda | **değişmedi** (başka agent'ın grubu) |
| `butunleme.a3_durdur_dolu_depo` | **c** | aşağıda | **değişmedi** (başka agent'ın grubu) |
| `butunleme.a3_uctan_uca_web` | a | `tests/butunleme/a3_uctan_uca.mjs:191`: `GET /surum` artık `a3_surumu = 1.1` (A3 1.0.4, W5-K73) | önerilen: `'1.0'` → `'1.1'`. **Başka agent'a bırakıldı, geri alındı** |
| `butunleme.a2_3b_senaryo` | a | `tests/butunleme/test_a2.cpp:566`: SIL hız alanları artık uygulanıyor (W5-K38, `sim/sunucu/src/senaryo_plani.cpp:~345`); "uygulanmaz" uyarısı yalnız `--sil-hiz` alanları ezince çıkıyor, bayraksız koşuda uyarı yok | önerilen: bayraksız koşuda uyarı yok (boş) beklenir; `--sil-hiz 40` metni denetimi aynen. **Başka agent'a bırakıldı, geri alındı** |
| `butunleme.senaryo_geri_kurma` | **b (belirsiz)** | aşağıda | **değişmedi; düşmeye devam ediyor** (başka agent'ın grubu) |
| `sim.fizik.kurulum_hatalari` | a | `sim/fizik/test/test_dunya.cpp:145`: JONSWAP artık uygulanıyor (`sim/fizik/src/dalga.cpp:244`); `hs`/`tepe_periyodu_ns` verilmeden `A5-K37` ile reddediliyor, eskiden "dilim 1" idi | beklenen ret `A5-K37` |
| `sim.sunucu.a3_duraklatma_tablo` | a | `sim/sunucu/test/test_a3_alici.cpp:213` (192/216): durum 8 (izleme) artık var; canlı çalıştırma komutları `izleme_etkin` ile reddedilir (A3-K69; bayat revizyondan da önce) | `d == 8` için beklenen `izleme_etkin`; öteki 192 kombinasyon aynen |
| `sim.a3.merhaba_ve_zorunlu` | a | `sim/a3/test/test_akis.cpp:81`: merhabada `a3_surumu = 1.1` (A3 1.0.4) | `"1.0"` → `"1.1"` |
| `sim.a3.senaryo_uclari` | a | `sim/a3/test/test_senaryo.cpp:340`: `senaryo/yukle` bekleme süresi dolunca 202 `kuyrukta` (A3 1.0.3, AB-254; `sim/a3/src/cekirdek.cpp:~2112`), eskiden 503 `mesgul` | `202` ve gövdede `sonuc = kuyrukta` + `komut_no` |
| `sim.a3.uctan_uca_web` | a | `sim/a3/test/uctan_uca.mjs:59`: `GET /surum` `a3_surumu = 1.1` | `'1.0'` → `'1.1'` |
| `sim.kayit.bicim` | a | `sim/kayit/test/test_bicim.cpp:129`: şema adı `ida.<yük>.v<kanal_surumu>` (A6 §3), `yuk_kart_durum` artık `.v2`; `:196` dosya sürümü `a6_surumu = 1.1` (A6 1.0.2, A6-K47) | şema adı sonekini `.v<sayı>` kabul eder; `1.0` → `1.1` |

Bende kalan grubun (a) düzeltmeleri (`sonar_resim`, `kurulum_hatalari`, `a3_duraklatma_tablo`, `merhaba_ve_zorunlu`, `senaryo_uclari`, `sim.a3.uctan_uca_web`, `kayit.bicim`) yalnız beklenen değerin ya da ona bağlı ölçüm biçiminin (sonar_resim) güncellenmesidir; test silinmedi, atlanmadı, denetim gevşetilmedi. `param_hiz` altın değerleri bağımsız hesapla bulundu: `.def` dosyaları `param_listesi.inc` sırasıyla ayrıştırıldı, kanonik metin `kimlik\tad\ttip\n` SHA-256'sının ilk 8 baytı küçük uçlu; aynı betik 209 parametreli eski şemada eski altın değerleri (`0xB8BE4410EC316B66`, 3 260, 1 696) birebir veriyor ve yeni değerler `docs/gorevler/inceleme/W5-cekirdek-yuzey-rapor.md` içindeki Sol'un bağımsız hesabıyla (219 / 3 436 / `0xF24875938272D9BB` / 1 776) aynı.

## (c) sınıfı: emniyet zinciri testleri (değişmedi)

Her ikisi de A3 "kabul edilmiş acil durdurma / durdur dolu kuyruk yüzünden bayatlamaz" kabulünü sınar (test dosyasında EMNİYET etiketli). Mimar kodu ya da testi değiştirmedim.

### `butunleme.a3_emniyet_yolu` (`tests/butunleme/test_a3.cpp`)

Düşen üç doğrulama (CI'daki ve yerel çıktı aynı):

1. `genel kuyruk 256'da doldu` (`test_a3.cpp:436`): beklenen 256 komutun `kuyrukta` kalması ve 257.'nin `dolu` dönmesi; çıktı hangisinin tutmadığını ayrı yazmıyor.
2. `panel (yavaş istemci, dolu kuyruk, bayat run_id) ↔ senaryo: sim → karşı taraf A1 akışı aynı (722249 B, ilk fark 483716)`.
3. Aynı koşunun `karşı taraf → sim` yönü (1 385 950 B, ilk fark 933 454).

Neden (kaynak okumasından; ayrı bir deneyle doğrulanmadı): testin dolgu komutu `manual` ("köprüye dokunmayan, karşılığı olmayan manual", `test_a3.cpp:428`). İki bugünkü değişiklik bu varsayımı bozdu: (i) `manual` artık çekirdekte uygulanıyor (8c03769, e9e1952; `IDA_CMD_MANUAL` köprüye ve çekirdeğe ulaşır), (ii) ağ geçidinde `manual` tek yuvalı üçlü tampona ezilerek giriyor, genel 256'lık kuyruğu doldurmuyor (`sim/sunucu/src/a3_baglanti.cpp:247–267`, 853c2e1 "Ezilen manual istekleri"). Dolayısıyla (1) dolgu kuyruğu doldurmuyor olabilir; (2, 3) panel koşusunda gönderilen sıfır eksenli `manual`'ların A1 akışına girip senaryo koşusundaki akıştan ayrışması olası açıklamadır (ilk fark A1 akışının ortasında, bayt 483 716 ve 933 454); bu doğrulanmadı.

Düşen doğrulamalar acil durdurmanın kendisini ("acil durdurma bas/bırak kuyrukta", "bastıktan sonraki sınırdan bırakmadan L_act sonrasına dek itki nötr", "acil durdurma tam istenen sınırda", "bayat run_id'li kısıtlayan uygulandı (W4-K19)") değil, dolgu varsayımını ve akış eşitliğini ölçüyor; emniyet doğrulamalarının hepsi `GECTI`. Ürün kodu için ilgili değişiklikler `853c2e1`, `e9e1952`, `52b31cc`, `ac4ba0b` (MANUAL eksenlerinin saklanma/bırakılma kuralları) ve a06fb0e'dir; bu testin hiçbir doğrulaması eksen bırakma ya da SURFACE tamamlanmasını denetlemiyor.

Kanım: **beklenti bayat, kod hatalı değil** (dolgu komutu artık dolgu değil; 2. ve 3. doğrulama bunun akış düzeyindeki yansıması). Düzeltme dolgu için çekirdekte karşılığı olmayan ve ezilmeyen bir nötr komut sınıfı seçmektir; bu, emniyet kabul testinin değişmesi olduğundan K20 gereği kodu yazandan bağımsız bir test yazarı ya da incelemeci yapmalıdır. Not: dolu kuyrukta `dolu` dönüşünün kendisi ve acil durdurmanın ayrı yuvadan girmesi bu koşuda hiç sınanmıyor (dolgu dolmadığı için); yani bu testin dolu-kuyruk kolu şu an geçerli bir kanıt vermiyor.

### `butunleme.a3_durdur_dolu_depo` (`tests/butunleme/test_a3.cpp:1070`)

Düşen: `(b) halka doluyken durdur aynı sınırda (5 s) uygulandı`. Koşul `dolu == 1 && sonuc == "uygulandi" && t_ns == 5e9`; test `manual` ile halkayı doldurmaya çalışıyor (`test_a3.cpp:1048–1057`), `manual` artık ezildiği için `dolu == 1` olmuyor (aynı neden). (a) ve (c) alt blokları (hazırlıkta dolu depoda durdur, son sınırdan sonra kabul edilen durdur) geçiyor. Kanım: aynı bayat dolgu; durdurun uygulanıp uygulanmadığı bu çıktıdan ayırt edilemiyor, kodun hatalı olduğuna dair kanıt yok. Aynı düzeltme (bağımsız yazarın dolgu komutu seçmesi) gerekir.

## (b) sınıfı: `butunleme.senaryo_geri_kurma` (değişmedi)

Düşen: `durum_rev yalnız arttı (1)` (`tests/butunleme/test_a3_senaryo.cpp:930`). `z1-hil.toml` SIL süreçte yüklenince yeni dünya kurulamıyor, önceki senaryo geri kuruluyor, 422 `gecersiz_deger` dönüyor ve özet ile durum `yuklendi` eskisi gibi; ama `durum_rev` yükleme öncesine eşit (1). A3-K122'ye göre `senaryo/yukle` `durum_rev`'i artırır ve revizyon dünyalar arasında yalnız artar. Denendi: bekleme koşuluna "`durum_rev` arttı" eklemek 120 s'lik zaman aşımına düşüyor; yani geri kurulan dünya hiçbir zaman daha yüksek bir revizyon yayımlamıyor (zamanlama yarışı değil). Okumaya göre `++durum_rev` yükleme komutunda (`sim/sunucu/src/sunucu.cpp:3375`) yapılıyor ama başarısız yeni dünya + geri kurma yolunda kalıcı değere (`kalici_->durum_rev`, `:5657` ve `:3223`) taşınmıyor olabilir (doğrulanmadı). Reddedilen bir yüklemenin `durum_rev`'i artırması gerekip gerekmediği sözleşmede açık değil; bu yüzden test değiştirilmedi ve kod tek satırlık, açık bir düzeltme değil. Emniyet zincirine dokunmuyor. Karar: sözleşme (A3-K122) ya da kod, mimar.

## Tam `ctest` özeti (yerel, `build/host-release`, ana dalın bugünkü ucu `aed3212` + düzeltmeler; macOS, `-j 8 --timeout 120`)

- Toplam: 855 test (CI'da 814; 41 fazla test bugünkü 12 commit'ten geliyor; POSIX'e özgü HIL/pty testleri Windows'ta kayıtlı değil).
- Birinci koşu (hiçbir düzeltme yokken): 829 test bitti, 17 düştü: CI'daki 16 (`cekirdek.birim.param_hiz`, `cekirdek.birim.komut`, `cekirdek.birim.gorev_yurut`, `firmware.birim.sonar_resim`, `butunleme.senaryo_gecersiz`, `butunleme.a3_emniyet_yolu`, `butunleme.a3_durdur_dolu_depo`, `butunleme.a3_uctan_uca_web`, `butunleme.a2_3b_senaryo`, `butunleme.senaryo_geri_kurma`, `sim.fizik.kurulum_hatalari`, `sim.sunucu.a3_duraklatma_tablo`, `sim.a3.merhaba_ve_zorunlu`, `sim.a3.senaryo_uclari`, `sim.a3.uctan_uca_web`, `sim.kayit.bicim`) + `host.cmake_moduller.iki_dizin`. Yerelde düşen küme CI'dakiyle aynı 16'dır; bugünkü 12 commit yeni bir düşen test eklemedi (bu 829 içinde).
- `host.cmake_moduller.iki_dizin` yalnız yerel ortamdan: iç içe `cmake` yapılandırmasında `ld: tapi error` (komut satırı araçlarının SDK'sı, `SDKROOT` yok); CI'da düşmedi, ürünle ilgisi yok, dokunulmadı.
- İkinci koşu (başlamamış 26 test + zaman aşımına uğrayan #168; derlemeyi yenilemek için birinci koşu #168 sürerken durduruldu): 25 geçti, 1 düştü: **`butunleme.duraklat_hil_tel`: 120 s zaman aşımı** (HIL sözde uçbirim testi, `tests/butunleme/CMakeLists.txt` yalnız `NOT WIN32`; yani Windows CI'da yok). Birinci koşuda da 60 s'den fazla sürüyordu; zaman aşımının nedeni araştırılmadı (başka agent'ın grubu: `butunleme.*`; ilgisi MANUAL/duraklatma değişiklikleriyle olabilir, doğrulanmadı).
- Yerel uçta düşenlerin toplam listesi: CI'daki 16 + `host.cmake_moduller.iki_dizin` (yerel ortam) + `butunleme.duraklat_hil_tel` (zaman aşımı; CI'da kayıtlı değil) = 18. CI'da da düşecek ek test: yok (ikisi de Windows CI'da çalışmıyor).
- Düzeltmeler uygulanmış hâlde (yalnız geçici olarak; başka agent'ların grubu sonradan geri alındı) 16 düşenin 13'ü geçti: bu daldaki bende kalan 7 test (`sonar_resim`, `kurulum_hatalari`, `a3_duraklatma_tablo`, `merhaba_ve_zorunlu`, `senaryo_uclari`, `sim.a3.uctan_uca_web`, `kayit.bicim`) bu dalda düzeltilmiş ve tek tek geçtiği görülmüştür; başka agent'a bırakılan 6 test (`param_hiz`, `komut`, `gorev_yurut`, `senaryo_gecersiz`, `butunleme.a3_uctan_uca_web`, `a2_3b_senaryo`) için aynı düzeltmeler de geçti ama bu dalda artık yok. Kalan üç (`a3_emniyet_yolu`, `a3_durdur_dolu_depo`, `senaryo_geri_kurma`) hiçbir zaman düzeltilmedi.
- Bu daldaki son durumun (`16e3f69` sonrası) tam `ctest` koşusu yapılmadı; yalnız bende kalan 7 test tek tek koşuldu.

## Ek: CPM indirme yeniden denemesi

`cmake/CPM.cmake` indirmesi en çok 4 deneme yapar (yarım dosya silinir, denemeler arası 5 s, hepsi başarısızsa bugünkü `FATAL_ERROR` iletisi son durumla). `file(DOWNLOAD)`'dan `EXPECTED_HASH` kaldırıldı: bu seçenek başarısız indirmede de (sonraki deneme başarılı olsa bile) yapılandırmayı bozan, geri alınamayan bir CMake hatası kaydediyor (ağ erişimsiz sahte URL ile denendi: ilk deneme "cannot compute hash on failed download" hatası bıraktı ve yapılandırma "incomplete" bitti). Özet denetimi her denemeden sonra `file(SHA256)` ile yapılır, uyuşmayan dosya silinir ve deneme başarısız sayılır; `TLS_VERIFY ON`, sürüm ve özet sabitleri ve dosya sonundaki SHA-256 denetimi aynen duruyor. Doğrulandı: gerçek indirme (boş önbellek), ağsız sahte URL (4 deneme, sonda FATAL), yanlış özet (4 deneme, sonda FATAL), `cmake --preset host-release` (önbellekteki dosyayla) yapılandırması geçti. Windows'ta denenmedi.

## Doğrulanmayanlar

- Windows CI: bu değişikliklerle koşmadı; MSVC `/analyze` altında yeni test kodu denenmedi.
- Bu dalın son hâliyle tam `ctest` koşulmadı (yukarıya bak).
- Kart/firmware derlemesi yapılmadı (yalnız `firmware/test/test_sonar_resim.c` yerel host derlemesinde).
- (c) sınıfındaki iki testin düzeltmesi, `senaryo_geri_kurma` nedeni ve CI'daki tam test sonucu bekliyor.
