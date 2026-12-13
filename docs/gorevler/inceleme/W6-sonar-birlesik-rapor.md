# W6-sonar-birlesik uygulama raporu

Görev belgesi: `docs/gorevler/W6-sonar-birlesik.md` (sınıf: emniyet dışı, yalnız gösterim).

> **Doğrulama durumu:** Bu oturumda kullanıcı talimatı gereği **hiçbir kabuk komutu, derleme (`npm run denetle`, `node arac/derle.mjs`), birim testi (`npm test`) ya da canlı `ida_sim` denemesi koşturulmamıştır**. Katı TypeScript tip denetimi, derleme, birim testleri, tarayıcı düzeni (1440×900 ve 1280×720) ve canlı doğrulama başka bir oturumda çalıştırılacaktır (**doğrulanmadı**).

## 1. Değişen, eklenen ve silinecek dosyalar

Eklenen dosyalar:
- `web/src/paneller/sonar-eko-hesap.ts` — Ping1D eko şeridinin DOM'suz saf hesap modülü: eksen çentik adımı ve çentikleri (`eksenCentikAdimi`, `eksenCentikleri`, `zamanCentikAdimi`), histerezisli otomatik menzil penceresi (`otomatikMenzilPenceresi`), üç renk paleti (`paletRgbTablosu`, `paletRgbaLut`, `paletParlaklik`, `paletCssGradyan`), veri boşluğu ölçütü (`veriBosluguOlcutu`, `satirBosMu`), şiddet eşik/kazanç dönüşümü (`ekoSiddetUygula`), menzil↔piksel ve profil indisi dönüşümleri (`degerdenPiksele`, `pikseldenDegere`, `profilOrnekIndisi`, `tahminiProfilMenzili`, `ping1dTabanGecerli`) ve sabit boyutlu ping geçmişi halkası (`EkoGecmisHalkasi`).
- `web/test/sonar-eko-hesap.test.ts` — `node:test` + `node:assert/strict` ile birim testleri (çentik adımları, histerezisli otomatik pencere, üç paletin boyutu/uç renkleri/RGBA uyumu/tekdüzelik özellikleri, veri boşluğu ölçütü, menzil↔piksel tersinirliği ve `EkoGecmisHalkasi`).
- `docs/gorevler/inceleme/W6-sonar-birlesik-rapor.md` — Bu rapor.

Değişen dosyalar:
- `web/src/ortak/kabuk.ts` — Panel 11 (`'sonar-harita'`) `PanelAdi` birleşiminden ve `PANELLER` dizisinden kaldırıldı; 10 panel eski sıra ve adlarıyla korundu (`sonar` açıklaması birleşik içeriğe güncellendi).
- `web/arac/derle.mjs` — `PANELLER` derleme girişlerinden `'sonar-harita'` kaldırıldı; `sayfalariKopyala` işlevi `PANELLER` dışındaki `.html` dosyalarını `dist/panel/` altına kopyalamayacak biçimde süzgeçlendi.
- `web/src/paneller/sonar-harita.ts` — Tek başına `panelBaslat('sonar-harita', ...)` sayfa girişi kaldırıldı; `kur(kapsayici, bagimliliklar)` işlevini dışa aktaran bileşene dönüştürüldü (`SonarHaritaBagimliliklari`, `SonarHaritaBileseni`). Sağdaki eski yüzen kart kaldırılarak denetimler (konum kaynağı, birleştirme, `Katmanlar ▾` ve `Görüntü ▾` açılır menüleri, Sığdır, Aracı izle, Temizle, PNG) üst sıkışık çubuğa alındı; `paletAyarla` ile ortak renk paleti paylaşımı eklendi; `sigdirAyarla` ve kuzey oku sağ kenar payı yeni kart geometrisine uyarlandı. Sol incelemesindeki tüm düzeltmeler (bekleme kuyruğu, geçersiz kestirim, kayıttan izleme geri/ileri sarma, yol noktalarını izlemede gizleme, sıfır ayırmalı sıcak yol) korundu.
- `web/src/paneller/sonar.ts` — Birleşik Sonar sayfası: üst sırada yan yana iki eşit kart (`Ping360 · kutupsal tarama` ve gömülü `Taban haritası`), alt sırada tam genişlik `Ping1D · eko şeridi` ve sağında dar `Okumalar` sütunu. Kaydırmalı şelale, etiketli eksenler, Menzil/Derinlik ölçek kipi, otomatik/sabit menzil penceresi, şelale üstüne bindirilmiş taban izi, A-kapsamı, dikey 0–255 renk çubuğu, kazanç/eşik/süre/palet/Dondur denetimleri, fare imleç okuması ve Ping1D/Ping360/Harita kartlarında `VERİ YOK · n s` rozetleri eklendi; AB-304 (c) kapsamında Ping360 veri yokken `"Satır hızı"` `"—"` olarak sıfırlanır.
- `web/src/ortak/tema.css` — Yeni sonar ve eko şeridi renkleri `:root` CSS değişkenleri olarak tanımlandı (`--sonar-zemin`, `--sonar-zemin-ic`, `--sonar-izgara`, `--sonar-izgara-guclu`, `--sonar-taban-izi`, `--sonar-taban-dusuk`, `--sonar-taban-golge`, `--sonar-arac-cizgi`, `--sonar-akapsam-dolgu`, `--sonar-akapsam-cizgi`, `--sonar-imlec`, `--sonar-esik-cizgi`).
- `web/src/ortak/dom.ts` — Yeni CSS değişkenlerinin yedek değerleri `RENK_YEDEK` tablosuna eklendi.
- `web/src/ortak/paneller.css` — Eski `.sonar-duzen` kuralları 1440×900 ve 1280×720'de dikey kaydırmasız sığacak esnek CSS Grid yerleşimiyle (`.icerik.sonar-sayfa`, `.sonar-duzen`, `.sonar-ust`, `.sonar-alt`), harita üst araç çubuğu / açılır menüleri (`.sh-arac-cubugu`, `.sonar-acilir`), eko şeridi denetim çubuğu (`.sonar-eko-denetim`) ve dar okuma sütunu (`.sonar-okuma-govde`, `.sonar-hero`, `.sonar-guven-satir`, `.veri-yok-soluk`) stilleriyle değiştirildi.
- `web/BENIOKU.md` — "Sonar haritası (Panel 11)" paragrafı kaldırıldı; yerine birleşik "Sonar (Panel 04)" paragrafı eklendi.

Silinmesi gereken dosya (bu oturumda silinemedi):
- `web/sayfalar/panel/sonar-harita.html` — Bu oturumda kabuk komutu yasak olduğu ve dosya silme aracı bulunmadığı için diskten kaldırılamadı. Derleme betiğindeki (`web/arac/derle.mjs` `sayfalariKopyala`) süzgeç sayesinde `dist/panel/sonar-harita.html` üretilmez; derlemeyi yürüten oturum `web/sayfalar/panel/sonar-harita.html` dosyasını silmelidir.

Değiştirilmeyen dosyalar:
- `web/src/paneller/sonar-harita-hesap.ts` ve `web/test/sonar-harita-hesap.test.ts` (değişmedi).
- Kapsam dışı / yasaklı dosyalar (`atis.ts`, `emniyet.ts`, `elle-kumanda.ts`, `gorev-yukle.ts`, `ortak/emniyet.ts`, `a3/emniyet-istek.ts`, `sim/`, `core/`, `firmware/`, `protocol/`, sözleşmeler) açılmadı ve değiştirilmedi.
- Panel sayısını ya da sekmeleri sınayan var olan bir test dosyası bulunamadı (`W6-sonar-harita` raporuna göre de Panel 11 eklenirken mevcut testlerde değişiklik gerekmemişti; yine de `web/test/` dizini kabuksuz listelenemediği için **doğrulanmadı**).

## 2. Yerleşim ve öğe → işlev eşlemesi

- **Sayfa iskeleti (`web/src/paneller/sonar.ts`, `web/src/ortak/paneller.css`):**
  - `.icerik.sonar-sayfa` + `.sonar-duzen` (`grid-template-rows: minmax(0, 1.08fr) minmax(0, 1fr)`): 1440×900 ve 1280×720'de görünür yüksekliği üst ve alt sıraya esnek paylaştırır; `max-width: 1020px` altında tek sütuna ve kaydırılabilir yerleşime düşer.
  - `.sonar-ust` (`1fr 1fr`): `Ping360 · kutupsal tarama` (`p360Kart`, `p360Ciz`) ve `Taban haritası` (`haritaKart`, `tabanHaritasiKur`).
  - `.sonar-alt` (`minmax(0, 1fr) minmax(248px, 286px)`): `Ping1D · eko şeridi` (`p1dKart`, `p1dCiz`) ve dar okuma sütunu (`okKart`).
- **Taban haritası bileşeni (`web/src/paneller/sonar-harita.ts`):**
  - `kur(kapsayici, bagimliliklar)`: üst araç çubuğu (`aracCubugu`: konum kaynağı, birleştirme, `katmanAcilir`, `goruntuAcilir`, `sigdir`, `takip`, `temizle`, `pngIndir`), tuval (`ciz`, `izgaraGoruntusunuGuncelle`), yüzen yakınlaştırma (`+`/`−`), kompakt lejant ve imleç okuması.
  - Dışa açık yöntemler: `paletAyarla`, `dondurAyarla`, `yenidenCiz`.
- **Ping1D profesyonel eko şeridi (`web/src/paneller/sonar.ts` + `web/src/paneller/sonar-eko-hesap.ts`):**
  - **Kaydırmalı şelale:** `selaleKanvas` (900×256 halka sütun tuvali) + `selaleArtirimliEkle` (her pingde yalnızca yeni sütun `sutunYaz` / boşluk varsa `sutunSil`, tam yeniden çizim yok) + `selaleTamYenidenCiz` (yalnız ölçek/pencere/palet/eşik/kazanç/kip değişiminde veya geri sarmada `EkoGecmisHalkasi`'ndan tam yeniden çizim).
  - **Eksenler ve kılavuz çizgileri:** `p1dCiz` içinde `eksenCentikAdimi`, `eksenCentikleri`, `zamanCentikAdimi`, `degerdenPiksele`.
  - **Menzil / Derinlik ölçek kipi:** `olcekKipiSec` (`btnMenzil` / `btnDerinlik`); derinlik kipinde araç derinliği çizgisi (`C.aracCizgi`) hem şelalede hem A-kapsamında çizilir.
  - **Otomatik / sabit menzil penceresi:** `pencereGuncelle` + `otomatikMenzilPenceresi` (histerezisli: büyüme `0,88`, küçülme `0,72`, pay `1,25`; sabit seçenekler `5 / 10 / 20 / 50 m`).
  - **Taban izi:** `p1dCiz` 4. bölüm — şelalenin üstüne bindirilir (eski ayrı çizgi grafik kaldırıldı); `guven < GUVEN_DUSUK_ESIGI` (`0,5`) iken kesikli ve soluk, `ping1dTabanGecerli` `false` veya veri boşluğunda çizilmez.
  - **Renk paletleri ve dikey renk çubuğu:** `paletRgbTablosu` / `paletRgbaLut` (`iskandil` varsayılan, `kehribar`, `gri`); `paletSec` değişiminde Ping1D, Ping360 (`kutupYenidenRenklendir` — ham yoğunluk `kutupHam` tamponundan kayıpsız) ve Taban haritası (`tabanHaritasi.paletAyarla`) eşzamanlı güncellenir. Dikey 0–255 renk çubuğu `p1dCiz` 6. bölümde çizilir (uydurma dB yok).
  - **A-kapsamı:** `p1dCiz` 5. bölüm — şelalenin sağ kenarına bitişik, aynı dikey eksen üzerinde son pingin şiddet–menzil eğrisi, eşik çizgisi ve taban tespiti yatay işareti.
  - **Veri boşluğu ve `VERİ YOK · n s`:** `veriBosluguGuncelle` + `veriBosluguOlcutu` + `HizIzleyici` (Ping1D, Ping360 ve Harita kartları). Ping1D'de veri kesildiğinde şelale sağa boş (zemin rengi) sütun kaydırır, taban izi kesilir, okuma bloğu soluklaşır (`veri-yok-soluk`) ve hızlar `"—"` olur. Ping360'ta havada (tümü sıfır `satirBosMu`) veya kayıp satırlarda `VERİ YOK` rozeti çıkar ve `"Satır hızı"` `"—"` olur (AB-304 (c)).
  - **Görüntü denetimleri:** `ekoDenetim` — `Menzil/Derinlik`, `Menzil` penceresi, `Süre` (`30 s / 60 s / 2 dk / 5 dk`), `Palet`, `Kazanç` (`0,5–3,0×`), `Eşik` (`0–200`), `Dondur` (`p1dDondurCip`, akış `EkoGecmisHalkasi`'nda birikmeyi sürdürür).
  - **Okuma sütunu:** `p1dOkumaBlok` (büyük rakamla dibe mesafe, taban derinliği + araç derinliği, güven çubuğu %, ping hızı, ses hızı, frekans, darbe) ve ayrı `p360OkumaBlok` (açı, menzil, satır hızı, düşen / geçersiz).
  - **İmleç okuması:** `p1dKanvas` `pointermove` / `pointerleave` + `imlecMetniGuncelle` (`pikseldenDegere`, `gecmis.enYakinDizin`, `profilOrnekIndisi`) ve `p1dCiz` 7. bölümde çapraz çizgi.

## 3. Veri kaynakları ve sözleşme sınırları

`web/src/a3/katalog.ts` (dondurulmuş A3 1.1) ve mevcut `web/src/paneller/sonar.ts` kullanımına göre:
- **`sonar/ping1d` (`YukPing1d`):**
  - Darbe gönderim zamanı: `c.baslik.t_ns` (A3-K26 `gonderim`).
  - Profil örnekleri (0–255, en çok 200 bayt): `c.yuk.profil` (`Uint8Array`).
  - Dibe mesafe (m): `c.yuk.mesafe_m` (`number | null`; `VALID = 0` ya da yankı yoksa `null`).
  - Güven ([0, 1]): `c.yuk.guven` (`0–100 %` olarak gösterilir; düşük güven eşiği `GUVEN_DUSUK_ESIGI = 0,5`).
  - Geçerlilik bayrağı: `c.yuk.flags & 1` (`bit0 = geçerli`; yüzeyde havada veya `yanlis_gecerlilik` / `kendini_bildiren` arızalarında `0`).
  - **Profil menzil penceresi sınırı:** `YukPing1d` profilin başlangıç/uzunluk (`scan_start`, `scan_length`) alanlarını taşımaz (`sonar.ts:7–9`, `katalog.ts:1251–1284`). Eko şeridi, `sim/sonar/include/ida/sonar/ayarlar.hpp` (`oto_menzil_carpani = 1.5`, `scan_length = 5.0`) ve `web/arac/sahte-a3/dunya.ts:1526` ile uyumlu olarak profil menzilini `tahminiProfilMenzili(mesafe_m, onceki)` (`1,5 × mesafe_m`, `[0,5; 100] m` aralığında; geçersizde son bilinen ya da `5,0 m`) ile kestirir.
- **`sonar/ping360` (`YukPing360`):**
  - Zaman: `c.baslik.t_ns` (`gonderim`), düşme bayrağı: `c.baslik.bayraklar & BAYRAK.ONCESINDE_DUSME`.
  - Açı: `c.yuk.aci_grad` (0–399 grad), örnekler: `c.yuk.ornekler`, örnek sayısı: `c.yuk.n_ornek`, periyot: `c.yuk.ornek_periyodu` (25 ns), ses hızı: `c.yuk.ses_hizi_mps`, frekans: `c.yuk.frekans_khz`, darbe süresi: `c.yuk.darbe_suresi_us`, geçerlilik: `c.yuk.flags & 1`.
  - **Okuma sütununda frekans / darbe / ses hızı:** `YukPing1d` bu üç alanı taşımadığından, okuma sütunundaki `Ses hızı` (simülatörde ortam için tek değer), `Frekans` ve `Darbe` değerleri mevcut `sonar.ts` kullanımına uyarak `sonar/ping360` kanalından alınır ve hücre ipuçlarında (`title`) kaynağı açıkça belirtilir.
- **Araç derinliği (Derinlik kipi ve Taban derinliği okuması):**
  - Öncelikle geçerli `kart/durum` (`kestirim_gecerli === 1`, `derinlik_m ?? p_n[2]`), yoksa `fizik/durum` araç gövdesi (`tur === 0`, `p_n[2]`).

## 4. Emin olunmayan ve doğrulanmayan noktalar

- **Derleme ve katı tip denetimi (`npm run denetle`, `node arac/derle.mjs`):** **Doğrulanmadı** (komut çalıştırılmadı).
- **Birim testleri (`npm test`, yeni `web/test/sonar-eko-hesap.test.ts` ve var olan testler):** **Doğrulanmadı** (komut çalıştırılmadı). `web/test/` içinde panel/sekme sayısını sınayan başka bir dosya olup olmadığı dizin listelenemediği için **doğrulanmadı**.
- **`web/sayfalar/panel/sonar-harita.html` dosyasının diskten silinmesi:** Dosya silme aracı/kabuk olmadığı için silinemedi; `derle.mjs` süzgeci ile `dist/panel/sonar-harita.html` üretimi engellendi, ancak kaynak dosyanın el ile silinmesi gerekir.
- **1440×900 ve 1280×720 görsel yerleşim ve dikey kaydırmasızlık:** CSS Grid yükseklik bütçesi hesaplandı, ancak tarayıcıda açılıp ekran görüntüsüyle **doğrulanmadı**. Özellikle üst şeritler (`ust` + `serit` + `denetim` + `acil-serit`) 1280 px genişlikte ikinci satıra sararsa alt sıranın yüksekliği daralabilir (**doğrulanmadı**).
- **Profil menzil kestirimi (`1,5 × mesafe_m`):** Özel `oto_menzil_carpani` veya sabit Ping1D penceresi kullanılan senaryolarda şelale profili ile taban izi çizgisi arasında dikey ölçek farkı oluşabilir; A3 1.1 `yuk_ping1d` şemasına alan eklenemeyeceği için mevcut sözleşmenin sınırıdır (**doğrulanmadı**).
- **Yüzeyde `VERİ YOK` davranışı ve arıza enjeksiyonu (`ping1d0`/`ping360_0` `kayip`):** `sim/sonar/src/sonar_kumesi.cpp` okunarak Ping360 havadayken tümü sıfır satır (`satirBosMu`), Ping1D havadayken `flags & 1 === 0` / `mesafe_m === null` geldiği doğrulandı; gerçek `ida_sim --senaryo scenarios/inceleme-kayalik-sil.toml --sonar` koşusunda canlı denenmedi (**doğrulanmadı**).
- **4× hızda kaydırmalı şelale başarımı:** Sabit boyutlu TypedArray tamponları ve artımlı tek-sütun `putImageData` ile tasarlandı; tarayıcıda işlemci/bellek ölçümü yapılmadı (**doğrulanmadı**).

## Görsel düzeltme (2026-12-13)

> **Doğrulama durumu:** Bu düzeltmede kullanıcı talimatı gereği **hiçbir komut çalıştırılmamış ve hiçbir şey derlenmemiştir** (`npm run denetle`, `node arac/derle.mjs`, `npm test` ve canlı tarayıcı denetimi yapılmadı; **doğrulanmadı**). `web/src/ortak/tema.css` değiştirilmeye gerek kalmadığı için dokunulmadı; yasaklı dosyalara açılmadı.

### Ne değişti

- **`web/src/paneller/sonar-harita.ts` (Taban haritası başlangıç ölçeği ve yakınlaştırma sınırları):**
  - Yeni sabitler: `VARSAYILAN_GORUNUR_GENISLIK_M = 70`, `EN_YAKIN_GORUNUR_GENISLIK_M = 5`, `EN_UZAK_GORUNUR_GENISLIK_M = 150`.
  - Yeni yardımcılar: `olcekSinirlari(genislik, yukseklik)` (kartın kısa kenarına göre `enAz`, `enCok`, `varsayilan` piksel/metre ölçeklerini hesaplar) ve `varsayilanGorunumuSifirla(aracMerkezi)` (ilk açılışta, `Temizle` düğmesinde ve yeni çalıştırma / senaryo / izleme geçişlerinde görünümü aracın çevresinde ~70 m kısa-kenar genişliğe sıfırlar).
  - İlk açılışta aşırı yakınlaşmaya (~12 m) yol açan `senaryoyuOku()` içindeki otomatik `sigdirAyarla()` çağrısı ve `ilkSigdirma` bayrağı kaldırıldı; yerine ilk geçerli tuval boyutunda 70 m ölçeği uygulayan `varsayilanOlcekBekliyor` ve ilk araç konumunda merkezi taşıyan `ilkMerkezBekliyor` eklendi.
  - `takip` düğmesi (`aria-pressed="true"`) ve `takipEt = true` varsayılan açık yapıldı; `ciz()` içinde yalnız `gorunum.n` / `gorunum.e` merkezini taşır, `gorunum.olcek`'i değiştirmez.
  - `sigdirAyarla()` birikmiş haritayı, izi, aracı ve yol noktalarını kadraja almaya devam eder; hem `sigdirAyarla()` hem `yakinlas()` artık `olcekSinirlari()` ile kısa kenarda `≈ 5 m` – `≈ 150 m` aralığına sınırlandı. `ciz()` içindeki `ctx.imageSmoothingEnabled = false` korundu (hücreler keskin kalır).
  - Ortak palet durumu denetlendi: `paletAyarla` ile `sonarLut` ve `p360BarEl` eko şeridindeki tek `aktifPalet` durumunu izliyor.
- **`web/src/paneller/sonar.ts` (Ping360 kutupsal tarama yerleşimi ve köşe öğeleri):**
  - `p360Ciz()` içinde kutupsal daire kartın tam ortasına (`cx = G / 2`, `cy = Y / 2`) alındı ve yatay/dikey açı etiketleri (`PRUVA`, `30°…330°`) kırpılmayacak en büyük yarıçapla (`R = Math.max(36, Math.min(G / 2 - 33, Y / 2 - 21))`) çizildi.
  - Menzil halkası etiketlerine zemin renginde dış çizgi eklendi ve en dış halka (`pr > R * 0.92`) etiketi çember içine çekilerek açı etiketleriyle çakışma/kırpılma önlendi.
  - Sol alt köşeye küçük ölçek/menzil notu (`MENZİL`, `HALKA` ve birebir ölçekli halka çubuğu) ve sağ üst köşeye eko şeridiyle aynı `paletRgbTablosu(aktifPalet)` tablosunu kullanan dikey `ŞİDDET` renk çubuğu (`0–255`) eklendi; dar tuvallerde çemberle çakışmaması için köşe mesafe denetimi konuldu.
  - `boyutIzleyici` (`ResizeObserver`) yalnız `icerik`'i değil doğrudan `p360Kart.govde` ve `p1dTuvalSar` kapsayıcılarını da izleyecek biçimde genişletildi (`kanvasBoyutla` ile `devicePixelRatio` ölçeklemesi korunur).
  - Ortak palet durumu doğrulandı: `paletSec` değişiminde `aktifPalet` tek durum olarak Ping1D şelalesi + renk çubuğu, Ping360 kutupsal diski (`kutupYenidenRenklendir`) + sağ üst renk çubuğu ve `tabanHaritasi.paletAyarla(aktifPalet)` öğelerini birlikte günceller.
- **`web/src/ortak/paneller.css` (Üst/alt oran ve tuval kutusu):**
  - `.sonar-duzen`: `grid-template-rows: minmax(0, 58fr) minmax(220px, 42fr);` (içerik alanının ≈%58'i üst sıra, kalan alt sıra; alt sıra en az `220px` ve 1280×720'de dikey kaydırma yok).
  - `.sonar-tuval` ve `.sonar-tuval canvas`: `min-width: 0; overflow: hidden; background: var(--sonar-zemin);` ve `display: block;` eklendi.
  - `@media (max-height: 780px)`: `.sonar-okuma-govde`, `.sonar-p1d-blok`, `.sonar-p360-blok`, `.sonar-hero-deger`, `.sonar-hero-alt`, `.sonar-mini-izgara`, `.sonar-mini-okuma .deger` kuralları 1280×720 yükseklik bütçesinde okuma kartında iç kaydırma oluşmaması için sıkılaştırıldı.

### Emin olunmayan noktalar

- **Canlı tarayıcı doğrulaması (1440×900 ve 1280×720):** Üst şeritlerin (`.ust` + `.serit` + `.denetim` + `.acil-serit`) 1280 px genişlikte ikinci satıra sarıp sarmaması çalıştırma kimliği / uyarı metnine bağlıdır; sarma olursa üst sıranın payı `minmax(220px, 42fr)` kuralı gereği biraz azalır, dikey kaydırma yine oluşmaz ama fiili piksel yüksekliği tarayıcıda **doğrulanmadı**.
- **Harita yakınlaştırma sınırlarının yönü:** `EN_YAKIN_GORUNUR_GENISLIK_M = 5` ve `EN_UZAK_GORUNUR_GENISLIK_M = 150` kısa kenara göre hesaplandı; geniş kartta yatay görünür genişlik kart en/boy oranıyla (~1,8–2×) daha geniştir.
- **Derleme, katı TypeScript denetimi ve 189 test:** Hiçbir komut çalıştırılmadığı için **doğrulanmadı**.
