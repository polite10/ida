# W5-ariza-enjeksiyon: panelden arıza enjeksiyonu (A3 arıza uçları, sim tarafı, web paneli)

- Kaynak: kullanıcı, 2026-11-30 ("kalan görevleri tamamla"; "normal yazılımda Sol'ün yapabileceğini Sol'e yaptır"). Durum taraması: senaryo zaman çizelgesinden arıza var; A3 `/arizalar*` uçları ve web paneli yok.
- Yazan: Sol (`gpt-6.2-sol`). İnceleyen: Claude. Sınıf: **emniyet dışı dilim** (K23); aşağıdaki sınır bunu korur.
- Dayanak: `docs/sozlesmeler/A3-web.md` A3-K54, K57, K69, K81–K88, uç tablosu (`/api/v1/arizalar/katalog`, `/arizalar/etkin`, `POST /arizalar`, `POST /arizalar/{fault_id}/kaldir`), `yuk_ariza_etkin`, `ariza_degisti` olayı; `docs/sozlesmeler/A5-senaryo.md` arıza tanımı ve Tablo 3.10; `docs/mimari/08-*.md` §2.5; `sim/sunucu/BENIOKU.md` arıza tablosu.

## Kapsam

1. **A3 uçları** (`sim/a3`, `sim/sunucu`): dört uç sözleşmedeki istek/yanıt biçimleriyle. `POST /arizalar` gövdesindeki `tanim` A5 doğrulayıcısıyla denetlenir (K81); başlangıç yalnız `hemen` ya da ileri bir `sim_zamani` (K83); kimlik `E<n>` (K84); `beklenen_run_id` ve onay kuralları öteki canlı çalıştırma istekleriyle aynı (K54); izleme/canlı olmayan durumda ret (K69, K91).
2. **Dağıtım** (K85): yalnız senaryo zaman çizelgesinin bugün zaten uyguladığı sınıflar, **aynı kod yolundan**: sensör, aktüatör, güç. Elle arıza bir sonraki adım sınırında, dünya iş parçacığında uygulanır (A3-K57); senaryodan gelen arıza da `kaldir` ile kaldırılabilir (K87).
3. **Yayın** (K86): `ariza/etkin` kanalı ve `ariza_degisti` olayı (uygulandı, kaldırıldı, bitti, reddedildi); A6 kaydına bugünkü olay yoluyla girer.
4. **Rastgelelik** (K88): zaman deseni A5 tohumu + `fault_id`'den; duvar saatine bağlı tek şey uygulandığı adımdır.
5. **Web**: yeni "Arızalar" paneli (`web/src/paneller/ariza.ts`, kabuğa kayıt): katalogdan tür ve hedef seçimi, süre, başlangıç (`hemen` / sim zamanı), gönder; etkin arıza listesi (kaynak senaryo/elle, başlangıç ve bitiş adımı) ve "kaldır"; sonuç iletisi komut kaydından (senaryo panelindeki `komutlar.dinle` kalıbı). Sahte A3 sunucusuna (`web/arac/sahte-a3`) aynı uçların en yalın karşılığı.

## Sınır (emniyet dışı kalması için; bağlayıcı)

- Hedefi sanal emniyet girdisi (acil durdurma, fiş, pim), silahlandırma, atış izni ya da fırlatıcı olan elle arıza **kabul edilmez**: 422 `gecersiz_deger`, `ariza_degisti` (reddedildi). Katalog bu hedefleri listelemez. Senaryodan gelen bu tür arızaların bugünkü davranışı DEĞİŞMEZ.
- Bağlantı, protokol ve sistem sınıfları bu dilimde yazılmaz: istek 422 `gecersiz_deger` ve açık bir ileti ("bu sınıf henüz uygulanmadı") ile reddedilir; sessiz kabul yok. Bağlantı emülatörüne dokunma.
- Acil durdurma, silahlandırma, atış izni kod yollarına ve `core/src/atis`'e dokunma. `core/`, `protocol/`, `firmware/`, `viz/`, `docs/sozlesmeler/` değişmez. Sözleşmede olmayan alan ya da uç icat etme; sözleşme belirsizse makul okumayı seç ve rapora yaz.

## Kurallar

- **Test yok (K35):** test yazma, var olan testi değiştirme, test koşturma yok. Derlemeyi mimar yapar.
- Dünya döngüsünde bellek ayırma ve kilit yok (W4-K27 (5)): depolar başlangıçta ayrılır, sınırlar sabittir (etkin arıza ≤ 256).
- C++20; MSVC `/W4` ve Clang uyarısız (örtük daralma, işaretli/işaretsiz karşılaştırma, gölgeleme yok). Web TypeScript strict.
- `sim/sunucu/src/sunucu.cpp` çok büyük: yeni mantığı olabildiğince ayrı dosyada (`ariza_dagitici.{hpp,cpp}`) tut, `sunucu.cpp`'ye yalnız çağrı noktalarını ekle.
- Web'de şu dosyalara DOKUNMA (başka iş düzenliyor): `web/src/a3/emniyet-istek.ts`, `web/src/a3/cerceve.ts`, `web/src/paneller/harita.ts`, `web/src/paneller/durum.ts`.
- Commit yok, dal değiştirme yok, ağ yok.

## Rapor

`docs/gorevler/inceleme/W5-ariza-enjeksiyon-rapor.md`: uç başına durum, hangi arıza türleri katalogda, reddedilenler, sözleşmede seçilen okumalar, doğrulanamayanlar (derleme ve çalıştırma yapılmadı).
