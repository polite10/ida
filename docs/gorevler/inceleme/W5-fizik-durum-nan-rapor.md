# W5 `fizik/durum` NaN düzeltmesi

## Kök neden

`Calistirici::fizik_yayinla`, fizik güç modeli kapalıyken sekiz itici akımına, paket akımına ve SoC'ye `quiet_NaN()` yazıyordu. A3 §3.1 ve §3.4 uyarınca bu `f32` alanların geçerli değer taşıması gerekir. Katalog bu alanlarda `yok_degeri` tanımlamadığından istemci çözümleyicisi çerçeve başına on geçersiz alan sayıyordu. [Önceki inceleme §3](W5-web-neon-rapor.md#3-durum-panelinde-istemci_gecersiz_alan-sayacının-sürekli-artması) · [A3](../../sozlesmeler/A3-web.md) · [Kanal kataloğu](../../sozlesmeler/sema/a3-kanallar.json) · [İstemci çözümleyicisi](../../../web/src/a3/cerceve.ts)

## Düzeltme

Canlı A3 yayını güç modeli kapalıyken sensör kümesinin kurulumdaki güç ayarlarıyla mevcut `itici_akimi` ve `paket_akimi` işlevlerini çağırır. `V = v_sabit` ve `F_i = d.itki_istegi[i]` alınır. İtici akımı `I_maks(V) × min(1, |F_i| / F_maks,yön(V))^akim_ussu` olur. `V < 7 V`, `F_i = 0` veya `F_maks,yön(V) ≤ 0` durumunda itici akımı sıfırdır. Paket akımı sekiz iticinin akımı ile `V > 0` iken eklenen `aviyonik_guc / V` toplamıdır. Tablo değerleme ve akım hesabı `BataryaModeli` ile ortaktır. [Sensör modeli](../../../sim/sensor/src/modeller.cpp) · [Paylaşılan erişim](../../../sim/sensor/src/sensor_kumesi.cpp)

A3 akımları açık `f32` dönüşümünden önce `[0, FLT_MAX]` aralığına kırpılır. Hesap NaN üretirse A3 alanına `0 A` yazılır. Güç modeli kapalıyken fizik anlığındaki `batarya_soc` başlangıç doluluğunu taşır ve A3 için `[0, 1]` aralığına kırpılır. Güç modeli açıkken A3 yine fizik anlığındaki değerleri kullanır. [A3 yayın yolu](../../../sim/sunucu/src/sunucu.cpp) · [Fizik başlangıcı ve SoC güncellemesi](../../../sim/fizik/src/dunya.cpp)

## Diğer yayınlar

- **A6 `fizik/durum`.** `Calistirici::fizik_yayinla` içindeki `kayit_yaz<kayit::Kanal::fizik_durum>(t, b, f)` temel yükü kaydetmeye devam eder. Güç modeli kapalıyken A6'da aynı on NaN kalır. A6 §3.3 ve §3.4 kanalın A3 ile ortak yükünü tanımlar. [Kayıt çağrısı](../../../sim/sunucu/src/sunucu.cpp) · [A6](../../sozlesmeler/A6-kayit.md)
- **A2.** `a2b::govde_ani` gövde konumu, yönelimi ve hızlarını taşır. Bu üç güç alanını içermez. [A2 bağlama kodu](../../../sim/sunucu/src/a2_baglanti.cpp)
- **Diğer yayınlar.** Aynı güç modeli koşuluna bağlı başka NaN yayını bulunmadı. `sayac/gercek_zaman.gerceklesen_carpan` alanının başlangıç NaN değeri katalogda tanımlıdır. Fizik durumu, CSV ve A1 yolları bu değişikliğin dışında kalır. [Sunucu yayınları](../../../sim/sunucu/src/sunucu.cpp) · [Kanal kataloğu](../../sozlesmeler/sema/a3-kanallar.json)

## Doğrulama

`cmake --build build/host-release --target ida_sim --parallel 4` macOS arm64 üzerinde Apple Clang 17 ile tamamlandı. Derleyici uyarısı çıkmadı. Bağlayıcı, mevcut `libzstd.a` nesnelerinin hedeflenen macOS 15.4'ten daha yeni bir macOS sürümü (16.0) için derlendiğini bildirdi. `git diff --check` temiz. Windows MSVC `/W4` ve canlı A3 istemci sayacı doğrulanmadı. Test yazılmadı, değiştirilmedi ve çalıştırılmadı.
