# W5-dalga-hiz: dalga açıkken fizik çekirdeğinin hızlandırılması (AB-269)

- Kaynak: kullanıcı, 2026-12-01 ("bunları hızlı bir şekilde tamamla"); `docs/mimari/acik-bulgular.md` AB-269.
- Yazan: Sol (`gpt-6.2-sol`). İnceleyen: Claude tarafı. Sınıf: **emniyet dışı dilim** (K23).
- Olgu (ölçüm, SIL, bu Mac, makine yüklüyken): `[ortam.dalga]` JONSWAP, hs 0,15 m, tepe periyodu 3 s ile 240 s'lik `scenarios/gorev-acik-su-3b.toml` koşusu yaklaşık 50 dakika sürdü. Dalga kapalıyken aynı koşu gerçek zamandan çok hızlıdır.

## Kapsam

1. Nedeni ölç: dalga açık ve kapalı kısa koşularla (`ida_sim --senaryo … --sil-hiz 0 --csv …`) sürenin nereye gittiğini bul (`sim/fizik/src/dalga.cpp`, `dunya.cpp` `geri_getirici_dalga`, `dalga.yuzey_yuksekligi` / `basinc_yuksekligi` / `yorunge_hizi` çağrı sayıları; örnekleyici ya da sayaçla). Tahmin yazma, ölç.
2. Hızlandır. Öncelik sırası: (a) **sonucu değiştirmeyen** düzenlemeler (adım başına bileşen fazlarının bir kez hesaplanması, yinelenen trigonometrinin ve bellek ayırmanın kaldırılması, aynı noktanın yeniden değerlendirilmemesi); (b) yetmezse sonucu değiştiren ama fiziği bozmayan yaklaşımlar yalnız bir **kalite kademesi** olarak (00 belgesi Ö11; varsayılan değişmez, kademe senaryodan seçilir) ve sayısal farkı ölçülerek.
3. Hedef (tahmin, bağlayıcı değil): bu Mac'te dalga açık SIL koşusu gerçek zamanın en az 2 katı hızında. Ulaşılan değer raporlanır.
4. Hedefe ulaşılırsa `scenarios/gorev-acik-su-3b.toml`'a `[ortam.dalga]` (jonswap, hs 0,15 m, 3 s) eklenir ve senaryonun yüklendiği denetlenir; ulaşılmazsa senaryo değişmez.

## Sınır (bağlayıcı)

- **Dalga kapalıyken çıktı bayt bayt aynı kalır:** `scenarios/z1.toml` ve `scenarios/gorev-acik-su-sil.toml` CSV'leri değişiklikten önce ve sonra karşılaştırılır (`cmp`), sonuç rapora yazılır.
- (a) sınıfı düzenlemede dalga açık CSV de bayt bayt aynı kalmalıdır; kalmıyorsa fark ölçülür ve nedeni yazılır.
- Yalnız `sim/fizik/` (gerekirse kalite kademesi için `sim/senaryo/` ve `sim/sunucu/src/senaryo_plani.cpp`'de en dar ekleme). `sim/sunucu/src/sunucu.cpp`, `sim/a3`, `sim/kopru`, `sim/kayit`, `core/`, `protocol/`, `firmware/`, `web/`, `viz/`, `docs/sozlesmeler/` değişmez. A5'te olmayan senaryo alanı gerekiyorsa yazma; rapora "sözleşme eki gerekir" diye yaz.

## Kurallar

- **Test yok (K35):** test yazma, değiştirme, koşturma yok; derleme ve yukarıdaki koşular serbest.
- C++20; MSVC `/W4` ve Clang uyarısız. Ölçülmemiş süre rakamı yazılmaz.
- `docs/DURUM.md`, `docs/research/`, `AGENTS.md`, `docs/gorevler/W5-ortak.md`, `docs/mimari/` yazılmaz. Commit yok, dal değiştirme yok, ağ yok.

## Rapor

`docs/gorevler/inceleme/W5-dalga-hiz-rapor.md`: önce/sonra süreler (koşu komutlarıyla), sürenin dağılımı, yapılan değişiklikler, bayt karşılaştırmaları, kalan sınır.
