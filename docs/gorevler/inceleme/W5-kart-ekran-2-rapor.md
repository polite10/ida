# W5-kart-ekran-2 — uygulama raporu

Tarih: 2026-12-01. Yazan: Gemini 4 Neon. Sınıf: **emniyet dışı dilim** (K23).

## 1. Değişen ve eklenen dosyalar

| Dosya | Değişiklik |
|---|---|
| `docs/gorevler/W5-kart-ekran-2.md` | Yeni görev belgesi (istemin GÖREV bölümü). |
| `firmware/app/sonar_resim.h` | Dış arayüz (tüm işlev imzaları, `ida_ekran_durum_t`, `ida_ekran_satir_t`, `test_sonar_resim.c` ve `main.c`'nin okuduğu alanlar) korundu; `IDA_EKRAN_HARITA_R = 172u`, `bin_renk[172]`, tarama çizgisi kama durumu, seçici kaplama bayrakları ve B11-güvenli temas işareti yedeği eklendi. |
| `firmware/app/sonar_resim.c` | Boşluksuz tarama çizgisi kama rasterleştiricisi, 32 kademeli renk paleti tablosu, yuvarlak `(240, 240)` panel yerleşimi, 45° menzil etiketleri, seçici bant/etiket yenileme, sade temas halkası + kompakt kerteriz/menzil etiketi, B8/B10/B11 düzeltmeleri. |
| `firmware/araclar/ekran_onizleme/onizleme.c` | Yeni, CMake'siz tek `cc` komutuyla derlenen bağımsız PPM (P6, 480×480, yuvarlak maskeli) önizleme aracı (5 sahne: `1_bos`, `2_ceyrek`, `3_havuz`, `4_acik_su`, `5_temas`). |
| `docs/gorevler/inceleme/W5-kart-ekran-2-rapor.md` | Bu rapor. |

Dokunulmayanlar:
- `IDA_DISPLAY=OFF` iken derlenen hiçbir dosyaya (`firmware/app/main.c`, `firmware/bsp/`, `firmware/CMakeLists.txt` vb.) dokunulmadı; `IDA_DISPLAY=OFF` imajı değişmez (derleme koşulmadığı için doğrulanmadı).
- `core/`, `protocol/`, `sim/`, `web/`, `viz/`, `tests/`, `docs/sozlesmeler/`, `docs/mimari/`, `docs/DURUM.md`, `docs/research/` dizinlerine dokunulmadı.
- `firmware/araclar/sahte_sim.py` değiştirilmedi (5 gradyan/satır akışı artık boşluksuz kama rasterleştirmesiyle sürekli duvar yayı olarak çizilir).
- `firmware/test/test_sonar_resim.c` değiştirilmedi (K35: test yazma/koşturma yok; `sonar_resim.h` dış arayüzü korunduğu için derleme uyumludur).

### Ses hızı alanı hakkında not

`protocol/ida.xml` (`IDA_PING360_HEAD`) ve `core/include/ida/port.h` (`ida_ping360_t`) incelendi: karta simülatörden ses hızı (`ses_hizi` / `sound_speed`) bilgisi gelmemektedir (`ida_ping360_t` yalnız `angle_grad`, `n_samples`, `sample_period`, `tx_duration_us`, `tx_freq_khz`, `gain`, `data[]` taşır). Kural gereği yeni tel mesajı icat edilmedi ve sabit `C=1500 M/S` yazısı ekrandan tamamen kaldırıldı. (Menzil dönüştürme işlevi `ida_ekran_menzil_mm` mevcut sözleşme/test uyumu gereği 1 500 m/s varsayımını korur.)

---

## 2. Tasarım kararları

### 2.1. 32 kademeli renk paleti (`SONAR_PALET_32`) ve ayırıcı kaplama renkleri

Yankı genliği `0–255`, üst 5 bit (`genlik >> 3`) ile Flash'ta tutulan 32 elemanlı `SONAR_PALET_32[32]` RGB565 tablosuna eşlenir (başlangıçta `r->palet[256]` bu tablodan doldurulur):

| Kademe | Genlik | RGB565 | Görsel ton | Kullanım anlamı |
|---|---|---|---|---|
| 0 | 0–7 | `0x0064` | Çok koyu lacivert `(0, 12, 32)` | Arka plan (`RENK_ARKA = 0x0064`) |
| 1–3 | 8–31 | `0x0085` → `0x0109` | Koyu lacivert | Su kolonu / taban gürültüsü |
| 4–7 | 32–63 | `0x014B` → `0x0291` | Derin deniz mavisi | Zayıf saçılma |
| 8–11 | 64–95 | `0x0313` → `0x0CF7` | Mavi-turkuaz | Orta-zayıf yankı |
| 12–15 | 96–127 | `0x1598` → `0x3EF7` | Parlak camgöbeği | Havuz duvarı / yapı yankısı (105–125) |
| 16–19 | 128–159 | `0x5735` → `0xB76C` | Camgöbeği-yeşil → sarı | Güçlü yapı / köşe yankısı |
| 20–27 | 160–223 | `0xD769` → `0xFFB1` | Altın sarı → parlak sarı | Kuvvetli hedef yankısı |
| 28–31 | 224–255 | `0xFFD3` → `0xFFF9` | Sıcak beyaz (`0xFFF9`: `(255,255,200)`) | En yüksek yankı tepeleri |

Özel kaplama renkleri `SONAR_PALET_32[0..31]` ile çakışmayacak biçimde seçildi:
- Tarama çizgisi (`RENK_CIZGI`): `0x8FFF` (parlak camgöbeği-beyaz)
- Temas halkası (`RENK_TEMAS`): `0xFAA6` (mercan-turuncu)
- Temas etiketi metni (`RENK_TEMAS_YAZI`): `0xFF59` (sıcak beyaz) ve 1 px gölge (`RENK_TEMAS_GOLGE`): `0x0021`
- Soluk iç halkalar (`RENK_HALKA`): `0x1A0C`; dış harita çerçevesi (`RENK_DIS_HALKA`): `0x3372`; pruva çentiği (`RENK_PRUVA_OKU`): `0x7EBC`; 45° etiketleri (`RENK_ETIKET`): `0x7D79`.

### 2.2. Dolu kutupsal görüntü (boşluksuz kama rasterleştirmesi ve menzil kutulama)

- **Açı dilimi (kama):** Her gelen satırda, bir önceki açıyla güncel açı arasındaki sektör `[bas, bas + adim)` (saat yönünde `1–20` gradyan, ters taramada saat yönünün tersi `1–20` gradyan; ilk satır veya >20 gradyan sıçramada güncel açı merkezli 2 gradyan) çizilir. Ardışık kamalar `x·c0 − y·s0 ≥ 0` ve `x·c1 − y·s1 < 0` yarı-açık sınırlarıyla tam olarak bitişir: arada boşluk, moiré deliği ya da çift boyama (overdraw) oluşmaz; 5 gradyan/satır akışında bile duvar yayları kesiksiz görünür.
- **Yatay tarama çizgisi rasterleştiricisi:** 18°'ye kadar her dairesel sektör dışbükeydir; her `y` satırı için `[x_lo, x_hi]` aralığı disk sınırı ve iki yarı düzlem kesişimiyle doğrudan (satır başına en çok iki 32-bit bölme) bulunur. Satır boyunca `d² = x² + y²` ve tamsayı yarıçap `r = floor(sqrt(d²))` piksel başına `±1` artımlı güncellenir (iç döngüde bölme ve 64-bit aritmetik yoktur). Tüm döngüler `sat_y <= sat_y_son` ve `sat_x <= sat_x_son` ile yapısal olarak sınırlıdır (B1 dersi).
- **Menzil kutulama (`satir_kutula`):** Gelen en çok `1 200` örnek bölmesiz biriktirici ile `HARITA_R = 172` yarıçap kutusuna (`bin_renk[172]`) indirgenir; her kutuda o yarıçapa düşen örneklerin **en büyük değeri** alınır. `p = 43, 86, 129` menzil halkalarında zayıf yankıda (`tepe < 56`) soluk `RENK_HALKA`, güçlü yankıda (`tepe >= 56`) yankının kendi palet rengi kullanılır; böylece iç halkalar her kamada kendiliğinden korunur ve gerçek yankıyı kesmez.

### 2.3. Yuvarlak 480×480 panele göre yerleşim

Görünür ekran merkezi `(240, 240)`, yarıçapı `240` pikseldir. Bütün metin kutuları en az `16 px` kenar payıyla `r ≤ 224 px` içinde kalacak biçimde yerleştirildi:

| Öğe | Konum (`y` aralığı) | Yazı boyu / genişlik | En uzak köşe yarıçapı `r` |
|---|---|---|---|
| Üst bant satır 1 (bağlantı: `BAGLANTI: AKTIF/IDLE/YOK`) | `y = 22..29` | Ölçek 1 (`5×7`), 16 kar. (`95 px`, ortalanmış) | `≈ 223,2 px < 240` |
| Üst bant satır 2 (menzil: `MENZIL 2.25M` / `MENZIL --`) | `y = 35..49` | Ölçek 2 (`10×14`), 13 kar. (`154 px`, ortalanmış) | `≈ 219,7 px < 240` |
| Harita dairesi + dış çerçeve | Merkez `(240, 240)`, `R = 172` (`y = 68..412`) | İç halkalar `43, 86, 129`; dış çentikler `r = 173..178` (0° pruva vurgulu) | `178 px < 240` |
| 45° menzil etiketleri (`0.56M`, `1.12M`, `1.69M`, `2.25M`) | 50 gradyan ışını boyunca `(272,202)`, `(303,171)`, `(333,141)`, `(364,110)` | Ölçek 1, soluk (`RENK_ETIKET`); içteki 3 etiket saydam, 4. etiket daire dışında | `≈ 206,2 px < 240` |
| Alt bant satır 1 (dip mesafesi: `DIP 1.42M` / `DIP --`) | `y = 422..436` | Ölçek 2 (`10×14`), 11 kar. (`130 px`, ortalanmış) | `≈ 207,1 px < 240` |
| Alt bant satır 2 (sayaçlar: `SAT:15/S ATL:0`) | `y = 444..451` | Ölçek 1 (`5×7`), 18 kar. (`107 px`, ortalanmış) | `≈ 217,8 px < 240` |
| `VERI YOK` durumu | `y = 220..240` (`VERI YOK`, ölçek 3) ve `y = 248..254` (`SONAR BEKLENIYOR`, ölçek 1) | Ortalanmış | `≈ 71 px < 240` |

Yazı tipine `0x5E` (`'^'`) konumunda 4×4 derece halkası (`°`) eklendi; Türkçe harfler mevcut ASCII kalıbını korur.

### 2.4. Temas gösterimi

Yalnız gösterim amaçlıdır (atış kontrol, kilitlenme, nişan çizgisi veya dış çıktı yoktur):
- Temas konumunda yarıçapı `7 px`, içi boş `40` piksellik sade bir halka (`TEMAS_HALKA`, `RENK_TEMAS`) çizilir; merkezdeki gerçek sonar yankısı açık kalır.
- Halkanın hemen yanına harita dairesi içinde (`r ≤ 168 px`) kalacak biçimde en uygun yöne (sağ/sol/alt/üst) küçük bir etiket (örn. `124° 1.05M`, ölçek 1, 1 px koyu gölgeli) yerleştirilir.

### 2.5. B8, B10 ve B11 çözümleri

- **B8 (çizim dilimi > 200 µs):**
  - Eski kodda `dikey_bilesen` her pikselde 64-bit bölme (`__aeabi_ldivmod`) çağırıyor, `satir_basla` ve `kaplama_kur` ise `isaret_yedek_geri` (169 px), `cizgi_geri` (150 px) ve 1 200 örneklik taramayı bütçe dışında çalıştırıp ardından tam 250 piksellik döngüye giriyordu (2. kart denemesindeki 420 aşım ≈ 412 satır).
  - Yeni kodda: iç kama döngüsü tümüyle 32-bit artımlı tamsayıya indirildi; 1 200 örnek bölmesiz kutulanır; `cizgi_geri_adim`, `isaret_geri_adim`, `isaret_tazele_adim` ve `isaret_ciz_adim` tümüyle piksel bütçelidir; `satir_basla` kendi sabit maliyetini (`SATIR_BASLA_MALIYET = 120` bütçe birimi) aynı dilimin bütçesinden düşer. 160 MHz STM32U5A9 üzerinde `EKRAN_BUTCE_PIKSEL = 250` ile en kötü dilimin ~70 µs civarında kalması beklenir (**tahmin; kartta ölçülmedi**).
- **B10 (`VERI YOK` ekranında artık pikseller):**
  - `VERI YOK` geçişinde `temizle_adim`, üst (`y ≤ 49`) ve alt (`y ≥ 422`) bantlara dokunmadan `y ∈ [54, 419]` ve `r ≤ 215 px` dairesinin tamamını `RENK_ARKA` ile temizler. Dış halka (`r = 172`), dış çentikler (`r ≤ 178`) ve 45° dış menzil etiketi (`r ≤ 206,2`) eksiksiz bu alanın içindedir; artık piksel kalmaz. Veri geri gelince süren temizlik tamamlanır, yalnız `VERI YOK` / `SONAR BEKLENIYOR` metinleri silinip çerçeve kurulur.
- **B11 (tarama çizgisi ve temas işaretinin kaplama yenilemede kaybolması):**
  - İkinci çerçeve tamponu eklenmedi (tek tampon korunur).
  - Üst/alt bantlar ve yapısal kaplama yenilenirken tarama çizgisi ve temas işareti **hiç silinmez**.
  - Yeni satır çizilirken eski tarama çizgisi silinmez; kama bitiminde yalnız kama tarafından ezilmemiş (`tampon[yer] == RENK_CIZGI`) eski çizgi pikselleri geri konur ve hemen ardından yeni tarama çizgisi çizilir.
  - Temas konumu değişmemişse ve yeni kama temasın sınırlayıcı kutusuyla kesişmiyorsa temas halkasına ve etiketine hiç dokunulmaz. Kama temas kutusundan geçerse yalnız ezilen piksellerin yeni arka plan rengi yedeğe alınıp temas rengi tazelenir (`isaret_tazele_adim`); işaret hiç bütünüyle silinmez.

---

## 3. Piksel bütçesi hesabı

- Harita yarıçapı: `R = 172 px` → tam daire alanı: $\pi \times 172^2 \approx 92\,941$ piksel.
- Menzil indirgeme: `1 200` örnek → `172` kutu (kutu başına en büyük değer).
- **Test bütçesi** (`test_butce_gercek_hiz`): `600 px/adım × 200 adım/s = 120 000 px/s` → `15 satır/s`'de **`8 000 px/satır`** sınır.
- **Kart bütçesi** (`firmware/app/main.c`, `EKRAN_BUTCE_PIKSEL = 250`): `250 px/adım × 200 adım/s = 50 000 px/s` → `15 satır/s`'de **`3 333 px/satır`**, `10 satır/s`'de **`5 000 px/satır`** sınır.

Satır başına bütçe dökümü (hesap):

| Kalem | 1 grad/satır (15 satır/s) | 5 grad/satır (10 satır/s, `sahte_sim`) | 5 grad/satır (15 satır/s, en yoğun) |
|---|---|---|---|
| `satir_basla` bütçe kesintisi | 120 | 120 | 120 |
| Kama pikselleri ($\pi R^2 \cdot \Delta / 400$) | ≈ 232 | ≈ 1 162 | ≈ 1 162 |
| Tarama çizgisi taşıma (geri + çiz, `2 × 172`) | ≤ 344 | ≤ 344 | ≤ 344 |
| 45° iç etiket yenilemesi (yalnız 30–74 grad, %11 satır) | ≈ 58 (ort.) | ≈ 75 (ort.) | ≈ 75 (ort.) |
| Temas tazeleme (yalnız kama temas kutusunu keserse, ~%5) | ≈ 18 (ort.) | ≈ 30 (ort.) | ≈ 30 (ort.) |
| Üst/alt bant yenilemesi (değişirse, en çok 4 Hz; ≈ 2 600 px/bant) | ≈ 690 (en çok) | ≈ 1 040 (en çok) | ≈ 690 (en çok) |
| **Toplam ortalama / satır** | **≈ 1 462 px/satır** | **≈ 2 771 px/satır** | **≈ 2 421 px/satır** |
| **Saniyede toplam bütçe kullanımı** | **≈ 21 930 px/s** | **≈ 27 710 px/s** | **≈ 36 315 px/s** |
| 120 000 px/s test bütçesine oranı | **%18,3** (5,5× pay) | **%23,1** | **%30,3** |
| 50 000 px/s kart bütçesine oranı | **%43,9** (2,3× pay) | **%55,4** | **%72,6** |

Her iki hızda da (15 satır/s test bütçesi ve gerçek kartın 250 px/adım bütçesi) geniş payla sınırın içinde kalır.

---

## 4. Önizleme aracı derleme ve çalıştırma

`firmware/app/sonar_resim.h` yalnız `core/include/ida/port.h` (ve onun içerdiği `ida/algilama_kaydi.h`, ikisi de donanımsız ISO C11/C17 başlığıdır) kullanır; ek donanım/kart başlığı yoktur.

Depo kökünden tek `cc` komutu:

```sh
cc -std=c11 -O2 -Wall -Wextra -I firmware/app -I core/include \
   firmware/app/sonar_resim.c firmware/araclar/ekran_onizleme/onizleme.c \
   -lm -o onizleme
```

Çalıştırma (örnek çıktı dizini `/tmp/ekran_onizleme` veya yerel bir dizin):

```sh
mkdir -p build/ekran_onizleme && ./onizleme build/ekran_onizleme
```

Üretilen 480×480 P6 PPM dosyaları (yuvarlak panel dışı siyah maskeli): `1_bos.ppm`, `2_ceyrek.ppm`, `3_havuz.ppm`, `4_acik_su.ppm`, `5_temas.ppm`.

---

## 5. Doğrulanamayanlar ve notlar

- **Hiçbir komut çalıştırılmadı:** PC derlemesi (`onizleme.c`, `host-debug`), kart derlemeleri (`IDA_DISPLAY=OFF` bayt eşitliği ve `IDA_DISPLAY=ON` uyarı/yığın denetimi), önizleme PPM çıktıları ve görsel inceleme **doğrulanmadı**.
- **Kart ölçümleri:** B8 için beklenen dilim süresi (~70 µs tahmin) ve B11 için fiziksel panelde titreme durumu STM32U5A9J-DK üzerinde **doğrulanmadı**.
- **`test_sonar_resim.c` notu (K35):** `sonar_resim.h`'deki dış arayüz korunduğu için `test_sonar_resim.c` değişmeden derlenebilir durumdadır (doğrulanmadı). Ancak ileride testler yeniden açıldığında `test_sonar_resim.c` içindeki `piksel_merkez` işlevi eski harita merkezi `(240, 225)` sabitini kullandığından (`test_aci_yonu` için), haritanın yuvarlak panel merkezine `(240, 240)` alınmasına paralel olarak güncellenmesi gerekecektir.
- **Bellek boyutu (tahmin):** `ida_ekran_resim_t` yaklaşık 12 KB (önceki ~9 KB'ye göre +3 KB, SRAM1 `.bss` içinde statik; işlev başına yığın < 128 B, `-Wstack-usage=1024` altında — derleyici çıktısıyla **doğrulanmadı**).

---

## İkinci tur (mimar geri bildirimi üzerine düzeltmeler)

Tarih: 2026-12-01. Yalnız `firmware/app/sonar_resim.h`, `firmware/app/sonar_resim.c` ve bu rapor güncellendi; `firmware/araclar/ekran_onizleme/onizleme.c` (`3_havuz` dahil) değiştirilmedi.

### Ne değişti

1. **Basamaklı duvarların giderilmesi (açısal ara değerleme + yerel radyal hizalama):**
   - Her satırda 1 200'e kadar menzil örneği `HARITA_R = 168` kutuya indirgenip `uint8_t yeni_bin[168]` profilinde tutulur; satır bitiminde `onceki_bin[168]` içine kopyalanır.
   - Kama doldurulurken her piksel için iki yarı-düzlem uzaklığından (`d0`, `d1`, piksel başına yalnız iki 32-bit toplama) kamanın iki kenarı arasındaki açısal oran `u = (d0 << 8) / (d0 + d1) ∈ [0, 256]` hesaplanır.
   - 5 gradyan gibi geniş adımlarda eğik düz duvarlar bir kamada 5–13 piksel radyal kayabildiğinden, `satir_basla` içinde iki ardışık profilin eşleşen baskın yankı tepeleri (`KAYMA_ESIK = 72`, `|Δr| ≤ 16 px`) bulunup `int8_t sat_kayma[168]` tablosu oluşturulur; piksel renginde önceki profil `r − u·sh`, yeni profil `r + (1−u)·sh` konumundan okunup doğrusal karıştırılır (`((256 − u)·v0 + u·v1 + 128) >> 8`). Böylece `u = 0`'da tam önceki satır, `u = 256`'da tam yeni satır değerleri korunurken eğik duvarlar basamaklanmadan düz çizgi olarak birleşir; menzil halkaları geometrik `r` yarıçapında bozulmadan kalır.
   - Önceki satır yoksa (ilk satır ya da `VERI YOK` sonrası), menzil ölçeği değiştiyse, tarama yönü değiştiyse ya da açı farkı normal kama adımını aşıyorsa (`adim_grad > 10` veya `adim_grad > son_adim_grad`, ör. atlanan satır) karışım kapatılır ve düz `bin_renk[r]` kullanılır.
   - Çizilen piksel sayısı ve yapısal döngü sınırları (`sat_y <= sat_y_son`, `sat_x <= sat_x_son`) değişmedi.

2. **Üst ve alt bantların `r ≤ 228 px` dairesi içine çekilmesi:**
   - Harita yarıçapı `172 → 168 px` (42 × 4; iç halkalar `42, 84, 126 px`, dış çerçeve `168 px`), dış çentikler `r = 169..175 px`, `VERI YOK` temizleme bölgesi `y ∈ [62, 414]`, `r ≤ 212 px` yapıldı.
   - Bütün yazıların dört köşesi `(240, 240)` merkezli `228 px` dairesinin içinde kalır (en az `14,5 px` ek pay):

| Öğe | Konum (`x`, `y` aralığı) | En uzak köşe yarıçapı `r` | `228 px` sınırına pay |
|---|---|---|---|
| Üst bant satır 1 (`BAGLANTI: ...`, ölçek 1, 16 kar.) | `x = 192..288`, `y = 32..38` | `213,5 px` | `+14,5 px` |
| Üst bant satır 2 (`MENZIL ...`, ölçek 2, 13 kar.) | `x = 163..319`, `y = 44..57` | `211,3 px` | `+16,7 px` |
| Alt bant satır 1 (`DIP ...`, ölçek 2, 11 kar.) | `x = 175..307`, `y = 417..430` | `201,5 px` | `+26,5 px` |
| Alt bant satır 2 (`SAT:... ATL:...`, ölçek 1, 18 kar.) | `x = 186..294`, `y = 437..443` | `210,1 px` | `+17,9 px` |
| 45° dış menzil etiketi + 2 px dolgu kutusu | `x = 362..400`, `y = 108..118` | `207,4 px` | `+20,6 px` |

3. **Soluk menzil etiketleri ve arka plan dolgusu:**
   - `RENK_ETIKET` daha soluk arduvaz-camgöbeği tona (`0x7D79` → `0x5392`, RGB `(82, 113, 148)`) çekildi.
   - 45° ışını boyunca her etiketin arkasına `RENK_ARKA` renginde, metinden her yönde `2 px` taşan küçük bir dolgu dikdörtgeni (`(tw + 4) × 11 px`) eklendi (içteki üç etikette temas/çizgi pikselleri korunur).
   - En dıştaki halkanın etiketi (`(364, 110)`, dolgu kutusu `[362..400] × [108..118]`) en yakın köşesi `r = 172,5 > 168 px` olacak biçimde harita dairesinin hemen dışında konumlanır.

4. **Tarama çizgisine kısa sönen iz (2 kademeli):**
   - Tek çizgi yedeği yerine 3 yuvalı dairesel iz tamponu (`IDA_EKRAN_IZ_ADET = 3`, `IDA_EKRAN_CIZGI_YEDEK = 172`) kuruldu: güncel çizgi parlak `RENK_CIZGI` (`kademe 0`), gerisindeki 1. çizgi altındaki yankıyla %50 camgöbeği karışımı (`kademe 1`), 2. çizgi %25 soluk karışım (`kademe 2`), 3. adımda orijinal arka plana geri konur.
   - Merkezde yığılmayı önlemek için sönen izler `r ≥ 14 px`'ten (`IZ_IC_BASLANGIC = 14`) başlar; `0→1` geçişinde merkezdeki ilk 14 piksel hemen geri konur. Temas halkası ve etiketi çizginin üstünde kalır (`cizgi_pikseli` temas piksellerine yazmaz). B11 korunur: güncel çizgi hiç silinmeden bir sonraki adımda kademe 1'e soğur.

### Yeni statik bellek kullanımı (`ida_ekran_resim_t`, `.bss`)

Dinamik bellek ayırma yoktur; ek diziler `ida_ekran_resim_t` içinde (`main.c`'de `static`) yer alır:

| Bileşen | 1. tur (bayt) | 2. tur (bayt) | Fark |
|---|---|---|---|
| `bin_renk` (`uint16_t[172]` → `[168]`) | 344 B | 336 B | −8 B |
| `onceki_bin[168]` + `yeni_bin[168]` + `sat_kayma[168]` + ara değerleme alanları | 0 B | ≈ 520 B | +520 B |
| Tarama çizgisi / 3 yuvalı iz yedeği (`iz_yer[3][172]` = 2 064 B, `iz_renk[3][172]` = 1 032 B, durum = 14 B) | 1 080 B | 3 110 B | +2 030 B |
| **Net ek statik bellek** | — | — | **+2 542 B (≈ 2,5 KB)** |

Toplam `ida_ekran_resim_t` tahmini `≈ 14,5 KB` (SRAM1 `.bss`). En büyük yeni yerel çerçeve `kayma_hesapla` (`36 B` dizi, toplam `< 96 B` yığın << `-Wstack-usage=1024`).

### Satır başına piksel bütçesi hesabı (2. tur, `R = 168`, alan ≈ 88 668 px)

| Kalem | 1 grad/satır (15 satır/s) | 5 grad/satır (10 satır/s, `sahte_sim`) | 5 grad/satır (15 satır/s, en yoğun) |
|---|---|---|---|
| `satir_basla` bütçe kesintisi | 120 | 120 | 120 |
| Kama pikselleri (ara değerleme aynı pikselleri boyar) | ≈ 222 | ≈ 1 108 | ≈ 1 108 |
| Tarama çizgisi + 2 sönen iz (`168 + 168 + 154 + 154`) | ≤ 644 | ≤ 644 | ≤ 644 |
| 45° iç etiketler + 2 px dolgu (yalnız 30–74 grad, %11 satır) | ≈ 178 (ort.) | ≈ 178 (ort.) | ≈ 178 (ort.) |
| Temas tazeleme (yalnız kesişirse, ~%5 satır) | ≈ 18 (ort.) | ≈ 30 (ort.) | ≈ 30 (ort.) |
| Üst/alt bant yenilemesi (değişirse, en çok 4 Hz) | ≤ 690 | ≤ 1 040 | ≤ 690 |
| **Toplam ortalama / satır** | **≈ 1 872 px/satır** | **≈ 3 120 px/satır** | **≈ 2 770 px/satır** |
| **Saniyede toplam bütçe kullanımı** | **≈ 28 080 px/s** | **≈ 31 200 px/s** | **≈ 41 550 px/s** |
| 120 000 px/s test bütçesine oranı | **%23,4** (4,3× pay) | **%26,0** | **%34,6** |
| 50 000 px/s kart bütçesine oranı (`main.c`, 250 px/adım) | **%56,2** (1,8× pay) | **%62,4** | **%83,1** |

### Doğrulanamayanlar (2. tur)

Hiçbir komut çalıştırılmadığı için 2. tur değişikliklerinin derlemesi, üretilen yeni önizleme PPM görüntüleri, basamaklı duvarın görsel kapanışı ve kart üzerindeki DWT dilim süresi **doğrulanmadı**.
