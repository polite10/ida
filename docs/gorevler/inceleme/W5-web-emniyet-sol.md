# sol incelemesi: fark.diff

## Hüküm

**Kabul edilemez: 1 kritik, 2 önemli bulgu.** K21 bulgusu sahte A3 sunucusundadır; gerçek simülatörde aynı açığın bulunduğu sonucu çıkarılmamıştır.

Fark baştan sona okundu. Farktaki 22 dosyanın güncel içerikleri farkın son hâliyle eşleşiyor; aşağıdaki bulgular hâlâ geçerli. Derleme veya test çalıştırılmadı, dosya değiştirilmedi.

## Düzeltilmesi gerekenler

| # | Yer | Sorun | Doğrusu / önerilen düzeltme | Önem |
|---|---|---|---|---|
| 1 | `web/arac/sahte-a3/sunucu.ts:1124–1128`; erken retler: `1030–1056`, `1118–1119` | **K21: evet — sahte sunucuda gevşetmenin yanlış kabulü.** Jeton, bazı retlerden sonra tüketilmiyor. Statik karşı örnek: geçerli bir kaldırma jetonunu `onay:false` ile sun; 1125’te ret alınır fakat jeton korunur. Aynı jetonu süre/revizyon değişmeden, yeni istek kimliği ve `onay:true` ile sununca gevşetme kabul edilir. A3-K94 ilk kullanımda, kabul veya ret ayrımı olmadan geçersizleşme ister. Şema, gövde ve erişim retlerinde gereken toplu geçersizleştirme de yoktur. | A3-K94 ve W4-K23 uyarınca, kimliği doğrulanmış geçerli istemcinin sunduğu jetonu erken retlerden önce tüket. Jeton okunamayan ilgili hata yollarında yalnız o istemcinin bekleyen jetonlarını düşür. Gerçek sunucudaki `sim/a3/src/cekirdek.cpp:1110` yaklaşımıyla uyumlandır; reddedilen ilk kullanımdan sonraki ikinci kullanımın reddini sınayan test ekle. | kritik |
| 2 | `web/src/a3/komut.ts:236–237`; `web/src/ortak/acil.ts:45–52` | **K21: hayır — gösterim hatası.** `yeni()` dinleyicileri `ozet:''` ile çağırıyor; özet sonradan atanıyor ve yeniden bildirim yapılmıyor. Acil durdurma şeridi özeti filtrelediğinden yeni isteği göremiyor. HTTP beklerken şerit boş kalabiliyor veya önceki isteğin **UYGULANDI** sonucunu göstermeyi sürdürüyor. Kanal güncellemeleri de sonuç satırını yenilemiyor. | Özeti ilk bildirimden önce kayda koy veya atamadan hemen sonra bildir. HTTP yanıtını bekleten bir şerit testinde, tıklamanın hemen ardından yeni isteğin **GÖNDERİLİYOR** olarak görünmesini doğrula. | önemli |
| 3 | `web/src/a3/komut.ts:243–259` | **K21: hayır — sonuç eşleştirme hatası.** HTTP beklemesi 10 saniyeyi aşınca yöntem `bilinmiyor` ile dönüyor; daha sonra gelen geçerli yanıt tamamen kayboluyor. `komut_no` kayda bağlanmadığından önceden alınmış veya sonradan gelen sonuç olayı kaydı düzeltemiyor; yeniden bağlantı sorgusu da numarasız kaydı atlıyor. `Promise.race` yalnız ilk sonuçlanan promise’ın sonucunu seçer. [ECMAScript belirtimi](https://tc39.es/ecma262/2026/multipage/control-abstraction-objects.html#sec-promise.race) | Zaman aşımından sonra da ilk HTTP isteğinin geç yanıtını izle; gelen komut numarasını aynı kayda bağlayıp arabellekten veya salt okuma sorgusundan sonucu tamamla. POST’u yeniden gönderme. | önemli |

## Yeniden hesaplananlar

- Jeton uzunluğu: **32 onaltılık karakter × 4 bit = 128 bit**; A3-K94 ile uyumlu.
- İstemci jeton süresi: **10.000 − 1.000 = 9.000 ms**, istek başlangıcından sayılıyor. Yanıt 2.000 ms sonra gelirse kalan süre **7.000 ms**; ağ beklemesi ömre eklenmiyor.
- **10 Hz → nominal 100 ms** yayın aralığıdır. Bu hesap uçtan uca azami veri yaşı garantisi değildir.
- Bunlar aritmetik ve statik akış değerlendirmeleridir; gecikme ölçümü yapılmadı.

## İskelete ya da diğer bölümlere notlar

- Mimari 08 §3.4’teki kontrol sahipliği şartı A3-K55 ile çelişiyor. Dondurulmuş sözleşmenin eşit yetki kuralının uygulanması doğru; yeni bir sahiplik mekanizması gerekmiyor.
- W5-K54 gereğince atış isteği komutunun panel listesinden çıkarılması görev kapsamıyla uyumlu.
- İstemcinin jeton ömründe monotonik saat kullanması uygun; bu saat sistem saati düzeltmelerinden etkilenmez. [W3C High Resolution Time](https://www.w3.org/TR/hr-time-2/)
- Gerçek sim, Windows/macOS CI ve kart davranışı bu incelemede çalıştırılarak doğrulanmadı. Uygulayıcı raporundaki test sonuçları bağımsız doğrulama sayılmadı.