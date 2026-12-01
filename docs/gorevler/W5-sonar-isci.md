# W5-sonar-isci: Ping360 sonar hesabının dünya iş parçacığından işçiye taşınması (AB-278, AB-276 (b))

- Kaynak: kullanıcı, 2026-12-01 ("Solün işleri şimdilik neona ver […] testlerini de sonnete ver"). Yazan: Neon (Gemini 4 Neon; komut çalıştıramaz). Derleme, deneme ve test: Claude Sonnet. Sınıf: emniyet dışı (K23).
- Olgu (`docs/olcumler/W5-kart-son-olcum.md`): kartlı (HIL) koşuda sonar açıkken 8 koşunun 8'inde `sim_gecikmesi` ilk 0,1 s'de düşüyor (`çalıştırma geçersiz 0x424`); sonar kapalı 4 koşunun 4'ü geçerli. Dünya iş parçacığındaki sonar adımı p50 ≈ 1,0–1,5 ms, fizik adımı 1,25 ms (çıkarım: sonar adımı dünya döngüsünü geciktiriyor; kanıtlanmadı).
- Dayanak: `docs/mimari/05-sensorler-ve-sonar.md` §2.4.1 (işçi havuzu, değişmez iş paketi, sonucun `t_teslim`'de teslimi), satır 60, 79 (`t_hazır` = işçi sonucunda `t_teslim`), 104 (Ping360 işçide; DVL ve Ping1D dünya iş parçacığında kalır), 398 (`collect`); `sim/sonar/BENIOKU.md`; `sim/sonar/include/ida/sonar/sonar_kumesi.hpp`; `sim/sunucu/src/sunucu.cpp` `sonar_adimi` (≈ satır 2410–2490) ve `sonar_->adim / bosalt / geri_al` çağrıları; W4-K27 (5).

## Kapsam

1. `sim/sonar`: Ping360 ışın izlemesi için tek işçi iş parçacığı (havuz gerekmiyor; bir işçi yeter). Ping başladığında dünya iş parçacığı DEĞİŞMEZ bir iş paketi kurar (o adımın araç pozu, sahne dönüşümleri, sonar ayarı, RNG akış anahtarı ve sayaçları; işçi dünyaya ya da paylaşılan değişken duruma dokunmaz) ve kuyruğa koyar; işçi sonucu hesaplar; sonuç dünya tarafından yalnız sabit, önceden belirlenmiş `t_teslim` sınırında toplanır (05 §2.4.1). Ping1D dünya iş parçacığında kalır.
2. **Belirlenimcilik (bağlayıcı):** sonucun değeri ve teslim edildiği fizik adımı işçinin ne kadar sürdüğünden BAĞIMSIZDIR. SIL'de ve HIL bariyer kipinde dünya `t_teslim` sınırında sonuç hazır değilse BEKLER (çıktı bayt bayt aynı kalır). HIL 1x'te dünya beklemez: sonuç `t_teslim`'de hazır değilse o satır "geç" sayılır, bir sayaç artar (var olan `kayıp`/`seyreltme` sayaçlarından uygununa ya da yeni bir `sonar_gec` sayacına; A3/A6 kataloğunda alan yoksa yalnız kapanış satırına yaz, sözleşmeye alan EKLEME) ve satır bir sonraki uygun sınırda teslim edilir ya da düşürülür (hangisini seçtiğini ve gerekçesini rapora yaz); dünya döngüsü hiçbir koşulda işçiyi beklemek için kontrol periyodunu kaçırmaz.
3. `t_teslim` bugünkü teslim anıyla AYNI seçilir ki SIL çıktısı değişmesin: bugün sonuç pingin bittiği adımda teslim ediliyorsa işçi modeli de aynı adımı hedefler. Bugünkü davranışı koddan oku; raporda adım hesabını yaz.
4. Dünya iş parçacığında bellek ayırma ve kilit YOK (W4-K27 (5)): iş paketi ve sonuç depoları kurulumda ayrılır; dünya ile işçi arasında tek üretici–tek tüketici kilitsiz halka ya da bekleme yalnız `t_teslim` sınırında (SIL/bariyer) koşullu değişkenle. İşçi kapanışta düzgün durur (yıkıcıda `join`); arıza enjeksiyonu (`arm`), `geri_al`, `bosalt`, duraklatma, sıfırlama ve senaryo yeniden yükleme yollarında yarım iş kalmaz.
5. `sim/sunucu/src/sunucu.cpp`'de yalnız `sonar_adimi` çevresinde dar değişiklik; sonar adımı süre ölçümü (`sonar_adim_*`) dünya tarafının harcadığı süreyi ölçmeyi sürdürür, işçinin süresi ayrı sayaçla.
6. `sim/sonar/BENIOKU.md`'ye "İşçi" bölümü.

## Sınır (bağlayıcı)

- SIL çıktısı değişmez: `--sonar` açık ve kapalı koşuların CSV'si ve sonar CSV'si önce/sonra bayt bayt aynı (denetimi Sonnet yapacak; sen kodu buna göre yaz).
- `core/`, `protocol/`, `firmware/`, `web/`, `viz/`, `docs/sozlesmeler/`, `sim/kopru/`, `sim/fizik/`, `sim/a3/`, `sim/kayit/`, `sim/sunucu/src/` altında `sunucu.cpp` dışındaki dosyalar değişmez. Acil durdurma, silahlandırma, atış izni kod yollarına dokunma. Karttaki sonar işleme ve hedef algılama bu işin konusu DEĞİLDİR (K35); yalnız simülatörün sonar ölçümü üretimi.
- C++20; MSVC `/W4` ve Clang uyarısız (örtük daralma, işaretli/işaretsiz karşılaştırma, gölgeleme yok); `std::thread`/`std::atomic`/`std::condition_variable` dışında yeni bağımlılık yok.
- Test yazma (testleri Sonnet yazacak); `docs/DURUM.md`, `docs/research/`, `AGENTS.md`, `docs/gorevler/W5-ortak.md`, `docs/mimari/` yazılmaz.

## Rapor

`docs/gorevler/inceleme/W5-sonar-isci-rapor.md`: tasarım (iş paketi alanları, `t_teslim` hesabı, bekleme/geç kuralı), değişen dosyalar, veri yarışı olmaması için dayandığın kurallar, derlenmediği ve çalıştırılmadığı, Sonnet'in denetlemesi gereken noktalar (özellikle: SIL bayt eşitliği, kapanış, duraklatma, arıza).
