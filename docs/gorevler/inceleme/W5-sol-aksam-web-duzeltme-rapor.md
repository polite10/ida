# W5 — Sol akşam incelemesi (2026-12-01): web düzeltme turu raporu

Girdi: `docs/gorevler/inceleme/W5-sol-inceleme-aksam-1201.md`, bulgu 2 (K21), 3, 5, 9. Sim tarafı bulguları (1, 4, 6, 7, 8) bu turun dışında. Taban: `2dde605`. Yalnız `web/` altı değişti.

Sınıf: **emniyet zincirine dokunur** (acil durdurma isteğinin gönderilmesi; K21). Dar denetim gerekir.

## Özet

| Bulgu | Güncel kodda doğru mu | Sonuç |
|---|---|---|
| 2 (K21) — soket kopukken acil durdurma HTTP'den denenmiyor | Doğru (`EmniyetIstekleri.artir`, bağlantı `bagli` değilse isteği kurmadan dönüyordu) | Düzeltildi |
| 3 — ezilen sıfır için "KART KABUL ETTİ" | Doğru (`reason` okunuyor, kabul kararında kullanılmıyordu) | Düzeltildi |
| 5 — önceki basışın sıfırı yeni kart oturumuna gidebiliyor | Doğru (sıfır yolu yalnız `run_id` taşıyordu) | Web tarafı düzeltildi; sunucu tarafı doğrulama açık |
| 9 — atış panelinde emniyet revizyonu yanlış kaynağın rozeti yanında | Doğru | Düzeltildi |

## Bulgu 2 (K21) — WebSocket kopukken acil durdurma

**Ne yapıldı.**

- `web/src/a3/emniyet-istek.ts` `artir()`: bağlantı durumu kapısı kaldırıldı. Emniyeti artıran istek (acil durdurma bas, fiş çıkar, pim tak) telemetri soketinin durumuna bakmadan hemen `POST /emniyet/degistir` ile gider. Onay, gecikme, yeni adım eklenmedi; çift gönderim engeli de yok (operatör yeniden basabilir).
- Aynı ilke `yerGonder()` içinde yalnız katalogda `daraltici` ve tek adımlı olan komutlara uygulandı (A3-K104). Nötr ve genişletici komutlar bağlantı yokken eskisi gibi gönderilmez.
- Gönderilmeyen tek durum: bilinen büyük sürüm uyuşmazlığı (`surum_uyusmazligi`; A3-K15). O sunucu için istek biçimi tanımlı değildir; sözleşmenin izin vermediği istek uydurulmadı.
- `web/src/a3/komut.ts`: `gonderGenel` seçeneği `kopuktaIzle`. Bu kayıtlar bağlantı kopunca "bilinmiyor"a düşürülmez; nihai sonuç süre sınırına kadar `GET /komutlar/{komut_no}` ile sorulur (A3-K60). Soket kopukken ilk sorgu olay beklemeden hemen yapılır.
- `sonucMetni`: sunucu isteği aldığını bildirmiş (komut numarası var) ama nihai sonuç doğrulanamamışsa başlık **"GÖNDERİLDİ, SONUÇ DOĞRULANMADI"**. Sunucudan hiç yanıt alınamadıysa eskisi gibi "SONUÇ BİLİNMİYOR". Hiçbir yolda doğrulanmadan "UYGULANDI" yazılmaz.
- Gösterge (`web/src/ortak/acil.ts`) değişmedi: yalnız sunucu çerçevesinden güncellenir, soket kopukken "BAYAT" kalır (W5-K51). Dosyada yalnız açıklama değişti.
- Gevşeten yön değişmedi: soket kopukken jeton düşer, jeton alınamaz, gevşetme gönderilmez.

**Sözleşme dayanağı (`docs/sozlesmeler/A3-web.md`).** Kısıtlayan istek tek adımlıdır, onay / jeton / `beklenen_emniyet_rev` istemez (A3-K92, K119). Bayat `beklenen_run_id` yüzünden ne girişte ne uygulama sınırında reddedilir (A3-K54, K57, K124'ün 1.0.1 notları; W4-K19 (a)). `beklenen_run_id` şemada zorunlu kalır (A3-K54'ün 1.0.2 notu); bu yüzden panelin bildiği son değer, hiç bilinmiyorsa `null` gönderilir.

**Uygulayıcı kararları (mimar onayına).**

1. İstemci kimliği bilinmiyorsa istek atlanmaz; `A3Http.komut` önce `POST /istemciler` ile kimlik alır, sonra isteği gönderir (denemede bu yol koştu). Görev metnindeki "istemci kimliği biliniyorsa" koşulunu "bilinmiyorsa önce al" diye okudum: acil durdurmanın hiç denenmemesi daha kötü hata.
2. Sunucu uyumluluğu henüz öğrenilmemişse (ilk `GET /surum` yanıtı gelmeden) istek yine denenir; yalnız *bilinen* uyuşmazlıkta gönderilmez.
3. `erisim_reddedildi` durumunda da istek denenir; sunucu 401 verirse "UYGULANMADI: sunucu reddetti" yazılır.
4. `beklenen_run_id` hiç bilinmiyorken `null` gönderilmesi gerçek `ida_sim`'de **denenmedi** (denemede panel `run_id`'yi biliyordu). Sözleşme metninde A3-K54'ün ana cümlesi "canlı çalıştırma gerektiren uçta `null` gelirse 409 `canli_calistirma_yok`" der, 1.0.2 notu ise kısıtlayan istekte değerin karar için kullanılmadığını söyler. Sunucunun hangisini uyguladığı doğrulanmadı.

**Önce / sonra denemesi (gerçek `ida_sim`, SIL, `--senaryo z1 --sil-hiz 1 --a3-port 0 --a3-kok web/dist`; ikili ana ağaçtan geçici dizine kopyalandı).** Panelin kendi sınıfları (`A3Baglanti`, `KomutYoneticisi`, `EmniyetIstekleri`, `sonucMetni`) Node'dan sürüldü; DOM çizilmedi. Soket, panelin WebSocket'i kapatılıp yeniden açılması engellenerek kesildi (bağlantı durumu `kopuk`); HTTP ayaktaydı. "Önce" sütunu aynı sürücünün `2dde605` kaynaklarıyla paketlenmiş hâlidir.

| | Önce (`2dde605`) | Sonra |
|---|---|---|
| Basıştan sonraki HTTP istekleri | yok | `POST /istemciler` 200, `POST /emniyet/degistir` 202, `GET /komutlar/1` 200 (iki kez) |
| Şerit sonuç satırı | `UYGULANMADI — … istek gönderilmedi: Bağlantı yok; … Bağlantı kurulunca yeniden basın.` | `GÖNDERİLİYOR` → `KUYRUKTA — henüz uygulandığı bildirilmedi` → `UYGULANDI — … sunucu bildirdi (adım 37409)` |
| Nihai kayıt | `reddedildi`, `gonderildi_mi=false` | `uygulandi`, `komut_no=1` |
| `GET /emniyet` yetkili `acil_durdurma` | `serbest` | `basili` |
| Bağlantı durumu (bütün süre) | `kopuk` | `kopuk` |

Basıştan doğrulanmış sonuca 525 ms geçti (tek ölçüm; ilk sorgu `kuyrukta` döndü, 500 ms sonraki sorgu `uygulandi`). Bu süre panelin *doğrulama* süresidir; simülatörün uyguladığı an ölçülmedi (`--csv` dosyası koşu bitmeden yazılmadı, `estop` sütununa bakılamadı).

**Testler** (`web/test/`; beklentiler sözleşmeden):

- `emniyet-istek.test.ts` — yeni: "soket kopukken acil durdurma isteği HTTP ile gider ve sonuç HTTP komut sorgusundan doğrulanır" (sahte A3 sunucusu; istek gövdesi `istek_emniyet_degistir` şemasına karşı, `Ida-Istemci` başlığı, 202, `GET /komutlar/{no}`, `GET /emniyet` = `basili`; aynı testte gevşetmenin gitmediği, `disarm`'ın gittiği, nötr komutun gitmediği).
- `emniyet-istek.test.ts` — yeni: `sonucMetni` "GÖNDERİLDİ, SONUÇ DOĞRULANMADI".
- `acil-serit.test.ts` — yeni: şeritte HTTP sorgusundan `UYGULANDI`, gösterge `BAYAT`; doğrulanamayınca "GÖNDERİLDİ, SONUÇ DOĞRULANMADI" ve hiçbir anda `UYGULANDI` yazılmaması; soket kopukken gevşetmenin gitmemesi.
- **Bilerek değişen iki beklenti:** `acil-serit.test.ts` "bağlantı kopukken şerit UYGULANMADI yazar…" ve `emniyet-istek.test.ts` "bağlantı kopukken acil durdurma UYGULANMADI gösterir" eski davranışı ("kopukken hiç istek başlatılmaz") sınıyordu. İkincisi W5-web-emniyet kabul 1'in adı sabit dört testinden biriydi; adı değişti ("sunucuya ulaşılamıyorken acil durdurma yine denenir; SONUÇ BİLİNMİYOR yazar, UYGULANDI yazmaz"), dosya başındaki listeye not düşüldü. Mimarın bilgisine.

## Bulgu 3 — ezilen sıfır eksen

**Ne yapıldı** (`web/src/a3/elle-istek.ts`, `web/src/paneller/elle-kumanda.ts`).

- Kart kabulü artık yalnız `sonuc = kabul`, `ack = ACCEPTED` ve `reason ≠ 15` iken sayılır. `ack` alanı olmayan `kabul` da kabul sayılmaz (önceden sayılıyordu); süre dolunca "doğrulanmadı" olur.
- `reason = 15` (`IDAW_REASON_COALESCED`) için yeni aşama `ezildi`; `SIFIR_DOGRULANMADI` kümesinde. Panel: "SIFIR KOMUTU DOĞRULANMADI … EZİLDİ (COALESCED) … Kartta daha yeni manual komutu geçerlidir".
- Ezilen sıfır kendiliğinden yeniden gönderilmez: onu ezen, başka bir operatörün daha yeni komutu olabilir. Kullanıcı "Sıfır eksen gönder" ile yeniden dener. Pekiştirme sıfırı bekleniyorsa o zaten gider ve izlenen odur.
- "Kartın son yanıtı" satırı `reason = 15` iken "Son yanıt AĞ GEÇİDİNDEN (kartın yanıtı değil)" yazar.

**`gorev-istek.ts` / `param-istek.ts` denetimi (yalnız okuma; dokunulmadı).** İkisi de `ack = ACCEPTED` iken `reason`'a bakmadan kabul yazıyor (`gorev-istek.ts` ≈ 490, `param-istek.ts` ≈ 115). Birleştirme yalnız `manual` (sunucunun tek yuvası) ve aynı türden daraltıcı komutlar (A1-K61: DISARM, daraltıcı SET_MODE, FC_DISARM, FC_ABORT) için tanımlı; görev yükleme ve parametre komutları bileşik/nötr komutlardır ve birleştirilmez. Bu yüzden ayrım oralarda geçerli değil. Daraltıcı yer istasyonu komutlarının panel sonucu `komut_sonucu`'ndan yazılıyor, `ack`/`reason` okunmuyor; orada da değişiklik gerekmedi.

**Deneme (gerçek `ida_sim`, SIL).** Kart `set_mode_daraltici MANUAL` + `arm` ile etkin duruma alındı (itici silahlandırması). Panel sınıfının `sifirGonder()` çağrısının hemen ardından ikinci bir istemci kimliğiyle `manual` gönderildi; ağ geçidi panelin sıfırını ezdi (`kabul / ACCEPTED / reason 15`).

| | Önce | Sonra |
|---|---|---|
| Ezilen sıfırın aşaması | `kart_kabul`, `dogrulandi=true` | `ezildi`, `dogrulandi=false` |
| Ezilmeyen sıfır (`reason 0`) | `kart_kabul` | `kart_kabul` (değişmedi) |

## Bulgu 5 — eski basışın sıfırı yeni oturuma

**Ne yapıldı** (`web/src/a3/elle-istek.ts`). Yeni `sifirBaglamEngeli()`: basışın bağlantı nesli değiştiyse ya da kart oturumu anahtarı (`a1_oturum:sess:acilis_sayaci`) basıştakinden farklıysa sıfır gönderilmez. Dört yerde, gönderimden hemen önce çağrılır: sıfır işinin başlangıcı (`sifirEngeli`), her `sifirDene` (zamanlayıcıdan gelen ilk deneme, yeniden deneme, pekiştirme) ve `sayfaKapaniyor`. O ana kadar gönderilmiş doğrulanmamış deneme varsa sonuç "gönderilmedi" diye hafifletilmez, "doğrulanmadı" yazılır. "Sıfır eksen gönder" düğmesi güncel bağlamla yeni basış kurar; o yol engellenmez.

**Deneme (gerçek `ida_sim`, SIL; SIL'de de A1 oturumu var: `a1_oturum=3`, `sess=34178`).**

| Deneme | Önce | Sonra |
|---|---|---|
| c1 — akış sürerken oturum anahtarı değişir | 2 sıfır `manual` POST'u gitti (202, 202) | hiç POST yok; `gonderilmedi` — "kart oturumu değişti … eski basışın sıfırı gönderilmez" |
| c2 — sıfır yeniden denemedeyken soket yeniden kurulur | yeniden deneme gitti (202), `kart_kabul` | hiç POST yok; `dogrulanmadi` — "… bağlantı basıştan sonra yeniden kuruldu …" |

c1'de oturum değişimi **uydurmadır**: gerçek simülatörde aynı `run_id` altında A1 oturumunu yenilemenin yolunu bulmadım; sürücü panele `sess + 1` taşıyan bir `baglanti/durum` çerçevesi verdi ve gerçek çerçeveleri o süre dondurdu. HTTP istekleri gerçek simülatöre gitti. c2'de ilk sıfırın taşıma hatası benzetimdir (sürücünün `fetch` sarmalayıcısı), yeniden bağlanma gerçektir.

**Açık kalan.**

- Sol'un düzeltmesinin ikinci yarısı — oturuma bağlı gönderimin **sunucu tarafında** doğrulanması — web'de yapılamaz: denetim ile gönderim arasında oturum değişebilir ve A3 `manual` isteği oturum alanı taşımaz. Sim/sözleşme işi.
- Oturum **bilinmiyorken** (soket kopuk, `baglanti/durum` gelmemiş) sıfır yine denenir: soket koptuğu anda akış durur ve sıfır HTTP'den gider (önceki tasarım; değişmedi). O pencerede oturum değişmişse web bunu göremez.
- c2'deki bedel: soket yeniden kurulunca oturum aslında aynı kalmış olsa da bekleyen sıfır yeniden denemesi düşer. Çekirdek 500 ms yenilenmeyen ekseni bırakır (mimarın bildirdiği davranış; bu turda ölçülmedi); panel "doğrulanmadı" yazar ve kullanıcı sıfırı yeniden isteyebilir.

## Bulgu 9 — atış panelinde revizyonun kaynağı

`web/src/paneller/atis.ts`: `rev` öğesi "Emniyet zinciri" kartının başlığından (`atis/durum` rozeti) "Sanal emniyet girdileri" kartının başlığına (`emniyet/girdiler` rozeti) taşındı. Başka hiçbir şey değişmedi: atış akışı, düğme, onay yok; hedef, kilitlenme ya da atışla ilgili yeni öğe yok.

Doğrulama: gerçek `ida_sim`'in sunduğu panel yerleşik tarayıcıda açıldı; `rev 2` "Sanal emniyet girdileri" başlığında, "GERİ OKUMA EŞİT" rozetinin yanında. **Kayıttan izleme durumu (KAYITTAN rozetiyle yan yana görünmesi) tarayıcıda denenmedi**; kod okumasına göre `revEl` ile `girdiKaynak.cip` aynı başlıktadır ve ikisi de aynı `emniyet/girdiler` aboneliğinden güncellenir.

## Doğrulama özeti

- `cd web && npm ci && npm run denetle`: hatasız.
- `node arac/derle.mjs`: `dist/` yazıldı (32 dosya).
- `npm test`: **157 / 157** geçti (taban 153; iki test yeniden yazıldı, dört test eklendi).
- Elle deneme: yukarıdaki tablolar. Üç `ida_sim` süreci başlattım, üçünü de kapattım. Karta ve seri porta dokunulmadı. Atış kontrol komutu (`fc_*`) gönderilmedi.

## Doğrulanmayanlar

- Acil durdurma düğmesi soket kopukken **gerçek tarayıcıda** tıklanmadı (sayfanın WebSocket'ini dışarıdan kesmenin yolu yoktu); deneme panel sınıflarıyla Node'dan yapıldı, şerit metni `acil-serit.test.ts`'te sahte DOM üzerinde sınandı.
- `beklenen_run_id: null` ile kısıtlayan istek gerçek simülatörde denenmedi (yukarıda, karar 4).
- Büyük sürüm uyuşmazlığı ve `erisim_reddedildi` durumlarındaki basış denenmedi (yalnız kod yolu).
- Daraltıcı yer istasyonu komutunun soket kopukken gitmesi yalnız sahte sunucu testinde sınandı; gerçek simülatörde ve Girdiler panelinin arayüzünde denenmedi (panelin komut seçicisi bağlantı yokken ayrıca kısıtlıyor olabilir; `web/src/paneller/emniyet.ts`'e dokunulmadı).
- Elle kumanda için otomatik test yok (K35: yeni test yalnız bulgu 2 için yazıldı); bulgu 3 ve 5 yalnız elle denemeyle doğrulandı.
- HIL ve Windows'ta hiçbir şey denenmedi.
