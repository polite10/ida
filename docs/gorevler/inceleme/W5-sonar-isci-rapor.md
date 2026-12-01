# W5-sonar-isci Uygulama Raporu (AB-278, AB-276 (b))

**Görev belgesi:** `docs/gorevler/W5-sonar-isci.md`  
**Durum:** Kod ve belge değişiklikleri tamamlandı; çalışma kuralı gereği **hiçbir kabuk, derleme ya da test komutu çalıştırılmadı** (kod derlenmedi ve test edilmedi; doğrulama listesi §7'dedir).

---

## 1. Özet ve kapsam

Ping360 ışın izleme ve alıcı zinciri hesabı dünya iş parçacığından alınıp `SonarKumesi` içindeki tek bir işçi iş parçacığına (`Ping360Isci`) taşındı. Ping1D hesabı görev belgesi gereği dünya iş parçacığında bırakıldı.

- `sim/sonar/CMakeLists.txt`: `find_package(Threads REQUIRED)` eklendi ve `ida_sonar` hedefine `Threads::Threads` bağlandı (yeni dış bağımlılık yok).
- `sim/sonar/include/ida/sonar/ayarlar.hpp`: `SonarKumesiAyari::isci_bekle` alanı eklendi (varsayılan `true`, böylece mevcut 33 `sim/sonar/test/*` testi değişmeden belirlenimci çalışır).
- `sim/sonar/include/ida/sonar/sonar_kumesi.hpp`: `SonarSayaclari` yapısına `sonar_gec`, `isci_kuyruk_dolu`, `isci_ping`, `isci_toplam_ns`, `isci_en_uzun_ns` sayaçları eklendi; üst belge güncellendi.
- `sim/sonar/src/sonar_kumesi.cpp`: `Ping360IsPaketi`, `Ping360IsSonucu`, `Ping360Yuva`, `Ping360Isci` ve `benek_ve_gurultu_hesapla` eklendi; `ping360_at`, `bekleyeni_topla`, `gec_yuvalari_topla`, `SonarKumesi::kur` ve `SonarKumesi::adim` güncellendi.
- `sim/sunucu/include/ida/sunucu/sunucu.hpp` ve `sim/sunucu/src/sunucu.cpp`: `sonar_kur_` içinde `ay.isci_bekle = a_.kip == Kip::sil || a_.bariyer;` ayarı, `a3_durum_yayinla` içinde `g.sonar_gec` ve `g.sonar_kuyruk_dolu` aktarımı, `Sonuc` içine işçi sayaçlarının kopyalanması ve `sonar_onceden` yorum güncellemesi yapıldı.
- `sim/sonar/BENIOKU.md`: üst açıklama güncellendi ve `## İşçi (W5-sonar-isci; 05 §2.4.1, §4)` bölümü eklendi.

Yasak dizin ve dosyalara (`core/`, `protocol/`, `firmware/`, `web/`, `viz/`, `docs/sozlesmeler/`, `sim/kopru/`, `sim/fizik/`, `sim/a3/`, `sim/kayit/`, `sim/sunucu/src/main.cpp`, `tests/`, `sim/sonar/test/`, `docs/DURUM.md`, `docs/research/`, `AGENTS.md`, `docs/gorevler/W5-ortak.md`, `docs/mimari/`) dokunulmadı; yeni test yazılmadı.

---

## 2. İş paketi ve sonuç yapısı

Dünya iş parçacığı `t_tx` sınırında boş bir `Ping360Yuva` seçer, `paket` alanını doldurur ve yuva indisini kilitsiz SPSC halkasına koyar. İşçi paketi yalnız okur ve sonucu aynı yuvanın `sonuc` alanına yazar.

### `Ping360IsPaketi` alanları

| Alan | Tür | Anlam |
|---|---|---|
| `sahne` | `const Sahne*` | `Ic::sahne` tarafından sahiplenilen sahne (salt okunur; `~Ic()` işçiyi `sahne`'den önce `join` eder) |
| `t_tx_ns` | `std::int64_t` | Gönderim anı (sahne hareketli gövdelerinin değerlendirileceği zaman) |
| `konum` | `fizik::Vek3` | Dönüştürücünün `t_tx` anındaki NED konumu |
| `r_nh` | `fizik::Mat3` | `t_tx` anında kafa → NED dönme matrisi (araç yönelimi × montaj × `rz(aci)`) |
| `desen` | `ic::Desen` | Ayrılabilir sinc deseni (`2° × 25°`) |
| `isin_sayisi` | `int` | `ayar.sade_isin_sayisi` |
| `ping_no` | `std::uint64_t` | 64 bitlik ping sayacı `s.ornek` (RNG sayacı `n`) |
| `isin_akisi` | `sensor::Akis` | `sensor/<ad>/sonar_isin` Philox anahtarının değer kopyası (8 B, durumsuz) |
| `benek_akisi` | `sensor::Akis` | `sensor/<ad>/sonar_hucre` Philox anahtarının değer kopyası (8 B, durumsuz) |
| `olcum_akisi` | `sensor::Akis` | `sensor/<ad>/olcum` Philox anahtarının değer kopyası (8 B, durumsuz) |
| `ses_hizi` | `double` | Nominal ses hızı `c` (m/s) |
| `alfa_db_m` | `double` | Geçerli frekans/ayar soğurması `s.alfa` (dB/m) |
| `hucre_kenari` | `double` | Saçıcı hücre kenarı `kHucreKenari` (0,01 m) |
| `t_s` | `double` | Örnekleme aralığı `sample_period · 25e-9` (s) |
| `darbe_s` | `double` | `ping360_darbe_us(y) · 1e-6` (s) |
| `angle_grad` | `std::uint16_t` | Gönderim açısı `s.aci` (0–399) |
| `n_samples` | `std::uint16_t` | Kutu sayısı (200–1 200) |
| `sample_period` | `std::uint16_t` | Örnek periyodu (80–40 000) |
| `tx_duration_us` | `std::uint16_t` | Gerçekleşen darbe süresi (µs) |
| `tx_freq_khz` | `std::uint16_t` | İletim frekansı (kHz) |
| `gain` | `std::uint8_t` | Kazanç kademesi (0–2) |
| `gurultu_tabani` | `double` | `Ping360Ayar::gurultu_tabani` |
| `yakin_alan_genligi` | `double` | `Ping360Ayar::yakin_alan_genligi` |
| `tvg_a` | `double` | `Ping360Ayar::tvg_a` |
| `tani` | `bool` | `ayar.tani` (`true` ise `ProfilTanisi` doldurulur) |

### `Ping360IsSonucu` alanları

- `data` (`std::vector<std::uint8_t>`): `kur`da `kTamponBoyu` (1 200 B) kapasiteyle ayrılır. Toplanırken dünya iş parçacığında `o.data = tampon_al(); o.data.swap(yv.sonuc.data);` ile havuz tamponuyla takas edilir; dünya ve işçi arasında bellek ayırma ya da havuz paylaşımı olmaz.
- `tani` (`ProfilTanisi`): yalnız `paket.tani == true` iken doldurulur (`false` iken boş bırakılır, ayırma yapılmaz).
- `doymus` (`bool`), `havada` (`bool`), `isin` (`std::uint32_t`), `isabet` (`std::uint32_t`), `isci_sure_ns` (`std::int64_t`, `steady_clock` duvar süresi ölçümü).

---

## 3. `t_hazir` / `t_teslim` adım hesabı ve belirlenimcilik

Eski tek iş parçacıklı akışla bire bir aynı zamanlama korunmuştur:

1. **`t = t_tx` adımında (`ping360_at`):**
   - `sure = olcekle(s, ping360_dinleme(y) + p.islem_suresi_ns + ping360_iletim(s, y))`
   - `bitis = t + sure`
   - `t_hazir = std::max(ust_sinir(bitis, ayar.adim_ns), t + ayar.adim_ns)` (her zaman `>= t + h`; ör. 7 m `n=1200, sp=311` için `T_dinleme = 9,33 ms → t_hazir = t + 10 ms`, yani 8 fizik adımı; 50 m `sp=2222` için `66,66 ms → 67,5 ms`, yani 54 fizik adımı).
   - `hdr = baslik(s, t, t, bitis)` (`t_meas_ns = t`, `t_tx_ns = t`, `t_teslim_ns = bitis`).
   - Sonraki ping zamanlaması (`s.son_sure`, `s.aci`, `s.t_ideal_sonraki`, `s.sonraki_tx`) ve sayaçlar (`s.ornek`, `say.ping`) o adımda dünya iş parçacığında güncellenir; işçi süresine hiç bağlı değildir.
2. **`t_tx < t < t_hazir` adımlarında:**
   - İşçi iş parçacığı `calistir(y.paket, y.sonuc)` hesabını dünya adımlarıyla eşzamanlı yürütür.
3. **`t == t_hazir` adımında (`bekleyeni_topla`):**
   - İşçi sonucu toplanır, `k.hdr.flags` üzerine `yv.sonuc.doymus` ise `kBayrakDoymus` işlenir, `k.hdr.t_hazir_ns = t`, `k.hdr.t_teslim_ns = std::max(k.hdr.t_teslim_ns, t)` (`= t_hazir`) yapılır.
   - `ariza_zinciri(si, k)` dünya iş parçacığında eski sırayla koşar ve kayıt `kuyruga(...)` ile teslim kuyruğuna alınır; aynı sınırda `bosalt(t, ...)` tarafından teslim edilir (ya da `gec_teslim` arızasıyla ertelenir).

**Sonuç:** `isci_bekle = true` kipinde sonucun hem sayısal değeri hem teslim adımı işçinin hızından tamamen bağımsızdır; eski tek iş parçacıklı koşuyla bayt bayt aynıdır.

---

## 4. Bekleme ve geç kalma politikası

- **SIL ve HIL bariyer (`SonarKumesiAyari::isci_bekle = true`):** `t_hazir` adımında `yv.durum.load(acquire)` henüz `kYuvaTamam` değilse dünya iş parçacığı `Ping360Isci::bekle()` içinde `bitis_cv_` üzerinde bekler (sonuç hazırsa kilit almadan hızlı yoldan devam eder). Çıktı deterministik ve eksiksizdir.
- **HIL 1x (`SonarKumesiAyari::isci_bekle = false`):** `t_hazir` adımında `yv.durum.load(acquire) != kYuvaTamam` ise dünya iş parçacığı **hiç beklemez**. Seçilen politika **satırı düşür (`düşür`)**:
  - `yv.gec_dusuruldu = true` işaretlenir ve `SonarSayaclari::sonar_gec` artırılır (`a3_durum_yayinla` bunu `a3::yuk_sayac_gercek_zaman::sonar_gec` alanına yazar).
  - Sonraki `adim()` çağrılarında `gec_yuvalari_topla` tamamlanan geç yuvaların sayaçlarını (`isin`, `havada`, `isci_ping`, `isci_toplam_ns`, `isci_en_uzun_ns`) günceller ve yuvayı yeniden `kYuvaBos` yapar.
  - **Gerekçe:** 05 §4'ün "HIL 1x: profil atılır, `sonar_geç` sayacı artar" kuralına bire bir uyar; ertelenmiş teslim yapılmadığı için `t_teslim` model zaman damgası kaymaz, `son_teslim` sırası bozulmaz ve ping temposu işçinin hızından bağımsız kalır.
- **Kuyruk sınırı (4 bekleyen iş / Ping360):** En çok 4 etkin Ping360 (`inst` 0–3, A4-K30) × 4 yuva = 16 sabit yuva (`kAzamiYuva = 16`) ve 32 girişli SPSC halka (`kSpscKap = 32`). HIL 1x'te bir Ping360'ın 4 yuvası da geç kalan işlerle doluysa yeni ping gönderilmez, `SonarSayaclari::isci_kuyruk_dolu` artar (`a3` `sonar_kuyruk_dolu = kuyruk_tasma + isci_kuyruk_dolu`); `s.bekleyen` yine `t_hazir`'a kadar `kuyruk_dolu_dusuruldu = true` ile tutularak sonraki pingin zamanından önce ateşlenmesi engellenir.

---

## 5. RNG tüketiminin iş paketine taşınması

`sim/sensor/include/ida/sensor/rastgele.hpp` içindeki `sensor::Akis`, iç durum tutmayan sayaç tabanlı Philox4x32-10 anahtarıdır (yalnız `std::array<std::uint32_t, 2> k_`; bütün metotlar `const`tur).

- `ping360_at` içinde `s.isin_akisi`, `s.benek_akisi`, `s.olcum_akisi` değer kopyası olarak ve 64 bitlik ping sayacı `s.ornek` (`ping_no`) olarak `Ping360IsPaketi`'ne kopyalanır.
- İşçi içinde `isci_demet_.izle(g, isci_ds_)` ışın titreşimini `pk.isin_akisi` ve `(n = pk.ping_no, c2 = isin_no)` ile çeker; ardından `benek_ve_gurultu_hesapla(...)` kutu beneğini `pk.benek_akisi` (`(n, (0, 0, k))`), gürültü tabanını ve yakın alanı `pk.olcum_akisi` (`(n, (0, 0/1, k))`) ile bire bir eski sırayla çeker.
- Arıza zinciri (`bernoulli`, `gilbert_elliott`, `gec_teslim`) akışları (`ArizaKaydi::akis`, `gecis`) dünya iş parçacığında `bekleyeni_topla` içinde çalışmaya devam eder; Ping1D akışları dünya iş parçacığındadır.
- Her akış kendi anahtarıyla ve açık `(n, c2)` sayacıyla çağrıldığından ve hiçbir akış paylaşılan değişken durum taşımadığından, işçi zamanlaması ne olursa olsun bütün rastgele sayı çekilişleri bit düzeyinde aynıdır.

---

## 6. Dünya ↔ işçi arasında paylaşılan değişkenler ve koruma kuralları

| Değişken / Nesne | Sahip / Erişenler | Koruma kuralı ve bellek sırası |
|---|---|---|
| `Ping360Isci::yuvalar_[i].durum` (`std::atomic<std::uint8_t>`) | Dünya okur/yazar (`kYuvaBos`, `kYuvaKuyrukta`), işçi yazar (`kYuvaTamam`) | Atomik durum makinesi: dünya `kYuvaBos` yazarken `relaxed` (yalnız dünya yazar); gönderimde `kYuvaKuyrukta` (`relaxed`, `halka_yaz_` release öncesi); işçi `calistir` bitince `kYuvaTamam` (`release`); dünya toplamada/beklemede `acquire` ile okur. |
| `Ping360Isci::yuvalar_[i].paket` (`Ping360IsPaketi`) | Dünya yazar, işçi okur | Tek sahiplik devri: dünya yalnız `durum == kYuvaBos` iken yazar; `halka_yaz_.store(..., release)` → işçi `halka_yaz_.load(acquire)` sonrası işçi yalnız okur; dünya `durum == kYuvaTamam` (`acquire`) görene dek dokunmaz. |
| `Ping360Isci::yuvalar_[i].sonuc` (`Ping360IsSonucu`) | İşçi yazar, dünya okur/takas eder | Tek sahiplik devri: işçi yalnız yuvayı halkadan çektikten sonra ve `durum.store(kYuvaTamam, release)` öncesinde yazar; dünya yalnız `durum.load(acquire) == kYuvaTamam` gözledikten sonra okur ve `data`'yı takas eder. |
| `Ping360Isci::yuvalar_[i].gec_dusuruldu` (`bool`) | Yalnız dünya | Tek iş parçacığı sahipliği (işçi hiç erişmez). |
| `Ping360Isci::halka_` (`std::array<std::size_t, 32>`) | Dünya yazar, işçi okur | Kilitsiz SPSC halka: yazma `halka_yaz_.store(..., release)` öncesi, okuma `halka_yaz_.load(acquire)` sonrası ve `halka_oku_.store(..., release)` öncesi. |
| `Ping360Isci::halka_yaz_yerel_` (`std::uint64_t`) | Yalnız dünya | Tek iş parçacığı sahipliği. |
| `Ping360Isci::halka_yaz_` (`std::atomic<std::uint64_t>`) | Dünya yazar, işçi okur | Atomik `release` (dünya) / `acquire` (işçi); `paket` ve `halka_` yazımlarını işçiye yayınlar. |
| `Ping360Isci::halka_oku_` (`std::atomic<std::uint64_t>`) | İşçi yazar, dünya okur | Atomik `release` (işçi) / `acquire` (dünya); boşalan halka girişini dünyaya bildirir. |
| `Ping360Isci::uyan_sayac_` (`std::atomic<std::uint32_t>`) | Dünya artırır (`gonder`, `durdur`), işçi okur/bekler (`dongu`) | Atomik `fetch_add(1, acq_rel)` + C++20 `notify_one()` / `wait(beklenen, acquire)` (`__cpp_lib_atomic_wait` yoksa 200 µs uyku yedeği). `halka_yaz_` ve `dur_` yazımları `fetch_add` öncesi sıralı olduğundan kayıp uyanma olmaz. |
| `Ping360Isci::dur_` (`std::atomic<bool>`) | Dünya yazar (`baslat`, `durdur`), işçi okur (`dongu`) | `baslat`'ta iş parçacığı açılmadan önce `relaxed` `false`; `durdur`'da `release` `true` + `uyan_sayac_` artışı; işçi `acquire` okur ve döngüden çıkar. |
| `Ping360Isci::bitis_m_`, `bitis_cv_` (`std::mutex`, `std::condition_variable`) | İşçi her iş bitiminde kısa kilit + `notify_one()`; dünya **yalnız** `isci_bekle == true` iken ve `durum != kYuvaTamam` yavaş yolunda bekler | Kilitli bildirim/bekleme. HIL 1x'te ve hazır sonuç hızlı yolunda dünya iş parçacığı bu kilide hiç girmez. |
| `Ping360Isci::isci_demet_`, `isci_ds_`, `isci_yog_` | `kur`'da (işçi başlamadan önce) dünya hazırlar; koşuda yalnız işçi | Tek sahiplik devri (`std::thread` başlatma happens-before kuralı; koşuda dünya hiç erişmez). |
| `Ping360Isci::yuva_sayisi_` (`std::size_t`) | `kur`'da dünya yazar (`hazirla`, `baslat`), işçi erişmez | İşçi başlamadan önce sabitlenir. |
| `Ping360Isci::is_parcacigi_` (`std::thread`) | Dünya (`baslat`, `durdur`/`~Ping360Isci`) | `Ping360Isci` sınıfının ve `SonarKumesi::Ic` yapısının son üyesidir; `~Ic()` içinde `sahne` ve bütün diğer üyelerden önce `join()` olur. |
| `Ic::sahne` (`std::shared_ptr<const Sahne>`) | Dünya (`Ping1D`, `kur`, `~Ic`) ve işçi (`Ping360`, `pk.sahne`) | Salt okunur paylaşım: `Sahne::kesis` ve `Sahne::su_yuzeyi_z` `const` ve durumsuzdur. `Ic::isci`, `Ic::sahne`'den sonra bildirildiği için işçi her zaman `sahne` yok edilmeden önce `join` olur. |
| `Ic::sonarlar`, `kuyruk`, `say`, `arizalar`, `demet`, `ds`, `yog`, `tvg`, `yum`, `havuz` | Yalnız dünya | Tek iş parçacığı sahipliği (işçi hiç erişmez). |

---

## 7. Değiştirilen dosyalar

1. `sim/sonar/CMakeLists.txt`
2. `sim/sonar/include/ida/sonar/ayarlar.hpp`
3. `sim/sonar/include/ida/sonar/sonar_kumesi.hpp`
4. `sim/sonar/src/sonar_kumesi.cpp`
5. `sim/sonar/BENIOKU.md`
6. `sim/sunucu/include/ida/sunucu/sunucu.hpp`
7. `sim/sunucu/src/sunucu.cpp`
8. `docs/gorevler/inceleme/W5-sonar-isci-rapor.md` (bu rapor)

---

## 8. Bilinen sınırlar ve mimara notlar

1. **Ping1D ışın sayısı gözlemi (AGENTS.md kural 6):** Görev belgesine uygun olarak Ping1D dünya iş parçacığında bırakılmıştır. Ancak `ping1d_at` de varsayılan olarak `ayar.sade_isin_sayisi = 5000` ışın izler (20 Hz). HIL 1x ölçümlerinde Ping360 işçiye taşındıktan sonra Ping1D ping sınırlarında `sim_gecikmesi` / `sonar_adim_en_uzun_ns` hâlâ 1,25 ms adım bütçesini zorlarsa, sıradaki dar iyileştirme Ping1D ışın sayısının ayrıştırılması ya da Ping1D'nin de işçiye taşınması olacaktır.
2. **`Sahne` dışarıdan değiştirilmeme ön koşulu:** `Sahne::kesis` ve `Sahne::su_yuzeyi_z` işçi (Ping360) ve dünya (Ping1D) tarafından eşzamanlı okunur. `ida_sim`'deki `AgSahnesi` hareketli gövdeleri yalnız `t_ns`'in saf işlevi olarak hesapladığı için güvenlidir; ancak bir çağıran Ping360 pingi sürerken dışarıdan `govde_pozu_kur` ile sahne durumunu değiştirirse veri yarışı oluşur. (Mevcut 33 `sim/sonar/test/*` testinin hiçbiri Ping360 sürerken `govde_pozu_kur` çağırmaz.)
3. **Kapanış / yeniden kurulum / duraklatma güvenliği:** `SonarKumesi::kur` önce `ic_.reset()` çağırarak eski işçiyi `join` eder; `Calistirici` yıkılırken veya yeniden kurulurken `sonar_` (`std::unique_ptr<SonarKumesi>`) yıkılır ve işçi temiz kapanır. Duraklatma (`pause`) sırasında dünya `adim` çağırmadığından işçi elindeki son işi bitirip beklemeye geçer; devamda sonuç yine aynı `t_hazir` sınırında toplanır.

---

## 9. Derleme ve doğrulama denetim listesi (Sonnet için)

Bu oturumda hiçbir komut çalıştırılmamıştır; Sonnet aşağıdakileri doğrulamalıdır:

1. **Derleme (uyarı = hata):**
   - macOS Clang (`-Wall -Wextra -Wconversion -Wdouble-promotion -Wfloat-conversion -Wshadow -Werror`) ve Windows MSVC (`/W4 /WX /permissive-`) ile `ida_sonar`, `ida_sonar_test`, `ida_sim` ve bütünleme hedeflerinin sıfır uyarıyla derlendiğini doğrula.
   - `std::atomic<std::uint32_t>::wait` / `notify_one` desteği (`__cpp_lib_atomic_wait`) derleyici/standart kitaplıkta etkinse kilitsiz bekleme yolunun, değilse 200 µs yedek yolunun uyarısız derlendiğini denetle.
2. **Mevcut sonar birim testleri:** `ctest -R '^sim\.sonar\.'` (33 testin tümü yeşil olmalı; özellikle `zaman_ping360`, `zaman_hareket`, `belirlenimcilik`, `sonar_bagimsizligi`, `ariza_etkileri`, `ag_cozumsel`).
3. **SIL bayt bayt eşlik (bağlayıcı):**
   - Değişiklik öncesi `main` (veya ana dal) ile değişiklik sonrası `ida_sim` çalıştırmalarında `--sonar` kapalı ve `--sonar` açık iken CSV ve `--sonar-csv` çıktılarının `cmp`/`sha256sum` ile bayt bayt aynı olduğunu doğrula.
4. **Dünya iş parçacığı bellek ayırma denetimi (W4-K27 (5)):**
   - `tests/butunleme` `sonar_ayirma` ve `sonar_a3` testlerinde dünya iş parçacığında `adim` / `bosalt` / `geri_al` sırasında bellek ayırmasının `0` kaldığını doğrula (`SonarAyirmaKapsami` yalnız dünya iş parçacığını ölçer; `isci.baslat()` `kur()` içinde çağrıldığı için `adim`'da thread ayırması yoktur).
5. **HIL 1x ve geç satır davranışı:**
   - `isci_bekle = false` ile (ya da HIL 1x koşusunda) işçinin yavaş kalması durumunda dünya iş parçacığının bloke olmadığını, `SonarSayaclari::sonar_gec` ve A3 `sayac_gercek_zaman.sonar_gec` sayaçlarının arttığını, 4 bekleyen iş aşıldığında `isci_kuyruk_dolu` sayacının arttığını ve sonraki pinglerde yuvaların geri kazanıldığını sına.
   - `tests/butunleme` `sonar_hil_olcum` ile Ping360 ping sınırlarındaki dünya adım süresinin düştüğünü ölç.
6. **Yaşam döngüsü:**
   - `SonarKumesi` yıkımı, yeniden `kur()`, `arm`/`disarm`, duraklatma/devam, `sifirla` ve `senaryo/yukle` sonrasında takılı kalan iş parçacığı ya da sızan yarım iş olmadığını (mümkünse TSan ile) doğrula.

---

## Derleme, deneme ve test (Claude Sonnet)

**Tarih ve ortam.** 2026-12-01. Apple M3 Pro, macOS 27.2.1; `host-release` (Apple clang 17, `-O3`, `-Wall -Wextra -Wconversion -Wdouble-promotion -Wfloat-conversion -Wshadow -Werror -ffp-contract=off`). Taban: `456d007`. Neon'un raporundaki §1–§9 değişmeden korundu; aşağıda bununla çelişen ya da onu değiştiren yerler "değişti" diye işaretli. Çalışma ağacı: `is/w5-sonar-isci`.

### 1. Derleme

- Neon'un kodu (komut çalıştıramadan yazıldı) ilk denemede **0 hata, 0 uyarı** derlendi (`ida_sonar`, sonra bütün `host-release`: 581 adım; `-Werror` açık). Derleme hatası bulunmadı; yani derleme düzeltmesi yapılmadı.
- MSVC `/W4` ve Windows derlemesi **yapılmadı** (bu makinede yok). Kodu MSVC gözüyle okudum (örtük daralma, işaretli/işaretsiz karşılaştırma, gölgeleme: bulgu yok); `__cpp_lib_atomic_wait` yolu ve 200 µs uyku yedeği yalnız Clang/libc++ ile derlendi, yedek yol hiç derlenmedi.

### 2. Kod incelemesi: paylaşılan değişkenler ve bulgular

Neon'un §6 tablosunu tek tek kodla karşılaştırdım; tablo doğru. Dünya ile işçi arasında paylaşılan her şey: `Ping360Yuva::{paket, sonuc, durum}`, `halka_`, `halka_yaz_`, `halka_oku_`, `uyan_sayac_`, `dur_`, `bitis_m_/bitis_cv_` ve salt okunur `Sahne`. Hepsi ya atomik (acquire/release) ya kilitli ya da tek sahiplidir: paket yalnız `durum == kYuvaBos` iken dünyada yazılır, `halka_yaz_` release ile işçiye geçer; sonuç yalnız `kYuvaTamam` (release) sonrası dünyada okunur; yuva dünyada `kYuvaBos` yapılınca işçi o yuvaya bir daha dokunmaz. `uyan_sayac_` kayıp uyanmaya izin vermez (sayaç artırımı halka/`dur_` yazımından sonra; işçi `beklenen`'i halkadan önce okur). Dünya iş parçacığında bellek ayırma ya da engelleyen kilit: `ping360_at` ve hazır sonuç yolunda yok (`bitis_m_` yalnız SIL/bariyerde ve sonuç hazır değilken alınır; HIL 1x'te hiç). `sonar_ayirma` bütünleme testi (`SonarAyirmaKapsami`, `thread_local`) geçti. İş paketi gerçekten değişmez: işçi `Ic`'nin başka hiçbir alanına dokunmaz; `Sahne` salt okuma ön koşulu (`kesis`/`su_yuzeyi_z`/`malzeme` `const` ve durumsuz; `ag_sahnesi.hpp` bunu yazılı güvenceye bağlar) ve `Ic` yıkım sırası (`isci` son üye → `join` önce) doğrulandı. RNG: `Akis` 8 B durumsuz anahtar; çekilişler `(n, c2)` ile açık yerli; paket kopyası eski akışla bit düzeyinde aynı sonucu verir (aşağıdaki `cmp` tablosu).

Bulunan ve düzeltilen hatalar:

1. **SIL kapanış satırı bayt eşitliğini bozuyordu (değişti).** Neon `say.isin` ve `say.havada` sayaçlarını sonucun toplandığı adımda artırıyordu; eski akış ping anında sayıyordu. 600 s görev koşusunda kapanış satırındaki `havada` 3 270 yerine 3 269 çıktı (CSV'ler ve sonar CSV'si aynıydı; fark yalnız stderr kapanış satırında, koşu sonunda uçuşta kalan son ping yüzünden). Düzeltme: havada kararı ve `isin` dünyada ping anında verilir (`suda(g)`; yeni `ic::isin_adedi(g)` ışın izlemeden aynı ızgara boyunu hesaplar), `Ping360IsPaketi::havada` eklendi, işçi artık `su_yuzeyi_z`'yi yeniden değerlendirmez, `Ping360IsSonucu`'ndan `havada/isin/isabet` alanları kaldırıldı (Neon'un §2 tablosundaki bu üç alan artık yok). Düzeltmeden sonra bütün kapanış satırları da bayt bayt aynı.
2. **İşçi iş parçacığı başlatılamazsa süreç düşerdi.** `std::thread` oluşturma `std::system_error` fırlatırsa `kur` içinden çıkardı; şimdi `baslat()` `false` döner ve `kur` "Ping360 işçi iş parçacığı başlatılamadı" hatasıyla `tamam = false` verir.
3. **Test kancası eklendi (yeni, yalnız testler için):** `SonarKumesiAyari::isci_yapay_gecikme_us` (varsayılan 0; işçi her işin başında bu kadar uyur). Üretim yolunda tek koşul. İstenen "yapay yavaş işçi" testleri ve denemesi bunu kullanır.
4. **Ölçüm satırı:** `ida_sim` kapanışta işçi sayaçlarını yalnız `--gunluk 2` ile bir satırda yazar (`sunucu.cpp` `kos_ic` sonu; varsayılan stderr değişmedi; `main.cpp`'ye dokunulmadı). Kartlı ölçümde işçi "geç" sayacını okumanın başka yolu yoktu.

Kod incelemesinin tasarım hatası olarak saymadığım notları (mimara bilgi):

- `calistir` içinde bellek ayırma hatası (`std::bad_alloc`) işçide yakalanmaz; `std::terminate` olur. Yalnız bellek tükenmesinde; ayırmalar kurulumda ayrıldığından normal koşuda ayırma yok (`tani` açık değilse).
- `Sahne` hareketli gövde pozu ping uçuştayken değiştirilirse (`govde_pozu_kur`) veri yarışı olur. `ida_sim` bunu hiç yapmaz (pozlar `t_ns`'in saf işlevi); API sözleşmesi `ag_sahnesi.hpp` başlığında "okuyucularla eşzamanlı çağrılmaz" diye yazılı.
- HIL 1x'te geç satır düşürülür (Neon'un seçimi; 05 §4 ile uyumlu); `t_hazir`'dan sonra ertelenmiş teslim yok. Doğrulandı: düşürülen satır sonradan teslim edilmez (test `isci_bariyer_hil`).
- `uyan_sayac_.wait/notify` yolu (`__cpp_lib_atomic_wait`) Windows'ta (MSVC STL) ve `Threads` bağlantısı doğrulanmadı.

### 3. Belirlenimcilik (bağlayıcı): `cmp` sonuçları

Yöntem: "önce" ikilisi `456d007`'nin temiz kaynağından (`git archive`) derlendi (`--sil-hiz 0`, `--csv`, `--sonar-csv`); "yeni" ikili bu ağaçtan. CSV ve sonar CSV'si `cmp` ile; stderr kapanış satırı ise yalnız süre ölçümü alanları (`sonar adımı (dünya, duvar; ölçüm): …;` ve `sınır içinde boşaltma en uzun … µs;`) ayıklanarak karşılaştırıldı (ping, ışın, havada, kayıp, teslim sayıları dahil kalır). Hepsi **bayt bayt aynı**:

| Koşu (`--sonar` açık değilse belirtildi) | `.csv` (bayt, SHA-256 öneki) | `.sonar.csv` (bayt, SHA-256 öneki) | kapanış satırı | Sonuç |
|---|---|---|---|---|
| `scenarios/z1.toml` (sonarsız; 90 s) | 4 613 526, `95648528` | – | aynı | AYNI |
| `scenarios/sonar-havuz.toml --sonar` (30 s) | 1 526 776, `5e248f03` | 120 658, `765a69f7` | aynı | AYNI |
| `scenarios/sonar-acik-su.toml --sonar` (30 s) | 1 526 776, `5e248f03` | 120 658, `c3eda0bc` | aynı | AYNI |
| `scenarios/gorev-acik-su-sil.toml --sonar` (600 s görev) | 30 963 182, `990761c8` | 2 600 708, `dd9be25b` | aynı | AYNI |
| `scenarios/gorev-acik-su-sil.toml` (sonarsız) | 30 963 182, `990761c8` | – | aynı | AYNI |

(`gorev-havuz.toml` ve `ornek-havuz.toml` bu ağaçta `assets/ornek/havuz_ornek.glb` eksik olduğundan çalışmaz, iki ikiliyle de aynı hata; karşılaştırılamadı.) Not: bir ilk koşuda (Neon'un hâlinde) kapanış satırı `havada 3270 → 3269` farkı verdi; bu yukarıda 2. bölümdeki hata 1'dir, düzeltmeden sonra yukarıdaki tablo elde edildi.

**İşçi yapay yavaşlatıldığında çıktı aynı kalıyor (bağlayıcı deneme).** Deney, **depoya girmeyen** bir kopya ağaçta (scratchpad; `sunucu.cpp`'ye `IDA_ISCI_UYKU_US` ortam değişkenini `SonarKumesiAyari::isci_yapay_gecikme_us`'a aktaran iki satır eklendi; ana ağaçta yok) yapıldı; "önce" ikilisinin çıktısıyla `cmp`:

| Senaryo | İşçi gecikmesi / iş | `.csv` | `.sonar.csv` | kapanış satırı | Duvar süresi |
|---|---|---|---|---|---|
| `sonar-havuz.toml --sonar` | 500 µs | AYNI | AYNI | AYNI | 1 s |
| `sonar-havuz.toml --sonar` | 3 000 µs | AYNI | AYNI | AYNI | 2 s |
| `sonar-havuz.toml --sonar` | 15 000 µs (pencere ≈ 10 ms'den uzun: dünya her pingde bekler) | AYNI | AYNI | AYNI | 8 s |
| `sonar-acik-su.toml --sonar` | 3 000 µs | AYNI | AYNI | AYNI | 2 s |
| `gorev-acik-su-sil.toml --sonar` (600 s, ≈ 9 000 işçi işi) | 3 000 µs | AYNI | AYNI | AYNI | 36 s |

Sonuç işçinin hızından bağımsız; aynı doğrulama birim testlerinde de var (`isci_gecikme_bagimsiz`: 0, 3 ms, 11 ms).

### 4. Veri yarışı: ThreadSanitizer

- **Xcode'un clang 17 / TSan çalışma zamanı bu makinede (macOS 27.2.1) çalışmıyor:** beş satırlık iki iş parçacıklı bir C++ programı bile `ThreadSanitizer: Interceptors are not working` ile ölüyor (`DYLD_INSERT_LIBRARIES` ile de; `-fsanitize=thread`, Xcode 16.3). Bu yüzden **Command Line Tools'un Apple clang 21'i** (`/Library/Developer/CommandLineTools/usr/bin/clang++`, `MacOSX27.2.sdk`) ile ayrı bir derleme kuruldu; aynı beş satırlık program bu derleyiciyle yarışı doğru bildiriyor. Derleme: `cmake --preset host-release -B build/tsan -DCMAKE_C_COMPILER=<CLT>/usr/bin/clang -DCMAKE_CXX_COMPILER=<CLT>/usr/bin/clang++ -DCMAKE_OSX_SYSROOT=<CLT>/SDKs/MacOSX27.2.sdk -DCMAKE_OSX_DEPLOYMENT_TARGET=26.0 -DCMAKE_CXX_FLAGS=-fsanitize=thread -DCMAKE_C_FLAGS=-fsanitize=thread -DCMAKE_EXE_LINKER_FLAGS=-fsanitize=thread "-DCMAKE_CXX_FLAGS_RELEASE=-O1 -g -DNDEBUG"` (+ vcpkg araç zinciri dosyası); hedefler `ida_sonar_test` ve `ida_sim`. `CMakePresets.json`'da TSan ön ayarı yok; eklenmedi.
- **Sonuç: 0 rapor.** Çalıştırılanlar (TSan altında): yeni dört test (`isci_gecikme_bagimsiz`, `isci_bariyer_hil`, `isci_yasam_dongusu`, `isci_ariza_tutarli`), eski `belirlenimcilik`, `ariza_etkileri`, `ariza_desenleri`, `zaman_ping360`, `zaman_hareket`, `sol4_motor`, `sol6_saat_kaymasi`, `kurulum_hatalari`, `ag_hareket`; sonarlı SIL koşusu `sonar-havuz.toml --sonar --sil-hiz 0` (30 s; `ida_sim` tüm iş parçacıklarıyla).
- **TSan'ın bu kodda gerçekten yakaladığı kanıtı (mutasyon):** kopya ağaçta `Ping360Isci::bekle` hızlı yolundaki `acquire` bilerek `relaxed` yapıldığında aynı test `bekleyeni_topla` ile `calistir` arasındaki yarışı bildirdi; gerçek kodda yok.
- TSan'la **koşmayanlar:** HIL kipi (kart gerekir; `isci_bekle = false` yolu yalnız birim testlerinde TSan altında koştu), A3/WebSocket iş parçacıkları açıkken sonarlı koşu, Windows.

### 5. Testler (yeni; yazan Claude Sonnet, K20 bağımsızlığı)

`sim/sonar/test/test_isci.cpp`; `CMakeLists.txt`'de `sim.sonar.isci_*` olarak kayıtlı (CTest süre sınırı 180 s; testlerin kendi bekçisi asılı kalmayı 20–60 s'de yakalar). Hepsi geçti (37/37 `sim.sonar.*`, yani eski 33 + yeni 4):

| Test | Ne sınar | Süre |
|---|---|---|
| `isci_gecikme_bagimsiz` (a) | Ping1D + 2 Ping360 (farklı yapılandırma ve montaj), durgun ve hareketli araç: işçi 0 / 3 ms / 11 ms gecikmeliyken bütün kayıtlar (başlık, yük, tanı) ve **teslim adımı** aynı; sayaçlar (ping, ışın, havada, kayıp, tampon) aynı; havada kolu; uçuştaki ping sayaçlarda sayılır; işçi süresi ölçümü gecikmeyi içerir | ≈ 5 s |
| `isci_bariyer_hil` (b) | Bariyer: işçi 80 ms iken dünya tam `t_hazir` adımında ≥ 40 ms bekler, öncesinde beklemez, kayıt o adımda teslim edilir. HIL 1x: işçi 300 ms iken 120 adımın hiçbiri 100 ms'yi aşmaz, toplam < 250 ms; `sonar_gec ≥ 1`, `isci_kuyruk_dolu ≥ 1` (4 yuva dolunca), geç satır sonradan teslim edilmez, korunum yasası `ping = teslim + geç + dolu + (≤1 bekleyen)`; gerçek zamana bağlı koşuda (işçi 2 ms) teslim edilen her satır bariyer referansıyla başlığıyla birlikte aynı | ≈ 1,2 s |
| `isci_yasam_dongusu` (c) | İş sürerken yıkım (3 Ping360 × 100 ms; yıkım < 3 s), `kur`'un iş sürerken yeniden çağrılması (taze kümeyle aynı çıktı), başarısız `kur` sonrası, duraklatma (30 ms kesintiler: kesintisiz koşuyla aynı), 40 kur/adımla/yık turu, işçisiz küme (Ping1D yalnız / devre dışı Ping360); hepsi zaman sınırlı bekçiyle | ≈ 2,6 s |
| `isci_ariza_tutarli` (d) | 8 arıza (kayıp, donma, donma_zaman_damgası, yanlış_geçerlilik, kendini_bildiren, geç_teslim, bernoulli ve gilbert_elliott kayıp) işçi gecikmeli/gecikmesiz aynı; uçuştaki işle `arm`/`disarm` aynı; sunucunun `geri_al` + sınırlı `bosalt` düzeni: aynı içerik, `tampon_yetersiz = 0`, `kuyruk_tasma = 0`; HIL 1x + arıza: dünya beklemez, geç sayacı artar | ≈ 8 s |

**Testlerin kendini sınaması (mutasyon; kopya ağaçta):** (M1) bariyerde bekleme kaldırıldı → 4 testin 4'ü KALDI; (M2) HIL 1x'te de beklendi → `isci_bariyer_hil`, `isci_ariza_tutarli` KALDI; (M3) `havada/isin` sayaçları toplama anına çekildi (Neon'un ilk hâli) → `isci_gecikme_bagimsiz` KALDI; (M4) `sonar_gec` artırımı kaldırıldı → `isci_bariyer_hil`, `isci_ariza_tutarli` KALDI. Yani testler bu dört bozulmayı yakalıyor.

Eski testler: `ctest -R '^sim\.sonar\.'` 37/37 geçti; `ctest -R sonar -E '^sim\.sonar\.'` (bütünleme: `sonar_ayirma`, `sonar_a3`, `sonar_belirlenim`, `sonar_hil_olcum_1200/600`, `ida_sim_sonar_*`, `sim.senaryo.sonar_*`, `sim.kopru.sonar_*` …) 27/27 geçti, 1 test atlandı (`butunleme.a3_sonar_web`: Skipped; neden bu işte araştırılmadı, web derlemesi gerektiriyor olmalı); düşen test yok. Tüm `ctest` koşulmadı (K35: yalnız sonarla ilgili olanlar).

### 6. Kartta ölçüm (HIL 1x; tek kart, tek ST-LINK kablosu)

**Düzenek.** `docs/olcumler/W5-kart-son-olcum.md` yöntemi: `scenarios/gorev-acik-su-hil.toml` değiştirilmeden (`hil_1x`), `ida_sim --senaryo … --kok <bu ağaç> --seri <ST-LINK sanal portu> --gunluk 2 --sonar --a3-port 47100 --a3-bekle --a3-surekli --csv …`; `Başlat` ve `Durdur` A3 HTTP ile (panel/WebSocket/3B yok); kartta yüklü imaj `fw_git 0xC28C998D`, **kart yazılımı yüklenmedi**. "Önce" ikilisi `456d007`'nin temiz kaynağından, "yeni" bu ağaçtan derlendi; ikisi aynı makinede, aynı saat diliminde (18:12–19:00), art arda ve çoğu kez dönüşümlü (önce/yeni/önce/yeni) koşuldu. Makine yükü (`uptime`, 1 dk) koşu başlarında 0,8–3,2; başka oturumların kartsız `ida_sim` süreçleri arka planda çalışıyordu (CPU payı küçük). Ham çıktılar scratchpad'de; depoya girmedi. Her satır **tek koşudur**; kısa koşular `Durdur` ile sim 60 s'de bitirildi.

`sim_gecikmesi` = A3 `sayaclar.sim_gecikmesi` (= `ida_sim` kapanışındaki "sim gecikmesi"); "TF geç" = TF geç yazımın en büyüğü (ms); "dünya sonar adımı" = dünya iş parçacığında sonar adımı en uzun / ping sınırlarında p50 / p99 (µs, duvar); "işçi" = geç (`sonar_gec`) / kuyruk dolu / iş süresi ortalama / en uzun (µs; `--gunluk 2` satırı). Hiçbir koşuda parti kaçırma ya da geç yanıt olmadı (0/0).

**A. İstenen karşılaştırma: sonar açık (Ping1D + Ping360), standart senaryo.**

| Koşu | İkili | Süre | Çalıştırma geçersiz | `sim_gecikmesi` | TF geç (ms) | Dünya sonar adımı (µs) | İşçi (geç / dolu / ort / en uzun µs) |
|---|---|---|---|---|---|---|---|
| once1 | önce | 60 s | `0x400` | 23 | 0,825 | 2 466 / 790 / 1 658 | – |
| once2 | önce | 60 s | **`0x0` (geçerli)** | 0 | 0,001 | 1 073 / 579 / 660 | – |
| once3 | önce | 60 s | `0x404` | 82 | 1,378 | 2 993 / 799 / 1 740 | – |
| yeni1 | yeni | 60 s | `0x404` | 107 | 1,183 | 2 746 / 567 / 2 002 | 0 / 0 / 154 / 520 |
| yeni2 | yeni | 60 s | `0x404` | 42 | 1,074 | 2 706 / 577 / 1 671 | 0 / 0 / 288 / 1 893 |
| yeni3 | yeni | 60 s | `0x424` | 75 | 1,145 | 2 753 / 570 / 1 786 | 0 / 0 / 250 / 1 431 |
| yeni4 | yeni | 60 s | `0x400` | 106 | 0,490 | 2 082 / 852 / 1 777 | 0 / 0 / 314 / 1 585 |
| **once-tam** | önce | **600 s (görevin tamamı)** | `0x424` | **2 370** | 1,916 | 3 552 / 909 / 2 042 | – |
| **yeni-tam** | yeni | **600 s (görevin tamamı)** | `0x400` | **20** | 0,285 | 1 862 / 568 / 1 371 | 0 / 0 / 190 / 1 423 (8 888 iş) |

Okuma: (i) 600 s'lik tam görevde sim gecikmesi **2 370 → 20** (yaklaşık yüzde 99 azalma; en kötü geç yazım 1,92 → 0,29 ms), `cagri_cakismasi` ve `esz_guvenli_uygulanan` bitleri bu koşuda oluşmadı; **ama koşu yine geçersiz** (`0x400`, `sim_gecikmesi`). (ii) Dört kısa yeni koşunun hiçbiri geçerli değil (42–107); önce koşularında biri geçerli çıktı (0), ikisi değil (23, 82). **Kısa koşularda yeninin eskiden iyi olduğu kanıtlanamadı** (3 önce, 4 yeni koşu; koşudan koşuya dağılım çok geniş, ör. aynı ikili "önce" 0 ile 82 verdi; yeni koşuların ortancası daha yüksek görünüyor ama bu örneklemle ayrışmaz). (iii) İşçi her koşuda zamanında bitti: "geç" 0, "kuyruk dolu" 0; Ping360 işi ortalama 154–409 µs, en uzunu 0,5–2,8 ms (pencere ≈ 10–20 ms), yani HIL 1x geç-düşürme yolu kartlı koşuda hiç çalışmadı. (iv) Dünya sonar adımının kalan büyük kısmı Ping1D'dir (aşağıda).

**B. Neden hâlâ geçersiz: daraltma (teşhis koşuları; `scenarios/gorev-acik-su-hil.toml`'un **geçici** kopyalarında yalnız tek sensör `etkin = false`; kopyalar silindi, depoya girmedi).**

| Koşu | İkili | Etkin sonar | Süre | Çalıştırma geçersiz | `sim_gecikmesi` | TF geç (ms) | Dünya sonar adımı (µs) |
|---|---|---|---|---|---|---|---|
| once-p1dyok1 | önce | yalnız Ping360 | 60 s | `0x400` | 5 | 0,502 | 2 627 / 15 / 2 057 |
| once-p1dyok2 | önce | yalnız Ping360 | 60 s | `0x400` | 10 | 1,090 | 2 720 / 12 / 2 128 |
| **yeni-p1dyok1** | yeni | yalnız Ping360 | 60 s | **`0x0` (geçerli)** | 0 | 0,004 | **28 / 6 / 23** |
| **yeni-p1dyok2** | yeni | yalnız Ping360 | 60 s | **`0x0` (geçerli)** | 0 | 0,009 | **49 / 7 / 23** |
| **yeni-p1dyok-tam** | yeni | yalnız Ping360 | **600 s (görevin tamamı)** | **`0x0` (geçerli)** | **0** | 0,057 | **55 / 5 / 23** |
| once-p360yok1 | önce | yalnız Ping1D | 60 s | `0x400` | 18 | 0,284 | 1 858 / 846 / 1 658 |
| yeni-p360yok1 | yeni | yalnız Ping1D | 60 s | `0x424` | 83 | 1,149 | 2 766 / 903 / 2 006 |

Sonuç (gözlem; her satır tek koşu): **Ping360 işçiye alınınca Ping360'ın dünya iş parçacığına etkisi bitti** (Ping360'lı, Ping1D'siz koşuda dünya sonar adımı p99 ≈ 2,1 ms → 23 µs; önceden iki koşunun ikisi geçersizdi, şimdi üç koşunun üçü geçerli, biri 600 s'lik tam görev). **Sonar açıkken geçersizliğin kalan nedeni Ping1D'dir**: Ping1D tek başına (Ping360 kapalı) hem önce hem yeni ikiliyle geçersiz (18 ve 83); dünya iş parçacığında Ping1D adımı p50 ≈ 0,57–0,90 ms, p99 ≈ 1,4–2,0 ms, en uzun 1,9–3,6 ms; HIL döngüsünde sınır başına bütçe 1,25 ms − C_sim 0,4 ms ≈ 0,85 ms olduğundan (`sim/sunucu/src/sunucu.cpp` `sinir_turu`: bekleme hedefi `w0 + t_b − C_sim`) 5 000 ışınlık Ping1D adımı (20 Hz) sınırın uyanmasını geciktiriyor (kapanıştaki "hil döngü evre" tablosunda `uyanma` evresinin en büyüğü yeni koşularda 0,6–1,5 ms, 600 s'lik önce koşusunda 2,3 ms; 0,85 ms bütçe hesabı kod okumasıdır, ayrıca ölçülmedi). Bu, Neon'un raporundaki §8.1 notuyla aynı yönde: **Ping1D da işçiye taşınmadan sonar açık HIL koşusu geçerli olmayacak.** 05 satır 104 ("Ping1D dünya iş parçacığında kalır") bu ölçümle çelişiyor; karar mimarın (aşağıda öneri).

Kart tarafı: kart yazılımı değişmedi; bu koşularda `kaçırılan parti 0`, `geç yanıt 0`, CRC 0, atlanan bayt 0 (kartın ölçüm bloğu SWD ile okunmadı; bu iş dünya tarafı ölçümüdür). Atış kontrol durumu bütün koşularda `state 0` (salt gözlem; hiçbir atış/kilitlenme komutu gönderilmedi).

### 7. Hüküm ve öneri

- **Ana dala alınabilir mi: evet, ama sonar açık HIL geçerliliğini TEK BAŞINA ÇÖZMEZ.** Gerekçe: SIL çıktısı bayt bayt aynı (5 koşu, işçi 0,5–15 ms yavaşlatılsa da); TSan'da 0 rapor (yeni testler + sonarlı `ida_sim`); 37/37 `sim.sonar.*` ve 27/27 sonarlı bütünleme testi geçti; kartlı koşuda kötüleşme gözlenmedi (600 s: 2 370 → 20; Ping1D'siz 3/3 geçerli; kısa koşularda fark kanıtlanamadı); emniyet zincirine dokunulmadı (K23 sınıfı: emniyet dışı; dar denetim açılmaz). K23'e göre emniyet dışı sınıf olduğundan CI yeşilse birleştirmeye hazır sayılır (karar mimarın).
- **Sonar açık HIL koşusunun geçerli olması için sıradaki iş: Ping1D'yi de aynı işçiye taşımak** (mekanizma hazır: iş paketi, yuva, halka; yalnız Ping1D'nin dünya tarafı hesabı — ışın izleme + benek + algılama — pakete ve işçiye alınmalı, algılama sonucu da `t_hazir` sınırında toplanmalı). Bu ölçüm onaylı 05 satır 104 kararını değiştirir; mimar kararı gerekir (ben yapmadım; görev belgesinin sınırı).
- Alternatif (yalnız öneri; ölçülmedi): Ping1D ışın sayısını (`sade_isin_sayisi` 5 000, A5-K78) düşürmek geometri doğruluğunu etkiler; ölçülmeden önerilmez.

### 8. Doğrulananlar ve doğrulanamayanlar

**Doğrulananlar (bu işte):** derleme (Clang, 0 uyarı); SIL çıktısı bayt eşitliği (5 koşu) ve işçi yavaşlatıldığında aynılığı (5 koşu); TSan (CLT clang 21) 0 rapor, mutasyonla duyarlılığı gösterildi; 4 yeni test + 33 eski sonar testi + 27 sonarlı bütünleme testi geçti; yeni testlerin 4 mutasyonu yakaladığı; kartlı HIL koşuları (önce 7, yeni 9; ikisi 600 s'lik tam görev) ve Ping1D/Ping360 daraltması.

**Doğrulanamayanlar:** Windows/MSVC derlemesi (`/W4`) ve `__cpp_lib_atomic_wait` olmayan yedek yolun (200 µs uyku) derlenmesi; MSVC STL'de `std::atomic::wait/notify` davranışı; TSan'ın Windows'ta karşılığı; HIL bariyer kipi (`--kip hil_bariyer`) bu işte koşulmadı (yalnız birim testinde bariyer bekleme yolu ve SIL); HIL 1x "geç satır düşür" yolu kartlı koşuda hiç tetiklenmedi (işçi hiç geç kalmadı), yalnız birim testinde (yapay gecikme) sınandı; A3 WebSocket yayını/panel/3B açıkken kartlı koşu denenmedi (bu koşularda panel yoktu); kartın ölçüm bloğu (S_kart vb.) okunmadı; kısa kartlı koşuların istatistiği (3 önce, 4 yeni koşu) bir iyileşmeyi ya da kötüleşmeyi ayırt etmeye yetmez; `isci_yapay_gecikme_us` kancasının üretimde 0 olduğu varsayımı (yalnız kod okuması); `docs/DURUM.md`, `AGENTS.md` ve sözleşmelere dokunulmadı.

### 9. Değişen/eklenen dosyalar (Neon'un dosyalarına ek; bu iş parçasının Sonnet payı)

- `sim/sonar/src/sonar_kumesi.cpp` (havada/isin ping anında; işçi başlatma hatası; test kancası), `sim/sonar/src/demet.hpp`, `sim/sonar/src/demet.cpp` (`isin_adedi`), `sim/sonar/include/ida/sonar/ayarlar.hpp` (`isci_yapay_gecikme_us`).
- `sim/sunucu/src/sunucu.cpp` (`--gunluk 2` işçi ölçüm satırı).
- `sim/sonar/test/test_isci.cpp` (yeni), `sim/sonar/test/test_ana.cpp`, `sim/sonar/CMakeLists.txt` (test kaydı).
- `sim/sonar/BENIOKU.md` ("İşçi" bölümüne sayaç ve sınama notları).
- `docs/gorevler/W5-sonar-isci.md` ve bu rapor (ikisi de önceden izlenmeyen dosyalardı; birlikte eklendi).
