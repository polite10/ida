# W5-kart-ekran-duzeltme-2 — uygulama raporu

Tarih: 2026-12-01. Yazan: `ida-kritik-uygulayici` (Claude Fable). Sınıf: emniyet dışı dilim, tek düzeltme turu (K23). Taban: `cf87350` (kart ekranı kodu `1e704ee` ile aynı). Kod commit'i: `000c7c9`.

Kapsam: `docs/gorevler/inceleme/W5-sol-inceleme-1201.md` bulgu 1, 2 ve 5 (3, 4, 6 sim tarafıdır; bu işte ele alınmadı). Ekran yalnız gösterir: karta ya da simülatöre komut gönderen, emniyet/silahlandırma/atış durumunu değiştiren yol eklenmedi; `core/`, `protocol/`, `sim/`, `web/`, `viz/`, `docs/sozlesmeler/` ve `core/src/atis` değişmedi.

## 1. Özet

- Üç bulgu da koddan doğrulandı ve bilgisayarda eski kaynakla yeniden üretildi; inceleyicinin yanıldığı bulgu çıkmadı. Üçü de düzeltildi.
- Kart ölçümü (dört koşu, commit `000c7c9` imajı): periyodun ekran süresi en kötü **149,8 – 151,3 µs**, 200 µs üstü **0 / 100 800**, atlanan satır 0, 200 Hz ızgara kaçırması 0, CRC 0. Önceki sürüm 151,3 – 154,5 µs idi ve o değer çekirdek dönüşündeki satır kopyasını saymıyordu; yeni değer kopyayı da içerir. Ölçüm önceki sürümden kötü değil.
- Aynı tanı ölçümüyle (geçici derleme, akış başına tek koşu) alt çağrının en uzun süresi 39,1 µs → 31,2 µs.

## 2. Bulgu başına

Satır numaraları düzeltmeden önceki kaynağa (`1e704ee`) aittir.

### Bulgu 1 (önemli) — alt çağrı kalan iş bütçesini aşabiliyor: **doğru**

Koddan doğrulanan dört parça:

1. **Doygun düşüm maliyeti gizliyor.** `firmware/app/sonar_resim.c:300` `butce_dus`: `*butce = *butce > n ? *butce - n : 0u`. Kalan bütçeden büyük maliyet sıfıra kırpılıyor; aşan kısım ne bütçeye ne `harcanan_piksel` sayacına yansıyor.
2. **Tarama bloğu bütçeye bakmıyor.** `sonar_resim.c:2213–2251`: döngü koşulu yalnız `*butce != 0u`; blok her zaman `TARA_ORNEK * TARA_BLOK` = 32 örnek (4 birim). Kalan 1 birimken 32 örnek taranıyor, 1 birim düşülüyor.
3. **Bölünemeyen hazırlık bütçeye bakmadan başlıyor.** `sonar_resim.c:2603` yalnız `*butce == 0u` iken dönüyor; ardından `:2642–2643` `hat_basla` (32 birim), `:2618–2620` ve `:2626–2628` kaplama kurulumu (16), `:2637–2639` bant metinleri (32), `:2303–2312` kayma eşleme (24), `:1995` kama kesiti (4) ve `:2290–2291` kutulama (kutu başına en çok 3) kalan 1 birimle koşabiliyor. 32 birimlik bir alt çağrı böylece 31 + 32 = 63 birime kadar iş yapabiliyordu.
4. **Dilim zamanlaması.** `firmware/app/main.c:914–919`: süre alt çağrıdan sonra denetleniyor, ilk alt çağrı denetimsiz başlıyor. `main.c:759–762`: çekirdek dönüşündeki `ida_ekran_resim_satir_ekle` (1 200 bayta kadar kopya) dilimin ölçüm penceresinin (`main.c:900`, `c0`) dışında.

Bilgisayarda yeniden üretim (eski kaynak, 300 satırlık akış): bütçe 1 iken bir çağrıda 32 örnek taranıyor (sınır 8; 11 100 çağrıda), sayaç yine 1 birim gösteriyor.

Yapılan (`firmware/app/sonar_resim.c`, `firmware/app/sonar_resim.h`):

- `butce_dus` kaldırıldı. Bölünemeyen her adım `butce_ayir` ile başlar: maliyetin tamamı kalan bütçeye sığıyorsa düşülür ve adım koşar; sığmıyorsa adım o çağrıda **başlatılmaz**, çağrı kalan bütçeyi harcamadan `1` (bekleyen iş var) döner ve adım sonraki çağrıya kalır. Kapsanan adımlar: satır başlangıcı (32), bant metinleri (32), kaplama listesi kurulumları (16), kayma eşleme (24), kama kesiti (4), kutulama (kutu başına 1–3; maliyet işten önce ayrılır), ve daha önce bütçeye yazılmayan iki sabit iş: tarama sonu (tur birikimi + temas izleme, 8 birim; yeni evre `HAZ_TARA_SON`) ve temas işareti kurulumu (8 birim).
- Tarama bloğu kalan bütçeye göre küçülür: blok = en küçük(4, kalan) birim; kalan 1 birimse 8 örnek taranır. Düşülen birim kalan bütçeyi aşamaz.
- En büyük bölünemez maliyet başlıkta `IDA_EKRAN_ASGARI_BUTCE` (32) olarak adlandırıldı; her sabit maliyetin buna sığdığı ve yeniden boyamayla dönüşümlü satır payının (`KUR_KOTA`) bundan küçük olmadığı derleme zamanında denetlenir (`_Static_assert`). **Çağrı bütçesi ≥ 32 ise yapılan iş bütçeyi hiçbir yolda aşmaz.**
- Daha küçük bütçeyle çağıran (testler 3 ve 7 birim kullanıyor) takılmasın diye tek istisna: çağrının bütün bütçesi sıradaki bölünemez adımdan küçükse ve o çağrıda başka hiçbir iş yapılamadıysa o tek adım koşar; aşan kısım `fazla` alanına yazılır ve `harcanan_piksel`e eklenir (sayaç artık gerçeği gösterir). Çağrı başına iş en çok en büyük(bütçe, 32) birimdir. Kartta bu yol kullanılmaz (alt çağrı 32 birim).
- Yeniden boyama sürerken satır işine verilen 32 birimlik pay bir adıma yetmezse yalnız o pay biter, çağrı sürer (sıra yeniden boyamaya geçer); adım çağrının kalan bütçesinin tamamına sığmıyorsa çağrı döner.

Yapılan (`firmware/app/main.c`, yalnız `IDA_DISPLAY` blokları):

- Süre, ilki dahil **her alt çağrıdan önce** denetlenir; periyodun ekran süresi 125 µs'ye ulaştıysa alt çağrı başlatılmaz. Kalan 75 µs son alt çağrı ve araya giren kesmeler içindir. `EKRAN_ALT_BUTCE >= IDA_EKRAN_ASGARI_BUTCE` derleme zamanında denetlenir.
- Çekirdek dönüşündeki ekran bloğunun (satır kopyası + Ping1D alanı) süresi DWT ile ölçülür ve `ekran_kopya_cevrim`de biriktirilir; bir sonraki dilim bu süreyi hem sınıra hem ölçüme katar. `ekran_cizim_en_kotu` ve `ekran_butce_asimi` artık **kopya + dilim** toplamıdır.
- Kopya çağrı yolunda (çekirdek dönüşü ile `put_out` arasında) kaldı: `protocol/ida_link/include/ida_link/ust.h` "`in->ping360` … `put_out`'a kadar geçerlidir (A4-K99)" diyor; daha sonraya taşınamaz. Eski yorum ("bir sonraki alıma kadar") bu yüzden düzeltildi.

Doğrulama: Bölüm 3 (kart) ve Bölüm 4 (bilgisayar).

### Bulgu 2 (önemli) — art arda iki ölçek değişiminde eski ölçeğin pikselleri kalıyor: **doğru**

Koddan izlenen sıra: A satırı cihaz menzilini değiştirir → `sonar_resim.c:1802–1805` `olcek_degistir` → `:1618–1619` `harita_sifirla` (gölge sıfırlaması başlar) → `:1806` `r->golge_temiz = false`. Sıfırlama bitince `:2429–2433` `golge_temiz = true`. A'nın kaması ve kaplamaları bundan **sonra** yazılır ve bayrağa dokunan başka yer yoktur. Hemen sonraki B satırı ölçeği yine değiştirirse `:1618` koşulu (`!r->golge_temiz`) tutmaz, sıfırlama atlanır: A'nın yankıları, tarama çizgisi yuvası, eski etiket pikselleri ve `onceki_profil_var` (A'nın farklı ölçekte kutulanmış profili B ile karıştırılır) geçerli kalır.

Bilgisayarda yeniden üretim (eski kaynak; dolu harita 2,25 m → A: 49,9 m, güçlü yankı → B: 400 m, yankısız): B'den sonra gölgede eski ölçekten **656 yankılı piksel**, 1 089 etiket pikseli (taze örnekte 891) ve iki iz yuvası kalıyor.

Yapılan: bayrağı gölgeye yazan yollar düşürür — `kama_adim` (yankı seviyesi), `sahipli_piksel` (etiket ve işaret sahipliği), `cizgi_yuru` (çizgi yuvası). `hat_basla`'daki erken düşürme kaldırıldı (sıfırlama bitince ezildiği için yanıltıcıydı). Açılışta ve `VERI YOK`'tan dönüşte gölge gerçekten temiz olduğundan gereksiz sıfırlama eklenmedi.

Doğrulama (yeni kaynak, aynı senaryo): B'den sonra yankılı piksel 0, etiket pikseli 891 = taze örnek, tek iz yuvası (168 piksel), sahiplik değişmezi uyumsuz 0. Kartta bu senaryo tetiklenmedi (yapay akış menzili art arda iki kez değiştirmiyor).

### Bulgu 5 (küçük) — işaret kaldırılınca güncel tarama çizgisinde boşluk: **doğru**

`sonar_resim.c:978–982`: çizgi, sahibi işaret ya da etiket olan pikseli atlar. `:1090–1096`: işaret kaldırılırken piksel doğrudan yankı rengine döner. `:1372–1419`: satır sonu listesinde yeni çizgi işaret kaldırmadan **önce** çizilir. Bilgisayarda yeniden üretim (eski kaynak; temas bir tur görülmeyince kaldırılır): işaretin kaldırıldığı satırda güncel çizgide **19 piksel** boşluk.

Yapılan (dar düzeltme; iş miktarı aynı, yalnız sıra değişti): satır sonu listesinde eski işaret yeni çizgiden **önce** kaldırılır, yeni işaret çizgiden hemen sonra çizilir; izlerin soldurulması sona kaldı. Sıra: en eski iz bırakılır → eski işaret kaldırılır → güncel çizgi → yeni işaret → izler solar → etiketler. Ekranda her an bir parlak çizgi bulunması (B11) korunur; işaret, konumu ya da değeri değiştiğinde yalnız çizginin çizimi boyunca ekranda yoktur.

Doğrulama (yeni kaynak, aynı senaryo): boşluk 0 piksel. Önizlemenin sekiz sahnesi eski sürümle piksel piksel aynı.

Kalan: daha önce çizilmiş iki sönen iz, kaldırılan işaretin altında boş kalır ve en çok iki satırda söner. İnceleyicinin önerdiği genel çözüm (kaldırılan her pikseli üç çizgi yuvasına göre yeniden boyamak) piksel başına geometri sınaması ister ve dilim işini büyütür; yapılmadı. Fiziksel panelde görünürlük doğrulanmadı.

## 3. Kart ölçümü (STM32U5A9J-DK)

Yöntem önceki raporla aynı: her koşu yüklemeyle sıfırlanmış karttan; akış 120 s; ölçüm bloğu oturum kapandıktan sonra okundu; koşu sırasında SWD okuması yok. Standart akış: `sahte_sim.py ekran --sure 120` (600 örnek, 5 gradyan, 10 satır/s). Geniş akış: `sahte_sim.py ekran --genis --sure 120` (1 200 örnek, 2 gradyan, ≈ 14,4 satır/s). İmaj: `fw-release` ön ayarı, `build/fw-ekran`, `-DIDA_DISPLAY=ON`, commit `000c7c9` (`fw_git` = `0x000C7C9F`).

"Önce" sütunları önceki raporun (`docs/gorevler/inceleme/W5-kart-ekran-duzeltme-rapor.md`) değerleridir. **Tanım farkı:** önceki "çizim dilimi en kötü" yalnız B dilimiydi; yeni değer aynı periyotta çekirdek dönüşünde harcanan kopya süresini de içerir.

| Ölçüm | Önce (standart, 2 koşu) | Standart 1 | Standart 2 | Önce (geniş, 2 koşu) | Geniş 1 | Geniş 2 |
|---|---|---|---|---|---|---|
| Sonar satırı: gönderilen / alınan | 1 212 / 1 212 | 1 212 / 1 212 | 1 212 / 1 212 | 1 732 / 1 732 | 1 732 / 1 732 | 1 732 / 1 732 |
| Atlanan satır | 0 | 0 | 0 | 0 | 0 | 0 |
| Ekran süresi en kötü | 151,6 / 151,3 µs | **149,8 µs** | **150,8 µs** | 154,4 / 154,5 µs | **150,7 µs** | **151,3 µs** |
| 200 µs üstü / toplam dilim | 0 / 25 800, 0 / 25 000 | **0 / 25 200** | **0 / 25 200** | 0 / 25 000, 0 / 26 000 | **0 / 25 200** | **0 / 25 200** |
| 200 Hz ızgara kaçırması | 0 | 0 | 0 | 0 | 0 | 0 |
| CRC hatası | 0 | 0 | 0 | 0 | 0 | 0 |
| `S_kart` en kötü | 2 254 / 1 806 µs | 1 853 µs | 1 999 µs | 1 906 / 2 165 µs | 1 891 µs | 1 569 µs |
| Ana döngü turu en kötü | 1 440 / 2 059 µs | 1 537 µs | 1 816 µs | 1 908 / 1 532 µs | 1 688 µs | 1 437 µs |
| Çekirdek adımı en kötü | 1 169 / 1 495 µs | 1 173 µs | 1 495 µs | – / 1 170 µs | 1 180 µs | 1 169 µs |
| Birleşen parti (`batch_merged`) | 0 / 0 | 1 | 1 | 0 / 0 | 0 | 0 |

Sonuç sınıra yakın değil (hedef 200 µs, en kötü 151,3 µs); koşu yinelemesi gerekmedi. `S_kart` ve döngü turu uç değerleri önceki turdaki gibi koşudan koşuya değişiyor; bu ölçümden iyileşme ya da kötüleşme sonucu çıkarılmadı.

**Tanı ölçümü** (geçici derleme, depoya girmedi; alt çağrının ve çekirdek dönüşündeki ekran bloğunun en uzun süresi; geniş akış, sürüm başına **tek koşu**, aynı gün aynı kart):

| | Önceki kod (`1e704ee`) | Yeni kod (`000c7c9`) |
|---|---|---|
| Alt çağrı (32 birim) en kötü | 39,1 µs | **31,2 µs** |
| Çekirdek dönüşündeki ekran bloğu en kötü | 15,2 µs (dilim ölçümünün dışında) | 14,3 µs (ölçüme ve sınıra dahil) |
| Dilim en kötü | 154,3 µs (kopyasız) | 150,5 µs (kopya dahil) |

Bu değerler kesmeleri de içerir. Önceki raporun ≈ 46 µs'lik alt çağrı değeri başka bir ara sürümün tek koşusuydu; bugün aynı yöntemle ölçülen 39,1 µs onunla doğrudan karşılaştırılmamalı. Alt çağrı süresinin 31,2 µs'yi aşamayacağı **kanıtlanmadı**; kanıtlanan, alt çağrının 32 birimden fazla iş yapamayacağıdır.

**Makine yükü:** koşular sırasında yük ortalaması 1,8 – 2,7 (başka oturumlar açıktı; koşular sırasında bu oturum derleme yapmadı).

**`batch_merged` = 1 (iki standart koşu):** bağlantı katmanı, çekirdek birini almadan iki partinin kapandığını bir kez saydı (`member_overflow` da 1). Önceki turun dört koşusunda 0'dı. Bugün **önceki kodla** yapılan tanı koşusunda da 1 görüldü, yeni kodla yapılan üç geniş koşuda 0; bu yüzden bu değişikliğe bağlanamıyor. Olası neden bilgisayar tarafıdır: `sahte_sim.py` geç kaldığında sıradaki partiyi beklemeden gönderir (`kos_parti`), kartın en uzun döngü turu ise bütün koşularda 1,9 ms'nin altındadır (iki parti arası 5 ms). **Neden doğrulanmadı.**

Boyut (`fw-release`, `IDA_DISPLAY=ON`, Berkeley): `text` 185 048 → 185 664 B (+616), `bss` 268 072 → 268 080 B (+8).

Kart görüntüsü: `docs/olcumler/W5-kart-ekran-duzeltme-2/kart-genis-akis.png` (geniş akışın 30. saniyesinde çerçeve tamponu ST-LINK ile okundu; ayrı, ölçülmeyen 45 s'lik oturum). Harita 20 m ölçeğinde dolu; çizgi, izler, işaret, etiketler ve bantlar yerinde. Okuma ≈ 1,5 s sürdüğü için alt banttaki bir rakam güncelleme sırasında yakalandı.

## 4. Bilgisayar doğrulaması

- Önizleme (depo kökünden): `/usr/bin/cc -std=c11 -O2 -Wall -Wextra -I firmware/app -I core/include firmware/app/sonar_resim.c firmware/araclar/ekran_onizleme/onizleme.c -lm -o <geçici>/onizleme` — uyarısız (bu Mac'te `SDKROOT` Xcode SDK'sını göstermeli). Sekiz sahnenin PPM'leri eski sürümün çıktılarıyla bayt bayt aynı; her sahnede `uyumsuz=0`. `onizleme.c` değişmedi.
- Katı uyarılarla derleme (`-Wall -Wextra -Wconversion -Wshadow -Wdouble-promotion -Wfloat-conversion -Werror -pedantic-errors`, C17): temiz.
- Geçici çapraz denetim programı (depoya girmedi; test çatısı kullanmaz; modülü doğrudan içerir). Aynı program eski ve yeni kaynakla derlendi:

| Denetim | Eski kaynak | Yeni kaynak |
|---|---|---|
| Bütçe bağımsızlığı (300 satır, ileri + ters tarama; bütçe 1, 3, 7, 24, 31, 32, 33, 250 ve tek çağrı): son görüntü + gölge özeti | hepsi aynı | hepsi aynı, eski kaynakla da aynı özet |
| Bütçe 1 iken bir çağrıda taranan örnek (sınır 8) | 32 | 8 |
| Bütçe ≥ 32 iken bütçesini aşan çağrı | sayaç gösteremiyor | 0 |
| Bütçe < 32 iken bir çağrıda harcanan en çok birim | sayaç bütçeyi gösteriyor | 32 |
| Bulgu 2 senaryosu: eski ölçekten kalan yankılı piksel | 656 | 0 |
| Bulgu 5 senaryosu: güncel çizgide boşluk | 19 piksel | 0 |
| 60 000 satırlık rastgele akış (zaman aşımı, menzil ve yön değişimi, sıçrama, 1–600 birimlik rastgele bütçe): sahiplik değişmezi, sayaç tutarlılığı, tampon koruma sözcükleri | uyumsuz 0, tutarlı, bozulma yok | uyumsuz 0, tutarlı, bozulma yok |

  Yeni kaynak ayrıca `-fsanitize=undefined,bounds` ile koşturuldu: bulgu yok. **ASan koşturulamadı** (bu makinede ASan'lı ikili başlangıçta takılıyor).
- Kart derlemesi: `build/fw-ekran`, 0 uyarı (`-Werror`, `-Wstack-usage=1024`).
- `IDA_DISPLAY=OFF`: `main.c`'nin ekran blokları dışındaki 1 032 satırı tabanla aynı (karşılaştırıldı). `main.c`, kart derlemesinin bayraklarıyla ve `IDA_DISPLAY` tanımsız olarak taban ve yeni kaynaktan derlendi: iki nesnenin tam dökümü (`objdump -d -r -s`, hata ayıklama bilgisi kapalı) aynı. Ekransız imajın tam derlemesi bu turda **yapılmadı**.
- `firmware/test/test_sonar_resim.c` değişmedi; yeni başlıkla sözdizimi denetiminden (`-fsyntax-only`, katı uyarılar) geçiyor. Test yazılmadı ve koşturulmadı (K35).

## 5. Arayüz ve davranış notları

- Yeni sabit `IDA_EKRAN_ASGARI_BUTCE` (32) ve `ida_ekran_resim_t` içinde üç alan (`fazla`, `ertelendi`, `zorla`). İşlev imzaları değişmedi.
- `ida_ekran_resim_adim` artık bütçesinin tamamını harcamadan `1` dönebilir (sıradaki bölünemez adım sığmadıysa; en çok 31 birim kalır). Birimle sınırlı çağıranlarda kapasite kaybı bu kadardır; kartta dilim zamanla sınırlı olduğundan kayıp yoktur.
- `harcanan_piksel`, bütçe < 32 iken zorunlu koşan adımın aşan kısmını da sayar; bir çağrıda bütçeden büyük artabilir.
- Satır başına iş ≈ 8 birim (tarama sonu), temas işareti çizimi 8 birim arttı.
- Testler (okuyarak; koşturulmadı): 3 ve 7 birimlik bütçe kullanan testlerde çizim ilerler ve son görüntü aynıdır (çapraz denetimdeki 3 ve 7 birimlik koşular). Önceki raporun Bölüm 7'sindeki eskiyen beklentiler aynen geçerlidir.

## 6. Kartta yüklü sürüm

Kartta commit `000c7c9`'dan derlenen ekranlı imaj çalışıyor: `build/fw-ekran`, `fw-release` ön ayarı, `IDA_DISPLAY=ON`; `fw_git` = `0x000C7C9F` (iş bitiminde `IDA_BOARD_HELLO`'dan okundu); ELF SHA-256 `a0a4a2bae5d16c71…`. Bu rapor commit'i yalnız belge ekler; kod `000c7c9` ile aynıdır. Tanı derlemeleri kartta bırakılmadı. İşe başlarken kartta `1e704ee` imajı vardı (`fw_git` = `0x1E704EEF`).

## 7. Açık kalanlar ve doğrulanmayanlar

- **Kopya çağrı yolunda:** sonar satırı gelen periyotlarda (geniş akışta periyotların ≈ %7'si) çekirdek dönüşü ile `put_out` arasına en çok ≈ 14 µs ekran kopyası giriyor (tanı ölçümü, tek koşu). Artık ölçülüyor ve sınıra sayılıyor ama yoldan çıkarılamadı: `in->ping360` `put_out`'tan sonra geçerli değil (A4-K99). Çıkarmak bağlantı katmanında değişiklik ister (`protocol/` bu işin dışında). Karar mimarın.
- **B dilimi alımı geciktirir:** dilim sürerken (en kötü ≈ 151 µs) alım yoklanmaz; bu, 01 §2.12'deki kabul edilmiş tasarımdır. "Seri portta bekleyen bayt varsa dilimi kes" yolu yazılmadı: ekranın aç kalma riski ölçülmeden davranışı değiştirirdi.
- **Bulgu 2 ve 5 kartta tetiklenmedi;** doğrulamaları bilgisayardadır (aynı C kaynağı).
- **Bulgu 5 kalanı:** sönen izlerde kaldırılan işaretin altındaki boşluk (en çok iki satır).
- **Alt çağrı süresinin üst sınırı** ölçümdür (31,2 µs, tek koşu), kanıt değildir; birim başına süre iş türüne göre değişir.
- **`batch_merged` = 1** (Bölüm 3): nedeni doğrulanmadı.
- **Fiziksel panel** görülmedi. **Gerçek `ida_sim` sonarı** ile ölçülmedi (yapay akışlar).
- **ASan** koşturulamadı; **ekransız imajın tam derlemesi** yapılmadı; **testler** koşturulmadı (K35).
- **Ortam notu:** kart derlemesinin yapılandırması, projenin sabitlenmiş (SHA-256 denetimli) üçüncü taraf kaynaklarını projenin kendi CPM düzeneğiyle indirdi; komşu derleme dizinindeki kopyalarla çevrim dışı yapılandırma denemesi (`FETCHCONTENT_FULLY_DISCONNECTED`) düzenek tarafından kullanılmadı.
- `firmware/BENIOKU.md`'deki "çizim piksel bütçesiyle parçalara bölünür" cümlesi güncellenmedi (dokunulabilen dosyalar arasında değil).

## 8. Değişen dosyalar

| Dosya | Değişiklik |
|---|---|
| `firmware/app/sonar_resim.c` | `butce_ayir` (bölünemeyen adım yalnız sığıyorsa başlar), küçülen tarama bloğu, `HAZ_TARA_SON`, işaret kurulumu maliyeti, çağrı döngüsü (`adim_dongu`), gölgeye yazan yolların `golge_temiz`'i düşürmesi, satır sonu kaplama sırası. |
| `firmware/app/sonar_resim.h` | `IDA_EKRAN_ASGARI_BUTCE`, üç durum alanı, `ida_ekran_resim_adim` sözleşmesinin yorumu. |
| `firmware/app/main.c` | Yalnız `IDA_DISPLAY` blokları: alt çağrıdan önce süre denetimi, çekirdek dönüşündeki ekran süresinin ölçülüp dilim hesabına katılması, yorum düzeltmesi. |
| `docs/olcumler/W5-kart-ekran-duzeltme-2/kart-genis-akis.png` | Kart çerçeve tamponu görüntüsü. |
| `docs/gorevler/inceleme/W5-kart-ekran-duzeltme-2-rapor.md` | Bu rapor. |
