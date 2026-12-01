# W5-kayit-izleme · (S) sim uygulama raporu

## Uçlar

Aşağıdaki yollar `/api/v1` önekine göredir. Davranışlar kaynak kodundan denetlendi.

| Yöntem ve uç | Uygulanan davranış |
|---|---|
| GET `/kayitlar` | A6 özetlerinden kayıt listesi, dosya adına göre yeniden eskiye sıralı. Üst verisi okunamayan dosya `kapanmis: false` ve `tekrar_guvencesi: yok` ile listelenir. |
| GET `/kayitlar/{run_id}` | Kayıt özeti, A6 okuyucusunun birleştirdiği `ida_kayit` üst verisi, varsa kapanış üst verisi ve eklerin listesi. Dosya yoksa 404 `kayit_yok`, A6 açılışı başarısızsa 422 `kayit_okunamadi`. |
| GET `/kayitlar/{run_id}/dosya` | MCAP baytları `application/octet-stream` ve `Content-Length` ile indirilir. G/Ç işçisi 64 KiB'lık parçalar okur. |
| POST `/kayitlar/{run_id}/sil` | Şema `onay: true` ister. Etkin yazıcıya ait kimlik 409 `gecersiz_durum` alır. Yanıt eşzamanlıdır ve aynı istek kimliği silmeyi ikinci kez çalıştırmaz. |
| POST `/izleme/baslat` | `202 kuyrukta`; A6 okuyucusu açılınca `izleme` durumuna geçer ve güncel `run_id` null olur. Açma hatası `komut_sonucu` üzerinden bildirilir. |
| POST `/izleme/oynat` | `202 kuyrukta`; duraklatılmış konumdan, MCAP `log_time` ve geçerli hızla yayına başlar. |
| POST `/izleme/duraklat` | `202 kuyrukta`; oynatma durur ve son konum yayımlanır. |
| POST `/izleme/ara` | `202 kuyrukta`; istenen konuma kadar okunur. Abone olunan her durum kanal-anahtarının son değeri `ozet` ile gönderilir. |
| POST `/izleme/hiz` | `202 kuyrukta`; zaman eşlemesi güncel konumdan 0,1–20 aralığındaki yeni çarpanla kurulur. |
| POST `/izleme/bitir` | `202 kuyrukta`; okuyucu kapanır, önceki çalıştırma durumu ve kimliği geri yüklenir. |

Kayıt uçları `sim/sunucu/src/kayit_uclari.cpp` ve `sim/a3/src/cekirdek.cpp` içindedir. İzleme komutları `sim/sunucu/src/izleme_surucu.cpp` içinde yeniden denetlenir. K122–K124 uyarınca uygulanan komutlar dünya durum revizyonunu bir artırır. İzleme etkinken canlı komutlar 409 `izleme_etkin` alır. Dosya taraması ve oynatma dünyanın çalıştırma öncesi ve sonrası bekleme noktalarında yapılır. Fizik adımı, köprü ve kart bu noktalarda çalıştırılmaz. Kayıt yönetimi dosya G/Ç'si A3 işçisinde yürür. Kayıtlı olaylar canlı olay geçmişinden bağımsızdır.

## Sözleşmede seçilen okumalar

- `--kayit-dizini` verilmediğinde liste boştur. Tekil dosya uçları geçerli bir kimlik için 404 `kayit_yok` döner. `run_id` dosya adına eklenmeden önce A6'nın A3-K63 denetiminden geçer. A3 yönlendiricisinin yol parçası olarak eşleştiremediği biçimler 404, eşleşen ancak kimlik kalıbına uymayan biçimler 400 alır. Yalnız düzgün, tek bağlantılı dosyalar açılır. Okuyucu, açılmış dosya tanıtıcısını kullanır.
- `kapanmis` A6'nın fiziksel kapanış bilgisidir. Okunabilen üst veride eksik zorunlu alan varsa A6'nın izleme güvencesi uygulanır. Bozuk kaydın güvencesi `yok` olarak gösterilir. `sure_ns` okunabilen son günlük zamanını, sağlam kayıtta daha ilerideyse kapanış sim zamanını kullanır. Takip edilen aktif dosya yazıcısı dışında, salt okunur bir indirme veya izleme tanıtıcısı silmeye engel sayılmaz.
- İzleme 0 ns'de duraklatılmış olarak açılır. Arama, hedefe eşit zamanlı durum değerlerini de kapsar ve oynatma daha sonraki iletilerden sürer. Kayıt sonunu aşan hedef 422 `gecersiz_deger` alır. Son konumda `kayit_sonu` yayımlanır. Kaydı tekrar oynatmak için önce daha erken bir konuma aranır.
- K112 ile K113'ün `calistirma/durum` kanalındaki çakışmasında K113 uygulanır. Bu kanalı sunucu, `durum = izleme`, güncel konum ve süreç revizyonuyla üretir. Diğer A6 ortak kanalları aynı yük ve MCAP `sequence` ile `kaynak_kayit` taşır. Yavaş abonelerde A3'ün son durum ve kuyruk kuralları işler.
- `izleme_durumu` şemasında hata nedeni alanı bulunmadığı için bozuk veya yarım kaydın nedeni mevcut `uyari` olayıyla bildirilir. Okunabilen önek oynatılır. Sonradan okuma hatası çıkarsa konum okunabilen son noktada durur.
- Tablo 4.7a'daki `bos` başlangıcı izin tablosuna dahildir. `ida_sim`'in normal etkileşimli girişi `--a3-bekle` ile `yuklendi` durumudur. Koşu sonrası uçların kullanılabilmesi için süreç `--a3-surekli` ile açık tutulur. Fizik ve girdi tekrarının mevcut uç davranışı izleme dışında korunur.

## Derleme ve doğrulama

- macOS arm64, AppleClang 17 ve `host-release` ile `cmake --build build/host-release --target ida_sim` hatasız ve uyarısız tamamlandı. Çıktı `build/host-release/sim/sunucu/ida_sim` (Mach-O arm64). İlk yapılandırmada CPM önbelleği yoktu. CPM, Unity ve pymavlink dosyaları yerel önbellekten `build/host-release` altına kopyalandı ve özetleri yapılandırma sırasında doğrulandı.
- Yerel vcpkg zstd arşivinin bağlayıcı uyarısını gidermek için yalnız derleme önbelleğinde `CMAKE_OSX_DEPLOYMENT_TARGET=16.0` kullanıldı. Depo ön ayarları değiştirilmedi.
- Testler ve senaryo koşuları çalıştırılmadı. HTTP ve WebSocket uçlarının çalışma zamanı davranışı, bozuk/yarım MCAP oynatma, uzun kayıtlarda arama ve yayın zamanlaması ile Windows/MSVC derlemesi doğrulanmadı.
