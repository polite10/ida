# W5-sonar-isci-2 uygulama raporu

Ping1D ışın izlemesi, alıcı profili ve eko hesabı Ping360 ile aynı FIFO işçiye taşındı. Dünya iş parçacığı gönderim zamanını, cihaz ayarını, teslim sınırını, arıza zincirini ve teslim kuyruğunu yönetir. [Görev belgesi](../W5-sonar-isci-2.md) · [Uygulama](../../../sim/sonar/src/sonar_kumesi.cpp)

## İş paketi ve teslim

| Alan | Ping anında alınan değer |
|---|---|
| `DemetGirdisi` | Salt okunur sahne, `t_tx`, dönüştürücünün NED konumu, kafa → NED matrisi, ışın deseni ve sayısı, ping sayacı, ses hızı, soğurma, saçıcı hücresi boyu, örnek zamanı, kutu sayısı ve darbe |
| Philox | Işın, benek ve ölçüm anahtarlarının değer kopyaları. Çekilişler aynı ping numarasını ve ışın veya kutu indislerini kullanır. |
| Ping1D alıcı ayarı | Pencere başlangıcı, pencere uzunluğu ve kutu başına menzil adımı |
| Ping360 alıcı ayarı | Açı, örnek periyodu, darbe, frekans, kazanç, gürültü tabanı, yakın alan genliği ve TVG |
| `tani` ve `havada` | Tanı ayarı ve `t_tx` anındaki su yüzeyi kararı. Dünya havada ve kabul edilen işlerin ışın sayılarını gönderimde sayar. |

Sahne ve hareket tanımları kurulumdan işçi durana kadar sabit kabul edilir. İşçi, bağlı gövde dönüşümlerini paketteki `t_tx` ile değerlendirir. Böylece hareketli sahnede hesap dünya ilerlese de gönderim anına aittir. [Sahne uygulaması](../../../sim/sonar/src/ag_sahnesi.cpp) · [Sahne kullanım koşulu](../../../sim/sonar/include/ida/sonar/sonar_kumesi.hpp)

Ping1D için `dinleme = ns(2 × (scan_start + scan_length) / c)`, `bitis = t_tx + olcekle(dinleme + islem_suresi_ns)`. `olcekle` aynı cihaz saat kaymasını ve nanosaniye yuvarlamasını uygular. Her iki tür için `t_hazir = max(ust_sinir(bitis, h), t_tx + h)` ve arıza zincirine giren `t_teslim = max(bitis, t_hazir)`. Ping1D yansıma ofseti ve geçerlilik bayrağı toplama anında başlığa eklenir. Kuyruğun karşılaştırma sırası `t_teslim`, `sensor_id`, `inst`, `seq` olarak kalır. Üç normal koşuda sırasıyla 13, 13 ve 91 adımda iki türün çıktısı aynı `t_hazir` değerini taşıdı. [Gönderim, toplama ve sıralama](../../../sim/sonar/src/sonar_kumesi.cpp)

SIL ve HIL bariyerde dünya aynı sınırda vadesi gelen her sonucu toplar. Bekleme atomik yuva durumuna bağlıdır. HIL 1x bir iş hazır değilse satırı düşürür ve `sonar_gec` sayar. Yuva yalnızca işçi bitirince yeniden kullanılır. Geç veya sıraya alınamayan Ping1D pingi için son pencereyi korumayı seçtim. Zamanında alınan Ping1D sonucuyla otomatik menzil arıza zincirinden önce güncellenir. Sonraki ping aynı adımda başlayabilir ve bekleyen açık cihaz ayarı o pingde uygulanır. [İşçi ve otomatik menzil](../../../sim/sonar/src/sonar_kumesi.cpp)

## Bellek ve eşzamanlılık

| Paylaşılan veri | Sahiplik ve yayınlama |
|---|---|
| SPSC halka, `halka_yaz_`, `halka_oku_` | Dünya tek üretici, işçi tek tüketici. İndislerin release/acquire aktarımı halka girişlerini ve iş paketini yayınlar. Her türde dört etkin sonar ve her sonarda dört yuva ile kapasite en çok 32 iştir. |
| `SonarIsYuvasi` paket ve sonuç | Dünya boş yuvada paketi yazar. İşçi paketi halka üzerinden alır ve sonucu doldurur. `durum` release ile `kYuvaTamam` olur. Dünya acquire ile sonucu alır, sonra yuvayı yeniden kullanılabilir yapar. Geç düşürme işareti dünyaya aittir. |
| `uyan_sayac_`, `dur_` ve `durum` | Atomik. İşçi kuyruk veya kapanış bildiriminde, dünya yalnız SIL ve HIL bariyer teslim sınırında bekler. Atomik bekleme desteği yoksa uyuyup yeniden yoklar. |
| Sahne | Kurulumda sahiplenilir ve salt okunur paylaşılır. İşçi, sahne serbest bırakılmadan önce `join` edilir. |
| Çalışma ve teslim tamponları | Işın, yoğunluk ve profil hesabının çalışma tamponları işçiye aittir. Kurulumda ayrılan yük ve tanı tamponları yuva ile teslim havuzu arasında takas edilir. Teslim kuyruğu, otomatik menzil, arıza durumu ve sayaçlar dünyaya aittir. |

Dünya tarafındaki sabit bellekli adım ve teslim yolundan havuzun boşalması halinde ayırma kaldırıldı. Bu durumda satır düşer ve `tampon_yetersiz` artar. `siradaki` ve sınırsız `bosalt` çağırana bağımsız kayıt kopyası vererek havuz tamponunu geri döndürür ve sabit bellekli yolun dışında kalır. Tanı ve donma kopyalarının tamponları önceden ayrılır. Gilbert–Elliott geçişleri artan ham ölçüm zamanında tüketilir. Dünya yalnız sıradaki geçiş ve RNG sayacını saklar. [Tampon ve arıza kodu](../../../sim/sonar/src/sonar_kumesi.cpp)

`--gunluk 2` içindeki tamamlanan Ping360 iş sayısının ve ona bağlı süre ölçümünün kapsamı korunur. `sonar_gec` ve `isci_kuyruk_dolu` iki türü kapsar. [Sayaç tanımları](../../../sim/sonar/include/ida/sonar/sonar_kumesi.hpp)

## Derleme ve senaryo karşılaştırması

Mac arm64, macOS 27.2.1, Apple Clang 17.0.0, C++20. `host-release` ile `ida_sim` kaynak değişikliğinden önce derlendi ve ikili saklandı. Sonra aynı derleyici, SDK ve sürüm ayarlarıyla yeniden derlendi. Önce ve sonra derleyici uyarısı ve derleme hatası görülmedi. Kullanıcının belirttiği yerel bağımlılık kopyalarıyla CPM önbelleği kuruldu. Son CMake yapılandırması ve derleme uyarısız, ağ erişimi olmadan tamamlandı.

Her koşuda `--sonar --sil-hiz 0 --gunluk 2 --csv <yol> --sonar-csv <yol>` kullanıldı. İki CSV'ye ve süre alanları maskelenmiş tam stderr'e `cmp` uygulandı. Maskelenen değerler dünya adımının en uzunu, ping sınırları p50/p99, boşaltma en uzunu ve işçi ortalama/en uzun süreleriydi. Sayaçların tamamı karşılaştırmaya dahil edildi.

| Senaryo | .csv | .sonar.csv | Stderr sayaçları |
|---|---|---|---|
| `sonar-havuz.toml` | Aynı, 1 526 776 B | Aynı, 120 658 B | Aynı |
| `sonar-acik-su.toml` | Aynı, 1 526 776 B | Aynı, 120 658 B | Aynı |
| `gorev-acik-su-sil.toml` | Aynı, 30 963 182 B | Aynı, 2 600 708 B | Aynı |

Ayrı bir deneme ikilisinde, yalnız derleme dizinindeki sonar kaynak kopyası `SonarKumesiAyari::isci_yapay_gecikme_us` alanına ortam değişkeninden değer verdi. Bu ikilinin çıktıları kaynak değişikliğinden önceki ikiliyle karşılaştırıldı. Gecikme iki sonar türünün her işine uygulandı.

| Senaryo | Yapay gecikme / iş | .csv | .sonar.csv | Stderr sayaçları |
|---|---:|---|---|---|
| `sonar-havuz.toml` | 3 000 µs | Aynı | Aynı | Aynı |
| `sonar-acik-su.toml` | 3 000 µs | Aynı | Aynı | Aynı |
| `gorev-acik-su-sil.toml` | 3 000 µs | Aynı | Aynı | Aynı |
| `sonar-havuz.toml` | 15 000 µs | Aynı | Aynı | Aynı |

İkililer, derleme günlükleri, CSV'ler ve ham kapanış çıktıları `build/w5-sonar-isci-2/` altında.

## Dünya sonar adımı

Değerler aynı Mac'te önce ve sonra birer normal SIL koşusunun `--gunluk 2` kapanış çıktısından alındı. En uzun değer bütün dünya sonar adımlarını, p50 ve p99 yalnız ping çıkan adımları kapsar. Sürelere SIL teslim beklemesi dahildir.

| Senaryo | En uzun önce → sonra (µs) | Ping p50 önce → sonra (µs) | Ping p99 önce → sonra (µs) |
|---|---:|---:|---:|
| `sonar-havuz.toml` | 681,8 → 1 267,8 | 622,8 → 0,3 | 658,1 → 576,0 |
| `sonar-acik-su.toml` | 681,2 → 1 130,4 | 626,6 → 0,3 | 666,3 → 589,6 |
| `gorev-acik-su-sil.toml` | 870,6 → 1 437,2 | 627,2 → 0,3 | 666,2 → 4,3 |

Üç koşuda ping sınırı p50'si düştü ve en uzun adım arttı. Bu ölçümler azami hızdaki SIL'e aittir. Kartlı HIL 1x hızına veya geç satır sayısına ilişkin bir ölçüm yapılmadı.

## Doğrulanamayanlar

- Windows / MSVC `/W4`, atomik bekleme desteği olmayan standart kitaplık yolu, kartlı HIL 1x ve HIL bariyer çalıştırmaları.
- HIL 1x'te geç satır düşürmenin ve yuva dolmasının çalışma anı davranışı. Tanı ve Gilbert–Elliott geçişleri için bağımsız deneme yapılmadı. Sıfır ayırma ve paylaşılan verinin erişim sırası kod üzerinden incelendi.
- Otomatik test yazılmadı, değiştirilmedi veya çalıştırılmadı. Commit atılmadı.

## Derleme, deneme ve test (Claude Sonnet)

**Tarih ve ortam.** 2026-12-01. Apple M3 Pro, macOS 27.2.1; `host-release` (Apple clang 17.0.0, `-O3`, `-Wall -Wextra -Wconversion -Wdouble-promotion -Wfloat-conversion -Wshadow -Werror -ffp-contract=off`). Taban: `e8eccf7`. Çalışma ağacı: `is/w5-sonar-isci-2`. Sol'un raporundaki tablolar ve anlatım değişmeden korundu; aşağıda onunla çelişen ya da onu değiştiren yerler "değişti" diye işaretli. "Önce" ikilisi `e8eccf7`'nin temiz kaynağından (`git archive`, ayrı dizin, aynı derleyici ve SDK) derlendi; ana ağaçtaki ikili kullanılmadı.

### 1. Derleme

- Sol'un kodu ve benim değişikliklerim `host-release`'te (587 adım) **0 hata, 0 derleyici uyarısı** (`-Werror` açık). Bağlayıcıda yalnız bu işte değişmeyen test hedeflerinden gelen `ld: ignoring duplicate libraries` uyarıları var (core/protocol testleri; `ida_sim` ve sonar hedeflerinde yok). "Önce" ikilisi de 0 uyarı.
- MSVC `/W4` ve Windows derlemesi **yapılmadı** (bu makinede yok). Kodu MSVC gözüyle okudum: bulgu yok (süslü parantezli başlatmalarda daraltma yok, işaretli/işaretsiz karşılaştırma ve gölgeleme yok; `std::atomic<std::uint32_t>::wait/notify` C++20, MSVC STL'de var). `__cpp_lib_atomic_wait` olmayan yedek yol (50 µs / 200 µs uyku) yalnız okundu, **derlenmedi**.

### 2. Kod incelemesi

Sol'un §"Bellek ve eşzamanlılık" tablosunu kodla tek tek karşılaştırdım; tablo doğru. Özet: dünya ile işçi arasında paylaşılanlar yuva `durum` (atomik; dünya `kYuvaKuyrukta`/`kYuvaBos` yazar, işçi `kYuvaTamam` release), yuva `paket` (yalnız `durum == kYuvaBos` iken dünya yazar; `halka_yaz_` release → işçi acquire; işçi yalnız okur), yuva `sonuc` (işçi `kYuvaTamam` release öncesi yazar; dünya acquire sonrası okur/takas eder), SPSC halka ve `halka_yaz_`/`halka_oku_` (release/acquire; halka girişi `halka_oku_` ilerlemeden önce okunur), `uyan_sayac_` (kayıp uyanma yok: işçi `beklenen`'i halkadan önce okur), `dur_` ve salt okunur `Sahne`. `Ic::isci` son üye olduğundan `~Ic` içinde işçi, sahne ve öteki üyelerden önce `join` edilir. Dünya yolunda kilit yok (bekleme `std::atomic::wait`); dünya yolunda ayırma yok (`sonar_ayirma`, `sonar_a3` testleri geçti). İş paketi gerçekten değişmez: işçi `Ic`'nin başka hiçbir alanına dokunmaz; paket `DemetGirdisi` (tamamı sayısal, `Sahne*` salt okunur) ve üç 8 B Philox anahtarı kopyasıdır; RNG çekilişleri `(ping_no, ışın/kutu indisi)` ile açık yerli olduğundan işçinin hızı ve iki türün aynı işçide sıralanması akışı değiştiremez.

Sol'un Ping360 işinde bulduğum hatanın (sayaçların toplama anında artması) Ping1D'deki karşılığı **yok**: `ping`, `isin` ve `havada` ping anında dünyada sayılıyor (`isi_gonder`, `ic::isin_adedi`). Doğrulama: 600 s görev koşusunun kapanış satırı (havada 598 dahil) "önce" ile aynı; yeni test `isci_p1d_gecikme_bagimsiz` (koşunun sonunda işçide uçuştaki Ping1D pingi) ve mutasyon M3.

Bulgular ve düzeltmeler:

1. **Havuz tükenince SIL'de kayıt düşüyordu (değişti; belirlenimcilik).** Sol, havuz boşalırsa kaydı düşürüp `tampon_yetersiz` artırıyordu. Eski akış (işçisiz ve `e8eccf7`) bu durumda tampon ayırıp kaydı teslim ediyordu. Havuz sonar başına 34 kayıtlıdır: en çok 16 kayıt kuyrukta (`kKuyrukSiniri`; 17.'sinde en eski atılır), en çok 16'sı çağıranın elinde (sunucunun düzeni `geri_al` + `bosalt(t, v, kapasite)`: kapasite = 16 × sonar sayısı) → en kötü durum 32 ≤ 34; `geri_al` çağıran kullanıcıda havuz hiç tükenmez (test `isci_havuz_siniri`: 4 Ping1D + 4 Ping360, her adımda 8 kayıt, 300 adım, `tampon_yetersiz = 0`; hiç boşaltmayan kullanıcıda da 0, yalnız `kuyruk_tasma` artıyor). Tükenebilen tek durum, `geri_al` çağırmayan kullanıcıdır; orada SIL çıktısının işçisiz akıştan farklı olması belirlenimciliği bozardı. Düzeltme (`bekleyeni_topla`): `isci_bekle` (SIL, HIL bariyer) iken tampon ayrılır, `tampon_yetersiz` sayılır, kayıt korunur; HIL 1x'te dünya iş parçacığı ayırma yapmasın diye eski gibi kayıt düşürülür ve sayılır. Sınama: `isci_havuz_siniri` (kural dışı kullanıcı, SIL: 2 392 kaydın 2 392'si uyan kullanıcıyla bayt bayt aynı, havuz aşımı 2 120; HIL 1x: 2 400 pingin 272'si teslim, 2 120'si havuzdan düşürüldü, hesap tutuyor) ve mutasyon M4.
2. **Ölçüm ayrıştırması (yeni; yalnız ölçüm).** Sol'un "en uzun dünya sonar adımı arttı" gözlemi, bariyerde bekleme süresini kapsıyordu. `SonarSayaclari`'na `bariyer_bekleme`, `bariyer_bekleme_ns`, `bariyer_bekleme_en_uzun_ns`, `adim_bekleme_ns` eklendi (yalnız sonuç hazır değilken saat okunur) ve `ida_sim --gunluk 2` kapanışında ayrı bir satır yazıyor ("dünyanın kendi işi, bekleme hariç"). Varsayılan stderr değişmedi. Sonuç §3'te.
3. **Gilbert–Elliott artık akışlı (not; sorun yok).** Sol, `ge_anlar` dizisini (koşu boyunca büyüyor, dünya yolunda ayırma) sıradaki geçiş anı + sayaç ile değiştirmiş. Eşdeğerlik koşulu: sorgu zamanının (`t_meas`) sonar başına artan olması. Ping1D için de sağlanır: sonraki ping, önceki kayıt toplanmadan atılamaz (`t_hazir ≥ bitiş = t_tx + dinleme + işlem`) ve yansıma anı `t_tx + d/c < t_tx + dinleme/2`; yani `t_meas` kesin artandır (saat kayması ±%10'a kadar). Pencere dışı sorgu GE durumunu ilerletmez. `ariza_desenleri` ve yeni `isci_p1d_yasam_ariza` (Ping1D GE kayıp) geçti.
4. **Otomatik menzil toplama sınırına kaydı (not; sorun yok).** Eski akış menzili ping anında, yeni akış `t_hazir`'da (arıza zincirinden önce) güncelliyor. SIL ve bariyerde sonraki ping `t_hazir`'dan önce atılamaz (tek bekleyen yuva) ve aynı adımda önce toplama, sonra ping olur; bekleyen `p1d_yeni` her iki akışta da sonraki pingde menzili ezer. Sol'un kaldırdığı `!s.p1d_yeni` koşulu ölü koşuldu (`p1d_yeni` ping başında tüketiliyordu). Kanıt: üç senaryo ve yavaş işçi `cmp` tabloları; menzil güncellemesini kapatan mutasyon M7 (testler yakalıyor) ve geç satırda güncelleyen mutasyon M5 (yeni test yakalıyor). `ping1d_en_kisa_aralik_ns()` yalnız kurulumda çağrılıyor (`sunucu.cpp`), menzil gecikmesinden etkilenmez.
5. **HIL 1x'te Ping1D satırı da "geç" düşebilir (mimara bilgi).** Eskiden Ping1D dünyada eşzamanlı üretildiğinden hiç düşmezdi. Şimdi aynı işçi Ping360 işlerinin ardında sıralanıyor (FIFO); en erken `t_hazir = t_tx + 1,25 ms` ve tipik pencerede 4–10 ms var. Kartlı koşuda geç sayacı §6'da.
6. Sol'un önceki dilimden gelen notları (kapanışta `bad_alloc` işçide `terminate`; `Sahne` ping uçuştayken değiştirilmemeli) geçerli, yeni bir risk eklenmedi.

### 3. Belirlenimcilik (bağlayıcı): `cmp` sonuçları

Yöntem: her koşuda `--sonar --sil-hiz 0 --gunluk 2 --csv <yol> --sonar-csv <yol>` (z1 ve sonarsız görevde `--sonar`/`--sonar-csv` yok). İki CSV `cmp` ile; tam stderr, yalnız süre ölçümü alanları (`sonar adımı (dünya…)`, `sınır içinde boşaltma en uzun`, `iş süresi ort/en uzun`) maskelenip ve yeni "dünyanın kendi işi" satırı çıkarılıp `cmp` ile karşılaştırıldı (`ping`, `ışın`, `havada`, `kayıp`, `teslim`, taşma sayaçları dahil kalır). "Önce" = `e8eccf7`; "yeni" = bu çalışma ağacının son hali.

| Senaryo | `.csv` | `.sonar.csv` | stderr kapanış sayaçları |
|---|---|---|---|
| `z1.toml` (sonarsız, 90 s) | Aynı, 4 613 526 B, `95648528` | – | Aynı |
| `sonar-havuz.toml --sonar` (30 s) | Aynı, 1 526 776 B, `5e248f03` | Aynı, 120 658 B, `765a69f7` | Aynı |
| `sonar-acik-su.toml --sonar` (30 s) | Aynı, 1 526 776 B, `5e248f03` | Aynı, 120 658 B, `c3eda0bc` | Aynı |
| `gorev-acik-su-sil.toml --sonar` (600 s görev) | Aynı, 30 963 182 B, `990761c8` | Aynı, 2 600 708 B, `dd9be25b` | Aynı |
| `gorev-acik-su-sil.toml` (sonarsız) | Aynı, 30 963 182 B, `990761c8` | – | Aynı |

(Düzeltmelerimden hemen sonraki ikili ve son hâl ayrı ayrı koşturuldu; ikisi de beş satırda aynı; Sol'un ham hâli, düzeltmelerimden önce, yalnız `sonar-havuz` için denendi ve aynıydı. `.csv` ve `.sonar.csv` karşılaştırmaları `cmp`, SHA-256 öneki yalnız tanıma içindir. `gorev-havuz.toml` ve `ornek-havuz.toml` bu ağaçta `assets/ornek/havuz_ornek.glb` eksik olduğundan çalışmaz; karşılaştırılamadı. Koşulan senaryoların Ping1D ve Ping360 sayıları: `sonar-havuz` 580 + 444 kayıt, 1 046 ping; `gorev-acik-su-sil` 12 000 Ping1D + 8 888 Ping360 ping, 20 890 ping, 6 031 havada.)

**Yapay yavaş işçi.** Deney, depoya girmeyen bir kopya ağaçta (`sunucu.cpp`'ye `IDA_ISCI_UYKU_US` ortam değişkenini `SonarKumesiAyari::isci_yapay_gecikme_us`'a aktaran bir satır eklendi; depoda yok) yapıldı; iki sonar türünün her işine uygulanır; "önce" ikilisinin çıktısıyla `cmp`:

| Senaryo | İşçi gecikmesi / iş | `.csv` | `.sonar.csv` | stderr sayaçları | Duvar süresi |
|---|---:|---|---|---|---:|
| `sonar-havuz.toml --sonar` | 500 µs | Aynı | Aynı | Aynı | 2 s |
| `sonar-acik-su.toml --sonar` | 500 µs | Aynı | Aynı | Aynı | 2 s |
| `gorev-acik-su-sil.toml --sonar` | 500 µs | Aynı | Aynı | Aynı | 33 s |
| `sonar-havuz.toml --sonar` | 3 000 µs | Aynı | Aynı | Aynı | 5 s |
| `sonar-acik-su.toml --sonar` | 3 000 µs | Aynı | Aynı | Aynı | 5 s |
| `gorev-acik-su-sil.toml --sonar` | 3 000 µs | Aynı | Aynı | Aynı | 101 s |
| `sonar-havuz.toml --sonar` | 15 000 µs (pencerelerden uzun: dünya her pingde bekler) | Aynı | Aynı | Aynı | 23 s |
| `sonar-acik-su.toml --sonar` | 15 000 µs | Aynı | Aynı | Aynı | 23 s |
| `gorev-acik-su-sil.toml --sonar` | 15 000 µs (≈ 21 000 iş) | Aynı | Aynı | Aynı | 437 s |

**Dünya sonar adımının ayrıştırılması (SIL, bu Mac, `--sil-hiz 0`).** Ölçüm satırı: `sonar dünya adımı (kendi iş, bekleme hariç)`.

| Senaryo (SIL, `--sil-hiz 0`) | Önce: dünya sonar adımı en uzun · ping p50 / p99 (µs) | Yeni: aynı ölçüt, bekleme dahil | Yeni: dünyanın kendi işi (bekleme hariç) ping p50 / p99 · en uzun (µs) | Yeni: bariyer beklemesi (sınır sayısı · toplam · en uzun) | SIL duvar süresi önce → yeni |
|---|---|---|---|---|---|
| `sonar-havuz.toml` (30 s) | 640,9 · 558,8 / 608,8 | 1 115,8 · 0,2 / 543,0 | 0,2 / 3,8 · 4,4 | 600 · 537,9 ms · 1 115,1 µs | 0,48 → 0,66 s |
| `sonar-acik-su.toml` (30 s) | 685,5 · 579,5 / 673,8 | 1 014,8 · 0,2 / 551,9 | 0,2 / 3,7 · 10,2 | 600 · 491,3 ms · 1 014,5 µs | – |
| `gorev-acik-su-sil.toml` (600 s) | 1 111,8 · 591,5 / 661,2 | 1 033,1 · 0,3 / 3,9 | 0,3 / 3,7 · 13,8 | 12 000 · 8 162 ms · 1 032,9 µs | 8,8 → 10,2 s |

Okuma. (i) Sol'un gözlemi (en uzun adım ≈ 0,68 → 1,1–1,4 ms) doğru ama **işin kendisi artmadı: bekleme**. "En uzun adım" ile "en uzun bariyer beklemesi" aynı değer (1 115,8 / 1 115,1 µs); dünyanın kendi işi p99'da ≤ 4 µs, en uzunda ≤ 14 µs (600 s görev). Eskiden dünya her pingde ≈ 0,56–0,59 ms ışın izliyordu; şimdi ping adımı ≈ 0,2–0,3 µs ve ışın izleme işçide. (ii) Bariyerde dünya zamanının büyük kısmı beklemedir (görevde 10 s'nin 8,2 s'si). Bu SIL'de zararsızdır ama **SIL duvar süresi arttı** (havuz 0,48 → 0,66 s, görev 8,8 → 10,2 s; üç ve iki koşunun hepsinde aynı): eskiden Ping1D dünyada Ping360 işçide paralel koşuyordu, şimdi tek işçi iki türün işini sırayla yürütüyor. Çıktı ve belirlenimcilik etkilenmiyor. Ölçülmedi ama öneri: SIL hızı önemli olursa tür başına işçi (mimar kararı; bu işin kapsamı "tek işçi"). (iii) Bu ölçümler bu Mac'te ve SIL'de; HIL 1x'in dünya adımı §6'da.

### 4. Veri yarışı: ThreadSanitizer

Önceki dilimdeki yolla (`build/tsan`; Xcode'un clang 17 TSan çalışma zamanı bu makinede çalışmıyor; Command Line Tools'un Apple clang 21'i, `-fsanitize=thread -O1 -g`; `CMakePresets.json`'a eklenmedi). **0 rapor**: yeni dört test, eski dört işçi testi (`isci_*`), `belirlenimcilik`, `sonar_bagimsizligi`, `ariza_etkileri`, `ariza_desenleri`, `zaman_ping360`, `zaman_ping1d`, `zaman_hareket`, `sol2_ping1d_pencere`, `sol4_motor`, `sol6_saat_kaymasi`, `kurulum_hatalari`, `ag_hareket` (toplam 20 test) ve TSan'lı `ida_sim` ile sonarlı SIL koşuları `sonar-havuz.toml` ve `sonar-acik-su.toml` (`--sonar --sil-hiz 0`; çıktıları TSan'sız "önce" CSV'siyle de aynı). **TSan'ın bu kodda gerçekten yakaladığına kanıt (mutasyon):** kopya ağaçta işçinin `kYuvaTamam` yazımı ve dünyanın okumaları `relaxed` yapıldı → `isci_p1d_gecikme_bagimsiz` 70 rapor verdi (`bekleyeni_topla`'daki profil takasıyla işçideki yazma arasında yarış). TSan'la koşmayanlar: HIL kipi (kart gerekir; `isci_bekle = false` yolu birim testlerinde TSan altında koştu), A3/WebSocket iş parçacıkları açıkken sonarlı koşu, Windows.

### 5. Testler (yeni; yazan Claude Sonnet, K20 bağımsızlığı)

`sim/sonar/test/test_isci.cpp`'nin sonuna dört test eklendi (var olan testlere dokunulmadı); `test_ana.cpp` ve `sim/sonar/CMakeLists.txt`'te `sim.sonar.isci_p1d_*` ve `sim.sonar.isci_havuz_siniri` olarak kayıtlı (CTest süre sınırı 180 s). `ctest -R sonar`: **68/68 geçti** (Sol'un hâlinde 64; +4 yeni), 1 test atlandı (`butunleme.a3_sonar_web`: web derlemesi gerektiriyor, bu işte araştırılmadı).

| Test | Ne sınar | Süre |
|---|---|---|
| `isci_p1d_gecikme_bagimsiz` | İki Ping1D (biri otomatik menzil) + iki Ping360, taban yaklaşır → araç sudan çıkar → tekrar suda (pencere 29 farklı değer, 24 eko, 31 havada ping): işçi 0 / 0,5 / 3 / 11 ms iken kayıtlar, teslim adımları ve sayaçlar aynı; Ping1D'nin çıktısı Ping360 işlerinden bağımsız (Ping360'sız kümeyle aynı); koşunun sonunda işçide uçuşta kalan Ping1D pingi ve havadaki ping sayaçlarda sayılır | ≈ 4 s |
| `isci_p1d_bariyer_hil` | Bariyer: işçi 80 ms, kayıt `t_hazir` adımında teslim, dünya o adımda bekler, öncesinde beklemez, bekleme sayaç ve süresi ölçülür; iki tür aynı sınırda (Ping1D 7 m ve Ping360, ikisi adım 8): tek işçi 2 × 40 ms, dünya aynı sınırda ikisini de bekler; HIL 1x: 300 ms işçi, 600 adımda beklemez, `sonar_gec` ve `isci_kuyruk_dolu` artar, geç satır teslim edilmez, korunum yasası; Ping1D + Ping360 birlikte HIL 1x'te de beklemez; **otomatik menzil geç satırda**: ping aralığı 1 ms, ping tempoyu pencere belirler: bariyer+otomatik 199 ping, bariyer+sabit 100, HIL 1x+otomatik+bütün satırlar geç 100 (pencere değişmedi); gerçek zamana bağlı HIL 1x'te teslim edilen her Ping1D satırı bariyer referansıyla bayt bayt aynı | ≈ 1,5 s |
| `isci_havuz_siniri` | 4 Ping1D + 4 Ping360: uyan kullanıcıda havuz tükenmez (`tampon_yetersiz` 0, 2 392 kayıt); hiç boşaltmayan kullanıcıda kuyruk taşar ama havuz tükenmez; kural dışı kullanıcı SIL'de: havuz tükenir (2 120 aşım) ama kayıt düşmez, çıktı uyan kullanıcıyla aynı; HIL 1x'te: kayıt düşürülür ve sayılır (2 400 pingin 272 teslim + 2 120 havuz düşen + ≤ 8 bekleyen) | ≈ 0,5 s |
| `isci_p1d_yasam_ariza` | Dört Ping1D iş sürerken yıkım (< 3 s); iş sürerken yeniden `kur`; duraklatma (30 ms kesintiler, `t_hazir` sınırlarının hemen öncesi); 40 kur/adımla/yık turu; 8 arıza türü Ping1D hedefinde (kayıp, donma, donma zaman damgası, yanlış geçerlilik, kendini bildiren, geç teslim sıra bozmalı, Bernoulli, Gilbert–Elliott) işçi 0 / 2,5 ms aynı; uçuştaki işle `arm`/`disarm`; HIL 1x + arıza (geç sayacı artar, havuz boşalmaz) | ≈ 10 s |

**Testlerin kendini sınaması (mutasyon; kopya ağaçta, depoya girmedi).** Her mutasyonda yeni ve eski sekiz işçi testi koşturuldu:

| Mutasyon | Yakalayan yeni test | Eski testlerden yakalayan |
|---|---|---|
| M1 Ping1D için bariyer beklemesi yok | `isci_p1d_gecikme_bagimsiz`, `isci_p1d_bariyer_hil`, `isci_p1d_yasam_ariza` | `isci_gecikme_bagimsiz`, `isci_yasam_dongusu` |
| M2 HIL 1x'te Ping1D beklenir | `isci_p1d_bariyer_hil`, `isci_p1d_yasam_ariza` | `isci_ariza_tutarli` |
| M3 Ping1D `isin`/`havada` sayaçları toplama anında | `isci_p1d_gecikme_bagimsiz` | `isci_gecikme_bagimsiz` |
| M4 havuz tükenince SIL'de de kayıt düşer (Sol'un ilk hali) | `isci_havuz_siniri` | yok |
| M5 geç satırda da otomatik menzil güncellenir | `isci_p1d_bariyer_hil` | yok |
| M6 Ping1D `t_hazir` pencereyi yok sayar | `isci_p1d_gecikme_bagimsiz`, `isci_p1d_bariyer_hil` | yok |
| M7 otomatik menzil hiç güncellenmez | `isci_p1d_gecikme_bagimsiz`, `isci_p1d_bariyer_hil` | yok |

Ek olarak M1–M7'den dördü (M4, M5, M6, M7) eski testlerce hiç yakalanmıyordu: yeni testlerin gerekliliği buradan.

`ctest -R sonar` (son hâl, `-j 4`): `sim.sonar.*` 41/41 (Sol'un hâlinde 37; +4 yeni), öteki sonarlı testler (`butunleme.sonar_*` ve `sonar_hil_olcum_1200/600`, `sim.senaryo.sonar_*`, `sim.kopru.sonar_*`, `firmware.birim.sonar_resim`) 27/27; toplam **68/68 geçti**, `butunleme.a3_sonar_web` atlandı (web derlemesi gerekir). Tam `ctest` koşulmadı (K35: yalnız sonarla ilgili olanlar).

### 6. Kartta ölçüm (HIL 1x; tek kart, tek ST-LINK kablosu)

**Düzenek.** `docs/olcumler/W5-kart-son-olcum.md` yöntemi: `scenarios/gorev-acik-su-hil.toml` olduğu gibi (600 s, `hil_1x`), `ida_sim --senaryo … --kok <bu ağaç> --seri <ST-LINK sanal portu> --gunluk 2 --sonar --a3-port 47100 --a3-bekle --a3-surekli --csv …`; `Başlat` ve `Durdur` A3 HTTP ile (`POST /api/v1/calistirma/baslat`, `…/durdur`), durum 1 s'de bir yoklandı; panel, WebSocket istemcisi, 3B ve kayıt **yok**; A3 açık. Kart yazılımı **yüklenmedi** (kartta önceden yüklü imaj değişmedi); hiçbir atış, silahlandırma ya da kilitlenme komutu gönderilmedi (yalnız `baslat` ve `durdur`); kartın atış kontrol durumu bütün koşuların sonunda `state 0`. "Önce" ikilisi `e8eccf7`'nin temiz kaynağından (`git archive`), "yeni" bu ağacın son hâli; aynı makinede, aynı saatlerde (yaklaşık 19:55–20:41) art arda ve 60 s'lik koşularda dönüşümlü (yeni / önce / yeni / önce) koşuldu. 60 s'lik koşular `Durdur` ile sim 60 s'de bitirildi. Makine: başka oturumların kartsız iki `ida_sim` SIL süreci arka planda çalışıyordu (CPU payı < %1); kartlı koşular sırasında ben başka ağır iş (derleme, test, TSan, SIL) çalıştırmadım. Her satır **tek koşudur**.

Sütunlar: `sim_gecikmesi` = A3 `sayaclar.sim_gecikmesi` (= kapanıştaki "sim gecikmesi"); "TF geç yazım" = TF yazımının sınıra göre en büyük gecikmesi; "dünya sonar adımı" = dünya iş parçacığında sonar adımı (HIL 1x'te bekleme yoktur, "kendi iş" ile aynıdır); "sonar geç / kuyruk dolu / havuz" = `sonar_gec` / `isci_kuyruk_dolu` / `tampon_yetersiz`; "Ping360 iş süresi" = işçide Ping360 hesabının duvar süresi (Ping1D işleri ölçülmüyor); "HIL uyanma" = HIL döngüsünde sınır bekleyişinin gecikmesi.

**A. Sonar açık (Ping1D + Ping360), standart senaryo; ve daraltma.**

| Koşu | İkili | Süre | Etkin sonar | Çalıştırma geçersiz | `sim_gecikmesi` | Kaçırılan parti / geç yanıt | TF geç yazım en çok (ms) | Dünya sonar adımı en uzun / ping p50 / p99 (µs) | Sonar geç / kuyruk dolu / havuz | Ping360 iş süresi ort / en uzun (µs) | HIL uyanma p99 / en çok (µs) |
|---|---|---|---|---|---:|---|---:|---|---|---|---|
| önce-tam | önce | 600 s (görevin tamamı) | Ping1D+Ping360 | `0x424` | 5535 | 0 / 0 | 3,171 | 4748,7 / 1184,1 / 2122,9 | 0 / 0 / 0 | 385,0 / 2207,0 | 405,3 / 3518,1 |
| yeni-tam1 | yeni | 600 s (görevin tamamı) | Ping1D+Ping360 | `0x0` | 0 | 0 / 0 | 0,045 | 69,2 / 4,8 / 20,6 | 0 / 0 / 0 | 379,4 / 3389,4 | 1,9 / 83,4 |
| yeni-tam2 | yeni | 600 s (görevin tamamı) | Ping1D+Ping360 | `0x0` | 0 | 0 / 0 | 0,061 | 31,1 / 5,0 / 13,9 | 0 / 0 / 0 | 395,2 / 2171,6 | 2,0 / 85,0 |
| önce-k1 | önce | 60 s | Ping1D+Ping360 | `0x400` | 84 | 0 / 0 | 1,100 | 2732,0 / 740,5 / 1681,2 | 0 / 0 / 0 | 278,9 / 1404,0 | 132,8 / 1493,0 |
| önce-k2 | önce | 60 s | Ping1D+Ping360 | `0x424` | 483 | 0 / 0 | 1,202 | 2797,8 / 1189,2 / 2687,5 | 0 / 0 / 0 | 381,9 / 1582,8 | 400,9 / 1560,3 |
| yeni-k1 | yeni | 60 s | Ping1D+Ping360 | `0x0` | 0 | 0 / 0 | 0,024 | 23,1 / 4,4 / 11,5 | 0 / 0 / 0 | 185,6 / 957,4 | 1,5 / 17,3 |
| yeni-k2 | yeni | 60 s | Ping1D+Ping360 | `0x0` | 0 | 0 / 0 | 0,005 | 25,8 / 4,6 / 11,9 | 0 / 0 / 0 | 284,5 / 1433,4 | 1,6 / 11,9 |
| yeni-k3 | yeni | 60 s | Ping1D+Ping360 | `0x0` | 0 | 0 / 0 | 0,004 | 23,1 / 4,5 / 11,0 | 0 / 0 / 0 | 332,0 / 1406,5 | 1,6 / 11,6 |
| önce-p1d-1 | önce | 60 s | yalnız Ping1D | `0x424` | 480 | 0 / 0 | 2,115 | 3736,9 / 1626,5 / 2733,2 | 0 / 0 / 0 | 0,0 / 0,0 | 400,2 / 2499,9 |
| yeni-p1d-1 | yeni | 60 s | yalnız Ping1D | `0x0` | 0 | 0 / 0 | 0,022 | 28,0 / 5,2 / 13,0 | 0 / 0 / 0 | 0,0 / 0,0 | 2,0 / 61,2 |
| yeni-p1d-2 | yeni | 60 s | yalnız Ping1D | `0x0` | 0 | 0 / 0 | 0,005 | 35,8 / 5,2 / 13,2 | 0 / 0 / 0 | 0,0 / 0,0 | 2,0 / 56,3 |
| yapay-4ms-k1 | yeni + işçiye 4 ms yapay gecikme (deneme kopyası) | 60 s | Ping1D+Ping360 | `0x0` | 0 | 0 / 0 | 0,019 | 26,2 / 5,2 / 13,7 | 55 / 0 / 0 | 5209,4 / 7586,5 | 2,0 / 55,2 |


Okuma:

1. **Yeni ikili sonar açıkken 5 / 5 koşuda geçerli (`0x0`): 600 s × 2 ve 60 s × 3; hepsinde `sim_gecikmesi` 0, kaçırılan parti 0, geç yanıt 0.** Önce ikilisi 3 / 3 koşuda geçersiz (600 s: `0x424`, `sim_gecikmesi` 5 535; 60 s: `0x400` (84) ve `0x424` (483)).
2. **Neden: dünya iş parçacığındaki sonar adımı bitti.** Dünya sonar adımı en uzun 4 748,7 µs → 69,2 ve 31,1 µs (600 s; yaklaşık 70–150 kat); ping sınırlarında p99 2 122,9 → 20,6 ve 13,9 µs; TF geç yazım en çok 3,171 ms → 0,045 ve 0,061 ms; HIL uyanma p99 405,3 → 1,9 ve 2,0 µs, en çok 3 518 → 83 ve 85 µs; TF periyodu en az / ort. / en çok 4,955 / 5,000 / 5,044 ms (yeni-tam1). Ping1D ve Ping360'ın ışın izlemesi artık işçide; dünyada yalnız paket kurma ve toplama kalıyor.
3. **Yalnız Ping1D açıkken de geçerli**: yeni 2 / 2 (`0x0`), önce 1 / 1 geçersiz (`0x424`, 480). Yani önceki dilimde kalan nedenin (Ping1D) gerçekten bu olduğu ve bu işle kapandığı ölçüldü.
4. **İşçi her koşuda zamanında bitti**: gerçek koşularda "geç" 0, "kuyruk dolu" 0, havuz 0 (HIL 1x geç-düşürme yolu doğal koşuda **tetiklenmedi**). Bu yolu kartlı koşuda sınamak için deneme kopyasında işçiye iş başına 4 ms yapay gecikme verdim (`IDA_ISCI_UYKU_US`; depoda yok): geç 55 (Ping1D kaydı yaklaşık 1 204 → 1 154), dünya sonar adımı etkilenmedi (en uzun 26,2 µs), kart ve koşu geçerli (`0x0`, `sim_gecikmesi` 0). Yani düşen satır dünyayı bekletmiyor, kartı da bozmuyor.
5. Kart bağlantısı: CRC 0, atlanan bayt 0 her koşuda; karttan gelen sıra boşluğu (çalıştırma oturumunda) 600 s'de önce 39, yeni 3 ve 9; geçerlilik bitlerine yansımadı (bu işin konusu değil; bilgi).
6. Sınırlar: tek makine, tek kart, art arda koşular; yeni 7 (5 + 2) geçerli, önce 4 geçersiz koşu. Etki büyüklüğü (önce `sim_gecikmesi` 84–5 535, yeni 0 ve TF geç yazım 1,1–3,2 ms → ≤ 0,06 ms) örnek sayısının azlığından bağımsız olarak çok belirgin; yine de uzun süreli (saatler) ya da yük altında (panel, 3B, kayıt açık) kararlılık **ölçülmedi**.

### 7. Hüküm

- **Belirlenimcilik sağlandı**: SIL çıktısı (`.csv`, `.sonar.csv`, kapanış sayaçları) beş senaryoda ve işçi 0,5 / 3 / 15 ms yavaşlatıldığında dokuz koşuda "önce" ile bayt bayt aynı; TSan'da 0 rapor (20 test + sonarlı `ida_sim`); `ctest -R sonar` 68/68. Kart ölçümü kötüleşmedi, düzeldi. Başlığa "(ANA DALA ALINMAMALI)" eklenmedi.
- **"Düzeldi mi": evet.** Sonar açıkken (Ping1D + Ping360) yeni ikiliyle **600 s'lik iki koşunun ikisi de `0x0`** (`sim_gecikmesi` 0, kaçırılan parti 0, geç yanıt 0); ek olarak 60 s'lik üç koşu ve yalnız Ping1D açık iki koşu da `0x0`. "Önce" ikilisi aynı düzenekte 4 / 4 koşuda geçersizdi (600 s'lik tek koşu `0x424`, `sim_gecikmesi` 5 535). Gerekçe: dünya sonar adımının en uzunu 4,7 ms → 0,03–0,07 ms (§6 madde 2); bu, HIL döngüsünün 1,25 ms'lik adım bütçesine ve TF yazımına sığıyor.
- **Ana dala alınabilir mi: evet** (K23 sınıfı: emniyet dışı; CI yeşilse). Emniyet zincirine (acil durdurma, silahlandırma, atış izni), karta, atış kontrole dokunulmadı; kartlı koşularda hiçbir atış ya da kilitlenme komutu gönderilmedi.
- **Mimara (karar sizin):** (a) `docs/mimari/05-sensorler-ve-sonar.md` satır 104'ün "Ping1D dünya iş parçacığında kalır" hükmü bu işle ve bu ölçümle artık geçerli değil; belge değiştirilmedi. (b) SIL duvar süresi %16 (görev) ile %38 (30 s'lik havuz senaryosu) arasında uzadı (tek işçi iki türü sırayla yürütüyor); gerekirse tür başına işçi ayrı iştir. (c) HIL 1x'te Ping1D satırı da artık "geç" düşebilir (eskiden asla düşmezdi); kartlı koşuda 0 çıktı. (d) Havuz tükenme kuralı değişti: SIL ve bariyerde kayıt düşmez (bkz. §2 madde 1).

### 8. Doğrulananlar ve doğrulanamayanlar

**Doğrulananlar (bu işte):** derleme (Clang, 0 uyarı; son hâl); SIL çıktısı bayt eşitliği (5 senaryo) ve işçi yavaşlatıldığında aynılığı (9 koşu); TSan (CLT clang 21) 0 rapor (20 birim testi, sonarlı `ida_sim` 2 senaryo), TSan'ın duyarlılığı mutasyonla gösterildi (70 rapor); `ctest -R sonar` 68/68; yeni testlerin yedi mutasyondan yedisini yakaladığı; kartlı HIL 1x koşuları (yeni 7 + yapay gecikmeli 1, önce 4): 600 s'lik iki koşu `0x0`; dünya sonar adımının Ping1D ve Ping360 için ayrıştırılması (bekleme / kendi iş).

**Doğrulanamayanlar:** Windows/MSVC derlemesi (`/W4`) ve `__cpp_lib_atomic_wait` olmayan yedek yolun (50/200 µs uyku) derlenmesi; MSVC STL'de `std::atomic::wait/notify` davranışı ve TSan'ın Windows karşılığı; HIL bariyer kipi (`--kip hil_bariyer`) kartlı koşulmadı (yalnız birim testlerinde bariyer ve SIL); A3 WebSocket yayını / panel / 3B / kayıt açıkken kartlı koşu; uzun süreli (saatler) ya da yük altında kararlılık; kartın kendi ölçüm bloğu (S_kart vb.) okunmadı; kartlı koşuda HIL 1x geç-düşürme yolu doğal olarak hiç tetiklenmedi (yalnız yapay 4 ms gecikmeyle ve birim testlerinde sınandı); Ping1D iş süreleri işçi sayaçlarında ayrı ölçülmüyor (`isci_ping`/`isci_toplam_ns` yalnız Ping360); `butunleme.a3_sonar_web` atlandı (web derlemesi gerekir, bu işte araştırılmadı); tam `ctest` koşulmadı; yavaş işçi deneyi depoya girmeyen `IDA_ISCI_UYKU_US` kancalı bir kopya ağaçtadır; Windows hedefinin düşük donanımında (8 GB, dahili ekran kartı) ek işçi iş parçacığının davranışı ölçülmedi.

### 9. Değişen/eklenen dosyalar (Sol'un dosyalarına ek; Sonnet payı)

- `sim/sonar/src/sonar_kumesi.cpp` (havuz tükenme kuralı, bariyer bekleme süresi ölçümü), `sim/sonar/include/ida/sonar/sonar_kumesi.hpp` (sayaçlar, açıklamalar).
- `sim/sunucu/src/sunucu.cpp` (`--gunluk 2` satırında dünyanın kendi işi ve bariyer beklemesi; yalnız `sonar_onceden`, `sonar_kur_` ve kapanış ölçüm bloğu).
- `sim/sonar/test/test_isci.cpp` (dört yeni test), `sim/sonar/test/test_ana.cpp`, `sim/sonar/CMakeLists.txt` (kayıt).
- `sim/sonar/BENIOKU.md` (havuz kuralı, ölçüm, sınama notu), `docs/gorevler/W5-sonar-isci-2.md` ve bu rapor (ikisi de önceden izlenmeyen dosyalardı; birlikte eklendi).
