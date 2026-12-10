# W6-sonar-harita uygulama raporu

Görev belgesi: `docs/gorevler/W6-sonar-harita.md` (sınıf: emniyet dışı, yalnız gösterim).

> **Doğrulama durumu:** Bu oturumda kullanıcı talimatı gereği hiçbir kabuk komutu, derleme (`npm run denetle`, `node arac/derle.mjs`), birim testi (`npm test`) ya da canlı `ida_sim` denemesi koşturulmamıştır. Derleme, katı TypeScript denetimi, birim testleri, canlı deneme ve ekran görüntüleri (`docs/olcumler/W6-sonar-harita/`) başka bir oturumda çalıştırılacaktır (**doğrulanmadı**).

## 1. Eklenen ve değişen dosyalar

Eklenen dosyalar:
- `web/src/paneller/sonar-harita-hesap.ts` — DOM'suz saf hesap modülü: Ping360 örnek izdüşümü (`gradRadyana`, `ping360OrnekMenzili`, `ping360OrnekNed`), NED → ızgara hücre indisi (`nedHucreIndisi`, `izgaraSinirlari`), sabit bellekli birikim ızgarası (`SonarIzgara`), zaman damgasına en yakın konum halka tamponu (`KonumTamponu`), sabit bellekli Ping1D taban derinliği izi (`TabanDerinlikIzi`), görüntü eşik/kazanç ve renk paletleri (`sonarPaleti`, `derinlikPaleti`, `goruntuSiddeti`, `tabanDerinligi`).
- `web/src/paneller/sonar-harita.ts` — Panel 11 (yalnız gösterim): kuzey-yukarı tuval, Ping360 birikim katmanı, Ping1D taban derinliği katmanı ve lejantı, araç simgesi/izi, görev yol noktaları (`GET /senaryo/cozumlenmis`), ölçek çubuğu, kuzey oku, imleç `(K, D)` okuması, yakınlaştırma/sürükleme/"Sığdır"/"Aracı izle"/"Haritayı temizle"/"PNG indir", konum kaynağı (kart kestirimi varsayılan / yer gerçeği), birleştirme (en büyük / ortalama), görüntü eşiği ve kazancı, katman anahtarları, kayıttan izleme `KAYITTAN` rozeti ve temizleme davranışı.
- `web/sayfalar/panel/sonar-harita.html` — Panel 11 HTML sayfası ve panele özgü stiller (`parametreler.html` kalıbıyla; ortak stil dosyalarına dokunulmadı).
- `web/test/sonar-harita-hesap.test.ts` — `node:test` + `node:assert/strict` ile saf hesap birim testleri.
- `docs/gorevler/inceleme/W6-sonar-harita-rapor.md` — Bu rapor.

Değişen dosyalar (yalnız kayıt ve belge için en küçük değişiklikler):
- `web/src/ortak/kabuk.ts` — `PanelAdi` birleşimine `'sonar-harita'` ve `PANELLER` listesinin 11. sırasına `"Sonar haritası"` kaydı eklendi (mevcut 10 panelin sırası ve adları değişmedi; panel listesi sayfası `web/src/paneller/index.ts` ve üst sekmeler bu listeden otomatik üretilir).
- `web/arac/derle.mjs` — `PANELLER` derleme giriş listesine `'sonar-harita'` eklendi.
- `web/BENIOKU.md` — Sona yalnız bu panel için bir paragraf eklendi.

Kapsam dışı dosyalara (`atis.ts`, `emniyet.ts`, `emniyet-istek.ts`, `elle-kumanda.ts`, `gorev-yukle.ts`, `sim/`, `core/`, `firmware/`, `protocol/`, sözleşmeler) dokunulmamıştır.

## 2. İzdüşüm formülü ve dayanak satırları

Açı birimi, dönüş yönü ve menzil formülü doğrudan mevcut sonar ve harita kodundan türetilmiştir:

- **Açı birimi (`aci_grad`):** `web/src/a3/katalog.ts:1231` (`radyan = 2*pi*aci_grad/400`, aralık `[0, 399]`) ve `web/src/paneller/sonar.ts:162, 334` (`(aci_grad * 2 * Math.PI) / 400`).
- **Dönüş yönü:** `web/src/paneller/sonar.ts:171–172` (pruva yukarı kutupsal tuvalde `x = KUTUP_R + p * Math.sin(t)`, `yy = KUTUP_R - p * Math.cos(t)`): `t = 0` pruva (ileri), `t = π/2` (100 grad / 90°) sancak (saat yönünde sağ). Aynı kural `web/arac/sahte-a3/dunya.ts:1462–1469` (`teta = 2*pi*aci/400; yon = a.yon + teta; pn = a.n + cos(yon)*r; pe = a.e + sin(yon)*r`) ve `web/src/paneller/harita.ts:766` (`ctx.rotate(yon)` — pruva kuzeyden saat yönünde doğuya artar) ile de birebir tutarlıdır.
- **Örnek menzili (A3 §3.4):** `web/src/paneller/sonar.ts:6` (`r_i = c · (2i + 1) · ornek_periyodu · 25 ns / 4`) ve `web/src/paneller/sonar-hesap.ts:17–24` (`ping360Menzil` son kutu `i = n − 1` için `r_{n-1}` döndürür). Buradan herhangi bir `0 ≤ i < n` örneği için:
  - `r_i = sonMenzilM * (2 * i + 1) / (2 * n - 1)`
- **NED izdüşümü (eğik menzil düzeltmesi yok):**
  - `azimut = pruvaRad + (2 * Math.PI * aci_grad) / 400`
  - `kuzey = aracKuzey + r_i * Math.cos(azimut)`
  - `dogu = aracDogu + r_i * Math.sin(azimut)`
- **Kuzey-yukarı ızgara hücre indisi:**
  - `doguSol = merkezDogu - (sutun * hucreBoyuM) / 2`
  - `kuzeyUst = merkezKuzey + (satir * hucreBoyuM) / 2`
  - `sutun = Math.floor((dogu - doguSol) / hucreBoyuM)`
  - `satir = Math.floor((kuzeyUst - kuzey) / hucreBoyuM)` (satır `0` en kuzeydedir; tuval `ImageData` düzeniyle doğrudan uyuşur)
  - Sınır dışı veya sonlu olmayan girdi → `-1`.
- **Ping1D taban derinliği:** `taban_derinligi = arac_derinligi + mesafe_m` (`mesafe_m === null` veya `< 0` veya araç derinliği sonlu değilse atlanır).

## 3. Zaman eşlemesi ve yüzeyde boş tarama

- **Zaman damgaları:**
  - `sonar/ping360` ve `sonar/ping1d`: `c.baslik.t_ns` (A3-K26 `zaman_anlami = "gonderim"`, darbe gönderim anı).
  - `fizik/durum`: `c.baslik.t_ns` (A3-K26 `zaman_anlami = "olcum"`).
  - `kart/durum`: `c.yuk.kart_t_ns` (kestirimin ait olduğu ölçüm zamanı; `web/src/paneller/grafik.ts:4–6` ile aynı; negatifse `c.baslik.t_ns` yedeği).
- **Eşleme yöntemi:** Ara değerleme yerine **en yakın örnek** (`KonumTamponu.enYakin(t_ns, 2_000_000_000n)`) seçildi. Kapasite 256 örnek (25 Hz'de ~10 s tarihçe); 2 s'den eski eşleşme reddedilir. Eşit uzaklıkta daha yeni örnek seçilir.
- **Yüzeyde boş tarama:** Bütün örnekleri `0` olan bir Ping360 satırı `SonarIzgara.satirBiriktir` başında atlanır (ağırlık = `0`). Böylece araç yüzeydeyken gelen boş satırlar hem **en büyük** hem **ortalama** kipte daha önce birikmiş deniz tabanı haritasını silmez ve seyreltmez. Buna karşılık en az bir sıfırdan büyük örnek içeren etkin sualtı satırındaki `0` değerleri (akustik gölgeler) `enBuyuk` değerini düşürmeden `toplam`/`adet` ortalamasına katılır.

## 4. Izgara boyutu, bellek ve çizim maliyeti

- **Izgara boyutu:** Varsayılan hücre boyu `0,25 m`, boyut `480 × 480 = 230.400` hücre (`120 m × 120 m`). Başlangıç merkezi `(0, 0)` olup, boş ızgaraya gelen ilk sonar satırında araç merkezden `> 20 m` uzaktaysa merkez araca kaydırılır (yeni dizi ayırmadan).
- **Sabit bellek hesabı (hesaplanan, tarayıcıda ölçülmedi):**
  - İki konum kaynağı (kart kestirimi ve yer gerçeği) arasında geçiş yapıldığında birikmiş haritaların anında karşılaştırılabilmesi için iki ayrı `SonarIzgara` tutulur.
  - Bir `SonarIzgara` (`480 × 480 = 230.400` hücre):
    - `enBuyuk: Uint8Array`: `230.400 B` (`0,22 MiB`)
    - `toplam: Float32Array`: `921.600 B` (`0,88 MiB`) — 24 bit mantis ile `65535 × 255 = 16.711.425 < 2^24` olduğundan `Uint16` doygunluğuna dek kayıpsız tam toplam tutar
    - `adet: Uint16Array`: `460.800 B` (`0,44 MiB`) — `65535` üstünde taşma olmadan kayan ortalama ile güncellenir
    - Tek ızgara toplamı: `1.612.800 B` (`≈ 1,54 MiB`); iki ızgara toplamı: `3.225.600 B` (`≈ 3,08 MiB`).
  - Tek ekran dışı tuval `ImageData` (`480 × 480 × 4 B`): `921.600 B` (`≈ 0,88 MiB`).
  - İki `KonumTamponu` (`256` örnek × 40 B × 2): `20.480 B` (`20 KiB`).
  - İki `TabanDerinlikIzi` (`4096` nokta × 20 B × 2): `163.840 B` (`160 KiB`).
  - İki `AracIzi` (`8192` nokta × 16 B × 2): `262.144 B` (`256 KiB`).
  - **Toplam sabit tampon belleği:** `≈ 4,38 MiB` (döngüde yeni dizi ayrılmaz).
- **Çizim maliyeti:** Ölçülmedi (tarayıcı çalıştırılmadı). Tasarım olarak: çizim `requestAnimationFrame` içinde en çok ~30 Hz (33 ms aralık) ile sınırlandırılmıştır; normal tarama sırasında ekran dışı `ImageData` üzerinde yalnız son satırların değiştirdiği kirli dikdörtgen güncellenir, tam tarama yalnız kaynak/birleştirme/eşik/kazanç değişiminde yapılır.

## 5. Doğrulanmayan ve dikkat edilmesi gereken noktalar

- **Derleme ve katı TypeScript denetimi (`npm run denetle`, `node arac/derle.mjs`):** **Doğrulanmadı** (komut çalıştırılmadı).
- **Birim testleri (`npm test`):** **Doğrulanmadı** (komut çalıştırılmadı).
- **Canlı `ida_sim` denemesi (`gorev-acik-su-sil.toml` ve varsa `sonar-kayalik.toml`) ve ekran görüntüleri (`docs/olcumler/W6-sonar-harita/`):** **Doğrulanmadı** (komut/tarayıcı çalıştırılmadı).
- **Gerçek simülatörde `kart/durum` `kart_t_ns` davranışı:** `web/src/paneller/grafik.ts:5` ve `web/arac/sahte-a3/dunya.ts:1077` `kart_t_ns`'yi sim zamanı (ns) olarak kullanır; gerçek C++ sim/SIL koşusunda `kart_t_ns` ile `sonar/ping360` `baslik.t_ns` arasında 2 s'den büyük bir saat farkı oluşup oluşmadığı canlı koşuda doğrulanmalıdır (**doğrulanmadı**).
- **Gerçek simülatörde yüzeydeki boş Ping360 satırlarının biçimi:** Araç yüzeydeyken `ornekler` dizisinin tümü `0` (ya da uzunluğu `0`) geldiği varsayıldı; yüzeyde düşük taban gürültüsü (ör. `1..5`) üretiliyorsa boş satır atlama koşulu devreye girmez (**doğrulanmadı**).
- **120 m × 120 m kapsam sınırı:** Araç başlangıç merkezinden 60 m'den fazla uzaklaşırsa kapsam dışı kalan örnekler `-1` ile atlanır; daha geniş senaryolar için kayan ızgara yerine sabit kapsam seçildi.
