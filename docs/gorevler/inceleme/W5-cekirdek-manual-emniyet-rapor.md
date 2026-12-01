# W5-cekirdek-manual-emniyet — iş raporu (saklı MANUAL eksenlerinin bırakılması)

| | |
|---|---|
| Görev | Mimar oturumunun verdiği dar emniyet düzeltmesi (görev belgesi yok; kaynak bulgular `docs/olcumler/W5-gorev-yukleme-deneme.md` K1 ve K3). Ortak çekirdek (C); K35'e göre Sol'un işi, Sol kullanım sınırında olduğu ve iş emniyet sınıfı olduğu için `ida-kritik-uygulayici`'ya verildi (K28) |
| Dal / taban | `worktree-agent-ad6f746bdb8f75f07`; taban `claude/fable-improvements-review-124bc4` ucu `bb614e3` |
| Uygulayan | `ida-kritik-uygulayici` (Fable), 2026-12-01 |
| Sınıf | **Emniyet zincirine komşu** (acil durdurmanın itkiye etkisi; ARM ve FAILSAFE_RESET'in yan etkisi). K20 gereği bağımsız kabul testi olmadan `main`'e birleştirilmez |
| Doğrulamanın niteliği | Otomatik test yazılmadı ve koşturulmadı (K35). Doğrulama: tam PC derlemesi, kart yazılımı derlemesi (kart yüklenmedi), gerçek `ida_sim` ile kartsız SIL'de A3 üzerinden elle deneme (önce/sonra ikilisi), iki senaryoda bayt bayt gerileme karşılaştırması. **Elle deneme kabul testi değildir.** Sayılar "ölçüm, SIL, bu Mac"; her deneme tek koşudur, dağılım yoktur |

> **Güncelleme (aynı gün, Sol dar denetimi sonrası):** kural 3 daraltıldı; artık yalnız gerçek geçişte uygulanır. Aşağıda §1 satır 3, §4.2'nin c2/c3 satırları ve §5 md. 1 ilk sürümü anlatır; güncel durum **§8**'dedir.

## 1. Ne yapıldı (madde başına)

Üç kural da yalnız daraltır: yaptıkları tek yazma `ida_kon_t.manual_var`'ı 0'a götürmek ve (kural 2 için) kabul anını saklamaktır. Silah durumu, kip, arıza düzeyi, emniyet değerleri ve atış kontrol durumu bu işle hiçbir yerde yazılmaz.

| # | Madde | Yapılan | Yer |
|---|---|---|---|
| 1 | **K1 — acil durdurma saklı eksenleri bırakır** | `ida_kon_manual_izle` koşuluna `ida_kon_acil_kisitli(e)` eklendi (`e9e1952`'deki saklama koşuluyla aynı ölçüt). Ek olarak kontrolün acil durdurma sıfırlaması `acil_sifirla` da `manual_var`'ı 0 yapar: W5-K71 mandalının kurulduğu her yerde (iki kanca çağrısı, `ida_kon_hesapla`) eksen düşer. `ida_kon_manual_istek` etkin değer kısıtlayanken istek eklemez (savunma) | `core/src/kontrol/kontrol.c`: `acil_sifirla`, `ida_kon_manual_izle`, `ida_kon_manual_istek` |
| 2 | **K3 — 500 ms'de yenilenmeyen eksen bırakılır** | `ida_kon_komut` kabul anını saklar (`manual_t_ns = b->now_w.ns`); `ida_kon_manual_izle` yeni `now_ns` argümanıyla `now − kabul ≥ 500 ms` ise bırakır (`manual_suresi_doldu`). Kabul anı negatif ya da gelecekteyse de bırakır (kuşkuda kısıtlayan; aynı sıra çıkarmanın taşmamasını sağlar). Sabit `IDA_KON_MANUAL_SURE_TAHMIN_MS` = 500 (`#define`; adında ve yorumunda "tahmin"). **Parametre eklenmedi**; parametre tablosu ve özeti değişmedi. MANUAL, STABILIZE, DEPTH_HOLD için aynı kod yolu. `ida_kon_tutarli`: saklı eksen varken negatif kabul anı bütünlük hatasıdır | `core/src/kontrol/kontrol.h` (sabit, `manual_t_ns` alanı, bildirimler), `kontrol.c`; `core/src/cerceve/cerceve.c` (iki çağrı noktasına çağrının `now_w`'si verildi) |
| 3 | **Savunma derinliği — ARM ve FAILSAFE_RESET** | Komut dağıtıcısı, sahibinin `ACCEPTED` yanıtladığı her ARM ve FAILSAFE_RESET'ten sonra `ida_kon_manual_birak`'ı çağırır. `core/src/emniyet/*`, `core/src/atis/*` ve görev modülünün komut işleyicileri değişmedi | `core/src/cerceve/komut.c` (`ida_kom_isle`), `kontrol.c` (`ida_kon_manual_birak`) |
| 4 | **`core/TASARIM.md`** | §14 MANUAL maddesi güncellendi: eski son cümle ("salt acil durdurma … eksenleri korur") kaldırıldı, üç kural, 500 ms'nin tahmin olduğu, zaman kaynağı, A4-K49'un küçük sürüm eki gerektiği ve AB-276'nın öteki yarısının kapsam dışı olduğu yazıldı | `core/TASARIM.md` |

Değişen dosyalar: `core/src/kontrol/kontrol.c`, `core/src/kontrol/kontrol.h`, `core/src/cerceve/cerceve.c`, `core/src/cerceve/komut.c`, `core/TASARIM.md`, bu rapor. `sizeof(ida_kon_t)` 8 bayt büyüdü (`int64_t manual_t_ns`); `port.h`, `protocol/`, `sim/`, `web/`, `firmware/` ve sözleşmeler değişmedi.

### 1.1 K1'in çağrı yolları (kod okumasıyla denetlendi; koşturularak doğrulanmadı)

Etkin acil durdurma değeri yalnız iki yerde kısıtlayana döner: (b) adımında (`ida_emn_daralt`: çağrıdaki örneklerin kısıtlayan içeriği reddedilen çağrıda da uygulanır, bayatlık, oturum sonu) ve (e) adımında (kabul edilen örnek; atış kontrolünün bayatlık denetimi). Gevşeme yalnız kabul edilen çağrının (e) adımındadır.

| Dönemin başladığı yer | Eksenleri bırakan |
|---|---|
| (b), her çağrı türü: step, tick, reddedilen çağrı (`BAD_INPUT`, `DUP_SEQ`, `OLD_SEQ`), `out = NULL` | Çağrı başı `ida_kon_manual_izle` (`cerceve.c`, (b) ve (b3)'ten sonra, `out == NULL` dönüşünden ve yapısal retten önce). Aynı satırlarda `ida_kon_acil_izle` mandalı kurar ve (durum tutarlıysa) `acil_sifirla` da bırakır |
| (e), komutlardan önce (kabul edilen emniyet örneği) | `olagan` içindeki `ida_kon_manual_izle` (örnekler ve görev adımından sonra, komutlardan önce) |
| (e), komutlardan sonra (`ida_fc_cagri` / `ida_fc_adim` içinde bayatlık) | Aynı çağrının ikinci `ida_kon_acil_izle` kancası (`acil_sifirla`); step OK ise `ida_kon_hesapla` da. Kanca durumu tutarsız bulursa (yalnız mandal kurulur, A4-K89) sonraki çağrının başındaki `ida_kon_manual_izle` bırakır: (e)'de başlayan dönem aynı çağrıda gevşeyemez (W5-K20 (1)) ve gevşeme hep çağrı başı kancasından sonradır |

Sonuç: kısıtlayan bir dönemin içinden geçip `manual_var = 1` kalan bir yol bulmadım. Dönem içinde gelen MANUAL zaten saklanmıyordu (`e9e1952`). Bozulma kanıtı: çağrı başı kancalarından önce `ustune_yazilacak_bozuk` `ida_kon_tutarli`'yı kaydeder; yeni yazmalar A4-K89 kanıtını silmez.

## 2. Zaman kaynağı ve duraklatma

- **Saat:** komut bağlamının `now_w`'si (`ida_komut_baglam_t.now_w` = çağrının kullanılan duvar saati, A4-K10: geri gitmez). Kalp atışı (`gcs_son_ns`) ve görev modülünün öteki arıza süreleri aynı saati kullanır. Ölçüm zamanı (`tf.t`) kullanılmadı.
- **Kartta** `now_w` kartın kendi saatidir (`firmware/app/cagirici.c`, `duvar(simdi_us)`): süre gerçek zamanda sayılır; sim duraklasa da kartın saati ilerler ve eksenler son komuttan 500 ms sonra bırakılır (kısıtlayan yön). **Kod okumasıdır; kartta denenmedi.**
- **Kartsız SIL'de** karşı taraf `now_w` olarak kabul edilen son zaman çerçevesinin sim zamanını verir (`sim/kopru/src/karsi.cpp`, `simdi()`). Süre **sim zamanında** sayılır. Duraklatılan SIL'de çekirdek çağrılmaz ve saat ilerlemez: duraklama süreden yemez. Ölçüm (deneme p1, tek koşu): tek `manual`, 0,3 s sim sonra duraklat, 3,5 s duvar bekle, sürdür → itkinin nötr dışı kaldığı toplam sim süresi yine 520 ms (6,410–6,930 s); yani sürdürülünce itki kalan ≈ 0,2 s sim boyunca sürdü, sonra kesildi.
- `now_w` geri giderse çekirdek eski değeri kullanır (A4-K10): saat yetişene kadar süre ilerlemez (öteki arıza sürelerinde de böyledir).

## 3. Derleme

| Hedef | Sonuç |
|---|---|
| PC, `host-release` (görevdeki komut; bağımlılık kaynakları ağ kapalı olduğu için öteki çalışma ağacının derleme dizininden kopyalanıp `CPM_<ad>_SOURCE` ile verildi, CPM dosyasının SHA-256'sı depodaki sabitle aynı) | Değişiklikten önce tam derleme 592 adım, sonra artımlı 133 adım (çekirdek, çekirdek testlerinin derlenmesi, sim, köprü): 0 hata, 0 derleyici uyarısı. Bağlayıcının 18 "ignoring duplicate libraries" uyarısı önce de sonra da aynı |
| Kart, `fw-release` (`firmware/BENIOKU.md` ön ayarı; GNU Tools for STM32 14.3.1) | 241 adım, 0 hata, 0 uyarı. `ida_fw.elf` text 158 696 B, data 92 B, bss 168 608 B. Önceki imaj derlenmedi: boyut farkı **ölçülmedi**. **Kart yüklenmedi** |
| Windows / MSVC | **Doğrulanmadı** |

Çekirdek testleri derlendi ama **koşturulmadı** (K35). `ida_kon_manual_izle`'nin imzası değişti; depodaki hiçbir test bu işlevi çağırmıyor.

## 4. Elle deneme (SIL, gerçek `ida_sim`, A3 açık)

### 4.1 Yöntem

- **İkililer:** *önce* = `bb614e3` ağacından `build/host-release/sim/sunucu/ida_sim` (SHA-256 ilk 12: `ec8dcb94e27b`); *sonra* = bu işin ağacından aynı yol (`30559b6c471f`; son yorum düzeltmelerinden sonra yeniden derlenen ikiliyle bayt bayt aynı). İkisi de geçici dizine kopyalanıp oradan koşturuldu.
- **Düzenek:** `scenarios/gorev-havuz-3b.toml`'un geçici kopyası (`[gorev]` ve `[[olaylar]]` çıkarıldı, süre 1800 s; `--kok` geçici dizin, araç ve varlık dosyaları depodan kopyalandı). `ida_sim --a3-port 0 --a3-bekle --a3-surekli --sil-hiz 0.5 --csv`. Kart yok (süreç içi karşı taraf); 3B, tarayıcı, sonar yok.
- **Sürücü:** depoya girmeyen Node betiği; REST: `calistirma/baslat`, `yer_istasyonu/komut` ve `onay_jetonu` (`arm`, `set_mode_daraltici`, `manual`, `failsafe_reset`), `emniyet/degistir` ve `onay_jetonu` (yalnız `acil_durdurma`). Fiş, pim, `fc_*` ve atış izni isteği **gönderilmedi**.
- **Ölçü:** CSV'nin denetim adımı satırları (5 ms). "Çekirdek çıktısı" = `pwm_uret0…7`; nötr 1500 µs. Büyüklük Σ|µs − 1500| (sekiz itici). X = 0,5 için 670, X = 0,4 için 588. **İtki N cinsinden ölçülmedi** (WebSocket okunmadı); aynı komutlar için önceki denemenin verdiği değerler 32,03 N ve 25,9 N'dir (`docs/olcumler/W5-gorev-yukleme-deneme.md`). Zamanlar sim saniyesidir; komutun kartta işlendiği an `yer_istasyonu_yaniti` olayının zamanından ve CSV'deki ilk değişen satırdan okundu.
- **Makine:** Apple M3 Pro, macOS 27.2.1. Boş değildi: başka oturumların üç `ida_sim` süreci koşuyordu (yük ortalaması ≈ 1,4–3,3). SIL'de çekirdeğin saati sim zamanıdır; yük sim zamanındaki sonuçları değiştirmez, yalnız isteklerin düştüğü sim anını kaydırır.
- Deneme sonunda kendi başlattığım bütün `ida_sim` süreçleri SIGINT ile kapandı (çıkış kodu 5; `ps` ile denetlendi).

### 4.2 Sonuç tablosu (önce / sonra)

| # | Deneme | Beklenen | önce (`ec8dcb…`) | sonra (`30559b…`) | Sonuç |
|---|---|---|---|---|---|
| a1 | Silahlı, MANUAL; 20 Hz `manual` X = 0,5 (2 s); akış kesilir; acil **bas**, 0,2 s sonra **bırak** (kısa darbe: K1'i K3'ten ayırır); yeni `manual` yok | Bırakınca itki 0 kalır | Acil satırı 8,410 s'de, aynı satırda çıktı nötr. Bırakma 8,615; **8,630'da (+15 ms) çıktı yeniden nötr dışı**, 9,120'de 670; sıfır eksen komutuna kadar (13,73 s) 670 | Acil 8,410, bırakma 8,610; son `manual` 8,315'te işlenmişti (K3 süresi 8,815'te dolardı). **8,410–11,700 arası 659 satırın hepsi nötr.** Yeni akış 11,70: ilk nötr dışı 11,715, tam değer 11,740 | Geçti (K1) |
| a2 | Görevdeki dizi: akış (2 s); acil bas; akış 1 s daha sürer, kesilir; 2 s sonra bırak; 3 s yeni `manual` yok; sonra yeni akış | Bırakınca 0; yeni `manual` ile itki | Acil 8,410–11,510 boyunca nötr (620 satır). **Bırakmadan 15 ms sonra (11,525) çıktı nötr dışı**, 12,015'te 670, 16,63'e kadar | **8,410–14,600 arası 1 239 satırın hepsi nötr**; yeni akışla 14,615'te nötr dışı, 14,640'ta 670 | Geçti (K1) |
| a3 | Ek: akış acil boyunca **ve bırakıldıktan sonra da** sürer (tutulan çubuk) | — (bilgi) | Bırakma 10,015; 10,030'da nötr dışı; akış bitince de sürüyor (süreç sonuna dek) | Bırakma 10,010; **akışın bırakmadan sonraki ilk komutuyla 10,115'te nötr dışı**, 10,515'te 670; son komuttan sonra 12,610'da düşmeye başlıyor, 12,635'te nötr | Bulgu (bkz. §6 md. 3) |
| b1 | Tek `manual` X = 0,4, yenileme yok (iki kez) | ≈ 500 ms'de sıfırlanır | İlk nötr dışı 6,410; 12,405'e (süreç sonu) kadar 588: **6,0 s kesintisiz** | İlk nötr dışı satır → ilk düşen satır: 6,415 → 6,915 ve 9,410 → 9,910: **500 ms**; ilk nötr satır +520 ms (düşüş 4 satır = 20 ms, itki değişim hızı sınırı). c1'deki X = 0,5 komutunda 9,410 → 9,910 (500 ms), nötr +525 ms. İlk deneme koşusunda 6,410 → 6,910. **Dört ölçümün dördü 500 ms** (çözünürlük 5 ms) | Geçti (K3) |
| b2 | 20 Hz sürekli `manual` X = 0,4, 6 s (118 komut) | Kesintisiz | 6,5–12,8 arası 1 261 satırın hepsi 588; akıştan sonra da sürüyor | 6,5–12,8 arası **1 261 satırın hepsi 588, tek bir vektör; nötr satır 0**. Son komut 12,315; 12,810'da düşüş, 12,830'da nötr | Geçti |
| b3 | STABILIZE'da tek `manual` N = 0,5 (yön hızı); sonra DEPTH_HOLD'da aynısı | 500 ms sonra kipin kendi tutması | STABILIZE: yön 8,5'ten 12,3'e kesintisiz dönüyor (0 → 1,10 rad). DEPTH_HOLD: 14,6–18,4 kesintisiz (1,12 → 2,22 rad) | STABILIZE: yön hızı > 0,14 rad/s olan aralık 8,505–9,005 (**0,50 s**); yön 9,14 s'de 0,143 rad'da tepe yaptı ve dönüş sürmedi (12,3 s'de 0,115 rad; yavaş geri kayma kipin eksensiz davranışıdır, ayrıştırılmadı). DEPTH_HOLD: 14,605–15,085 (0,48 s); yön 0,244'e çıkıp tutulan yöne (0,116) döndü | Geçti (K3; hız türevinden okuma, ±50 ms) |
| p1 | Tek `manual`, 0,3 s sonra duraklat, 3,5 s duvar, sürdür | — (bilgi) | denenmedi | Nötr dışı toplam sim süresi 520 ms (6,410–6,930): duraklama süreden yemedi | Bilgi (§2) |
| c1 | Silahsız, kip MANUAL: `manual` X = 0,5; 20 ms sonra `arm`; yeni `manual` yok | İtki 0 | 6,0–9,4 arası 681 satırın hepsi nötr (`e9e1952` sonrası) | Aynı: 681 satırın hepsi nötr; 9,41'deki yeni `manual` 500 ms itki verdi | Geçti (iki ikilide de) |
| c2 | Silahlı, akış (2 s) + son `manual` 8,42; 25 ms sonra `arm` (zaten silahlı: etkisiz kabul) | Saklı eksen bırakılır | `arm` ACCEPTED; çıktı 670 kalıyor (süreç sonuna dek 3 s) | `arm` ACCEPTED (8,445); **8,440 satırında düşüş, 8,465'te nötr** (K3 süresi 8,92'de dolardı) | Geçti (kural 3) |
| c3 | c2'nin `failsafe_reset`'li eşi (mandal yok: etkisiz kabul) | Saklı eksen bırakılır | ACCEPTED; çıktı 670 kalıyor | ACCEPTED (8,44); **8,435'te düşüş, 8,460'ta nötr** | Geçti (kural 3) |
| d | Gerileme: `scenarios/z1.toml` ve `scenarios/gorev-acik-su-sil.toml`, `--sil-hiz 0 --csv` (MANUAL komutu yok) | CSV bayt bayt aynı | z1: 18 001 satır, SHA-256 `9564852809044dd6…`; açık su: 120 001 satır, `990761c895e07382…` (önce ikilisinin iki koşusu kendi arasında da aynı) | `cmp`: **ikisi de bayt bayt aynı** | Geçti |

Bütün denemelerde, iki ikilide de: `estop = 1` satırlarında nötr dışı `pwm_uret`/`pwm_fiz` satırı 0; `armed = 0` satırlarında nötr dışı `pwm_uret` satırı 0; kart hiçbir komutu reddetmedi; sürücüde hata yok.

## 5. Makul okumalar (K20; mimarın toplu onayına)

1. **Kural 3'ün kapsamı.** Görev "başarılı ARM ve FAILSAFE_RESET geçişleri" diyor; uygulanan "sahibinin ACCEPTED yanıtladığı her ARM ve FAILSAFE_RESET". Fark: zaten silahlıyken gelen ARM ve temizlenecek mandal yokken gelen FAILSAFE_RESET (ikisi de A4 §3.17'de etkisiz kabul) de eksenleri bırakır. Gerekçe: daha kısıtlayan; dağıtıcıda geçiş öncesi silah/mandal durumunu okumayı gerektirmez. Yan etki: sürüş sırasında gönderilen gereksiz ARM itkide en çok bir komut aralığı (20 Hz'de 50 ms) kesinti yapar. `DUPLICATE` ve ret eksenlere dokunmaz.
2. **Sürenin ölçütü.** `now − kabul ≥ 500 ms` (arıza sürelerindeki `sure_doldu` ile aynı ölçüt); "yenileme" yalnız saklama koşullarını karşılayıp saklanan komuttur (biçimce geçerli ama saklanmayan komut süreyi uzatmaz).
3. **Kural 1'in ikinci yeri.** Görev yalnız `ida_kon_manual_izle`'yi anıyor; ayrıca `acil_sifirla`'ya ve `ida_kon_manual_istek`'e de yazdım ki (e)'de komutlardan sonra başlayan dönem aynı çağrıda bıraksın ve mandalla tek yerde bağlansın. İkisi de yalnız daraltır.
4. **Rapor ve TASARIM'da adlandırma.** İş için görev belgesi olmadığından kural adı olarak "W5-cekirdek-manual-emniyet" kullandım; yeni W5-K numarası vermedim (numarayı mimar verir).

## 6. Kapsamadıkları, bilinen sınırlar, doğrulanmayanlar

1. **AB-276'nın öteki yarısı kapsam dışı ve değişmedi:** acil durdurma bırakılınca MANUAL **dışı** kiplerde (STABILIZE/DEPTH_HOLD'un kendi tutması, GUIDED, AUTO) itki yeniden silahlandırma istemeden döner. Kullanıcı kararı bekliyor; dokunulmadı.
2. **A4-K49'un küçük sürüm eki yazılmadı** (sözleşmeler dokunulmaz listesinde); mimar işler. A4 şu an saklı eksenlerin acil durdurmada, 500 ms'de ve ARM/FAILSAFE_RESET'te bırakıldığını söylemiyor.
3. **Akışı süren panel (a3):** K1'den sonra da, operatör çubuğu tutarken panel 20 Hz göndermeyi sürdürürse acil durdurma bırakıldıktan sonraki ilk `manual` yeniden saklanır ve itki kalkış rampasıyla döner (denemede bırakmadan 105 ms sonra; sürücümün akış aralığı ≈ 100 ms'ydi). Çekirdek "yeni komut"u operatörün yeni iradesinden ayıramaz. Panelin acil durdurmada akışı kesmesi `web/` işidir (kapsam dışı); karar AB-276 ile birlikte verilebilir.
4. **Kalkış rampası gözlemi (değişmedi):** `KON_ACIL_RAMPA` bırakmadan sonraki ilk kısıtsız adımdan başlayarak zamanla ilerler. Bırakmadan 500 ms'den uzun süre sonra gelen yeni `manual` rampasız, yalnız itki değişim hızı sınırıyla açılır (a1/a2 "sonra": 25 ms'de tam değer). Önceki ikilide eksen bırakma anında geri geldiği için rampa görünüyordu. Tasarımın var olan davranışıdır; bu işle değişmedi.
5. **K6 (önceki deneme raporu) sürüyor:** saklanmayan ya da hemen bırakılan `manual` için ack yine `ACCEPTED / NONE`'dır (A4 §3.17 korunuyor).
6. **Koşturularak doğrulanmayan yollar:** reddedilen çağrı, `out = NULL`, tick ve `IMU_REJECTED` çağrılarında K1 ve K3 (§1.1 kod okumasıdır; SIL'de A3'ten bu çağrı türleri zorlanamadı); (e)'de bayatlıkla başlayan acil dönemi; bozuk kabul anı (negatif, gelecekte); `now_w` geri gitmesi; HOLD/GCS_1 ile birlikte; mandal temizleyen gerçek FAILSAFE_RESET (denemede mandal yoktu, etkisiz kabul yolu denendi); silahsızdan silahlıya geçiren ARM'ın saklı eksenle birlikte (bu durumda saklı eksen zaten olamaz; c1 yalnız "itki yok"u gösterdi).
7. **Kart (HIL): denenmedi, kart yüklenmedi.** Kartın saatinde 500 ms'nin davranışı, HIL'de duraklatma ve A1 gecikmesi altındaki davranış ölçülmedi. Bağlantı emülatörü profillerinde (L1/L2: 60 ms gecikme, kayıp) 20 Hz akışın 500 ms'yi aşan boşluk bırakıp bırakmadığı **ölçülmedi**; %15 Bernoulli kaybında art arda 10 komutun düşme olasılığı ihmal edilebilir (0,15¹⁰), ama gecikme ve kayıp birlikte denenmedi.
8. **500 ms tahmindir**; panelin gerçek gönderim hızı (tarayıcı sekmesi arka plandayken zamanlayıcı kısılması dahil) ölçülmedi. Arka plandaki sekmede zamanlayıcılar ≥ 1 s'ye kısılırsa itki kesilir (kısıtlayan yön).
9. **Kart imajının boyut ve süre farkı ölçülmedi.** Windows derlemesi doğrulanmadı.
10. **Elle denemenin sınırı:** her satır tek koşu; itki N cinsinden değil PWM'den okundu; A6 kaydı ve WebSocket kanalları okunmadı.

## 7. Bağımsız kabul testi için notlar (testi yazan, kodu yazandan bağımsızdır)

Sınanması gereken davranışlar (yöntemi testi yazan seçer): (1) acil durdurmanın görüldüğü çağrıda `manual_var` düşer ve gevşemeden sonra yeni MANUAL olmadan operatör isteği üretilmez — step, tick, `IMU_REJECTED`, reddedilen çağrı ve `out = NULL` başlangıçlarının her biri için, basılı ve bayat acil için ayrı ayrı; (2) süre: 499 ms'de geçerli, 500 ms'de bırakılmış; yenilenen komut süreyi baştan başlatır; saklanmayan komut başlatmaz; üç kip; (3) kabul edilen ARM ve FAILSAFE_RESET (etkili ve etkisiz) bırakır, `DUPLICATE`/ret bırakmaz, aynı çağrıda ARM'dan **sonra** gelen MANUAL saklanır; (4) bozuk kabul anı: negatifse eksen bırakılır ve bütünlük hatası verilir, gelecekteyse yalnız bırakılır (bütünlük denetimi geleceği göremez: kontrol modülü çağrının saatini tutmaz); (5) MANUAL komutu içermeyen koşuların çıktısı değişmez.

## 8. Sol dar denetimi sonrası (2026-12-01; mimar kararı: kural 3 yalnız gerçek geçişte)

**Bulgu (Sol'un dar denetimi; mimarın aktardığı):** silahlı STABILIZE'da `[MANUAL(0,…,0), ARM]` dizisinde etkisiz kabul edilen ARM saklı sıfır hız isteğini bırakıyor, kip aynı adımda açı tutmaya dönüp düzeltici itki üretiyordu; önceki sürümde çıktı nötr kalıyordu. §5 md. 1'deki okumam ("kabul edilen her komut") bu yüzden reddedildi.

**Değişiklik** (`core/src/cerceve/komut.c`, `ida_kom_isle`): dağıtıcı komuttan önce `c->emn.armed`, `c->gor.mandal` ve arıza düzeyini okur; `ida_kon_manual_birak` yalnız şu iki durumda çağrılır: kabul edilen ARM silahlılığı bu komutla 0 → 1 yaptıysa; kabul edilen FAILSAFE_RESET mandallı arıza kümesini ya da arıza düzeyini bu komutla değiştirdiyse. Etkisiz kabuller, `DUPLICATE` ve ret eksenlere dokunmaz. K1 (acil durdurma) ve K3 (500 ms) aynen kaldı. `kontrol.h` yorumları ve `core/TASARIM.md` §14 kural 3 güncellendi. Dağıtıcı silah ve arıza durumunu yalnız okur; `core/src/emniyet/*`, `core/src/atis/*` ve görev komut işleyicileri yine değişmedi.

Not: silahsızdan silahlıya geçiren ARM anında saklı eksen zaten olamaz (silahsızken saklanmaz ve `ida_kon_manual_izle` bırakır); kuralın ARM kolu artık yalnız savunmadır. FAILSAFE_RESET kolu, HOLD altı düzeyde mandalı olan bir arıza temizlenirken saklı ekseni bırakır.

**Derleme** (taban artık `a13f95f`; bu ağaçta önceki commit `52b31cc` birleşmiş durumda): PC `host-release` artımlı 133 adım (çekirdeğe bağlı bütün hedefler), 0 hata, 0 derleyici uyarısı; kart `fw-release` artımlı 87 adım, 0 hata, 0 uyarı, `ida_fw.elf` text 158 800 B (ilk turda 158 696 B; fark araya giren başka commit'lerin kart değişikliklerini de içerir, bu işe ayrıştırılmadı). Kart yüklenmedi. Testler koşturulmadı (K35).

**Elle deneme (bir kez; SIL, aynı düzenek ve sürücü, `--sil-hiz 0.5`; ikili SHA-256 ilk 12: `da4f3020505a`):**

| # | Deneme | Beklenen | Gözlenen | Sonuç |
|---|---|---|---|---|
| a1 | Akış kesilir; acil 0,2 s bas-bırak; yeni `manual` yok | Bırakınca itki dönmez | Acil 8,410, bırakma 8,615; 8,42–11,69 arası **655 satırın hepsi nötr**; yeni akışla 11,715'te nötr dışı, 11,740'ta 670 | Geçti (K1 değişmedi) |
| c2 | Silahlı, akış + son `manual` (8,42); 20 ms sonra `arm` (etkisiz kabul) | **İtki sürer**; yalnız K3 keser | `arm` ACCEPTED (8,44); 8,40–8,90 arası **101 satırın hepsi 670** (kesinti yok); 8,915'te düşüş (son `manual`'ın ilk etkilediği satır 8,415 + 500 ms), 8,940'ta nötr | Geçti |
| c3 | c2'nin `failsafe_reset`'li eşi (mandal yok: etkisiz kabul) | **İtki sürer**; yalnız K3 keser | ACCEPTED (8,44); 8,40–8,90 arası 101 satırın hepsi 670; 8,915'te düşüş, 8,940'ta nötr | Geçti |
| d | `scenarios/z1.toml` ve `scenarios/gorev-acik-su-sil.toml`, `--sil-hiz 0 --csv` | Bayt bayt aynı | z1: `a13f95f` ikilisinin çıktısıyla `cmp` **aynı** (18 001 satır; ilk turdaki `bb614e3` çıktısıyla da aynı). Açık su: ilk turdaki çıktıyla `cmp` **aynı** (120 001 satır; `a13f95f` ikilisi ilk turun "sonra" ikilisiyle bayt bayt aynıdır, SHA-256 `30559b6c471f…`) | Geçti |

Üç denemede de `estop = 1` ve `armed = 0` satırlarında nötr dışı çıktı 0; kart hiçbir komutu reddetmedi.

**Bu turda doğrulanmayanlar:** Sol'un bulduğu dizinin kendisi (silahlı STABILIZE'da aynı çağrıda `[MANUAL(0,…,0), ARM]`) A3'ten yeniden üretilmedi; c2 aynı kod yolunu MANUAL kipinde ve ardışık çağrılarda gösterir. Gerçek geçiş kolları (0 → 1 silahlanma; mandal temizleyen FAILSAFE_RESET) saklı eksenle birlikte koşturulmadı: ilki erişilemez, ikincisi için mandallı ama HOLD altı bir arıza kurmak gerekir (denenmedi). §6'daki öteki maddeler geçerlidir; §7 (3) şöyle okunmalı: gerçek geçiş yapan ARM/FAILSAFE_RESET bırakır, **etkisiz kabul, `DUPLICATE` ve ret bırakmaz**.

