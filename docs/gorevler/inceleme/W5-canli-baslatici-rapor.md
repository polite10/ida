# W5-canli-baslatici raporu

Görev: `docs/gorevler/W5-canli-baslatici.md`. Yazan: `ida-hafif-uygulayici` (Sonnet). Sınıf: emniyet dışı dilim (K23). Dal `is/canli-baslatici` (taban `a41a949`). Test yazılmadı ve test (`ctest`, `npm test`) koşturulmadı (K35). Bu belge bir sol incelemesi değil, uygulayıcının raporudur.

## 1. Ne yazıldı

| Dosya | İçerik |
|---|---|
| `tools/canli.sh` | macOS başlatıcısı: sim + panel + 3B, Ctrl-C'de düzgün kapanış. Seçenekler: `--sil`, `--seri`, `--senaryo`, `--3b-yok`, `--tarayici-yok`, `--kayit-dizini`, `--kademe`; ek olarak `--sonar-yok`, `--a3-port`, `--a2-port`, `--cozunurluk`, `--seri-bul`, `--yardim` |
| `tools/canli.ps1` | Windows eşi (parametre adları: `-Sil`, `-Seri`, `-B3Yok`, `-TarayiciYok`, `-Kademe`, `-KayitDizini`, ...) |
| `scenarios/gorev-acik-su-hil.toml` | Açık deniz gösterimi, HIL 1x, 600 s, sonar için `kalite.sonar = "sade"` |
| `scenarios/gorev-acik-su-sil.toml` | Aynısının SIL eşi (YENİ dosya; görev belgesi izin verdi). HIL eşiyle yalnız `[meta]` ad/açıklama ve `[calistirma]` farklıdır (`gorev-havuz.toml`/`-hil.toml` kuralı); SIL eşi gerçek zamanda koşar (`sil_hiz_carpani = 1.0`, `sil_azami_hiz = false`) |
| `docs/kilavuz/KULLANIM.md` | Operatör kılavuzu |
| `README.md` | "Çalıştırma" bölümü tek komutu öne alacak biçimde güncellendi; "Depo düzeni"ne `docs/kilavuz/` satırı eklendi |
| `docs/gorevler/W5-canli-baslatici.md` | Görev belgesi, aynen |

Görev (iki senaryoda aynı): `ARM` 10 s, `AUTO` 10,5 s; yüzeyde kuzeye 8 m (0,4 m/s); bulunduğu yerde 3 m'ye dalış; 3 m'de 12 m kenarlı karenin dört köşesinden (A (8;3), B (8;15), C (20;15), D (20;3)) iki tur, 0,25 m/s (8 yol noktası); yüzeye çıkış; 590 s'de `DISARM`. 11 görev öğesi.

## 2. Gerçekten çalıştırılarak doğrulananlar

Derleme: `VCPKG_ROOT` yok, bu yüzden görev belgesindeki geçici `vcpkg.cmake` (yalnız `CMAKE_PREFIX_PATH`) ve Xcode SDK yolu ile `cmake --preset host-release ... && cmake --build --preset host-release --target ida_sim` (Release, bu dalın kaynağından) yapıldı; başarılı. `web/`: `npm ci` ve `npm run derle` (kaynak değişmedi; `web/dist` ve `node_modules` git'e girmez) başarılı. `build/host-asan` altında hiçbir şey koşturulmadı.

| Deneme | Komut (özet) | Sonuç |
|---|---|---|
| Senaryo ön denetimi, SIL eşi | `ida_sim --senaryo scenarios/gorev-acik-su-sil.toml --sil-hiz 0 --csv ...` | Çıkış 0; doğrulama uyarıları yalnız A5-K71, A5-K36 (`taban_derinligi_m` yok), A5-K108 (soğurma); `görev tamamlandi`; kaçırılan parti 0, çalıştırma geçersiz `0x0` |
| Aynı, sonarla | `... --sonar --sil-hiz 0 --sonar-csv ...` (12 s duvar) | Aynı sonuç; Ping1D 12000, Ping360 8888 kayıt, kayıp 0 |
| SIL koşusu, CSV | araç derinliği (yer gerçeği) | 41,7 s'de 0,5 m geçti, 53,7 s'de 2,8 m'ye vardı; güzergâhta 2,777–2,936 m; 418 s'de 0,5 m'nin altına indi; kip yüzeyde `4`; 590 s'de `armed = 0` |
| Güzergâh sırası | CSV'deki yön dizisi | Yön dizisi (K kuzey, D doğu, G güney, B batı): D, K, B, G, D, K, B (A→B, B→C, C→D, D→A, A→B, B→C, C→D); iki tur, 8 yol noktası sırayla; ardından yüzeye çıkış |
| Sonar tabanı görüyor mu | Ping1D `mesafe_m` | Örneklenen anlarda (40 s aralıkla) güzergâhta 2,90–2,96 m (taban 6 m'de, araç 3 m'de); yüzeyde 5,55 m |
| HIL eşi, kartsız | `ida_sim --senaryo scenarios/gorev-acik-su-hil.toml --sonar --karsi pty` 15 s, sonra SIGINT | Doğrulama aynı; 2985 parti, kaçırılan 0; sinyalle çıkış 5 (düzgün kapanış) |
| Duman: `tools/canli.sh --sil --3b-yok --tarayici-yok` | sahte terminalde (pty) 8 s, `curl`, Ctrl-C (0x03) | Panel adresi yazıldı; `curl http://127.0.0.1:<port>/` -> `200 text/html`; Ctrl-C sonrası betik çıkış 0, `ida_sim` günlüğünde "kapanış sinyali alındı: düzgün kapanış", `ida_sim` süreci kalmadı. SIGTERM ile de aynı |
| Uçtan uca (SIL) | pty'de `canli.sh --sil --3b-yok`, A3 REST ile `baslat` ve `hiz 100`, bitiş beklendi | `durum = bitti`, `sim_t = 600 s`, geçerli, kaçırılan parti 0, `görev tamamlandi`; sim `--a3-surekli` gereği açık kaldı; Ctrl-C ile temiz kapanış |
| 3B kolu (sahte Godot + sahte `open`) | `GODOT=<sahte betik>`, `PATH` başına sahte `open` | Godot `--path viz/proje --resolution 1920x1080 -- --a2-port <n>` ile başlatıldı; `open -a "/Applications/Google Chrome.app" <adres>` çağrıldı; Ctrl-C'de sahte Godot sinyal aldı ve çıktı; öksüz süreç yok |
| `--kademe` | `--kademe sade` ve `tam`, A2 açık | A3 `/durum` `kademeler.gorunum` değeri sırasıyla `sade` ve `tam`; geçici `scenarios/.canli-gecici-<pid>.toml` çalışırken var, çıkışta silindi |
| A2 sahipliği başkasında | ikinci sim'e kilit alınamadı | Betik uyarı yazdı, Godot'yu BAŞLATMADI, panel çalıştı |
| Port meşgul | A3 portu başka sim'de | "ida_sim açılışta sonlandı (çıkış kodu 2)" ve günlük ("port kullanımda olabilir"), çıkış 1 |
| Seri kolu, kartsız | `--seri <sahte pty aygıtı>` (gerçek karta dokunulmadı) | Açılış adresi yazıldı, panel yanıt verdi, Ctrl-C ile kapandı |
| Hata yolları | eksik ikili/eklenti, kip uyuşmazlığı, `--sil` + `--seri`, geçersiz seçenek | Anlaşılır ileti ve üretici komut, çıkış 1 ya da 2 |
| `tools/canli.ps1` söz dizimi | PowerShell 7 ayrıştırıcısı (`Parser.ParseFile`) | Hata yok. `-Yardim`, `-SeriBul` (aygıtsız), port aralığı ve `-Sil -Seri` hata yolları macOS'taki `pwsh` ile koşturuldu |
| `python3 -I tools/denetim/belge-denetimi.py` | belge ve depo denetimi | 0 bulgu |

## 3. Doğrulanmayanlar

- **`tools/canli.ps1` hiçbir Windows makinesinde koşturulmadı.** Windows'ta ST-LINK sanal portunun bulunması (`Win32_PnPEntity` adında "ST-Link" ve "(COMn)" varsayımı), `COM10` ve üstü adların `ida_sim`'ce açılması, Ctrl-C'nin sim'e ulaşıp düzgün kapanması, `Start-Process -NoNewWindow` ile Godot'nun çalışması ve `-Kademe` kopyasının yazılması varsayımdır.
- **Kartlı (HIL) gerçek koşu yapılmadı** (kart kullanılmadı). `--a3-bekle` ile HIL'de `Başlat` sonrası el sıkışma, hazırlık oturumu ve koşunun geçerliliği görülmedi. Otomatik seri port bulma yalnız `--seri-bul` ile (aygıt açılmadan) denendi.
- **3B pencere hiç açılmadı** (Godot'yu başka bir agent kullanıyor). Betiğin Godot'yu başlatışı yalnız sahte bir Godot ile, tarayıcıyı açışı yalnız sahte bir `open` ile denendi. Kamera tuşları `viz/BENIOKU.md`'den alındı. 3B eklentisi bu çalışma ağacında derlenmedi (`viz/proje/bin/` yok).
- **Araç tabana ya da şamandıraya çarpar mı:** sınanmadı. Taban 6 m'de, araç 3 m'de ve gövde altı tabandan en az 2,8 m yukarıda; şamandıra sim'de tanımlı değil (aşağıda).
- **HIL'de süreler:** yukarıdaki dalış/yüzeye çıkış süreleri SIL'dendir; kartta ölçülmedi.
- **Gerçek zamanlı koşuda zamanlama:** pty'deki gerçek zamanlı 90 s'lik SIL koşusunda sonar adımı (dünya iş parçacığı) en çok 46,9 ms çıktı; aynı senaryo bir sonraki koşuda (100 kat hız) 9,6 ms, doğrudan hızlı koşuda 1,1 ms; makine başka işlerle yüklüydü, nedeni ayrıştırılmadı. Koşular `gecerli` kaldı ve kaçırılan parti 0'dı. HIL'de sonar adımının sınırlarını bu rapor ölçmedi (`W5-canli-uctan-uca.md` §5, madde 2).

## 4. Makul okumalar (K20; mimar toplu onaylar)

1. **`--kademe` Godot'ya geçmez.** Görev belgesi "Godot'a nasıl geçtiğini `viz/calistir.sh`'ten öğren" dedi; öğrenilen: `viz/calistir.sh --sim` kipinde `--kademe` kullanılmaz (betik başlığı da böyle yazar), Godot kademeyi sim'in A2 yayınından alır (`ana.gd` `kademe_3b`; kaynak: senaryonun `kalite.gorunum` alanı) ve Godot'nun `--kademe` seçeneği yoktur. `canli.sh --kademe` bu yüzden senaryonun geçici bir kopyasında (`.canli-gecici-<pid>.toml`, senaryonun yanında, çıkışta silinir) yalnız `gorunum` satırını değiştirir; satır yoksa hata verir.
2. **Şamandıra şemaya yazılmadı.** Görev belgesi "hedefleme öğesi EKLEME; şamandıra yalnız sahne nesnesidir" dedi. A5'te `hedef` türündeki bir varlığı yalnız `hedefler.<ad>` tablosu sahneye taşır (A5-K19) ve bu tablo A5-K113'e göre hedef seçimi ya da atış ölçütü anlamı taşımaz, ama adı "hedef"tir; bu yüzden eklenmedi. Sonucu: şamandıra sim dünyasında yok, 3B pencerede ve sonarda görünmez (A2 sunucusu hedef gövdesi yayınlamıyor da: `sim/sunucu/BENIOKU.md` "A2 sunucusu"). Güzergâh şamandıranın ÖNGÖRÜLEN konumu (14 m K, 9 m D; sahte A2 kaynağı ve `uret.py` `HEDEF_TABAN_NE` ile aynı) çevresinde kuruldu. Görünmesi istenirse mimar kararı: iki dosyaya `[hedefler.samandira]` (`varlik = "hedef_samandira"`, `sinif = "sabit_nesne"`, konum) eklemek ve (3B için) A2'nin hedef yayınlaması gerekir.
3. **Manifest konum vermiyor.** Görev belgesi "taban derinliği ve varlık konumları `manifest.json`'dan okunur" dedi; manifest yalnız sınır kutularını taşır (şamandıra `−0,315 … +6,25 m`, taban `−1,217 … +2 m`). Taban derinliği (6 m) `gorev-acik-su-3b.toml`'dan, şamandıra konumu yukarıdaki öngörüden alındı. Sim de `A5-K36` uyarısıyla "statik varlıkta `taban_derinligi_m` yok; `ortam.derinlik` denetlenemedi" der.
4. **SIL eşinin adı** `gorev-acik-su-sil.toml` (görev belgesi ad vermedi). `tests/butunleme` `senaryo_hil_dosyalari` yalnız `z1` ve `gorev-havuz` çiftlerini denetler; yeni çift için test yazılmadı (K35).
5. **Sonar varsayılan açık** (`--sonar` verilir; `--sonar-yok` kapatır). Özel bir senaryo `assets/ornek` kümesini gösteriyorsa sim `EKSIK_VARLIK` ile reddeder.
6. **`--sil-hiz` verilmez.** SIL eşi gerçek zamanı senaryo alanlarından alır; böylece sim'in "komut satırı hızı senaryo hızını ezdi" uyarısı çıkmaz.
7. `tools/BENIOKU.md`'ye `canli.sh` satırı eklenmedi (görev belgesinin dokunulabilir listesinde yok).

## 5. Dikkate alınacak: birleştirme

- **`manifest_ozeti`:** iki senaryoda `a061d80a5dec1a626835ba5fa1f948beeacc5935513ba786fab964e6815b416f` (bu dalın tabanındaki `assets/acik_su/manifest.json`'ın SHA-256'sı; `gorev-acik-su-3b.toml`'daki değerle aynı). 3B işi `acik_su` varlıklarını değiştirirse mimar iki dosyada da yeniler: `shasum -a 256 assets/acik_su/manifest.json`. Özet uyuşmazsa sim senaryoyu reddetmelidir (bu denemede sınanmadı).
- **Su yoğunluğu:** iki senaryo `gorev-acik-su-3b.toml` gibi deniz suyunu (A5-K98 varsayılanı, 1025 kg/m³) kullanır. SIL CSV'sinde kartın derinlik kestirimi 3,000 m, yer gerçeği 2,927 m (fark 0,073 m, 3,0/1,025 ile uyuşuyor); kestirim 1000 kg/m³ varsayıyor gibi (çıkarım, `core/` okunmadı). Başka bir iş açık deniz senaryolarının yoğunluğuna dokunuyorsa bu iki dosya da kapsamında olmalıdır.

## 6. Komşu kusurlar (düzeltilmedi)

1. **`viz/calistir.sh --sim` her zaman `--sil-hiz <çarpan>` (varsayılan 1) geçirir:** senaryonun `sil_azami_hiz`/`sil_hiz_carpani` alanlarını yok sayar ve senaryo hızı farklıysa sim her açılışta "uygulanmaz: hız komut satırındaki --sil-hiz ile belirlenir" uyarısı yazar (örn. `gorev-acik-su-3b.toml`'da `sil_azami_hiz = true`). Aynı betik `--kademe`'yi `--sim` kipinde sessizce yok sayar (yalnız başlık açıklamasında yazar).
2. **`ida_sim` A2'de hedef gövdesi yayınlamıyor:** senaryo `hedefler` tanımlasa da 3B pencerede hedef çıkmaz (`sim/sunucu/BENIOKU.md` "A2 sunucusu"; belgelenmiş sınır).
3. **Asset manifesti `taban_derinligi_m` taşımıyor:** sim her `acik_su` koşusunda A5-K36 uyarısı yazar (`assets/`, dokunulmadı).
4. **Bash, arka planda başlatılan betikte SIGINT'i yok sayar:** `tools/canli.sh &` ile başlatılırsa Ctrl-C/`kill -INT` etkisizdir (POSIX kabuk kuralı; betik SIGTERM ve SIGHUP'ı işler). Kılavuzda yazıldı.
5. **Yüzeye çıkış sonrası derinlik:** görev sonunda `SURFACE` sonrası kip `4`'te araç derinliği yaklaşık 0,29 m'de kalıyor (başlangıçta 0,045 m); DISARM'dan sonra 0,043 m. Hata olduğu söylenmiyor; yalnız gözlem.
6. **Sonar "havada":** araç yüzeydeyken Ping360 pingleri "havada" sayılıyor (724 ping, 20890 içinden); beklenen davranış gibi görünüyor, doğrulanmadı.

## 7. Kayıt notları

Çalışma ağacı kökündeki `build/host-release/` ve `web/dist`, `web/node_modules` yerel derleme çıktılarıdır (`.gitignore`'da). Geçici deneme dosyaları ve günlükler oturumun geçici dizinindedir, depoya girmedi. Commit: yerel, push ve PR yok.
