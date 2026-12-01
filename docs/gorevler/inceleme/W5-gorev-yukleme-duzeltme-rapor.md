# W5-gorev-yukleme düzeltme turu raporu (yer istasyonu ağ geçidi: `manual` ve bileşik komutlar)

| | |
|---|---|
| Girdiler | `docs/gorevler/inceleme/W5-neon-inceleme-3.md` (Ö-1, Ö-2, Ö-3, Ö-4, Ö-5, K-1, K-2); gerçek simülatörle elle deneme raporu (K4 ağ geçidi tarafı, K5, K8, K9); `docs/gorevler/W5-gorev-yukleme.md`; A3-K56/K57/K58/K100/K101/K102/K105; A1-K36/K61/K67/K109/K129; `protocol/komutlar.json` |
| Taban | `bb614e3` (`claude/fable-improvements-review-124bc4` ucu) |
| Uygulayan | `ida-hafif-uygulayici` (Sonnet). Tek düzeltme turu (K21/K23) |
| Niteliği | Elle deneme; kabul testi değildir. Test yazılmadı ve koşturulmadı (K35). Yalnız `ida_sunucu_test` hedefinin derlenebildiği denetlendi (çalıştırılmadı) |
| Değişen dosyalar | `sim/sunucu/src/a3_baglanti.{hpp,cpp}`, `sim/sunucu/src/bilesik_komut.{hpp,cpp}`, `sim/sunucu/src/sunucu.cpp` (yalnız `manual`/bileşik komutla ilgili yerler), `sim/kopru/src/kopru_parti.cpp` (yalnız Ö-4: 8 satır), `sim/sunucu/BENIOKU.md` (ilgili cümle) |
| Dokunulmayan | `core/`, `protocol/`, `firmware/`, `web/`, `viz/`, `docs/sozlesmeler/`, `sim/fizik/`, `sim/kayit/`, `kayit_uclari.*`, `izleme_surucu.*`, `ariza_dagitici.*`; emniyet zinciri ve `fc_*` kod yolları |

## 1. Bulgu özeti

| Bulgu | Güncel kodda doğru mu | Sonuç |
|---|---|---|
| Ö-1 / K5 (ezilen `manual` sonuçsuz; `duraklatildi`, `hazirlaniyor`) | Doğru; deneyle yeniden üretildi (301 istekten 298'i süresiz `kuyrukta`) | Düzeltildi |
| Ö-2 (emülatörde `manual` bir önceki teslim edilene dek bekliyor) | Doğru; deneyle ölçüldü (L1: akış 16 Hz, durdurma yanıtı ~2 gecikme) | Düzeltildi |
| Ö-3 (`A3Giris` ~8 KiB) | Doğru: `sizeof(A3Giris)` ≈ 8,4 KiB | Düzeltildi: 448 bayt |
| Ö-4 (`pencere_ac` A1-K129 dalı yanlış kuyruğu boşaltıyor) | Doğru (kod okuması; bugün erişilemez) | Düzeltildi |
| Ö-5 (1) / K8 (bileşik komutun arkasındaki komutlar öne geçiyor) | Doğru; deneyle yeniden üretildi | Düzeltildi (yalnız `notr` sınıf; aşağıdaki sınırlarla) |
| Ö-5 (2) (senaryo görevi ile operatör görev yüklemesi) | İç içe girme YOK (iki yönde de korumalı; deneyle gösterildi). "Sessiz ezme" doğru ama sıralıdır | İç içe girme için değişiklik gerekmedi; ezme tasarım kararı olarak açık |
| K-1 (`IN_PROGRESS`; `oturum_yok` aşama olayı eksik) | `oturum_yok` eksikliği doğru; `IN_PROGRESS` dalı erişilemez (yanlış alarm değil, ölü kod) | `oturum_yok` eklendi; `IN_PROGRESS` varsayımı belgelendi |
| K-2 (1) (`komut_ertelendi` `manual`ı saymıyor) | Doğru (kod okuması) | Dokunulmadı (bu dosyada yalnız Ö-4 izinli); açık |
| K-2 (2) (reddedilen `manual` 20 ms bütçeyi tüketiyor) | Doğru (kod okuması) | Düzeltildi |
| K4 (ağ geçidi tarafı) | Doğru; yeniden üretildi (0x0546: 0,8 → 0,7 sızıntısı) | Sözleşmenin tanıdığı temizleme adımı yok; **çekirdek/sözleşme değişikliği gerekir**; `core/`'a dokunulmadı |
| K9 (bileşik `komut_sonucu: uygulandi` adımlar bitmeden geliyor) | Gözlem doğru, hata değil | Değişiklik yok (aşağıda gerekçe) |

## 2. Ayrıntılar

### Ö-1 / K5: ezilen `manual` isteklerinin nihai sonucu

Neden: G/Ç'nin tek yuvalı üçlü tamponunda (`manual_[3]`) çekilmemiş önceki örnek yenisinin altında ezilir; dünya yalnız yuvadaki en yeniyi işler. Ezilenin `komut_no` değeri hiçbir yerde tutulmuyordu.

Yapılan:
- `A3Alici`'ye sınırlı bir "ezilen manual" halkası eklendi (1024 kimlik; tek üretici G/Ç `uretici_m_` altında, tek tüketici dünya, kilitsiz). Ezme anında (`exchange` sonucunda `4u` biti doluysa) ezilen örneğin `komut_no` ve `istemci_id` değeri yazılır.
- Dünya her sınırda `a3_manual_hizmet` içinde halkayı boşaltır (sınır başına en çok 32 kimlik; iş sınırlı) ve her kimliğe nihai sonuç verir: `komut_sonucu` `uygulandi` ve `yer_istasyonu_yaniti` `kabul` (`veri` = `{ack: ACCEPTED, reason: 15}`). Gerekçe: bu, A1-K61/K67'nin mandalda birleştirilen komut için tanımladığı sonucun (`ACCEPTED`/`COALESCED`) ağ geçidi karşılığıdır ve katalogdaki `manual` `sonuc` şemasına (`reason` 0–15) uyar. A3 hata kodu listesinde "birleştirildi" benzeri bir kod yoktur; sözleşme değiştirilmedi ve yeni kod icat edilmedi.
- Halka dolarsa (tampon değiştirilmeden) yeni `manual` 503 `mesgul` alır (A3-K59); ezilen bir istek sonuçsuz kalmaz.
- Koşu biterken (`a3_kalanlari_reddet`) kalan ezilenler, ardından tamponda kalan en yeni `manual`, `canli_calistirma_yok` alır.
- Kayıt taslağı yenilemesi (`kayit_taslak_hemen`) ezilen sonuçlar için atlanır (`a3_sonuc`'a varsayılanı eski davranış olan bir `taslak_hemen` parametresi eklendi); durumu değiştirmeyen sonuç için disk işi yapılmaz.

`duraklatildi` ve `hazirlaniyor` için karar (sözleşmeye göre):
- `duraklatildi`: A3-K58 ("duraklatılmışken gelen komut beklemeden uygulanır") gereği `manual` duraklatmada da çekilir (eskiden `!duran` koşulu yüzünden hiç çekilmiyordu). Duraklatmada sim zamanı ilerlemediği için 20 ms (50 Hz) bütçesi yalnız ilk isteğe yeter: ilk istek duraklatma adımında `uygulandi` olur ve köprüde sürdürmeyi bekler (A1-K41), ezilenler hemen sonuçlanır, tamponda kalan en yeni istek sürdürmede çekilir. "Sürdürmede bayat eksen" davranışı sürer ama artık hiçbir istek sonuçsuz değildir (Neon'un bayat eksen kaygısı: tek kalan istek en yeni istektir ve sürdürmede en yeni değer uygulanması bir komutun bekletilmesinin doğal sonucudur).
- `hazirlaniyor`: A3-K91 gereği kabul edilir (canlı durum) ve hazırlıktaki "emniyet ve yer istasyonu istekleri birikir, ilk sınırda işlenir" kuralına uyar: ilk sınırda işlenir, ezilenler o sınırda sonuçlanır; hazırlık `durdur` ile biterse `canli_calistirma_yok` alır (kod okuması; bu son dal denenmedi).

Doğrulama (elle, gerçek `ida_sim`, SIL, A3 açık; `önce` = `bb614e3` ikilisi, `sonra` = düzeltilmiş ikili):

| Deneme | önce | sonra |
|---|---|---|
| 300 `manual` (8 bağlantı, ~50 ms) + son istek | 301 istekten 298'i süresiz `kuyrukta`; 6 `komut_sonucu` | 301/301 `uygulandi`; 304 `komut_sonucu`; `yer_istasyonu_yaniti`: 297 × `ACCEPTED`/15 (`COALESCED`); A3 halka taşması 0 |
| 3000 `manual` (~0,4 s) | (denenmedi) | 3001/3001 `uygulandi`, 503 yok |
| Duraklatmada 6 `manual` | 6'sı da süresiz `kuyrukta`; sürdürmede yalnız sonuncusu | duraklatma sürerken 5'i `uygulandi` (aynı adım), 6.sı sürdürmede |
| `hazirlaniyor` iken kabul edilen 2 `manual` | `['kuyrukta', 'uygulandi']` (ezilen süresiz kuyrukta) | `['uygulandi', 'uygulandi']` (6 koşunun 5'inde 2 istek yakalandı) |

### Ö-2: emülatörde `manual` gecikmesi

Doğrulama: `a3_manual_hizmet`, emülatör yolunda aynı oturumdan bir `manual` varken yenisini çekmiyordu; ayrıca köprüde bekleyen `manual` varken (`k_->manual_bekliyor()`) hiç çekmiyordu, bu yüzden köprünün `COALESCED` birleştirmesi A3'ten erişilemezdi.

Yapılan: iki engel kaldırıldı. Her `manual` (20 ms sim bütçesiyle) kendi gecikmesiyle emülatöre girer; emülatörde yoldaki `manual` sayısı `kEmuManualAzami` = 128 ile sınırlıdır (50 Hz'de ~2,5 s gecikmeyi karşılar; emülatör kuyruğunu — `kEmuAzami` 256 — öteki komutlara kapatmaz). Teslimde yeniden sıralanan bir `manual` (titreşim aralık ≥ gönderim aralığı) gerçek bir datagram bağlantısı gibi davranır; sıra düzeltmesi eklenmedi (A5 titreşim modeli zaten buna izin verir). Köprüde bekleyen `manual`ın ezilmesi A1-K36/K67'deki kuralla `ACCEPTED`/`COALESCED` sonucu alır ve `a3_yi_izle` onu `yer_istasyonu_yaniti`na çevirir.

Doğrulama (`bos-emu-l1`: L1, 60 ms tek yön gecikme, titreşim ve kayıp yok; 50 Hz akış, 10 deneme, duvar saati ≈ sim saati): "dur" (sıfır eksen) komutu için kart yanıtı gecikmesi: önce medyan 175,8 ms (maks 181,9), sonra medyan 130,5 ms (maks 139,3). Emülatöre verilme: 102,0 → 60,5 ms. İlk sim saniyesinde karta iletilen `manual`: 16 → 50. Mutlak değerler `GET /durum.adim_no` anlık görüntüsünün bayatlığıyla (aşağıda) taşınmıştır; ölçüm farkı (~45 ms) güvenilirdir ve bir sonraki gecikmeyi bekleme süresinin ortalamasına karşılık gelir.

### Ö-3: `A3Giris` küçültme

Yapılan: bileşik komut yükü `A3Giris`'ten çıkarıldı. `BilesikHavuzu` (`A3Alici` üyesi, kurulumda ayrılmış 32 yuva, ~250 KiB) yükü tutar; `A3Giris` yalnız hareket-yalnız bir tutacak (`BilesikTutacagi`, 16 bayt) taşır. Tutacak yıkılırken ya da başka tutacağa atanırken yuvayı atomik bir bayrakla bırakır: kilit ve bellek ayırma/serbest bırakma yoktur, dünya iş parçacığında yıkılabilir (W4-K27 (5)). Böylece `a3_genel_`, `a3_emniyet_bekleyen_`, `a3_degisen_` vb. vektörlerin hangi yolla (sıkıştırma, `erase`, `clear`, `std::sort`) elemanı atması ya da taşıması yuvayı sızdırmaz. Yük G/Ç'de yuvaya kopyalanır (`al` sırasında; G/Ç iş parçacığı); boş yuva yoksa bileşik komut 503 `mesgul` alır (A3-K59).

`sizeof(A3Giris)`: ~8420 bayt (eski değer hesap: yeni boyut − tutacak + `sizeof(std::optional<BilesikIstek>)` = 7988) → 448 bayt (ölçüm; libc++; `static_assert(sizeof(A3Giris) <= 2048)` ile korunur). Ayrılan yuva sayıları üzerinden hesap (genel halka 257, `a3_genel_` 784, ariza 768, `a3_emniyet_bekleyen_` ve `a3_degisen_` ~530, `a3_kisit_` ~22): ~23 MiB → ~1,2 MiB (hesap, ölçüm değil). Emniyet yollarında taşınan/sıralanan yapı küçüldü; davranışları aynıdır.

Davranış değişikliği (sözleşme açısından küçük): en çok 32 bileşik komut aynı anda sırada/yolda tutulur (yük havuzu); 33.sü 503 `mesgul` alır (eskiden genel halka 256). Deneme: 56 eşzamanlı `mission_upload(3)` → 33 × 202, 23 × 503; kabul edilenlerin hepsi `ACCEPTED`; ikinci turda aynı sayılar (sızıntı yok).

### Ö-4: `pencere_ac` A1-K129 dalı

`sim/kopru/src/kopru_parti.cpp`: düşen komut seçildiği kuyruktan çıkarılır (`manual` ise `manual_bekleyen.reset()`, değilse `toplu.pop_front()`); `yerel_sonuc` çağrısı, `komut_bayat_yetki` sayacı ve `continue` aynen. Bu dosyada başka hiçbir satır değişmedi: A1-K129 denetiminin koşulu, daraltıcı komut yolları (`dar_hizmet`, `komut_ekle`), kredi ve kova hesabı aynen. `manual` nötr sınıf olduğundan dal bugün erişilemez; bu yüzden elle deneyle gösterilemez (kod okuması).

### Ö-5 (1) / K8: bileşik komutun arkasında sıra

`a3_sinir_sonrasi` döngüsünde, bir bileşik komut sırada beklerken (döngüde bekletilen) ya da zinciri yoldayken (`bilesik_.etkin()`) kendisinden sonra kabul edilen **`notr` sınıf** yer istasyonu komutları (`mission_ctl`, `param_get`, `guided_sp`) artık onu geçmez; aynı sırayla bekletilir ve zincir bitince (aynı sınırda olabilir) uygulanır.

Sınırlar (bilinçli):
- Bekletilen istek yalnızca `yi_sinif == notr` ve `kisitlayan == false` olandır. Daraltıcı komutlar (`disarm`, `set_mode_daraltici`, `fc_disarm`, `fc_abort`) ve sanal emniyet girdileri bu vektöre hiç girmez: kısıtlayan yuvalardan çekilir ve `a3_emniyet_ver` içinde köprüye sınır işleminden ÖNCE verilir. Bu turdaki değişiklik `a3_emniyet_ver`'in sonrasındadır.
- `genisletici` sınıf (`arm`, `set_mode_genisletici`, `failsafe_reset`, `fc_arm`, `fc_fire`) bu kuraldan muaftır ve bugünkü yolundan, bugünkü zamanlamayla gider (görev kısıtı: silahlandırma ve atış izni yolları değişmez). Sonuç: `set_mode_genisletici AUTO` yoldaki bir `mission_upload`ı geçebilir; bu bir açık noktadır (bkz. §5).
- Duraklatmada da aynı kural uygulanır: duraklatılmış koşuda yarıda bekleyen zincirin arkasındaki nötr komutlar sürdürmeye kadar bekler. Bu, A3-K58 ("duraklatılmışken gelen komut beklemeden uygulanır") ile A3-K57 (sıra) arasında K57'yi seçmektir; çünkü duraklatmada bu komutların zincirin önüne geçmesi, sürdürmede A1 telinde de zincirin önüne geçmeleri demektir (örn. `mission_ctl START` yükleme bitmeden gider). Bu seçim mimara bildirilir.
- `manual` sıra kuralına girmez (kendi yolu: son yazan kazanır).

Doğrulama (5 komut: `mission_upload`(128) → `param_get` → `mission_upload`(3) → `mission_ctl START` → `param_get`; arka arkaya kabul):

| | `yer_istasyonu_yaniti` sırası |
|---|---|
| önce | `param_get`, `mission_ctl`, `param_get`, **sonra** yükleme(128), yükleme(3) (3 komut zincirin önüne geçti; `mission_ctl`'in `komut_sonucu` adımı 1353, ikinci yüklemeninkinden 2909'dan önce) |
| sonra | yükleme(128), `param_get`, yükleme(3), `mission_ctl`, `param_get` (kabul sırası; her `komut_sonucu` da bu sırada) |

### Ö-5 (2): senaryo görevi ile operatör görev yüklemesi

Kod okuması: `gorev_hizmet` (senaryo yüklemesi) `bilesik_.gorev_yukluyor()` iken bekler; `a3_sinir_sonrasi` operatör `mission_upload`ını senaryonun yüklemesi sürerken (`gorev_gonderilen_ > 0 && !gorev_bitti_`) başlatmaz. İki yön de korumalıdır; A1 telinde iç içe girme yoktur.

Deneme (`gorevli-havuz`: senaryonun kendi 5 öğelik yüklemesi 5. sn'de; operatör 128 öğelik yükleme): (a) operatör 4,2 sn'de başlayıp 5. sn'yi aştı: operatör yanıtı `ACCEPTED`, senaryo `görev tamamlandi` (senaryo yüklemesi operatörünkü bitince başladı); (b) operatör 5,1 sn'de gönderildi: aynı sonuç. İkisi de önce ve sonra ikilisinde aynı (korumalar mevcuttu; bu deneme önceki turda yakalanamayan pencereyi yakaladı: `Doğrulanamadı 1.16` kapanır).

Ezme: operatör yüklemesi biter bitmez senaryonun (henüz başlamamış) görevi yüklenir ve operatörün görevini değiştirir. Bu iç içe girme değil sıralı değiştirmedir ve senaryo dosyasındaki `[gorev]` yükleme zamanının anlamıdır. Neon'un önerdiği iptal (`gorev_bitti_ = true`) senaryo sonucuna (`gorev_durumu` değer kümesi) ve senaryo belirlenimine dokunur; sözleşme (`docs/sozlesmeler/` yazılmıyor) önceliği belirlemediği için değiştirilmedi. Mimar kararı bekliyor (bkz. §5).

### K-1

- `IN_PROGRESS`: Çekirdek (`core/`) hiçbir komutta `IDA_ACK_IN_PROGRESS` üretmez (yalnız tanım vardır) ve köprü her `cmd_id` için A1-K109'dan geçen ilk sonucu tutar (A1-K67); dolayısıyla `bilesik_yanit_yaz`'daki "suruyor" dalı ölü koddur ve zincirin `ACCEPTED` olmayan ilk sonuçta bitmesi doğrudur. `sonuc_al`'a bu varsayımı açıklayan yorum eklendi; davranış değişmedi.
- `oturum_yok`: Bileşik komutun nihai sonucu yerel `LINK_SESSION_END` ise artık `yer_istasyonu_komutu` `durum: oturum_yok` aşama olayı da yayınlanır (tek komutlardaki `a3_yi_izle` davranışı gibi), zincir başına en çok bir kez (`BilesikKomut::oturum_yok_isaretle`; `a3_yi_iletildi`, `emu_teslim` (oturum bitti dalı ve yetim adım dalı), `emu_iptal` ve nihai sonuç aynı bayrağı paylaşır). Eksik olan iki durum kapandı: oturum kapalıyken başlatılan/adımlar arasında oturumu biten zincir ve emülatörde bekleyen adımı yetim kalan zincir (eskiden sessizce atlanıyordu).
- Doğrulama (zincir sürerken `calistirma/durdur`): L0'da önce: `karta_iletildi` olayları ve ardından `yer_istasyonu_yaniti` REJECTED/129 (aşama olayı yok); sonra: `oturum_yok` ve ardından yaniti. Emülatörlü profilde önce ve sonra tam bir `oturum_yok` (yinelenmiyor).

### K-2 (2)

`manual_son_ns_` artık yalnız `a3_yi_uygula`nın `manual` için tek ret nedenleri (`canli` değil ya da `beklenen_run_id` uyuşmuyor) geçildiğinde güncellenir; reddedilen istek 50 Hz bütçesini tüketmez. (`a3_yi_uygula`nın kendi imzası ve gövdesi değişmedi; iki koşul `a3_manual_hizmet`te yinelendi; ileride `a3_yi_uygula`ya `manual` için yeni bir ret eklenirse bu iki yer birlikte güncellenmelidir. Bu yalnız 20 ms'lik bütçe kaybına yol açar.) Elle denenmedi (ret yolu eşzamanlı denetimden sonra yalnız çalıştırma değişim yarışında erişilir).

K-2 (1) (`say.komut_ertelendi`): `kopru_parti.cpp:498` hazır `manual_bekleyen` krediden/kovadan ertelenince sayılmaz. Doğru bulgu; bu dosyada yalnız Ö-4 izinli olduğundan DOKUNULMADI. Önerilen düzeltme Neon raporundadır (sayaç koşuluna `manual_bekleyen && t_hazir <= t_onceki && periyot` eklemek); yalnız sayaçtır, davranışı etkilemez.

### K4 (ağ geçidi tarafı)

Yeniden üretildi (önce ve sonra ikilisinde aynı): `param_apply [0x0546 = 0,7 (geçerli), 0xFFF0 (geçersiz)]` → `REJECTED`/5, `adim` 1; ardından ilgisiz `param_apply [0x0547 = 0,5]` `ACCEPTED` ve 0x0546 = 0,8 → 0,7 (sızıntı).

Sözleşmenin tanıdığı temizleme adımı yoktur: A1-K125/A4 komut kümesinde `PARAM_SET`, `PARAM_GET`, `PARAM_COMMIT`, `PARAM_SAVE` vardır; iptal, geri alma ya da bekleyenleri atma komutu yoktur. Bekleyen değerler yalnız `PARAM_COMMIT` ile atılır (A4-K81) ve commit geçerliyse uygular. Ağ geçidinin hata yolunda commit göndermesi kabul edilmiş değerleri UYGULAR (zincir `REJECTED` bildirmişken karta yeni değer yazar); bu yüzden gönderilmedi. Ağ geçidinde değişiklik yapılmadı. **Çekirdek/sözleşme değişikliği gerekir** (örn. `PARAM_SET` reddinde ya da yeni bir iptal komutuyla bekleyen kümenin atılması, A4-K81; ya da A1-K125 dizisine "başarısız zincirden sonra bekleyenleri atan" bir adım).

### K9 (bileşik `komut_sonucu: uygulandi` adımlar bitmeden geliyor)

Hata değil: A3'te `komut_sonucu` komutun ağ geçidince işlendiği anı bildirir (tek komutlarda da aynı: `arm` `uygulandi` olurken kart sonradan `REJECTED` verebilir; `desteklenmiyor` komutu da A3 §3.5'te "komut ağ geçidinde işlendi, sonuç `yer_istasyonu_yaniti`nda"). A3-K105 bileşik komutun nihai sonucunu "tek `yer_istasyonu_yaniti` olayında" tanımlar. Değişiklik yok.

## 3. Daraltıcı komutlar ve sanal emniyet girdileri gecikmiyor: gösterim

Kod okuması (değişiklik sonrası):
1. G/Ç, `A3Alici::kuyruga`: kısıtlayan istekler (`etki_yuvasi` ≥ 0) `kisit_[9]` yuvalarına gider; bu dal ve genel halkanın doluluğundan bağımsızlığı DEĞİŞMEDİ. Değişen yalnız `manual` dalı (ezilen halkası) ve genel halka dalı (bileşik yük havuzu); ikisi de kısıtlayan istek için çalışmaz.
2. Dünya, sınır `b`: `a3_sinir_basi → a3_cek` (kısıtlayan yuvalar önce) → `sinir_on → a3_emniyet_ver(b)`: kısıtlayan yer istasyonu komutları `a3_yi_uygula(b, g, nullptr)` ile, sanal emniyet girdileri `emniyet_ata` ile köprüye `sinir_isle`'den ÖNCE verilir → `a3_sinir_sonrasi`. Yeni sıra kuralı yalnız `a3_sinir_sonrasi`nın sonundaki döngüdedir ve yalnız `a3_genel_` üzerindedir.
3. Yeni bekletme koşulu: `!g.bilesik && bilesik_onde && !g.k.kisitlayan && g.k.yi_sinif == a3::KomutSinifi::notr`. Daraltıcı sınıf (`daraltici`), `kisitlayan` bayrağı ve genişletici sınıf koşulu sağlamaz; bu istekler bugünkü yoldan gider. `emniyet_degistir` istekleri `a3_emniyet_ver` içinde `a3_genel_`den ayrılır, bu döngüye ulaşmaz.
4. `fc_*`: `a3_yi_uygula`/`a3_yi_koprude`nin `fc` yolu değişmedi; `a3_yi_iletildi`'deki yeni dal yalnız `y.bilesik_adim && oturumsuz` iken çalışır (`fc` komutlarında `bilesik_adim` yanlıştır: eski satır aynen).
5. `A3Giris` küçüldü (8420 → 448 bayt): kısıtlayan yollar hem taşırken hem sıralarken daha az bayt kopyalar; sıra ve içerik aynı.
6. `a3_sonuc`: yeni parametre varsayılanıyla eski davranış (taslak yenileme); yalnız ezilen `manual` sonucu atlatır.

Elle deneme (zincir sürerken `disarm`, `set_mode_daraltici` ve sanal acil durdurma "bas" aynı anda; zincir = iki 128 öğelik `mission_upload` + kuyrukta `param_get`; her biri ≥ 2 sim saniyesi sürer):

| Koşul | önce (12 deneme) | sonra, ara ikili (8) | sonra, nihai (6) |
|---|---|---|---|
| Zincir yok (referans), `uygulama_adimi` − `adim_no`(istek öncesi), medyan / maks (adım) | disarm 49/77, estop 55/81, mod 42/77 | 39–41/81 | 45/81 (üçü de) |
| Zincir sürerken, aynı ölçü | disarm 27/77, estop 29/81, mod 27/81 | 35/81 (üçü de) | 33/73–77 (üçü de) |

Okuma: her denemede üçü de ≤ 81 fizik adımında (≤ ~100 ms) ve zincir yokken olduğu gibi uygulandı; zincirin sürmesi bir fark yaratmadı; önce ve sonra ikilisinde aynı büyüklük. Ölçümün sınırları: `GET /durum.adim_no` anlık görüntüsü yaklaşık 100 ms'de bir yenilenir (en büyük farklar 81 adım = bu periyot), bu yüzden bu bir ince gecikme ölçümü değil "zincir süresine (≥ 1600 adım) bağlı değil" gösterimidir; makine bu sırada başka oturumların `ida_sim` süreçleriyle paylaşılıyordu (yük). Asıl garanti 1.–6. kod okumasıdır.

## 4. Gerileme ve derleme

- Derleme: `cmake --build build/host-release --target ida_sim`: hatasız ve derleyici uyarısız (`-Wall -Wextra -Wconversion -Wdouble-promotion -Wfloat-conversion -Wshadow -Werror`, AppleClang 17). `ida_sunucu_test` hedefi de derlenir (çalıştırılmadı, K35). MSVC `/W4` denenmedi; kodda örtük daralma, işaretli/işaretsiz karşılaştırma ya da gölgeleme bilerek yok (`std::size_t` sayaçlar, açık `static_cast`).
- `scenarios/z1.toml --sil-hiz 0 --csv`: `önce` (`bb614e3` ikilisi) ve `sonra` (nihai ikili) CSV çıktısı bayt bayt aynı (`cmp` sıfır fark; 4 613 526 bayt; SHA-256 ilk 16 hane `9564852809044dd6` iki ikilide ve ara ikililerde). A3 kapalıyken `a3_sinir_sonrasi` hiç çağrılmaz.
- `mission_upload` 3 ve 128 öğe, `param_apply` (2 öğe) + `param_get` geri okuma (0,200000003), `manual` 0,3 (silahlı, MANUAL): önce ve sonra ikilisinde aynı yanıtlar (`ACCEPTED`, `adim: null`; `param_save` silahlıyken `REJECTED`/`ARMED`/`adim` 2 her ikisinde).
- 24 eşzamanlı `mission_upload(3)`: önce 24 × 202; sonra 24 × 202 (havuz 32); tümü `ACCEPTED`.

## 5. Açık kalanlar ve mimara bırakılanlar

1. **K4 (parametre sızıntısı):** çekirdek/sözleşme değişikliği gerekir (§2). Ağ geçidinde yapılacak bir şey yok.
2. **Genişletici sınıf bileşik komutu geçebilir:** `set_mode_genisletici AUTO` (ve `arm`, `failsafe_reset`) yoldaki `mission_upload`ın önüne geçebilir; görev kısıtı yüzünden bekletilmedi. `arm` ve `fc_*` dışındakilerin (özellikle `set_mode_genisletici`) de sıraya alınıp alınmayacağı mimar kararıdır; sıraya alınırsa yalnız genişletici sınıfın `a3_sinir_sonrasi` yolu değişir.
3. **Duraklatmada K57/K58 çatışması:** duraklatılmış koşuda yarıda bekleyen bileşik komutun arkasındaki nötr komutlar sürdürmeye kadar bekler (§2). Sözleşme bu durumu açıkça düzenlemiyor.
4. **Ö-5 (2) ezme:** senaryo görevinin, operatör yüklemesi bitince onu değiştirmesi tasarım gereği; iptal için senaryo semantiği ve sözleşme kararı gerekir.
5. **K-2 (1) `komut_ertelendi`:** `kopru_parti.cpp:498` sayacı `manual_bekleyen`ı saymıyor (yalnız sayaç; bu turda dosya izni yoktu).
6. **Havuz sınırı:** en çok 32 bileşik komut sırada; fazlası 503 `mesgul`. Sözleşmede bileşik komut sayısı sınırı yok (A3-K59 yalnız genel 256).
7. `manual` yeniden sıralanması (emülatör titreşimi) modellenmiş davranıştır; sıra düzeltmesi yok.

## 6. Doğrulanmayanlar

- `hazirlaniyor` sırasında kabul edilen `manual`ın hazırlık `durdur` ile bitmesi yolu (`a3_kalanlari_reddet`'te ezilen halkası): yalnız kod okuması.
- `kEmuManualAzami` sınırına ulaşma ve emülatör gecikmesi > 2,5 s profilleri (L2): denenmedi.
- Ezilen halkasının dolması (1024) ve 503 yolu: denenmedi (3000 isteklik yağmurda tetiklenmedi).
- Oturum kapalıyken başlatılan bileşik komutun `oturum_yok` yolu: yalnız `durdur` yolu denendi; `a3_bilesik_oturum_yok` aynı işlevi kullanır.
- Ö-4 (`pencere_ac` dalı): erişilemez; kod okuması.
- K-2 (2) ret yolu ve duraklatmada bileşik komutun arkasındaki nötr komutun davranışı: denenmedi.
- Windows/MSVC `/W4` derlemesi, kart (HIL), A6 kayıt içeriği, tarayıcıdaki panel: kapsam dışı/denenmedi.
- Bütün sayılar tek koşu/küçük örnek ("ölçüm, SIL, bu Mac"); makine paylaşımlıydı. Yürütme betikleri depoya girmedi.
