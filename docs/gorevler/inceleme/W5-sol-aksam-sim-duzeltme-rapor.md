# Sol akşam incelemesi (2026-12-01) — simülatör tarafı düzeltme turu raporu

Girdi: `docs/gorevler/inceleme/W5-sol-inceleme-aksam-1201.md`. Bu turun bulguları: **1 (kritik, K21), 4, 6, 7** ve
kısmen **8**. Bulgu 2, 3, 5, 9 web tarafındadır; bu turda dokunulmadı. Taban: `2dde605`.

Sınıf: **emniyet isteğinin ulaşmasına dokunur (K21 bulgusu); dar denetim gerekir.** Emniyet mantığına (mandal,
revizyon, onay jetonu; `core/src/emniyet`, `core/src/atis`) dokunulmadı; `core/`, `protocol/`, `firmware/`, `web/`,
`viz/`, `docs/sozlesmeler/`, `sim/fizik/`, `sim/sonar/`, `sim/kopru/` değişmedi.

Değişen dosyalar: `sim/a3/src/cekirdek.cpp`, `sim/a3/include/ida/a3/sunucu.hpp` (yalnız bir sayaç),
`sim/sunucu/src/sunucu.cpp`, `sim/sunucu/src/kayit_uclari.{hpp,cpp}`, `sim/sunucu/src/izleme_surucu.{hpp,cpp}`,
`tests/butunleme/test_a3.cpp`, `tests/butunleme/CMakeLists.txt`.

## Bulgu 1 (K21, kritik) — kayıt istekleri HTTP kapasitesini doldurunca acil durdurma 503 alıyor

**Doğru mu:** Doğru. `dogrulanmis_suren` (`sim/a3/src/cekirdek.cpp`) `126721e` ile işçide bekleyen isteği
(`asenkron_bekliyor`) ve akışlı indirmeyi (`kayit_indirme`) çıkış tamponu boşken de korunan sayıyor;
`kabul_karari`/`ac` sınır (`azami_http` = 64) yalnız korunan bağlantılarla doluyken yeni bağlantıyı reddediyor ve
`sim/a3/src/sunucu.cpp` isteği OKUMADAN 503 yazıp soketi kapatıyor. Kayıt indirmelerinin sayısında sınır yoktu.

**Yeniden üretim (gerçek `ida_sim`, düzeltmeden önceki ikili, SIL 1x, A3 açık, kayıt dizininde 48 MiB dosya):**
64 bağlantı `GET /api/v1/kayitlar/{run_id}/dosya` yapıp yanıtı okumuyor; ardından yeni bağlantıdan
`POST /api/v1/emniyet/degistir` (`acil_durdurma: basili`):

```
yuk=0:  acil durdurma istegi HTTP 202 → komut durumu uygulandi (uygulama_adimi 821)
yuk=64: acil durdurma istegi HTTP 503 {"hata":{"kod":"mesgul","ileti":"bağlantı sınırı dolu"}}   ← istek mandala ulaşmadı
        indirmeler: 200=64
```

**Ne yapıldı (`sim/a3/src/cekirdek.cpp`):**

1. *Kayıt işleri için ayrı, daha düşük eşzamanlılık sınırı* (`kayit_isi_siniri()`: 64 yuvada 4; `azami_http/4`,
   1…4). Kayıt işçisi istekleri (liste, üst veri, dosya, silme) ve akışlı indirmeler `kayit_isi` ile işaretlenir;
   sınır doluyken gelen kayıt isteği hemen 503 `mesgul` alır (bağlantısı boşta kalır ve tahliye edilebilir).
   Başlamış indirmeler korunmayı sürdürür: `dogrulanmis_suren` değişmedi, yani `126721e`'nin kapattığı kesik indirme
   (Ö-9) geri gelmez; yalnız sayıları sınırlıdır. 4 değeri mimari seçimidir (tarayıcının köken başına eşzamanlı
   HTTP/1.1 bağlantı sayısının — genel bilgi 6, burada ölçülmedi — altında kalsın diye); ölçüm değildir.
2. *Emniyet uçlarına ayrılan kabul kapasitesi* (`ayrilan_emniyet()`: 64 yuvada 8; `azami_http/8`, en çok 8).
   Emniyet ucu (`/api/v1/emniyet/degistir`, `/api/v1/yer_istasyonu/komut`) dışındaki bir isteğin başlığı
   çerçevelendiğinde, bağlantısı korunan duruma geçebilecekse (kimliği doğrulanmış) ve emniyet ucu dışı korunan
   bağlantı sayısı `azami_http - ayrilan_emniyet()` değerine ulaşmışsa istek gövdesi okunmadan 503 `mesgul` alır ve
   bağlantı kapanır (`genel_kapasite_reddi`, sayaç `SunucuSayaclari::genel_kapasite_reddi`). Değişmez: emniyet ucu
   dışındaki istekler (uzun işlemler dahil) korunan bağlantı olarak en çok 56 yuva tutabilir; kalan 8 yuva ya boştur,
   ya tahliye edilebilir, ya henüz okunmamıştır (kabul o turda bekler; W4-K23 2''), ya da yalnız emniyet uçlarına
   istek yapmış bağlantıdır. Kabul yolu (`kabul_karari`, `ac`) ve tahliye kuralı değişmedi; tahliye edilen yalnız
   isteği sürmeyen bağlantıdır, emniyet isteği süren bağlantı hiçbir zaman tahliye edilmez.
3. *Kimlik doğrulama aynen:* emniyet isteği olağan yoldan (`istek_isle`: erişim jetonu, Host/Origin, istemci
   kimliği, şema) geçer; ayrılan kapasite hiçbir denetimi atlamaz, "hızlı yol" yoktur.

Kabul: `azami_http < 8` yapılandırmasında (yalnız birim sınamaları 2 ve 4 kullanıyor) ayırma yoktur
(`ayrilan_emniyet() == 0`); gerçek sunucu 64 ile koşar.

**Nasıl doğrulandı:**

- Aynı deneme, düzeltilmiş ikili:

```
yuk=0:  acil durdurma istegi HTTP 202 (0.2 ms) → uygulandi (istekten önce okunan adım 800, uygulama_adimi 849)
yuk=64: acil durdurma istegi HTTP 202 (0.3 ms) → uygulandi (istekten önce okunan adım 1200, uygulama_adimi 1257)
        emniyet: acil_durdurma basili, emniyet_rev 4
        indirmeler: 200=4 (tam inen 4), 503=60, yanitsiz/kesik=0
```

  Adım farkı (49 ve 57 adım; 1 adım = 1,25 ms) kaba bir ölçüdür: `GET /api/v1/durum` anlık görüntüsü seyrek
  yenilendiği için (görülen değerler 400'ün katı) farkın çoğu görüntünün yaşıdır; yüklü ve yüksüz durum aynı
  mertebededir. Kesin karşılaştırma bütünleme testindedir (aşağıda): istek, kabul edildiği sınırda uygulanır
  (0 adım gecikme), yüksüz durumdaki (`butunleme.a3_kisitlayan_ardisik`) ile aynı.
- Yeni bütünleme testi `butunleme.a3_kayit_dolu_acil` (`tests/butunleme/test_a3.cpp`): gerçek kitaplık yolu
  (HTTP → A3 çekirdeği → alıcı → dünya), SIL, kayıt açık. 64 bağlantı kayıt indirme isteği yapıp okumazken yeni
  bağlantıdan acil durdurma: beklenen 202 `kuyrukta`, sonucu `uygulandi` ve `t_ns` = kabul edildiği sınır
  (b = 400); başlamış indirmeler tam ve doğru içerikle iner, her kayıt isteği yanıt alır. Beklenti sözleşmeden
  yazıldı (A3-K59, W4-K23: kısıtlayan istek atlanmaz), düzeltmenin iç sayılarına (4, 8) bağlı değildir.
  Düzeltmeden önceki `cekirdek.cpp` ile test KALIYOR (`durum 503 mesgul`, `sonuç yok`), düzeltmeyle GEÇİYOR
  (`tam inen 4, kesik 0, 503 60, yanıtsız 0`).

**Açık kalan:** Ayrılan 8 yuvanın tamamı aynı anda emniyet uçlarına süren isteklerle (ör. gövdesi yarım kalmış
kimliği doğrulanmış istekler; istek zaman aşımlarıyla sınırlı) doluysa ve öteki 56 yuva da korunuyorsa yeni bağlantı
yine 503 alır; sonlu kapasitede bu kaçınılmazdır ve jeton sahibi bir istemcinin kusurlu davranışını gerektirir.
Tarayıcı tarafındaki bağlantı havuzu (Bulgu 2 ile ilgili) bu turun kapsamı dışındadır.

## Bulgu 4 — duraklatmada köprüde eski `manual` beklerken yeni sıfır sürdürmeyi bekliyor

**Doğru mu:** Doğru (emülatörsüz yol, L0). `a3_manual_hizmet` duran sınırda ilk isteği çekip köprüye veriyor
(`manual_son_ns_ = t`, köprüde `manual_bekleyen`); sim zamanı ilerlemediği için ikinci istek
`t - manual_son_ns_ < 20 ms` kapısında kalıyor. Sürdürmede köprü penceresi yuvadaki eski ekseni yazıyor; yeni
(sıfır) eksen ancak 20 ms sim zamanı sonra çekiliyor.

**Ne yapıldı (`sim/sunucu/src/sunucu.cpp`, `a3_manual_hizmet`):** Duran sınırda köprü yuvasında bekleyen `manual`
varken (`k_->manual_bekliyor()`) 20 ms kapısı uygulanmaz: en yeni istek çekilir, `a3_yi_uygula`dan (revizyon/oturum
denetimi) geçerse köprünün var olan birleştirme yolu yuvadaki eskiyi onunla değiştirir ve eskiye
`ACCEPTED`/`COALESCED` verir. Sınır başına en çok bir istek çekilir. `kopru_parti.cpp` DEĞİŞMEDİ: A1 tel hız sınırı
(50 Hz) köprünün kendi kapısında (`manual_son_t_ns`) aynen durur; A1-K129, daraltıcı yolları ve kredi/kova hesabı
aynıdır.

**Nasıl doğrulandı:** Gerçek `ida_sim` (SIL 1x, A3 açık, L0): `calistirma/duraklat`, ardından `manual`
`axes=[0.5,0,0,0,0,0]` ve 0,3 s sonra `axes=[0,…,0]`; sürdürmeden önce komut sorguları ve olaylar okundu.

```
ÖNCE:  manual 1 (sıfır dışı) uygulandi (adım 809), `karta_iletildi`;  manual 2 (sıfır) duraklatma boyunca `kuyrukta`
       → köprü yuvasında sıfır dışı eksen bekliyor (yeniden üretim)
SONRA: manual 1 uygulandi (adım 805); manual 2 (sıfır) aynı duran sınırda uygulandi ve `karta_iletildi`;
       manual 1 için `yer_istasyonu_yaniti` kabul, veri {ack: ACCEPTED, reason: 15 = COALESCED}
       → köprü yuvasında artık sıfır eksen bekliyor
```

Sürdürmeden sonra tele yazılan çerçevenin içeriği ayrıca yakalanmadı (köprünün birleştirme yolu ve tel kapısı
değişmedi; `COALESCED` sonucu yuvanın değiştiğini gösterir) — **telde doğrulanmadı.** Bu senaryo için kalıcı test
yazılmadı (K35; görev yalnız Bulgu 1 testini istedi).

**Açık kalan:** Emülatörlü profilde (L1+) duraklatmadaki ilk `manual` köprüde değil emülatör kuyruğundadır;
orada sıra korunur (eski eksen kendi gecikmesiyle, yeni eksen ardından gider). Görev yalnız köprü yuvasını
kapsıyordu; emülatör kuyruğundaki `manual`ın duraklatmada değiştirilmesi ayrı karar ister.

## Bulgu 6 — eski bileşik komut iki `oturum_yok` aşama olayı alabiliyor

**Doğru mu:** Doğru. A zinciri oturum bitişiyle sonlanınca (`a3_bilesik_sonuc`) aşama olayı bir kez yayımlanıyor,
ama A'nın adımı emülatör kuyruğunda kalıyor. B zinciri başlayınca `BilesikKomut::baslat` tekilleştirme bayrağını ve
`komut_no_`yu B'ye çeviriyor; A'nın adımı kuyruktan çıkarken (`emu_yukari_karar`, `emu_teslim`)
`a3_bilesik_oturum_yok` içinde `bilesik_.komut_no() == komut_no` tutmadığı için koşulsuz ikinci olay üretiliyor.

**Ne yapıldı (`sim/sunucu/src/sunucu.cpp`):** `a3_bilesik_sonuc` zincirin nihai sonucunu verdiği yerde
`emu_bilesik_adimini_cikar(komut_no)` çağırır: zincirin emülatörde bekleyen adımı iki kuyruktan da (teslim kuyruğu
`bekleyen`, giriş kuyruğunun iki iç kuyruğu) çıkarılır ve A6 kararı (`kopuk`) bir kez yazılır. Aşama olayı
zincirin nihai sonucuyla aynı yerde, var olan bayrakla tekildir; sonradan çıkacak yetim adım kalmadığı için ikinci
olay oluşmaz. Eski savunma dalları (yetim adım) yerinde bırakıldı. Bileşik adımlar nötr komutlardır
(görev/parametre): daraltıcı sayımı, revizyon, kabul denetimleri ve kuyruk sınırları (yedi Emniyet kararı,
`docs/gorevler/W5-hil-emulator.md`) değişmedi. Silme bellek ayırmaz.

**Nasıl doğrulandı:** Kod okuması, derleme, mevcut testler. **Doğrulanmadı: senaryo çalışma zamanında yeniden
üretilmedi** (emülatörde geciken adım + oturum bitişi + yeni zincir).

## Bulgu 7 — kayıt silme ile izleme açılışı arasında yarış; etkin kayıt açma dünya iş parçacığını bekletiyor

**Doğru mu:** Doğru. (a) Silme işçisi `siliniyor_` işaretini koyup kilidi bırakıyor; `IzlenenKayit` kurucusu
işarete bakmadan `izlenen_run_id_` yazıyor ve dosya açılabiliyor. (b) `etkin_kayit` aynı kimliğin silinmesi
bitene dek dünya iş parçacığında koşul değişkeninde bekliyordu (kimlik rastgele olduğu için pratikte oluşmaz, ama
yol vardı). Ek: `IzlenenKayit`/`EtkinKayit` yıkıcıları sahipliği koşulsuz siliyordu.

**Ne yapıldı (`sim/sunucu/src/kayit_uclari.{hpp,cpp}`, `izleme_surucu.cpp`, `sunucu.cpp`):** Tek sahiplik kararı,
aynı kilit (`etkin_m_`) altında ve beklemeden: `sahiplik_al` kimliğin silinmesi sürüyorsa `false` döner (etkin ve
izlenen için aynı işlev); silme, kimlik etkin ya da izleniyorsa (ya da silinmesi zaten sürüyorsa)
`gecersiz_durum` ile hemen reddedilir. Koşul değişkeni kaldırıldı: DÜNYA İŞ PARÇACIĞI HİÇBİR YOLDA silmeyi beklemez.
Çakışmada `izleme/baslat` `gecersiz_durum` ("kaydın silinmesi sürüyor") alır ve dosyayı açmaz; etkin kayıt
açılışı hata verir ("aynı kimlikli kaydın silinmesi sürüyor", var olan "kayıt açılamadı" yolu). `siliniyor_`
işareti kapsam bekçisiyle (`IsaretBirak`) her çıkışta — hata ve istisna dahil — kaldırılır. Yıkıcılar yalnız kendi
aldıkları kimliği bırakır.

**Nasıl doğrulandı:** Kod okuması ve derleme. Depoda `izleme/baslat` ya da `KayitUclari` yolunu koşturan otomatik
test YOK (arandı: `sim/sunucu/test`, `sim/a3/test`, `tests/`); bu yüzden gerçek `ida_sim` ile olağan akışın
bozulmadığı elle denendi (SIL, A3 açık, `--a3-bekle --a3-surekli`, gerçek 4,7 MB'lık kayıt):

```
izleme/baslat            → uygulandi, durum izleme
kayitlar/{id}/sil        → 409 gecersiz_durum "izlenen kaydın dosyası silinemez; önce izlemeyi bitirin"
izleme/ara (t = 10 s)    → uygulandi
izleme/bitir             → uygulandi, durum yuklendi
kayitlar/{id}/sil        → 200 kabul; liste ve dizin boş   (sahiplik izleme bitince bırakıldı)
```

**Doğrulanmadı: yarışın kendisi (silme sürerken izleme/etkin kayıt açılışı) çalışma zamanında zorlanarak
gösterilmedi;** çakışma dalları (`sahiplik_al` false) yalnız kod okumasıyla denetlendi.

**Açık kalan:** Fizik tekrarı hazırlığı (`tekrar_surucu.cpp`, `kayitlar_.izle`) kaynağı işçide açarken silmeye
karşı sahiplik almıyor; bulgunun kapsamında değildi, dokunulmadı.

## Bulgu 8 — dilimli arama (kısmen)

**Doğru mu:** Doğru (kod okuması): `arama_bitir` ve `sonuc` içindeki `halka_bekle` dönüşleri yok sayılıyor; halka
3 s dolu kalırsa `komut_sonucu` yayımlanmadan ilerleniyor.

**Ne yapıldı (`sim/sunucu/src/izleme_surucu.{hpp,cpp}`):** Yalnız "nihai sonuç kaybolmasın" kısmı:
`IzlemeSurucu::sonuc` bekleme süresi dolarsa sonucu `bekleyen_sonuclar_` kuyruğunda saklar; her bekleme turunda
(`ilerlet`) beklemesiz ve sırayla yeniden denenir (bekleyen varken yeni sonuç da arkasına girer).

**Nasıl doğrulandı:** Derleme; gerçek `ida_sim` ile `izleme/ara` olağan yoldan `uygulandi` sonucu verdi (yukarıdaki
deneme). **Doğrulanmadı: saklama/yeniden deneme dalı çalışma zamanında koşturulmadı** (halkanın 3 s dolu kalması
zorlanmadı); yalnız kod okumasıyla denetlendi.

**Açık kalan (dokunulmadı):** okumanın ve özet oluşturmanın işçiye taşınması; dünya iş parçacığında dosya okuma ve
bellek ayırma; `arandi`/`ozet` işaretleri ile özet karelerinin yayın baskısında (3 s zaman aşımı) kaybolabilmesi ve
her biri için 3 s'ye kadar bekleme; olay (`konum_olayi`, `uyari`) kayıpları.

## Doğrulama

- Derleme: `cmake --preset host-release … && cmake --build build/host-release` — hatasız; derleyici uyarısı yok
  (bağlayıcının önceden de var olan "ignoring duplicate libraries" satırları dışında). Windows/MSVC derlemesi bu
  turda KOŞULMADI (yalnız `/W4 /analyze` gözüyle okundu) — **doğrulanmadı.**
- Gerileme: `ida_sim --senaryo scenarios/z1.toml --sil-hiz 0 --csv` çıktısı önce/sonra bayt bayt aynı (`cmp`).
- Testler (macOS, `host-release`; kullanıcının 2026-12-01 izniyle koşturuldu):
  - İstenen küme `ctest -R '^(sim\.a3|sim\.sunucu|butunleme\.(a3|kayit|tekrar))' -j 6 --timeout 300`: 117 testten
    110'u geçti, 6'sı atlandı (web/Node testleri: `butunleme.a3_*_web` 4, `sim.a3.uyum_web_cozucu`,
    `sim.a3.uctan_uca_web`; bu çalışma ağacında web derlemesi yok — **koşmadı**), 1'i kaldı:
    `butunleme.kayit_hil_sayac`. Kalan ölçüt bir duvar saati ölçümüdür
    (`kayit_hil.cagri_en_kotu`: kayıt üretici çağrısının en uzunu 2232,6 µs, eşik < 1000 µs); TF sayısı, kaçırılan
    parti ve bütçe aşımı ölçütleri sağlandı. Test tek başına üç kez yeniden koşturuldu, üçünde de geçti (en uzun
    çağrı 749,2 µs — öteki testler hâlâ koşarken —, sonra 21,0 µs ve 7,4 µs). Bu turda kayıt üretici yoluna
    (`sim/kayit`, `kayit_yaz`) dokunulmadı; aynı makinede başka agent'ların `ida_sim` süreçleri ve derlemeleri
    koşuyordu. Neden olarak makine yükü DEĞERLENDİRİLDİ (ölçülen değerlerin 300 kat oynaması bunu destekler);
    tabanla aynı koşulda karşılaştırma yapılmadı (**kanıtlanmadı**). Emniyet doğrulaması değildir.
  - Emniyet testleri bu kümede geçti (ör. `sim.a3.baglanti_siniri_503`, `sim.a3.kabul_bekletme*`,
    `sim.a3.yer_acma_*`, `butunleme.a3_emniyet_yolu`, `butunleme.a3_emniyet_ret`,
    `butunleme.a3_kisitlayan_ardisik`, yeni `butunleme.a3_kayit_dolu_acil`).
  - Ek küme (Bulgu 4, 6, 7'nin dokunduğu yollar için; görevde istenmedi):
    `ctest -R '^(butunleme\.(duraklat|gorev|senaryo|hil|sunucu|izleme|emu|baglanti)|sim\.kopru|sim\.kayit)' -j 6`:
    163 testin 163'ü geçti.
- Elle deneme: gerçek `ida_sim`, SIL, A3 açık, geçici dizin; süreçler kapatıldı; karta ve seri porta dokunulmadı;
  atışla ilgili komut gönderilmedi.
