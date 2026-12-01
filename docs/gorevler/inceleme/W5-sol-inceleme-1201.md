# Sol incelemesi (2026-12-01): 1e704ee, 95155b4, 013dcf1

Dört önemli ve iki küçük bulgu var. Kritik veya K21 sınıfında bulgu saptamadım. İnceleme salt okunur yapıldı. Dosya değiştirilmedi ve test çalıştırılmadı.

## Önemli

### 1. `1e704ee` — Ekran alt çağrısı kalan iş bütçesini aşabiliyor

Kalan bütçe 1 birimken örnek taraması 32 örnek işleyebiliyor. Tanımlı maliyeti 4 birim olan bu iş sayaçta yalnız 1 birim görünüyor. Benzer biçimde, 32 birimlik satır hazırlığı kalan bütçe 1 iken başlayabiliyor. `ekran_ciz` ilk alt çağrıyı süreyi denetlemeden başlatıyor ve sonraki denetimler de çağrı bittikten sonra yapılıyor. Çekirdek dönüşündeki ekran kopyası bu ölçüm penceresinin dışında. Kart raporunda 200 µs aşımı ve 200 Hz ızgara kaçırması görülmemiş. En kötü yükteki süre ve kontrol döngüsüne etkisi **doğrulanmadı**. `firmware/app/sonar_resim.c:300`, `firmware/app/sonar_resim.c:2213`, `firmware/app/sonar_resim.c:2642`, `firmware/app/main.c:759`, `firmware/app/main.c:900`, `firmware/app/main.c:914`, `docs/gorevler/inceleme/W5-kart-ekran-duzeltme-rapor.md:66`

**Öneri.** Tarama bloklarını kalan bütçeye göre küçültün ve bölünemeyen hazırlıkları yeterli bütçesi olan alt çağrıya bırakın. İlk alt çağrı dahil her çağrıdan önce kalan süreyi denetleyin. Çekirdek dönüşündeki ekran kopyasını da 200 Hz zamanlama hesabına dahil edin.

### 2. `1e704ee` — Art arda iki ölçek değişimi eski ölçeğin piksellerini koruyabiliyor

Çizilmiş bir haritada bir satır cihaz menzilini değiştirince `hat_basla` gölgeyi kirli işaretliyor. Ardından çalışan sıfırlama tamamlandığında gölgeyi temiz işaretliyor. Etkin satır kamayı ve kaplamaları yazarken bu bayrak tekrar değişmiyor. Hemen sonraki satır cihaz menzilini yeniden değiştirirse `olcek_degistir` sıfırlamayı atlıyor. Önceki ölçeğin yankıları ve kaplama sahiplikleri yeni ölçeğin altında kalabiliyor. `firmware/app/sonar_resim.c:1612`, `firmware/app/sonar_resim.c:1802`, `firmware/app/sonar_resim.c:2134`, `firmware/app/sonar_resim.c:2429`

**Öneri.** Gölgeyi, sıfırlama tamamlandıktan sonraki ilk yankı veya kaplama yazımında kirli işaretleyin. Böylece sonraki ölçek değişimi eski sahiplikleri ve profili de geçersiz kılsın.

### 3. `95155b4` — A6 çözücüsü kısa bir v2 yükünü geçerli v1 yükü gibi okuyor

Okuyucu iletinin `kanal_surumu` değerini taşıyor, ancak `ida_kayit_dok` bu değeri yük çözücüsüne vermiyor. Çözücü, herhangi bir alan sınırında baytlar biterse kalan alanları `null` yazıyor. Bu yüzden doğru v2 şema kaydına sahip 68 baytlık bir `kart/durum` iletisi, iki zorunlu alanı eksik olmasına rağmen başarıyla çözümleniyor. Geçerli 68 baytlık v1 ileti de aynı çıktıyı verdiği için kayıt dökümünde bu iki durum ayırt edilemiyor. A6-K48, bu eksik alan davranışını eski kanal sürümü için tanımlıyor. `sim/kayit/src/okuyucu.cpp:1405`, `sim/kayit/dok/main.cpp:151`, `sim/kayit/src/coz.cpp:291`, `docs/sozlesmeler/A6-kayit.md:621`

**Öneri.** Yük çözücüsüne iletinin kanal sürümünü aktarın ve o sürümde zorunlu alanları doğrulayın. Bu iki kanalda geçerli v1 yükü 68 baytla okunmaya devam etmeli. V2 yükünde 71 baytın tamamı aranmalı.

### 4. `013dcf1` — A5’in tamamladığı `zaman_deseni.tur` yerel doğrulamaya ulaşmıyor

Geçerli bir sensör tanımı `zaman_deseni: {}` gönderdiğinde A5 kopyasına `tur: "surekli"` ekleniyor. Ardından yerel doğrulayıcı özgün JSON’u okuyor, `tur` alanını bulamıyor ve isteği 422 ile reddediyor. `zaman_deseni` hiç verilmediğinde aynı istek yerel doğrulamadan geçiyor. A5 Ek E, iki durumda da `surekli` varsayılanını öngörüyor. `sim/sunucu/src/ariza_dagitici.cpp:160`, `sim/sunucu/src/ariza_dagitici.cpp:887`, `sim/sunucu/src/ariza_dagitici.cpp:999`, `sim/senaryo/veri/ek_e.toml:142`

**Öneri.** İlk sınıf ve hedef denetimlerinden sonra tanımı bir kez tamamlayın. A5 doğrulaması ve yerel çalışma verisine dönüşüm aynı tamamlanmış tanımı kullansın.

## Küçük

### 5. `1e704ee` — İşaret kaldırılınca altındaki güncel tarama çizgisinde boşluk kalabiliyor

Yeni tarama çizgisi mevcut işaretin örttüğü pikselleri atlıyor. Aynı kaplama turunda işaret yer değiştirirse eski pikseller doğrudan yankıya dönüyor. Altlarında kalan tarama çizgisi yeniden boyanmadığı için çizgi bir sonraki çizime kadar kesik kalabiliyor. Fiziksel panelde görünürlüğü **doğrulanmadı**. `firmware/app/sonar_resim.c:978`, `firmware/app/sonar_resim.c:1090`, `firmware/app/sonar_resim.c:1372`, `firmware/app/sonar_resim.c:1410`

**Öneri.** İşaret kaldırıldığında etkilenen pikselleri, o anda geçerli çizgi ve etiket sahipliklerine göre yeniden boyayın.

### 6. `013dcf1` — Boşluklu sınıf adı erken ret yoluna girmiyor

`kucuk_ascii` harfleri küçültüyor, kenar boşluklarını koruyor. Deneme raporunda `" baglanti"` isteği erken `422 gecersiz_deger` ve “bu sınıf henüz uygulanmadı” yanıtı yerine A5’ten `422 senaryo_gecersiz` almış. İstek reddediliyor, ancak görevde tanımlanan hata kodu ve açıklama dönmüyor. `sim/sunucu/src/ariza_dagitici.cpp:54`, `sim/sunucu/src/ariza_dagitici.cpp:804`, `docs/gorevler/W5-ariza-enjeksiyon.md:18`, `docs/olcumler/W5-ariza-enjeksiyon-deneme.md:49`

**Öneri.** Erken ret karşılaştırmasında ASCII kenar boşluklarını ayıklayın. Kabul edilebilir sınıfların doğrulamasında özgün değeri kullanmaya devam edin.

## Diğer denetim sonuçları

- **Ekran.** Satır kopyası, metin tamponları ve gölge indislerinde dizi taşması saptamadım. 335 gölge satırının hesaplanan toplamı ayrılan 88.629 baytla eşleşiyor. Ekran yolunda karta veya simülatöre komut gönderen bir çağrı bulmadım. `firmware/app/sonar_resim.c:439`, `firmware/app/sonar_resim.c:1745`, `firmware/app/sonar_resim.c:2663`, `firmware/app/main.c:527`, `firmware/app/main.c:754`
- **A3/A6.** İki şema ve sözleşme tabloları 68 baytlık v1 yükü ile sonuna `u8 gorev_durumu` ve `u16 gorev_ogesi` eklenen 71 baytlık v2 yükünde örtüşüyor. İki kanalın sürümü 2, A3 tel ve A6 dosya sürümü 1.1. A3 el sıkışması aynı büyük sürümü kabul ediyor ve küçük sürüm farkında uyarı üretiyor. Geçerli eski A6 kaydında iki alanın `null` dönmesi koddan doğrulandı. Eski ikililerle karşılıklı çalışma bu incelemede **doğrulanmadı**. `docs/sozlesmeler/A3-web.md:308`, `docs/sozlesmeler/A6-kayit.md:152`, `web/src/a3/baglanti.ts:234`, `web/src/a3/cerceve.ts:313`, `sim/kayit/src/okuyucu.cpp:1251`
- **Arıza dağıtıcısı.** Tanınan emniyet ve fırlatıcı hedefleri ile `baglanti`, `protokol` ve `sistem` sınıfları varsayılan tamamlamadan önce reddediliyor. Yasak bir isteğin kabul edildiğini gösteren bir yol bulmadım. Eklenen varsayılan değerler ve koşulları A5 Ek E ile eşleşiyor. Uyuşmazlık, tamamlanmış tanımın yerel doğrulayıcıya taşınmasında. `sim/sunucu/src/ariza_dagitici.cpp:140`, `sim/sunucu/src/ariza_dagitici.cpp:799`, `sim/sunucu/src/ariza_dagitici.cpp:887`, `sim/senaryo/veri/ek_e.toml:133`

## Düzeltme turu (sim: 3, 4, 6)

Tek düzeltme turu (K23). Bulgu 1, 2 ve 5 kart yazılımıdır ve bu bölümün kapsamında değildir. Test yazılmadı, değiştirilmedi, koşturulmadı (K35); yalnız derleme denetimi ve bulgu 4 ile 6 için elle deneme yapıldı.

### Bulgu 4 — `zaman_deseni: {}` yerel doğrulamada 422 alıyordu (`sim/sunucu/src/ariza_dagitici.cpp`)

- Kök neden: A5 varsayılanları (`zaman_deseni.tur = "surekli"` dahil) yalnız A5 doğrulayıcısına verilen `Deger` kopyasına yazılıyor; yerel doğrulama ve dünya verisine dönüşüm özgün JSON'u okuyordu.
- Yapılan: `hazirla` içinde `j` artık değiştirilebilir. Sınıf, hedef, koşul, başlangıç ve durumlu sensör ret denetimleri bugünkü sırayla ve özgün istek üzerinde kaldı (hiçbirinin sırası, kapsamı ya da hata kodu değişmedi). Bu denetimlerden hemen sonra `a5_olay_varsayilanlari(j)` tanımı BİR KEZ tamamlıyor; sonrasında hem A5 doğrulaması (`a5_degeri(j)`) hem yerel doğrulama ve `ArizaTanimiPod` dönüşümü aynı tamamlanmış `j`'yi okuyor. `a5_olay_varsayilanlari` `senaryo::Deger` yerine `nlohmann::json` üzerinde çalışacak biçimde yeniden yazıldı; varsayılan satırları (`sure_ns`, `zaman_deseni`, `zaman_deseni.tur`, `sira_boz`, `kanal_maskesi`) ve koşulları aynen korundu, yalnız eksik anahtar yazılır.
- Not: yüklü A5 ağacı yoksa (`a5_agaci` boş) A5 doğrulaması atlanır; yerel doğrulama yine tamamlanmış tanımı okur, yani iki yol artık aynı davranır.

### Bulgu 6 — boşluklu sınıf adı erken retten kaçıyordu (aynı dosya)

- Yeni `ascii_kirp` (kenar ASCII boşlukları: boşluk, `\t`, `\n`, `\v`, `\f`, `\r`). Erken ret karşılaştırması `kucuk_ascii(ascii_kirp(sinif))` ile yapılıyor: `" baglanti"`, `"protokol\t"`, `" SISTEM\n"` artık erken `422 gecersiz_deger` ve "bu sınıf henüz uygulanmadı" alıyor; `" emniyet_girdisi "` ve `" gcs_komutu"` da emniyet iletisiyle.
- Aynı ayıklama yasak hedef karşılaştırmasında: `ariza_hedef_adi_yasak` hem özgün hem kenarı ayıklanmış hedefle, yasak sensör adı karşılaştırması da hem özgün hem ayıklanmış küçük harfli hedefle çağrılıyor. Eşleşen küme yalnız büyüdü, hiçbir eşleşme kaybolmadı. `ariza_hedef_adi_yasak` işlevinin kendisi DEĞİŞMEDİ (senaryodan gelen arızaların kaldırılabilirlik hesabı `sunucu.cpp` içinde onu kullanıyor; "bugünkü davranış DEĞİŞMEZ" sınırı korundu).
- Kabul edilebilecek sınıfların doğrulaması özgün değerle sürüyor: `" sensor"` erken retten geçip A5'e gidiyor ve A5-K10 (izinli değerler) ile reddediliyor.

### Bulgu 3 — A6 çözücüsü kısa v2 yükünü geçerli v1 gibi okuyordu (`sim/kayit`)

- `coz.hpp`: yeni `SurumBilgisi { ileti, bilinen }` (iletinin dosyadaki `kanal_surumu` ve katalogdaki sürüm; `eksik_alan_kabul()` = sürüm bilinmiyor ya da ileti sürümü bilinenden küçük). `json_dok` ve `alanlari_gez` sona VARSAYILAN DEĞERLİ `const SurumBilgisi& surum = {}` parametresi aldı; imzalar kaynak düzeyinde uyumlu, varsayılan (sürümsüz) çağrı eskisi gibi sondaki eksik alanı "yok" sayar. Bu kendi başına başka işi (kayıttan izleme) ya da testleri etkilemez.
- `coz.cpp`: `gez` içinde sonda alan eksik kaldığında `surum.eksik_alan_kabul()` yanlışsa çözme başarısız (`tamam = false`). Yani sürüm bilgisi verilen çağrıda: ileti sürümü katalogdakinden küçükse (v1 iletisi, katalog v2) 68 bayt geçerli, iki görev alanı `null`; sürüm eşit ya da büyükse (v2 iletisi) 71 baytın tamamı zorunlu, eksikse çözme hatası (A6-K48, A6 1.0.2 notu).
- `dok/main.cpp` (`ida_kayit_dok`): `json_dok(..., SurumBilgisi{i.kanal_surumu, i.kanal->kanal_surumu})`; kısa bir v2 yükü artık `COZULEMEDI` yazıyor, geçerli v1 yükü aynı çıktıyı (görev alanları `null`) vermeye devam ediyor.
- `src/okuyucu.cpp` (`eksik_coz`, `kayit/eksik` iletisi): aynı sürüm bilgisi aktarıldı; bu kanalda davranış zaten "eksik alan hata" idi, yalnız tutarlılık için.
- Seçilen okuma: katalog alan başına "hangi sürümde eklendi" bilgisi taşımıyor (`docs/sozlesmeler/` değişmez), bu yüzden kural A6-K48'in genel biçimidir: iletinin sürümü katalogdakinden küçükse sondaki alanlar bir alan sınırında eksik olabilir. Sonuç: v1 yükünün TAM 68 bayt olması (örneğin 60 baytta alan sınırında kesilmiş v1 yükünün reddi) bu düzeltmeyle zorlanmıyor; bunun için alan başına sürüm bilgisi gerekir. Sol'un bulgusu (v2 yükünün kısa olması) kapandı.

### Doğrulama

- Derleme: `cmake --build build/host-release --target ida_sim ida_kayit_dok` hatasız; değişen dört kaynak yeniden derlendi (`ariza_dagitici.cpp`, `coz.cpp`, `okuyucu.cpp`, `dok/main.cpp`), derleyici uyarısı yok. Çıktıdaki 47 uyarının tamamı bağlayıcının `libzstd` ("newer macOS version (16.0) than being linked (15.4)") uyarısı; bu işle ilgisiz, vcpkg bağımlılığından.
- Elle deneme (`docs/olcumler/W5-ariza-enjeksiyon-deneme.md` yöntemi; `ida_sim` kopyası, `scenarios/gorev-havuz-3b.toml`, `--a3-port 0 --a3-bekle --a3-surekli --sil-hiz 1`, SIL, kart yok, bu Mac; tek koşu, ölçüm değil davranış gözlemi):
  - Bulgu 4: `baro0` `ofset` + `"zaman_deseni": {}` → 202 `E1`; `zaman_deseni` hiç verilmeden → 202 `E2`; ikisi de etkin listede göründü, `kaldir` ile düştü. `{"tur":"bernoulli"}` (p yok) ve `zaman_deseni: []` ve `{"ekstra":1}` → 422 `senaryo_gecersiz` (A5 kuralları, doğru nedenle). Taban gövdeler değişmedi: aktüatör `t5` `itki_carpani` 0,3 (202), güç `ic_direnc_artisi` (202), `gec_teslim` + `sira_boz: true` (202), `kanal_maskesi: 1` (422).
  - Bulgu 6: `" baglanti"`, `"protokol\t"`, `" SISTEM\n"` → 422 `gecersiz_deger` "bu sınıf henüz uygulanmadı" (özgün `"baglanti"` ile aynı); `" emniyet_girdisi "`, `" gcs_komutu"` → 422 `gecersiz_deger` emniyet iletisi; hedef `" acil_durdurma"`, `"fis "`, `"\tFIS\n"`, `" f1 "` (aktüatör), `" pim"` (güç) → 422 `gecersiz_deger` "…yasaktır" (özgün `"acil_durdurma"` ile aynı); `" sensor"` → 422 `senaryo_gecersiz` (A5-K10). Hiçbiri kabul edilmedi. Deneme sonunda sim SIGINT ile kapatıldı, öksüz süreç yok, kopya ikili silindi.
- Doğrulanmayanlar: bulgu 3'ün çalışma zamanı davranışı (kısa v2 yükü → `COZULEMEDI`, geçerli v1 → `null` alanlar) bu turda çalıştırılmadı (K35: test yok; elde hazır bir v1/v2 `kart/durum` kayıt dosyası da yok); yalnız kod okuma ve derleme. `tests/butunleme/test_kayit.cpp`, `sim/kayit/test/*` ve `web` testleri koşturulmadı; varsayılan parametre eski çağrıları kaynak düzeyinde uyumlu bırakıyor ama derlenip koşturulmadılar. Bulgu 4 için düzeltmeden ÖNCEKİ davranışın aynı elle denemede yeniden üretilmesi yapılmadı (önceki ikili kalmamıştı); eski davranış kaynak okumasından ve Sol'un raporundan bilinen. Windows `/W4` derlemesi yapılmadı.
