# W5-param-zincir-2 uygulama raporu (AB-277)

`param_apply` ve `param_save` zincirleri 0. adımda `PARAM_DISCARD` ile başlar. Ağ geçidi her adımın `ACCEPTED` yanıtını bekler ve ilk farklı sonuçla zinciri bitirir. Çekirdek, bir çağrıda `PARAM_DISCARD` işlendiği ana kadar biriken bekleyen değerleri atar. `SESSION_END` de (b) adımında bekleyenleri atar. Bu iki işlem yalnız `bekleyen_var[]` bayraklarını temizler. Dayanak [görev belgesi](../W5-param-zincir-2.md) ve [öneri §2.1](W5-param-zincir-rapor.md).

## Değişen dosyalar

| Alan | Dosyalar |
|---|---|
| Çekirdek | `core/include/ida/port.h`, `core/src/cerceve/cerceve.c`, `core/src/cerceve/komut.c`, `core/src/param/param.h`, `core/src/param/param_komut.c`, `core/TASARIM.md` |
| Protokol | `protocol/ida.xml`, `protocol/ayna.json`, `protocol/komutlar.json`, `protocol/ida_link/CMakeLists.txt`, `protocol/ida_link/araclar/ida_link_arac.py`, `protocol/ida_link/include/ida_link/tel.h`, `protocol/ida_link/src/ust_esleme.c` |
| Simülatör | `sim/kopru/src/kopru.cpp`, `sim/sunucu/src/bilesik_komut.cpp`, `sim/sunucu/src/bilesik_komut.hpp`, `sim/sunucu/src/kayit_baglanti.cpp`, `sim/sunucu/BENIOKU.md` |
| Web | `web/src/a3/gorev-istek.ts`, `web/src/a3/param-istek.ts` |
| Rapor | `docs/gorevler/inceleme/W5-param-zincir-2-rapor.md` |

## Uygulama okumaları

- `PARAM_DISCARD` telde `IDA_CMD_SIMPLE` türü 17 olarak ve `arg = 0` ile gönderilir. Alıcı, diğer yüksüz nötr komutlar gibi kullanılmayan `arg` alanını okumaz. Ağ geçidindeki parametre başına indeks 1'den, parametre dizisindeki indeks 0'dan başlar.
- `SESSION_END` temizliği mevcut (b) işlemlerinin ardından ve çağrı geçerlilik denetiminden önce yapılır. Çağrı ilerlerse `cmds[]` kendi sırasıyla işlenir. Normal bağlantı oturum sonu çağrısı komut taşımaz. Hazırlık zinciri öneride isteğe bağlı olduğundan mevcut akışında bırakıldı. [Çekirdek çağrısı](../../../core/src/cerceve/cerceve.c) · [Üst katman](../../../protocol/ida_link/src/ust_oturum.c)
- Ayna üreticisi grup listesini A1-K03'ten alır. Her uygun XML girdisinin eşlemede tam bir kez bulunmasını, port sembolünü ve C/C++ derleme zamanı eşitliğini denetler. Sözleşme metnindeki toplam sayıyı okuyan ek denetim kaldırıldı. Derlemede 21 numaralandırma ve 137 eşitlik üretildi. [Üretici](../../../protocol/ida_link/araclar/ida_link_arac.py)
- Köprü, `BOARD_HELLO` ve kayıt üst verisi aynı A1 sürüm sabitlerini kullanır. A3 kanal kataloğu ve web parametre tablosu kendi üreticileriyle yeniden üretildi ve dosyalar bayt olarak aynı çıktı. Parametre tablosu ile parametre bloğunun özet girdileri kaynak farkında aynı kaldı. [Tel sabitleri](../../../protocol/ida_link/include/ida_link/tel.h) · [Kayıt üst verisi](../../../sim/sunucu/src/kayit_baglanti.cpp)

## Mimarın güncelleyeceği sözleşme maddeleri

| Sözleşme | Maddeler | Güncelleme |
|---|---|---|
| A4 | A4-K02, §3.13 | Port sürümü 1.1 ve tam sürüm eşitliği |
| A4 | §3.4, §3.14, §3.17 (A4-K124) | Komut aralığı 1–17, tür 17 nötr ve etkin birlik üyesi yok. Olağan komut değerlendirmesinde kendi ret koşulu yok ve sonuç `ACK / ACCEPTED / NONE`. Ortak çağrı ve yineleme kuralları geçerli |
| A4 | A4-K81, A4-K78 | `PARAM_DISCARD` işlem sırasına göre bayrakları atar. Çağrı sonundaki commit yalnız o anda bekleyen değerleri görür. Discard yürürlüğü, kayıt kuşağını veya geçerli parametre durumunu değiştirmez ve uygulanmış commit sayılmaz |
| A4 | A4-K73, §3.11 (b) | `SESSION_END` bekleyenleri (b)'de atar. Uygulanmış parametreler ve kayıt durumu saklanır |
| A1 | §3.1, §3.8, A1-K14 | Tel sürümü 1.1. El sıkışmada eski 1.0 eşine ilk sürüm uyuşmazlığında `REJECT_PROTO` |
| A1 | §3.2 | Yeni `dialect_hash` `0x54F6FB66DEE796ED`. Kanonik metin 37 mesaj, 334 alan ve 195 enum girdisi olmak üzere 566 satır |
| A1 | §3.6, A1-K64 | `CMD_SIMPLE` listesine 17 eklenir. Komut nötrdür, gönderen `arg` değerini 0 yazar |
| A1 | A1-K03, §7.1 K03 | Ayna 21 numaralandırma ve 137 eşitlik |
| A1 | A1-K125 | `param_apply` ve `param_save` ilk adımda `PARAM_DISCARD` gönderir. Yinelenen `PARAM_SET` katalog dizini 1. `veri.adim` üst sınırları 998 ve 999. Katalog biçimi 1.0 |

## El sıkışma denetimi

Kaynak ve üretilen başlıklar üzerinden doğrulandı. `SIM_HELLO`, `BOARD_HELLO` ve `SESSION_ACCEPT` mesajlarının tel alanları ile `CRC_EXTRA` değerleri değişmedi. Geçerli sim yapılandırmasında eski kartın nonce eşleşen `BOARD_HELLO` yanıtı `proto_minor = 0` taşır. Köprü `proto_minor = 1` beklediği için özet ve port denetimlerinden önce `REJECT_PROTO` (2) seçer, `SESSION_ACCEPT` ile reddi sıraya koyar ve `reddedildi` durumuna geçer. Sunucu `el sıkışma reddedildi (IDAW_SESSION_RESULT 2)` bildirir ve çalıştırmayı başlatmaz. Eski imajla fiziksel bağlantı denenmedi. [Köprü](../../../sim/kopru/src/kopru.cpp#L283) · [Sunucu](../../../sim/sunucu/src/sunucu.cpp#L1344) · [Tel tanımı](../../../protocol/ida.xml)

## Bayatlayan test beklentileri ve düzenekler

Aşağıdaki sonuçlar kaynak okumasına dayanır.

| Test veya düzenek | Bayatlayan beklenti |
|---|---|
| `core/test/test_komut.c` / `test_317_yer_tutucu_satirlari` | Tür 17 için `UNSUPPORTED` bekliyor. Tür 17 artık `PARAM_DISCARD` |
| `tests/kabul/cekirdek/kabul_cekirdek.c` ve `kabul_belirlenim.c` | Ortak doğrulayıcı 16'dan büyük türü bilinmeyen sayıyor. Rastgele üreticinin olağan tür aralığı 1–16, ham tür yolu ise 17 de üretebiliyor |
| `core/test/test_cerceve.c` / `test_init_sirasi` | `port_minor = 1` geçersiz sürüm olarak kullanılıyor. Güncel değer 1 |
| `protocol/ida_link/test/oturum/test_oturum.c` / `test_duyuru_ve_alanlar` | `BOARD_HELLO.proto_minor = 0` bekliyor. Güncel değer 1 |
| `sim/kopru/test/test_destek.hpp`, `tests/kabul/kopru/sahte_kart.cpp` | Sahte kartlar el sıkışmada 0 bildiriyor. Düzenek üzerinden başlayan kabul vakaları artık protokol reddine gider. Örneğin uyumsuz dialect vakası yeni protokol sürümüyle gönderilirse `REJECT_DIALECT` dalına ulaşır |
| `protocol/ida_link/veri/dialect_beklenen.json` / `protokol.dialect.beklenen` | Eski özeti ve 194 enum satırını bekliyor. Sözleşme güncellemesiyle birlikte yeni özet ve 195 satır işlenmeli |

`protocol/ida_link/test/oturum/`, `tests/kabul/oturum/`, `sim/sil/test/` ve `firmware/araclar/sahte_sim.py` içindeki 1.0 `SIM_HELLO` göndericileri de eski sürümü modelliyor. Kart sürümü kendi `BOARD_HELLO` mesajından ilan ettiği için bunlar tek başına test başarısızlığı göstermez. Bileşik parametre sonuçlarının eski `adim` sayılarına sabitlenmiş bir test bulunamadı. Yeni beklenti DISCARD 0, SET 1…n, COMMIT n+1 ve SAVE n+2.

## Derleme

- macOS arm64, AppleClang 17, `host-release`, istenen SDK ve 16.0 dağıtım hedefi. `ida_sim`, `ida_core` ve 137 eşitliği derleyen `ida_link_ayna_denetimi` temiz derlemede uyarısız ve hatasız tamamlandı. Değişen C çeviri birimleri ayrıca C11 sözdizimi derlemesinden uyarısız geçti.
- CMake, MAVLink başlıklarını ve dialect özetini yeniden üretti. `npm run derle` TypeScript derleme denetimini ve web paketlemesini tamamladı. İlk yapılandırmada tetiklenen CPM indirme adımı durduruldu. Nihai yapılandırma yerel bağımlılık kopyalarıyla uyarısız tamamlandı.
- Derleme dışında test ya da çalıştırma yapılmadı. Windows MSVC `/W4 /analyze`, kart derlemesi ve donanım davranışı doğrulanmadı.

## Sonnet'in deneyeceği senaryolar

1. Geçerli bir A sınıfı yazmayı izleyen geçersiz kimlikte zincir `REJECTED / PARAM_INVALID` ve `adim = 2` dönmeli. İlgisiz sonraki yazma veya boş `param_save` başarıya ulaştığında ilk parametre yürürlükteki eski değerini korumalı. Bağlantı emülatöründe sonradan düşen SET ve 0. adımda düşen DISCARD ayrı ayrı denenmeli.
2. Laboratuvar simülasyonunda bir B sınıfı değer beklerken motorlar silahlı duruma geçtikten sonra `PARAM_DISCARD` `ACK / ACCEPTED / NONE` dönmeli. Yalnız sonraki A sınıfı yazma uygulanmalı. Yalın DISCARD parametre değerini, kayıt durumunu ve kuşağını değiştirmemeli veya commit günlüğü üretmemeli.
3. Aynı çağrıda SET, DISCARD, SET ve COMMIT sırayla verildiğinde yalnız ikinci SET uygulanmalı. Geçerli blok olmadan başlatılan örnekte yalnız DISCARD'dan sonra doğrudan SAVE isteği `PARAM_INVALID` dönmeli.
4. Bir SET kabul edildikten sonra oturum kapatılıp yeniden açılmalı. Sonraki oturumda başına DISCARD eklenmeyen bir doğrudan COMMIT eski SET'i uygulamamalı. `SESSION_END` temizliği, çağrı reddedildiğinde veya çıktı işaretçisi boşken de denetlenmeli.
5. Mevcut 1.0 kart imajı yeni simülatöre bağlandığında `REJECT_PROTO` (2) görülmeli. 1.1 ile yeniden derlenmiş kart imajıyla uyumlu el sıkışma ve parametre yazımı ayrıca denenmeli.

## Derleme, deneme ve test (Claude Sonnet)

Yazan Sol (`gpt-6.2-sol`); bu bölümü yazan Claude Sonnet (derleme, kod incelemesi, uçtan uca deneme, testler). Çalışma dizini `.claude/worktrees/w5-param-zincir-2`, dal `is/w5-param-zincir-2`, taban `2dde605`. Makine Apple M3 Pro, macOS, `host-release`; makine boş değildi (başka oturumların derleme ve ölçümleri koşuyordu). Kart yüklenmedi, seri porta dokunulmadı.

### 1. Derleme

| Hedef | Sonuç |
|---|---|
| PC `host-release` (586 adım, tam) | 0 hata, 0 derleyici uyarısı. Yalnız Apple `ld` bildirimi "ignoring duplicate libraries" (test yürütülebilirlerinin bağlama satırlarında; bağlama listeleri bu işte değişmedi) |
| Test düzenekleri sonrası yeniden derleme (69 adım) | aynı: 0 hata, 0 uyarı |
| Web `npm ci && npm run denetle && node arac/derle.mjs` | tip denetimi temiz; `dist/` 32 dosya; `node arac/uret-katalog.mjs --denetle`: `katalog.ts güncel` |
| Kart `fw-release` (ekranlı, `IDA_DISPLAY=ON`; 204 adım) | 0 hata, 0 uyarı; `ida_fw.elf` FLASH 186 072 B (%4,47), RAM 251 720 B (%32,01) |
| Kart `fw-release` (ekransız; 198 adım) | 0 hata, 0 uyarı; FLASH 158 940 B (%3,82), RAM 152 248 B (%19,36) |

Kart derlemesinde CPM bağımlılıkları ağdan değil, ana ağaçtaki önceki kart derlemesinin yerel kaynaklarından (`CPM_*_SOURCE`) alındı; ağ kullanılmadı. Kart imajları yalnız derlendi: yüklenmedi, çalıştırılmadı.

### 2. Kod incelemesi (Claude tarafı; yazan Sol)

Okunan: çekirdek (`param_komut.c`, `param.h`, `cerceve.c`, `komut.c`), protokol (`ida.xml`, `ayna.json`, `komutlar.json`, `ust_esleme.c`, `tel.h`, üretici betik), köprü (`kopru.cpp`, `kopru_parti.cpp` `basit_etkisi`/`komut_basit`), ağ geçidi (`bilesik_komut.cpp`), web (`gorev-istek.ts`, `param-istek.ts`). **Emniyet etkisi görülmedi; K21 bulgusu yok.**

| Soru | Sonuç | Kanıt |
|---|---|---|
| `PARAM_DISCARD` yalnız bekleyen bayrakları mı atıyor? | Evet: `ida_prm_bekleyenleri_at` yalnız `bekleyen_var[]`'ı siler; `bekleyen_var` başka hiçbir yerde okunmaz | kod okuması; `test_discard_yururluk_ve_kayit_degismez` |
| `yururluk`, `param_ok`, `commit_uygulandi`, `kayit_gen` değişiyor mu? | Hayır | birim test (`yururluk` bayt karşılaştırması, öteki alanlar) |
| `IDA_LOG_PARAM_COMMIT` üretiyor mu? | Hayır | birim test (günlük sayısı 0) |
| Silahlıyken kabul, ama hiçbir şey uygulamıyor mu? | Evet: `ACCEPTED / NONE`, sonuç türü ACK; B sınıfı SET silahlıyken `ARMED` ile reddedilmeye devam ediyor; DISCARD'tan sonraki A sınıfı yazma uygulanıyor | birim test; gerçek `ida_sim` (C bölümü) |
| `SESSION_END` temizliği yalnız bekleyenleri mi atıyor? | Evet: `cerceve.c` (b) adımında `emn.d.oturum_sonu`'nun yanında; yürürlük ve `param_ok` korunur; `out == NULL` ve geçersiz çağrıda da yapılır (b)/(b2) | birim testler (3 değişke), tel katmanı + gerçek çekirdek testi |
| Emniyet denetimlerine (silahlandırma, acil durdurma, atış izni) dokunuyor mu? | Hayır: komut `ida_kom_genisletici`/`ida_kom_daraltici` dışında, `cagrida_arm` yalnız `ARM` sayar, yalnız `ida_prm_komut` dalına gider; `core/src/emniyet`, `core/src/atis`, `fc_*` farkı boş (`git diff --stat`); köprüde `basit_etkisi` türü 17'yi nötr sayar | kod okuması |
| Parametre tablosu ve altın özet | Değişmedi: `param_listesi.inc`, `*_param.def`, `web/src/a3/parametre-tablosu.ts` farkı yok; kanonik şema özeti testi geçiyor; gerçek koşularda hazırlık oturumu çıktısı önce/sonra aynı | `git diff`; `cekirdek.birim.param`; bkz. §3 (e) |
| Ağ geçidi: 0. adım `PARAM_DISCARD`, "ilk başarısızda dur", hata yolunda temizlik yok | Evet. `son_adim()` = 1 + n (+1 yalnız `param_save`); görev yüklemesi için değer değişmedi (n + 1); başarısız adımda tele ek komut gitmez | kod okuması; gerçek koşu (C bölümü, B) |
| Web adım etiketleri | `YINELENEN_DIZIN` param_* için 1, `sonAdim` 1 + n (+1), başarısız adımdan parametre eşlemesi `params[adim − 1]`; kenar durumlar (n = 0, adim 0, son adım, aralık dışı) doğru | `web/test/bilesik-adim.test.ts` (yeni) |

**Bulgular (hiçbiri emniyet değil):**

1. **Düşük, gevşetilmiş bir denetim.** `protocol/ida_link/araclar/ida_link_arac.py`: ayna denetiminin "eşitlik sayısı sözleşmedeki sayıya eşit mi" adımı (A1 §7.1 K03, "136 eşitlik") kaldırıldı; yerine tam kapsam/tekillik ve derleme zamanı eşitlik denetimi (137) kaldı. Sözleşme henüz 136 dediği için bu pratik bir çıkış; mimar A1-K03, §7.1 K03 ve §7.3'ü 137'ye getirince denetim geri konmalı ya da kaldırılması bilinçli kabul edilmeli.
2. **Bilgi.** `[SET a, COMMIT, DISCARD]` aynı çağrıda: COMMIT kararı çağrı sonunda verildiği için `a` atılmış olur, COMMIT etkisiz kabuldür (A4-K81'in "sıradan bağımsız" ilkesiyle uyumlu, DISCARD için kasıtlı). Ağ geçidi DISCARD'ı hep ilk sıraya koyduğundan bu dizilim yoldan gelmez; sözleşme metni açıkça yazmalı (Sol'un listesinde var). Birim testle sabitlendi.
3. **Bilgi.** Köprü sürüm denetimi katı eşitliktir (`!=`): `proto_minor` 0 de 2 de reddedilir. Kart tarafı `SIM_HELLO` sürümünü doğrulamaz, yalnız ilan eder; bu yüzden "yeni kart + eski sim" eski sim tarafından (0 ≠ 1), "eski kart + yeni sim" yeni sim tarafından `REJECT_PROTO` ile reddedilir. İkisi de açık hata, sessiz bozulma yok.
4. **Bilgi.** `firmware/araclar/sahte_sim.py` (kart deneme aracı) `proto_minor = 0` ve eski `DIALECT_HASH` (`0x3939788984A5FF80`) taşıyor. Kart bunları doğrulamadığı için çalışmaya devam eder; ama yeni değerleri (1 ve `0x54F6FB66DEE796ED`) kart yeniden yüklenirken birlikte güncellemek doğru olur. Kartı ölçen başka oturum bu betiği kullandığı için değiştirmedim.
5. **Bilgi.** A6 kayıt üst verisi `a1_proto_surumu` artık `1.1` yazar (sabitten türetilir; öncesinde elle yazılı `1.0`). Kodda bu alanı okuyup karşılaştıran bir yer yok (aradım); eski (`1.0`) kayıtların yeni sim'le izlenmesi/yeniden koşturulması denenmedi.


### 3. Uçtan uca deneme (gerçek `ida_sim`, SIL, A3 açık)

Yöntem: `ida_sim --senaryo bos --a3-port 0 --a3-bekle --sil-hiz 1` (yerleşik boş senaryo; kartsız SIL), A3 REST ile `POST /yer_istasyonu/komut`; nihai sonuç `yer_istasyonu_yaniti` olayından. İki ikili aynı dizide koşturuldu: **ÖNCE** = ana ağaçtaki `ida_sim` (`2dde605` ile aynı sim/çekirdek/protokol kaynağı; SHA-256 `7ab5262f3e7b…`), **SONRA** = bu dalın yeni derlemesi (`55dee2ae11f7…`). Deneme betikleri depoya girmedi. Atışla ilgili hiçbir komut gönderilmedi; yalnız `arm`/`disarm` (itici silahı; iki adımlı onay jetonuyla) ve parametre komutları. Başlangıç değerleri: LIM_PQ 0,8; LIM_R 0,6; REF_DEP_RATE 0,25; REF_YAW_RATE 0,35; MAN_TAU_Z (B sınıfı) 80.

**(a) Sızıntı kapandı**

| Adım | ÖNCE | SONRA |
|---|---|---|
| `param_apply [LIM_PQ = 0,7; geçersiz kimlik 0xFFF0]` | REJECTED / PARAM_INVALID, `adim` 1 | REJECTED / PARAM_INVALID, `adim` **2** (DISCARD 0, SET 1, geçersiz SET 2) |
| hemen ardından `param_get LIM_PQ` | 0,8 | 0,8 |
| ilgisiz `param_apply [LIM_R = 0,5]` | ACCEPTED, `adim` null | ACCEPTED, `adim` null |
| ardından `param_get LIM_PQ` | **0,699999988 (sızıntı)** | **0,800000012 (sızmadı)** |
| `param_apply [LIM_PQ = 0,65; yanlış tip]` sonra ilgisiz boş `param_save` | `adim` 1; kabul, `save_gen` 1; LIM_PQ **0,649999976 (sızıntı)** | `adim` 2; kabul, `save_gen` 1; LIM_PQ 0,8 |

**(b) Olağan komutlar, `adim` numaraları yeni katalogla tutarlı**

| Adım | ÖNCE | SONRA |
|---|---|---|
| `param_apply [REF_DEP_RATE 0,2; REF_YAW_RATE 0,3]` + geri okuma | ACCEPTED; 0,200000003 / 0,300000012 | aynı |
| `param_save [REF_DEP_RATE 0,22]`, sonra `param_save []` | ACCEPTED; `save_gen` 2, 3 | aynı (`save_gen` 2, 3) |
| `param_apply [geçersiz kimlik]` / `[aralık dışı]` / `[yanlış tip]` | PARAM_INVALID, `adim` 0 | PARAM_INVALID, `adim` **1** |
| `param_save [geçerli; geçersiz]` | `adim` 1 | `adim` **2**; REF_DEP_RATE 0,22 (değişmedi) |

**(c) Silahlıyken** (`arm` kabul; B sınıfı reddi değişmedi; DISCARD kabul, hiçbir değer değişmedi)

| Adım | ÖNCE | SONRA |
|---|---|---|
| `param_apply [MAN_TAU_Z = 70 (B)]` | REJECTED / ARMED, `adim` 0 | REJECTED / ARMED, `adim` **1** (DISCARD kabul edildi) |
| `param_apply [LIM_R = 0,45 (A); MAN_TAU_Z = 71 (B)]` | ARMED, `adim` 1 | ARMED, `adim` **2** |
| `param_save []` (DISCARD, COMMIT geçer; SAVE silahlıyken reddedilir) | ARMED, `adim` 1 | ARMED, `adim` **2** |
| ardından `param_apply [REF_DEP_RATE = 0,21 (A)]` ve beş değerin geri okuması | LIM_R **0,5 → 0,449999988 (yarım zincirin A sınıfı değeri sızdı)** | yalnız REF_DEP_RATE değişti (0,21); LIM_PQ, LIM_R, REF_YAW_RATE, MAN_TAU_Z aynı |

**(d) Oturum sonunda bekleyenlerin atılması** (zinciri ortada bırak: 401 değerlik `param_apply`, ilk değer LIM_PQ = 0,55, 1,2 s sonra `durdur`; yarım zincirin nihai yanıtı `LINK_SESSION_END` (129), `adim` 80; sonra `sifirla` ve `baslat`). **Bu denemeyle `SESSION_END` temizliği ayırt edilemedi:** iki ikilide de yeni koşuda LIM_PQ 0,8, REF_DEP_RATE 0,25 (varsayılan): SIL'de her koşu çekirdeği yeniden kurar, bekleyen zaten yoktur; ve yeni ağ geçidinde her zincir DISCARD ile başladığı için A3 yolundan DISCARD'sız COMMIT gönderilemez. Çekirdek durumu oturumlar arasında yalnız kartta (HIL) yaşar; HIL'de denenmedi (kart bu işte yok). `SESSION_END` temizliği bu yüzden iki seviyede sınandı: çekirdek birim testleri ve tel katmanı + gerçek çekirdek testi (bkz. §4; mutasyon denemesiyle ayırt edici olduğu gösterildi).

**(e) Gerileme** (`--sil-hiz 0 --csv`, `scenarios/z1.toml` ve `scenarios/gorev-acik-su-sil.toml`; ÖNCE/SONRA `cmp`)

| Senaryo | CSV boyutu | `cmp` | stderr özeti |
|---|---|---|---|
| `z1.toml` | 4 613 526 B (SHA-256 `9564852809044dd6…`) | **aynı** | aynı (süre sayıları hariç) |
| `gorev-acik-su-sil.toml` | 30 963 182 B (SHA-256 `990761c895e07382…`) | **aynı** | aynı (süre sayıları hariç) |

Senaryonun kendi parametre hazırlığı (`[otopilot] parametreler`, hazırlık oturumu) ağ geçidi zincirini kullanmaz, `PARAM_DISCARD` almadı; bu yüzden CSV değişmedi. Açıklanamayan fark yok.

**(f) Ek: bağlantı emülatörü, %15 yukarı yönde Bernoulli kaybı + 60 ms** (Sol'un 1. senaryosu: sonradan düşen SET ve 0. adımda düşen DISCARD; `z1`'in kopyası, `[[olaylar]]` çıkarıldı, `[baglanti]` L1; 45 ardışık iki değerli `param_apply`, her zincirden sonra dört değerin geri okuması, modelle: yalnız ACCEPTED zincirler değeri değiştirir)

| | zincir | kabul | ret (hepsi `LINK_DROPPED` 128) | başarısız adım dağılımı | modelden sapma (sızıntı) |
|---|---|---|---|---|---|
| ÖNCE | 45 | 28 | 17 | adim 0: 4, 1: 3, 2: 10 | **11** |
| SONRA | 45 | 23 | 22 | adim 0: 3, 1: 7, 2: 10, 3: 2 | **0** |

SONRA'da adım 0'da (DISCARD düşünce) ve 3'te (COMMIT düşünce) düşen zincirler görüldü; hiçbirinde sapma yok. Tek koşu, kayıp rastgele; sayılar bu koşuya aittir.

### 4. Testler

Karar (görev belgesi başlığı; K35 testleri durdurmuştu, kullanıcı 2026-12-01'de Sol işlerinin testlerini Sonnet'e verdi, K47): bayatlayan beklentiler belgelenmiş karardan (komut türü aralığı 1–17, tür 17 nötr `PARAM_DISCARD`, port ve protokol alt sürümü 1.1, adım sırası DISCARD 0 / SET 1…n / COMMIT n + 1 / SAVE n + 2, katalog) güncellendi; beklenen değer kodun çıktısından kopyalanmadı (tek istisna: `dialect_hash`, aşağıda). Test silinmedi, atlanmadı, zayıflatılmadı.

**Güncellenen (bayatlayan) testler**

| Dosya | Güncelleme |
|---|---|
| `core/test/test_komut.c` (`test_317_yer_tutucu_satirlari`) | "bilinmeyen tür" 17 → 18 |
| `core/test/test_cerceve.c` (`test_info`, `test_init_sirasi`) | `port_minor` 0 → 1; uyumsuz alt sürüm örnekleri 0 ve 2 (`IDA_RC_VERSION`) |
| `tests/kabul/cekirdek/kabul_cekirdek.c` | bilinmeyen tür sınırı `IDA_CMD_FC` → `IDA_CMD_PARAM_DISCARD` (1–17) |
| `tests/kabul/cekirdek/kabul_belirlenim.c` | rastgele olağan tür üreticisi 1–16 → 1–17 |
| `tests/kabul/cekirdek/kabul_daraltma.c` (Sol'un listesinde yoktu) | `test_A4_3_17_bilinmeyen_tur_UNSUPPORTED` 17'yi bilinmeyen sayıyordu → 18 |
| `protocol/ida_link/test/oturum/test_oturum.c` | `BOARD_HELLO.proto_minor` beklentisi 0 → 1 |
| `protocol/ida_link/veri/dialect_beklenen.json` | `dialect_hash` `0x54F6FB66DEE796ED`, `girdi_satiri` 195, `toplam_satir` 566. Satır sayıları XML'den bağımsız sayıldı (194 → 195 girdi; 37 mesaj, 334 alan değişmedi); özet yalnız üretici betikle hesaplanabildiği için onun çıktısıdır (A1 §3.2 metni mimarca güncellenecek) |
| `sim/kopru/test/test_destek.hpp`, `tests/kabul/kopru/sahte_kart.{hpp,cpp}` | sahte kartlar el sıkışmada 1.1 bildirir (`proto_minor` alanı, varsayılan 1; sözleşmeden yazıldı) |
| `tests/kabul/oturum/kabul_oturum.c` | sahte SIM_HELLO `proto_minor` 1 (kart doğrulamıyor, başarısızlık göstermiyordu) |

**Yeni testler** (hepsi geçiyor; ikisi için mutasyon denemesi aşağıda)

| Test | Ne sınar |
|---|---|
| `cekirdek.birim.komut` / `test_317_tur_17_param_discard` | tür 17 `ACCEPTED / NONE`, sonuç türü ACK; 18 ve 255 `UNSUPPORTED`; yineleme penceresi |
| `cekirdek.birim.param` / `test_discard_sizinti_kapanir` | DISCARD yokken bekleyen sonraki commit'e sızar (kontrol), DISCARD'lı zincirde sızmaz (aynı çağrıda ve ayrı çağrıda) |
| aynı / `test_discard_ayni_cagrida_sirayla` | `[SET a, DISCARD, SET b, COMMIT]` yalnız b; `[DISCARD, SET a, COMMIT]` a uygulanır; `[SET a, COMMIT, DISCARD]` hiçbiri; art arda DISCARD |
| aynı / `test_discard_silahliyken_kabul_ve_uygulamaz` | silahlıyken DISCARD kabul; `yururluk` bayt bayt aynı; `commit_uygulandi`, `kayit_gen`, `param_ok`, ret sayacı, `armed` aynı; commit günlüğü yok; silahlıyken B sınıfı yine `ARMED` |
| aynı / `test_discard_yururluk_ve_kayit_degismez` | commit sonrası bekleyen + DISCARD: hiçbir şey uygulanmaz, günlük yok |
| aynı / `test_oturum_sonu_bekleyenleri_atar` | `SESSION_END` bekleyeni atar, uygulanmışı korur; `out = NULL` ve geçersiz (n_cmds > 8) çağrıda da |
| `protokol.birim.ust_uctan_uca` / `test_oturum_sonu_bekleyen_param_atilir` | tel yolu + gerçek çekirdek: oturum 1'de kabul edilen PARAM_SET, akış kapanıp yeni oturumda DISCARD'sız doğrudan COMMIT ile uygulanmaz |
| `sim.kopru.eski_protokol` ve `kabul.kopru.A1-K14.eski_alt_surum_reddi` | `proto_minor` 0 kart: oturum kurulmaz, `REJECT_PROTO` (2) gönderilir, kart bunu alır, parti/komut gitmez; karşı deneme 1.1 kart kurulur |
| `butunleme.a3_param_zinciri` (`tests/butunleme/a3_param_zinciri.mjs`) | gerçek `ida_sim`, A3 REST: sızıntı kapanması, adım numaraları, silahlıyken davranış (yaklaşık 3 s) |
| `web/test/bilesik-adim.test.ts` | katalogdaki adım sırası ve `adim` üst sınırı, param_apply/param_save/mission_upload adım etiketleri (n = 0 dahil), `paramSonucu` başarısız adım metni |

**Mutasyon denemesi** (testlerin ayırt ediciliği; kaynak sonra aynen geri konuldu, SHA-256 aynı):
(1) `SESSION_END` temizliğini kaldır → `cekirdek.birim.param` ve `protokol.birim.ust_uctan_uca` KALIR; (2) `PARAM_DISCARD`'ı etkisiz yap → `cekirdek.birim.param` ve `butunleme.a3_param_zinciri` KALIR. Ayrıca `a3_param_zinciri.mjs` eski (önce) ikiliyle koşturuldu: 12 denetim kalır.


### 5. Sözleşme maddeleri listesinin doğruluğu (Sol'un "Mimarın güncelleyeceği sözleşme maddeleri" tablosu)

Sol'un tablosunu `docs/sozlesmeler/A1-kart-baglantisi.md`, `A4-port.md`, `A3-web.md` ve `A6-kayit.md` metinleriyle karşılaştırdım. **Tablodaki her satır doğru; tablo eksik.** Aşağıdakiler de aynı değişikliğin sonucu bayatlayan metinlerdir:

| Sözleşme | Yer | Neden |
|---|---|---|
| A4 | §3.4 `ida_cmd_t` tablosu, `type` satırı: "`IDA_CMD_*` (1–16)" ve komut sınıfı tablosu (`PARAM_COMMIT (13)` satırının yanına `PARAM_DISCARD (17)`: nötr, A4-K81) | Sol'un "§3.4" satırı kapsıyor ama sınıf tablosuna yeni satır gerektiğini söylemiyor |
| A4 | §3.14 birlikler ve seçiciler: `ida_cmd_t.u` / `type` eşlemesi (`HEARTBEAT`, `MISSION_END`, `PARAM_COMMIT` gibi birlik üyesi olmayan türlerin listesi) | 17 de üyesiz türler arasına girer |
| A4 | §3.17 ret nedenleri tablosuna `PARAM_DISCARD` satırı ("kendi ret koşulu yok") | Sol'un listesinde var |
| A4 | §3.15 günlük tablosu, `PARAM_COMMIT` günlüğü (kod 3): DISCARD günlük üretmez, commit günlüğünü etkilemez | isteğe bağlı açıklama |
| A1 | §3.1 sabitler tablosu: `proto_major, proto_minor` "1, 0" → "1, 1" | Sol'un listesinde var (§3.1) |
| A1 | **§7.3 ve §9.1 U15 satırı**: "birlikte derleme ve **136** eşitlik denetimi" (A1-K03, §7.1 K03 ile aynı sayı) | Sol'un listesi A1-K03 ve §7.1 K03'ü sayıyor; §7.3 ve U15 satırındaki 136 de 137 olmalı |
| A1 | Ek B altın çerçeveler, `IDA_SIM_HELLO` örneği (`proto_minor = 0`) | Değişmesi gerekmez (baytlar altın vektör; `protokol.altin.ek_b_esit` geçiyor); ama örnek 1.0 sim'i modelliyor, isteğe bağlı olarak 1.1'e çekilebilir |
| A6 | §(üst veri) `a1_proto_surumu`: kayıtta artık `1.1` | Metin genel ("A1 proto_major.proto_minor"), değişiklik gerekmez; yalnız eski kayıtların `1.0` taşıyacağı notu |
| A3 | Değişiklik gerekmez: A3-K101/K102 `adim` yi genel anlatıyor; sayısal adım örneği yok. Katalog biçimi 1.0 kalır (A1-K125 tablosuna bağlı) | — |

Ayrıca A1-K125 satırlarındaki ("`param_apply` | `PARAM_SET`, `PARAM_COMMIT` | 0 | …") "yinelenen dizin 0" ve "n adet PARAM_SET, PARAM_COMMIT" metinleri, bileşik `adim` aralığı cümlesi (`mission_upload` 0–129, `param_apply` 0–997, `param_save` 0–998 → 0–998 ve 0–999) ve `param_save` için "0–997" satırı Sol'un "A1-K125" satırıyla kapsanıyor; yalnız `adim` üst sınırlarının (998, 999) ve `veri.adim` katalog `maximum` değerlerinin (komutlar.json'da güncel) birlikte yazılması gerekir.

**Kart ve sürüm.** Bu değişiklik `IDA_PORT_VERSION_MINOR` ve `IDA_LINK_PROTO_MINOR`'u 1'e çıkardığı için kartın yeniden yüklenmesi gerekir (aşağıda "yapılacak").

### 6. Test özeti

| Koşu | Sonuç |
|---|---|
| `ctest --test-dir build/host-release -j 6 --timeout 300`, ilk koşu (değişiklik öncesi bayat testlerle; yalnız ne bayatladığını görmek için) | 860 testten 129 kaldı: 111'i `sim.kopru`/`kabul.kopru` (sahte kartın 1.0 el sıkışması), 2 `cekirdek.birim` (`cerceve`, `komut`), 2 `kabul.cekirdek` (`A4-K113.daraltma`, `A4-K24`), 2 `protokol` (`dialect.beklenen`, `birim.ust_oturum`) ve 12 `host.cekirdek_siniri`/`host.cmake_moduller`. Sonuncular ortam kaynaklıydı (kabuğa `SDKROOT` verilmemişti); `SDKROOT` ile geçtiler. Sol'un listesine ek olarak `kabul_daraltma.c` bayatlamıştı |
| Aynı komut, güncellenen ve yeni testlerle, tam | **863 testten 862 geçti.** Kalan: `butunleme.sonar_hil_olcum_600` (HIL 1x sözde uçbirim, 60 s, `RUN_SERIAL` zamanlama ölçümü): tam koşuda "gerçek zaman kaçırma 1" ile kaldı (o sırada başka oturumların derlemeleri sürüyordu, yük ortalaması ≈ 5); tek başına yeniden koşturulunca **geçti** (60,09 s, yük ≈ 3). Bu değişiklikle ilişkisi yok (sonar/HIL zamanlaması); yük kaynaklı olduğu çıkarımdır, kanıtlanmadı |
| `cd web && npm test` (tip denetimi + testler) | 160 test geçti, 0 kaldı (7'si yeni: `web/test/bilesik-adim.test.ts`) |
| Kart yazılımı derlemesi | §1 |

### 7. Doğrulanmayanlar ve yapılacaklar

**Doğrulanmadı**
- Windows/MSVC (`/W4 /analyze`) ve Clang `-Werror`: yalnız AppleClang 17 (macOS arm64) ve `arm-none-eabi-gcc` 14.3 (kart derlemesi) denendi.
- Kart: derlendi, **yüklenmedi ve çalıştırılmadı**; HIL'de `PARAM_DISCARD`, `SESSION_END` temizliği ve gerçek kartın yeni sürümle el sıkışması denenmedi. Eski kart imajı + yeni sim reddi yalnız sahte kartla (`sim.kopru.eski_protokol`, `kabul.kopru.A1-K14.eski_alt_surum_reddi`) sınandı; fiziksel eski imajla denenmedi.
- `SESSION_END` temizliğinin gerçek `ida_sim` üzerinden uçtan uca gözlenmesi (§3 d): SIL'de gözlenemez.
- Zincirin süresine etkisi ölçülmedi. Her zincire bir A1 adımı eklendi; önceki denemede (`docs/olcumler/W5-gorev-yukleme-deneme.md`) SIL'de adım başına ≈ 15,3 ms ölçülmüştü, yani zincir başına ≈ 15 ms eklenmesi beklenir (tahmin).
- Eski (`1.0`) A6 kayıtlarının yeni sim'le izlenmesi/yeniden koşturulması.

**Yapılacak (kart)** — bu değişiklik `IDA_PORT_VERSION_MINOR` ve `IDA_LINK_PROTO_MINOR`'u 1'e çıkardı; eski kart imajı yeni sim'le el sıkışamaz (`REJECT_PROTO`). Kart yeniden yüklenmeli: ekranlı imaj için `cmake --preset fw-release -DIDA_DISPLAY=ON` ve `firmware/araclar/yukle.sh fw-release` (kartı kullanan ölçüm bittikten sonra; bu iş kartı yüklemedi). Yüklemeden sonra `duman.py izle` ile `BOARD_HELLO.proto_minor = 1` görülmeli ve HIL'de `param_apply`, `param_save`, silahlıyken B sınıfı reddi ve bir yarım zincir + kapanış denenmeli. `firmware/araclar/sahte_sim.py` içindeki `proto_minor` ve `DIALECT_HASH` aynı sırada güncellenmeli.

### 8. Bu bölümde dokunulan dosyalar (Sonnet)

Testler ve düzenekler: `core/test/test_param.c`, `core/test/test_komut.c`, `core/test/test_cerceve.c`, `protocol/ida_link/test/oturum/test_oturum.c`, `protocol/ida_link/test/oturum/test_uctan_uca.c`, `protocol/ida_link/veri/dialect_beklenen.json`, `sim/kopru/test/test_destek.hpp`, `sim/kopru/test/test_oturum.cpp`, `sim/kopru/test/test_ana.cpp`, `sim/kopru/CMakeLists.txt`, `tests/kabul/cekirdek/kabul_cekirdek.c`, `tests/kabul/cekirdek/kabul_belirlenim.c`, `tests/kabul/cekirdek/kabul_daraltma.c`, `tests/kabul/kopru/sahte_kart.hpp`, `tests/kabul/kopru/sahte_kart.cpp`, `tests/kabul/kopru/kabul_zaman.cpp`, `tests/kabul/kopru/CMakeLists.txt`, `tests/kabul/oturum/kabul_oturum.c`, `tests/butunleme/a3_param_zinciri.mjs` (yeni), `tests/butunleme/CMakeLists.txt`, `web/test/bilesik-adim.test.ts` (yeni). Ürün kodu (Sol'un yazdığı) değiştirilmedi.
