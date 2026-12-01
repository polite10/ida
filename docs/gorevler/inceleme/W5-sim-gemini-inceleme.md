# W5-sim-gemini incelemesi

- İncelenen: `is/sim-gemini` dalı, `fa6962f` (taban `f4dea25`), yalnız `sim/`.
- Yazan: Gemini 4 Neon (komut çalıştırmadan). İnceleyen: `ida-inceleyici` (Claude Opus), 2026-11-29; kodu okuyarak, derlemeden ve test koşturmadan.
- Sınıf: emniyet zincirine dokunur (görev maddeleri 1-4 ve 5a; K21).
- Sonuç: **K21 sınıfında bulgu yok.** 12 bulgu.

## Mimarın derleme denetimi (yalnız derleme; test koşulmadı)

macOS'ta PC tarafının tamamı (Release; `ida_sim` ve test programları dahil, atlanan dizin yok): taban, `is/sim-gemini`, `is/cekirdek-sol` ve ikisinin birleşimi ayrı ayrı 0 hata, 0 derleyici uyarısı. Bağlayıcının yinelenen kitaplık uyarıları tabanda da var. Windows (MSVC) derlemesi **doğrulanmadı**.

## Bulgular ve mimar kararları

| # | Önem | Bulgu (kısa) | Karar |
|---|---|---|---|
| 1 | yüksek | Dalga kapalıyken itici derinliğinde toplama sırası değişti; bit eşitliği iddiası tutmuyor (`dunya.cpp`). Mimar eski/yeni satırı karşılaştırarak doğruladı | Düzeltme turu |
| 2 | orta | A3-K62: `on_denetim_sonucu` `gecti` olayı HIL'de A1 el sıkışmasından önce; A1 kalınca iki olay, iki rapor | Düzeltme turu |
| 3 | orta | Eşzamansız `senaryo/yukle` sürerken A3-K53 yineleme koruması yok | Düzeltme turu; sürerken aynı anahtar aynı `komut_no` ile 202 alır |
| 4 | orta | AB-254'te 202 yanıtı bu uç için sözleşmede tanımlı değil | **Kabul:** A3 1.0.3 notu (bilinçli sapma). Web paneli 202'yi işlemiyordu; mimar düzeltti (aşağıda) |
| 5 | orta (olası) | AB-260'tan kalan iş: büyük senaryo yanıtının kurulması ve gövde çözümü hâlâ G/Ç iş parçacığında; süre ölçülmedi | Açık bulgu (ölçüm gerekir) |
| 6 | düşük-orta | `--sil-hiz 0` senaryo değerini ezemiyor; BENIOKU eski; etkilenen testler raporda eksik | Düzeltme turu |
| 7 | düşük (olası) | Nokta modeli ile ağ modeli arasında 04 §2.4'teki histerezis yok | Açık bulgu |
| 8 | düşük | 04 §2.5'ten dalga sapmaları ve rastgele sayı sayaç ataması belgesiz | Düzeltme turu (yalnız belge) |
| 9 | düşük | `tam_gaz_akimi` tablo uzunluğu doğrulanmıyor | Düzeltme turu |
| 10 | düşük | Başlatma süresi 0 iken arıza bitince ESC nötr beklemiyor | **Karar:** arıza bitiminden sonra süre 0 olsa da en az bir nötr adım; ilk açılış ve arızasız çıktı değişmez |
| 11 | düşük | `itki_carpani` bit indeksini kanal sayıyor (önceden vardı) | Düzeltme turu |
| 12 | düşük | Yalnız kapanışta: komut verilmişken 503; bekleyen adaylar bırakılmıyor | Açık bulgu |

## Düzeltme turu doğrulaması (dar denetim; K21)

Yazan: Gemini 4 Neon (aynı oturum, komut çalıştırmadan). Denetleyen: mimar (Claude); kod farkını okuyarak, test koşturmadan.

- Derleme: `is/sim-gemini` tek başına ve `is/cekirdek-sol` çekirdeğiyle birlikte macOS tam PC derlemesi 0 hata, 0 derleyici uyarısı; atlanan dizin yok. Windows **doğrulanmadı**.
- Yasak dizinler ve test dosyaları değişmedi.
- Bulgu 1, 2, 3, 6, 8, 10, 11: istenen değişiklik kodda var. Bulgu 10'da ilk açılış davranışı tabandakiyle aynı (`kur()` içindeki başlangıç değeri değişmedi). Bulgu 3'te kuyruk dolu yolunda yanıt işlevin içinde yazılıyor; çağıranın erken dönüşüyle eşdeğer. Çalışma davranışı sınanmadı.
- **Bulgu 9 yanlış alarmdı:** `tam_gaz_akimi` uzunluk denetimi `IticiModeliIc::kur` içinde zaten vardı. Eklenen ikinci denetim gereksiz ama zararsız.
- K21 sınıfında yeni bulgu görülmedi.
- **Yeni, K21 sınıfı olmayan yan etki (AB-264):** HIL'de kayıt A1 el sıkışmasından sonra açıldığı için hazırlık sırasındaki olaylar kayda girmiyor. K21 gereği üçüncü tur açılmadı. HIL kaydına dayanan her kabulden önce kapatılmalı.
- Açık bırakılanlar: AB-261 (bulgu 5), AB-262 (bulgu 7), AB-263 (bulgu 12), AB-264.
- Emniyet zincirine dokunduğu için dal, testler açılıp bağımsız kabul testleri yazılmadan `main`'e birleştirilmez (K20, K35).

## Raporun "bilinen test çelişkisi" saydığı 5 madde

İnceleyiciye göre hiçbiri gerileme değil. Not edilecekler:

- `sim/a3/test/test_senaryo.cpp:340` (503 → 202): bulgu 4'teki kararla meşru oldu.
- `tests/butunleme/test_a3_senaryo.cpp:930`: meşru (A3-K77), ama bu test artık geri kurma yolunu sınamıyor. Kabul testi geri kurmayı başka bir kurulum hatasıyla sınamalı.
- Öteki üçü meşru (dalga artık destekleniyor; `gorev_ogesi` ve `sil_azami_hiz` artık yürütülüyor). W5-K38 kaydı güncellenmeli.

## Web paneli düzeltmesi (mimar yazdı, K35)

Panel `senaryo/yukle` için 202'yi başarılı yanıt sayıp yanıtta olmayan `senaryo_ozeti` alanını okuyordu. Düzeltme: `web/src/a3/http.ts`, `web/src/a3/komut.ts` (202'de sonuç asenkron komutlar gibi beklenir), `web/src/paneller/senaryo.ts` (sonucu bilinmeyen yüklemede "Yüklenmedi" denmez; bu yanlışlık önceden de vardı). `npm run denetle` (tip denetimi) geçti; test koşulmadı, tarayıcıda denenmedi. Claude yazdığı için sol incelemesi borcudur.

## İnceleyicinin kapsam dışı bıraktığı ya da yüzeysel geçtiği konular

MSVC derlemesi; `ariza/etkin` yükünde yeni dizgilerin şemaya uyumu; ağ üçgenlerinin yönü ve dalgalı hacim yaklaşımı; dalga hesabının HIL 1x süresine etkisi (ölçülmedi); kayıt kapanışı ve A6 etkileri; güç modeli açıkken sensörlerin nicel doğruluğu; çok sığ suda dispersiyon yakınsaması.

## Kabul testi yazarı için

Yazarın raporundaki madde başı "sınanması gereken durumlar" listeleri geçerlidir. Ek olarak: bulgu 1 (dalgasız ve güç modelsiz koşuların tabanla bit eşitliği), bulgu 3 (yükleme sürerken yineleme), bulgu 10.
