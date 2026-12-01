# W5-sim-gemini: simülatör — inceleme bulguları ve eksik özellikler

Kaynak: karar günlüğü K35. Yazan: Gemini 4 Neon (Antigravity). İnceleyen: mimar (Claude). Sınıf: **emniyet dilimi** (aşama 1 emniyet girdilerine dokunur): testler açılıp bağımsız kabul testi yazılmadan `main`'e birleştirilmez (K20, K35).

Önce `AGENTS.md`, `sim/BENIOKU.md`, `sim/sunucu/BENIOKU.md` ve aşağıda adı geçen raporları oku. Sözleşmeler (`docs/sozlesmeler/`, A1–A8) bağlayıcıdır; mimari belgesiyle çelişirse sözleşme geçerlidir.

## Bağlayıcı kurallar

- **Yalnız sana verilen çalışma klasöründe çalış.** Başka klasöre yazma. Commit, push, dal değiştirme yok.
- **Test yok (K35):** yeni test yazma, var olan testi değiştirme, test ya da simülatör test koşusu yapma (`tests/` ve `*/test/` değişmez). Yalnız derleme denetimi yapabilirsin. Derleme için bağımlılık indirmen gerekiyorsa (vcpkg dahil) indirme, rapora yaz.
- **Dokunulabilen:** `sim/` altı — **`sim/kopru/`, `sim/kayit/` ve `sim/include/ida/a2_wire.h` hariç** — ve rapor `docs/gorevler/inceleme/W5-sim-gemini-rapor.md`. Bir düzeltme `sim/kopru`'da değişiklik gerektiriyorsa yazma, rapora neyin gerektiğini yaz.
- **Dokunulmayan:** `core/`, `protocol/`, `firmware/`, `web/`, `viz/`, `tests/`, `docs/sozlesmeler/`, `docs/mimari/`, `docs/research/`, `.claude/`, `.github/`.
- **Kapsam dışı (kesin):** atış kontrol mantığı, torpido fiziği ya da hareketi, hedef takibi ve hedefleme; kayıt ve tekrar oynatma; kamera hattı; bağlantı ve protokol arıza sınıfları ile bağlantı emülatörü (ayrı iş).
- Kod kuralları: C++20, `CXX_EXTENSIONS OFF`, uyarı hatadır (Apple Clang ve MSVC `/W4 /WX /analyze`); dünya döngüsünde bellek ayırma ve kilit ekleme (var olan kurallar: `sim/sunucu/BENIOKU.md`). Aynı tohumla belirlenimcilik korunur. Bir özellik kapalıyken (varsayılan) çıktı bugünküyle aynı kalmalı.
- Ölçülmemiş süre ya da yük rakamını ölçülmüş gibi yazma. Emin olmadığın şeyi "doğrulanmadı" diye yaz.

## Aşama 1 — inceleme bulguları (sırayla; hepsi bitmeden aşama 2'ye geçme)

1. **`docs/gorevler/inceleme/W5-a3-senaryo-sol.md` bulgu 1 (K21, kritik):** `sifirla`, yüklü senaryonun değişmez görüntüsünden (araç dosyası ve manifest dahil gerekli kaynaklarla) dünya kurmalı; diskteki değişiklik yalnız açık yükleme ile alınmalı (A3-K67).
2. **Aynı raporun sonundaki AB-260 notu (K21, geç uygulama yolu):** canlı çalıştırmada senaryo dosyası okuma ve ayrıştırma, acil durdurma isteğini okuyan A3 G/Ç iş parçacığını bekletmemeli. W5-K55…K59 ve K64…K67 kararlarını (`docs/gorevler/W5-ortak.md`) bozma.
3. **Aynı rapor bulgu 2, 3, 4:** yükleme adayı bütün bağımlılıklarıyla dondurulmalı; `on_denetim_sonucu` olayı üretilmeli (A3-K62); yerleşik senaryoda yapılmamış denetime `gecti` yazılmamalı. (Bulgu 5 test derleme dosyasıdır; yapma.)
4. **`docs/gorevler/inceleme/W4-duraklat-sol.md` bulgu 1:** duraklat/adımla çevrimlerinde köprüde bekleyen komut sayısı sınırı korunmalı (W4-K30); daraltıcı komutların ayrı yolu bozulmamalı. (Bulgu 2 testtir; yapma.)

5a. **Aynı a3-senaryo raporunun sonundaki öneri (kritik, K21 değil):** `docs/mimari/acik-bulgular.md` AB-254 (yükleme beklemesinde yanlış `mesgul` sonucu), AB-256 (başarısız yüklemede durum değişmesi; A3-K77) ve AB-259 (A3-K117; `emniyet_rev_doydu` olayının dünya başına yinelenmesi). Açık bulgu kaydını değiştirme; kapanışı rapora yaz.

Her bulguyu kodda doğrula; katılmıyorsan gerekçesini rapora yaz.

## Aşama 2 — eksik simülatör özellikleri (aşama 1 bittikten sonra, sırayla)

Bugün başlamadan reddedilenler listesi `sim/sunucu/BENIOKU.md`'dedir.

5. **Aktüatör ve güç arızaları** (A5 Tablo 3.10-A): `aktuator/esc_sinyal_kaybi`, `guc/ic_direnc_artisi`, `guc/bara_kopmasi`; gereken en küçük güç modeli `docs/mimari/04-simulator-cekirdegi.md`'ye göre. Güç modeli kapalıyken ya da senaryo kullanmazken çıktı bugünküyle aynı kalır.
6. **Dalga** (`ortam.dalga`, A5; fizik 04): fizikte dalga kuvveti ve A2'ye gönderilen dalga bileşenleri. Dalga `yok` iken çıktı bugünküyle aynı kalır.
7. **Koşul `gorev_ogesi`** (A5 §3.10) ve senaryonun `calistirma.sil_hiz_carpani` / `sil_azami_hiz` alanlarının uygulanması (komut satırı `--sil-hiz` önceliklidir: W5-K38).

## Rapor

Her madde için: ne değişti (dosya:satır), hangi derleme gerçekten koşturuldu ve sonucu, var olan testlerle bilinen çelişkiler, kabul testi yazarının sınaması gereken durumlar, doğrulanmamış varsayımlar, yapılmayanlar ve nedeni. Koşturulmamış hiçbir şeyi "geçti" yazma.
