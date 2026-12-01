# W5 CI test düzeltmesi: çekirdek grubu (`cekirdek.*`)

Tarih: 2026-12-01. Yazan: `ida-hafif-uygulayici` (Sonnet; ürün kodunun yazarı değil, K20 bağımsızlık koşulu sağlanıyor). Taban: `83586a9` (ana dalın ucu; önceki ayrıştırma düzeltmeleri `16e3f69` ile geri alınmıştı). Kaynak sorun: polite10/ida#62 Windows CI, uç `c28c998`, 814 testin 16'sı düştü; bu belge yalnız `cekirdek.*` grubunu kapsar (`butunleme.*`, `sim.*`, `firmware.*` başka agent'larda).

## Özet

- CI'da düşen üç çekirdek testi (`param_hiz`, `komut`, `gorev_yurut`) da **bayat beklentiydi**; üçü de belgelenmiş kararlara göre güncellendi. Eski beklentilerle üçünün de yerelde aynı satırlarda düştüğü yeniden gösterildi (aşağıda), güncel beklentilerle geçiyor.
- Güncel uçta (`83586a9`) başka düşen `cekirdek.*` testi yok: 37 testin 37'si geçiyor (macOS `host-release`). `52b31cc` ve `ac4ba0b` `c28c998`'in atalarıdır (`git merge-base --is-ancestor`), yani CI'daki üç düşüş bu iki commit'i de içeren uçta görüldü; ek çekirdek düşüşü oluşturmuyorlar.
- Gerçek gerileme şüphesi **yok** bu grupta. Yalnız belge tutarsızlığı notları var (aşağıda).
- W5-K79…K81'in testi olmayan kuralları için bağımsız kabul testi eklendi (`cekirdek.birim.kontrol_manual`, 8 test). Dört ürün mutasyonuyla testin kuralı tuttuğu doğrulandı. Windows'ta ve CI'da koşmadı.

Commit'ler (dal `worktree-agent-aed6917017ab44fbf`): `ddfe603` (üç testin beklentileri), `d79c72f` (kabul testi).

## Test başına

| Test | Düşen doğrulama | Sınıf | Dayanılan karar / belge | Yapılan |
|---|---|---|---|---|
| `cekirdek.birim.param_hiz` | `core/test/test_param_hiz.c:402` (`test_sema_ozeti_altin_deger`): altın şema özeti, metin boyu, blok boyu | (a) bayat beklenti | Parametre tablosunu değiştiren tek commit `8c03769` (W5-cekirdek-sol madde 5, MANUAL, A4-K49): `core/src/kontrol/kontrol_param.def` 0x0560–0x0569, on `F32` parametre (`MAN_TAU_*`, `MAN_OMEGA_*`, `MAN_W_MAX`); 209 → 219 parametre. Bu commit testin altın değerlerine dokunmadı (testler K35 ile duruyordu). `docs/gorevler/inceleme/W5-cekirdek-sol-rapor.md` yeni parametreleri belgeliyor. Sonraki MANUAL commit'leri (`e9e1952`, `52b31cc`, `ac4ba0b`) parametre eklemedi (500 ms derleme zamanı sabiti, `kontrol.h`) | `ALTIN_OZET` `0xB8BE4410EC316B66` → `0xF24875938272D9BB`, `ALTIN_METIN` 3 260 → 3 436, `ALTIN_BLOK` 1 696 → 1 776; yorum yeni değerlerin kaynağını ve `8c03769`'u anıyor. Değerler çekirdek koduna bakılmadan hesaplandı (aşağıda) |
| `cekirdek.birim.komut` | `core/test/test_komut.c:74` (`test_317_yer_tutucu_satirlari`, `desteksiz_bekle(4u)`: MANUAL için `UNSUPPORTED` bekleniyordu; gözlenen `REJECTED`) | (a) bayat beklenti | A4 §3.17 tablosu (`docs/sozlesmeler/A4-port.md`, "`MANUAL`" satırı) ve A4-K49: kip `MANUAL`, `STABILIZE`, `DEPTH_HOLD` dışındaysa `BAD_MODE`; eksen sonlu ve [−1, 1] içindeyse `OUT_OF_RANGE` yok. `8c03769` (W5-cekirdek-sol madde 5) MANUAL'ı kontrol modülüne bağladı; testin başlangıç kipi (`DISARMED`/`INIT`) bu kümede değil | Beklenti `UNSUPPORTED` → `REJECTED` / `BAD_MODE` (aynı çağrıdaki `SET_MODE` satırı da `BAD_MODE`); test eksen saklama ya da bırakmaya dokunmuyor |
| `cekirdek.birim.gorev_yurut` | 4 doğrulama: `:169` `test_surface_bitis_ve_zaman_asimi`, `:349` `test_wait_gnss`, `:534` `test_olu_hesap_yol_siniri` (SURFACE/WAIT_GNSS/ölü hesap bekleme hedefi `HD_YUZEY` bekleniyordu), `:43` `test_scan_yurutulmez` (başlangıçta iptal bekleniyordu) | (a) bayat beklenti (dört doğrulama) | **W5-K76** (`docs/gorevler/W5-ortak.md`; `a06fb0e`) ve `core/TASARIM.md` §görev tablosu satır 541 ve 546: SURFACE ve WAIT_GNSS "etkin derinlik kontrolüyle 0 m'ye" çıkar (hedef: `HD_DERINLIK`, `hedef_d = 0`); SURFACE `d ≤ YUZEY_D` ve `d ≤ KES_YUZEY_D − min(0,05 m, KES_YUZEY_D / 2)` iken tamamlanır, varsayılanlarla (`KES_YUZEY_D` 0,2 m, `kestirim_param.def:102`) 0,15 m. `SCAN_LINES` ve `SCAN_POINT`: `8c03769`, `docs/gorevler/W5-cekirdek-sol.md` madde 4 ve `core/TASARIM.md` satır 629–630 (yürütülür) | Hedef denetimleri `HD_DERINLIK` + `hedef_d == 0`; SURFACE bitişi 0,25 m'de bitmiyor, 0,14 m'de bitiyor (eşik 0,15 m'nin iki yanı); tarama testi (`test_scan_yurutulur` olarak yeniden adlandırıldı) öğe başlayınca görev `RUNNING`, öğe 0, arıza eylemi yok, iptal mandalı yok denetliyor. Tarama davranışının ayrıntısı bu dosyada denetlenmiyor (eskiden de denetlenmiyordu) |

Bütün güncellemeler yalnız beklenen değerin ya da ona bağlı doğrulamanın değişmesidir: test silinmedi, atlanmadı; hiçbir eşik gevşetilmedi (SURFACE bitişinde ek bir "bitmiyor" doğrulaması eklendi). Beklenen değerler kodun çıktısından değil karar metninden çıkarıldı; `param_hiz` değerleri çekirdekten bağımsız betikle hesaplandı.

### Bağımsız şema özeti hesabı

`.def` dosyaları `param_listesi.inc`'in `#include` sırasıyla ayrıştırıldı (yorumlar atıldı), her satır `kimlik\tad\ttip\n` (kimlik onluk, tip `I32`=1, `U32`=2, `F32`=3; bu sabitler `core/include/ida/port.h:385-387`), SHA-256'nın ilk 8 baytı küçük uçlu okundu. Betik çekirdek kodunu çağırmaz.

| Sürüm | Parametre | Metin boyu | Özet |
|---|---|---|---|
| `8c03769~1` (MANUAL öncesi) | 209 | 3 260 | `0xB8BE4410EC316B66` (eski altın değerle birebir; yöntem doğrulanıyor) |
| güncel uç | 219 | 3 436 | `0xF24875938272D9BB` (Sol'un `W5-cekirdek-yuzey-rapor.md`'deki hesabıyla ve yeni sabitle aynı) |

Blok boyu: 8 bayt × parametre + 24 bayt sabit (209 → 1 696; 219 → 1 776), değişim 10 parametrenin payıyla tutarlı.

### Eski beklentilerle kırmızı kanıt

Eski (önceki) beklentilerle `83586a9` ucunda üç test yerelde de düştü, CI'daki satırlarla aynı: `test_komut.c:74`, `test_param_hiz.c:402`, `gorev/test_gorev_yurut.c:43, :169, :349, :534` (4 doğrulama; `ctest`'in tek test saydığı `gorev_yurut` içinde dört test işlevi). Güncel beklentilerle geçiyor.

## Gerçek gerileme şüpheleri

Bu grupta yok: hiçbir düşen doğrulama karar ya da sözleşmeyle çelişen ürün davranışına işaret etmiyor.

Belge tutarsızlığı notları (ürün kodu değil; bu işin dokunamayacağı dosyalar):

1. `core/TASARIM.md:544` (`SCAN_LINES`/`SCAN_POINT` satırı: "başlangıcında iptal (bu dilimde yürütülmez)") ve `:562` madde (1) ("yürütmede görev iptal edilir") `8c03769`'dan sonra bayat; aynı dosyanın `:629–630` satırları taramanın yürütüldüğünü anlatıyor. Test, güncel davranışa (yürütülür) göre güncellendi; tasarım belgesinin eski iki satırı mimarın düzeltmesini bekliyor.
2. `8c03769` commit başlığı ve ilk geri alınan düzeltmedeki yorumlar tarama ve MANUAL için "W5-K71" diyor; `docs/gorevler/W5-ortak.md` W5-K71'i acil durdurma penceresi kuralı olarak tanımlıyor. Tarama `docs/gorevler/W5-cekirdek-sol.md` madde 4, MANUAL madde 5'tir. Test yorumları doğru numaralara çevrildi (`test_komut.c`, `test_param_hiz.c`, `test_gorev_yurut.c`).
3. Ayrıntı olarak: MANUAL eksenleri bırakıldıktan sonra çıktı `-0.0f` (işaret biti kurulu sıfır) olabiliyor. W5-K26/K71 acil durdurma penceresi için "bit deseni tam `0x00000000`" der ve bu pencerede sağlanıyor (acil testleri ve yeni testler denetliyor); MANUAL'in süre dolumu ya da bırakılması için böyle bir koşul yok ve `-0,0` kapsam dışı. Bilgi olarak yazıldı; bulgu değil.

## Güncel uçta öteki düşenler

`ctest --test-dir build/host-release -R '^cekirdek'`: 37 testin 37'si geçti (kabul testi eklenmeden önce, üç beklenti düzeltmesiyle). `52b31cc` (acil durdurmada ve 500 ms'de bırakma) ve `ac4ba0b` (ARM/FAILSAFE_RESET'te yalnız gerçek geçişte bırakma) mevcut hiçbir çekirdek testini bozmuyor; ikisi de CI'ın koştuğu `c28c998`'in atası olduğu için CI'daki çekirdek düşüşleri (yalnız üç test) zaten bunları içeriyordu. Bu iki commit'in kendi davranışını sınayan test, aşağıdaki kabul testi gelene kadar yoktu.

## Kabul testi: W5-K79, K80, K81 (`core/test/kontrol/test_manual.c`, `cekirdek.birim.kontrol_manual`)

Sınıf: emniyet zinciri (acil durdurma, MANUAL eksenlerinin bırakılması); K20 gereği bağımsız kabul testi. Testi yazan ürün kodunu yazan değildir. Beklentiler `docs/gorevler/inceleme/W5-cekirdek-manual-emniyet-rapor.md` §7 ve §8 ile `docs/gorevler/W5-ortak.md` K72, K76, K79–K81 metinlerinden alındı; kod yalnız çağrı arayüzünü (komut yapısı, çekirdek düzeneği) öğrenmek için okundu. Düzenek `core/test/kontrol/test_acil.c` (Ç) bölümünün çekirdek düzeneğiyle aynıdır (gerçek `ida_core_step`, 1 m derinlikte durgun araç, 5 ms adım, 10 Hz emniyet örneği).

| Test | Karar | Sınanan davranış |
|---|---|---|
| `test_k79_kosullar_tutarken_eksen_uygulanir` | K79 | Pozitif denetim: silahlı, acil yok, arıza yok, MANUAL: eksen itki üretiyor (testin geri kalanının boş olmadığını gösterir) |
| `test_k79_acil_altinda_gelen_manual_saklanmaz` | K79 | Etkin acil altında gelen MANUAL, acil bırakılıp 500 ms dolmadan gözlenen adımlarda hiç itki üretmiyor ve çıktı MANUAL hiç gelmemiş koşuyla bit bit aynı |
| `test_k79_hold_ustu_ariza_ve_gcs_kaybinda_manual_saklanmaz` | K79 (arıza < HOLD), K72/K76 (GCS_1) | HEARTBEAT 3,5 s kesilince arıza düzeyi ≥ HOLD; bu durumda gelen MANUAL'ın çıktısı, MANUAL hiç gelmemiş koşuyla bit bit aynı (600 ms boyunca) |
| `test_k80_acil_saklilari_birakir_ve_yeni_manual_gerekir` | K80 | 10 Hz yenilenen saklı eksen itkili; kısa acil (≈ 55 ms) basılıp bırakılıyor; acil çağrısında ve sürerken çıktı bit deseni 0; bırakılınca son MANUAL'dan 480 ms'ye dek (500 ms dolmadan) eksen geri gelmiyor; yeni MANUAL itkiyi yeniden getiriyor |
| `test_k80_500ms_gecerli_500ms_birakilmis` | K80 | Kabul anından 490 ve 495 ms sonra eksen geçerli (çıktı kararlı); 500 ms'lik çağrıda çıktı azalmaya başlıyor; çıktı ≤ 200 ms içinde sıfıra iniyor ve yeni MANUAL gelmedikçe sıfır kalıyor |
| `test_k80_yenilenen_komut_sureyi_bastan_baslatir` | K80 | İkinci MANUAL (kabulden 400 ms sonra) süreyi baştan başlatıyor: ilk komuttan 500 ms'yi aşınca eksen hâlâ geçerli, ikinci komuttan 500 ms'de bırakılıyor |
| `test_k81_etkisiz_arm_birakmaz` | K81 | Zaten silahlıyken kabul edilen (etkisiz) ARM çağrısında ve sonrasında eksen sürüyor (yalnız süre keser); 500 ms'de bırakılıyor |
| `test_k81_etkisiz_failsafe_reset_birakmaz` | K81 | Temizlenecek mandal yokken FAILSAFE_RESET için aynı |

500 ms için ölçüt "499 ms geçerli, 500 ms bırakılmış" (§7 (2)); çıktı itki değişim hızıyla sınırlı olduğundan (ürün tasarımı) bırakma "500 ms'lik çağrıda çıktının azalmaya başlaması" ve ardından sıfıra inmesi olarak sınanıyor (azalma eşiği %0,5; yerelde bırakma adımı başına %4,8 düşüyor). 500 ms **tahmindir** (ölçülmedi, W5-K80).

### Mutasyonla duyarlılık denetimi

Ürün kodu geçici olarak bozuldu, test çalıştırıldı, ürün kodu `git checkout` ile geri alındı (bu işte ürün dosyası değişmedi: `git status` yalnız test dosyalarını gösteriyor):

| Mutasyon | Ürün değişikliği | Düşen test |
|---|---|---|
| M1 | acil kısıtı katmanları kapatıldı (`ida_kon_manual_izle`, `acil_sifirla`, `ida_kon_komut` saklama koşulu, `ida_kon_manual_istek`) | `k79_acil_altinda_gelen_manual_saklanmaz`, `k80_acil_saklilari_birakir_ve_yeni_manual_gerekir` |
| M2 | süre 500 ms → 5 000 ms | `k80_500ms_gecerli_500ms_birakilmis`, `k80_yenilenen_komut_sureyi_bastan_baslatir`, her iki `k81_*` (bırakma testi ortak) |
| M3 | etkisiz ARM ve FAILSAFE_RESET'in de bırakması (`komut.c`) | her iki `k81_*` |
| M4 | arıza ≥ HOLD ve GCS_1 kapıları kapatıldı (üç katman) | `k79_hold_ustu_ariza_ve_gcs_kaybinda_manual_saklanmaz` |

Bırakma kuralı birden çok katmanda (savunma derinliği) uygulandığından acil kısıtı ve HOLD/GCS mutasyonu (M1, M4) yalnız bütün katmanlar birlikte kapatılınca görünür; tek katmanı kapatmak testi düşürmez (kural hâlâ sağlanıyor).

## Kapsanmayanlar ve doğrulanmayanlar

- **Windows/MSVC ve CI:** hiçbir şey Windows'ta ya da CI'da koşmadı; yeni test dosyası MSVC `/W4 /WX /analyze` altında denenmedi. Yerelde Apple Clang `-Werror` ile 0 uyarı (`host-release`).
- **ASan:** yerel `host-asan` derlemesi (Apple Clang, `-fsanitize`) bu makinede çalışmadı: en basit çekirdek testi (`cekirdek.birim.iskelet`) dahil bütün ASan ikilileri çıktı vermeden 300 s zaman aşımına düştü (çalışma zamanı başlangıçta takılıyor; ürün ya da test kodundan bağımsız görünüyor, nedeni araştırılmadı); işlemler sonlandırıldı. Yeni test dosyasının ASan altındaki davranışı doğrulanmadı. CI'daki ASan işi bu testi ilk kez koşacak.
- **Kabul testinde kapsanmayan:** gerçek geçiş yapan FAILSAFE_RESET (mandallı ama HOLD altı bir arıza gerekir) ve ARM (silahsızdan silahlıya geçişte saklı eksen zaten olamaz); STABILIZE ve DEPTH_HOLD kipleri (yalnız MANUAL kipi; süre dolunca bu kiplerin kendi tutması sürer, çıktı sıfıra inmez, ayrı bir ölçüt gerekir); reddedilen çağrı, `out = NULL`, tick ve `IMU_REJECTED` ile başlayan acil dönemleri; bozuk kabul anı (negatif ya da gelecek); `ida_core_step` dışındaki giriş yolları; kart (HIL) saati. Rapor §7'nin (1), (4) ve kısmen (3) maddeleri bu yüzden açık.
- **500 ms ve gözlem eşikleri:** 500 ms ölçülmemiş tahmindir; `ITKI_VAR` (0,05), 200 ms sıfıra inme sınırı ve %0,5 azalma eşiği gözlem tasarımıdır, karardan gelmez. Yerel değerler: kararlı çıktı ≈ 0,35 (normalize), 500 ms'de bırakma sonrası ≈ 0,33.
- **Platformlar arası kayan nokta:** karşılaştırmaların bir kısmı bit düzeyindedir (iki koşunun aynılığı); çekirdeğin belirlenimciliği (A4-K27) bunu güvence eder ama x86 Windows'ta denenmedi.
- Mutasyon denetimi tek makinede, her mutasyon bir kez koşuldu.
