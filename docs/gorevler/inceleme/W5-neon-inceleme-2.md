# W5 Bağımsız Karşı İnceleme — Çekirdek, Harita ve Windows Paket / Başlatıcılar

- **İnceleyen:** Antigravity (Gemini 4 Neon) — salt okuma karşı inceleme (komut, derleme ve test çalıştırılmadı)
- **İncelenen farklar (Sol / `gpt-6.2-sol` çıktıları):**
  1. `build/inceleme-girdi/a06fb0e-cekirdek.diff` — `core/src/gorev/gorev_yurut.c`, `core/src/kontrol/kontrol.c`
  2. `build/inceleme-girdi/379a477-harita.diff` — `web/src/paneller/harita.ts` (ve güncel `web/src/paneller/harita.ts`)
  3. `build/inceleme-girdi/2c5ac67-windows-paket.diff` — `tools/paket.ps1`, `tools/paket/calistir.ps1`, `tools/paket/BENIOKU.txt` ve mevcut başlatıcılar `tools/canli.sh`, `tools/canli.ps1`
- **Kapsam notu:** İnceleme yalnızca statik dosya okumasıyla yapılmıştır; Windows ortamında veya kart/simülatör üzerinde canlı çalıştırma yapılmadığından çalışma zamanı varsayımları ilgili yerlerde **doğrulanmadı** diye işaretlenmiştir.

---

## Kritik Bulgular

### 1. [K21] `core/src/kontrol/kontrol.c:255-259` — Silahsızken veya `HOLD`+ arıza altındayken gelen `MANUAL` eksenleri saklanıp aynı ya da ertesi adımda itki üretebiliyor

**Konum:** `core/src/kontrol/kontrol.c:255-259` (bağlam: `core/src/cerceve/cerceve.c:465-525`, `core/src/emniyet/emniyet.c`, `core/src/gorev/gorev.c:106-112`)

**Sorun:** `a06fb0e-cekirdek.diff` ile eklenen koruma yalnızca yer istasyonu bağlantısının açık olup olmadığını denetliyor:

```c
if (!ida_gor_gcs_kayip(&c->gor) || (c->gor.gcs_son_ns == b->now_w.ns)) {
    (void)memcpy(c->kon.manual_axes, cmd->u.manual.axes, sizeof(c->kon.manual_axes));
    c->kon.manual_mode = mode;
    c->kon.manual_var = 1u;
}
```

Ancak `ida_kon_manual_izle` (`core/src/cerceve/cerceve.c:468`) komut döngüsünden (`cerceve.c:502` `ida_kom_isle`) **önce**, kontrol ve itki dağıtımı (`cerceve.c:522` `ida_kon_adim`) ise komut döngüsünden **sonra** çalışır. `ida_kon_komut` içinde `c->emn.armed` ve `ida_gor_fs_duzey(&c->gor) < (uint8_t)IDA_FS_HOLD` denetimi yapılmadığı için, emniyet sınırı aktifken kabul edilen `MANUAL` eksenleri saklanır ve üç somut senaryoda itki üretir:

1. **Silahsızlık → aynı çağrıda `ARM`:** Araç `MANUAL`, `STABILIZE` veya `DEPTH_HOLD` kipinde, `armed == false` ve bağlantı açık durumdadır. Tek bir `ida_core_step` çağrısında `cmds = [MANUAL(axes=[1,0,0,0,0,0]), ARM]` gelir. `cerceve.c:468` adım başında `manual_var = 0` yapmıştır; `cmds[0]` silahsız durumda `manual_var = 1` olarak saklanır; `cmds[1]` (`emniyet.c` `arm_komutu`) `armed = true` yapar ancak `manual_var`'ı sıfırlamaz; `cerceve.c:522` (`ida_kon_adim` → `ida_kon_manual_istek`) aynı adımda silahsızken verilmiş eksenlerle itki üretir.
2. **`HOLD` veya üstü arıza → aynı çağrıda `FAILSAFE_RESET`:** Silahlı araç `BATT_KRIT`, `EST_KOTU`, `IMU_BAYAT` veya `GOREV_IPTAL` nedeniyle `HOLD`/`SURFACE`/`PASSIVE_SURFACE` arızasındayken (`!GCS_1`) aynı çağrıda `cmds = [MANUAL(axes), FAILSAFE_RESET]` gelir. `MANUAL` eksenleri arıza sırasında saklanır, `FAILSAFE_RESET` arıza düzeyini `NONE`'a düşürür ve aynı adımda itki üretilir.
3. **`GCS_1`/`GCS_2` (`HOLD`/`SURFACE`) → aynı çağrıda `[HEARTBEAT, MANUAL]`:** Araç `MANUAL`/`STABILIZE` kipinde `GCS_1` (`HOLD`) veya herhangi bir elle kipte `GCS_2` (`SURFACE`) arızasındayken `cmds = [HEARTBEAT, MANUAL]` gelir. `HEARTBEAT` (`core/src/gorev/gorev.c:106-112`) yalnız `gcs_son_ns = b->now_w.ns` günceller, `fs_level` o çağrıda `HOLD`/`SURFACE` kalır; `kontrol.c:255` ikinci daldan (`gcs_son_ns == b->now_w.ns`) geçip `manual_var = 1` saklar. Ertesi çağrıda yeni bir `MANUAL` komutu gelmese dahi `ida_gor_adim` bağlantıyı kurtarır (`fs_level = NONE`), `ida_kon_manual_izle` `manual_var`'ı korur ve `HOLD`/`SURFACE` arızası etkinken saklanmış eksenler itkiye dönüşür (`core/TASARIM.md:631`'deki *"HOLD veya üstü arızada bırakılır"* kuralıyla çelişir).

**Önerilen düzeltme:**
- `core/src/kontrol/kontrol.c:255` koşulunu A4 §3.17 `ACCEPTED / NONE` dönüşünü bozmadan şu biçimde daraltın:

```c
if (c->emn.armed && (ida_gor_fs_duzey(&c->gor) < (uint8_t)IDA_FS_HOLD) &&
    (!ida_gor_gcs_kayip(&c->gor) || (c->gor.gcs_son_ns == b->now_w.ns))) {
    (void)memcpy(c->kon.manual_axes, cmd->u.manual.axes, sizeof(c->kon.manual_axes));
    c->kon.manual_mode = mode;
    c->kon.manual_var = 1u;
}
```

- Savunma derinliği olarak `ARM` ve `FAILSAFE_RESET` komutlarının başarılı geçişlerinde `c->kon.manual_var = 0u` sıfırlaması eklenmesi de önerilir.

---

### 2. `tools/paket/calistir.ps1:139,142,165,200,205,212` ve `tools/canli.ps1:276,289,308,333,338` — Windows PowerShell 5.1'de `Start-Process -PassThru` ile başlatılan süreçlerde `.ExitCode` `$null` döner

**Konum:** `tools/paket/calistir.ps1:139,142,165,200,205,212`; `tools/canli.ps1:276,289,308,333,338`

**Sorun:** `tools/paket/calistir.ps1:1` (`#Requires -Version 5.1`) ve `tools/paket/BENIOKU.txt:3` (*"PowerShell 5.1 veya 7 kullanın."*) Windows PowerShell 5.1 desteği belirtiyor. Ancak Windows PowerShell 5.1 (.NET Framework) sürümünde `Start-Process -PassThru` `-Wait` olmadan çağrıldığında dönen `System.Diagnostics.Process` nesnesinin `.Handle` tutamacı önbelleğe alınmaz; süreç sonlandığında `.HasExited` `true` döner ama `.ExitCode` `$null` olur (bilinen PowerShell 5.1 / .NET Framework davranışı; Windows makinesinde canlı çalıştırılarak **doğrulanmadı**).

**Somut hata senaryoları:**
1. `calistir.ps1:139-145`: İlk çalıştırmada Godot `--import` 0 çıkış koduyla başarıyla biter. L142 `$godotSurec.ExitCode -ne 0` ifadesi `$null -ne 0` → `$true` üretir; betik her ilk çalıştırmada `"Godot projesi içe aktarılamadı"` hatası fırlatıp çıkar.
2. `calistir.ps1:200-209`: Kullanıcı 3B pencereyi olağan biçimde kapattığında (`ExitCode = 0` yerine `$null`), L205 `$godotSurec.ExitCode -ne 0` `$true` olur; `"Godot hata ile kapandı (kod )."` fırlatılır ve çalışmaya devam etmesi gereken `ida_sim` süreci `finally` içinde öldürülür.
3. `calistir.ps1:165,212`: `ida_sim` 0 veya 5 koduyla düzgün kapandığında L212 `$simSurec.ExitCode -notin @(0, 5)` (`$null -notin @(0, 5)` → `$true`) hata fırlatır (`"ida_sim kapanış kodu ."`).
4. `tools/canli.ps1:289,333,338`: Çıkış kodları boş basılır (`çıkış kodu `).

**Önerilen düzeltme:**
- Her `Start-Process -PassThru` çağrısının hemen ardından `[void]$surec.Handle` erişimiyle tutamacı önbelleğe alın ve `.ExitCode` okumadan önce `$surec.WaitForExit()` çağırın (veya süreçleri `[Diagnostics.ProcessStartInfo]` + `[Diagnostics.Process]::Start(...)` ile başlatın).

---

### 3. `tools/canli.ps1:55,106` — `[ValidateSet('sade', 'tam')]` kısıtlı `$Kademe` değişkenine `''` atanması çalışma zamanında betiği çökertir

**Konum:** `tools/canli.ps1:55,104-107`

**Sorun:** L55 parametreyi `[ValidateSet('sade', 'tam')][string]$Kademe = ''` diye tanımlar. L104–107 ise kullanıcı `-Kademe` ile `-B3Yok` seçeneklerini birlikte verdiğinde uyarı basıp `$Kademe = ''` ataması yapar. PowerShell 5.1 ve 7'de parametreye eklenen `ValidateSet` özniteliği değişkenin ömrü boyunca her yeniden atamada denetlenir.

**Somut hata senaryosu:** Kullanıcı `.\tools\canli.ps1 -Sil -B3Yok -Kademe sade` çalıştırdığında L105 uyarıyı yazar, hemen ardından L106 `$Kademe = ''` satırı `ValidationMetadataException` fırlatır ve `$ErrorActionPreference = 'Stop'` altında betik durur.

**Önerilen düzeltme:** L55 tanımını `[ValidateSet('', 'sade', 'tam')][string]$Kademe = ''` yapın ya da `ValidateSet` yerine gövdede `if ($Kademe -and $Kademe -notin @('sade', 'tam')) { Hata ... 2 }` denetimi uygulayın.

---

### 4. `tools/canli.ps1:74-78` — `ArgDizgesi` sondaki ters eğik çizgileri (`\`) kaçırmadığı için boşluklu klasör yolları komut satırında kırılır

**Konum:** `tools/canli.ps1:74-78`

**Sorun:**
```powershell
function ArgDizgesi([string[]]$liste) {
    ($liste | ForEach-Object {
        if ($_ -match '[\s"]') { '"' + ($_ -replace '"', '\"') + '"' } else { $_ }
    }) -join ' '
}
```
Kapanış çift tırnağından önceki ters eğik çizgiler (`\`) ve çift tırnak önündeki ters eğik çizgiler çiftlenmiyor; ayrıca boş dizge elemanları (`""`) tırnaklanmadan kayboluyor.

**Somut hata senaryosu:** Windows PowerShell'de sekme tamamlama dizin yollarının sonuna `\` ekler. Kullanıcı `.\tools\canli.ps1 -Sil -KayitDizini "C:\Benim Kayitlar\"` çalıştırdığında `ArgDizgesi` bunu `"C:\Benim Kayitlar\"` biçiminde üretir. `ida_sim` (`CommandLineToArgvW` / MSVC CRT) sondaki `\"` dizisini kaçırılmış tırnak sayar, alıntı kapanmaz ve izleyen tüm argümanlar (`--a2-port`, `--sonar` vb.) `--kayit-dizini` değerinin içine yutulur.

**Önerilen düzeltme:** `tools/paket/calistir.ps1:40-45`'teki `Arguman-Dizgesi` işlevini (`(\\*)"` → `$1$1\"` ve `(\\+)$` → `$1$1`, her argümanı tırnaklayarak) `tools/canli.ps1`'e aktarın.

---

## Önemli Bulgular

### 5. `tools/paket/calistir.ps1:182-184,205,215,219` ve `tools/canli.ps1:288,341-353` — Betik kaynaklı kapanışta `ida_sim` 10–15 s asılı kalıp sert öldürülüyor; Godot GUI penceresine hiç `CloseMainWindow` gönderilmiyor

**Konum:** `tools/paket/calistir.ps1:54-62,182-184,205,215,219`; `tools/canli.ps1:288,308,341-353`

**Sorun ve somut hata senaryoları:**
1. **`calistir.ps1` erken hata kapanışı:** `ida_sim` `--a3-surekli` ile açıldığı için kendiliğinden kapanmaz. L183'te A2 açılmadığı için istisna atıldığında veya L205'te Godot hata verip çıktığında ortada bir Ctrl-C yoktur. `finally` (L219) `ida_sim`'e hiçbir kapatma isteği göndermeden `Surec-Kapat $simSurec 10000` çağırır; betik 10 saniye donar ve ardından `Kill()` (`TerminateProcess`) ile `ida_sim`'i sert sonlandırır (HIL oturumu `SESSION_CLOSE` göndermeden, WebSocket 1001 kapanışı ve günlük tamponu boşaltılmadan kesilir).
2. **`calistir.ps1` Godot kapatması:** L215 `Surec-Kapat $godotSurec 0` bekleme süresi `0` ile doğrudan `Kill()` uygular; `viz/proje/betikler/ana.gd:123`'teki `NOTIFICATION_WM_CLOSE_REQUEST` → `veda(olagan)` temiz kapanış yolu hiç çalışmaz.
3. **`canli.ps1` erken istisna ve Ctrl-C davranışı:** `$olayGonder` yalnızca L288'de (A3 adresi zaman aşımı) `true` yapılır. L308'de Godot `Start-Process` hata atarsa `$olayGonder` `false` kalır ve `finally` 15 saniye bekleyip `Kill()` atar. Ayrıca L349 `[Ida.Konsol]::SetConsoleCtrlHandler([IntPtr]::Zero, $false)` bir iç `try/finally` içinde değildir (`WaitForExit` sırasında beklenmedik hata olursa konsol Ctrl-C işleyicisi yoksayma durumunda kalabilir); `GenerateConsoleCtrlEvent(0, 0)` aynı konsol grubundaki öteki süreçleri de etkileyebilir. Son olarak L351–353 Godot GUI penceresine `CloseMainWindow()` göndermediğinden, GUI penceresi konsol Ctrl-C olayını yoksayar ve her Ctrl-C çıkışında 3 s beklenip sert `Kill()` ile kapatılır.

**Önerilen düzeltme:**
- Godot kapatma yolunda (hem `calistir.ps1` hem `canli.ps1`) önce `[void]$godotSurec.CloseMainWindow()` çağırıp en çok 3 s `WaitForExit(3000)` bekleyin, yalnızca kapanmazsa `Kill()` uygulayın.
- `canli.ps1:343-349`'da `SetConsoleCtrlHandler` geri yüklemesini iç `try/finally` bloğuna alın ve `$olayGonder`'i kullanıcı Ctrl-C dışındaki tüm betik kaynaklı hata çıkışlarında etkinleştirin (veya `ida_sim` için ayrı konsol grubunda `CTRL_BREAK_EVENT` / A3 üzerinden düzgün kapatma kullanın).

---

### 6. `tools/paket.ps1:80-100,106,133,136` — Paket ön denetimleri `ariza` web panelini, `gorsel_ortak.gd` ve `gok.gdshader` dosyalarını ve `IDA_VIZ=ON` bayrağını denetlemiyor

**Konum:** `tools/paket.ps1:80-100,106,133,136` (karşılaştırma: `web/arac/derle.mjs:14`, `web/src/ortak/kabuk.ts:13`, `viz/proje/betikler/ana.gd:28,143`, `viz/CMakeLists.txt:151-154`)

**Sorun ve somut hata senaryoları:**
1. L106 yalnız 8 paneli (`index`, `durum`, `grafik`, `harita`, `sonar`, `atis`, `emniyet`, `senaryo`) denetliyor; `web/arac/derle.mjs:14` ve `web/src/ortak/kabuk.ts:13`'te tanımlı `ariza` paneli (`panel/ariza.js` ve `panel/ariza.html`) eksik. Eski bir `web/dist` ile paket üretildiğinde `ariza` sekmesi 404 veren bozuk paket uyarısız oluşur.
2. L133 `betikler` listesinde `viz/proje/betikler/ana.gd:28`'in `preload("res://betikler/gorsel_ortak.gd")` ile zorunlu yüklediği `gorsel_ortak` eksik.
3. L136 `golgelendiriciler` listesinde `viz/proje/betikler/ana.gd:143`'ün yüklediği `gok.gdshader` eksik. (`Agac-Kopyala` mevcutsa kopyalar, fakat eksikse ön denetim yakalamaz.)
4. `viz/CMakeLists.txt:151-154` hem Debug hem Release `ida_viz.dll` çıktısını aynı `viz/proje/bin/ida_viz.dll` yoluna yazar; `tools/paket.ps1:80-99` ise `CMakeCache.txt` içinden `IDA_VIZ` değerini denetlemez. `IDA_VIZ=OFF` ile yapılmış bir Release derlemesi önceden kalma bir Debug `ida_viz.dll`'ini fark etmeden paketleyebilir.

**Önerilen düzeltme:**
- L106'ya `'ariza'`, L133'e `'gorsel_ortak'`, L136'ya `'gok.gdshader'` ekleyin.
- L89 civarında `if ($ayar['IDA_VIZ'] -notin @('ON', 'TRUE', '1')) { throw ... }` denetimini ekleyin.

---

### 7. `web/src/paneller/harita.ts:328-333` (`379a477-harita.diff` L183–185) — Olay akışı boşluğu doldurulurken (`o.gecmisten === true`) gelen `senaryo_yuklendi` olayı yoksayılıyor

**Konum:** `web/src/paneller/harita.ts:328-333` (bağlam: `web/src/a3/baglanti.ts:481-485`, `web/src/a3/olay.ts:87`)

**Sorun:**
```ts
b.olaylar((o) => {
  if (bagli && !o.gecmisten && o.tur === 'senaryo_yuklendi') {
    gorevDurumu = gorevOgesi = null;
    void senaryoyuOku();
  }
});
```
`A3Baglanti` WebSocket kopmadan olay sıra numarasında boşluk gördüğünde (`web/src/a3/baglanti.ts:481-485`) eksik olayları HTTP `GET /olaylar` ile geri okur ve `web/src/a3/olay.ts:87` bu olaylara `gecmisten: true` koyar.

**Somut hata senaryosu:** WebSocket bağlantısı kesilmeden (`bagli === true` kalırken) bir olay halka taşması veya sıra boşluğu sırasında sunucu yeni senaryo yükler (`senaryo_yuklendi`). Boşluk HTTP ile telafi edildiğinde olay `gecmisten: true` olarak gelir ve L329 tarafından atlanır; `run_id` değişmediği sürece harita eski senaryonun yol noktalarını ve görev özetini göstermeye devam eder.

**Önerilen düzeltme:** `!o.gecmisten` yerine kayıt tekrarlarını eleyen `!o.kaynak_kayit` koşulunu kullanın (ilk bağlantıda geçmişteki çoklu `senaryo_yuklendi` olaylarının gereksiz tekrar okuma tetiklemesini önlemek için yalnızca `sonYuklenenSeq`'ten büyük olaylarda ve bağlantı açılışının hemen ardından birikmiş telafi bittikten sonra `senaryoyuOku()` tetiklenebilir).

---

### 8. `tools/canli.ps1:114-120,165,176-185` — `_console.exe` yönlendirmesi, etkin COM port süzgeci ve çoklu-yapılandırma (`Release\`) derleme yolu eksik

**Konum:** `tools/canli.ps1:114-120,165,176-185`

**Sorun ve somut hata senaryoları:**
1. **Yetim Godot penceresi (L176–185):** Kullanıcı `GODOT` ortam değişkenine resmi konsol sarmalayıcısını (`Godot_v4.7.2-stable_win64_console.exe`) verirse `calistir.ps1:89-91`'in aksine GUI ikilisine çevrilmez; sarmalayıcı ayrı bir GUI çocuk süreci açar ve kapanışta `$godotSurec.Kill()` yalnız sarmalayıcıyı kapatıp 3B pencereyi açık bırakır.
2. **Hatalı/eksik seri port eşleşmesi (L114–120):** `Win32_PnPEntity` süzgeçsiz sorgulandığından çıkarılmış veya arızalı portlar da listeye girebilir; `'ST-?Link'` deseni boşluklu `"ST Link"` sürücü adlarını kaçırır (`calistir.ps1:31` `'ST[ -]?LINK'`); `COM\d+` `COM0`'ı kabul eder ve sonuç tekilleştirilmez.
3. **Visual Studio derlemesi bulunamıyor (L165):** Yalnız `build\$d\sim\sunucu\ida_sim.exe` aranıyor; Visual Studio çoklu-yapılandırma üreticisinin ürettiği `build\host-release\sim\sunucu\Release\ida_sim.exe` (veya `Debug\`) yolu atlanıyor.

**Önerilen düzeltme:** `tools/paket/calistir.ps1`'deki `_console.exe` → `.exe` dönüşümünü, `PNPClass = 'Ports' AND ConfigManagerErrorCode = 0` + `'ST[ -]?LINK.*\((COM[1-9][0-9]*)\)'` + `Sort-Object -Unique` süzgecini ve `Release\` / `Debug\` aday yollarını `tools/canli.ps1`'e taşıyın.

---

### 9. `tools/canli.sh:275-279`, `tools/canli.ps1:251-256` ve `tools/paket/calistir.ps1:107-110` — Kademe değiştirme mantığı geçerli A5 senaryolarında (ör. `sonar-havuz.toml` veya `[kalite]` tablosuz senaryolarda) hata veriyor

**Konum:** `tools/canli.sh:275-279`; `tools/canli.ps1:251-256`; `tools/paket/calistir.ps1:107-110`

**Somut hata senaryoları:**
1. Depodaki `scenarios/sonar-havuz.toml:59-61` geçerli bir A5 senaryosudur; `[kalite]` tablosu vardır ancak `gorunum` anahtarı yoktur (A5 Ek E varsayılanı `"sade"`). `tools/canli.sh --sil --senaryo scenarios/sonar-havuz.toml --kademe tam` veya `tools/canli.ps1 -Sil -Senaryo scenarios/sonar-havuz.toml -Kademe tam` çalıştırıldığında her iki betik `"kalite.gorunum satırı yok"` diyerek çıkış yapar. Ayrıca her ikisi de tek tırnaklı TOML dizgilerini (`gorunum = 'sade'`) tanımaz ve değiştirmeyi `[kalite]` tablosuyla sınırlamaz.
2. `tools/paket/calistir.ps1:107-110`: `[kalite]` tablosunu hiç içermeyen geçerli bir A5 senaryosu (ör. kullanıcı tarafından `-Senaryo` ile verilen sade bir senaryo) varsayılan `-Kademe sade` ile çalıştırıldığında bile `"3B kademe seçimi için senaryoda [kalite] tablosu gerekli"` hatasıyla reddedilir.

**Önerilen düzeltme:**
- `canli.sh` ve `canli.ps1`'de `[kalite]` tablosuna sınırlı ayrıştırma yapıp `gorunum` satırı yoksa tablonun içine ekleyin.
- `calistir.ps1:107-110`'da `[kalite]` tablosu yoksa mevcut kademeyi `'sade'` sayın; `$Kademe -eq 'sade'` ise geçici dosya bile yazmadan sürdürün, `$Kademe -eq 'tam'` ise dosya sonuna `[kalite]\ngorunum = "tam"\n` ekleyin.

---

### 10. `tools/canli.ps1` (UTF-8 BOM varlığı doğrulanmadı) — PowerShell 5.1'de BOM'suz UTF-8 betik Türkçe dizge eşleşmesini bozar

**Konum:** `tools/canli.ps1:299-300` (ve genel dosya kodlaması)

**Sorun:** `build/inceleme-girdi/2c5ac67-windows-paket.diff` içinde `tools/paket.ps1`, `tools/paket/calistir.ps1` ve `tools/paket/BENIOKU.txt` dosyalarının UTF-8 BOM (`EF BB BF`) ile yazıldığı görülüyor. `tools/canli.ps1` ise bu farkta yer almadığından ve salt dosya okuma aracı başlangıç BOM baytlarını göstermediğinden `tools/canli.ps1` dosyasının UTF-8 BOM içerip içermediği **doğrulanmadı**.

**Somut hata senaryosu:** Eğer `tools/canli.ps1` BOM'suz UTF-8 ise Windows PowerShell 5.1 dosyayı ANSI kod sayfasıyla okur. L300'deki `$g.Contains("A2'siz çalışılıyor") -or $g.Contains('dinleyici açılmadı')` Türkçe sabitleri bozuk karakterlere dönüşür ve `ida_sim`'in UTF-8 stderr çıktısıyla eşleşmez (A2 açılamadığında erken çıkış yerine 5 s boşuna beklenir); ekrana basılan tüm Türkçe iletiler de bozulur.

**Önerilen düzeltme:** `tools/canli.ps1` dosyasının UTF-8 BOM ile kaydedildiğini doğrulayın (yoksa BOM ekleyin). Ayrıca `Gunluk-Oku` içindeki `StreamReader` yapıcılarına (`tools/canli.ps1:84`, `tools/paket/calistir.ps1:50`) açıkça `[Text.UTF8Encoding]::new($false)` geçin.

---

## Küçük Bulgular

### 11. `core/src/gorev/gorev_yurut.c:325-335, 362-365` — `IDA_MI_WAIT_GNSS` ve ölü hesap duraklaması (`dr_bekliyor`) dikey itkiyi hâlâ `gor_yuzey_d` (0,30 m) derinliğinde kesiyor

**Konum:** `core/src/gorev/gorev_yurut.c:325-335, 362-365` (karşılaştırma: `gorev_yurut.c:282-294`, `core/src/gudum/gudum_oto.c:301`)

**Sorun ve senaryo:** `a06fb0e-cekirdek.diff` `IDA_MI_SURFACE` öğesini `IDA_GOR_HD_DERINLIK` (`hedef_d = 0.0f`) ve `bitis_d = gnss_d - min(0.05, 0.5*gnss_d)` (0,15 m) ile GNSS kapısının (0,20 m) üstüne çıkana kadar aktif itkiyle yükselir duruma getirdi. Ancak `IDA_MI_WAIT_GNSS` (L327) ve `durak_hedefi` içindeki `dr_bekliyor` dalı (L363) hâlâ `hedef_dikey(v, 0.0f, ..., yuzey_d)` (`IDA_GOR_HD_YUZEY`) çağırıyor. `gudum_oto.c:301` `d <= 0.30 m` olunca dikey itkiyi keser ve L328 `WAIT_GNSS` zaman aşımını GNSS kapısının altında başlatır; zayıf veya nötr yüzerlikli araç 0,30 m ile 0,20 m arasında takılıp GNSS kilidi almadan zaman aşımına düşebilir.

**Önerilen düzeltme:** `IDA_MI_WAIT_GNSS` ve `dr_bekliyor` yüzeye çıkışlarında da `IDA_GOR_HD_DERINLIK` (`hedef_d = 0.0f`) kullanılması ve `WAIT_GNSS` bekleme sayacının GNSS kapısının üstünde başlatılması değerlendirilmelidir.

---

### 12. `core/src/kontrol/kontrol.c:255` (`core/TASARIM.md:631`) — Acil durdurma (`ESTOP`) sırasında gelen `MANUAL` eksenlerinin saklanması

**Konum:** `core/src/kontrol/kontrol.c:255`

**Sorun ve senaryo:** `ESTOP` etkinken `ida_kon_acil_izle`, `ida_kon_hesapla`, `ida_kon_cikti` ve `cikti.c` (`acil_notr`, `is_safe`) itkiyi her yolda sıfırda tuttuğundan acil durdurma etkinken itki sızması yoktur. Ancak `kontrol.c:255` `c->emn.estop` denetimi yapmadığından, acil durdurma sırasında gelen `MANUAL` eksenleri saklanır ve `ESTOP` kaldırıldığında rampa üzerinden uygulanır. Bu davranış `core/TASARIM.md:631`'deki *"Salt acil durdurmada eksenler saklı kalır"* tasarımıyla uyumludur; yine de acil durdurma sırasında gönderilen komutun kalkışta itki üretmesi istenmiyorsa tasarım notuyla birlikte gözden geçirilmelidir.

---

### 13. `web/src/paneller/harita.ts:225-231, 337-345, 683-686` (`379a477-harita.diff` L120–125, L187–195) — Bağlantı kesilince veya `run_id` değişince `canliHedef` temizlenmiyor

**Konum:** `web/src/paneller/harita.ts:225-231, 337-345, 683-686`

**Somut hata senaryosu:** `senaryoGosteriminiTemizle` ve `run_id` değişimi `yolNoktalari` ve `hedefler` dizilerini temizliyor ancak `canliHedef` `Map`'ini temizlemiyor. L683 çizimde `if (canliHedef.size > 0)` önceliği kullandığından, önceki koşudan kalan hedefler bağlantı kesilince veya hedefsiz yeni senaryoya geçilince haritada `"gövde <id>"` etiketiyle kalır. Ayrıca senaryo değişiminde `ilkSigdirma` sıfırlanmadığından farklı koordinat bölgesindeki yeni senaryoya otomatik odaklanılmaz.

**Önerilen düzeltme:** `senaryoGosteriminiTemizle` ve `run_id` değişiminde `canliHedef.clear()` çağırın (ve senaryo değişiminde `ilkSigdirma = true` sıfırlamasını değerlendirin).

---

### 14. `web/src/paneller/harita.ts:264` (güncel dosya, A3 1.0.4 eklemesi) — `GOREV_TAMAMLANDI` durumunda kartın `gorevOgesi` değeri yoksayılıyor

**Konum:** `web/src/paneller/harita.ts:264`

**Somut hata senaryosu:** `379a477` sonrası A3 1.0.4 ile eklenen güncel L264 (`if (gorevDurumu === GOREV_TAMAMLANDI) parcalar.push(\`öğe ${tamsayi(toplam)} / ${tamsayi(toplam)}\`)`) karttan gelen `gorevOgesi` değerine bakmaksızın senaryodaki tüm `toplam` öğenin tamamlandığını gösteriyor. Kartta senaryo dosyasından farklı sayıda öğe yüklüyse öteki durumlar `'senaryo planında yok'` uyarısını verirken `GOREV_TAMAMLANDI` bunu gizler.

**Önerilen düzeltme:** `GOREV_TAMAMLANDI` durumunda yalnız sunucu/kart durumunu (`'Tamamlandı · N öğe'`) gösterin veya `gorevOgesi` ile `toplam` uyuşmazlığını belirtin.

---

### 15. `web/src/paneller/harita.ts:316-326, 335-346` (`379a477-harita.diff` L171–195) — İlk bağlantıda `senaryoyuOku()` iki kez tetikleniyor

**Konum:** `web/src/paneller/harita.ts:320, 337-344`

**Somut hata senaryosu:** Bağlantı açıldığında L320 `durumDinle` içinde `senaryoyuOku()` çağrılır; hemen ardından gelen ilk `calistirma/durum` çerçevesi `sonRun !== c.yuk.run_id` (`'' !== '<run_id>'`) koşulunu sağlayıp L344'te ikinci bir `senaryoyuOku()` başlatır. `senaryoIstekNo` eski yanıtı attığından veri bozulmaz ama her açılışta gereksiz çift HTTP isteği ve kısa bir özet titreşimi oluşur.

**Önerilen düzeltme:** `sonRun` henüz boşken ilk `calistirma/durum` çerçevesinde zaten başlamış `senaryoyuOku()` isteğini yinelemeyin.

---

### 16. `tools/paket/calistir.ps1:221-222` — `finally` içindeki geçici dosya/klasör silme işlemleri korumasız; silme hatası asıl istisnayı gizler

**Konum:** `tools/paket/calistir.ps1:221-222`

**Somut hata senaryosu:** L132'de geçici senaryo dosyası oluşturulamadıysa (ör. salt-okunur klasör) veya `sim.out`/`sim.err` tutamacı henüz kapanmadıysa L221 `[IO.File]::Delete($geciciSenaryo)` ya da L222 `[IO.Directory]::Delete($gecici, $true)` yeni bir istisna fırlatır ve `try` bloğundaki gerçek hata iletisini tamamen ezer.

**Önerilen düzeltme:** Her iki silmeyi `try { if ([IO.File]::Exists($geciciSenaryo)) { [IO.File]::Delete($geciciSenaryo) } } catch {}` biçiminde koruyun.

---

### 17. `tools/canli.sh:92, 202, 329` ve `tools/canli.ps1:215-218, 361-363` — Taşınabilirlik ve geçici dosya temizlik eksikleri

**Konum:** `tools/canli.sh:92, 202, 329`; `tools/canli.ps1:215-218, 361-363`

**Sorunlar:**
- `tools/canli.sh:329`: `grep -q "A2'siz çalışılıyor\|dinleyici açılmadı"` BRE içinde POSIX dışı `\|` kullanıyor (sıkı BSD `grep`'te düz karakter sayılabilir; hedef macOS sürümündeki davranışı **doğrulanmadı**). `grep -Eq "A2'siz çalışılıyor|dinleyici açılmadı"` kullanılmalı.
- `tools/canli.sh:92`: `case "$COZ" in [0-9]*x[0-9]*)` deseni `1920ax1080b` gibi geçersiz değerleri kabul eder (`grep -Eq '^[0-9]+x[0-9]+$'` kullanılmalı).
- `tools/canli.sh:202` ve `tools/canli.ps1:215-218`: Godot `--import` hataları sessizce yutuluyor (`|| true` / boş `catch {}`); başarısız içe aktarımda kullanıcıya bilgi verilmiyor.
- `tools/canli.ps1:361-363`: Boş kalan `$GodotGunluk` ve `$GodotHata` geçici dosyaları silinmiyor (`tools/canli.sh:252`'nin aksine) ve her çıkışta yolları yazdırılıyor.

**Önerilen düzeltme:** `canli.sh:329` ve `92`'de `-E` ile tam desen kullanın; `--import` başarısızlığında uyarı basın; `canli.ps1:361-363`'te boş günlük dosyalarını silip yalnız dolu olanları bildirin.

---

### 18. `tools/paket.ps1:80` ve `tools/paket/calistir.ps1:77` — Küçük ayrıştırma ve uzantı denetimi tutarsızlıkları

**Konum:** `tools/paket.ps1:80`; `tools/paket/calistir.ps1:77`

**Sorunlar:**
- `tools/paket.ps1:80`: `CMakeCache.txt` satır eşleşmesi `^([^#:][^:]*):[^=]+=(.*)$` `//` açıklama satırlarını dışlamıyor (açıklama metninde `:` ve `=` geçerse `$ayar` tablosuna çöp anahtar girer). `^([^#/:][^:=]*):[^=]+=(.*)$` kullanılmalı.
- `tools/paket/calistir.ps1:77`: `[IO.Path]::GetExtension($Senaryo) -ne '.toml'` PowerShell'de büyük/küçük harfe duyarsızdır; `.TOML` uzantılı dosyayı geçirir ama `ida_sim` (`sim/sunucu/src/main.cpp:197`, `sim/senaryo/src/dogrulayici.cpp:342`) küçük harf `.toml` şart koşar. `-cne '.toml'` kullanılmalı.

---

## Doğrulanan Temiz Alanlar

- **Çekirdek — etkin silahsızlık, `ESTOP` ve `GCS_1` sırasında anlık itki sızması:** `armed == false` veya `ESTOP` etkinken `ida_kon_acil_izle` + `ida_kon_hesapla` + `ida_kon_cikti` + `core/src/cerceve/cikti.c` (`acil_notr`, `is_safe`) tüm çıkış yollarında (`step`, `tick`, `IMU_REJECTED`, reddedilen çağrı) `out->thr_cmd[] = 0.0f` üretiyor. `GCS_1` etkinken aynı çağrıda öncesinde `HEARTBEAT` yoksa `gor_gcs1_ms >= 500` (`core/src/gorev/gorev_param.def:12`) nedeniyle `gcs_son_ns != b->now_w.ns` sağlanır ve `MANUAL` eksenleri saklanmaz.
- **Çekirdek — `IDA_MI_SURFACE` (`gorev_yurut.c:282-294`):** `gnss_d` (`kes_yuzey_d`) `[0, 2]` aralığında, `bitis_d = gnss_d - en_az(0.05, 0.5 * gnss_d)` varsayılan `0.20 m` için `0.15 m` üretir (`gnss_d == 0` kenar durumu `bitis_d < gnss_d` ile korunmuş); `g->yuzeyde` sonlu derinlik ölçümünü garanti eder; `dikey_hiz = en_az(o->p[0], ref) > 0`.
- **Harita — `379a477-harita.diff` dürüstlük kuralı:** `379a477` farkının kendisi A3'te ilerleme alanı yokken sahte ilerleme üretmiyor (`'Görev planı · N öğe · İlerleme verisi yok'`), A5 1-tabanlı öğe sıralamasını koruyor ve yalnızca çözümlenmiş senaryo ile A3 verilerini gösteriyor.
- **Seri port `COM10+` öneki:** `sim/kopru/src/tasima_seri.cpp:331` Windows'ta `\\.\` önekini kendisi eklediğinden `tools/paket/calistir.ps1:6`'daki `^COM[1-9][0-9]*$` doğrulaması `COM10` ve üzeri portlarla uyumludur.

---

## Bulgu Sayısı Özeti

| Önem | Sayı | K21 Etiketli |
|---|---:|---:|
| Kritik | 4 | 1 |
| Önemli | 6 | 0 |
| Küçük | 8 | 0 |
| **Toplam** | **18** | **1** |

## Düzeltme turu (çekirdek ve harita: 1, 7, 11–15)

- **1 — Doğru.** Geçerli MANUAL eksenleri yalnız komut işlendiği anda araç silahlıysa, arıza düzeyi HOLD'un altındaysa, etkin acil durdurma kısıtlamıyorsa ve bağlantı canlıysa saklanır. A4 §3.17 uyarınca sonuç `ACCEPTED / NONE` kalır. W5-K72 komut öncesi temizliği sürer. S3'te aynı çağrıdaki önceki kabul edilmiş HEARTBEAT yalnızca canlılık koşulunu karşılar. GCS_1, DEPTH_HOLD'da WARN ürettiğinde bu yol eksen saklayabilir. MANUAL ve STABILIZE'da etkin GCS_1 HOLD, GCS_2 ise SURFACE ürettiği için HEARTBEAT arıza düzeyi yeniden değerlendirilene kadar saklama koşulunu karşılamaya yetmez. Sonraki ARM, FAILSAFE_RESET ya da bağlantı toparlanması, kısıt varken verilen eksenleri kullanamaz. [Saklama ve sonuç](../../../core/src/kontrol/kontrol.c#L253) · [GCS arıza tablosu](../../../core/src/gorev/ariza.c#L32) · [Tasarım ve S3](../../../core/TASARIM.md#L632)

  ARM ve FAILSAFE_RESET geçişlerine ayrı `manual_var = 0` yazımı eklenmedi. Geçişlerin işlendiği `gorev.c` ve `cerceve/komut.c` izin verilen dosyalar dışında. Mevcut `ida_kon_manual_izle` çağrısı, komut döngüsünden önce silahsızlıkta ve HOLD veya üstü arızada saklı eksenleri bırakır. Yeni saklama koşulu, o kısıt sürerken aynı çağrı içinde belleğin yeniden dolmasını engeller. [Komut öncesi temizlik](../../../core/src/cerceve/cerceve.c#L468) · [Temizleme koşulu](../../../core/src/kontrol/kontrol.c#L227) · [ARM geçişi](../../../core/src/gorev/gorev.c#L335) · [FAILSAFE_RESET geçişi](../../../core/src/gorev/gorev.c#L409)

- **7 — Doğru.** Açık bağlantıda HTTP ile telafi edilen güncel `senaryo_yuklendi` olayı planı yeniden okutur. Kayıttan oynatılan olaylar süzülür. Açılışta yapılan GET, `merhaba.son_olay_sirasi` ve öncesindeki yüklemeleri kapsar. Bu aralıktaki geçmiş olaylar için A3'ün seri sıra karşılaştırması kullanılarak tekrar GET önlenir. [Panel](../../../web/src/paneller/harita.ts#L328) · [HTTP olay telafisi](../../../web/src/a3/baglanti.ts#L402)
- **11 — Doğru.** WAIT_GNSS ve ölü hesap duraklamasında dikey denetim 0 m hedefiyle etkin kalır. WAIT_GNSS, görev yüzey koşulu ile kestirimin `d < KES_YUZEY_D` derinlik koşulu birlikte sağlanınca `p0` süresini başlatır. Ölü hesap için mevcut duvar saati ve GNSS ile sürdürme koşulu korunur. [WAIT_GNSS](../../../core/src/gorev/gorev_yurut.c#L336) · [Ölü hesap hedefi](../../../core/src/gorev/gorev_yurut.c#L374) · [Kestirim derinlik kapısı](../../../core/src/kestirim/kes_yatay.c#L611)
- **12 — Doğru.** Etkin ESTOP, mevcut kontrol kısıt sorgusuyla yeni MANUAL eksenlerinin saklanmasını engeller. Salt acil durdurma önceden geçerli koşullarda saklanan eksenleri korur. [Saklama koşulu](../../../core/src/kontrol/kontrol.c#L255) · [MANUAL tasarımı](../../../core/TASARIM.md#L632)
- **13 — Doğru.** Bağlantı kaybında, senaryo yüklemesinde ve çalışma kimliği değişiminde canlı hedefler temizlenir. Her fizik çerçevesi o çerçevenin bildirdiği hedef listesini kurar. Senaryo değişiminde ve yeni çalıştırmada otomatik sığdırma yeniden etkinleşir. [Temizleme ve sığdırma](../../../web/src/paneller/harita.ts#L316) · [Fizik çerçevesi](../../../web/src/paneller/harita.ts#L358)
- **14 — Doğru.** A3 §3.4, COMPLETE durumunda `gorev_ogesi` değerine bağlayıcı anlam vermiyor. Bu durumda panel kartın «Tamamlandı» durumunu gösterir. Senaryo planından tamamlanan öğe sayısı veya tamamlanmış yol noktaları çıkarılmaz. [Özet ve yol noktaları](../../../web/src/paneller/harita.ts#L240) · [A3 §3.4](../../../docs/sozlesmeler/A3-web.md#L313)
- **15 — Doğru.** İlk `calistirma/durum` çerçevesi çalışma kimliğini kaydeder. İlk plan okumasını bağlantı dinleyicisi yapar. Daha sonra yeni bir çalışma kimliği geldiğinde plan yeniden okunur. [Bağlantı ve çalışma dinleyicileri](../../../web/src/paneller/harita.ts#L315)

**Derleme denetimi.** macOS'ta belirtilen SDK, dağıtım hedefi ve toolchain ile `host-release` yapılandırması ve `ida_sim` derlemesi başarılı. İlk indirme DNS nedeniyle başarısız oldu. Yerel CPM ve bağımlılık arşivleri CMake'in sabit SHA-256 değerleriyle doğrulanarak kullanıldı. Web bağımlılıkları npm önbelleğinden çevrimdışı kuruldu. `npm run derle` katalog denetimi, TypeScript denetimi ve üretim paketlemesiyle tamamlandı. Test yazılmadı, değiştirilmedi veya çalıştırılmadı. Bulguların simülatörde, kartta ve tarayıcıdaki çalışma zamanı davranışı doğrulanmadı.
