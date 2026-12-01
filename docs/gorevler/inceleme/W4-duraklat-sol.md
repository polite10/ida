# sol incelemesi: fark.diff

## Hüküm

Düzeltme gerekli: iki kritik bulgu var. K21 sınıfında yeni bir emniyet davranışı kusuru saptamadım.

Farkın tamamı okundu; bulgular güncel çalışma ağacında (`557a22d`) doğrulandı. İnceleme statiktir; talimat gereği derleme ve test çalıştırılmadı, dosya değiştirilmedi.

## Düzeltilmesi gerekenler

| # | Yer | Sorun | Doğrusu / önerilen düzeltme | Önem |
|---|---|---|---|---|
| 1 | `sim/sunucu/src/sunucu.cpp:3335–3342, 4629`; bağlam: `sim/kopru/src/kopru_parti.cpp:450–481, 853–854` | **K21: hayır; kaynak sınırı ihlali.** `duran_yi_verilen_` her duraklatmada sıfırlanıyor; önceki duraklatmadan köprüde kalan komutlar hesaba katılmıyor. Duraklatılmışken 256 gerçek `param_get`, ardından bir periyot adımlama ve yeniden 256 komut verilirse köprüde en az 508 komut birikir. `toplu` kuyruğunda kapasite denetimi yoktur. Böylece W4-K30'un köprüde 256 komutla sınırlı depo güvencesi, ardışık duraklatma/adımlama çevrimlerinde kaybolur. | Sınırı duraklatma başına gönderilen sayıya değil, köprüde gerçekten bekleyen toplam komut sayısına uygula. Önceki bekleyenler boşalmadan kapasiteyi yenileme; daraltıcıların ayrı yolunu koru. Kabul testinde desteklenen nötr komutlarla birden fazla çevrimi denetle. | kritik |
| 2 | `tests/butunleme/test_duraklat.cpp:73–81, 934–938` | **K21: hayır; kabul testini geçersiz kılan hata.** `hil_on_kosul`, CI/debug/sanitizer ortamında başarısız işlevsel ön koşulu test başarısızlığı saymıyor. Örneğin duraklatmada yeterli kart çıktısı alınmazsa `duraklat_hil_ilk_tf`, muafiyet, bellek tavanı ve sürdürmeden sonraki TF denetimlerini atlayıp `0` dönebiliyor. W4-K24, işlevsel denetimlerin zamanlama muafiyetiyle kaldırılmasını açıkça yasaklıyor. | Çerçeve alımını ve sınama kurulumunu işlevsel koşul olarak doğrula. Gerekli çıktıları kontrollü taşıma/enjeksiyonla üret; yalnız gecikme ve hız eşiklerini ortak zamanlama yardımcısından geçir. Kurulamayan sınama başarı sayılmamalı. | kritik |

## Yeniden hesaplananlar

- Kontrol periyodu: `4 × 1 250 000 ns = 5 ms`. En büyük adımlama: `10 000 × 5 ms = 50 s`.
- Bulgu 1: bir periyotta en çok dört nötr komut gönderilir. İkinci duraklamada bekleyen sayı en az `256 − 4 + 256 = 508`; onuncuda en az `256 + 9 × 252 = 2 524` olur. Bunlar koddan çıkarılan alt sınırlardır; ölçüm değildir.
- Testteki depo toplamı `256 + 512 + 256 = 1 024` doğrudur; köprüde önceki çevrimlerden kalanları kapsamıyor.
- Bir saatlik 10 ms ızgarası `360 000` çıktı; her bin çıktıda tüketim `360` tur eder.
- W4-K3 testindeki ilk yeni yanıtın uygulama sınırı: `4004 + 10 ms / 1,25 ms = 4012`.
- Enjeksiyon çözücüsünün MAVLink 2 boy hesabı doğrudur: imzasız `yük + 12`, imzalı `yük + 25` bayt. [Birincil kaynak](https://mavlink.io/en/guide/serialization.html).

## İskelete ya da diğer bölümlere notlar

- İlerleyen ve duran kipler `sinir_turu` → `sinir_on` → `Kopru::sinir_isle` yolunu paylaşıyor. Ayrı bir duraklatma emniyet döngüsü kalmamış.
- `SAFETY_CLOSE` süre muafiyeti ve duran kipte ileri yuvayı beklememesi, W4-K30'da kayıtlı kabul edilmiş sapmalardır; yeni bulgu sayılmadı.
- Önceki Claude incelemesinin #1 ve #3 düzeltmeleri farkta mevcut. #2 için SIL kilit istisnası belgelenmiş; #4 belge kapsamındadır. Bunlar yeniden bulgu olarak yazılmadı.
- `new`/`delete` ve `nothrow` biçimlerinin eşlenmesine ilişkin API kuralları canlı kaynaktan denetlendi. libc++ içindeki `stable_sort` uygulaması ayrıca doğrulanmadı. [C++ çalışma taslağı](https://eel.is/c%2B%2Bdraft/new.delete.single).