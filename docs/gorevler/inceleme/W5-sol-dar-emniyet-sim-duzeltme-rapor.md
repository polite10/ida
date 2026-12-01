# Sol dar denetimi (2026-12-01) — simülatör tarafı üçüncü düzeltme turu raporu

Girdi: `docs/gorevler/inceleme/W5-sol-dar-emniyet-1201.md` (Sol'un `ace0b4f` dar denetimi; hüküm: "K21 açık kaldı").
Bu turun bulguları: **(a)**, **(d1)**, **(d2)** ve web tarafıyla ortak **(c)**'nin simülatör yarısı. Taban: `99310ca`.

Sınıf: **emniyet isteğinin ulaşmasına dokunur (K21 üçüncü tur); dar denetim gerekir.** Emniyet mantığına (mandal,
revizyon, onay jetonu) ve kimlik denetimlerine (erişim jetonu, Host/Origin, kayıtlı `Ida-Istemci`, şema) dokunulmadı;
hiçbir denetimi atlayan yol açılmadı. `core/`, `protocol/`, `firmware/`, `web/`, `viz/`, `docs/sozlesmeler/`,
`sim/sonar/`, `sim/fizik/`, `sim/kopru/`, `sim/sunucu/` değişmedi.

Değişen dosyalar: `sim/a3/src/cekirdek.cpp`, `sim/a3/src/cekirdek.hpp` (bir süre sabiti),
`sim/a3/include/ida/a3/sunucu.hpp` (bir sayaç), `tests/butunleme/test_a3.cpp`, `tests/butunleme/CMakeLists.txt`.
`sim/a3/src/sunucu.cpp` (soket döngüsü) DEĞİŞMEDİ: okunmadan 503 yolu duruyor ama aşağıdaki değişmezle artık yalnız
sunucu kapanırken ve emniyet payı olmayan sınama yapılandırmasında (`azami_http < 8`) erişilebilir.

## Hedeflenen güvence ve seçilen tasarım

**Güvence (kesin ifade).** Gerçek yapılandırmada (`azami_http` = 64, emniyet payı 8): sınır doluyken gelen yeni
bağlantı hiçbir durumda okunmadan reddedilmez. Kimliği doğrulanmış (geçerli Bearer, izinli Host/Origin, kayıtlı
`Ida-Istemci`) bir istemcinin TAM gönderilmiş kısıtlayan isteği:

1. bağlantısı kabul edildikten sonra soketten okunduğu G/Ç turunda çerçevelenir, olağan `istek_isle` yolundan geçer ve
   alıcıya (mandal) o turda verilir (bu yol değişmedi);
2. bağlantısının kabulü, öteki 64 bağlantı kimliği doğrulanmış isteklerle dolu olsa bile en çok
   `sure::emniyet_korumasi` (250 ms) + bir G/Ç turu (≤ 20 ms yoklama süresi; ölçülmedi, yapıdan) bekler;
3. başka bir isteğin arkasında, aynı bağlantının tamponunda tam olarak bulunuyorsa, öndeki isteğin kapasite reddi
   onu atamaz (W4-K23 3).

**Tasarım (en dar olan; üç kural).**

- **K-1 Emniyet payı yalnız kısa süre tutulabilir.** Korunan (yeni bağlantı uğruna kapatılmayan) bağlantı artık iki
  sınıftır (`Ic::koruma`). *Kesin:* genel kapasite yuvası tutan bağlantı (`genel`; `ace0b4f`'nin kapısından geçmiş);
  sayısı en çok 56'dır ve hiçbir zaman kapatılmaz (W4-K23 2 ve `126721e`'nin Ö-9 güvencesi aynen). *Süreli:* emniyet
  payındaki bağlantı (genel yuvası tutmayan: yalnız emniyet uçlarına / istemci kaydına istek yapmış). Bunun koruması
  isteğin İLK BAYTINDAN itibaren 250 ms'dir; dolunca bağlantı, başka aday yoksa **son çare** olarak kapatılabilir.
  Sınır doluyken kapatılabilecek bağlantı yok ama süreli korunan varsa kabul bekletilir (`KabulKarari::bekle`; yeni
  bağlantı dinleme kuyruğunda kalır), reddedilmez.
- **K-2 Değişmez: kesin korunanlar sınırı dolduramaz.** `genel` bayrağı artık yapışkan değil: bir isteğin başlığı
  çerçevelendiğinde bağlantı o an korunmuyorsa bayrak düşer ve yalnız genel kapasite kapısından geçen istekle yeniden
  kalkar. Böylece "kesin korunan ⇒ kapıdan geçti ve o andan beri kesintisiz korunuyor" olur; kesin sayısı ≤ 56.
  (Önceki kodda, önce jetonsuz genel istek, sonra jetonlu emniyet isteği gönderen bağlantı kapıdan geçmeden
  `genel` + korunan olabiliyordu; kod okumasından, ayrıca denenmedi.) Kalan ≥ 8 yuva her an şu üçünden biridir:
  kapatılabilir; okuma fırsatı bekleyen jetonsuz bağlantı (en çok 2 s, W4-K23 2'/2'' aynen); süreli korunan (≤ 250 ms).
  Dolayısıyla `kabul_karari` gerçek yapılandırmada `reddet` üretemez.
- **K-3 Pencere ardışık isteklerle uzatılamaz.** Pencere yalnız bağlantı bir kabul turunda korunmaz GÖRÜLDÜKTEN
  (`bos_gozle`, `Cekirdek::dongu` başında; yani o turun kabul aşaması bağlantıyı kapatılabilir gördükten) sonra
  başlayan istekle yenilenir. Yanıtını alır almaz yeni istek gönderen bir bağlantı payı süresiz tutamaz.

**"Kısıtlayan mı" ayrımı neden kullanılmadı.** İstek yönü gövdeden anlaşılır (`kisitlayan_bicim` gövde JSON'una bakar);
başlıkta bilinmez. Payın bir bölümünü "yalnız kısıtlayan"a ayırmak, gövdesi gelmemiş isteği sınıflandıramaz; bu yüzden
süre sınırı seçildi. Gevşeten isteğin payı tüketerek kısıtlayanı engellemesi de aynı kuralla kapanır: gövdesini
bekleten gevşeten istek 250 ms sonra kapatılabilir olur (jeton kuralı W4-K23 4' `baglanti_birak` ile uygulanır).

**W4-K23 (2) ile ilişki (mimar onayı gerekir).** K23 (2) "kimliği doğrulanmış ve isteği süren bağlantı yeni bağlantı
uğruna kapatılmaz" der. K-1 bunu emniyet payındaki bağlantılar için "250 ms boyunca" diye daraltır (görev belgesinin
önerdiği yön). Genel yuvadaki bağlantılar için K23 (2) aynen sürer. Jetonsuz bağlantılar arasındaki yaş sırası
(K23 2') değişmedi; yeni iki sınıfa (ret bekleyen, penceresi dolmuş) yalnız jeton taşıyan bağlantı girebilir, yani
jetonsuz bir süreç payı bu yoldan tüketemez ve kapatma sırasını etkileyemez.

**250 ms** mimari seçimidir, ölçüm değildir (G/Ç turunun 20 ms'lik yoklama süresinin on katından fazla; döngü
arabiriminde küçük bir emniyet isteği olağan durumda tek okumada tamamlanır).

## Bulgu (a) — 56 genel + 8 emniyet başlığı: yeni acil durdurma okunmadan 503

**Güncel kodda doğrulama:** Doğru. `dogrulanmis_suren` gövdesi beklenen doğrulanmış isteği (30 s'ye kadar,
`sure::govde`) korunan sayıyordu; 8 pay yuvası böyle dolunca `kabul_karari` `reddet` veriyor, `sunucu.cpp` 503 yazıp
soketi kapatıyordu.

**Yeniden üretim (gerçek `ida_sim`, düzeltmeden önceki ikili, SIL 1x, `--a3-port 0`, ham soketler):** 56 bağlantı
`POST /api/v1/senaryo/dogrula` başlığı (Bearer geçerli, `Content-Length: 2097152`, gövde yok); 8 bağlantı
`POST /api/v1/emniyet/degistir` başlığı (Bearer + kayıtlı `Ida-Istemci`, `Content-Length: 200`, gövde yok); 150 ms
sonra yeni bağlantıdan `acil_durdurma: basili`:

```
ÖNCE:  istek HTTP 503 (0,2 ms)  → GET /emniyet: "acil_durdurma":"serbest", emniyet_rev 2   ← mandala ulaşmadı
SONRA: istek HTTP 202 (91,8 ms) → GET /emniyet: "acil_durdurma":"basili",  emniyet_rev 4
```

91,8 ms: pencerenin kalanıdır (başlıklar 150 ms önce gönderilmişti; 250 − 150 ≈ 100 ms). En kötü durum (başlıklar
acil durdurmayla aynı anda gelirse) ≈ 250 ms + bir tur; ölçülmedi, yapıdan.

**Kalan sınır:** aşağıda "Kalan sınırlar" (1), (2), (3).

## Bulgu (d1) — yanıtı tamponlanmış kapasite reddi bağlantıları son 8 yuvayı tutuyor

**Güncel kodda doğrulama:** Doğru. Kapasite reddi alan önceden doğrulanmış bağlantı, 503'ü yazılana dek
`hic_dogrulandi && bekleyen_cikis() > 0` ile korunan sayılıyordu; aynı G/Ç turunda (okuma → kabul → yazma sırası)
gelen yeni bağlantı 64 korunan görüp okunmadan 503 alıyordu.

**Ne yapıldı:** Bekleyen çıkışı YALNIZ kapasite reddinden oluşan bağlantı (`ret_bekliyor`) korunan sayılmaz ve yer
açılırken önce kapatılır (kaybı yalnız bir 503 yanıtıdır). Önünde başka yanıtı bekleyen bağlantı bu sınıfa girmez
(emniyet payında süreli korunur).

**Yeniden üretim:** Yarış tek turluktur; ham Python denemesinde düzeltmeden önceki ikiliyle tutturulamadı (HTTP 202,
19,1 ms). Bütünleme testinde G/Ç iş parçacığı bekletilen genel gövdelere veri akıtılarak meşgul tutulup yarış
zorlandı: düzeltmesiz çekirdekle 3 koşunun 3'ünde yeniden üretildi (aşağıda). Düzeltilmiş ikili: Python denemesi
HTTP 202 (27,6 ms), `acil_durdurma: basili`.

## Bulgu (d2) — kapasite reddi, aynı bağlantıdaki TAM acil durdurma isteğini atıyor

**Güncel kodda doğrulama:** Doğru. `genel_kapasite_reddi` `b.girdi.clear()` yapıyordu ve `cercevele` hemen
dönüyordu; aynı okumada gelen sonraki istek hiç çerçevelenmiyordu (W4-K23 3'e aykırı).

**Ne yapıldı:** Kapasite reddinde tampon atılmaz. Soketten okuma durur (bağlantı yine 503 + kapanış alır);
reddedilen isteğin gövdesi tamamen tampondaysa atlanır ve tamponda TAM bulunan sonraki istekler çerçevelenir
(`kapanis_taramasi`). Emniyet payı uçlarına gidenler sıraya girer: kısıtlayan olan, var olan öne alma yoluyla
(`one_isle`; yalnız geçerli Bearer'lı istek, tam kimlik denetimiyle) 503'ün arkasında beklemeden işlenir, yanıtı
kapanışta atılır, etkisi atılmaz; gevşeten olan kapanışta jeton kuralıyla (W4-K23 4) atılır. Öteki istekler
yanıtsız atılır. Reddedilen isteğin gövdesi tamponda tam değilse eski davranış (tarama yok).

**Yeniden üretim (gerçek `ida_sim`):** 56 genel istek sürerken tek bağlantıda, tek yazımda
`GET /api/v1/emniyet` + tam `POST /api/v1/emniyet/degistir` (`acil_durdurma: basili`):

```
ÖNCE:  yanıt HTTP 503 (0,4 ms) → GET /emniyet: "acil_durdurma":"serbest", emniyet_rev 2   ← istek atıldı
SONRA: yanıt HTTP 503 (1,3 ms) → GET /emniyet: "acil_durdurma":"basili",  emniyet_rev 4   (503 genel isteğin yanıtıdır)
```

**Kalan sınır:** acil durdurmanın kendi yanıtı (202) istemciye gitmez (bağlantı öndeki isteğin 503'üyle kapanır;
HTTP/1.1 sırası). İstemci sonucu `GET /emniyet` ya da olaydan öğrenir. Reddedilen isteğin gövdesi tamponda yarımsa
arkasındaki istek zaten tamponda tam değildir (kural kapsamı dışı).

## Bulgu (c), simülatör yarısı — istemci kaydı emniyet payından yararlanır

`POST /api/v1/istemciler` genel kapasite kapısından muaf tutuldu (`emniyet_payi_ucu`). A3-K50 aynen: kayıtsız ya da
`Ida-Istemci`'siz emniyet isteği yine reddedilir; yalnız KAYIT isteği kapasite yüzünden reddedilmez. Jetonsuz kayıt
isteği korunan duruma geçemez (payı tüketemez). Deneme sonuçları raporun sonunda ("(c) denemesi").

**Kalan sınır:** istemci oturumu sınırı (`sinir::istemci` = 1024) doluysa kayıt yine 503 `mesgul` alır (Sol'un (c)
bulgusunun ikinci kolu); bu turda dokunulmadı (kapasite değil kayıt tablosu sınırı; eski kayıtların düşürülmesi ayrı
karar ister).

## Kalan sınırlar (hangi koşulda hâlâ ulaşmaz / gecikir)

1. **Gecikme üst sınırı sıfır değil:** sınır dolu ve 8 pay yuvasının tamamı penceresi dolmamış doğrulanmış
   bağlantılarca tutuluyorsa yeni bağlantı en çok ≈ 250 ms + bir tur bekler.
2. **Jeton sahibi, sürekli yeniden bağlanan bir saldırgan:** pencere kapanan her yuvayı yeni bağlantıyla yeniden
   alabilir; meşru bağlantı dinleme kuyruğunda FIFO sırasını bekler (sınırlı ama kuyruk boyuna bağlı; ölçülmedi).
   Jeton sahibi W4-K23 tehdit modelinin dışındadır.
3. **Jetonsuz yerel süreç + dolu genel kapasite:** 56 genel yuva meşru/jetonlu isteklerle doluyken jetonsuz bir süreç
   8 pay yuvasını sessiz bağlantılarla doldurursa her biri W4-K23 2' gereği 2 s kapatılamaz; yeni bağlantı o kadar
   (ve sürekli saldırıda dinleme kuyruğu sırası kadar) bekler. Bu davranış bu turdan önce de vardı ve K23'ün kesin
   kuralıdır; DEĞİŞTİRİLMEDİ. Mimar kararı gerekirse: pay yuvalarındaki okunmamış bağlantı için daha kısa süre.
4. **Yarım gönderilmiş kısıtlayan istek:** gövdesi 250 ms içinde tamamlanmayan emniyet isteği, sınır doluysa ve başka
   aday yoksa kapatılabilir (istek uygulanmaz; tam istek hiçbir zaman bu duruma düşmez, çünkü çerçevelendiği anda
   işlenir). Meşru yavaş istemci yalnız bu koşulda (sınır dolu + başka aday yok) kesilir; olağan durumda 30 s'lik
   gövde süresi aynen geçerlidir. Sınır doluyken kapatılan emniyet payı bağlantısının bekleyen YANITI da kaybolabilir
   (etki uygulanmıştır). Sayaç: `SunucuSayaclari::emniyet_koruma_asimi`.
5. **Aralıksız ardışık emniyet isteği gönderen meşru istemci** (yanıtı alır almaz yenisini gönderen betik) K-3
   yüzünden penceresini yenileyemez; 250 ms'den sonra, yalnız (4)'teki koşulda kapatılabilir.
6. **Genel uçlar korunmaz:** genel kapasite (56) doluyken `GET /api/v1/emniyet`, `/durum` gibi okuma uçları 503 alır
   (panel durumu göremez); bu, emniyet girdisinin ulaşmasını engellemez.
7. `azami_http < 8` (yalnız birim sınamaları) için emniyet payı yoktur; eski davranış geçerlidir.
8. Tarayıcının köken başına bağlantı havuzu ve panelin davranışı web tarafındadır (bu turda dokunulmadı).

## Yeni hizmet reddi yolu açıldı mı

- Pencere dolan bağlantı kendiliğinden kapatılmaz; yalnız sınır doluyken, başka aday yokken ve yeni bağlantı
  beklerken kapatılır (tembel). Olağan yükte hiçbir bağlantı bu yüzden kesilmez.
- Jetonsuz bağlantılar yeni sınıflara giremez; payı ya da kapatma sırasını etkileyemez. W4-K23 3'' (çıkış toplamı)
  ve 2'/2'' değişmedi.
- Kapanış taraması yalnız tamponda zaten bulunan baytları işler (yeni okuma yok); sıra sınırları (`http_sira`,
  `http_sira_bayt`) aynen uygulanır; her dönüşte en az bir başlık tüketildiği için döngü sonludur.
- `bos_gozle` tur başına bağlantı sayısı kadar (≤ 64 + WS) sabit iş; bellek ayırmaz. Dünya döngüsüne dokunulmadı.

## Testler

Yeni bütünleme testleri (`tests/butunleme/test_a3.cpp`, `emniyet_dar_test`; gerçek kitaplık yolu: HTTP → A3
çekirdeği → alıcı → dünya; SIL; kanca dünyayı b = 400 sınırında bekletir). Beklenti sözleşmeden (A3-K59, W4-K23):
acil durdurma 202 `kuyrukta` alır, sonucu `uygulandi` ve `t_ns` = kabul edildiği sınır (500 000 000 ns), fiziğe giden
b = 400 girdisinde acil durdurma etkindir. Düzeltmenin iç sayılarına (250 ms, sınıf sırası) bağlı değildir.

| Test | Durum | Düzeltmesiz `cekirdek.cpp` | Düzeltilmiş |
|---|---|---|---|
| `butunleme.a3_emniyet_payi_dolu_acil` | (a) | KALDI: `durum 503 mesgul`, `sonuç yok`, b = 400'de etkin değil | GEÇTİ (202; 93,3 ms) |
| `butunleme.a3_ret_tamponlu_acil` | (d1) | KALDI (3 koşunun 3'ünde): `durum 503 mesgul`, `sonuç yok` | GEÇTİ (202; 34,7 ms) |
| `butunleme.a3_kapasite_reddi_ardindan_acil` | (d2) | KALDI: b = 400'de acil durdurma etkin değil | GEÇTİ |

(d1) testi yarışı zorlar ama beklentisi yarışın sonucundan bağımsızdır; düzeltmesiz kodda yarış tutmazsa test geçer
(bu Mac'te 3/3 tuttu). Süreler tanı çıktısıdır, ölçüt değildir.

**Tam tur:** `ctest --test-dir build/host-release -R '^(sim\.a3|butunleme\.a3)' -j 6 --timeout 300` → 92 testin 92'si
geçti (96,6 s); 6 web/Node testi atlandı (`butunleme.a3_*_web`, `sim.a3.uyum_web_cozucu`, `sim.a3.uctan_uca_web`).
`butunleme.a3_kayit_dolu_acil` (önceki turun testi; Ö-9 ve kayıt sınırı) geçiyor. `sim.a3.*` birim sınamaları
(W4-K23 kuralları dahil) değiştirilmeden geçiyor.

**Gerileme:** `ida_sim --senaryo scenarios/z1.toml --sil-hiz 0 --csv …` düzeltmeden önceki ve sonraki ikiliyle:
`cmp` aynı (18 001 satır).

## (c) denemesi (gerçek `ida_sim`; 56 genel istek sürerken yeni panelin akışı)

```
ÖNCE:  Ida-Istemci'siz acil: 400 gecersiz_istek | kayıtsız kimlikle (999) acil: 400 gecersiz_istek |
       POST /istemciler: 503 mesgul | acil durdurma gönderilemedi            → "acil_durdurma":"serbest"
SONRA: Ida-Istemci'siz acil: 400 gecersiz_istek | kayıtsız kimlikle (999) acil: 400 gecersiz_istek |
       POST /istemciler: 200 | kayıt sonrası acil: 202 (kayıt + acil 2,4 ms)  → "acil_durdurma":"basili"
```

A3-K50 önce ve sonra aynı: kayıtsız istemcinin emniyet isteği reddedilir.

## Doğrulanan / doğrulanmayan

**Doğrulandı:** üç bulgunun ve (c)'nin gerçek `ida_sim` ile önce/sonra denemesi ((d1) için önce durumu yalnız
bütünleme testinde); üç yeni testin düzeltmesiz çekirdekle kaldığı, düzeltilmişle geçtiği; A3 test turu (92/92);
z1 CSV eşitliği; derleme (macOS, host-release; yeni uyarı yok).

**Doğrulanmadı:**

- Windows/MSVC derlemesi ve `/W4 /analyze` (bu makinede koşulamaz; kod o gözle yazıldı). Windows'ta yoklama süresi
  sistem tikine yuvarlanır; 250 ms + tur sınırı orada ölçülmedi.
- En kötü durum gecikmesi (≈ 250 ms + tur) ölçülmedi; görülen değerler 91,8 ms ve 93,3 ms (pencerenin kalanı).
- K-3 (pencerenin ardışık isteklerle uzatılamaması) ve K-2'deki eski `genel` deliği için ayrı test yazılmadı; kod
  okumasına dayanır.
- Kalan sınır (2) ve (3)'teki dinleme kuyruğu beklemeleri ölçülmedi.
- Chunked gövdeli reddedilen isteğin atlanması (`reddedilen_govdeyi_atla`) ayrıca denenmedi; denenen yol gövdesiz
  `GET` + `Content-Length`'li acil durdurmadır.
- Tarayıcıyla (gerçek panel) deneme yapılmadı; web tarafı başka işte.

## Mimara notlar

- W4-K23 (2)'nin emniyet payı için daraltılması (K-1) ve yer açarken sınıf sırası (ret bekleyen → olağan → penceresi
  dolmuş) karar notu ister (`docs/gorevler/W4-ortak.md`; bu turda yazılmadı).
- Sol'un (a) altında not ettiği şema sapması (`beklenen_run_id` atlanınca `null` eklenmesi, A3-K54 1.0.2) bu turun
  kapsamında değildi; dokunulmadı.
- İstemci oturumu sınırı (1024) dolunca kaydın reddi ((c)'nin ikinci kolu) açık.
