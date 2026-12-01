# W5-kart-ekran-duzeltme — uygulama raporu

Tarih: 2026-12-01. Yazan: `ida-kritik-uygulayici` (Claude Fable). Sınıf: emniyet dışı dilim (K23). Taban: `f87af87`. Sol incelemesi **bekliyor** (yazan Claude olduğu için).

Kapsam: `docs/gorevler/inceleme/W5-kart-ekran-2-sol.md` bulguları (#1–#11), kart ölçümünde çıkan gerçek zaman sorunu, iki görsel kusur (eski `DIP`, boş harita) ve önizleme aracına iki sahne. Ekran yalnız okur; komut, kilitlenme, ateş ya da angajman öğesi eklenmedi; `core/src/atis`'e dokunulmadı.

## 1. Özet

- Kartta çizim dilimi en kötü **462 µs → 152 µs** (yapay standart akış) ve **155 µs** (gerçek sime yakın geniş akış); 200 µs üstü dilim **6 823 / 31 800 → 0** (dört koşuda toplam 101 800 dilim). Atlanan satır 0, ızgara kaçırması 0, CRC 0. Akış başına iki koşuluk ön değerlerdir.
- İnceleme bulgularının on biri de koddan doğrulandı; inceleyicinin yanıldığı bulgu çıkmadı. #1–#10 düzeltildi, #11 test beklentisidir (testlere dokunulmadı; Bölüm 7).
- Veri yokken alt bant `DIP --` gösteriyor (kartta görüldü). Otomatik görüntü ölçeği eklendi: kartta cihaz menzili 49,9 m, havuz 25 m iken harita ilk turdan sonra 20 m ölçeğine geçti (kartta görüldü).
- Bedel: `.bss` 183 400 → 268 072 B (+84,7 KB; harita gölgesi 88 629 B). Gerekçe Bölüm 2.1.

## 2. Tasarım değişiklikleri

Bulguların çoğu üç kök nedene iniyordu; düzeltme üç yapısal değişiklikle yapıldı.

### 2.1. Harita gölgesi ve piksel sahipliği (#4, #7, #8, #6)

Eski kod kaplamaların (tarama çizgisi, iz, temas işareti) altındaki rengi piksel yedeği listelerinde tutuyor, sahipliği renkten çıkarıyordu. Sönen iz renkleri karışım olduğu için sahiplik renkten bilinemiyordu (#4); kama kaplamayı eziyor, sonra tazeleniyordu (#7).

Yeni kod harita dairesinin her pikseli için gölgede bir bayt tutar (`ida_ekran_resim_t.golge`, 88 629 B = x² + y² ≤ 168² − 1 kafes noktası sayısı): alt 5 bit güncel yankı seviyesi (32 kademeli palet indisi), üst 3 bit pikselin ekrandaki sahibi (yankı, menzil etiketi, üç iz yuvası, temas işareti).

- Kama gölgedeki seviyeyi **her zaman** günceller, çerçeve tamponuna yalnız sahibi yankı olan piksele yazar: çizgi, iz, işaret ve etiket kama geçerken silinmez, tazeleme gerekmez.
- Kaplama kaldırılırken ya da soldurulurken renk gölgedeki **güncel** seviyeden üretilir; piksel yedeği yoktur, eski renk geri gelemez.
- Menzil halkaları ve merkez noktası yankı katmanının parçasıdır (zayıf yankıda halka rengi); kama, yeniden boyama ve kaplama kaldırma aynı tek kuralı (`yanki_rengi`) kullanır.
- Ölçek değişiminde ve veri geri geldiğinde harita gölgeden yeniden boyanır; bu geçiş satır çizimiyle hangi sırada koşarsa koşsun aynı sonucu verir (iki yol da gölgedeki güncel seviyenin rengini yazar), bu yüzden satırlarla dönüşümlü yürütülebilir.

Seçilmeyen yol: yedek listelerini koruyup sahiplik için ayrı bit haritası eklemek (≈ 15 KB). Kama bir kaplama pikseline rastladığında o pikselin yedeğini sabit sürede bulması gerekiyordu; iz için indisle, işaret için arama ya da sıralı liste ile çözülebiliyordu ama üç ayrı yedek yapısı ve aralarındaki öncelik kuralları incelemenin bulduğu hata sınıfını yeniden üretmeye açıktı. Gölge 85 KB daha pahalı, ama kural tek ve bağımsız denetlenebilir (Bölüm 6). SRAM1 kullanımı (bağlayıcı çıktısı) 768 KB'ın ≈ %21'inden %32'sine çıkar (251 712 B). Kaldırılan yedek dizileri ≈ 5 KB idi.

### 2.2. İş birimi ve zaman sınırlı dilim (#2, #3, #5)

- Bütçe artık piksel değil **iş birimidir**; her birim sabit sınırlı iştir ve hiçbir hazırlık adımı bütçe dışında koşmaz. Birim tablosu `firmware/app/sonar_resim.c` başındadır (kama pikseli 1; boş kesit dahil kama kesiti kurulumu 4; yazı/halka/çizgi/işaret pikseli 1; yeniden boyama 2 piksel/birim; temizleme 4 piksel/birim; gölge sıfırlama 64 bayt/birim; satır başlangıcı 32; örnek taraması 8 örnek/birim; kutulama kutu başına 1 + 4 örnek/birim; kayma eşleme 24; tablo doldurma 2 kutu/birim; kaplama listesi kurulumu 16, bant metinleri 32).
- Satır hazırlığı kaldığı yerden süren evrelere bölündü (`hat_faz`): örnek taraması → kutulama → kayma eşleme → kayma tablosu → (açı adımı değiştiyse) ters tablo → kama. Bütçe 1 bile olsa her evre ilerler.
- Piksel başına bölme kalktı: açısal oran `u = d0 / (d0 + d1)`, kama genişliğinin yarıçapla orantılı olmasından (`d0 + d1 ≈ K · (r + ½)`, `K = 2·sin(adım/2)`) kurulan tabloyla `u = (d0 · ters[r]) >> 22` olarak bulunur. Tablo yalnız açı adımı değişince yeniden kurulur. Sapma: kama kenarında en çok ≈ %0,3 (cos(adım/2)); yarıçap yuvarlaması yüzünden r = 20 pikselde en çok ≈ %2,5 (merkeze yakın, birkaç piksel).
- **`firmware/app/main.c` (yalnız `IDA_DISPLAY` blokları):** dilim zamanla sınırlandı. Modül 32 birimlik kısa alt çağrılarla ilerletilir; dilimin başından 125 µs geçince yeni alt çağrı başlatılmaz (alt çağrı sayısı ayrıca 64 ile yapısal olarak sınırlı). Dilimin en uzun süresi = 125 µs + bir alt çağrı + araya giren kesmeler. Ölçülen alt çağrı en kötü ≈ 46 µs (geçici tanı derlemesi, tek koşu). Ölçüm penceresi artık `ida_ekran_resim_durum` çağrısını da kapsar.
- Kartta ölçülen piksel maliyeti beklenenden yüksek çıktı (karışımlı kama pikseli ≈ 80 çevrim): bütün yardımcılar tek büyük işleve açıldığı için döngü değişkenleri yığına taşıyordu. Sıcak döngüler (`kama_adim`, `cizgi_yuru`, `kur_adim`, `sil_adim`, `yazi_adim`, `isaret_adim`, `hat_ilerle`, `hat_basla`) `IDA_ACILMAZ` ile ayrı işlev tutuldu; bu, modüldeki derleyiciye özgü tek satırdır (`__GNUC__` dışında boş makro).
- Kütüphanenin bayt bayt kopyası 1 200 örnekte ≈ 40 µs sürüyordu (hem dilimde hem çekirdek çağrısı dönüşündeki `ida_ekran_resim_satir_ekle` içinde); 16 baytlık sabit bloklarla kopyaya çevrildi (ölçülen satır başlangıcı ≈ 14 µs). Gölge sıfırlaması da aynı yolla yazıldı.

### 2.3. Otomatik görüntü ölçeği (madde 3b, #8)

- Ölçek adayları: 1 m'den başlayan 1-2-5 basamakları (1, 2, 5, 10, 20, 50 m …) ve en üstte cihaz menzili; cihaz menzili aşılmaz.
- "Anlamlı yankı": kör mesafeden (150 mm) sonra ardışık iki örneğin eşiği geçtiği en uzak yer. Eşik = en çok(64, önceki satırın tepesi × 5/8). Önceki satırın tepesi kullanılır, çünkü tarama tek geçiştir ve satırın kendi tepesi tarama bitmeden bilinmez.
- Karar **bir tam turluk taramada bir kez** verilir (taranan açı toplamı 400 gradyan), satır başında uygulanır: ilk karar en uzak yankının ölçeğin %97'sine sığdığı en küçük adaydır; sonra ölçek, yankı %97'yi aşarsa büyür, daha küçük bir adayın %90'ına sığarsa küçülür (histerezis). Turda anlamlı yankı yoksa ölçek korunur. Cihaz menzili değişirse öğrenme baştan başlar.
- Ölçek değişince: gölge sıfırlanır (kısa, satır işini bekleten evre: 88 KB ≈ 1 385 birim), iz/işaret/etiket sahiplikleri gölgeyle birlikte silinir, harita gölgeden yeniden boyanır, etiketler ve üst bant yeni ölçekle çizilir. Üst banttaki `MENZIL` görüntü ölçeğidir. Görüntü ölçeğinin dışındaki temas için işaret çizilmez.
- Bütçeyi bozmadı: tarama satır başına ≈ 49 µs (geniş akış, geçici profil derlemesi), ölçek değişimi tur başına en çok bir kez.

Eşikler (64, 5/8, %97, %90) **ayarlanmadı; ilk tahmindir**. Gerçek `ida_sim` sonarının genlik dağılımıyla (logaritmik ölçek, TVG) denenmedi; eşik tutmazsa sonuç zararsızdır (ölçek cihaz menzilinde kalır, bugünkü görünüm).

## 3. Bulgu başına durum

| # | Doğrulandı mı | Ne değişti | Nasıl doğrulandı |
|---|---|---|---|
| 1 (kritik) | Evet. `SAT:100/S ATL:1000000000` 24 karakter; `alt_yazi[1]` 24 bayt: sonlandırıcı komşu alana yazılıyordu. | Bütün bant/etiket metinleri tampon boyunu bilen sınırlı yazıcıdan (`yazici_t`) geçer; taşma yapısal olarak olanaksız. Alt satır 19 karakter (`ALT_GENISLIK_2`); en uzun hâl `SAT:999+/S ATL:999K`. Satır hızı 999 üstünde `999+`; sayaç 0–9999 olduğu gibi, 10 000–999 999 `NNNK`, üstü `>1M` (kesme yok, açık gösterim). | Önizleme `7_sayac_tasma`: incelemedeki örnek ve türlerin en büyükleri (65 535; 4 294 967 295; 655 m; 900 m); araç bant metinlerinin uzunluklarını yazar (16/13/11/19). UBSan'lı koşu temiz. Görüntüye bakıldı. |
| 2 (kritik) | Evet. `satir_basla` kopya + 1 200 örnek kutulama + tarama + kayma + 168 bölmeyi tek parçada koşuyor, 120 birim sonradan düşülüyordu; boş kesit bütçe tüketmiyordu; piksel başına bölme vardı; `main.c` aşımı çağrı bitince sayıyordu. | Bölüm 2.2: evrelere bölünmüş hazırlık, boş kesit dahil her kesit 4 birim, bölmesiz açısal oran, zaman sınırlı dilim. | **Kartta ölçüldü** (Bölüm 4): en kötü dilim 152 / 155 µs, 200 µs üstü 0. PC'de aynı satır dizisi 1, 3, 7, 24, 250 birimlik dilimlerle ve tek çağrıyla çizildi: son görüntü piksel piksel aynı. |
| 3 | Evet. Daire adımı kalan bütçe 1 iken 8 piksel yazıyor, temizlik bir birimde 2 piksel yazıyordu. | Orta nokta dairesi kalktı. Dış çerçeve halkası piksel piksel sürdürülebilen bir yarıçap bandı (`halka_adim`: her piksel 1 birim, kesit kurulumu 1 birim; durum kesit/x/taraf olarak saklanır). Temizleme ve yeniden boyamanın birim karşılıkları tabloda açık yazılı; `harcanan_piksel` harcanan birimin tamamıdır. | Rastgele zorlama koşusunda (60 000 satır, 1–600 birimlik rastgele dilimler) her çağrıda harcanan ≤ verilen bütçe. 1 birimlik dilimlerle çizim bitiyor ve görüntü aynı. |
| 4 (kritik) | Evet. `iz_gercek_arka_plan` koordinat eşleşince eski yuvanın yedeğini, o kayıt hâlâ ekrandaki pikseli temsil ediyor mu diye bakmadan alıyordu. | Bölüm 2.1. İz yuvası yalnız uç noktasını ve kademesini tutar; piksel dizisi aynı Bresenham'la yeniden yürünür. Yeni çizgi eski iz yuvalarından pikseli devralır; soldurma ve geri alma yalnız hâlâ o yuvanın olan piksele dokunur ve rengi güncel gölgeden üretir. | İncelemedeki `0 → 1 → 0 → 399` dizisi (devamıyla) 7 birimlik dilimlerle çizildi: sahibi yankı olan her piksel gölgedeki seviyenin rengini gösteriyor (uyumsuz 0). Aynı değişmez önizlemenin her sahnesinde ve rastgele koşuda denetlendi. |
| 5 | Evet. 250 birim × 200 çağrı/s = 50 000 birim/s, 20 gradyanlık kamaların 15 satır/s'de istediği ≈ 66 500 pikselin altındaydı; rapordaki tablo iki bandın birlikte yenilenmesini eksik sayıyordu. | Dilim zamanla sınırlı; kapasite ölçülen sürelerle hesaplandı (Bölüm 5). Bantlar karakter hücresi düzeyinde karşılaştırılır, yalnız değişen hücre çizilir (iki bandın tam yenilenmesi 5 502 birim; `DIP` değişiminde 1–2 hücre ≈ 170–340 birim). Menzil etiketleri sahipli olduğu için her geçişte yeniden çizilmez. Halkada satır birikirken çerçeve, bantlar ve yeniden boyama satırlara yol verir (aç kalmaz: bantlar en geç 2 s'de, yeniden boyama 8 dönüşte bir). | Kartta iki akışta atlanan satır 0 (Bölüm 4). Sınır değerler hesaptır, ölçülen birim sürelerine dayanır. |
| 6 (B10) | Evet. Zaman aşımı kuyruğu atmıyordu; veri yokken kuyruktan çizim başlayabiliyordu; veri geri gelince 65 099 birimlik temizliğin bitmesi bekleniyordu. | Zaman aşımında bekleyen ve yarım kalan satırlar bırakılır ve `atlanan`a sayılır; veri yokken satır başlatılmaz. Veri geri gelince süren ekran temizliği kesilir: gölge sıfırlaması (kısa) biter, harita gölgeden yeniden boyanır (önce `VERI YOK` yazısının satır kuşağı), yeni satırlar bununla dönüşümlü çizilir. Yazı ayrı bir silme adımıyla değil yeniden boyamayla kalkar; o sırada çizilen satır pikselleri silinemez. | PC: kuyrukta 4 satır varken zaman aşımı → kuyruk 0, ekranda parlak yankı pikseli 0. Temizlik başlar başlamaz 15 satır/s ile veri dönüşü (400 birim/adım): 60 satırda atlanan 0, uyumsuz 0. Kartta `VERI YOK` ekranı temiz (görüntü 2). Kartta "temizlik sırasında geri dönüş" ayrıca tetiklenmedi. |
| 7 (B11) | Evet. Kama temas piksellerini eziyor, tazeleme kama bitince başlıyordu; eski parlak çizgi yenisi çizilmeden solduruluyordu; işaretin yedeklediği iz rengi sahipsiz geri gelebiliyordu. | Bölüm 2.1: kama sahipli piksele yazmaz, altındaki seviyeyi günceller. Satır sonu sırası: en eski iz bırakılır → **yeni çizgi çizilir** → eski izler soldurulur; ekranda her an bir parlak çizgi vardır. İşaret yalnız konumu/değeri değişince kaldırılıp yeniden çizilir; kaldırma, pikseli güncel yankıya döndürür. İşaretin örttüğü etiket pikselleri kaldırmadan sonra yeniden çizilir. | Sahiplik değişmezi (yukarıda). Kart görüntülerinde (1, 3, 4) çizgi ve işaret tam. Akan görüntüde çizginin birkaç parça görünmesi okumanın ≈ 1,2 s sürmesindendir (satırlar farklı anlardan). **Fiziksel panelde titreme doğrulanmadı.** |
| 8 | Evet. Ölçek değişince eski kamalar yeni ölçeğin altında kalıyordu; iç etiketin temizleme kutusu yeni metnin genişliğindeydi. | Ölçek değişimi bütün haritayı geçersiz kılar ve gölgeden yeniden kurar (Bölüm 2.3). İç etiketler sahipli çizilir; yeniden kurma eski etiketin bütün piksellerini siler. Dış etiket sabit genişlikte opak kutuya yazılır. | Önizleme `6_otomatik_olcek_once` → `6_otomatik_olcek` (49,9 m → 20 m): eski ölçekten piksel kalmıyor, etiketler `5.00M/10.0M/15.0M/20.0M`. Kartta aynı geçiş görüldü (görüntü 3 → 4). Rastgele koşuda cihaz menzili rastgele değişirken değişmez sağlandı. |
| 9 | Evet. Kayıp yalnız açı farkından çıkarılıyor, boşluk yeni olağan adım olarak kaydediliyordu. | Halkadan düşen satırın ardılı `kopuk` işaretiyle taşınır (`ida_ekran_satir_t.kopuk`); bağlantı katmanının tamamlanamayan satır sayacı (`durum.atlanan`) değişmişse o satır da kopuk sayılır. Kopuk satır önceki profille karıştırılmaz ve adımı kaydedilmez. Büyüyen adım, ardışık iki satırda aynı görülmeden olağan adım olmaz. | Koddan izlendi; rastgele koşuda satır düşerken değişmez ve sayaçlar (`alinan = cizilen + atlanan + bekleyen`) sağlandı. Karışımın kopuk satırda kapandığını ayrıca sınayan bir senaryo koşturulmadı. Kalan açık: bağlantı katmanının da sayamadığı art arda iki eşit kayıp, ikinci satırda olağan adım sayılır. |
| 10 | Evet. Temas izleme açı farkını ve aday genişliğini saat yönünde ölçüyor; ters taramada fark 395 sayılıyor, aday her satırda kapanıyordu. | İnceleyicinin önerdiği yol: ters taramada (kama saat yönünün tersineyse) temas katmanı bilerek gizlenir (`temas_gizle`: aday ve temaslar silinir, açı toplamı ilerletilmez). | Koddan izlendi; bütçe bağımsızlığı koşusu ters tarama bölümü içerir. Ters yönde temas izleme **yazılmadı** (açık). |
| 11 (test) | Evet (okuyarak; test koşturulmadı). | Testlere dokunulmadı (K35). | Bölüm 7. |

## 4. Kart ölçümü (STM32U5A9J-DK; akış başına iki koşu, ön değerler)

"Önce" sütunu mimarın `f87af87` ile bildirdiği değerlerdir. "Sonra" koşularının her biri yüklemeyle sıfırlanmış karttan, oturum kapandıktan sonra okunan ölçüm bloğundandır; koşu sırasında SWD okuması yapılmadı. İlk üç "sonra" koşusu commit'ten önceki çalışma ağacından derlenen imajladır (`fw_git` = `0xF87AF870`; kaynak, commit `1e704ee` ile aynı); son koşu commit'ten derlenen imajladır (`fw_git` = `0x1E704EEF`) ve kartta bu imaj çalışır bırakıldı.

Standart akış: `sahte_sim.py ekran --sure 120` (600 örnek, 5 gradyan, 10 satır/s). Geniş akış: `sahte_sim.py ekran --genis --sure 120` (1 200 örnek, 2 gradyan, ≈ 14,4 satır/s, cihaz menzili 49,9 m).

| Ölçüm | Önce (standart) | Standart, 1. koşu | Standart, 2. koşu | Geniş, 1. koşu | Geniş, 2. koşu |
|---|---|---|---|---|---|
| Sonar satırı: gönderilen / alınan | 1 212 / 1 212 | 1 212 / 1 212 | 1 212 / 1 212 | 1 732 / 1 732 | 1 732 / 1 732 |
| Atlanan satır | 0 | 0 | 0 | 0 | 0 |
| Çizim dilimi en kötü | 462 µs | **151,6 µs** | **151,3 µs** | **154,4 µs** | **154,5 µs** |
| 200 µs üstü dilim / toplam | 6 823 / 31 800 (%21,5) | **0 / 25 800** | **0 / 25 000** | **0 / 25 000** | **0 / 26 000** |
| 200 Hz ızgara kaçırması | 0 | 0 | 0 | 0 | 0 |
| CRC hatası | 0 | 0 | 0 | 0 | 0 |
| `S_kart` en kötü | 1 822 µs | 2 254 µs | 1 806 µs | 1 906 µs | 2 165 µs |
| Ana döngü turu en kötü | 1 706 µs | 1 440 µs | 2 059 µs | 1 908 µs | 1 532 µs |
| Çekirdek adımı en kötü | (bildirilmedi) | 1 169 µs | 1 495 µs | (okunmadı) | 1 170 µs |

Çizim dilimi dört koşuda da 151–155 µs aralığında ve 200 µs üstü dilim yok. `S_kart` ve ana döngü turu en kötü değerleri koşudan koşuya 1,4–2,3 ms arasında değişiyor (2 000 µs üstü örnek iki koşuda 24 240 partinin 1'i, iki koşuda yok); aynı imajın iki koşusu arasındaki fark, "önce" ile "sonra" arasındaki farktan büyük. 2. standart koşuda en kötü döngü turu, en kötü çekirdek adımıyla (1 495 µs) birlikte büyüdü. Ekran dilimi en çok 155 µs olduğundan bu değişimin tamamı ekrana bağlanamaz; nedeni incelenmedi.

Boyut (`fw-release`, `IDA_DISPLAY=ON`, Berkeley): `text` 182 712 → 185 048 B; `bss` 183 400 → 268 072 B (SRAM3'teki çerçeve tamponu hariç). `IDA_DISPLAY=OFF`: `text` 158 532, `bss` 168 608 B. `sizeof(ida_ekran_resim_t)` = 99 264 B (PC'de); modülde en büyük yığın çerçevesi 112 B.

Geçici tanı derlemesinden (depoya girmedi; dilim ve evre başına DWT sayaçları, geniş akış, tek koşu; kurulum işlerinin bütçeye yazıldığı son ayardan bir önceki sürüm): alt çağrı en kötü ≈ 46 µs; meşgul dilim ortalaması ≈ 134 µs; ortalama ≈ 0,49 µs/birim; satır başına ≈ 0,9 ms (tarama ≈ 49, kutulama ≈ 82, kayma tablosu ≈ 33, kama ≈ 352, tarama çizgisi + iz ≈ 318, bant/etiket ≈ 50, satır başlangıcı ≈ 14 µs). Evre dökümü yaklaşıktır (bir alt çağrı birden çok evreyi kapsayabilir).

Görüntüler (`docs/olcumler/W5-kart-ekran-duzeltme/`; kart görüntüleri çerçeve tamponunun ST-LINK ile işlemci durdurulmadan okunmasıdır, SRAM3 `0x200D0000`, 460 800 B, RGB565):

- `kart-1-standart-akis.png`: standart akış; harita dolu, işaret ve etiketler tam.
- `kart-2-veri-yok.png`: oturum kapandıktan sonra; `BAGLANTI: IDLE`, `MENZIL --`, **`DIP --`**, artık piksel yok.
- `kart-3-genis-ilk-tur.png`: geniş akış, ilk tur; ölçek cihaz menzili (49,9 m), havuz küçük.
- `kart-4-genis-otomatik-olcek.png`: aynı akış, ilk turdan sonra; ölçek 20 m, harita dolu.
- `onizleme-3-havuz.png`, `onizleme-6-otomatik-olcek-once.png`, `onizleme-6-otomatik-olcek.png`, `onizleme-7-sayac-tasma.png`.

**Fiziksel panel görüntüsü doğrulanmadı** (panele bakılamaz). Gerçek `ida_sim` sonarıyla ölçülmedi; geniş akış onun satır boyuna ve hızına yakın yapay akıştır.

## 5. Kapasite (#5; ölçülen sürelerden hesap)

Dilim başına ≈ 134 µs × 200 dilim/s ≈ 26,8 ms/s çizim süresi (geçici tanı derlemesi). Geniş akışta satır başına ≈ 0,9 ms ölçüldü: en çok ≈ 29 satır/s; 14,4 satır/s'de kullanım ≈ %50 (ölçülen meşgul dilim oranı ≈ %58, yeniden boyama dahil). Aşağıdaki tablo şu kaba modelle **hesaptır**: satır başına sabit iş ≈ 0,72 ms (1 200 örnek hazırlığı, kesit kurulumları, tarama çizgisi ve iz, bantlar) + kama pikseli başına ≈ 0,4 µs.

| Açı adımı | Kama pikseli/satır | Satır başına süre | Sürdürülebilir satır hızı |
|---|---|---|---|
| 1 gradyan | ≈ 222 | ≈ 0,8 ms | ≈ 33 satır/s |
| 2 gradyan | ≈ 443 | ≈ 0,9 ms (ölçüldü) | ≈ 29 satır/s |
| 5 gradyan | ≈ 1 108 | ≈ 1,2 ms | ≈ 23 satır/s |
| 10 gradyan | ≈ 2 217 | ≈ 1,6 ms | ≈ 16 satır/s |
| 20 gradyan | ≈ 4 433 | ≈ 2,1–2,5 ms (karışım 10 gradyanın üstünde kapalı) | ≈ 11–13 satır/s |

20 gradyanlık kamalar 15 satır/s'de sürdürülemez: halka (4 satır) taşar, düşen satırlar `ATL` sayacında görünür, ardılları `kopuk` işaretiyle karışımsız çizilir; dilim süresi bundan etkilenmez (zaman sınırı). Toplu işler (iki bandın tam yenilenmesi 5 502 birim, çerçeve ≈ 1 300, etiketler ≈ 1 650, yeniden boyama 44 315 birim) satır birikirken ertelenir.

## 6. Doğrulama yöntemi

- Önizleme (depo kökünden): `/usr/bin/cc -std=c11 -O2 -Wall -Wextra -I firmware/app -I core/include firmware/app/sonar_resim.c firmware/araclar/ekran_onizleme/onizleme.c -lm -o <geçici>/onizleme` (bu Mac'te `SDKROOT` Xcode SDK'sını göstermeli). Dokuz PPM yazar: önceki beş sahne, `6_otomatik_olcek_once`, `6_otomatik_olcek`, `7_sayac_tasma`. Her sahneden sonra bir iç tutarlılık satırı yazar: harita dairesinde sahibi yankı olan her pikselin ekrandaki rengi gölgedeki seviyenin rengine eşit olmalıdır (renk kuralı araçta ayrıca yazılmıştır). Harita gösteren bütün sahnelerde `uyumsuz=0` (`VERI YOK` ekranında orta alan harita olmadığından denetlenmez). Araç ayrıca `-fsanitize=undefined,bounds` ile derlenip koşturuldu: bulgu yok.
- Katı uyarılarla PC derlemesi (`-Wall -Wextra -Wconversion -Wshadow -Wdouble-promotion -Wfloat-conversion -Werror -pedantic-errors`, C17): temiz.
- Geçici çapraz denetim programı (depoya girmedi; test çatısı kullanmaz): bütçe bağımsızlığı (1/3/7/24/250 birim ile tek çağrı aynı görüntü; ileri ve ters tarama, dar cisim), #4 dizisi, #6 senaryoları, 60 000 satırlık rastgele akış (zaman aşımı, cihaz menzili değişimi, yön değişimi, sıçrama, rastgele 1–1 200 örnek, çoğu zaman yetersiz rastgele bütçe): bütçe aşımı yok, sahiplik değişmezi sağlanıyor, sayaçlar tutarlı, tampon önündeki ve arkasındaki koruma sözcükleri bozulmadı, UBSan temiz.
- Kart: `fw-release` ön ayarı, `build/fw-ekran`, `-DIDA_DISPLAY=ON`: 0 uyarı (`-Werror`, `-Wstack-usage=1024` açık). `IDA_DISPLAY=OFF` (`build/fw-release`): 0 uyarı; harita dosyasında `sonar_resim` ve `ida_ekran` geçmiyor. `main.c`'nin `IDA_DISPLAY` blokları dışındaki 1 032 satırı tabanla aynı (karşılaştırıldı); OFF imajının tabanla bayt eşitliği ayrıca **ölçülmedi**.
- `firmware/test/test_sonar_resim.c` değiştirilmedi; yeni başlıkla yalnız sözdizimi denetimiyle (`-fsyntax-only`, katı uyarılar) derleniyor. Test koşturulmadı (K35).

## 7. Eskiyen test beklentileri (okuyarak; test koşturulmadı)

- `test_aci_yonu`: `piksel_merkez` eski harita merkezini (240, 225) kullanıyor; merkez (240, 240). Ayrıca `0xFFF9` (en üst palet kademesi) pikseli arıyor: `aci − 4 → aci` kamasında güçlü yankı önceki (yankısız) satırla karıştırıldığı için bu kademe ancak kamanın son ≈ %3'ünde oluşur; 28. kutuda (kama genişliği ≈ 1,8 piksel) büyük olasılıkla hiç piksel düşmez. Yön denetimi tek bir doygun palet rengine bağlanmamalı.
- `test_veri_yok`: zaman aşımından önceki `renk_say(0xFFF9) > 0` beklentisi aynı nedenle tutmayabilir; zaman aşımından sonraki iki beklenti geçerli.
- `test_butce_gercek_hiz`: bütçe artık iş birimi; "600 piksel/adım" yorumu ve "8 000 piksel/satır" sınırı birim olarak okunmalı. Kartın dilimi zamanla sınırlı olduğundan bu test kartın bütçesini temsil etmez. Beklentilerin (atlanan 0, çizilen 400) tutması beklenir (hesap: satır başına ≈ 2 300–2 400 birim).
- `test_halka_dolu_aktif_satir`: beklentilerin tutması beklenir (satır halkadan alınır alınmaz `satir_aktif`; 6 yeni satırda 5 düşer; `son_satir` değişmez). Zaman aşımında bırakılan satırlar da artık `atlanan`a sayılır; bu testte zaman aşımı yok.
- Dış arayüz: işlev imzaları ve testin okuduğu alanlar (`kuyruk_adet`, `satir_aktif`, `son_satir`, `cizilen`, `harcanan_piksel`, `gecersiz`) korundu. `ida_ekran_satir_t`'ye `kopuk` ve `dolgu` eklendi; yedek dizileri ve `IDA_EKRAN_CIZGI_YEDEK` / `IDA_EKRAN_ISARET_YEDEK` kalktı (test kullanmıyor). `ida_ekran_resim_adim`'in `butce_piksel` parametresinin adı korundu, anlamı iş birimi.

## 8. Açık kalanlar ve doğrulanmayanlar

- **Fiziksel panel:** titreme, renk ve yuvarlak maske panelde görülmedi.
- **Gerçek `ida_sim` sonarı:** bu sürümle ölçülmedi (yapay geniş akış onun yerine geçti). Otomatik ölçeğin eşikleri gerçek genlik dağılımıyla denenmedi.
- **İlk tur:** ölçek kararı tam tur sonunda verildiği için oturumun ilk turunda harita cihaz menziliyle çizilir (geniş akışta ≈ 14 s), sonra yeniden kurulur. Daha erken karar görev tanımındaki "son tam tur" kuralını gevşetir; yapılmadı.
- **1-2-5 basamakları:** en uzak yankı 19,4–48,4 m arasındaysa ölçek 50 m'ye (ya da cihaz menziline) çıkar; havuz haritanın yarısından azını kaplayabilir. Basamak dizisinin doğası.
- **#10:** ters taramada temas katmanı gizli; ters yönde temas izleme yazılmadı.
- **#9:** bağlantı katmanının da sayamadığı art arda iki eşit kayıp olağan adım sayılabilir.
- **`S_kart` ve döngü turu uç değerleri** (dört koşuda 1,4–2,3 ms; Bölüm 4): koşudan koşuya değişiyor, nedeni incelenmedi.
- **Tarama izi maliyeti:** satır başına çizim süresinin ≈ %35'i (≈ 0,32 ms) tarama çizgisi ve iki kademeli sönen izdir (satır başına dört çizgi yürüyüşü). Görsel kalite düşmesin diye korundu; iz tek kademeye indirilirse ≈ %20, kaldırılırsa ≈ %45 kısalır. Karar mimarın.
- **Menzil etiketleri** artık altlarındaki yankıyı kalıcı olarak örter (eskiden kama geçince geçici olarak siliniyor, sonra yeniden çiziliyordu); kararlı durum görünümü aynıdır.
- **Ortam notu:** kart derlemelerinin yapılandırması, projenin sabitlenmiş (SHA-256 denetimli) üçüncü taraf kaynaklarını (CMSIS, STM32U5 HAL, Unity, pymavlink, CPM.cmake) projenin kendi CPM düzeneğiyle indirdi; komşu derleme dizinlerindeki kopyaları gösterme denemesi (`FETCHCONTENT_SOURCE_DIR_*`, `CPM_*_SOURCE`) düzenek tarafından kullanılmadı.
- `firmware/BENIOKU.md`'deki "çizim piksel bütçesiyle parçalara bölünür" cümlesi ve `sahte_sim.py ekran` örneği güncellenmedi (dokunulabilen dosyalar arasında değil).

## 9. Değişen dosyalar

| Dosya | Değişiklik |
|---|---|
| `firmware/app/sonar_resim.c`, `firmware/app/sonar_resim.h` | Çizim çekirdeği yeniden yazıldı (gölge + sahiplik, evreli hazırlık, bölmesiz karışım, sınırlı yazıcı, otomatik ölçek, yeniden boyama). Palet, sinüs tablosu, yazı tipi, yerleşim ölçüleri ve saat yönündeki temas izleme mantığı korundu. |
| `firmware/app/main.c` | Yalnız `IDA_DISPLAY` blokları: zaman sınırlı dilim; dip mesafesi yalnız oturum açıkken ve son geçerli Ping1D örneği 2 s'den tazeyken gösterilir. |
| `firmware/araclar/ekran_onizleme/onizleme.c` | Sahne 6 (iki görüntü) ve 7; iç tutarlılık satırı; adım bütçesi `ADIM_BUTCE` (varsayılan 400 birim, derlemede değiştirilebilir). |
| `firmware/araclar/sahte_sim.py` | Yalnız ekran kipi: `--genis` seçeneği (varsayılan davranış değişmedi). |
| `docs/olcumler/W5-kart-ekran-duzeltme/` | 8 PNG. |
| `docs/gorevler/inceleme/W5-kart-ekran-duzeltme-rapor.md` | Bu rapor. |
