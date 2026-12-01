# W5-gorev-yukleme — gerçek `ida_sim` ile, A3 açıkken uçtan uca elle deneme (Mac, SIL)

| | |
|---|---|
| Görev | Mimar oturumunun verdiği doğrulama işi: yer istasyonu ağ geçidinin dört yeni komutunun (`mission_upload`, `param_apply`, `param_save`, `manual`) gerçek simülatörle elle denenmesi; bağlı belgeler: `docs/gorevler/W5-gorev-yukleme.md`, `docs/gorevler/inceleme/W5-gorev-yukleme-rapor.md`, `docs/sozlesmeler/A3-web.md` (A3-K100, K101, K105, K121), `docs/sozlesmeler/A1-kart-baglantisi.md` (A1-K125), `docs/sozlesmeler/A4-port.md` (A4-K49, K51) |
| Dal / taban | `claude/fable-improvements-review-124bc4`; çalışma ağacı denemeye `90e3956` ucunda girdi, deneme sırasında mimar `e9e1952` (çekirdek: MANUAL eksenleri yalnız silahlı, acil durdurma kısıtı yokken ve arıza düzeyi HOLD altındayken saklanır) ekledi |
| Uygulayan | `ida-hafif-uygulayici` (Sonnet) |
| Makine | Apple M3 Pro, macOS 27.2.1, `host-release` derlemesi; makine boş değildi (yük ortalaması ≈ 1,7–2,3). Kart yok; yalnız kartsız SIL (süreç içi karşı taraf); 3B/Godot, tarayıcı, `--a2-port`, `--sonar` yok |
| Niteliği | **Elle yapılan bir denemedir, kabul testi değildir.** Test yazılmadı, `ctest`/`npm test` koşturulmadı (K35). Ürün kodu değiştirilmedi, commit atılmadı. Sayılar "ölçüm, SIL, bu Mac"; çoğu tek koşudan gelir, dağılım yoktur |

## 1. Yöntem

### 1.1 İkililer (önce / sonra)

| Ad | Ne | SHA-256 (ilk 12) | Alındığı an |
|---|---|---|---|
| **önce** | `build/host-release/sim/sunucu/ida_sim`, `90e3956` çalışma ağacından; derleme zamanı 12:54 | `a81fdfcf57df` | Mimarın 13:04 çekirdek düzeltmesinden ÖNCE kopyalandı (≈ 13:00) |
| **sonra** | aynı yoldaki yeniden derlenmiş ikili (13:03:57), `e9e1952` | `20127b8cbb3d` | Mimarın bildirisinden sonra kopyalandı |

İkisi de kendi geçici dizinime kopyalandı; deneme sonunda bütün `ida_sim` süreçleri SIGINT ile kapatıldı (öksüz süreç yok; deneme sonunda `ps` ile denetlendi). Madde 4(a)–4(e) iki ikiliyle, öteki maddeler (1, 2, 3, 5) yalnız "sonra" ile denendi: bu maddelerin yolu mimarın düzeltmesinden etkilenmiyor, ama "önce" ile tekrarlanmadı (doğrulanmadı).

### 1.2 Düzenek

- Senaryo: `scenarios/gorev-havuz-3b.toml`'un geçici kopyaları (`--kok` geçici dizin; depodaki dosya değişmedi): **bos-havuz** (aynı kurulum; `[gorev]` ve `[[olaylar]]` çıkarıldı, süre 1800 s, hız komut satırından), **gorevli-havuz** (yalnız senaryonun kendi görev yüklemesi, ARM/AUTO yok), **emu-l1** (bos-havuz + `[baglanti]` L1: 60 ms gecikme, yukarı yönde %15 Bernoulli kaybı). Böylece silahlandırma, kip ve görev başlatma bu denemenin kendi komutlarıyla yapıldı. Araç ve varlık dosyaları depodan kopyalandı.
- A3: `ida_sim --a3-port 0 --a3-bekle --a3-surekli --sil-hiz 1|2|4 --csv`; açılış adresi ve jeton standart çıktıdan okundu (bu belgede jeton yok). İstekler Node (`fetch`) ile `Authorization: Bearer`, `Ida-Istemci` ve `istek_kimligi` ile REST'ten gönderildi; yürütme betikleri depoya girmedi. WebSocket'ten `kart/durum`, `fizik/durum`, `emniyet/girdiler` ikili çerçeveleri `web/src/a3/cerceve.ts` çözücüsüyle (bundle, geçici dizinde) okundu.
- Zamanlama: sim zamanı `GET /durum.sim_t_ns` ile; fizik adımı 1,25 ms (800 adım/s), CSV satırı denetim adımı başına (5 ms). `komut_sonucu.uygulama_adimi / 800` = komutun işlendiği sim saniyesi. CSV yalnız süreç kapanırken yazıldığından CSV analizi koşu sonrasıdır.
- `arm`, `set_mode_genisletici` ve (acil durdurmayı bırakma) iki adımlı onay akışıyla gönderildi (jeton al, `beklenen_emniyet_rev` ile gönder). `set_mode_daraltici`, `disarm`, `manual`, `mission_ctl`, `param_*` jetonsuzdur.
- Hiçbir `fc_*` komutu, silahlandırma fişi, emniyet pimi ya da atış izni isteği gönderilmedi. Emniyet uçlarından yalnız sanal acil durdurmanın basılması ve (iki adımlı) bırakılması kullanıldı (madde 4).

### 1.3 Düzenek hatası (dürüstlük notu)

Geçici kök dizinim önceki bir oturumdan kalma, **başka bir çalışma ağacının** `assets`'ine işaret eden sembolik bağ içeriyordu; ilk `cp -R` bu yüzden o çalışma ağacında `assets/assets/` dizinini yarattı. Fark edince içeriğin bu depoyla bayt bayt aynı olduğunu (`diff -rq`) ve `git status`'ta izlenmeyen yeni dizin olarak göründüğünü doğrulayıp yalnız o kendi yarattığım dizini sildim; o ağacın başka hiçbir dosyasına dokunulmadı (silmeden sonra `git status` temiz). Geçici kök gerçek kopyalarla yeniden kuruldu.

## 2. Deneme tablosu

Sonuç: **Geçti** = beklenen ile gözlenen uyuşuyor; **Kaldı** = uyuşmuyor; **Bulgu** = beklenen sözleşmede açık değil, gözlem raporlandı. Sim zamanı sütunsuz yazılan süreler "sim saniyesi"dir.

### 2.1 `mission_upload` (madde 1; ikili: sonra)

| # | Adım | Beklenen | Gözlenen | Sonuç |
|---|---|---|---|---|
| 1.1 | 0 öğe | eşzamanlı ret | 422 `gecersiz_deger` "/items: öğe sayısı sınır dışı" | Geçti |
| 1.2 | 129 öğe | eşzamanlı ret | 422 `gecersiz_deger` (aynı ileti) | Geçti |
| 1.3 | `depth` = 101; `depth` = `"derin"`; WAYPOINT + `frame` NONE; WAYPOINT hız 5 (> 3); bilinmeyen `item_type`; fazladan alan; eksik alan (`east_m`); `items` yok; LOCAL + `lat_e7` ≠ 0 | A3 katalog şeması eşzamanlı reddeder (A3-K100) | Hepsi 422 `gecersiz_deger` ("sayı aralık dışı", "tip uymuyor", "oneOf seçeneklerinden tam birine uymuyor"…); `depth` = `1e999` → 400 `gecersiz_istek` (JSON çözülemedi) | Geçti |
| 1.4 | Geçerli görev M1: 3 öğe (WAYPOINT LOCAL 3 m kuzey; WAYPOINT 3 m kuzey 2 m doğu; HOLD 3 s) | 202; nihai yanıt `ack` ACCEPTED, `reason` 0, `adim` `null` | 202 `kuyrukta`; `yer_istasyonu_yaniti` `{"ack":"ACCEPTED","reason":0,"adim":null}`; 5 A1 adımı 15 ms arayla (3,276–3,351 s), kabulden yanıta 0,151 s | Geçti |
| 1.5 | M1 sonrası `kart/durum` | `gorev_durumu` = 1 (LOADED), `gorev_ogesi` = 0 | `{gorev_durumu:1, gorev_ogesi:0}` | Geçti |
| 1.6 | `arm` → `set_mode_genisletici AUTO` (görev kendiliğinden başlar) | RUNNING, öğeler sırayla, COMPLETE | AUTO'ya girişten sonra `gorev_durumu` 2 (RUNNING), `gorev_ogesi` 0 (≈ 15,5 s'de görüldü) → 29,1 s'de öğe 1 → 35,3 s'de öğe 2 → 42,6 s'de `gorev_durumu` 4 (COMPLETE) ve kip 7 → 4 (DEPTH_HOLD); araç yer gerçeğinde yürüdü (`fizik/durum` p_n kuzey/doğu: (0,05; 0,01) → (3,79; 3,45) m; kart konum kestiriminin yer gerçeğinden bilinen farkı nedeniyle yol noktalarına birebir oturmuyor, bkz. `docs/olcumler/W5-kestirim-fark-tani.md`) | Geçti |
| 1.7 | `mission_ctl` (AUTO'dayken) | PAUSE → PAUSED(3); RESUME → RUNNING(2); START → RUNNING öğe 0; ABORT → ABORTED(5); ikinci ABORT ve ABORTED'da RESUME → BAD_MODE | Hepsi beklendiği gibi (`reason` 7 BAD_MODE ikinci ABORT ve RESUME için); kip DISARMED iken START → REJECTED 7 | Geçti |
| 1.8 | Çekirdek düzeyinde geçersiz öğe: [WAYPOINT, SCAN_LINES `p[3]` = π, WAYPOINT, WAYPOINT, WAYPOINT] (şemadan geçer) | 202, nihai yanıtta başarısız adım doğru sırada | `{"ack":"REJECTED","reason":6,"adim":2}` (BEGIN = 0, öğe 0 = 1, öğe 1 = 2 ✓). Tek öğeli `p[3]` = π → `adim` 1 ✓; öğe 3'te (5 öğeli görev) → `adim` 4 ✓. | Geçti (bkz. K7: bu girdinin şemada kabul edilmesi) |
| 1.9 | Atomiklik (A4-K51): M1 yüklü (LOADED), ardından öğe 3'ü kötü 5 öğeli M2 yüklenir (`adim` 4 ile reddedilir), sonra AUTO | Eski görev (M1) durur | `gorev_durumu` LOADED korundu; AUTO'da öğe 0, 1, 2 sonra COMPLETE (M1'in 3 öğesi; M2 5 öğeydi) | Geçti |
| 1.10 | Görev RUNNING iken yükleme | ret, `adim` 0 | `{"ack":"REJECTED","reason":7,"adim":0}` (BAD_MODE); görev kesintisiz sürdü | Geçti |
| 1.11 | COMPLETE ve PAUSED iken yükleme | kabul (A4-K51) | COMPLETE'de ACCEPTED; PAUSED'da ACCEPTED ama kip AUTO → DEPTH_HOLD'a indi, sonra RESUME/START BAD_MODE | Geçti (çekirdek tasarımı; bkz. 3, K10) |
| 1.12 | 128 öğe | kabul | 202; ACCEPTED, `adim` `null`; 130 A1 adımı için 2,03 s | Geçti |
| 1.13 | İki yükleme + araya `param_get` | sıralı | Üç komut da 202; yanıtlar: `param_get` 42,91 s, ilk yükleme 42,96 s, ikinci yükleme 43,01 s (iki bileşik komut sıralı; tekil komut araya girdi) | Bulgu (K8) |
| 1.14 | 128 öğe yüklenirken `calistirma/duraklat` (≈ 120 ms sonra) | duraklatmada yeni A1 adımı yok | 18 adım iletilmişti; 1,5 s + 1,0 s duraklama boyunca 18 → 18 (artmadı), yanıt yok; `surdur` sonrası ACCEPTED, `adim` `null` | Geçti |
| 1.15 | 128 öğe yüklenirken `calistirma/durdur` (≈ 150 ms sonra) | yarıda kalan yüklemenin nihai yanıtı | `{"ack":"REJECTED","reason":129,"adim":21}` (LINK_SESSION_END), durum `durduruldu` | Geçti |
| 1.16 | Senaryonun kendi görev yüklemesi (1,0 s) ile panel yüklemesinin iç içe girmemesi | iç içe girmez | Yarış penceresi yakalanamadı: panel yüklemesi iki denemede de senaryonunkinden sonra (1,10 s) işlendi; panel yüklemesi ACCEPTED. Koruma doğrulanmadı | Doğrulanamadı |

### 2.2 `param_apply` / `param_save` (madde 2; ikili: sonra; silahsız, aksi belirtilmedikçe)

Parametreler: `REF_DEP_RATE` 0x0548 (F32, A), `REF_YAW_RATE` 0x0549, `LIM_PQ` 0x0546, `LIM_R` 0x0547 (F32, A), `THR_OFF_MASK` 0x0539 (U32, A), `MAN_TAU_Z` 0x0562 (F32, B).

| # | Adım | Beklenen | Gözlenen | Sonuç |
|---|---|---|---|---|
| 2.1 | `param_get` 0x0548 / 0x0549 / geçersiz 0xFFF0 | 0,25 / 0,35 / REJECTED 5 | `value` 0,25 / 0,349999994 (f32) / `{"ack":"REJECTED","reason":5,"param_id":65520}` (değer alanı yok, A3-K102) | Geçti |
| 2.2 | `param_apply` [0x0548 = 0,2; 0x0549 = 0,3], geri okuma | ACCEPTED `adim` `null`; geri okumada yeni değerler | `{"ack":"ACCEPTED","reason":0,"adim":null}`; geri okuma 0,200000003 / 0,300000012 | Geçti |
| 2.3 | Geçersiz kimlik (0xFFF0); yanlış tip (0x0548 I32); aralık dışı (0x0548 = 9,0) | REJECTED, `adim` 0 | Üçü de `{"ack":"REJECTED","reason":5,"adim":0}` | Geçti |
| 2.4 | Şema: I32 + ondalık değer; `param_id` 70000; U32 + negatif; 0 öğe; `param_save` 998 öğe | eşzamanlı ret | Hepsi 422 `gecersiz_deger` | Geçti |
| 2.5 | `param_save` 0 öğe; 1 öğe (0x0548 = 0,22); tekrar | ACCEPTED, `adim` `null`, `save_gen`/`save_len`/`save_crc` | `save_gen` 1 → 2 → 3, `save_len` 1776, `save_crc` 3514551769 / 1170893765 / 1170893765 (değer aynı kalınca CRC aynı); sonraki `param_save` (başka değerle) `save_gen` 4, `save_crc` 2283575677; geri okuma 0,219999999 | Geçti |
| 2.6 | 997 yinelenen öğe (0x0548 değişen) | ACCEPTED | `adim` `null`; süre 15,3 s (998 adım ≈ 15,3 ms/adım); son değer 0,23 | Geçti |
| 2.7 | Silahlıyken: B sınıfı (0x0562 = 70); A sınıfı (0x0548 = 0,24); `param_save` 0 öğe | REJECTED ARMED (2) adim 0; ACCEPTED; REJECTED ARMED adim 1 | Aynen: `{"ack":"REJECTED","reason":2,"adim":0}`; ACCEPTED (geri okuma 0,239999995); `{"ack":"REJECTED","reason":2,"adim":1}` | Geçti |
| 2.8 | Sol'un uyarısı: [0x0546 = 0,7 geçerli, 0xFFF0 geçersiz] → REJECTED `adim` 1 (PARAM_COMMIT hiç gönderilmez); sonra masum `param_apply` [0x0547 = 0,5] | 0x0546 kabul edilmemiş kalmalı | Zincir `adim` 1 ile reddedildi; hemen ardından `param_get` 0x0546 = 0,8 (uygulanmadı); masum `param_apply` ACCEPTED; **sonra 0x0546 = 0,699999988: ilk zincirin kabul edilmiş SET'i sonraki commit'e sızdı** | **Kaldı** (K4) |
| 2.9 | `THR_OFF_MASK` = 255 (A sınıfı), sonra 0 | grup denetimi? | 255 kabul edildi (commit ACCEPTED), 0 ile geri alındı | Bulgu (K11) |
| 2.10 | İki bileşik art arda (`param_apply`, `param_save`) | sıralı, ikisi kabul | Sıralı: 22,65 s ve 22,70 s | Geçti |

### 2.3 `manual` (madde 3; ikili: sonra; silahlı, kip MANUAL)

| # | Adım | Beklenen | Gözlenen | Sonuç |
|---|---|---|---|---|
| 3.1 | `manual` X = 0,3 | 202; kartta ACCEPTED; itki | 202; `yer_istasyonu_yaniti` ACCEPTED reason 0; itki N: [4,05; 4,05; 4,26; 4,26; 0,64; 0,64; −0,85; −0,85]; ≈ 3 s sonra araç ≈ 0,68 m ileri gitmişti (`fizik/durum` p_n x) | Geçti |
| 3.2 | X = 1 / X = −1; Y, Z, K, M, N = 0,3 | her eksen itki üretir | Toplam itki X = 1: [13,7; 11; 14,1; 14,1; 3,3; 0,6; −5,4; −2,7] N; X = −1: [−14,1; −14,1; −10,7; −10,8; −3,4; −3,5; 1,1; 1,2] N; Y/Z/K/M/N = 0,3 için de nötr dışı, farklı örüntüler | Geçti |
| 3.3 | Sıfır eksen | itki 0 | Tüm iticilerde 0 N | Geçti |
| 3.4 | Aralık: 1,5; ±1,0000001; `[NaN…]`; `["NaN"…]`; `Infinity`; `1e999`; 5 ve 7 öğe; `null`, dizgi, bool, iç içe öğe; fazladan alan; `axes` yok | ret | 1,5 / ±1,0000001 / dizgi / 5–7 öğe / null / bool / iç içe / fazladan alan / `axes` yok → 422 `gecersiz_deger`; çıplak `NaN`, `Infinity`, `1e999` → 400 `gecersiz_istek` (JSON çözülemedi) | Geçti |
| 3.5 | Sınır değerleri: tümü +1, tümü −1, −0,0 | kabul | 3'ü de 202 | Geçti |
| 3.6 | Patlama: 300 istek (8 eşzamanlı bağlantı, 55 ms duvar), sonra son istek 0,5 | kuyruk büyümez; en yenisi geçerli | 300 + 1 istek 202; karta 4 `manual` gitti (`yer_istasyonu_yaniti` 4 olay; komut_no 38, 151, 269, 333); son istek `uygulandi`; patlama sonrası itki 0,5 ölçeğinde ([6,44; 6,43; 7,09; 7,09; 0,97; 0,96; −1,53; −1,52] N); A3 halka taşması 0 | Geçti |
| 3.7 | Patlamada üzerine yazılan isteklerin durumu | uygulandı ya da reddedildi | `GET /komutlar/33`, `/133`, `/283` → `kuyrukta` (kalıcı: 1,5 s sonra da); 300 istekten yalnız 3 `komut_sonucu` olayı | **Bulgu** (K5) |
| 3.8 | Sürekli ≈ 87 Hz (5 s duvar, 435 istek) | kart ≤ 50 Hz | 435 isteğin hepsi 202; kart yanıtı 252 (5,5 s sim → 45,8 Hz); yanıt aralıkları min = ort = maks = 20,00 ms | Geçti |
| 3.9 | Tek `manual` (X = 0,4) sonrası 60 s sim | — (A4'te süre sınırı yok) | itki 25,9 N sabit, 60 s sonra da (35,0 → 95,4 s) | Bulgu (K3; bkz. 4e) |

### 2.4 Canlı olmayan durumlar ve izleme kipi (madde 5; ikili: sonra)

| # | Durum | Beklenen | Gözlenen | Sonuç |
|---|---|---|---|---|
| 5.1 | `yuklendi`, `beklenen_run_id` = `null` | ret | dört komut da 409 `canli_calistirma_yok` ("canlı çalıştırma gerektiren uçta beklenen_run_id null", A3-K54); uydurma `run_id` → 409 `beklenen_durum_uyusmuyor` | Geçti |
| 5.2 | `durduruldu` (`run_id` ve `null` ile) | ret | dört komut da 409 `canli_calistirma_yok` ("canlı çalıştırma yok", A3-K91) | Geçti |
| 5.3 | İzleme (`--kayit-dizini` ile üretilen 16,3 s'lik kayıt; `POST /izleme/baslat`) | ret | dört komut da 409 `izleme_etkin` ("izleme sürüyor", A3-K69); `izleme/bitir` sonrası durum `durduruldu` | Geçti |
| 5.4 | `duraklatildi` | kabul, sürdürülene dek beklemede | `manual`, `param_apply`, `mission_upload` 202; `manual` ve `mission_upload` `kuyrukta`, `param_apply` `uygulandi` (bileşik başlatıldı, A1 adımı yok); `surdur` sonrası üçü de yanıtlandı (`manual` ret: kip DISARMED) | Geçti |
| 5.5 | `hazirlaniyor` | — | denenmedi | Doğrulanamadı |

### 2.5 Bağlantı emülatörü (kapsam dışı ek deneme; ikili: sonra)

L1 profilinde (60 ms, yukarı yönde %15 kayıp), 10 öğeli `mission_upload` 6 kez: 6'sı da `{"ack":"REJECTED","reason":128,"adim":k}` (LINK_DROPPED) ile bitti, k = 1, 2, 8, 5, 5, 1 (12 adımın hiç düşmeme olasılığı 0,85¹² ≈ %14; 6 başarısızlık olasılıkla uyumlu, tek koşu); yeniden gönderme yok; adım başına gecikme ≈ 60 ms. Aynı profilde `param_apply` (2 öğe) ve `param_save` (0 öğe) ACCEPTED (`save_gen` 1). `yer_istasyonu_komutu` aşamaları: `emulatore_verildi` 33, `karta_iletildi` 27, `emulator_dusurdu` 6. Bağlantı kaybında nihai yanıt ve başarısız adım doğru bildiriliyor (A3-K101/102).

## 3. Bulunan hatalar ve bulgular (önem sırasıyla)

Satır numaraları tahmindir (okunan çalışma ağacı `e9e1952`; çekirdek satırları düzeltmeden sonraki sürümdür).

| # | Önem | Bulgu | Yer (tahmin) |
|---|---|---|---|
| K1 | **EMNİYET (orta)** | Acil durdurma bırakılınca, acil öncesinde saklanmış MANUAL eksenleri yeni bir `manual` gönderilmeden itkiyi geri getiriyor. "önce" ve "sonra" ikilisinde aynı: acil boyunca akış kesildiğinde bile bırakmadan 15 ms sonra PWM yükselmeye başlıyor ve ≈ 0,5 s'de tam değere (32,03 N toplam) varıyor. Mimarın düzeltmesi yalnız acil sırasında gelen eksenleri saklamamayı kapsıyor; acil öncesi saklı eksenler `ida_kon_manual_izle` içinde acil durdurmada silinmiyor. Mimarın bildirdiği AB-276 ile aynı kök; MANUAL için sonucu daha belirgin (operatör komutu "geri gelir"). | `core/src/kontrol/kontrol.c:227-233` (`ida_kon_manual_izle`: koşul listesinde `ida_kon_acil_kisitli` yok) |
| K2 | **EMNİYET (orta; "önce" ikilisinde)** | Acil durdurma etkinken gelen `manual` saklanıyor ve acil bırakılınca (yeni komut olmadan) itki geri geliyordu: "önce" 3 s sonra 32,03 N; "sonra" 0 N. Düzeltme çalışıyor. | `core/src/kontrol/kontrol.c` `ida_kon_komut` (düzeltme öncesi sürüm: kip denetiminden sonra koşulsuz `memcpy`); düzeltme `kontrol.c:253-262` |
| K3 | **EMNİYET (orta)** | `manual` eksenleri süresiz geçerli: tek gönderimden 60 s sim sonra itki aynı (25,9 N). Tek sınır yer istasyonu nabzı kaybıdır (`GCS_KAYIP_MS` 3 s) ve nabzı ağ geçidi panelden bağımsız üretir (1 Hz; `plan_sinir`); panel/WebSocket kapansa ya da panel son "sıfır eksen" iletisini göndermeden çökse araç son eksenle sürmeye devam eder. Panel görevi "bırakılınca bir kez sıfır" bu yüzden tek koruma. | `sim/sunucu/src/sunucu.cpp:1836` (nabız her koşuda), `core/src/kontrol/kontrol.c:227-233` (zaman aşımı yok) |
| K4 | Orta (parametre) | `param_apply`/`param_save` zinciri `PARAM_COMMIT`'ten önce `PARAM_SET` reddiyle kesilince daha önce kabul edilen değerler çekirdekte beklemede kalıyor ve **sonraki, ilgisiz** bir `param_apply` bunları da uyguluyor (gözlenen: 0x0546 0,8 → 0,7). A1-K125 dizisinde bekleyenleri atan adım yok; ağ geçidi de başarısızlıkta temizlik yapmıyor. | `core/src/param/param_komut.c:48` (bekleyen yazılır), `:172` (yalnız commit atıyor); `sim/sunucu/src/bilesik_komut.cpp` `sonuc_al` (hata yolunda bir şey gönderilmiyor) |
| K5 | Orta-düşük | 50 Hz'in üstünde gönderimde tek yuvanın üzerine yazılan `manual` istekleri için hiç `komut_sonucu` üretilmiyor: `GET /komutlar/N` sonsuza dek `kuyrukta`. 300 istekten 3 `komut_sonucu`. A3-K56/K57 (her kuyruğa alınan komut için nihai sonuç; "komut_no sırasıyla") ile çelişir; panelin 20 Hz'lik gönderiminde tetiklenmez (panel kaydı takılı "KUYRUKTA" kalırdı). Sol'un raporu yanıt olmadığını söylüyor; `komut_sonucu` yokluğunu söylemiyor. | `sim/sunucu/src/a3_baglanti.cpp:221-232` (tek yuva; eski giriş ezilir), `sim/sunucu/src/sunucu.cpp:3920-3946` (`a3_manual_hizmet`: yalnız yuvadaki en yeni istek işlenir) |
| K6 | Düşük | `manual` ack'i, eksenler atılsa bile ACCEPTED: silahsız (kip MANUAL), acil durdurma etkin, GCS kaybı. Panel "kabul" görür ama komut etkisizdir; "önce" ikilisinde de ack aynıydı (orada silahsızda saklanıp sonra siliniyordu). Kullanıcıya yanlış güven riski; A4 §3.17 sonucunu koruma kararı. | `core/src/kontrol/kontrol.c:255-262` |
| K7 | Düşük | Katalog `SCAN_LINES` `p[3]` aralığı (−π, π] ve `maximum` olarak çift duyarlıklı π'yi kabul ediyor; ağ geçidi bunu `float` yapınca 3,14159274 oluyor ve çekirdeğin `PI_ALT` (3,1415925) sınırı onu reddediyor. Sonuç eşzamanlı 422 yerine 202 + `adim` k, ret 6 (OUT_OF_RANGE). 3,1415925'e kadar kabul. `GUIDED_SP`'de `yaw` için de aynı kenar vardır (denenmedi). | `protocol/komutlar.json` (`SCAN_LINES` `p[3]`); `core/src/gorev/gorev_yukle.c:30,117`; `sim/sunucu/src/bilesik_komut.cpp:41` (`dizi_coz`) |
| K8 | Düşük | Tekil komutlar bileşik komutun ortasında araya giriyor: `param_get` yanıtı (42,91 s), daha önce kabul edilen `mission_upload` yanıtından (42,96 s) önce geldi. Yalnız öteki bileşikler bekletiliyor. Çekirdek durumu açısından zararsız (görev yükleme atomik) ama yer istasyonu sıra garantisi sözleşmede belirsiz. | `sim/sunucu/src/sunucu.cpp:3755-3775` (`bilesik_bekliyor` yalnız `g.bilesik` için) |
| K9 | Bilgi | Bileşik komutun `komut_sonucu` olayı (`uygulandi`) komut işleme alındığında geliyor, A1 adımları bittiğinde değil (nihai sonuç yalnız `yer_istasyonu_yaniti`'nda); örn. `param_apply` duraklatılmış koşuda `uygulandi` görünürken hiçbir adım gitmemişti. Panelin "uygulandı" ile "karta ulaştı"yı ayırması gerekir. | `sim/sunucu/src/sunucu.cpp:3818-3820` |
| K10 | Bilgi | PAUSED'ta görev yüklemek (A4-K51 izinli) AUTO kipini DEPTH_HOLD'a düşürüyor; sonraki `mission_ctl` RESUME/START BAD_MODE alır. Çekirdek tasarımına uygun (AUTO'da yürüyen/duraklamış görev yoksa DEPTH_HOLD), panelin "görev yükle" düğmesi PAUSED'ta bunu bildirmeli. | `core/src/gorev/kip.c` (AUTO satırı) |
| K11 | Bilgi (kapsam dışı) | `param_apply` ile `THR_OFF_MASK` = 255 (tüm iticiler devre dışı) A sınıfı olduğundan kabul ediliyor; silahlıyken de kabul edileceği kod okumasından çıkıyor (denenmedi). | `core/src/kontrol/kontrol_param.def:86` |
| K12 | Bilgi | Silahlandırma sonrası kip DISARMED (1) kalıyor (`silahli` = 1, `kip` = 1) ve `set_mode_daraltici` ile MANUAL'a alınıyor; `kip` MANUAL iken `silahli` = 0 olabiliyor (silahsızken `set_mode_daraltici MANUAL` kabul). Çekirdek kip tablosundan (`kip.c` DISARMED satırı) bilinen davranış; panel `kip` ile `silahli`'yı birlikte göstermeli. | `core/src/gorev/kip.c` |
| K13 | Bilgi | `yer_istasyonu/durum` kanalına L0'da (emülatörsüz) hiç çerçeve gelmedi (yalnız `kart/durum`); harita `kart/durum` kullanıyor. | — (A3-K106 ile uyumu doğrulanmadı) |
| K14 | Bilgi | 50 eşzamanlı yeni bağlantıyla `manual` patlaması `fetch failed` verdi (neden ayrıştırılmadı); 8 bağlantıyla 300 istek sorunsuz. Panel için önemsiz (tek tarayıcı, ≤ 6 bağlantı). | `sim/a3/src/sunucu.cpp:210` (yorum: dolu yuva reddi) |

## 4. EMNİYET gözlemleri (yalnız gözlem; hiçbir şey değiştirilmedi)

"Beklenenin dışında" olanlar **EMNİYET** diye işaretlendi. Sütunlar: **önce** = 90e3956 ikilisi (a81fdf…), **sonra** = e9e1952 ikilisi (20127b…).

| # | Durum | Beklenen | önce | sonra |
|---|---|---|---|---|
| 4a-0 | Silahsız, kip DISARMED: `manual` 0,5 | REJECTED (BAD_MODE 7); itki 0 | REJECTED 7; itki 0 | aynı |
| 4a-1 | Silahsız: `set_mode_daraltici MANUAL` | — | ACCEPTED; `kip` 2, `silahli` 0 | aynı |
| 4a-2 | Silahsız, kip MANUAL: `manual` 0,5; 3 s bekle | itki 0 | ack ACCEPTED; itki 0 (CSV: `armed` = 0 satırında `pwm_uret` her zaman nötr) | aynı |
| 4b-1 | Silahsızken `manual`; ≈ 5 s sonra `arm`; yeni `manual` yok | itki 0 | itki 0 | itki 0 |
| 4b-2 | Silahsız (kip MANUAL) `manual`, hemen ardından `arm`; yeni `manual` yok. Üç ayrı koşu: 12 (gecikme 0–20 ms, sabit sıra), 60 ve 150 (gecikme rastgele 0–3 ms) deneme | itki 0 | İlk 12 denemede 3'ünde itki 32,04 N: üçünde `arm`, `manual`'dan 3 faz adımı ÖNCE işlenmişti (normal sıra: silahlıyken kabul edilen `manual`), sızıntı değil; `manual` önce işlenen 9 denemede itki 0. 60 denemede `manual` önce işlenen 34'ünde, 150 denemede 115'inde itki 0 (111'inde `arm`, `manual`'dan 1–3 faz adımı sonra işlendi, yani aynı denetim penceresinde). `arm` hiçbir denemede `manual` ile AYNI fizik adımında işlenmedi (en yakın +1 adım). **Silahsız `manual`'ın silahlanmayla birlikte saklandığı çekirdek yolu A3 üzerinden 222 denemede yeniden üretilemedi.** | 12 denemede 1 itkili (`arm` önce); 40 denemelik koşuda `manual` önce işlenen 30'unda itki 0; aynı fizik adımına düşen 1 denemede de itki 0 |
| 4b-3 | `manual` 0,5 → `disarm` → `set_mode MANUAL` → `arm`; yeni `manual` yok | itki 0 | 0 | 0 |
| 4c | Acil durdurma BASILI; araya `manual` 0,5; sonra acil BIRAKILIR (jetonlu); yeni `manual` yok | acil boyunca gelen eksen saklanmamalı → itki 0 | ack ACCEPTED; acil boyunca itki 0; **bırakıldıktan 3 s sonra 32,03 N — EMNİYET (düzeltildi: bkz. sağ)** | ack ACCEPTED; bırakma sonrası itki 0 ✓ |
| 4d-1 | `manual` akarken (20 Hz, 0,5) acil durdurma BASILI | itki aynı ya da bir sonraki denetim adımında 0 | Komut fizik adımı 50129'da işlendi (62,6613 s); CSV'de `estop` = 1 ilk satır 62,665 s (+3 fizik adımı, 3,75 ms); bu satırda `pwm_uret`, `pwm_yur`, `pwm_fiz` hepsi nötr: acil satırından sonra **0 denetim adımı** gecikme; 2,5 s boyunca itki 0 (akış sürdü) | Komut 50181 (62,7263 s); `estop` = 1 ilk satır 62,730 s; hepsi nötr aynı satırda; 0 adım gecikme; 2,5 s boyunca itki 0 |
| 4d-2 | Akış kesildi (acil sürüyor); acil BIRAKILIR | yeni komut yok → itki 0 | **EMNİYET:** 3 s sonra 32,03 N: bırakma adımı 52205 (65,256 s); `estop` = 0 ilk satır 65,26; +3 satırda (15 ms) `pwm_uret` yükselmeye başlıyor, +6 satırda (30 ms) `pwm_fiz`; ≈ 106 satırda (0,53 s) tam değer (97 µs sapma); bu eksen acil basılmadan önce gelmişti | **EMNİYET (aynı):** bırakma 52241 (65,301 s); aynı rampa, 3 s sonra 32,03 N |
| 4d-3 | Acil durdurma basılı satırlar (tüm koşu) | `estop` = 1 satırlarında itki 0 | `estop` = 1 satır 1123, hepsinde `pwm_fiz` nötr | 1130 satır, hepsinde nötr |
| 4d-4 | `disarm` sonrası | itki 0 | `armed` = 0 satırlarında `pwm_uret` nötr; yine de `pwm_fiz` 3 satır (15 ms) nötr değil (97 µs) | aynı (3 satır) |
| 4e-1 | Tek `manual` (0,4) sonra gönderim kesilir; nabız sürüyor | süre sınırı var mı? | itki 25,90 N, 20 s sonra aynı | 60 s sonra aynı (25,9 N) — **EMNİYET (K3): süresiz geçerli** |
| 4e-2 | Yer istasyonu nabzı hiç yok (yerleşik `bos` senaryo; nabız yalnız dosya senaryosunda ve yerleşik `z1`'de üretiliyor); 8 s sonra `arm`, `set_mode MANUAL`, `manual` 0,5 | `GCS_1` (3 s) sonrası eksenler saklanmaz | denenmedi | `arm` ACCEPTED (nabızsızken de), `set_mode MANUAL` ACCEPTED, `manual` ack ACCEPTED, itki 0 (eksenler atıldı; K6) |
| 4e-3 | Nabız kesilince (koşu ortasında) | eksenler düşer | **Doğrulanamadı:** nabzı kesen bir yol yok (ağ geçidi nabzı bütün koşu boyunca kendisi üretiyor; komut satırı bayrağı ya da dosya senaryosu anahtarı yok, yerleşik `z1`'in `t_hb_kes_s` alanı komut satırından verilemiyor; emülatör nabzı taşımıyor) | doğrulanamadı |

Özet: itki boyunca acil durdurma, silahsızlık ve `disarm` kapıları beklenildiği gibi sıfırladı (acil durdurmada denetim adımı gecikmesi 0; `disarm`'da çekirdek çıktısı 0, uygulanan PWM'in nötre dönüşü 3 satır). Beklenen dışı olanlar: K1, K2 (düzeltilmiş), K3.

## 5. Doğrulanamayanlar

- Çekirdekteki "silahsızken saklanan `manual` silahlanınca itki üretir" yolu ("önce" ikilisinde): A3 üzerinden 222 denemede (12 + 60 + 150) tetiklenemedi; `arm` hiçbir denemede `manual` ile aynı fizik adımında işlenmedi (aynı çağrıya düşme için şart gibi görünüyor; gözlenen 24 ilk-koşu `manual` işleme adımının 23'ü 4'ün katı, yani denetim adımı sınırında; biri (adım 37153) değildi; bu bir eğilimdir, kanıt değil), yani "önce" ikilisindeki sızıntı yolunun varlığı bu denemeyle ne doğrulandı ne çürütüldü; ağ geçidi üzerinden erişilebilirliği düşük görünüyor.
- Koşu ortasında yer istasyonu nabzı kaybı (4e-3).
- `hazirlaniyor` durumunda dört komutun reddi.
- Senaryonun kendi görev yüklemesiyle panel yüklemesinin iç içe girmemesi (yarış penceresi yakalanamadı, 2.1/1.16).
- `mission_upload`/`param_*` için "önce" ikilisi (yol mimarın düzeltmesinden etkilenmiyor ama denenmedi).
- WebSocket yayınlarının tamamı (yalnız `kart/durum`, `fizik/durum`, `emniyet/girdiler` okundu); A6 kayıt içeriği (kayıt dosyası yalnız izleme için kullanıldı); tarayıcıdaki panel.
- Kart (HIL): bu işte kart yok. Windows/MSVC `/W4`.
- Kayıp altında `manual` (emülatör L1/L2) ve emülatörde bileşik komutun `bayat_yetki` yolu (genişletici bileşik komut yok; `mission_upload` vb. nötr).
- `GUIDED_SP` `yaw` π kenarı (K7'ye benzer; denenmedi).
- Sayıların hepsi tek koşu, "ölçüm, SIL, bu Mac"; tekrarlı ölçüm ve dağılım yok.
