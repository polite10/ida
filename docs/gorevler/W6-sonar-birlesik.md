# W6-sonar-birlesik: tek Sonar sayfası (tarama + taban haritası + profesyonel eko şeridi)

Sınıf: **emniyet dışı** (K23). Yalnız gösterim: sayfa karta ya da simülatöre komut göndermez (ortak çalıştırma ve acil durdurma şeritleri dışında). Hedef algılama, sınıflandırma, izleme, kilitlenme YOK (K34, K35, K50).

Kaynak: kullanıcı geri bildirimi, 2026-12-13 (K53): "şu anda web sitesinde 2 tane sonar, şeyi var. Bir sonar, bir de sonar haritası olarak şey yapan kısım. Sonar haritası kısmını sonradan eklemişsin. Neden onu ekledin? Gerek yoktu. Zaten sonar sayfamız var. […] Sonar, sağdaki sonar şeridini de daha profesyonel bir görüntü vermen lazım."

## Bugünkü durum

- Panel 04 "Sonar" (`web/src/paneller/sonar.ts`, `sonar-hesap.ts`): solda Ping360 kutupsal tarama, sağda "PING1D · ZAMAN–MENZİL ŞERİDİ" (ham şiddet şelalesi + altında ayrı bir "dibe mesafe" çizgi grafiği) ve "OKUMALAR" kutusu.
- Panel 11 "Sonar haritası" (`web/src/paneller/sonar-harita.ts`, `sonar-harita-hesap.ts`, `web/sayfalar/panel/sonar-harita.html`; W6-sonar-harita): taramaların konuma göre birikimi ve Ping1D taban derinliği izi.
- Kullanıcı ayrı bir harita sekmesi istemiyor; eko şeridinin görünümünü amatör buluyor.

## Kapsam

1. **Tek sayfa.** Panel 11 kaldırılır: sekme, panel listesi kartı, `sonar-harita.html` sayfası ve derleme girişi silinir; on panel eski sıra ve adlarıyla kalır. Harita, Panel 04 "Sonar" sayfasının bir bölümü olur. `sonar-harita.ts`'in mantığı sonar sayfasına bileşen olarak taşınır (dosya adı korunabilir; yeniden yazma değil, yerleştirme). `sonar-harita-hesap.ts` ve testleri aynen kalır.
2. **Yerleşim** (1440 × 900 ve 1280 × 720'de kaydırmasız; daha dar ekranda alt alta):
   - Üst sıra, yan yana iki eşit kare kart: **"PİNG360 · KUTUPSAL TARAMA"** (bugünkü) ve **"TABAN HARİTASI"** (harita; denetimleri kart başlığında sıkıştırılmış: konum kaynağı, birleştirme, katmanlar açılır menüsü, Sığdır, Aracı izle, Temizle, PNG indir; eşik/kazanç kaydırıcıları açılır "Görüntü" bölümünde).
   - Alt sıra, tam genişlik: **"PİNG1D · EKO ŞERİDİ"** (aşağıdaki 3. madde) ve sağında dar **okuma sütunu**.
3. **Profesyonel eko şeridi** (ticari bir iskandil/echosounder ekranı gibi; bugünkü iki ayrı grafik TEK ekranda birleşir):
   - **Şelale (echogram):** yatay eksen zaman (en yeni ping sağda, sola kayar), dikey eksen **menzil** (0 üstte = dönüştürücü, aşağı doğru artar). İki eksende de etiketli çentikler ve soluk kılavuz çizgileri; dikey eksen metre, "güzel" adımlarla (0,5 / 1 / 2 / 5 m); yatay eksen saniye ("−60 s … şimdi") ya da sim zamanı.
   - **Dikey ölçek kipi:** "Menzil" (dönüştürücüye göre) / "Derinlik" (araç derinliği eklenir; yüzey 0). Derinlik kipinde aracın derinliği ince bir çizgiyle gösterilir.
   - **Menzil penceresi:** "Otomatik" (taban yankısı görünür kalacak biçimde, sıçramasız; ölçek yalnız gerektiğinde ve "güzel" değerlere değişir) ya da sabit seçenekler (5 / 10 / 20 / 50 m).
   - **Taban izi:** cihazın bildirdiği dibe mesafe, şelalenin ÜSTÜNE ince çizgi olarak bindirilir (ayrı grafik kalkar). Güven düşükse (eşik koddaki mevcut kullanım neyse) çizgi kesikli ve soluk; geçersiz/arızalı ölçümde çizilmez.
   - **Renk paleti:** seçilebilir üç palet — "İskandil" (koyu lacivert → mavi → yeşil → sarı → kırmızı; varsayılan), "Kehribar" (siyah → kehribar → beyaz), "Gri". Sağda dikey **renk çubuğu** ve ölçeği (ham 0–255; dB uydurma).
   - **A-kapsamı (son ping profili):** şelalenin sağ kenarına bitişik dar dikey grafik: son pingin şiddet–menzil eğrisi (aynı dikey eksen), taban tespiti yatay işaretle.
   - **Veri boşluğu:** ping gelmeyen zaman aralığı şelalede boş (zemin rengi) kalır, çizgi orada kesilir; son pingten beri belirgin süre geçtiyse (ping aralığının birkaç katı) kart başlığında **"VERİ YOK · n s"** rozeti (uyarı rengi) görünür ve okuma sütunundaki anlık değerler soluklaşır. Aynı kural Ping360 kartına da uygulanır ("VERİ YOK" rozeti; "Satır hızı" son değeri göstermeye devam ETMEZ, "—" olur). Bu, AB-304 (c)'yi kapatır.
   - **Görüntü denetimleri** (yalnız görüntüyü etkiler): kazanç, eşik, zaman penceresi (30 s / 60 s / 2 dk / 5 dk), palet, ölçek kipi, menzil penceresi, "Dondur" (akış sürer, ekran durur; rozetle belirt).
   - **Okuma sütunu:** büyük rakamla **dibe mesafe** (m) ve altında taban derinliği (araç derinliği + mesafe); güven çubuğu (%), ping hızı (Hz), frekans, darbe süresi, ses hızı; Ping360 okumaları (açı, menzil, satır hızı, düşen/geçersiz satır) ayrı küçük blokta. Rakamlar tabular; birimler küçük harfle yanında.
   - **İmleç okuması:** şelale üzerinde fare gezdirince çapraz çizgi ve "t = −12,4 s · menzil 3,25 m · şiddet 142" okuması.
4. **Tutarlılık:** üç kartta aynı tipografi, aynı başlık biçimi (ad · sim zamanı · örnek sayısı), aynı rozetler (`KAYITTAN`, `VERİ YOK`, `DONDURULDU`), aynı palet seçeneği (Ping360 ve harita da seçilen paleti kullanabilir; en azından eko şeridi için zorunlu). Var olan tema değişkenlerini (`web/src/ortak/tema.css`, `paneller.css`) kullan; yeni renkleri değişken olarak tanımla.
5. **Başarım:** şelale tuvali kaydırmalı çizilir (her pingte tam yeniden çizim yok; yeniden ölçeklemede ve pencere değişiminde tam çizim); döngüde bellek ayırma yok; 4× hızda takılmamalı.
6. **Belge ve testler:** `web/BENIOKU.md`'deki Panel 11 paragrafı Sonar sayfasının bölümü olarak güncellenir. Yeni saf işlevler (eksen çentik seçimi, otomatik menzil penceresi, palet tabloları, veri boşluğu ölçütü) `sonar-hesap.ts` ya da yeni `sonar-eko-hesap.ts` içinde ve birim testli. Panel sayısını/sekmeleri sınayan var olan testler eski duruma (on panel) uyar.

## Kabul

- `cd web && npm run denetle && node arac/derle.mjs && npm test` hatasız; `dist/panel/` altında `sonar-harita.html` YOK; sekmeler on tane.
- Canlı (kartsız): `ida_sim --senaryo scenarios/inceleme-kayalik-sil.toml --sonar --a3-port <boş> --a3-kok web/dist --a3-bekle --a3-surekli` ile Sonar sayfasında üç bölüm aynı anda canlı; harita birikiyor; eko şeridinde eksenler, taban izi, A-kapsamı, renk çubuğu, okuma sütunu görünüyor; palet ve ölçek kipi değişiyor; yüzeyde ve arıza enjeksiyonunda (`ping1d0`/`ping360_0` `kayip`) "VERİ YOK" rozeti çıkıyor ve arıza bitince kalkıyor.
- Ekran görüntüleri `docs/olcumler/W6-sonar-birlesik/` altına (mimar alır).

## Sınırlar

- Değiştirilebilecek yerler: `web/**`, bu işin raporu (`docs/gorevler/inceleme/W6-sonar-birlesik-rapor.md`). `sim/`, `core/`, `firmware/`, `protocol/`, sözleşmeler DEĞİŞMEZ; A3 kanallarına alan EKLENMEZ.
- Emniyet girdileri, yer istasyonu komutu, arıza, görev yükleme, elle kumanda arayüzlerine ve kaynaklarına dokunulmaz.
- Kişisel makine yolu depoya girmez.
