# W5-son-dogrulama-emulator: bağlantı emülatörü (W5-hil-emulator, W5-hil-emulator-2) gerçek simülatörle elle deneme (Mac, SIL, kartsız)

| | |
|---|---|
| Görev | Mimar oturumunun verdiği doğrulama işi: emülatörün ikinci diliminin (`0d1db80`) ilk kez çalıştırılması; bağlı belgeler: `docs/gorevler/W5-hil-emulator.md`, `docs/gorevler/W5-hil-emulator-2.md`, `docs/gorevler/inceleme/W5-hil-emulator-2-rapor.md`, `sim/sunucu/BENIOKU.md` "Bağlantı emülatörü", A5 §3.11, A3-K101/K102/K104, A1-K59 |
| Dal / taban | `claude/fable-improvements-review-124bc4`, uç `456d007`. Kullanılan ikili `build/host-release/sim/sunucu/ida_sim` (SHA-256 ilk 16 hane `7ab5262f3e7b1fc3`, derleme 2026-12-01 14:32:35). İkiliden sonra `sim/`, `core/src`, `protocol/` altında yalnız test dosyaları değişti (`git diff 6e578a6..HEAD`), yani ikili uçtaki kaynakla uyumludur |
| Uygulayan | `ida-hafif-uygulayici` (Sonnet). Tek oturum, yaklaşık 25 dakika |
| Niteliği | **Elle yapılan bir denemedir, kabul testi değildir.** Test yazılmadı ve koşturulmadı (K35). Ürün kodu ve depodaki senaryolar değişmedi, commit atılmadı. Sayılar "ölçüm, SIL, bu Mac"; çoğu tek koşudur, dağılım yoktur |
| Makine | Apple Silicon Mac, `host-release`. Makine boş değildi: aynı anda başka oturumların `ida_sim` süreçleri koşuyordu (birinin işlemci kullanımı ≈ %99 görüldü). Kart, seri port, 3B, Godot, tarayıcı yok |

## 1. Yöntem

- **İkili ve kök:** `ida_sim` ve `ida_kayit_dok` geçici dizinime kopyalandı; `scenarios/` ve `assets/` ile `protocol/komutlar.json`, `protocol/ida.xml` (kayıt açılışı bunları `--kok` altında arar) geçici bir `--kok` dizinine kopyalandı. Depodaki hiçbir dosyaya yazılmadı. A3: `--a3-port 0` (açılış adresi ve jeton standart çıktıdan okundu; bu belgede jeton yok).
- **Senaryolar (hepsi `scenarios/z1.toml` kopyasından türetildi):** `z1.toml`'un ilk `[[olaylar]]`'dan önceki gövdesi (araç, ortam, `[varliklar]`, başlangıç), olaylar çıkarıldı (L1/L2 profilde senaryonun kendi `gcs_komutu` olayı başlamadan reddedildiği için; bkz. madde 9), `sure_ns` 900 s, `sil_azami_hiz` satırı çıkarıldı (hız komut satırından). Farklar ve profil tabloları 5. bölümde.
- **Sürüş:** yalnız standart kütüphaneli bir Python betiği (REST: `/api/v1/yer_istasyonu/komut`, `/emniyet/degistir`, `/olaylar`, `/durum`, `/calistirma/*`; yer istasyonu komutlarında `param_get` 0x0548 ve emniyet için `disarm`, `arm`, `set_mode_daraltici`, `manual`, `param_apply`) ve salt-okunur bir Node 22 WebSocket izleyicisi (`baglanti/durum` kanalı 52 ve `sayac/gercek_zaman` kanalı 2'nin çözümü; çözücünün ayırdığı bayt sayısı çerçevenin `yuk_uzunlugu` değeriyle aynıydı: 527 = 527). Betikler depoya girmedi.
- **Zaman:** `--sil-hiz 1` (gerçek zaman). Olay damgaları (`t_ns`) sim zamanıdır; gecikmeler olay damgalarından hesaplandı (HTTP duvar gecikmesinden bağımsızdır). Fizik adımı 1,25 ms; denetim adımı 5 ms (CSV satırı); olay damgaları 1,25 ms ızgarasındadır.
- **Hiçbir `fc_*` komutu, silahlandırma fişi, emniyet pimi ya da atış izni isteği gönderilmedi.** Emniyet uçlarından yalnız sanal acil durdurmanın basılması/bırakılması ve yer istasyonunun `arm`/`disarm` komutları kullanıldı.
- **Süreçler:** başlatılan bütün `ida_sim` ve Node izleyici süreçleri kapatıldı (deneme sonunda `ps` ile sıfır süreç denetlendi). Seri porta ve karta dokunulmadı.

## 2. Madde tablosu

Sonuç: **Geçti** = beklenen ile gözlenen uyuşuyor; **Bulgu** = beklenenden ayrılan ya da belirsiz gözlem (5. başlık); **Denenmedi**.

| # | Beklenen | Gözlenen | Sonuç |
|---|---|---|---|
| 1 | Emülatörsüz `scenarios/z1.toml --sil-hiz 0 --csv` iki koşu bayt bayt aynı | İki koşu `cmp` çıkış 0; iki dosya 4.613.526 bayt; SHA-256 ilk 16 hane `9564852809044dd6` (önceki raporlardaki başvuru değeriyle aynı). İkisinin çıkışı 0, `kapanış: tamam` | **Geçti** |
| 2 | L1 profilli kopya başlar, çökmez; yer istasyonu komutu karta profilin gecikmesi kadar sonra ulaşır | `emu_l1` (yukarı ve aşağı 60 ms, kayıp yok) başladı. `param_get` ×12: kabul → `karta_iletildi` **60,00 ms** (12/12); kabul → karttan `yer_istasyonu_yaniti` **73,75 ms** (12/12). Aynı komutlar L0'da: iletim 0 ms, yanıt 13,75 ms (12/12; fark ≈ 60 ms). WS `baglanti/durum.d_asagi_ort_ns` = 60.000.000 (aşağı yön 60 ms ile uyumlu) | **Geçti** |
| 3 | Daraltıcılar emülatör gecikmesi almaz | **Sanal acil durdurma: geçti.** **`disarm` komutu: geçmedi (EMNİYET gözlemi, 3. başlık).** Ayrıntı 3. başlıkta | acil durdurma **Geçti**; `disarm` **Bulgu (EMNİYET)** |
| 4 | Kesinti sırasında gönderilen komutlar karta ulaşmaz ve düşme sonucu döner; bitince birikmiş komutlar toplu teslim edilmez; sonra gelen komut normal ulaşır | `emu_kesinti` (yukarı yön, 20,0 s'de başlar, 6,0 s). Kesinti içinde kabul edilen 8/8 komut kabul anında `emulator_dusurdu`; 25,8263 ve 25,9312 s'de (kesinti bitmeden) kabul edilen 2 komut düştü; 26,0413 s'de kabul edilen karta +60 ms ile ulaştı; bitişten sonraki 4/4 +60 ms. 20,0–26,5 s arasında yalnız 2 `karta_iletildi` olayı var ve ikisi de kesinti bittikten sonra kabul edilmiş komutlara ait (toplu teslim yok). Sınır: kabulü 19,9112 s ve öncesi olan komutlar teslim edildi (son teslim 19,9713 s); kabulü 19,9413 s ve sonrası olanlar (kabul + 60 ms ≥ 20,0 s) teslim anında düştü. Yalnız yukarı yönlü kesintide aşağı yön etkilenmedi | **Geçti** |
| 5 | `bayt_bozma_orani` > 0 ve `hava_paketi` kopyaları başlar, çökmez; komutların bir kısmı düşer, düşenler yeniden gönderilmez; sayaçlar görünür | `emu_bozma` (yukarı %50 CRC reddi): 40 komut, 18 iletildi, 22 düştü; 18 kart yanıtı; `emulatore_verildi` olayı 40 (yeniden gönderim yok); WS `dusen` yön 0 = 22 (olay sayısıyla aynı). `emu_hava` (200 bayt paket, Bernoulli %50; 8 paralel istekli 15 salvo = 120 komut): 64 iletildi, 56 düştü; aynı sim anında giren ≥ 2 komutluk 22 grubun hiçbirinde karışık sonuç yok (paketin bütün üyeleri aynı kaderi paylaştı). `emu_kombine` (200 bayt paket, bozma %30, Bernoulli %20): 120 komut, 65 iletildi, 55 düştü; WS `dusen` = 55; 21 grubun 12'sinde karışık sonuç var (CRC reddi paket kaybından ayrı ve çerçeve başınadır; beklenen). **Kapanış satırında emülatör sayacı yok** (6. başlık, B3). Sayaçlar WS `baglanti/durum.emulator[]` kanalında görünüyor | **Geçti**; sayaç yeri **Bulgu (B3)** |
| 6 | Koşu sırasında L1→L2 değişimi etkinleşir, gecikme değişir, bekleyen komutların sırası bozulmaz | `emu_profil` (20,0 s'de `l1` 60 ms → `l2` 300 ms): kabul t < 19,9 s: 60,0 ms (48/48); 19,9–20,0 s: 60,0 ms (2/2; geçişten önce kabul edildikleri için önceki modelle; ikincisinin teslimi 20,0162 s'de, yani geçişten sonra); 20,0 s ve sonrası: 300,0 ms (74/74). 124/124 teslim, düşen 0, teslim sırası = kabul sırası. **Ters yön** `emu_profil_ters` (300 ms → 60 ms): geçişten sonra kabul edilen 6 komut (20,0362–20,2312 s) önceki yoldaki komutun (19,9962 s'de kabul, 300 ms) arkasında beklemiş; 7 komutun hepsi aynı sim anında (20,2963 s) teslim edildi (6 komutun gecikmeleri 260 → 65 ms); sonraki komutlar 60,0 ms. 127/127 teslim, sıra korundu. `senaryo_ogesi_uygulandi` olayı 20,0 s'de `uygulandi`; `atama_celiskisi` olayı yok | **Geçti** |
| 7 | `--kayit-dizini` ile kayıtta `yer_istasyonu/emulator` kanalı var | `emu_kesinti` kaydı (27,57 s sim): kanal `yer_istasyonu/emulator` v1, 1389 ileti; `ida_kayit_dok` durumu `saglam`, `eksikler: 0`. Yön 0 (yer→araç): 6 `gecti`, 3 `kopuk`, 1 `bayat_yetki`; yön 1 (araç→yer): 1376 `gecti`, 3 `kopuk` (3'ü kapanışta yoldaki örnekler; 27,5712 s). `yer_istasyonu/durum` 1376 ileti (= `gecti` yön 1), `kart/durum` 1379 (3 fazla = kapanışta yoldakiler). Düşen kayıtlarda `cikis_t_ns` boş (INT64_MIN), `cerceve` boş (belgelenmiş). Bant/kuyruk profilinde (`emu_bant`) karar 2 (`dus_kuyruk`) 8 kez, A3'te `kuyruk_tasti`; iki yönlü kesintide (`emu_kesinti2`) yön 1 `kopuk` 20,0–24,0 s arasında 203 (WS `dusen` yön 1 = 203) | **Geçti** |
| 8 | `durdur` ile bitince yoldaki komutlar sonuçsuz kalmaz; süreç temiz çıkar | `emu_profil_ters` (300 ms) ile, 6 `param_get` yoldayken `durdur`: 6/6 `yer_istasyonu_komutu` `oturum_yok` (aynı sınırda, 6,2912 s); `GET /komutlar/N` 6/6 `uygulandi`. Bileşik `param_apply` yoldayken `durdur`: tek `oturum_yok` olayı ve `yer_istasyonu_yaniti` `ret` `{ack: REJECTED, reason: 129, adim: 0}`; arkasında bekleyen 6 nötr `param_get` (`Ö-5`: bileşiğin önüne geçmezler) `komut_sonucu` `reddedildi`. `--a3-surekli` olmadan süreç `durdur`dan 0,29 s sonra kendiliğinden çıktı, çıkış kodu 0, `kapanış: düzgün`, CSV yazıldı, takılma yok | **Geçti** |
| 9 | (ek) Başlamadan reddedilenler sessiz atlanmaz | `tasima = stream`, L1 ile senaryonun kendi `gcs_komutu`, L0 ya da profilsiz `kesinti`, `protokol` sınıfı olay: hepsi başlamadan çıkış kodu 4 ve açık ileti; `telsiz` tablosu eksik zorunlu alanlarla çıkış 3 (A5 doğrulama). Ayrıntı 5. başlık | **Geçti** |

## 3. EMNİYET gözlemleri (yalnız gözlem; hiçbir şey değiştirilmedi)

### 3.1 EMNİYET: `disarm` yer istasyonu komutu emülatör gecikmesini alıyor (görev beklentisinin dışında; sözleşme okumasıyla uyumlu)

Görev beklentisi: emülatör gecikmesi silahsızlandırma komutuna EKLENMEMELİ. Gözlenen: `disarm` yer istasyonu komutu (A3 kataloğunda `sinif: daraltici`) `POST /yer_istasyonu/komut` yolundadır ve L1'de emülatörden geçer.

| Ölçü (3 döngü, 60 ms L1; olay ve CSV damgaları) | L0 | L1 |
|---|---|---|
| `disarm` kabul (A3 `komut_sonucu`) → `karta_iletildi` | 0,0 ms (3/3) | **60,0 ms (3/3)** |
| `disarm` kabul → CSV `armed` = 0 ilk satır | 3,75 ms (3/3) | **63,75 ms (3/3)** |
| `arm` kabul → CSV `armed` = 1 ilk satır (karşılaştırma) | 8,75 ms (3/3) | 68,75 ms (3/3) |
| `disarm` A3 uygulama adımı − istek öncesi `adim_no` | 9, 33, 29 | 45, 29, 29 |

Okuma: A3 kabul adımı (komutun köprü sınırına girdiği ve `emniyet_rev`'in arttığı an) emülatörden bağımsızdır (son satır: dağılım L0 ve L1'de aynı büyüklükte; bu ölçü `GET /durum.adim_no` anlık görüntüsüne bağlıdır ve ince bir gecikme ölçümü değildir); karttaki etki ise tam olarak profilin yukarı yön gecikmesi (60,0 ms) kadar geç gelir. Bu, A1-K59 ("panelden gelen komutlar emülatörden geçer") ve A3-K101/K104 (daraltıcı komut emülatöre verilir; yalnız kuyruk doluluğu ve revizyon uyuşmazlığıyla reddedilmez, revizyon kabul sınırında artar, emülatörde kaybolsa da) metinleriyle ve `W5-hil-emulator.md` "Emniyet kararları" 2'yle uyumlu tasarımdır; ancak görevin ifadesindeki "emniyet girdileri emülatörden geçmez" beklentisiyle çelişir. **Mimarın kararı gerekir:** `disarm`/`set_mode_daraltici` gibi daraltıcı yer istasyonu komutları emülatörü atlamalı mı (sözleşme değişikliği: A1-K59, A3-K101 ve A3-K102 "yeniden gönderilmez" cümlesi), yoksa mevcut davranış (gecikme ve kayıp alır, revizyon kabul sınırında artar) kalacak mı? Panelin acil durdurma düğmesi bu etkiden korunur (3.2).

Kayıplı hatta aynı komut (EMNİYET, bilgi): `emu_bozma` (%50 CRC kaybı), 12 ardışık `disarm`: 8'i karta ulaştı, 4'ü düştü (`IIDDIIIIDDII`); düşenler yeniden gönderilmedi; `emniyet_rev` 2 → 14 (+12; düşenler dahil, ikinci kez artmadı) ve `emulatore_verildi` olayı 12. Yani kaybolan bir `disarm`'da araç silahlı kalır ama panel `komut_sonucu: uygulandi` ve `emulator_dusurdu` aşamasını görür (A3-K102 tasarımı).

### 3.2 Gecikmeyen yollar (beklenen davranış, doğrulandı)

| Deneme | Gözlenen |
|---|---|
| Sanal acil durdurma "bas" (jetonsuz), L0 / L1, 3 döngü | A3 kabulünden sonraki ilk CSV `estop` = 1 satırı **3,75 ms** (hem L0'da 3/3 hem L1'de 3/3); o satırda `pwm_fiz0..7` hepsi 1500 (nötr); `estop_bas` için `yer_istasyonu_komutu` olayı hiç yok (emülatöre girmedi). `komut_sonucu.uygulama_adimi − adim_no(önce)`: L0 9, 33, 45; L1 5, 33, 33 (`adim_no` anlık görüntüsüne bağlı) |
| Senaryo kaynaklı acil durdurma (`emniyet_girdisi`, 8,000 s), L0 / L1 (60 ms) / bozma (%50), `--sil-hiz 0 --csv`, 30 s | Üç CSV bayt bayt aynı (SHA-256 ilk 16 hane `fdfb44b8a1a1a1a8`); `estop` = 1 ilk satır 8,0050 s |
| Kesinti (iki yön) sürerken sanal acil durdurma | A3 kabul 21,0362 s; CSV `estop` = 1 ilk satır 21,0400 s; pwm_fiz nötr. Aynı koşuda `disarm` kesinti içinde kabul anında `emulator_dusurdu`, `emniyet_rev` 4 → 5 (kayıp daraltıcı revizyonu artırdı) |
| Emülatörde bekleyen `arm` (genişletici), duraklatılmış koşuda; ardından `disarm` | `arm`: `emulatore_verildi` (3,01125 s) → `bayat_yetki` (3,07125 s, yani sürdürmeden sonra +60 ms sim); `disarm`: `karta_iletildi` +60 ms, kart `kabul`; `emniyet_rev` 2 → 3; WS `sayac/gercek_zaman.bayat_yetki` bir koşuda 1'e çıktı. Duraklatma süresince (≈ 0,6 s duvar) teslim yok |
| Aynı, ardından sanal acil durdurma | `arm`: `bayat_yetki` (+60 ms); acil durdurma: `komut_sonucu` `uygulandi` ve `emniyet_girdisi_degisti` aynı sim anında (5,52125 s); `emniyet_rev` 3 → 4 (olay) |
| `arm`, `disarm` ve acil durdurmanın aynı sınıra düşmesi | `arm` `komut_sonucu` `reddedildi` (hata kodu bu koşuda yazdırılmadı; A3-K95 (4) uyarınca `kisitlama_hakim` beklenir; doğrulanmadı) ve emülatöre girmedi |

### 3.3 Emülatör kuyruğu dolarken daraltıcı payı (`W5-hil-emulator.md` Emniyet kararı 6)

`emu_gec10`: yukarı yön gecikmesi 10 s. 330 `param_get` 0,11 s içinde gönderildi (HTTP 202 × 330): **256** emülatöre girdi ve 10 s sonra teslim edildi; **74** `kuyruk_tasti` ile atıldı (WS `dusen` yön 0 = 74); sonuçsuz kalan komut 0. Kuyruk doluyken gönderilen 2 `disarm` emülatöre girdi (`emulatore_verildi`) ve 14,451 / 14,456 s'de (kabul + 10,0 s) karta iletildi: daraltıcı için ayrılmış pay çalıştı. Genişletici `arm` aynı durumda (kuyruk doluyken gönderilen iki ayrı `arm` isteğinde) `emulatore_verildi` ve aynı sim anında `kuyruk_tasti` ile atıldı ve karta gitmedi. Sanal acil durdurma kuyruk dolu iken de aynı anda uygulandı (`uygulandi`, `emniyet_rev` artışı).

## 4. Madde 4–8 ayrıntıları

### 4.1 Kesinti zaman çizgisi (`emu_kesinti`, `param_get` ~ 20–300 ms aralıklı)

| Kabul penceresi (sim s) | Komut | Sonuç |
|---|---|---|
| 18,06–18,67 | 3 | iletildi (+60 ms) |
| 19,846–19,911 | 3 | iletildi (+60 ms; teslim 19,906–19,971 s, kesintiden önce) |
| 19,9413 ve 19,9713 | 2 | kabul + 60 ms ≥ 20,0 s olduğu için teslim anında (20,0012 s, 20,0312 s) `emulator_dusurdu` |
| 20,0012–20,2913 | 11 | kabul anında `emulator_dusurdu` |
| 21,06–24,64 (0,5 s aralık) | 8 | kabul anında `emulator_dusurdu` |
| 25,8263 ve 25,9312 | 2 | kabul anında `emulator_dusurdu` (kesinti 26,0 s'de bitiyor) |
| 26,0413 | 1 | iletildi (26,1013 s), kart yanıtı 26,1150 s |
| 26,32–27,56 | 4 | iletildi (+60 ms) |

Sayılar `ÖZET`: önce 3/3 iletildi, sınır 3 iletildi + 13 düştü, kesinti içi 8/8 düştü, bitişe yakın 2 düştü + 1 iletildi, sonra 4/4 iletildi.

### 4.2 Aşağı yön ve süresiz kesinti

- Yalnız yukarı yönlü kesintide aşağı yön (`yer_istasyonu/durum`) etkilenmedi (yön 1 `kopuk` yalnız kapanışta yoldaki 3 örnek).
- `iki_yon`, 20,0–24,0 s: yön 1'de 203 `kopuk` (20,0–24,0 s aralığında; 4 s × 50 Hz = 200 örnek + geçişte yoldaki 3). Kesinti bittikten sonra yön 1 kararları yine `gecti` (kayıtta toplam 1064 `gecti`; yayın akışı ayrıca izlenmedi). `durdur` ile birlikte 3 yoldaki örnek `kopuk`.
- Süresiz kesinti (`sure_ns` yok, 5,0 s'den itibaren, yukarı): 12,076 ve 25,061 s'de kabul edilen komutlar `emulator_dusurdu`; `durdur` ve kapanış sorunsuz.

### 4.3 Yeniden başlatma ve yinelenebilirlik

- Kader dizisi belirleyicidir: `emu_bozma` ilk 24 komut için `IIDDIIIIDDIIDDDDIDIDDDDD` dizisi **iki ayrı süreçte** ve **aynı süreçte `durdur` + `sifirla` + yeniden `baslat` sonrasında** da aynı çıktı (ikinci koşuda yeni `komut_no` aralığı). `sifirla` sonrası WS `dusen` yön 0 = 14 (24 komutta 14 'D'); sayaç birikmedi (28 değil), yani emülatör sıfırlanmış.
- Komut gönderilmeyen emülatörlü koşuların CSV'si: `emu_l0_kisa`, `emu_l1_kisa` (iki koşu) ve `emu_bozma_kisa` (30 s, `--sil-hiz 0`) dört koşuda bayt bayt aynı (SHA-256 ilk 16 hane `23f7ccfbb9995611`): emülatör çekirdek ve fizik çıktısını değiştirmiyor.

## 5. Kullanılan senaryo farkları (hepsi geçici kopya; depodaki `scenarios/` değişmedi)

Gövde: `scenarios/z1.toml`'un ilk `[[olaylar]]` satırından öncesi; `sure_ns = 900_000_000_000` (kısa varyantlarda 30 s); `sil_azami_hiz = true` satırı çıkarıldı; `[meta].ad` değişti. Bütün `[[olaylar]]` (z1'in `arm`, `kip`, `ariza_t1/t5`, `disarm`) çıkarıldı.

Profiller (`kademe` büyük harf, profil ADI küçük harf: `L1` adı A5-K08/K10 desenine uymadığı için doğrulamada reddedildi; bu yüzden `l1`, `l2`): hepsinde `tasima = "datagram"`.

| Kopya | `[baglanti]` | Eklenen olay |
|---|---|---|
| `emu_l0` | yok (L0) | yok |
| `emu_l1` | `etkin_profil = "l1"`; `l1`: `kademe = "L1"`, yukarı ve aşağı `gecikme_taban_ns = 60000000` | yok |
| `emu_kesinti` | `emu_l1` ile aynı | `sinif = "baglanti"`, `tur = "kesinti"`, `zaman_ns = 20000000000`, `sure_ns = 6000000000`, `yon = "yukari"` |
| `emu_kesinti2` | `emu_l1` ile aynı | `kesinti`, 20 s, 4 s, `yon = "iki_yon"` |
| `emu_suresiz` | `emu_l1` ile aynı | `kesinti`, 5 s, `sure_ns` yok, `yon = "yukari"` |
| `emu_bozma` | `l1`: yukarı `bayt_bozma_orani = 0.5` | yok |
| `emu_hava` | `l1`: yukarı `hava_paketi = 200`, `kayip_modeli = "bernoulli"`, `kayip_p = 0.5` | yok |
| `emu_kombine` | `l1`: yukarı `hava_paketi = 200`, `bayt_bozma_orani = 0.3`, `bernoulli` `kayip_p = 0.2` | yok |
| `emu_profil` | `etkin_profil = "l1"`; `l1` (60 ms) ve `l2`: `kademe = "L2"`, `gecikme_taban_ns = 300000000`, yukarı `gilbert_elliott` (`ge_lambda_gb = 0.001`, `ge_lambda_bg = 1.0`, `ge_k = 1.0`, `ge_h = 0.0`; iyi durumda kayıp yok) | `profil_degisimi`, 20 s, `yon = "iki_yon"`, `profil = "l2"` |
| `emu_profil_ters` | `etkin_profil = "l2"` | `profil_degisimi` 20 s → `l1` |
| `emu_gec10` | `emu_l1` ile aynı; yukarı `gecikme_taban_ns = 10000000000` | yok |
| `emu_bant` | `emu_l1` ile aynı; yukarı `bant_genisligi = 1000`, `kuyruk_siniri = 60` | yok |
| `*_estop` | `emu_l0_kisa`, `emu_l1_kisa`, `emu_bozma_kisa` + olay | `emniyet_girdisi`, `acil_durdurma`, `deger = true`, 8 s |
| `red_*` | başlamadan ret denemeleri (aşağıda) | |

Başlamadan ret denemeleri (hepsi çıkış kodu ve ileti):

| Kopya | Çıkış | İleti (özet) |
|---|---|---|
| `red_stream` (`tasima = "stream"` + `stream` tablosu) | 4 | "bu dilimde yalnız datagram" |
| `red_gcs_komutu` (L1 + `gcs_komutu` ARM) | 4 | "L0 dışı bağlantı profilinde senaryonun yer istasyonu komutu henüz emülatöre yönlendirilmiyor" |
| `red_l0_kesinti` (L0 profili + `kesinti`) | 4 | "bağlantı olayları L1 veya L2 datagram başlangıç profili ister" |
| `red_kesinti_l0yok` (`[baglanti]` yok + `kesinti`) | 4 | aynı ileti |
| `red_protokol` (L1 + `sinif = "protokol"`) | 4 | "sınıf protokol/dusurme bu dilimde yürütülemez" |
| `red_telsiz` (`telsiz` tablosu, eksik zorunlu alanlarla) | 3 | A5-K05 doğrulama bulguları (13 hata); telsiz marjı çalıştırma ret yoluna eksik alanlar yüzünden ulaşamadı: doğrulayıcı reddi |

## 6. Bulunan hatalar ve bulgular (önem sırasıyla)

Çökme, takılma, sonuçsuz kalan komut ya da emniyet girdisinde gecikme (acil durdurma) bulunmadı.

| # | Önem | Bulgu | Yer (tahmin; kod okunmadı, gözleme dayanır) |
|---|---|---|---|
| B1 | **EMNİYET (mimar kararı; sözleşmeyle uyumlu)** | `disarm` yer istasyonu komutu karta emülatör gecikmesi kadar geç ulaşıyor (L1: +60,0 ms, 3/3) ve kayıplı hatta düşebiliyor (%50 profilde 12 `disarm`'dan 4'ü düştü); revizyon kabul sınırında yine artıyor. Görevin "daraltıcı emülatörden geçmez" beklentisiyle uyuşmuyor; A1-K59/A3-K101/K104 ve W5-hil-emulator Emniyet kararı 2 ile uyuşuyor. Ayrıntı 3.1 | `sim/sunucu/src/sunucu.cpp` `a3_yi_uygula` → `emu_yukari` (`kisitlayan` komut da emülatöre giriyor) |
| B2 | Düşük (bilgi) | Sanal acil durdurma "bas" `GET /durum.emniyet_rev` değerini 2 artırıyor (L0'da da aynı; olay `emniyet_girdisi_degisti.emniyet_rev` yalnız +1 gösteriyor, ikinci artış sonradan geliyor; ardışık dizi 2 → 4 → 5 (yinelenen "bas") → 6 (bırak) → 8). A3-K92 tek artış söyler. Emülatörle ilgisi yok ve yön tutucudur (jetonları daha çok geçersizleştirir); nedeni araştırılmadı | A3/köprü revizyon sayımı (araştırılmadı) |
| B3 | Düşük | Beklenen "sayaçlar kapanış satırında görünüyor" gözlenmedi: `ida_sim: kapanış:` özet satırında emülatör sayacı (düşen, kuyruk, `bayat_yetki`) yok. Sayaçlar yalnız A3 WS (`baglanti/durum.emulator[]`, `sayac/gercek_zaman.bayat_yetki`) ve A6 `yer_istasyonu/emulator` kanalındadır. W5-hil-emulator-2 görev belgesi bunu şart koşmuyor; yalnız bu görevin beklentisiyle ayrılıyor | `sim/sunucu/src/main.cpp` kapanış `fprintf` satırı |
| B4 | Düşük (bilinen) | Kayıt kapanış satırındaki `üretilmeyen kanallar [...]` listesi `yer_istasyonu/emulator` ve `yer_istasyonu/durum` kanallarını "üretilmeyen" diye gösteriyor, oysa ikisi de üretildi (1389 ve 1376 ileti). W5-hil-emulator-2 raporunda "statik liste" olarak zaten bilinen kusur; gözlemle doğrulandı | `sim/sunucu/src/kayit_baglanti.cpp` statik liste |
| B5 | Bilgi | Ters profil geçişinde (L2 → L1) FIFO nedeniyle geçişten sonra kabul edilen 6 komut önceki yoldaki komutun arkasında bekleyip onunla birlikte (toplam 7 komut) aynı sim anında (20,2963 s) toplu teslim edildi (6 komutun gecikmeleri 260 → 65 ms). Belgelenmiş tasarım ("sıra bozulmaz"); panel tarafında "aynı anda ulaşan komut yığını" olarak görünür | `baglanti_emulatoru` FIFO teslim damgaları |
| B6 | Bilgi | Kuyruk dolu iken genişletici `arm`'da aşama olayları `emulatore_verildi` ve aynı anda `kuyruk_tasti` olarak iki ayrı olay geliyor (komut `komut_sonucu: uygulandi` ile kabul edilmiş, sonra emülatörde atılmış görünüyor); A3-K102 listesine uygun, yalnız aşama sırası okuyana şaşırtıcı | `sunucu.cpp` `emu_gonder` |
| B7 | Bilgi | Profil ADI küçük harf olmak zorunda (A5-K08/K10 deseni `^(?!x_)[a-z][a-z0-9_]{0,31}$`); `L1` adı doğrulamada reddedilir. Belgelerde `L1/L2` adlı profil anlatımı varsa yanıltıcı olabilir (kademe değeri büyük harftir) | `sim/senaryo/src/kurallar.cpp` |

## 7. Doğrulanmayanlar ve denenmeyenler

- **Denenmedi:** `tasima = stream` (başlamadan retle reddedildiği görüldü, çalışması yok), telsiz marjı, senaryonun kendi yer istasyonu komutları (ret görüldü), koşullu (`kosul`) kesinti ya da profil değişimi tetikleyicisi (araç derinliği değişmediği için tetik üretilemedi), L2 Gilbert–Elliott'un "kötü" durumuna geçişi (`ge_k = 1,0` iyi durumda kayıpsız; kötü durum davranışı denenmedi), aşağı yönde kayıp/bant sınırının `yer_istasyonu/durum` akışı üzerindeki etkisi (yalnız kesinti ve sabit gecikme görüldü), `hava_paketi` toplu serileştirme süresinin bant genişliğiyle birlikte ölçülmesi, `mission_upload` ile kesinti/kayıp (bileşik zincirin kayıp altında adım adım ilerlemesi yalnız `docs/olcumler/W5-gorev-yukleme-deneme.md` 2.5'te görüldü), çoklu A3 istemcisinde yarışan kesinti-komut sırası.
- **Doğrulanmadı:** `arm`+`disarm` aynı sınıra düşünce `arm` retinin hata kodu (`kisitlama_hakim` beklenir; yazdırılmadı), B2'nin nedeni, kapanışta yoldaki aşağı yön örneklerinin (`kopuk`) kayda yazılmasının sözleşmedeki karşılığı (davranış belgeli görünüyor: `emu_iptal`; A6 metni okunmadı), L0↔L1 canlı geçişi (yazılmadı; belgede).
- **Ölçüm sınırları:** gecikmeler olay damgalarından (1,25 ms ızgara, sim zamanı); "iletim" yanıtı sim zamanında 13,75 ms'ye kilitli (`yer_istasyonu_yaniti` bir denetim periyodu/SIL tampon bedeli; W4-K14). A3 uygulama adımı farkları `GET /durum.adim_no` anlık görüntüsünün bayatlığıyla taşınır (önceki raporlardaki gibi; ince ölçüm değil). Makine paylaşımlıydı. Her sayı tek koşu ya da küçük örnek; dağılım çıkarılmadı. Windows/MSVC, kart (HIL), tarayıcı paneli, MCAP içeriğinin tamamı (yalnız emülatör kanalı ve kanal sayıları bakıldı) kapsam dışı.
