# W5 — Sol dar denetimi (2026-12-01): web düzeltme raporu (K21 üçüncü tur)

Girdi: `docs/gorevler/inceleme/W5-sol-dar-emniyet-1201.md`, bulgu (c) ve (d3) (web tarafı). Önceki tur: `3e9ab74`, `docs/gorevler/inceleme/W5-sol-aksam-web-duzeltme-rapor.md`. Taban: `99310ca`. Yalnız `web/` altı değişti; sim tarafı bulguları ((a), (d1), (d2)) bu işin dışında.

Sınıf: **emniyet zincirine dokunur** (acil durdurma isteğinin gönderilmesi). K21 üçüncü tur; **dar denetim gerekir**.

## Özet

| Bulgu | Güncel kodda doğru mu | Sonuç |
|---|---|---|
| (c) — ilk basış istemci kaydında kalabiliyor | Doğru: `A3Http.komut` kimlik yoksa tek `POST /istemciler` yapıyor, o düşerse asıl istek hiç oluşmuyordu; hata "UYGULANMADI — sunucu reddetti" ya da "SONUÇ BİLİNMİYOR" diye yazılıyordu | Düzeltildi |
| (d3) — ilk açılışta daraltıcı yer istasyonu komutu seçilemiyor | Doğru: Girdiler paneli komut listesini yalnız bağlantı `bagli` olunca istiyordu; seçici o ana kadar kapalıydı | Düzeltildi |

Gevşeten yön değişmedi: acil durdurmayı bırakma, fiş takma, pim çıkarma ve genişletici / onaylı komutlar soket kopukken eskisi gibi gönderilemez (jeton alınamaz, `yerGonder` engeller). Acil durdurmanın basılmasına onay, gecikme ya da yeni adım eklenmedi; kimlik eldeyken basış eskisiyle aynı tek POST'tur.

## Bulgu (c) — istemci kimliği

**Ne yapıldı.**

1. **Kimlik sayfa açılışında, soketten bağımsız alınır.** `A3Baglanti.baslat()` artık `A3Http.istemciHazirla()` çağırır (`web/src/a3/baglanti.ts`, `web/src/a3/http.ts`). `POST /istemciler` WebSocket'in durumuna bakmadan hemen gider; kimlik bellekte tutulur (depolamaya yazılmaz). Başarısız olursa arka planda 0,5 s'den başlayıp en çok 5 s aralıkla yeniden denenir; kimlik alınınca ya da `kapat()` ile durur. 401'de (`erisim_reddedildi`) yeniden denenmez. Her deneme 1,5 s ile sınırlıdır (yanıt vermeyen bağlantı beklemeyi kilitlemesin).
2. **Basış anında kimlik yine yoksa** kısıtlayan istek yeni `A3Http.kisitlayanKomut()` ile gider: kayıt isteği en çok 5 kez, 300 ms aralıkla denenir; kimlik alınan ilk denemenin hemen ardından asıl istek (`POST /emniyet/degistir`) gönderilir. Yinelenen yalnız KAYIT isteğidir; o ana kadar asıl istek oluşmamıştır, çift uygulama olamaz. Asıl POST kendiliğinden yinelenmez (W5-K52 değişmedi). Aynı yol tek adımlı daraltıcı yer istasyonu komutu, fiş çıkarma ve pim takma için de kullanılır; gevşeten istekler eski `komut()` yolunda kalır.
3. **Hiçbir deneme kimlik getirmezse** `kisitlayanKomut` istemci içi `gonderilemedi` kodunu atar; `KomutYoneticisi` kaydı `reddedildi`, `gonderildi_mi = false` diye kapatır (`web/src/a3/komut.ts`); `sonucMetni` başlığı **"GÖNDERİLEMEDİ"** olur. Şerit (`web/src/ortak/acil.ts`): **"ACİL DURDURMA GÖNDERİLEMEDİ: sunucuya ulaşılamıyor (5 deneme; son hata: …) — acil durdurma İSTENMEDİ, sunucuda hiçbir şey değişmedi. YENİDEN BASIN."**, hata renginde (`kotu`). Denemelerden biri sunucudan HTTP yanıtı aldıysa (ör. 503 `mesgul`) metin "sunucu istemci kaydını vermedi (kod: ileti; n deneme)" olur. Hiçbir yolda "GÖNDERİLDİ / KUYRUKTA / UYGULANDI" yazılmaz. Düğme basılabilir kalır; yeniden basmak yeni deneme zinciri başlatır.

Sayılar (1,5 s, 5 deneme, 300 ms, 0,5–5 s) uygulayıcı seçimidir, ölçüme dayanmaz. En kötü durumda basıştan "GÖNDERİLEMEDİ"ye ≈ 8,7 s (her deneme süre sınırına takılırsa; hesap, ölçülmedi); hemen hata dönen taşımada ≈ 1,2 s (denemede 1212 ms, tek ölçüm).

**Sözleşme dayanağı.** A3-K50: `Ida-Istemci` başlığı olmayan ya da kayıtsız kimlik taşıyan durum değiştiren istek 400 `gecersiz_istek` alır; bu yüzden kimliksiz acil durdurma isteği uydurulmadı. A3-K92: kısıtlayan istek tek adımdır. Sunucunun bugünkü davranışına göre yazıldı; `POST /istemciler`'in emniyet kapasite payına alınmasına güvenilmedi.

**Uygulayıcı kararları (mimar onayına).**

1. Görev metnindeki "her denemenin ardından acil durdurma isteği gönderilmeye çalışılır" cümlesini "kimlik alınan denemenin hemen ardından gönderilir" diye okudum. Kimlik alınamayan denemenin ardından kimliksiz istek göndermek A3-K50 gereği kesin rettir ve bir şey kazandırmaz.
2. Kimlik eldeyken asıl POST'un taşıma hatası eskisi gibi "SONUÇ BİLİNMİYOR"dur ve yinelenmez (W5-K52; var olan iki test bunu sınıyor). Bu turda değiştirilmedi.
3. `istemciHazirla` her sayfa yüklemesinde bir istemci oturumu açar (önceden yalnız komut gönderen sayfa açardı). Sunucu sınırı süreç başına 1024 oturumdur (`sim/a3/src/cekirdek.hpp`, `sinir::istemci`; okundu, sınanmadı) ve panel sayfa kapanırken oturumu silmez. Tek sim süreci boyunca 1024 sayfa yüklemesinden sonra yeni sayfa kimlik alamaz. Çözümü (sayfa kapanırken `DELETE /istemciler/{id}` ya da sunucuda eski oturumun atılması) bu turun dosya sınırı dışında (`kabuk.ts`, `sim/`); açık konu.

**Önce / sonra denemesi (gerçek `ida_sim`, SIL: `--senaryo z1 --sil-hiz 1 --a3-port 0 --a3-kok web/dist`; ikili ana ağaçtan geçici dizine kopyalandı).**

*Node sürücüsü:* panelin kendi sınıfları (`A3Baglanti`, `KomutYoneticisi`, `EmniyetIstekleri`, `sonucMetni`) sürüldü; WebSocket sınıfı açılışta hata atar (soket hiç bağlanmaz, durum bütün süre `kapali → baglaniyor → kopuk`); HTTP gerçek simülatöre gider. `POST /istemciler` hataları sürücünün `fetch` sarmalayıcısında yapaydır. "Önce" aynı sürücünün `99310ca` kaynaklarıyla paketlenmiş hâlidir.

| Deneme | Önce (`99310ca`) | Sonra |
|---|---|---|
| S1 — yeni panel, soket yok, HTTP ayakta | (koşulmadı; önceki turun raporundaki yol: basışta `POST /istemciler` 200 → istek) | açılışta `POST /istemciler` 200 (soket yokken); basışta yalnız `POST /emniyet/degistir` 202 → `GET /komutlar/1` → **UYGULANDI**; `GET /emniyet` `serbest` → `basili` |
| S2 — kayıt ilk denemelerde düşer | basışta `POST /istemciler` 503 → **acil durdurma POST'u yok**; satır "UYGULANMADI — sunucu reddetti: Sunucu meşgul"; `GET /emniyet` `serbest` kaldı | açılış denemesi 503; basışta kayıt: ağ hatası → 300 ms sonra 200 → `POST /emniyet/degistir` 202 → **UYGULANDI** (basıştan 822 ms; tek ölçüm); `GET /emniyet` `basili` |
| S3 — bütün kayıt denemeleri düşer | (S2 ile aynı yol) | 5 kayıt denemesi (1212 ms); `POST /emniyet/degistir` yok; kayıt `reddedildi`, `gonderildi_mi=false`, kod `gonderilemedi`; satır **GÖNDERİLEMEDİ**; `GET /emniyet` `serbest` kaldı |

*Gerçek tarayıcı (yerleşik tarayıcı bölmesi):* panel, HTTP'yi simülatöre aktaran ve WebSocket yükseltmesini her zaman kesen küçük bir Node vekili üzerinden açıldı (vekil `Host`/`Origin` başlıklarını simülatörün adresine çevirir; `POST /istemciler` için "geçir / 503 / bağlantıyı kes" kipi var).

| Deneme | Gözlenen |
|---|---|
| Soket hiç bağlanmadı, kayıt geçiyor; ACİL DURDUR tıklandı | şerit "UYGULANDI — … sunucu bildirdi (adım 13381)"; simülatörde `GET /emniyet` `acil_durdurma: basili`; gösterge "sunucu: durum henüz gelmedi" (çerçeve yok; değişmedi) |
| Kayıt hep 503; yeni sayfa; ACİL DURDUR tıklandı | 150 ms'de "GÖNDERİLİYOR"; ardından "ACİL DURDURMA GÖNDERİLEMEDİ: sunucu istemci kaydını vermedi (mesgul: …; 5 deneme) — acil durdurma İSTENMEDİ … YENİDEN BASIN.", sınıf `kotu` |
| Kayıt bağlantısı hep kesiliyor; yeni sayfa; ACİL DURDUR tıklandı | "ACİL DURDURMA GÖNDERİLEMEDİ: sunucuya ulaşılamıyor (5 deneme; son hata: Failed to fetch) — … YENİDEN BASIN." |
| Aynı sayfada kayıt açıldı, yeniden tıklandı | "UYGULANDI — … sunucu bildirdi (adım 59545)"; vekilden geçen `POST /emniyet/degistir` sayısı 1 → 2 |

Not: "bağlantıyı kes" kipinde vekilin saydığı `POST /istemciler` sayısı panelin deneme sayısından fazlaydı (tarayıcının kesilen bağlantıyı kendisinin yinelediğini düşünüyorum; doğrulanmadı). Node sürücüsünde sayı tamdı (S3: açılış 1 + basış 5 + arka plan 1).

## Bulgu (d3) — komut kataloğu

**Ne yapıldı** (`web/src/paneller/emniyet.ts`; yalnız katalog alımı ve seçilebilirlik).

- Komut listesi sayfa açılır açılmaz HTTP ile istenir (`GET /yer_istasyonu/komutlar`), soket beklenmez. Alınamazsa 0,5 s'den başlayıp en çok 5 s aralıkla yeniden denenir (401'de denenmez); liste daha önce alındıysa eldeki korunur. Soket bağlanınca (ya da yeniden bağlanınca) eskisi gibi yeniden alınır.
- Soket kopukken seçicide yalnız `EmniyetIstekleri.kopukkenGonderilebilir` komutlar açıktır (katalogda `daraltici` ve tek adımlı; A3-K104); ötekiler `disabled`. `yerGonder` aynı ölçütü kullanır (tek kaynak; `3e9ab74`'teki ayrım bu işleve taşındı). Liste soket kopukken geldiyse seçim ilk daraltıcı komuta alınır. Soket düştüğünde seçili komut nötr/genişletici ise seçim korunur ama gönder / jeton düğmesi çizilmez; "Bağlantı yok: bu komut gönderilemez…" yazılır.
- Onay akışları (jeton, onay kutusu, iki adım) ve silahlandırma/atış akışları değişmedi.

**Yan etki (bilerek):** liste artık çoğunlukla soketten önce geldiği için olağan açılışta da varsayılan seçim listenin ilk komutu (`arm`) yerine ilk daraltıcı komuttur (`disarm`). Bağlanınca bütün seçenekler açılır.

**Deneme (gerçek `ida_sim`).**

| | Önce (kod okuması; `99310ca`) | Sonra |
|---|---|---|
| Tarayıcı, soket hiç bağlanmadı (vekil) | seçici `disabled`, "Komut listesi sunucudan alınıyor…" (katalog çağrısı yok) | "Sunucunun listesi: 18 komut. … BAĞLANTI YOK: yalnız daraltıcı (tek adımlı) komutlar seçilebilir…"; açık: `disarm`, `set_mode_daraltici`, `fc_disarm`, `fc_abort`; öteki 14 seçenek kapalı; seçili `disarm`; "Gönder" tıklandı → "SUNUCU İŞLEDİ — disarm {}" |
| Tarayıcı, soket bağlı (vekilsiz) | — | 18 seçenek açık, uyarı yok, seçili `disarm`, gösterge "sunucu: serbest" |
| Node sürücüsü, soket yok | — | `disarm` 202 → UYGULANDI; `mission_ctl` yerelde engellendi (`sunucuya_ulasilamadi`, istek yok) |

"Önce" sütunu tarayıcıda koşulmadı; kod okumasıdır. Gönderilen tek yer istasyonu komutu `disarm`'dır; `fc_*` komutu gönderilmedi.

## Testler

`cd web && npm run denetle && node arac/derle.mjs && npm test`: denetim hatasız; `dist/` 34 dosya; **163 / 163** (taban 157; altı test eklendi, var olan hiçbir beklenti değişmedi).

Yeni testler (beklentiler sözleşmeden: A3 §2, A3-K50, K92, K104, §3.9):

- `emniyet-istek.test.ts` (sahte A3 sunucusu, WebSocket sınıfı açılamıyor):
  - "istemci kimliği soket bağlanmadan, sayfa açılışında HTTP ile alınır; ilk deneme düşerse arka planda yeniden denenir" — `istek_istemci` / `yanit_istemci` şemaları; basışta yeni kayıt isteği yok, tek `POST /emniyet/degistir` 202, `Ida-Istemci` alınan kimlik, `GET /emniyet` = `basili`.
  - "kimlik yokken basışta kayıt yeniden denenir (503 mesgul, ağ hatası) ve ardından acil durdurma gider" — kayıt sırası 503, 503, ağ hatası, 200; istek kimlikten sonra ve bir kez.
  - "kimlik hiç alınamazsa kısıtlayan istek GÖNDERİLEMEDİ diye kapanır; sunucuda hiçbir şey değişmez".
  - "soket hiç bağlanmamışken komut kataloğu HTTP ile gelir; yalnız tek adımlı daraltıcı komutlar seçilip gönderilebilir" — `a1_komut_listesi` şeması; `disarm` gider, `mission_ctl` ve `arm` gitmez, jeton istenmez.
- `acil-serit.test.ts` (sahte belge üzerinde şerit metni):
  - "ACİL DURDUR: istemci kimliği hiç alınamazsa ACİL DURDURMA GÖNDERİLEMEDİ yazar; UYGULANDI/KUYRUKTA yazmaz; yeniden basınca gider".
  - "ACİL DURDUR: kimlik yokken kayıt ilk denemelerde düşerse yeniden denenir ve ardından istek gider".
- `yardimci-emniyet.ts`: bellek taşımasına `kayitHata` / `kayitDeneme` eklendi.

## KALAN sınır: acil durdurma panelden hangi koşulda hâlâ gönderilemez

1. **Sunucuya HTTP ile hiç ulaşılamıyor** (sim süreci yok, ağ kesik). Kimlik yoksa "GÖNDERİLEMEDİ"; kimlik varsa asıl POST düşer, "SONUÇ BİLİNMİYOR" yazılır ve yinelenmez. Kullanıcı yeniden basar.
2. **Sunucu basış penceresi boyunca istemci kaydı vermiyor** (genel kapasite ya da 1024 oturum sınırı dolu; 503). Beş denemeden sonra "GÖNDERİLEMEDİ". Sayfa açıkken arka plan alımı sürdüğü için bu yalnız kimlik hiç alınamamış sayfada olur.
3. **Kimlik eldeyken asıl POST 503 alıyor ya da okunmadan kapatılıyor** (Sol (a), (d1), (d2); sim tarafı). Panel "UYGULANMADI — sunucu reddetti" ya da "SONUÇ BİLİNMİYOR" yazar; kendiliğinden yinelemez. Bu turda dokunulmadı.
4. **Eldeki kimlik sunucuda kayıtlı değil** (400 `gecersiz_istek`). Panel kimliği yenileyip yeniden göndermez; "UYGULANMADI" yazar. Sözleşmeye göre oturum yalnız `DELETE` ya da süreç bitişiyle kapanır ve yeni süreç yeni erişim jetonu üretir; bu yüzden dar bir yol. Sınanmadı.
5. **Bilinen büyük sürüm uyuşmazlığı** (istek gönderilmez; değişmedi) ve **geçersiz erişim jetonu** (401; kayıt yinelenmez, "GÖNDERİLEMEDİ").
6. **Sayfa erişim jetonu olmadan açılmış** (panel hiç kurulmaz) ya da tarayıcı sekmesi donmuş / kapalı.

## Doğrulanmayanlar

- Tarayıcıda yalnız Girdiler paneli denendi; öteki panellerdeki şerit aynı kodu kullanır, ayrıca açılmadı.
- Soketin oturum ortasında düşmesi tarayıcıda denenmedi (seçili nötr komutta düğmenin kalkması yalnız kod okuması); yalnız "hiç bağlanmadı" ve "bağlı" durumları görüldü.
- Girdiler panelinin seçici davranışı için otomatik test yok (panel modülü sahte belgede kurulamıyor); ölçüt (`kopukkenGonderilebilir`) ve `yerGonder` sınandı, panel elle denendi.
- Katalog alımının yeniden denemesi (ilk `GET` düşerse) ve arka plan kimlik alımının 5 s tavanı elle denenmedi; kimlik için ilk yeniden deneme testte var.
- 1,5 s deneme süre sınırı (yanıt vermeyen bağlantı) sınanmadı.
- Sim tarafının bu turdaki değişikliğiyle (kayıt ucunun emniyet payına alınması) birlikte deneme yapılmadı; kullanılan ikili ana ağaçtaki 19:22 derlemesidir.
- HIL, kart ve Windows'ta hiçbir şey denenmedi.

## Süreçler

Dört `ida_sim` ve bir vekil süreci başlatıldı, hepsi kapatıldı. Karta ve seri porta dokunulmadı. Atışla ilgili komut gönderilmedi.
