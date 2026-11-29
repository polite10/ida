# W5-cekirdek-sol uygulama raporu

Tarih: 2026-11-29. Durum: beş madde uygulandı; mimar incelemesi ve bağımsız kabul bekleniyor.
Kaynak ve kapsam: `docs/gorevler/W5-cekirdek-sol.md`, K35. Test yazılmadı, değiştirilmedi ve çalıştırılmadı. Commit/push/dal değişimi yok. Yalnız görev belgesinin izin verdiği dosyalar değiştirilir; DURUM ve karar/sözleşme kayıtlarını mimar işler.

## 1. W5-K71 — geçerli nötr çıktı

- Bulgu kodda doğrulandı: `core/src/cerceve/cikti.c:119` yalnız OK step dışında acil durdurma etkin değeri veya kontrol mandalı kuruluysa güvenli sınıfı açar. Kabul edilen tick ve IMU_REJECTED böylece sekiz tam sıfır, `thr_valid = is_safe = 1` ve geçerlilik süresi üretir. OK step, kip ve silah durumu değişmez; hata dönüşü geçersiz kalır.
- `core/src/kontrol/kontrol.h:28` açıklaması yeni kuralla eşitlendi. Mevcut kontrol mandalı reddedilen/out NULL başlangıcını ve gevşeme sonrası kalkışa kadar pencereyi zaten saklıyor; yeni A4 alanı yok.
- Derleme: testleri kapalı geçici CMake kökünden `cmake --build <geçici>/debug --target ida_core -j 3`: Apple Clang 17, ISO C17, depo uyarı politikası ve `-Werror` ile 32 çeviri birimi + statik kitaplık başarılı. İlk yapılandırmada sistem SDK/ld uyumsuzluğu (`unknown architecture arm64e.x1`) çıktı; `CMAKE_TRY_COMPILE_TARGET_TYPE=STATIC_LIBRARY` ile yalnız derleme/arşivleme yapıldı. Test programı çalıştırılmadı.
- Test çelişkisi: Statik taramada K71 için kesin çelişen bir assertion saptanmadı; `core/test/kontrol/test_acil.c:1296` tick nötrlüğünü kontrol ediyor ama geçerlilik/güvenli sınıf ve platformun eski komutu değiştirmesi için yeni bağımsız kapsam gerekiyor. Hata dönüşündeki `thr_valid = 0` beklentisi korunur. Testler çalıştırılmadı.
- Bağımsız kabul: silahlı ve taze IMU ile zaman çerçeveli tick, ızgara tick, IMU_REJECTED; reddedilen/out NULL çağrıda başlangıç; gevşeten tick sonrası ilk başarılı step'e kadar nötrlük; hata dönüşünde `thr_valid = 0`; pencere dışında eski davranış. Platformun önceki nötr dışı komutunun gerçekten değiştiği de sınanmalı.
- Okuma (EMNİYET): görevdeki W5-K71 küçük sürüm eki A4-K55/K56'nın önündedir; sözleşme belgesini mimar günceller. Çalışma zamanı davranışı test edilmedi.

## 2. Görev süresi ve ilerleme

- Bulgu doğrulandı. `core/src/cerceve/cerceve.c:613`, `core/src/gorev/gorev_yurut.c:372`, `core/src/gorev/gorev.h:115`: her çağrıda görülen acil dönem, ilk kabul edilen görev adımına taşınır. Dönemi aşan öğe süresi aralığı atılır; HOLD birikimi korunur fakat aralık sayacı yeniden kurulur; DIVE bandı yeniden başlar. Reddedilen/out NULL başlangıcını kabul edilen gevşetme örneği silemez.
- Toplam görev süresinden bilinen acil aralığı çıkarılır. Öteki duraklamalar ile ölü hesap GNSS bekleme sınırı değişmez. Gevşeten ızgara tick’inde ölçüm zamanı ilerlememişse ilk yeni ölçüme kadar davranış aralığı yeniden kurulur; eski ölçüm zamanından acil süresi geri eklenmez. (e) sırasında bayatlıkla başlayan dönem de `core/src/cerceve/cerceve.c:520` ile aynı çağrının anından saklanır. Yeni iç durumun boolean denetimi `core/src/gorev/gorev_yukle.c:406` içindedir; A4 değişmedi.
- Derleme: aynı geçici Debug `ida_core` hedefi başarıyla yeniden derlendi (Apple Clang 17, C17, uyarı hatadır). Test çalıştırılmadı.
- Okuma: bu görevin “görev süresine eklenmemeli” hükmü toplam görev süresini de kapsar; W5-K27'nin toplam süre sayılır notunun bu kısmını değiştirir. Öğede/ölçümde acil sınırını aşan bütün aralığı atmak muhafazakâr okumadır. Duvar saati ile ölçüm zamanı birbirinden çıkarılmaz.
- Bağımsız kabul: AUTO/HOLD'da son kabul → kısıtlayan ret/out NULL → gevşeten kabul; uzun basılı dönem; toplam süre eşiği; DIVE bandı; operatör duraklaması sırasında acil; SESSION_START; ilk adımda/yeni görevde acil; HOLD'un erken tamamlanmaması. Bunlar davranış olarak doğrulanmadı.
- Test çelişkisi: Statik okumada doğrudan çelişen assertion saptanmadı. `core/test/gorev/test_gorev_yurut.c:262` ve `:312` doğrudan görülen acili kapsıyor; reddedilen çağrı/gevşeten ızgara tick’i/ilk yeni ölçüm boşluğu bağımsız kabulde eklenmeli. Hiçbir test değiştirilmedi.

## 3. Kestirim

- İki bulgu da doğrulandı. `core/src/kestirim/kes_yatay.c:218`: GNSS sıfırlamasında `P_yeni = J P Jᵀ + R`; konumda tutum kolu, hızda tutum ve gyro sapması kolu taşınır; sıfırlanan iki eksenin birbiriyle ve kalan durumlarla çaprazları korunur. İlk konum kurulumu ve iki geri dönüş yolu aynı dönüşümü kullanır. DVL hız sıfırlaması bu işte değişmez.
- `core/src/kestirim/kestirim.c:817`, `core/src/kestirim/kestirim.h:270`: Ping1D ve DVL irtifası ölçüm damgasıyla bekletilir; IMU çıktı geçmişindeki ilgili aralıkta yönelim alınır (aralık sonundan sabit açısal hızla geriye taşıma). Ping eğim kapısı ve iki sensörün montaj kolu düzeltmesi o yönelimle bir kez yapılır; sonradan dönüş irtifayı değiştirmez.
- Derleme: geçici Debug `ida_core` hedefi Apple Clang 17/C17/`-Werror` ile başarıyla derlendi. Ufuk-anı yönelim yolu da aşama 2 başlamadan yeniden derlendi. Test çalıştırılmadı.
- Sınırlar/varsayımlar: ilk mertebe Jacobian ve GNSS gürültüsünün filtre durumundan bağımsızlığı; IMU aralığında sabit açısal hız ve mevcut gyro sapması. Yönelimi elde edilemeyen eski örnek kullanılmaz; güncel yönelimle yedekleme yok. İleri damgalı irtifa yeni IMU'yu bekler. Son ölçümden beri derinlik farkı taşınmaz; düz dip kabulü korunur. Bunlar ölçümle doğrulanmadı.
- Bağımsız kabul: düşük GNSS gürültüsü + sıfır olmayan kol; ilk kurulum/geri dönüş; konum-tutum ve hız-tutum/gyro çaprazları ile pozitif tanımlılık; eşzamanlı hız+konum sıfırlaması; sıfır kol; gecikmeli Ping/DVL'de dönme, eğim eşiğinin iki tarafı, yeni örnek olmadan irtifa sabitliği, geçmiş dışı/ileri damga/oturum yenileme.
- Test çelişkisi: Statik okumada doğrudan çelişen assertion saptanmadı. Mevcut `core/test/kestirim/test_kestirim_yatay.inc:1309` sabit eğimde irtifayı sınar; yeni gecikmeli/dönen durumun kanıtı değildir. GNSS/Ping davranışıyla test sayısal sonuçlarının değişip değişmediği çalıştırılmadığından bilinmiyor.

Aşama 1’in üç maddesi sırayla uygulandı ve derlendi; ardından aşama 2 uygulandı. Bağımsız davranış kabulü yapılmadı.

## 4. SCAN_LINES ve SCAN_POINT

- `core/src/gorev/gorev_tarama.c:1` yeni sabit bellekli desen yürütücüsüdür. SCAN_LINES: başlangıç köşesine yaklaşma, sağa ötelenen paralel hatlarda zikzak seyir, aralarda sekiz kirişli yarım daire dönüş. Bir çağrıda en çok bir bacak değişir. Duraklama sonrası hedef iç desen durumundan kurulur; hat sonlarında ve yay kirişlerinde hız sınırlı konum hedefiyle yakınsanır. `gorev_yurut.c` başlangıç, derinlik hedefi, zaman aşımı ve tamamlanma yoluna bağlar; `gorev.h` yalnız iç durum ekler; `kaynaklar.cmake` kaynağı derlemeye alır.
- SCAN_POINT: belirtilen noktada konum/derinlik toleransı içinde süre biriktirme ve saat yönünde tam yön turu. Süre ve gerçek sarılmış yön değişimi ayrı sayılır; yalnız referansın dönmesi tamamlanma sayılmaz. Duraklama/acil ve >100 ms ölçüm boşluğu tur birikimine girmez.
- `core/src/gudum/gudum_oto.c:130`: TUT isteğinde pozitif `hiz` varsa vektörün normunu sınırlar; eski TUT çağrıları 0 ile eski davranışı korur. Dikey referans modeli ve arıza önceliği kullanılır. Yükleme denetimi değişmedi, TARGET_ALIGN=8 reddedilir.
- Derleme: geçici Debug `ida_core`, Apple Clang 17/C17/`-Werror` başarılı. Test çalıştırılmadı.
- Okumalar/tahminler: A1 Tablo 3.6a hat aralığını zaten verir; sonar kapsaması/örtüşmesinden yeniden hesaplanmaz. Hat/istasyon hızı 0,25 m/s; dönüş 0,15 m/s, `sqrt(0,1 m/s² × yarıçap)` ve `0,20 rad/s × yarıçap` ile sınırlı; yarıçap hat aralığı/2; nokta yön hızı en çok 0,20 rad/s; yatay hat toleransı min(0,20 m, aralık/5), yay toleransı min(0,20 m, aralık/20), hat sonu 1 m içinde konum yaklaşması, derinlik bandı 0,20 m, tur sonu yön toleransı 0,05 rad. Hepsi ölçülmemiş başlangıç tahminidir. Sonar sektör süresi arayüzde yok; hızın gerçek kapsama yeterliliği doğrulanmadı.
- “Tam tur” yalnız güdüm kapsamında araç yönünün 2π dönüşü olarak okundu; sonar dönüşü/algılama beklenmez. SCAN_POINT p0 asgari tolerans içi süredir; kısa p0'da tam tur için süre uzar. `scan_leg_active` A4'te yoktur, üretilmedi; atış kontrol bağlantısı eklenmedi.
- Bağımsız kabul: 1 ve 100 hat, dar/geniş aralık, iki yöndeki dönüşler ve köşe/orijin dönüşümü, GLOBAL; hız/derinlik sınırları, sıra/COMPLETE/zaman aşımı; noktada toleranstan çıkma, ±π sarımı, kısa/uzun süre, yön referansına yetişememe; acil/PAUSE/RESUME/oturum yenileme. Dinamik davranış doğrulanmadı.
- Test çelişkisi: `core/test/gorev/test_gorev_yurut.c:374` içindeki `test_scan_yurutulmez`, yürütmede ABORTED/SURFACE bekler ve yeni davranışa aykırıdır; testler değiştirilmedi.

## 5. MANUAL

- `core/src/kontrol/kontrol.c:235`: MANUAL komutu altı ekseni önce sonluluk/[−1,1], ardından komut sırasındaki canlı kip ile denetler; OUT_OF_RANGE/BAD_MODE önceliği A4-K49/§3.17'dir. Son kabul edilen eksenler saklanır. `core/src/cerceve/komut.c:170` iç yönlendirmesi canlı çekirdek bağlamını verir; A4 değişmez.
- `core/src/kontrol/kontrol.c:261`, `core/src/gudum/gudum.c:374`: MANUAL'da altı eksen tau ölçekleriyle kuvvet/momente çevrilir. A4-K49'un STABILIZE ve DEPTH_HOLD anlamları da uygulanır. İstek, en az irtifa/derinleşme kapısından önce eklenir; arıza HOLD ve üstünde operatör isteği uygulanmaz. Mevcut kestirim, silah, itki, tahsis ve acil durdurma kapıları korunur.
- Silahsızlanma, kip değişimi/daraltması, oturum yenilemesi ve HOLD eski isteği bırakır; acil durdurma saklı eksenleri korur ve mevcut nötr/rampa yolunu kullanır. Yeni süre aşımı/ret nedeni eklenmedi; yer istasyonu canlılık arıza matrisi sürer.
- `core/src/kontrol/kontrol_param.def:129`: on B sınıfı ölçek, MAN_TAU_X/Y/Z/K/M/N, MAN_OMEGA_K/M/N, MAN_W_MAX (0x0560–0x0569). Varsayılanlar sırasıyla 40/40/80 N, 10/10/10 N·m, 0,8/0,8/0,6 rad/s ve 0,5 m/s; hepsi ölçülmemiş tahmindir. Genel LIM_* sınırları ayrıca geçerlidir. Şema özeti tablodan türetilir: kaynak metninden bağımsız hesapla 219 parametre / 3 436 B kanonik metin / `0xF24875938272D9BB` / 1 776 B blok. Eski blok yeni şemayla uyuşmaz; mevcut A4 yükleme/varsayılanlara dönme kuralı uygulanır.
- Derleme: kesinti öncesi Debug `ida_core` Apple Clang 17/C17/`-Werror` ile başarılı. Test çalıştırılmadı.
- Bağımsız kabul: altı eksenin ayrı ayrı ±1/0 ve aralık dışı/NaN/Inf değerleri; üç kipte ölçek/çerçeve; öteki kiplerde ret; aynı çağrıda kip/ARM sırası; yinelenen komut; tick/IMU_REJECTED'da saklama; ret/out NULL daraltması, HOLD/SURFACE/DISARM, acil basma/gevşeme/rampa; eski eksenlerin kip/oturum dönüşünde dirilmemesi.
- Kesin test çelişkisi: `core/test/test_komut.c:116` MANUAL'i UNSUPPORTED bekler; yeni komut bu beklentiyi değiştirir. `core/test/test_param_hiz.c:389` altın özeti `0xB8BE4410EC316B66`, metni 3260 ve bloğu 1696 bekler; üçü de artık uyuşmaz. Test dosyaları değiştirilmedi.

## Nihai derleme ve kapsam kaydı

Tüm sonuçlar yalnız derleme/arşivleme sonucudur; test ya da araç davranışı sonucu değildir. Ağ kullanılmadı, bağımlılık indirilmedi; commit/push/dal değişimi yapılmadı. Görev dosyası çalışma başında zaten yerelde vardı; içeriği değiştirilmedi.

Depo dışındaki geçici CMake kökü `BUILD_TESTING=OFF` ile yalnız `core/CMakeLists.txt` ekledi; `cmake/IdaAyarlar.cmake` ve `cmake/IdaCekirdekSiniri.cmake` aynen kullanıldı. Böylece kök projenin bağımlılık indirme yolları ve test hedefleri yapılandırılmadı. Kök `host-*`/`fw-*` ön ayarlarının tam uygulama bağlaması yapıldı denmiyor.

| Gerçek komut (geçici dizin adı kısaltıldı) | Sonuç |
|---|---|
| `cmake --build <geçici>/debug --target ida_core -j 3` | Apple Clang 17, Debug, C17, `-Werror`: başarılı |
| `cmake --build <geçici>/release --target ida_core -j 3` | Apple Clang 17, Release, C17, `-Werror`: başarılı |
| `cmake --build <geçici>/arm-release --target ida_core -j 3` | arm-none-eabi-gcc 14.3.1, Cortex-M33/FPv5 hard-float, `-O2 -g -DNDEBUG`, C17, `-Werror`: başarılı |
| `cmake --build <geçici>/arm-analyze --target ida_core -j 3` | aynı ARM araç zinciri, `-Og -g3`, `IDA_GCC_ANALYZER=ON` (`-fanalyzer`): başarılı |
| `git diff --check` | boşluk hatası yok |

Her nihai yapılandırma 33 çekirdek C kaynağını statik kitaplığa derler; hiçbir test ikilisi çalıştırılmaz. Başlangıçtaki Apple SDK/ld hatası statik derleme ile aşıldı; çalıştırılabilir dosya bağlama doğrulanmadı. MSVC `/W4 /WX /analyze`, Windows derlemesi, tam firmware bağlaması, kart ölçümü, SIL koşusu, belirlenimcilik ve performans **doğrulanmadı**. Testler yeniden açılınca emniyet değişikliği için bağımsız kabul gerekir (K20/K35).

Son statik kontrolde bulunan ve giderilenler: duraklama hedefinin tarama bacağı sanılması; ILOS doğrusunun hat sonundan sonra uzaması nedeniyle hat sonunda yakınsama; ızgara tick’iyle gevşemede eski ölçüm aralığının sayılması; yeni çağrı başı kancalarının bozuk durum kanıtını silmemesi (`cerceve.c:73`); (e)'de başlayan acil dönemin o çağrıdan saklanması. Bu durumlar yukarıdaki kabul listelerine dahildir; davranış denemesi yapılmadı.

Paylaşılan belge eki: `core/TASARIM.md` §14 ve `core/BENIOKU.md` son paragrafı. Önceki tarihli kayıtlar korunmuştur. `docs/DURUM.md`, karar günlüğü ve A4 küçük sürüm kaydı, görevdeki dosya sınırı gereği mimara bırakıldı. `tests/`, `core/test/`, `protocol/ida_link/test/`, A4 başlıkları ve görevde yasaklanan ürün dizinlerinde değişiklik yok.

## Düzeltme turu

- **S1 doğrulandı.** `core/src/gorev/ariza.c:36` satırındaki `DEPTH_HOLD` hücresi `GCS_1` için `WARN` verir. Önceki eksen bırakma koşulu bu düzeyde saklı komutu geçerli tutuyordu. `core/src/gorev/gorev.c:506` ve `core/src/gorev/gorev.h:246` mevcut `GCS_1` koşulunu (`ariza.c:263`) arıza düzeyinden bağımsız olarak sunar. `core/src/cerceve/cerceve.c:468` her kabul edilen çağrıda bu koşulu komutlar işlenmeden önce kontrol modülüne verir. `core/src/kontrol/kontrol.c:227` ve `core/src/kontrol/kontrol.h:202` eşik sağlanmışsa kipten bağımsız olarak saklı eksenlerin geçerliliğini kaldırır. Eşiğe denk gelen `HEARTBEAT` eski eksenleri geri getirmez. Aynı çağrıda gelen yeni `MANUAL` için mevcut kabul ve çıktı kuralları geçerlidir. W5-K72 `core/TASARIM.md:630` satırına işlendi.
- **S2 doğrulandı.** Acil aralığın `gorev_bas_ns` üzerine eklenmesi `GOREV_AZAMI_S` sınırını geciktiriyordu. `core/src/gorev/gorev_yurut.c:18` ve `:372` W5-K27 ile uyumlu. Toplam görev saati `:406` satırında başlar ve `:560` satırında ilk başlangıca göre değerlendirilir. Ölü hesap beklemesi `:433` satırındaki duvar saatiyle ilerler. `core/src/gorev/gorev.h:117` ve `:228` ile `core/src/cerceve/cerceve.c:520` ve `:613` artık yalnız acil dönem izini taşır. Bu iz öğe süresindeki ve HOLD ölçümlerindeki kesintiyi korur, DIVE_TO bandını yeniden başlatır. Bu raporun §2'sindeki eski toplam süre yorumu bu düzeltmeyle geçersizdir. Güncel kural `core/TASARIM.md:625` satırında yer alır.

**Derleme denetimi.** Önceki turun `BUILD_TESTING=OFF` olan geçici CMake kökü kullanıldı (`<geçici>`). Her yapılandırmada etkilenen 15 C kaynağı yeniden derlendi ve `ida_core` statik arşivi oluşturuldu. ISO C17 ve `-Werror` etkindi.

| Koşturulan komut | Sonuç |
|---|---|
| `cmake --build <geçici>/debug --target ida_core -j 3` | Apple Clang 17, Debug, başarılı |
| `cmake --build <geçici>/release --target ida_core -j 3` | Apple Clang 17, Release, başarılı |
| `cmake --build <geçici>/arm-release --target ida_core -j 3` | arm-none-eabi-gcc 14.3.1, Cortex-M33, başarılı |
| `cmake --build <geçici>/arm-analyze --target ida_core -j 3` | arm-none-eabi-gcc 14.3.1, Cortex-M33, `-fanalyzer`, başarılı |
| `git diff --check` | Boşluk hatası yok |

Bu turda yeni bir test çelişkisi saptanmadı. `core/test/gorev/test_gorev_yurut.c:262` ve `:312` öğe süresi ile HOLD birikimini, `:735` operatör duraklamasında toplam süre sınırını kapsar. §4 ve §5'te belgelenen önceki test çelişkileri geçerlidir. Test yazılmadı, değiştirilmedi veya çalıştırılmadı. Çalışma zamanı, Windows derlemesi ve tam firmware bağlaması doğrulanmadı.

**Bağımsız kabulde sınanacak durumlar**

- **S1.** `DEPTH_HOLD` kipinde sıfır dışı eksenlerle ilk eşiğin hemen öncesini ve tam eşiği karşılaştır. `WARN` altında eski eksenlerin o adımın güdüm isteğine girmediğini ve ikinci eşikte mevcut `SURFACE` davranışını doğrula. İlk eşiğe bir tick, `IMU_REJECTED` ya da reddedilen çağrıda ulaşılırsa sonraki başarılı adımı da denetle. Aynı çağrıda ve sonraki çağrıda gelen `HEARTBEAT` eski isteği canlandırmamalı. Yinelenen veya reddedilen `MANUAL` sonrasında eski eksenler uygulanmamalı ve yeni kabul edilen komutla kontrol yeniden sağlanabilmeli. `MANUAL` ve `STABILIZE` kiplerindeki mevcut `HOLD` davranışını da doğrula.
- **S2.** Toplam süre sınırının hemen öncesini ve tam eşiği, acil durdurma basılıyken ve eşiğe ulaşan ilk kabul edilen çağrı gevşemeyi de içerirken denetle. `GEOFENCE` ve mevcut görev iptali/yüzeye çıkma davranışı asıl görev başlangıcına göre tetiklenmeli. Ölü hesap için GNSS bekleme sınırını acil durdurma sırasında ayrı doğrula. Toplam sınırın altında, kabul edilen ve ret veya `out = NULL` çağrıda başlayan acil dönemleri ayrı ayrı sına. Öğe zaman aşımı kalan etkin süre sonunda tetiklenmeli, önceki HOLD birikimi korunup acil aralıkta artmamalı ve DIVE_TO bandı yeniden başlamalı. Gevşeten ızgara tick'inden sonraki ilk yeni ölçümü de denetle.
