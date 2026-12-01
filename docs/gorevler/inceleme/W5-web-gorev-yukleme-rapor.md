# W5-gorev-yukleme (W) Web Tarafı — Tamamlama ve İnceleme Raporu

## 1. Kapsam ve Komut Bazında Durum

Bu çalışma `docs/gorevler/W5-gorev-yukleme.md` görev belgesinin yalnız **(W) web tarafını** tamamlar; `sim/` dizinine ve emniyet/atış dosyalarına dokunulmamıştır. Çalışma ağacındaki altı yeni taslak dosya satır satır denetlenip düzeltilmiş, ardından kabuğa ve sahte A3 sunucusuna dar, eklemeli bağlamalar yapılmıştır.

| Katalog komutu (`protocol/komutlar.json`) | Web tarafındaki durum | Not |
|---|---|---|
| `mission_upload` (`items`) | Uygulandı ve bağlandı | `web/src/a3/gorev-istek.ts` + `web/src/paneller/gorev-yukle.ts`; tek yer istasyonu komutu (`EmniyetIstekleri.yerGonder`), bileşik yanıt (`ack`, `reason`, `adim`) izlenir. |
| `manual` (`axes[6]`) | Uygulandı ve bağlandı | `web/src/a3/elle-istek.ts` + `web/src/paneller/elle-kumanda.ts`; yalnız sunucunun bildirdiği kip `MANUAL` ve çalıştırma `kosuyor` iken etkin, üst sınır 20 Hz, bırakılınca havadaki istekler bitince tek sıfır eksen gönderir. |
| `param_apply` (`items`), `param_save` (`items`) | Bileşik sonuç desteği var; ayrı parametre arayüzü **eklenmedi** | Depodaki mevcut panellerde (`durum`, `grafik`, `harita`, `sonar`, `atis`, `emniyet`, `senaryo`, `ariza`) halihazırda bir parametre düzenleme arayüzü bulunmamaktadır. `docs/gorevler/W5-gorev-yukleme.md` §(W) 3. madde ("Varsa parametre arayüzü ... yoksa eklenmez") gereği yeni parametre arayüzü açılmamıştır. `gorev-istek.ts` içindeki `adimEtiketi`, `YerYanitIzleyici` (`save_gen`/`save_len`/`save_crc`) ve `bilesikGorunum` ile `web/arac/sahte-a3/sunucu.ts` bileşik yanıt üretimi `param_apply` ve `param_save` komutlarını da kapsar. |

## 2. Altı Taslak Dosyada Bulunan ve Düzeltilen Hatalar

### `web/src/a3/gorev-istek.ts`
- **Yanlış kural atfı (`nedenMetni`):** 128–131 aralığındaki bağlantı katmanı neden kodları için `A1-K120` yazıyordu (A1-K120 olay hız sınırlama kovalarına aittir). `protocol/komutlar.json` ve `protocol/ida.xml` ile uyumlu olarak `A4-K120` olarak düzeltildi.
- **`adimEtiketi` sınır denetimi:** Negatif, tamsayı olmayan veya `a1.tur` dizisinin dışına taşan `adim` / `tekrar` değerlerinde `'?'` dönmek yerine `null` dönecek biçimde sertleştirildi.
- **Şema denetimi (`alanHatasi`, `gorevOgeleriniDenetle`):**
  - `exclusiveMinimum` ve `exclusiveMaximum` kısıtları eklendi.
  - Zorunlu alan denetiminde prototip zincirini de gören `!(z in o)` yerine `!Object.hasOwn(o, z)` kullanıldı.
- **`YerYanitIzleyici` eksikleri:**
  - `o.kaynak_kayit` (tekrar oynatma / kayıttan gelen olaylar) artık yok sayılıyor.
  - `veri.adim` alanının beklenen tamsayı ya da `null` dışında bir değer taşıması durumu (`adimGecersiz`) yakalanıyor ve `bilesikGorunum` içinde yanlışlıkla "KART KABUL ETTİ" denmesi engelleniyor.
  - `param_save.sonuc` şemasındaki (`protocol/komutlar.json`, A1-K68) `save_gen`, `save_len`, `save_crc` alanları okunup kabul özetine eklendi.
- **`YerKatalogu` yarış ve bayatlık hatası:** Bağlantı koptuğunda eski katalog listesi temizlenmiyordu ve uçuşta bekleyen `yerKomutlari()` yanıtı kopma sonrası bayat liste yazabiliyordu. `nesil` sayacı, `kapali` bayrağı ve kopmada listeyi temizleyip dinleyicileri bilgilendirme eklendi.
- **`bilesikGorunum` (`desteklenmiyor`):** `desteklenmiyor` yanıtında sunucunun ilettiği `ack`, `reason`, `adim` ayrıntıları gizleniyordu; varsa metne eklendi.

### `web/src/a3/elle-istek.ts`
- **`sifirGonder()` etkinlik kapısını atlıyordu:** Yalnız bağlantı ve katalog kontrolü yapıyordu; kart `MANUAL` kipinde değilken veya çalıştırma koşmuyorken bile `manual` gönderilebiliyordu. `this.etkinlik().etkin` şartı zorunlu kılındı.
- **Kip/durum değişiminde gecikmeli durma ve gereksiz `manual` gönderimi:** `calistirma/durum` ve `kart/durum` çerçevelerinde `c.gecersiz` alanları kontrol edilmiyor, tekrar oynatma kipleri (`tekrar_fizik`, `tekrar_girdi_sil`, `tekrar_yeniden_kurma`; A3-K120 Tablo 4.15) ve `BAYRAK.KAYNAK_KAYIT` süzülmüyordu; ayrıca kip değiştiğinde akış bir sonraki zamanlayıcı tikine kadar durmuyor ve durunca `MANUAL` olmayan kipte bile sıfır eksen göndermeye çalışıyordu. `kosulDenetle()` eklendi, `durdur(neden, sifirGonderilsin)` parametresiyle yalnız izinli durumlarda sıfır eksen gönderilmesi sağlandı.
- **Kopmada bayat kip kalıntısı:** Bağlantı koptuğunda `calisma_`, `zamanKipi_`, `kip_`, `silahli_`, `kipAni` sıfırlanmıyordu; hızlı yeniden bağlanmada (< 2 s) önceki oturumun `MANUAL` bilgisi taze sanılabilirdi. Kopmada bütün önbellek sıfırlanıyor.
- **`ac()` hız ve aralık koruması:** `hz` sonlu olmayan (`NaN`) gelirse `setInterval(..., NaN)` 0 ms'ye düşüyordu ve `Math.round(1000 / sinirli)` yuvarlaması 20 Hz sınırını aşabiliyordu. `Number.isFinite` koruması ve `Math.ceil` ile en az 50 ms (≤ 20 Hz) garanti altına alındı; yeni basışta `this.no` temizleniyor.
- **`tik()` eksen dizisi uzunluğu:** `eksenler()` çıktısı 6 öğeli diziye sabitlendi (`ham[i] ?? 0`).
- **Olay eşleştirme (`olay()` ve `gonder()`):**
  - `o.kaynak_kayit` yok sayıldı.
  - `yer_istasyonu_komutu` ve `yer_istasyonu_yaniti` olayları `komut_no` üzerinden bu istemcinin gönderdiği komutlarla eşleştirildi (202 yanıtından önce gelenler `yerOlayArabellegi`'nde tamponlanır; geçmiş olaylar `o.gecmisten` başka komutları etkilemez).
  - `gonder()`, arabellekten gelen `komut_sonucu: 'reddedildi'` olayında `true` yerine `false` dönecek biçimde düzeltildi.
  - Kalıcı ret kodlarında (`durum_uygun_degil`, `izleme_etkin`, `komut_listede_yok`, `desteklenmiyor`), `oturum_yok`, kart `ret` ve `desteklenmiyor` durumlarında akış dururken ek sıfır eksen denemesi yapılmaz.

### `web/src/paneller/elle-kumanda.ts`
- **"Sıfır eksen gönder" düğmesi:** Etkin değilken `aria-disabled="true"` ve `kapali` sınıfı uygulanmıyordu; tıklama işleyicisinde de etkinlik kapısı yoktu. Düğme görsel ve işlevsel olarak `etkin` durumuna bağlandı.
- **Genel Boşluk tuşu dinleyicisi:** Panel veya "Elle kumanda" `<details>` bölümü kapalıyken bile Boşluk tuşunu yakalıyordu. `bolumGorunur()` (`kok.isConnected && kok.closest('details:not([open])') === null`) eklendi.
- **Neden kodu gösterimi:** Satır 227'de bütün neden kodlarına sabit `(A4 §3.17)` yazıyordu (128–131 kodları için yanlış). `gorev-istek.ts` içindeki `nedenMetni(ky.reason)` kullanıldı.
- **Basılı durum eşzamanlaması:** Akış dış nedenlerle (kip değişimi, ret, bölüm kapanışı) durduğunda yerel `basili` / `klavyeBasili` bayrakları `istek.dinle` içinde sıfırlanarak sonraki basışın takılması önlendi.
- **Sıklık seçici genişliği:** `20 Hz` metninin `.denetim-girdi` (`width: 56px`) içinde kırpılmaması için `gk-hiz` sınıfı eklendi.

### `web/src/paneller/gorev-kumanda-paneli.ts`
- Dış `<details class="gk-panel">` veya iç "Elle kumanda" `<details class="gk-bolum">` kapatıldığında açık bir elle kumanda akışı varsa hemen `void elle.birak()` çağıracak `toggle` dinleyicileri eklendi.

### `web/src/paneller/gorev-yukle.ts`
- **Canlı çalıştırma ve tekrar oynatma denetimi:** Taslak `calistirma/durum` kanalına abone değildi; canlı çalıştırma yokken (`bos`, `yuklendi`, `bitti`, `durduruldu`, `hata`, `izleme`) veya tekrar oynatma kiplerinde (`tekrar_*`, A3-K120 Tablo 4.15) "Görevi karta yükle" düğmesi etkin kalıyordu. Abonelik ve `yukleNedeni()` denetimi eklendi; önizleme/denetleme (`okuDenetle`) için katalog-şema koşulu ayrı `semaNedeni()` işleviyle ayrıldı.
- **Komut kaydı bağlama kalıbı:** `komutlar.kayitlar()[0]` okumasının yerine `ariza.ts` ve `senaryo.ts` panellerindeki `komutlar.dinle((_, kayit) => ...)` kalıbı (`bekleyenYukleme`) kullanıldı.
- **Eşzamansız yarış koruması (`okuNesli`):** `b.http.cozumlenmisSenaryo()` beklerken kaynak değiştirme, metin düzenleme, bağlantı kopması veya yeni senaryo yüklenmesi durumlarında eski yanıtın durumu ezmesi engellendi.
- **Yeni senaryo olayında geçersizleştirme:** Canlı `senaryo_yuklendi` olayı geldiğinde senaryo kaynağından önceden denetlenmiş `hazir` listesi sıfırlanıp kullanıcıya yeniden denetleme uyarısı gösteriliyor.

### `web/src/ortak/gorev-kumanda.css`
- `tema.css` / `paneller.css` içinde `.onay-ileti.kotu` kuralı tanımlı olmadığından "SIFIR EKSEN GÖNDERİLEMEDİ" uyarısı kırmızı görünmüyordu; `.gk-panel .onay-ileti.kotu { color: var(--kotu); }` eklendi.
- Boş durum satırlarının dikey boşluk üretmemesi için `.gk-panel .onay-ileti:empty, .gk-panel .aciklama-satiri:empty { display: none; }` ve sıklık seçici için `.gk-hiz { width: auto; min-width: 72px; }` eklendi.

## 3. Değiştirilen Dosyalar

Düzeltilen altı yeni dosya:
- `web/src/a3/gorev-istek.ts`
- `web/src/a3/elle-istek.ts`
- `web/src/ortak/gorev-kumanda.css`
- `web/src/paneller/elle-kumanda.ts`
- `web/src/paneller/gorev-yukle.ts`
- `web/src/paneller/gorev-kumanda-paneli.ts`

Var olan dosyalara yapılan dar, eklemeli değişiklikler (var olan satırlar yeniden sıralanmadı / biçimlendirilmedi):
- `web/src/a3/index.ts` — sona `export * from './gorev-istek';` ve `export * from './elle-istek';` eklendi.
- `web/src/ortak/stil.css` — sona `@import './gorev-kumanda.css';` eklendi.
- `web/src/paneller/harita.ts` — `gorevKumandaPaneli` içe aktarımı, `panelBaslat` geri çağrısında `komutlar` ve `emniyet` alımı ve `kok.append(gorevKumandaPaneli(...))` satırı eklendi.
- `web/arac/sahte-a3/sunucu.ts` — `emniyetKomutUygula` içinde bileşik komutlar (`t !== null && t.bilesik`) için yalın sahte `yer_istasyonu_yaniti` (`tur: 12`, `sonuc: 'kabul'`, `veri: { ack: 'ACCEPTED', reason: 0, adim: null }`, `param_save` için ek `save_*`) olayı eklendi.

Değiştirilmeyen ve bilinçli olarak dokunulmayan dosyalar:
- `web/src/paneller/index.ts` ve `web/src/ortak/kabuk.ts`: `web/src/paneller/index.ts` panel kartlarını `PANELLER` sabitinden dinamik üretir. Görev yükleme ve elle kumanda ayrı bir üst sayfa değil, `harita` paneli içinde gömülü bölüm olduğundan bu iki dosyada eklemeye gerek yoktur (kayıt paneli ekleyen paralel işle çakışma yaratmamak için dokunulmamıştır).
- `web/src/paneller/emniyet.ts`, `web/src/a3/emniyet-istek.ts`, `web/src/paneller/ariza.ts`, `web/src/paneller/durum.ts`, `sim/**`, `docs/DURUM.md`, `docs/research/**`, `AGENTS.md`, `docs/gorevler/W5-ortak.md`, `docs/mimari/**`, `docs/sozlesmeler/**` ve `web/test/**`: hiç dokunulmadı.

## 4. Katalogda ve Sözleşmelerde Seçilen Okumalar

- **Komut ve alan adları (`protocol/komutlar.json`, A3-K100, A1-K125):** Yalnız katalogdaki adlar kullanıldı: `mission_upload` (`items`), `manual` (`axes`, 6 öğeli dizi `[X, Y, Z, K, M, N]`), `param_apply` (`items`), `param_save` (`items`). Her iki yeni arayüz de komutu sunucudan alınan `GET /yer_istasyonu/komutlar` listesinde görmeden göndermez.
- **Sınıf ve onay akışı (A3-K100, A3-K101, A3-K104):** Katalogda `mission_upload` ve `manual` `sinif: "notr"`, `onay: false` tanımlıdır; bu nedenle iki adımlı onay jetonu istemezler. Görev yükleme yine de `EmniyetIstekleri.yerGonder` kapısından geçer (katalogda onay gerektiren bir komut gelirse kapı zaten engeller).
- **Canlı çalıştırma ve tekrar oynatma kapısı (A3-K120 Tablo 4.15, A3-K121):**
  - `mission_upload` canlı çalıştırma durumlarında (`hazirlaniyor`, `kosuyor`, `duraklatildi`) ve tekrar oynatma dışı kiplerde etkindir.
  - `manual` yalnız çalıştırma `kosuyor`, tekrar oynatma dışı kip, bağlantı `bagli`, `manual` katalogda ve taze `kart/durum.kip === 2` (`MANUAL`, A4 `IDA_MODE_MANUAL`) iken etkindir.
- **Bileşik sonuç ve `adim` yorumu (A1-K125, A3-K102, A3-K105):** 202 yanıtı "kuyrukta"dır; `yer_istasyonu_yaniti` olayında `sonuc === 'kabul'`, `veri.ack === 'ACCEPTED'` ve `veri.adim === null` (geçerli) gelmeden "KART KABUL ETTİ" yazılmaz. Başarısız adımda `adim` değeri `a1.tur` dizisi ve yinelenen öğe sayısıyla (`mission_upload`: 1. dizin `MISSION_ITEM`, `param_apply` ve `param_save`: 0. dizin `PARAM_SET`) eşlenir.
- **Neden kodları (A4 §3.17, A4-K120, `protocol/ida.xml`):** 0–15 kodları `A4 §3.17`, 128–131 kodları `A4-K120` olarak gösterilir; kapalı tablo dışındaki kodlar ham numarasıyla belirtilir.
- **Sahte dünya gözlemi (dokunulmadı):** `web/arac/sahte-a3/dunya.ts` içinde örnek çözümlenmiş senaryodaki `DIVE_TO` öğesi `p: [3, 0.25, 0, 0]` taşımaktadır; `protocol/komutlar.json` ise `DIVE_TO` için `p[0]` aralığını `[0.05, 1]` ile sınırlar. `web/arac/sahte-a3/sema.ts` `allOf`/`prefixItems` doğrulamadığı için sahte sunucu bunu kabul eder, ancak gerçek C++ sunucu 422 `gecersiz_deger` döndürebilir. Bu çalışma kapsamı dışında olduğundan `dunya.ts` değiştirilmedi; not olarak kayda geçirildi.

## 5. Emniyet Sınırı Denetimi

- Silahlandırma (`arm`/`disarm`), acil durdurma, atış (`fc_*`), hedef, kilitlenme veya ateşleme ile ilgili hiçbir arayüz öğesi, kısayol veya onay akışı değişikliği yazılmadı.
- Elle kumanda yalnız `manual` komutunu gönderir; hızı en çok 20 Hz'dir (`aralikMs >= 50`), bırakılınca (veya panel/bölüm kapanınca) havadaki istekler tamamlandıktan sonra bir kez sıfır eksen `[0, 0, 0, 0, 0, 0]` gönderir.

## 6. Derleme, Çalıştırma ve Doğrulanamayanlar

- **Hiçbir kabuk komutu çalıştırılmamıştır:** Talimat gereği `tsc` (`npm run denetle`), `esbuild` paketleme (`npm run derle`), birim/entegrasyon testleri, `sahte-a3` sunucusu ve tarayıcı çalıştırması **yapılmamıştır**.
- **Doğrulanamayanlar:**
  1. `web/tsconfig.json` ve `web/tsconfig.node.json` altında gerçek `tsc --noEmit` çıktısı (elle satır satır denetim yapılmıştır, ancak derleyiciyle çalıştırılmamıştır).
  2. `esbuild` (`web/arac/derle.mjs`) paketleme ve CSS `@import` çözümlemesi.
  3. Gerçek tarayıcıda DOM yerleşimi, `.harita-kok` içinde `.gk-panel` üst üste binme / taşma davranışı, klavye odak ve pointer-capture etkileşimi.
  4. `sahte-a3` veya gerçek C++ A3 sunucusu karşısında canlı `mission_upload` / `manual` uçtan uca akışı ve zamanlama (≤ 20 Hz, bırakmada sıfır eksen sıralaması, `yer_istasyonu_yaniti` eşleşmesi).
  5. Depodaki mevcut test paketinin (`web/test/`) yeni değişikliklerle yeşil kalması ve paralel kayıt paneli dalıyla birleştirme uyumu.
