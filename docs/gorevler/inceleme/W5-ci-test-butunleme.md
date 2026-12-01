# W5 CI testleri: bütünleme (`butunleme.*`) grubu

Tarih: 2026-12-01. Yazan: `ida-hafif-uygulayici` (Sonnet, K31 xhigh). Görev: Windows CI'da (polite10/ida#62, uç `c28c998`) düşen bütünleme testleri ve bugünkü uçta (`83586a9`) düşen öteki `butunleme.*` testleri. Kapsam yalnız `tests/butunleme/`; ürün kodu, sözleşmeler, senaryolar ve karar belgeleri değişmedi. Emniyet doğrulaması (acil durdurma bas/bırak, itki nötrlüğü, tam sınırda uygulama, bayat `run_id`'li kısıtlayanın uygulanması, kuyruk doluyken kısıtlayanın ayrı yuvadan girmesi) hiçbir testte düşmedi; **K21 sınıfı bulgu yok**, **gerçek gerileme yok**.

Koşu: yerel macOS (Apple Silicon), `host-release`, uç `83586a9` + bu değişiklikler. Windows CI bu değişikliklerle koşmadı.

## Test başına özet

| Test | Düşen doğrulama | Sınıf | Dayanılan karar | Yapılan |
|---|---|---|---|---|
| `butunleme.senaryo_gecersiz` | `kosul.buyukluk = gorev_ogesi yürütülemez` (`test_senaryo.cpp:202`) | a (bayat) | A5 §3.10 ve A5-K63 (`docs/sozlesmeler/A5-senaryo.md:334`: `gorev_ogesi` geçerli koşul büyüklüğü), W5-sim-gemini madde 7 (`docs/gorevler/W5-sim-gemini.md:34`) | Beklenen: senaryo tamam ve `senaryo_yurutulemez` değil. |
| `butunleme.a3_uctan_uca_web` | `GET /surum`: `a3_surumu === '1.0'` (`a3_uctan_uca.mjs:191`) | a (bayat) | A3 1.0.4 / W5-K73 (`docs/sozlesmeler/A3-web.md` sürüm geçmişi: tel sürümü `1.1`, A3-K14 küçük sürüm artışı) | Beklenen `'1.1'`. Yerelde `web/node_modules` kopyalanarak (gitignore'lu) koşuldu; geçti. |
| `butunleme.a2_3b_senaryo` | SIL hız alanı uyarı metni (`test_a2.cpp:566`) | a (bayat) | W5-sim-gemini madde 7 (`calistirma.sil_hiz_carpani`/`sil_azami_hiz` artık uygulanır; `--sil-hiz` önceliği W5-K38) | Bayraksız koşuda uyarı yok beklenir; `--sil-hiz 40` metni denetimi aynen. |
| `butunleme.a3_emniyet_yolu` | `genel kuyruk 256'da doldu`; panel (dolu kuyruk) ↔ senaryo A1 akışı, iki yön (`test_a3.cpp:436`) | a (bayat dolgu) | A3-K59 (genel kuyruk 256, kısıtlayan ayrı yuva) ve 853c2e1 (Ö-1: ağ geçidi `manual`'ı tek yuvalı üçlü tampona ezer; `sim/sunucu/src/a3_baglanti.cpp:247–267`) | Dolgu `manual` yerine etkin olmayan `fault_id`'yi kaldırma isteği (aşağıda). Doğrulamaların hiçbiri gevşetilmedi; hepsi geçiyor. |
| `butunleme.a3_durdur_dolu_depo` | `(b) halka doluyken durdur aynı sınırda (5 s) uygulandı` (`test_a3.cpp:1070`) | a (bayat dolgu) | Aynı (A3-K59, 853c2e1); W4-K28 sol-3 #1 | (a) hazırlıkta `param_get` dolgusu, (b) koşarken etkin olmayan arızayı kaldırma dolgusu. Hepsi geçiyor. |
| `butunleme.senaryo_geri_kurma` | `durum_rev yalnız arttı (1)` (`test_a3_senaryo.cpp:930`) | a (bayat) | A3-K77 "durum değişmez" ve AB-256 (`docs/mimari/acik-bulgular.md:415`); kod `fa6962f` (`sim/sunucu/src/senaryo_hizmeti.cpp:340`) | Beklenen `durum_rev` değişmez (`== once`). Aşağıda ayrıntı. |
| `butunleme.duraklat_hil_tel` (yalnız POSIX; Windows CI'da yok) | Zaman aşımı (120 s) | a (bayat dolgu) | Aynı (853c2e1) | Dolgu `param_get`; kapasite beklentisi `+2` (aşağıda). Geçiyor. |

## Ayrıntılar

### Dolgu komutu (`a3_emniyet_yolu`, `a3_durdur_dolu_depo`, `duraklat_hil_tel`)

Üç test genel kuyruğu ya da depoyu "karşılığı olmayan `manual`" ile dolduruyordu. Bugün `manual` (a) çekirdekte uygulanıyor (8c03769, e9e1952) ve (b) ağ geçidinde tek yuvalı üçlü tampona ezilerek giriyor, genel 256'lık halkayı ve depoyu doldurmuyor (853c2e1; `sim/sunucu/src/a3_baglanti.cpp:247–267`). Sonuçlar:

- `a3_emniyet_yolu`: 256 dolgunun hepsi `kuyrukta` döndüğü için 257.si `dolu` olmadı (doğrulama 1). Ayrıca panel koşusunda 256 `manual` A1 akışına IDA_CMD_MANUAL olarak girdi; senaryo koşusunda yoktu: A1 akışı iki yönde ayrıştı, ilk fark akışın %67'sinde (483 716 / 722 249 B ≈ 20 s / 30 s; doğrulama 2 ve 3). Acil durdurma doğrulamalarının hepsi bu koşuda da `GECTI` idi.
- `a3_durdur_dolu_depo` (b): `dolu == 1` olmuyordu. (a) alt bloğu geçiyordu ama boş geçiyordu: kabul sayısı 512 çıkıyor, ama `manual` tek yuvaya ezildiği için depoda hiçbir şey birikmiyordu.
- `duraklat_hil_tel`: dolgu 300'er kez hep `kuyrukta` döndüğü için "depo tamamen dolu" durumu hiç oluşmadı, test duraklatmayı hiç sürdürmedi ve 120 s zaman aşımına düştü (zaman aşımı büyütülmedi; neden dolgu).

Yeni dolgular (`tests/butunleme/test_a3.cpp`, `dolgu_ariza_kaldir` / `dolgu_param_get`):

- `dolgu_ariza_kaldir`: `KomutTuru::ariza_kaldir`, `ariza_id = "E999999"` (etkin değil), güncel `run_id` ile. Genel halkaya girer (kısıtlayan değil, ezilmez), köprüye ve A1 akışına tek bayt eklemez, hiçbir duruma dokunmaz; dünya `bulunamadi` ile reddeder (`sim/sunucu/src/sunucu.cpp` `a3_ariza_isle` → `ArizaDagitici::kaldir`, A3-K87). Yalnız `kosuyor`/`duraklatildi` durumunda kabul edilir (A3-K82). Bu yüzden A1 akışı eşitliği sınanan `a3_emniyet_yolu` ve koşarken dolu halka sınanan `a3_durdur_dolu_depo` (b) için uygun; yerelde panel ↔ senaryo CSV ve iki A1 akışı bayt bayt aynı çıktı (referans testin kendi iki koşusudur; hiçbir değer koddan kopyalanmadı).
- `dolgu_param_get`: yalnız okuyan, katalogda `notr` sınıfı `param_get` (`param_id = 65535`). Hazırlıkta da kabul edilir; köprüye PARAM_GET çıkar, o yüzden yalnız A1 akışı karşılaştırılmayan sınamalarda kullanıldı: `a3_durdur_dolu_depo` (a) (koşu başlamıyor) ve `duraklat_hil_tel` (duraklatma boyunca telde yalnız KEEPALIVE; dolgu sürdürmeye dek köprüde bekler: A1-K41).
- Atış ve `fc_*` komutları dolgu olarak kullanılmadı.

`duraklat_hil_tel` kapasite beklentisi: köprüde bekleyen toplam komut en çok 256 (W4-K30 sol #1: `bekleyen_komut()` kDuranYiAzami'ye ulaşınca yenisi verilmez; `sim/sunucu/src/sunucu.cpp:3812`) + `a3_genel_` 512 + genel halka 256 = 1024. Dolgu köprüde DISARM ve ilk `param_get` gibi beklediği için o 256'nın içinde: DISARM + `param_get` + 254 dolgu. Eski dolgu (`manual`, köprüye girmeyen) yalnız `duran_yi_verilen_` ile sınırlıydı ve DISARM sayılmıyordu (`kuyrukta_notr + 1 == 1024`); yeni ölçüm 1022 dolgu verdi: `kuyrukta_notr + 2 == 1024`. Sınır eşitliktir (gevşetilmedi); eşitliğin açıklaması yukarıdaki kod yoludur.

### `butunleme.senaryo_geri_kurma`

Test, SIL süreçte `z1-hil.toml` yüklemesinin reddedildiğini ve `durum_rev`'in arttığını bekliyordu (dünya yıkılıp önceki senaryo geri kurulurdu). Bugün aynı istek, dünya yıkılmadan önce `SenaryoHizmeti::hazirla`da yakalanıyor ("hil kipi --seri <aygıt> ya da --karsi pty ister", 422 `gecersiz_deger`); kodun açıklaması (`sim/sunucu/src/senaryo_hizmeti.cpp:340`): "AB-256 (A3-K77): … reddedilir, durum ve durum_rev değişmez". AB-256, eski davranışı (dünya yıkılıyor, geri kuruluyor, `durum_rev` artıyor) A3-K77'nin "durum değişmez" amacına aykırı bir hata olarak kaydetmişti; düzeltme `fa6962f`'de (bu ağaçta, ana dalın atası). Ayrı bir canlı deneyle doğrulandı: `ida_sim --a3-surekli` + HTTP ile `z1-hil.toml` yüklemesi 422 döndü ve `durum_rev` 12 yoklama boyunca 1'de kaldı. A3-K122 ("uygulanan her çalıştırma kontrolü komutunda … artar"; "yalnız artar") reddedilen komut için artış istemiyor ve azalma yok. Bu yüzden beklenti `durum_rev == once` yapıldı (eski `>` yerine; azalma da yakalanır). Önceki triyaj notundaki "olası ürün sorunu" yorumu yanlış çıktı: kod sözleşmeye uygun, test bayat.

Dikkat: bu testin adı ("geri kurma") artık gerçek bir dünya-yıkma-ve-geri-kurma yolunu sınamıyor: ön denetim o yolu önlüyor; "geri kurulan dünya koşar ve taze koşuyla aynı çıktıyı verir" doğrulaması da fiilen hiç yıkılmamış dünyayı sınıyor. A5'in geçerli saydığı ama `hazirla`da yakalanmayan bir senaryo bulunursa geri kurma yolu için ayrı bir sınama gerekir (yazılmadı; kapsam dışı). `docs/mimari/acik-bulgular.md` AB-256 satırı hâlâ "AÇIK" yazıyor; mimar kapatabilir (bu görev o belgeyi değiştirmez).

## Gerçek gerilemeler

Yok. Düşen her doğrulamanın nedeni belgelenmiş bir karara ya da `manual`'ın bilinçli değişen ağ geçidi davranışına bağlandı.

## K21 şüpheleri

Yok. `a3_emniyet_yolu` ve `a3_durdur_dolu_depo` içinde acil durdurmanın uygulanmaması, geç uygulanması ya da bir gevşetmenin yanlış kabulünü gösteren hiçbir doğrulama düşmedi; düşenler dolgu varsayımı ve dolgunun A1 akışına yansımasıydı. Atış izni ve `fc_*` beklentilerine dokunulmadı; bu grupta onlar düşmedi.

## Son `ctest -R '^butunleme'` özeti

Tam koşu (`-j 6 --timeout 180`, ilk tam koşu, bu değişikliklerden `senaryo_geri_kurma` ve `duraklat_hil_tel` düzeltmeleri hariç) ve ardından bu ikisinin ayrı koşusu:

1. Tam koşu, 155 test, 800 s: **153 geçti, 2 düştü**: `butunleme.senaryo_geri_kurma` (`durum_rev` beklentisi) ve `butunleme.duraklat_hil_tel` (120 s zaman aşımı). İkisi koşu sürerken düzeltildi (koşu eski ikilileri kullanıyordu); öteki 153 test bu değişikliklerden önce ya da bağımsız ikilide geçti. `a3_emniyet_yolu`, `a3_durdur_dolu_depo`, `senaryo_gecersiz`, `a2_3b_senaryo`, `a3_uctan_uca_web` bu koşuda geçti.
2. Düzeltmelerden sonra `senaryo_geri_kurma` ve `duraklat_hil_tel` ayrı ayrı koşuldu: ikisi de geçti.
3. Son ikililerle onaylama koşusu `-R '^butunleme\.(a3_|duraklat_|senaryo_geri_kurma|senaryo_gecersiz|a2_3b_senaryo)'` (`-j 6 --timeout 180`): **31/31 geçti** (339 s). Not: `butunleme.a3_senaryo_uctan_uca_web` iki koşuda da 240 s sürdü (testin kendi sınırı 300 s); geçiyor ama sınıra yakın, yük altında oynak olabilir (nedeni incelenmedi).

Atlanan test yok (yerelde `web/node_modules` kopyalanarak Node testleri koşuldu; CI'da `npm ci` ile gelir).

## Doğrulanmayanlar

- Windows CI: bu değişikliklerle koşmadı (MSVC ve Windows soket davranışı denenmedi). `dolgu_ariza_kaldir` platforma bağlı bir şey kullanmıyor.
- Tam `butunleme.*` kümesi tek bir koşuda son hâlinde bir kez koşturulmadı: `senaryo_geri_kurma` ve `duraklat_hil_tel` tam koşu sürerken düzeltildi ve ayrı koşuldu (zaman sınırı). Diğer testlerin kodu değişmedi.
- Koşu sırasında aynı makinede başka agent'ların yükü vardı (zamanlamaya duyarlı ölçüm testleri kendi eşiklerinden geçti, ama değerler kesin ölçüm sayılmaz).
- Tam bir geri-kurma yolu sınaması (yukarıda) yazılmadı.
