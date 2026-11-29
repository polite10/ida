# W5-cekirdek-sol — mimar incelemesi

Tarih: 2026-11-29. İncelenen: `gpt-6.1-sol`'un `is/cekirdek-sol` dalındaki commit edilmemiş değişiklikleri (taban `f4dea25`). İnceleyen: mimar (Claude). Statik inceleme; testler K35 gereği koşturulmadı. Not: oturum yalıtımı başka çalışma ağacına yazmayı engellediği için belge mimarın dalındadır; bulgular `gpt-6.2-sol`'a istem içinde verildi.

## Doğrulananlar

- Değişen dosyalar görev belgesinin izin verdiği yollarla sınırlı. Yeni tarama yürütücüsünde atış kontrolle bağ yok; `TARGET_ALIGN` eklenmedi.
- W5-K71 (`cikti.c`): nötr koşul yalnız kabul edilen, `OK` step dışı çağrılarda (`kabul && !step_ok`) ve etkin acil durdurma ya da kurulu mandalda açılıyor; bu çağrılarda `is_safe = 1` olduğundan `thr_valid = 1` ve sekiz `thr_cmd` sıfır yazılıyor; atışa ilişkin genişletici olay kapısı da bu çağrılarda kapalı kalıyor (kısıtlayan yön). `OK` step davranışı değişmiyor.

## Bulgular (düzeltme turu: `gpt-6.2-sol`)

**S1 — emniyet: `DEPTH_HOLD`'da bağlantı kaybında eski `MANUAL` komutu uygulanmayı sürdürüyor.** Saklı eksenler silahsızlanma, kip değişimi/daraltması, oturum yenilemesi ve `fs ≥ HOLD` ile bırakılıyor. Arıza matrisinde (02 §4.3; `ariza.c` `GCS_1`) `DEPTH_HOLD` yer istasyonu kaybının ilk eşiğinde yalnız `WARN` verir (`SURFACE` 60 s'de). Bu aralıkta son X/Y kuvvet ve Z dikey hız komutu operatör olmadan uygulanır. **Mimar kararı (W5-K72):** yer istasyonu kaybının ilk eşiği (`GCS_1` koşulu, `gor_gcs1_ms`) sağlandığı anda saklı `MANUAL` eksenleri **her kipte** bırakılır; bağlantı geri gelse de yeni bir `MANUAL` komutu kabul edilmeden uygulanmaz. Arıza matrisi ve diğer davranış değişmez.

**S2 — emniyet sınırının gevşemesi: toplam görev süresi acil durdurmada duruyor.** `gorev_yurut.c` acil dönemi `gorev_bas_ns`'e ekleyerek toplam görev süresinden çıkarıyor; toplam süreye bağlı arıza sınırı acil durdurma süresi kadar geç tetiklenir. W5-K27 toplam görev süresinin ve ölü hesap beklemesinin acil durdurmada sayılmaya devam etmesini ister. **Kaynak hata mimarındır:** görev belgesi madde 2 "görev süresine ... eklenmemeli" diye yazmıştı; `W5-kontrol-acil-sol.md` bulgu 2 yalnız öğe süresi ve `HOLD` birikimiyle ilgilidir. Düzeltme: toplam görev süresi eski davranışa döner (acil dönem sayılır); öğe süresi, `HOLD` birikimi ve `DIVE_TO` bandında acil aralığın dışlanması kalır; `gorev_yurut.c` başlık yorumu ve ilgili belgeler buna göre düzelir.

## Düzeltme turunun doğrulaması (mimar; 2026-11-29)

- S1 kapandı: `ida_kon_manual_izle` `GCS_1` etkinken saklı eksenleri her kipte bırakıyor. S2 kapandı: toplam görev süresini kaydıran kod yok; acil aralık yalnız öğe süresi, `HOLD` birikimi ve `DIVE_TO` bandından düşülüyor.
- Mimarın bağımsız derlemesi (geçici dizin, ağsız): `fw-release` 0 uyarı; `host` `ida_core` (Apple Clang, Xcode SDK) 0 uyarı. Windows/MSVC denenmedi; testler koşturulmadı.
- **S3 — açık (küçük; K23 gereği listeye):** `GCS_1` etkinken `HEARTBEAT`'siz gelen yeni `MANUAL` komutu kabul ediliyor ve o çağrının kontrol adımında uygulanıyor; sonraki çağrıda bırakılıyor (komutlar arıza değerlendirmesinden sonra işleniyor ve kabulde bağlantı durumu denetlenmiyor). `HEARTBEAT` olmadan akan `MANUAL` komutları tek adımlık itki darbeleri üretebilir.

## Açık kalanlar (bu turun dışında)

- Windows/MSVC derlemesi denenmedi.
- Davranış hiçbir testle sınanmadı; emniyet değişiklikleri (W5-K71, S1, S2) bağımsız kabul testi olmadan `main`'e birleştirilmez (K20, K35).
- Sol'un bildirdiği test çelişkileri (`test_komut.c` `MANUAL` beklentisi, parametre şeması altın özeti) testler açıldığında test yazarınca ele alınacak.
