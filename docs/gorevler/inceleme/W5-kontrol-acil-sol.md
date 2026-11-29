# sol incelemesi: fark.diff

## Hüküm

**Onaylamıyorum: iki kritik bulgu var; birincisi K21 sınıfında.**

Fark baştan sona okundu. Belgeler dışındaki 23 hedef dosyanın tamamı güncel çalışma ağacında farkın son hâliyle aynı; bulgular `557a22d` ucunda geçerlidir. İnceleme statiktir; derleme ve test çalıştırılmadı, dosya değiştirilmedi. Önceki Claude incelemesi doğruluk kanıtı sayılmadı.

## Düzeltilmesi gerekenler

| # | Yer | Sorun | Doğrusu / önerilen düzeltme | Önem |
|---|---|---|---|---|
| 1 | `core/src/cerceve/cikti.c:109–133`; bağlam: `protocol/ida_link/src/ust_cikti.c:382–408` | **K21: evet — acil durdurmanın geç uygulanması.** Silahlı, IMU’su henüz bayatlamamış ve nötr dışı komutu yürürlükte olan araçta, acil durdurma bir tick veya `IMU_REJECTED` dönen step içinde gelirse `is_safe = 0`, `thr_valid = 0` kalır. Sekiz `thr_cmd` sıfır görünür fakat platform bu değerleri kullanmaz: A4-K56 ve A1-K74 gereği önceki komut sürer. Izgara tick’inde aktüatör iletisi hiç gönderilmez. Böylece nötrleme sonraki başarılı step’e veya başka bir güvenli durum koşuluna kalır. Sim’in bağımsız kapısı bunu maskeler; W5-K26’nın çekirdeğin bağımsız nötrlemesi amacı karşılanmaz. | Kabul edilen tick ve `IMU_REJECTED` çağrılarında etkin acil durdurma geçerli nötr güvenli çıktı üretmeli. A4-K55/K56’nın kapalı tanımı bunun için mimarca küçük sürümle güncellenmeli. Bağımsız kabul testi, yalnız sıfır kanal değerlerini değil `thr_valid`, `is_safe` ve platforma çıkan nötr komutu da denetlemeli. | kritik |
| 2 | `core/src/gorev/gorev_yurut.c:420–436`; bağlam: `core/src/cerceve/cerceve.c:603`, `gorev_yurut.c:296–302,448–449` | **K21: hayır — görev süresi ve ilerleme hatası.** Acil durdurma reddedilen veya `out = NULL` çağrıda başlayıp sonraki kabul edilen çağrının emniyet örneğiyle gevşerse görev bu dönemi hiç görmez. Yeni engel yalnız örnekler işlendikten sonraki anlık değere bakar; kontrol mandalındaki geçmişi tüketmez. `kosuyordu` ve `bant_say` açık kaldığından öğe süresine ve HOLD birikimine acil durdurmada geçen aralık da eklenir. HOLD erken bitebilir veya öğe zaman aşımı erken oluşabilir; W5-K27’deki sürelerin durması kuralına aykırıdır. | Reddedilen çağrıda başlayan acil durdurma dönemini görev yürütücüsü ilk kabul edilen çağrıda tüketene kadar saklayın; bu dönemi aşan süre aralıklarını birikime katmayın. Port üzerinden AUTO/HOLD için “kısıtlayan reddedilmiş çağrı → gevşeten kabul edilmiş çağrı” bağımsız kabul testi ekleyin. | kritik |

## Yeniden hesaplananlar

- **Görev süresi karşı örneği:** son kabul edilen çağrı `t = 1000 ms`, kısıtlayan `out = NULL` çağrı `1005 ms`, gevşeten kabul edilen çağrı `1010 ms` olsun. Kod süreye `1010 − 1000 = 10 ms` ekler; bunun en az `5 ms`’si acil durdurmada geçmiştir. HOLD birikimi önceden `990 ms`, hedefi `1000 ms` ise öğe bu çağrıda yanlışlıkla tamamlanır.
- **Rampa:** `P = 5 ms`, `T = 500 ms` için ilk ideal çarpan `0,01`; kodun binary32 hesabı yaklaşık `0,00999999698`. Düzgün aralıkta 100. kalkış adımında geçen süre `500 ms` olur ve ölçekleme kalkar. `T = 0` yolunda bölme yapılmaz. Azami süre `5000 × 10⁶ = 5 000 000 000 ns`; kullanılan `int64_t` içine sığar.
- **Yuvarlama sabiti:** `0.99999976f = 0,9999997615814209 = 1 − 2⁻²²`. Binary32 gösterimi canlı olarak [Microsoft’un birincil belgesinden](https://learn.microsoft.com/en-us/cpp/build/ieee-floating-point-representation?view=msvc-170) denetlendi. Bu hesap bütün girdiler için zarf kanıtı yerine geçmez.
- **Şema:** `.def` dosyalarından bağımsız metin ve SHA-256 hesabı: **209 parametre, 3260 bayt kanonik metin, `0xB8BE4410EC316B66`**. Blok boyu `24 + 209 × 8 = 1696 bayt`. Rampa parametresi çıkarılınca **208 / 3238 / `0xCCBD046F048653C3` / 1688** elde edildi; farktaki altın değerler doğru.
- `KON_ACIL_RAMPA_MS` **17**, `KON_ACIL_RAMPA` **14** karakterdir; kısaltma 16 karakter sınırına uygundur.

## İskelete ya da diğer bölümlere notlar

- Birinci bulgu mevcut A4-K55/K56’ya uyumsuzluk değildir; **A4’ün çıktı sınıflandırması ile W5-K26’nın bağımsız acil durdurma amacı arasındaki boşluktur**. W5-K27(d)’deki `is_safe = 0` notu, geçersiz komut yüzünden eski itkinin sürmesini çözmüyor.
- Bağımsız `notr_kipler` testi AUTO’yu kapsamıyor; özellik testinin kip kümesinde de AUTO yok. Görev/güdüm bütünlemesindeki ikinci durum mevcut bağımsız kapsamın dışında kalıyor.
- Önceki kart ölçümleri ve Z1 eşitliği bu incelemede yeniden doğrulanmadı; kayıtlı sonuçlar yeni ölçüm gibi kabul edilmedi.