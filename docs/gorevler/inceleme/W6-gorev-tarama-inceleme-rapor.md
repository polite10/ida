# W6-gorev-tarama-inceleme — Senaryo Tasarım ve Kaynak Raporu

> **Çalıştırma durumu:** Bu iş sırasında **hiçbir komut, kabuk aracı, git işlemi, derleyici, A5 doğrulayıcısı ya da simülatör çalıştırılmamıştır.** Tüm dosyalar yalnızca kaynak kod ve sözleşme okumasına dayanarak yazılmıştır. Süre değerleri `mesafe / hız` ve `core/src/gorev/gorev_tarama.c` içindeki `ida_gor_tarama_sure` formülüyle yapılan teorik **tahminlerdir**; SIL ve HIL koşuları **doğrulanmadı**.

## 1. Üretilen ve güncellenen dosyalar

- `scenarios/tarama-kayalik-sil.toml` — Alan taraması (SIL, 900 s)
- `scenarios/tarama-kayalik-hil.toml` — Alan taraması HIL 1x eşi (`calistirma.kip = "hil_1x"`, `sil_hiz_carpani`/`sil_azami_hiz` yok — A5-K76; görev içeriği SIL ile bire bir aynı)
- `scenarios/inceleme-kayalik-sil.toml` — Nokta inceleme (SIL, 420 s)
- `scenarios/inceleme-kayalik-hil.toml` — Nokta inceleme HIL 1x eşi (görev içeriği SIL ile bire bir aynı)
- `scenarios/BENIOKU.md` — Dört dosya için birer satırlık tanım

Ortak bloklar (`[arac]`, `[arac.sensorler.kamera0]`, `[varliklar]`, `[otopilot]`, `[ortam]*`, `[rastgelelik]`, `[kalite]`, `[baslangic]`) `scenarios/gorev-acik-su-sil.toml` ve `scenarios/gorev-acik-su-hil.toml` dosyalarından `acik_su` kümesiyle (taban 6,0 m) aynen kopyalanmıştır.

---

## 2. `SCAN_LINES` ve `SCAN_POINT` alan anlamları — dayanılan kod ve sözleşme satırları

### 2.1 `SCAN_LINES` (`IDA_MI_SCAN_LINES`, `item_type = 5`)

- **Sözleşme:** `docs/sozlesmeler/A1-kart-baglantisi.md` Tablo 3.6a (satır 260, 268); `docs/sozlesmeler/A5-senaryo.md` `gorev` tablosu (satır 315–325) ve A5-K55 (satır 584).
- **Yükleme doğrulaması (`core/src/gorev/gorev_yukle.c`):**
  - Satır 75–77 (`konum_gecerli`): `LOCAL` çerçevesinde `lat_e7 == 0`, `lon_e7 == 0`, `north_m`, `east_m` ∈ `[−10000.0, 10000.0]`.
  - Satır 113–118 (`ida_gor_oge_gecerli`): izinli çerçeve `LOCAL` veya `GLOBAL`; `depth` ∈ `[0.0, 100.0]`; `p[0]` (hat boyu) ∈ `[1.0, 500.0]`; `p[1]` (hatlar arası) ∈ `[0.5, 100.0]`; `p[2]` (hat sayısı) ∈ `[1.0, 100.0]` ve `tamsayi(p[2])` (satır 63–66); `p[3]` (ilk rota, rad) ∈ `[−PI_ALT, PI_ALT]` (`PI_ALT = 3.14159250f`, satır 30).
- **Yürütme yorumu (`core/src/gorev/gorev_tarama.c`):**
  - Sabit hızlar ve toleranslar (satır 7–15): `TARAMA_HIZ = 0.25f` m/s, `TARAMA_DONUS_HIZ = 0.15f` m/s, `TARAMA_YON_HIZ = 0.20f` rad/s, `TARAMA_YAN_IVME = 0.10f` m/s², `TARAMA_KABUL = 0.20f` m, `TARAMA_DER_BANT = 0.20f` m, `TARAMA_YAY_N = 8u`. (`SCAN_LINES` öğesinde dışarıdan hız parametresi yoktur.)
  - Yay dönüş hızı (`donus_hizi`, satır 32–37): `r = p[1] * 0.5f`; `min(min(0.15, sqrt(0.10 * r)), 0.20 * r)`. `p[1] = 10.0` m için `r = 5.0` m ve `donus_hizi = 0.15` m/s.
  - Geometri (`nokta`, satır 51–58; `hat_hedefi`, satır 62–75): `u` ilk hat doğrultusunda (`0 → p[0]`), `y` ilk hattın **sağına** doğru (`hat * p[1]`); `ne[0] = N0 + cos(p[3])*u - sin(p[3])*y`, `ne[1] = E0 + sin(p[3])*u + cos(p[3])*y`. `p[3] = 0.0` (kuzey) seçildiğinde şeritler kuzey–güney uzanır ve ardışık şeritler doğuya doğru kayar. Çift şeritlerde `u: 0 → p[0]`, tek şeritlerde `u: p[0] → 0`; ardışık şeritler yarıçapı `r = 0.5 * p[1]` olan yarım daire (8 kiriş) ile bağlanır; son şerit bitince dönüş yapılmaz (satır 102–104).
  - Yatay süre tahmini (`ida_gor_tarama_sure`, satır 47–48): `yaklasma / 0.25 + p[2] * p[0] / 0.25 + (p[2] - 1) * pi * (p[1] / 2) / donus_hizi`.

### 2.2 `SCAN_POINT` (`IDA_MI_SCAN_POINT`, `item_type = 6`)

- **Sözleşme:** `docs/sozlesmeler/A1-kart-baglantisi.md` Tablo 3.6a (satır 260, 269); `docs/sozlesmeler/A5-senaryo.md` (satır 315–325, 584).
- **Yükleme doğrulaması (`core/src/gorev/gorev_yukle.c` satır 119–123):** izinli çerçeve `LOCAL` veya `GLOBAL`; `depth` ∈ `[0.0, 100.0]`; `p[0]` (süre, s) ∈ `(0.0, 3600.0]`; `p[1]` (konum toleransı, m) ∈ `[0.1, 50.0]`; `p[2] == 0.0`; `p[3] == 0.0`.
- **Yürütme yorumu (`core/src/gorev/gorev_tarama.c`):**
  - Süre tahmini (`ida_gor_tarama_sure`, satır 43–46): `tur = 2 * pi / 0.20 ≈ 31.42` s; yatay süre `yaklasma / 0.25 + max(p[0], tur)`.
  - Noktada tarama (`noktada`, satır 131–165): araç `(north_m, east_m)` noktasında `IDA_GOR_HY_TUT` ile konum tutar (`hiz = 0.25` m/s). `mesafe <= p[1]` ve derinlik bandı (`<= 0.20` m, satır 26–30) sağlandığında araç kendi ekseni etrafında `hiz = min(0.20, 2 * pi / p[0])` açısal hızıyla tam `2 * pi` (360°) tur döner (satır 150–152). Öğe ancak `icinde`, birikimli süre `>= p[0]`, `tur_ref >= 2 * pi`, `tur_olculen >= 2 * pi - 0.05` ve son yön farkı `<= 0.05` rad olduğunda tamamlanır (satır 161–164).
  - Bu nedenle `p[0] = 45.0` s (`> 31.42` s) ve `p[1] = 0.8` m (`WAYPOINT` kabul yarıçapı `0.5` m'den büyük) seçilmiştir.

---

## 3. Senaryo öğe listeleri ve kaynak satırları

### 3.1 Alan taraması (`scenarios/tarama-kayalik-sil.toml` ve `-hil.toml`)

**Alan küçültme gerekçesi (görev belgesi md. 1):** Görev belgesindeki yaklaşık hedef alan K 4…32 m (28 m), D −16…24 m (40 m)'dir. `gorev_tarama.c` içindeki sabit hızlarla (`TARAMA_HIZ = 0.25` m/s, `TARAMA_DONUS_HIZ = 0.15` m/s) 28 m × 40 m alan 5 şeritte (`p[1] = 10` m) tek başına ~979 s, 6 şeritte (`p[1] = 8` m) ~1091 s sürmekte ve 900 s sınırını aşmaktadır. Alanın merkezini ve kayalık yer şekillerini (çayırlık, K2 sırtı, K1 kayası çevresi, tepe ve çukur yakını) kapsayıp ≤ 900 s hedefine paylı sığması için şeritler `K 6…30 m` (yaylarla `K 1…35 m`), `D −14…+16 m` (4 şerit: D = −14, −4, +6, +16 m) olarak seçilmiştir.

| Öğe | Tür | `frame` | `north_m`, `east_m`, `depth` | `p[0..3]` | Tahmini süre | Kaynak satırları |
|---:|---|---|---|---|---:|---|
| 0 | `WAYPOINT` | `LOCAL` | `6.0`, `-14.0`, `0.0` | `[0.5, 0.4, 0.0, 0.0]` | ~38 s (`15.23 / 0.4`) | A1 Tablo 3.6a s.264; A5 s.320–325, 584; `gorev_yukle.c` s.75–77, 92–96 |
| 1 | `DIVE_TO` | `NONE` | `0.0`, `0.0`, `4.0` | `[0.2, 0.2, 0.0, 0.0]` | ~20 s (`4.0 / 0.2`) | A1 Tablo 3.6a s.265; `gorev_yukle.c` s.73–74, 97–101 |
| 2 | `SCAN_LINES` | `LOCAL` | `6.0`, `-14.0`, `4.0` | `[24.0, 10.0, 4.0, 0.0]` | ~698 s (`384 + 314`) | A1 Tablo 3.6a s.268; `gorev_yukle.c` s.113–118; `gorev_tarama.c` s.7–15, 32–37, 47–75 |
| 3 | `SURFACE` | `NONE` | `0.0`, `0.0`, `0.0` | `[0.2, 0.0, 0.0, 0.0]` | ~20 s (`4.0 / 0.2`) | A1 Tablo 3.6a s.266; `gorev_yukle.c` s.73–74, 102–106 |

- Olaylar (`gorev-acik-su-sil.toml` s.223–240; A5 s.327–348, 587–603): `arm` @ 10 s, `auto` @ 10,5 s, `disarm` @ 890 s; `calistirma.sure_ns = 900_000_000_000` (900 s). Toplam görev bitiş tahmini: ~787 s (≈ 103 s pay; ölçülmedi).

### 3.2 Nokta inceleme (`scenarios/inceleme-kayalik-sil.toml` ve `-hil.toml`)

**Bakış noktaları geometrisi:**
- K1 bakış noktası `(K 8.0, D 10.0)`: K1 merkezi `(14, 10)`'un tam 6,0 m güneyindedir.
- K2 bakış noktası `(K 18.0, D -2.0)`: K2 sırtı `(22, −6) → (30, 6)` (orta noktası `(26, 0)`) eksenine en yakın dik uzaklığı ~5,55 m (≈ 6 m) güneybatı tarafında, sırtın ortasına `(26, 0)` doğrudan 8,25 m'den bakar; `(8, 10) → (18, −2)` geçiş hattı K1 merkezine en yakın ~4,61 m açıklık bırakır.

| Öğe | Tür | `frame` | `north_m`, `east_m`, `depth` | `p[0..3]` | Tahmini süre | Kaynak satırları |
|---:|---|---|---|---|---:|---|
| 0 | `DIVE_TO` | `NONE` | `0.0`, `0.0`, `4.0` | `[0.2, 0.2, 0.0, 0.0]` | ~20 s (`4.0 / 0.2`) | A1 Tablo 3.6a s.265; `gorev_yukle.c` s.73–74, 97–101 |
| 1 | `WAYPOINT` | `LOCAL` | `8.0`, `10.0`, `4.0` | `[0.5, 0.3, 0.0, 0.0]` | ~43 s (`12.81 / 0.3`) | A1 Tablo 3.6a s.264; `gorev_yukle.c` s.75–77, 92–96 |
| 2 | `SCAN_POINT` | `LOCAL` | `8.0`, `10.0`, `4.0` | `[45.0, 0.8, 0.0, 0.0]` | ~45 s (`max(45, 31.4)`) | A1 Tablo 3.6a s.269; `gorev_yukle.c` s.119–123; `gorev_tarama.c` s.43–46, 131–165 |
| 3 | `WAYPOINT` | `LOCAL` | `18.0`, `-2.0`, `4.0` | `[0.5, 0.3, 0.0, 0.0]` | ~52 s (`15.62 / 0.3`) | A1 Tablo 3.6a s.264; `gorev_yukle.c` s.75–77, 92–96 |
| 4 | `SCAN_POINT` | `LOCAL` | `18.0`, `-2.0`, `4.0` | `[45.0, 0.8, 0.0, 0.0]` | ~45 s (`max(45, 31.4)`) | A1 Tablo 3.6a s.269; `gorev_yukle.c` s.119–123; `gorev_tarama.c` s.43–46, 131–165 |
| 5 | `HOLD` | `NONE` | `0.0`, `0.0`, `4.0` | `[15.0, 0.8, 0.0, 0.0]` | ~15 s | A1 Tablo 3.6a s.267; `gorev_yukle.c` s.73–74, 107–112 |
| 6 | `SURFACE` | `NONE` | `0.0`, `0.0`, `0.0` | `[0.2, 0.0, 0.0, 0.0]` | ~20 s (`4.0 / 0.2`) | A1 Tablo 3.6a s.266; `gorev_yukle.c` s.73–74, 102–106 |

- Olaylar: `arm` @ 10 s, `auto` @ 10,5 s, `disarm` @ 410 s; `calistirma.sure_ns = 420_000_000_000` (420 s ≤ 600 s). Toplam görev bitiş tahmini: ~251 s (≈ 159 s pay; ölçülmedi).

---

## 4. Ping360 menzili bulgusu

- `docs/sozlesmeler/A5-senaryo.md` **A5-K48** (satır 570) ve **A5-K41 1.0.1 notu** (satır 563) açıkça A5 1.0 senaryo dosyasında sonar menzili ve örnek sayısı anahtarı olmadığını belirtir; uygulama bunu sim kurulum alanından ve yapılandırma çağrısından alır. Bu nedenle senaryo dosyalarına sonar menzili anahtarı eklenmemiştir.
- `ida_sim` ikilisinin komut satırı seçenekleri (`--ping360-*` vb.) ve kart/otopilot parametre tablosunda menzil parametresi bulunup bulunmadığı bu çalışmada okunmamıştır (**doğrulanmadı**).

---

## 5. Emin olunamayan ve doğrulanmayan noktalar

- **A5 şema/anlamsal doğrulama ve SIL/HIL çalıştırma sonuçları:** doğrulayıcı ve simülatör çalıştırılmadığı için **doğrulanmadı** (CSV konum izi, öğe geçiş zamanları ve gerçek süreler ölçülmedi).
- **Çekirdek yürütme ayrıntıları (`HOLD` `frame = "NONE"`, öğe zaman aşımı `oge_asim_ns`, ILOS/konum tutma salınımı):** yalnızca `gorev_tarama.c` ve `gorev_yukle.c` okundu; `gorev_yurut.c` ve diğer çekirdek dosyaları okunmadığı için `HOLD` yürütme davranışı ve `SCAN_LINES` (~698 s) süresinin çekirdek zaman aşımına takılıp takılmayacağı **doğrulanmadı**.
- **`SCAN_LINES` gerçek süresi:** `gorev_tarama.c` içindeki `TARAMA_YAKLASMA = 1.0` m (satır 14, 125–127) ve 8 kirişli yay dönüşlerindeki 0,20 m kabul yarıçapında yavaşlamaların toplam süreyi teorik ~787 s'den ne kadar artıracağı **doğrulanmadı** (890 s `DISARM` öncesi ~103 s pay bırakıldı).
- **Ping360 menzilinin `ida_sim` tarafındaki ayar yolu:** sim sunucu kaynak kodu okunmadığından **doğrulanmadı**.
- **`kayalik` varlık kümesinin kesin manifest alanları ve kaya K1/K2 tam yarıçap/çarpışma boyutları:** `assets/kayalik/manifest.json` okunmadığından **doğrulanmadı**.

---

## 6. `kayalik` kümesine geçişte değişecek satırlar

Dört senaryo dosyasının tamamında (`tarama-kayalik-{sil,hil}.toml`, `inceleme-kayalik-{sil,hil}.toml`) `kayalik` kümesine bütünleştirme aşamasında geçilirken aşağıdaki satırlar güncellenecektir:

| Blok / anahtar | Şu anki değer (`acik_su`) | `kayalik` kümesinde olacak değer |
|---|---|---|
| `varliklar.kume` | `"acik_su"` | `"kayalik"` |
| `varliklar.kume_surumu` | `1` | `assets/kayalik/manifest.json` içindeki `kume_surumu` (doğrulanmadı) |
| `varliklar.manifest_ozeti` | `"2a90a8bf…3095d69"` | `assets/kayalik/manifest.json` SHA-256 özeti (doğrulanmadı) |
| `ortam.sahne` | `"deniz_tabani"` | `"deniz_tabani_kayalik"` |
| `ortam.derinlik` | `6.0` | `8.0` |
| `ortam.sahne_poz.konum` | `[0.0, 0.0, 6.0]` | `[0.0, 0.0, 8.0]` |
| Tarama/inceleme derinlikleri (`depth`) | `4.0` (tabandan 2,0 m yukarıda) | `6.0` (8,0 m tabandan ≈ 2,0 m yukarıda) |

- **`tarama-kayalik-*.toml` derinlik satırları:** öğe 1 (`DIVE_TO`) `depth = 6.0`, öğe 2 (`SCAN_LINES`) `depth = 6.0`. (4 m yerine 6 m dalış/çıkış toplamda +20 s ekler; tahmin ~807 s ≤ 900 s.)
- **`inceleme-kayalik-*.toml` derinlik satırları:** öğe 0 (`DIVE_TO`), öğe 1–4 (`WAYPOINT`, `SCAN_POINT`), öğe 5 (`HOLD`) `depth = 6.0`. (+20 s; tahmin ~271 s ≤ 420 s.)
- **Çarpışma notu:** K1 kayası (K 14, D 10) ≈ 3 m yüksek olduğundan (tepe ≈ 5 m derinlik) `depth = 6.0` m'ye geçildiğinde `tarama-kayalik` şeritlerinin (D = +6 ve D = +16 m) ve `inceleme-kayalik` bakış noktalarının K1/K2 gerçek çarpışma ağına olan açıklığı bütünleştirmede doğrulanmalıdır.

---

## Kayalık kümeye geçiş (2026-12-10)

> **Çalıştırma durumu:** Bu geçiş sırasında **hiçbir komut çalıştırılmamıştır** (kabuk, git, derleme, A5 doğrulayıcı ya da simülatör koşturulmadı). Değişiklikler yalnızca `scenarios/sonar-kayalik.toml` örneğine ve geometri/süre hesaplarına dayanır; `kayalik` kümesiyle SIL/HIL koşuları **doğrulanmadı**.

### Mimarın acik_su ile koşusu

- tarama: 4 şerit izlendi (gerçek D ≈ −12,0 / −2,0 / 8,1 / 18,2 m; plan −14 / −4 / 6 / 16), SCAN_LINES 72–792 s, görev 814 s'de tamamlandı, koşu geçerli;
- inceleme: SCAN_POINT 83–128 s ve 184–229 s, HOLD 229–244 s, görev 265 s'de tamamlandı, koşu geçerli;
- iki koşu da tek koşudur.

### Değişen satırlar (önce → sonra)

#### Dört senaryoda ortak (`tarama-kayalik-{sil,hil}.toml`, `inceleme-kayalik-{sil,hil}.toml`)

`scenarios/sonar-kayalik.toml` dosyasından aynen aktarıldı; `[otopilot]` (534/532/533 parametreleri `sonar-kayalik.toml` ile bire bir aynı; taban derinliğine bağlı parametre yok) ve öteki `[ortam]` alt blokları (`orijin`, `su`, `su_optigi`, `isik`, `manyetik_alan`) değiştirilmedi.

| Alan | Önce (`acik_su`) | Sonra (`kayalik`) |
|---|---|---|
| Üst yorum | `NOT — Varlık kümesi: kayalik kümesine geçiş bütünleştirmede yapılacak...` | `Küme: kayalik (W6-taban-kayalik)` ve güncellenmiş derinlik/taban/süre açıklaması |
| `[meta] aciklama` | `... (gecici olarak acik_su kumesiyle; kayalik kumesine gecis butunlestirmede yapilacak).` | `... (kayalik kumesi, 8 m taban): ...` (yeni derinliklerle) |
| `[varliklar] kume` | `"acik_su"` | `"kayalik"` |
| `[varliklar] kume_surumu` | `1` | `1` |
| `[varliklar] manifest_ozeti` | `"2a90a8bf540d6f772aac9e3709ad25d1f16c9bb8555707f8382e7cf573095d69"` | `"7d466b9ac8729f92c4c4d13f166a80169f91b5b0ed279173917aa857b0128536"` |
| `[ortam] sahne` | `"deniz_tabani"` | `"deniz_tabani_kayalik"` |
| `[ortam] derinlik` | `6.0` | `8.0` |
| `[ortam.sahne_poz] konum` | `[0.0, 0.0, 6.0]` | `[0.0, 0.0, 8.0]` |
| `[ortam.sahne_poz] yonelim` | *(yoktu)* | `[1.0, 0.0, 0.0, 0.0]` |

#### `tarama-kayalik-{sil,hil}.toml` görev öğeleri

| Öğe | Alan | Önce | Sonra | Gerekçe |
|---:|---|---|---|---|
| 1 (`DIVE_TO`) | `depth` | `4.0` | `4.5` | 8 m tabandan ≈ 3,5 m yukarıda; K1 tepesinin (5,16 m) üstünde |
| 2 (`SCAN_LINES`) | `depth` | `4.0` | `4.5` | Şerit düzeni aynı; K1 (5,16 m) ve K2 (≈ 6 m) üstünden geçer |

#### `inceleme-kayalik-{sil,hil}.toml` görev öğeleri

| Öğe | Alan | Önce | Sonra | Gerekçe |
|---:|---|---|---|---|
| 0 (`DIVE_TO`) | `depth` | `4.0` | `6.0` | 8 m tabandan ≈ 2 m; K1 (tepe 5,16 m) araç seviyesinin üstüne yükselir |
| 1 (`WAYPOINT`) | `north_m`, `east_m`, `depth` | `8.0`, `10.0`, `4.0` | `6.0`, `10.0`, `6.0` | K1 merkezinin `(14, 10)` 8 m güneyi (`≈ 2 m` kestirim payı) |
| 2 (`SCAN_POINT`) | `north_m`, `east_m`, `depth` | `8.0`, `10.0`, `4.0` | `6.0`, `10.0`, `6.0` | K1 bakış noktası ve derinlik uyumu |
| 3 (`WAYPOINT`) | `north_m`, `east_m`, `depth` | `18.0`, `-2.0`, `4.0` | `16.0`, `-4.0`, `6.0` | K2 sırtından uzaklaştırılmış bakış noktası (`(22, −6)` ucuna 6,32 m, orta `(26, 0)`'a 10,77 m) |
| 4 (`SCAN_POINT`) | `north_m`, `east_m`, `depth` | `18.0`, `-2.0`, `4.0` | `16.0`, `-4.0`, `6.0` | K2 bakış noktası ve derinlik uyumu |
| 5 (`HOLD`) | `depth` | `4.0` | `6.0` | İnceleme derinliğiyle uyum |

**`inceleme-kayalik` geçiş hattı açıklık hesabı:**
- `(0, 0) → (6, 10)` hattı K1 merkezine `(14, 10)` en yakın 8,0 m, K1 plan sınırına (`K ∈ [12, 16]`, `D ∈ [8,5, 11,5]`) en yakın 6,0 m açıklık bırakır.
- `(6, 10) → (16, −4)` hattı (`d = (10, −14)`, `|d| = 17,20 m`) K1'in güneyinden geçer:
  - K1 merkezine `(14, 10)` en yakın dik uzaklık: `112 / sqrt(296) = 6,51 m` (`t ≈ 0,27`, nokta `(8,70, 6,22)`).
  - K1 plan sınırının güneybatı köşesine `(12, 8,5)` en yakın dik uzaklık: `69 / sqrt(296) = 4,01 m` (`t ≈ 0,27`, nokta `(8,74, 6,17)`).
- Hat ne K1 merkezine ne plan sınırına 4 m'den fazla yaklaşmadığı için araya ek `WAYPOINT` konulmamıştır.

### Yeni süre hesabı (tahmin)

#### `tarama-kayalik-{sil,hil}.toml`
- Öğe 0 (`WAYPOINT` 15,23 m @ 0,4 m/s): ~38,1 s (değişmedi)
- Öğe 1 (`DIVE_TO` 4,5 m @ 0,2 m/s): ~22,5 s (+2,5 s)
- Öğe 2 (`SCAN_LINES`): ~698,2 s (değişmedi)
- Öğe 3 (`SURFACE` 4,5 m @ 0,2 m/s): ~22,5 s (+2,5 s)
- **Toplam teorik tahmin (AUTO 10,5 s dahil):** ~792 s (önce ~787 s, +5 s).
- **`acik_su` ölçümüne göre beklenen bitiş (tahmin):** `814 + 5 ≈ 819 s`.
- `DISARM = 890 s`, `calistirma.sure_ns = 900 s` korundu (teorik tahmine göre ~98 s, `acik_su` uyarlamasına göre ~71 s pay ≥ 60 s).

#### `inceleme-kayalik-{sil,hil}.toml`
- Öğe 0 (`DIVE_TO` 6,0 m @ 0,2 m/s): ~30,0 s (+10 s)
- Öğe 1 (`WAYPOINT` `(0, 0) → (6, 10)`, 11,66 m @ 0,3 m/s): ~38,9 s (−3,8 s)
- Öğe 2 (`SCAN_POINT`): ~45,0 s (değişmedi)
- Öğe 3 (`WAYPOINT` `(6, 10) → (16, −4)`, 17,20 m @ 0,3 m/s): ~57,3 s (+5,3 s)
- Öğe 4 (`SCAN_POINT`): ~45,0 s (değişmedi)
- Öğe 5 (`HOLD`): ~15,0 s (değişmedi)
- Öğe 6 (`SURFACE` 6,0 m @ 0,2 m/s): ~30,0 s (+10 s)
- **Toplam teorik tahmin (AUTO 10,5 s dahil):** ~272 s (önce ~251 s, +21 s).
- **`acik_su` ölçümüne göre beklenen bitiş (tahmin):** `265 + 21,5 ≈ 287 s`.
- `DISARM = 410 s`, `calistirma.sure_ns = 420 s` korundu (teorik tahmine göre ~138 s, `acik_su` uyarlamasına göre ~123 s pay ≥ 60 s).

### Emin olunamayan ve doğrulanmayan noktalar

- **K1 geçiş hattı kenar payı:** `(6, 10) → (16, −4)` hattı K1 plan sınırının güneybatı köşesine `(12, 8,5)` `4,01 m` açıklıkla tam 4 m eşiğinin hemen üstünden geçer. `acik_su` tarama koşusundaki doğu yönlü `+2 m` kestirim kayması dikkate alındığında `(8,74, 6,17 + 2) = (8,74, 8,17)` noktasının `(12, 8,5)` köşesine uzaklığı ≈ 3,28 m kalır; ancak 6 m derinlikte K1'in gerçek çarpışma ağının taban eteğinin plan sınırından ne kadar genişlediği `kayalik` kümesiyle simülatörde henüz **doğrulanmadı**. Çarpışma ya da fazla yaklaşma görülürse `(6, 10)` ile `(16, −4)` arasına güneybatıdan dolanan ara `WAYPOINT` (ör. `(6, 2)`) eklenmelidir.
- **`tarama-kayalik` 4,5 m dikey payı:** K1 tepesi 5,16 m derinde olup `0,66 m` dikey açıklık bırakır; 4,5 m derinlikte dalış/dönüş aşımı (derinlik toleransı `0,2 m` + kontrol aşımı) ile K1 üstünden çarpışmasız geçiş simülatörde **doğrulanmadı**.
- **Otopilot parametreleri:** `scenarios/sonar-kayalik.toml` içindeki `[otopilot]` bloğu (kimlik 534, 532, 533) mevcut dosyalarla bire bir aynı olduğundan dokunulmadı; taban derinliğine veya azami dalış derinliğine bağlı başka bir varsayılan otopilot parametresinin 6 m dalışta sınır oluşturup oluşturmayacağı çekirdek okunmadan **doğrulanmadı** (`sonar-kayalik.toml` 6 m dalışı aynı üç parametreyle yürütüyor).
- **`[ortam.su]` yoğunluk anahtarı:** `scenarios/sonar-kayalik.toml` dosyasında `[ortam.su]` içinde açıkça `yogunluk = 1025.0` bulunurken bu dört dosyada mevcut haliyle yalnız `sicaklik_c = 20.0` korunmuştur (A5 varsayılanı ve `acik_su` koşusuyla uyumlu).
- **A5 şema doğrulaması ve `kayalik` SIL/HIL koşuları:** Hiçbir araç çalıştırılmadığı için tüm yeni dosyalar ve süre tahminleri simülatörde **doğrulanmadı**.
