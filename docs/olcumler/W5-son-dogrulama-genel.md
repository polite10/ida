# W5-son-dogrulama-genel — bugün birleşen simülatör ve panel işlevlerinin gerçek `ida_sim` ile elle denenmesi (Mac, SIL)

| | |
|---|---|
| Görev | Mimar oturumunun verdiği doğrulama işi (2026-12-01; kullanıcı: deneme ve test işleri Sonnet agent'larına). Bağlı belgeler: `docs/olcumler/W5-kayit-izleme-deneme.md`, `docs/olcumler/W5-ariza-enjeksiyon-deneme.md`, `docs/olcumler/W5-gorev-yukleme-deneme.md` (aynı tür denemelerin önceki turları) |
| Dal / taban | `claude/fable-improvements-review-124bc4`, uç `456d007` |
| Uygulayan | `ida-hafif-uygulayici` (Sonnet) |
| İkili | `build/host-release/sim/sunucu/ida_sim` (SHA-256 ilk 12: `7ab5262f3e7b`; derleme zamanı 14:32). Ürün kaynaklarında (`sim/`, `core/`, `protocol/`; `.c/.cpp/.h/.hpp`) ikiliden yeni olan tek değişiklik test dosyalarıdır; `web/dist` de `web/src`'ten eskimiş değildi (dosya zamanı karşılaştırması). Yeniden derleme gerekmedi. İkili kendi geçici dizinime kopyalanıp oradan koşuldu |
| Makine | Apple M3 Pro, macOS 27.2.1; makine boş değildi (yük ortalaması ≈ 1,5–1,9; aynı oturum dizininde başka agent'ların `ida_sim` ve Godot süreçleri koşuyordu; onlara dokunulmadı) |
| Niteliği | **Elle yapılan deneme; kabul testi değildir.** Test yazılmadı, `ctest`/`npm test` koşturulmadı (K35). Ürün kodu ve belge değiştirilmedi, commit atılmadı; yalnız bu rapor yazıldı. Sayılar "ölçüm, SIL, bu Mac"; hepsi tek koşudur, tekrar ya da dağılım yoktur. Kart, seri port, Godot/3B, `--a2-port` kullanılmadı |

## 1. Yöntem

- Sim: `--a3-port 0 --a3-kok web/dist --a3-bekle --a3-surekli`; adres ve jeton standart çıktıdan okundu (bu belgede jeton yok). Çalıştırma REST `POST /api/v1/calistirma/baslat` ile başlatıldı (`beklenen_run_id: null`, güncel `durum_rev`).
- Sürücüler (depoya girmedi): Node (`fetch`, Node 22 `WebSocket`); WebSocket tarafı için web paketinin kendi `A3Baglanti` sınıfı esbuild ile paketlenip kullanıldı (`kart/durum`, `ariza/etkin` kanalları). Yer istasyonu komutları `POST /yer_istasyonu/komut`; kart yanıtı `GET /olaylar` içindeki `yer_istasyonu_yaniti` ile okundu.
- Madde 1: `--sil-hiz 0 --csv`; kapanış satırları SIGINT ile alındı. Madde 2–5: `--sil-hiz 1` (gerçek zaman), madde 5'te `hiz` ucuyla 20×.
- Madde 6: `tools/canli.sh` aynen çalıştırıldı (yan etkisi: betik `--sonar` bayrağını varsayılan verir).
- Madde 7: Claude arayüzündeki yerleşik tarayıcı panesi (`mcp__Claude_Browser__*`; pane denemenin büyük bölümünde "gizli" idi, bu yüzden canvas çizimleri ilk ekran görüntüsünde boş çıkıp sonrakinde doluyordu; sayfa 1024×768 CSS piksel). Panelin kendi düğmeleri sürüldü; hata ayıklama için sayfada `javascript_tool` ile yalnız okuma ve (B1/B2'yi ayrıştırmak için) sayfa içi geçici stil/özellik değişikliği yapıldı, kaynak dosyaya dokunulmadı.
- Başlattığım bütün süreçler kapatıldı (kapanıştan sonra `ps` ile denetlendi); başkalarına ait süreçler çalışmaya devam ediyor.

## 2. Sonuç tablosu

| # | Madde | Beklenen | Gözlenen (ölçüm, SIL, bu Mac) | Sonuç |
|---|---|---|---|---|
| 1a | Görev koşusu: `gorev-acik-su-sil.toml`, A3 `Başlat`, `--sil-hiz 0` | görev tamamlanır; `çalıştırma geçersiz 0x0`; kaçırılan parti 0 | `baslat` 202; durum `bitti`, `sim_t` 600 s, 480 000 adım, duvar ≈ 2 s (1 s'lik yoklamayla). Kapanış: `görev tamamlandi`; `tamam; parti 120122, kaçırılan 0 … çalıştırma geçersiz 0x0 … karttan seq: sıra dışı 0, kayıp 0`; `kapanış: düzgün; kaçırılan parti 0`; çıkış kodu 0. CSV (120 000 satır): kip 0→1→7 (AUTO, 10,505 s)→4 (DEPTH_HOLD, 420,005 s = görev bitişi); en büyük derinlik 3,013 m (55,9 s); 0,5 m'nin üstünde son an 418,0 s, son derinlik 0,043 m (senaryo başlığındaki "418 s" ile uyumlu); `estop` 0, `fs_level` 0, `fc_state` 0, `sim_izin` 0, `parti_kacirildi` 0, `calistirma_gecersiz` 0x0 | Geçti |
| 1b | Aynısı dalgalı `gorev-acik-su-3b.toml` | aynı | `baslat` 202; duvar 106,3 s (240 s sim; bu sırada makinede başka sim'ler de koşuyordu); 192 000 adım. Kapanış: `görev tamamlandi`; `parti 48122, kaçırılan 0 … çalıştırma geçersiz 0x0`; çıkış kodu 0. CSV (48 000 satır): AUTO 10,505 s → DEPTH_HOLD 80,405 s; en büyük derinlik 1,547 m (hedef 1,5 m); 0,5 m'nin üstünde son an 78,4 s; son derinlik 0,005 m; emniyet sütunları 1a ile aynı kalıpta (`estop` 0, `fs_level` 0, `sim_izin` 0, `calistirma_gecersiz` 0x0) | Geçti |
| 2a | Kayıt: `--kayit-dizini`, kısa koşu, `GET /kayitlar` | açılışta dosya, listede özet | Boş dizinde liste `[]`. Koşu 6 s sürdükten sonra liste: 1 kayıt, `kapanmis:false`, `kademe: telemetri`, `kip: sil`, `sure_ns` ilerliyor (5,02 s). `GET /kayitlar/{id}` 200 (özet, üst veri, ekler). Etkin koşunun kaydını silme: 409 `gecersiz_durum` "etkin çalıştırmanın kaydı silinemez" | Geçti |
| 2b | Koşuyu `durdur`, kayıt kapanışı | kapanmış kayıt, doğru süre | Durdurma 6,01125 s'de; listede `kapanmis:true`, `sure_ns` 6 011 250 000 (durdurma anı; önceki turdaki "durdurulmuş kayıt 240 s" kusuru bu ikilide yok). `GET .../dosya`: `Content-Length` = gövde = disk = listedeki boyut = 611 681 bayt, `application/octet-stream`, `attachment` | Geçti |
| 2c | `kayit_durumu` olayı açılış ve kapanışta | iki olay | `/olaylar`: `basladi` (sira 1, t = 0, `telemetri`) ve `kapandi` (sira 13, t = 6,01125 s); izleme sırasında ek olay yok. Önceki turdaki "sim açılışta ve kapanışta üretmiyor" bulgusu bu ikilide kapanmış | Geçti |
| 2d | `izleme/baslat` → oynat / ara / bitir | durum `izleme`, `run_id` null | 202 → `komut_sonucu` uygulandi; `durum` `izleme`, `run_id: null`, `sim_t` 0. `hiz` 5 ve `oynat` uygulandı; oynarken `sim_t` 3,04 s; `ara` 1 s → 0,5 s sonra 3,535 s (1 + 5×0,5 ile uyumlu); `duraklat` sonrası 0,8 s boyunca `sim_t` sabit (3,794 s); kayıt sonunu aşan `ara` → `reddedildi gecersiz_deger` "konum kayıt sonunu aşıyor"; `oynat` → `izleme_durumu` `kayit_sonu` konum 6 011 250 000; `bitir` → durum `durduruldu`, `run_id` geri geldi. `izleme_durumu` sırası: basladi, oynuyor, arandi, duraklatildi, oynuyor, kayit_sonu | Geçti |
| 2e | İzleme sürerken çalıştırma komutu | 409 `izleme_etkin` | `baslat`, `duraklat`, `surdur`, `durdur`, `sifirla`, `hiz`: hepsi 409 `izleme_etkin` ("izleme sürüyor (A3-K69)"). `adimla` 400 oldu: **benim gövdemde `adim` alanı şemada yok** (deneme hatası; `adimla`'nın izlemedeki yanıtı denenmedi) | Geçti (`adimla` denenmedi) |
| 2f | İzlenen kaydı silme | 409 | 409 `gecersiz_durum` "izlenen kaydın dosyası silinemez; önce izlemeyi bitirin"; dosya diskte kaldı. (Önceki turda izlenen kayıt silinebiliyordu; yeni ikilide korunuyor) | Geçti |
| 2g | İzleme bitince silme | 200 | 200 `kabul`; dosya diskten gitti; liste `[]` | Geçti |
| 3 | Arıza enjeksiyonu (REST) | 202, etkin listede, kaldırma, yasak hedef 422 | `GET /arizalar/katalog` 16 tür. `baro0` `ofset` 4900 Pa (panel gövdesi biçimi, `sure_ns: 0`, `baslangic: hemen`): 202 `E1`; `komut_sonucu` uygulandi (adım 2009); `GET /arizalar/etkin` ve WebSocket `ariza/etkin` kanalında `E1` (`kaynak: elle`); `kaldir` 202 (adım 2461), liste boş. Yasak hedefler `acil_durdurma` (sensör `donma`), `firlatici_io0` (sensör `donma`), `f1` (aktüatör `itki_carpani`): üçü de 422 `gecersiz_deger` "emniyet girdisi, silahlandırma, atış izni ya da fırlatıcı hedefi elle arıza enjeksiyonunda yasaktır"; liste boş kaldı; 3 `ariza_degisti reddedildi` olayı. Emniyet sınıfı (`emniyet_girdisi`, `gcs_komutu`) istekleri gönderilmedi | Geçti |
| 4 | Parametre: `DEP_KP` (0x0550, F32, sınıf A) | oku → değiştir → geri oku → eski değer | `param_get` 0,800000012 → `param_apply` 0,9 `ACCEPTED` → `param_get` 0,899999976 → `param_apply` 0,8 → `param_get` 0,800000012. Ek: aralık dışı 99 → kart `REJECTED` neden 5 `adim` 0 ve değer 0,8 kaldı (A3 düzeyindeki `komut_sonucu` yine `uygulandi`; bileşik komutun bilinen davranışı, önceki turun K9'u) | Geçti |
| 5 | Görev yükleme: senaryo görevinin ilk 3 öğesi | kabul; `gorev_durumu` yüklendi | `mission_upload` (WAYPOINT, DIVE_TO, WAYPOINT) 202; kart yanıtı `ACCEPTED`, neden 0, `adim` null. `kart/durum.gorev_durumu` = 1 (LOADED), öğe 0, yükleme öncesinde de sonrasında da 1 (senaryonun kendi 11 öğeli görevi 1,0 s'de zaten yüklenmişti; yani durum tek başına yeni görevi ayırt etmiyor). Ayırt eden kanıt: `hiz` 20× ile AUTO'ya sürüldüğünde görev `gorev_durumu` 4 (COMPLETE), `gorev_ogesi` 2'de **66,1 s sim'de** bitti (senaryonun kendi 11 öğeli görevi 420 s'de biter, madde 1a) | Geçti |
| 6 | `tools/canli.sh --sil --3b-yok --tarayici-yok --a3-port 47631 --a2-port 47632` | açılır, panel 200, TERM ile süreç kalmaz | Betik 6 s'lik beklemeden önce panel adresini yazdı ("3B: kapalı"; tam süre ölçülmedi). `GET /`, `/panel/{durum,grafik,harita,sonar,atis,emniyet,senaryo,ariza,kayit,parametreler}.html`, `/panel/durum.js`: hepsi 200; bilinmeyen yol 404 (JSON); jetonsuz `/api/v1/surum` 403, jetonlu 200. `kill -TERM` sonrası betik ≈ 1 s'de çıktı; `ida_sim` süreci ve dinleyici port kalmadı. Betiğin gösterdiği günlük kuyruğunda sim kapanış satırları var (bkz. B6). İkinci bir örnek (47641/47642) de aynı biçimde açılıp kapandı. Betiğin çıkış kodu yakalanmadı | Geçti |
| 7 | Paneller, derlenmiş `web/dist`, gerçek sim'e bağlı | konsol hatasız yüklenir; Parametreler "Oku" değer getirir | Giriş sayfası + 10 panel yüklendi; ayrıntı 2.1. **Konsol:** JavaScript istisnası yok; tek kırmızı satır `GET /api/v1/on_denetim` 404 (B3). Arıza panelinde "Arıza enjekte et" **gönderilmiyor** (B1; konsolda 4× "An invalid form control … is not focusable"). Parametreler panelinde düzen çakışması (B2). "Oku": 219/219 değer karttan okundu (≈ 37 s sim; `komut #220`) | Kısmen (B1, B2) |

### 2.1 Panel ayrıntıları (madde 7)

| Panel | Gözlem | Sonuç |
|---|---|---|
| İndeks | 10 panel bağlantısı, her biri jetonu taşıyor | Geçti |
| Durum | Başlat düğmesi çalıştırmayı başlattı ("Başlat #1 — uygulandı"); `KOŞUYOR`, sim zamanı akıyor; derinlik, yön, hız, kestirim farkı (2,49 m; bilinen davranış, `W5-kestirim-fark-tani.md`), bara gerilimi 15,60 V, kart sağlığı ışıkları, sayaçlar dolu | Geçti |
| Grafik | Derinlik, yön, yatay hız çizgileri (yer gerçeği, kart kestirimi, sensör) akıyor; ilk ekran görüntüsünde boş görünmesi pane'in gizli olmasındandı (ikincisinde dolu) | Geçti |
| Harita | Yer gerçeği ve kestirim izi, 5+ yol noktası, "Yürütülüyor · öğe 1 / 11", araç kutusu dolu | Geçti |
| Sonar | Ping360 kutupsal tarama görüntüsü ve Ping1D zaman–menzil şeridi çiziliyor; okumalar: satır hızı 15,5 Hz, düşen satır 0, geçersiz satır 0 | Geçti |
| Emniyet (atış kontrol, yalnız gösterim) | `SAFE`, geri okuma eşit, engel maskesi listesi; hiçbir komut gönderilmedi | Geçti |
| Girdiler (emniyet girdileri ve yer istasyonu) | Girdi tablosu, 18 komutluk liste; **hiçbir emniyet ya da yer istasyonu komutu gönderilmedi** | Geçti (yalnız görüntü) |
| Senaryo | 12 senaryo dosyası listelendi, dosya metni "salt okunur" gösterildi | Geçti (doğrula/yükle denenmedi) |
| Arızalar | Form yükleniyor, katalog türleri dolu; **gönderme çalışmıyor (B1)**; sayfa içinde geçici düzeltmeyle `E1` enjekte edildi, "Etkin arızalar" tablosunda göründü, "Kaldır" ile kalktı | Kaldı (B1) |
| Kayıtlar | `kayit-dizini` olmayan sim'de "0 kayıt · Sunucuda kayıt yok", izleme denetimleri ve hız listesi görünüyor | Geçti (boş liste; kayıtlı akış panelden denenmedi) |
| Parametreler | 219 satırlık tablo; "Oku (219)" → "219 / 219 değer karttan okundu", `T_imu_stale` 20, `VALID_FOR_NS` 100 000 000, `T_imu_gap_tol` 0,100000001 vb. dolu; komut kaydı listesi doldu. Düzen çakışması (B2) | Kısmen (B2) |

## 3. Bulunan hatalar (önem sırasıyla)

Satır numaraları tahmindir.

**B1 — Yüksek. Arıza panelinde "Arıza enjekte et" varsayılan alanlarla hiçbir zaman gönderilmiyor (sessizce).**
Yer: `web/src/paneller/ariza.ts:158-173` (`ariza-desen-iyi` ve `ariza-desen-kotu` girdileri).
Neden: iki Gilbert–Elliott girdisi (gizli kapsayıcıda, `hidden`) `step="0.1" min="0.001"` taşıyor ve varsayılan değerleri `2` ve `1`; HTML'de adım tabanı `min` olduğundan geçerli değerler 0,001 + n·0,1'dir (…, 1,001, 1,901, 2,001) ve `2` ile `1` adım uyuşmazlığıyla **geçersiz** sayılıyor. Gizli kapsayıcıdaki geçersiz girdi tarayıcının yerel form doğrulamasında gönderimi engelliyor ve odaklanamadığı için hiçbir ileti gösterilmiyor. Gönderim kodu hiç çalışmıyor.
Belirti: düğmeye basınca ağ isteği yok (tarayıcının ağ listesinde `POST /arizalar` yok; sim'in `GET /olaylar` listesinde arıza ya da `komut_sonucu` olayı yok, `GET /arizalar/etkin` boş), sayfada ileti yok; konsolda her denemede `An invalid form control with name='' is not focusable`. `form.checkValidity()` = false; geçersiz girdiler tam olarak `ariza-desen-iyi` ve `ariza-desen-kotu` (`validationMessage`: "En yakın iki geçerli değer şunlardır: 1,901 ve 2,001" / "0,901 ve 1,001").
Doğrulama: sayfada yalnız bu iki girdinin `step` değeri `any` yapıldığında (kaynak değişmeden, geçici) form geçerli oldu; aynı form `E1` `baro0` `ofset` 4900'ü gönderdi: "Arıza enjeksiyonu (E1) uygulandı (adım 38.489)", tablo doldu, "Kaldır" çalıştı ("Arıza kaldırma (E1) uygulandı"). Yani sim ve istek katmanı sağlam; engel yalnız bu iki alan.
Neden önceki turlarda görülmedi: önceki arıza denemesi yalnız REST'le yapıldı ("Web paneli ve tarayıcı: açılmadı").
Öneri (uygulanmadı): iki girdiden `min`'i kaldırmak ya da `step: 'any'` (ya da `min: '0.1'`) yapmak; ya da formda `noValidate` ile kendi doğrulamayı kullanmak. Yerleşik tarayıcının motor sürümü bilinmiyor; HTML'in adım-tabanı kuralı tarayıcıdan bağımsızdır ama başka tarayıcıda denenmedi.

**B2 — Orta-düşük. Parametreler panelinde kartlar sıkışıp birbirinin üstüne biniyor (1024×768 CSS px'te).**
Yer: `web/sayfalar/panel/parametreler.html:11-15` (`.param-panel { display: grid; align-content: start }`), `web/src/ortak/tema.css:380-396` (`.icerik` ve `.kart` için `min-height: 0`).
Belirti: `main` kaydırılabilir (görünür 576 px, içerik 1039 px) olduğu halde ızgara satırları ana alanın yüksekliğine sığacak biçimde daralıyor: parametre kartı 270 px, içindeki tablo kabı (`max-height: 55vh` ≈ 422 px) kart gövdesinden taşıyor (`overflow: visible`) ve alttaki "Parametre komut kaydı" kartıyla çakışıyor; tablo satırları kartların altından sızıyor, komut kaydı listesi tablonun üstüne biniyor ("Oku" sırasında ekran görüntüsünde görüldü).
Doğrulama: sayfada geçici `grid-auto-rows: max-content` verilince kartlar 615 ve 771 px oldu, çakışma kalktı, `main` kaydırılıyor.
Öneri (uygulanmadı): `.param-panel` için `grid-auto-rows: max-content`. Yalnız bu görüntü alanında ölçüldü; daha büyük pencerede çakışmanın ne zaman başladığı ölçülmedi.

**B3 — Düşük. Durum paneli ilk açılışta konsolda kırmızı hata üretiyor.**
Çalıştırma başlamadan `GET /api/v1/on_denetim` sözleşmeye uygun 404 dönüyor (`bulunamadi`, "henüz ön denetim raporu yok"); tarayıcı bunu "Failed to load resource" hatası olarak yazıyor. Yalnız gürültü; ilk çalıştırmadan önce paneller (Durum) bu isteği atıyor.

**B4 — Düşük (hipotez). Arıza panelinin "Etkin arızalar" tablosu sık yeniden çiziliyor.**
`find` ile alınan "Kaldır" düğmesi referansı iki kez tıklamadan önce eskidi ("element removed"); koordinatla tıklama çalıştı. Gerçek kullanıcı tıklamasında basma ve bırakma arasında yeniden çizim gelirse tıklamanın kaybolup kaybolmayacağı denenmedi (ölçülmedi). Ayrıca 1024 px genişlikte "Kaldır" düğmesi kartın sağ kenarında kısmen kesik görünüyor.

**B5 — Bilgi. Arıza formunda `ofset` etiketi "ofset *" ; birim ya da açıklama görünmüyor.** Önceki turun K2 düzeltmesi katalogdaki parametre şemasına açıklama (Pa, ≈ 0,5 m) eklemişti; panelde bunun başka bir yerde (ipucu vb.) gösterilip gösterilmediği denenmedi.

**B6 — Bilgi. Sinyalle kapatılan canlı çalışmanın kapanış satırı "HATA: sinyalle kesildi" diyor, A3 durumu "hata" oluyor.** Çıkış kodu 5 ("SIGINT/SIGTERM ile düzgün kapanış", `ida_sim` kullanım metni) ve `kapanış: düzgün`/`kapanış: sinyal` satırları var; yani davranış sözleşmeli, yalnız ön ek yanıltıcı. `tools/canli.sh`'in Ctrl-C ile kapanışında kullanıcı bunu hata sanabilir.

**B7 — Bilgi (ölçüm; tek koşu, makine meşgul). Sim günlüğünün kendi sayıları:** 1× koşuda panel gezintisi ve "Oku (219)" sırasında A3 "sınırdaki çağrılar en çok 2635,4 µs" (başka koşularda 8–177 µs); sonar'lı koşuda "sonar adımı (dünya, duvar) en uzun 10827,6 µs" (bilinen sonar yükü; AB-278 çizgisi). Hiçbirinde kaçırılan parti, halka taşması ya da geçersizlik olmadı. Başka agent'ların süreçleriyle aynı makinede ölçüldüğü için yorumlanmamalı.

## 4. Denenmeyenler / doğrulanmayanlar

- Başka tarayıcılar (Chrome, Safari, Firefox) ve yerleşik panenin motor sürümü; pane gizliyken canvas çizimleri gecikiyor, bu yüzden Grafik/Sonar'ın akıcılığı (kare hızı) değerlendirilmedi, yalnız çizimin geldiği görüldü.
- Panelden: Parametreler "Uygula" ve "Kalıcı kaydet" (yalnız REST'ten `param_apply` denendi), Senaryo "Doğrula/Yükle", Kayıtlar panelinde gerçek bir kayıtla İndir/İzle/Sil, Harita "Görev yükle · Elle kumanda", Emniyet ve Girdiler panellerinde komut gönderimi (emniyet zinciri kapsam dışı; hiçbir emniyet/atış isteği gönderilmedi), Kayıtlar paneli için `--kayit-dizini` açık koşu.
- `izleme` sırasında `calistirma/adimla`'nın yanıtı (kendi gövdem şemaya uymadı); izlemede arıza, emniyet ve yer istasyonu komutlarının 409'u (önceki tur denedi, bu turda yeniden denenmedi).
- Yarım (`kill -9`) ya da bozuk kayıtlar, `tam`/`olaylar` kayıt kademeleri, WebSocket üzerinden `kaynak_kayit` çerçeveleri, kayıt oynatma hızı 20×.
- Arıza türlerinden yalnız `ofset` (REST ve panel) denendi; `esc_sinyal_kaybi`, `bara_kopmasi`, `tumu`, sonar hedefli arızalar, ileri tarihli arıza bu turda denenmedi.
- `mission_ctl`, görev yükleme sınırları (0/129 öğe vb.), `param_save`, AB-277 (yarıda kesilen `param_apply` zincirinin sızması; `W5-param-zincir` işi sürüyor) bu turda denenmedi.
- Windows, kartlı (HIL) çalışma, 3B/Godot, `--a2-port`.
- Bu turun hiçbir sonucu tekrarlanmadı; "Geçti" tek koşuya dayanır.

## 5. Ortam notları (mimara)

- Yerleşik tarayıcı panesinin ortak sekmesi (`seed`), deneme başında başka bir sim'in (başka bir agent'ın) paneline bağlıydı; ben o sekmeyi önce kendi sim'imin adresine gezdirdim, sonra kendi sekmelerimi (`tab-1`, `tab-2`) açıp kapattım. `seed` sekmesi şu anda kapanmış bir sim adresini gösteriyor olabilir; başka bir agent'ın o sekmedeki gözlemi bundan etkilenmiş olabilir.
- Oturum ara dizinindeki başka agent'ların süreçlerine (`emu`, `sd` dizinlerindeki `ida_sim`, `tools/canli.sh` örneği) dokunulmadı.
- Depoda benim değiştirdiğim dosya yok; `git status`'ta görünen izlenmeyen dosyalar (`docs/gorevler/W5-param-zincir.md`, `docs/gorevler/W5-sonar-isci.md`, `docs/gorevler/inceleme/W5-param-zincir-rapor.md`, `viz/proje/test/varlik_testi.gd.uid`) başkasınındır.
