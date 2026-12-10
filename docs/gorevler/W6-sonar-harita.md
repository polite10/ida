# W6-sonar-harita: sonar haritası paneli (Panel 11)

Sınıf: **emniyet dışı** (K23). Yalnız gösterim: panel karta ya da simülatöre komut göndermez (ortak çalıştırma ve acil durdurma şeritleri dışında). Hedef algılama, sınıflandırma, izleme, kilitlenme YOK (K34, K35, K50): panel ham sonar şiddetini konuma göre biriktirir, başka bir şey yapmaz.

Kaynak: kullanıcı isteği, 2026-12-10 ("Farklı çevresel etkenler olsun, buna göre sonar haritalandırsın") ve seçtiği paket (C1 harita paneli).

## Bugünkü durum (mimar okuması; doğrula)

- `web/src/paneller/sonar.ts` (+ `sonar-hesap.ts`): Ping360 kutupsal tarama (gövde çerçevesi, pruva yukarı) ve Ping1D zaman–menzil şeridi; yalnız anlık görüntü, birikim yok.
- `web/src/paneller/harita.ts`: NED düzleminde yer gerçeği izi, kart kestirimi izi, görev yol noktaları; yakınlaştırma, "Sığdır", "Aracı izle", "İzleri sil".
- Panel kabuğu ve sekmeler `web/src/ortak/kabuk.ts`; panel listesi `web/src/paneller/index.ts` ve `web/panel/*.html` (ya da derleme girdileri: `web/arac/derle.mjs`); veri kaynağı `web/src/ortak/kaynak.ts`, A3 kanalları `web/src/a3/katalog.ts`.

## Kapsam

1. **Yeni panel "Sonar haritası"** (sekme 11; `web/panel/sonar-harita.html` ve `web/src/paneller/sonar-harita.ts`; var olan panellerin yapısına, biçemine ve adlandırmasına uy). Panel listesi sayfasına ve sekmelere eklenir.
2. **Birikim:** her Ping360 satırı (açı, örnekler, menzil) geldiğinde aracın o andaki konumu ve yönüyle NED düzlemine izdüşürülür ve kuzey-yukarı bir ızgarada biriktirilir.
   - Izgara: varsayılan hücre 0,25 m; kapsam aracın çevresinde yeterli alan (ör. 120 m × 120 m; bellek sabit, döngüde ayırma yok). Hücre değeri: gelen şiddetlerin en büyüğü (varsayılan) ya da ortalaması (seçilebilir).
   - Konum kaynağı seçilebilir: **kart kestirimi** (varsayılan; aracın "bildiği" konumla çizilen harita) ya da **yer gerçeği** (ideal harita). İkisi arasındaki fark haritada kayma olarak görünür; bunu panelde bir cümleyle açıkla.
   - Sonar satırının zamanına en yakın konum örneği kullanılır (satır zaman damgası ile konum akışı arasında eşleme; ara değerleme ya da en yakın örnek — seçimi raporda söyle).
   - Eğik menzil düzeltmesi YAPILMAZ (yatay tarama düzlemi varsayımı); bunu panelde "eğik menzil düzeltilmedi" notuyla belirt. Ping360'ın dikey demet genişliği yüzünden taban yankısının halka biçiminde görüneceği beklenir; uydurma düzeltme ekleme.
3. **Ping1D katmanı:** aracın izi boyunca dibe mesafe + araç derinliği = taban derinliği; iz üzerinde renkli noktalar/çizgi olarak (renk ölçeği ve lejant). Ping360 katmanından bağımsız açılıp kapanır.
4. **Üst katmanlar:** araç simgesi ve izi, görev yol noktaları (harita panelindeki gibi; aynı veri), ölçek çubuğu, kuzey oku, imleç konumu (K, D).
5. **Denetimler:** yakınlaştır/uzaklaştır/sürükle, "Sığdır", "Aracı izle", "Haritayı temizle", konum kaynağı, birleştirme (en büyük / ortalama), şiddet eşiği ve kazanç (yalnız görüntü), katman anahtarları, **"PNG indir"**.
6. **Kayıttan izleme:** panel veri kaynağından geldiği için kayıttan izlemede de çalışmalı; izleme başladığında/bittiğinde ve yeni çalıştırmada harita temizlenir (sonar panelindeki `KAYITTAN` davranışına uy).
7. **Yüzeyde boş tarama:** araç yüzeydeyken Ping360 boş satır verir; boş satırlar haritayı SİLMEMELİ (en büyük birleştirmede zaten silmez; ortalamada boş satırların ağırlığını raporda açıkla).
8. **Belge:** `web/BENIOKU.md`'ye panelin bir paragraflık tanımı (belge zaten eskimiş; yalnız kendi paragrafını ekle).

## Kabul

- `cd web && npm run denetle && node arac/derle.mjs && npm test` hatasız (var olan testler bozulmaz). İzdüşüm hesabı için saf işlev(ler) ayrı bir modülde (ör. `sonar-harita-hesap.ts`) ve birim testiyle: bilinen konum/yön/açı/menzil → beklenen hücre (en az: pruva kuzey ve doğuya bakarken, 0° ve 90° demet açısında; açı birimi ve dönüş yönü `sonar-hesap.ts` ile tutarlı).
- **Canlı deneme (kartsız):** ana çalışma ağacındaki ikiliyle `ida_sim --senaryo scenarios/gorev-acik-su-sil.toml --kok <bu ağaç> --sonar --a3-port <boş port> --a3-kok <bu ağaç>/web/dist --a3-bekle --a3-surekli --sil-hiz 1` başlat, paneli tarayıcıda aç, Başlat ver, araç dalıp güzergâhı dolaşırken haritanın biriktiğini gör; iki konum kaynağını dene; "PNG indir"i dene. `scenarios/sonar-kayalik.toml` çalışma ağacında varsa (paralel iş W6-taban-kayalik) onunla da dene: kayaların haritada parlak leke, arkalarının gölge olarak belirip belirmediğini raporla. Ekran görüntülerini `docs/olcumler/W6-sonar-harita/` altına koy (en çok 4).
- Başlattığın `ida_sim` sürecini iş bitince KAPAT (PID'ini tut; başka süreçlere dokunma). Kart takılı değil; seri port açma.

## Sınırlar

- Değiştirilebilecek yerler: `web/**` (yeni panel, sekme/liste kaydı, testler, BENIOKU paragrafı), `docs/olcumler/W6-sonar-harita/**`, bu işin raporu. `sim/`, `core/`, `firmware/`, `protocol/`, sözleşmeler DEĞİŞMEZ; A3 kanallarına yeni alan gerekirse EKLEME, raporla.
- Emniyet girdileri, yer istasyonu komutu, arıza, görev yükleme arayüzlerine dokunma.
- Commit atma (kayıt agent'ı atar). Kişisel makine yolu depoya girmez.
- Rapor: `docs/gorevler/inceleme/W6-sonar-harita-rapor.md` (tasarım seçimleri, izdüşüm formülü, zaman eşlemesi, bellek ve çizim maliyeti — ölçüldüyse sayı, ölçülmediyse "ölçülmedi" —, canlı denemede görülenler, doğrulanmayanlar).
