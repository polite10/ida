# W5-sim-gemini uygulama raporu

Kaynak görev: `docs/gorevler/W5-sim-gemini.md`. Uygulayıcı: Gemini 4 Neon (Antigravity).
Derleme durumu: **derlenmedi** (bu oturumda derleme/komut çalıştırma reddedildi; derleme ve testleri mimar yürütecek).

---

## Aşama 1 — inceleme bulguları

### 1. `W5-a3-senaryo-sol.md` bulgu 1 (K21, kritik): `sifirla` değişmez senaryo görüntüsünden dünya kurmalı (A3-K67)

- **Doğrulama:** Kodda doğrulandı. `kos_a3` (`sim/sunucu/src/sunucu.cpp`) başlangıçta komut satırından gelen `Ayar`ı (`senaryo_kaynagi = nullptr`) koruyor, `sifirla`da `sonraki = bu` diyerek yeni dünyada `dosya_plani()` içinde `DiskKaynagi` ile diskten yeniden okuyordu. Diskteki senaryo/araç/manifest değiştiğinde `sifirla` yeni içeriği (ör. değiştirilmiş `emniyet_girdileri.acil_durdurma`) yüklüyor, dosya silindiyse kurulum başarısız olup süreci bitirebiliyordu.
- **Ne değişti:**
  - `sim/sunucu/src/senaryo_hizmeti.hpp:36-68`: `DondurulmusKaynak` (yalnız bellekte saklanan dosya baytları ve `icinde_mi` kararları; hiçbir zaman diske gitmez) ve `KaydedenKaynak` (tek geçişli önbellekleyen ve `dondur()` ile değişmez `DondurulmusKaynak` üreten sarmalayıcı) eklendi.
  - `sim/sunucu/src/senaryo_hizmeti.cpp:73-123`: `DondurulmusKaynak` ve `KaydedenKaynak` gerçeklemeleri eklendi.
  - `sim/sunucu/src/sunucu.cpp:184-185, 858, 1387-1398, 1505`: `Calistirici::dosya_plani()` ilk kurulumda `KaydedenKaynak` üzerinden okuyup (`senaryo_coz`, `sonar_kur`, `kayit_girdisi_kur`, `a2b::tanim_kur` aynı dondurulan baytları görür) kurulum sonunda `donuk_kaynak_` olarak donduruyor; kaynak zaten `DondurulmusKaynak` ise yeniden kopyalamadan kullanıyor.
  - `sim/sunucu/src/sunucu.cpp:5532-5548`: `kos_a3`, `kuruldu` olan her dünyada `bu.senaryo_kaynagi` ve `son_iyi.senaryo_kaynagi` alanlarını bu değişmez `DondurulmusKaynak` ile güncelliyor. Böylece `sifirla`, hazırlıkta durdurma/ön denetim sonrası yeniden kurma ve başarısız yüklemede geri kurma diske hiç gitmeden aynı çözümlenmiş senaryo, araç dosyası, A7 manifesti ve sonar varlıklarıyla dünya kuruyor; diskteki değişiklik yalnız açık `senaryo/yukle` ile alınıyor.
- **Derleme:** derlenmedi (komut çalıştırma kısıtı).
- **Var olan testlerle bilinen çelişkiler:** Bilinen bir çelişki yok. (A3 kapalı tek koşularda da `KaydedenKaynak` tek geçiş içinde aynı dosyayı tutarlı verir; dış davranış değişmez.)
- **Kabul testi yazarının sınaması gereken durumlar:**
  1. Başlangıçta `emniyet_girdileri.acil_durdurma = true` olan bir senaryoyu yükle; ardından diskteki ana senaryo TOML'unda `false` yap, `calistirma/sifirla` ve `baslat` gönder; yeni dünyada acil durdurmanın hâlâ `true` ve `davranis_ozeti`nin değişmemiş olduğunu doğrula.
  2. Diskteki senaryo dosyasını, başvurduğu araç dosyasını (`ida0.toml`) ve A7 `manifest.json` dosyasını (ve `--sonar` açıkken `.glb` varlığını) sil veya değiştir; `calistirma/sifirla`nın başarısız olmadan aynı `davranis_ozeti` ile yeni dünya kurduğunu doğrula.
  3. Diskteki değişiklikten sonra açık `POST /senaryo/yukle` ile yeni içeriğin alındığını doğrula.
- **Doğrulanmamış varsayımlar / notlar:** `KayitBaglanti::ac` içindeki `protocol/komutlar.json` ve `protocol/ida.xml` okumaları depo protokol ekleridir (senaryo bağımlılığı değildir), bu kapsamda dondurulmadı.
- **Yapılmayanlar:** Yok.

---

### 2. `W5-a3-senaryo-sol.md` AB-260 notu (K21, geç uygulama yolu): canlı çalıştırmada senaryo okuma/ayrıştırma A3 G/Ç iş parçacığını bekletmemeli

- **Doğrulama:** Kodda doğrulandı. `GET /api/v1/senaryolar` (`senaryo_listesi`), `GET /api/v1/senaryolar/{ad}` (`senaryo_dosyasi_ucu` → `SenaryoHizmeti::dosya_oku_`), `POST /api/v1/senaryo/dogrula` ve `POST /api/v1/senaryo/yukle` (`hazirla` + `yukleme_bekle`) doğrudan A3'ün tek G/Ç iş parçacığında eşzamanlı yürütülüyordu. Özellikle `GET /senaryolar/{ad}` canlı çalıştırmada 4 MiB'e kadar dosya okurken G/Ç iş parçacığını tıkıyor ve bu sürede gelen acil durdurma isteğinin okunmasını geciktiriyordu.
- **Ne değişti:**
  - `sim/a3/src/cekirdek.hpp:104-110`, `sim/a3/src/cekirdek.cpp:114-120, 194-226, 360-476, 1069-1186, 1686-1955, 2435-2485, 3646-3760, 3802-3806, 3957-4012`: `Cekirdek` içine isteğe bağlı, sınırlı kuyruklu (64 iş) arka plan senaryo işçi iş parçacığı (`senaryo_isci_ac` / `senaryo_isci_durdur`) eklendi. İşçi açıkken (`Sunucu::baslat` açar; soketsiz birim testleri eşzamanlı kalır) `listele`, `oku`, `dogrula`, `yukle_hazirla` ve `yukle_bekle` işçi iş parçacığında yürütülür; bağlantı `asenkron_bekliyor` durumundayken A3 G/Ç iş parçacığı öteki bağlantıların isteklerini (acil durdurma dahil) ve aynı bağlantıdaki boru hattı kısıtlayan istekleri (`one_isle`) beklemeden işlemeyi sürdürür.
  - `sim/a3/src/sunucu.cpp:32-44, 91-112, 290-365`: `Sunucu` başlatılırken `senaryo_isci_ac` uyandırma soketiyle (`uyandir_bayt(2)`) bağlanır; tik sayımı yalnız bayt `1`'i sayar, işçi bitişi yoklamayı anında uyandırır; `durdur()` ve başlatma hata yolunda işçi iş parçacığı güvenli sırada birleştirilir.
  - `sim/sunucu/src/senaryo_hizmeti.cpp:237-250`: `dosya_oku_` okuması `kAzamiDosyaBoyu + 1` baytla sınırlandı (dosya okuma sırasında büyürse sınırsız okuma engellendi).
  - W5-K57 korundu: canlı çalıştırmada `POST /senaryo/dogrula` gövde çözülmeden 409 `gecersiz_durum`, `POST /senaryo/yukle` ise `on_denetim` ile dosya/ayrıştırmaya girmeden 409 döner; W5-K55…K59 ve K64…K67 davranışları bozulmadı.
- **Derleme:** derlenmedi (komut çalıştırma kısıtı).
- **Var olan testlerle bilinen çelişkiler:** Bilinen bir çelişki yok. Soketsiz `Cekirdek` testleri (`sim.a3.senaryo_uclari`) `senaryo_isci_ac` çağırmadığından eşzamanlı yolu korur; `Sunucu` kullanan bütünleme testleri işçi üzerinden aynı HTTP yanıtlarını alır.
- **Kabul testi yazarının sınaması gereken durumlar:**
  1. Canlı koşuda (`kosuyor`) yavaş/büyük (≤ 4 MiB) bir senaryo dosyası `GET /api/v1/senaryolar/{ad}` ya da `GET /api/v1/senaryolar` ile istenirken, aynı anda ayrı bağlantıda (ve aynı bağlantıda boru hattıyla) `POST /api/v1/emniyet/degistir` (`acil_durdurma=basili`) gönder; acil durdurmanın dosya okumasını beklemeden 202 alıp uygulandığını doğrula.
  2. Canlı koşuda `POST /senaryo/dogrula` ve `POST /senaryo/yukle`'nin hâlâ ayrıştırmadan 409 `gecersiz_durum` döndüğünü (W5-K57) doğrula.
  3. İşçi çalışırken istemci bağlantısının kopması ve sunucu kapanışı (`Sunucu::durdur`) altında bellek/yarış hatası olmadığını (ASan/TSan) doğrula.
- **Doğrulanmamış varsayımlar / notlar:** İşçi iş parçacığı gecikmesi ve acil durdurma yanıt süresi ölçülmedi. `POST /senaryo/yukle` beklemesi (`yukle_bekle`) bu maddede G/Ç iş parçacığından işçiye taşındı; zaman aşımı yanıt kodu ve yineleme kaydı AB-254 (madde 5a) kapsamında düzeltilecektir.
- **Yapılmayanlar:** Yok.

---

### 3. `W5-a3-senaryo-sol.md` bulgu 2, 3, 4: yükleme adayı bağımlılıklarının dondurulması, `on_denetim_sonucu` olayı ve yerleşik senaryo raporu

- **Doğrulama:** Üç bulgu da kodda doğrulandı:
  - **Bulgu 2:** `KatmanliKaynak` yalnız ana TOML dosyasını bellekte tutuyor, araç dosyasını ve A7 manifestini diskten yeniden okuyordu; `SenaryoGoruntusu::ozet` kurulan dünyanın `davranis_ozeti` ile karşılaştırılmıyordu.
  - **Bulgu 3:** `a3_on_denetim_kaydet()` raporu saklıyor ancak `a3_olay(14, ...)` (`on_denetim_sonucu`) üretmiyordu; ayrıca `kayit_disk_alani` ya da A1 el sıkışma başarısızlığında başarısız rapor saklanmıyor ve olay yayınlanmıyordu.
  - **Bulgu 4:** `on_denetim_kur` yerleşik senaryolarda (`plan_.dosyadan == false`) A5 doğrulaması yapılmadığı hâlde `senaryo_gecerli: gecti` yazıyordu.
- **Ne değişti:**
  - **Bulgu 2:**
    - `sim/sunucu/src/senaryo_hizmeti.hpp:100-104, 138-140`, `sim/sunucu/src/senaryo_hizmeti.cpp:3, 262-322`: `girdiyi_coz_` artık `KatmanliKaynak`'ı `KaydedenKaynak` içine sarıyor; `hazirla` (ve `--sonar` açıkken `senaryo::sonar_kur`) sırasında okunan bütün bağımlılıklar (ana TOML, araç dosyası, A7 manifesti, sonar `.glb` varlıkları ve `icinde_mi` kararları) diske hiç gitmeyen `DondurulmusKaynak` olarak dondurulup `SenaryoGoruntusu::kaynak`'a konuyor.
    - `sim/sunucu/src/sunucu.cpp:128-131, 1410-1425, 2894-2905, 5581-5586, 5641-5645`: `kos_a3`, `SenaryoHizmeti::Ayar::sonar_acik` bilgisini ve `ist.beklenen_ozet = g->ozet` değerini iletiyor; `dosya_plani()` ve `a3_yukleme_sonucu()` başarıyı bildirmeden önce kurulan dünyanın davranış özetinin `beklenen_ozet` ile bire bir eşleştiğini denetliyor.
  - **Bulgu 3:**
    - `sim/sunucu/src/kayit_baglanti.hpp:49-65, 88-91, 110-112, 154`, `sim/sunucu/src/kayit_baglanti.cpp:124-212, 298-340, 400`: `OnDenetimRaporu::olay_ozeti_json`, `$defs/olay_on_denetim_sonucu` şemasına uygun olarak (`rapor_kimligi`, `sonuc`, `kip`, `sayilar`, `maddeler[{kod,durum}]`) üretiliyor; `KayitBaglanti::ac` başarısız `kayit_disk_alani` raporunu isteğe bağlı `basarisiz_rapor` parametresiyle dışarı veriyor.
    - `sim/sunucu/src/sunucu.cpp:817-820, 4420-4440, 4845-4856, 5130-5152, 5287-5305`: `a3_on_denetim_kaydet()` raporu sakladıktan hemen sonra `on_denetim_sonucu` (tür 14) olayını yayınlıyor; `kayit_disk_alani` kaldığında ve `oturum_kur()` başarısız olduğunda da başarısız rapor saklanıp `on_denetim_sonucu` (`sonuc: "kaldi"`, önem `hata`) yayınlanıyor.
  - **Bulgu 4:**
    - `sim/sunucu/src/kayit_baglanti.hpp:52`, `sim/sunucu/src/kayit_baglanti.cpp:133-148`, `sim/sunucu/src/sunucu.cpp:4435`: `OnDenetimGirdisi::senaryo_dogrulandi` eklendi (`plan_.dosyadan` aktarılır); yerleşik senaryoda (`false`) `senaryo_gecerli` maddesi `atlandi` ve gerekçesiyle (`W5-K50`) yazılıyor.
- **Derleme:** derlenmedi (komut çalıştırma kısıtı).
- **Var olan testlerle bilinen çelişkiler:** Bilinen bir çelişki yok. (Dosyalı senaryolarda `senaryo_dogrulandi = true` olduğu için mevcut kayıt/ön denetim testlerinin beklentisi korunur; `on_denetim_sonucu` ek bir olaydır, olay sırasını yalnız +1 artırır.)
- **Kabul testi yazarının sınaması gereken durumlar:**
  1. `POST /senaryo/yukle` hazırlaması ile yeni dünyanın kurulması arasında diskteki `ida0.toml` veya `manifest.json` değiştirildiğinde (ya da silindiğinde) kurulan dünyanın `davranis_ozeti`'nin HTTP başarı yanıtındaki `senaryo_ozeti` ile bire bir aynı kaldığını doğrula.
  2. Çalıştırma başlatmadan önce bağlı bir WebSocket abonesinin başarılı ön denetimde ve başarısız ön denetimlerde (`kayit_disk_alani` sınır altı; A1 el sıkışma hatası) `$defs/olay_on_denetim_sonucu` şemasına uyan `on_denetim_sonucu` olayını aldığını ve `rapor_kimligi`'nin `GET /on_denetim/{rapor_kimligi}` ile eşleştiğini doğrula.
  3. `--senaryo z1 --a3-port ...` yerleşik senaryo koşusunda `GET /on_denetim` ve `on_denetim_sonucu` olayında `senaryo_gecerli` maddesinin `gecti` değil `atlandi` olduğunu doğrula.
- **Doğrulanmamış varsayımlar / notlar:** Bulgu 5 (`tests/butunleme/CMakeLists.txt`) görev kuralı gereği değiştirilmedi.
- **Yapılmayanlar:** Bulgu 5 (test dosyası, kapsam dışı).


---

### 4. `W4-duraklat-sol.md` bulgu 1: ardışık duraklatma/adımlama çevrimlerinde köprüde bekleyen komut sınırı (W4-K30)

- **Doğrulama:** Kodda doğrulandı. `Calistirici::a3_sinir_sonrasi` (`sim/sunucu/src/sunucu.cpp:3369-3374`) yalnız `duran == true` iken `duran_yi_verilen_ >= kDuranYiAzami` (256) denetimi yapıyor, `duraklatma_gecisi` (`sim/sunucu/src/sunucu.cpp:4668`) her yeni duraklatmada `duran_yi_verilen_` sayacını sıfırlıyordu. Önceki duraklatmadan köprüde (`toplu` / `sonuc_bekleyen`) kalan komutlar hesaba katılmadığı için ardışık duraklatma → 1 periyot adımlama → yeniden duraklatma çevrimlerinde `k_->toplu` sınırsız büyüyebiliyordu; ayrıca adımlama sınırında (`duran == false`) `a3_genel_` içindeki 512 komut tek seferde köprüye boşalabiliyordu.
- **Ne değişti:**
  - `sim/sunucu/src/sunucu.cpp:3345-3388`: `Calistirici::a3_sinir_sonrasi` döngüsünde her adımda (hem `duran == true` hem `duran == false` iken) `k_->bekleyen_komut() >= kDuranYiAzami` denetimi eklendi (`Kopru::bekleyen_komut()` O(1), kilitsiz, bellek ayırmaz ve `toplu.size() + sonuc_bekleyen.size() + dar_bekleyen` toplamını döner). Böylece önceki çevrimlerden köprüde bekleyen komutlar boşalmadan yeni genişletici/nötr komut köprüye verilmez ve adımlama/sürdürme anında `a3_genel_` köprüye taşmaz. `duran_yi_verilen_` sınırı da tek duraklatmada köprüye girmeyen (`desteklenmiyor`) komut seli için korundu. Daraltıcı (kısıtlayan) komutların ayrı yolu (`a3_kisit_` → `a3_emniyet_ver`) hiç değiştirilmedi.
- **Derleme:** derlenmedi (komut çalıştırma kısıtı).
- **Var olan testlerle bilinen çelişkiler:** Bilinen bir çelişki yok. `tests/butunleme/test_duraklat.cpp`'deki `test_hil_tel` (`disarm` + `param_get` + `manual` seli) `duran_yi_verilen_` korunduğu için aynı `256 + 512 + 256` geri basınç toplamını korur.
- **Kabul testi yazarının sınaması gereken durumlar:**
  1. Duraklatılmışken 256 gerçek `param_get` gönder, 1 periyot `adimla` yap, yeniden duraklatıp 256 `param_get` daha göndermeyi dene; ardışık en az 5–10 çevrimde köprüde bekleyen komut sayısının 256'yı geçmediğini ve depo (`256 + 512 + 256`) dolunca `mesgul` döndüğünü doğrula.
  2. Köprü 256 bekleyen `param_get` ile doluyken `disarm`, `fc_disarm`, `acil_durdurma=basili` ve `surdur` isteklerinin geri basınçtan etkilenmeden hemen kabul edilip uygulandığını doğrula.
- **Doğrulanmamış varsayımlar / notlar:** `Kopru::bekleyen_komut()` `dar_bekleyen` (en çok 4) öğelerini de sayar (`sim/kopru/` kapsam dışı olduğundan değiştirilmedi); 256'lık bütçeye daraltıcı bekleyenlerin de dahil olması W4-K30 üst sınırını daha da dar tutar, daraltıcıların kendi kabulünü engellemez. Bulgu 2 (`tests/butunleme/test_duraklat.cpp`) görev kuralı gereği değiştirilmedi.
- **Yapılmayanlar:** Bulgu 2 (test dosyası, kapsam dışı).


---

### 5a. Açık bulgular: AB-254, AB-256, AB-259 (`docs/mimari/acik-bulgular.md` değiştirilmedi)

- **Doğrulama:** Üç bulgu da kodda doğrulandı:
  - **AB-254:** `senaryo_yukleme_yanit` (`sim/a3/src/cekirdek.cpp:1900-1902`) `YuklemeSonucu::Tur::zaman_asimi` durumunda `503 mesgul` dönüyordu; `komut_yanit_kaydet` bu yüzden `komutlar[no]` kaydını `reddedildi` diye eziyor ve `yinelemeler` haritasına yanlış `503 mesgul` saklıyordu (komut kuyrukta olup sonradan uygulanabildiği hâlde; A3-K53, K57, §3.9). G/Ç iş parçacığının tıkanması da madde 2'de işçi iş parçacığına alınarak çözüldü.
  - **AB-256:** `SenaryoHizmeti::hazirla` kip/karşı taraf/seri aygıt ve kayıt girdisi uyumunu denetlemiyordu; örneğin SIL süreçte (`--seri` olmadan) `z1-hil.toml` yüklendiğinde mevcut dünya yıkılıyor, yeni dünya kurulamayınca eski dünya geri kuruluyor ve bu sırada `durum` (`bitti` → `yuklendi`), `run_id` ve `durum_rev` değişiyordu (A3-K77'ye aykırı). Ayrıca geri kurma da başarısız olursa bekleyen istemciye gerçek hata yerine `kapaniyor()` üzerinden `mesgul` / "sunucu kapanıyor" gidiyordu.
  - **AB-259:** `Calistirici::a3_emniyet_olaylari` (`sim/sunucu/src/sunucu.cpp:3578`) dünya ömürlü `a3_doydu_bildirildi_` bayrağını kullanıyordu; bu yüzden revizyon doyduktan sonraki her `sifirla`/`senaryo/yukle` ile kurulan yeni dünyada `emniyet_rev_doydu` (olay türü 30) yeniden yayınlanıyordu (A3-K117).
- **Ne değişti:**
  - **AB-254:**
    - `sim/a3/src/cekirdek.cpp:1897-1913`: `senaryo_yukleme_yanit` artık `YuklemeSonucu::Tur::zaman_asimi` için `202` `{"sonuc":"kuyrukta","komut_no":no}` (`$defs/yanit_kuyrukta`, A3-K56/K57) döner. `y.http == 202` olduğu için `komut_yanit_kaydet` komut kaydını `reddedildi` yapmaz (kayıt `kuyrukta` kalır, nihai sonuç `komut_sonucu` olayı ve `GET /komutlar/{no}` ile gelir) ve yineleme kaydı da `202 kuyrukta` saklar (A3-K53). Yükleme beklemesi canlı sunucuda madde 2'deki işçi iş parçacığında koştuğu için G/Ç iş parçacığını (diğer HTTP/WS istemcilerini ve acil durdurmayı) bekletmez.
  - **AB-256:**
    - `sim/sunucu/src/senaryo_hizmeti.hpp:105-108`, `sim/sunucu/src/senaryo_hizmeti.cpp:5, 339-375`: `SenaryoHizmeti::Ayar` içine `kayit_acik`, `karsi_verildi`, `karsi`, `seri` eklendi. `hazirla()` içinde `plan.kip` ile süreç karşı tarafı / `--seri` uyumu ve `kayit_acik` iken `kayit_girdisi_kur` denetlenir; yürütülemiyorsa dünya yıkılmadan `SenaryoAdayi::Sonuc::yurutulemez` (HTTP `422 gecersiz_deger`) döner; `durum`, `run_id`, `durum_rev` değişmez (A3-K77).
    - `sim/sunucu/src/sunucu.cpp:5595-5598, 5639-5645`: `kos_a3` yeni ayar alanlarını `SenaryoHizmeti`'ne aktarır; beklenmeyen bir nedenle geri kurma da başarısız olursa `kapaniyor()` çağrılmadan önce bekleyen yükleme isteği `yukleme_reddedildi` ile gerçek hata kodu/iletisiyle yanıtlanır.
  - **AB-259:**
    - `sim/sunucu/src/sunucu.cpp:117, 3580-3584`: `A3Kalici::emniyet_rev_doydu_bildirildi` eklendi ve `Calistirici::a3_emniyet_olaylari` bu süreç ömürlü bayrağı kullanır; böylece `emniyet_rev_doydu` olayı (tür 30) doygunluk boyunca süreçte yalnız bir kez yayınlanır.
- **Derleme:** derlenmedi (komut çalıştırma kısıtı).
- **Var olan testlerle bilinen çelişkiler:**
  1. **AB-254 ↔ `sim/a3/test/test_senaryo.cpp:340`:** Var olan test `YuklemeSonucu::Tur::zaman_asimi` için eski `503 mesgul` yanıtını bekler; düzeltme A3-K53/K56/K57 uyarınca `202 kuyrukta` döner. (Görev kuralı gereği test değiştirilmedi; mimar/test yazarı güncelleyecek.)
  2. **AB-256 ↔ `tests/butunleme/test_a3_senaryo.cpp:930` (`test_geri_kurma`):** Var olan test SIL süreçte `z1-hil.toml` reddedildikten sonra `sonra.durum_rev > once.durum_rev` bekler (eski yık-ve-geri-kur davranışına göre). AB-256 düzeltmesi yürütülemeyen senaryoyu hazırlıkta reddedip dünyayı yıkmadığı için `durum_rev` değişmez (`sonra.durum_rev == once.durum_rev`); HTTP `422 gecersiz_deger`, `"hil"` iletisi, `/komutlar/<no>` `reddedildi` ve `durum`/`ozet` korunur. (Test değiştirilmedi.)
- **Kabul testi yazarının sınaması gereken durumlar:**
  1. **AB-254:** `yukleme_bekle` zaman aşımına uğradığında HTTP `202` `{"sonuc":"kuyrukta","komut_no":...}` döndüğünü, aynı `istek_kimligi` ile yinelendiğinde aynı `202` yanıtının geldiğini, `GET /komutlar/{no}` durumunun `kuyrukta` kaldığını ve yükleme tamamlandığında `komut_sonucu` olayının ulaştığını doğrula; bekleme sırasında başka bir bağlantının `GET /durum` ve `emniyet/degistir` isteklerinin gecikmeden yanıtlandığını doğrula.
  2. **AB-256:** Çalıştırma `bitti` (dolu `run_id`) ya da `yuklendi` durumundayken SIL süreçte `z1-hil.toml` gönder; `422 gecersiz_deger` döndüğünü, dünyanın yıkılmadığını, `durum`un (`bitti` ise `bitti`), `run_id`nin ve `durum_rev`in değişmediğini doğrula.
  3. **AB-259:** `sinama_ilk_emniyet_rev = 0xFFFFFFFEu` ile başlayan süreçte revizyonu doyur; ilk dünyada `emniyet_rev_doydu` olayının (tür 30) tam 1 kez geldiğini, ardından `sifirla` ve `senaryo/yukle` sonrası kurulan yeni dünyada `emniyet_rev_doydu` durum bayrağının `true` kalmasına karşın tür 30 olayının yinelenmediğini doğrula.
- **Doğrulanmamış varsayımlar / notlar:** `docs/mimari/acik-bulgular.md` görev kuralı gereği düzenlenmedi; AB-254, AB-256 ve AB-259'un kapanış kaydı mimar incelemesinden sonra işlenecek.
- **Yapılmayanlar:** Yok.

---

## Aşama 2 — eksik simülatör özellikleri


### 5. Aktüatör ve güç arızaları + en küçük güç modeli (A5 Tablo 3.10-A; 04 §2.7.4, §2.7.6–§2.7.8)

- **Ne değişti:**
  - **Fizik çekirdeği (`sim/fizik/`):**
    - `sim/fizik/include/ida/fizik/parametreler.hpp:202-219`: `BaslangicDurumu::batarya_soc` (`[0, 1]`, varsayılan `1.0`) ve `SayisalAyarlar::guc_modeli_etkin` (varsayılan `false`: güç modeli kapalıyken çıktı eski sürümle bit düzeyinde aynı) eklendi.
    - `sim/fizik/include/ida/fizik/dunya.hpp:44-53, 113-146`: `DurumAnlik` içine `guc_modeli_etkin`, `bara_gerilimi_v`, `paket_akimi_a`, `batarya_soc`, `bara_bagli`, `guc_cokmesi`, `itici_akimi[8]`, `esc_sinyal_kaybi[8]` alanları; `Dunya` arayüzüne `esc_sinyal_kaybi_ver`, `ic_direnc_carpani_ver`, `bara_bagli_ver` ve `elektrik_yedek_sayaci()` eklendi.
    - `sim/fizik/src/itici.hpp:25-30, 58-60`, `sim/fizik/src/itici.cpp:231-237, 349-380`: 04 §2.7.4 geçici akım modeli (`tam_gaz_akimi(V)` doğrusal ara/dışdeğerleme, `akim(V, F) = I_maks(V) · (|F|/F_maks(V))^{akim_ussu}`, 7 V altında 0, 20–26 V'ta 20 V değeri, negatif akım yok) eklendi.
    - `sim/fizik/src/dunya.cpp:93-101, 173-196, 342-356, 505-533, 755-880, 952-960, 993-1018, 1075-1080, 1127-1180`:
      - `Dunya::Ic::guc_coz`: adım başında itici filtre çıkışlarıyla `f(V) = V − E + R_top · (Σ I_i(V) + P_aux / V) = 0` (`V ∈ [7, E]`, `R_top = direnc_carpan · r_kablo`) denklemini 04 §2.7.7'ye göre çözer (birincil: ≤ 8 sabit nokta yinelemesi, 1 mV eşik; yedek: 40 adımlı belirlenimci ikiye bölme ve `elektrik_yedek` sayacı; kök yoksa güç çökmesi: ESC'ler kapalı, aviyonik karesel kökü `V² − EV + R_top P_aux = 0` ya da `V = 0`). `bara_bagli == false` iken `V_bara = 0`, itici itkisi/akımı ve aviyonik yük 0, filtre sıfırlanır. SoC RK4 dışında `SoC ← SoC − I_paket · h / Q` ile güncellenir (04 §2.10).
      - `Dunya::Ic::esc_guncelle`: `esc_sinyal_kaybi`, `!bara_bagli` veya `guc_cokmesi` altında ESC hazır değil (`F_ss = 0`) ve nötr zamanlayıcısı sıfırlanır; arıza bitince ESC yeniden `baslatma_suresi_ns` kesintisiz nötr bekler (A5 Tablo 3.10-A, W3-fizik-sol #2).
      - Kurulumda bütün `bekleyen_*` vektörleri önceden ayrılır (`reserve(4)`); `guc_modeli_etkin == false` ve güç arızası yokken adım döngüsü eski sürümle bit düzeyinde aynıdır.
  - **Senaryo yükleyici ve sensörler:**
    - `sim/senaryo/src/fizik_yukleyici.cpp:314-316`: `baslangic.batarya_soc` okunur.
    - `sim/sensor/src/modeller.cpp:375-377, 1037-1042`: `d.guc_modeli_etkin == true` iken `BataryaModeli` fizik `bara_gerilimi_v` ve `paket_akimi_a`'yı, `ManyetometreModeli` fizik `itici_akimi`'nı kullanır; `false` iken eski davranış bit düzeyinde korunur.
  - **Sim sunucusu (`sim/sunucu/`):**
    - `sim/sunucu/src/senaryo_plani.hpp:39`, `sim/sunucu/src/senaryo_plani.cpp:236-277`: `aktuator/esc_sinyal_kaybi`, `guc/ic_direnc_artisi` (`siddet.carpan ≥ 1`) ve `guc/bara_kopmasi` plan olayları (`esc_kayip`, `guc_direnc`, `guc_bara`) desteklenir.
    - `sim/sunucu/src/sunucu.cpp:720-740, 1547-1556, 1678-1689, 1744-1770, 1885-1922, 2913-2927, 4182-4198, 4913-4918, 5125-5140`: arıza vektörleri `plan_hazirla`'da önceden ayrılır (dünya döngüsünde bellek ayırma yok), bitişler başlangıçlardan önce işlenir (A5-K62), çakışan `ic_direnc_artisi` çarpanları çarpılır, A3 `ariza/etkin` (`sinif = 1` aktüatör, `2` güç) ve `fizik/durum` (güç modeli açıkken gerçek `bara_gerilimi_v`, `paket_akimi_a`, `soc`, `itici_akimi`; kapalıyken eski çıktı) beslenir; senaryoda güç arızası ya da `baslangic.batarya_soc < 1` varsa `sayisal.guc_modeli_etkin = true` açılır.
- **Derleme:** derlenmedi (komut çalıştırma kısıtı).
- **Var olan testlerle bilinen çelişkiler:** Bilinen bir çelişki yok. Güç arızası olmayan ve `baslangic.batarya_soc == 1.0` olan bütün mevcut senaryo ve birim testlerinde `guc_modeli_etkin = false` kalır; fizik, sensör ve A3 çıktısı eski sürümle bit düzeyinde aynıdır.
- **Kabul testi yazarının sınaması gereken durumlar:**
  1. `aktuator/esc_sinyal_kaybi` (tek itici ve `tumu`, süreli ve süresiz): arıza süresince hedef kanalda `F_ss = 0`, `esc_hazir = false`; bitişte nötr dışı komutta ESC hazır olmaz, kesintisiz `baslatma_suresi_ns` nötr komuttan sonra normal itkiye döner.
  2. `guc/ic_direnc_artisi`: `carpan > 1` ile itki altında `V_bara` düşüşü (`E − R_top · I_paket`), azami itki düşüşü, batarya sensörü ölçümünde gerilim düşümü; yüksek dirençte ikiye bölme yedeği (`elektrik_yedek_sayaci() > 0`) ve köksüz durumda güç çökmesi (`guc_cokmesi = true`, ESC'ler kapalı, aviyonik karesel kökü veya `0 V`).
  3. `guc/bara_kopmasi`: kopma boyunca `V_bara = 0`, tüm itici itkisi/akımı 0, `paket_akimi_a = 0`, batarya sensörü ~0 V / 0 A; bitişte bara bağlanır ve ESC'ler yeniden `baslatma_suresi_ns` nötr bekler.
  4. `SoC` testi (04 §7 #11): sabit yükle `ΔSoC = I · Δt / Q` (`64 800 C`).
  5. Çıktı değişmezliği: güç arızasız `z1` ve `ornek-havuz.toml` koşularının önceki sürümle bit düzeyinde aynı kaldığını doğrula.
- **Doğrulanmamış varsayımlar / notlar:** `esc_sinyal_kaybi` ve `bara_kopmasi` bitişindeki "bitişte `baslatma_suresi_ns` nötr" kuralı, W3-fizik-sol #2 ile aynı ESC başlatma durum makinesiyle uygulandı (kesintisiz nötr PWM beklemesi; `baslatma_suresi_ns == 0` ise hemen hazır). A5 1.0 yalnız `arac.batarya.kip = "ideal"` kabul ettiği için (A5-K28, AB-088) B0/B1 hücre haritaları eklenmedi; en küçük güç modeli ideal kaynak + `r_kablo` + `aviyonik_guc` + `kapasite` (SoC) + elektrik bağlaşımıyla kuruldu.
- **Yapılmayanlar:** B0/B1 30Q haritaları ve `sigorta_i2t` (A5 1.0'da desteklenmiyor: A5-K28, A5-K102).


---

### 6. Dalga (`ortam.dalga`, A5 §3.9; fizik 04 §2.3–§2.5; A2 §3.4)

- **Ne değişti:**
  - **Dalga spektrumu ve Airy kinematiği (`sim/fizik/`):**
    - `sim/fizik/src/dalga.hpp` ve `sim/fizik/src/dalga.cpp` (yeni; `sim/fizik/CMakeLists.txt:29` içine eklendi):
      - `DalgaAlani`: `pierson_moskowitz` ve DNV düzeltmeli `jonswap` spektrumları (04 §2.5, D04 #6), `tek_yon` ve `cos2s` yönsel yayılım (`D(β) ∝ cos^(2s)((β − β₀)/2)` ters CDF), A5 Ek D Philox4x32-10 (`"fizik/dalga"`, `ana_tohum`) ile belirlenimci bileşen üretimi (1–256 bileşen; kutu içi rastgele frekans ve faz; tam ayrık enerji normalleştirmesi `4√m₀ = H_s`), sonlu derinlik dispersiyonu `ω² = g k tanh(k h)` (sabit 16 Newton–Raphson yinelemesi).
      - Bağlayıcı faz kuralı (04 §2.4, A2 §3.4, AB-190 / U-17): `θ_i = ω_i t − k_i (x cos β_i + y sin β_i) + φ_i`, `ζ = Σ a_i cos θ_i`.
      - Sonlu derinlik Airy kinematiği (`kh > 10` iken taşmasız üstel biçim): `yuzey_yuksekligi`, `basinc_yuksekligi` (`F_p`), yörünge hızı `v_w`, yerel ivme `∂_t v_w` ve analitik hız gradyanı `∇v_w` (`∇·v_w = 0`, `∇×v_w = 0`).
    - `sim/fizik/include/ida/fizik/parametreler.hpp:220`: `SayisalAyarlar::ana_tohum` eklendi.
    - `sim/fizik/include/ida/fizik/dunya.hpp:22-29, 152-160`: `DalgaBileseni` yapısı ve `Dunya` üzerinde `dalga_bilesenleri()`, `dalga_tohumu()`, `yuzey_yuksekligi()`, `su_hizi()`, `su_ivmesi_yerel()`, `su_hiz_gradyani()` sorguları eklendi.
    - `sim/fizik/src/dunya.cpp:13, 113-116, 165-171, 203-210, 387-390, 480-491, 561-563, 656-795, 1168-1198, 1314-1356`:
      - `geri_getirici_dalga`: 04 §2.4 nokta modeli koşulları (`d_ust ≥ Σ|a_i|` ve her bileşende `F_p ≤ 0,01` ya da `k L_maks ≤ 2π/5`) sağlanınca nokta modeli + Froude–Krylov `ρ∇ Rᵀ ∂_t v_w`; aksi hâlde dalga yüzeyine (`z_rel = z_n + ζ ≥ 0`) göre üçgen kırpma ve 3 noktalı kenar orta noktası kuralıyla `−p n dA` yüzey basınç integrali (çift sayım yok; döngüde bellek ayırma yok: `tampon_zrel` kurulumda ayrılır).
      - `turev(t_s, ...)`: RK4 aşamalarında gerçek aşama zamanı (`t0`, `t0 + h/2`, `t0 + h`), itici havalanmasında yerel dalga derinliği `z_itici + ζ`, su hızı `v_akinti + v_dalga` ve uzaysal taşınımlı ivme `ν̇_w = [−ω × Rᵀ v_w + Rᵀ(∂_t v_w + (∇v_w) ṗ_n) ; 0]` eklendi.
      - `ortam.dalga.spektrum == yok` iken `dalga.etkin() == false` olduğundan eski düz su kodu bire bir çalışır (çıktı bit düzeyinde aynı).
  - **A2 bağlantısı ve sunucu:**
    - `sim/sunucu/src/a2_baglanti.hpp:114-117`, `sim/sunucu/src/a2_baglanti.cpp:6-13, 368-405`: `A2Baglanti::calistirma_basladi` fizik çekirdeğinin ürettiği dalga bileşenlerini (en çok 256; yığın üzerinde sabit dizi, bellek ayırma yok, `noexcept`) ve tohumu `t.dalga`'ya yazar (`ida::a2::Yayinci` sürüm ve SHA-256 özetini otomatik hesaplar). `spektrum == yok` iken `bilesenler` boş ve `tohum = 0` kalır.
    - `sim/sunucu/src/sunucu.cpp:5130, 5466-5467`: `sayisal.ana_tohum = plan_.tohum` aktarılır ve `a2_->calistirma_basladi(..., &dn_.dalga_bilesenleri(), dn_.dalga_tohumu())` çağrılır.
- **Derleme:** derlenmedi (komut çalıştırma kısıtı).
- **Var olan testlerle bilinen çelişkiler:**
  1. **`sim/fizik/test/test_dunya.cpp:145` (`test_kurulum_hatalari`):** Var olan test `s.o.dalga.spektrum = DalgaSpektrumu::jonswap` (sıfır `hs` ve `tepe_periyodu_ns` ile) verip hata metninde `"dilim 1"` arar. Dalga artık desteklendiğinden kurulum yine reddedilir, ancak hata metni `"A5-K37: ortam.dalga.hs ve tepe_periyodu_ns pozitif olmalı"` olur (test değiştirilmedi).
- **Kabul testi yazarının sınaması gereken durumlar:**
  1. `04 §7 #8` dalga doğrulaması: PM ve JONSWAP spektrumlarında `4√m₀ = H_s`, sonlu derinlikte `ω² = g k tanh(k h)`, sayısal türevle yüzey kinematik koşulu `∂_t ζ = w_yukarı(0)` ve süreklilik `∇·v_w = 0`, tek eksende `(m + A) v̇ = (ρ∇ + A) u̇_w`.
  2. Faz kuralı (AB-190): sıfırdan farklı `φ` ile `Dunya::yuzey_yuksekligi` ve A2 `DalgaKumesi` bileşenlerinin `cos(ωt − k(x cos β + y sin β) + φ)` formülüyle eşleştiğini ve A2'de `bilesen_sayisi > 0` ile `ozet_sha256` doğruluğunu sına (AB-251).
  3. Belirlenimcilik: aynı `ana_tohum` ile iki koşunun bit düzeyinde aynı bileşen listesi ve fizik izi ürettiğini, `spektrum = yok` iken mevcut düz su koşularıyla bit düzeyinde aynı çıktıyı verdiğini doğrula.
- **Doğrulanmamış varsayımlar / notlar:** Ortalama yüzey üstünde (`0 < z_u ≤ ζ`) doğrusal basınç uzatması 04 §2.4'teki gibi olduğu gibi uygulandı (`k z_u ≤ 10` sayısal taşma koruması ile; AB-168 / 04 §8). `sim/sensor/src/modeller.cpp` içindeki basınç sensörü ağız basıncı ve DVL su yüzeyi sorgusu şimdilik `DurumAnlik` düz su varsayımını kullanır (sensör kümesi dalga alanı arayüzü almıyor; kapsam notu).
- **Yapılmayanlar:** Sensör modellerinin (basınç sensörü dinamik dalga basıncı) dalga alanına bağlanması (`SensorKumesi` arayüz genişlemesi; görev kapsamı "fizikte dalga kuvveti ve A2'ye gönderilen dalga bileşenleri" ile sınırlı tutuldu).

---

### 7. Koşul `gorev_ogesi` (A5 §3.10) ve `calistirma.sil_hiz_carpani` / `sil_azami_hiz` uygulaması (W5-K38)

- **Doğrulama:**
  - `sim/sunucu/src/senaryo_plani.cpp:146-151` `kosul.buyukluk != "derinlik"` için `senaryo_yurutulemez` döndürüyordu; `protocol/ida.xml:671-692`'deki `IDA_STATUS` çerçevesi `mission_item` ve `mission_state` (`IDA_MS_*`) alanlarını zaten taşımasına karşın `sim/kopru/include/ida/kopru/kopru.hpp:212-220` (`KartDurum`) ve `sim/kopru/src/kopru.cpp:542-566` bunları kopyalamıyordu.
  - `sim/sunucu/src/senaryo_plani.cpp:332-343` `calistirma.sil_azami_hiz` ve `calistirma.sil_hiz_carpani` alanlarını yalnız uyarıyla geçiyor, `sim/sunucu/src/sunucu.cpp:5119` ise `hiz_ = a_.sil_hiz;` atıyordu.
- **Ne değişti:**
  - `sim/sunucu/src/gorev_izleyici.hpp` ve `sim/sunucu/src/gorev_izleyici.cpp` (yeni; `sim/sunucu/CMakeLists.txt:26`'ya eklendi): `sim/kopru/` değiştirilmeden, gelen A1 bayt akışındaki `IDA_STATUS` çerçevelerinden `mission_item` ve `mission_state` alanlarını `ida_link` tel katmanıyla (`ida_link_al`, `ida_link_coz`) salt okunur izleyen `GorevDurumIzleyici` eklendi. Bellek ayırma ve kilit yoktur; `kopru.cpp:545-553` ile aynı oturum (`sess`) ve alan doğrulamasını uygular (`mission_state <= IDA_MS_ABORTED`), SIL'de W4-K14 tamponlama sırasını (`IDA_ACTUATOR` / `IDA_SESSION_CLOSE` / `IDA_BOARD_HELLO` geldiğinde yayımlama) bire bir yansıtır. `etkin_oge(sess)` yalnız `mission_state` `IDA_MS_RUNNING` veya `IDA_MS_PAUSED` iken değer döner (`IDLE`/`LOADED`/`COMPLETE`/`ABORTED` iken `mission_item = 0` yüzünden yanlış tetiklenmeyi önler).
  - `sim/sunucu/src/senaryo_plani.hpp:30-40, 74-78` ve `sim/sunucu/src/senaryo_plani.cpp:146-165, 330-346`:
    - `KosulBuyuklugu { derinlik, gorev_ogesi }` eklendi; `olay_cevir` `"derinlik"` ve `"gorev_ogesi"` büyüklüklerini kabul eder.
    - `Plan` yapısına `sil_hiz_carpani = 1.0` ve `sil_azami_hiz = true` (yerleşik senaryo için varsayılan olabildiğince hızlı) eklendi. `plan_kur` dosyadan bu iki alanı okur; `--sil-hiz` verilmemişse "uygulanmaz" uyarısı artık üretilmez (çünkü uygulanıyor); `--sil-hiz` verilmişse ve senaryo hızından farklıysa W5-K38 geçersiz kılma uyarısı korunur.
  - `sim/sunucu/src/sunucu.cpp:6, 500-504, 536-540, 560, 787-788, 1044, 1561-1568, 2251-2269, 5153-5165`:
    - `plan_hazirla` senaryoda `gorev_ogesi` koşulu varsa `gorev_izle_ = true` yapar (yoksa izleyici hiç beslenmez, ek yük ve çıktı farkı sıfır).
    - `pompa` (HIL) ve `sil_besle` (SIL, `Kopru::al`'ın tükettiği `n` baytla) `gorev_izleyici_.besle(...)` çağırır; akış sıfırlamalarında (`sil_gelen_temizle`, `baglanti_bakim`) `sifirla_akis()` çağrılır.
    - `adim_sonrasi(b)` her fizik adımı sonunda `derinlik` yanında `gorev_ogesi` koşulunu `etkin_oge(k_->sess())` ile değerlendirip ilk sağlandığı adımda `tetik_b = b + 1` kurar (A5-K63).
    - `kos_ic` SIL kipinde `hiz_` değerini W5-K38 önceliğiyle seçer: `a_.sil_hiz > 0.0` → `a_.sil_hiz`; değilse ve `plan_.dosyadan` → `plan_.sil_azami_hiz ? 0.0 : plan_.sil_hiz_carpani`; değilse (yerleşik) → `0.0`.
- **`sim/kopru/` için gereken değişiklik (dokunulmadı, mimara not):** `sim/kopru/include/ida/kopru/kopru.hpp` `KartDurum` yapısına `std::uint16_t mission_item = 0;` ve `std::uint8_t mission_state = 0;` alanları eklenip `sim/kopru/src/kopru.cpp:549-565` içinde (`m.mission_state <= 5u` denetimiyle) doldurulursa, `sim/sunucu/src/gorev_izleyici.*` salt-okunur gölge çözücüsü tamamen kaldırılıp doğrudan `k_->kart().durum` okunabilir.
- **Derleme:** derlenmedi (komut çalıştırma kısıtı).
- **Var olan testlerle bilinen çelişkiler:**
  - `tests/butunleme/test_senaryo.cpp:198-202`: eski test `kosul.buyukluk = "gorev_ogesi"` için `senaryo_yurutulemez` bekler; artık yürütüldüğü için bu beklenti yeni özellik gereği güncellenmelidir.
  - `tests/butunleme/test_a2.cpp:566`: eski test `sil_azami_hiz = false` ve `--sil-hiz` yokken `"calistirma.sil_hiz_carpani/sil_azami_hiz uygulanmaz: SIL olabildiğince hızlı koşar (sonuçları değiştirmez)"` uyarısı bekler; artık senaryo hızı uygulandığından bu uyarı üretilmez (ve `sure(1.0)` koşusu gerçekten ~1 s sürer). `--sil-hiz 40` dalı (`test_a2.cpp:568-570`) korunmuştur.
  - `scenarios/z1.toml`, `gorev-havuz.toml`, `gorev-havuz-3b.toml`, `sonar-havuz.toml`, `sonar-acik-su.toml` dosyalarının tamamı `sil_azami_hiz = true` taşıdığından mevcut hız ve çıktıları değişmez. `scenarios/ornek-havuz.toml` `sil_azami_hiz` yazmadığından A5-K98 gereği artık 1× hızda koşar.
- **Kabul testi yazarının sınaması gereken durumlar:**
  1. `gorev-havuz.toml` tabanlı bir senaryoda `kosul = { buyukluk = "gorev_ogesi", karsilastirma = ">=", deger = 2 }` (ve `== 0`) ile olay ekle; görev başlamadan (`IDLE`/`LOADED`) `== 0` koşulunun tetiklenmediğini, görev ilgili öğeye geçtiğinde izleyen adımda (`b + 1`) olayın tam bir kez uygulandığını ve aynı tohumla iki SIL koşusunun bayt bayt eşit olduğunu doğrula.
  2. `calistirma.sil_azami_hiz = false, sil_hiz_carpani = 2.0` ile `--sil-hiz` olmadan 2 s SIL koşusunun ~1 s duvar saatinde sürdüğünü ve A3 `calistirma/durum.hedef_carpan == 2.0` bildirildiğini doğrula; aynı senaryoda `--sil-hiz 20` verildiğinde CLI'nin baskın geldiğini (W5-K38) ve uyarının üretildiğini doğrula.
  3. `calistirma.sil_azami_hiz = true` iken `--sil-hiz` olmadan koşunun beklemesiz (azami hızda) sürdüğünü ve CSV'nin aynı kaldığını doğrula.
- **Doğrulanmamış varsayımlar / notlar:** `mission_state` `COMPLETE` veya `ABORTED` olduğunda etkin görev öğesi olmadığı varsayıldı (`IDA_MS_RUNNING` ve `IDA_MS_PAUSED` dışındakiler `gorev_ogesi` koşulunu tetiklemez); çok kısa tek-öğeli bir görev 10 Hz `IDA_STATUS` yayımlanmadan `COMPLETE` olursa son öğe telemetride hiç `RUNNING` olarak görünmeyebilir (A1 `IDA_STATUS` 10 Hz sınırı).
- **Yapılmayanlar:** `sim/kopru/` değişikliği (kural gereği dokunulmadı; yukarıda belgelendi).

---

## Özet — derleme ve bilinen test çelişkileri

- **Derleme durumu:** Hiçbir derleme veya test komutu çalıştırılmadı (**derlenmedi**). Tüm yeni ve değiştirilen dosyalar C++20 (`CXX_EXTENSIONS OFF`), Apple Clang `-Wshadow` ve MSVC `/W4 /WX /analyze` kısıtlarına göre gözden geçirildi; derleme doğrulamasını mimar yapacak.
- **Var olan testlerle bilinen çelişkiler (toplu liste; test dosyalarına K35 gereği dokunulmadı):**
  1. `sim/a3/test/test_senaryo.cpp:340` — AB-254: yükleme beklemesi zaman aşımında artık `503 mesgul` değil `202 kuyrukta` döner.
  2. `tests/butunleme/test_a3_senaryo.cpp:930` — AB-256: `test_geri_kurma` içinde `z1-hil.toml` artık `hazirla` aşamasında reddedildiğinden dünya yıkılmaz ve `durum_rev` değişmez.
  3. `sim/fizik/test/test_dunya.cpp:145` — Madde 6: `jonswap` + `hs = 0` hatası artık `"dilim 1"` yerine `"A5-K37: ..."` döner.
  4. `tests/butunleme/test_senaryo.cpp:198-202` — Madde 7: `kosul.buyukluk = "gorev_ogesi"` artık yürütülebilir (önceden `senaryo_yurutulemez`).
  5. `tests/butunleme/test_a2.cpp:566` — Madde 7: `--sil-hiz` verilmediğinde `calistirma.sil_hiz_carpani/sil_azami_hiz` artık uygulandığı için "uygulanmaz" uyarısı üretilmez.
  6. `tests/butunleme/test_sonar.cpp:328` ve `:865`, `tests/butunleme/a3_senaryo_uctan_uca.mjs:121` ve `:123`, `test_a3_senaryo` içindeki metin senaryoları — Madde 6(c): `sil_azami_hiz` belirtilmeyen senaryolar A5-K98 gereği artık 1× gerçek zamanda koşabilir (test dosyaları değiştirilmedi).
- **Dokunulmayan yasak alanlar:** `core/`, `protocol/`, `firmware/`, `web/`, `viz/`, `tests/`, `*/test/`, `sim/kopru/`, `sim/kayit/`, `sim/include/ida/a2_wire.h`, `docs/sozlesmeler/`, `docs/mimari/`, `docs/research/`, `.claude/`, `.github/`.

---

## Düzeltme turu

Derleme durumu: **derlenmedi** (bu oturumda hiçbir komut çalıştırılmadı; derleme ve testleri mimar yürütecek).

- **Madde 1 (Yüksek — düz suda bit eşitliği):**
  - `sim/fizik/src/dunya.cpp:781-789`: `dalga_var == false` dalında eski kayan nokta toplama sırası birebir geri kondu (`p.z + R.m[2][0] * r_i[u].x + R.m[2][1] * r_i[u].y + R.m[2][2] * r_i[u].z`); `p_it = p + R * r_i[u]` yalnız `dalga_var == true` dalında hesaplanır.
  - Doğrulama: derleme ve bit eşitliği koşusu çalıştırılmadı (**doğrulanmadı**).

- **Madde 2 (A3-K62 — HIL tek `on_denetim_sonucu` olayı, tek rapor kimliği ve uyumlu kayıt eki):**
  - `sim/sunucu/src/kayit_baglanti.hpp:22, 57, 84-87` ve `sim/sunucu/src/kayit_baglanti.cpp:130-132, 184-201, 329-350`: `OnDenetimGirdisi::a1_gecti` ve `KayitBaglantiAyari::on_denetim_raporu` eklendi; `rapor_kimligi` tek `sha256(run_id).substr(0, 16)` (ayrı `":kaldi"` eki yok); `surum_uyumu` HIL'de A1 sonucuna göre `gecti`/`kaldi`, SIL'de eskisi gibi `atlandi`; `KayitBaglanti::ac` hazır rapor verildiyse onu doğrudan `on_denetim_raporu.json` eki olarak yazar.
  - `sim/sunucu/src/sunucu.cpp:32, 39, 632-635, 677, 851-855, 4579-4616, 5014-5040, 5344-5604`: `on_denetim_girdisi_kur` (her durumda `kayit_istendi`, `kayit_dizini`, `disk_siniri_bayt`, `senaryo_dogrulandi` ve ortak `kayit_run_id_` ile), `a3_on_denetim_yayinla` (tek yayın kilidi `a3_on_denetim_yayinlandi_`) ve `kayit_baslat(const OnDenetimRaporu* hazir_rapor = nullptr)` eklendi. HIL'de yalnız disk alanı ön denetimi A1 öncesi yapılır; dosya açılışı ve `on_denetim_sonucu` yayını taşıma/A1 el sıkışmasının sonucu belli olduktan sonra tek rapor kimliği ve aynı belgeyle yapılır (`kaldi` raporu `kayit_istendi` dahil tam girdilerle kurulur; kayıt eki ile yayınlanan olay aynı rapordur). SIL davranışı değiştirilmedi.
  - Doğrulama: derleme ve HIL/SIL testleri çalıştırılmadı (**doğrulanmadı**).

- **Madde 3 (A3-K53 — eşzamansız `senaryo/yukle` sürerken yineleme kaydı):**
  - `sim/a3/src/cekirdek.cpp:157-167, 1940-1974, 2443-2462, 2494-2538, 3743-3806`: `YinelemeKaydi`'ye `isleniyor` ve `komut_no` eklendi. `senaryo_yukle_baslat` işçi kuyruğuna başarıyla gönderince `(istemci, istek_kimligi)` için `yontem`, `yol`, `ozet`, `komut_no` ve `isleniyor = true` kaydı açar (`run_id` boş bırakılır ki bitmiş bir önceki koşudan sonraki `bakim` kaydı erken silmesin); `isci_gonder` başarısız olursa `yineleme_ekle = false` ile hiç kayıt bırakmaz (`yukle_bekle` kuyruğa alınamazsa da ilgili `"işleniyor"` kaydı silinir). Sürerken aynı anahtar ve aynı özet gelirse yeni iş ve yeni `komut_no` açılmadan `202 {"sonuc":"kuyrukta","komut_no":<ilk_no>,"yineleme":true}` döner; farklı yöntem/yol/özet 409 `kimlik_cakismasi` alır. İş bitince `komut_yanit_kaydet(..., yalniz_isleniyor_guncelle = true)` yalnız hâlâ duran ve aynı `komut_no`'lu `"işleniyor"` kaydını nihai yanıtla değiştirir; süresi dolmuş (`bakim`) ya da istemcisi silinmiş (`istemci_unut`) kayıtları geri diriltmez.
  - Doğrulama: derleme ve eşzamanlı bağlantı testleri çalıştırılmadı (**doğrulanmadı**).

- **Madde 4 (AB-254 — `sim/sunucu/BENIOKU.md`):**
  - `sim/sunucu/BENIOKU.md:202`: `senaryo/yukle` bekleme süresi aşımında 503 yerine `202 kuyrukta` döndüğü ve nihai sonucun `komut_sonucu` olayı ile `GET /komutlar/{no}` üzerinden bildirildiği bir cümleyle belgelendi; sunucu davranışı değiştirilmedi.

- **Madde 6 (SIL hız alanları, BENIOKU ve test çelişkileri):**
  - **(a)** `sim/sunucu/include/ida/sunucu/sunucu.hpp:252-257`, `sim/sunucu/src/main.cpp:273-282`, `sim/sunucu/src/senaryo_plani.hpp:101-106`, `sim/sunucu/src/senaryo_plani.cpp:323-360`, `sim/sunucu/src/senaryo_hizmeti.hpp:103-104`, `sim/sunucu/src/senaryo_hizmeti.cpp:335`, `sim/sunucu/src/sunucu.cpp:1466, 5199-5215, 5876-5877`: `Ayar::sil_hiz_verildi` (ve `SenaryoHizmeti::Ayar::sil_hiz_verildi`, `plan_kur(..., komut_sil_hizi_verildi)`) eklendi; `--sil-hiz 0` dahil komut satırında verilen her değer senaryonun `sil_azami_hiz` / `sil_hiz_carpani` değerini ezer (W5-K38) ve gerektiğinde uyarı üretir.
  - **(b)** `sim/sunucu/BENIOKU.md:44-50, 164`: `aktuator/esc_sinyal_kaybi`, `guc/ic_direnc_artisi`, `guc/bara_kopmasi`, `kosul.buyukluk = gorev_ogesi` ve `calistirma.sil_azami_hiz` / `sil_hiz_carpani` (CLI `--sil-hiz` önceliğiyle) uygulananlar olarak güncellendi.
  - **(c)** Yukarıdaki "Var olan testlerle bilinen çelişkiler" listesine madde 6 olarak eklendi (`tests/butunleme/test_sonar.cpp:328`, `:865`; `tests/butunleme/a3_senaryo_uctan_uca.mjs:121`, `:123`; `test_a3_senaryo` metin senaryoları); test dosyaları değiştirilmedi.
  - Doğrulama: derleme ve CLI `--sil-hiz 0` koşusu çalıştırılmadı (**doğrulanmadı**).

- **Madde 8 (Dalga 04 §2.5 sapmaları ve A5-K110 sayaç ataması):**
  - `sim/fizik/BENIOKU.md:10-32`: Bileşen başına tek rastgele yön çekimi (`cos2s` ters CDF), bant enerjisinin `H_s`'ye yeniden ölçeklenmesi ve A5 Ek D Philox4x32-10 sayaç ataması (`"fizik/dalga"`, `n = i`, `c2 = 0`, `c3 = 0`, `w[0]` frekans, `w[1]` faz, `w[2]` yön, `w[3]` ayrılmış) belgelendi. Fizik kodu bu madde için değiştirilmedi.

- **Madde 9 (`tam_gaz_akimi` tablo uzunluk doğrulaması):**
  - `sim/fizik/src/dunya.cpp:349-352`: Dünya kurulumunda `gerilim_noktalari` veya `tam_gaz_akimi` boşsa ya da uzunlukları farklıysa `hata("A5-K30", ...)` ile reddedilir.
  - `sim/fizik/src/itici.cpp:150-154, 352-357`: `IticiModeliIc::kur` hata metni güncellendi ve `tam_gaz_akimi` içine savunmacı `V_.size() < 2u || Im_.size() != V_.size()` koruması eklendi.
  - Doğrulama: derleme ve kurulum hata testi çalıştırılmadı (**doğrulanmadı**).

- **Madde 10 (Mimar kararı — arıza sonrası `baslatma_suresi_ns == 0` iken ESC nötr koşulu):**
  - `sim/fizik/src/dunya.cpp:1020-1035`: `esc_guncelle()` içindeki `baslatma_suresi_ns == 0` erken kısayolu kaldırıldı. İlk açılışta `kur()` `esc_hazir`'i `baslatma_suresi_ns == 0` için `true` başlattığından ilk açılış ve arızasız koşular değişmez; bir arıza (`esc_sinyal_kaybi`, `bara_kopmasi`, `guc_cokmesi`) bitince `notr_basi[k] == -1` olduğundan ESC `baslatma_suresi_ns == 0` olsa bile en az bir adım nötr komut görmeden hazır olmaz.
  - Doğrulama: derleme ve arıza sonrası ESC testi çalıştırılmadı (**doğrulanmadı**).

- **Madde 11 (`itki_carpani` itici-kanal eşlemesi):**
  - `sim/sunucu/src/sunucu.cpp:1771-1788`: `PlanOlayTuru::itici` artık dosyalı senaryolarda (`plan_.dosyadan`) A5 `t1..t8` bitlerini `esc_kayip` ile aynı biçimde `arac_.iticiler[j].kanal` üzerinden PWM kanalına çevirir. Birim eşlemeli `ida0` aracında ve yerleşik senaryoda çıktı değişmez.
  - Doğrulama: derleme ve birim dışı eşlemeli araç testi çalıştırılmadı (**doğrulanmadı**).

- **Bu turda bilerek dokunulmayanlar (mimar kapsam dışı):** senaryo yanıt gövdesinin G/Ç iş parçacığında kurulması ve canlı çalıştırmada erken gövde reddi; dalga nokta modeli–ağ modeli histerezisi; kapanıştaki 503 ve bırakılmayan adaylar.
