# W5-param-zincir raporu — yarıda kesilen parametre zincirinin sonraki yazmaya sızması (AB-277)

| | |
|---|---|
| Görev | `docs/gorevler/W5-param-zincir.md` (AB-277; K4) |
| Yazan | Gemini 4 Neon (komutsuz: yalnız dosya okuma ve rapor yazımı) |
| Seçilen yol | **2. yol — kod yazılmadı; yalnız çekirdek/sözleşme değişikliği önerisi** |
| Değişen dosyalar | Yok (yalnız bu rapor: `docs/gorevler/inceleme/W5-param-zincir-rapor.md`) |
| Derleme / test | **Derlenmedi, test çalıştırılmadı** (komut yasağı ve 2. yol nedeniyle ürün/test dosyası değişmedi) |
| İncelenen dayanaklar | `core/src/param/param_komut.c`, `core/src/param/param.h`, `core/src/param/param.c`, `core/src/cerceve/cerceve.c`, `core/src/cerceve/komut.c`, `core/include/ida/port.h`, `core/src/*/*_param.def`, `core/src/kontrol/kontrol.c`, `core/src/kontrol/tahsis.c`, `core/test/test_param.c`, `tests/kabul/cekirdek/kabul_param.c`, `docs/sozlesmeler/A4-port.md`, `docs/sozlesmeler/A1-kart-baglantisi.md`, `docs/sozlesmeler/A3-web.md`, `protocol/komutlar.json`, `protocol/ida.xml`, `protocol/ayna.json`, `protocol/ida_link/src/ust_esleme.c`, `sim/sunucu/src/bilesik_komut.{hpp,cpp}`, `sim/sunucu/src/sunucu.cpp`, `sim/sunucu/src/a3_baglanti.{hpp,cpp}`, `docs/olcumler/W5-gorev-yukleme-deneme.md`, `docs/gorevler/inceleme/W5-gorev-yukleme-duzeltme-rapor.md` |

---

## 1. Neden 2. yol seçildi (1. yolun dürüst değerlendirmesi)

Görev belgesinin 1. maddesi gereği önce **sözleşmeyi değiştirmeden** çekirdeğin bugünkü kodunda bekleyen değerleri (`p->bekleyen_var[]`) etkisiz kılan bir komut dizisinin ya da durum geçişinin var olup olmadığı incelendi. **Bugünkü çekirdek koduna ve A1/A3/A4 sözleşmelerine göre sözleşmeye uygun, güvenli ve tam bir temizlik yolu yoktur.**

### 1.1 Çekirdeğin bugünkü durumu (`core/src/param/param_komut.c` ve `core/src/cerceve/cerceve.c`)

- **Bekleyen değerin kurulması:** `param_set()` (`core/src/param/param_komut.c:47-48`) yalnız kabul edilen `IDA_CMD_PARAM_SET` komutunda `p->bekleyen.ham[indis] = ham; p->bekleyen_var[indis] = true;` yazar.
- **Reddedilen `PARAM_SET`:** bilinmeyen `id`, tip uyuşmazlığı, aralık dışı değer (`IDA_REASON_PARAM_INVALID`, satır 33–42) ya da silahlıyken `IDA_PCLS_B` (`IDA_REASON_ARMED`, satır 43–46) durumunda yalnız `ret()` ile çıkar; önceki `bekleyen_var[]` bayraklarına dokunmaz.
- **Bekleyen değerin atılması:** `bekleyenleri_at(p)` (`param_komut.c:69-74`) tüm `core/` içinde **yalnız tek yerde**, `commit_karari()` içinde (`param_komut.c:172`) çağrılır. Buna ulaşmanın tek yolu kabul edilen bir çağrıda `IDA_CMD_PARAM_COMMIT` işlenmesidir (`ida_prm_cagri_sonu`, satır 230–244).
- **Öteki komutlar ve durum geçişleri:**
  - `PARAM_GET` (`param_komut.c:54-67`) yalnız yürürlükteki (`p->yururluk`) değeri okur; `bekleyen_var[]`'a dokunmaz.
  - `PARAM_SAVE` (`param_komut.c:101-123, 192-224`) `bekleyen_var[]`'a dokunmaz.
  - `SESSION_END` (`cerceve.c:579-590`) ve `SESSION_START` (`cerceve.c:599-611`) `c->prm`'ye dokunmaz; A4 §3.11 (b3) `SESSION_START`'ta parametrelerin sıfırlanmamasını açıkça kurala bağlar.
  - `DISARM`, `SET_MODE` vb. daraltıcılar `c->prm`'ye dokunmaz.
  - `bekleyen_var[]`'ı temizleyen tek ikinci yer `ida_core_init()` içindeki `memset(c, 0, sizeof(*c))`'dir (`cerceve.c:163`), bu da kartın yeniden başlatılmasını (`REBOOT`, A1-K17) gerektirir; çalışan bir koşuda temizlik adımı değildir.

### 1.2 Aday 1A: Hata yolunda `PARAM_GET` → `PARAM_SET(etkin)` → `PARAM_COMMIT`

Kabul edilmiş her `param_id` için yürürlükteki değeri `PARAM_GET` ile okuyup `PARAM_SET` ile geri yazmak ve ardından "boş etkili" bir `PARAM_COMMIT` göndermek şu nedenlerle hem **sözleşmeye aykırıdır** hem de **kapatılamayan arıza ve yarış durumları taşır**:

1. **A4-K78 yan etkisi (reddedilen komutta kalıcı durum değişimi):**
   - `commit_karari()` (`param_komut.c:179-180`), kabul edilen her `PARAM_COMMIT`'te — bekleyen değerler yürürlüktekilerle aynı olsa ya da hiç bekleyen olmasa bile — `p->commit_uygulandi = true` yapar ve `IDA_LOG_PARAM_COMMIT(arg0 = 1, arg1 = NONE)` günlüğü yazar (`param_komut.c:76-83, 242`).
   - A4-K78 ve A4 §3.17 `PARAM_SAVE` satırına göre (`param_komut.c:206-209`), kart `IDA_RC_PARAM_DEFAULTS` (`param_ok = 0`) ile açıldığında `PARAM_SAVE` ancak init'ten sonra `ACCEPTED` olmuş bir `PARAM_COMMIT` varsa kabul edilir (ve `ARM` engeli kayıt `OK` olunca kalkar).
   - Reddedilmiş bir `param_apply` sonunda gönderilen "temizlik" `PARAM_COMMIT`'i `commit_uygulandi = true` yaparak başarısız bir işlemin yan etkisiyle `PARAM_SAVE` engelini kaldırır ve günlüğe/A6 kaydına sahte bir "parametre uygulandı" (`IDA_LOG_PARAM_COMMIT` `arg0 = 1`) kaydı düşer.

2. **A1-K125 ve A3-K102/K105 ihlali:**
   - A1-K125 (`docs/sozlesmeler/A1-kart-baglantisi.md:898-904`) ve `protocol/komutlar.json:1062-1364`, `param_apply` ve `param_save` için tam ileti dizisini sabitler (`PARAM_SET`, `PARAM_COMMIT` [, `PARAM_SAVE`]; dizide `PARAM_GET` yoktur) ve kuralı açıkça yazar: *"Sim'in ağ geçidi bileşik komutun iletilerini sırayla, her birinin `ACCEPTED` sonucunu aldıktan sonra sıradakini göndererek yürütür; **ilk `ACCEPTED` olmayan sonuçta durur** ve nihai yanıtın `veri`'sinde o sonucu ve başarısız adımın sırasını (`adim`, 0'dan) bildirir."*
   - İlk başarısız adımdan sonra aynı komut altında ek `PARAM_GET` / `PARAM_SET` / `PARAM_COMMIT` çerçeveleri göndermek doğrudan bu kurala aykırıdır; ayrıca emülatör düşürmesi (`LINK_DROPPED`) sonrasında yeni çerçeveler üreterek A3-K102 aşama olaylarını (`yer_istasyonu_komutu`) ve kendiliğinden yeniden denememe ilkesini bozar.

3. **Sözleşmeden bağımsız olarak dahi kapatılamayan yarış ve başarısızlık yolları:**
   - **Zincir ortasında `ARM` (B sınıfı bekleyen parametre):** `arm` genişletici sınıftadır ve `sim/sunucu/src/sunucu.cpp:3824` gereği bileşik komutun arkasında bekletilmez. 0. adım (`IDA_PCLS_B` parametre) silahsızken kabul edilip arada `arm` uygulanırsa ve 1. adım reddedilirse, temizliğin `PARAM_SET(id, etkin_deger)` adımı da `param_komut.c:43-46` gereği `IDA_REASON_ARMED` ile **reddedilir** (yürürlükteki değeri geri yazıyor olsa bile). Bu durumda temizlik `PARAM_COMMIT` göndermezse bekleyen yeni değer sızmaya devam eder; `ARMED` reddi umarak `PARAM_COMMIT` gönderirse arada daraltıcı `disarm` geldiğinde `PARAM_COMMIT` silahsız anına denk gelip **reddedilmiş değeri sessizce uygular**.
   - **Oturum kopması (`LINK_SESSION_END`):** 0. adım kabul edildikten sonra oturum koparsa ağ geçidi temizlik komutu gönderemez. Kart yeniden başlatılmadan yeni oturum kurulduğunda (`SESSION_START`, A4 §3.11 (b3)) `bekleyen_var[]` silinmediği için bekleyen değer yeni oturumdaki ilk `param_apply`'a sızar.
   - **Bağlantı emülatörü kaybı (`LINK_DROPPED`, L1/L2):** A3-K101 gereği temizlik adımları da emülatörden geçer. Herhangi bir temizlik `PARAM_GET` ya da `PARAM_SET` adımı düşerse `PARAM_COMMIT` gönderilemez (aksi halde geri alınmamış değerler uygulanır). Yalnız temizlik `PARAM_COMMIT`'i düşerse, geri yazılmış bir `IDA_PCLS_B` parametresinin `bekleyen_var[i]` bayrağı `true` kalır; `commit_karari()` (`param_komut.c:163-175`) değerin değişip değişmediğine değil yalnız `bekleyen_var[i]` ve `d->cls == IDA_PCLS_B`'ye baktığı için, araç silahlandığında sonraki masum bir `IDA_PCLS_A` `param_apply` komutu `IDA_REASON_ARMED` ile yanlış reddedilir.
   - **Önceden kalmış yabancı bekleyenler:** `PARAM_COMMIT` tüm `bekleyen_var[]` dizisini topluca uygular (`param_komut.c:163-171`). Önceki bir oturum kopmasından ya da başarısız hazırlık oturumundan (A1-K19) kalmış başka bir `param_id` varsa temizlik `PARAM_COMMIT`'i o yabancı değeri uygular.
   - **Sınır ve katalog kısıtı:** `protocol/komutlar.json`'da `param_apply` ve `param_save`'in `sonuc` şemaları `"additionalProperties": false` ile kapalıdır (temizlik başarısızlığını bildirecek alan yoktur); `sim/sunucu/src/sunucu.cpp`'ye dokunmama sınırı nedeniyle `BilesikKomut` içinden A3 olay günlüğüne (`a3_olay`) de kayıt düşülemez.

### 1.3 Aday 1B: Kasıtlı grup denetimi ihlaliyle reddedilen `PARAM_COMMIT` tetiklemek

`commit_karari()` (`param_komut.c:172, 176-178`) `ida_prm_grup(&aday) != 0u` olduğunda `bekleyenleri_at(p)` çağırıp `PARAM_INVALID` döner (dolayısıyla `yururluk` ve `commit_uygulandi` değişmez). Ancak bu yol da geçersizdir:

- Çekirdekteki bütün grup denetimleri (`cerceve.c:21` `T_lag_clear ≤ T_lag_set`, `kestirim_param.def` `KES_N_RED < KES_N_RESET`, `gorev_param.def` `BATT_KRIT_V < BATT_DUSUK_V` ve `GCS_KAYIP_MS < GCS_KAYIP2_MS`, `kontrol/tahsis.c` itici geometrisi/şekil polinomu, `atis_param.def`) **`IDA_PCLS_B`** parametreleri üzerindedir; araç silahlıyken `PARAM_SET` reddedileceğinden grup ihlali kurulamaz.
- Parametre tablosu ve grup koşulları sözleşmenin parçası değil çekirdek uygulamasıdır (A4 §1.3). Ayrıca grup ihlalini kuracak yapay `PARAM_SET` emülatörde düşerse ardından gelen `PARAM_COMMIT` gerçek bekleyen değerleri sessizce uygular; A1-K125 ihlali, sahte `cnt.cmd_rejected` artışı ve sahte `IDA_LOG_PARAM_COMMIT` günlüğü de cabasıdır.

---

## 2. Öneri (2. yol): en dar çekirdek ve sözleşme değişikliği

Aşağıda mimar kararı için iki seçenek sunulmuştur. **Seçenek A** bütün sızıntı yollarını (emülatör kaybı, oturum kopması, `CALL_REJECTED`, `LINK_BAD_FIELD`, çekirdek `PARAM_SET` reddi, `ARM` yarışı) eksiksiz kapatır ve mevcut hiçbir çekirdek testini kırmaz. **Seçenek B** tel/başlık değişmeden en dar geçici yama olarak yalnız çekirdek reddi ve oturum sonunu kapatır, ancak emülatör/bağlantı kaybı yollarını açık bırakır ve mevcut bir birim testini değiştirir.

### 2.1 Önerilen (Seçenek A — tam kapatma, A4 1.1 / A1 1.1): `IDA_CMD_PARAM_DISCARD` + `SESSION_END` temizliği

**Tasarım özeti:**
Görev yüklemesindeki `MISSION_BEGIN` (A4-K51) ile aynı mimari ilke: her parametre yazma zinciri, önce çekirdekteki olası bütün eski bekleyenleri kesin olarak temizleyen tek, idempotent, nötr bir komutla başlar.

1. **Yeni nötr komut `IDA_CMD_PARAM_DISCARD` (`17u`):**
   - **A4 (`core/include/ida/port.h`, `core/src/param/param_komut.c`, `core/src/cerceve/komut.c`):**
     - `#define IDA_CMD_PARAM_DISCARD 17u` (nötr sınıf; `ida_cmd_t.u` içinde etkin üye yok, A4 §3.14).
     - Sonuç türü: `IDA_RES_ACK` (`IDA_ACK_ACCEPTED` / `IDA_REASON_NONE`).
     - Davranış: `bekleyenleri_at(p)` çağırır. Silahlıyken de kabul edilir (etkin `yururluk` kümesine dokunmaz, yalnız uygulanmamış `bekleyen_var[]` bayraklarını temizler). `p->commit_uygulandi`'yi değiştirmez (A4-K78 korunur). `IDA_LOG_PARAM_COMMIT` üretmez.
     - Aynı çağrıda başka `PARAM_*` komutlarıyla birlikte gelirse: `cmds[]` sırasıyla `param_set` gibi hemen işlenir (çağrıda kendinden önce gelen `PARAM_SET`'leri atar, sonrakileri bırakır); `PARAM_COMMIT` çağrı sonunda değerlendirildiği için aynı çağrıda `PARAM_DISCARD` + `PARAM_SET(x)` + `PARAM_COMMIT` sırası yalnız `x`'i uygular.
   - **A4 (`core/src/cerceve/cerceve.c`, `SESSION_END`):**
     - Oturum sonu daraltma adımında (`(b)`, `plat.link_event == IDA_LINKEV_SESSION_END`) `ida_prm_bekleyenleri_at(&c->prm)` çağrılır (yalnız `bekleyen_var[]` temizlenir; yürürlükteki `yururluk`, `param_ok`, `commit_uygulandi` ve `kayit_gen` değişmez). Böylece oturum kopması bekleyen artık bırakmaz.
   - **A1 (`protocol/ida.xml`, `protocol/ayna.json`, `protocol/ida_link/src/ust_esleme.c`):**
     - `IDAW_CMD_TYPE` numaralandırmasına `<entry value="17" name="IDAW_CMD_TYPE_PARAM_DISCARD">` (`CMD_SIMPLE`, `arg = 0`, `[sinif: notr]`) eklenir.
     - `protocol/ayna.json` içine `IDAW_CMD_TYPE_PARAM_DISCARD` ↔ `IDA_CMD_PARAM_DISCARD` eşlemesi eklenir.
     - `protocol/ida_link/src/ust_esleme.c`: `simple_turu_gecerli()` içine `IDA_CMD_PARAM_DISCARD` eklenir (`ust_esl_komut()` `default:` dalından zaten `UST_KOMUT_OLAGAN` döner).
   - **A1 katalog ve ağ geçidi (`protocol/komutlar.json`, `sim/sunucu/src/bilesik_komut.cpp`):**
     - `param_apply` adım dizisi: `PARAM_DISCARD`, `n` adet `PARAM_SET`, `PARAM_COMMIT` (`a1.tur`: `["IDAW_CMD_TYPE_PARAM_DISCARD", "IDAW_CMD_TYPE_PARAM_SET", "IDAW_CMD_TYPE_PARAM_COMMIT"]`, yinelenen dizin `1`; `adim` üst sınırı `0–998`).
     - `param_save` adım dizisi: `PARAM_DISCARD`, `n` adet `PARAM_SET`, `PARAM_COMMIT`, `PARAM_SAVE` (`a1.tur`: `["IDAW_CMD_TYPE_PARAM_DISCARD", "IDAW_CMD_TYPE_PARAM_SET", "IDAW_CMD_TYPE_PARAM_COMMIT", "IDAW_CMD_TYPE_PARAM_SAVE"]`, yinelenen dizin `1`; `adim` üst sınırı `0–999`).
     - Hazırlık oturumu (`A1-K19`, `sim/sunucu/src/sunucu.cpp` `hazirlik`) da isterse başa tek bir `PARAM_DISCARD` ekleyebilir (hazırlık zaten yeni açılmış kartta ya da yeni oturumda koşar; `SESSION_END` temizliğiyle de korunur).
     - `BilesikKomut` (`sim/sunucu/src/bilesik_komut.cpp`): `adim_ == 0` için `IDA_CMD_PARAM_DISCARD` gönderir, `1..adet` için `PARAM_SET`, sonrası `PARAM_COMMIT` (ve `param_save`'de `PARAM_SAVE`). **Hata yolunda ek temizlik adımı gerekmez**: ilk `ACCEPTED` olmayan sonuçta durma kuralı (A1-K125) aynen korunur!

**Neden hata sonunda değil zincir başında (0. adım) göndermek kesin çözümdür?**
- Zincir #1 hangi katmanda kırılırsa kırılsın (`PARAM_SET` çekirdek reddi, emülatörde `LINK_DROPPED`, kart tamponunda `A4-K105` `LINK_DROPPED`, `ida_link` `LINK_BAD_FIELD`, `CALL_REJECTED`, `LINK_SESSION_END`, silahlanma yarışı):
  - Zincir #2'nin 0. adımı `PARAM_DISCARD` karta ulaşıp `ACCEPTED` dönmeden hiçbir `PARAM_SET` ve `PARAM_COMMIT` gönderilmez.
  - `PARAM_DISCARD` emülatörde düşerse zincir #2 0. adımda (`LINK_DROPPED`) durur ve `PARAM_COMMIT` yine gönderilmez.
  - Zincir #2 `params: []` ile boş `param_save` olsa bile önce `PARAM_DISCARD` gittiği için önceki başarısız zincirin bekleyenlerini kazara uygulamaz ve kaydetmez.
  - Zincir #1 sırasında `IDA_PCLS_B` bekletilmiş ve sonra araç silahlanmış olsa bile, zincir #2 (`IDA_PCLS_A`) başındaki `PARAM_DISCARD` silahlıyken kabul edilip eski B sınıfı bayrağını temizler; ardından A sınıfı yazım sorunsuz uygulanır.

**Etkilediği sözleşme maddeleri (Seçenek A):**
- **A4 (`docs/sozlesmeler/A4-port.md`):**
  - `IDA_PORT_VERSION_MINOR`: `0 → 1` (A4-K02, §3.13; yeni komut türü eklenmesi geriye uyumlu ekleme / küçük sürüm artışıdır).
  - §3.4 `ida_cmd_t.type` aralığı (`1–16` → `1–17`) ve tablo (`PARAM_DISCARD` (17), nötr).
  - §3.14 birlik seçicisi (`PARAM_DISCARD`: etkin üye yok).
  - §3.17 kapalı tablo (`PARAM_DISCARD` satırı: kendi ret koşulu yok → `ACCEPTED`).
  - A4-K81 (bekleyen değerlerin `PARAM_COMMIT` yanında `PARAM_DISCARD` ve `SESSION_END` ile atılması).
  - A4-K73 (`SESSION_END` etkilerine "bekleyen parametre değerleri atılır; yürürlükteki değerler ve `param_ok` değişmez" cümlesinin eklenmesi).
  - `core/include/ida/port.h`: `IDA_PORT_VERSION_MINOR = 1u`, `IDA_CMD_PARAM_DISCARD = 17u`.
- **A1 (`docs/sozlesmeler/A1-kart-baglantisi.md`):**
  - `proto_minor`: `0 → 1` (§3.1; `dialect_hash` §3.2 yeniden hesaplanır).
  - §3.6 `IDA_CMD_SIMPLE` satırı (`type` listesine `17` eklenir) ve Komut sınıfları tablosu (`PARAM_DISCARD`, nötr).
  - A1-K03 (`protocol/ayna.json` girdi sayısı `136 → 137`).
  - A1-K125 bileşik komut tablosu (`param_apply` ve `param_save` için 0. adım `PARAM_DISCARD`, yinelenen dizin `1`, `adim` üst sınırları `998` / `999`) ve `protocol/komutlar.json`.
- **A3 (`docs/sozlesmeler/A3-web.md`) ve A6:**
  - A3 HTTP/WebSocket şeması ve `a3_surumu` **değişmez** (`GET /api/v1/yer_istasyonu/komutlar` doğrudan `protocol/komutlar.json`'ı sunar; `veri` alan kümesi aynıdır, yalnız `adim` sayısal üst sınırı katalogda 1 artar ve `param_apply` için ilk `PARAM_SET` artık `adim = 1`, `PARAM_COMMIT` `adim = n + 1` olur).
  - Web paneli yalnız `adim` sayısını gösteriyorsa (ya da 0. adımı `PARAM_DISCARD` olarak yorumluyorsa) küçük uyum denetimi gerekir.

**Geriye uyum (Seçenek A):**
- **El sıkışma koruması:** `proto_minor`, `port_minor` ve `dialect_hash` değiştiği için yeni sim sunucusu ile eski kart yazılımı sessizce yanlış çalışmaz; A1-K14 el sıkışmada `REJECT_PROTO` / `REJECT_DIALECT` / `REJECT_PORT` ile açıkça reddeder. Kart imajının yeniden derlenip yüklenmesi gerekir.
- **Parametre bloğu (`param_schema_hash`, flash):** **DEĞİŞMEZ.** Kalıcı bellekteki parametre bloğu geçerliliğini korur.
- **Mevcut çekirdek testleri:** `core/test/test_param.c` (özellikle `test_set_get_commit` satır 373–431) ve `tests/kabul/cekirdek/kabul_param.c` **hiç kırılmadan geçer** (eski komutların davranışı değişmez).
- **Kayıtlı A6 tekrarları:** `tekrar_girdi_sil` / `tekrar_yeniden_kurma` eski 1.0 kaydında `PARAM_DISCARD` olmadığı için çekirdek o kaydı eski gibi oynatır; yalnız sürüm/özet denetimi (A3-K68) sürüm farkını bildirir.

---

### 2.2 Alternatif (Seçenek B — en dar telsiz değişiklik, A4 1.0.3 küçük sürüm notu; SINIRLI kapatma)

Tel biçimi (`protocol/ida.xml`, `dialect_hash`), `port.h` sürümü ve `protocol/komutlar.json` dondurulmuş 1.0'da bırakılmak istenirse:

- **Değişiklik (yalnız `core/` ve A4 1.0.3 notu):**
  1. `core/src/param/param_komut.c` (`param_set`): reddedilen her `PARAM_SET` (`PARAM_INVALID` veya `ARMED`) `bekleyenleri_at(p)` çağırır.
  2. `core/src/cerceve/cerceve.c` (`SESSION_END`): `SESSION_END`'de `bekleyenleri_at(&c->prm)` çağrılır.
  3. A4-K81 ve A4-K73'e 1.0.3 notu eklenir (A1 ve A3 değişmez).
- **Artısı:** `port.h`, `ida.xml`, `dialect_hash`, `komutlar.json`, `ida_link` ve `sim/sunucu` değişmez; el sıkışma sürümü 1.0 kalır (yine de çekirdek değiştiği için kartın yeniden flaşlanması gerekir).
- **Eksileri (neden tam çözüm değil):**
  1. **Mevcut birim testini kırar:** `core/test/test_param.c:378-412` (`test_set_get_commit`) aynı çağrıda geçerli `PARAM_SET(0x0101 = 25)` ardından tip uyuşmazlığından reddedilen `PARAM_SET(0x0106, U32)` verip sonraki `PARAM_COMMIT`'te `0x0101 = 25`'in uygulanmasını doğrulamaktadır. Seçenek B bu testi ve A4-K81'in mevcut tekil `PARAM_SET` anlamını değiştirir (test güncellenmelidir).
  2. **`core/`'a ulaşmayan yarıda kesilmeleri KAPATMAZ:** bağlantı emülatörü düşürmesi (`LINK_DROPPED`, L1/L2 profilleri), kart platformu erteleme tamponu taşması (`A4-K105` / `LINK_DROPPED`), dönüştürücü reddi (`LINK_BAD_FIELD`, A1-K64) ve reddedilen çağrı (`CALL_REJECTED`, A4-K114) durumlarında başarısız `PARAM_SET` çekirdekte `param_set()`'e hiç girmediği için önceki kabul edilmiş değerler **yine sızar**.

Bu karşılaştırma nedeniyle mimar onayına **Seçenek A (`IDA_CMD_PARAM_DISCARD` + `SESSION_END` temizliği)** birincil öneri, **Seçenek B** ise yalnız tel dondurması 1.0'da korunacaksa bilinen sınırlarıyla geçici dar seçenek olarak sunulur.

---

## 3. Doğrulama durumu ve Sonnet'in denemesi gereken senaryo

- **Bu işte kod yazılmadı, derleme ve test yapılmadı.** Bugünkü çalışma ağacında (2. yol seçildiği için) AB-277/K4 sızıntısı aynen sürmektedir.
- Mimar Seçenek A (veya Seçenek B) için uygulama görevini açtıktan sonra Sonnet'in denemesi gereken kabul/elle deneme senaryoları:

1. **Temel AB-277/K4 senaryosu (görev belgesi):**
   - Silahsızken `param_get(0x0546)` → başlangıç değerini oku (`0,8`).
   - `param_apply([0x0546 = 0,7 (F32, geçerli), 0xFFF0 = 0 (U32, geçersiz kimlik)])` → `REJECTED`, `reason = 5` (`PARAM_INVALID`), `adim` = geçersiz öğenin adımı (Seçenek A'da `2`, Seçenek B'de `1`).
   - `param_get(0x0546)` → `0,8` (henüz uygulanmadı).
   - İlgisiz `param_apply([0x0547 = 0,5 (F32)])` → `ACCEPTED`, `adim = null`.
   - `param_get(0x0546)` → **`0,8` kalmalı** (`0,7`'ye sızmamalı); `param_get(0x0547)` → `0,5`.
2. **Emülatör kaybı senaryosu (yalnız Seçenek A kapatır):**
   - L1 profilinde 2 geçerli öğeli `param_apply([0x0546 = 0,7, 0x0547 = 0,5])` 2. öğede `LINK_DROPPED` (128) alana dek dene; ardından ilgisiz `param_apply([0x0548 = 0,2])` (`ACCEPTED`) → `0x0546` değişmemiş (`0,8`) olmalı.
3. **B sınıfı + silahlanma senaryosu (Seçenek A):**
   - Silahsızken `[B_param = geçerli_yeni, 0xFFF0 = geçersiz]` → ret; ardından `arm`; ardından `param_apply([0x0547 = 0,5])` (A sınıfı) → `ACCEPTED` olmalı (`ARMED` ile yanlış reddedilmemeli) ve `B_param` değişmemiş kalmalı.
4. **A4-K78 yan etkisi yokluğu:**
   - `param_ok = 0` (bloksuz init) durumunda başarısız `param_apply([0x0546 = 0,7, 0xFFF0])` → ret; hemen ardından doğrudan `PARAM_SAVE` (commit'siz çekirdek çağrısı) → hâlâ `REJECTED` / `PARAM_INVALID` olmalı (`commit_uygulandi` sahte olarak `true` yapılmamış olmalı).
5. **Boş `param_save` sızıntı yokluğu (Seçenek A):**
   - Başarısız `param_apply([0x0546 = 0,7, 0xFFF0])` ardından `param_save([])` → `ACCEPTED`; `param_get(0x0546)` → `0,8` kalmalı.
