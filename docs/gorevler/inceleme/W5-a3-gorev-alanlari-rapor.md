# W5-a3-gorev-alanlari — uygulama raporu

| | |
|---|---|
| İş | A3 1.0.4 / A6 1.0.2: `yuk_kart_durum` yükünün sonuna görev durumu ve etkin görev öğesi (mimar kararı W5-K73) |
| Tarih | 2026-12-01 |
| Yazan | `ida-kritik-uygulayici` (Fable); işi Codex `gpt-6.2-sol` başlatmış, yarıda kalmıştı |
| Dal | `claude/fable-improvements-review-124bc4` (commit atılmadı) |
| Sınıf | Emniyet zincirine dokunmaz (acil durdurma, silahlandırma, atış izni yolları ve `core/` değişmedi) |
| Sınama | Test yazılmadı, değiştirilmedi, koşturulmadı (K35). Aşağıdaki çalıştırmalar elle denemedir, kabul testi değildir |

## 1. Eklenen alanlar

`yuk_kart_durum` yükünün sonuna, var olan 12 alandan sonra, bu sırayla:

| Alan | Tip | Değerler | "Yok" | Kaynak |
|---|---|---|---|---|
| `gorev_durumu` | u8 | 0=IDLE, 1=LOADED, 2=RUNNING, 3=PAUSED, 4=COMPLETE, 5=ABORTED | 255 | A1 `IDA_STATUS.mission_state` (A4 `IDA_MS_*`), dönüşümsüz |
| `gorev_ogesi` | u16 | tipin aralığı; sıfır tabanlı öğe sırası | yok (ayrı değer tanımlı değil) | A1 `IDA_STATUS.mission_item`, dönüşümsüz |

- Yük boyu 68 bayttan 71 bayta çıktı (küçük uçlu, doldurmasız: `gorev_durumu` 68. bayt, `gorev_ogesi` 69–70. baytlar). 71 bayt gerçek sunucunun çerçevesinde ölçüldü (bkz. §5).
- Bu yükü taşıyan iki kanal: `kart/durum` (kimlik 11) ve `yer_istasyonu/durum` (kimlik 12); ikisinin `kanal_surumu` değeri 2 oldu. İkisi de A6 ile ortaktır.
- **İlk `IDA_STATUS` gelmeden önce:** `gorev_durumu` = 255 ("yok"), `gorev_ogesi` = 0. Koşul `kip` ve `silahli` alanlarınınkiyle aynıdır (`kopru::KartDurum::var`). Üretilen C++ yapısında `gorev_durumu`'nun ilk değeri "yok" olduğu için sunucuda ek kod gerekmedi.
- **`gorev_ogesi` için "yok":** ayrı bir değer yoktur; `gorev_durumu` "yok" iken alan anlamsızdır ve 0 yazılır. A3'ün "yok" kümesinde u16 için bir değer bulunmuyor (`0xFFFF` yalnız A6'ya özgü yüklerde var); bir tane eklemek üç üreteci ve çözücüleri değiştirmeyi gerektirirdi.
- Öteki durumlardaki `gorev_ogesi` değeri kartın bildirdiğidir; A3 notunda bağlayıcı olmayan bilgi olarak yazıldı: bugünkü çekirdekte `IDLE`/`LOADED`'da 0, `COMPLETE`'te son öğe, `ABORTED`'da görevin kesildiği öğe (kaynak: `core/src/gorev/gorev_yukle.c`, `gorev_yurut.c`; okundu, değiştirilmedi).

## 2. Sürüm kararı ve dayandığı kurallar

| Numara | Önce | Sonra | Kural |
|---|---|---|---|
| A3 tel sürümü (`a3_surumu`) | `1.0` | `1.1` | A3-K13 (sürüm `büyük.küçük`), A3-K14 (var olan yükün sonuna alan eklemek küçük sürüm artışıdır) |
| `kart/durum`, `yer_istasyonu/durum` `kanal_surumu` | 1 | 2 | A3-K14 ("o kanalın `kanal_surumu` bir artar"), A3-K23 |
| A6 dosya sürümü (`a6_surumu`) | `1.0` | `1.1` | A6-K47 (aynı kural; "A3 ile ortak kanallarda `kanal_surumu` A3 ile birlikte değişir") |
| A3 belge sürümü | 1.0.3 | 1.0.4 | Görev belgesi |
| A6 belge sürümü | 1.0.1 | 1.0.2 | Belgedeki sürüm notu kalıbı |
| HTTP taban yolu, WebSocket alt protokolü | `/api/v1`, `ida-a3.v1` | değişmedi | Büyük sürüm değişmedi |

Sol'un tel sürümünü `1.1`'e ve iki kanalın sürümünü 2'ye çıkarması kurallara uygundu; korundu. Eksik olan A6 tarafıydı ve sonuçların izlenmesiydi:

- **Eski panel (1.0) ↔ yeni sunucu (1.1):** A3-K15'e göre bağlanır, küçük sürüm ve katalog özeti farkını uyarı olarak gösterir. 2. sürüm çerçevesinde ilk 12 alanı okur, sondaki 3 baytı yok sayar (A3-K19). Eski istemci kodu okunarak doğrulandı (çözücü fazla baytı denetlemiyor; `web/test/bozuk.test.ts`'te bunun testi var); eski panel derlenip çalıştırılmadı.
- **Yeni panel (1.1) ↔ eski sunucu (1.0):** bağlanır, uyarı gösterir; 1. sürüm çerçevesinde iki alan "yok" sayılır (§3 madde 3). Elle kurulmuş baytlarla denendi (§5).
- **Katalog özeti:** `sha256:9195d0f3…0488` → `sha256:8d3ab164…6824` (dosya baytlarının SHA-256'sı; A3-K16).
- **A6 açılış üst verisi:** `a3_surumu` ve `a6_surumu` artık `1.1` yazılıyor (ikisi de üretilen sabitlerden).
- **Var olan kayıtlar:** `a6_surumu = 1.0` dosyalar okunur (aynı büyük sürüm; A6-K48). Bu dosyalardaki `kanal_surumu` 1 `kart/durum` iletilerinde iki yeni alan `null` döner; şema karşılaştırması yalnız aynı `kanal_surumu`'nda yapıldığı için (A6-K49) kanal "okunmaz" olmaz. Denendi (§5).
- **`GET /surum` yanıtındaki `a6_surumu`:** `sim/a3/src/cekirdek.cpp`'de elle yazılmış `"1.0"` idi; Sol'un değişikliğiyle kayıt `1.1` yazarken uç `1.0` bildirecekti. Adlandırılmış sabite alındı ve derleme zamanında kayıt kitaplığının sabitiyle eşitliği denetleniyor (§3 madde 5).

## 3. Sol'un bıraktığında değiştirilenler ve geri alınanlar

1. **A3 belgesi, "Sürüm geçmişi" paragrafı özgün hâline döndürüldü.** Sol, dondurulmuş belgedeki `1.0.x` tanımı paragrafını yeniden yazmıştı ("Var olan maddelerin metni … değişmez", "1.0.x onu değiştirmez", "bu sürümde yapılmayanlar …" cümleleri düşmüştü). Paragraf `git diff`'teki eski metne bayt bayt döndürüldü; açıklama sona eklenen "1.0.4 ve tel sürümü" notuna taşındı. `git diff`'te A3 ve A6 belgelerinden silinen tek satır, her sürümde güncellenen baş tablodaki "Sürüm" satırıdır; o satır önceki sürümlerin kalıbıyla yeniden yazıldı (Sol 1.0.2/1.0.3 tarihlerini birleştirmiş ve kalıbı değiştirmişti).
2. **`gorev_durumu`'na "yok" değeri (255) verildi.** Sol'da alanların "yok" değeri yoktu; ilk `IDA_STATUS`'tan önce `IDLE`/0 yazılıyor ve yokluk `kip` alanından çıkarılıyordu. Bu, "görev boşta" ile "kart henüz bildirmedi" durumlarını alanın kendisinde ayırt edilemez bırakıyordu ve panelde alanlar arası bir bağımlılık (`kip !== null`) gerektiriyordu. Aynı yükteki `kip` ve `atis/durum.fc_durumu` kalıbı izlendi (`degerler` + `yok_degeri: "255"`).
3. **İstemci çözücüsündeki elle yazılmış özel durum kaldırıldı** (`web/src/a3/cerceve.ts`). Sol `yukCoz`'a `yuk_kart_durum` adını ve iki alan adını gömmüş, `bilinen` parametresini silmiş, varsayılan sürümü yük adına göre seçmişti. Yerine genel kural yazıldı: "1. sürümden sonra eklenen alanlar" tablosu (`SURUM_EKLERI`: yük → `kanal_surumu` → o sürümde eklenen ilk alan). Çerçevenin sürümünden sonra eklenmiş alanlar okunmaz, `eksik` listesine girer; değerleri "yok" değeri tanımlı alanda `null`, tanımsız alanda tipin boş değeridir. Çerçevenin kendi sürümünde bulunması gereken bir alan eksikse çerçeve eskisi gibi bozuktur (A3-K25); `kanal_surumu` 0 bozuktur. Tablo eskirse iki yerde yakalanır: tip denetimi (`kanal_surumu` 1 olmayan her kanalın yükü tabloda olmalı; yanlış alan adı derlenmez — ikisi de bilerek bozularak denendi) ve modül yüklemesindeki tutarlılık denetimi.
4. **A3 yük tablosundaki iki satır ve not yeniden yazıldı** (Sol'un henüz commit edilmemiş eklemesi): aralık sütunu öteki satırların kalıbına getirildi (`…; yok: 255`, `tipin aralığı`); not kaynağı (W5-K73, `W5-web-gorev-rapor.md`), bayt boylarını, "yok" kuralını, uyum davranışını, `yer_istasyonu/durum`'u ve A6'yı söylüyor.
5. **`GET /surum` → `a6_surumu`:** `a3::kBildirilenA6Surumu` sabiti (`sim/a3/include/ida/a3/sunucu.hpp`) ve `sim/sunucu/src/kayit_baglanti.cpp`'de `static_assert(a3::kBildirilenA6Surumu == kayit::kA6Surumu)`. Web sahte sunucusundaki aynı değer de `1.1` yapıldı.
6. **Harita paneli** (§6) ve **sahte A3 sunucusu:** Sol'un sahte değerleri zaman eşiğine (`olcumT < 3e9`) bağlıydı; araç durumuna bağlandı (silahlanmadan önce LOADED, sonra RUNNING, yüzeye çıkış bitince COMPLETE; sıra son öğede kalır).
7. **Korunanlar (denetlendi, değişmedi):** `sim/kopru` değişikliği yalnız `KartDurum`'a iki alan ve `IDA_STATUS` işleyicisinde iki atamadır; alan reddi (`alan_ret`), oturum denetimi, olay ve kabul yollarına dokunmuyor (yalnız açıklama satırı eklendi). `sim/sunucu/src/sunucu.cpp`'de iki atama `kb.durum.var` dalının içinde. `kayit_baglanti.cpp`'de `uv.a3_surumu = a3::kA3Surumu` doğru. `a3-kanallar.json`'da `$id`, `surum` → `1.1` ve `belge_durumu` → `1.0.4` korundu; A6'da karşılıkları `1.1` ve `1.0.2` yapıldı (`belge_durumu` 1.0.1–1.0.3 boyunca `1.0-aday` kalmıştı; dosya zaten değiştiği için güncellendi).

`yer_istasyonu/durum` yolu: `kart_yayinla` aynı `yuk_kart_durum` yapısını `emu_asagi`'ye verir; emülatör yapıyı değer olarak bekletip `yer_istasyonu/durum` olarak yayınlar. İki alan ek kod olmadan taşınır. Emülatörün çerçeve boyu modeli (`durum_cerceve_boyu`) A1 çerçevesine bağlıdır, değişmedi. Bu yol kod okunarak doğrulandı; çalıştırılmadı (§8).

## 4. Dokunulan ve yeniden üretilen dosyalar

Elle değişen: `docs/sozlesmeler/A3-web.md`, `docs/sozlesmeler/A6-kayit.md`, `docs/sozlesmeler/sema/a3-kanallar.json`, `docs/sozlesmeler/sema/a6-kanallar.json`, `sim/a3/include/ida/a3/sunucu.hpp`, `sim/a3/src/cekirdek.cpp`, `sim/kopru/include/ida/kopru/kopru.hpp`, `sim/kopru/src/kopru.cpp` (Sol'un iki satırı; değişmedi), `sim/sunucu/src/kayit_baglanti.cpp`, `sim/sunucu/src/sunucu.cpp`, `web/src/a3/cerceve.ts`, `web/src/paneller/harita.ts`, `web/arac/sahte-a3/dunya.ts`, `web/arac/sahte-a3/sunucu.ts`.

Araçla yeniden üretilen:

- `web/src/a3/katalog.ts` — `node web/arac/uret-katalog.mjs` (Sol'un bıraktığı kopya eski özetle kalmıştı; `--denetle` "güncel değil" diyordu). Üreteç değişmedi.
- `build/host-release/sim/a3/uretim/…/yukler.{hpp,cpp}` (`sim/a3/arac/uret_katalog.py`) ve `build/host-release/sim/kayit/uretim/…/yukler.{hpp,cpp}` (`sim/kayit/arac/uret_kayit.py`) — CMake derlemesinde; depoya girmez. Üreteçler değişmedi.

A6 şemasındaki `yuk_kart_durum` alanları A3 şemasındakiyle derin eşittir (kayıt üreteci bunu derlemede denetliyor; ayrıca Python ile bütün ortak yükler karşılaştırıldı).

## 5. Derleme ve çalıştırma sonuçları

Hepsi: ölçüm, SIL, bu Mac (Apple Silicon); tek koşu; kabul testi değil.

- `cmake --build build/host-release --target ida_sim ida_sil`: hata 0, derleyici uyarısı 0. Bağlayıcının `libzstd` macOS sürüm uyarıları sürüyor (20 satır; tabanda da var). `ida_kayit_dok`, `ida_a3_test`, `ida_kayit_test`, `ida_sunucu_test`, `ida_a3_sahte` de derlendi (yalnız derleme; testler koşturulmadı).
- `cd web && npm run denetle`: temiz. `node web/arac/uret-katalog.mjs --denetle`: "katalog.ts güncel (sha256:8d3ab164…6824)". `npm run derle`: `dist/` yazıldı (26 dosya).
- `ida_sim --senaryo scenarios/gorev-havuz-3b.toml --csv … --kayit-dizini …`: çıkış kodu 0; "görev tamamlandi"; "parti 48122, kaçırılan 0 … çalıştırma geçersiz 0x0". CSV, bu değişiklikten önce derlenmiş ikilinin (`build/ida_sim_ekran`; kaydına `a3_surumu = 1.0`, `kart/durum v1` yazıyor) aynı senaryodaki CSV'siyle bayt bayt aynı (12 302 830 bayt).
- **A6 kaydı** (`ida_kayit_dok`): durum sağlam, uyarı 0; açılış üst verisi `a3_surumu = 1.1`, `a6_surumu = 1.1`; `kart/durum v2`, 12 001 ileti. İki alan koşu boyunca değişiyor (log zamanı; geçişler):

  | t (s) | `gorev_durumu` | `gorev_ogesi` |
  |---|---|---|
  | 0,00 | 0 IDLE | 0 |
  | 1,12 | 1 LOADED | 0 |
  | 10,52 | 2 RUNNING | 0 |
  | 30,82 | 2 | 1 |
  | 39,82 | 2 | 2 |
  | 49,42 | 2 | 3 |
  | 71,72 | 2 | 4 |
  | 80,62 | 4 COMPLETE | 4 |

  Örnek sayıları: (0,0) 56; (1,0) 470; (2,0) 1015; (2,1) 450; (2,2) 480; (2,3) 1115; (2,4) 445; (4,4) 7970. Senaryonun beş öğesiyle (0…4) ve sim'in "görev tamamlandi" özetiyle tutarlı.
- **Eski kayıt, yeni okuyucu:** değişiklik öncesi ikiliyle alınan kayıt (`a6_surumu = 1.0`, `kart/durum v1`, 12 001 ileti) yeni `ida_kayit_dok` ile okundu: sağlam, uyarı 0; `gorev_durumu` ve `gorev_ogesi` `null`.
- **Gerçek sunucu → panelin A3 istemcisi** (geçici Node betiği; `ida_sim --a3-port 0 --a3-bekle`, panelin `web/src/a3` kitaplığı, hız çarpanı 8): `GET /surum` `a3_surumu = 1.1`, `a6_surumu = 1.1`, katalog özeti istemcininkiyle eşit, uyarı 0; 455 `kart/durum` çerçevesi, hepsi `kanal_surumu` 2 ve `yuk_uzunlugu` 71; `eksik` ve `gecersiz` boş; geçişler kayıttakiyle aynı sırada (1/0 → 2/0 → 2/1 → 2/2 → 2/3 → 2/4 → 4/4).
- **İstemci çözücüsü, elle kurulmuş baytlarla** (kodlayıcıdan bağımsız; geçici betik): v2/71 bayt → değerler doğru (iki kanalda da); v1/68 bayt → iki alan `eksik`, `gorev_durumu` `null`; v3/76 bayt → fazla baytlar yok sayıldı; v2/68, v2/70, v1/64 ve v0 → bozuk; `gorev_durumu` 255 → `null`; 9 → `gecersiz`.
- **Harita paneli, sahte A3 sunucusuyla, uygulamanın yerleşik tarayıcı bölmesinde:** özet "Yürütülüyor · öğe 2 / 6 · yol noktası · hedef derinliği 3,0 m"; etkin yol noktası vurgulu ve araçtan ona çizgi var; geride kalan yol noktaları soluk; bitişte "Tamamlandı · öğe 6 / 6"; çalıştırmalar arasında "Görev planı · 6 öğe · İlerleme verisi yok"; sunucu kapatılınca "Görev planı · Bağlantı yok". Konsolda hata yok. Bu, kullanıcının Chrome'unda yapılmış elle deneme değildir.

Geçici betikler ve çıktılar oturumun geçici dizininde kaldı, depoya girmedi.

## 6. Harita paneli (`web/src/paneller/harita.ts`)

- Etkin öğe yalnız `RUNNING` ve `PAUSED`'da gösterilir. Hedefi haritada çizilebiliyorsa (`frame = LOCAL`) daire büyür ve vurgu rengine geçer; birleşik kümede etkin öğe varsa küme vurgulanır ve ortasında etkin öğenin numarası yazar. Araçtan etkin hedefe ince çizgi çizilir. Çizilemeyen öğe (`DIVE_TO`, `SURFACE`; `frame = NONE`) yalnız özet satırında görünür.
- Geride kalan yol noktaları soluklaşır: `COMPLETE`'te hepsi; `RUNNING`/`PAUSED`/`ABORTED`'da bildirilen sıradan öncekiler. Küme, yalnız bütün üyeleri geride kaldıysa soluklaşır.
- Özet satırı: durum (Boşta, Yüklendi, Yürütülüyor, Duraklatıldı, Tamamlandı, İptal edildi), "öğe i / N", öğe türü (Türkçe: yol noktası, dalış, yüzeye çıkış, bekleme, hat taraması, nokta taraması, GNSS bekleme; bilinmeyen tür olduğu gibi) ve hedef derinliği. Derinlik yalnız `depth` alanı hedef olan türlerde yazılır (A1 Tablo 3.6a: `SURFACE` ve `WAIT_GNSS`'te alan 0'dır).
- Boş durumlar: veri yokken "Görev planı · N öğe · İlerleme verisi yok"; plan yokken "Görev planı yok" (kart bir durum bildiriyorsa ", kart: …"); bildirilen sıra planın dışındaysa "senaryo planında yok".
- Sol'dan farklar: `kip`'e bakan "veri var" koşulu kalktı (`gorev_durumu` `null` ise veri yok; `eksik` listesine ayrıca bakmak gerekmiyor); `tamamlanan` hesabı ayrı işleve alındı; sıra plan dışındayken özet "öğe — / N" yerine gerçek sırayı yazıyor.

## 7. Eskiyen test beklentileri

Testler koşturulmadı; liste kaynak okunarak çıkarıldı. Beklenen değerle eskiyenler:

| Dosya : satır | Bugünkü beklenti | Olması gereken |
|---|---|---|
| `web/test/baglanti.test.ts:44` | `/surum` `a3_surumu === '1.0'` | `'1.1'` |
| `web/test/baglanti.test.ts:82` | `merhaba.a3_surumu === '1.0'` | `'1.1'` |
| `sim/a3/test/test_akis.cpp:81` | `merhaba` `a3_surumu == "1.0"` | `"1.1"` |
| `sim/a3/test/uctan_uca.mjs:59` | `/surum` `a3_surumu === '1.0'` | `'1.1'` |
| `tests/butunleme/a3_uctan_uca.mjs:191` | `/surum` `a3_surumu === '1.0'` | `'1.1'` |
| `sim/kayit/test/test_bicim.cpp:194` | açılış kaydında `a6_surumu == "1.0"` | `"1.1"` |

Kırılması beklenmeyen ama artık başka bir yolu sınayanlar: sahte yanıtlarında `a3_surumu: '1.0'` yazan `web/test/inceleme.test.ts:186, 203` ve `web/test/yardimci-emniyet.ts:50, 75` (panel artık bu yanıtlarda "küçük sürüm farkı" uyarısı üretir); `sim/kayit/test/test_okuma.cpp:625, 629` açıklamalarındaki "1.0" (bayt yaması `1.1`'de de aynı sonucu verir: `2.1` ve `1.7`). Katalogdan beslenen testler (`katalog_tablosu`, gidiş-dönüş, `sozlesme-duzeni`, `test_katalog`) sabit değer taşımıyor.

Kapsanmayan yeni davranış (test yazarı için): bilinenden küçük `kanal_surumu`'lu çerçevede sondaki alanların `eksik` sayılması (A3 §7 uygunluk tablosunun K13–K19 satırının istediği); `kart/durum`'un iki yeni alanı; `/surum` `a6_surumu`.

## 8. Doğrulanmayanlar

- Windows derlemesi ve çalıştırması yapılmadı.
- Kart (HIL) ile denenmedi; değerler yalnız SIL'de, PC'deki çekirdekten görüldü.
- Kullanıcının Chrome'unda elle deneme yapılmadı; harita yalnız sahte sunucuyla ve yerleşik tarayıcı bölmesinde görüldü. Gerçek `ida_sim`'e bağlı panel görüntüsüne bakılmadı (yalnız istemci kitaplığı gerçek sunucuya bağlandı).
- `yer_istasyonu/durum` ve bağlantı emülatörü yolu çalıştırılmadı (senaryoda emülatör kurulmuyor); kod okunarak doğrulandı.
- `gorev_durumu` = 255 ("yok") gerçek koşuda görülmedi: ilk `kart/durum` örneği yayınlandığında köprü hazırlık oturumundan bir `IDA_STATUS` almış oluyor. "Yok" yalnız elle kurulmuş baytlarla çözücüde denendi.
- `PAUSED` ve `ABORTED` durumları hiçbir koşuda üretilmedi; paneldeki gösterimleri koddan.
- Eski panel (1.0) yeni sunucuya karşı ve eski kayıt okuyucusu yeni dosyaya karşı çalıştırılmadı; kurallar ve kod okunarak yazıldı.
- Şemaların JSON Schema meta-şemasına karşı resmî doğrulaması yapılmadı (yalnız JSON ayrıştırması ve üreteçlerin denetimleri).

## 9. Mimar onayı bekleyen okumalar

1. **Belge numarası.** A3 ve A6'nın "Sürüm geçmişi" paragrafları "1.0.x tel/dosya sürümünü değiştirmez" diyor; W5-K73 ise tel ve dosya biçimini değiştiriyor. Görev "A3 1.0.4" dediği için belge numarası 1.0.x dizisinde bırakıldı ve çelişki sona eklenen notla ("1.0.4 ve tel sürümü", "1.0.2 ve dosya sürümü") açıkça yazıldı. Öteki okuma belgeyi de 1.1 diye numaralamaktır.
2. **"1.1 listesi".** A3'ün 1.0.1 notu `1.1`'i başka iki değişiklik için ayırmış, 1.0.2 notu onları geri çekmişti. `1.1` artık yalnız W5-K73'ü taşıyor; nota yazıldı.
3. **`gorev_durumu`'na "yok: 255".** Karar "dönüşümsüz" diyor; 255 yalnız `IDA_STATUS` yokken yazılır, kartın değeri değiştirilmez. Yan etkisi: kart 255 bildirirse panel "yok" gösterir (köprü `mission_state` için aralık denetimi yapmıyor; 6…254 panelde "geçersiz" görünür).
4. **Alan başına giriş sürümü katalogda yok.** İstemcideki `SURUM_EKLERI` tablosu elle tutuluyor (tip denetimi ve yükleme denetimiyle korunuyor). Kalıcı çözüm, katalogdaki alan tanımına bir "eklendiği `kanal_surumu`" anahtarı koymak ve tabloyu `web/arac/uret-katalog.mjs`'e ürettirmektir; bu, katalog biçimine ek ve üreteç değişikliği olduğu için yapılmadı.
5. **`belge_durumu`** anahtarları `1.0-aday`'dan `1.0.4` (A3) ve `1.0.2` (A6) yapıldı.
6. **`a3::kBildirilenA6Surumu`.** `sim/a3` açık başlığına bir sabit eklendi (kapsam içi dizin, ama yeni açık ad).

## 10. Görülen, dokunulmayan

- `sim/sunucu/src/gorev_izleyici.hpp` başındaki açıklama ("`KartDurum` henüz `mission_item`/`mission_state` taşımaz") artık doğru değil. İzleyici A1 akışını ayrıca ayrıştırıyor; köprüdeki yeni alanlarla sadeleştirilebilir. Senaryo koşulu yoluna dokunduğu için bu işte değiştirilmedi.
- Köprü `kart` bilgisini oturumlar arasında sıfırlamıyor: çalıştırma oturumunun ilk `IDA_STATUS`'una kadar hazırlık oturumunun son değerleri yayınlanır (`kip` için de böyleydi; kayıtta t = 0 örneği `kip` 0, `gorev_durumu` 0).
- Depo kökündeki `README.md` ve `docs/DURUM.md` sözleşme sürümlerini anıyorsa güncellenmedi (kapsam dışı).
