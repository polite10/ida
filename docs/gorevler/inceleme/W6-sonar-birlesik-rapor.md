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

## Düzeltme turu (Sol incelemesi 2, 2026-12-13)

> **Doğrulama durumu:** Kullanıcı talimatı gereği bu turda **hiçbir komut çalıştırılmamış ve hiçbir şey derlenmemiştir** (`npm run denetle`, `node arac/derle.mjs`, `npm test` ve canlı `ida_sim` / tarayıcı denemesi yapılmadı; **doğrulanmadı**). Yalnız izin verilen altı dosya düzenlendi; yasaklı dosyalara (`atis.ts`, `emniyet.ts`, `elle-kumanda.ts`, `gorev-yukle.ts`, `ortak/emniyet.ts`, `a3/emniyet-istek.ts`, `core/src/atis/`) açılmadı.

### Bulgu başına yapılan değişiklikler

1. **Ping1D profil menzili (simülatör pencere izleme kuralı):**
   - **Simülatörden okunan kural ve satırlar:**
     - `sim/sonar/include/ida/sonar/ayarlar.hpp:36, 72–76`: varsayılan `Ping1dAyar::oto_menzil_carpani = 1.5`, `Ping1dYapilandirmasi::scan_start = 0.0`, `scan_length = 5.0` m, `otomatik = true`.
     - `sim/sonar/src/sonar_kumesi.cpp:72–73`: `kP1dAsgariMenzil = 0.5` m, `kP1dAzamiMenzil = 100.0` m.
     - `sim/sonar/src/sonar_kumesi.cpp:866–889` (`ping1d_at`) ve `354, 384` (`ping1d_hesapla`): her ping gönderim anındaki `w.scan_start` ve `w.scan_length` ile örneklenir (`r = scan_start + (i + 0.5) * dr`, `dr = scan_length / kutu_sayisi`).
     - `sim/sonar/src/sonar_kumesi.cpp:762–769` (`ping1d_menzil_guncelle`, `bekleyeni_topla` satır `799`'da çağrılır): mevcut ping tamamlandığında **bir sonraki** pingin penceresi güncellenir — `sonuc.mesafe` varsa `l = oto_menzil_carpani * *sonuc.mesafe`, yoksa `l = 2.0 * s.p1d.scan_length`, ardından `std::clamp(l, std::min(kP1dAsgariMenzil, hi), hi)` (`hi = kP1dAzamiMenzil - scan_start`).
   - **Uygulama:** `web/src/paneller/sonar-eko-hesap.ts` içine `PING1D_ASGARI_MENZIL_M`, `PING1D_AZAMI_MENZIL_M`, `PING1D_YOK_CARPANI` ve `ping1dPencereIlerle()` eklendi (mevcut testler için `tahminiProfilMenzili` korundu). `web/src/paneller/sonar.ts` içinde `sonar/ping1d` dinleyicisi her pingin penceresini önceki pingin sonucundan gelen `sonrakiProfilMenzilM` (ilk pingde ve temizlik sonrasında `5,0 m`) ile izleyip `gecmis.profilMenzilM`'e yazar; geç gelen ping `sonrakiProfilMenzilM`'i ezmez. `p1dCiz()` dikey eksen başlığı `Menzil (m) (tahmini ölçek)` / `Derinlik (m) (tahmini ölçek)` yapıldı; `p1dKart.bas.title` ipucuna A3 kanalının pencere taşımadığı ve önceki pingten simülatör kuralıyla kestirildiği tek cümleyle yazıldı. Şelale (`p1dSutunuHazirla`), A-kapsamı (`p1dCiz`), taban izi (`izYolleriniGuncelle`) ve imleç (`imlecMetniGuncelle`) aynı `profilMenzilM` eşlemesini kullanır.
2. **Kayıtta konuma gitme sırası ve derinlik kaynaklarının sıfırlanması:**
   - **Sunucudan okunan olay sırası:** `sim/sunucu/src/izleme_surucu.cpp:434–446` (`arama_bitir`) ve `sim/a3/src/cekirdek.cpp:4098–4116, 4240–4299`: `izleme_isareti(arandi)` → `a.ozet` kanalları (`izleme_kare`) → `durum_yaz` → `izleme_isareti(ozet)` (`ozet_gonder` tüm durum kanallarını `BAYRAK.OZET` ile artan `kanal_id` sırasında yollar: önce `calistirma/durum`, ardından `fizik/durum`, `kart/durum`, `sonar/ping1d`) → en son `konum_olayi("arandi")`.
   - **Uygulama:** Hem `web/src/paneller/sonar.ts` (`calistirma/durum` ve `olaylar` dinleyicileri, `tumunuTemizle`, `derinlikleriSifirla`) hem `web/src/paneller/sonar-harita.ts` (`calistirma/durum` ve `olaylar` dinleyicileri) izlemedeyken `BAYRAK.OZET` taşıyan `calistirma/durum` geldiğinde temizliği özet çerçevelerinden **önce** bir kez uygular ve `aramaOzetTemizSayac`'ı artırır; ardından gelen `arandi` olayı sayacı düşürüp yeni özeti silmeden geçer (`BAYRAK.OZET` göndermeyen sahte sunucu yolunda `aramaOzetTemizSayac === 0` iken `arandi` yedek temizliği sürdürür). `sonar.ts` temizlikte `derinlikleriSifirla()` ile `kartDerinlikM` ve `fizikDerinlikM`'i `NaN` yapar. **Poz yokken Derinlik kipi seçimi:** Araç derinliği bilinmeyen (`!Number.isFinite(aracD)`) pingler `Derinlik` kipinde şelale, taban izi, A-kapsamı ve otomatik menzil hesabında **çizilmez** (imleç `"veri yok"` yazar); ping halkada tutulduğundan `Menzil` kipine geçince normal görünür.
3. **`VERİ YOK` ve `TABAN YOK` ölçütü:**
   - `web/src/paneller/sonar-eko-hesap.ts`: `veriBosluguEsigiMs()`, `akisBekleniyorMu()`, `akisVeriYokDurumu()`, `ping1dAkisDurumu()` eklendi.
   - `web/src/paneller/sonar.ts`: üç durum ayrı izlenir — (a) `akisBekleniyorMu(!bayat(), calismaDurum, izlemeOynuyor, ...)` (`izlemeOynuyor` `izleme_durumu` olaylarından ve ara bağlantıda `calistirma/durum.gerceklesen_carpan` / `t_ns` ilerlemesinden izlenir), (b) akış beklenirken biriken süre `p1dBeklemeGecenMs` / `p360BeklemeGecenMs` (yalnız `akisBekleniyor === true` iken artar; Ping1D profili veya geçerli dolu Ping360 satırı gelince sıfırlanır), (c) `p1dSonGecerli`. Çalıştırma bittiğinde, durdurulduğunda, duraklatıldığında (canlı ya da kayıt) veya bağlantı koptuğunda (`bayat()`) sayaç durur ve sonar rozetleri gizlenir. Profil gelirken taban geçersizse Ping1D rozeti `"TABAN YOK"` (`uyari` rengi) olur; şelale ve A-kapsamı çizilmeyi sürdürür, yalnız taban izi ve A-kapsamı taban işareti çizilmez.
4. **Tek yönlü sağ kenar, geç gelen ping, kayan azami ve ayırmasız çizim döngüsü:**
   - `web/src/paneller/sonar-eko-hesap.ts`: `sagKenarIlerlet()` (sağ kenar asla gerilemez; geç ping penceredeyse `gorunur = true`), `KayanAzami` (sabit bellekli tek yönlü azalan kuyruk; sıralı eklemede O(1), geç gelen pingde ikili aramayla yerleşim, `kirp()` ile pencereden çıkan azami).
   - `web/src/paneller/sonar.ts`: `selaleArtirimliEkle()` geç gelen pingi sağ kenarı geriletmeden ve `selaleTamKirli` tetiklemeden yalnız kendi sütununa yazar; otomatik menzil `menzilKayanAzami` ve `derinlikKayanAzami` üzerinden `pencereGuncelle()` ve `sonar/ping1d` içinde baştan tarama yapmadan çalışır (`kayanAzamileriYenidenKur()` yalnız süre penceresi değişiminde / çözmede koşar). Çizim döngüsünde ayırma kaldırıldı: kesik çizgi ve renk çubuğu etiket dizileri modül sabitlerine alındı (`KESIK_*`, `BAR_ETIKET_*`), `p360BarGrad`, `p1dBarGrad`, `sonP360Halkalar` ve `metreCentiklerOnbellek` önbelleğe alındı; araç ve taban izi yolları `izYolleriniGuncelle()` + `yolCiz()` ile önceden ayrılmış `Float32Array`/`Uint8Array` tamponlarında önbelleğe alındı ve yalnız veri/ölçek/pencere/boyut değişince tek ≤ 900 sütunluk geçişte yenilenir.
5. **`Dondur` tam anlık görüntü sabitlemesi:**
   - `web/src/paneller/sonar-eko-hesap.ts`: `EkoGecmisHalkasi.kopyala()` eklendi.
   - `web/src/paneller/sonar.ts`: `dondurBtn` tıklandığında `donukGecmis.kopyala(gecmis)` ve dondurulan anın sağ sütunu/zamanı/boşluk eşiği/son ping okuması sabitlenir; yeni pingler arka planda `gecmis` ve `KayanAzami`'ye yazılmayı sürdürür ama dondurulmuş ekrana (şelale, A-kapsamı, taban izi, okumalar, imleç) yansımaz. Fare hareketi ve palet/kazanç/eşik/kip değişimi `donukGecmis` üzerinden yeniden çizer. Çözülünce güncel veriden `kayanAzamileriYenidenKur()`, `pencereGuncelle()`, `p1dOkumalariYaz()`, `veriBosluguGuncelle()` ve tam şelale yeniden çizimi uygulanır.
6. **İmleç ve çizim zaman↔sütun eşlemesi:**
   - `web/src/paneller/sonar-eko-hesap.ts`: `zamanSutunu()`, `sutunMerkezX()`, `pikseldenSutuna()`, `sutunGeriS()`.
   - `web/src/paneller/sonar.ts`: `sutunPingIndisi`, `sutunPingNo`, `sutunPingZamanS` dizileri `sutunYaz()` / `sutunSil()` / `selaleTamYenidenCiz()` ile güncellenir. Hem `izYolleriniGuncelle()` hem `imlecMetniGuncelle()` aynı sütun eşlemesini kullanır; boş sütunda imleç komşu pingten okumaz ve `"şiddet veri yok"` yazar.
7. **Harita ilk canlı görev planı tek seferlik `Sığdır`:**
   - `web/src/paneller/sonar-harita.ts`: `senaryoyuOku()` içinde ilk canlı plan (`!izlemedeMi() && noktalar.length > 0 && !ilkCanliPlanSigdirildi`) geldiğinde tek seferlik `sigdirAyarla()` uygulanır (`takipEt = false`, tuval henüz boyutlanmadıysa `ilkPlanSigdirBekliyor` ilk geçerli `ciz()` karesinde tamamlar). Sonraki `senaryo_yuklendi` olaylarında `varsayilanGorunumuSifirla` çağrılmaz ve görünüme dokunulmaz. Plan yokken varsayılan `≈ 70 m` görünüm sürer.
8. **Geliştirme başlangıcında emekli panel çıktılarının temizlenmesi:**
   - `web/arac/gelistir.mjs`: `emekliPanelCiktilariniTemizle()` eklendi ve başlangıçta `sayfalariKopyala()` öncesinde çağrılır; `dist/panel/` altında `PANELLER` listesinde olmayan `.html`, `.js`, `.map` dosyalarını siler (`parca/` ve `varlik/` alt dizinlerine dokunmaz).
9. **Birim testleri (`web/test/sonar-eko-hesap.test.ts`):**
   - Var olan testler korundu; 4 yeni test eklendi: Ping1D pencere izleme kuralı (ilk ping, önceki ping, geçersiz önceki ping, 0,5/100 m sınırları), `VERİ YOK` / `TABAN YOK` ölçütü (koşuyor/duraklatıldı/bitti/kopuk × profil geliyor/gelmiyor × taban geçerli/geçersiz), `KayanAzami` (sıralı ekleme, geç gelen büyük/küçük/orta ping, pencereden çıkan azami) ve zaman↔sütun eşlemesi + sağ kenarın gerilememesi + `EkoGecmisHalkasi.kopyala()`.

### Kabul edilmeyen / kısmen uygulanan bulgular

- Kabul edilmeyen bulgu yok; sekiz bulgunun tamamı uygulandı.
- **Kısmi sınırlama (Bulgu 1):** Panel bir çalıştırmanın ortasında açılırsa, simülatörde `otomatik = false` (sabit pencere) ya da farklı `oto_menzil_carpani` kullanılıyorsa veya önceki ping `kayip` arızasıyla düşmüşse, A3 `yuk_ping1d` şeması pencere bilgisini taşımadığı için panelin kestirdiği pencere simülatörün gerçek `scan_length` değerinden sapabilir (bir sonraki geçerli pingde yeniden yakınsar). Ayrıca sahte A3 sunucusu (`web/arac/sahte-a3/dunya.ts:1526`) hâlâ anlık `1,5 × irtifa` kullanır; bu dosyaya kapsam gereği dokunulmadı.

### Emin olunmayan ve doğrulanmayan noktalar

- **Derleme, katı TypeScript denetimi (`npm run denetle`, `node arac/derle.mjs`) ve birim testleri (`npm test` — var olan 189 test + yeni testler):** Hiçbir komut çalıştırılmadığı için **doğrulanmadı**.
- **Kayıtta konuma gitme canlı doğrulaması (`izleme/ara` duraklatılmış ve oynarken):** `izleme_surucu.cpp` ve `cekirdek.cpp` okunarak `BAYRAK.OZET` sırası doğrulandı, ancak gerçek `ida_sim` kaydıyla canlı **doğrulanmadı**.
- **`VERİ YOK` / `TABAN YOK` canlı senaryo ve arıza enjeksiyonu doğrulaması:** Yüzeyde, duraklatmada, koşu bitişinde, kopmada ve `kayip` arızasında tarayıcıda **doğrulanmadı**.
- **4× hızda ve 5 dk geçmişte çizim başarımı / bellek profili:** Tarayıcı performans araçlarıyla **doğrulanmadı**.
- **Dikey eksen başlığı (`Menzil (m) (tahmini ölçek)`) 1280×720 sığması:** `plotYuk < 165` iken 9 px yazı tipine geçildi, ancak tarayıcıda piksel ölçümüyle **doğrulanmadı**.

## Şelale boş sütun düzeltmesi (2026-12-13)

> **Doğrulama durumu:** Kullanıcı talimatı gereği bu düzeltmede **hiçbir komut çalıştırılmamış ve hiçbir şey derlenmemiştir** (`npm run denetle`, `node arac/derle.mjs`, `npm test` ve canlı `ida_sim` / tarayıcı denemesi yapılmadı; **doğrulanmadı**). Yalnız izin verilen dört dosya düzenlendi; yasaklı dosyalara (`atis.ts`, `emniyet.ts`, `elle-kumanda.ts`, `gorev-yukle.ts`, `ortak/emniyet.ts`, `a3/emniyet-istek.ts`) açılmadı.

### Kök neden ve ölçüt gerekçesi

Canlı koşuda (2× hız, 60 s pencere) tek sütunluk koyu dikey çizgilerin başlıca nedenleri:
1. `veriBosluguGuncelle()` içindeki `simTS > sagKenarTS + 0.05` koşulu, `calistirma/durum` çerçeveleriyle şelale sağ kenarını (`sagSutunNo`) son pingten önce ilerletip ara sütunları `sutunSil()` ile temizliyordu; ardından gelen `selaleArtirimliEkle()` ise önceki pingin sütunu yerine `sagSutunNo` ile karşılaştırdığından (ve `yeniSutun < sagSutunNo` durumunda `sagKenarIlerlet` onu geç ping saydığından, `yeniSutun === sagSutunNo` durumunda ise yalnız son sütunu yazdığından) aradaki boş sütunlar kalıcı koyu çizgi olarak kalıyordu.
2. Önceki boşluk eşiği (`p1dBoslukEsigiS`) duvar saati (`HizIzleyici`) tabanlıydı; 2×/4× sim hızında sim zamanı ping aralığından sapıyor ve tam yeniden çizimdeki `col - 12` sınırı da 30 s pencerede kısa aralıkları eksik bırakabiliyordu.

**Yeni kısa boşluk ölçütü:**
- $\text{esikS} = \min\big(1{,}0\text{ s},\; \max(3 \times \text{gözlenen ortalama ping aralığı},\; 2 \times \text{sütun süresi})\big)$.
- Gerekçe: $3 \times$ sim zamanı ortalama ping aralığı normal ritimdeki yuvarlama / seyreltme / toplu gelme sıçramalarını (1×, 2×, 4× hızda aynı biçimde) kapsar; $2 \times$ sütun süresi yüksek ping hızında ya da ilk ping çiftinde tek sütun atlamasını kapatır; $1{,}0\text{ s}$ üst sınırı gerçek sensör kesintisinin (arıza, `kayip`, duraklatma) asla doldurulmamasını güvence altına alır. Doldurma yalnız kısa aralıkta, önceki yazılmış pingin sütunundan yeni pingin sütununa kadar yeni pingin profiliyle uygulanır; `VERİ YOK` / `TABAN YOK` ölçütü ve rozeti değiştirilmedi.

### Ne değişti

- **`web/src/paneller/sonar-eko-hesap.ts`:**
  - Sabitler: `KISA_BOSLUK_PING_CARPAN = 3`, `KISA_BOSLUK_SUTUN_CARPAN = 2`, `KISA_BOSLUK_UST_SINIR_S = 1.0`.
  - Saf işlevler ve türler: `kisaBoslukEsigiS()`, `ikiPingArasiKisaMi()`, `selaleDoldurmaAraligi()` (`SelaleDoldurmaAraligi`).
  - `PingAralikOrtalamasi`: sim zamanı tabanlı, sabit bellekli (16 örnek, döngüde ayırmasız) kayan ortalama ping aralığı izleyicisi; `> 1,0 s` kesintileri dışlar.
- **`web/src/paneller/sonar.ts`:**
  - `sonYazilanSutunNo`, `p1dSimAralik`, `tamCizimAralik` eklendi; eski duvar saati tabanlı `p1dBoslukEsigiS()` ve `donukBoslukEsigiS` kaldırıldı.
  - `selaleArtirimliEkle()`: sağ kenar (`sagSutunNo`) ile son yazılmış sıralı ping sütununu (`sonYazilanSutunNo`) ayırdı; doldurulacak aralığı `selaleDoldurmaAraligi()` ile hesaplar, sağ kenar gerilemeden (`sagKenarIlerlet`) kısa boşlukları yeni pingin profiliyle doldurur, uzun kesintilerde ara sütunları `sutunSil()` ile boş bırakır, geç gelen pingi yalnız kendi sütununa yazar. Uzun pencerede aynı sütuna düşen birden çok pingde son pingin yazılması korundu.
  - `selaleTamYenidenCiz()`: `EkoGecmisHalkasi` (canlı `gecmis` ya da `donukGecmis`) üzerinden `tamCizimAralik` + `selaleDoldurmaAraligi()` ile artımlı çizimle aynı kuralı uygular ve `sonYazilanSutunNo`'yu eşler; pencere/ölçek/palet/kazanç/eşik değişimi ve `Dondur` görüntüsü kaydırmalı çizimle aynı sütunları üretir.
  - `sonar/ping1d` dinleyicisi: sıralı pinglerde `p1dSimAralik.ekle()` ile sim zamanı ortalamasını günceller; `selaleTamKirli` zaten etkinse eski sütun ölçeğiyle artımlı yazım yapmaz.
  - `veriBosluguGuncelle()` ve `dondurBtn` çözme yolu: `simTS` ile boş sütun kaydırması yalnız `simTS - sonPingTS > kisaBoslukEsigiS(...)` iken (gerçek veri kesintisinde) sağ kenarı ilerletir; `VERİ YOK` / `TABAN YOK` ölçütü ve rozeti değişmedi.
  - `izYolleriniGuncelle()`: doldurulmuş sütunlarda (`col !== pingCol`) geçerli taban/araç izinin sürekliliğini korur, geçersiz ya da boş sütunda ve `> KISA_BOSLUK_UST_SINIR_S` boşlukta izi keser; imleç okuması (`imlecMetniGuncelle`) doldurulmuş sütunda o sütuna yazılan pingin şiddetini, boş sütunda `"veri yok"` göstermeyi sürdürür.
  - `seritTemizle()`: `sonYazilanSutunNo` ve `p1dSimAralik` sıfırlandı.
- **`web/test/sonar-eko-hesap.test.ts`:**
  - Yeni birim testi (`şelale kısa boşluk ölçütü ve doldurulacak sütun aralığı`): `kisaBoslukEsigiS`, `ikiPingArasiKisaMi` (3× ortalama, 2× sütun, 1 s üst sınırı, 0/geçersiz), `selaleDoldurmaAraligi` (ilk ping, 0 ve 1 sütun aralığı, 2–3 sütun kısa süre, sol pencere kırpması, uzun süre, geç gelen ping) ve `PingAralikOrtalamasi`.

### Emin olunmayan ve doğrulanmayan noktalar

- **Derleme, katı TypeScript denetimi ve 193+ birim testi:** Hiçbir komut çalıştırılmadığı için **doğrulanmadı**.
- **Canlı 2× ve 1× koşuda görsel doğrulama:** Gerçek `ida_sim` akışında (dalış, düz seyir, `kayip` arızası, duraklatma ve `Dondur` + pencere değişimi) tarayıcıda **doğrulanmadı**.
- **İlk iki ping arasındaki ilk aralık (30 s pencere):** Çalıştırmanın en başındaki ilk iki pingde `PingAralikOrtalamasi` henüz boş (`0`) olduğundan eşik `2 × sütun süresi` (`≈ 0,067 s`, 30 s pencerede) olur; ilk iki ping bundan seyrek gelirse yalnız ilk aralıkta doldurma yapılmaz, 3. pingten itibaren gözlenen ortalama devreye girer.
- **Sıcak hız değişimi (ör. 20 Hz → 4 Hz):** Kayan ortalama 16 örnekli olduğundan ping hızı aniden 4×–5× yavaşlarsa yeni aralığın ortalamaya oturması birkaç ping sürebilir ve geçiş anında kısa bir boşluk kalabilir.
