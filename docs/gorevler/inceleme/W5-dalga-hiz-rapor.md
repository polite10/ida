# W5-dalga-hiz (S) ölçüm raporu

## Ölçüm düzeni

Apple Silicon, AppleClang 17, `host-release`, `ida_sim` hedefi. SIL koşuları depo kökünden `--sil-hiz 0` ile yapıldı. Süreler `/usr/bin/time -p` çıktısındaki duvar süresidir. Önceki ikili kod değişikliğinden önce aynı CMake yapılandırmasıyla derlenip kopyalandı.

Yerel derlemede CPM, Unity ve pymavlink için depoda sabitlenmiş SHA-256 özetleriyle eşleşen mevcut arşivler kullanıldı. Mevcut statik zstd kitaplığının derlendiği sürümle uyum için bu araca özel CMake önbelleğinde `CMAKE_OSX_DEPLOYMENT_TARGET=16.0` verildi. Son `cmake --build build/host-release --target ida_sim` sıfır uyarı ve sıfır hatayla bitti. Test koşturulmadı.

`build/w5-dalga-hiz/` altındaki 12 s'lik iki girdi, `scenarios/gorev-acik-su-3b.toml` kopyasından üretildi. Çalıştırma süresi 12 s, sondaki DISARM zaman damgası 11,9 s yapıldı. Dalgalı kopyaya JONSWAP, `hs = 0.15`, `tepe_periyodu_ns = 3_000_000_000` ve A5-K37'nin zorunlu tuttuğu yön için `yon = 0.0` (kuzey) girildi. Diğer dalga alanları A5 varsayılanlarından geldi. Sayaç koşularında 2 s'lik kopyaların zamanlanmış olay listesi çıkarıldı. Geçici dosyalardan göreli araç başvurusu çözülebilsin diye `scenarios/ida0.toml` aynı ölçüm dizinine kopyalandı. [A5-senaryo.md](../../sozlesmeler/A5-senaryo.md)

```sh
d=build/w5-dalga-hiz
sim=build/host-release/sim/sunucu/ida_sim
for ad in z1 gorev-acik-su-sil kisa-kapali kisa-acik; do
  case "$ad" in
    kisa-*) girdi="$d/$ad.toml" ;;
    *) girdi="scenarios/$ad.toml" ;;
  esac
  /usr/bin/time -p -o "$d/$ad.once.sure" "$d/ida_sim-once" \
    --senaryo "$girdi" --sil-hiz 0 --csv "$d/$ad.once.csv"
  /usr/bin/time -p -o "$d/$ad.final.sure" "$sim" \
    --senaryo "$girdi" --sil-hiz 0 --csv "$d/$ad.final.csv"
  cmp "$d/$ad.once.csv" "$d/$ad.final.csv"
done
for ad in kapali acik; do
  /usr/bin/time -p -o "$d/profil-$ad.once.sure" "$d/ida_sim-profil-once" \
    --senaryo "$d/profil-$ad.toml" --sil-hiz 0 --csv "$d/profil-$ad.once.csv"
done
```

## Sürenin dağılımı

macOS `sample` süreç erişimi vermedi. Referans ikilinin ayrı bir derlemesinde işlev giriş/çıkışları `std::chrono::steady_clock` ile sayıldı ve süreleri toplandı. İki koşunun her biri 2 s simülasyon zamanı ve 400 CSV veri satırı üretti. Ölçümler iç içedir. Kuvvet integrali, yüzey ve basınç sorgularının zamanını da içerir. Sayaç ve saat okuma maliyeti bu tabloya dahildir.

| İşlev | Dalga kapalı çağrı | Dalga kapalı toplam | Dalga açık çağrı | Dalga açık toplam |
|---|---:|---:|---:|---:|
| `turev` | 8.006 | 1,315 ms | 8.006 | 28,646 s |
| `geri_getirici_dalga` | 0 | 0 | 8.006 | 28,617 s |
| `basinc_yuksekligi` | 0 | 0 | 46.425.120 | 25,706 s |
| `yuzey_yuksekligi` | 0 | 0 | 7.853.886 | 1,924 s |
| `yorunge_hizi` | 0 | 0 | 0 | 0 |
| `kinematik` | 0 | 0 | 8.006 | 8,919 ms |

Dalga açık sayaç koşusunun duvar süresi 28,66 s, dalga kapalı koşunun 0,54 s idi. Dalgalı koşuda basınç sorguları `turev` süresinin %89,7'sini aldı. `yorunge_hizi` bu koşulda çağrılmadı. Gövde türevi hızı, ivmeyi ve gradyanı bir arada döndüren `kinematik` yolunu kullandı. [dunya.cpp](../../../sim/fizik/src/dunya.cpp) · [dalga.cpp](../../../sim/fizik/src/dalga.cpp)

## Uygulama

- RK4 aşamalarının ortak zaman terimi `ωᵢ·t` bir kez hazırlanıyor. Konuma bağlı çıkarma, başlangıç fazını ekleme ve bileşenleri toplama sırası korunuyor.
- Basınç integrali, aynı pozda bitleri eşit üç boyutlu orta noktaları 4.096 girdilik bir tamponda paylaşıyor. Tampon kurulumda ayrılıyor ve her integral öncesi poz numarası değişiyor. Nokta koordinatları farklıysa ya da tampon girdisi çakışırsa basınç yeniden hesaplanıyor.
- Zaman, konum ve kuaterniyon bitleri eşleştiğinde son hidrostatik integral yeniden kullanılıyor. Böylece bir adımın çıkışı ile sıradaki RK4 başlangıcı aynı integrali paylaşıyor.
- Tam batık ağda kırpma atlanıyor. Hacim ve basınç momenti aynı üçgen sırası ve aynı integrasyon noktalarıyla hesaplanıyor. Dalgalı kolda tüketilmeyen hacim momentinin hesabı kaldırıldı. [dunya.cpp](../../../sim/fizik/src/dunya.cpp) · [dalga.hpp](../../../sim/fizik/src/dalga.hpp)

## Önce ve sonra

| Girdi | Sim süresi | Önce | Sonra | `cmp` |
|---|---:|---:|---:|---|
| `scenarios/z1.toml`, dalga kapalı | 90 s | 0,79 s | 0,72 s | Eşit |
| `scenarios/gorev-acik-su-sil.toml`, dalga kapalı | 600 s | 1,76 s | 1,81 s | Eşit |
| `kisa-kapali.toml`, dalga kapalı | 12 s | 0,06 s | 0,04 s | Eşit |
| `kisa-acik.toml`, JONSWAP, 64 bileşen | 12 s | 174,74 s | 73,77 s | Eşit |

64 bileşenli koşu 2,37 kat hızlandı. Son sürümde bu koşunun hızı gerçek zamanın 0,163 katı. 2 s'lik `profil-acik.toml` koşusunun sayaçsız son ikiliyle üretilen CSV'si de sayaçlı referansla bayt bayt eşleşti. [W5-dalga-hiz.md](../W5-dalga-hiz.md)

## Senaryodan seçilen dalga çözünürlüğü

A5'in mevcut `ortam.dalga.bilesen_sayisi` alanı daha düşük spektrum çözünürlüğü seçmeye izin veriyor. Bileşen sayısı belirtilmediğinde 64 kullanılıyor. Düşük çözünürlükte aynı JONSWAP ağırlıklandırması, enerji normalizasyonu ve sonlu derinlik dispersiyonu uygulanıyor. Frekans aralıkları genişlediği ve örneklenen dalga dizisi değiştiği için aynı tohum ve `Hs` ile bile araç hareketi farklılaşıyor. [A5-senaryo.md](../../sozlesmeler/A5-senaryo.md) · [dalga.cpp](../../../sim/fizik/src/dalga.cpp)

```sh
for n in 3 4 8; do
  cp "$d/kisa-acik.toml" "$d/kisa-acik-$n.toml"
  echo "bilesen_sayisi = $n" >> "$d/kisa-acik-$n.toml"
  /usr/bin/time -p -o "$d/kisa-acik-$n.final.sure" "$sim" \
    --senaryo "$d/kisa-acik-$n.toml" --sil-hiz 0 --csv "$d/kisa-acik-$n.final.csv"
done
```

12 s'lik koşularda 64 bileşenli referansla zaman ve parti numarasından eşleştirilen 2.400 ölçüm satırı karşılaştırıldı. Aşağıdaki değerler **en büyük mutlak fark / karekök ortalama kare farkı**. Açı farkları `[−π, π]` aralığına sarıldı.

| Bileşen | Duvar süresi | Gerçek zamana oran | Derinlik (m) | Yön (rad) | Yalpa (rad) | Baş-kıç (rad) |
|---:|---:|---:|---:|---:|---:|---:|
| 3 | 5,51 s | 2,18× | 0,108714 / 0,042045 | 0,098909 / 0,053681 | 0,049871 / 0,020276 | 0,062099 / 0,024647 |
| 4 | 6,74 s | 1,78× | 0,104447 / 0,054534 | 0,151962 / 0,082869 | 0,056018 / 0,021140 | 0,059507 / 0,024163 |
| 8 | 10,92 s | 1,10× | 0,107719 / 0,049981 | 0,071880 / 0,049057 | 0,072325 / 0,025742 | 0,069493 / 0,028899 |

240 s'lik deneme kopyası üç bileşenle 111,19 s sürdü (2,16×). Simülatör görevi tamamlandı olarak raporladı. CSV'deki en büyük derinlik 1,547339 m idi. `tam-acik-3.toml`, depo senaryosunun ilk hâline `kisa-acik-3.toml` içindeki dalga tablosu eklenerek oluşturuldu. Bu ölçümden sonra aynı ayar `scenarios/gorev-acik-su-3b.toml` dosyasına eklendi. [gorev-acik-su-3b.toml](../../../scenarios/gorev-acik-su-3b.toml)

```sh
/usr/bin/time -p -o "$d/tam-acik-3.final.sure" "$sim" \
  --senaryo "$d/tam-acik-3.toml" --sil-hiz 0 --csv "$d/tam-acik-3.final.csv"
/usr/bin/time -p -o "$d/gorev-acik-su-3b.final.sure" "$sim" \
  --senaryo scenarios/gorev-acik-su-3b.toml --sil-hiz 0 --csv "$d/gorev-acik-su-3b.final.csv"
cmp "$d/tam-acik-3.final.csv" "$d/gorev-acik-su-3b.final.csv"
```

Depodaki senaryo doğrudan yüklendi ve 240 s'lik koşu **112,40 s'de (2,14×)** tamamlandı. Çıkış kodu 0, görev durumu `tamamlandi`, kaçırılan parti sayısı 0 ve çalıştırma geçersizlik maskesi `0x0` idi. 48.000 veri satırlı CSV, üç bileşenli deneme kopyasının CSV'siyle bayt bayt eşleşti. Çalıştırma günlüğünde A1-K19 hazırlık oturumu bildirimi ve A5-K71/A5-K108 senaryo uyarıları yer aldı.

## Kalan sınır

64 bileşenli tam 240 s koşunun süresi ve üç bileşenli ayarın o koşu boyunca 64 bileşenle sayısal farkı ölçülmedi. Fark tablosu 12 s'lik pencereyi kapsar. Performans rakamları başsız SIL'e aittir. Windows/MSVC, donanımlı HIL, etkin sonar ve 3B görüntü doğrulanmadı.
