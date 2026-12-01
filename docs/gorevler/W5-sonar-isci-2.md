# W5-sonar-isci-2: Ping1D hesabının da işçi iş parçacığına taşınması

- Kaynak: kullanıcı, 2026-12-01 ("bütün adımları tamamlamış ol"); `docs/gorevler/inceleme/W5-sonar-isci-rapor.md` "Derleme, deneme ve test (Claude Sonnet)" bölümü.
- Mimar kararı (2026-12-01; ölçüme dayanır): `docs/mimari/05-sensorler-ve-sonar.md` satır 104'ün "Ping1D dünya iş parçacığında kalır" hükmünden sapılır. Ölçüm (kart, 600 s, tek koşular): Ping360 işçiye alındıktan sonra yalnız Ping360 açıkken koşu geçerli (`0x0`); yalnız Ping1D açıkken geçersiz; Ping1D dünya adımı p50 ≈ 0,6–0,9 ms, p99 ≈ 1,4–2,0 ms (5000 ışın, 20 Hz).
- Yazan: Sol (`gpt-6.2-sol`). Derleme, deneme, test, kart ölçümü: Claude Sonnet. Sınıf: emniyet dışı (K23).

## Kapsam

1. `sim/sonar/src/sonar_kumesi.cpp` (ve gerekiyorsa `demet.*`, `sonar_kumesi.hpp`): Ping1D ışın hesabı, Ping360 için kurulmuş AYNI işçi ve iş paketi mekanizmasına alınır: ping anında dünya iş parçacığı değişmez iş paketini kurar (poz, sahne dönüşümleri, ayar, RNG akış anahtarı ve sayaçları; havada kararı ve ışın sayısı ping anında dünyada verilir: Ping360'ta yapılan düzeltmeyle aynı ilke), sonuç sabit `t_teslim`/`t_hazir` sınırında toplanır. SIL ve HIL bariyer kipinde dünya sınırda bekler; HIL 1x'te beklemez ("geç" sayacı; satır sonradan teslim edilmez).
2. `t_teslim` bugünkü Ping1D teslim adımıyla AYNI seçilir; kayıt sırası (aynı adımda Ping1D ve Ping360 kayıtlarının birbirine göre sırası) değişmez.
3. Tek işçi iki sonar türünün işlerini sırayla yürütür; iş kuyruğu sınırlıdır ve kurulumda ayrılır. İki işin aynı sınırda bitmesi gerektiğinde bariyer beklemesi ikisini de kapsar.
4. `sim/sonar/BENIOKU.md` "İşçi" bölümü güncellenir.

## Sınır (bağlayıcı)

- SIL çıktısı bayt bayt aynı: `.csv`, `.sonar.csv` ve kapanış satırındaki sayaçlar (yalnız süre ölçümü alanları değişebilir); işçi yapay yavaşlatılsa da (`SonarKumesiAyari::isci_yapay_gecikme_us`).
- Dünya iş parçacığında bellek ayırma ve kilit yok (W4-K27 (5)); paylaşılan her değişken atomik, kilitli ya da tek sahipli.
- Yalnız `sim/sonar/` (ve gerekiyorsa `sim/sunucu/src/sunucu.cpp`'de `sonar_adimi` çevresinde dar değişiklik). `core/`, `protocol/`, `firmware/`, `web/`, `viz/`, `docs/sozlesmeler/`, `docs/mimari/`, `sim/kopru/`, `sim/fizik/`, `sim/a3/`, `sim/kayit/` değişmez. Karttaki sonar işleme ve hedef algılama bu işin konusu DEĞİL (K35). Acil durdurma, silahlandırma, atış izni yollarına dokunma.
- C++20; MSVC `/W4` ve Clang uyarısız.

## Kurallar

Test yazma (Sonnet yazacak); var olan `sim.sonar.*` testlerini değiştirme. Derleme ve yukarıdaki bayt karşılaştırması serbest ve beklenir: değişiklikten ÖNCE derlediğin ikiliyi sakla; `scenarios/sonar-havuz.toml --sonar`, `scenarios/sonar-acik-su.toml --sonar`, `scenarios/gorev-acik-su-sil.toml --sonar` (`--sil-hiz 0 --csv <yol>`) çıktılarını önce/sonra `cmp` et. `docs/DURUM.md`, `docs/research/`, `AGENTS.md`, `docs/gorevler/W5-ortak.md` yazılmaz. Commit yok, ağ yok.

## Rapor

`docs/gorevler/inceleme/W5-sonar-isci-2-rapor.md`: iş paketi alanları, `t_teslim` hesabı, `cmp` tablosu, dünya tarafı sonar adımı süresi (önce/sonra, `--gunluk 2` kapanış satırından; ölçüm, bu Mac), paylaşılan değişkenler, doğrulanamayanlar (kart, Windows).
