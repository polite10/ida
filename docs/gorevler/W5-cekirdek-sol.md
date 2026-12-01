# W5-cekirdek-sol: ortak çekirdek — inceleme bulguları ve kalan görev öğeleri

Kaynak: karar günlüğü K35. Yazan: `gpt-6.1-sol` (Codex). İnceleyen: mimar (Claude). Sınıf: **emniyet dilimi** (acil durdurma): testler açılıp bağımsız kabul testi yazılmadan `main`'e birleştirilmez (K20, K35).

## Bağlayıcı kurallar

- **Test yok (K35):** yeni test yazma, var olan testi değiştirme ve test koşturma yok (`tests/`, `core/test/`, `protocol/ida_link/test/` değişmez). Davranış değişikliği var olan bir testle çelişecekse testi değiştirme; rapora yaz. Derleme denetimi yapabilirsin (yalnız derleme; bağlanan test programı çalıştırılmaz). Ağ erişimin yoktur.
- **Dokunulabilen:** `core/src/{cerceve,gorev,gudum,kontrol,kestirim,param}/`, gerekiyorsa `core/BENIOKU.md` ve `core/TASARIM.md`; rapor `docs/gorevler/inceleme/W5-cekirdek-sol-rapor.md`.
- **Dokunulmayan:** `core/src/atis/**`, `core/src/sonar/**`, `core/include/ida/port.h` ve diğer A4 arayüzü, `protocol/`, `sim/`, `firmware/`, `web/`, `viz/`, `scenarios/`, `docs/sozlesmeler/`, `docs/mimari/`, `docs/research/`.
- **Kapsam dışı (kesin):** atış kontrolle her türlü bağ; görev hiçbir koşulda silahlandırma, atış izni ya da `FC_*` komutu üretmez; hedefe yönelme, hizalanma, hedefleme ve atış ölçütü yazılmaz; `TARGET_ALIGN` (8) reddedilmeye devam eder; sonar verisinden algılama kaydı üretilmez.
- Kod kuralları `docs/gorevler/W3-ortak.md` ortak kurallarıdır (ISO C17, `malloc` yok, uyarı hatadır; Apple Clang, MSVC `/W4 /WX /analyze`, arm-none-eabi-gcc). Küçük belirsizlikte makul okumayı seç ve rapora yaz; bir kural bu sınırlarla uygulanamıyorsa dur ve nedeni yaz.
- Commit, push, dal değiştirme yok.

## Aşama 1 — inceleme bulguları (sırayla; hepsi kapanmadan aşama 2'ye geçme)

1. **W5-K71 — acil durdurmada geçerli nötr çıktı** (`docs/gorevler/inceleme/W5-kontrol-acil-sol.md` bulgu 1; K21, kritik). Kural (A4-K55/K56'nın küçük sürüm eki, mimar kararı; belge güncellemesini mimar yapar):
   - Acil durdurmanın etkin değerinin görüldüğü andan **kalkış adımına** (etkin değer gevşekken tamamlanan ilk `IDA_RC_OK` step) kadar, kabul edilen her çağrının sonunda platformda yürürlükte olan sürekli komut nötr olmalıdır. Bu penceredeki `IDA_RC_OK` tick (zaman çerçeveli ve ızgara) ve `IDA_RC_IMU_REJECTED` step **`thr_valid = 1`, `is_safe = 1`, sekiz `thr_cmd = 0.0f`** verir. Silah ve kip değişmez.
   - Pencere dışında tick ve `IMU_REJECTED` davranışı aynen kalır (`is_safe` yalnız A4-K55'in öteki koşulları; `thr_valid = is_safe`).
   - `IDA_RC_OK` step'in davranışı değişmez: `is_safe` acil durdurmayı saymaz (W5-K27 (d)). Hata dönüşü `thr_valid = 0` taşır.
   - Acil durdurma reddedilen ya da `out = NULL` bir çağrıda başlamış olabilir; pencere o andan sayılır.
   - Başvuru: `is/sol-acil-notr` dalında koşturulmamış bir test taslağı vardır; onu okuyabilirsin ama kopyalama ve değiştirme.
2. **Görev süresi ve ilerleme** (aynı rapor, bulgu 2): acil durdurmada geçen süre görev süresine ve `HOLD` birikimine eklenmemeli.
3. **Kestirim** (`docs/gorevler/inceleme/W5-kestirim-yatay-sol.md`, bulgu 1 ve 2): GNSS'e sıfırlamada montaj kolunun belirsizlik katkısı ve çapraz kovaryans korunmalı; Ping1D ölçümü ölçüm anındaki yönelimle düşeye izdüşürülmeli.

Bulguyu körü körüne uygulama: kodda doğrula; katılmıyorsan gerekçesini rapora yaz.

## Aşama 2 — kalan görev öğeleri (aşama 1 bittikten sonra)

Temel: `docs/gorevler/W5-gorev-yurutucu.md`, `docs/mimari/02-ortak-cekirdek.md` §2.4 ve §2.6, `docs/sozlesmeler/A4-port.md` (A4-K49, K51), A1 Tablo 3.6a. Sözleşme ile mimari çelişirse sözleşme geçerlidir.

4. **`SCAN_LINES` ve `SCAN_POINT` yürütücüleri:** yalnız güdüm deseni (hat aralığı, hız sınırı, dönüşler; noktada istasyon tutma ve tam tur). Sonar verisiyle karar verilmez. Arayüze alan eklenmez (`scan_leg_active` sözleşmede yoksa üretme, rapora yaz). Desen parametreleri sabit ve adlıdır; ölçülmemiş değerleri "tahmin" diye yaz.
5. **`MANUAL` komutu** (A4-K49): `MANUAL` kipinde eksenler `tau_max_manual` ile ölçeklenir; kip ve arıza matrisi, acil durdurma ve itki kapıları aynen geçerlidir.

## Rapor

Her madde için: ne değişti (dosya:satır), hangi derleme denetimi gerçekten koşturuldu ve sonucu, var olan testlerle bilinen çelişkiler, kabul testi yazarının sınaması gereken durumlar, doğrulanmamış varsayımlar. Koşturulmamış hiçbir şeyi "geçti" yazma.
