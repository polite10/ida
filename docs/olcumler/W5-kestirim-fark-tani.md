# W5-kestirim-fark-tani — canlı denemedeki iki kestirim gözleminin SIL'de tanısı

| | |
|---|---|
| Yapan | `ida-kritik-uygulayici` (Fable), mimar oturumunun göreviyle (2026-12-01) |
| Konu | `docs/olcumler/W5-canli-uctan-uca.md` §5 bulgu 5 (konum farkı 1,4–2,5 m) ve bulgu 3 (`sample_rejected` artışı) |
| Kod | `a41a949` (dal `is/tani-kestirim`); ürün kodu değiştirilmedi |
| Derleme | macOS arm64, Apple Clang, Release; depo dışında geçici dizinde `ida_sim` ve `ida_kayit_dok` |
| Makine | Apple M3 Pro, macOS ("bu Mac") |

Bu bir tanı işidir; sınama geçişi ya da kabul testi değildir (K35: test yazılmadı, `ctest` koşturulmadı). Kart, 3B görünüm, tarayıcı ve `--a2-port` kullanılmadı. Ham CSV, kayıt dosyaları ve geçici senaryolar depoya girmedi. Aşağıdaki bütün sayılar, yanında başka bir şey yazmıyorsa, **ölçüm, SIL, bu Mac**'tir.

## Özet

- **S1 (konum farkı): beklenen davranış, hata değil.** Fark, dalış anında donan GNSS mutlak konum hatasıdır; ölü hesabın kendi birikimi bu senaryoda 543 s ve 113 m yolda en çok 5,4 cm'dir. Fark dünyaya (NED) bağlı sabit bir kaymadır, gövdeye bağlı değildir ve dalışta büyümez. GNSS konum gürültüsü kapatılınca (yalnız `cep` = 0,01 m) aynı koşuda fark su altında en çok 5,6 cm'ye iner. Panelin fark hesabı doğrudur.
- **S2 (`sample_rejected`): sözleşmeye göre beklenen davranış.** Sim su altında GNSS örneğini 5 Hz'de göndermeyi sürdürür, ama çözüm yokken başlıkta `VALID` = 0 ile; çekirdek A4-K33 gereği reddeder ve sayar. Artış hızı tam 5,000 /s; GNSS 2 Hz yapılınca 2,000 /s; hiç dalmayan koşuda 600 s boyunca 0.
- Kod değişikliği yok. Önerilenler §4'te; yan bulgular §5'te.

## 1. Kurulum

**Senaryo (geçici, depoda yok).** `scenarios/gorev-havuz-3b.toml`'dan türetildi: varlık kümesi `havuz`, `kalite.sonar = "sade"`, süre 600 s, `ARM` 10 s, `AUTO` 10,5 s, `DISARM` 590 s, 28 görev öğesi: yüzeyde (6; 0) ve (6; 4) (0,4 m/s), `DIVE_TO` 1,5 m, 1,5 m derinde (0; 4) → (0; 0) → (6; 0) → (6; 4) dörtgeni 6 tur (0,3 m/s, kabul yarıçapı 0,5 m), `SURFACE`. Mimarın canlı denemedeki geçici senaryosunun yol noktaları bilinmiyor; bu geometri bir tahmindir. Araç 0,6 m'den derin kaldığı aralık 44,8–475,0 s çıktı; canlı denemenin provasında yazılan aralıkla aynı.

**Koşu.** `ida_sim --kok <geçici kök> --senaryo scenarios/<ad>.toml --csv <yol> --kayit-dizini <dizin>`: SIL, süreç içi karşı taraf (`ida_link` + gerçek çekirdek), olabildiğince hızlı. Sonar varsayılan kapalıydı; `--sonar` ile yinelenen taban koşuda kartın bildirdiği seyrüsefer, yer gerçeği ve çekirdek sayaçları bayt bayt aynı çıktı (sonar kestirimin yatay çözümüne girmez).

**Veri kaynağı.** `--csv` çıktısında yatay konum sütunu yoktur. Karşılaştırma A6 kaydından yapıldı (`kalite.kayit` varsayılanı `telemetri`): `fizik/durum` (200 Hz; yer gerçeği: O_b'nin NED konumu `p_n`, `q_nb`, gövde hızı `nu`), `kart/durum` (50 Hz; kartın `IDA_NAV`'ı: `p_n`, `v_n`, `q_nb`) ve `kart/cekirdek_sayaclari` (2 Hz). İletiler `ida_kayit_dok --iletiler` ile dökülüp depo dışındaki bir betikle işlendi.

**Fark tanımı.** `e = p_n(kart) − p_n(yer gerçeği)`; ikisi de senaryo orijinine göre NED'de ve gövde referans noktası O_b içindir (çekirdek GNSS anten kolunu ölçüm modelinde düşer: `core/src/kestirim/kes_yatay.c`). Eşleme aynı `log_time`'da yapıldı; kartın bildirdiği zaman (`kart_t_ns`) bu andan 10 ms geridedir (ölçüldü), 0,4 m/s'de en çok 4 mm eder. Gövde çerçevesindeki bileşenler yer gerçeğinin yönüyle döndürülerek bulundu (x ileri, y sancak).

**Ayrıştırma düğmeleri.** Yalnız senaryo dosyasından: ana tohum; `arac.sensorler.gnss0.ayar.cep` ve `.gm_varyans_payi`; `arac.sensorler.gnss0.hiz_hz`. Öteki sensörler (IMU, manyetometre, basınç, DVL) varsayılan profilleriyle, gürültüleri açık kaldı.

## 2. S1 — konum farkı

### 2.1 Taban koşu (tohum 1): farkın zamana göre seyri

| t (s) | derinlik (m) | e_K (m) | e_D (m) | yatay (m) | gövde x / y (m) | durum |
|---|---|---|---|---|---|---|
| 12 | 0,05 | −2,50 | +0,02 | 2,50 | | yüzey, GNSS var |
| 20 | 0,05 | −2,16 | −1,57 | 2,67 | −2,61 / −0,52 | yüzey |
| 30 | 0,05 | −0,69 | −2,09 | 2,20 | | yüzey |
| 40 | 0,05 | −0,46 | −1,40 | 1,48 | −1,43 / +0,35 | yüzey |
| 45 | 0,65 | −0,48 | −1,32 | 1,40 | | dalış başladı (anten 43,1 s'de suya girdi) |
| 60 | 1,50 | −0,49 | −1,32 | 1,41 | +0,31 / +1,37 | su altı |
| 100 | 1,50 | −0,49 | −1,33 | 1,41 | −0,42 / −1,35 | su altı |
| 200 | 1,50 | −0,48 | −1,32 | 1,40 | +0,36 / +1,35 | su altı |
| 300 | 1,51 | −0,49 | −1,34 | 1,43 | −0,38 / −1,38 | su altı |
| 400 | 1,50 | −0,47 | −1,35 | 1,43 | −1,14 / +0,86 | su altı |
| 460 | 1,50 | −0,48 | −1,37 | 1,45 | −1,40 / +0,37 | su altı |
| 480 | 0,30 | −0,47 | −1,36 | 1,44 | | `SURFACE` bitti; araç 0,30 m'de tutuyor, GNSS yok (§5.1) |
| 580 | 0,30 | −0,47 | −1,36 | 1,44 | | aynı |
| 600 | 0,05 | +0,66 | −1,53 | 1,66 | | `DISARM`'dan sonra yüzdü, GNSS döndü: fark yeni GNSS hatasına sıçradı |

Düşey fark 12 s'den sonra en çok 9 mm'dir (RMS 2 mm); panelin üç boyutlu farkı ile haritanın yatay farkı bu yüzden aynı sayıyı verir.

Okuma:

- **Yüzeyde (12 s – dalış):** ortalama 2,15 m, en çok 2,67 m (21,2 s). Fark sabit değildir, 30 s içinde 2,5 m'den 1,4 m'ye iner; yönü de döner.
- **Dalışta:** fark büyümez. GNSS'siz aralıkta (46–589 s; 113 m yol) fark vektörü başlangıç değerinden en çok 5,4 cm ayrılır; kuzey bileşeni [−0,50; −0,47], doğu bileşeni [−1,37; −1,32] aralığında kalır.
- **Dünyaya bağlı:** NED bileşenleri sabit; gövde bileşenleri aracın yönüyle birlikte döner (tablonun gövde sütunu). Gövdeye bağlı bir hata (montaj kolu, DVL çerçevesi) NED'de dönerdi.
- Yön hatası su altında RMS 0,16°, yatay hız hatası RMS 0,004 m/s.

Canlı denemede görülen 1,4–2,5 m, bu koşunun su altı (1,40–1,45 m) ve dalış öncesi yüzey (1,5–2,7 m) değerleriyle örtüşür.

### 2.2 Kaynağın ayrılması

| Koşu | Yüzey, dalıştan önce: ort. / en çok (m) | Su altı: ort. / en çok (m) | Su altı fark vektörü (K; D) (m) |
|---|---|---|---|
| Taban, tohum 1 | 2,15 / 2,67 | 1,42 / 1,45 | (−0,49; −1,34) |
| **GNSS `cep` = 0,01 m** (öteki her şey aynı) | 0,014 / 0,026 | 0,026 / 0,056 | (−0,007; −0,023) |
| GNSS hatası yalnız beyaz (`gm_varyans_payi` = 0; `cep` 2,0) | 0,30 / 0,65 | 0,31 / 0,33 | (−0,28; +0,14) |
| Tohum 2 | 1,15 / 1,87 | 0,64 / 0,67 | (+0,52; +0,38) |
| Tohum 3 | 0,87 / 1,39 | 0,62 / 0,64 | (−0,30; −0,55) |
| Tohum 4 | 2,26 / 2,64 | 2,43 / 2,44 | (+0,02; −2,43) |
| Tohum 5 | 1,37 / 2,30 | 1,25 / 1,30 | (−1,24; +0,11) |
| Tohum 6 | 0,46 / 0,93 | 0,22 / 0,26 | (−0,18; −0,13) |

- GNSS konum gürültüsü kapatılınca fark iki mertebe düşer. Kol uzunluğu, çerçeve ya da işaret, gecikme telafisi, ölçek, başlangıç hizalaması, manyetik sapma ya da referans noktası hatası olsaydı ideal GNSS'le de kalırdı: GNSS anten kolunun (0,05 m; 0,22 m) yanlış işareti desimetre, 120 ms teslim gecikmesinin telafisizliği 0,4 m/s'de 5 cm verirdi; ölçülen yüzey farkı ortalama 1,4 cm'dir.
- Aynı `cep` ile hata yalnız beyaz yapılınca fark 0,3 m'ye iner: farkı taşıyan, GNSS hatasının zamanda ilişkili (Gauss–Markov) kısmıdır.
- Tohum değişince farkın büyüklüğü (0,22–2,43 m) ve yönü değişir; altı tohumun su altı farklarının RMS'i 1,31 m'dir. Sistematik bir kayma aynı yönde kalırdı.

**Yalnız yüzey koşusu** (tohum 1, aynı dörtgen yüzeyde, dalış yok, 15–588 s): yatay fark RMS 1,61 m, ortanca 1,30 m, en çok 3,57 m; kuzey bileşeninin standart sapması 0,84 m, doğununki 1,25 m; ortalamalar −0,08 m ve −0,56 m. Yüzeyde GNSS varken fark su altındakinden küçük değildir; zamanla gezinir.

### 2.3 Kök neden

Sim'in GNSS modeli (`sim/sensor/src/modeller.cpp` `GnssModeli`; `docs/mimari/05-sensorler-ve-sonar.md` §2.3.4) eksen başına `σ = CEP/√(2 ln 2)` = 1,699 m'yi uydu sayısıyla ölçekler: yüzeyde 20 uydu izlenirken `σ_eff = σ √(12/20)` = 1,316 m (koddan hesap; kayıtta `n_sv` yok). Varyansın %90'ı `τ` = 60 s'lik Gauss–Markov sürecindedir: eksen başına 1,25 m, yatayda RMS 1,77 m (hesap). Bu, açık bulgu AB-179'un yazdığı "20 uyduda etkin CEP 1,549 m" ile aynı şeydir.

Kestirim (`core/TASARIM.md` §11) beyaz kısmı ortalar, ilişkili kısmı ortalayamaz: tek mutlak başvuru GNSS'tir ve DVL ile ölü hesap konumun yalnız değişimini verir. Yüzeyde kestirim GNSS'in yavaş gezinen hatasını izler (ölçülen RMS 1,61 m; modelin ilişkili kısmı 1,77 m). Anten suya girdiği anda (bu koşuda 43,1 s) o anki hata konuma donar ve dalış boyunca taşınır. Bu senaryoda dalıştan önce GNSS'li süre yaklaşık 43 s'dir; `τ` = 60 s'lik hatayı ortalamaya yetmez.

Bu sonuç yeni değildir: `core/TASARIM.md` §11 çapraz denetimde "yüzeyde yatay konum hatası ≤ 2,7 m", §12 `gorev-havuz.toml` için "yer gerçeğiyle kestirim arasındaki yatay fark 1,4–2,7 m; kaynağı havuzdaki GNSS'le kurulan konumun hatası" yazar. Bu iş aynı sonucu kaynağı ayırarak doğruladı.

### 2.4 Ölü hesabın kendi birikimi

- Havuz görevi (kapalı dörtgen): GNSS'siz 543 s ve 113 m yolda kayma en çok 5,4 cm (taban) ve 5,1 cm (GNSS `cep` 0,01). Kapalı yolda DVL ölçek hatası ve yön sapması tur içinde birbirini götürür; bu sayı açık yol için geçerli değildir.
- Açık yol (ek koşu: `scenarios/gorev-acik-su-3b.toml`'dan türetilmiş, 1,5 m derinde kuzeye 150 m düz bacak, 0,4 m/s, GNSS `cep` 0,01, tohum 1): fark yolla doğrusal büyür, 151 m sonunda 0,83 m (yolun %0,55'i). Gövde çerçevesinde sabittir: ileri +0,37 m (%0,25; DVL ölçek hatası), iskeleye 0,74 m (%0,49; ortalama yön hatası −0,24° ile uyumlu: 150 m × tan 0,26° = 0,68 m). Tek tohumdur; dağılımı ölçülmedi. Sim'in DVL profilinde uzun dönem ölçek sınırı %1,01 (3σ), kestirimin `DR_ORAN` varsayılanı yolun %2'sidir.

Yani bu sensör kümesinde su altındaki fark = dalış anındaki GNSS hatası (bu modelde metre mertebesi) + yolun yaklaşık %0,5'i (tek tohum) mertebesinde ölü hesap sürüklenmesi. Havuz görevinde ikinci terim santimetredir.

### 2.5 Panelin gösterdiği fark

`web/src/paneller/durum.ts` ("Konum farkı"): `hypot` ile `kart/durum.p_n − fizik/durum.p_n`'in üç bileşeni. `web/src/paneller/harita.ts` ("Kestirim farkı"): aynı farkın kuzey ve doğu bileşeni. İkisi de aynı çerçevede (NED, senaryo orijini) ve aynı noktada (O_b) karşılaştırır; hesap doğrudur. İki kanalın son gelen iletileri eşlenir, zaman hizalaması yoktur: abonelik hızları ve kart durumunun 10 ms'lik gecikmesiyle 0,4 m/s'de birkaç santimetre eder (hesap; tarayıcıda ölçülmedi), 1,4 m'yi açıklamaz.

Bir sunum sorunu var: durum paneli farkı 1 m'yi aşınca `gecersiz-deger` biçimiyle boyar. Bu GNSS modelinde yüzeydeki fark RMS 1,6 m olduğundan gösterge çoğu zaman "geçersiz" görünür; canlı denemede dikkat çeken büyük olasılıkla budur (çıkarım).

## 3. S2 — `sample_rejected` artışı

### 3.1 Ölçüm

| | t = 16 s | t = 148 s | t = 207 s |
|---|---|---|---|
| Canlı deneme, kart (HIL; `W5-canli-uctan-uca.md`) | 0 | 521 | 804 |
| Taban koşu, SIL | 0 | 519 | 814 |

| Koşu | Aralık | Artış | Hız |
|---|---|---|---|
| Taban (GNSS 5 Hz) | 60–470 s, su altı | 2050 | 5,000 /s |
| Taban | 480–585 s, `SURFACE`'ten sonra 0,30 m'de (anten 7,9 cm su altında) | 525 | 5,000 /s |
| GNSS `hiz_hz` = 2,0 | 60–470 s, su altı | 820 | 2,000 /s |
| Yalnız yüzey (dalış yok) | 0–600 s | 0 | 0 |

Taban koşuda anten üstündeki su 43,11 s'de 0,035 m'yi geçti; sıfırdan büyük ilk sayaç iletisi 44,5 s'dedir (sayaç kanalı 2 Hz, kartın sayaç iletisi ayrıca gecikir). Son artış 595,5 s'de (`DISARM`'dan sonra araç yüzdü, alıcı yeniden çözüm buldu). Koşu sonu toplamı 2755; `sample_future`, `sample_conflict`, `sample_dup_dropped` 0.

### 3.2 Zincir

1. **Sim.** `GnssModeli::adim` her periyotta (5 Hz) kayıt üretir. Anten üstündeki su kalınlığı uyduları düşürür (`w₅₀` = 0,03 m); izlenen uydu 3'ün altına inince `fix_type` = 0 olur, kayıt `gnss_cozum_yok` işaretlenir ve başlıktan `VALID` biti silinir. Kayıt yine teslim edilir: enlem, boylam, yükseklik, hız, `eph`, `epv` 0'dır (`sim/sensor/src/sensor_kumesi.cpp` `sonlandir`). Yani "geçersiz işaretli örnek" gider; örnek kesilmez.
2. **Çekirdek.** `core/src/cerceve/ornek.c` `kosu_isle`: `IDA_HF_VALID` taşımayan örnek kabul kapısına girmeden reddedilir ve `sample_rejected` artar; kestirime verilmez, türün tazelik izi yenilenmez.
3. **Sözleşme.** A4 §3.2 `flags` satırı: "`VALID` = 0 ise örnek reddedilir"; A4-K33: reddedilen örnekte `status.cnt.sample_rejected` artar. Sayaç "bütün türler" için tektir (`core/include/ida/port.h`). `docs/gorevler/W4-ortak.md` W4-K2 bu durumu adıyla yazar: `VALID` = 0 örnekler "A4-K33 gereği tanım olarak reddedilirler; ör. çözümsüz GNSS". `sim/kopru/src/karsi.cpp` aynı notu taşır ve `VALID` taşıyan retleri ayrı sayar (`gecerli_red`; özet satırına yazılmaz).

### 3.3 Sonuç

Davranış A1/A4'e ve W4-K2'ye uygundur; hata yoktur. Sim'in su altında örnek göndermeyi sürdürmesi de gerçekçidir (alıcı çözüm yokken de çıktı verir; `fix_type` 0 A4 §3.3'te tanımlı bir değerdir). Bedeli tanısaldır: `sample_rejected` su altında saniyede 5 arttığı için gerçek bir ret (bozuk, eski ya da yinelenen örnek) bu sayaçta görünmez olur.

## 4. Önerilen düzeltmeler (hiçbiri uygulanmadı)

Kök nedenler hata değil; görev belgesinin kod değişikliği istisnası oluşmadı.

1. **Kestirimde değişiklik önerilmez.** Fark sensör modelinin hatasıdır; süzgeç ilişkili GNSS hatasını başvurusuz ayırt edemez.
2. **Durum paneli eşiği** (`web/src/paneller/durum.ts`, `aracGuncelle`, `hata.ayarla(... d > 1 ...)`): 1 m eşiği bu GNSS modelinin beklenen hatasının altında. Seçenekler: eşiği kaldırmak, beklenen hataya göre büyütmek (ör. 3σ ≈ 4 m) ya da alt yazıya "GNSS mutlak hatası dahil" notu eklemek. Mimarın sunum kararı.
3. **Havuz gösterimi için senaryo seçimi.** 25 m × 12,5 m havuzda 0,5 m kabul yarıçaplı yol noktalarına karşı 1,5–2,5 m mutlak hata büyüktür. Yer gerçeğiyle örtüşen iz isteniyorsa gösterim senaryosunda `arac.sensorler.gnss0.ayar.cep` küçültülebilir (ölçüldü: 0,01 m ile fark ≤ 5,6 cm). Bu bir gerçekçilik tercihidir; kapalı havuzda GNSS'in açık olması zaten senaryonun varsayımıdır.
4. **`sample_rejected` için** üç yol, artan maliyetle:
   - (a) Davranış aynen kalır; panelde ve ölçüm raporlarında "su altında GNSS hızıyla artması beklenir" notu.
   - (b) Sim çözümsüz GNSS kaydını `VALID` = 1, `fix_type` = 0 ile verir (`sim/sensor/src/modeller.cpp` `GnssModeli::adim`, `VALID` bitini silen satır). Sözleşme değişmez; çekirdek örneği kabul eder, kestirim `fix_type` < 3B olduğu için kullanmaz (`ida_kes_gnss_fuzyon`), sayaç su altında artmaz. Yan etkiler: A1 bayt akışı ve Z1/Z2 taban çizgileri değişir, W4-K2 okuması ve `tests/butunleme`'nin geçersiz örnek sayımı beklentisi değişir, GNSS akışı su altında "canlı" kalır (kestirimin geçerlilik mantığına etkisi koddan okundu, ölçülmedi). Mimar kararı ve sol incelemesi ister.
   - (c) Çekirdekte `VALID` = 0 için ayrı sayaç: `ida_core_counters_t` ve `IDA_CORE_COUNTERS` alanı ister, yani A4 ve A1'de küçük sürüm.

## 5. Yan bulgular (sorulmadı; ölçüm sırasında görüldü)

1. **`SURFACE` bittikten sonra GNSS geri gelmiyor.** `SURFACE` öğesi `YUZEY_D`'de (0,30 m) biter ve kip `DEPTH_HOLD`'a inip bu derinliği tutar (`core/TASARIM.md` §12). GNSS anteni O_b'nin 0,22 m üstündedir: araç 0,30 m'deyken anten 7,9 cm su altındadır (ölçüldü), alıcı çözüm bulamaz. Çözüm bulsa da kestirim GNSS'i yalnız derinlik `KES_YUZEY_D` (0,2 m) altındayken kullanır. Sonuç: taban koşuda 475 s'deki "yüzeye çıkış"tan 590 s'deki `DISARM`'a kadar konum düzeltilmedi; ret sayacı 5 /s artmayı sürdürdü. Üç eşik (görev `YUZEY_D` 0,30 m, kestirim `KES_YUZEY_D` 0,20 m, antenin suya girdiği derinlik ≈ 0,25 m) birbiriyle uyumsuz. Açık yol koşusunda bu yüzden 0,83 m'lik ölü hesap farkı yüzeye çıkıştan sonra da kaldı ve ancak `DISARM`'dan sonra 2 cm'ye indi. Görev modülünün konusudur (`core/src/gorev`); bu işte dokunulmadı.
2. **Açık su senaryosunda derinlik ölçeği.** `gorev-acik-su-3b.toml` türevi koşuda kartın derinliği yer gerçeğinden 3,7 cm büyük (1,46 m'de; %2,5). Ortam yoğunluğu 1025 kg/m³ (A5-K98 varsayılanı), çekirdeğin `SU_RHO` varsayılanı 1000 kg/m³ ve senaryo bu parametreyi vermiyor: oran 1,025 (çıkarım; parametre değiştirilerek sınanmadı).
3. GNSS hızı 2 Hz yapılınca dalış 12,5 s geç başladı (57,3 s). Nedeni incelenmedi.

## 6. Doğrulanmayanlar

- **HIL'de yeniden bakılmadı**; kart kullanılmadı. SIL ile HIL'in aynı sayıları verdiği yalnız §3.1'deki üç sayaç değeri ve fark aralığının örtüşmesiyle destekleniyor.
- Canlı denemenin geçici senaryosu elde değil; yol noktaları tahmindir.
- GNSS örneklerinin kendisi kayıtta yoktur (`sensor/gnss` kanalı üretilmiyor): "kestirim GNSS'in o anki hatasını izliyor" savı doğrudan değil, §2.2'deki üç ayrıştırmayla gösterildi. Yüzeydeki uydu sayısı (20) koddan okundu.
- Kartın bildirdiği konum belirsizliği (`nav` σ alanları) bu kanallarda yok; farkın bildirilen σ ile tutarlılığına bakılmadı.
- Panelin fark hesabı yalnız koddan okundu; tarayıcıda çalıştırılmadı.
- Açık yol sürüklenmesi tek tohumla ölçüldü.
- §4'teki önerilerin hiçbiri denenmedi; (b) seçeneğinin yan etkileri ölçülmedi.
- Test yazılmadı, `ctest` koşturulmadı (K35).
