# W5-gorev-yukleme uygulama raporu (S)

## Komutlar

| Komut | Uygulama |
|---|---|
| `mission_upload` | `MISSION_BEGIN(count)`, sıfırdan numaralanan 1–128 `MISSION_ITEM`, ardından `MISSION_END`. Senaryonun kendi görev yüklemesi ile panel yüklemesi iç içe girmez. Görev değişikliğinin atomikliğini çekirdek sağlar (A1-K69, A4-K51). |
| `param_apply` | 1–997 `PARAM_SET`, ardından `PARAM_COMMIT`. `I32`, `U32` ve `F32` değerleri teldeki `value_bits` alanına türüne göre kodlanır (A1-K125, Tablo 3.6). |
| `param_save` | 0–997 `PARAM_SET`, ardından `PARAM_COMMIT` ve `PARAM_SAVE`. Son adım kabul edilirse kartın döndürdüğü `save_gen`, `save_len` ve `save_crc` nihai yanıta eklenir (A1-K68, K125). |
| `manual` | Altı eksen G/Ç'de eşzamanlı olarak [−1, 1] aralığında doğrulanır. `IDA_CMD_MANUAL`, 43 baytlık bütçeyle mevcut toplu pencere, kredi ve kova kurallarına girer. Sim zamanında 20 ms'den sık gönderilmez. Gönderim bekleyen girişlerin en yenisi tutulur (A1 §3.9, K36, K119, A4-K49). |

## Seçilen okumalar ve sınırlar

- Ağ geçidi bileşik istekleri sırayla yürütür. Her fizik sınırında önce beklenen A1 sonucunu yoklar ve yalnız `ACCEPTED` alındığında sıradaki adımı gönderir. Başarıda `veri.adim` `null` olur. İlk başarısızlıkta aynı yanıt alanı sıfır tabanlı adımı taşır. JSON çözümü G/Ç iş parçacığında, adım ilerletme ve sonuç yazımı sabit sığalı depolarla dünyada yapılır. Köprü çağrıları mevcut A1 kuyruk ve sonuç altyapısını kullanır.
- Bağlantı profili etkinken bileşik adımlar ve elle kumanda mevcut yukarı yön emülatöründen geçer. Emülatör kaybında veya kuyruk taşmasında aşama olayı özgül durumu, bileşik son yanıt ise mevcut `REJECTED` / `LINK_DROPPED` kodunu ve başarısız adımı taşır. Oturum kapanırsa bekleyen adım `LINK_SESSION_END` ile sonlanır. Adım kendiliğinden yeniden gönderilmez (A3-K101/102/105, A1-K67/125).
- Duraklatmada yeni A1 adımları ilerleyen sınıra kalır. Elle kumandada emülatör veya köprü yoldaki örneği işlerken giriş tamponu daha yeni örneklerle güncellenebilir. Tamponda üzerine yazılan HTTP istekleri için ayrı kart yanıtı oluşmaz. Senaryo canlılığı için mevcut 1 Hz `HEARTBEAT` üretimi görev kapsamındaki dört komuttan ayrıdır.
- Başarısız bir parametre zinciri `PARAM_COMMIT`'e ulaşmazsa daha önce kabul edilmiş `PARAM_SET` değerleri çekirdeğin bekleyen kümesinde kalabilir ve sonraki bir `PARAM_COMMIT` bu değerleri de kapsayabilir. Bu, mevcut `core/src/param/param_komut.c` davranışıdır. A1-K125 dizisinde bekleyen değerleri iptal eden bir adım tanımlanmamıştır.

## Derleme ve doğrulama

- `host-release` yapılandırmasında, AppleClang ile macOS arm64 `ida_sim` hedefinin temiz derlemesi ve son artımlı derleme uyarısız ve hatasız tamamlandı. İkili `build/host-release/sim/sunucu/ida_sim` altında oluştu.
- Yapılandırma çevrimdışı yerel CPM, Unity ve pymavlink kaynaklarını kullandı. Verilen araç zincirinin vcpkg Zstandard arşivi SDK 15.4 ile bağlantı uyarısı verdiği için son derlemede kurulu Zstandard 1.5.7 paketi `zstd_DIR` üzerinden seçildi.
- Windows/MSVC derlemesi, kart ve SIL/HIL çalıştırma davranışı, emülatör kayıp ve gecikme profilleri, elle kumandanın gözlenen gönderim frekansı ve `PARAM_SAVE`'ın kalıcı yazma sonucu doğrulanmadı. Test veya senaryo koşusu yapılmadı.
