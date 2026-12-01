# W5 HIL ikinci düzeltme turu

## Bulgular ve düzeltmeler

1. **Kritik (K21) — doğrulandı.** `4284a20` sonrasında `yanit_al` geç gelen olağan yanıtı kümeye yazabiliyordu. Küme tam ise `kume_tamamla`, `yanit_kabul` süre aşımını görmeden önce kümeyi `dogrulandi` yapıp `T_bağ` canlılığını yeniliyordu. Yuva boş kalsa da `olay_karar` bu kümeyi genişletici olaya dayanak sayıyordu. Küme eksikken son olay fizik sınırından sonra gelirse `yanit_kabul` işlenmiş yuvadan erken dönüyor ve `yanit_ret_gec` de artmıyordu. [İnceleme](W5-hil-sol-duzeltme-inceleme.md) · [Köprü](../../../sim/kopru/src/kopru_sinir.cpp)

   `yanit_al`, beklenen yuvanın `T_bekle` aşımını mevcut geç yanıt reddinde, küme yazımından ve canlılık katkısından önce denetliyor. Ret `yanit_ret_gec` ve `kGecGecYanit` üzerinden tek noktada kaydediliyor. `olay_al`, bariyer süresini aşan genişletici olay için mevcut `olay_gec` yolunu kullanıyor. Zamanında alınmış yanıtın kümesini sonradan tamamlayan olay H12 kurallarıyla değerlendiriliyor. `yanit_kabul` bariyer süresi aşılmışsa yuvayı boş bırakıyor. Ortak denetim `bariyer_suresi_gecti` yalnız etkin bariyerin beklenen parti numarası için çalışır. Eşit zaman damgası zamanında kabul edilir. Kısıtlayan olaylar ve acil durdurma kendi sınır yollarını izler. Bariyersiz `hil` ve `sil` için ortak denetim daima `false` verir. [Köprü](../../../sim/kopru/src/kopru_sinir.cpp) · [Bildirim](../../../sim/kopru/src/kopru_ic.hpp#L401) · [A1-K75, K108, K109, K118](../../sozlesmeler/A1-kart-baglantisi.md#46-sürekli-komut-yanıtı-ve-simin-kabul-kuralı)

2. **Önemli — doğrulandı.** İlk `senaryo_yukle` isteği `gonderiliyor` iken ikinci tıklama `yukleme` bağını sıfırlıyordu. Komut yöneticisinin eşzamanlı bildirdiği yerel `engel` kaydı yeni bağı alıyordu. İlk isteğin sonucu ve A5 raporu sonra geldiğinde yerel numara denetimine takılıyordu. `senaryo.ts` içindeki `Yükle` tıklama işleyicisi etkin bir `gonderiliyor` kaydı gördüğünde durum atamasından önce dönüyor. İlk isteğin sonuç ve rapor bağı böylece korunuyor. [Panel işleyicisi](../../../web/src/paneller/senaryo.ts#L246) · [Komut yöneticisi](../../../web/src/a3/komut.ts#L309)

## Bariyer sıraları

Tablo beklenen partinin olağan yanıtı için doğrudan kod okumasına dayanır. Süresi dolmuş olay için mevcut `REJ_EXPIRED` önceliği geçerlidir. [Yanıt ve olay alımı](../../../sim/kopru/src/kopru_sinir.cpp#L166) · [Olay kararı](../../../sim/kopru/src/kopru_sinir.cpp#L488) · [A1-K83, K84](../../sozlesmeler/A1-kart-baglantisi.md#47-tek-seferlik-olaylar)

| Alım sırası | Yuva ve sayaçlar | Genişletici olay |
|---|---|---|
| Olay zamanında, yanıt geç | Yanıt küme dışında kalır. Yuva boş kalır ve `yanit_ret_gec` bir kez artar. Geç yanıt son eksik çerçeveyse `D_n` aşımı da bir kez sayılır. | Karar sınırında geçerli dayanak bulunmadığından `REJ_SAFE`. Kümenin canlılık katkısı işlenmez. |
| Yanıt zamanında, son olay geç | Yuva bariyeri kaçırır. Son olay `olay_gec` yoluna girer. Aynı G/Ç turunda tamamlanmışsa `D_n` aşımı sayılır. | H12 kapsamında yalnız zamanında alınan yanıtla tamamlanan tutarlı küme ve mevcut emniyet koşulları üzerinden karar verilir. |
| Yanıt ve olay geç | Yuva boş kalır. Yanıt için `yanit_ret_gec`, olay için `olay_gec` ayrı ayrı artar. Geç olay önce gelmiş ve yanıt son eksik çerçeveyse `D_n` aşımı da sayılır. | Geç olayın karar sınırında `REJ_SAFE`. Geç yanıt kümeye ve canlılığa katkı vermez. |
| Küme eksik kalır | Yuva boş kalır. Geç bir yanıt varsa olaylardan bağımsız olarak alımda sayılır. Tamamlayan çerçeve yoksa A1-K108 tamamlanma sayacı artmaz. | Yanıt yoksa karar sınırında `REJ_SAFE`. Zamanında gelen yanıtla bekleyen eksik küme, olayın son geçerliliği dolana kadar mevcut bekleme yolunu izler ve eksik kaldığında `REJ_EXPIRED` alır. |

`D_n` sayımı, bariyer etkinse tamamlayan çerçeve damgasını kullanır. Fizik sınırı işlendiğinde sonradan gelen yanıt ve olaylar mevcut geç alım yollarını izler. A1-K75’in kaçırılan parti işlemi ve emniyet iptallerinin önceliği korunur. [Sayaç ve kabul](../../../sim/kopru/src/kopru_sinir.cpp#L41) · [Yuva uygulaması](../../../sim/kopru/src/kopru_sinir.cpp#L1040)

## Derleme ve doğrulanamayanlar

`cmake --build build/host-release --target ida_sim` macOS’ta başarıyla tamamlandı. Değişen C++ kaynakları derleyici uyarısı üretmedi. Bağlayıcı, `libzstd.a` nesneleri macOS 16.0 için üretilmişken bağlama hedefi 15.4 olduğu için uyarı verdi. Uyarısız bağlantı elde edilmedi. Web dizininde `./node_modules/.bin/tsc -p tsconfig.json --noEmit` başarıyla tamamlandı. `git diff --check` geçti.

Kartta `T_bekle` sınırı, sayaçlar, acil durdurma zamanlaması, tarayıcıda iki tıklama ile sonucun ve A5 raporunun gösterimi ve Windows derlemesi doğrulanmadı. K35 uyarınca derleme denetimiyle yetinildi.
