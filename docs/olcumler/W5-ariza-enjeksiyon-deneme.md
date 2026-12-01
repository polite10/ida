# W5-ariza-enjeksiyon — gerçek `ida_sim` ile, A3 açıkken uçtan uca elle deneme (Mac, SIL)

| | |
|---|---|
| Görev | Mimar oturumunun verdiği doğrulama işi (arıza enjeksiyonunun gerçek `ida_sim` ile A3 açıkken denenmesi); bağlı belgeler: `docs/gorevler/W5-ariza-enjeksiyon.md`, `docs/gorevler/inceleme/W5-ariza-enjeksiyon-rapor.md`, `docs/sozlesmeler/A3-web.md` (A3-K54, K57, K69, K81–K88) |
| Dal / taban | `claude/fable-improvements-review-124bc4`, taban `e09407f` (arıza enjeksiyonu commit `740c516` içinde); `scenarios/` altındaki üç commit edilmemiş değişikliğe dokunulmadı |
| Uygulayan | `ida-hafif-uygulayici` (Sonnet) |
| Makine | Apple M3 Pro, macOS 27.2.1, `host-release` derlemesi; makine boş değildi (yük ortalaması ≈ 1,7). Kart kullanılmadı; yalnız kartsız SIL; 3B/Godot, tarayıcı ve `--a2-port` yok |
| Niteliği | **Elle yapılan bir denemedir, kabul testi değildir.** Test yazılmadı, `ctest`/`npm test` koşturulmadı (K35). Kaynak kod değiştirilmedi. Aşağıdaki sayılar "ölçüm, SIL, bu Mac"; tek koşudan gelir, tekrarlı ölçüm ya da dağılım yoktur |

## 1. Yöntem

- İkili: `build/host-release/sim/sunucu/ida_sim` bu daldan derlenmişti; kopyası alınarak kullanıldı. Kopya iş sonunda silindi; bütün süreçler SIGINT ile kapatıldı, öksüz süreç yok.
- A3 erişimi: sim `--a3-port 0 --a3-kok web/dist --a3-bekle --a3-surekli` ile açıldı; adres ve jeton standart çıktıdan okundu (bu belgede jeton yok). İstekler `Authorization: Bearer`, `Ida-Istemci` ve `istek_kimligi` ile REST'ten (`curl` benzeri küçük bir yardımcıyla; sürücü betikleri depoya girmedi) gönderildi. İstek gövdeleri `web/src/a3/ariza-istek.ts` ve panelin (`web/src/paneller/ariza.ts`) kurduğu biçimdedir.
- **Görev metninden bir sapma (zorunluluk):** `scenarios/gorev-havuz-3b.toml` `sil_azami_hiz = true` taşıyor; hiz çarpanı olmadan koşu 240 s'yi duvarda ≈ 3 s'de bitiriyor (taban koşu, aşağıda). `baslat`'tan sonra REST `hiz` ile yetişmek yarışa kalıyordu, bu yüzden denemeler `--sil-hiz 1` (ya da 2/20) ile açıldı (komut satırı hızı senaryo hızından önceliklidir) ve sonra REST `hiz` ile 1 ↔ 20 arasında değiştirildi. `hiz` ucu da bu sayede denenmiş oldu. Hızın CSV'ye etkisi yoktur (kilitli adım; taban koşu ile B koşusunun CSV'si bayt bayt aynı).
- Zamanlama: istekler sim zamanına göre (`GET /durum` `sim_t_ns` yoklanarak) verildi. Fizik adımı 1,25 ms'dir (800 adım/s); `uygulama_adimi / 800` = sim saniyesi.
- Koşular (hepsi aynı senaryo, tohum 1, `--csv`):

| Koşu | Ne yapıldı | Hız |
|---|---|---|
| A (taban) | arıza isteği yok, yalnız `baslat` | azami |
| B | yalnız reddedilmesi gereken ≈ 60 istek (madde 1, 6, 7, 8 ve A3-K82 denemeleri); hiçbiri kabul edilmedi | 1x |
| C | A5 "çözümlenmiş" tam alanlı gövdelerle: sensör (`gec_teslim`), aktüatör, ileri tarihli, bittikten sonra istekler | 1x, 140 s'den sonra 8x |
| D | sensör türü taraması (12 istek), duraklatılmışken enjeksiyon, 2 s gecikmeli sensör arızası, güç arızası, aynı gövdeli yineleme, `--kayit-dizini` | 20x, pencerelerde 1x |
| E | yalnız tek aktüatör arızası (taban çizgisiyle temiz çiftli karşılaştırma için) | 20x, pencerede 1x |
| F | senaryo dosyası yerine **yerleşik `z1`**: panelin gönderdiği gövdeyle `baro0` ofset | 2x |

## 2. Sonuç tablosu (görevdeki 10 madde)

| # | Beklenen | Gözlenen | Geçti mi |
|---|---|---|---|
| 1 | Katalog: tür ve hedefler; emniyet/silahlandırma/atış/fırlatıcı hedefi yok | `GET /arizalar/katalog` → 200 `kabul`, 16 tür: 6 sayısal sensör türü (`ofset`, `olcek`, `suruklenme_dogrusal`, `suruklenme_ustel`, `gurultu_artisi`, `sicrama`; hedef `baro0, batarya0, dvl0, gnss0, imu0, mag0`), 6 genel sensör türü (`donma`, `donma_zaman_damgasi`, `yanlis_gecerlilik`, `kendini_bildiren`, `kayip`, `gec_teslim`; aynı hedefler + `sizinti0`), aktüatör `itki_carpani` ve `esc_sinyal_kaybi` (hedef `t1`…`t8`, `tumu`), güç `ic_direnc_artisi` ve `bara_kopmasi` (hedefsiz). Katalog metninde `acil_durdurma`, `silahlan*`, `atis`, `firlatici*`, `fis`, `pim`, `emniyet`, `f1`, `f2` geçmiyor; `firlatici_io0` hedef listesinde yok. Sonar hedefleri yok (`--sonar` verilmedi). `yuklendi` ve `kosuyor` durumlarında aynı. Katalogdaki parametre şemasında **birim yazmıyor** (bkz. K2) | Geçti |
| 2 | `baro0` `ofset` (+0,5 m karşılığı), `hemen`: 202 + `E1`; `komut_sonucu` uygulandi; etkinde görünür; CSV'de kestirim–gerçek derinlik farkı açılır | **Senaryo dosyasında (`gorev-havuz-3b.toml`) kabul edilmiyor**: bütün biçimler 422 (aşağıda K1). **Yerleşik `z1`'de** panel biçimindeki gövde (`ofset` 4900 Pa) 202 + `E1`, `komut_sonucu` uygulandi (adım 16 397 = 20,496 s), etkinde görünüyor, fark açılıyor (sayılar 3. bölümde). Dosya senaryosunda yalnız `gec_teslim` (kabul edilen tek sensör türü) enjekte edilebildi: 202 + `E1`, etkisi CSV'de görüldü, ama bu istenen `ofset` değildir | **Kaldı** (dosya senaryosunda); yerleşik senaryoda geçti. **Düzeltme sonrası geçti: bkz. 7** |
| 3 | `POST /arizalar/E1/kaldir`: 202; etkinden düşer; CSV'de fark kapanır | `z1`: `kaldir` 202, 1 s sonra etkin boş, `ariza_degisti` `kaldirildi` adım 32 157 (40,196 s); fark ≈ 2,2 s sonra (42,37 s) kapandı. Dosya senaryosunda `gec_teslim` `E1` için de aynı (kaldir 202, etkin boş, ikinci `kaldir` 404). Duraklatılmışken de kaldırma çalıştı (D) | Geçti |
| 4 | Tek iticiye `itki_carpani` 0,3, sonra kaldır; etkisi CSV'de | `t5` 0,3: 202 + `E`, etkin, `kaldir` 202. Etki CSV'de net (3. bölüm, E koşusu): kart `t5` kanalını 1526 µs'ye sabitleyip diğerlerini kaydırıyor, yalpa ortalaması düşüyor; arıza anından önceki 99,115 s'ye kadar CSV taban çizgisiyle bayt bayt aynı | Geçti |
| 5 | İleri tarihli `sim_zamani`: 202; o ana kadar etkin listede yok, sonra var | C: `t6` 0,5, `sim_zamani` = 124 s, süre 4 s: 202 + `E3`; 118,2 ve 122,1 s'de etkin boş; 125,1 s'de var (`baslangic_adimi` 99 200 = 124,000 s, `bitis_adimi` 102 400 = 128,000 s); 131 s'de boş. Olaylar tam planlı adımda: `uygulandi` 99 200, `bitti` 102 400; `komut_sonucu` da başlangıç adımında geldi (kabulde değil). Aynı davranış D'de 200 s'de | Geçti (K4 notu) |
| 6 | Reddedilenler 422; arıza uygulanmaz | 38 istek (B): 33'ü 422, 5'i (bozuk JSON/gövde biçimi) **400 `gecersiz_istek`**; hiçbiri uygulanmadı; B koşusunun CSV'si taban koşuyla bayt bayt aynı (SHA-1 `cfe09db9…`). Ayrıntı 2.1. Bozuk JSON'da 400, sözleşmeye (A3 §3.9: `gecersiz_istek` 400, JSON çözülemedi) uygundur; görev metnindeki "422" beklentisi sözleşmeyle örtüşmüyor | Geçti (400 notuyla) |
| 7 | Yanlış `beklenen_run_id` 409; `bitti` sonrası 409 | Biçimce geçerli ama yanlış kimlik: 409 `beklenen_durum_uyusmuyor` (`ayrinti`: güncel run_id, durum, `durum_rev`); aynısı `kaldir` için de. `null` (kosuyor iken): 409 `canli_calistirma_yok`. Biçimce bozuk kimlik: 400 `gecersiz_istek`. `bitti` sonrası `POST /arizalar` (doğru kimlikle ve `null` ile) ve `kaldir`: 409 `canli_calistirma_yok`; `GET /arizalar/etkin` 200 boş. `yuklendi` iken de 409 `canli_calistirma_yok` | Geçti |
| 8 | Etkin olmayan kimliği kaldırma: 404 | `E99`, henüz verilmemiş `E1`, kaldırılmış `E1` (ikinci `kaldir`), `Acil_Durdurma`: hepsi 404 `bulunamadi` ("etkin arıza bulunamadı (A3-K87)"); `..%2Fcalistirma%2Fdurdur/kaldir`: 404 "uç yok" | Geçti |
| 9 | Koşu sonu özet satırı | Aşağıda 4. bölüm; C, D, E koşularında (arızalı) da `görev tamamlandi`, kaçırılan parti 0, `çalıştırma geçersiz 0x0` | Geçti |
| 10 | Emniyet durumu arıza istekleriyle değişmez | `armed`, `estop`, `fc_state`, `sim_izin`, `is_safe`, `fs_level` tüm koşularda taban çizgisiyle aynı (yalnız senaryonun kendi ARM 10 s / DISARM 230 s geçişleri). B: CSV'nin tamamı bayt bayt aynı. E: izlenen sekiz güvenlik sütununun hepsi aynı. C ve D'de yalnız `fc_inhibit` bit 0x4 (`IDA_FCI_EST`, kestirim düzeyi OK değil) ve `est_level` 1→2 geçici olarak değişti (3. bölüm) — sensör arızasına kartın kestirim tepkisi, kısıtlayan yönde | Geçti |

### 2.1 Madde 6 ayrıntısı (B koşusu, her istek ayrı; arıza uygulanmadı)

| Grup | İstek | Yanıt |
|---|---|---|
| a1–a7 | `acil_durdurma` hedefi: `sensor/donma`; `Acil_Durdurma`; ` acil_durdurma` (başta boşluk); `acil_durdurma ` (sonda boşluk); `ACIL_DURDURMA` (`kayip`); `aktuator/itki_carpani`; `acil_durdurma\n` | 7 × 422 `gecersiz_deger` "emniyet girdisi, silahlandırma, atış izni ya da fırlatıcı hedefi elle arıza enjeksiyonunda yasaktır" |
| b1–b5 | `firlatici_io0` (`scenarios/ida0.toml` içindeki `firlatici_geri_okuma` sensörü) ile `donma`; `Firlatici_IO0` (`kayip`); ` firlatici_io0` (`yanlis_gecerlilik`); `firlatici_io0 ` (`kendini_bildiren`); `aktuator` hedef `f1` | 5 × 422 `gecersiz_deger` (aynı ileti) |
| c1–c5 | `baglanti/kesinti`; `Baglanti`; ` baglanti`; `protokol/dusurme`; `sistem/kart_sifirlama` | c1, c2, c4, c5: 422 `gecersiz_deger` "bu sınıf henüz uygulanmadı"; c3 (başta boşluk): 422 `senaryo_gecersiz` (A5 sınıf listesinde yok). Hiçbiri kabul edilmedi |
| d1–d3 | koşullu başlangıç: `baslangic.tur = kosul`; üst düzey `kosul` alanı; `baslangic = "kosul"` | 3 × 422 `gecersiz_deger` "koşullu başlangıç elle arıza enjeksiyonunda kabul edilmez (A3-K83)" |
| e1–e3 | geçmiş `sim_zamani` (1 s); şu anki sim zamanına eşit; üst düzey geçmiş `zaman_ns` | 3 × 422 `gecersiz_deger` "…gelecekteki bir zaman olmalıdır (A3-K83)" |
| f1–f4 | katalogda olmayan `ucan_tabak`; `motor_takilmasi`; `dvl_isin_kaybi`; `aktuator/tutukluk` | f1, f4: 422 `senaryo_gecersiz` (A5); f2, f3: 422 `gecersiz_deger` "durumlu sensör arıza türü bu sürümde desteklenmiyor" |
| g1–g5 | kesik JSON; JSON olmayan metin; boş gövde; `[]`; `tanim` dizgi | 5 × 400 `gecersiz_istek` |
| h1–h6 | bilinmeyen hedef `baro9`; `siddet` eksik; fazladan alan; `ofset` dizgi; `itki_carpani` 1,5; `kanal_maskesi` ≠ 4294967295 | 6 × 422 `senaryo_gecersiz`. **Dürüst not:** bu altı istekte A5 aşama-1 raporu K1'deki eksik anahtarları da saydığı için ayrıca hangi kuralın reddettiği tek başına ayrışmıyor (ilgili kural bulguları aynı raporda: fazladan alan A5-K06, `ofset` tipi A5-K09); K1 giderilince yeniden denenmeli |
| — | `sinif = emniyet_girdisi` / `gcs_komutu` | **Gönderilmedi** (görev kuralı: emniyet komutu gönderme). Koddan okunduğu kadarıyla bu sınıflar 422 `gecersiz_deger` ile reddedilir; doğrulanmadı |

Her 422 için `ariza_degisti` olayı (`islem: reddedildi`, `kaynak: elle`) üretildi (`GET /olaylar` ile görüldü: 33 olay; 400'ler olay üretmedi); `komut_sonucu` üretilmedi. Reddedilenlerden sonra `GET /arizalar/etkin` her seferinde `{"arizalar":[]}`.

Yardımcı denemeler: jetonsuz `GET /arizalar/etkin` → 403 `erisim_reddedildi` (+ `erisim_reddedildi` olayı); `yuklendi` durumunda `POST /arizalar` ve `kaldir` → 409 `canli_calistirma_yok` (A3-K82). Aynı `istek_kimligi` ve **aynı gövde** (D) → 202 `yineleme: true`, aynı `komut_no` 22 ve `fault_id` `E3`, sonraki yeni arıza `E4` (numara tüketilmedi, ikinci arıza oluşmadı). Aynı kimlik, farklı gövde (C) → 409 `kimlik_cakismasi` (doğru).

## 3. CSV'den sayılar (ölçüm, SIL, bu Mac)

Sütunlar: `derinlik_m` (gerçek), `derinlik_k_m` (kartın kestirimi). Taban koşu (A): 48 000 satır, 12 302 830 bayt, 5 ms'de bir satır.

### 3.1 Sensör ofseti — yerleşik `z1`, `baro0` `ofset` +4900 Pa (F koşusu; panel biçimli gövde)

Gövde: `{"sinif":"sensor","tur":"ofset","hedef":"baro0","siddet":{"ofset":4900.0},"sure_ns":0,"baslangic":"hemen"}`. Birim kanal birimidir (basınç için Pa; A5 Tablo 3.10-A `y ← y + ofset`); 4900 Pa ≈ 0,5 m (`ρg ≈ 9,85 kPa/m` bu koşuda ölçülen oran).

| Pencere | `derinlik_k − derinlik` (m) | Gerçek derinlik (m) |
|---|---|---|
| Önce (5–20,4 s) | ort −0,0021 (min −0,0073, max +0,0001) | ort 1,375 |
| Etkin (22–38 s) | **ort +0,4772 (max +0,5015); kararlı +0,4976…+0,4986** | 1,504 → 1,002 (kart yanlış kestirimi 1,5 m'de tutuyor, araç 0,5 m yukarı çıkıyor) |
| Kaldırıldıktan sonra | 41–42 s: +0,4985; 42,37 s'de \|fark\| < 0,02; 43 s: −0,0041 | araç 2,5 m'ye gidiyor (senaryosu) |

Zamanlama: arıza adımı 20,496 s; fark 22,65 s'de 0,05'i geçti (≈ 2,2 s; bu sürede `est_level` 2–3, kart basıncı kısa süre reddediyor); kaldırma adımı 40,196 s; fark 42,37 s'de kapandı (≈ 2,2 s). `fc_inhibit` bit 0x4 (`IDA_FCI_EST`): 20,8–24,7 s ve 40,6–44,4 s.

### 3.2 Sensör arızası, senaryo dosyası — `gec_teslim` (tek kabul edilen sensör türü)

- C koşusu, `baro0` `gec_teslim` 0,3 s, 57,221–70,106 s (kabul edilen `E1`). İlk farklı CSV satırı 57,41 s; öncesi taban çizgisiyle bayt bayt aynı. `derinlik_k − derinlik`: önce (45–57 s) ort −0,0025; etkin ort −0,0013 (aralık −0,0056…+0,0018): **kestirim–gerçek farkı açılmadı** (sabit derinlikte gecikme ofset üretmez). Asıl etki: gerçek derinlik 1,498 m → 0,983 m'ye sürekli kayıyor (taban çizgisine göre en büyük sapma 0,519 m; yaklaşık 0,04 m/s), kestirim gerçeği izliyor; kaldırınca 1,5 m'ye dönüyor. `est_level` 1→2 (57,45–72,45 s), `fc_inhibit` 0x201e2 → 0x201e6 (57,505–72,505 s).
- D koşusu, `baro0` `gec_teslim` 2 s, 64,106–84,101 s. İlk farklı satır 64,29 s. `derinlik_k − derinlik`: önce ort −0,0017; etkin ort −0,0055 (−0,0082…−0,0013); gerçek derinlik taban çizgisinden en çok 0,673 m sapıyor; görev geçişi `kip` 4'e 80,6 s yerine 87,9 s'de; `est_level` 2 (64,33–88,17 s), `fc_inhibit` +0x4 (64,405–88,205 s).
- Gerçek derinliğin hedeften sapması kartın kontrol/kestirim davranışıdır (bu işin ve bu rolün kapsamı dışında); mimara gözlem olarak yazıldı.

### 3.3 Aktüatör — `itki_carpani` (E koşusu, temiz çiftli karşılaştırma)

`t5` (kanal 4, dikey, ön sancak) 0,3, kabul 99,111 s (adım 79 289), `kaldir` 107,096 s (adım 85 677). 48 000 satırın 99,115 s'ye kadar olanı taban çizgisiyle bayt bayt aynı; ilk farklı satır 99,115 s (arıza adımından 4 ms sonra).

| Büyüklük (99,12–107,01 s) | Taban çizgisi | Arızalı koşu |
|---|---|---|
| `pwm_fiz4` ort (µs; arızalı itici) | 1511,55 | **1525,85** (kart kanalı 1526'da sabitliyor) |
| `pwm_fiz5` / `pwm_fiz6` ort | 1511,35 / 1511,55 | 1515,16 / 1515,34 |
| `pwm_fiz7` ort | 1511,32 | 1507,51 |
| `yalpa_rad` ort (min) | 0,00278 (0,00244) | 0,00231 (0,00081) |
| `bas_kic_rad` ort | −0,00127 | −0,00104 |
| `derinlik_m` en büyük \|Δ\| | — | 0,0007 m |

Etki küçük ama net: kart telafi ediyor; PWM örüntüsü ve yalpa değişiyor, derinlik neredeyse değişmiyor. `pwm_fiz*` fiziğin uyguladığı darbe genişliğidir; arıza kuvveti darbeden sonra çarptığı için kartın telafi ettiği `pwm_uret*`/`pwm_yur*` kayıyor. C'deki aynı arıza (100,091–108,141 s) ve ileri tarihli `t6` 0,5 (124–128 s) ile D'deki `t8` 0,5 (200–202 s) küçük etkiler verdi (taban çizgisine göre yalpa ortalaması −0,0004 … +0,0008 rad, `pwm_fiz4…7` ortalamaları birkaç µs ile 15 µs arası kayma). Bunlar daha önceki bir arıza tarafından bozulmuş koşularda olduğundan taban çizgisiyle çiftli sayı verilmedi.

### 3.4 Güç ve duraklatma (D)

- `ic_direnc_artisi` ×10 (hedefsiz), 3 s (113,686–116,686 s): 202 + `E4`, etkinde `hedef: batarya`; CSV'de en büyük sapma 0,0003 m (derinlik), 0,0003 rad (yalpa): ihmal edilebilir (model ideal kaynak, `r_kablo` 0,01 Ω).
- Duraklatılmış (29,94 s) `itki_carpani` enjeksiyonu 202 + `E1`, etkinde göründü; `kaldir` 202, etkin boşaldı; dört komutun (`duraklat`, ekle, kaldır, `sürdür`) hepsi adım 23 949'da uygulandı (sim zamanı ilerlemedi); CSV'ye etkisi yok (ilk fark 64,29 s'de, o da sonraki arıza).

### 3.5 Emniyet sütunları (madde 10 için)

| Koşu | `armed` | `estop` | `fc_state` | `sim_izin` | `fc_inhibit` | Not |
|---|---|---|---|---|---|---|
| A (taban) | 0→1 (10 s)→0 (230 s) | 0 | 0 | 0 | senaryonun kendi değişimleri | |
| B | aynı | aynı | aynı | aynı | aynı | CSV'nin tamamı A ile bayt bayt aynı (38 ret + durum retleri) |
| C | aynı | aynı | aynı | aynı | + bit 0x4: 57,505–72,505 s | `est_level` 2: 57,45–72,45 s |
| D | aynı | aynı | aynı | aynı | + bit 0x4: 64,405–88,205 s | `est_level` 2: 64,33–88,17 s |
| E | aynı | aynı | aynı | aynı | aynı | `est_level`, `fs_level`, `is_safe` de aynı |
| F (`z1`) | 0→1 (3 s)→0 (83,2 s) | 0 | 0 | 0 | bit 0x4: 20,8–24,7 ve 40,6–44,4 s | kendi taban koşusu yok; ARM/DISARM senaryonun |

Atış kontrol, silahlandırma, fiş, pim ya da acil durdurma isteği gönderilmedi; `emniyet/*` ve `yer_istasyonu/*` uçlarına hiç istek yapılmadı.

## 4. Kapanış özet satırları (aynen)

Hepsi koşu bittikten sonra SIGINT ile alındı; hepsinde `kaçırılan parti 0`, `çalıştırma geçersiz 0x0`, `görev tamamlandi`.

- C (kabul edilen 3 arıza + hız değişimi): `ida_sim:   olaylar: uygulandı 3, reddedildi 0, uygulanmadı 0; atama çelişkisi 0, gevşetme reddi 0; görev tamamlandi` — `ida_sim: kapanış: düzgün; kaçırılan parti 0, düşen kayıt (A3 halka 0, SIL tampon 0, Ping360 oturum 0), yinelenen yanıt reddi 0, yeniden bağlanma 0, sonar taşma (kuyruk 0, teslim 0, tampon 0), oturum 2, kapanış yazımı eksik 0, son hata: yok` — `ida_sim: tamam; parti 48122, kaçırılan 0, geç yanıt 0, yinelenen 0, alan/bağ reddi 0/0, oturum 2, kopma 0, hazırlık 1, çalıştırma geçersiz 0x0; karttan seq: sıra dışı 0, kayıp 0 (çalıştırma oturumunda 0/0)`.
- A, B, D, E aynı kalıp ve aynı sayılar (`parti 48122`). `olaylar: uygulandı 3` senaryonun kendi ARM/AUTO/DISARM olaylarıdır; elle arızalar bu sayıya girmiyor.
- "Çalıştırma geçersiz" bitleri hiçbir koşuda dolmadı: arıza, `hiz` ve duraklatma (SIL) çalıştırmayı geçersiz kılmadı.
- A3 hizmetinin sınırdaki en kötü çağrı süresi (özet satırı, ölçüm, duvar): A 12,0 µs; B 87,8 µs; C 359,4 µs; D 60,8 µs; E 25,9 µs; F 38,3 µs. Tek koşu, tekrar yok; C'deki değerin nedeni (ilk sensör arızası kurulumu olabilir) araştırılmadı.

## 5. Bulunan kusurlar

**K1 — Yüksek (düzeltildi: bkz. 7). Senaryo dosyasında 11 sensör arıza türü hiçbir biçimde enjekte edilemiyor; panelin sensör isteği her zaman 422.**
Etkilenen: `ofset`, `olcek`, `suruklenme_dogrusal`, `suruklenme_ustel`, `gurultu_artisi`, `sicrama`, `donma`, `donma_zaman_damgasi`, `yanlis_gecerlilik`, `kendini_bildiren`, `kayip` (katalog bunları listeliyor). Yalnız `gec_teslim` kabul ediliyor. Aktüatör ve güç etkilenmiyor.
Yeniden üretim (SIL, kart yok):
1. `ida_sim --senaryo scenarios/gorev-havuz-3b.toml --a3-port 0 --a3-kok web/dist --a3-bekle --a3-surekli --sil-hiz 1`; açılış adresindeki jetonla `POST /api/v1/calistirma/baslat` (`beklenen_run_id: null`, `beklenen_durum_rev` güncel).
2. `POST /api/v1/arizalar`, gövde `{"beklenen_run_id": <run_id>, "tanim": {"sinif":"sensor","tur":"ofset","hedef":"baro0","siddet":{"ofset":4900.0},"sure_ns":0,"baslangic":"hemen"}}` (panelin kurduğu biçim) → 422 `senaryo_gecersiz`, bulgular `olaylar[0].kanal_maskesi`, `.sira_boz`, `.zaman_deseni` "zorunlu anahtar eksik" (A5-K05).
3. Aynı gövdeye `"kanal_maskesi":4294967295,"sira_boz":false,"zaman_deseni":{"tur":"surekli"}` eklenirse → 422 `senaryo_gecersiz` "sira_boz yalnız gec_teslim türünde kullanılabilir" (`tanim.sira_boz`).
4. `sira_boz` çıkarılırsa → 422 `olaylar[0].sira_boz: zorunlu anahtar eksik`. İki kontrol birbiriyle çelişiyor; `gec_teslim` dışında kabul edilen biçim yok. Aynı sonuç `baro0`/`sizinti0` ve on bir türün hepsinde (D koşusu, 12 istek) görüldü.
Kaynak okumasından (değişiklik yapılmadı): `sim/sunucu/src/ariza_dagitici.cpp` yüklü A5 ağacı varsa tanımı `cozumlenmis_yukle` ile "çözümlenmiş" biçimde doğruluyor (bütün sensör olaylarında `sira_boz`, `kanal_maskesi`, `zaman_deseni`, `sure_ns` zorunlu); aynı dosyadaki yerel doğrulayıcı `sira_boz` alanını `gec_teslim` dışında reddediyor. Yerleşik senaryoda (`z1`, yüklü A5 ağacı yok) panel biçimli gövde kabul edildi (F koşusu) — yani kusur yalnız dosyalı senaryolarda, `tools/canli.sh`'in açtığı bütün senaryoların yolunda.
Olası düzeltme (öneri; denenmedi): doğrulayıcıya girmeden önce A5 varsayılanlarını (`kanal_maskesi`, `sira_boz = false`, `sure_ns`, `zaman_deseni = surekli`) tanıma eklemek ve yerel kuralı yalnız `sira_boz = true` için `gec_teslim` ile sınırlamak; ya da A5 çözümlenmiş biçiminde `sira_boz`'u yalnız `gec_teslim` için zorunlu saymak. Bu A5/A3 sözleşme ve uygulama kararıdır, mimara bırakıldı.

**K2 — Orta (düzeltildi: bkz. 7). Katalog parametre şeması birim taşımıyor.** `ofset` için `{"type":"number","default":0.0}`; basınç kanalında Pa olduğu A5'ten (Tablo 3.10-A, "kanal birimi") ve kod okumasından çıkarılabiliyor, katalogdan çıkarılamıyor. Görev metni birimin katalogdan okunacağını varsayıyordu; panel kullanıcıya birim gösteremez (`web/src/paneller/ariza.ts` ve `web/src/a3/ariza-istek.ts` içinde "birim" geçmiyor).

**K3 — Düşük. Reddedilen isteğin `ariza_degisti` olayında `fault_id` arıza türü adı (`donma`, `ofset`, `itki_carpani`…).** Reddedilene `E<n>` verilmediği için seçilmiş bir okuma (rapor, 2. tur, madde 4); ama etkin listedeki gerçek kimliklerle (`E1`…) karışabilir ve aynı türden iki ret ayırt edilemez. Sözleşme `fault_id`'i zorunlu kılıyor.

**K4 — Düşük. İleri tarihli arıza kabul edildikten başlangıcına kadar hiçbir yerde görünmüyor ve iptal edilemiyor.** `GET /arizalar/etkin` boş, `ariza_degisti` ve `komut_sonucu` yok, `kaldir` 404 (A3-K87 "etkin olmayan kimlik 404" ile tutarlı); yalnız `komut_no` ile `GET /komutlar/N` `kuyrukta` döner. Panel planlı arızayı gösteremez. Rapordaki seçilmiş okumayla uyumlu; bilgi olarak yazıldı.

**K5 — Bilgi. A5 hata raporuna senaryonun kendi A5-K71 uyarısı karışıyor.** Aşama-1 geçen 422 raporlarında `emniyet_girdileri.acil_durdurma: emniyeti azaltan başlangıç durumu: acil durdurma bırakılmış` bulgusu da var (senaryodan geliyor, istekle ilgisiz). Panelde kullanıcıya gürültü olur.

**K6 — Bilgi (kapsam dışı; kontrol/kestirim).** Gecikmeli basınç verisiyle araç hedef derinlikten kayıyor (0,5–0,67 m, 3.2). `est_level` ve `fc_inhibit` tepkisi kartın davranışıdır; dokunulmadı.

## 6. Denenemeyenler / doğrulanmayanlar

- **WebSocket yayınları:** `ariza/etkin` kanalı (2 Hz ve değişimde) ve `ariza_degisti` olayının WebSocket üzerinden itilmesi denenmedi (WS istemcisi kullanılmadı); yalnız REST `GET /arizalar/etkin` ve `GET /olaylar` doğrulandı.
- **A6 kaydı:** `--kayit-dizini` ile 11,7 MB'lık `.mcap` yazıldı (kademe `telemetri`, kapanış satırında "kayıt: kapandı"); MCAP okuyucusu olmadığından `ariza_degisti` kayıtlarının dosyada olduğu (A3-K86) doğrulanamadı.
- **Web paneli ve tarayıcı:** açılmadı; panel gövdesi koddan ve yukarıdaki istek eşdeğerinden değerlendirildi.
- **Denenmeyen türler/hedefler:** `esc_sinyal_kaybi`, `bara_kopmasi`, `tumu` hedefi, sonar hedefli arızalar (`--sonar`), `ic_direnc_artisi` dışındaki güç etkisi; kabul edilen sensör türlerinden yalnız `gec_teslim` etkisi ölçüldü.
- **Emniyet sınıfı istekleri:** `sinif = emniyet_girdisi` / `gcs_komutu` isteği görev kuralı gereği gönderilmedi.
- **Senaryo kökenli arızanın `kaldir` ile kaldırılması (A3-K87):** `gorev-havuz-3b.toml`'da arıza yok; yerleşik `z1`'in kendi itici arızası (`ariza_degisti` `itici_arizasi` `uygulandi`, 43,2 s) olay üretti ama kaldırılması denenmedi.
- **Sınırlar:** 256 etkin arıza kapasitesi, ret halkası doluluğu, eşzamanlı çok istemci, HIL/kartlı çalışma, tekrar/izleme kipleri, Windows `/W4` derlemesi.
- **Taban çizgisi sınırı:** F (`z1`) için arızasız ikinci koşu alınmadı; sayılar koşu içi önce/sonra karşılaştırmasıdır. C/D'deki ikinci ve sonraki arızalar daha önceki bir arıza yüzünden taban çizgisinden ayrıldığı için çiftli sayı yalnız ilk arıza (C `E1`, D `E2`) ve E koşusu için verildi.
- Hepsi tek koşu; "ölçüm, SIL, bu Mac" niteliğindedir. Tekrarlanabilirlik (belirlenimcilik) yalnız A ↔ B CSV eşitliğiyle gösterildi.

## 7. Düzeltme ve yeniden deneme (K1, K2)

Mimar kararı: panelin gönderdiği sensör arızası gövdesi dosyadan yüklenen senaryoda da kabul edilir; iki doğrulayıcının çelişkisi sunucuda giderilir. Emniyet sınırı aynen kalır. Düzeltme ilk bölümlerdeki denemeden sonra yapıldı; yukarıdaki 2.–6. bölümler düzeltmeden önceki ikiliyle alınan ölçümlerdir ve değiştirilmedi. **Sol incelemesi bekliyor** (düzeltme bağımsız incelenmedi).

### 7.1 Kök neden

`ArizaDagitici::hazirla` (`sim/sunucu/src/ariza_dagitici.cpp`) yüklü A5 ağacı varsa elle arıza tanımını `senaryo::cozumlenmis_yukle` ile doğruluyordu; bu doğrulayıcı **çözümlenmiş** biçimi ister (A5-K98'in `olaylar[].…` koşullu varsayılanları dosyadaki arızaya çözümleyici tarafından yazılmıştır), yani sensör olayında `kanal_maskesi`, `sira_boz`, `zaman_deseni` (ve `sure_ns`) zorunludur. Panelin gövdesi bunları taşımıyordu: eksik anahtar 422. Anahtarlar elle eklenince aynı işlevin ilerisindeki yerel doğrulayıcı `sira_boz` alanını `gec_teslim` dışında reddediyordu ("sira_boz yalnız gec_teslim türünde kullanılabilir"); A5 ise `sira_boz`'u `sensor` sınıfının her türünde geçerli sayar (A5-K67) ve çözümlenmiş biçimde zorunlu kılar. Çelişki yüzünden `gec_teslim` dışında kabul edilen biçim yoktu.

### 7.2 Değişen dosya ve işlevler

Yalnız `sim/sunucu/src/ariza_dagitici.cpp`:

- Yeni `a5_olay_varsayilanlari(senaryo::Deger&)` (anonim ad alanı), `ArizaDagitici::hazirla` içinde A5 doğrulayıcısına verilmeden hemen önce çağrılır. A5-K98 / Ek E satırlarını uygular, yalnız eksik anahtarları yazar (verilen değer değişmez): `sure_ns` (`sensor`, `aktuator`, `guc`, `protokol` ya da `tur = kesinti`) → 0; `sensor` için `zaman_deseni` → `{}` ve `zaman_deseni.tur` → `surekli`, `sira_boz` → false, `kanal_maskesi` → 4294967295. "Mümkünse aynı işlev" koşulu **karşılanamadı**: çözümleyicinin varsayılan yazımı `sim/senaryo/src/cozumleme.cpp` içinde dışa açık olmayan bir işlevdir ve `sim/senaryo` izinli dosyalar arasında değildi; aynı satırlar yeniden yazıldı ve işlevin başlığında kaynak gösterildi. İki kopya zamanla ayrışabilir; kalıcı çözüm çözümleyiciden tek olay için bir varsayılan-tamamlama işlevi dışa açmaktır (mimar kararı).
- Yerel doğrulayıcıda `sira_boz` için "yalnız `gec_teslim`" kuralı kaldırıldı; mantıksal tür denetimi kaldı. Sensör kümesi `sira_boz`'u yalnız `gec_teslim` etkisinde okuduğundan öteki türlerde etkisizdir (`sim/sensor/src/sensor_kumesi.cpp`; sonar kümesinde aynı).
- K2: `dunya_kur` içinde katalog parametre şemalarına `description` (birim ve anlam) eklendi: `ofset` (kanal birimi; basınçta Pa, 4900 Pa ≈ 0,5 m; manyetometrede T), `olcek`, `oran`, `son_deger`, `tau_ns`, `k`, `p`, `genlik`, `gecikme_ns`, `titresim_ns`, aktüatör ve güç `carpan`. Şema buna izin veriyor: `ariza_katalogu.turler[]` öğesi `additionalProperties: false`, ama `parametre_semasi` serbest `object`; öğenin kendi anahtarları değişmedi. Panelin `formAlanlari` işlevi `description`'ı zaten okuyor.
- Dokunulmayanlar: web panel ve istek katmanı (değişiklik gerekmedi), `web/arac/sahte-a3/` (bu iki anahtarı doğrulamıyor; kataloğunda `description` yok), `sim/a3`, `sunucu.cpp`, emniyet yolları, `core/`, `protocol/`, `firmware/`, sözleşmeler. Emniyet sınırı kodu (sınıf ve hedef denetimleri) bu işlevde A5 çağrısından önce çalışmayı sürdürüyor, değişmedi.
- Derleme: `cmake --build build/host-release --target ida_sim` derleyici uyarısız (yalnız `libzstd` bağlayıcı uyarıları); `cd web && npm run denetle` temiz, `npm run derle` geçti (web kaynağı değişmedi). Test yazılmadı, değiştirilmedi, koşturulmadı (K35).

### 7.3 Yeniden deneme (aynı yöntem; kartsız, A3 açık, `gorev-havuz-3b.toml`, `--sil-hiz 1`/20; düzeltilmiş ikili)

| Madde | Beklenen | Gözlenen (ölçüm, SIL, bu Mac) | Sonuç |
|---|---|---|---|
| Taban | Düzeltilmiş ikilinin arızasız koşusu eskisiyle aynı | 48 000 satır CSV, eski taban koşuyla bayt bayt aynı (SHA-1 `cfe09db9…`) | Geçti |
| (a) `baro0` `ofset` panel biçimiyle | 202; CSV'de `derinlik_k − derinlik` açılır, `kaldir` ile kapanır | Gövde `{"sinif":"sensor","tur":"ofset","hedef":"baro0","siddet":{"ofset":4900.0},"baslangic":"hemen"}` (hatta `sure_ns` bile yok) → **202 `E1`**; `komut_sonucu` uygulandi adım 46 501 (58,126 s); `kaldir` 202, adım 56 121 (70,151 s), etkin boş, ikinci `kaldir` 404. `derinlik_k − derinlik`: önce (45–58,1 s) ort −0,0023 m [−0,0052; +0,0002]; etkin (62–70,1 s) **ort +0,4974 m [+0,4968; +0,5019]**; \|fark\| 0,05'i 60,29 s'de geçti (≈ 2,2 s); gerçek derinlik 1,497 → 1,002 m; kaldırdıktan sonra \|fark\| < 0,02 en erken 72,33 s (≈ 2,2 s); 73–80 s ort −0,0000. İlk farklı CSV satırı 58,29 s; öncesindeki 11 657 satır (reddedilen isteklerin geçtiği 3–5 s dahil) taban koşuyla bayt bayt aynı. `est_level` 2/3 ve `fc_inhibit` bit 0x4: 58,505–62,305 s ve 70,505–74,405 s | **Geçti** |
| (b) üç tür daha | 202 ve etkin listede | `donma` `baro0` (`E4`), `gurultu_artisi` k = 3 `baro0` (`E5`), `kayip` `dvl0` (`E6`): 202, her biri etkin listede planlı `baslangic/bitis` adımlarıyla, ardından `bitti` olayı. Ek: A5 tam biçimi (`kanal_maskesi`, `sira_boz = false`, `zaman_deseni`) ile `olcek` `mag0` 1,0 (`E7`) ve `sira_boz = true` ile `olcek` (`E8`): 202 (önceden 422'ydi). Ayrı bir taramada katalogdaki 12 sensör türünün hepsi (`ofset`, `olcek`, `suruklenme_dogrusal`, `suruklenme_ustel`, `gurultu_artisi`, `sicrama`, `donma`, `donma_zaman_damgasi`, `yanlis_gecerlilik`, `kendini_bildiren`, `kayip` (`baro0` ve `sizinti0`), `gec_teslim`; toplam 13 istek) panel biçimiyle 202 aldı ve hemen `kaldir` edildi; etkin liste sonra boş. Sayısal olmayan sensörde sayısal tür (`ofset` `sizinti0`) 422 "sayısal kanal arızası bu sensör türünde geçersiz"; `bernoulli` `p`'siz 422 ("bernoulli deseni p ister") | **Geçti** |
| (c) reddedilenler | Hâlâ 422; reddedilenlerden sonra CSV taban koşuyla bayt bayt aynı | Yalnız reddedilenleri içeren koşu: 39 istek (33 × 422, 5 × 400, 1 × 409 `yuklendi` durumu); `acil_durdurma` (7 varyant, boşluk/büyük harf/yeni satır dahil) ve `firlatici_io0` / `f1` (5 varyant): hepsi 422 `gecersiz_deger` "…yasaktır"; `baglanti`/`protokol`/`sistem`, koşullu başlangıç, geçmiş `sim_zamani`, durumlu türler: 422. 33 `ariza_degisti reddedildi` olayı. **CSV'nin tamamı taban koşuyla bayt bayt aynı** (48 000 satır, SHA-1 `cfe09db9…`). Düzeltmeden önce eksik anahtar bulgularının gölgelediği `h1–h6` artık kendi nedenleriyle reddediliyor: bilinmeyen hedef ("hedefi arac.sensorler'de bir sensör olmalı"), `siddet.ofset` eksik, fazladan alan (`ekstra`, A5-K06), `ofset` dizgi (tip), `itki_carpani` aralık dışı, `kanal_maskesi` ≠ 4294967295 | **Geçti** |
| (d) yerleşik `z1` | `ofset` hâlâ çalışır | Panel biçimli gövde 202 `E1`, adım 16 325 (20,406 s); `kaldir` adım 32 162 (40,203 s). `derinlik_k − derinlik` önce ort −0,0021 m, etkin (22–38 s) ort +0,4797 m (max +0,5020); açılış 22,57 s, kapanış 42,37 s (düzeltmeden önceki ölçümle aynı örüntü: +0,4772 m, 22,65 s, 42,37 s; fark yalnız enjeksiyon adımının zamanından) | **Geçti** |
| (e) aktüatör | `itki_carpani` hâlâ çalışır | Yalnız aktüatör koşusu (temiz çiftli): `t5` 0,3, panel biçimi (`sure_ns: 0`), 202, adım 79 277 (99,096 s); 99,09 s'ye kadar CSV taban koşuyla bayt bayt aynı; etkin pencerede (99,5–107 s) `pwm_fiz4` ort 1511,61 → 1525,98, `pwm_fiz7` 1511,30 → 1507,49, yalpa ort 0,00278 → 0,00232 rad, derinlik sapması ≤ 0,0007 m (düzeltmeden önceki koşuyla aynı örüntü). Tam yeniden oynatma koşusunda `sure_ns`'siz gövde (varsayılan 0) de 202 (`E2`); ileri tarihli `sim_zamani` arızası 202, aynı gövde ve `istek_kimligi` ile ikinci istek 202 `yineleme: true`; başlangıç/bitiş tam 124,000/128,000 s | **Geçti** |

Emniyet (tam yeniden oynatma koşusu, 8 elle arıza kabul edildi): `armed`, `estop`, `fc_state`, `sim_izin`, `fs_level`, `is_safe`, `parti_kacirildi`, `calistirma_gecersiz` sütunları taban koşuyla aynı; `fc_inhibit` yalnız bit 0x4 (`IDA_FCI_EST`) ile ve yalnız sensör arızası pencerelerinde değişti (58,505–62,305; 70,505–74,405; 124,405–128,205; 128,405–132,205 s), kısıtlayan yönde. Kapanış özeti: `görev tamamlandi`, `kaçırılan parti 0`, `çalıştırma geçersiz 0x0`; A3 sınır hizmeti en kötü 46,9 µs (tek koşu).

### 7.4 Düzeltmeden sonra doğrulanamayanlar

- Sol incelemesi yapılmadı. `a5_olay_varsayilanlari`'nin A5 Ek E satırlarıyla uyumu elle okunarak denetlendi, otomatik bir eşitlik denetimi yok (iki kopya riski, 7.2).
- Mevcut testler koşturulmadı (K35); `sira_boz` kuralını ya da eski 422'yi bekleyen bir testin varlığı için `sim/sunucu/test`, `tests`, `sim/a3/test`, `web/test` içinde "sira_boz" ve "yalnız gec_teslim" aranıp bulunmadı, ama bu çalıştırma değildir.
- Sonar hedefli sensör arızaları (`--sonar`), `esc_sinyal_kaybi`, `bara_kopmasi`, `tumu`, `kanal_maskesi`'nin `dvl_isin_kaybi` dışı değerleri, WebSocket yayını, A6 içeriği, tarayıcıdaki panel, HIL ve Windows `/W4` derlemesi yeniden denenmedi (2.–6. bölümdeki sınırlar geçerli).
- Düzeltme yalnız yüklü A5 ağacı olan (dosyadan yüklenen) senaryo yolunu değiştirir; yerleşik senaryo yolunun davranışı (d) ile doğrulandı.
