# W5-kart-ekran-2 — kart sonar ekranının yeni sürümü: kart derlemesi ve kart denemesi

| | |
|---|---|
| Yapan | `ida-hafif-uygulayici` (Sonnet), mimar oturumunun isteğiyle; doğrulama işidir, kaynak koda dokunulmadı |
| Tarih | 2026-12-01 |
| Kart | STM32U5A9J-DK, tek kablo (ST-LINK sanal seri portu); önceki ekranlı sürümün üzerine yüklendi (K38) |
| Kaynak | `claude/fable-improvements-review-124bc4` dalının ucu `2e85b71` + commit edilmemiş `firmware/app/sonar_resim.{c,h}` (Gemini 4 Neon'un yazdığı sürüm; `docs/gorevler/inceleme/W5-kart-ekran-2-rapor.md`). Ölçüm bloğundaki `fw_git` = `0x2E85B718` |
| Makine | Apple Silicon Mac; ölçüm sırasında başka işler (derleme, test) aynı makinede koşuyordu: yük ortalaması 3–5 (denemeden önce `uptime` ile 4,8 / 3,7 / 3,4 ve 2,5 / 2,9 / 3,1 görüldü). Rakamlar bu yük altında alınmış tek koşuluk ön değerlerdir |

Bu elle yapılmış bir denemedir; kabul testi değildir (K35: test koşturulmadı). Ölçümler tek koşuya aittir; en kötü değerler tek örnektir, ortalama ya da dağılım olarak yorumlanmaz. Ham çıktılar ve geçici betikler (RGB565 → PNG çevirici, zaman çizelgeli çekim sarmalayıcısı) depoya girmedi.

## 1. Derleme (kart)

Yapılandırma `CMakePresets.json`'daki `fw-release` ile, ayrı derleme dizinlerinde (`build/fw-ekran-2`, `build/fw-kapali-2`); araç zinciri `ortam.sh`'in bulduğu GNU Tools for STM32 14.3.rel1 (14.3.1):

```
cmake --preset fw-release -B build/fw-ekran-2  -DIDA_DISPLAY=ON
cmake --preset fw-release -B build/fw-kapali-2 -DIDA_DISPLAY=OFF
cmake --build build/fw-ekran-2 ;  cmake --build build/fw-kapali-2
```

| | `IDA_DISPLAY=ON` | `IDA_DISPLAY=OFF` |
|---|---|---|
| Derleyici uyarısı / hatası | 0 / 0 | 0 / 0 |
| `.text` | 182 712 B | 158 532 B |
| `.data` | 92 B | 92 B |
| `.bss` (SRAM3 çerçeve tamponu hariç) | 183 400 B | 168 608 B |
| Ekran farkı (ON − OFF) | `.text` +24 180 B, `.bss` +14 792 B | |

Notlar:
- `sonar_resim.c` `-Wall -Wextra -Wconversion -Wdouble-promotion -Wfloat-conversion -Wshadow -Werror -pedantic-errors -Wstack-usage=1024` ile derlendi (derleme komutu `compile_commands.json`'dan okundu); `-Werror` açık olduğundan uyarı sayısı 0 aynı zamanda "derlendi" demektir. `-fstack-usage` raporunda en büyük çerçeve `ida_ekran_resim_adim` 128 B, `kayma_hesapla` 88 B, `kaplama_kur_bantlar` 72 B (sınır 1 024 B).
- Önceki inceleme belgesindeki boyutlar (`.text` 171 424 / `.bss` 177 680, ON; 153 548 / 168 608, OFF) eski bir tabana (`557a22d`) aittir; arada başka işler de birleşti, mutlak sayılar karşılaştırılmaz. Ekran farkı karşılaştırılabilir: önceki ON − OFF `.text` +17 876 B, `.bss` +9 072 B; şimdi +24 180 B ve +14 792 B (`.bss` farkındaki +5 720 B, Gemini raporunun ek bellek tahminiyle (yaklaşık 5,5 KB) uyumlu).
- **`IDA_DISPLAY=OFF` imajı:** değişen dosyalar yalnız `firmware/app/sonar_resim.{c,h}`; bunlar OFF derlemesine bağlanmıyor (`ida_fw.map`'te `sonar_resim` geçmiyor; `main.c`'deki include `#if defined(IDA_DISPLAY)` içinde). Bu bir kod yolu denetimidir; **önceki bir OFF imajıyla bayt bayt karşılaştırma bu işte yapılmadı**.

## 2. Var olan test dosyası derleniyor mu (koşturulmadı)

Evet. Ayrı dizinde (`build/host-ekran-2`, `host-release` ön ayarı; `build/host-release`'e dokunulmadı; Xcode SDK'sı `-DCMAKE_OSX_SYSROOT` ve `SDKROOT` ile verildi):

```
cmake --preset host-release -B build/host-ekran-2 -DCMAKE_OSX_SYSROOT=<Xcode MacOSX.sdk>
cmake --build build/host-ekran-2 --target ida_fw_test_sonar_resim
```

`firmware/test/test_sonar_resim.c` yeni başlıkla değişmeden derlendi ve bağlandı (`ida_fw_test_sonar_resim`, 89 368 B). `test_sonar_resim.c` ve `sonar_resim.c`'nin nesneleri silinip yeniden derlendiğinde derleyici uyarısı çıkmadı; tek uyarı bağlayıcının "ignoring duplicate libraries: libida_link.a" satırıdır (bu işin dışında, önceden de bulunan bir CMake bağlama sırası notu). Test **koşturulmadı** (K35). Gemini'nin notu: testteki `piksel_merkez` işlevi eski harita merkezini `(240, 225)` varsayıyor; testler yeniden açılırsa uyarlanması gerekir (kodda doğrulanmadı).

## 3. Yükleme

`firmware/araclar/yukle.sh fw-ekran-2`: fabrika yedeği denetimi geçti, "Download verified successfully", yazma 2,0 s + doğrulama 0,6 s, ELF SHA-256 başı `68419fa33611d5ae`. İlk denemede başarılı (ST-LINK ya da kart sorunu yok). Yükleme sonrası kartın ekran belleği ST-LINK ile okundu (aşağıda `kart_bos_acilis.png`): açılış ekranı `VERI YOK`.

## 4. Yapay veriyle kart ölçümü (`sahte_sim.py ekran --sure 120 --olcum fw-ekran-2`)

Aynı tool, kodda değişiklik yok; koşu sırasında kartın ölçüm bloğuna ya da çerçeve tamponuna dokunulmadı (müdahalesiz ölçüm). Önceki sütun `W5-kart-ekran-inceleme.md` "İkinci kart denemesi" (40 s, düzeltmelerden sonraki eski ekran kodu); "1. deneme" sütunu aynı belgenin ilk kart denemesi (60 s, ekran açık).

| Ölçüm | Önceki deneme(ler) | Bu deneme (120 s) |
|---|---|---|
| İşlenen parti / eksik / birleşen | 8 240 / 0 / 0 | 24 240 / 0 / **1** (`batch_merged` 1, `member_overflow` 1) |
| 200 Hz ızgara kaçırması | 0 | 0 (ızgara gecikmesi en kötü 1 248 µs; bütçe aşımı: adım 0, tick 0) |
| CRC hatası / sıra boşluğu | 0 / 0 | 0 / 0 (PC tarafında da CRC 0, atlanan bayt 0) |
| Sonar satırı gönderilen / alınan / atlanan | 412 / 412 / 0 | 1 212 / 1 212 / 0 |
| Ekran başlatma kodu | 0 | 0 |
| **Çizim dilimi en kötü** | 295 µs | **462 µs** |
| **200 µs üstü dilim** | 420 / 11 800 (%3,6) | **6 823 / 31 800 (%21,5)**; yalnız oturum sırasındaki ≈ 24 240 dilime oranla ≈ %28 (boştaki dilimler çok kısa) |
| S_kart en kötü | 1 455 µs (1. deneme) | 1 822 µs |
| Çekirdek adımı en kötü | 1 161 µs (1. deneme) | 1 170 µs |
| Ana döngü turu en kötü | 1 762 µs (1. deneme) | 1 706 µs |
| Ana yığın en yüksek | n/a | 3 360 B / 16 384 B |

Okumalar:
- **B8 (çizim dilimi hedefi) kapanmadı, kötüleşti.** Gemini raporu en kötü dilimi ≈ 70 µs olarak tahmin etmişti (tahmin, ölçülmemişti); kartta ölçülen 462 µs, önceki 295 µs'nin de üstünde ve 200 µs hedefini aşan dilimlerin oranı yaklaşık beş-altı kat arttı. Neden ayrıştırılmadı (hangi iş parçasının, `satir_basla`'nın mı yoksa kama/izin mi pahalı olduğu bilinmiyor; dilim başına süre histogramı ölçüm bloğunda yok, yalnız en kötü ve sayaç var).
- Etki: 200 Hz ızgara kaçırması yok, çekirdek adımı ve tick bütçe aşımı yok, yeni CRC/boşluk yok. Yani bu koşuda gerçek zamanlı çekirdeği etkilemedi; ama hedef (200 µs) tutmuyor ve bu tek koşuya dayanıyor.
- `batch_merged 1`: tek birleşme; önceki denemelerde 0. Nedeni araştırılmadı; makine yüklüydü ve PC tarafı Python'dur (çıkarım: PC tarafı gecikmesi, doğrulanmadı).
- Satır alımı kayıpsız, `ATL:0` (atlanan 0).

## 5. Ekran belleği okumaları (yapay veri ve gerçek sim)

Yöntem: `STM32_Programmer_CLI -c port=SWD mode=HOTPLUG -u 0x200D0000 0x70800 <dosya>` (SRAM3, 460 800 B, RGB565 küçük uçlu, 480 × 480; işlemci durdurulmaz; her okuma ≈ 1,2 s). Kısa bir Python betiği RGB565'i PNG'ye çevirdi. Okuma ekran belleğidir, **fiziksel panelin fotoğrafı değildir**; yuvarlak panelin kırpılması ve ışık hâli görülmedi. Akan görüntüde okuma boyunca satırlar farklı anlardandır (bellek yukarıdan aşağı okunur): tarama çizgisinde ve izlerde okuma sınırında hafif kayıklık görülebilir; bu ekran kusuru değil okuma yöntemidir.

Duruk görüntü için depoya girmeyen geçici bir sarmalayıcı (`sahte_sim.py`'nin `EkranParti`'sini içe aktarır) kullanıldı: 26. saniyeden sonra sonar satırı hızını 1/s'ye indirdi, 37. saniyeden sonra satırı tamamen kesti (oturum ve 200 Hz partiler sürdü). Ölçüm tablosu bu çekimden alınmadı (SWD okumaları ölçümü bozabilir).

Görüntüler `docs/olcumler/W5-kart-ekran-2/` altında:

| Dosya | Ne | Görülen |
|---|---|---|
| `kart_bos_acilis.png` | yükleme sonrası ilk durum, oturum yok | `BAGLANTI: IDLE`, `MENZIL --`, `VERI YOK` / `SONAR BEKLENIYOR`, `DIP --`, `SAT:0/S ATL:0`; yazılar okunuyor, başka piksel yok |
| `kart_akis.png` | yapay akış sürerken (22. s) | Dolu kutupsal harita (lacivert arka plan, mavi gürültü tabanı, camgöbeği havuz duvarları kesintisiz; duvar yayı kesik değil), 4 halka (0.56 / 1.12 / 1.68 / 2.25M etiketleri 45° ışını boyunca, soluk), tarama çizgisi ve sönen iz, turuncu temas halkası ve `78° 0.48M` etiketi, üstte `BAGLANTI: AKTIF` ve `MENZIL 2.25M`, altta `DIP 1.53M` ve `SAT:9/S ATL:0` |
| `kart_duruk_a.png`, `kart_duruk_b.png` | satır hızı 1/s iken iki okuma (29. ve 33. s) | Aynı sahne; her ikisinde tarama çizgisi (iki ucu da) ve sönen iz yerinde, `90° 0.54M` temas halkası ve etiketi yerinde (B11: iki okumada da kaybolma görülmedi); etiket kutuları koyu dikdörtgen olarak veriyi küçük bir yerde kapatıyor |
| `kart_veri_yok_acik_oturum.png` | satırlar kesildikten ~4 s sonra, oturum açık (41. s) | `BAGLANTI: AKTIF`, `MENZIL --`, `VERI YOK`; halka, etiket ya da harita artığı yok. Altta `DIP 0.76M` (Ping1D akıyordu) |
| `kart_veri_yok.png` | 120 s'lik ölçüm koşusu bitip oturum kapandıktan sonra (akış bitti) | `BAGLANTI: IDLE`, `MENZIL --`, `VERI YOK`; harita ve halkalar tamamen temiz; **altta eski `DIP 0.98M` değeri duruyor** (aşağıda gözlem 1) |
| `kart_sim_sonar.png`, `kart_sim_sonar_118.png` | gerçek `ida_sim` sonar akışı, araç dalmışken (≈ 98. ve 118. s; `DIP 2.68M`) | `MENZIL 49.9M`, halkalar 12.4 / 24.9 / 37.4 / 49.9M, tarama çizgisi merkezden kenara, havuz yankıları merkezdeki ≈ 45 piksellik daire içinde seyrek noktalar; `SAT:14–15/S ATL:0` |
| `kart_sim_sonrasi_veri_yok.png` | sim kapanışından sonra | 49.9M halkaları ve etiketler tamamen silinmiş; `VERI YOK`; altta eski `DIP 2.72M` |
| `kirpma_*.png` | büyütülmüş kırpmalar (5–8×) | tarama çizgisi ve izi; 45° etiketler ve temas; gerçek sim sonarının merkezi |
| `onizleme_1_bos.png`, `onizleme_3_havuz.png`, `onizleme_4_acik_su.png`, `onizleme_5_temas.png` | mimarın bilgisayar önizlemesi (karşılaştırma için) | `onizleme.c`'nin yapay ve daha zengin sahneleri; kart görüntüleri bunlarla birebir aynı veri değildir |

Sayısal piksel denetimleri (RGB565 tamponunda):
- **B10 (VERI YOK artıkları):** dört `VERI YOK` karesinde (`kart_bos_acilis`, `kart_veri_yok_acik_oturum`, `kart_veri_yok`, `kart_sim_sonrasi_veri_yok`) arka plan rengi (`0x0064`) dışında piksel yalnız altı yazı bandında: `y` 32–38, 44–57, 220–240, 248–254, 417–430, 437–443. Dış halka, çentikler ve `2.25M` / `49.9M` etiketlerinden artık piksel yok. Sim sonrası kare, 49.9M ölçeğinden dönüşü de kapsıyor.
- **Yuvarlak panel sınırı:** akış karelerinde çizilen en uzak piksel merkezden 212,9 px (yazı bandı, `x`=192, `y`=32); `r > 240` piksel yok. Yani çizilen her şey görünür dairenin (yarıçap 240) içinde; panelin gerçek çerçevesi ve görünür yarıçapı doğrulanmadı.
- **B11 (tarama çizgisi / TEMAS):** yapay akıştan alınan üç okumanın üçünde de tarama çizgisi ve TEMAS işareti vardı; gerçek sim akışında temas yoktu (`temas_kerteriz` = yok). Üç okuma, önceki denemedeki 1/2 başarısızlığı çürütmez; panelde titreme olup olmadığı doğrulanmadı.

## 6. Gerçek `ida_sim` sonar akışıyla kart denemesi

Önce `cp build/host-release/sim/sunucu/ida_sim build/ida_sim_ekran` (`build/host-release` başka işlerce yeniden derleniyordu; kopya üzerinde çalışıldı). Senaryo dosyası `scenarios/gorev-havuz-hil.toml` olduğu gibi `--sonar` ile reddedildi: `A7 EKSIK_VARLIK: küme ornek, varlık havuz_ornek: dosya yok: assets/ornek/havuz_ornek.glb` (çıkış kodu 4; `W5-canli-uctan-uca.md`'de de yazılı olan aynı sınır). Bu yüzden, depodaki senaryoya dokunmadan, geçici (depoya girmeyen) bir kopya kullanıldı: `--kok` ile geçici bir kök dizin (`scenarios/` kopyası ve `assets/` bağı); kopyada yalnız `varliklar.kume = "havuz"`, `manifest_ozeti` (havuz manifestinin özeti, `scenarios/sonar-havuz.toml`'daki değer) ve `[kalite] sonar = "sade"` değiştirildi (araç, görev öğeleri, olaylar aynı). Görev: yüzeyde iki yol noktası, 1,5 m'ye dalış, su altı yol noktası, yüzeye çıkış; `ARM` 10 s, `AUTO` 10,5 s. `--a3-port` ve `--a2-port` verilmedi; panel ve 3B açılmadı; atış kontrol, silahlandırma fişi, emniyet pimi, acil durdurma denenmedi.

```
ida_sim_ekran --kok <geçici kök> --senaryo scenarios/gorev-havuz-hil.toml --sonar --seri <aygıt> --csv <geçici> --sonar-csv <geçici>
```

(Süre 150 s'ye `timeout -s TERM` ile sınırlandı.)

**1. koşu (152 s; 98. ve 118. saniyede ST-LINK ile ekran belleği okundu).** `ida_sim` kapanış özeti: parti 30 387, kaçırılan 0, geç yanıt 0, yinelenen 0, kopma 0; sonar: Ping1D 3 039, Ping360 2 250 kayıt, kayıp 0, kuyruk/teslim/tampon taşması 0; yanıt süresi p50 / p99 / en çok 1,883 / 2,735 / 4,780 ms; TF periyodu en az / ort / en çok 2,501 / 5,000 / 8,156 ms; sim gecikmesi 499, son tarih kaçırma 0; kartın çalıştırma oturumunda karttan gelen: CRC 0, atlanan bayt 0, sıra boşluğu 60; eşzamansız güvenli çıktı 31; **çalıştırma geçersizliği `0x424`** (`W5-canli-uctan-uca.md` §5 madde 2'deki bilinen, ayrıştırılmamış durumla aynı; ekranla ilgisi araştırılmadı). Görev tamamlandı. Atış kontrolü durumu: `state 0` (`SAFE`).

**2. koşu (müdahalesiz; kartı sıfırlayıp 125 s).** SWD okuması yapılmadı. `ida_sim`'in kapanış özeti **alınamadı** (süre aşımı `timeout` TERM'ünden sonra çıktı dosyası ve CSV oluşmadı; nedeni araştırılmadı; kartın sayaçları koşunun yapıldığını gösteriyor).

Kart ölçüm bloğu (sıfırlamadan sonra; çizim dilimi sayaçları sıfırlamadan beri):

| Ölçüm | 1. koşu (iki ekran belleği okuması dahil) | 2. koşu (müdahalesiz) |
|---|---|---|
| Parti / eksik / birleşen / ızgara kaçırması | 30 387 / 0 / 0 / 0 | 24 986 / 0 / 0 / 0 |
| CRC hatası, sıra boşluğu (kart alım tarafı) | 0, 0 | 0, 0 |
| Sonar satırı alınan / atlanan | 2 250 / 0 | 1 850 / 0 |
| **Çizim dilimi en kötü** | 576,9 µs | **577,0 µs** |
| **200 µs üstü dilim** | 5 390 / 33 400 (oturum dilimlerine oranla ≈ %17,7) | 4 477 / 26 600 (≈ %17,9) |
| Ana döngü turu en kötü | 2 120 µs | 2 234 µs |
| S_kart en kötü | 1 920 µs | 2 028 µs |
| Çekirdek adımı en kötü | 1 376 µs | 1 376 µs |
| `nvic_yeniden` (SWD bağlantılarının NVIC'i sıfırlaması) | 131 | 0 |

Okumalar: Gerçek sim akışında çizim dilimi en kötüsü yapay akıştakinden yüksek (577 µs) ve SWD okumalarından bağımsız (iki koşuda aynı); 200 µs üstü oranı ≈ %18. Izgara kaçırması, CRC hatası ya da atlanan satır yok. Ana döngü turu ve S_kart önceki denemelere göre büyüdü (S_kart 1 455 → 1 822–2 028 µs; ana döngü turu 1 762 → 1 706–2 234 µs; hepsi tek koşuluk en kötü değerler ve makine yüklü). Bu büyümenin ekran kodundan mı, PC tarafı zamanlamasından mı geldiği ayrıştırılmadı; S_kart'ın izin verilen sınırı bu işte kontrol edilmedi.

## 7. Gözlemler (görsel kusurlar ve notlar)

1. **`VERI YOK` ekranında eski `DIP` değeri kalıyor.** Oturum kapandıktan sonra (`BAGLANTI: IDLE`, `MENZIL --`) alt şeritte son Ping1D mesafesi (`DIP 0.98M`, sim sonrası `DIP 2.72M`) beyaz renkte duruyor; açılışta `DIP --` idi. Durum alanları `firmware/app/main.c`'den geliyor (`ekran_ping1d_var` / `ekran_ping1d_cm`); bu işin kapsamında `main.c` yok, mimara bilgi olarak. Yanıltıcı: eski değer taze veri gibi okunabilir.
2. **Menzil etiketlerinin koyu zemin kutuları** (`0.56M`, `1.12M`, `1.68M`) harita üzerinde dikdörtgen koyu leke olarak görünüyor; küçük bir görsel ödün.
3. **Gerçek sim sonarı seyrek.** `MENZIL 49.9M` ölçeğinde 25 m × 12,5 m havuz merkezdeki ≈ 45 piksellik bir daireye sığıyor ve yankılar noktalar hâlinde (sim sonarının yankı modeli "sade" kademede seyrek; ekranın kama doldurması bu veriyle belli olmuyor). Ölçek kartın aldığı Ping360 menziline göre ayarlanıyor; ekran kusuru olarak değerlendirilmedi.
4. Üç yapay akış karesinde harita dairesi içinde 31–38 farklı renk sayıldı (32 kademeli palet + kaplama renkleri); yazılar, yazı tipinin `^` konumundaki derece halkası dahil, okunuyor.

## 8. Doğrulanmayanlar

- **Fiziksel panel görüntüsü yok.** Hiçbir görüntü panelden alınmadı; görüntüler çerçeve tamponunun okumasıdır. Kullanıcının panele bakması gerekir: renkler (RGB565 → DSI RGB888 yolu; B2), saat hattı ters çevirme sabiti (B3), yuvarlak maskenin gerçek kırpması, titreme.
- B8 (çizim dilimi) hedefi tutmuyor; kök neden ölçülmedi. B11'in panelde titreme olarak görünüp görünmediği doğrulanmadı.
- `IDA_DISPLAY=OFF` imajının önceki imajla bayt eşitliği bu işte yapılmadı (yalnız kod yolu denetimi).
- Uzun süreli koşu (>150 s), Windows derlemesi, birden fazla koşuyla tekrarlanabilirlik denenmedi; tüm rakamlar yüklü makinede tek koşudur.
- 2. gerçek sim koşusunun `ida_sim` kapanış özeti alınamadı.
- Testler koşturulmadı (K35); yalnız derlendi.

## 9. Son durum

Kartta `IDA_DISPLAY=ON` yeni sürüm yüklü ve çalışıyor (son sıfırlama sonrası `BOARD_HELLO` alındı; oturum yok, ekran `VERI YOK`).
