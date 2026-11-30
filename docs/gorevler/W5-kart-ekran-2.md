# W5-kart-ekran-2: kart ekranındaki sonar gösteriminin iyileştirilmesi

Kaynak: kullanıcı, 2026-11-30 ve 2026-12-01. Yazan: Gemini 4 Neon. İnceleyen: Claude. Sınıf: emniyet dışı dilim (K23).

## Bugünkü kusurlar

- Yankılar seyrek noktalı ışınlar hâlinde: komşu açı adımları ve komşu menzil örnekleri arasında boşluk var; harita dolu bir görüntü değil nokta bulutu.
- Renk neredeyse yok (beyaz nokta, tek camgöbeği halka); yankı şiddeti okunmuyor.
- Menzil etiketleri (`0.56M`, `1.12M`, …) haritanın ortasına, verinin üstüne yazılıyor. `TEMAS` / `KERTERIZ` / `MENZIL` ve alt durum satırları küçük, sıkışık ve panel yuvarlak olduğu hâlde dikdörtgen ekran varsayılarak yerleştirilmiş (yuvarlak panelde köşeler ve kenarlar görünmez: görünür alan merkezi `(240, 240)`, yarıçapı `240` piksel olan dairedir).
- Açık bulgular: B8 (çizim dilimi 200 µs hedefini aşıyor), B10 (`VERI YOK` ekranında halka parçaları ve `2.25M` etiketi silinmeden kalıyor), B11 (tarama çizgisi ve temas işareti kaplama yenilenirken kısa süre yok oluyor; tek tampon), duvar yayı kesik görünüyor (satırlar 5 gradyan adımla geliyor), ses hızı sabit `C=1500 M/S` yazıyor.

## Hedef görünüm

Gerçek bir tarama sonarı göstergesi gibi okunmalı:

1. **Dolu kutupsal görüntü:** her gelen satır, bir önceki satırla arasındaki açı dilimini (kama) dolduracak biçimde çizilir; menzil boyunca örnekler arası boşluk kalmaz. Yankı şiddeti tablo hâlinde tutulan bir renk paletiyle gösterilir (koyu lacivert → camgöbeği → sarı → beyaz, 16–32 kademe). Arka plan tam siyah değil çok koyu lacivert ton.
2. **Tarama çizgisi:** güncel açıda parlak ince çizgi. Eski veri bir sonraki turda üstüne yazılana kadar kalır.
3. **Yuvarlak panele göre yerleşim:** bütün yazılar görünür dairenin içinde kalır. Harita dairesi merkezde, yarıçapı yaklaşık 170–180 piksel. Menzil halkaları ince ve soluk; menzil etiketleri verinin üstüne değil tek bir ışın boyunca (ör. 45° yönünde) küçük ve soluk. Üstte ve altta daire kirişine sığan kısa bilgi bantları (her biri en çok iki satır, ortalanmış): üstte bağlantı/kip durumu ve menzil ölçeği; altta dip mesafesi/derinlik ve satır/atlanan sayacı. Ses hızı karta gerçekten geliyorsa o değer gösterilir; gelmiyorsa alan hiç gösterilmez (sabit 1500 yazılmaz) ve rapora yazılır. İki yazı boyu (başlık ve değer); mevcut yazı tipini ölçekleyerek büyüt. Türkçe harfler için tutarlı biçimde ASCII karşılığı kullan (mevcut kalıp).
4. **Temas gösterimi:** yalnız gösterim amaçlı sade işaret (küçük halka + kerteriz ve menzil yazısı), haritayı kapatmaz.
5. **Durum ekranları:** `VERI YOK` / bağlantı yok ekranı temiz (B10: artık piksel kalmaz), veri gelince geçiş düzgün.
6. **B11:** işaret ve çizginin yenileme sırasında kaybolmaması; tercih edilen çözüm yalnız bozulan bölgeyi yenilemek (ikinci tam tampon ekleme: bellek ve LTDC değişikliği gerektirir, bu turda yapma).

## Bağlayıcı kurallar

- Ekran yalnız okur. Ekrandan karta ya da simülatöre hiçbir komut çıkmaz; dokunmatik, düğme, kip değiştirme yok. "Kilitlen", "ateş", nişan ya da angajman arayüzü öğesi yok; atış kontrol durumu gösterilmez. `core/src/atis` ve atış kontrol koduna dokunma.
- **Gerçek zaman:** çizim, 200 Hz kontrol döngüsünü aksatmayacak biçimde dilimlenmiş kalır (mevcut dilimleme arayüzü ve adım başına piksel bütçesi korunur). Kama doldurma piksel sayısını artırır: yarıçap ≈ 175 piksel olduğundan 1 200 menzil örneğini en çok ~175 kutuya indir (kutu içinde en büyük değer); satır başına çizilen piksel sayısını ve bunun 15 satır/s × bütçe (600 piksel/adım, 200 adım/s) içinde kaldığını raporda hesapla. Kaplamayı (halkalar, etiketler, bantlar) her satırda baştan çizme; yalnız değişen ya da üstünden geçilen kısmı yenile. Sonsuz döngüye karşı her döngü yapısal olarak sınırlı olsun (B1 dersi). Dinamik bellek ayırma yok; büyük diziler `static`; yığın kullanımı küçük. Kayan nokta kullanımını mevcut kodun düzeyinde tut (trigonometri için mevcut tablo/yardımcıları kullan).
- **`IDA_DISPLAY=OFF` kart imajı değişmemeli:** `IDA_DISPLAY` kapalıyken derlenen hiçbir dosyada davranış ya da kod değişikliği olmasın.
- **Test yazma ve koşturma yok (K35):** `firmware/test/test_sonar_resim.c` mevcut arayüzle derlenmeye devam etmeli; `sonar_resim.h`'deki dış arayüz (işlev imzaları, sabit adları) olabildiğince korunur. Bir imza değişmek zorunda kalırsa test dosyası yalnız derlenecek kadar uyarlanır ve rapora yazılır.
- **Önizleme aracı:** `firmware/araclar/ekran_onizleme/onizleme.c`. Bilgisayarda tek `cc` komutuyla (CMake'siz; komut dosyanın başındaki yoruma ve rapora yazılır) derlenir; test çatısına bağlı değildir. `sonar_resim`'i yapay ama gerçekçi satırlarla besleyip beş sahnenin her biri için bir PPM (P6, 480×480) yazar: `1_bos` (veri yok), `2_ceyrek` (ilk çeyrek tarama), `3_havuz` (tam tur: dikdörtgen havuz duvarları + bir cisim), `4_acik_su` (yalnız dip yankısı ve seyrek gürültü), `5_temas` (tam tur + temas işareti). Yuvarlak paneli taklit etmek için yazarken dairenin dışını siyaha boyar. Çıktı dizini komut satırından verilir.
- **Dokunulabilecek yerler:** `firmware/app/sonar_resim.c`, `firmware/app/sonar_resim.h`, `firmware/araclar/ekran_onizleme/` (yeni), gerekiyorsa `firmware/araclar/sahte_sim.py`'nin yalnız ekran kipi, bu görev belgesi ve rapor `docs/gorevler/inceleme/W5-kart-ekran-2-rapor.md`. `firmware/bsp/ekran.c`'ye ancak zorunluysa dokunulur. Dokunulmayacaklar: `core/`, `protocol/`, `sim/`, `web/`, `viz/`, `tests/`, `docs/sozlesmeler/`, `docs/mimari/`, `docs/DURUM.md`, `docs/research/`. Karta bugün gelmeyen bir veri için yeni tel mesajı icat edilmez; rapora yazılır.
- Dosya yolları depo köküne göre göreli; kişisel makine yolu yazılmaz.

## Rapor

`docs/gorevler/inceleme/W5-kart-ekran-2-rapor.md`: ne değişti, tasarım kararları (palet tablosu, yerleşim ölçüleri, B10 ve B11 çözümü), piksel bütçesi hesabı, önizleme derleme komutu, doğrulanamayanlar (hiç komut koşulmadığı için derleme ve görüntü doğrulanmadı).
