# W5-kart-ekran — uygulama raporu

Görev: `docs/gorevler/W5-kart-ekran.md` (kaynak: K34; mimari 01 §2.12). Sınıf: emniyet dışı
dilim (K23). Yazan: DeepSeek. Tarih: 2026-11-28.

Durum: **uygulandı ve derlendi**; kartta denenmedi. `host-debug` testlerinin bağlanması bu
makinede ortam hatasıyla (SDK/linker) engellendi; ayrıntı §3.2.

## 1. Değişen ve eklenen dosyalar

| Dosya | Değişiklik |
|---|---|
| `firmware/bsp/ekran.c`, `ekran.h` | **Yeni.** MIPI DSI/LTDC panel sürücüsü; 480 × 480 RGB565 çerçeve tamponu SRAM3 başında (`SRAM3_BASE_NS`/`SRAM3_SIZE`, CMSIS). Panel komut dizisi ST DK BSP'sinden aktarıldı; kaynak ve BSD-3 lisansı dosya başında. DSI saat hattı `HAL_DSI_SetLanePinsConfiguration(..., DSI_CLK_LANE, ENABLE)` ile ters çevrilir. Kesme açılmaz; başarısızlıkta DSI/LTDC/SRAM3 saatleri kapatılır. |
| `firmware/app/sonar_resim.c`, `sonar_resim.h` | **Yeni, donanımsız.** Ping360 kutupsal haritası (pruva yukarı, web paneliyle aynı eşleme), menzil halkaları + metre etiketleri, tarama çizgisi, TEMAS işareti/kerteriz/menzil, alt şerit, `VERI YOK`, 5 × 7 gömülü yazı tipi. Artımlı: piksel bütçeli satır dilimi ve kaplama; satır/yazı/daire/çizgi/işaret durum makineleri. Kayan nokta ve HAL yok. |
| `firmware/app/main.c` | `IDA_DISPLAY` altında: panel başlangıcı ana döngüden önce; `in->ping360` çekirdek çağrısı dönünce hazırlık halkasına kopyalanır (en eski satır düşer, sayılır); Ping1D dip mesafesi alınır; B diliminde bütçeli çizim ve DWT süre ölçümü; 1 Hz satır hızı; ölçüm bloğuna ekran alanları. Ekransız yol kaynak düzeyinde aynı kaldı. |
| `firmware/app/olcum.h` | `IDA_DISPLAY=ON` iken bloğun sonuna ekran sayaçları (`ekran_*`); varsayılan imajda blok düzeni/boyu değişmez. |
| `firmware/CMakeLists.txt` | `option(IDA_DISPLAY ... OFF)`; `sonar_resim.c` yalnız ekranlı `ida_fw_saf`'a, `ekran.c` yalnız ekranlı `ida_fw_uygulama`'ya; `IDA_DISPLAY=1` tanımı; ekranlı `ida_fw_saf`'a `-Wstack-usage=1024`. |
| `firmware/third_party/st.cmake` | `IDA_DISPLAY=ON` iken HAL DSI/LTDC/DMA2D modülleri ve kaynakları (`hal_dsi`, `hal_ltdc`, `hal_ltdc_ex`, `hal_dma2d`) eklenir; kapalıyken hiçbiri derlemeye girmez. |
| `firmware/araclar/sahte_sim.py` | Yeni `ekran` kipi: yapay dikdörtgen havuz (2,0 m × 1,4 m yarıçap), içinde yavaşça gezen dar tek cisim, Ping1D 8 Hz, Ping360 10 satır/s (600 örnek, 5 gradyan/satır; `n_frag = 3`). Gönderim A1-K36/K112 sonar kredisine (`R_s = 260 B/pencere`, `C_s,max = 600 B`) ve `B_pencere = 1 200 B`'ye uyar; DATA'lar sonra HEAD. `--sure` sonunda gönderilen satır/çareve ve `--olcum` ile kart sayaçları yazılır. Mevcut kipler değişmedi (`Sim.gonder` artık çerçeve boyunu döndürür; eski çağıranlar yok sayar). |
| `firmware/araclar/olcum_oku.py`, `test_olcum_oku.py` | Ölçüm düzeni ELF'te `ida_ekran_baslat` simgesi varsa ekran alanlarıyla genişletilir; özet `ekran` grubunu yazar. Testler genişletildi. |
| `firmware/test/test_sonar_resim.c`, `firmware/test/CMakeLists.txt` | Unity testleri (`test_sonar_resim`): menzil, kerteriz, 0/100/200/300 gradyan yönü, bütçeli yarım satır, koruma baytları, dar cisimde temas (kerteriz/menzil), düz duvarda temas yok, temas zaman aşımı, bozuk girdi, `VERI YOK`, örnek havuz turu + PPM. PPM yolu `build/<ön ayar>/sonar_resim_ornek.ppm`. |
| `firmware/BENIOKU.md` | Ekranlı derleme, `ekran.c`/`sonar_resim.c` ve `sahte_sim.py ekran` kullanımı. |

`docs/` altındaki mimar değişikliklerine (01 notu, K34, görev belgesi) dokunulmadı.

## 2. Tasarım notları (küçük belirsizliklerde seçilen okumalar)

- **Başlatma yeri.** Panel, ana döngüden önce bir kerelik başlatılır (görev md. 1'in ikinci
  seçeneği). Bütün beklemeler DWT tabanlıdır: 11 + 150 + 120 + 120 = **401 ms** (PLL/DSI
  kilitlenmeleri hariç); IWDG açılışta 2 s'dir. SysTick bu sırada koşar; bu yüzden HAL'in
  `HAL_GetTick` tabanlı zaman aşımıları ilerler. `ida_bsp_calisma_kipi` SysTick'i sonra
  durdurur. SysTick kapalıysa `ida_ekran_baslat` hiçbir HAL çağrısı yapmadan hata döner.
- **Bellek.** Tampon `SRAM3_BASE_NS` adresindedir (CMSIS); bağlayıcı bölgesi eklenmedi, yani
  `IDA_DISPLAY=OFF` bağlayıcı betiği ve imajı değişmez. `SRAM3_SIZE ≥ 460 800 B` derleme
  zamanı denetimidir. SRAM3 ECC'sinin kapalı olduğu varsayıldı (ECC açıksa yarı kapasite
  416 KB < 460,8 KB; architect 01 §2.10).
- **Hazırlık halkası.** 4 satır; doluysa **en eski** satır düşer ve sayılır (yeni veri ekranda
  kalır). Kopya çekirdek çağrısı döndükten hemen sonra, `in` hâlâ geçerliyken yapılır; satır
  başına ≤ 1 200 B `memcpy`.
- **Çizim bütçesi.** `EKRAN_BUTCE_PIKSEL = 600`; her B diliminde DWT ile süre ölçülür,
  200 µs üstü `ekran_butce_asimi` sayılır. Bütçe **tahmindir**; kartta ölçülecek.
- **Veri yok.** 2 s geçerli satır gelmezse tema listesi ve aday kapatılır, harita karesi
  artımlı olarak siyaha boyanır (90 000 piksel; 600 px/dilim ile ≈ 0,75 s) ve `VERI YOK`
  yazılır. Bu süre boyunca eski harita kısmen görünür; tamamlanınca silinir. Veri yeniden
  gelirse süren temizlik bitirilir, sonra yeni satırlar çizilir.
- **Tarama çizgisi.** Yeni satır çizilince önceki çizgi, önceki satırın örnekleriyle yeniden
  boyanarak silinir; sonra yeni çizgi çizilir. TEMAS işaretinin altındaki 13 × 13 piksel
  yedeklenir ve işaret taşınırsa/silinirse geri konur.
- **TEMAS eşikleri (ayarlanmadı / tahmin).** Kör mesafe 150 mm; güçlü yankı eşiği 90/255;
  menzilde dar küme ≤ 6 örnek; iki yanda 8 örneklik arka plandan en az 40 yüksek; adaylar
  arası gradyan boşluğu ≤ 8; menzil toleransı 250 mm; aday en çok 16 gradyan (daha genişi
  **düz duvar** sayılır ve temas üretmez); en az 2 satır; temas bir tam turda (400 gradyan)
  yeniden görülmezse silinir; aynı kerteriz ±12° içinde güncellenir; en yakın tek temas
  gösterilir. Dedektör, kör mesafeden sonraki **ilk** güçlü yankı kümesine bakar.
- **Ekran içeriği.** Yuvarlak görünür alan (yarıçap ≈ 240 px) içinde kalacak şekilde
  yerleşim: harita merkezi (240, 225), yarıçap 150 px; halkalar 37/75/112/150 px; alt şerit
  y = 396…426; başlık `C=1500 M/S`. Atış/emniyet/silahlandırma alanı yok; dokunmatik yok.
- **Ölçüm.** `ekran_baslatma` (0 iyi, `UINT32_MAX` saat yok, 1–36 adım hatası),
  `ekran_satir_alinan`, `ekran_satir_atlanan`, `ekran_satir_hz`,
  `ekran_cizim_sayisi`, `ekran_cizim_en_kotu_cevrim` (DWT), `ekran_butce_asimi`,
  `ekran_temas_kerteriz` (`UINT32_MAX`: yok), `ekran_temas_menzil_mm`.
  `olcum_oku.py --onayar fw-ekran` bunları `ekran` grubunda okur.

## 3. Koşturulan komutlar ve gerçek sonuçlar

### 3.1 Derlemeler

| Komut | Sonuç |
|---|---|
| `cmake --preset fw-release` + `cmake --build --preset fw-release` | Başarılı, uyarı yok. `ida_fw.elf`: FLASH 153 644 B, RAM 152 248 B, SRAM2 %100. |
| `cmake --preset fw-release -B build/fw-ekran -DIDA_DISPLAY=ON` + `cmake --build build/fw-ekran` | Başarılı, `-Werror` ile uyarı yok. `ida_fw.elf`: FLASH **171 520 B**, RAM **161 320 B**. |
| `cmake --preset fw-debug -B build/fw-ekran-debug -DIDA_DISPLAY=ON` + `--target ida_fw` | Başarılı (`-fanalyzer` dahil, uyarı yok). FLASH 172 464 B, RAM 161 320 B. |
| `cmake --preset fw-measure` + build | Başarılı. |
| `cmake --preset fw-measure -B build/fw-ekran-olcum -DIDA_DISPLAY=ON` + `--target ida_fw` | Başarılı (ölçüm + ekran alanları birlikte). |

Panel komut dizisinin 13 parametre bloğu, ST referans BSP'sindeki (`InitParam1`…`InitParam13`)
değerlerle sayı sayı karşılaştırıldı: hepsi aynı; `0xD6` bloğu referanstaki gibi 35 bayt
gönderilir (ilk 32 değer + 3 sıfır).

### 3.2 Testler

| Komut | Sonuç |
|---|---|
| `ctest -R "^fw\.bellek"` (fw-release, `IDA_DISPLAY=OFF`) | **8/8 geçti**: cekirdek, uygulama, saf, hal, deneme_yakalanir, deneme_baglanmaz, imaj, imaj_denetimi_yakalar. |
| `ctest -R "^fw\.bellek"` (build/fw-ekran, `IDA_DISPLAY=ON`) | **8/8 geçti** (aynı küme; ekranlı imajda da ayırma simgesi yok). |
| `python3 -I firmware/araclar/test_olcum_oku.py` | **8/8 OK** (ekran düzeni eklentisi dahil). |
| `python3 -I -B -m py_compile firmware/araclar/sahte_sim.py` | OK. |
| `EkranParti` çevrimdışı benzetimi (sahte seri, 200 pencere) | 10 satır, 30 DATA, 10 HEAD; en büyük pencere **817 B** ≤ 1 200 B; kuyruk boş; kredi 600'de doyuyor. DATA boyları 260/260/140 B (son parçada sıfır kırpma, A1-K51'in izin verdiği biçim). |
| `cmake --build --preset host-debug --target ida_fw_test_sonar_resim` | **Derleme başarılı; bağlama ortam hatasıyla düştü.** `test_sonar_resim.c` ve `sonar_resim.c` `-Wconversion -Werror` ile uyarısız derlendi; bağlayıcı şu hatayı veriyor: `ld: ... tapi error: malformed file ... libSystem.B.tbd:4:20: error: unknown architecture arm64e.x1-macos ...` ve `.../libm.tbd` aynı hata. Aynı hata **değişiklikten bağımsız** olarak mevcut `ida_fw_test_istatistik` hedefinde de oluşuyor (host-debug'daki 16:58 tarihli eski ikili dosyalar çalışıyor; `firmware.birim.ecc/rng/saglik` ctest ile geçti). Bu makinenin CommandLineTools SDK 27.2 / linker uyumsuzluğudur; kod hatası değildir. Bu nedenle `sonar_resim` Unity testleri ve `sonar_resim_ornek.ppm` **bu oturumda koşturulamadı**. |

### 3.3 `IDA_DISPLAY=OFF` imajının tabanla aynılığı

Görevdeki `arm-none-eabi-objcopy -O binary` + `cmp` adımı **çalıştırılamadı**: `objcopy`
çağrısı bu oturumda izin onayı istedi ve onaylanmadı (izinli araç kümesi dışında). Aynı işi
başka yoldan zorlamadım.

Yerine, yüklenen imajı oluşturan **bütün ayrılmış (SHF_ALLOC) ELF bölümleri** SHA-256 ile
`build/referans/taban-fw-release.elf` ile karşılaştırıldı:

```
.isr_vector, .text, .rodata, .data, .ARM.exidx  ->  fark YOK
```

Bu bölümler `objcopy -O binary` çıktısının tamamıdır; dolayısıyla ikili dosyanın bayt bayt aynı
olduğu **dolaylı olarak** gösterildi. Kesin kabul için mimarın `objcopy`/`cmp` adımını
izniyle koşması gerekir.

## 4. Kabul ölçütleri

| # | Ölçüt | Durum |
|---|---|---|
| 1 | `IDA_DISPLAY=OFF` `fw-release` ikilisi tabanla bayt bayt aynı | **Geçti (dolaylı)**: bütün ayrılmış ELF bölümleri taban ELF ile birebir; `objcopy`/`cmp` izin nedeniyle koşulamadı. |
| 2 | `IDA_DISPLAY=ON` ayrı dizinde derlenir, uyarısız bağlanır, `fw.bellek.*` geçer | **Geçti**: `build/fw-ekran`, uyarı yok; `fw.bellek` 8/8. |
| 3 | `host-debug`'da `sonar_resim` testleri ve mevcut firmware testleri geçer | **Denenmedi / ortam engeli**: bağlama SDK/linker hatası (bkz. §3.2). Testler derleniyor; mimarın uygun makinede `ctest -R "firmware.birim"` koşması gerekir. Eski ikili dosyalardan `firmware.birim.ecc/rng/saglik` geçti; `firmware.birim.istatistik` ikilisi bu oturumda yeniden bağlanamadığı için yok. |
| 4 | Kartta ekran, harita ve TEMAS; `S_kart`, ızgara kaçırması, çizim süresi | **Denenmedi** (mimar yapar). Bakılacaklar §6. |

## 5. Doğrulanmayan donanım varsayımları

1. **DSI renk kodu RGB565:** Panelin (HX8379C sınıfı) RGB565 video kipini kabul ettiği
   doğrulanmadı; ST BSP referansı ARGB8888/RGB888 kullanıyor.
2. **DSI saat hattı ters çevirme:** UM2967 s.27 notuna dayanarak
   `HAL_DSI_SetLanePinsConfiguration(..., DSI_CLK_LANE, ENABLE)` (WPCR0.SWCL) eklendi.
   **Referans BSP'de bu çağrı yok**; ters çevirmenin bu panelde gerçekten gerekli olup
   olmadığı ve bu bitin doğru yol olduğu **doğrulanmadı**.
3. **Saat/zamanlama:** PLL3 (M4 N125 P8 Q8 R24) ve DSI PHY PLL (N125 IDF4 ODF2) değerleri,
   LTDC zamanlaması (HSYNC 2, HBP 1, HFP 1, VSYNC 1, VBP 12, VFP 50, VACT 481; katman
   penceresi 1…481) ST DK BSP'sinden aktarıldı; kartta ölçülmedi. LTDC piksel saati hesabı
   ≈20,83 MHz'dir.
4. **SRAM3 ECC'si kapalı** varsayıldı; açıksa 460 800 B tampon sığmaz.
5. **Arka ışık:** PI6 giriş/pull-up (ST BSP) ve panel gücünün donanımda açık olduğu varsayıldı;
   `DSI_POWERON` (PI5) sürülmedi.
6. **Başlatma süresi:** Panel başlatma ≈401 ms + HAL PLL/DSI kilitlenme süreleri; IWDG 2 s
   içinde kaldığı varsayıldı, kartta `reset_cause` ile doğrulanmalı.
7. **TEMAS eşikleri** ayarlanmadı; yukarıdaki değerler tahmindir. Düz duvar yalnız açısal
   genişlik kuralıyla elenir; köşe/geometri kaynaklı kısa yanlış pozitifler olasıdır.
8. **Çizim bütçesi** 600 piksel ve 200 µs hedefi tahmindir; kartta DWT ölçümü yapılacak.
9. **GT911/dokunmatik** sürülmedi (kapsam dışı); panel TE kesmesi kullanılmadı.

## 6. Kart denemesinde nelere bakılacak

1. `firmware/araclar/yukle.sh fw-ekran` ile `build/fw-ekran/firmware/ida_fw.elf` yüklenir;
   kart sıfırlamasında ekran açılmalı, `reset_cause` normal olmalı (IWDG taşması yok).
2. `python3 -I firmware/araclar/olcum_oku.py --onayar fw-ekran --ham`:
   `ekran_baslatma == 0`, `ekran_satir_alinan` artıyor, `ekran_satir_hz` ≈ 10,
   `ekran_cizim_en_kotu_us` ≤ 200, `ekran_butce_asimi == 0` (değilse bütçe küçültülür).
3. `python3 -I firmware/araclar/sahte_sim.py ekran --sure 600 --olcum fw-ekran`:
   dönen tarama, halkalar/metre etiketleri, tarama çizgisi, havuz duvarları ve dar cismin
   TEMAS işareti + `KERTERIZ`/`MENZIL` görünmeli. Çıktıda `gonderilen.satir`,
   `gonderilen.head`, kart `sayac.ping360_incomplete`, `batch_incomplete`,
   `member_overflow` değerleri okunur.
4. Ekran açık/kapalı aynı yükte `S_kart` en kötü, adım/tick en kötü, ızgara kaçırması ve
   pencere başına kesme süresi karşılaştırılır (01 §2.12; K7). Ekran açıkken DSI/LTDC AHB
   yükü `S_kart`'ı büyütüyorsa kalite kademesi değil, çizim bütçesi/alanı küçültülür.
5. USART1 `usart_hz`/`brr`, kalıcı bellek `boot_count`/parametre kaydı ve oturum sayaçları
   ekran açıkken değişmemeli.
6. Fiziksel görünür daire: yazıların ve haritanın çember dışına taşmadığı, tarama
   dilimlerinde moiré boşluk olmadığı gözle denetlenir.

## 7. Açık noktalar / rapora not

- `host-debug` bağlama engeli bu dilimin koduyla ilgili değildir; ancak kabul ölçütü 3 bu
  oturumda kapanmadı. Mimar uygun bir makinede `ctest -R "firmware.birim"` koşmalı; PPM örneği
  o koşuda `build/host-debug/sonar_resim_ornek.ppm` olarak üretilir.
- Taban ikili karşılaştırmasında izinli araç kümesi `objcopy`'yi kapsamadı; kesin `cmp` adımı
  mimarda.
- `sahte_sim.py ekran` kipinin kartla ilk koşusu yapılmadı; seri bütçesi ve kredi hesabı
  yalnız çevrimdışı benzetimle sınandı.
