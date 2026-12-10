# W6 kayalık deniz tabanı uygulama raporu

## Teslim ve geometri

`assets/kayalik/` içinde `manifest.json`, `ida0.glb`, `torpido_ida0.glb` ve `deniz_tabani_kayalik.glb` üretildi. Araç ve zorunlu eş varlığı A7-K03 gereği aynı dizindedir ve `acik_su` karşılıklarıyla bayt bayt aynıdır. Kümede hedef varlığı yoktur. Üretim girişi `viz/arac/model-uret/uret.py --kume kayalik`, sahne geometrisi `viz/arac/model-uret/kayalik.py` ve sabit tohum 52'dir. Açık su üretimi mevcut komutuyla çalışır. [Görev belgesi](../W6-taban-kayalik.md) · [A7](../../sozlesmeler/A7-sahne.md)

Eksenler kuzey, doğu ve aşağıdır (A7-K14). Statik REF pozu `[0, 0, 8]` m, yönelimi birim kuaterniyondur. Dışa aktarılan kum ağının yatay alana göre ağırlıklı ortalama dünya derinliği 8,000001 m'dir. Orijin kesişimi 8,0005 m'de, A5-K36'nın 1 mm toleransı içindedir. Aşağıdaki yerleşimler, üreteçteki çapalar ve dışa aktarılan GLB konumlarından doğrulandı. [Üreteç](../../../viz/arac/model-uret/kayalik.py) · [Senaryo](../../../scenarios/sonar-kayalik.toml) · [A5](../../sozlesmeler/A5-senaryo.md)

| Kimlik | Gerçekleşen konum (K, D), m | Boyut veya dünya derinliği |
|---|---|---|
| T0 | Her iki eksende −50…+50 | 100 × 100 m. Güney ve kuzey kenarları sırasıyla 7,416 ve 8,616 m derinlikte. |
| T1 | (28, 18) | Yarıçap 8 m, eğimli tabandan 1,5 m kabarıklık. Merkez 6,841 m derinde. |
| T2 | (8, 22) | Yarıçap 6 m, eğimli tabandan 1,2 m çöküntü. Merkez 9,297 m derinde. |
| K1 | (14, 10) | Plan sınırları K 12…16, D 8,5…11,5 m. Yerel kumdan 3 m yükselir, en sığ nokta 5,164 m. |
| K2 | (22, −6) → (30, 6) | Beş örtüşen kaya. Sırt eksenine izdüşüm 14,422 × 2,000 m, yerel kumdan en çok 2 m yükselir. |
| K3 | (6, −12) çevresi | Altı kaya, yerel kumdan 0,55–1,20 m yükselir. Plan sınırları K 4,375…7,675, D −13,425…−10,739 m. |
| B1 | (18, −14) | 91 demet. Görsel sınır kutusu yatayda 9,891 × 7,870 m. Kart boyları 0,42–0,80 m aralığından seçildi. |
| B2 | (12, 14), (26, 0), (32, 10) | Üç öbek. Merkez kartlarının çapı 1,50 m, boyu 1,04 m. Her öbek için üç akustik perde. |

Orijinin 4 m çevresi kaya ve bitkiden arındırılmıştır. Dışa aktarılan bütün kaya ve bitki köşelerinin kuzey koordinatı en az 4,375 m'dir. [GLB](../../../assets/kayalik/deniz_tabani_kayalik.glb)

### Ağ bütçesi ve malzemeler

Kum ve kaya için ayrı görsel ve `SON_*` düğümleri aynı glTF ağını paylaşır. Bitki perdeleri görsel kartlarla aynı köklere yerleşir ve üçgen tabanlı bir vekil kullanır. A7-K27 uyarınca sonar, statik varlığın altı `SON_*` ağını kullanır. A7-K26 ve K56 için `COL_taban` kapalı, dışbükey bir kaynak kutusudur ve REF ışını kutuya yerel 0,5 mm'de değmektedir. Araç fiziğinde kayalık teması bu varlıklarla devreye girmez. [A7](../../sozlesmeler/A7-sahne.md) · [Sonar yükleyicisi](../../../sim/senaryo/src/sonar_yukleyici.cpp) · [Fizik temas tanımı](../../../sim/fizik/include/ida/fizik/parametreler.hpp)

| Parça | Görsel üçgen | Akustik üçgen |
|---|---:|---:|
| Kum (T0–T2) | 20.000 | 20.000 |
| K1 | 80 | 80 |
| K2 | 400 | 400 |
| K3 | 480 | 480 |
| B1 | 546 | 273 |
| B2 | 114 | 9 |
| **Toplam** | **21.620** | **21.242** |

`COL_taban` ek olarak 12 üçgendir. Sayımlar GLB indeks erişimcilerinden alındı. Akustik ağ 40.000 üçgenlik görev bütçesinin %53,1'ini kullanır. Dışa aktarılan float32 köşelerde, normal bileşenleri 10⁻⁶ ve düzlem uzaklığı 0,1 mm adımla nicemlenince 2.024 eş düzlemli küme sayıldı. Yükleyici ağları tek statik gövde ve tek BVH altında toplar. Üçgen üst sınırı `UINT32_MAX / 2` ve küme kimliği `uint32_t`'dir. 1 cm saçıcı hücrelerde bu geometri için mutlak indis yaklaşık 7.100'ün altında kalır, indis doyurma sınırı 1.073.741.823'tür. Hücre tablosu ışın sayısına göre açılır ve bir ışın en çok bir hücre ekler. SIL koşusunda kuyruk, teslim deposu ve tampon taşmaları sıfırdı. Bu kapsamda C++ değişikliği gerekmedi. [Ağ sahnesi](../../../sim/sonar/src/ag_sahnesi.cpp) · [Sahne arayüzü](../../../sim/sonar/include/ida/sonar/sahne.hpp) · [Demet](../../../sim/sonar/src/demet.cpp)

| A7 malzemesi | Geri saçılım μ | Geliş yasası | Ayna Rₛ | Pürüzlülük γₚ | Dayanak |
|---|---:|---|---:|---:|---|
| `taban_kum` | 0,02 | `cos1` | 0,4 | 0,8 | Açık su ile aynı tahmin |
| `kaya` | 0,04 | `lambert_cos2` | 0,6 | 0,6 | Açık su ile aynı tahmin |
| `bitki` | 0,006 | `lambert_cos2` | 0,05 | 0,95 | Tahmin, manifestte «yer tutucu; ölçüm değil» |

Üçgen malzemesi glTF temel öğesinden A7-K28 ile atanır. Sade kademe μ ve geliş yasasını kullanır. Bitki için daha zayıf dönüş bu iki katsayı ve seyrek perdelerle temsil edilir. Ayna ve pürüzlülük değerleri manifestte tanımlıdır. [Kayalık manifesti](../../../assets/kayalik/manifest.json) · [Açık su manifesti](../../../assets/acik_su/manifest.json) · [Sahne arayüzü](../../../sim/sonar/include/ida/sonar/sahne.hpp)

## SIL kabulü

`scenarios/sonar-kayalik.toml` yüzeyde konum kestirimi için GNSS açıkken başlar. Görev 6 m'ye dalış, K1 yönünde 10 m uzunluğunda tanımlı yerel seyir ve yüzeye çıkıştır. Senaryo doğrulayıcısı 0 hata ve 3 uyarı verdi. Uyarılar iki sonarın varsayılan soğurma formülü ve mevcut acil durdurma başlangıç varsayımıdır. Hazır ikili iki koşuda da 0 çıkış kodu, `görev tamamlandi` ve `çalıştırma geçersiz 0x0` bildirdi. Her koşuda üç olay uygulandı ve hiçbiri reddedilmedi. Kayalık koşuda kayıtlı en büyük araç derinliği 6,010 m (44,15 s), son derinlik 0,043 m (140 s) oldu. [Senaryo](../../../scenarios/sonar-kayalik.toml) · Ölçüm kaynağı `ida_sim` günlüğü ve `--csv`.

Geçici kökteki düz taban eşi aynı senaryo, araç ayarları, başlangıç, görev, süre ve tohumla koştu. Sadece küme ve özet `acik_su_sonar`a, statik varlık `deniz_ornek`e çevrildi. Yerel tabanı 3 m olan kutunun REF'i 5,0005 m'ye taşınarak orijin derinliği kayalıkla eşlendi. Her kümenin bir ölçümlü koşusu vardı. Python `time.perf_counter()` ile hazır sürecin başlatılmasından kapanışına kadar duvar süresi ölçüldü. Başlatma, yükleme ve iki CSV'nin yazımı süreye dahildir. Çıktılar geçici dizindeydi. [Düz taban manifesti](../../../assets/acik_su_sonar/manifest.json) · [Kayalık senaryo](../../../scenarios/sonar-kayalik.toml)

| Küme | Simülasyon süresi | SIL duvar süresi | Ping1D kaydı | Ping360 kaydı |
|---|---:|---:|---:|---:|
| `acik_su_sonar` | 140 s | 2,596 s | 2.800 | 2.074 |
| `kayalik` | 140 s | 4,130 s | 2.800 | 2.074 |

Bu tek ölçüm çiftinde fark 1,534 s, oran 1,59 kattır.

### Sonar kanıtı

Ping1D için `flags & 1` geçerli satırlar alındı ve pencereler `t_tx_ns` ile seçildi. Seyrin iki penceresinde araç yaklaşık 6 m derindeyken kayalıkta ortalama `mesafe_m` **5,75 cm arttı**, düz tabanda **0,89 cm azaldı**. Bu güzergâh K1'e doğru yaklaşır. Ping1D farkı, aşağı bakan sonarın seyrettiği kesimdeki taban eğimini gösterir. Kaynak `--csv` ve `--sonar-csv` teslim kayıtlarıdır.

| Gönderim penceresi | Kayalıkta ortalama araç derinliği | Kayalık Ping1D min / ort / maks | Düz taban Ping1D min / ort / maks |
|---|---:|---:|---:|
| 45–50 s | 5,990 m | 1,839 / 1,867 / 1,908 m | 1,840 / 1,863 / 1,896 m |
| 75–80 s | 5,998 m | 1,901 / 1,925 / 1,952 m | 1,828 / 1,854 / 1,875 m |

Her pencere ve kümede 100 geçerli Ping1D satırı vardır. Ping360 için iki sahnede aynı gönderim zamanı ve açıdaki 2.074 satırın 1.462'sinde CRC değişti. K1'e bakan huzmeyi doğrulamak için geçici üç ayrı kopyada sırasıyla yalnız `SON_kaya_buyuk`, `SON_cayir` veya `SON_calilar` ağ bağlantısı ve manifest rolü kaldırıldı. Kopyalarda GLB boyutu, GLB özeti ve senaryo manifest özeti güncellendi. Aynı tohumla K1 kopyasında **73**, B1 kopyasında **104**, B2 kopyasında **56** geçerli Ping360 satırının CRC'si değişti. Böylece kayalık taban eğiminin yanı sıra K1 ve her iki bitki grubunun da profilleri etkilediği doğrudan sınandı. Kaynak `--sonar-csv` teslim kayıtlarıdır.

| Gönderim | Ping360 baş açısı | Kayalık CRC | Yalnız K1 çıkarıldığında CRC |
|---|---:|---|---|
| 80,325 s (K1 sektörü) | 390 grad | `1424a214` | `9c0e973b` |
| 66,825 s (karşı sektör) | 190 grad | `c5c5f509` | `c5c5f509` |

Bu satırlarda araç baş açıları sırasıyla 44,86 ve 44,56 grad, derinlikleri 6,002 ve 5,994 m idi. Ping360 tarama açısı gövdeye göre verilir ve 200 grad yarım turdur. CSV profil baytlarını CRC olarak kaydeder, en güçlü yankının menzili bu kayıttan ölçülmedi. [Ping360 açı hesabı](../../../sim/sonar/src/sonar_kumesi.cpp) · [Sonar CSV tanımı](../../../sim/sunucu/BENIOKU.md)

## Diğer denetimler ve açık noktalar

- `python3 -B -I viz/arac/model-uret/uret.py --denetle`, aynı komutun `--kume kayalik` kipi ve `havuz.py --denetle` geçti. Araç ile eş varlık `cmp` ile doğrulandı. Mevcut varlık kümeleri ve senaryolar git farkına girmedi. [Üreteçler](../../../viz/arac/model-uret)
- Godot 4.7.2'nin mevcut A7 yükleyicisi başsız açılışta `assets/manifest.schema.json` ile yeni kümeyi doğruladı ve üç varlığı yükledi. Kayalık tabanın örneğinde altı görünür ağ ve varsayılan olarak gizli yedi `COL_*` / `SON_*` rol ağı sayıldı. Mevcut `varlik_testi.gd` 25/25 geçti. Test kopyasının geçici dosya dizini TMPDIR'a alındı. [Godot yükleyicisi](../../../viz/proje/betikler/varlik_yukleyici.gd) · [Varlık testi](../../../viz/proje/test/varlik_testi.gd)
- `python3 tools/denetim/belge-denetimi.py` 0 bulguyla, `python3 tools/denetim/test/belge_denetimi_test.py` 22/22 ile geçti. C++ test paketi bu çalışma ağacında koşulmadı. Simülatör ve doğrulayıcı için verilen hazır ikililer kullanıldı. Windows, HIL, canlı A2 oturumu ve pencere içi görüntü doğrulanmadı. [Belge denetimi](../../../tools/denetim/belge-denetimi.py)
- Mimarın değerlendirmesine kalanlar, ölçümsüz bitki malzemesinin kalibrasyonu ve tek macOS ölçümünden sonra 40.000 üçgenlik tahmini bütçenin hedef Windows sisteminde doğrulanmasıdır. İleride kayalarla fiziksel temas istenirse geometriyi kullanan fizik uygulaması ayrı iş gerektirir. [Görev sınırları](../W6-taban-kayalik.md) · [Fizik temas tanımı](../../../sim/fizik/include/ida/fizik/parametreler.hpp)
