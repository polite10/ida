# Sol incelemesi (2026-12-01): web Kayıtlar paneli, görev yükleme ve elle kumanda

İnceleme `7efd397..90e3956` web farkını ve `4479c4c` commit’ini kapsıyor. Bulgular statik kod okumasına dayanıyor. Dosya değiştirilmedi, test çalıştırılmadı. Tarayıcıdaki olay sırası ve kart üzerindeki etkiler çalışma zamanında doğrulanmadı.

## Kritik

1. **Elle kumanda sıfır eksen gönderilmeden kesilebiliyor.** Tuş bırakıldığında, sekme gizlendiğinde, pencere odağı kaybolduğunda veya bölüm daraltıldığında yeni sürüş istekleri duruyor. Ancak sıfır eksen, bekleyen *bütün* HTTP istekleri sonuçlanana kadar bekliyor. Süre sınırı yok. Son sıfır isteği 202 alsa bile daha sonra emülatörde düşebiliyor ve panel sıfırın sonucunu o isteğe özel izlemiyor. WebSocket kopması tamamlanırsa sıfır gönderimi kapıdan geçemiyor. Kip değişimi, kart verisinin bayatlaması, izlemenin başlaması ve bazı retler ise akışı sıfırı denemeden kesiyor. Örneğin simülasyonda sıfır dışı eksen uygulanmışken bir HTTP yanıtı askıda kalırsa operatör bıraksa da nötr komut çıkmaz. İncelenen çekirdek, son ekseni yalnız zaman geçtiği için silmiyor. **Düzeltme:** Kapanışı süreyle sınırlandırın ve sıfırın kuyruğa alınması, düşmesi ve kart sonucu için ayrı durum gösterin. Bağlantı veya geçerli kip yokken nötrleşme güvencesini sunucu ya da kart tarafında, elle kumanda kaynağının geçerlilik süresiyle sağlayın. `web/src/a3/elle-istek.ts:203`, `web/src/a3/elle-istek.ts:242`, `web/src/a3/elle-istek.ts:355`, `web/src/a3/elle-istek.ts:431`, `web/src/paneller/elle-kumanda.ts:223`, `core/src/kontrol/kontrol.c:227`.

2. **K21 — Kayıt oynatma, canlı acil durdurma durumunu ve sonucunu taklit edebiliyor.** Ortak şerit son `emniyet/girdiler` çerçevesini kaynak bayrağına bakmadan “sunucu” durumu olarak gösteriyor. Eski kayıtta acil durdurma basılıysa izleme sırasında şerit canlı durum gibi “basılı” gösterebilir. İkinci yolda, kayıttan gelen `komut_sonucu` aynı numaralı ve sonucu hâlâ bilinmeyen canlı acil durdurma isteğine bağlanıp ekrana yanlış `UYGULANDI` yazdırabilir. **Düzeltme:** Canlı emniyet göstergesinin veri kaynağını kayıtlı çerçevelerden ayırın. İzleme sırasında ortak şeritte kaynak açıkça görünsün. Ortak komut yöneticisi kayıtlı sonuçları eşleştirmeden ve arabelleğe almadan önce süzsün. Okuma sırasında çalışma ağacında olay süzgeci eklenmişti. Çerçeve yolu bu düzeltmenin dışında kalıyor. `web/src/ortak/acil.ts:31`, `web/src/ortak/acil.ts:45`, `web/src/a3/baglanti.ts:498`, `web/src/a3/komut.ts:435`, `docs/sozlesmeler/A6-kayit.md:101`.

## Önemli

3. **Basılı tutma, başladığı çalıştırmaya bağlı değil.** Her `manual` isteği `beklenen_run_id` değerini son çerçeveden yeniden alıyor. Ayrıca kartın son `MANUAL` bilgisi A1 oturumu ya da `run_id` değiştiğinde temizlenmiyor. Panel aradaki geçişi gözlemlemezse yeni koşunun `kosuyor` çerçevesi ile önceki koşunun henüz bayat sayılmayan `MANUAL` bilgisi birleştirilebilir. Benzer biçimde, eski basışın gecikmiş sıfır isteği yeni koşuya gidebilir. **Düzeltme:** Basışı ve kapanış isteğini başlangıçtaki `run_id` ile bağlantı ve kart oturumuna bağlayın. Bunlardan biri değişince akışı sonlandırın. Yeni koşu için taze kart durumu ve yeni basış isteyin. `web/src/a3/elle-istek.ts:182`, `web/src/a3/elle-istek.ts:253`, `web/src/a3/elle-istek.ts:293`, `web/src/a3/elle-istek.ts:386`.

4. **Basılı tutma, bölüm dışındaki klavye odağını ve yakalanmamış işaretçiyi kapsıyor.** Klavye seçeneği açıkken `document` dinleyicisi, örneğin odak üst gezinme bağlantısındayken de Boşluk ile kumandayı başlatabiliyor. Kaydırıcıdan bölüm dışına odak geçişi akışı kesmiyor. Ayrıca `setPointerCapture` başarısız olursa akış yine başlıyor ve düğme dışında bırakma olayını karşılayan bir dinleyici yok. **Düzeltme:** Başlatmayı bölüm içindeki odakla sınırlandırın, bölümden `focusout` ve sayfadan `pagehide` durumlarını bırakma yoluna bağlayın. İşaretçi yakalanamadığında akışı başlatmayın veya bırakmayı pencere düzeyinde izleyin. `web/src/paneller/elle-kumanda.ts:124`, `web/src/paneller/elle-kumanda.ts:146`, `web/src/paneller/elle-kumanda.ts:154`.

5. **20 Hz sınırı ve iki istek sınırı tüm `manual` gönderimlerinde uygulanmıyor.** Periyodik akışın aralığı en az 50 ms. İlk istek, bırakmadaki sıfır ve ayrı “Sıfır eksen gönder” düğmesi ortak bir hız sınırından geçmiyor. Örneğin 20 Hz akışında iki periyodik istek beklerken ayrı düğmeye basmak üçüncü isteği hemen başlatabiliyor. **Düzeltme:** Bütün `manual` isteklerini tek hız ve bekleyen istek bütçesinden geçirin. Bırakma sıfırını sıradaki uygun gönderimde önceliklendirin. `web/src/a3/elle-istek.ts:298`, `web/src/a3/elle-istek.ts:323`, `web/src/a3/elle-istek.ts:344`, `web/src/a3/elle-istek.ts:364`.

6. **Önizlenen senaryo görevi, başka bir koşuya yüklenebiliyor.** Bağlantı kopunca bekleyen okumanın nesli geçersiz kılınıyor, fakat daha önce hazırlanmış `hazir` listesi tutuluyor. Kopukluk sırasında başka bir istemci B senaryosunu yükleyip koşuyu başlatırsa ve `senaryo_yuklendi` olayı geri alınamazsa, panel A’nın görevini B’nin güncel `beklenen_run_id` değeriyle gönderebiliyor. **Düzeltme:** Senaryo kaynaklı önizlemeyi yetkili senaryo özetiyle ilişkilendirin. Bağlantı veya koşu değiştiğinde özeti yeniden doğrulayın ve eşleşmeyen önizlemeyi geçersiz kılın. `web/src/paneller/gorev-yukle.ts:205`, `web/src/paneller/gorev-yukle.ts:241`, `web/src/paneller/gorev-yukle.ts:299`, `web/src/a3/emniyet-istek.ts:386`.

7. **İndirme sınırı aktarılan dosyaya uygulanmıyor.** 512 MiB denetimi listedeki eski `boyut_bayt` üzerinden yapılıyor. Liste alındıktan sonra büyüyen etkin kayıt sınırı geçmiş olsa bile `response.blob()` gövdenin tamamını okuyor. Oluşturulan nesne URL’si de 30 saniye tutulduğu için ardışık indirmeler birikebiliyor. Hedef Windows bilgisayarındaki bellek tüketimi doğrulanmadı. **Düzeltme:** Bearer’lı indirmede yanıttaki `Content-Length` değerini önceden kontrol edin, gövdeyi okurken fiilî bayt sayısını sınırlayın ve sınır aşımında okumayı iptal edin. `web/src/paneller/kayit.ts:88`, `web/src/paneller/kayit.ts:473`, `web/src/a3/http.ts:248`.

8. **Sahte A3 sunucusu, gerçek sunucunun reddedeceği akışları başarılı gösterebiliyor.** Sahte senaryodaki `DIVE_TO` öğesinde `p[0] = 3`, katalogdaki üst sınır ise `1`. Sahte doğrulayıcı bu `allOf` ve `prefixItems` kuralını uygulamıyor ve sahte bileşik komut yolu `ACCEPTED` bildiriyor. Kayıt tarafında ise sahte sunucu kayıt sonunda `Oynat` ile başa sarıyor, gerçek sunucu erken bir konuma arama yapılana kadar komutu reddediyor. Sahte canlı komut yolları da izlemede A3-K69’un `izleme_etkin` kodunu tutarlı döndürmüyor. **Düzeltme:** Örnek görevi ve sahte şema denetimini katalogla uyumlu hale getirin. Kayıt sonundaki komut davranışını gerçek sunucuyla, izleme sırasındaki ret kodlarını A3-K69 ile eşleyin. `web/arac/sahte-a3/dunya.ts:329`, `web/arac/sahte-a3/sema.ts:35`, `web/arac/sahte-a3/sunucu.ts:1452`, `web/arac/sahte-a3/dunya.ts:1595`, `web/arac/sahte-a3/sunucu.ts:1187`, `sim/sunucu/src/izleme_surucu.cpp:418`, `protocol/komutlar.json:620`.

## Küçük

9. **Panel kapanışında dinleyiciler ve zamanlayıcılar etkin kalıyor.** Haritadaki bölüm daraltılınca `birak()` çağrılıyor. Belge ve pencere dinleyicileri, 500 ms çizim zamanlayıcısı ve görev abonelikleri çalışmaya devam ediyor. Kayıtlar sayfası da abonelik kaldırıcılarını, liste yenileme zamanlayıcısını ve izleyicilerin `kapat()` yöntemlerini sayfa yaşam döngüsüne bağlamıyor. Bölümü tekrar açmak kendi başına dinleyicileri çoğaltmıyor. Aynı belge içinde panel kaldırılırsa bağlı kaynaklar kalıyor. **Düzeltme:** Bileşenlere bir kapanış işlevi verin. Abonelikleri kaldırın, bekleyen zamanlayıcıları ve çizim isteklerini iptal edin, kapanıştaki komut bekleyicilerini sonuçlandırın. `web/src/paneller/gorev-kumanda-paneli.ts:34`, `web/src/paneller/elle-kumanda.ts:148`, `web/src/paneller/elle-kumanda.ts:239`, `web/src/paneller/gorev-yukle.ts:288`, `web/src/paneller/kayit.ts:585`, `web/src/a3/kayit-istek.ts:199`.

10. **Eksik `adim`, açık `adim: null` gibi kabul ediliyor.** Sunucu `sonuc: kabul` ve `ack: ACCEPTED` gönderip zorunlu `adim` alanını atladığında panel “KART KABUL ETTİ” yazıyor. **Düzeltme:** Başarı için `adim` alanının mevcut ve açıkça `null` olmasını şart koşun. Eksik alanı tutarsız yanıt olarak gösterin. `web/src/a3/gorev-istek.ts:323`, `web/src/a3/gorev-istek.ts:477`, `protocol/komutlar.json:899`.

11. **Kayıt sonundan geri arayınca eski oynatma durumu ekranda kalıyor.** İncelenen commit’te `arandi` konumu güncelliyor ama `kayit_sonu` durumunu koruyor. Ayrıca `Oynat` düğmesi kayıt sonunda açık kalıp gerçek sunucudan ret alabiliyor. **Düzeltme:** Arama bildirimi geldiğinde önceki kayıt sonu durumunu kaldırın ve kayıt sonunda `Oynat`ı kapatın. Okuma sırasında çalışma ağacında iki düzeltme de görülüyordu. `web/src/a3/kayit-istek.ts:672`, `web/src/paneller/kayit.ts:387`, `sim/sunucu/src/izleme_surucu.cpp:418`.

İstek gövdelerinde `manual.axes`, `mission_upload.items`, kayıt silmenin `onay: true` alanı ve izleme komutlarının komuta özgü alanları A3 şemalarıyla uyumlu. `beklenen_durum_rev` izleme komutlarında var, yer istasyonu komutlarında şema gereği yok. Eksenler altı öğeye ve `[−1, 1]` aralığına sabitleniyor. Kayıt yollarındaki `run_id` biçim denetiminden geçiyor ve silme onayı seçim değiştiğinde veya işlem sonuçlandığında sıfırlanıyor. İncelenen dosya adı, senaryo adı ve hata iletisi yolları metin düğümleri kullanıyor. Yeni komut yollarında silahlandırma, acil durdurma veya atış onayını atlayan bir gönderim saptanmadı. K21 bulgusu ortak şeritteki canlı emniyet geri bildirimini etkiliyor.

## Düzeltme turu

- Yazan: `ida-kritik-uygulayici` (Fable), 2026-12-01. Tek düzeltme turu; yalnız `web/` değişti. Sınıf: bulgu 2 K21 sınıfındadır (emniyet göstergesi); bu değişiklik K20 gereği bağımsız kabul testi olmadan `main`'e birleştirilmez.
- Test yazılmadı (K35). `cd web && npm run denetle` ve `node arac/derle.mjs` hatasız. Var olan web testleri (`npm test`) son kodla koşturuldu: 153 testin 153'ü geçti; hiçbir test beklentisi değiştirilmedi.
- Elle deneme (kabul testi değildir): gerçek `ida_sim` (SIL, kartsız, `--a3-port 0 --a3-bekle --a3-surekli --sil-hiz 1 --kayit-dizini … --csv …`; senaryo `gorev-havuz-3b.toml`'un görevsiz, olaysız geçici kopyası) ikilinin geçici dizindeki kopyasıyla koşuldu. Sürücü: panelin KENDİ sınıfları (`A3Baglanti`, `KomutYoneticisi`, `EmniyetIstekleri`, `ElleKumandaIstegi`, `KayitIstekleri`, `acilDurdurmaSeridi`) esbuild ile paketlenip Node 22'den sürüldü (şerit için yalnız `el`/`yaz`/`sinifSec`'in dokunduğu işlemleri taşıyan sahte belge); ayrıca derlenmiş paneller aynı sim'den sunulup Claude arayüzündeki yerleşik tarayıcı panelinde (1280×1000; motor sürümü bilinmiyor) açıldı. Kullanıcının Chrome'unda ve Safari'de denenmedi. Deneme betikleri depoya girmedi; başlattığım bütün `ida_sim` süreçleri SIGINT ile kapatıldı.
- İkili hakkında dürüstlük notu: kullandığım `ida_sim`, ortak `build/host-release` dizininin 13:43 derlemesidir; o sırada çalışma ağacında başka agent'ların commit'lenmemiş `core/src/kestirim/*` değişiklikleri vardı (benim değil). Bu ikilide (a) `fizik/durum.iticiler[].itki_n` elle kumanda altında 0 kaldı ve araç yerinden oynamadı (PWM ve `u` doluydu); (b) acil durdurma bırakılınca saklı MANUAL ekseni geri geldi. İkisi de web dışıdır, nedeni araştırılmadı; (b) mimarın bildirdiği yeni çekirdek davranışının bu ikilide olmadığını gösterir. Gözlenen büyüklük bu yüzden itki değil, fiziğe uygulanan itici komutudur: `fizik/durum.iticiler[].u` mutlak toplamı (Σ|u|) ve CSV'deki `pwm_uret*`/`pwm_fiz*`.
- Sayılar "ölçüm, SIL, bu Mac, tek ya da iki koşu"dur; dağılım yoktur.

### Bulgu başına sonuç

| # | Doğru mu | Yapılan | Doğrulama |
|---|---|---|---|
| 2 (K21) | Doğru (çerçeve yolu); olay yolu `bb614e3`'te kapanmıştı, güncel kodda doğrulandı | Aşağıda "Bulgu 2" | Gerçek sim (Node + tarayıcı), işlev düzeyi deneme |
| N1 | Doğru | Aşağıda "N1" | Gerçek sim (Node + tarayıcı) |
| 1 | Doğru | Aşağıda "Bulgu 1" | Gerçek sim (Node + tarayıcı + CSV) |
| 1-ek | Mimarın tur içinde eklediği madde | Aşağıda "Bulgu 1 eki" | Gerçek sim (Node) |
| 3 | Doğru | Basış bağlamı (`run_id`, bağlantı nesli, kart oturumu); koşu/oturum değişince kart kipi unutulur | Gerçek sim (Node) |
| 4 | Doğru | Klavye yalnız odak bölümdeyken; `focusout`, `pagehide`; pencere düzeyinde işaretçi bırakma | Tarayıcı |
| 5 | Doğru | Tek hız kapısı (≥ 50 ms) ve tek bütçe (≤ 2); sıfır öncelikli (akış isteklerini iptal eder) | Gerçek sim (Node) |
| 6 | Doğru | Senaryo önizlemesi davranış özetine ve çalıştırmaya bağlandı | Yalnız tip denetimi ve kod okuması; çalıştırılarak doğrulanmadı |
| 7 | Doğru | Sınır aktarılan dosyaya uygulanır; tek indirme nesnesi | Yalnız tip denetimi; çalıştırılarak doğrulanmadı |
| 8 | Doğru | Sahte sunucu hizalandı | Sahte sunucuyla kısa deneme |
| 9 | Doğru | Bileşenlere `kapat()`; Kayıtlar sayfası `pagehide`'a bağlandı | Yalnız tip denetimi; `kapat()` yolları çalıştırılmadı |
| 10 | Doğru | Eksik `adim` "YANIT TUTARSIZ" | Yalnız tip denetimi; çalıştırılarak doğrulanmadı |
| 11 | Artık geçersiz (iki düzeltme de `bb614e3`'te var) | Değişiklik yok | Kod okuması; sahte sunucu denemesi |

### Bulgu 2 (K21) — kayıttan izleme canlı emniyet durumunu taklit etmiyor

Doğrulama (kod): `ortak/acil.ts` şeridi `b.son('emniyet/girdiler')`'i bayrağa bakmadan "sunucu: …" diye yazıyordu; `paneller/emniyet.ts` ve `paneller/atis.ts` tabloları, `paneller/durum.ts`'in "SİLAHLI"/"KİP" rozetleri de öyle. `EmniyetIstekleri` onay jetonunun revizyon denetimini aynı çerçeveden yapıyordu. Olay yolu: `a3/komut.ts` `olay()` süzgeci arabelleğe yazmadan ÖNCE çalışıyor (satır başındaki `o.kaynak_kayit` koşulu), yani arabellek yolu da kapalı; emniyet isteklerinin ayrı bir sonuç izleyicisi yok (`emniyet-istek.ts` yalnız `KomutYoneticisi.gonderGenel`'i kullanır). `kayit-istek.ts`, `gorev-istek.ts` ve `elle-istek.ts` izleyicileri de kayıttan gelen olayı eliyor. HTTP geçmişinden doldurulan olaylar kayıt olayı taşımaz.

Yapılan:
- `a3/cerceve.ts` `kayittanMi()`; `a3/baglanti.ts` `sonCanli()`, `izlemede()`, `kayittanKanallar()`.
- Ortak şerit: çerçeve kayıttansa `KAYITTAN (canlı durum değil): kayıtta BASILI` yazar ve canlı renklerini (kırmızı/yeşil) kullanmaz (uyarı rengi). İzleme sürerken eldeki çerçeve canlıysa `sunucu (izleme öncesi son canlı değer): …` yazar. ACİL DURDUR düğmesi hiçbir durumda kapanmaz, onay ya da gecikme eklenmedi; izlemede basılınca istek gider, sunucu reddeder ve sonuç satırı `UYGULANMADI … İzleme sürerken canlı çalıştırma komutu verilemez` yazar.
- Emniyet paneli, atış paneli (yalnız gösterim: dört kartta rozet ve değer silme) ve durum paneli: kart başlığında `KAYITTAN · canlı durum değil` rozeti (`ortak/kaynak.ts`); emniyet tablosunun alt satırı da açıkça yazar. Olay günlüğünde kayıttan gelen olay `KAYITTAN` imi taşır.
- `EmniyetIstekleri`: kayıt çerçevesi revizyon karşılaştırmasına girmez; izleme başladığında bekleyen gevşetme jetonu düşer ve izleme sürerken jeton tutulmaz (yalnız daraltma). `artir` (acil durdurmaya basma) yolu değişmedi.
- Emniyet panelindeki istek düğmelerinin etkinliği hiçbir çerçeveye bağlı değildi; öyle kaldı. Elle kumandanın etkinliği yalnız canlı çerçevelerden hesaplanır.

Doğrulama:
- Gerçek sim, Node: canlı koşuda silahlandırıldı ve şeritteki düğmeyle acil durdurmaya basıldı (`sunucu: BASILI`), koşu durduruldu, sıfırlandı (`sunucu: serbest`), o kayıt izlendi ve sona yakın konuma gidildi. İzlemede şerit: `"KAYITTAN (canlı durum değil): kayıtta BASILI" [uyarı]`; `sonCanli('emniyet/girdiler')` boş. İzlemede düğmeye basıldı: `UYGULANMADI … sunucu reddetti` (`izleme_etkin`). İzlemede gevşetme jetonu: ret (`izleme_etkin`).
- Gerçek sim, tarayıcı: Girdiler panelinde şerit aynı metni, tablo başlığı rozeti ve alt satır uyarıyı gösterdi; "Acil durdurmaya bas" ve öteki artıran düğmeler etkin kaldı. Durum panelinde `KAYITTAN · canlı durum değil ; KİP DISARMED ; SİLAHLI`.
- Olay yolu (işlev düzeyi, bellek içi taşıma; gerçek sim'in kaydındaki `olay` kanalı `komut_sonucu` taşımadığı için uçtan uca tetiklenemez): (1) canlı acil isteği #1 kuyruktayken kayıttan `komut_sonucu(#1, uygulandi)` → şerit `KUYRUKTA` kaldı; (2) kayıttan `komut_sonucu(#2, uygulandi)` 202'den ÖNCE geldi, sonra canlı istek #2 gönderildi → `KUYRUKTA` (arabellek devralınmadı); (3) yanıtı kaybolan istek + kayıttan sonuç → `SONUÇ BİLİNMİYOR` kaldı; (4) canlı `komut_sonucu(#2)` → kayıt `uygulandi` oldu (süzgeç canlıyı kesmiyor).

### N1 — izleme bitince bayat değer kalmıyor

Yapılan: `A3Baglanti`, sunucunun kendi `calistirma/durum` çerçevesi "izleme" dışında bir durum bildirdiği her seferde (10 Hz) önbellekteki `kaynak_kayit` bayraklı çerçeveleri atar ve abonelere "değer yok" bildirir (`abone`'nin yeni dördüncü bağımsız değişkeni). Her çerçevede yinelendiği için `bitir`'den sonra yolda kalmış geç kayıt çerçeveleri de bir sonraki durum çerçevesinde atılır. Paneller değerlerini siler: durum (rozetler, okumalar, iticiler, sağlık lambaları, arıza listesi), atış, emniyet, harita (iz ve araç), grafik (tamponlar), sonar, arıza (liste sunucudan yeniden alınır), ortak şerit.

Doğrulama (gerçek sim): `izleme/bitir`'den sonra "değer yok" bildirilen kanallar `fizik/durum, kart/durum, atis/durum, emniyet/girdiler, ariza/etkin, kart/cekirdek_sayaclari`; önbellekte kayıttan kalan kanal yok; `emniyet/girdiler` canlı olarak geri geldi, şerit `sunucu: serbest`. Tarayıcıda durum paneli açıkken izleme bitirildi: `Araç → CANLI DEĞER YOK ; — ; —`, bütün okumalar `—`, itici değerleri `—` (önceki "SİLAHLI", "KİP DISARMED" kalmadı).

### Bulgu 1 — elle kumanda bırakılınca sıfır eksen

Yapılan (`a3/elle-istek.ts` yeniden yazıldı, `paneller/elle-kumanda.ts`):
- Her bırakma yolu (tuş/işaretçi bırakma, işaretçi iptali, yakalamanın kaybı, düğmenin odağı yitirmesi, odağın bölümden çıkması, pencere odağı kaybı, sekmenin gizlenmesi, bölüm daraltma, kip değişimi, kart verisinin bayatlaması, koşu/bağlantı/oturum değişimi, sunucu ya da kart reddi, WebSocket kopması) aynı "sıfır eksen işi"ni başlatır. Sıfır, havadaki akış isteklerini BEKLEMEZ: onları iptal eder (`AbortController`) ve hız kapısı izin verir vermez gider.
- Sıfırın her isteği süre sınırlıdır (400 ms; seçilmiş değer, ölçülmedi) ve taşıma hatasında, süre aşımında ya da bağlantı emülatörünün düşürmesinde yeniden denenir (toplam 3 gönderim). Sonucu o isteğin komut numarasıyla izlenir: `kuyrukta → sunucu işledi → karta iletildi → kart kabul etti`. Kart kabul etmedikçe doğrulanmış sayılmaz; 3 s içinde kabul gelmezse, sunucu ya da kart reddederse, gönderilemezse panel `SIFIR KOMUTU DOĞRULANMADI — …` yazar.
- Akıştan çıkışta ilk sıfırdan 150 ms sonra bir pekiştirme sıfırı gider: iptal edilen bir akış isteği sunucuya ilk sıfırdan sonra ulaşmış olabilir ve sunucunun `manual` yuvası "en yeni geçerli"dir. İzlenen sonuç son sıfırınkidir.
- Sayfa kapanırken (`pagehide`) tek sıfır `fetch` `keepalive` ile hemen gönderilir (hız kapısının tek istisnası; sonucu izlenemez).
- Sunucunun reddedeceği BİLİNEN durumda (canlı koşu yok, izleme, tekrar kipi, koşu değişti, kip MANUAL değil, katalogda `manual` yok) istek gönderilmez; panel nedeni yazar (`Sıfır eksen gönderilmedi: …`). Kart verisi bayatsa ya da bağlantı kopuksa sıfır yine de HTTP'den denenir.
- "Sıfır eksen gönder" düğmesi artık etkinlik koşulu aramaz (nötr komut); akış açıksa onu durdurur ve aynı işten geçer.

Doğrulama (gerçek sim, Node; 20 Hz, eksen X = 0,5; bırakmaya göre ms):

| Durum | İlk sıfır isteği | Sonuç | Σ|u| = 0 |
|---|---|---|---|
| Olağan bırakma | 0,2 ms; pekiştirme 154 ms | kart kabul etti | 68 ms |
| Bir akış isteğinin YANITI askıda (sunucuya ulaştı) | 19 ms; pekiştirme 172 ms | kart kabul etti | 83 ms |
| Bir akış isteği gönderilemeden askıda | 20 ms; pekiştirme 172 ms | kart kabul etti | 72 ms |
| İlk sıfır isteği askıda | 31 ms (askıda), 581 ms, 733 ms | kart kabul etti (3. gönderim) | 641 ms |
| Bütün sıfır denemeleri ağ hatası | 30, 179, 330 ms (üçü de hata) | `gonderilemedi`: "SIFIR KOMUTU DOĞRULANMADI"; Σ|u| 1,675 kaldı | sıfırlanmadı (beklenen) |
| Ardından "Sıfır eksen gönder" | 0,2 ms | kart kabul etti | 67 ms |
| Sayfa kapanışı (`sayfaKapaniyor`) | 0,2 ms, `keepalive` | sonucu izlenmez | 54 ms |
| Akış sürerken kip MANUAL → DEPTH_HOLD | gönderilmedi (neden yazıldı) | akış kip komutundan 61 ms sonra durdu; sonra hiç `manual` gitmedi | MANUAL'a dönünce eski eksen geri gelmedi (1,5 s) |
| Akış sürerken koşu durduruldu | gönderilmedi ya da `kosu_yok` | "canlı koşu yok" yazıldı | — |

Bırakmadan sonra hiçbir denemede sıfır olmayan `manual` gitmedi. CSV (tek basış 2 s, sim zamanı): basış 143,66 s → `pwm_uret` etkin 143,685 s; bırakma ≈ 145,64 s → `pwm_uret` nötr 145,745 s, `pwm_fiz` nötr 145,760 s.

Tarayıcı (derlenmiş harita paneli, gerçek sim): gerçek işaretçiyle düğmeye basılıp düğmenin DIŞINDA bırakıldı → `Sıfır eksen (komut #21): KART KABUL ETTİ`. İstek günlüğüyle (sayfadaki `fetch` sarılarak): yakalanamayan (yapay kimlikli) işaretçinin yalnız pencereye gelen `pointerup`'ı, `pointercancel`, pencere `blur`, bölüm daraltma, klavyede `keyup` ve odağın bölümden çıkması yollarının her birinde sıfır 0–1 ms'de ve pekiştirme ≈ 157 ms'de gitti, bırakmadan sonra akış isteği gitmedi. Sayfa akış açıkken terk edildi (`pagehide`): sim'de Σ|u| 1,675 → 0.

Açık kalan (web dışı): tarayıcı ya da makine çökerse, ağ tümüyle kesilirse panel sıfır gönderemez. Deneme sırasında sürücü betiğim bir kez akış açıkken çöktü: CSV'de `pwm_fiz` 1,5 s'den 23,0 s'ye kadar (başka bir istek sıfır gönderene dek) etkin kaldı. Bu güvenceyi yalnız çekirdek/sunucu verebilir (bulgunun "geçerlilik süresi" önerisi; mimar çekirdeğin artık 500 ms'de bıraktığını bildirdi, bu ikilide doğrulanamadı).

### Bulgu 1 eki (mimar, tur içinde) — acil durdurma, silahsızlanma, akış kesintisi

Yapılan:
- Elle kumanda yalnız sunucunun CANLI `emniyet/girdiler` çerçevesi acil durdurmayı serbest bildirirken (yetkili değer 0 ve kart geri okuması 1 değil; çerçeve taze) ve kart silahlıyken etkindir. Kayıt çerçevesi sayılmaz.
- Acil durdurma etkin bildirildiği anda, kart silahsızlandığında ya da kip MANUAL dışına çıktığında akış SONLANIR; sıfır gönderilmez (kart nötr), neden yazılır. Akış kendiliğinden SÜRMEZ: sınıf akışı yalnız yeni `ac()` ile başlatır ve panel, akış sunucu durumu yüzünden bittiğinde yerel basışı da bitirir; yeniden başlaması için yeni `pointerdown` ya da (yinelenmeyen) yeni `keydown` gerekir.
- Ek güvence: akış acil durdurma yüzünden sonlandıysa, acil bırakıldığı (kartın geri okuması da serbest olduğu) anda TEK sıfır eksen gönderilir. Acil sonrasındaki ilk `manual` çekirdekte saklandığı için o ilk komutun sıfır olması sağlanır; akışı başlatmaz.
- İki akış gönderimi arası 500 ms'yi (`AKIS_KOPMA_MS`) aşarsa akış `akış kesildi: … yeniden basın` nedeniyle sonlandırılır ve sıfır işi başlar; panel bunu "Akış durdu: …" satırında yazar, "GÖNDERİLİYOR" göstermeyi sürdürmez.

Doğrulama (gerçek sim, Node):
- Akış sürerken acil durdurma basıldı: akış 52 ms sonra sonlandı; sonrasında gönderilen `manual` 0; acil etkinken `ac()` reddedildi; Σ|u| 0.
- Acil bırakıldı (iki adımlı, panelin kendi yoluyla): 2 s boyunca sıfır OLMAYAN `manual` 0; akış kapalı kaldı; tek sıfır, kart geri okuması serbest olduktan sonra gitti ve kart kabul etti; 2 s sonunda Σ|u| 0. **Bu ikilide** acil bırakıldıktan sonra, sıfır işlenene kadar Σ|u| 0,93'e kadar yükseldi (saklı eksen geri geldi; panelden hiçbir sıfır olmayan komut gitmedi): eski çekirdek davranışıdır, panel bunu önleyemez, yalnız ≈ 0,2 s'de sıfırlar. Mimarın bildirdiği yeni çekirdekle yeniden denenmedi (doğrulanmadı).
- Akış sürerken `disarm`: akış 31 ms sonra sonlandı, sıfır gönderilmedi; yeniden silahlandırıldıktan sonra `manual` gitmedi, akış kapalı, Σ|u| 0.
- Akış kesintisi (sınıfa verilen saat 600 ms ileri alınarak; gerçek sekme kısılması denenmedi): akış `akış kesildi: iki gönderim arası 700 ms …` ile sonlandı, sonrasında sıfır olmayan `manual` 0, sıfır kart tarafından kabul edildi.

### Bulgu 3, 4, 5

- 3: Basış, başladığı `run_id`'ye, bağlantı nesline ve kart oturumuna (`baglanti/durum`: oturum durumu, `sess`, açılış sayacı) bağlanır; biri değişince akış biter. Bir basışın bütün istekleri (sıfır dahil) basışın `run_id`'sini taşır. Koşu ya da oturum değişince kartın kipi unutulur; yeni koşu taze canlı `kart/durum` ister. Doğrulama: sıfırlamadan sonra `kart()` = `{kip: null, …}`; yeni koşunun ilk anında da boş, 400 ms sonra taze; eski `run_id` ile `manual` → sunucu 409 `beklenen_durum_uyusmuyor`.
- 4: Belge düzeyindeki Boşluk dinleyicisi artık odak bölümün içinde ve hedef bölümün öğesi değilse başlatmaz (tarayıcı: odak üst gezinme bağlantısında ve gövdede 0 istek); odağın bölümden çıkması (`focusout`) ve `pagehide` bırakma yoluna bağlandı; işaretçi basışı boyunca o işaretçinin `pointerup`/`pointercancel`'ı pencere düzeyinde de dinlenir (yakalama başarısız olsa da; başka işaretçinin bırakılması akışı kesmez: tarayıcıda doğrulandı).
- 5: İlk istek, periyodik akış, bırakma sıfırı, pekiştirme, yeniden denemeler ve "Sıfır eksen gönder" aynı kapıdan geçer: art arda iki gönderim arası ≥ 50 ms ve en çok iki istek havada. Sıfır önceliklidir (akış isteklerini iptal eder; kendi denemeleri sıralıdır). Ölçüm: 2 s'de 39 istek (19,5 Hz), en kısa aralık 50,0 ms; askıdaki istek varken sıfır 19–31 ms'de (kapının kalan süresi) gitti. İstisna: `pagehide` sıfırı kapıyı beklemez.

### Bulgu 6, 7, 9, 10, 11

- 6: Doğru (`gorev-yukle.ts`: kopmada `hazir` tutuluyordu, `run_id` değişiminde de). Senaryodan okunan önizleme artık yüklü senaryonun davranış özetine (`Ida-Davranis-Ozeti`), öğelerin yazımına ve okunduğu çalıştırmaya bağlı. Bağlantı koparsa önizleme geçersiz olur; çalıştırma kimliği değişirse sunucudan yeniden okunur, özet ve öğeler aynı değilse (ya da özet yoksa, okunamıyorsa) geçersiz kılınır; doğrulama sürerken ve çalıştırma uyuşmuyorken gönderim kapalıdır. Çalıştırılarak denenmedi.
- 7: Doğru. `A3Http.ikiliAl(yol, enCokBayt)`: `Content-Length` sınırı aşıyorsa gövde okunmadan iptal; gövde parça parça okunur, fiilî bayt sınırı aşarsa okuma iptal edilir (`indirme_siniri`). Aynı anda en çok bir indirme nesnesi tutulur (yenisi öncekini geri verir; 30 s sonra da geri verilir). Büyük dosyayla denenmedi; 512 MiB sınırı hâlâ tahmindir.
- 9: `elleKumandaBolumu`, `gorevYukleBolumu` ve `gorevKumandaPaneli` artık `{ kok, kapat }` döndürür: belge/pencere dinleyicileri, 500 ms zamanlayıcısı, çizim isteği ve abonelikler kaldırılır; açık akış bırakılır ve sıfır işi bitene kadar istek sınıfı yaşar. Kayıtlar sayfası `pagehide`'da (geri-ileri önbelleğine alınmıyorsa) abonelikleri, yenileme zamanlayıcısını ve izleyicileri kapatır; `KayitKomutTakibi.kapat()` bekleyen komut sözlerini "bilinmiyor" ile sonuçlandırır. Harita paneli belge boyunca yaşadığı için `kapat()`'ı çağıran yer yoktur; yollar çalıştırılmadı.
- 10: Doğru (katalogda `adim` zorunlu). `adimEksik` eklendi; "KART KABUL ETTİ" yalnız `adim` alanı VAR ve `null` iken yazılır, eksikse "YANIT TUTARSIZ … Zorunlu adim alanı yanıtta yok".
- 11: Artık geçersiz; güncel kodda ikisi de var: `a3/kayit-istek.ts` `IzlemeTakipcisi.olay()` `arandi` dalı `kayit_sonu` durumunu `bilinmiyor`'a çeker; `paneller/kayit.ts` Oynat düğmesi `g.oynatma !== 'kayit_sonu'` koşuluyla kapanır. Değişiklik yapılmadı.

### Bulgu 8 — sahte A3 sunucusu

Yapılan: örnek senaryonun `DIVE_TO` öğesi kataloğa uyduruldu (`p[0]` 3 → 0,25); sahte şema denetimi `allOf`, `anyOf`, `prefixItems`, `items: false`, `minItems`, `exclusiveMinimum/Maximum`, `multipleOf` uygular; izleme komutları gerçek sim gibi reddedilir (oynarken ya da kayıt sonunda `oynat`, duraklatılmışken `duraklat` → `gecersiz_durum`; kayıt sonunun ötesine `ara` → `gecersiz_deger`; tam sona `ara` → `arandi` ardından `kayit_sonu`); izlemede emniyet, onay jetonu, yer istasyonu ve arıza uçları 409 `izleme_etkin` döner.

Doğrulama (sahte sunucu, panelin sınıflarıyla): örnek görev `mission_upload` kabul; aynı görev `p[0] = 3` ile 422 `gecersiz_deger`; yukarıdaki izleme retleri ve beş uçta `izleme_etkin` gözlendi. Açık: sahte sunucunun `izleme_etkin`'i şema denetiminden sonra, öteki durum denetimlerinden önce döndürmesi benim seçimimdir (gerçek sim'in sırası karşılaştırılmadı); izlemede kanal çerçevelerinin `kaynak_kayit` bayrağıyla yayınlanması sahte sunucuda hâlâ yok.

### Seçilen okumalar ve açık kalanlar

- Elle kumanda artık kart silahsızken ve acil durdurma durumu bilinmiyorken etkin değildir (önceden yalnız kip MANUAL aranıyordu). Mimarın ek maddesinin gereği olarak okundu; daraltmadır.
- Acil durdurma yüzünden sonlanan akıştan sonra acil bırakılınca gönderilen tek sıfır, ek maddede istenmemişti; nötr komuttur ve akışı başlatmaz. Mimar istemezse `acilBorcu` yolu kaldırılabilir.
- Kip MANUAL dışına çıkınca sıfır gönderilmez (kart o kipte `manual`'ı reddeder). Bu ikilide MANUAL'a dönüşte eski eksen geri gelmedi (tek deneme).
- "Sıfır eksen gönder" düğmesi artık akışı da durdurur ve her durumda basılabilir.
- Süre sınırları ve sayılar (`SIFIR_ISTEK_SURE_MS` 400, `AKIS_ISTEK_SURE_MS` 1000, `SIFIR_DENEME` 3, `PEKISTIRME_MS` 150, `SIFIR_DOGRULAMA_MS` 3000) seçilmiş değerlerdir; ölçülmedi. Düşük donanımlı Windows bilgisayarında denenmedi.
- Bağlantı emülatörü (L1/L2) açıkken sıfırın düşürülmesi ve yeniden denenmesi kodda var, denenmedi. HIL ve gerçek kartla denenmedi.
- Sekmenin gerçekten gizlenmesi (`visibilitychange`) ve gerçek zamanlayıcı kısılması tarayıcıda denenmedi; yalnız `blur`, `pagehide` ve yapay saat denendi.
- Görev yükleme (bulgu 6, 10), indirme sınırı (7) ve `kapat()` yolları (9) çalıştırılarak denenmedi.
- Bağımsız kabul testi yok (K35); emniyet göstergesine dokunan bu değişiklik testler açılıp bağımsız kabul testi yazılmadan `main`'e birleştirilmez (K20).

### Değişen dosyalar

`web/src/a3/`: `baglanti.ts`, `cerceve.ts`, `elle-istek.ts`, `emniyet-istek.ts`, `gorev-istek.ts`, `hata.ts`, `http.ts`, `kayit-istek.ts`. `web/src/ortak/`: `acil.ts`, `gunluk.ts`, `kaynak.ts` (yeni), `paneller.css`, `gorev-kumanda.css`. `web/src/paneller/`: `ariza.ts`, `atis.ts` (yalnız kaynak rozeti ve değer silme), `durum.ts`, `elle-kumanda.ts`, `emniyet.ts`, `gorev-kumanda-paneli.ts`, `gorev-yukle.ts`, `grafik.ts`, `harita.ts`, `kayit.ts`, `sonar.ts`. `web/arac/sahte-a3/`: `dunya.ts`, `sema.ts`, `sunucu.ts`. `a3/komut.ts` değişmedi. Silahlandırma ve atış akışlarına, onay adımlarına, `fc_*` komutlarına dokunulmadı; hedef, kilitlenme ya da atışla ilgili arayüz öğesi eklenmedi.
