# sim/sonar — sonar kümesi (`ida_sonar`, `ida_sonar_akustik`)

Fizik durumundan ve sahneden zaman damgalı Ping1D ve Ping360 kayıtları üreten başsız ve belirlenimci kitaplık (W4-sonar; görev belgesi `docs/gorevler/W4-sonar.md`; ortak sonar işçisi W5-sonar-isci-2, `docs/gorevler/W5-sonar-isci-2.md`). Bu dilim **sade kademedir** (iskelet §6, §8). Ping1D ve Ping360 hesapları tek işçi iş parçacığında çalışır. Kitaplık dosya ve ağ kullanmaz. Dayanak: iskelet §3.1, §4, §6, §8 ("Sonar ayrıntısı", "Sonar saçıcı kuralı"); `docs/mimari/05-sensorler-ve-sonar.md` §2.2, §2.4, §2.6, §2.7; A5 §3.6, §3.9, §3.12, Ek D; A1 §3.4, A1-K49–K54; A4 `ida_ping1d_t`, `ida_ping360_t`; A7 §3.4; MP7 (`docs/olcumler/MP7-sonar-suresi.md`, prototip `olcum/mp7-sonar-suresi` dalında; kod kopyalanmadı, yeniden yazıldı).

| Dosya | İçerik |
|---|---|
| `include/ida/sonar/akustik.hpp` | Ses hızı (UNESCO/Chen–Millero, Mackenzie, sabit) ve soğurma; sensör kümesi de kullanır (W4-K1) |
| `include/ida/sonar/sahne.hpp` | `Sahne` arayüzü (ışın–sahne kesişimi), `CozumselSahne` (havuz kutusu, düzlem, küre, kutu, silindir; hareketli gövde), A7 akustik malzeme alanları |
| `include/ida/sonar/ag_sahnesi.hpp` | `AgSahnesi` (W4-sonar-sahne): A7 üçgen ağlarından sahne; gövde başına sınır kutusu ağacı, su yüzeyi, A5 hedef kinematiği |
| `include/ida/sonar/ayarlar.hpp` | A5 alan adlarıyla ayarlar; cihaz yapılandırması (A5'te yok, aşağıda) |
| `include/ida/sonar/olcum.hpp` | `SonarOlcumu` = sensör kümesinin `OlcumBasligi` + A4 yükü (+ A3/A6 alanları) |
| `include/ida/sonar/sonar_kumesi.hpp` | `SonarKumesi`: `kur`, `adim`, `bosalt`/`siradaki`, `*_yapilandir`, `arm`/`disarm`/`active` |
| `src/demet.*` | Işın demeti, saçıcı hücreleri, biriktirme, darbe/alıcı çekirdeği |
| `test/` | CTest `sim.sonar.*` (33 test; `test_duzeltme.cpp` sol incelemesinin karşı örnekleri; `test_ag.cpp` ağlı sahne) |

## Arayüz kararı: ayrı `SonarKumesi`

Sonar modelleri `SensorKumesi`'ne eklenmedi; ayrı bir `SonarKumesi` sınıfı yazıldı. Gerekçe: (1) dosya sahipliği: `sim/sensor`'a yalnız W4-K1 değişikliği yapılabilir, model eklemek `SensorAyarGovdesi`, `OlcumYuku` ve arıza zincirinin değişmesini gerektirirdi; (2) çıktı türü farklıdır (Ping360 satırı 1 200 bayt, A1'de parçalanır; A3'te ayrı kanallar); (3) maliyet profili farklıdır ve işçi iş parçacığına taşınması sonraki dilimdir (05 §2.4.1). Ortak olan her şey `sim/sensor`'dan kullanılır: A5 Ek D akışları (`sensor::Akis`), arıza türleri ve arm/disarm sözleşmesi (`ariza.hpp`), ölçüm başlığı (`OlcumBasligi`), `KurulumSonucu`, `AdimSonucu`. Kullanım düzeni sensör kümesininkiyle aynıdır (`adim` her fizik adımında, `bosalt(t_n)`).

## Model (sade kademe)

- **Işın demeti:** ayrılabilir sinc deseni `B = sinc(θ/θ0) sinc(φ/φ0)`, tek yönlü −3 dB genişlikleri Ping360 2° × 25°, Ping1D 25° × 25° (05 §2.4.2 [T]); koni ana lob. Açı uzayında katmanlı titreşimli `nh × nv` ızgarası, `dΩ = Δθ Δφ cos φ`; titreşim `sensor/<ad>/sonar_isin` akışından (`n` = ping sayacı, `c2` = ışın numarası, 24 bit; 05 §2.6). Ping başına 5 000 ışın (A5-K78).
- **Yol:** yalnız doğrudan yol. Işın ağırlığı `w = B⁴ σ_bs dΩ 10^(−2αr/10) / (r² cos θ)`, `σ_bs = μ cos²θ` (`lambert_cos2`) ya da `μ cos θ` (`cos1`), `cos θ ≥ 0,05` (05 §2.4.2).
- **Saçıcı kuralı (iskelet §8):** yüzey gövdeye sabit, kenarı 1 cm hücrelere bölünür (`Sahne::kesis` hücre indisini verir); hücreye düşen ışınların enerjileri toplanır, gecikme enerji ağırlıklı ortalamadır; sade kademede hücreler eşevresiz (enerji) toplanır. Işın sayısı iki katına çıkınca enerji büyümez (`sim.sonar.enerji_isin_sayisi`).
- **Biriktirme ve çekirdek:** ince ızgara `T_s/4`, doğrusal kesirli gecikme; darbe ⊗ alıcı süzgeci = üçgen (yarı genişlik darbe süresi, sıfır fazlı [T]); sade kademede çekirdeğin karesi; kutuya indirgeme (MP7 §3 md. 4). İnce dizi çekirdek desteği kadar iki yönde genişletilir; pencerenin hemen dışındaki ekonun taşan kısmı pencereye düşer, pencere evrişimden sonra kırpılır (sol #5).
- **Havadaki dönüştürücü (05 §4; sol #1):** dönüştürücü su yüzeyinin altında değilse (NED `z ≤ Sahne::su_yuzeyi_z`; sade kademede yüzey z = 0) ışın izlenmez: Ping360 yalnız gürültü tabanı, Ping1D güven 0 ve `VALID` = 0. Tam sınır (z = 0) havada sayılır. `SonarSayaclari::havada` sayar.
- **Benek ve gürültü:** kutu başına ortalaması 1 olan üstel çarpan (05 §2.4.3; anahtar `(gerçekleşim = tohum, ping, kutu)`, akış `sensor/<ad>/sonar_hucre`); gürültü tabanı `gurultu_tabani · Exp(1)` ve ilk 1 m'de `yakin_alan_genligi · Exp(1)` (akış `sensor/<ad>/olcum`).
- **Alıcı zinciri (Ping360):** `L = 10 log Ĩ + tvg_a log r + 2αr + G(gain)`; `u8 = clamp(round((L − L_min) · 255 / (L_maks − L_min)))`; 255'i aşan kutu varsa `DOYMUS` bayrağı.
- **Ping1D algılama [S]:** TVG'li profil 5 kutuluk ortalamayla yumuşatılır; tepe SNR'si ≥ 10 dB ise yumuşatılmış tepenin −3 dB'sini aşan ilk kutunun merkezi mesafedir; güven SNR 10 → 40 dB arası 0 → 100. Eko yoksa `VALID` = 0, güven 0, `t_meas = t_tx`. Otomatik menzil: pencere son mesafenin `oto_menzil_carpani` katı (en az 0,5 m; kalan menzil 0,5 m'den kısaysa kalan menzil), eko yoksa iki katı; pencere 100 m'yi aşmaz.
- **Ses hızı:** sahne boyunca tek değer, yüzeyde değerlendirilir (05 §2.4.1: kırılma ihmal [T]). Formülün geçerlilik alanı dışındaki ortam reddedilmez; `SesHizi::dislama` kurulur ve `kur` "doğrulanmamış dışdeğerleme" uyarısı döndürür (sonar ve sensör kümesi; sol #8). Alanlar: Mackenzie 2–30 °C, 25–40 ‰, 0–8000 m; UNESCO 0–40 °C, 0–40 ‰, 0–1000 bar. Ping1D mesafeyi bu ses hızıyla verir (cihazın ses hızı ayarı A5'te yok; DVL `c_ayar` gibi ideal değer).

### Model sabitleri (A5 §8 md. 4: model sabitler, sürümüyle A6'ya yazılır; `model_surumu` = 1)

Hepsi tahmindir [T]/[K]; ölçüm değildir.

| Sabit | Değer | Not |
|---|---|---|
| Ping360 `L_min`, `L_maks` | −95, −15 dB | Havuz duvarı ≈ 200, taban 10–90 (u8) |
| Ping360 kazanç ofseti | gain 0/1/2 → −6/0/+6 dB | Cihaz eğrisi bilinmiyor |
| Ping360 iletim baytı | 24 + n | ping-protocol `device_data` (başlık 8 + alan 14 + sağlama 2); doğrulanmadı |
| Ping360 varsayılan darbe | 4 · T_s (µs'ye yuvarlanır, 1–1000 µs'ye kırpılır) | MP7 §3 md. 4; açık değer 1–1000 µs (ping-protocol Ping360 `transducer`; sol #7; kırpma W4-bagla-sonar sol #2) |
| Yakın alan bandı | 1,0 m | 05 §2.4.4 md. 2 (0,75–1 m) |
| Ping1D gürültü tabanı | Ĩ_n = 10⁻⁹ | |
| Ping1D u8 | −95, −25 dB (TVG 20 log r) | Havuz tabanı tepesi ≈ 200 (benek tepeleri 255) |
| Ping1D darbe | 1 kutu | |
| Su yüzeyi malzemesi | μ = 10⁻⁴, `lambert_cos2`, R_s = −1 | A7'de su yüzeyi malzemesi yok |
| Hücre kenarı | 0,01 m | A5 `hucre_kenari` tam kademe varsayılanı; sade kademede A5'te anahtar yok |

## Zaman (05 §2.2; iskelet §3.1; A1-K53, K54)

- Gönderim `t_tx` bir adım sınırıdır; geometri o adımın durumu ve sahne pozlarıyla hesaplanır (dur-ve-atla).
- Kayıt fiziksel bitişin (`t_tx + T_dinleme + T_işlem + T_iletim`) üst adım sınırında üretilir; `t_hazir` = o sınır, `t_teslim = max(fiziksel bitiş, t_hazir)` (W4-K9).
- **Gönderim anları (sol #6):** cihazın ideal gönderim anları birikimsiz hesaplanır (`T_{k+1} = T_k + T_ping · (1 + saat_kaymasi_ppm · 10⁻⁶)`) ve en yakın adım sınırına bağlanır (yarıda yukarı; sensör kümesinin kuralı). Gönderim önceki kaydın üretiminden önce olamaz; geciken gönderimde ideal an o sınıra yeniden demirlenir. Kayma cihaz sürelerinin hepsine uygulanır; kutu zaman ekseni nominaldir.
- Ping360: `t_meas = t_tx`; `T_dinleme = n · sp · 25 ns`; `T_ping = T_dinleme + T_işlem + T_iletim + T_delay + T_motor`, `T_motor = t_m0 + |Δaçı| · t_grad` (Δ = 0 ise 0); Δ son gönderimin açısından sonraki açıya (yeniden yapılandırmada yeni başlangıca; sol #4). Tam turda açı sarar; sektörde uca varınca orada durur ve yön değiştirir [T].
- Ping1D: `t_meas = t_tx + tx_offset_ns` (yansıma anı), `T_dinleme = 2 (scan_start + scan_length) / c`; ping aralığı `max(ping_araligi_ns, T_dinleme + T_işlem)`.

## Cihaz yapılandırması (A5'te ve A1'de yok)

A5-K48 Ping360 menzilini ve örnek sayısını "kartın yapılandırması" sayar; A1 (AB-024 satırı) yapılandırmanın A5'te olduğunu yazar ve yapılandırma komutu taşımaz. İki sözleşmede de yolu olmadığı için bu dilimde yapılandırma kurulumun alanıdır (`SonarAyari::yapilandirma`) ve `SonarKumesi::ping360_yapilandir` / `ping1d_yapilandir` ile değişir (05 §2.4.5 komut tablosu: süren ping tamamlanır, en yeni bekleyen geçerli olur, aralık dışı reddedilir). Yeni frekansta soğurma yeniden hesaplanır; A5'ten açık `sogurma` verilmişse o korunur (sol #3). Not: ping-protocol `auto_transmit` `num_steps` için 1–10, `delay` için 0–100 ms verir; bu dilim tek ping kipini de kapsayan soyut yapılandırmada `adim_grad` 1–200'ü kabul eder. Varsayılan Ping360 yapılandırması 05 §2.4.5'in 50 m'sidir (1 200 örnek, `sp` = 2 222, 1 gradyan adım).

## Arızalar

Sensör kümesinin zinciriyle aynı sıra, anlam ve RNG yerleri (A5 Tablo 3.10-A, Ek D.4–D.5): `donma`, `donma_zaman_damgasi`, `yanlis_gecerlilik`, `kendini_bildiren`, `kayip`, `gec_teslim`; zaman desenleri `surekli`, `bernoulli`, `gilbert_elliott`. Reddedilenler: `gurultu_artisi` (A5 Tablo 3.10-A ve K65 sonarda tanımlamaz); `ofset`, `olcek`, `suruklenme_*`, `sicrama` (sonar kayıtlarının kanal numaralandırması tanımlı değil); durumlu `motor_takilmasi`, `guc_cevrimi` (yer tutucu).

## Ses hızı ve soğurma kaynakları

- UNESCO 1983 katsayıları (Fofonoff ve Millard 1983, UNESCO Tech. Pap. Mar. Sci. 44) MBARI `SW_svel.txt` ile karşılaştırıldı; denetim değeri 1731,995 m/s (S = 40, T68 = 40 °C, P = 1000 bar; R `marelac::sw_svel` belgesindeki örnek). Wong–Zhu (1995) ITS-90 katsayıları bu işte doğrulanamadı (NPL sayfası açılamadı); bunun yerine T68 = 1,00024 · T90 dönüşümüyle UNESCO 1983 katsayıları kullanıldı. Wong ve Zhu'nun özetine göre iki yolun farkı ≤ 0,024 m/s'dir.
- Mackenzie (1981) katsayıları MBARI `Sndspd.txt` ile karşılaştırıldı; denetim değerleri 1718,774 m/s (MBARI; S = 40, T = 40 °C, D = 10 000 m) ve 1550,744 m/s (T = 25 °C, S = 35, D = 1000 m; makalenin denetim değeri olarak bilinir, bu işte yalnız aritmetikle doğrulandı).
- Soğurma 05 §2.4.2'nin Ainslie–McColm yazımıdır; yayımlanmış bağımsız bir denetim değeri bulunamadı (R `sonar::AbsorptionAlphaAinslieMcColm` örneği f² yerine √f kullandığı için denetim olamaz). Test 05'in kendi aritmetiğini (750 kHz 0,1314 dB/m; 115 kHz 0,00309 dB/m) ve yapısal özellikleri sınar.

## Yakınsama (MP7 ölçütü)

`sim.sonar.yakinsama_mp7` MP7'nin dondurulmuş ölçütünü (M = 32, 8 açı, δ_E, δ_V, δ_C, bootstrap %95 üst ucu ≤ 0,05, iki adım) MP7 orta sahnesinin çözümsel karşılığında uygular. MP7 prototipi sade kademede satırı 600 örneğe indiriyordu (05 §2.4.7); ölçüt bu yapılandırmada (7 m, n = 600, sp = 622) 5 000 ışında sağlanır. A5-K78'in istediği 1 200 örnekte (sp = 311) aynı sahnede 5 000 ve 10 000 ışında sağlanmaz (`ida_sonar_test yakinsama_mp7 tani`). Bu, A5-K78'in "MP7'de ölçülen yapılandırma" gerekçesiyle çelişir; mimara bildirildi.

## Bağlama (W4-bagla-sonar)

`ida_sim --sonar` kümeyi senaryodan kurar (`senaryo::sonar_kur`; `sim/sunucu/BENIOKU.md` "Sonar"). W4-K18'in ara durumu sürer: model sözleşmeye uyar ve Ping360 satırı varsayılan olarak 1 200 örnektir (A5-K78); ölçülen yapılandırma (600 örnek) sözleşme değişene dek `--ping360-ornek 600` ile seçilir (menzil korunur, örnek periyodu iki katına çıkar).

Bağlamanın sol incelemesinden (W4-bagla-sonar sol #1, #2, #5) üç ekleme:

- **Sabit bellek (W4-K27 (5)).** İşçinin çalışma tamponları, teslim kuyruğu ve profil tamponlarının havuzu `kur`da ayrılır. Tanı açıksa tanı dizileri de önceden ayrılır. Arıza zincirinin son kayıt ve donma kopyaları kurulumda veya `arm` çağrısında hazırlanır. Gilbert–Elliott deseni sonar başına artan ham ölçüm zamanlarında değerlendirilir ve yalnız sıradaki geçiş anını ve sayacını tutar. `ida_sim` önceden ayrılmış çıktı dizisiyle `geri_al` + `adim` + `bosalt(t, cikti, azami)` kullanır. Havuz sonar başına 34 kayıtlıdır (en çok 16 kayıt kuyrukta, en çok 16'sı çağıranın elinde; `geri_al` çağıran kullanıcıda hiç tükenmez). Kurala uymayan çağıranda havuz tükenirse `tampon_yetersiz` artar: SIL ve HIL bariyerde kayıt DÜŞMEZ, tampon ayrılır (belirlenimcilik; işçisiz eski akışla aynı), HIL 1x'te dünya iş parçacığı ayırma yapmasın diye kayıt düşürülür. `siradaki` ve sınırsız `bosalt` kayıtları çağırana kopyalar ve bellek ayırabilir.
- **Ping360 otomatik darbe:** `ping360_darbe_us` 4 · T_s'yi 1–1000 µs'ye kırpar (örnek periyodu 10 000'i aşınca, ör. `--ping360-ornek 200` ile `sp` = 13 332, darbe 1 333 µs yerine 1 000 µs); açık aralık dışı değer `kur`da reddedilir (değişmedi).
- **Ping1D en kısa aralığı:** `ping1d_en_kisa_aralik_ns` sunucunun A1 `A_sensör` ön denetimine girdi verir.

## Ağlı sahne (W4-sonar-sahne)

`AgSahnesi` `Sahne` arayüzünü A7 üçgen ağlarıyla uygular; `ida_sim`'in sahnesi budur (`senaryo::sonar_kur`; `sim/senaryo/BENIOKU.md`). Su yüzeyi z = 0 sonsuz düzlemidir; ağlı her gövdenin (statik sahne varlığı, hedefler) sınır kutusu ağacı gövde çerçevesinde `govde_ekle`'de bir kez kurulur (yüzey alanı sezgisiyle bölme, 24 düzeyden sonra ortanca bölme; sıralama anahtarı (ağırlık merkezi, sıra) tam sıradır, yapı belirlenimcidir). Gezinmede çocuklar bölme ekseninde ışın yönüne göre sıralanır; bulunan isabetten öteki kutular atlanır. Hareketli gövdede ağaç yeniden kurulmaz: ışın `t_ns` anındaki gövde çerçevesine çevrilir. Hareket A5 §3.10'un belirlenimci türleridir (`sabit`, `sabit_hiz`: konum + v t, `sinus`: konum + A sin(2π t / P + φ); evre tamsayı kalanla); `govde_pozu_kur` dışarıdan sürmeye açıktır.

- **Kesişim:** Möller–Trumbore (iki yüzlü; barisentrik pay 10⁻⁹, ortak kenarda sızıntı yok), yığıt sabit boyutlu (64); `kesis` bellek ayırmaz ve durum değiştirmez (W4-K27 (5); `tests/butunleme` `sonar_ayirma` ağlı havuzla 0 bekler).
- **Maliyet (ölçüm, bu Mac, release, tek iş parçacığı; ayrı bir kıyas programıyla):** havuz (60 üçgen) içinden ışın başına ≈ 77 ns (çözümsel havuz kutusu ≈ 31 ns). Ping başına 5 000 ışın ≈ 0,4 ms. Tahmin değil ölçümdür, ama yalnız kesişim çağrısınındır; sonar adımının bütünü `tests/butunleme` `sonar_hil_olcum`'da ölçülür.
- **Eşitlik:** aynı uzaklıkta küçük sıralı üçgen; gövdeler arasında önce eklenen (su yüzeyi önce). Sonuç ağacın yapısından bağımsızdır.
- **Saçıcı hücreleri (iskelet §8):** üçgenler gövdede eş düzlemli kümelere ayrılır (normal 10⁻⁶, düzlem uzaklığı 0,1 mm nicemlemesi); `Vurus::yuzey` küme numarası, hücre indisi kümenin sabit iki düzlem eksenindeki gövde koordinatlarından (iki üçgene bölünmüş duvar tek ızgara). Su yüzeyinde NED (x, y).
- **Kalite kademesi (K16, Ö11):** ağ çözünürlüğü kısılmaz (sahne kademeden bağımsız); kısılabilen ışın sayısıdır (sade kademede A5-K78'in 5 000'i; tam kademe bu dilimde yürütülmez).
- **Sınama:** `ag_kaba_kuvvet` (ağaç = bütün üçgenlerin taranması), `ag_esitlik`, `ag_hareket`, `ag_hucre`, `ag_cozumsel` (aynı havuz çözümsel kutu ve ağ olarak: Ping360 duvar tepeleri ve Ping1D mesafesi aynı kutuda).

## İşçi (W5-sonar-isci-2)

Ping1D ve Ping360 ışın izleme ve alıcı hesaplarını `SonarKumesi` içindeki tek işçi gönderim sırasıyla yürütür.

- **İş paketi.** Dünya iş parçacığı `t_tx` sınırında dönüştürücünün NED konumunu ve kafa → NED matrisini, sahne başvurusunu ve zamanını, ışın desenini, ses hızını, soğurmayı, alıcı ayarını, ping sayacını ve üç Philox akış anahtarını kopyalar. Sahne işçi durana kadar sabit tutulur. Hareketli gövde dönüşümleri sahnenin `t_tx` anındaki değerleridir. Dünya dönüştürücünün havada olup olmadığını belirler ve `ping`, `isin`, `havada` sayaçlarını gönderimde işler. Koşu kapanırken henüz toplanmamış işler bu sayaçlara dahildir.
- **Toplama ve teslim.** `bitis`, gönderim zamanı ve saat kayması uygulanmış ping süresinin toplamıdır. Ping1D süresi dinleme ile işlem süresinin toplamından, Ping360 süresi dinleme, işlem ve iletim sürelerinin toplamından hesaplanır. Dünya sonucu `t_hazir = max(ust_sinir(bitis, h), t_tx + h)` sınırında toplar ve `t_teslim = max(bitis, t_hazir)` ile arıza zincirine verir. Teslim kuyruğu aynı adımdaki kayıtları `t_teslim`, `sensor_id`, `inst`, `seq` sırasıyla tutar.
- **Ping1D otomatik menzili.** Sonuç teslim sınırında ve arıza zincirinden önce uygulanır. Aynı sınırda yeni ping varsa güncellenmiş pencereyi kullanır. Bekleyen bir cihaz yapılandırması sonraki pingde önceliklidir. Geç kalan veya kuyruğa alınamayan bir iş pencereyi değiştirmez.
- **Bekleme.** SIL ve HIL bariyerde dünya, o sınırda teslimi gereken her işin atomik yuva durumunu bekler. Atomik beklemenin bulunmadığı standart kitaplıklarda kısa uyku ile yeniden yoklar. HIL 1x'te dünya bir kez hazır durumunu okur. Hazır olmayan satır düşer, `sonar_gec` artar ve işçi tamamlayınca yuva sonraki bir adımda geri kazanılır.
- **Kapasite ve sahiplik.** Her türde en çok dört etkin örnek ve sonar başına dört iş yuvası vardır. En çok 32 yuva ve 32 girişli SPSC halka kullanılır. Yuva yoksa `isci_kuyruk_dolu` artar. Dünya hazırladığı paketi halka üzerinden yayınlar. İşçi sonucun hazır olduğunu atomik durumla bildirir. Dünya yük ve tanı tamponlarını havuzdan aldığı tamponlarla takas eder. Bu yol dünya tarafında mutex veya bellek ayırma kullanmaz.
- **Ölçüm.** `--gunluk 2` işçi süre satırındaki tamamlanan iş sayısı ve onun süreleri Ping360 ölçümünü sürdürür. Geç ve dolu sayaçları iki türü kapsar. Dünya sonar adımı ölçümüne SIL ve HIL bariyerdeki bekleme de dahildir. Bariyerde dünya iş parçacığının işçiyi gerçekten beklediği süre ayrıca ölçülür (`SonarSayaclari::bariyer_bekleme`, `bariyer_bekleme_ns`, `bariyer_bekleme_en_uzun_ns`, son `adim` çağrısı için `adim_bekleme_ns`; hazır sonuçta saat okunmaz). `ida_sim --gunluk 2` bununla "dünyanın kendi işi (bekleme hariç)" satırını yazar; dünya adımı ölçümündeki bekleme payı böylece ayrılır.
- **Yaşam döngüsü.** İşçi etkin sonar varsa `kur` sonunda başlar. Küme yıkılırken ve yeniden kurulurken atomik durdurma bayrağıyla uyandırılır ve sahne bırakılmadan önce `join` edilir. `isci_yapay_gecikme_us` deneme koşularında her iki türün işini geciktirir.
- **Sınama (`test/test_isci.cpp`, yazan Claude Sonnet).** W5-sonar-isci: `isci_gecikme_bagimsiz`, `isci_bariyer_hil`, `isci_yasam_dongusu`, `isci_ariza_tutarli`. W5-sonar-isci-2 (Ping1D): `isci_p1d_gecikme_bagimsiz` (işçi hızından bağımsızlık, Ping1D çıktısının Ping360 işlerinden bağımsızlığı, otomatik menzil ve havada kolu, ping anı sayaçları), `isci_p1d_bariyer_hil` (Ping1D bariyer beklemesi, aynı sınırda biten iki tür, HIL 1x'te beklememe, geç/dolu sayaçları, otomatik menzilin geç satırda pencereyi değiştirmemesi), `isci_havuz_siniri` (havuz sınırı: uyan kullanıcıda tükenmez; uymayanda SIL'de kayıt düşmez, HIL 1x'te düşer), `isci_p1d_yasam_ariza` (yıkım, yeniden kurulum, duraklatma, kur/yık turları, Ping1D arıza türleri, arm/disarm, HIL 1x + arıza).
