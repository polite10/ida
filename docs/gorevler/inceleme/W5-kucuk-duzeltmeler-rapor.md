# W5 küçük düzeltmeler raporu

## Web durum paneli

Durum panelinde gösterilen konum farkı 3B uzaklık olarak kalır. Rengi yatay ve düşey bileşenler ayrı ayrı belirler. Yatay fark 5 m’yi aşarsa `uyari` sınıfı uygulanır. Mutlak düşey fark 1 m’yi aşarsa mevcut `gecersiz-deger` gösterimi önceliklidir. A3 `kart/durum` yükünde yatay σ veya kovaryans alanı bulunmadığı için eşik sabittir. Mimarın bildirdiği 1,4–2,7 m yatay fark, çekirdek tasarımında GNSS mutlak konum hatasıyla açıklanan aralıktır. Harita paneli yatay farkı zaten eşiksiz gösterir. [Durum paneli](../../../web/src/paneller/durum.ts) · [A3 `yuk_kart_durum`](../../sozlesmeler/A3-web.md#yuk_kart_durum) · [Çekirdek tasarımı §12](../../../core/TASARIM.md#L581) · [Harita paneli](../../../web/src/paneller/harita.ts)

## Senaryo parametresi

Simülatör hidrostatik basıncı ortamın su yoğunluğuyla hesaplar. Çekirdek basınç farkını `SU_RHO × g` ile böler. Başlangıç basıncı kalibrasyonu referansı sabitlediği için önceki `1025 / 1000` oranı, kalibrasyondan sonraki basınca dayalı derinlik değişimine yaklaşık %2,5 pozitif sapma getiriyordu. [Simülatör basınç modeli](../../../sim/sensor/src/modeller.cpp#L460) · [Çekirdek basınç füzyonu](../../../core/src/kestirim/kes_ufuk.c#L239) · [Çekirdek parametre kataloğu](../../../core/src/kestirim/kestirim_param.def#L37)

A5-K16, K52 ve K53 uyarınca `otopilot.parametreler` açıkça verilen kimlik, tip ve değerleri taşır. SIL’de eksik parametre için çekirdeğin varsayılanı geçerlidir. `gorev-havuz-3b.toml` ile aynı parametre dizisi biçimi kullanılarak `gorev-acik-su-3b.toml` dosyasına `SU_RHO` (`533`, `f32`, `1025.0`) eklendi. Senaryo dosyalarında 1000 kg/m³’ten farklı etkin yoğunluk yalnız bu senaryoda bulundu. `sonar-acik-su.toml` yoğunluğu açıkça 1000 kg/m³ verir. Havuz senaryolarının A5-K98 varsayılanı da 1000 kg/m³’tür. [A5 senaryo sözleşmesi](../../sozlesmeler/A5-senaryo.md) · [Açık deniz görevi](../../../scenarios/gorev-acik-su-3b.toml#L37) · [Havuz görevi örneği](../../../scenarios/gorev-havuz-3b.toml#L39) · [Açık su sonar senaryosu](../../../scenarios/sonar-acik-su.toml#L51)

## Ölçüm ve doğrulama

Bu Mac’te (Apple Silicon, `arm64`) hazır ikiliyle aynı senaryo, değişiklikten önce ve sonra birer kez kartsız SIL kipinde çalıştırıldı. Her koşu 240 s simülasyon süresini tamamladı ve geçici CSV’ye 48.000 satır yazdı. Aşağıdaki fark `derinlik_k_m − derinlik_m` olarak hesaplandı. Su altı karşılaştırması her koşuda `60 ≤ t_s < 70` aralığındaki 2.000 satırı kapsıyor.

```sh
./build/host-release/sim/sunucu/ida_sim --senaryo scenarios/gorev-acik-su-3b.toml --csv <geçici-yol>
```

| Ölçüt | Önce | Sonra |
|---|---:|---:|
| Su altında ortalama yer gerçeği | 1,459933 m | 1,495547 m |
| Su altında ortalama kestirim | 1,495701 m | 1,496045 m |
| Su altında ortalama işaretli fark | +3,58 cm | +0,05 cm |
| Su altında RMS fark | 3,58 cm | 0,09 cm |
| Tüm koşuda RMS fark | 1,32 cm | 0,31 cm |

Her koşunun ilk örneğinde en büyük mutlak fark 4,47 cm’ydi (t = 0,005 s, yer gerçeği 0,044712 m, kestirim 0 m). 60. saniyede fark +3,77 cm’den +0,26 cm’ye indi. Su altı aralığında kestirim yaklaşık aynı derinliği bildirirken yer gerçeği ortalaması yaklaşık 3,56 cm arttı.

`web/` dizininde `npm run denetle` başarılı oldu. Panelin tarayıcıda görünümü ve fiziksel kart/HIL davranışı doğrulanmadı. Bildirilen 1,4–2,7 m yatay fark bu çalışmada yeniden ölçülmedi.
