# W5-ariza-enjeksiyon uygulama raporu

**Durum (2026-12-01)** — Kısmi uygulama. `/panel/ariza.html` sayfasında etkin araç arızaları salt okunur gösteriliyor. Torpido atış kontrolüyle ortak HIL/SIL ortamı nedeniyle canlı arıza ekleme ve kaldırma kapsam dışı bırakıldı. [Görev belgesi](../W5-ariza-enjeksiyon.md) · [Mimari iskelet](../../mimari/00-iskelet.md)

## HTTP uçları

| Uç | Sim sunucusu | Sahte A3 |
|---|---|---|
| `GET /api/v1/arizalar/katalog` | Uygulanmadı. | Uygulanmadı. |
| `GET /api/v1/arizalar/etkin` | Uygulanmadı. Panel mevcut `ariza/etkin` WebSocket kanalına abone olur. | Önceden bulunan uç korunuyor. |
| `POST /api/v1/arizalar` | Uygulanmadı. | Uygulanmadı. |
| `POST /api/v1/arizalar/{fault_id}/kaldir` | Uygulanmadı. | Uygulanmadı. |

[A3 uç tablosu ve §4.10](../../sozlesmeler/A3-web.md) · [Sim A3 yönlendirmesi](../../../sim/a3/src/cekirdek.cpp) · [Sahte A3 yönlendirmesi](../../../web/arac/sahte-a3/sunucu.ts)

## Katalog, retler ve yayın

- Katalog uygulanmadığı için katalogda yeni arıza türü yok. Panel, mevcut yayındaki `baro0`, `batarya0`, `sizinti0`, itici, batarya ve bara hedeflerine ait etkin kayıtların türünü, kaynağını, başlangıç ve planlanan bitiş adımını gösterir. [Panel](../../../web/src/paneller/ariza.ts) · [Sensör kimlikleri](../../../sim/sensor/src/ayarlar.cpp) · [Sim yayını](../../../sim/sunucu/src/sunucu.cpp)
- Görev belgesindeki sanal emniyet girdisi, silahlandırma, atış izni, fırlatıcı, bağlantı, protokol ve sistem arızası retleri için yeni bir `422 gecersiz_deger` yolu veya `ariza_degisti` olayı uygulanmadı. [Görev belgesi](../W5-ariza-enjeksiyon.md)
- Elle arızaların zamanlaması, A5 doğrulaması, kimlik ve tohum türetimi, adım sınırında dağıtımı ve kaldırılması, A6 kaydı, panel formu ve komut sonucu takibi uygulanmadı. Mevcut senaryo arızaları panelin veri kaynağıdır. [A3 §4.10](../../sozlesmeler/A3-web.md) · [Sim yayını](../../../sim/sunucu/src/sunucu.cpp)

## Seçilen okumalar

- Panel, `yuk_ariza_etkin` yükündeki `kaynak` değerlerini `Senaryo` ve `Elle` olarak gösterir. Sözleşmedeki süresiz bitiş değeri çözücüden `null` gelir ve `Süresiz` yazılır. Sahte ve gerçek yayındaki mevcut itici hedef biçimleri tanınır. Bağlantı veya çalıştırma kimliği değişince eski liste temizlenir. [A3 yük tanımı](../../sozlesmeler/A3-web.md) · [Panel](../../../web/src/paneller/ariza.ts) · [Sahte dünya](../../../web/arac/sahte-a3/dunya.ts)

## Doğrulama

Derleme ve çalıştırma yapılmadı. TypeScript strict derlemesi, tarayıcıdaki panel davranışı ve gerçek veya sahte A3 akışıyla çalışma doğrulanmadı. Test yazılmadı, değiştirilmedi ve koşturulmadı. Commit, dal değişikliği ve ağ erişimi yapılmadı. [Görev kuralları](../W5-ariza-enjeksiyon.md)


---

## İkinci tur (Neon)

**Durum (2026-12-01)** — Tam uygulama yazıldı (komut çalıştırılmadığı için derleme ve çalışma zamanı doğrulanmadı). Dört A3 arıza ucu, sim sunucusundaki kilitsiz/ayırmasız dünya iş parçacığı dağıtımı, `ariza/etkin` ve `ariza_degisti` yayınları (A6 kaydı dahil), web Arızalar panelindeki enjeksiyon formu ve kaldırma akışı ile sahte A3 karşılıkları eklendi.

### Uç başına durum

| Uç | Sim sunucusu (`sim/a3` + `sim/sunucu`) | Sahte A3 (`web/arac/sahte-a3`) |
|---|---|---|
| `GET /api/v1/arizalar/katalog` | Uygulandı (`200 ariza_katalogu`). Yüklü senaryonun etkin sensörleri (emniyet/fırlatıcı hariç), etkin sonarlar (`--sonar` açıksa), iticiler ve güç türleri döner. | Uygulandı (`200 ariza_katalogu`, eşdeğer yalın katalog). |
| `GET /api/v1/arizalar/etkin` | Uygulandı (`200 yanit_ariza_etkin`). Kilitsiz üçlü tampondan etkin senaryo + elle arızaları döner. | Önceden vardı; elle eklenen ve kaldırılan arızalarla güncel kalır. |
| `POST /api/v1/arizalar` | Uygulandı (`202 yanit_kuyrukta_ariza` + `fault_id: "E<n>"`). A3-K54/K69/K81–K88 denetimleri, A5 raporu (`422 senaryo_gecersiz`), yasak hedef/sınıf ve `kosul`/geçmiş zaman retleri (`422 gecersiz_deger` + `ariza_degisti: reddedildi`). | Uygulandı (`202 yanit_kuyrukta_ariza`, aynı ön denetim, ret ve `komut_sonucu` akışı). |
| `POST /api/v1/arizalar/{fault_id}/kaldir` | Uygulandı (`202 yanit_kuyrukta`, etkin değilse `404 bulunamadi`). Hem senaryo hem elle arızaları bir sonraki adım sınırında (duraklatılmışken de) kaldırır (`A3-K87`). | Uygulandı (`202 yanit_kuyrukta` / `404 bulunamadi`, senaryo + elle kaldırma). |

### Katalogdaki arıza türleri ve hedefler

Katalogda yalnız desteklenen üç sınıf (`sensor`, `aktuator`, `guc`) ve yürütülebilir 16 tür yer alır:

- **`sensor` (sayısal kanal türleri — 6 tür):** `ofset`, `olcek`, `suruklenme_dogrusal`, `suruklenme_ustel`, `gurultu_artisi`, `sicrama`.
  - Hedefler: yüklü senaryodaki etkin sayısal sensörler (`imu`, `manyetometre`, `basinc`, `gnss`, `dvl`, `batarya_olcer`; ör. `imu0`, `mag0`, `baro0`, `gnss0`, `dvl0`, `batarya0`).
- **`sensor` (genel türler — 6 tür):** `donma`, `donma_zaman_damgasi`, `yanlis_gecerlilik`, `kendini_bildiren`, `kayip`, `gec_teslim`.
  - Hedefler: yukarıdaki sayısal sensörler + etkin `sizinti` sensörleri (ör. `sizinti0`) + `--sonar` etkinse senaryodaki etkin `ping1d`/`ping360` sonarları.
- **`aktuator` (2 tür):** `itki_carpani` (`siddet.carpan` ∈ [0, 1]), `esc_sinyal_kaybi`.
  - Hedefler: `t1`…`t8`, `tumu` (`arac_.iticiler[j].kanal` ile PWM kanalına senaryo yoluyla aynı biçimde eşlenir).
- **`guc` (2 tür):** `ic_direnc_artisi` (`siddet.carpan` ≥ 1), `bara_kopmasi`.
  - Hedef: `hedef_turu: "yok"` (A5-K66 gereği istekte `hedef` verilmez; etkinlik tablosunda ve yayında mevcut sim düzeniyle uyumlu olarak `batarya` / `bara` görünür).

### Reddedilenler

- **Emniyet girdileri, silahlandırma, atış izni ve fırlatıcı hedefleri:** `sinif` olarak `emniyet_girdisi` / `gcs_komutu` ve `hedef` olarak `acil_durdurma`, `fis`, `f1`, `f2`, `pim`, `silahlandirma`, `silahlandirma_fisi`, `emniyet_pimi`, `emniyet`, `atis`, `atis_izni`, `firlatici*` veya yüklü senaryodaki `SensorTuru::firlatici_geri_okuma` sensörleri katalogda listelenmez; `POST /api/v1/arizalar` ile geldiklerinde `422 gecersiz_deger` ve `ariza_degisti` (`islem: "reddedildi"`, `kaynak: "elle"`) olayıyla reddedilir.
- **Uygulanmamış sınıflar:** `baglanti`, `protokol`, `sistem` katalogda listelenmez; `POST /api/v1/arizalar` ile geldiklerinde `422 gecersiz_deger` (`"bu sınıf henüz uygulanmadı"`) ve `ariza_degisti` (`reddedildi`) olayıyla reddedilir.
- **Koşullu veya geçmiş/şimdiki başlangıç (A3-K83):** `kosul` alanı, `baslangic: "kosul"`, `baslangic.tur: "kosul"` veya `zaman_ns <= sim_t_ns` değerleri `422 gecersiz_deger` + `ariza_degisti` (`reddedildi`) ile reddedilir.
- **Durumlu sensör türleri:** `motor_takilmasi`, `dvl_isin_kaybi`, `guc_cevrimi` (mevcut `SensorKumesi`/`SonarKumesi` desteklemediği için) katalogda yer almaz ve `422 gecersiz_deger` + `ariza_degisti` (`reddedildi`) ile reddedilir.
- **A5 şema/kural ihlalleri (A3-K81):** Bilinmeyen alan, eksik/geçersiz `siddet`, sayısal olmayan sensöre sayısal arıza, etkin olmayan/olmayan sensör, `kanal_maskesi != 4294967295`, geçersiz `zaman_deseni` vb. bulgular `422 senaryo_gecersiz` + `ayrinti.rapor` (A5 `DogrulamaRaporu` JSON) ve `ariza_degisti` (`reddedildi`) ile reddedilir.
- **Durum / kip kısıtları (A3-K54, K69, K82):** `kosuyor` ve `duraklatildi` dışındaki durumlarda `409 canli_calistirma_yok`, `izleme` durumunda `409 izleme_etkin`, tekrar kiplerinde `409 tekrar_kipinde_yasak`, güncel olmayan `beklenen_run_id` için `409 beklenen_durum_uyusmuyor` döner.

### Seçilen okumalar

1. **`tanim` içinde başlangıç gösterimi (A3-K83 ↔ A5 §3.10):** `a3-kanallar.json` şemasında `a5_ariza_tanimi` serbest JSON nesnesi olarak tanımlıdır. Panelin gönderdiği `baslangic: "hemen"` veya `baslangic: { "tur": "sim_zamani", "zaman_ns": <tamsayı> }` biçimine ek olarak `baslangic: { "tur": "hemen" }`, A5 biçimindeki üst düzey `zaman_ns` ve `baslangic`/`zaman_ns` verilmeyen nesneler (`hemen` sayılır) kabul edildi; `baslangic` ve `zaman_ns`'in birlikte verilmesi veya her türlü `kosul` reddedildi.
2. **Katalogda hedeflerin taşınması (`additionalProperties: false`):** `ariza_katalogu.turler[]` öğelerinde şema dışı alan eklenemeyeceği için her arıza türünün geçerli hedefleri `parametre_semasi.properties.hedef.enum` içinde taşındı; web paneli hedef açılır listesini doğrudan bu alandan doldurur.
3. **`sim_zamani` ile planlanan elle arızaların yaşam döngüsü:** `POST /api/v1/arizalar` isteği dünya iş parçacığında kabul edildiğinde `komut_sonucu` (`uygulandi`) komuta karşılık hemen verilir; arıza `t >= zaman_ns` olan adım sınırına ulaştığında etkin listeye girer, sensör/sonar/fizik yolundan uygulanır ve `ariza_degisti` (`uygulandi`) olayı o adımda yayınlanır. Henüz başlamamış planlı arızalar etkin olmadığından `GET /arizalar/etkin`'de listelenmez ve `kaldir` yalnız etkin arızalarda çalışır (`A3-K87`).
4. **Senkron ret olaylarında `fault_id` ve A6 kaydı (A3-K86):** `POST /api/v1/arizalar` `E<n>` numarasını yalnız kabul edilen isteklerde artırır (A3-K84). Senkron `422` retlerinde `olay_ariza_degisti` için zorunlu olan `fault_id` alanı denetim karakterlerinden temizlenmiş biçimde `tanim.kimlik` → `tanim.tur` → `tanim.sinif` → `"elle_red"` önceliğiyle (≤ 32 bayt) doldurulur. A3 G/Ç iş parçacığı olayı WebSocket'e yayınlarken, kilit/ayırma gerektirmeyen sabit bir SPSC halkasıyla dünya iş parçacığına aktararak A6 kayıt dosyasına da (çift WebSocket yayını olmadan) yazar.
5. **Ortak kod yolu ve dünya döngüsü bellek/kilit kuralı:** A3 açıkken senaryo arızaları (`plan_sinir`) ile elle arızalar (`a3_ariza_isle`) aynı `ArizaDagitici` etkin tablosunu (sabit kapasite 256), aynı `kume_.arm`/`disarm`, `sonar_->arm`/`disarm` ve `dn_.itki_carpani_ver`/`esc_sinyal_kaybi_ver`/`ic_direnc_carpani_ver`/`bara_bagli_ver` çağrılarını kullanır. A3 kapalı başsız koşularda (`ariza_ == nullptr`) mevcut senaryo kodu aynen korunur. `a3_ariza_ayir` arıza isteklerini `a3_genel_`'den ayırdığı için acil durdurma, silahlandırma, atış izni ve bağlantı emülatörü kod yollarına dokunulmadı.
6. **Rastgelelik (A3-K88):** Elle sensör/sonar arızaları `kimlik = "E<n>"` ile `SensorKumesi::arm` ve `SonarKumesi::arm`'a verildiği için zaman deseni ve geçiş akışları mevcut A5 Ek D akış türetimiyle (`ana_tohum` + `"ariza/E<n>"` ve `"ariza/E<n>/gecis"`) belirlenimci olarak üretilir.

### Değişen ve eklenen dosyalar

- `sim/a3/include/ida/a3/ariza.hpp` (yeni)
- `sim/a3/include/ida/a3/komut.hpp`, `sim/a3/include/ida/a3/sunucu.hpp`, `sim/a3/src/cekirdek.cpp`
- `sim/sunucu/src/a3_baglanti.cpp`
- `sim/sunucu/src/ariza_dagitici.hpp` (yeni), `sim/sunucu/src/ariza_dagitici.cpp` (yeni)
- `sim/sunucu/src/sunucu.cpp`, `sim/sunucu/CMakeLists.txt`
- `web/src/a3/ariza-istek.ts` (yeni), `web/src/a3/komut.ts`
- `web/src/paneller/ariza.ts`, `web/sayfalar/panel/ariza.html`
- `web/arac/sahte-a3/dunya.ts`, `web/arac/sahte-a3/sunucu.ts`
- `docs/gorevler/inceleme/W5-ariza-enjeksiyon-rapor.md`

### Doğrulanamayanlar

- Bu turda hiçbir komut çalıştırılmadı (derleme, test, `npm`, `git` dahil).
- C++20 derlemesi (Clang ve MSVC `/W4`), TypeScript strict derlemesi, web paketlemesi, gerçek `ida_sim` ve sahte A3 sunucusuyla çalışma zamanı davranışı, A6 kayıt çıktısı ve tarayıcıdaki panel etkileşimi **doğrulanmadı**.
- Test yazılmadı ve mevcut testlere dokunulmadı (K35).

## Üçüncü tur (Sol: derleme düzeltmesi ve inceleme)

**2026-12-01.** Neon farkı üzerinde dört başlangıç derleme hatası düzeltildi. C++ arıza kataloğunda iç içe iki JSON başlatıcısının kapanış `}` işareti eksikti. `ariza_turu_adi` tanımı ilk çağrıdan önceye taşındı. TypeScript panelinde çerçevenin sim zamanı `c.baslik.t_ns` üzerinden okundu. `ida_sim` Apple Clang ile derleyici uyarısı olmadan derlendi. Bağlayıcı, yapılandırılmış macOS 15.4 hedefi ile `libzstd.a` nesnelerinin macOS 16.0 sürümü arasındaki farkı bildirdi. Hem `tsconfig.json` hem `tsconfig.node.json` için `tsc --noEmit` geçti. Kaynaklar [dağıtıcı](../../../sim/sunucu/src/ariza_dagitici.cpp), [sim sunucusu](../../../sim/sunucu/src/sunucu.cpp), [panel](../../../web/src/paneller/ariza.ts).

| # | Dosya | Sorun | Düzeltildi mi? | Önem |
|---|---|---|---|---|
| 1 | `sim/sunucu/src/sunucu.cpp`, `ariza_dagitici.cpp` | A3 açıkken dolu etkin tablo yeni senaryo aktüatör/güç arızasının fizik etkisini sessizce düşürüyordu. | Evet. Senaryo girdileri özgün listelerde, aynı başlangıç/bitiş sınırları ve dosya sırasıyla hesaplanıyor. Elle katkı aynı dört fizik çağrısına ekleniyor. İzinli kaldırma özgün listeyi veya sensör tutamacını güncelliyor. | Yüksek |
| 2 | `sim/sunucu/src/ariza_dagitici.{hpp,cpp}` | Adayın atomik olmayan kimliği yuva yeniden kullanılırken okunabiliyordu. Ret halkasının iki indisi dünya değişiminde üretici çalışırken sıfırlanıyordu. | Evet. Atomik aday kimliği yayın ve boşaltmayı ayırıyor. Halka indisleri süreç boyunca korunuyor. G/Ç ret kaydı, çalıştırma kimliğiyle ait olduğu A6 kaydına yönleniyor. Üçlü tamponda yazarın arka ve okuyucunun ön yuvaları atomik orta yuva değişimiyle devrediliyor. | Yüksek |
| 3 | `sim/a3/src/cekirdek.cpp`, `sim/sunucu/src/ariza_dagitici.cpp`, `sim/sunucu/src/sunucu.cpp` | Bir sensörün adı, türü ve kataloğa kabulü ayrı kurallarla süzülüyordu. Kaldırma ucu, korunan hedefli senaryo sensör arızasını kaldırabiliyordu. | Evet. Sınıf ve ayrılmış ad denetimi harf büyüklüğünden bağımsız. Kabul edilen sensör kimliği bire bir çözülüyor. Fırlatıcı geri okuması türden tanınıyor, hem katalogdan çıkarılıyor hem ekleme ve kaldırmada reddediliyor. Kimlik kırpılarak bir başka sensöre uygulanamıyor. | Yüksek |
| 4 | `sim/a3/src/cekirdek.cpp`, `sim/sunucu/src/ariza_dagitici.cpp`, `sim/sunucu/src/sunucu.cpp` | Dosyadan yüklenen senaryolarda K81 için A5 doğrulayıcısı çağrılmıyordu, `E<n>` numarası 202 verilmeden tüketiliyordu ve zamanlanmış komut erken tamamlanıyordu. Sonar örneği daha önce alındığında bildirilen sınır da erkendi. | Evet, dosya senaryolarında. A5 yeniden yükleme doğrulayıcısı yüklü araç bağlamı ve tek aday olayla çağrılıyor. `E<n>` 202'de tüketiliyor. Planlı komut sonucu gerçek uygulama sınırında çıkıyor. Örneği alınmış sensörde ilk işlenebilir sınır kullanılıyor. Koşu kapanırken bekleyen komutlar reddediliyor. Yerleşik senaryolar aşağıda açık. | Yüksek |
| 5 | `sim/sunucu/src/ariza_dagitici.cpp`, `sim/sensor/src/sensor_kumesi.cpp`, `sim/sonar/src/sonar_kumesi.cpp` | Sabit dağıtıcı tablolarına rağmen `arm` hedef dizgilerini kopyalıyor, rastgele akış etiketleri kuruyor ve arıza vektörünü büyütebiliyor. Sonar `arm` ayrıca donma kaydı için tampon ayırıyor. `disarm` eski kaydı silmiyor. | Kısmen. Yeni dünya tabloları, istek aktarımı ve yayın verisi önceden ayrılmış. Elle arıza sonucu için ayrıca kapanış taslağı oluşturan çağrı kaldırıldı. Sensör ve sonar API'leri izinli dosya kümesinin dışında olduğundan W4-K27 (5) ihlali açık. | Yüksek |
| 6 | `sim/sunucu/src/ariza_dagitici.cpp`, `sim/sunucu/src/sunucu.cpp` | 256 gözlem satırı dolduğunda yeni senaryo arızası etkin GET/akış listesine ve yaşam döngüsü yayınına giremiyor. 32 yuvalı G/Ç ret halkası dolduğunda WebSocket reddi yayınlanıyor, A6 kopyası düşüyor. | Kısmen. Senaryo etkisi tablodan ayrıldı ve artık düşmüyor. K86/K87 için kapasite aşımlarında görünürlük ve A6 teslim garantisi açık. | Orta |
| 7 | `web/arac/sahte-a3/{dunya,sunucu}.ts`, `web/src/paneller/ariza.ts` | Sahte uç katalog dışı hedefi ve geçersiz başlangıç biçimlerini kabul edebiliyor, zamanlanmış komutu erken tamamlıyordu. Panel, daha yeni canlı listeyi gecikmiş bir GET yanıtıyla ezebiliyordu. | Evet. Sahte uç katalog hedefi ve parametrelerini, başlangıcı ve kaldırma sınırını denetliyor. Sonuç başlangıçta veya koşu kapanışındaki rette üretiliyor. Panel eski HTTP yanıtlarını eliyor. Sahte dünya fizikte elle arıza etkisini modellemiyor. | Orta |
| 8 | `sim/sunucu/src/ariza_dagitici.cpp`, `sim/fizik/src/dunya.cpp` | Sonlu güç çarpanlarının bileşimi taşarsa fizik girdiyi reddedebiliyor. Sınırda, özellikle gelecekte çakışacak senaryo arızaları için uygulanacak ret politikası açık. | Hayır. Bu uç durum için fizik giriş reddini arıza sonucuna dönüştüren birleşim kuralı belirlenmedi. | Orta |

**Sınır ve sözleşme incelemesi.** `tumu`, yalnız araçtaki sekiz iticinin geçerli PWM kanallarına genişler. Güç arızası hedef alanı almaz ve mevcut bara/direnç fiziğine gider. Katalogda yürütülebilir alt küme 12 sensör, 2 aktüatör ve 2 güç türünden oluşur. A3 girişi, alıcı ve dünya uygulama sınırında `beklenen_run_id` denetlenir. İzleme ve kayıtlı girdili tekrar girişte reddedilir. A3-K88 için sensör ve sonar mevcut A5 tohumunu ve `ariza/E<n>` akışlarını kullanır. Reddetme denetimleri ekleme ve kaldırma uçlarıyla sınırlıdır. Acil durdurma, silahlandırma, atış izni ve bağlantı emülatörü yollarının farkı boş. Kaynaklar [A3](../../sozlesmeler/A3-web.md), [A5](../../sozlesmeler/A5-senaryo.md), [görev sınırı](../W5-ariza-enjeksiyon.md), [A3 alıcısı](../../../sim/sunucu/src/a3_baglanti.cpp), [sim sunucusu](../../../sim/sunucu/src/sunucu.cpp).

**Duman denemesi.** A3 kapalı kartsız `scenarios/gorev-havuz-3b.toml` koşusu geçici CSV ile tamamlandı. Kapanış özetinde `görev tamamlandi`, `çalıştırma geçersiz 0x0`, 48.122 parti ve 0 kaçırılan parti görüldü. A3 açık koşu `web/dist` bulunmadığı için atlandı. Bu turda test yazılmadı, değiştirilmedi ve koşturulmadı. Kaynak [koşu senaryosu](../../../scenarios/gorev-havuz-3b.toml).

**Doğrulanamayanlar.** A3 açık gerçek uçlar, tarayıcı, sahte sunucu çalışma zamanı, A6 dosyası, Windows `/W4` ve eşzamanlılık çalışma zamanı doğrulanmadı. Yerleşik senaryolarda çözümlenmiş A5 araç ağacı bulunmadığı için yerel alt küme doğrulaması kullanılıyor; bu yolda K81'in ortak doğrulayıcı şartı açık. A3 kanalının 256 satır sınırı ile daha fazla etkin senaryo arızası arasındaki davranış ve red halkası dolduğunda kayıp bildirimi karar gerektiriyor. Sonar ve sensör örneği alınmışsa arızanın etkisi ve sonucu bir sonraki örnek sınırına taşınıyor. Duraklatmada bu sınır sim zamanı ilerlediğinde gelir. Kaynaklar [dağıtıcı](../../../sim/sunucu/src/ariza_dagitici.cpp), [sensör kümesi](../../../sim/sensor/src/sensor_kumesi.cpp), [sonar kümesi](../../../sim/sonar/src/sonar_kumesi.cpp).
